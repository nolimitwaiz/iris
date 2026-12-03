import type { ToolResult } from '../agent/types.js';
import { db } from '../db/supabase.js';

interface EscalateArgs {
  patient_id: string;
  reason: string;
  urgency: 'routine' | 'urgent' | 'emergency';
  recommended_action?: string;
}

export async function escalateToProvider(args: EscalateArgs): Promise<ToolResult> {
  const { patient_id, reason, urgency, recommended_action = '' } = args;

  const escalationId = await db.insertEscalation(
    patient_id, reason, urgency, recommended_action
  );

  const alerts: ToolResult['alerts'] = [{
    severity: urgency === 'emergency' ? 'emergency' : urgency === 'urgent' ? 'red' : 'yellow',
    code: 'ESCALATION_CREATED',
    reason: `${urgency.toUpperCase()}: ${reason}`,
  }];

  return {
    success: true,
    data: {
      escalation_id: escalationId,
      urgency,
      reason,
      recommended_action,
      instruction: urgency === 'emergency'
        ? 'Instruct the patient to call 911 immediately.'
        : urgency === 'urgent'
        ? 'Recommend the patient contact their care team today.'
        : 'Note for next scheduled appointment.',
    },
    alerts,
  };
}
