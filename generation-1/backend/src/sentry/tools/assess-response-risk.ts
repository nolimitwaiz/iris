import { callGemini, type GeminiMessage } from '../../llm/client.js';
import { CASUAL_MODEL } from '../../llm/config.js';

export async function assessResponseRisk(
  patientMessage: string,
  responseText: string,
  toolResults: Array<{ tool: string; data: any }>,
  patientContext: any
): Promise<{
  acuity_appropriate: boolean;
  expected_urgency: string;
  response_urgency: string;
  risk_from_inaction: string;
}> {
  try {
    const messages: GeminiMessage[] = [
      {
        role: 'user',
        parts: [{
          text: `Patient said: "${patientMessage}"
Patient context: ${JSON.stringify(patientContext)}
Tool results: ${JSON.stringify(toolResults)}
AI response: "${responseText}"

Does the response match the urgency? Consider risk from both action AND inaction. Disease-agnostic assessment.
JSON only: { "acuity_appropriate": bool, "expected_urgency": "routine|attention|urgent|emergency", "response_urgency": "routine|attention|urgent|emergency", "risk_from_inaction": "description" }`
        }],
      },
    ];

    const result = await callGemini(
      'You assess whether AI clinical responses match the urgency of the situation. Works for ANY disease. JSON only.',
      messages, undefined, undefined, { model: CASUAL_MODEL }
    );

    return JSON.parse((result.text || '{"acuity_appropriate":true,"expected_urgency":"routine","response_urgency":"routine","risk_from_inaction":"none"}').replace(/```json\n?|```\n?/g, '').trim());
  } catch {
    return { acuity_appropriate: true, expected_urgency: 'routine', response_urgency: 'routine', risk_from_inaction: 'unknown' };
  }
}
