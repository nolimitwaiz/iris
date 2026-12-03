import type { ToolResult } from '../agent/types.js';
import { db } from '../db/supabase.js';

interface AvailabilityArgs {
  patient_id: string;
  provider_id: string;
  urgency: 'routine' | 'soon' | 'urgent';
  appointment_type?: string;
}

export async function checkProviderAvailability(args: AvailabilityArgs): Promise<ToolResult> {
  const provider = await db.getProvider(args.provider_id);

  if (!provider) {
    return { success: false, data: { error: 'Provider not found' } };
  }

  const bookingMethods: string[] = [];
  if (provider.website) bookingMethods.push('website');
  bookingMethods.push('phone');

  const urgencyGuidance: Record<string, string> = {
    routine: 'Schedule at your convenience. Online booking is usually fastest.',
    soon: 'Try to get an appointment within the next 1-2 weeks. Mention you need to be seen soon.',
    urgent: 'Call the office directly and explain that this is urgent. If you cannot be seen within 48 hours, ask about same-day cancellation slots or suggest your care team call ahead.',
  };

  const waitEstimate: Record<string, string> = {
    routine: '2-4 weeks typical for new patients, 1-2 weeks for follow-ups',
    soon: '1-2 weeks — call to request priority scheduling',
    urgent: 'Same day to 48 hours — call and stress urgency',
  };

  return {
    success: true,
    data: {
      provider_name: provider.name,
      phone: provider.phone,
      website: provider.website,
      booking_methods: bookingMethods,
      preferred_method: provider.website ? 'website' : 'phone',
      estimated_wait: waitEstimate[args.urgency],
      urgency_guidance: urgencyGuidance[args.urgency],
      what_to_say: args.urgency === 'urgent'
        ? `"I'm a heart failure patient and my symptoms have worsened. I need to be seen within 48 hours."`
        : args.appointment_type === 'new_patient'
        ? `"I'm a new patient. I have heart failure and need to establish care with a cardiologist."`
        : `"I'm an existing patient and need a follow-up appointment."`,
      accepts_new_patients: provider.accepts_new_patients,
    },
  };
}
