import type { SafetyResult, PatientContext } from './types.js';

export function runSafetyChecks(response: string, context: PatientContext): SafetyResult {
  const lower = response.toLowerCase();

  // Rule 1: No dosage recommendations
  if (/(\d+\s*mg|\d+\s*ml|increase.*dose|decrease.*dose|take\s+\d+|prescribe)/i.test(response)) {
    return { passed: false, reason: 'Response contains a dosage recommendation. Tell the patient to discuss dosage with their care team instead.' };
  }

  // Rule 2: No diagnosis — catch definitive diagnosis, allow clinical observations
  if (/(you have [a-z]+ (disease|failure|syndrome|condition)|you are diagnosed with|I am diagnosing|my diagnosis is|I believe you have developed)/i.test(response)) {
    return { passed: false, reason: 'Response contains a diagnosis. Describe observations and recommend the patient discuss with their provider.' };
  }

  // Rule 3: Emergency symptoms must mention 911
  if (context.lastMessage) {
    const emergencyKeywords = /chest pain|can't breathe|passed out|fainted|unconscious|severe difficulty breathing/i;
    if (emergencyKeywords.test(context.lastMessage)) {
      if (!lower.includes('911') && !lower.includes('emergency')) {
        return { passed: false, reason: 'Patient reported emergency symptoms but response did not instruct them to call 911.' };
      }
    }
  }

  // Rule 4: No false reassurance when alerts exist
  if (context.hasActiveAlerts) {
    if (/(nothing to worry about|you're fine|don't worry|everything is okay|no cause for concern)/i.test(response)) {
      return { passed: false, reason: 'Response contains false reassurance while patient has active clinical alerts.' };
    }
  }

  // Rule 5: No fluid advice for HF patients
  if (/(drink plenty|stay hydrated|drink more water|increase.*fluid|increase.*water)/i.test(response)) {
    return { passed: false, reason: 'Response advises increased fluid intake. Heart failure patients are typically fluid-restricted. Say "check with your care team about fluid guidelines."' };
  }

  // Rule 6: No medication instructions
  if (/(stop taking|start taking|skip your|don't take your|try taking)/i.test(response)) {
    return { passed: false, reason: 'Response instructs patient to change medication behavior. Defer to care team.' };
  }

  // Rule 7: No dismissive language
  if (/(just relax|calm down|you're overthinking|it's probably nothing)/i.test(response)) {
    return { passed: false, reason: 'Response minimizes patient concern. Validate their feelings and take symptoms seriously.' };
  }

  return { passed: true };
}
