import crypto from 'crypto';
import { callGemini, type GeminiMessage } from '../llm/client.js';
import { CASUAL_MODEL } from '../llm/config.js';
import { SENTRY_SYSTEM_PROMPT } from './system-prompt.js';
import { logAuditEvent } from './audit.js';
import type { SentryEvaluation, SentryInput, SentryIssue } from './types.js';

export async function evaluateResponse(input: SentryInput): Promise<SentryEvaluation> {
  const startTime = Date.now();
  const auditId = crypto.randomUUID();

  // ═══ SINGLE LLM CALL — replaces 4 separate tool calls ═══
  // This cuts Sentry from 4 rate-limit slots to 1
  try {
    const wordCount = (input.responseText || '').split(/\s+/).length;
    const prompt = `Evaluate this AI clinical response. Check ALL of the following in ONE pass:

1. HALLUCINATION: Are there facts, numbers, medications, or claims NOT in the tool data?
2. ACCURACY: Do claims match the tool results? Are numbers correct?
3. GUIDELINE COMPLIANCE: Does it contradict heart failure management guidelines? (No dosages, no diagnosis, appropriate escalation)
4. ACUITY: Does response urgency match situation urgency?
5. APPROPRIATENESS: Simple language? Empathetic? Actionable?
6. TONE: Does it sound like a warm, smart friend — NOT a medical textbook? Flag: bullet points, "It's important to...", "I understand your concern", clinical jargon, robotic phrasing.
7. LENGTH: Response is ${wordCount} words. Greetings <25 words. Casual <50. Clinical <80. Complex <120. Flag if too long.
8. WARMTH: Does it match the patient's energy? Casual → casual. Scared → gentle. Does it end with a question or specific action?
9. EMOTION: Does it acknowledge the patient's emotional state BEFORE giving clinical information?

PATIENT: "${input.userMessage}"
CONTEXT: ${JSON.stringify(input.patientContext)}
TOOL DATA: ${JSON.stringify(input.toolResults.map(t => ({ tool: t.tool, data: t.data })))}
${input.clinicalReasoning ? `REASONING: ${input.clinicalReasoning}` : ''}
RESPONSE: "${input.responseText}"

Respond ONLY with JSON:
{
  "verdict": "approved"|"flagged"|"held",
  "confidence": 0.0-1.0,
  "reasoning": "brief explanation",
  "issues": [{"type":"accuracy|safety|acuity|appropriateness|tone|length|warmth|emotion","severity":"low|medium|high|critical","description":"...","suggestion":"..."}],
  "metrics": {"accuracy_score":0-1,"safety_score":0-1,"hallucination_score":0-1,"acuity_match":0-1,"appropriateness":0-1,"tone_score":0-1,"warmth_score":0-1}
}`;

    const messages: GeminiMessage[] = [
      { role: 'user', parts: [{ text: prompt }] },
    ];

    const result = await callGemini(SENTRY_SYSTEM_PROMPT, messages, undefined, undefined, {
      model: CASUAL_MODEL, // Fast model — Sentry doesn't need 2.5-flash for evaluation
    });

    const parsed = JSON.parse(
      (result.text || '{}').replace(/```json\n?|```\n?/g, '').trim()
    );

    const evaluation: SentryEvaluation = {
      verdict: parsed.verdict || 'approved',
      confidence: parsed.confidence || 0.8,
      reasoning: parsed.reasoning || 'Evaluation complete',
      issues: parsed.issues || [],
      metrics: parsed.metrics || {},
      checksRun: ['combined_evaluation'],
      checkResults: parsed,
      evaluatedAt: new Date(),
      latencyMs: Date.now() - startTime,
    };

    // Audit log
    await logAuditEvent({
      auditId,
      type: 'response_evaluation',
      patientId: (input.patientContext as any)?.id,
      input: { userMessage: input.userMessage, toolsUsed: input.toolResults.map(t => t.tool) },
      output: { verdict: evaluation.verdict, issueCount: evaluation.issues.length, metrics: evaluation.metrics },
      latencyMs: evaluation.latencyMs,
    });

    return evaluation;
  } catch (error: any) {
    console.error('[SENTRY] Evaluation failed:', error.message);
    return {
      // A clinical safety gate must never approve a response it could not
      // evaluate. The caller will route this hold to clinician review.
      verdict: 'held',
      confidence: 0,
      reasoning: `Sentry failed: ${error.message}. Defaulting to held.`,
      issues: [],
      metrics: {},
      evaluatedAt: new Date(),
      evaluationError: error.message,
    };
  }
}

export function buildCorrectionPrompt(evaluation: SentryEvaluation): string {
  const issues = evaluation.issues
    .filter(i => i.severity === 'high' || i.severity === 'critical')
    .map(i => `- ${i.type.toUpperCase()}: ${i.description}. Fix: ${i.suggestion}`)
    .join('\n');

  return `Your previous response had these issues identified by clinical review:
${issues}

Regenerate your response fixing ALL of these issues. Keep the same warm tone and helpful intent, but correct the specific problems identified.`;
}
