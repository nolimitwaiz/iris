import { db } from '../db/supabase.js';

export async function runThresholdMonitor(): Promise<void> {
  const patients = await db.getAllActivePatients();
  if (!patients.length) return;

  for (const patient of patients) {
    try {
      await checkWeightThresholds(patient);
      await checkSymptomTrends(patient);
      await checkMedicationAdherence(patient);
    } catch (err: any) {
      console.error(`[THRESHOLD] Error for patient ${patient.id}:`, err.message);
    }
  }
}

async function checkWeightThresholds(patient: any): Promise<void> {
  const checkins = await db.getRecentCheckIns(patient.id, 7);
  if (checkins.length < 2) return;

  // Get custom thresholds or use defaults — tighter if post-discharge
  const thresholds = await db.getPatientThresholds(patient.id);
  const isPostDischarge = patient.post_discharge_mode === true;
  const dailyLimit = thresholds?.weight_gain_daily_lbs || (isPostDischarge ? 1.0 : 2.0);
  const weeklyLimit = thresholds?.weight_gain_weekly_lbs || (isPostDischarge ? 3.0 : 5.0);

  // Sort by date ascending
  const sorted = [...checkins]
    .filter((c: any) => c.weight_lbs)
    .sort((a: any, b: any) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());

  if (sorted.length < 2) return;

  const latest = sorted[sorted.length - 1];
  const previous = sorted[sorted.length - 2];
  const dailyGain = latest.weight_lbs - previous.weight_lbs;

  // Check if we already alerted in the last 24h
  const recentAlerts = await db.getProactiveEvents(patient.id, {
    eventType: 'weight_alert',
    since: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
  });
  if (recentAlerts.length > 0) return;

  // Daily weight gain check
  if (dailyGain >= dailyLimit) {
    const urgency = dailyGain >= 3 ? 'urgent' : 'high';
    const name = patient.name || 'there';

    await db.insertProactiveEvent({
      patient_id: patient.id,
      event_type: 'weight_alert',
      priority: urgency,
      message_for_patient: `${name}, your weight today is ${latest.weight_lbs} lbs — that's up ${dailyGain.toFixed(1)} pounds from yesterday. This kind of rapid weight gain can mean your body is holding extra fluid. Please watch for swelling in your ankles or legs, and let me know if you're having any trouble breathing. I'm letting your care team know about this change.`,
      message_for_provider: `ALERT: ${name} — weight ${latest.weight_lbs} lbs, +${dailyGain.toFixed(1)} lbs in 24h (threshold: ${dailyLimit} lbs). Current NYHA Class ${patient.nyha_class || 'unknown'}. Possible fluid retention. Review recommended.`,
      message_for_caregiver: `Health update for ${name}: Weight is up ${dailyGain.toFixed(1)} pounds since yesterday. The care team has been notified. No action needed from you right now, but please check in on them today.`,
      trigger_reason: `Daily weight gain of ${dailyGain.toFixed(1)} lbs exceeds threshold of ${dailyLimit} lbs`,
      trigger_data: {
        current_weight: latest.weight_lbs,
        previous_weight: previous.weight_lbs,
        gain: dailyGain,
        threshold: dailyLimit,
      },
      status: 'pending',
    });

    // Auto-escalation
    await db.insertEscalation(
      patient.id,
      `Proactive: Weight gain ${dailyGain.toFixed(1)} lbs in 24h`,
      urgency === 'urgent' ? 'urgent' : 'attention',
      dailyGain >= 3
        ? 'Immediate review. Consider diuretic adjustment.'
        : 'Review within 24h. Monitor for additional fluid retention signs.'
    );
  }

  // Weekly weight gain check
  if (sorted.length >= 3) {
    const oldest = sorted[0];
    const weeklyGain = latest.weight_lbs - oldest.weight_lbs;
    if (weeklyGain >= weeklyLimit) {
      const recentWeeklyAlerts = await db.getProactiveEvents(patient.id, {
        eventType: 'weight_alert',
        since: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString(),
      });
      if (recentWeeklyAlerts.length === 0) {
        await db.insertProactiveEvent({
          patient_id: patient.id,
          event_type: 'weight_alert',
          priority: 'high',
          message_for_patient: `${patient.name || 'there'}, I've noticed your weight has gone up ${weeklyGain.toFixed(1)} pounds over the past week. This is something your care team should know about. Are you noticing any swelling or trouble breathing?`,
          message_for_provider: `TREND ALERT: ${patient.name} — weekly weight gain of ${weeklyGain.toFixed(1)} lbs (${oldest.weight_lbs} → ${latest.weight_lbs}). Exceeds ${weeklyLimit} lb weekly threshold.`,
          trigger_reason: `Weekly weight gain of ${weeklyGain.toFixed(1)} lbs exceeds threshold of ${weeklyLimit} lbs`,
          trigger_data: { weekly_gain: weeklyGain, threshold: weeklyLimit },
          status: 'pending',
        });
      }
    }
  }

  // ═══ BP THRESHOLD CHECK ═══
  const latestBP = checkins.find((c: any) => c.blood_pressure_systolic);
  if (latestBP?.blood_pressure_systolic) {
    const sys = latestBP.blood_pressure_systolic;
    const dia = latestBP.blood_pressure_diastolic || 0;
    const bpAlerts = await db.getProactiveEvents(patient.id, { eventType: 'bp_alert', since: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString() });
    if (bpAlerts.length === 0 && (sys > 180 || sys < 90 || dia > 120)) {
      const urgency = sys > 180 || dia > 120 ? 'urgent' : 'high';
      const concern = sys > 180 ? 'very high' : sys < 90 ? 'low' : 'very high diastolic';
      await db.insertProactiveEvent({
        patient_id: patient.id, event_type: 'bp_alert', priority: urgency,
        message_for_patient: `Your blood pressure reading of ${sys}/${dia} is ${concern}. Please sit down and rest. If you feel dizzy, have a headache, or chest pain, call 911. Otherwise, let me know how you're feeling.`,
        message_for_provider: `BP ALERT: ${patient.name} — ${sys}/${dia} mmHg (${concern}). Immediate review recommended.`,
        trigger_reason: `BP ${sys}/${dia} exceeds safe range`, status: 'pending',
      });
      await db.insertEscalation(patient.id, `Proactive: BP ${sys}/${dia} (${concern})`, urgency === 'urgent' ? 'urgent' : 'attention', 'Review blood pressure. Consider medication adjustment.');
    }
  }

  // ═══ HR THRESHOLD CHECK ═══
  const latestHR = checkins.find((c: any) => c.heart_rate);
  if (latestHR?.heart_rate) {
    const hr = latestHR.heart_rate;
    const hrAlerts = await db.getProactiveEvents(patient.id, { eventType: 'hr_alert', since: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString() });
    if (hrAlerts.length === 0 && (hr > 120 || hr < 50)) {
      const concern = hr > 120 ? 'elevated' : 'low';
      await db.insertProactiveEvent({
        patient_id: patient.id, event_type: 'hr_alert', priority: 'high',
        message_for_patient: `Your heart rate of ${hr} bpm is ${concern}. ${hr > 120 ? 'Try to sit down and take slow, deep breaths.' : 'If you feel lightheaded or faint, please call your doctor.'} I'm letting your care team know.`,
        message_for_provider: `HR ALERT: ${patient.name} — ${hr} bpm (${concern}). Review recommended.`,
        trigger_reason: `HR ${hr} bpm outside safe range (50-120)`, status: 'pending',
      });
      await db.insertEscalation(patient.id, `Proactive: HR ${hr} bpm (${concern})`, 'attention', 'Review heart rate. Consider medication review.');
    }
  }
}

async function checkSymptomTrends(patient: any): Promise<void> {
  const checkins = await db.getRecentCheckIns(patient.id, 3);
  if (checkins.length < 3) return;

  const worseningKeywords = ['worse', 'swollen', 'swelling', 'breathing', 'dizzy', 'chest', 'can\'t breathe'];
  const worseningDays = checkins.filter((c: any) => {
    const symptoms = (c.symptoms || c.notes || '').toLowerCase();
    return worseningKeywords.some(k => symptoms.includes(k));
  }).length;

  if (worseningDays >= 3) {
    const recentAlerts = await db.getProactiveEvents(patient.id, {
      eventType: 'symptom_trend_alert',
      since: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString(),
    });
    if (recentAlerts.length > 0) return;

    const symptomList = checkins
      .map((c: any) => c.symptoms || c.notes || '')
      .filter(Boolean)
      .join('; ');

    await db.insertProactiveEvent({
      patient_id: patient.id,
      event_type: 'symptom_trend_alert',
      priority: 'high',
      message_for_patient: `${patient.name || 'there'}, I've noticed you've been reporting worsening symptoms for the past few days. Your care team should know about this trend. How are you feeling right now?`,
      message_for_provider: `TREND ALERT: ${patient.name} has reported worsening symptoms for 3+ consecutive days. Symptoms include: ${symptomList}. Assessment recommended.`,
      trigger_reason: `Worsening symptoms reported for ${worseningDays} consecutive days`,
      trigger_data: { recent_checkins: checkins },
      status: 'pending',
    });

    await db.insertEscalation(
      patient.id,
      `Proactive: Worsening symptoms for ${worseningDays} consecutive days`,
      'attention',
      'Review symptom trend. Consider clinical assessment.'
    );
  }
}

async function checkMedicationAdherence(patient: any): Promise<void> {
  const checkins = await db.getRecentCheckIns(patient.id, 3);
  const missedDays = checkins.filter((c: any) =>
    c.medications_taken === false || c.medications_taken === 'no'
  ).length;

  if (missedDays < 2) return;

  const recentAlerts = await db.getProactiveEvents(patient.id, {
    eventType: 'med_reminder',
    since: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
  });
  if (recentAlerts.length > 0) return;

  await db.insertProactiveEvent({
    patient_id: patient.id,
    event_type: 'med_reminder',
    priority: 'high',
    message_for_patient: `${patient.name || 'there'}, I've noticed you've missed your medications a couple of days recently. Your heart medications work best when taken consistently. Is there anything making it hard to take them? I'm here to help.`,
    message_for_provider: `ADHERENCE ALERT: ${patient.name} has reported missed medications on ${missedDays} of last 3 days. Follow-up recommended.`,
    trigger_reason: `Missed medications ${missedDays} of last 3 days`,
    status: 'pending',
  });
}
