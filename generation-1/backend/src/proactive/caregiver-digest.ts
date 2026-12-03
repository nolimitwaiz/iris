import { db } from '../db/supabase.js';
import { callGemini, type GeminiMessage } from '../llm/client.js';
import { CASUAL_MODEL } from '../llm/config.js';

export async function runCaregiverDigest(): Promise<void> {
  const patients = await db.getAllActivePatients();
  if (!patients.length) return;

  for (const patient of patients) {
    try {
      const caregivers = await db.getCaregiverContacts(patient.id);
      if (caregivers.length === 0) continue;

      // Get today's data
      const today = new Date().toISOString().split('T')[0];
      const checkins = await db.getRecentCheckIns(patient.id, 1);
      const todayCheckin = checkins.find((c: any) => c.created_at?.startsWith(today));
      const escalations = await db.getActiveEscalations(patient.id);
      const todayEscalations = escalations.filter((e: any) => e.created_at?.startsWith(today));

      // Check if already sent today
      const existing = await db.getProactiveEvents(patient.id, {
        eventType: 'caregiver_digest',
        since: `${today}T00:00:00Z`,
      });
      if (existing.length > 0) continue;

      // Generate 3-line summary
      const dataStr = todayCheckin
        ? `Weight: ${todayCheckin.weight_lbs || 'not recorded'}. Mood: ${todayCheckin.mood || 'not reported'}. Meds taken: ${todayCheckin.medications_taken ? 'yes' : 'no/missed'}. Symptoms: ${todayCheckin.symptoms || 'none'}. Escalations today: ${todayEscalations.length}.`
        : `No check-in recorded today. Escalations: ${todayEscalations.length}.`;

      const messages: GeminiMessage[] = [{
        role: 'user',
        parts: [{ text: `Write a 2-3 sentence caregiver update for ${patient.name}'s family member. Be warm, simple, and reassuring if things are stable. Be direct and clear if something needs attention. Data: ${dataStr}` }],
      }];

      const response = await callGemini(
        'You write brief, warm daily updates for family caregivers of heart failure patients. 2-3 sentences max. Simple language.',
        messages, undefined, undefined, { model: CASUAL_MODEL }
      );

      const digestText = response.text || `${patient.name} ${todayCheckin ? 'checked in today' : 'did not check in today'}. ${todayEscalations.length > 0 ? 'There are active alerts — please check in.' : 'No concerns at this time.'}`;

      await db.insertProactiveEvent({
        patient_id: patient.id,
        event_type: 'caregiver_digest',
        priority: todayEscalations.length > 0 ? 'high' : 'low',
        message_for_caregiver: digestText,
        trigger_reason: 'Daily caregiver digest',
        status: 'pending',
      });

      console.log(`[CAREGIVER] Digest sent for ${patient.name}`);
    } catch (err: any) {
      console.error(`[CAREGIVER] Error for ${patient.name}:`, err.message);
    }
  }
}
