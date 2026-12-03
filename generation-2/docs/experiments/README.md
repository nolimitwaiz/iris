# Experiments and records

Everything here is reproducible offline and silently. Nothing makes a sound, nothing trains a model.

## Where things are

| Path | What |
|---|---|
| `2026-10-04/tests.txt` | Full test output: 28 tests, 28 pass |
| `2026-10-04/typecheck.txt` | TypeScript check of all sources (empty = no errors) |
| `2026-10-04/scenario-transcripts.txt` | Readable transcripts of every patient problem, with the decision kernel's choice and timing per turn |
| `../research/2026-10-02_findings.md` | The research behind the design: generative UI, patient problems, offline intelligence, novelty check, the startup landscape |
| `../sessions/2026-10-02_iris2-build-and-strategy.zip` | The full chat, including every sub-agent's transcript (not committed to git; local only) |

## Reproduce

```bash
cd generation-2
node --test test/*.test.ts            # tests
node scenarios/run.ts                 # transcripts (add a name to filter, e.g. `bill`)
../generation-1/backend/node_modules/.bin/tsc -p tsconfig.json   # type check
```

## Log

| Date | Experiment | Result |
|---|---|---|
| 2026-09-21 | Live 12-turn probe of the old Iris backend (in-memory, Gemini) | 9 of 12 fine. Three failures: missed plan escalation on "swollen + 3 lb since yesterday"; 47 s canned reply to "is my weight trending up"; claimed "I've alerted your care team" with no tool run. Now regression tests, listed in [EVIDENCE](../../../docs/EVIDENCE.md). |
| 2026-10-02 | Iris 2 regressions for those three failures | All three fixed and kept as tests in `test/agent.test.ts`. |
| 2026-10-02 | Decision kernel: complementary-evidence case from the Jev write-up | Two-step plan found at expected loss 0.10 where a greedy policy defers at 0.30; certified by bounds. `test/core.test.ts`. |
| 2026-10-02 | Six more patient problems added by a build agent | 10 new tests; 28 total pass. |
| 2026-10-04 | Full re-run for this record | 28/28 pass, type check clean, per-turn time 0.1–25 ms on an M5 Pro, offline. |
