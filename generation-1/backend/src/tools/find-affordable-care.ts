import type { ToolResult } from '../agent/types.js';
import { db } from '../db/supabase.js';
import { estimateFPLPercentage, filterByEligibility } from '../data/assistance-programs.js';

interface AffordableArgs {
  patient_id: string;
  location: string;
  needs: string[];
  has_insurance: boolean;
  annual_income?: number;
  household_size?: number;
}

export async function findAffordableCare(args: AffordableArgs): Promise<ToolResult> {
  // The model decides which arguments to send, so every one of them is optional in
  // practice. Destructuring straight into `.length` and `.split` made a missing argument
  // a thrown TypeError rather than a degraded answer — the tool crashed instead of
  // returning what it could.
  const { has_insurance, annual_income, household_size } = args;
  const location = typeof args.location === 'string' ? args.location : '';
  const needs = Array.isArray(args.needs) ? args.needs : args.needs ? [String(args.needs)] : [];

  // 1. Get assistance programs
  let programs = await db.getAssistancePrograms(location);

  // 2. Filter by needs
  if (needs.length > 0) {
    programs = programs.filter((p: any) =>
      (p.covers || []).some((c: string) => needs.some(n => c.includes(n) || n.includes(c)))
    );
  }

  // 3. Filter by eligibility if income provided
  let fplPercentage: number | undefined;
  if (annual_income && household_size) {
    fplPercentage = estimateFPLPercentage(annual_income, household_size);
    programs = filterByEligibility(programs, fplPercentage);
  }

  // 4. Find sliding-scale providers nearby
  const parts = location.split(',').map(s => s.trim());
  const city = parts[0] || '';
  const slidingScaleProviders = await db.searchProviders('', city, true);

  // 5. Build results
  const assistanceOptions = programs.map((p: any) => ({
    name: p.name,
    type: p.program_type,
    description: p.description,
    eligibility: p.eligibility_criteria,
    covers: p.covers,
    how_to_apply: p.application_url,
    phone: p.phone,
    coverage_area: p.coverage_area,
  }));

  const clinicOptions = slidingScaleProviders.slice(0, 5).map((p: any) => ({
    name: p.name,
    specialty: p.specialty,
    address: `${p.address}, ${p.city}, ${p.state}`,
    phone: p.phone,
    sliding_scale: p.sliding_scale,
    accepts_medicaid: p.accepts_medicaid,
  }));

  return {
    success: true,
    data: {
      assistance_programs: assistanceOptions,
      sliding_scale_providers: clinicOptions,
      programs_found: assistanceOptions.length,
      providers_found: clinicOptions.length,
      fpl_percentage: fplPercentage || null,
      income_note: !annual_income
        ? 'Eligibility varies by program. Contact each program directly to check if you qualify. You do not need to share income information with me.'
        : `Based on your income, you are at approximately ${fplPercentage}% of the Federal Poverty Level.`,
      has_insurance,
      recommendation: !has_insurance
        ? 'Start with HRSA Health Centers — they serve everyone regardless of insurance and fees are based on your ability to pay.'
        : 'Even with insurance, these programs can help with copays, medications, and services your plan may not cover.',
    },
  };
}
