# Documentation

Everything a reader needs, in one folder. If you read only one page, read
[What Iris is](WHAT_IS_IRIS.md).

## A reading order

```mermaid
flowchart TD
    W["What Iris is<br/>plain language first, then technical"] --> Q{"Which generation?"}
    Q -->|"one: model-led, two agents"| G1["Generation one architecture<br/>one message, start to finish"]
    Q -->|"two: state-led"| H["How it works<br/>the ten stages"]
    H --> A["Architecture<br/>modules · data model · an action's life"]
    G1 --> E["Evidence<br/>every measured number"]
    A --> E
    E --> L["Known limitations<br/>what it will not do, and what is unfinished"]
```

| Step | Page | What it answers |
|---|---|---|
| 1 | [What Iris is](WHAT_IS_IRIS.md) | What an agent is, the problem, the two-agent design, why it changed, Eve, the ARPA-H origin |
| 2a | [Generation one architecture](../generation-1/backend/ARCHITECTURE.md) | How the model-led agent and its supervising agent, Sentry, handle one message |
| 2b | [How it works](HOW_IT_WORKS.md) | Generation two's ten stages, in order |
| 3 | [Architecture](ARCHITECTURE.md) | Why generation two is shaped this way: modules, data model, the life of an action |
| 4 | [Evidence](EVIDENCE.md) | Every measured result, with the plots, and what has not been measured |
| 5 | [Known limitations](KNOWN_LIMITATIONS.md) | Deliberate limits, kept separate from unfinished work |

## Everything else

| Page | What it is |
|---|---|
| [Repository map](REPOSITORY_MAP.md) | Every directory and module, drawn, and what was left out |
| [Getting started](GETTING_STARTED.md) | Running both generations |
| [Surfaces](SURFACES.md) | Rethinking the clinician's view in generation one (triage, not a longer list), and the defects building it exposed |
| [Auth](AUTH.md) | The plan for generation one's sign-in and row-level security |
| [Measurements, 29 October](measurements-2026-10-29.md) | The tool-by-tool audit of generation one |
| [Consolidation](CONSOLIDATION.md) | How four repositories became this one |
| [evidence/](evidence/) | The raw results behind the evidence page |
| [reference/](reference/) | Cardiology state model, competitive landscape, data-rights ledger |
| [review-2026-10-28.html](review-2026-10-28.html) | A review kept as it was written; its paths predate the current layout |

## Figures

The drawings are made in [`framework.html`](framework.html), a single designed page with all
of them and the text around them. GitHub shows HTML files as source, so each figure is also
exported as an image in [`figures/`](figures/) and used across these pages. After changing a
figure in `framework.html`, run `node docs/figures/export-figures.mjs`.

| Figure | Shows |
|---|---|
| [generation-1-pipeline](figures/generation-1-pipeline.svg) | Generation one: routing, the inner loop with its four checks, the outer loop |
| [generation-2-pipeline](figures/generation-2-pipeline.svg) | Generation two: ten stages, with the three places it can refuse |
| [kernel-vs-reactive](figures/kernel-vs-reactive.svg) | The decision kernel against a reactive baseline, per seed |
| [kernel-vs-myopic](figures/kernel-vs-myopic.svg) | The decision kernel against a myopic baseline, per seed |
| [kernel-effects-compared](figures/kernel-effects-compared.svg) | Both effects on one scale |
| [generation-1-latency-fixes](figures/generation-1-latency-fixes.svg) | Four slow paths in generation one, before and after |
| [false-completion-share](figures/false-completion-share.svg) | How often other agents claim work they did not do |
