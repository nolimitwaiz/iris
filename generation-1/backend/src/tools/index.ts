import type { ToolResult } from '../agent/types.js';
import { assessNYHAClass } from './assess-symptoms.js';
import { checkWeightTrend } from './check-weight-trend.js';
import { checkMedInteractions } from './check-med-interactions.js';
import { logDailyCheckin } from './log-checkin.js';
import { escalateToProvider } from './escalate.js';
import { findProviders } from './find-providers.js';
import { getProviderDetails } from './get-provider-details.js';
import { checkProviderAvailability } from './check-provider-availability.js';
import { prepareBooking } from './prepare-booking.js';
import { checkInsuranceCoverage } from './check-insurance-coverage.js';
import { findAffordableCare } from './find-affordable-care.js';
import { webSearch } from './web-search.js';
import { recallPatientHistory } from './recall-memory.js';
import { saveImportantNote } from './save-memory.js';
import { getDietaryGuidance } from './get-dietary-guidance.js';
import { getExerciseGuidance } from './get-exercise-guidance.js';
import { managePatientGoals } from './manage-patient-goals.js';
import { relayToProvider } from './relay-to-provider.js';
import { manageAppointment } from './manage-appointment.js';
import { getHealthMetrics } from './get-health-metrics.js';
import { generateIntelligencePack } from './intelligence-pack.js';

type ToolFn = (args: any) => Promise<ToolResult>;

export const toolRegistry = new Map<string, { execute: ToolFn }>([
  // Clinical
  ['assess_nyha_class', { execute: assessNYHAClass }],
  ['check_weight_trend', { execute: checkWeightTrend }],
  ['check_med_interactions', { execute: checkMedInteractions }],
  ['log_daily_checkin', { execute: logDailyCheckin }],
  ['escalate_to_provider', { execute: escalateToProvider }],
  // Provider discovery
  ['find_providers', { execute: findProviders }],
  ['get_provider_details', { execute: getProviderDetails }],
  ['check_provider_availability', { execute: checkProviderAvailability }],
  ['prepare_booking', { execute: prepareBooking }],
  // Insurance
  ['check_insurance_coverage', { execute: checkInsuranceCoverage }],
  ['find_affordable_care', { execute: findAffordableCare }],
  // Web
  ['web_search', { execute: webSearch }],
  // Memory
  ['recall_patient_history', { execute: recallPatientHistory }],
  ['save_important_note', { execute: saveImportantNote }],
  // Lifestyle guidance
  ['get_dietary_guidance', { execute: getDietaryGuidance }],
  ['get_exercise_guidance', { execute: getExerciseGuidance }],
  // Goals & communication
  ['manage_patient_goals', { execute: managePatientGoals }],
  ['relay_to_provider', { execute: relayToProvider }],
  ['manage_appointment', { execute: manageAppointment }],
  ['get_health_metrics', { execute: getHealthMetrics }],
  ['generate_intelligence_pack', { execute: generateIntelligencePack }],
]);
