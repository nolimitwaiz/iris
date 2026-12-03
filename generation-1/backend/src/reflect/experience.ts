import { db } from '../db/supabase.js';

export async function logExperience(
  patientId: string,
  patientMessage: string,
  irisResponse: string,
  toolsUsed: string[],
  guidelinesRetrieved: string[],
  reflectionRevised: boolean
): Promise<void> {
  try {
    await db.logExperience({
      patient_id: patientId,
      patient_message: patientMessage,
      iris_response: irisResponse,
      tools_used: toolsUsed,
      guidelines_retrieved: guidelinesRetrieved,
      reflection_revised: reflectionRevised,
    });
  } catch (e) {
    console.error('Failed to log experience:', e);
  }
}
