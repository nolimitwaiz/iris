import { db } from '../db/supabase.js';
import type { PatientContext } from '../agent/types.js';

export async function loadPatientContext(patientId: string): Promise<PatientContext> {
  const patient = await db.getOrCreatePatient(patientId);
  const recentCheckIns = await db.getRecentCheckIns(patientId, 7);
  const escalations = await db.getActiveEscalations(patientId);

  const lastWeight = recentCheckIns.find(c => c.weight_lbs != null);
  const weights = recentCheckIns.filter(c => c.weight_lbs != null).map(c => Number(c.weight_lbs));
  let weightTrend = 'unknown';
  if (weights.length >= 2) {
    const diff = weights[0] - weights[weights.length - 1];
    weightTrend = diff > 1 ? 'rising' : diff < -1 ? 'falling' : 'stable';
  }

  return {
    id: patient.id,
    name: patient.name,
    age: patient.age,
    hf_type: patient.hf_type,
    nyha_class: patient.nyha_class,
    ejection_fraction: patient.ejection_fraction,
    medications: patient.medications || [],
    allergies: patient.allergies || [],
    provider_name: patient.provider_name,
    provider_contact: patient.provider_contact,
    hasActiveAlerts: escalations.length > 0,
    recentWeight: lastWeight ? Number(lastWeight.weight_lbs) : null,
    weightTrend,
  };
}
