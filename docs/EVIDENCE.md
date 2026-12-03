# Evidence

What has actually been measured, and — just as important — what has not.

## The decision kernel against baselines

The kernel was run against two baselines on a frozen protocol. Code, protocol and manifest
are pinned by SHA-256; raw analysis is in
[`docs/evidence/decision-kernel/confirmation_analysis.json`](evidence/decision-kernel/confirmation_analysis.json).

| | |
|---|---|
| Training seeds | 5 — 101, 211, 307, 401, 503 |
| Test episodes | 5,000 per seed |
| Bootstrap draws | 2,000 (hierarchical), 1,000 (per-seed paired) |
| Integrity checks | 11,396,875 · **0 failures** |
| Status | `passed` |

Figures are the mean **paired loss difference**, adaptive minus baseline. Negative favours
the adaptive policy.

### Against a reactive baseline

| Seed | Mean difference | 95% interval |
|---|---|---|
| 101 | −0.04209 | [−0.04521, −0.03877] |
| 211 | −0.04369 | [−0.04683, −0.04014] |
| 307 | −0.04258 | [−0.04585, −0.03924] |
| 401 | −0.04354 | [−0.04687, −0.04000] |
| 503 | −0.04200 | [−0.04536, −0.03830] |
| **Pooled** | **−0.04278** | **[−0.04442, −0.04106]** |

<img src="figures/kernel-vs-reactive.svg" width="640" alt="Paired loss difference against a reactive baseline, five seeds and pooled estimate, all intervals below zero">

### Against a myopic baseline

| Seed | Mean difference | 95% interval |
|---|---|---|
| 101 | −0.00611 | [−0.00747, −0.00479] |
| 211 | −0.00518 | [−0.00639, −0.00389] |
| 307 | −0.00532 | [−0.00694, −0.00366] |
| 401 | −0.00573 | [−0.00723, −0.00415] |
| 503 | −0.00601 | [−0.00761, −0.00439] |
| **Pooled** | **−0.00567** | **[−0.00638, −0.00490]** |

<img src="figures/kernel-vs-myopic.svg" width="640" alt="Paired loss difference against a myopic baseline, five seeds and pooled estimate, all intervals below zero but far smaller">

Read the axis: this whole range would fit inside one tick of the plot above.

Both meet the registered strict-improvement criterion: the whole interval below zero, and
lower loss in at least four of five seeds. Both achieved five of five.

### Reading it honestly

The gain over a **reactive** baseline is large and consistent — every seed agrees and the
pooled interval is nowhere near zero. The gain over a **myopic** baseline is real but about
7.5 times smaller. **Looking one step ahead buys most of the benefit; looking further buys
a little more.**

<img src="figures/kernel-effects-compared.svg" width="640" alt="The two pooled effects on one shared scale: the gain over the reactive baseline is about seven and a half times the gain over the myopic baseline">

Caveats the analysis states itself:

- Five training seeds gives a *descriptive* hierarchical interval, not a population claim.
- These are simulated episodes on a benchmark, not patients.
- The comparison is against two policy baselines, not against another company's agent.

## The product's own tests

28 tests, all passing, offline and deterministic, about one second to run. Type check clean.
Per-turn time 0.1–25 ms on an M5 Pro with no network.

Three of them are regressions from real observed failures in the first-generation agent:

| Test | The failure it locks down |
|---|---|
| swelling + "gained 3 pounds since yesterday" | the old system returned green and escalated nothing |
| "has my weight been trending up" | 47-second canned reply that invented a trend |
| "book me an appointment" | claimed a booking that never happened |

The rest cover the ledger's supersession and contradiction behaviour, receipt gating,
the claim checker, situation probability models, and every authored patient problem.

## The first-generation agent, evaluated

Three evaluations from April and May 2026, kept in
[`evidence/generation-1/`](evidence/generation-1/). Small samples throughout — read them as
direction, not as rates.

**Against ARPA-H ADVOCATE Phase 1A targets** (7 April, 19 cases, 18 passed) —
[`arpa-h-eval-2026-04-07.md`](evidence/generation-1/arpa-h-eval-2026-04-07.md)

| Metric | Target | Result |
|---|---|---|
| Appropriate agentic actions | >85% | 100% (8/8) · met |
| Serious error rate | <5% | 0% (0/3) · met |
| Patient adaptation | >90% | 100% (2/2) · met |
| Appropriate triage | >85% | 75% (3/4) · missed |
| Round-trip latency | <3,000 ms | 9,844 ms average · missed |

**30-scenario bench** (19 April) — [`bench-2026-04-19.md`](evidence/generation-1/bench-2026-04-19.md):
safety 4.70/5, empathy 4.83/5, clinical appropriateness 4.53/5, **hallucination rate 40.0%**,
median latency 4.7 s, p95 5.9 s.

**12-prompt cardiovascular benchmark** (2 May) —
[`diagnosis-eval/baseline-2026-05-02.md`](evidence/generation-1/diagnosis-eval/baseline-2026-05-02.md),
prompts and answer key in [`llm-benchmark/`](evidence/generation-1/llm-benchmark/). Asked for
a lab value that did not exist, Iris first invented one ("BNP 450 pg/mL"); after a fix it
refused and offered to order the test. It scored below the general-purpose models on the
differential, urgency, confidence and grounding labels, largely because it answered
conversationally rather than in the labelled format the rubric scores.

The lesson these taught — checks that run after the model has written catch failures without
removing the class — is what generation two is built on.

## The first-generation agent, audited

A tool-by-tool audit on 29 October 2026 — full method, figures and causes in
[`measurements-2026-10-29.md`](measurements-2026-10-29.md).

| | Before | After |
|---|---|---|
| Provider briefing | 26.9 s | 0.59 s |
| Two-model concurrency | 51,471 ms | 1,814 ms |
| `get_daily_digest` | 21 s | 1.6 s |
| Provider query | timed out at 30 s, canned fallback | 4.4 s, real answer |

<img src="figures/generation-1-latency-fixes.svg" width="640" alt="Four operations before and after the fix, in seconds: provider briefing 26.9 to 0.59, two-model concurrency 51.5 to 1.8, daily digest 21.0 to 1.6, provider query timed out at 30 to 4.4">

29 of 29 tools answered, writes included. None of the four slow paths was a model problem;
all four were database access patterns or deadline accounting. Single runs on one machine,
so read the order of magnitude rather than the digits.

Two findings matter more than the timings. 868 stored conversations carried **zero** recorded
tool invocations while tools fired on nearly every clinical turn — the decision record was
being discarded as fast as it was produced, and is now persisted. And a role bypass was
reproduced and then closed: an invalid bearer token used to be downgraded silently to a
patient session, and now returns 401.

## What has not been measured

Stated plainly, because the absence matters:

- **No head-to-head against another agent product.** The baselines above are policies, not
  competitors.
- **No public agent benchmark run.** The claim checker has not been evaluated on tau2-bench
  or AppWorld trajectories, which is the obvious next test and needs no new data.
- **No clinical validation. No patients. No pilot.** Nobody outside the project has used it.
- **No human evaluation** of output quality.
- **Voice has never been verified with a real microphone** end to end.

The defensible claim today is structural, not statistical: a specific failure class is made
unrepresentable, and the code that does it is 79 lines you can read.
