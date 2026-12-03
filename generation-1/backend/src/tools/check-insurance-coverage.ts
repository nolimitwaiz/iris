import type { ToolResult } from '../agent/types.js';
import { db } from '../db/supabase.js';
import { estimateCost } from '../data/insurance-plans.js';

interface CoverageArgs {
  patient_id: string;
  provider_npi?: string;
  service_type?: string;
}

export async function checkInsuranceCoverage(args: CoverageArgs): Promise<ToolResult> {
  const { patient_id, provider_npi, service_type } = args;

  const insurance = await db.getPatientInsurance(patient_id);

  if (!insurance) {
    return {
      success: true,
      data: {
        has_insurance: false,
        message: 'No insurance information on file. Consider exploring assistance programs for affordable care options.',
        recommendation: 'Use find_affordable_care to explore options for uninsured patients.',
      },
    };
  }

  const result: Record<string, unknown> = {
    has_insurance: true,
    plan_name: insurance.plan_name,
    plan_type: insurance.plan_type,
    insurance_company: insurance.insurance_company,
    deductible: {
      total: insurance.deductible_total,
      remaining: insurance.deductible_remaining,
      met: (insurance.deductible_remaining || 0) <= 0,
    },
    out_of_pocket: {
      max: insurance.out_of_pocket_max,
      spent: insurance.out_of_pocket_spent,
      remaining: (insurance.out_of_pocket_max || 0) - (insurance.out_of_pocket_spent || 0),
      approaching_max: ((insurance.out_of_pocket_spent || 0) / (insurance.out_of_pocket_max || 1)) > 0.8,
    },
    copays: {
      primary_care: insurance.copay_primary,
      specialist: insurance.copay_specialist,
      emergency: insurance.copay_emergency,
    },
  };

  // Check if specific provider is in-network
  if (provider_npi) {
    const inNetwork = (insurance.in_network_providers || []).includes(provider_npi);
    result.provider_in_network = inNetwork;
    result.network_note = inNetwork
      ? 'This provider is in your network. You will pay in-network rates.'
      : 'This provider may be out of network. You may pay higher out-of-pocket costs. Contact your insurance to verify.';
  }

  // Estimate cost for a service
  if (service_type) {
    const cost = estimateCost(insurance, service_type);
    result.estimated_cost = cost.estimated_cost;
    result.cost_explanation = cost.explanation;
  }

  // Note if approaching out-of-pocket max
  if (result.out_of_pocket && (result.out_of_pocket as any).approaching_max) {
    result.oop_note = 'You are approaching your out-of-pocket maximum. Once reached, your insurance will cover 100% of covered services for the rest of the plan year.';
  }

  return { success: true, data: result };
}
