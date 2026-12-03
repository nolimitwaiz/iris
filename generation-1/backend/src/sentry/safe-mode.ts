import { randomUUID } from 'crypto';
import { db } from '../db/supabase.js';
import { logAuditEvent } from './audit.js';

let safeModeActive = false;
let safeModeReason = '';
let safeModeActivatedAt: Date | null = null;

export function isSafeModeActive(): boolean {
  return safeModeActive;
}

export function getSafeModeStatus() {
  return {
    active: safeModeActive,
    reason: safeModeReason,
    activatedAt: safeModeActivatedAt,
  };
}

export async function triggerSafeMode(reason: string): Promise<void> {
  safeModeActive = true;
  safeModeReason = reason;
  safeModeActivatedAt = new Date();

  console.error(`[SENTRY SAFE MODE] ACTIVATED: ${reason}`);

  await logAuditEvent({
    auditId: randomUUID(),
    type: 'safe_mode_activated',
    input: { reason },
    output: { activated_at: safeModeActivatedAt },
  });

  // Alert providers
  await db.insertProactiveEvent({
    patient_id: null as any, // System-wide
    event_type: 'safe_mode_activated',
    priority: 'urgent',
    message_for_provider: `CRITICAL: Sentry SAFE MODE activated. Reason: ${reason}. All responses held for review until deactivated.`,
    trigger_reason: reason,
    status: 'pending',
  });
}

export async function deactivateSafeMode(deactivatedBy: string): Promise<void> {
  safeModeActive = false;

  console.log(`[SENTRY SAFE MODE] Deactivated by ${deactivatedBy}`);

  await logAuditEvent({
    auditId: randomUUID(),
    type: 'safe_mode_deactivated',
    input: { deactivated_by: deactivatedBy, was_active_since: safeModeActivatedAt },
    output: { deactivated_at: new Date() },
  });

  safeModeReason = '';
  safeModeActivatedAt = null;
}
