import { collectEvidence } from './channels.js';
import { runWorkers } from './workers.js';
import { verify } from './verifier.js';
import type { Investigation, ObservationInput } from './types.js';

export function shouldInvestigate(message: string): boolean {
  const m = message || '';
  if (/\bwhat\s+changed\b/i.test(m)) return true;
  if (/\bwhy\b.{0,40}\b(worse|swollen|gaining|breath|so\s+tired)\b/i.test(m)) return true;
  if (/\bwhat'?s\s+going\s+on\b/i.test(m) && (m.length > 32 || /\b(weight|swell|breath|med|worse|tired|fever)\b/i.test(m))) return true;
  if (/\bfeel(ing)?\s+worse\b/i.test(m)) return true;
  if (/\b(getting|got)\s+worse\b/i.test(m)) return true;
  const weight = /\b(weight|weigh|gained|lbs|pounds)\b/i.test(m);
  const symptom = /\b(swollen|swell|edema|breath|winded|cough|tired|worse)\b/i.test(m);
  return weight && symptom;
}

export function investigate(input: ObservationInput): Investigation {
  const evidence = collectEvidence(input);
  const reports = runWorkers(evidence);
  const verdict = verify(reports, evidence.length);
  return {
    triggered: true,
    evidence,
    reports,
    ...verdict,
  };
}

export function observationFromTools(args: {
  message: string;
  medications?: string[];
  toolResults: Array<{ tool: string; data: any }>;
}): ObservationInput {
  const input: ObservationInput = {
    message: args.message,
    medications: args.medications || [],
    weight: {},
    wearable: {},
    record: {},
  };

  for (const { tool, data } of args.toolResults) {
    if (!data) continue;
    if (tool === 'check_weight_trend') {
      const recent = (data.recent_weights || []).map((r: any) => Number(r.weight)).filter((n: number) => Number.isFinite(n));
      input.weight = {
        current: data.current_weight ?? data.weight ?? null,
        previous: data.previous_weight ?? null,
        dailyChange: data.daily_change ?? data.change_lbs ?? null,
        weeklyChange: data.weekly_change ?? null,
        trend: data.trend ?? null,
        alert: !!data.fluid_retention_alert,
        recent,
      };
    }
    if (tool === 'get_health_metrics' && data.summary) {
      const hr = data.summary.heart_rate || data.summary.hr;
      const sleep = data.summary.sleep || data.summary.sleep_hours;
      const activity = data.summary.steps || data.summary.activity;
      input.wearable = {
        hrTrend: hr?.trend === 'increasing' ? 'up' : hr?.trend === 'decreasing' ? 'down' : hr?.trend === 'stable' ? 'stable' : 'unknown',
        hrLatest: hr?.latest?.value ?? hr?.latest ?? null,
        sleepTrend: sleep?.trend === 'decreasing' ? 'down' : sleep?.trend === 'increasing' ? 'up' : sleep?.trend ? 'stable' : 'unknown',
        activityTrend: activity?.trend === 'decreasing' ? 'down' : activity?.trend === 'increasing' ? 'up' : 'unknown',
      };
    }
    if (tool === 'log_daily_checkin') {
      if (data.medications_taken === false) input.record!.missedMeds = true;
    }
    if (tool === 'assess_nyha_class') {
      const text = `${data.explanation || ''} ${(data.symptoms || []).join(' ')}`;
      if (/edema|orthopnea|dyspnea/i.test(text)) {
        if (/edema/i.test(text)) input.record!.edema = true;
        if (/dyspnea|orthopnea/i.test(text)) input.record!.dyspnea = true;
      }
    }
  }
  return input;
}
