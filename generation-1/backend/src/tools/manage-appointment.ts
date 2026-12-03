import type { ToolResult } from '../agent/types.js';
import { db } from '../db/supabase.js';

function generateAvailableSlots(dates: string[] | undefined, timePref: string): any[] {
  const slots = [];
  const start = dates?.[0] ? new Date(dates[0]) : new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);

  for (let day = 0; day < 7; day++) {
    const date = new Date(start.getTime() + day * 24 * 60 * 60 * 1000);
    if (date.getDay() === 0 || date.getDay() === 6) continue;

    const times = timePref === 'morning' ? ['9:00 AM', '10:30 AM']
      : timePref === 'afternoon' ? ['1:00 PM', '2:30 PM', '4:00 PM']
      : ['9:00 AM', '10:30 AM', '1:00 PM', '2:30 PM'];

    for (const time of times) {
      slots.push({
        date: date.toISOString().split('T')[0],
        day: date.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' }),
        time,
        available: true,
      });
    }
  }
  return slots.slice(0, 6);
}

export async function manageAppointment(args: any): Promise<ToolResult> {
  const { patient_id, action, provider_name, preferred_dates, preferred_time, appointment_type, reason } = args;

  switch (action) {
    case 'check_upcoming': {
      const appointments = await db.getPatientAppointments(patient_id);
      return {
        success: true,
        data: { appointments, count: appointments.length },
      };
    }

    case 'find_available': {
      const slots = generateAvailableSlots(preferred_dates, preferred_time || 'any');
      return {
        success: true,
        data: {
          available_slots: slots,
          provider: provider_name || 'Next available provider',
          message: `I found ${slots.length} available slots. Which works best for you?`,
        },
      };
    }

    case 'book': {
      const scheduledAt = preferred_dates?.[0]
        ? new Date(preferred_dates[0])
        : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

      const appointment = await db.insertAppointment({
        patient_id,
        provider_name: provider_name || 'TBD',
        appointment_type: appointment_type || 'follow_up',
        scheduled_at: scheduledAt.toISOString(),
        notes: reason,
      });

      // Schedule reminder notifications
      if (appointment) {
        const apptTime = new Date(appointment.scheduled_at);

        await db.insertNotification({
          patient_id,
          notification_type: 'appointment_reminder',
          message: `Reminder: You have a ${appointment_type || 'follow-up'} appointment tomorrow${provider_name ? ` with ${provider_name}` : ''}.`,
          scheduled_for: new Date(apptTime.getTime() - 24 * 60 * 60 * 1000).toISOString(),
        });

        await db.insertNotification({
          patient_id,
          notification_type: 'appointment_reminder',
          message: `Your ${appointment_type || 'follow-up'} appointment is in 2 hours. Remember to bring your medication list.`,
          scheduled_for: new Date(apptTime.getTime() - 2 * 60 * 60 * 1000).toISOString(),
        });
      }

      return {
        success: true,
        data: {
          booked: true,
          appointment,
          message: "Your appointment has been booked. I'll remind you the day before and help you prepare.",
        },
      };
    }

    case 'reschedule': {
      const existing = await db.getNextAppointment(patient_id);
      if (!existing) return { success: false, data: { error: 'No upcoming appointment found to reschedule' } };

      const newDate = preferred_dates?.[0] || new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString();
      await db.updateAppointment(existing.id, {
        scheduled_at: newDate,
        notes: `Rescheduled. Reason: ${reason || 'Patient request'}`,
      });

      return {
        success: true,
        data: { rescheduled: true, from: existing.scheduled_at, to: newDate },
      };
    }

    case 'cancel': {
      const existing2 = await db.getNextAppointment(patient_id);
      if (!existing2) return { success: false, data: { error: 'No upcoming appointment found' } };

      await db.deleteAppointment(existing2.id);
      return {
        success: true,
        data: { cancelled: true, was_scheduled: existing2.scheduled_at },
      };
    }

    case 'proactive_schedule': {
      // Called by decompensation predictor when risk > 0.6
      const riskLevel = args.risk_level || 'concerning';
      const scheduledAt = new Date(Date.now() + (riskLevel === 'urgent' ? 2 : 5) * 24 * 60 * 60 * 1000);
      // Skip weekends
      while (scheduledAt.getDay() === 0 || scheduledAt.getDay() === 6) {
        scheduledAt.setDate(scheduledAt.getDate() + 1);
      }
      scheduledAt.setHours(10, 0, 0, 0);

      const appointment = await db.insertAppointment({
        patient_id,
        provider_name: provider_name || 'Your provider',
        appointment_type: 'urgent_follow_up',
        scheduled_at: scheduledAt.toISOString(),
        notes: `Auto-scheduled: ${reason || 'Decompensation risk detected'}`,
      });

      // Ask patient to confirm via proactive event
      await db.insertProactiveEvent({
        patient_id,
        event_type: 'appointment_reminder',
        priority: riskLevel === 'urgent' ? 'high' : 'normal',
        message_for_patient: `Based on your recent health data, we'd like you to see your doctor on ${scheduledAt.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })}. Would that work for you?`,
        trigger_reason: `Proactive scheduling: ${riskLevel} risk level`,
        status: 'pending',
      });

      return {
        success: true,
        data: {
          proactive: true,
          booked: true,
          appointment,
          risk_level: riskLevel,
          message: 'Proactive appointment scheduled and patient notified for confirmation.',
        },
      };
    }

    default:
      return { success: false, data: { error: `Unknown action: ${action}` } };
  }
}
