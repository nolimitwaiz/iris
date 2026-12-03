import { db } from '../db/supabase.js';

interface AuditEvent {
  auditId: string;
  type: string;
  patientId?: string;
  input: any;
  output: any;
  latencyMs?: number;
}

export async function logAuditEvent(event: AuditEvent): Promise<void> {
  try {
    await db.insertAuditLog({
      audit_id: event.auditId,
      type: event.type,
      patient_id: event.patientId || null,
      input_data: event.input,
      output_data: event.output,
      latency_ms: event.latencyMs || null,
    });
  } catch (err) {
    // Audit logging must never crash the system
    console.error('[AUDIT] Failed to log event:', err);
  }
}
