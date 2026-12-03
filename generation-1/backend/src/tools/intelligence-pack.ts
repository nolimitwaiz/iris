import type { ToolResult } from '../agent/types.js';
import { db } from '../db/supabase.js';
import { callGemini, type GeminiMessage } from '../llm/client.js';
import { CLINICAL_MODEL } from '../llm/config.js';

export async function generateIntelligencePack(args: {
  patient_id: string;
  appointment_type?: string;
  period_days?: number;
}): Promise<ToolResult> {
  const { patient_id, appointment_type, period_days } = args;
  const days = period_days || 30;

  const [patient, checkins, escalations, goals, adherence] = await Promise.all([
    db.getOrCreatePatient(patient_id),
    db.getRecentCheckIns(patient_id, days),
    db.getActiveEscalations(patient_id),
    db.getActiveGoals(patient_id),
    db.getTodayAdherence(patient_id),
  ]);

  // Calculate medication adherence %
  const totalCheckins = checkins.length;
  const medsTaken = checkins.filter((c: any) => c.medications_taken).length;
  const adherenceRate = totalCheckins > 0 ? Math.round((medsTaken / totalCheckins) * 100) : 0;

  // Weight trend
  const weights = checkins.filter((c: any) => c.weight_lbs).map((c: any) => c.weight_lbs);
  const weightTrend = weights.length >= 2 ? (weights[0] > weights[weights.length - 1] ? 'increasing' : weights[0] < weights[weights.length - 1] ? 'decreasing' : 'stable') : 'insufficient data';

  // Symptom summary
  const symptoms = checkins.filter((c: any) => c.symptoms).map((c: any) => c.symptoms);
  const uniqueSymptoms = [...new Set(symptoms.flatMap((s: string) => s.split(',').map((x: string) => x.trim())))];

  // Generate patient prep
  const patientPrepPrompt = `Generate a brief, warm patient preparation message for ${patient.name}'s upcoming ${appointment_type || 'cardiology'} appointment. Include:
1. Key things to mention to the doctor (based on recent data)
2. Questions to ask
Keep it simple, 6th grade reading level, 4-5 bullet points max.

Patient data:
- Weight trend: ${weightTrend} (current: ${weights[0] || 'unknown'} lbs)
- Medication adherence: ${adherenceRate}% over ${days} days
- Recent symptoms: ${uniqueSymptoms.join(', ') || 'none reported'}
- Active escalations: ${escalations.length}
- NYHA Class: ${patient.nyha_class}
- Medications: ${(patient.medications || []).join(', ')}`;

  const patientPrepMessages: GeminiMessage[] = [{ role: 'user', parts: [{ text: patientPrepPrompt }] }];
  const patientPrep = await callGemini('You help patients prepare for doctor visits. Be warm, simple, practical.', patientPrepMessages, undefined, undefined, { model: CLINICAL_MODEL });

  // Generate provider prep (SOAP-style)
  const providerPrepPrompt = `Generate a concise pre-visit clinical summary for ${patient.name}'s ${appointment_type || 'cardiology'} visit.

Patient: ${patient.name}, age ${patient.age}, ${patient.hf_type}, NYHA Class ${patient.nyha_class}, EF ${patient.ejection_fraction}%
Medications: ${(patient.medications || []).join(', ')}
Weight trend (${days}d): ${weightTrend}, latest ${weights[0] || 'unknown'} lbs
Medication adherence: ${adherenceRate}%
Symptoms reported: ${uniqueSymptoms.join(', ') || 'none'}
Active escalations: ${escalations.length} (${escalations.map((e: any) => e.reason).join('; ')})
Active goals: ${goals.map((g: any) => g.description).join(', ') || 'none'}

Include: Subjective (patient reports), Objective (vitals/trends), Assessment, Recommended discussion points.`;

  const providerPrepMessages: GeminiMessage[] = [{ role: 'user', parts: [{ text: providerPrepPrompt }] }];
  const providerPrep = await callGemini('You generate clinical pre-visit summaries. Be precise and quantitative.', providerPrepMessages, undefined, undefined, { model: CLINICAL_MODEL });

  return {
    success: true,
    data: {
      patient_name: patient.name,
      appointment_type: appointment_type || 'cardiology',
      period_days: days,
      patient_prep: patientPrep.text,
      provider_prep: providerPrep.text,
      metrics: {
        weight_trend: weightTrend,
        latest_weight: weights[0] || null,
        medication_adherence_pct: adherenceRate,
        symptoms_reported: uniqueSymptoms,
        active_escalations: escalations.length,
        active_goals: goals.length,
      },
    },
  };
}
