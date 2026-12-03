import { db } from '../db/supabase.js';

export async function runMorningCheckIns(): Promise<void> {
  const patients = await db.getAllActivePatients();
  if (!patients.length) return;

  const today = new Date().toISOString().split('T')[0];
  const now = new Date();

  for (const patient of patients) {
    try {
      // Check if patient already checked in today
      const todayCheckins = await db.getRecentCheckIns(patient.id, 1);
      const checkedInToday = todayCheckins.some(
        (c: any) => c.created_at?.startsWith(today)
      );
      if (checkedInToday) continue;

      // Check if we already sent a reminder today
      const existingReminder = await db.getProactiveEvents(patient.id, {
        eventType: 'check_in_reminder',
        since: `${today}T00:00:00Z`,
      });
      if (existingReminder.length > 0) continue;

      // Check for undelivered provider instructions
      const instructions = await db.getUndeliveredInstructions(patient.id);

      // Queue the check-in reminder
      const name = patient.name || 'there';
      let message = `Morning ${name}. When you get a chance, let me know how you're doing today.`;

      if (instructions.length > 0) {
        message += `\n\nAlso, your care team has sent you ${instructions.length} new message${instructions.length > 1 ? 's' : ''}.`;
      }

      await db.insertProactiveEvent({
        patient_id: patient.id,
        event_type: 'check_in_reminder',
        priority: 'normal',
        message_for_patient: message,
        trigger_reason: 'No check-in recorded today',
        status: 'pending',
        expires_at: new Date(now.getTime() + 12 * 60 * 60 * 1000).toISOString(),
      });

      // Also check for goal nudges
      const goals = await db.getActiveGoals(patient.id);
      if (goals.length > 0) {
        const goalNames = goals.map((g: any) => g.description || g.goal_type).slice(0, 3);
        await db.insertProactiveEvent({
          patient_id: patient.id,
          event_type: 'goal_nudge',
          priority: 'low',
          message_for_patient: `Keep up the great work on your goals: ${goalNames.join(', ')}. Every small step counts!`,
          trigger_reason: 'Daily goal encouragement',
          status: 'pending',
          expires_at: new Date(now.getTime() + 12 * 60 * 60 * 1000).toISOString(),
        });
      }
    } catch (err: any) {
      console.error(`[MORNING] Error for patient ${patient.id}:`, err.message);
    }
  }
}
