import { db } from './supabase.js';
import type { PatientContext } from '../agent/types.js';
import type { GeminiMessage } from '../llm/client.js';

export interface SessionContext {
  patient: PatientContext;
  messages: GeminiMessage[];
  sessionSummary: string | null;
  followUps: string[];
  hasActiveAlerts: boolean;
}

// Try batch RPC first, fall back to individual queries
export async function batchLoadSessionContext(patientId: string): Promise<SessionContext> {
  if (db.isSupabase) {
    try {
      return await batchLoadViaRPC(patientId);
    } catch (e) {
      console.log('[BATCH] RPC failed, falling back to individual queries');
    }
  }
  return await fallbackLoad(patientId);
}

async function batchLoadViaRPC(patientId: string): Promise<SessionContext> {
  const { createClient } = await import('@supabase/supabase-js');
  const supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_ANON_KEY!);
  const { data, error } = await supabase.rpc('load_session_context', { p_patient_id: patientId });

  if (error) throw error;

  const p = data?.patient || {};
  const msgs = data?.messages || [];
  const session = data?.session_summary;
  const alerts = data?.active_alerts || [];

  return {
    patient: {
      id: p.id || patientId,
      name: p.name, age: p.age, hf_type: p.hf_type,
      nyha_class: p.nyha_class, ejection_fraction: p.ejection_fraction,
      medications: p.medications || [], allergies: p.allergies || [],
      provider_name: p.provider_name, provider_contact: p.provider_contact,
      recentWeight: null, weightTrend: null,
      hasActiveAlerts: alerts.length > 0,
    },
    messages: msgs.map((m: any) => ({
      role: m.role === 'user' ? 'user' as const : 'model' as const,
      parts: [{ text: m.content }],
    })),
    sessionSummary: session?.summary || null,
    followUps: session?.follow_up_items || [],
    hasActiveAlerts: alerts.length > 0,
  };
}

async function fallbackLoad(patientId: string): Promise<SessionContext> {
  const [patient, history, summaries, escalations] = await Promise.all([
    db.getOrCreatePatient(patientId),
    db.getConversationHistory(patientId, 20),
    db.getSessionSummaries(patientId, 1),
    db.getActiveEscalations(patientId),
  ]);

  return {
    patient: {
      id: patient.id, name: patient.name, age: patient.age,
      hf_type: patient.hf_type, nyha_class: patient.nyha_class,
      ejection_fraction: patient.ejection_fraction,
      medications: patient.medications || [], allergies: patient.allergies || [],
      provider_name: patient.provider_name, provider_contact: patient.provider_contact,
      recentWeight: null, weightTrend: null,
      hasActiveAlerts: escalations.length > 0,
    },
    messages: history.map((t: any) => ({
      role: t.role === 'user' ? 'user' as const : 'model' as const,
      parts: [{ text: t.content }],
    })),
    sessionSummary: summaries[0]?.summary || null,
    followUps: summaries[0]?.follow_up_items || [],
    hasActiveAlerts: escalations.length > 0,
  };
}
