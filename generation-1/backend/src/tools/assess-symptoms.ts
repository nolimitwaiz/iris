import type { ToolResult } from '../agent/types.js';
import { db } from '../db/supabase.js';

interface AssessArgs {
  patient_id?: string;
  dyspnea_at_rest: boolean;
  dyspnea_on_exertion: boolean;
  exertion_level?: string;
  fatigue_level?: string;
  orthopnea?: boolean;
  edema_present?: boolean;
}

export async function assessNYHAClass(args: AssessArgs): Promise<ToolResult> {
  const { dyspnea_at_rest, dyspnea_on_exertion, exertion_level, fatigue_level, orthopnea, edema_present } = args;

  let nyhaClass: number;
  let explanation: string;

  // NYHA Classification Decision Tree — pure deterministic logic
  if (dyspnea_at_rest) {
    nyhaClass = 4;
    explanation = 'Class IV: Symptoms at rest. Unable to carry out any physical activity without discomfort. Symptoms of heart failure present even at rest.';
  } else if (exertion_level === 'minimal' || (dyspnea_on_exertion && fatigue_level === 'severe')) {
    nyhaClass = 4;
    explanation = 'Class IV: Symptoms with minimal exertion. Severe limitation of physical activity.';
  } else if (exertion_level === 'less_than_ordinary' || orthopnea || (dyspnea_on_exertion && fatigue_level === 'moderate')) {
    nyhaClass = 3;
    explanation = 'Class III: Symptoms with less than ordinary activity. Marked limitation of physical activity. Comfortable at rest but ordinary activity causes symptoms.';
  } else if (dyspnea_on_exertion || edema_present || fatigue_level === 'mild') {
    nyhaClass = 2;
    explanation = 'Class II: Symptoms with ordinary activity. Slight limitation of physical activity. Comfortable at rest but ordinary physical activity results in fatigue, palpitation, or dyspnea.';
  } else {
    nyhaClass = 1;
    explanation = 'Class I: No limitation of physical activity. Ordinary physical activity does not cause undue fatigue, palpitation, or dyspnea.';
  }

  // Check for worsening
  let worsened = false;
  let previousClass: number | null = null;
  if (args.patient_id) {
    try {
      const patient = await db.getOrCreatePatient(args.patient_id);
      previousClass = patient.nyha_class;
      if (previousClass && nyhaClass > previousClass) {
        worsened = true;
      }
      // Update patient record
      await db.updatePatient(args.patient_id, { nyha_class: nyhaClass });
    } catch (e) { /* continue without DB */ }
  }

  const alerts: ToolResult['alerts'] = [];
  if (worsened) {
    alerts.push({
      severity: nyhaClass >= 3 ? 'red' : 'yellow',
      code: 'NYHA_WORSENED',
      reason: `NYHA class worsened from ${previousClass} to ${nyhaClass}`,
    });
  }
  if (nyhaClass >= 3) {
    alerts.push({
      severity: 'red',
      code: 'NYHA_SEVERE',
      reason: `NYHA Class ${nyhaClass === 4 ? 'IV' : 'III'} — significant functional limitation`,
    });
  }

  return {
    success: true,
    data: {
      nyha_class: nyhaClass,
      nyha_roman: ['I', 'II', 'III', 'IV'][nyhaClass - 1],
      explanation,
      previous_class: previousClass,
      worsened,
    },
    alerts,
  };
}
