import { db } from '../db/supabase.js';

export async function deliverPendingEvents(): Promise<void> {
  const events = await db.getPendingProactiveEvents(20);
  if (!events.length) return;

  for (const event of events) {
    try {
      // Mark as delivered — the frontend polls and displays these
      await db.updateProactiveEvent(event.id, {
        status: 'delivered',
        delivered_at: new Date().toISOString(),
      });

      // If urgent and has caregiver message, log for caregiver notification
      if (event.message_for_caregiver && (event.priority === 'urgent' || event.priority === 'high')) {
        const caregivers = await db.getCaregiverContacts(event.patient_id);
        for (const caregiver of caregivers) {
          const prefs = caregiver.notification_preferences || {};
          if (prefs.escalations) {
            // In production: send SMS via Twilio or email via SendGrid
            console.log(`[CAREGIVER] Would notify ${caregiver.name} (${caregiver.phone || caregiver.email}): ${event.message_for_caregiver}`);
          }
        }
      }
    } catch (err: any) {
      console.error(`[DELIVERY] Error delivering event ${event.id}:`, err.message);
    }
  }

  // Expire old pending events
  await db.expireOldEvents();
}
