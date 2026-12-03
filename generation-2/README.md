# Iris 2

An agent that works for the patient — not the hospital, not the insurer. It reads your bills and letters, fights denials, tracks prior authorizations, unsticks refills, prepares appointment and records requests, turns discharge papers into a checklist, handles Medicaid renewals, FSA receipts and hospital financial assistance, helps family caregivers get access, runs your daily care-plan check, and keeps track of every promise anyone makes you. Thirteen problem types in all. It never says something is done unless it is.

It is complete with **no API keys and no network**. The same engine runs on a server or entirely inside a browser tab. A language model, if you configure one, only helps it read messy text and chat; it is never in charge of a number, a decision or an action.

```bash
node src/server/main.ts              # http://localhost:4747  (offline unless a key is set)
node --test test/*.test.ts           # 28 tests, silent, in-memory, ~1 s
node scenarios/run.ts                # readable transcripts of every patient problem
node scenarios/run.ts bill           # just the bill scenarios
```

Zero dependencies. Node 24 runs the TypeScript directly; the server strips types to serve the same files to the browser. Open the page with `?mute=1` to disable all audio and the microphone. Voice is off until you turn it on.

## How it works

<a href="../docs/HOW_IT_WORKS.md"><img src="../docs/figures/generation-2-pipeline.svg" width="640" alt="The Iris pipeline, ten stages from input to output; blue outlines mark the three places the system can refuse"></a>

Each stage is explained in [How it works](../docs/HOW_IT_WORKS.md). How the folders below
depend on one another, the data model, and the life of an action are drawn in
[Architecture](../docs/ARCHITECTURE.md).

| Folder | What it is |
|---|---|
| `src/core` | types, append-only store, ledger, actions + receipts, claim checker, SHA-256 |
| `src/kernel` | the decision kernel (Bayes update, bounded value-of-information planning, certification) |
| `src/situations` | patient problems as data: hypotheses, evidence, losses, how to act |
| `src/language` | offline parser, document reader, optional model providers |
| `src/capabilities` | letters, call scripts, care-team messages, reminders, calendar files |
| `src/knowledge` | emergency script, care-plan defaults, OTC label warnings, deadlines and rights, each cited |
| `src/ui` | refs resolution and the spoken projection |
| `src/agent/iris.ts` | the orchestrator |
| `web/` | the client: generative surfaces, dot-field orb, voice (muted by default), on-device mode |

## The invariant

**Nothing is spoken or shown unless it resolves to a live ledger fact with provenance, or to an action with a receipt — enforced at the moment of output, identically for voice and screen, with or without a language model.**

That is the part we believe is new. The pieces each have prior art, and we build on them:
receipts for agent actions (NabaOS, arXiv 2603.10060, checks claims after the fact; Agent Receipts spec),
bi-temporal memory with supersession (Graphiti/Zep; Governed Shared Memory, arXiv 2606.24535),
health-specific provenance tags (Veritas-RPM, arXiv 2604.16081),
value-of-information decisions (Horvitz 1999; POMDP dialogue managers),
declarative generative UI (Google A2UI, Vercel json-render).
Agent "false success" — claiming completion the environment does not show — is 45–76% of failures in recent agent benchmarks (arXiv 2606.09863). Here it cannot be expressed.

## What Iris will not do

It does not diagnose, does not judge how serious a symptom is, and does not tell anyone to start, stop or change a medicine. Care-plan rules come from the clinician (or a clearly labelled common default) and Iris only replays them. Emergency words show the same public warning signs to everyone, with a button the person presses. The rest — bills, appeals, refills, appointments, records, paperwork, reminders and promises — is administrative and self-management support, outside FDA device rules under the January 2026 guidance. This is a design position, not legal advice.

## Measured (2 Oct 2026, M5 Pro, offline)

- Every turn: 0.1–25 ms. No network calls.
- The three failures from the old system's live probe are regression tests and pass: the missed escalation on "swollen + 3 lb since yesterday", the 47-second canned answer to "is my weight trending up", and the fabricated "I've alerted your care team" on an appointment request.

## Not done yet

- No real connectors (fax, email, telephony, FHIR, pharmacy). External actions stop at "ready for you to send", by design, until one is configured.
- Photos: documents are read from text (pasted or OCR'd). On-device OCR is not bundled.
- Situation models use hand-set likelihoods and losses. They are validated as probability models, not against outcomes.
- Voice was not tested with a real microphone in this build.
