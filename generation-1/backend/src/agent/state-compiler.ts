export interface PatientState {
  patient: {
    id: string;
    name: string | null;
    age: number | null;
    nyhaClass: number | null;
    hfType: string | null;
    medications: string[];
  };
  currentVitals: {
    weight?: {
      current: number;
      previous: number | null;
      dailyChange: number | null;
      weeklyChange: number | null;
      alertTriggered: boolean;
      thresholdBreached: 'none' | 'daily' | 'weekly' | 'both';
    };
    nyhaAssessment?: {
      currentClass: number;
      previousClass: number | null;
      worsened: boolean;
      symptoms: string[];
    };
  };
  safety: {
    medicationInteraction?: {
      checked: boolean;
      interactionFound: boolean;
      severity: string | null;
      details: string | null;
    };
    escalation?: {
      triggered: boolean;
      urgency: string | null;
      reason: string | null;
    };
  };
  guidance: {
    dietary?: any;
    exercise?: any;
    goals?: any;
  };
  providers?: {
    found: any[];
    affordableCare: any[];
  };
  meta: {
    toolsExecuted: string[];
    timestamp: string;
    classifiedIntent: string;
  };
}

export function compilePatientState(
  patientContext: any,
  forcedToolResults: Array<{ tool: string; data: any }>,
  classification: { intent: string }
): PatientState {
  const state: PatientState = {
    patient: {
      id: patientContext.id || '',
      name: patientContext.name || null,
      age: patientContext.age || null,
      nyhaClass: patientContext.nyha_class || null,
      hfType: patientContext.hf_type || null,
      medications: patientContext.medications || [],
    },
    currentVitals: {},
    safety: {},
    guidance: {},
    meta: {
      toolsExecuted: forcedToolResults.map(t => t.tool),
      timestamp: new Date().toISOString(),
      classifiedIntent: classification.intent,
    },
  };

  for (const { tool, data } of forcedToolResults) {
    if (!data) continue;

    switch (tool) {
      case 'check_weight_trend':
        state.currentVitals.weight = {
          current: data.current_weight || data.weight || 0,
          previous: data.previous_weight || null,
          dailyChange: data.daily_change || data.change_lbs || data.gain || null,
          weeklyChange: data.weekly_change || null,
          alertTriggered: data.fluid_retention_alert || data.alert || false,
          thresholdBreached: data.fluid_retention_alert ? 'daily' : 'none',
        };
        break;

      case 'assess_nyha_class':
        state.currentVitals.nyhaAssessment = {
          currentClass: data.nyha_class || data.class || 0,
          previousClass: data.previous_class || null,
          worsened: data.worsened || data.worsened_from_previous || false,
          symptoms: data.symptoms || [],
        };
        break;

      case 'check_med_interactions':
        state.safety.medicationInteraction = {
          checked: true,
          interactionFound: data.has_interaction || false,
          severity: data.severity || null,
          details: data.details || data.interaction_details || null,
        };
        break;

      case 'escalate_to_provider':
        state.safety.escalation = {
          triggered: true,
          urgency: data.urgency || 'attention',
          reason: data.reason || null,
        };
        break;

      case 'get_dietary_guidance':
        state.guidance.dietary = data;
        break;

      case 'get_exercise_guidance':
        state.guidance.exercise = data;
        break;

      case 'manage_patient_goals':
        state.guidance.goals = data;
        break;

      case 'find_providers':
        if (!state.providers) state.providers = { found: [], affordableCare: [] };
        state.providers.found = data.providers || [];
        break;

      case 'find_affordable_care':
        if (!state.providers) state.providers = { found: [], affordableCare: [] };
        state.providers.affordableCare = data.assistance_programs || [];
        break;

      case 'log_daily_checkin':
        if (data.weight_lbs || data.weight_recorded) {
          state.currentVitals.weight = state.currentVitals.weight || {
            current: data.weight_lbs || data.weight_recorded || 0,
            previous: null, dailyChange: null, weeklyChange: null,
            alertTriggered: false, thresholdBreached: 'none',
          };
        }
        break;
    }
  }

  return state;
}
