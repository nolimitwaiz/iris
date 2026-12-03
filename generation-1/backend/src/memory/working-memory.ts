import { db } from '../db/supabase.js';
import { callGemini, type GeminiMessage } from '../llm/client.js';
import type { ConversationContext } from './types.js';

export async function loadConversationContext(patientId: string): Promise<ConversationContext> {
  // Load recent messages (current session)
  const history = await db.getConversationHistory(patientId, 20);
  const recentMessages: GeminiMessage[] = history.map(turn => ({
    role: turn.role === 'user' ? 'user' as const : 'model' as const,
    parts: [{ text: turn.content }],
  }));

  // Load previous session summary
  const summaries = await db.getSessionSummaries(patientId, 1);
  const lastSummary = summaries[0];
  const sessionSummary = lastSummary?.summary || null;
  const pendingFollowUps = lastSummary?.follow_up_items || [];

  return { sessionSummary, recentMessages, pendingFollowUps };
}

export async function saveMessage(patientId: string, role: string, content: string): Promise<void> {
  await db.saveConversationTurn(patientId, role, content);
}

export async function generateSessionSummary(patientId: string, toolsUsed: string[]): Promise<void> {
  const history = await db.getConversationHistory(patientId, 40);
  if (history.length < 4) return; // Too short for a summary

  const conversationText = history.map(t => `${t.role}: ${t.content}`).join('\n');

  const response = await callGemini(
    'You are a clinical documentation system. Return only JSON.',
    [{
      role: 'user',
      parts: [{ text: `Summarize this clinical conversation into a structured session note.

CONVERSATION:
${conversationText}

Return JSON:
{
  "summary": "2-3 sentence clinical session summary",
  "symptoms_reported": ["list"],
  "vitals_recorded": {},
  "mood_observed": "mood or null",
  "key_decisions": ["list"],
  "follow_up_items": ["things to follow up next session"]
}` }],
    }],
    undefined,
    { temperature: 0.2, topP: 0.9, maxOutputTokens: 512 }
  );

  try {
    const cleaned = (response.text || '{}').replace(/```json\n?|\n?```/g, '').trim();
    const parsed = JSON.parse(cleaned);

    await db.insertSessionSummary(patientId, {
      session_date: new Date().toISOString().split('T')[0],
      summary: parsed.summary || 'Session completed.',
      symptoms_reported: parsed.symptoms_reported || [],
      vitals_recorded: parsed.vitals_recorded || {},
      tools_used: toolsUsed,
      escalations_triggered: toolsUsed.includes('escalate_to_provider'),
      mood_observed: parsed.mood_observed || null,
      key_decisions: parsed.key_decisions || [],
      follow_up_items: parsed.follow_up_items || [],
      message_count: history.length,
    });

    console.log('[SESSION] Summary saved');
  } catch (e) {
    console.error('[SESSION] Summary generation failed:', e);
  }
}
