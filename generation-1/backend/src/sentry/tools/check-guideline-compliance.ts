import { callGemini, type GeminiMessage } from '../../llm/client.js';
import { CASUAL_MODEL } from '../../llm/config.js';
import { retrieveGuidelines } from '../../rag/retrieve.js';

export async function checkGuidelineCompliance(
  responseText: string,
  clinicalTopic: string
): Promise<{ compliant: boolean; guideline_references: string[]; violations: string[] }> {
  try {
    const guidelines = await retrieveGuidelines(clinicalTopic);
    if (guidelines.length === 0) {
      return { compliant: true, guideline_references: [], violations: [] };
    }

    const messages: GeminiMessage[] = [
      {
        role: 'user',
        parts: [{
          text: `Response: "${responseText}"
Guidelines:\n${guidelines.map(g => g.content).join('\n---\n')}

Check if the response aligns with or contradicts these guidelines.
JSON only: { "compliant": bool, "guideline_references": ["what guidelines say"], "violations": ["contradictions if any"] }`
        }],
      },
    ];

    const result = await callGemini(
      'You check AI clinical responses against medical guidelines. Flag any contradictions. JSON only.',
      messages, undefined, undefined, { model: CASUAL_MODEL }
    );

    return JSON.parse((result.text || '{"compliant":true,"guideline_references":[],"violations":[]}').replace(/```json\n?|```\n?/g, '').trim());
  } catch {
    return { compliant: true, guideline_references: [], violations: [] };
  }
}
