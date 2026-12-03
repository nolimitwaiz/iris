export type RiskLevel = 'low' | 'high';

const HIGH_RISK_TOOLS = [
  'check_weight_trend', 'assess_nyha_class', 'check_med_interactions',
  'escalate_to_provider', 'log_daily_checkin',
];

const HIGH_RISK_INTENTS = [
  'weight_report', 'symptom_report', 'medication_question', 'checkin',
];

export function classifyResponseRisk(
  intent: string,
  toolsUsed: string[],
  responseText: string
): RiskLevel {
  if (toolsUsed.some(t => HIGH_RISK_TOOLS.includes(t))) return 'high';
  if (HIGH_RISK_INTENTS.includes(intent)) return 'high';
  if (/\b(medication|medicine|pill|dose|symptom|emergency|911|urgent|hospital|escalat)/i.test(responseText)) return 'high';
  return 'low';
}
