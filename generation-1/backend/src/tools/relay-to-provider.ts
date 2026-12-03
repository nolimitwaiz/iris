import type { ToolResult } from '../agent/types.js';
import { db } from '../db/supabase.js';

interface RelayArgs {
  patient_id: string;
  message: string;
  category?: string;
}

export async function relayToProvider(args: RelayArgs): Promise<ToolResult> {
  const { patient_id, message, category = 'general_update' } = args;

  const messageId = await db.insertPatientMessage(patient_id, category, message);

  return {
    success: true,
    data: {
      message_id: messageId,
      status: 'sent',
      message: "I've sent your message to your care team. They'll get back to you soon. If anything becomes urgent before then, let me know right away.",
    },
  };
}
