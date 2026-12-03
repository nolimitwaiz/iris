# Measurements — 29 October 2026

Recorded during a tool-by-tool audit of the first-generation agent (`generation-1/backend/`). These are
the numbers plotted in [`figures/generation-1-latency-fixes.svg`](figures/generation-1-latency-fixes.svg).

## Method and its limits

Each operation was called through the running agent on a local machine (M5 Pro) against the
live Supabase instance, timed end to end from request to response. Single runs, not averaged;
no network contention; a warm database. They are honest observations of a real system, not a
benchmark — a repeat run will not reproduce these figures to the decimal, and the point of
each pair is the order of magnitude, not the digits.

"Before" is the behaviour as found. "After" is the same call once the cause was fixed.

## Latency

| Operation | Before | After | The actual cause |
|---|---|---|---|
| Provider briefing | 26.9 s | 0.59 s | One `getRecentCheckIns` query per patient instead of one batched query for all of them |
| Two-model concurrency | 51,471 ms | 1,814 ms | A single rate limiter shared across two models, so the fast model queued behind the slow one. Now one limiter per model |
| `get_daily_digest` | 21 s | 1.6 s | Same N+1 pattern as the briefing |
| Provider query | timed out at 30 s, returned a canned fallback | 4.4 s, returned a real answer | `TIMEOUT_MS` was consumed by forced tool calls before the first model call. The deadline now refreshes after tools |

None of these were model problems. All four were database access patterns or deadline
accounting.

## Tool audit

29 of 29 tools answered, including all of the tools that write. Three apparent failures
during the audit turned out to be wrong arguments in the test harness rather than broken
tools — `provider_name` passed where the schema wants `provider_id`, `note` where the tool
wants `content`, and `action: 'list'` where it wants `'list_active'`. Worth recording
because the first reading of that audit would have reported three working tools as broken.

One real defect was found this way: `find_providers` discarded the id returned by
`upsertProvider` and always emitted `id: null`, which made three provider tools unreachable
in practice despite each one passing in isolation.

## Instrumentation

868 stored conversations carried zero recorded tool invocations, while tools fired on
essentially every clinical turn. Tool calls, arguments and results are now persisted as
conversation turns.

## Access control

A role bypass was reproduced: a request with an invalid bearer token was silently downgraded
to a patient session rather than rejected. With `REQUIRE_AUTH=true` the same request returns
401. The row-level security migration in `generation-1/supabase/` has not yet been run against the live
database, and until it has, the anon key is a read pass over patient rows.
