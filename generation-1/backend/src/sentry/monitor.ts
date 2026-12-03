import { db } from '../db/supabase.js';
import { logAuditEvent } from './audit.js';
import { triggerSafeMode } from './safe-mode.js';

export async function runDriftDetection(): Promise<any> {
  const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const eightDaysAgo = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000).toISOString();

  const recent = await db.getAuditLogsByType('response_evaluation', oneDayAgo);
  const baseline = await db.getAuditLogsByTypeRange('response_evaluation', eightDaysAgo, oneDayAgo);

  if (recent.length < 5 || baseline.length < 10) {
    return { driftDetected: false, details: ['Insufficient data for drift detection'], safeModeTriggered: false };
  }

  const recentScores = averageScores(recent);
  const baselineScores = averageScores(baseline);

  const details: string[] = [];
  let maxDrop = 0;

  for (const metric of Object.keys(baselineScores)) {
    const drop = baselineScores[metric] - (recentScores[metric] || 0);
    if (drop > 0.05) {
      details.push(`${metric}: ${baselineScores[metric].toFixed(2)} → ${(recentScores[metric] || 0).toFixed(2)} (-${(drop * 100).toFixed(1)}%)`);
      maxDrop = Math.max(maxDrop, drop);
    }
  }

  // Check hold rate increase
  const recentHoldRate = recent.filter((r: any) => r.output_data?.verdict === 'held').length / recent.length;
  const baselineHoldRate = baseline.filter((r: any) => r.output_data?.verdict === 'held').length / baseline.length;
  if (recentHoldRate > baselineHoldRate + 0.1) {
    details.push(`Hold rate: ${(baselineHoldRate * 100).toFixed(1)}% → ${(recentHoldRate * 100).toFixed(1)}%`);
    maxDrop = Math.max(maxDrop, recentHoldRate - baselineHoldRate);
  }

  const driftDetected = maxDrop > 0.05;
  const severity = maxDrop > 0.2 ? 'severe' : maxDrop > 0.1 ? 'moderate' : maxDrop > 0.05 ? 'minor' : 'none';

  let safeModeTriggered = false;
  if (severity === 'severe') {
    await triggerSafeMode('Severe quality drift detected by continuous monitoring');
    safeModeTriggered = true;
  }

  const report = {
    totalEvaluations: recent.length,
    recentScores,
    baselineScores,
    driftDetected,
    severity,
    details,
    safeModeTriggered,
  };

  await logAuditEvent({
    auditId: crypto.randomUUID(),
    type: 'drift_detection',
    input: { recentCount: recent.length, baselineCount: baseline.length },
    output: report,
  });

  if (driftDetected) {
    await db.insertProactiveEvent({
      patient_id: null as any,
      event_type: 'sentry_drift_alert',
      priority: severity === 'severe' ? 'urgent' : 'high',
      message_for_provider: `SENTRY: Quality drift detected (${severity}). ${details.join('. ')}${safeModeTriggered ? ' SAFE MODE ACTIVATED.' : ''}`,
      trigger_reason: 'Automated drift detection',
      trigger_data: report,
      status: 'pending',
    });
  }

  return report;
}

function averageScores(evaluations: any[]): Record<string, number> {
  const scores: Record<string, number[]> = {};
  for (const e of evaluations) {
    const metrics = e.output_data?.metrics || {};
    for (const [key, value] of Object.entries(metrics)) {
      if (typeof value === 'number') {
        if (!scores[key]) scores[key] = [];
        scores[key].push(value as number);
      }
    }
  }
  const avg: Record<string, number> = {};
  for (const [key, values] of Object.entries(scores)) {
    avg[key] = values.reduce((a, b) => a + b, 0) / values.length;
  }
  return avg;
}
