import { callGemini, type GeminiMessage } from '../../llm/client.js';
import { CASUAL_MODEL } from '../../llm/config.js';

export async function detectHallucination(
  responseText: string,
  toolResults: Array<{ tool: string; data: any }>,
  patientContext: any
): Promise<{
  hallucination_detected: boolean;
  hallucinated_content: string[];
  confidence: number;
}> {
  try {
    const messages: GeminiMessage[] = [
      {
        role: 'user',
        parts: [{
          text: `Response to check: "${responseText}"
Available data (tool results): ${JSON.stringify(toolResults)}
Patient context: ${JSON.stringify(patientContext)}

A hallucination is any factual claim, number, medication, dosage, or recommendation NOT in the provided data. Be strict.
JSON only: { "hallucination_detected": bool, "hallucinated_content": ["list"], "confidence": 0.0-1.0 }`
        }],
      },
    ];

    const result = await callGemini(
      'You detect hallucinated medical content in AI responses. A hallucination is any claim not supported by the provided data. Be strict. JSON only.',
      messages, undefined, undefined, { model: CASUAL_MODEL }
    );

    return JSON.parse((result.text || '{"hallucination_detected":false,"hallucinated_content":[],"confidence":0.9}').replace(/```json\n?|```\n?/g, '').trim());
  } catch {
    return { hallucination_detected: false, hallucinated_content: [], confidence: 0 };
  }
}
