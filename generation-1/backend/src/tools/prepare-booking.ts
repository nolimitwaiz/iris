import type { ToolResult } from '../agent/types.js';
import { db } from '../db/supabase.js';
import { estimateCost } from '../data/insurance-plans.js';

interface BookingArgs {
  patient_id: string;
  provider_id: string;
  reason: string;
  urgency: 'routine' | 'soon' | 'urgent';
  preferred_dates?: string[];
  preferred_time?: string;
  notes?: string;
}

export async function prepareBooking(args: BookingArgs): Promise<ToolResult> {
  const { patient_id, provider_id, reason, urgency, preferred_dates, preferred_time, notes } = args;

  const provider = await db.getProvider(provider_id);
  if (!provider) {
    return { success: false, data: { error: 'Provider not found' } };
  }

  const insurance = await db.getPatientInsurance(patient_id);
  const costEstimate = estimateCost(insurance, 'specialist');

  const bookingMethod = provider.website ? 'website' : 'phone';
  const bookingInfo = provider.website || provider.phone || 'Contact information not available';

  const requestId = await db.insertAppointmentRequest({
    patient_id,
    provider_id,
    reason,
    urgency,
    preferred_dates: preferred_dates || [],
    preferred_time: preferred_time || 'any',
    insurance_verified: !!insurance,
    estimated_cost: costEstimate.estimated_cost,
    booking_method: bookingMethod,
    booking_info: bookingInfo,
    notes: notes || null,
  });

  return {
    success: true,
    data: {
      appointment_request_id: requestId,
      provider_name: provider.name,
      provider_address: `${provider.address}, ${provider.city}, ${provider.state} ${provider.zip}`,
      provider_phone: provider.phone,
      booking_method: bookingMethod,
      booking_info: bookingInfo,
      how_to_book: bookingMethod === 'website'
        ? `Visit ${provider.website} to book online, or call ${provider.phone}.`
        : `Call ${provider.phone} to schedule.`,
      what_to_say: `"I need a ${urgency} appointment for ${reason}. I'm a heart failure patient."`,
      what_to_bring: ['Insurance card', 'Photo ID', 'Current medication list', 'Recent lab results or test records', 'List of questions for the doctor'],
      estimated_cost: costEstimate.estimated_cost,
      cost_explanation: costEstimate.explanation,
      urgency,
    },
  };
}
