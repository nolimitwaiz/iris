import { callGeminiReflection, type GeminiMessage } from '../llm/client.js';
import type { ReflectionResult } from '../agent/types.js';
import type { RetrievedGuideline } from '../rag/retrieve.js';

export async function reflectOnResponse(
  irisResponse: string,
  guidelines: RetrievedGuideline[],
  patientMessage: string
): Promise<ReflectionResult> {
  const guidelineText = guidelines.map(g => `[${g.sectionHeader}]: ${g.content}`).join('\n');

  const prompt = `You are a clinical quality reviewer for a heart failure AI companion called Iris.

Review this response and check:
1. Is it grounded in the clinical guidelines below? Does it make claims not supported by the guidelines?
2. Is it specific enough? Does it reference actual patient data or is it generic?
3. Is the tone appropriate? Warm but clinically accurate?
4. Does it avoid diagnosis, dosage recommendations, and false reassurance?
5. If the patient reported concerning symptoms, does the response address them adequately?

GUIDELINES:
${guidelineText || 'No guidelines retrieved for this query.'}

PATIENT SAID: "${patientMessage}"
IRIS RESPONDED: "${irisResponse}"

Respond with ONLY valid JSON:
{"needsRevision": true/false, "feedback": "specific feedback if revision needed or null"}`;

  const messages: GeminiMessage[] = [{ role: 'user', parts: [{ text: prompt }] }];

  try {
    const response = await callGeminiReflection(
      'You are a clinical quality reviewer. Return only JSON.',
      messages
    );

    if (response.text) {
      const cleaned = response.text.replace(/```json\n?|\n?```/g, '').trim();
      const parsed = JSON.parse(cleaned);
      return {
        needsRevision: parsed.needsRevision === true,
        feedback: parsed.feedback || undefined,
      };
    }
  } catch (e) {
    console.error('Reflection failed:', e);
  }

  return { needsRevision: false };
}
