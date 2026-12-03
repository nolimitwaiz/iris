import type { ToolResult } from '../agent/types.js';
import { db } from '../db/supabase.js';

interface WeightArgs {
  patient_id: string;
  current_weight_lbs: number;
}

export async function checkWeightTrend(args: WeightArgs): Promise<ToolResult> {
  const { patient_id, current_weight_lbs } = args;

  const recentCheckIns = await db.getRecentCheckIns(patient_id, 7);
  const weights = recentCheckIns
    .filter(c => c.weight_lbs != null)
    .map(c => ({ weight: Number(c.weight_lbs), date: c.created_at }));

  let previousWeight: number | null = null;
  let dailyChange: number | null = null;
  let weeklyChange: number | null = null;
  let trend = 'stable';

  if (weights.length > 0) {
    previousWeight = weights[0].weight;
    dailyChange = current_weight_lbs - previousWeight;

    if (weights.length >= 2) {
      const oldestInWeek = weights[weights.length - 1].weight;
      weeklyChange = current_weight_lbs - oldestInWeek;
    }

    if (dailyChange > 0.5) trend = 'rising';
    else if (dailyChange < -0.5) trend = 'falling';
  }

  const alerts: ToolResult['alerts'] = [];

  // Critical threshold: >2 lbs in 1 day
  if (dailyChange != null && dailyChange > 2) {
    alerts.push({
      severity: 'red',
      code: 'WEIGHT_GAIN_ACUTE',
      reason: `Weight up ${dailyChange.toFixed(1)} lbs in one day — possible fluid retention requiring immediate attention`,
    });
  } else if (dailyChange != null && dailyChange >= 1) {
    alerts.push({
      severity: 'yellow',
      code: 'WEIGHT_GAIN_MODERATE',
      reason: `Weight up ${dailyChange.toFixed(1)} lbs from previous — worth monitoring`,
    });
  }

  // Critical threshold: >5 lbs in 1 week
  if (weeklyChange != null && weeklyChange > 5) {
    alerts.push({
      severity: 'red',
      code: 'WEIGHT_GAIN_WEEKLY',
      reason: `Weight up ${weeklyChange.toFixed(1)} lbs this week — significant fluid retention concern`,
    });
  } else if (weeklyChange != null && weeklyChange >= 3) {
    alerts.push({
      severity: 'yellow',
      code: 'WEIGHT_GAIN_WEEKLY_MODERATE',
      reason: `Weight up ${weeklyChange.toFixed(1)} lbs this week`,
    });
  }

  const fluidRetentionAlert = alerts.some(a => a.severity === 'red');

  return {
    success: true,
    data: {
      current_weight: current_weight_lbs,
      previous_weight: previousWeight,
      daily_change: dailyChange,
      weekly_change: weeklyChange,
      trend,
      fluid_retention_alert: fluidRetentionAlert,
      recent_weights: weights.slice(0, 7).map(w => ({ weight: w.weight, date: w.date })),
    },
    alerts,
  };
}
