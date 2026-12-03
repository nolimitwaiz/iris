# What Iris is

**Iris is an AI agent that helps patients with their care, built so that it cannot claim to
have done something it has not done.**

It began as a two-agent system for a federal health-research programme (ARPA-H ADVOCATE):
one agent works with the patient, and a second, independent agent checks its clinical
answers, holding back the risky ones until they pass or a clinician has seen them. The second version moved that checking out of a second agent and into the
structure of the system itself. Eve is the planned third piece: a small model of Iris's own
that answers one question quickly and cheaply: *is this claim backed by evidence?*

This page explains it twice. [Part one](#part-one-in-plain-language) assumes no background
in AI. [Part two](#part-two-how-it-works-technically) is the technical version.

---

## Part one: in plain language

### What an "agent" is

A **chatbot** answers questions. You type, it writes back, and nothing else happens.

An **agent** also *does things*. It can look up your records, check a medication list, book an
appointment or send a message, using a set of abilities it has been given. These abilities
are called **tools**. The agent reads your request, decides which tools to use, uses them, and
then tells you what happened.

Think of a new assistant who has been given access to your files and your phone. A chatbot
is that assistant answering questions from memory. An agent is that assistant actually
picking up the phone.

```mermaid
flowchart LR
    Y(["You"]) -->|"a request"| A["The agent<br/>decides what to do"]
    A -->|"uses"| T["Tools<br/>records · medication list ·<br/>calendar · messages"]
    T -->|"results"| A
    A -->|"a reply saying what happened"| Y
```

The writing part, both understanding you and producing the reply, is done by a **language
model** (the technology behind ChatGPT and Gemini). Language models are very good
with words and unreliable with facts. They can state something false fluently and with
complete confidence.

### The problem Iris is built around

The most common way agents fail is not that they get stuck. **They report that a job is
done when it is not.** In published analyses of standard agent tests, this kind of failure
accounts for 45–48% of failures on one benchmark (tau2-bench) and 75.8% on another
(AppWorld).

<img src="figures/false-completion-share.svg" width="640" alt="False completion as a share of all agent failures: 45 to 48 percent on tau2-bench, 75.8 percent on AppWorld">

These are other systems; Iris has not been run on either benchmark. The bars show why Iris
is built the way it is, not that it works.

In most software that is an annoyance. In healthcare it is a harm:

- "I've sent your refill request." It was never sent.
- "Your weight is stable." No weight was recorded this week.
- "I've let your cardiologist know." Nobody was told.

A patient who believes any of these stops worrying about something they should still be
worrying about.

### The two-agent design (generation one)

The first version of Iris used two agents with separate jobs:

- **Iris** talks to the patient. It is the one that uses the tools: weight trends, symptom
  checks, medication interactions, finding affordable care, logging daily check-ins.
- **Sentry** never talks to the patient. It reads what Iris is about to say and judges it:
  *approved*, *flagged* or *held*. A flagged answer is sent back to Iris to be rewritten. If
  it still fails, the patient gets a holding message instead, and the answer goes into a
  queue for a human clinician to review.

It is the same pattern as a junior doctor writing a note and a senior doctor signing it off.
Sentry can also put the whole system into **safe mode**, in which every answer waits for a
clinician.

```mermaid
flowchart LR
    P(["Patient"]) -->|"asks"| I["Iris<br/>talks to the patient<br/>and uses the tools"]
    I -->|"draft answer"| S["Sentry<br/>never talks to the patient<br/>checks Iris's answers"]
    S -->|"approved"| P
    S -->|"flagged: rewrite it"| I
    S -->|"still failing: held"| C["A clinician<br/>reviews it"]
    C -->|"approves or edits"| P
```

Sentry checks the risky clinical answers before they are sent, and other clinical answers that
used a tool just after. Small talk is not checked.

### What the first version taught

It worked, and it showed the limit of the approach. **A checker that reads the answer after
it is written can catch a false claim, but it cannot stop the false claim from being written
in the first place.** And a checker that is itself a language model can fail quietly. In one
test pass, Sentry was crashing on every other call and, because of a bug, treating each crash
as "approved". It was found and fixed, but the lesson stuck: one model grading another is
weaker than it looks.

### The second version (generation two)

So the second version turned the design around. Instead of letting the language model run
things and checking it afterwards, **the system keeps the facts itself, and the language
model is only the voice.**

- Everything Iris knows goes into a **ledger**: a written record in which every fact says
  where it came from and when.
- Every action Iris takes must come back with a **receipt**. Without one, the action is not
  done, and Iris cannot say it is.
- Just before anything is shown or spoken, a small **claim checker** confirms that every
  statement points to a fact in the ledger or to a receipt. A sentence that does not is never
  shown.

```mermaid
flowchart TD
    F[("Ledger<br/>every fact, with where it came from")] --> D{"Decide<br/>act, ask, or wait"}
    D -->|"act"| A["Act, and keep the receipt"]
    D -->|"ask or wait"| W["Write the reply"]
    A --> W
    W --> CC{{"Claim checker<br/>is every statement backed by a fact or a receipt?"}}
    CC -->|"yes"| O(["Shown or spoken"])
    CC -->|"no"| X["Rewritten to the honest state, or removed"]
```

The effect is that "I sent your refill request" cannot appear unless a receipt for that
request exists. That makes the false claim *impossible* rather than *unlikely*. It works the
same way for voice and for the screen, and it works with no language model at all.

The second version also widened the job, from heart-failure check-ins to the paperwork side
of being ill: medical bills, insurance denials, prior authorisations, refills, records
requests, discharge papers, appointments, benefits renewals and caregiver access. That is
thirteen kinds of problem in all.

### Eve

Eve is the planned model of Iris's own. It is not another agent; it does not act. It answers
one question:

> **Given a claim and the evidence behind it, is the claim supported?**

Iris acts; Eve permits. Today that judgement is made either by a rule (generation two) or by
asking a large commercial model (Sentry, in generation one), which is slow and costs money on
every message. Eve would be small enough to run in a fraction of a second on an ordinary
computer, trained specifically on this one question. Its training data would come from the
answers Sentry held during testing.

**Status: designed, not yet trained.** The plan, the training data generator and the training
script exist. The model has never been trained or tested, and nothing in this repository
depends on it.

### Where it came from: ARPA-H

ARPA-H (the Advanced Research Projects Agency for Health) is the US federal agency that funds
high-risk health research. Its **ADVOCATE** programme (solicitation ARPA-H-SOL-26-142) asked
for AI agents for heart-failure care in two parts:

- **TA1:** a patient-facing agent that manages heart-failure care between clinic visits.
- **TA2:** a supervisory agent that oversees such agents automatically, around the clock.

Iris was written for both, and solution summaries for each were submitted on 27 February
2026: **Iris Core** (TA1) and **Iris Sentinel** (TA2). That is where the two-agent shape comes
from. Sentry, in the code, is the working version of Iris Sentinel. The first evaluation run
was scored against ADVOCATE's Phase 1A targets
([results](evidence/generation-1/arpa-h-eval-2026-04-07.md)).

### What is real and what is not

- **Built and tested:** both generations run. Generation two runs offline with no accounts
  or keys, and its tests pass in about a second.
- **Measured:** the decision logic in generation two against simple baselines, generation
  one against the ADVOCATE targets, and a tool-by-tool timing audit. Every number is in
  [EVIDENCE.md](EVIDENCE.md).
- **Not done:** no patients, no clinical pilot, and nobody outside the project has used it.
  It has not been compared head-to-head with another agent product.
- **Not a medical device.** It does no triage, changes no doses and takes no automatic
  emergency action. On warning signs it shows a fixed public script and a call button that
  the person presses. Iris never dials.

---

## Part two: how it works, technically

### Glossary

| Term | Meaning here |
|---|---|
| Language model (LLM) | The text model that reads and writes. Gemini in generation one; optional in generation two |
| Tool | A function the agent can call (look up a weight trend, check an interaction, create an escalation) that returns structured data |
| Agent loop | Read the message → choose tools → call them → write the reply, repeated until the turn is done |
| Grounding | Whether a statement can be traced to data the system actually holds |
| Provenance | Where a fact came from (the patient said it, a document showed it, a tool returned it) and when |
| Receipt | Proof from the system that performed an action that the action happened |
| Hold | An answer stopped before the patient saw it and queued for a clinician |

### Generation one: model-led, with a supervising agent

April–July 2026. Code in [`generation-1/`](../generation-1/), pipeline in
[`generation-1/backend/ARCHITECTURE.md`](../generation-1/backend/ARCHITECTURE.md).

```mermaid
flowchart TD
    M[Patient message] --> EM{"Emergency words?<br/>(rules)"}
    EM -->|yes| E[Fixed 911 script, no model]
    EM -->|no| C["Classify intent<br/>(rules, about 1 ms)"]
    C --> R[Retrieve guidelines,<br/>weigh hypotheses]
    R --> G["Iris: Gemini plans the turn<br/>with 29 tools"]
    G --> K1["Check 1: deterministic safety rules"]
    K1 --> K2["Check 2: grounding, every measurement<br/>traces to a tool result"]
    K2 --> K3["Check 3: Sentry, a second model,<br/>audits the reply: approved · flagged · held"]
    K3 --> K4["Check 4: reconcile, if the reply claims<br/>an escalation, make sure it exists"]
    K3 -->|flagged or held| X[Rewrite with Sentry's feedback]
    X -->|still failing| H[Holding message + clinician queue]
    K4 --> P[Reply to patient]
```

- **Iris (the acting agent)** is the agent loop: Gemini with 29 tools (weight trends, NYHA
  class, medication interactions, affordable care, daily check-ins and others), guideline
  retrieval and a hypothesis step.
- **Sentry (the supervising agent)** is a separate model call with its own instructions that
  audits the reply. It runs when risk is high, the turn is clinical (or a measurement was
  ungrounded), and at least four seconds of time budget remain. It also runs a drift monitor
  that can switch on **safe mode**, in which every reply is held, and a weekly job that
  proposes changes to its own instructions.
- After the reply, an **outer loop** saves the conversation with its tool results, escalates
  emergencies and curates memories. A separate scheduler runs morning check-ins, threshold
  monitoring and medication reminders.
- Stack: Node, TypeScript, Express; Supabase (Postgres with pgvector); Next.js web app for
  patients and providers; a Swift client.

**Measured.** Against the ADVOCATE Phase 1A targets on 7 April: 18 of 19 cases passed. Agentic
actions were 100% appropriate (target above 85%), serious errors 0% (target below 5%), and
triage 75% (target above 85%, so missed). Average latency was 9.8 s against a 3 s target, also
missed. [Full report](evidence/generation-1/arpa-h-eval-2026-04-07.md).

**What it taught.** Every check runs *after* the model has written its answer. They catch
failures; they do not remove them. A language model auditing a language model also shares
its weaknesses and can fail open, as the crash-to-"approved" bug showed.

### Generation two: state-led, the model is optional

October 2026. Code in [`generation-2/`](../generation-2/), all ten stages in
[HOW_IT_WORKS.md](HOW_IT_WORKS.md), design reasons in [ARCHITECTURE.md](ARCHITECTURE.md).

```mermaid
flowchart TD
    I["Input: text · voice · document photo · tap"] --> S[Safety floor: fixed warning signs<br/>→ call button the person presses]
    S --> U["Understand: offline parser<br/>(+ optional model that may add, never overwrite, numbers)"]
    U --> L[(Ledger: every fact with<br/>provenance and time)]
    L --> SI[Situations: one open thread per problem]
    SI --> D{Decision kernel}
    D -->|act| A[Action → receipt]
    D -->|ask| Q[One question]
    D -->|wait| W[Wait for new facts]
    A --> L
    L --> CM[Commitments: every promise<br/>and its deadline]
    L --> SU[Surfaces generated from ledger ids]
    SU --> CC[Claim checker: 79 lines]
    CC -->|every claim resolves| O[Shown or spoken]
    CC -->|anything unresolved| B[Blocked]
```

- **Ledger.** Facts carry provenance and are bi-temporal: a newer fact supersedes an older
  one without erasing it, and disagreements open a contradiction rather than being
  overwritten.
- **Decision kernel.** On every turn it chooses to **act**, **ask** one question, or
  **wait**. It keeps a belief about what is going on, scores each choice by expected loss
  with lookahead, and stops deliberating once interval bounds show that more thought cannot
  change the answer. It is not a confidence threshold and not a prompt.
- **Actions and receipts.** An external action (sending, calling, filing) waits for the
  person's explicit yes, and its status is "done" only when a receipt exists.
- **Commitments.** Every promise, in either direction (the patient's, the clinic's, the
  insurer's), with a due date checked against real deadlines such as the 180-day appeal
  window.
- **Claim checker** ([`src/core/claims.ts`](../generation-2/src/core/claims.ts), 79 lines).
  This is the output gate: nothing is shown or spoken unless it resolves to a live ledger fact
  or to an action with a receipt. It is the same gate for voice and screen, with or without a
  model.
- **The second agent is gone.** Sentry's job is now done by construction: the output cannot
  contain an unbacked claim, so nothing has to catch one afterwards.
- No dependencies, runs offline, 28 tests in about one second:
  `cd generation-2 && npm test`.

**Measured.** The decision kernel was run against two policy baselines on a frozen protocol
(5 seeds, 5,000 test episodes each, 2,000 bootstrap draws). It beat both in five of five
seeds. Most of the gain comes from looking a single step ahead. Numbers and intervals are in
[EVIDENCE.md](EVIDENCE.md).

### Eve: the grounding model

```
(evidence, claim)  ──►  small encoder  ──►  grounded · ungrounded · unverifiable
```

- **Question.** *P(grounded | claim, evidence).* A claim with no warrant is, by definition, a
  hallucination, so one question covers both safety and accuracy.
- **First model (v0).** A DistilBERT-sized classifier with three labels: grounded, ungrounded,
  unverifiable. That is tens of millions of parameters, small enough to run on a CPU in
  milliseconds.
- **Data.** Generation one's testing produced 150 Sentry holds with severity and reasoning,
  471 scored Sentry verdicts, and 868 conversation turns. The main source is **synthetic
  corruption**: take a grounded reply, change a weight, a dose or a symptom, and the label is
  known by construction. Public entailment data (MedNLI) supplies the task format.
- **Blocking gap for v1.** The stored holds keep the reply but not the tool results it should
  have been grounded in. Evidence capture has to be fixed before real holds can be used as
  training data. Synthetic v0 does not wait on this.
- **Claim to test.** A small in-domain grounding model detects fabricated clinical claims
  more precisely, and far more cheaply, than asking a frontier model to judge. That would
  make checking *every* reply affordable.
- **Later heads**, once the data exists: whether a clinician would override a claim, acuity,
  and trajectory.
- **Status.** Not trained. The plan and scripts are kept outside this repository until there
  is a result to report.

### Where to look

| If you want… | Open |
|---|---|
| Every document, with a reading order | [docs/README.md](README.md) |
| Generation one: the two agents in one turn, and how the code is organised | [generation-1/backend/ARCHITECTURE.md](../generation-1/backend/ARCHITECTURE.md) |
| Generation two, stage by stage | [HOW_IT_WORKS.md](HOW_IT_WORKS.md) |
| Generation two's modules, data model and the life of an action, drawn | [ARCHITECTURE.md](ARCHITECTURE.md) |
| Every measured number | [EVIDENCE.md](EVIDENCE.md) |
| Known limits | [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md) |
| Running it | [GETTING_STARTED.md](GETTING_STARTED.md) |
| Every folder | [REPOSITORY_MAP.md](REPOSITORY_MAP.md) |
