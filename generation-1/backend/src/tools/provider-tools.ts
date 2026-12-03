import type { ToolResult } from '../agent/types.js';
import { db } from '../db/supabase.js';
import { callGemini, type GeminiMessage } from '../llm/client.js';
import { CLINICAL_MODEL } from '../llm/config.js';

// Tool declarations for provider-side Iris
export function getProviderToolDeclarations(): any[] {
  return [{
    functionDeclarations: [
      {
        name: 'get_patient_list',
        description: 'Get all your patients with current status, NYHA class, last check-in, and alerts. Use when provider asks "how are my patients" or "who do I have."',
        parameters: {
          type: 'object',
          properties: {
            filter: { type: 'string', enum: ['all', 'needs_attention', 'stable', 'inactive'], description: 'Filter by status' },
          },
        },
      },
      {
        name: 'get_patient_summary',
        description: 'Detailed clinical summary for a specific patient. Use when provider asks about a patient by name.',
        parameters: {
          type: 'object',
          properties: {
            patient_name: { type: 'string', description: 'Patient name to look up' },
            period_days: { type: 'number', description: 'Days to summarize. Default 30.' },
          },
          required: ['patient_name'],
        },
      },
      {
        name: 'get_attention_needed',
        description: 'Patients needing attention right now — escalations, concerning trends, missed check-ins. Use at start of day or "who needs me."',
        parameters: { type: 'object', properties: {} },
      },
      {
        name: 'send_patient_instruction',
        description: 'Send clinical instructions to a patient. Iris translates to plain language. Use when provider says "tell John to..." or "message the patient."',
        parameters: {
          type: 'object',
          properties: {
            patient_name: { type: 'string' },
            instruction: { type: 'string' },
            instruction_type: { type: 'string', enum: ['medication_change', 'dietary', 'activity', 'appointment', 'general'] },
          },
          required: ['patient_name', 'instruction'],
        },
      },
      {
        name: 'schedule_patient_appointment',
        description: 'Schedule an appointment for a patient. Use when provider says "schedule John for a follow-up."',
        parameters: {
          type: 'object',
          properties: {
            patient_name: { type: 'string' },
            appointment_type: { type: 'string', enum: ['cardiology', 'primary_care', 'lab', 'imaging', 'follow_up'] },
            timeframe: { type: 'string', description: 'e.g., "next week", "in 2 weeks", "ASAP"' },
            reason: { type: 'string' },
          },
          required: ['patient_name'],
        },
      },
      {
        name: 'generate_clinical_report',
        description: 'Generate a clinical document — SOAP note, referral letter, pre-auth letter, or summary report.',
        parameters: {
          type: 'object',
          properties: {
            patient_name: { type: 'string' },
            report_type: { type: 'string', enum: ['soap_note', 'referral_letter', 'pre_auth_letter', 'summary_report'] },
            period_days: { type: 'number' },
            additional_context: { type: 'string' },
          },
          required: ['patient_name', 'report_type'],
        },
      },
      {
        name: 'get_daily_digest',
        description: 'Summary of all patients for today — check-ins, alerts, appointments. Use at start of day or "give me the overview."',
        parameters: { type: 'object', properties: {} },
      },
      {
        name: 'toggle_post_discharge',
        description: 'Activate or deactivate post-discharge high-alert mode for a patient. Tightens monitoring thresholds for 30 days.',
        parameters: {
          type: 'object',
          properties: {
            patient_name: { type: 'string' },
            activate: { type: 'boolean', description: 'true to activate, false to deactivate' },
          },
          required: ['patient_name', 'activate'],
        },
      },
      {
        name: 'generate_intelligence_pack',
        description: 'Generate a pre-visit intelligence pack for a patient appointment. Includes patient prep card and provider SOAP draft with metrics and discussion points.',
        parameters: {
          type: 'object',
          properties: {
            patient_name: { type: 'string' },
            appointment_date: { type: 'string', description: 'Date of the upcoming appointment' },
          },
          required: ['patient_name'],
        },
      },
    ],
  }];
}

// Tool implementations
export const providerToolRegistry = new Map<string, { execute: (args: any) => Promise<ToolResult> }>([
  ['get_patient_list', { execute: getPatientList }],
  ['get_patient_summary', { execute: getPatientSummary }],
  ['get_attention_needed', { execute: getAttentionNeeded }],
  ['send_patient_instruction', { execute: sendPatientInstruction }],
  ['schedule_patient_appointment', { execute: schedulePatientAppointment }],
  ['generate_clinical_report', { execute: generateClinicalReport }],
  ['get_daily_digest', { execute: getDailyDigest }],
  ['toggle_post_discharge', { execute: togglePostDischarge }],
  ['generate_intelligence_pack', { execute: generateIntelligencePackProvider }],
]);

async function findPatientByName(name: string): Promise<any> {
  const patients = await db.getAllPatients();
  const lower = name.toLowerCase();
  return patients.find((p: any) => p.name?.toLowerCase().includes(lower));
}

async function getPatientList(args: any): Promise<ToolResult> {
  const patients = await db.getAllPatients();
  const escalations = await db.getAllActiveEscalations();

  let filtered = patients;
  if (args.filter === 'needs_attention') {
    const escalatedIds = new Set(escalations.map((e: any) => e.patient_id));
    filtered = patients.filter((p: any) => escalatedIds.has(p.id) || (p.nyha_class && p.nyha_class >= 3));
  }

  return {
    success: true,
    data: {
      patients: filtered.map((p: any) => ({
        name: p.name,
        nyha_class: p.nyha_class,
        last_weight: p.last_weight,
        hf_type: p.hf_type,
        has_escalation: escalations.some((e: any) => e.patient_id === p.id),
        updated_at: p.updated_at,
      })),
      total: filtered.length,
      active_escalations: escalations.length,
    },
  };
}

async function getPatientSummary(args: any): Promise<ToolResult> {
  // Try by name first, fall back to patient_id
  let patient = args.patient_name?.trim() ? await findPatientByName(args.patient_name) : null;
  if (!patient && args.patient_id) {
    // Use checkPatientExists to avoid creating ghost patients
    const check = await db.checkPatientExists(args.patient_id);
    if (check.exists) {
      patient = await db.getOrCreatePatient(args.patient_id);
    }
  }
  if (!patient) return { success: false, data: { error: `Patient not found` } };

  const days = args.period_days || 30;
  const [checkins, escalations, goals] = await Promise.all([
    db.getRecentCheckIns(patient.id, days),
    db.getActiveEscalations(patient.id),
    db.getActiveGoals(patient.id),
  ]);

  return {
    success: true,
    data: {
      patient: { name: patient.name, age: patient.age, nyha_class: patient.nyha_class, hf_type: patient.hf_type, ejection_fraction: patient.ejection_fraction, medications: patient.medications },
      period_days: days,
      checkins_count: checkins.length,
      recent_weights: checkins.filter((c: any) => c.weight_lbs).map((c: any) => ({ weight: c.weight_lbs, date: c.created_at })).slice(0, 7),
      active_escalations: escalations,
      active_goals: goals,
      medication_adherence: checkins.filter((c: any) => c.medications_taken !== null).length > 0
        ? `${checkins.filter((c: any) => c.medications_taken).length}/${checkins.filter((c: any) => c.medications_taken !== null).length} days`
        : 'No data',
    },
  };
}

async function getAttentionNeeded(): Promise<ToolResult> {
  const [escalations, patients, lastActivity] = await Promise.all([
    db.getAllActiveEscalations(),
    db.getAllActivePatients(),
    db.getLastActivityForAll(),
  ]);

  const attention: any[] = [];

  // Active escalations — one row per patient, keeping their most urgent. Several open
  // escalations on the same person is one thing for the clinician to look at, not three.
  const urgencyOrder: Record<string, number> = { emergency: 0, urgent: 1, attention: 2, routine: 3 };
  const worst = new Map<string, any>();
  for (const esc of escalations) {
    const prev = worst.get(esc.patient_id);
    const better = !prev || (urgencyOrder[esc.urgency] ?? 3) < (urgencyOrder[prev.urgency] ?? 3);
    if (better) {
      worst.set(esc.patient_id, {
        patient_name: esc.patients?.name || 'Unknown',
        patient_id: esc.patient_id,
        type: 'escalation',
        urgency: esc.urgency,
        reason: esc.reason,
        recommended_action: esc.recommended_action,
        since: esc.created_at,
        also_open: 0,
      });
    }
    const row = worst.get(esc.patient_id)!;
    row.also_open = (row.also_open || 0) + 1;
  }
  attention.push(...worst.values());

  // Inactive patients (no activity in 48h). Days, not hours: "2350 hours" is not something
  // a clinician can read, and the model repeats whatever unit the tool hands it.
  const inactive: any[] = [];
  for (const patient of patients) {
    const last = lastActivity.get(patient.id);
    if (!last || worst.has(patient.id)) continue; // already surfaced with a real reason
    const days = Math.floor((Date.now() - new Date(last).getTime()) / 86_400_000);
    if (days >= 2) {
      inactive.push({
        patient_name: patient.name,
        patient_id: patient.id,
        type: 'inactivity',
        urgency: 'attention',
        reason: `No contact for ${days} days`,
        days_silent: days,
        since: last,
      });
    }
  }
  inactive.sort((a, b) => b.days_silent - a.days_silent);

  // Cap the quiet tail. Beyond the longest-silent handful this is a roster export, not a
  // list of things needing attention — and handing the model 150 rows guarantees it
  // answers with 150 rows. The full count is still reported so nothing is hidden.
  const INACTIVE_SHOWN = 8;
  attention.push(...inactive.slice(0, INACTIVE_SHOWN));
  attention.sort((a, b) => (urgencyOrder[a.urgency] ?? 3) - (urgencyOrder[b.urgency] ?? 3));

  return {
    success: true,
    data: {
      patients_needing_attention: attention,
      count: attention.length,
      escalation_count: worst.size,
      inactive_count: inactive.length,
      inactive_not_shown: Math.max(0, inactive.length - INACTIVE_SHOWN),
      presentation_note:
        'Summarise. Name at most the few most urgent patients and give the counts for the rest. Do not reproduce this array as a list.',
    },
  };
}

async function sendPatientInstruction(args: any): Promise<ToolResult> {
  const patient = await findPatientByName(args.patient_name);
  if (!patient) return { success: false, data: { error: `Patient "${args.patient_name}" not found` } };

  // Translate to patient-friendly language
  const messages: GeminiMessage[] = [
    { role: 'user', parts: [{ text: `Translate this clinical instruction into warm, clear, patient-friendly language. Keep medical facts accurate but use simple words.\n\nInstruction: "${args.instruction}"` }] },
  ];
  const translation = await callGemini('You translate clinical instructions into simple, warm patient language.', messages, undefined, undefined, { model: CLINICAL_MODEL });

  await db.insertProviderInstruction(patient.id, 'provider', args.instruction_type || 'general', args.instruction, translation.text || args.instruction);

  // Queue for delivery
  await db.insertProactiveEvent({
    patient_id: patient.id,
    event_type: 'provider_instruction_delivery',
    priority: 'high',
    message_for_patient: translation.text || args.instruction,
    trigger_reason: `Provider instruction: ${args.instruction_type || 'general'}`,
    status: 'pending',
  });

  return {
    success: true,
    data: {
      sent: true,
      patient_name: patient.name,
      clinical_instruction: args.instruction,
      patient_friendly_version: translation.text,
    },
  };
}

async function schedulePatientAppointment(args: any): Promise<ToolResult> {
  const patient = await findPatientByName(args.patient_name);
  if (!patient) return { success: false, data: { error: `Patient "${args.patient_name}" not found` } };

  // Parse timeframe
  let scheduledAt: Date;
  const tf = (args.timeframe || '').toLowerCase();
  if (tf.includes('asap') || tf.includes('tomorrow')) scheduledAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
  else if (tf.includes('next week')) scheduledAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  else if (tf.includes('2 week') || tf.includes('two week')) scheduledAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
  else scheduledAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

  // Skip weekends
  while (scheduledAt.getDay() === 0 || scheduledAt.getDay() === 6) {
    scheduledAt.setDate(scheduledAt.getDate() + 1);
  }
  scheduledAt.setHours(10, 0, 0, 0); // Default 10 AM

  const appointment = await db.insertAppointment({
    patient_id: patient.id,
    provider_name: 'Your provider',
    appointment_type: args.appointment_type || 'follow_up',
    scheduled_at: scheduledAt.toISOString(),
    notes: args.reason,
  });

  // Notify patient
  await db.insertProactiveEvent({
    patient_id: patient.id,
    event_type: 'appointment_reminder',
    priority: 'normal',
    message_for_patient: `Your doctor has scheduled a ${args.appointment_type || 'follow-up'} appointment for ${scheduledAt.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })} at ${scheduledAt.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}. I'll remind you the day before.`,
    trigger_reason: 'Provider scheduled appointment',
    status: 'pending',
  });

  return {
    success: true,
    data: {
      booked: true,
      patient_name: patient.name,
      appointment,
      scheduled: scheduledAt.toISOString(),
    },
  };
}

async function generateClinicalReport(args: any): Promise<ToolResult> {
  const patient = await findPatientByName(args.patient_name);
  if (!patient) return { success: false, data: { error: `Patient "${args.patient_name}" not found` } };

  const days = args.period_days || 30;
  const [checkins, escalations] = await Promise.all([
    db.getRecentCheckIns(patient.id, days),
    db.getActiveEscalations(patient.id),
  ]);

  const reportPrompts: Record<string, string> = {
    soap_note: `Generate a SOAP note for ${patient.name}. Include Subjective (patient reports), Objective (vitals, weights), Assessment (clinical impression), Plan (next steps).`,
    referral_letter: `Generate a referral letter for ${patient.name} to a specialist. Include diagnosis, current medications, relevant history, and reason for referral.`,
    pre_auth_letter: `Generate a prior authorization letter for ${patient.name}. Include medical necessity, diagnosis codes, current treatment, and why the requested service is needed.`,
    summary_report: `Generate a comprehensive clinical summary for ${patient.name} covering the last ${days} days.`,
  };

  const messages: GeminiMessage[] = [
    { role: 'user', parts: [{ text: `${reportPrompts[args.report_type] || reportPrompts.summary_report}\n\nPatient: ${JSON.stringify({ name: patient.name, age: patient.age, hf_type: patient.hf_type, nyha_class: patient.nyha_class, ef: patient.ejection_fraction, medications: patient.medications })}\nCheck-ins (${days}d): ${JSON.stringify(checkins.slice(0, 10))}\nEscalations: ${JSON.stringify(escalations)}${args.additional_context ? `\nAdditional context: ${args.additional_context}` : ''}` }] },
  ];

  const report = await callGemini('You are a clinical documentation specialist. Generate professional, accurate medical documents.', messages, undefined, undefined, { model: CLINICAL_MODEL });

  return {
    success: true,
    data: {
      report_type: args.report_type,
      patient_name: patient.name,
      content: report.text,
      generated_at: new Date().toISOString(),
    },
  };
}

async function getDailyDigest(): Promise<ToolResult> {
  const today = new Date().toISOString().split('T')[0];
  const startOfDay = new Date(); startOfDay.setHours(0, 0, 0, 0);

  // Was one getRecentCheckIns per patient — 174 sequential round-trips, which pushed this
  // past a 45s timeout. Same N+1 the provider briefing had; same batched helper fixes it.
  const [patients, escalations, checkedIn] = await Promise.all([
    db.getAllActivePatients(),
    db.getAllActiveEscalations(),
    db.countPatientsCheckedInSince(startOfDay.toISOString()),
  ]);

  const missed = Math.max(0, patients.length - checkedIn);

  return {
    success: true,
    data: {
      date: today,
      total_patients: patients.length,
      checked_in_today: checkedIn,
      missed_checkin: missed,
      active_escalations: escalations.length,
      escalation_details: escalations.slice(0, 5).map((e: any) => ({
        patient: e.patients?.name || 'Unknown',
        urgency: e.urgency,
        reason: e.reason,
      })),
    },
  };
}

async function togglePostDischarge(args: any): Promise<ToolResult> {
  const patient = await findPatientByName(args.patient_name);
  if (!patient) return { success: false, data: { error: `Patient "${args.patient_name}" not found` } };

  await db.updatePatient(patient.id, { post_discharge_mode: args.activate });

  if (args.activate) {
    const deactivateAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    await db.insertProactiveEvent({
      patient_id: patient.id,
      event_type: 'post_discharge_activated',
      priority: 'high',
      message_for_patient: `Your care team has activated enhanced monitoring after your hospital stay. I'll be checking in more frequently and watching your vitals more closely for the next 30 days.`,
      trigger_reason: `Post-discharge mode activated by provider. Auto-deactivates ${deactivateAt.toISOString().split('T')[0]}`,
      status: 'pending',
    });
  }

  return {
    success: true,
    data: {
      patient_name: patient.name,
      post_discharge_mode: args.activate,
      message: args.activate
        ? `Post-discharge high-alert mode activated for ${patient.name}. Tighter thresholds, 12h check-in frequency. Auto-deactivates in 30 days.`
        : `Post-discharge mode deactivated for ${patient.name}. Normal monitoring resumed.`,
    },
  };
}

async function generateIntelligencePackProvider(args: any): Promise<ToolResult> {
  const { generateIntelligencePack } = await import('./intelligence-pack.js');
  const patient = await findPatientByName(args.patient_name);
  if (!patient) return { success: false, data: { error: `Patient "${args.patient_name}" not found` } };
  return generateIntelligencePack({ patient_id: patient.id, appointment_type: 'follow_up' });
}
