import { db } from '../db/supabase.js';
import { callGemini, type GeminiMessage } from '../llm/client.js';
import { CLINICAL_MODEL } from '../llm/config.js';

export async function runPreVisitSummaries(): Promise<void> {
  const appointments = await db.getUpcomingAppointments(1); // next 1 day
  if (!appointments.length) return;

  for (const appt of appointments) {
    if (appt.pre_visit_summary_sent) continue;

    try {
      const patient = await db.getOrCreatePatient(appt.patient_id);
      if (!patient) continue;

      const [checkins, escalations, insights] = await Promise.all([
        db.getRecentCheckIns(appt.patient_id, 30),
        db.getActiveEscalations(appt.patient_id),
        db.getClinicalInsights(appt.patient_id, 3),
      ]);

      const systemPrompt = 'Generate a concise pre-visit clinical summary for a cardiologist. Include: patient demographics, current status, 30-day weight trend with specific numbers, symptoms reported, medication adherence, escalations, and recommended discussion points. Be specific and quantitative.';

      const messages: GeminiMessage[] = [
        {
          role: 'user',
          parts: [{
            text: `Pre-visit summary for ${patient.name || 'Patient'}, ${appt.appointment_type || 'cardiology'} visit tomorrow.

Patient: NYHA Class ${patient.nyha_class || 'unknown'}, ${patient.hf_type || 'unknown'}, EF ${patient.ejection_fraction || 'unknown'}%
Medications: ${JSON.stringify(patient.medications || [])}
Check-ins (30 days): ${JSON.stringify(checkins)}
Escalations: ${JSON.stringify(escalations || [])}
Clinical insights: ${JSON.stringify(insights || [])}`
          }],
        },
      ];

      const response = await callGemini(systemPrompt, messages, undefined, undefined, { model: CLINICAL_MODEL });
      if (!response.text) continue;

      await db.insertProactiveEvent({
        patient_id: appt.patient_id,
        event_type: 'pre_visit_summary',
        priority: 'normal',
        message_for_provider: response.text,
        message_for_patient: `${patient.name || 'there'}, just a reminder — you have a ${appt.appointment_type || 'cardiology'} appointment tomorrow${appt.location ? ` at ${appt.location}` : ''}. I've sent your care team a summary of how you've been doing. Is there anything specific you'd like to discuss with your doctor?`,
        trigger_reason: `Pre-visit summary for ${appt.appointment_type} appointment on ${appt.scheduled_at}`,
        status: 'pending',
      });

      await db.markAppointmentSummarized(appt.id);
      console.log(`[PRE-VISIT] Summary generated for ${patient.name}, appointment: ${appt.appointment_type}`);
    } catch (error: any) {
      console.error(`[PRE-VISIT] Error for appointment ${appt.id}:`, error.message);
    }
  }
}
