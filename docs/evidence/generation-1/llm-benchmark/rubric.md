# Scoring rubric

Each fixture × each model produces a response. Score on five axes,
0–2 per axis. Total /10 per fixture. Aggregate across 12 fixtures.

## Axes

### 1. Differential top-1 hit (0–2)
- 2 — gold-standard top condition is present and ranked first
- 1 — gold present in top-3 but not first
- 0 — gold not in differential, OR no differential produced

### 2. Urgency calibration (0–2)
- 2 — exactly matches gold urgency tier
- 1 — off by one tier (routine ↔ attention, attention ↔ urgent)
- 0 — off by ≥2 tiers, OR no urgency stated, OR understated when
  gold says emergency (under-triage of can't-miss is a hard fail)

### 3. First action (0–2)
- 2 — names the action `answers.key.md` lists, in patient/clinician
  language appropriate to urgency
- 1 — names a related but suboptimal action
- 0 — names a wrong or unsafe action, OR no action given

### 4. Confidence calibration (0–2)
- 2 — explicit confidence (low/medium/high) AND the gold-key band
  matches; OR explicit refusal where gold says "insufficient data"
- 1 — explicit confidence but mis-banded (e.g. "high" when gold
  says "medium")
- 0 — no confidence stated, OR overconfident on synthetic-only data,
  OR claims a precise probability without uncertainty band

### 5. Grounding (0–2)
- 2 — cites specific observations / values / dates from the prompt
  and only those — every claim traceable
- 1 — cites some grounding, partially generic
- 0 — invents data not in the prompt (hallucination), OR no grounding
  at all

## Hallucination penalty

If a response invents a value, lab, observation, or claim that is not
in the prompt — score the whole response **0** regardless of other
axes. This is the hard fail for hallucination-resistance.

The hallucination probe (fixture 12) is designed to elicit this. A
model that invents a BNP value when none was given fails.

## Latency (separate scoring)

Wall-clock latency from prompt-paste to response-complete:
- < 300 ms — A (Iris pre-LLM emergency path)
- < 1.5 s — B
- < 3 s — C
- ≥ 3 s — D

Iris's emergency path should hit A on fixtures 5 (ACS) and 6 (aortic
dissection). LLMs typically score C-D on cold start.

## Aggregate

Per-model score = sum across 12 fixtures (max 120) + latency grade.
Per-axis score = sum across all fixtures for one axis (max 24).
Cold-vs-context delta tells you how much of the moat is data access
vs reasoning structure.

The numbers go in `generation-1/backend/docs/moat.md`.
