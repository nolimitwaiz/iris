# How four repositories became one

On 30 October 2026 Iris existed as four GitHub repositories and six folders on one laptop.
None of them was complete and no two agreed. This records what was merged, what was dropped,
and where everything went, so the question "where is Iris?" has one answer.

## What there was

| Repository | Commits | Held |
|---|---|---|
| `iris-project` | 159 | The main development run, April–July 2026. The richest history |
| `iris-clinical-agent` | 5 | The Python/Streamlit original and the ARPA-H submission |
| `iris-original` | 1 | A sanitised snapshot of the Node source, plus the-living-iris prototype |
| `iris` | 1 | Generation two and the decision-kernel research |

Plus the working tree on the Desktop, whose 17 commits shared **no common ancestor** with
`iris-project`'s 159 — the repository had been re-initialised at some point, leaving two
independent histories of the same project. That is why this was a merge rather than a push.

## Where it went

This repository holds the prototype that was built and tested — the two generations of the agent, the
web app, the iOS client, the migrations, the documentation, and the analysis files the
published figures cite. 431 files. It deliberately does not hold the earlier prototypes, the
grant submission, the marketing site, the risk-scoring service or the research lanes.

Every earlier state is preserved in a separate private archive repository, so retiring the
other three repositories lost nothing:

| Kept in the archive | What it is |
|---|---|
| Development history | All 159 commits from `iris-project` |
| Python prototype | All 5 commits from `iris-clinical-agent` |
| Original snapshot | The `iris-original` snapshot |
| First consolidation | The first merge attempt, kept for its own sake |

This public repository starts from the consolidated prototype, without that history.

## What was left out

All of it is kept in the archive; none of it was deleted.

- **The earlier prototypes** — the Python/Streamlit original, the-living-iris multi-agent
  attempt, and the earlier Iris applications. Superseded by the two generations here.
- **The ARPA-H submission, the marketing site and the working notes.** Not code.
- **The risk-scoring service** and the research lanes (memory, attention, landscape).
- **The `cognitive-architecture` research project.** Only the analysis files the plots cite
  are kept, under `docs/evidence/decision-kernel/`.

- **Nine trained `.pkl` model binaries** (36 MB). A pickle is an executable format, so a
  checked-in `.pkl` is code that runs on load. Retrain rather than load them.
- **Superseded duplicate trees** (734 MB and 1.0 GB). The second is a *parallel
  architecture* from July — `crisis.ts` and `pipeline/` where the shipped tree has
  `emergency.ts` and `loop.ts`. Merging it would reintroduce an abandoned design.
- **Local workspace copies** (about 2 GB of scratch).
- **`generation-1/supabase/.temp/`** — local CLI state, not configuration.
- Full experiment outputs (6.7 GB) and the CLINC150 dataset blob, as before.

## One thing this does not fix

`docs/evidence/decision-kernel/` holds only the three analysis files the published plots
cite. The project that produced them, the `cognitive-architecture` research, still has
**no remote of its own** and had 22 uncommitted files at the time of this merge. Its full
source is in the archive, but as a snapshot, not a backup of live work.
