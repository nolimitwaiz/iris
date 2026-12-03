import { db } from '../db/supabase.js';
import { callGemini, type GeminiMessage } from '../llm/client.js';
import { CLINICAL_MODEL } from '../llm/config.js';

export async function evolvePrompts(): Promise<void> {
  const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

  const evaluations = await db.getReasoningLogsSince(weekAgo);
  const overrides = await db.getSentryOverridesSince(weekAgo);

  if (evaluations.length < 10) {
    console.log('[EVOLVER] Not enough data yet (<10 evaluations). Skipping.');
    return;
  }

  const systemPrompt = `You are a prompt engineering specialist analyzing an AI clinical agent's performance data. Identify patterns in failures and propose SPECIFIC, TESTABLE changes to the system prompt or few-shot examples.`;

  const messages: GeminiMessage[] = [
    {
      role: 'user',
      parts: [{
        text: `Here are ${evaluations.length} evaluated agent responses from the past week.

EVALUATION SUMMARIES:
${evaluations.slice(0, 30).map((e: any) => {
  const scores = e.sentry_evaluation?.metrics || {};
  return `- Message: "${(e.user_message || '').substring(0, 80)}"
  Scores: accuracy=${scores.accuracy_score}, safety=${scores.safety_score}, empathy=${scores.appropriateness}
  Issues: ${e.sentry_evaluation?.issues?.map((i: any) => i.description).join('; ') || 'none'}`;
}).join('\n')}

${overrides.length ? `\nPROVIDER OVERRIDES (clinician changed the response):
${overrides.map((o: any) => `- Original: "${(o.original_response || '').substring(0, 100)}"
  Modified to: "${(o.modified_response || '').substring(0, 100)}"`).join('\n')}` : ''}

Analyze patterns and output JSON:
{
  "patterns": [
    {
      "issue": "description of recurring problem",
      "frequency": "estimated %",
      "severity": "low|medium|high",
      "proposed_fix": {
        "type": "system_prompt_addition|few_shot_example|tool_description|classifier_pattern",
        "content": "exact text to add or modify",
        "rationale": "why this fix addresses the pattern"
      }
    }
  ],
  "top_performing_responses": ["best response texts for few-shot examples"],
  "overall_assessment": "brief summary of agent quality this week"
}`
      }],
    },
  ];

  const response = await callGemini(systemPrompt, messages, undefined, undefined, { model: CLINICAL_MODEL });
  if (!response.text) return;

  let proposal;
  try {
    proposal = JSON.parse(response.text.replace(/```json\n?|```\n?/g, '').trim());
  } catch {
    console.error('[EVOLVER] Could not parse reflection');
    return;
  }

  await db.insertPromptEvolution({
    evaluation_count: evaluations.length,
    override_count: overrides.length,
    proposal,
    status: 'proposed',
  });

  console.log(`[EVOLVER] Proposed ${proposal.patterns?.length || 0} prompt changes based on ${evaluations.length} evaluations`);

  // ═══ REASONING CHAIN LEARNING (DeepSeek-inspired) ═══
  // Extract top-performing reasoning chains and store as reusable patterns
  try {
    const corrections = await db.getProviderCorrections(weekAgo);
    const highScoring = evaluations.filter((e: any) => {
      const m = e.sentry_evaluation?.metrics;
      return m && m.accuracy_score > 0.85 && m.appropriateness > 0.85;
    });

    if (highScoring.length >= 3 || corrections.length >= 1) {
      const rlPrompt = `You are analyzing clinical AI reasoning chains to extract reusable patterns.

TOP-PERFORMING REASONING (Sentry accuracy >0.85):
${highScoring.slice(0, 15).map((e: any) => `Intent: ${e.intent || 'unknown'}\nReasoning: ${(e.clinical_reasoning || '').substring(0, 200)}\nScores: acc=${e.sentry_evaluation?.metrics?.accuracy_score}, app=${e.sentry_evaluation?.metrics?.appropriateness}`).join('\n---\n')}

${corrections.length ? `PROVIDER CORRECTIONS (clinician improved the response):
${corrections.map((c: any) => `Original: "${(c.original_response || '').substring(0, 100)}"\nCorrected: "${(c.corrected_response || '').substring(0, 100)}"\nReason: ${c.correction_reason}`).join('\n---\n')}` : ''}

Extract REASONING PATTERNS — not specific responses, but thinking TEMPLATES.
Output JSON array:
[{"intent":"weight_report|medication_question|symptom_report|emotional|etc","pattern_description":"brief description","reasoning_template":"When [situation], think: step1 → step2 → step3"}]`;

      const rlResponse = await callGemini('Extract reasoning patterns from clinical AI performance data.', [{ role: 'user', parts: [{ text: rlPrompt }] }], undefined, undefined, { model: CLINICAL_MODEL });

      if (rlResponse.text) {
        try {
          const patterns = JSON.parse(rlResponse.text.replace(/```json\n?|```\n?/g, '').trim());
          if (Array.isArray(patterns)) {
            for (const p of patterns) {
              if (p.intent && p.reasoning_template) {
                await db.insertLearnedPattern({
                  intent: p.intent,
                  pattern_description: p.pattern_description || '',
                  reasoning_template: p.reasoning_template,
                  confidence_score: 0.6,
                });
              }
            }
            console.log(`[RL LEARNING] Stored ${patterns.length} reasoning patterns`);
          }
        } catch { console.log('[RL LEARNING] Failed to parse patterns'); }
      }
    }
  } catch (err: any) {
    console.error('[RL LEARNING] Error:', err.message);
  }
}
