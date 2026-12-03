import { db } from '../db/supabase.js';
import type { GeminiMessage } from '../llm/client.js';

export async function loadConversation(patientId: string, limit = 20): Promise<GeminiMessage[]> {
  const history = await db.getConversationHistory(patientId, limit);

  return history.map(turn => ({
    role: turn.role === 'user' ? 'user' as const : 'model' as const,
    parts: [{ text: turn.content }],
  }));
}

export interface ToolInvocation {
  tool: string;
  args?: unknown;
  data?: unknown;
}

/**
 * Persists a turn, including what Iris actually *did*.
 *
 * `conversations` has had tool_name / tool_args / tool_result columns all along, and
 * saveConversationTurn has always accepted them — but no call site ever passed them. Result:
 * 868 conversations and **zero** recorded tool invocations, while tools were demonstrably
 * firing on every clinical turn.
 *
 * That gap is not cosmetic. The record of which action the agent chose, on what evidence,
 * is the one asset here that scale elsewhere cannot reproduce — a physiological corpus does
 * not contain it. Without this the system throws its own decisions away as it makes them.
 */
export async function saveConversation(
  patientId: string,
  userMessage: string,
  irisResponse: string,
  tools: ToolInvocation[] = [],
): Promise<void> {
  await db.saveConversationTurn(patientId, 'user', userMessage);

  // Between the question and the answer, in the order they ran, so the sequence stays
  // reconstructable rather than becoming an unordered set of names.
  for (const t of tools) {
    if (!t?.tool) continue;
    await db.saveConversationTurn(
      patientId,
      'function',
      `[tool] ${t.tool}`,
      t.tool,
      t.args ?? null,
      t.data ?? null,
    );
  }

  await db.saveConversationTurn(patientId, 'model', irisResponse);
}
