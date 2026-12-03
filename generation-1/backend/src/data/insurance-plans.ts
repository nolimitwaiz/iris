export interface InsuranceInfo {
  plan_name: string;
  plan_type: string;
  deductible_total: number;
  deductible_remaining: number;
  out_of_pocket_max: number;
  out_of_pocket_spent: number;
  copay_primary: number;
  copay_specialist: number;
  copay_emergency: number;
}

export function estimateCost(insurance: InsuranceInfo | null, serviceType: string): { estimated_cost: number; explanation: string } {
  if (!insurance) {
    const avgCosts: Record<string, number> = {
      office_visit: 250, specialist: 350, emergency: 2500, lab_work: 150, imaging: 800, medication: 100,
    };
    return {
      estimated_cost: avgCosts[serviceType] || 300,
      explanation: 'No insurance on file. This is the average self-pay cost. Many providers offer discounts for uninsured patients.',
    };
  }

  // Check if out-of-pocket max reached
  if (insurance.out_of_pocket_spent >= insurance.out_of_pocket_max) {
    return { estimated_cost: 0, explanation: 'You have reached your out-of-pocket maximum. This visit should be fully covered by your insurance.' };
  }

  const copays: Record<string, number> = {
    office_visit: insurance.copay_primary,
    specialist: insurance.copay_specialist,
    emergency: insurance.copay_emergency,
    lab_work: insurance.copay_primary * 0.5,
    imaging: insurance.copay_specialist * 1.5,
    medication: 15,
  };

  const copay = copays[serviceType] || insurance.copay_specialist;

  // If deductible not met, patient pays more
  if (insurance.deductible_remaining > 0) {
    return {
      estimated_cost: copay,
      explanation: `You have $${insurance.deductible_remaining.toFixed(0)} remaining on your deductible. Your copay is $${copay.toFixed(0)}, but you may owe more until your deductible is met.`,
    };
  }

  return {
    estimated_cost: copay,
    explanation: `Your deductible is met. Estimated copay: $${copay.toFixed(0)}.`,
  };
}
