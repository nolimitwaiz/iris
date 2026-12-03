import type { ToolResult } from '../agent/types.js';
import { db } from '../db/supabase.js';

interface DetailsArgs {
  patient_id: string;
  provider_id: string;
}

export async function getProviderDetails(args: DetailsArgs): Promise<ToolResult> {
  const provider = await db.getProvider(args.provider_id);

  if (!provider) {
    return { success: false, data: { error: 'Provider not found' } };
  }

  // Check if in-network for this patient
  const insurance = await db.getPatientInsurance(args.patient_id);
  let inNetwork = false;
  if (insurance?.in_network_providers?.includes(provider.npi_number)) {
    inNetwork = true;
  } else if (insurance) {
    const planName = insurance.insurance_company?.toLowerCase() || '';
    inNetwork = (provider.insurance_accepted || []).some((i: string) => i.toLowerCase().includes(planName));
  }

  return {
    success: true,
    data: {
      id: provider.id,
      name: provider.name,
      specialty: provider.specialty,
      subspecialty: provider.subspecialty,
      practice_name: provider.practice_name,
      address: `${provider.address}, ${provider.city}, ${provider.state} ${provider.zip}`,
      phone: provider.phone,
      website: provider.website,
      hospital_affiliations: provider.hospital_affiliations || [],
      languages: provider.languages || [],
      accepts_new_patients: provider.accepts_new_patients,
      accepts_medicaid: provider.accepts_medicaid,
      accepts_medicare: provider.accepts_medicare,
      sliding_scale: provider.sliding_scale,
      insurance_accepted: provider.insurance_accepted || [],
      in_network: inNetwork,
      rating_composite: provider.rating_composite,
      rating_google: provider.rating_google,
      rating_healthgrades: provider.rating_healthgrades,
    },
  };
}
