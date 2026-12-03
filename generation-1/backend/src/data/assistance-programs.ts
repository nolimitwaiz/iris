// 2024 Federal Poverty Level guidelines (annual income, 48 contiguous states)
const FPL_2024: Record<number, number> = {
  1: 15060, 2: 20440, 3: 25820, 4: 31200, 5: 36580, 6: 41960, 7: 47340, 8: 52720,
};

export function estimateFPLPercentage(annualIncome: number, householdSize: number): number {
  const fpl = FPL_2024[Math.min(householdSize, 8)] || FPL_2024[1]!;
  return Math.round((annualIncome / fpl) * 100);
}

export function filterByEligibility(
  programs: any[],
  fplPercentage?: number
): any[] {
  if (!fplPercentage) return programs; // Return all if income not provided

  return programs.filter(p => {
    if (!p.income_limit_pct_fpl) return true; // No income limit = open to all
    return fplPercentage <= p.income_limit_pct_fpl;
  });
}
