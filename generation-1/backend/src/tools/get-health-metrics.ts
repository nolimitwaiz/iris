import type { ToolResult } from '../agent/types.js';
import { db } from '../db/supabase.js';

export async function getHealthMetrics(args: {
  patient_id: string;
  metric_type?: string;
  period_days?: number;
}): Promise<ToolResult> {
  const { patient_id, metric_type, period_days } = args;
  const days = period_days || 7;
  const metrics = await db.getHealthMetrics(patient_id, metric_type || 'all', days);

  if (!metrics.length) {
    return {
      success: true,
      data: { readings: [], message: `No ${metric_type || 'health'} data found for the last ${days} days.` },
    };
  }

  // Group by metric type and compute stats
  const grouped: Record<string, any[]> = {};
  for (const r of metrics) {
    if (!grouped[r.metric_type]) grouped[r.metric_type] = [];
    grouped[r.metric_type].push(r);
  }

  const summary: Record<string, any> = {};
  for (const [type, readings] of Object.entries(grouped)) {
    const values = readings.map(r => r.value);
    summary[type] = {
      latest: readings[readings.length - 1],
      count: readings.length,
      min: Math.min(...values),
      max: Math.max(...values),
      average: Math.round((values.reduce((a: number, b: number) => a + b, 0) / values.length) * 10) / 10,
      trend: values.length >= 3
        ? (values[values.length - 1] > values[0] ? 'increasing' : values[values.length - 1] < values[0] ? 'decreasing' : 'stable')
        : 'insufficient_data',
      readings: readings.slice(-10),
    };
  }

  return {
    success: true,
    data: {
      period_days: days,
      summary,
      total_readings: metrics.length,
      sources: [...new Set(metrics.map((d: any) => d.source))],
    },
  };
}
