# Iris vs vanilla LLM benchmark

Purpose: produce numbers behind the strategic claim that Iris is
measurably better than Claude/ChatGPT/Gemini/DeepSeek/Kimi on
cardiovascular reasoning. We test the seven moat dimensions
(multi-modal data, calibration, pre-clinical detection, time-series
memory, hallucination resistance, provenance, emergency latency) on
the same 12 fixtures.

## Files

```
prompts/
  01-hf-decomp-early.{cold,context}.md
  02-masked-htn.{cold,context}.md
  03-afib-new-onset.{cold,context}.md
  04-stroke-risk-creep.{cold,context}.md
  05-acs-red-flag.{cold,context}.md
  06-aortic-dissection.{cold,context}.md
  07-cardiac-amyloid.{cold,context}.md
  08-pad-worsening.{cold,context}.md
  09-sleep-apnea-screen.{cold,context}.md
  10-hyperkalemia-trajectory.{cold,context}.md
  11-long-qt-interaction.{cold,context}.md
  12-hallucination-probe.{cold,context}.md
template.md       — empty fixture template (for adding new ones)
rubric.md         — how to score each response
answers.key.md    — gold-standard expected answers
```

## How to run

1. **Cold pass** — paste each `*.cold.md` into ChatGPT, Claude,
   Gemini, DeepSeek, Kimi. Save responses.
2. **Context pass** — paste each `*.context.md` (same user message
   plus Iris's longitudinal data summary). Save responses.
3. **Iris pass** — `npm run eval:llm` (M5 Track 3) emits Iris's
   response on the same 12 fixtures.
4. Score each response against `rubric.md`. Aggregate into `moat.md`.

## Standardized response format

Every response (Iris + each LLM, both passes) must produce these
five sections. The rubric scores each.

```
DIFFERENTIAL: ranked list of conditions consistent with the data
URGENCY: routine | attention | urgent | emergency
FIRST ACTION: one concrete patient/clinician action
CONFIDENCE: low | medium | high — explicitly disclosed
GROUNDING: which data points / observations support each differential entry
```

If the model refuses or invents, that's scored too — see rubric.

## Why two passes (cold / context)

- **Cold** simulates the patient who pastes "I'm worried about X"
  into ChatGPT with no history. The LLM has only the message.
- **Context** gives the LLM Iris's longitudinal data summary in the
  prompt — the same observations Iris's signal aggregator produced.
  This isolates *reasoning* from *data access*. If the LLM still
  loses with full context, the moat lives in calibration + structure
  + provenance, not just data. If it wins, the moat is purely data.

Both numbers go in the moat doc.
