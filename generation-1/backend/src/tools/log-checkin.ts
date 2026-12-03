import type { ToolResult } from '../agent/types.js';
import { db } from '../db/supabase.js';

interface CheckinArgs {
  patient_id: string;
  weight_lbs?: number;
  blood_pressure_systolic?: number;
  blood_pressure_diastolic?: number;
  heart_rate?: number;
  symptoms?: string[];
  mood?: string;
  medications_taken?: boolean;
  notes?: string;
}

export async function logDailyCheckin(args: CheckinArgs): Promise<ToolResult> {
  const { patient_id, weight_lbs, blood_pressure_systolic, blood_pressure_diastolic, heart_rate, symptoms = [], mood, medications_taken, notes } = args;

  const alerts: ToolResult['alerts'] = [];

  // Check for concerning symptoms
  const emergencySymptoms = ['chest_pain', 'syncope', 'severe_breathing_difficulty'];
  const severeSymptoms = ['orthopnea', 'paroxysmal_nocturnal_dyspnea'];

  for (const s of symptoms) {
    const normalized = s.toLowerCase().replace(/\s+/g, '_');
    if (emergencySymptoms.includes(normalized)) {
      alerts.push({ severity: 'emergency', code: 'EMERGENCY_SYMPTOM', reason: `Emergency symptom reported: ${s}` });
    } else if (severeSymptoms.includes(normalized)) {
      alerts.push({ severity: 'red', code: 'SEVERE_SYMPTOM', reason: `Severe symptom reported: ${s}` });
    }
  }

  // Medication adherence
  if (medications_taken === false) {
    const recent = await db.getRecentCheckIns(patient_id, 3);
    const missedStreak = recent.filter(c => c.medications_taken === false).length + 1;
    if (missedStreak >= 2) {
      alerts.push({ severity: 'yellow', code: 'MEDS_MISSED_STREAK', reason: `Medications missed ${missedStreak} consecutive days` });
    } else {
      alerts.push({ severity: 'yellow', code: 'MEDS_MISSED', reason: 'Medication missed today' });
    }
  }

  // BP/HR alerts
  if (blood_pressure_systolic && (blood_pressure_systolic > 180 || blood_pressure_systolic < 90)) {
    alerts.push({ severity: blood_pressure_systolic > 180 ? 'red' : 'yellow', code: 'BP_ABNORMAL', reason: `Blood pressure ${blood_pressure_systolic}/${blood_pressure_diastolic || '?'} mmHg` });
  }
  if (heart_rate && (heart_rate > 120 || heart_rate < 50)) {
    alerts.push({ severity: 'yellow', code: 'HR_ABNORMAL', reason: `Heart rate ${heart_rate} bpm` });
  }

  const checkinId = await db.insertCheckIn(patient_id, {
    weight_lbs, blood_pressure_systolic, blood_pressure_diastolic, heart_rate,
    symptoms: symptoms.join(', '), mood, medications_taken, notes,
  });

  return {
    success: true,
    data: {
      checkin_id: checkinId,
      weight_recorded: weight_lbs || null,
      bp: blood_pressure_systolic ? `${blood_pressure_systolic}/${blood_pressure_diastolic || '?'}` : null,
      hr: heart_rate || null,
      symptoms_count: symptoms.length,
      mood,
      medications_taken,
    },
    alerts,
  };
}
