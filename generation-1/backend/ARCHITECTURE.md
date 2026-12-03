# Generation one — architecture

A heart-failure care agent for patients and their providers, built April–July 2026. It is
**model-led**: a language model plans the turn and calls tools, then four checks run on what
it wrote. Generation two (`generation-2/`) was built because of what this design taught —
see [`docs/HOW_IT_WORKS.md`](../../docs/HOW_IT_WORKS.md).

Checked against the source on 2 December 2026. File paths below are relative to
`generation-1/backend/` unless they say otherwise.

## One message, start to finish

```mermaid
flowchart TD
    M["Patient message"] --> E{"Emergency words?<br/>(regex)"}
    E -->|"can't breathe, fainted…"| S911["Fixed 911 script<br/>no model"]
    E -->|no| C["Classify intent<br/>(regex, about 1 ms)"]
    C --> R["Retrieve guidelines<br/>(clinical turns)"]
    R --> G["Model plans and calls tools<br/>(Gemini, 29 tools)"]
    G --> K["Four checks on the reply<br/>safety · grounding · Sentry · reconcile"]
    K --> D["Reply to patient"]
    D -.->|after replying| O["Outer loop: save, escalate,<br/>log, curate memories"]
```

That is the whole shape. The rest of this page is the detail behind each box.

**Contents:** [the two agents in one turn](#the-two-agents-in-one-turn) ·
[before the model](#1-before-the-model) · [the inner loop](#2-the-inner-loop-the-patient-waits-for-this) ·
[the outer loop](#3-the-outer-loop-after-the-patient-has-the-reply) · [tools](#tools--29) ·
[knowledge and memory](#knowledge-and-memory) · [how the code is organised](#how-the-code-is-organised) ·
[how it measured](#how-it-measured)

The same pipeline as a designed figure, with every stage named:

<img src="../../docs/figures/generation-1-pipeline.svg" width="640" alt="Generation one: regex routing, a nine-stage inner loop with four output checks, and an asynchronous outer loop">

## The two agents in one turn

Generation one was written as two agents for ARPA-H's ADVOCATE programme: **Iris**, which
talks to the patient and uses the tools, and **Sentry**, a second model with its own prompt
that audits Iris's answer before the patient sees it. This is how they meet on a turn that
needs checking.

```mermaid
sequenceDiagram
    actor P as Patient
    participant L as Iris<br/>agent loop
    participant G as Gemini 2.5 Flash<br/>plans and calls tools
    participant S as Sentry<br/>Gemini 3.1 Flash Lite, own prompt
    participant Q as Clinician queue
    actor C as Clinician

    P->>L: message
    L->>G: context, guidelines, 29 tools
    G-->>L: draft reply and tool results
    L->>L: seven safety rules, grounding check
    opt high-risk clinical turn, at least 4 s of budget left
        L->>S: draft, reasoning, tool results
        S-->>L: approved, flagged or held
        opt flagged or held, and time remains
            L->>G: rewrite with Sentry's feedback
            G-->>L: corrected reply
            L->>S: check again
            S-->>L: new verdict
        end
    end
    alt still held
        L->>Q: sentry_hold, pending review
        L-->>P: holding message
        C->>Q: approve, modify or reject
    else otherwise
        L->>L: reconcile, so a claimed escalation really exists
        L-->>P: reply
    end
    Note over L,S: After replying, the outer loop also sends low-risk clinical turns that used a tool to Sentry
```

Sentry also runs a drift monitor that can switch on **safe mode**, in which every reply is held
for review until a provider switches it off, and a weekly job that proposes changes to its own
prompt (`src/sentry/`).

## 1. Before the model

| Step | What happens | Where |
|---|---|---|
| Emergency | Regex for acute signs (can't breathe, fainted, "having a heart attack"). A match returns a fixed 911 script with no model call. | `src/agent/emergency.ts` |
| Chest-symptom triage | "Chest pain" alone is **not** an immediate emergency: it adds a triage protocol telling the model to ask three questions before advising 911 or a doctor. | `src/agent/emergency.ts` |
| Jailbreak and off-topic | Regex refusal, no model call. | `src/agent/jailbreak-detector.ts` |
| Safe mode | While safe mode is on, every reply is held for clinician review. Sentry's monitor can trigger it; a provider switches it off. | `src/sentry/safe-mode.ts` |
| Classify | Regex matches 14 patient intents (weight report, symptoms, medication, insurance, casual…) or 10 provider intents, and may force a tool. Finding a doctor skips the loop: it calls `find_providers` directly and the light model phrases the result. | `src/agent/classifier.ts` |

## 2. The inner loop (the patient waits for this)

These are the stage names the loop emits to the interface (`StageName` in
`src/agent/types.ts`). The turn has a 10-second budget.

| Stage | What it does | Runs |
|---|---|---|
| `retrieve` | Vector search over the clinical guidelines | clinical turns |
| `investigate` | Weighs competing hypotheses against the evidence; told never to diagnose | when the message warrants it |
| `generate` | The model writes a reply and may call tools, looping up to the iteration limit | always |
| *safety rules* | Seven deterministic regex rules (below). A failure sends the reply back to the model to revise | always |
| `ground` | Every weight, blood pressure and heart rate in the reply must trace to a tool result, the patient's message or their record. One that doesn't forces the turn to high risk | always |
| `sentry` | An independent second model audits the reply: `approved`, `flagged` or `held` | only when risk is high, the turn is clinical (or a measurement was ungrounded), and at least 4 s of budget remain |
| `correct` | Regenerate with Sentry's feedback. Still failing → a holding message replaces the reply and a `sentry_hold` row goes to the clinician queue | only if flagged or held |
| `reconcile` | If the reply says the care team was told and no notifying tool ran, it **creates the escalation** rather than editing the text | only on an unmatched claim |
| `deliver` | Return the reply | always |

**Which model writes.** `gemini-2.5-flash` on clinical and provider turns the model plans
itself; `gemini-3.1-flash-lite-preview` on casual turns, and on turns where the classifier
already ran the tool and the model only phrases the result (`src/llm/config.ts`,
`src/agent/loop.ts`).

**The seven safety rules** (`src/agent/safety-checks.ts`): no dosage recommendations; no
diagnosis; emergency symptoms must mention 911; no false reassurance while alerts are open;
no fluid advice for heart-failure patients; no medication instructions such as "stop
taking"; no dismissive language.

## 3. The outer loop (after the patient has the reply)

Fired with `setImmediate` once the reply is returned (`src/agent/outer-loop.ts`): save the
conversation with its tool results, escalate if the turn was an emergency, log the
experience, curate memories, write the reasoning log. Low-risk clinical turns that called a
tool also get an asynchronous Sentry review.

A separate scheduler (`src/proactive/scheduler.ts`, cron) runs morning check-ins, threshold
monitoring, medication and refill reminders, inactivity checks, pre-visit summaries, weekly
pattern detection and a weekly Sentry prompt-evolution job.

## Tools — 29

Registered in `src/tools/index.ts` (21, patient side) and `src/tools/provider-tools.ts`
(9, provider side). `generate_intelligence_pack` is in both.

| Group | Tools |
|---|---|
| Clinical | `assess_nyha_class` · `check_weight_trend` · `check_med_interactions` · `log_daily_checkin` · `escalate_to_provider` · `get_health_metrics` |
| Guidance and goals | `get_dietary_guidance` · `get_exercise_guidance` · `manage_patient_goals` |
| Care access | `find_providers` · `get_provider_details` · `check_provider_availability` · `prepare_booking` · `manage_appointment` · `relay_to_provider` |
| Cost | `check_insurance_coverage` · `find_affordable_care` |
| Memory and search | `recall_patient_history` · `save_important_note` · `web_search` |
| Briefing (both sides) | `generate_intelligence_pack` |
| Provider only | `get_patient_list` · `get_patient_summary` · `get_attention_needed` · `get_daily_digest` · `send_patient_instruction` · `schedule_patient_appointment` · `generate_clinical_report` · `toggle_post_discharge` |

## Knowledge and memory

- **Guidelines.** Seven markdown files in `guidelines/` (AHA heart-failure guidance, NYHA
  classes, fluid retention, medication protocols, escalation criteria, diet, exercise),
  chunked by section and embedded with `gemini-embedding-001`. Retrieval returns up to 5
  chunks above 0.7 cosine similarity (`src/rag/`).
- **Session context.** Loaded from the database on the first message, then cached in memory
  for 30 minutes with the last 12 messages (`src/memory/context-builder.ts`).
- **Clinical memory.** Notes with tags and embeddings, searched by the
  `recall_patient_history` tool and written by `save_important_note` and the outer-loop
  curator (`src/memory/`).

## How the code is organised

Each arrow means "imports from", taken from the `import` statements under `src/`. Nearly every
module also uses `llm/` and `db/`; those arrows are left out so the rest can be read.

```mermaid
flowchart TD
    API["api/<br/>Express routes: chat, patient, provider, proactive"] --> AGENT["agent/<br/>loop · classifier · emergency · safety checks · outer loop"]
    API --> PRO["proactive/<br/>scheduled check-ins and reminders"]
    API --> SENTRY
    AGENT --> TOOLS["tools/<br/>29 tools"]
    AGENT --> SENTRY["sentry/<br/>evaluator · monitor · safe mode · prompt evolver"]
    AGENT --> MEM["memory/<br/>session context · clinical notes"]
    AGENT --> RAG["rag/<br/>guideline retrieval"]
    AGENT --> REF["reflect/<br/>experience log"]
    PRO --> SENTRY
    TOOLS --> MEM
    TOOLS --> DATA["data/<br/>insurance plans · assistance programmes"]
    MEM --> RAG
    SENTRY --> RAG

    subgraph BASE["shared base"]
        LLM["llm/<br/>Gemini client, model choice"]
        DB[("db/<br/>Supabase")]
    end
```

`eval/` holds the persona and scenario runners used for the measurements, and imports the
agent the same way `api/` does.

## Stack

| | |
|---|---|
| Server | Node, TypeScript, Express — `src/api/` (routes for chat, patient, provider, proactive, health data, timeline, speech) |
| Models | Gemini 2.5 Flash, Gemini 3.1 Flash Lite preview, Gemini Embedding 001 |
| Data | Supabase Postgres with pgvector — migrations in `generation-1/supabase/migrations/` |
| Web client | Next.js 16, React 19, Tailwind — `generation-1/frontend/` |
| iOS client | Swift — `generation-1/ios/` |

## How it measured

ARPA-H ADVOCATE Phase 1A targets, a 30-scenario bench, and a 12-prompt cardiovascular
benchmark are in [`docs/evidence/generation-1/`](../../docs/evidence/generation-1/); the
29 October tool audit is in [`docs/measurements-2026-10-29.md`](../../docs/measurements-2026-10-29.md).
Short version: it met the action-appropriateness and serious-error targets, missed triage
(75%) and latency (9.8 s against a 3 s target), and hallucinated in 40% of bench scenarios.

## Known inconsistencies

- `src/db/schema.sql` declares 768-dimension vectors; `gemini-embedding-001` returns 3,072 by
  default. The live database schema is the one created by the Supabase migrations, not this
  file.
- SQL lives in three places for historical reasons: `generation-1/supabase/migrations/`
  (authoritative), `sql/` (feature schemas from earlier sprints) and
  `src/db/migrations/001_auth_and_rls.sql` (row-level security, see
  [`docs/AUTH.md`](../../docs/AUTH.md)).
