import { callGemini } from '../llm/client.js';
import { createOrEvolveMemory } from './clinical-memory.js';
import { checkMedInteractions } from '../tools/check-med-interactions.js';
import { db } from '../db/supabase.js';
import { oneLine } from '../utils/logger.js';

export async function curateInteraction(
  patientId: string,
  patientMessage: string,
  irisResponse: string,
  toolsUsed: string[]
): Promise<void> {
  // Skip curation for greetings and simple messages
  if (patientMessage.length < 10 || /^(hi|hey|hello|ok|thanks|bye|good)/i.test(patientMessage.trim())) {
    return;
  }

  try {
    // The message itself stays out of the log: it is health information.
    console.log(`[CURATOR] Starting for patient ${oneLine(patientId)} (${patientMessage.length} characters)`);
    const response = await callGemini(
      'You are a clinical memory curator. Return only a JSON array.',
      [{
        role: 'user',
        parts: [{ text: `Review this patient interaction and extract information worth remembering for future visits.

Patient said: "${patientMessage}"
Agent responded: "${irisResponse}"
Tools used: ${toolsUsed.join(', ') || 'none'}

Extract ONLY information worth saving. Skip: routine greetings, info already captured by tools (weights, symptoms from check-ins), and generic responses.

Focus on: patient concerns (cost, access, emotional), preferences (communication, scheduling), social context (living situation, support), clinical patterns you notice, anything the patient asked to remember.

Return a JSON array (empty [] if nothing worth saving):
[{"content":"what to remember","context_description":"why it matters","memory_type":"concern|preference|social|pattern|lesson","clinical_significance":"routine|notable|concerning|critical","tags":["category:value"],"importance_score":0.5}]` }],
      }],
      undefined,
      { temperature: 0.2, topP: 0.9, maxOutputTokens: 512 }
    );

    let memories: any[] = [];
    try {
      const cleaned = (response.text || '[]').replace(/```json\n?|\n?```/g, '').trim();
      memories = JSON.parse(cleaned);
    } catch {
      return; // Parse failed, skip
    }

    if (!Array.isArray(memories)) return;

    for (const mem of memories) {
      if (mem.content && mem.memory_type && mem.tags) {
        await createOrEvolveMemory(patientId, {
          content: mem.content,
          context_description: mem.context_description,
          memory_type: mem.memory_type,
          clinical_significance: mem.clinical_significance || 'routine',
          tags: mem.tags,
          importance_score: mem.importance_score || 0.5,
        });
      }
    }

    if (memories.length > 0) {
      console.log(`[CURATOR] Extracted ${memories.length} memories for patient ${oneLine(patientId)}`);
    } else {
      console.log(`[CURATOR] No memories extracted for patient ${oneLine(patientId)}`);
    }

    // ═══ MEDICATION CONFLICT WATCHDOG ═══
    // Auto-trigger med interaction check when OTC/supplement mention detected
    const OTC_PATTERNS = /\b(advil|ibuprofen|tylenol|aspirin|nsaid|aleve|motrin|naproxen|acetaminophen|excedrin|supplement|vitamin|magnesium|potassium|fish\s*oil|coq10|turmeric|ginkgo|st\.?\s*john|melatonin|zinc|iron|calcium|herb|herbal|ginseng|garlic\s*(pill|supplement)|cbd|kratom)\b/i;
    if (OTC_PATTERNS.test(patientMessage)) {
      try {
        const result = await checkMedInteractions({ patient_id: patientId, new_medication: patientMessage });
        if (result.success && (result.data as any)?.interactions?.length > 0) {
          console.log(`[CURATOR] Medication watchdog triggered — ${(result.data as any).interactions.length} interactions found`);
          await db.insertProactiveEvent({
            patient_id: patientId,
            event_type: 'medication_interaction_alert',
            priority: 'high',
            message_for_patient: `I noticed you mentioned a medication or supplement. I checked for interactions with your current prescriptions and found something important — please ask me about it.`,
            trigger_reason: `Auto-detected OTC/supplement mention: ${patientMessage.substring(0, 80)}`,
            status: 'pending',
          });
        }
      } catch (e) {
        console.error('[CURATOR] Med watchdog error:', e);
      }
    }
  } catch (e) {
    console.error('[CURATOR] Failed:', e);
  }
}
