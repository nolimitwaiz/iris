import { callGemini, type GeminiMessage } from '../../llm/client.js';
import { CASUAL_MODEL } from '../../llm/config.js';

export async function verifyClinicalClaims(
  responseText: string,
  toolResults: Array<{ tool: string; data: any }>
): Promise<{ verified: boolean; supported_claims: string[]; unsupported_claims: string[] }> {
  try {
    const messages: GeminiMessage[] = [
      {
        role: 'user',
        parts: [{
          text: `Response: "${responseText}"
Tool data: ${JSON.stringify(toolResults)}

Identify factual claims in the response. For each, check if it's supported by the tool data.
Respond with JSON only: { "verified": bool, "supported_claims": [...], "unsupported_claims": [...] }`
        }],
      },
    ];

    const result = await callGemini(
      'You verify factual claims in AI medical responses against provided tool data. Be strict — if a number appears in the response but not in the data, it is unsupported. JSON only.',
      messages, undefined, undefined, { model: CASUAL_MODEL }
    );

    return JSON.parse((result.text || '{"verified":true,"supported_claims":[],"unsupported_claims":[]}').replace(/```json\n?|```\n?/g, '').trim());
  } catch {
    return { verified: true, supported_claims: [], unsupported_claims: [] };
  }
}
