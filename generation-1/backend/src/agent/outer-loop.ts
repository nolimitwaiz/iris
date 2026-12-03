import { saveConversation } from '../memory/conversation.js';
import { logExperience } from '../reflect/experience.js';
import { curateInteraction } from '../memory/curator.js';
import { invalidateSession, appendToSessionCache } from '../memory/context-builder.js';
import { escalateToProvider } from '../tools/escalate.js';
import { db } from '../db/supabase.js';

export interface OuterLoopData {
  patientId: string;
  userMessage: string;
  responseText: string;
  isClinical: boolean;
  isEmergency: boolean;
  isHighStakes?: boolean;
  toolsUsed: string[];
  guidelinesUsed: string[];
  emergencySymptom?: string;
  clinicalReasoning?: string | null;
  sentryEvaluation?: any;
  selfCorrected?: boolean;
  originalResponse?: string;
  correctionFeedback?: string;
  toolResults?: Array<{ tool: string; data: any }>;
  compiledState?: any;
}

export async function runOuterLoop(data: OuterLoopData): Promise<void> {
  const { patientId, userMessage, responseText, isClinical, isEmergency, toolsUsed, guidelinesUsed, emergencySymptom } = data;

  try {
    // 1. Save conversation, including the tool calls that produced the answer. `toolResults`
    //    was already being carried this far and then dropped on the floor.
    await saveConversation(patientId, userMessage, responseText, data.toolResults ?? []);

    // 2. Update cache
    appendToSessionCache(patientId, userMessage, responseText);

    // 3. Emergency escalation
    if (isEmergency && emergencySymptom) {
      await escalateToProvider({
        patient_id: patientId,
        reason: `Emergency: ${emergencySymptom}. Patient instructed to call 911.`,
        urgency: 'emergency',
        recommended_action: 'Verify patient called 911.',
      });
    }

    // 4. Experience log
    if (isClinical) {
      await logExperience(patientId, userMessage, responseText, toolsUsed, guidelinesUsed, false);
    }

    // 5. Curator (only when tools were used)
    if (isClinical && toolsUsed.length > 0) {
      await curateInteraction(patientId, userMessage, responseText, toolsUsed);
    }

    // 6. Cache invalidation if tools changed state
    if (toolsUsed.some(t => ['check_weight_trend', 'log_daily_checkin', 'assess_nyha_class', 'escalate_to_provider'].includes(t))) {
      invalidateSession(patientId);
    }

    // 7. Save clinical reasoning log (if think-then-respond was used)
    if (data.clinicalReasoning || data.sentryEvaluation) {
      await db.insertReasoningLog({
        patient_id: patientId,
        user_message: userMessage,
        reasoning: data.clinicalReasoning || null,
        response: responseText,
        tools_used: toolsUsed,
        sentry_evaluation: data.sentryEvaluation || null,
        self_corrected: data.selfCorrected || false,
        original_response: data.originalResponse || null,
        correction_feedback: data.correctionFeedback || null,
        compiled_state: data.compiledState || null,
      });
    }
  } catch (e) {
    console.error('[OUTER] Background error:', e);
  }
}
