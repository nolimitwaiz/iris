import { db } from '../db/supabase.js';
import { logAuditEvent } from './audit.js';

export async function runDecompensationPrediction(): Promise<void> {
  const patients = await db.getAllActivePatients();
  if (!patients.length) return;

  for (const patient of patients) {
    try {
      const fiveDaysAgo = new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString();
      const checkins = await db.getRecentCheckIns(patient.id, 5);

      if (checkins.length < 3) continue; // Not enough data

      // Score 5 signals (0-1 each)
      let weightScore = 0;
      let symptomScore = 0;
      let adherenceScore = 0;

      // 1. Weight trend — is it increasing?
      const weights = checkins.filter((c: any) => c.weight_lbs).map((c: any) => c.weight_lbs);
      if (weights.length >= 2) {
        const firstWeight = weights[weights.length - 1];
        const lastWeight = weights[0];
        const gain = lastWeight - firstWeight;
        if (gain > 5) weightScore = 1.0;
        else if (gain > 3) weightScore = 0.7;
        else if (gain > 1) weightScore = 0.3;
      }

      // 2. Symptom worsening — are symptoms getting worse?
      const symptomsReported = checkins.filter((c: any) => c.symptoms && c.symptoms.length > 0);
      const worseningKeywords = ['worse', 'swollen', 'breathing', 'dizzy', 'chest', 'can\'t breathe', 'short of breath'];
      const worseningDays = symptomsReported.filter((c: any) =>
        worseningKeywords.some(k => (c.symptoms || '').toLowerCase().includes(k))
      ).length;
      if (worseningDays >= 3) symptomScore = 1.0;
      else if (worseningDays >= 2) symptomScore = 0.6;
      else if (worseningDays >= 1) symptomScore = 0.3;

      // 3. Medication adherence — declining?
      const missedDays = checkins.filter((c: any) => c.medications_taken === false).length;
      if (missedDays >= 3) adherenceScore = 0.8;
      else if (missedDays >= 2) adherenceScore = 0.5;
      else if (missedDays >= 1) adherenceScore = 0.2;

      // Weighted composite score
      const riskScore = (weightScore * 0.35) + (symptomScore * 0.35) + (adherenceScore * 0.30);

      if (riskScore < 0.5) continue; // Low risk, skip

      const severity = riskScore >= 0.8 ? 'urgent' : 'concerning';

      // Check if already alerted in last 48h
      const recentAlerts = await db.getProactiveEvents(patient.id, {
        eventType: 'decompensation_prediction',
        since: new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString(),
      });
      if (recentAlerts.length > 0) continue;

      // Create alert
      const details = [];
      if (weightScore > 0.3) details.push(`weight +${weights.length >= 2 ? (weights[0] - weights[weights.length - 1]).toFixed(1) : '?'} lbs over 5 days`);
      if (symptomScore > 0.3) details.push(`worsening symptoms ${worseningDays} of last 5 days`);
      if (adherenceScore > 0.3) details.push(`missed medications ${missedDays} of last 5 days`);

      await db.insertProactiveEvent({
        patient_id: patient.id,
        event_type: 'decompensation_prediction',
        priority: severity === 'urgent' ? 'urgent' : 'high',
        message_for_provider: `PREDICTIVE ALERT: ${patient.name} shows early decompensation signals (risk score: ${(riskScore * 100).toFixed(0)}%). ${details.join('. ')}. Consider proactive follow-up.`,
        message_for_patient: severity === 'urgent'
          ? `${patient.name || 'there'}, I've been watching your numbers over the past few days and I'm concerned. Your weight has been going up and your symptoms have been getting worse. I think it would be really good for you to see your doctor soon. Want me to help schedule a visit?`
          : undefined,
        trigger_reason: `Decompensation risk score: ${(riskScore * 100).toFixed(0)}%`,
        trigger_data: { riskScore, weightScore, symptomScore, adherenceScore, details },
        status: 'pending',
      });

      if (severity === 'urgent') {
        await db.insertEscalation(
          patient.id,
          `Predictive: Decompensation risk ${(riskScore * 100).toFixed(0)}%. ${details.join('. ')}`,
          'urgent',
          'Schedule follow-up within 48 hours. Consider medication adjustment.'
        );
      }

      await logAuditEvent({
        auditId: crypto.randomUUID(),
        type: 'decompensation_prediction',
        patientId: patient.id,
        input: { checkins: checkins.length, period: '5 days' },
        output: { riskScore, weightScore, symptomScore, adherenceScore, severity },
      });

      console.log(`[DECOMPENSATION] ${patient.name}: risk ${(riskScore * 100).toFixed(0)}% (${severity})`);
    } catch (err: any) {
      console.error(`[DECOMPENSATION] Error for ${patient.name}:`, err.message);
    }
  }
}
