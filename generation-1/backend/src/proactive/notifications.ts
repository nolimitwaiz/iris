import { db } from '../db/supabase.js';

export async function checkMedicationReminders(): Promise<void> {
  const now = new Date();
  const currentHour = now.getHours();
  const currentMinute = now.getMinutes();
  const today = now.toISOString().split('T')[0];

  const schedules = await db.getAllActiveMedSchedules();
  if (!schedules.length) return;

  for (const schedule of schedules) {
    for (const time of schedule.times_of_day || []) {
      const [schedHour, schedMin] = time.split(':').map(Number);
      if (schedHour !== currentHour || Math.abs(schedMin - currentMinute) > 15) continue;

      // Already reminded?
      const existing = await db.getNotificationsSince(schedule.patient_id, 'med_reminder', `${today}T${time}:00Z`);
      if (existing.length > 0) continue;

      // Already taken?
      const taken = await db.getTodayAdherence(schedule.patient_id);
      if (taken.some((t: any) => t.medication_name === schedule.medication_name && t.taken)) continue;

      const name = schedule.patients?.name || '';
      let message = `${name}, it's time for your ${schedule.medication_name}`;
      if (schedule.dosage) message += ` (${schedule.dosage})`;
      if (schedule.take_with_food) message += '. Take it with food';
      if (schedule.special_instructions) message += `. ${schedule.special_instructions}`;
      message += '.';

      await db.insertNotification({
        patient_id: schedule.patient_id,
        notification_type: 'med_reminder',
        message,
        scheduled_for: now.toISOString(),
      });

      await db.insertProactiveEvent({
        patient_id: schedule.patient_id,
        event_type: 'med_reminder',
        priority: 'normal',
        message_for_patient: message,
        trigger_reason: `Medication schedule: ${schedule.medication_name} at ${time}`,
        status: 'pending',
        expires_at: new Date(now.getTime() + 4 * 60 * 60 * 1000).toISOString(),
      });
    }
  }
}

export async function checkRefillAlerts(): Promise<void> {
  const schedules = await db.getAllActiveMedSchedules();
  if (!schedules.length) return;

  for (const schedule of schedules) {
    if (!schedule.last_refill_date || !schedule.refill_day_supply) continue;

    const refillDate = new Date(schedule.last_refill_date);
    const daysElapsed = Math.floor((Date.now() - refillDate.getTime()) / (24 * 60 * 60 * 1000));
    const daysRemaining = schedule.refill_day_supply - daysElapsed;
    const name = schedule.patients?.name || '';

    if (daysRemaining > 5 || daysRemaining < -5) continue; // Not due yet or already handled

    // Already alerted recently?
    const existing = await db.getNotificationsSince(
      schedule.patient_id, 'refill_alert',
      new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString()
    );
    if (existing.length > 0) continue;

    if (daysRemaining > 0) {
      const message = `${name}, you have about ${daysRemaining} days of ${schedule.medication_name} left. Time to set up a refill so you don't run out. Want me to help find the best option?`;
      await db.insertProactiveEvent({
        patient_id: schedule.patient_id,
        event_type: 'refill_alert',
        priority: 'high',
        message_for_patient: message,
        trigger_reason: `${schedule.medication_name}: ${daysRemaining} days remaining`,
        status: 'pending',
      });
    } else {
      await db.insertProactiveEvent({
        patient_id: schedule.patient_id,
        event_type: 'refill_alert',
        priority: 'urgent',
        message_for_patient: `${name}, it looks like you may have run out of ${schedule.medication_name}. This is important for your heart — please get a refill as soon as possible. Need help finding an affordable option?`,
        message_for_provider: `ALERT: ${name} may be out of ${schedule.medication_name} (last refill ${daysElapsed} days ago, ${schedule.refill_day_supply}-day supply).`,
        trigger_reason: `${schedule.medication_name}: likely out of medication`,
        status: 'pending',
      });
    }

    await db.insertNotification({
      patient_id: schedule.patient_id,
      notification_type: 'refill_alert',
      message: `Refill needed: ${schedule.medication_name}`,
      scheduled_for: new Date().toISOString(),
    });
  }
}

export async function checkInactivity(): Promise<void> {
  const patients = await db.getAllActivePatients();
  if (!patients.length) return;

  for (const patient of patients) {
    const lastActivity = await db.getLastActivity(patient.id);
    if (!lastActivity) continue;

    const hoursSince = (Date.now() - new Date(lastActivity).getTime()) / (60 * 60 * 1000);
    if (hoursSince < 48) continue;

    // Already flagged recently?
    const existing = await db.getProactiveEvents(patient.id, {
      eventType: 'inactivity_warning',
      since: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
    });
    if (existing.length > 0) continue;

    await db.insertProactiveEvent({
      patient_id: patient.id,
      event_type: 'inactivity_warning',
      priority: 'high',
      message_for_patient: `${patient.name || 'Hey'}, we haven't heard from you in a couple days. Everything okay? A quick check-in helps us keep an eye on your health.`,
      message_for_provider: `${patient.name} has not interacted with Iris for ${Math.floor(hoursSince)} hours.`,
      message_for_caregiver: `${patient.name} hasn't checked in with their health companion for ${Math.floor(hoursSince / 24)} days. Might be worth checking in.`,
      trigger_reason: `No activity for ${Math.floor(hoursSince)} hours`,
      status: 'pending',
    });
  }
}
