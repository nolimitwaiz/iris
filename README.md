# Iris

**An agent that works for the patient, not the hospital.**

Iris handles the paperwork side of being ill — bills, denials, prior authorisation, refills,
records requests, discharge, benefits, appointments — and it is built so that one specific
lie is impossible to tell.

> Nothing is spoken or shown unless it resolves to a live ledger fact with provenance, or to
> an action with a receipt — enforced at the moment of output, identically for voice and
> screen, with or without a language model.

Agents report success for work they did not do. In published analyses of agent benchmarks
this is the largest single failure class: 45–48% of failures on tau2-bench, 75.8% on
AppWorld. Iris is shaped around making that class unrepresentable rather than unlikely.

## Start here

| If you want | Go to |
|---|---|
| **The idea, with no agent background** | [What Iris is](docs/WHAT_IS_IRIS.md), part one: what an agent is, the two-agent design, why it changed, Eve, ARPA-H |
| Both architectures, drawn | [The two generations](#two-generations) below, then [generation one in detail](generation-1/backend/ARCHITECTURE.md) and [generation two in detail](docs/HOW_IT_WORKS.md) |
| Where everything lives | [Repository layout](#repository-layout) below, then the [repository map](docs/REPOSITORY_MAP.md) |
| Why generation two is shaped this way | [Architecture](docs/ARCHITECTURE.md): modules, data model, an action's life |
| The numbers | [Evidence](docs/EVIDENCE.md): every measured result, and what has not been measured |
| The limits | [Known limitations](docs/KNOWN_LIMITATIONS.md) |
| To run it | [Getting started](docs/GETTING_STARTED.md) |
| Every document, with a reading order | [docs/](docs/) |

## Repository layout

```mermaid
flowchart LR
    ROOT["iris/"] --> G1["generation-1/<br/>model-led clinical agent<br/>April–July 2026"]
    ROOT --> DOCS["docs/<br/>explanations · evidence · figures"]
    ROOT --> G2["generation-2/<br/>state-led rebuild<br/>October 2026"]
    G1 --> G1B["backend/<br/>agent loop · 29 tools · Sentry"]
    G1 --> G1F["frontend/<br/>patient and provider web app"]
    G1 --> G1I["ios/<br/>Swift client"]
    G1 --> G1S["supabase/<br/>database migrations"]
    G2 --> G2S["src/<br/>ledger · kernel · receipts · claim checker"]
    G2 --> G2W["web/<br/>generated surfaces · voice"]
    G2 --> G2T["test/ · scenarios/<br/>28 tests · patient transcripts"]
```

| Folder | What is in it | Start with |
|---|---|---|
| [`docs/`](docs/) | Every explanation, the evidence, and the figures | [docs/README.md](docs/README.md) |
| [`generation-1/backend/`](generation-1/backend/) | The model-led agent: loop, classifier, 29 tools, Sentry, retrieval, memory, scheduler | [ARCHITECTURE.md](generation-1/backend/ARCHITECTURE.md) |
| [`generation-1/frontend/`](generation-1/frontend/) · [`ios/`](generation-1/ios/) · [`supabase/`](generation-1/supabase/) | Its web app, Swift client and database migrations | [generation-1/README.md](generation-1/README.md) |
| [`generation-2/src/`](generation-2/src/) | The state-led engine, no dependencies | [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) |
| [`generation-2/web/`](generation-2/web/) | Its client, which can also run the whole engine in the browser | [web/README.md](generation-2/web/README.md) |

## Two generations

Telling them apart explains most of this repository. They are not rival versions — the second
was built because of what the first one taught. Click a drawing for the detail behind it.

<table>
<tr>
<th width="50%">Generation one: model-led, with a supervising agent</th>
<th width="50%">Generation two: state-led, the model is optional</th>
</tr>
<tr>
<td valign="top"><a href="generation-1/backend/ARCHITECTURE.md"><img src="docs/figures/generation-1-pipeline.svg" alt="Generation one: regex routing, a nine-stage inner loop with four output checks including the Sentry evaluator, and an asynchronous outer loop"></a></td>
<td valign="top"><a href="docs/HOW_IT_WORKS.md"><img src="docs/figures/generation-2-pipeline.svg" alt="Generation two: input, safety floor, understand, ledger, situations, decision kernel, actions with receipts, commitments, surfaces, and the claim checker as the last gate"></a></td>
</tr>
</table>

**Generation one** — [`generation-1/`](generation-1/) · [architecture](generation-1/backend/ARCHITECTURE.md)
A heart-failure agent for patients and their providers. A regex classifier routes each message
in about a millisecond. The inner loop retrieves guidelines, weighs hypotheses, lets Gemini plan
the turn with 29 tools, and then runs four checks on what the model produced: deterministic
safety checks, a grounding check that every measurement traces to a tool result, an independent
**Sentry** evaluator that can hold an answer for a clinician, and a reconcile step that creates
the escalation if the answer claimed one that never happened. An outer loop writes the record
afterwards. Node, TypeScript, Supabase, Next.js, Swift.
*Model-led: the model picks the tools and writes the sentences, then four checks run on it.*

**Generation two** — [`generation-2/`](generation-2/) · [how it works](docs/HOW_IT_WORKS.md)
A rebuild with no dependencies that runs offline. A ledger of facts with provenance and
bi-temporal supersession, a decision kernel that chooses to act, ask one question, or wait,
actions that are never "done" without a receipt, interfaces generated from ledger ids, and a
79-line claim checker as the output gate. *State-led: the model is optional and never in
charge.*

```
cd generation-2 && npm test        # 28 tests, offline, no API key, about one second
```

## What is measured

The decision kernel was run against two policy baselines on a frozen protocol — 5 seeds,
5,000 test episodes each, 2,000 bootstrap draws, 11,396,875 integrity checks with 0 failures.
Pooled mean paired loss difference: **−0.04278** [−0.04442, −0.04106] against a reactive
baseline, **−0.00567** [−0.00638, −0.00490] against a myopic one. Both met the registered
strict-improvement criterion in five of five seeds.

Read honestly: beating a baseline that never looks ahead is worth about 7.5 times beating one
that looks ahead a single step. **Looking one step ahead buys most of the benefit.**

<img src="docs/figures/kernel-effects-compared.svg" width="640" alt="The two pooled effects on one shared scale: the gain over the reactive baseline is about seven and a half times the gain over the myopic baseline">

Per-seed plots for both baselines are in [Evidence](docs/EVIDENCE.md).

What has **not** been measured: any head-to-head against another agent product, the claim
checker on a public agent benchmark, anything clinical. No patients, no pilot, nobody outside
the project has used it. [Evidence](docs/EVIDENCE.md) states all of this in full.

## Where it came from, and what comes next

Iris was written for ARPA-H's ADVOCATE programme (ARPA-H-SOL-26-142), which asked for a
patient-facing heart-failure agent (TA1) and a supervisory agent to oversee it (TA2). Solution
summaries for both were submitted on 27 February 2026, as Iris Core and Iris Sentinel;
generation one is that two-agent system, with Sentinel running as **Sentry**.

**Eve** is the planned next piece: a small model of Iris's own that answers one question,
*is this claim supported by its evidence?*, fast and cheaply enough to check every reply.
It is designed and not yet trained. See [What Iris is](docs/WHAT_IS_IRIS.md#eve).

## History

This repository replaces four — `iris-project`, `iris-clinical-agent`, `iris-original` and
the first `iris`. It holds the prototype only; the earlier prototypes, the grant submission,
the risk service and the research lanes are kept in a separate private archive rather than
deleted. See [CONSOLIDATION.md](docs/CONSOLIDATION.md).

## Not a medical device

No triage, no dose changes, no automatic emergency action. The safety floor shows a fixed
public script and a call button the person presses. Iris never dials.
