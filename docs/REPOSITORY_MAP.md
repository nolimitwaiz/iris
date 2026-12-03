# Repository map

This repository holds the Iris prototype that was built and tested. Earlier repositories
were folded in and retired; anything not here is kept in a separate private archive rather
than gone.
See [CONSOLIDATION.md](CONSOLIDATION.md).

```mermaid
flowchart LR
    ROOT["iris/"] --> G1["generation-1/<br/>model-led · Apr–Jul 2026"]
    ROOT --> DOCS["docs/<br/>see the tables below"]
    ROOT --> G2["generation-2/<br/>state-led · Oct 2026"]

    G1 --> G1A["apps and data"]
    G1A --> F1["frontend/ · Next.js web app"]
    G1A --> F2["ios/ · Swift client"]
    G1A --> F3["supabase/ · migrations"]
    G1 --> G1B["backend/src/"]
    G1B --> B1["api/ · routes"]
    G1B --> B2["agent/ · loop, classifier, safety checks"]
    G1B --> B3["tools/ · 29 tools"]
    G1B --> B4["sentry/ · the supervising agent"]
    G1B --> B5["memory/ · rag/ · proactive/"]
    G1B --> B6["llm/ · db/ · Gemini and Supabase"]

    G2 --> G2S["src/"]
    G2S --> S1["agent/iris.ts · the orchestrator"]
    G2S --> S2["core/ · ledger, actions, receipts, claim checker"]
    G2S --> S3["kernel/ · act, ask or wait"]
    G2S --> S4["situations/ · 13 problem types"]
    G2S --> S5["language/ · knowledge/ · capabilities/ · ui/"]
    G2 --> G2A["around it"]
    G2A --> W1["web/ · the client"]
    G2A --> W2["test/ · 28 tests"]
    G2A --> W3["scenarios/ · patient transcripts"]
```

How the modules inside each generation depend on one another is drawn in
[generation one's architecture](../generation-1/backend/ARCHITECTURE.md#how-the-code-is-organised)
and [generation two's](ARCHITECTURE.md#how-the-modules-depend-on-each-other).

## Code

| Path | What it is |
|---|---|
| `generation-1/backend/` | Agent loop, classifier, 29 tools, Sentry evaluator, hypothesis engine, retrieval, memory, proactive scheduler. Node, TypeScript, Express |
| `generation-1/frontend/` | Patient and provider web app. Next.js, React, Tailwind |
| `generation-1/ios/` | Swift client |
| `generation-1/supabase/` | Database migrations. Row-level security is separate: `generation-1/backend/src/db/migrations/001_auth_and_rls.sql` |
| `generation-2/` | Ledger, decision kernel, actions and receipts, commitments, generated surfaces, claim checker. Node 24, no dependencies |

## Documentation

| Path | What it is |
|---|---|
| `docs/README.md` | Index of every document, with a reading order |
| `docs/framework.html` | **The visual overview**, as one designed page. GitHub shows it as source; download it and open it in a browser |
| `docs/figures/` | The same drawings as images, used across the docs, and the script that exports them |
| `docs/WHAT_IS_IRIS.md` | What Iris is, in plain language and technically: the two-agent design, generation two, Eve, the ARPA-H origin |
| `docs/HOW_IT_WORKS.md` | Generation two's ten stages, in order |
| `generation-1/backend/ARCHITECTURE.md` | Generation one's pipeline, checked against the code |
| `docs/ARCHITECTURE.md` | Why generation two is shaped the way it is |
| `docs/EVIDENCE.md` | Every measured number, and what has not been measured |
| `docs/evidence/generation-1/` | ARPA-H target evaluation, 30-scenario bench, 12-prompt cardiovascular benchmark |
| `docs/evidence/decision-kernel/` | The analysis JSON behind the kernel plots |
| `docs/measurements-2026-10-29.md` | The tool-by-tool audit of generation one |
| `docs/KNOWN_LIMITATIONS.md` | Deliberate limits, kept separate from unfinished work |
| `docs/GETTING_STARTED.md` | Running it |
| `docs/AUTH.md` | Google sign-in and the row-level security migration |
| `docs/SURFACES.md` | Rethinking the clinician's view in generation one, and the defects building it exposed |
| `docs/CONSOLIDATION.md` | What was merged, what was dropped, where the history is |
| `docs/review-2026-10-28.html` | The competitive and architectural review of 28 October, kept as written. Its paths predate the arrangement by generation |
| `docs/reference/` | Cardio state model, competitive landscape, data-rights ledger |

## History

This repository starts from the consolidated prototype. The development history of the four
earlier repositories is kept in the private archive, not here.

Files moved into `generation-1/` and `generation-2/` on 2 December 2026; before that they
sat at the top level (`backend/`, `frontend/`, `ios/`, `supabase/`, `iris2/`).

## Not here, and why

Left out to keep this repository to the prototype. All of it is kept in the private archive:

- The Python/Streamlit original, the multi-agent attempt, and earlier Iris applications —
  superseded.
- The ARPA-H submission and the marketing site — not code.
- The risk-scoring service and its nine trained `.pkl` binaries — a pickle is an executable
  format, so retrain rather than load one from version control.
- The decision-kernel research project, which is separate; only the analysis files the
  published plots cite are kept, under `docs/evidence/decision-kernel/`.
- The memory, attention and landscape research lanes.

Never in version control: full experiment outputs (6.7 GB), the CLINC150 dataset blob,
`node_modules/`, and every `.env`.
