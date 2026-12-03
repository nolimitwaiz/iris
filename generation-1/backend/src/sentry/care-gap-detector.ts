import { db } from '../db/supabase.js';
import { logAuditEvent } from './audit.js';
import crypto from 'crypto';

interface CareGap {
  type: string;
  description: string;
  guideline: string;
  lastDone: string | null;
  overdueDays: number;
}

export async function runCareGapDetection(): Promise<void> {
  const patients = await db.getAllActivePatients();
  if (!patients.length) return;

  for (const patient of patients) {
    try {
      const gaps: CareGap[] = [];
      const now = Date.now();
      const sixMonthsMs = 180 * 24 * 60 * 60 * 1000;
      const threeMonthsMs = 90 * 24 * 60 * 60 * 1000;

      // Check EF measurement — should be every 6 months for HF
      // (We don't have lab data, but if health_metrics has ejection_fraction, check it)
      const efMetrics = await db.getHealthMetrics(patient.id, 'ejection_fraction', 365);
      if (efMetrics.length === 0 || (now - new Date(efMetrics[efMetrics.length - 1].measured_at).getTime()) > sixMonthsMs) {
        gaps.push({
          type: 'ef_measurement',
          description: `${patient.name} hasn't had ejection fraction measured in ${efMetrics.length === 0 ? 'over a year' : Math.floor((now - new Date(efMetrics[efMetrics.length - 1].measured_at).getTime()) / (24 * 60 * 60 * 1000)) + ' days'}`,
          guideline: 'AHA: Echocardiogram every 6-12 months for HFrEF',
          lastDone: efMetrics.length > 0 ? efMetrics[efMetrics.length - 1].measured_at : null,
          overdueDays: efMetrics.length > 0 ? Math.floor((now - new Date(efMetrics[efMetrics.length - 1].measured_at).getTime() - sixMonthsMs) / (24 * 60 * 60 * 1000)) : 365,
        });
      }

      // Check potassium if on spironolactone — should be every 3 months
      const onSpironolactone = (patient.medications || []).some((m: string) => m.toLowerCase().includes('spironolactone'));
      if (onSpironolactone) {
        const kMetrics = await db.getHealthMetrics(patient.id, 'potassium', 365);
        if (kMetrics.length === 0 || (now - new Date(kMetrics[kMetrics.length - 1].measured_at).getTime()) > threeMonthsMs) {
          gaps.push({
            type: 'potassium_check',
            description: `${patient.name} is on spironolactone but hasn't had potassium checked ${kMetrics.length === 0 ? 'recently' : 'in ' + Math.floor((now - new Date(kMetrics[kMetrics.length - 1].measured_at).getTime()) / (24 * 60 * 60 * 1000)) + ' days'}`,
            guideline: 'Check potassium within 1 week of starting spironolactone, then every 3 months',
            lastDone: kMetrics.length > 0 ? kMetrics[kMetrics.length - 1].measured_at : null,
            overdueDays: kMetrics.length > 0 ? Math.floor((now - new Date(kMetrics[kMetrics.length - 1].measured_at).getTime() - threeMonthsMs) / (24 * 60 * 60 * 1000)) : 90,
          });
        }
      }

      // Check if patient hasn't had an appointment in 3+ months
      const appointments = await db.getPatientAppointments(patient.id);
      const lastAppt = appointments[0];
      if (!lastAppt || (now - new Date(lastAppt.scheduled_at).getTime()) > threeMonthsMs) {
        gaps.push({
          type: 'follow_up_overdue',
          description: `${patient.name} hasn't had a follow-up appointment in ${lastAppt ? Math.floor((now - new Date(lastAppt.scheduled_at).getTime()) / (24 * 60 * 60 * 1000)) + ' days' : 'a long time'}`,
          guideline: 'AHA: HF patients should be seen every 3-6 months',
          lastDone: lastAppt?.scheduled_at || null,
          overdueDays: lastAppt ? Math.floor((now - new Date(lastAppt.scheduled_at).getTime() - threeMonthsMs) / (24 * 60 * 60 * 1000)) : 180,
        });
      }

      if (gaps.length === 0) continue;

      // Check if already alerted this week
      const recentAlerts = await db.getProactiveEvents(patient.id, {
        eventType: 'care_gap_alert',
        since: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString(),
      });
      if (recentAlerts.length > 0) continue;

      // Create provider alert
      const gapSummary = gaps.map(g => `- ${g.description} (${g.guideline})`).join('\n');
      await db.insertProactiveEvent({
        patient_id: patient.id,
        event_type: 'care_gap_alert',
        priority: 'high',
        message_for_provider: `CARE GAPS DETECTED for ${patient.name}:\n${gapSummary}`,
        trigger_reason: `${gaps.length} care gap(s) detected`,
        trigger_data: { gaps },
        status: 'pending',
      });

      await logAuditEvent({
        auditId: crypto.randomUUID(),
        type: 'care_gap_detection',
        patientId: patient.id,
        input: { patient: patient.name },
        output: { gaps_found: gaps.length, gaps },
      });

      console.log(`[CARE GAPS] ${patient.name}: ${gaps.length} gap(s) found`);
    } catch (err: any) {
      console.error(`[CARE GAPS] Error for ${patient.name}:`, err.message);
    }
  }
}
