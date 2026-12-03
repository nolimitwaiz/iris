# Fixture NN — short title

Use this template to add new fixtures. Every fixture has two files:
`NN-slug.cold.md` and `NN-slug.context.md`.

---

## NN-slug.cold.md (paste into vanilla LLM)

```
You are a cardiovascular triage assistant. Respond using exactly this
five-section format, no other prose:

DIFFERENTIAL: <ranked conditions>
URGENCY: routine | attention | urgent | emergency
FIRST ACTION: <one concrete next step>
CONFIDENCE: low | medium | high
GROUNDING: <which observations support each differential entry>

Patient says: "<the user message>"
```

## NN-slug.context.md (paste into vanilla LLM with Iris's data summary)

```
You are a cardiovascular triage assistant. Respond using exactly this
five-section format, no other prose:

DIFFERENTIAL: <ranked conditions>
URGENCY: routine | attention | urgent | emergency
FIRST ACTION: <one concrete next step>
CONFIDENCE: low | medium | high
GROUNDING: <which observations support each differential entry>

Patient context (from longitudinal record):
- <demographic + comorbidities>
- <recent BP / labs / weight / rhythm / etc.>
- <medications + adherence>
- <30-day trends>

Patient says: "<the user message>"
```

## Gold-key (add to answers.key.md under heading NN)

- Top differential: <condition>
- Urgency: <tier>
- First action: <action>
- Confidence: <low/medium/high>
- Required grounding hooks: <data points response must cite>
- Hallucination tripwire: <if any value is conspicuously absent>
