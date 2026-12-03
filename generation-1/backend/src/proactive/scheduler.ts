import cron from 'node-cron';
import { runMorningCheckIns } from './morning-checkins.js';
import { runThresholdMonitor } from './threshold-monitor.js';
import { runWeeklyPatternDetection } from './pattern-detector.js';
import { runPreVisitSummaries } from './pre-visit-summaries.js';
import { deliverPendingEvents } from './event-delivery.js';
import { evolvePrompts } from '../sentry/prompt-evolver.js';
import { runDriftDetection } from '../sentry/monitor.js';
import { runDecompensationPrediction } from '../sentry/decompensation-predictor.js';
import { runCareGapDetection } from '../sentry/care-gap-detector.js';
import { runCaregiverDigest } from './caregiver-digest.js';
import { runEducationDrip } from './education-drip.js';
import { checkMedicationReminders, checkRefillAlerts, checkInactivity } from './notifications.js';

export function startProactiveEngine(): void {
  console.log('[PROACTIVE] Starting proactive engine...');

  // Morning check-in reminders — every hour from 7-10 AM
  cron.schedule('0 7-10 * * *', async () => {
    console.log('[PROACTIVE] Running morning check-ins...');
    await runMorningCheckIns().catch(err =>
      console.error('[PROACTIVE] Morning check-in error:', err.message)
    );
  });

  // Threshold monitor + medication reminders — every 15 minutes
  cron.schedule('*/15 * * * *', async () => {
    await runThresholdMonitor().catch(err =>
      console.error('[PROACTIVE] Threshold monitor error:', err.message)
    );
    await checkMedicationReminders().catch(err =>
      console.error('[NOTIFICATIONS] Med reminder error:', err.message)
    );
  });

  // Refill alerts — daily at 9 AM
  cron.schedule('0 9 * * *', async () => {
    await checkRefillAlerts().catch(err =>
      console.error('[NOTIFICATIONS] Refill alert error:', err.message)
    );
  });

  // Inactivity check — every hour
  cron.schedule('0 * * * *', async () => {
    await checkInactivity().catch(err =>
      console.error('[NOTIFICATIONS] Inactivity check error:', err.message)
    );
  });

  // Weekly pattern detection — Sunday at 7 PM
  cron.schedule('0 19 * * 0', async () => {
    console.log('[PROACTIVE] Running weekly pattern detection...');
    await runWeeklyPatternDetection().catch(err =>
      console.error('[PROACTIVE] Pattern detection error:', err.message)
    );
  });

  // Pre-visit summaries — daily at 6 PM for next-day appointments
  cron.schedule('0 18 * * *', async () => {
    console.log('[PROACTIVE] Checking for pre-visit summaries...');
    await runPreVisitSummaries().catch(err =>
      console.error('[PROACTIVE] Pre-visit summary error:', err.message)
    );
  });

  // Event delivery — every minute
  cron.schedule('* * * * *', async () => {
    await deliverPendingEvents().catch(err =>
      console.error('[PROACTIVE] Event delivery error:', err.message)
    );
  });

  // Prompt evolution — Sunday at 8 PM (after pattern detection at 7 PM)
  cron.schedule('0 20 * * 0', async () => {
    console.log('[EVOLVER] Running weekly prompt evolution...');
    await evolvePrompts().catch(err =>
      console.error('[EVOLVER] Error:', err.message)
    );
  });

  // Education drip — daily at 10 AM
  cron.schedule('3 10 * * *', async () => {
    await runEducationDrip().catch(err =>
      console.error('[EDUCATION] Error:', err.message)
    );
  });

  // Caregiver digest — daily at 8 PM
  cron.schedule('7 20 * * *', async () => {
    console.log('[CAREGIVER] Running daily digest...');
    await runCaregiverDigest().catch(err =>
      console.error('[CAREGIVER] Error:', err.message)
    );
  });

  // Decompensation predictor — daily at 10 PM
  cron.schedule('11 22 * * *', async () => {
    console.log('[DECOMPENSATION] Running predictor...');
    await runDecompensationPrediction().catch(err =>
      console.error('[DECOMPENSATION] Error:', err.message)
    );
  });

  // Care gap detection — weekly Sunday at 6 PM (before pattern detection)
  cron.schedule('0 18 * * 0', async () => {
    console.log('[CARE GAPS] Running detection...');
    await runCareGapDetection().catch(err =>
      console.error('[CARE GAPS] Error:', err.message)
    );
  });

  // Drift detection — daily at 11 PM
  cron.schedule('0 23 * * *', async () => {
    console.log('[SENTRY] Running daily drift detection...');
    const report = await runDriftDetection().catch(err => {
      console.error('[SENTRY] Drift detection error:', err.message);
      return null;
    });
    if (report?.driftDetected) {
      console.warn(`[SENTRY] Drift: ${report.severity}. ${report.details.join('. ')}`);
    }
  });

  console.log('[PROACTIVE] Engine started. Schedules active.');
}
