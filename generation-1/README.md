# Generation one — the clinical agent

A heart-failure care agent for patients and their providers, built April–July 2026.
A regex classifier routes each message, Gemini plans the turn with 29 tools, and four checks
run on what the model wrote before the patient sees it.

**Start with [`backend/ARCHITECTURE.md`](backend/ARCHITECTURE.md)** — one diagram and the
whole pipeline, checked against the code.

| Folder | What it is |
|---|---|
| [`backend/`](backend/) | The agent: loop, classifier, 29 tools, Sentry evaluator, retrieval, memory, scheduler. Node, TypeScript, Express |
| [`frontend/`](frontend/) | Patient and provider web app. Next.js, React, Tailwind |
| [`ios/`](ios/) | Swift client |
| [`supabase/`](supabase/) | Database migrations (Postgres with pgvector) |

Its evaluations are in [`docs/evidence/generation-1/`](../docs/evidence/generation-1/).
What it taught — that checks running after the model has written catch failures without
removing them — is why [`generation-2/`](../generation-2/) exists.

It needs a Supabase project and a Gemini API key to run; generation two needs neither.
