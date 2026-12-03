// IMMEDIATE — no questions, call 911 now
const IMMEDIATE_PATTERNS = [
  { pattern: /\b(crushing\s*(chest|pain)|can'?t\s*breathe|cannot\s*breathe|struggling\s*to\s*breathe|can'?t\s*get\s*air)\b/i, symptom: 'severe cardiac/respiratory distress' },
  { pattern: /\b(passed?\s*out|faint(ed|ing)?|lost\s*consciousness|blacked?\s*out)\b/i, symptom: 'loss of consciousness' },
  { pattern: /\b(having\s*a\s*(heart\s*attack|stroke))\b/i, symptom: 'possible cardiac emergency' },
  { pattern: /\b(chest\s*pain.*can'?t\s*breathe|can'?t\s*breathe.*chest\s*pain)\b/i, symptom: 'chest pain with breathing difficulty' },
];

// TRIAGE — ask clarifying questions before deciding
const TRIAGE_PATTERNS = [
  { pattern: /\b(chest\s*pain|chest\s*hurts|chest\s*tight|chest\s*discomfort|chest\s*pressure)\b/i, symptom: 'chest symptoms' },
];

export interface EmergencyResult {
  isEmergency: boolean;
  isTriage?: boolean;
  response?: string;
  symptom?: string;
  triagePrompt?: string;
}

export function checkEmergency(message: string, patientName?: string): EmergencyResult {
  const name = patientName || 'Please';

  // Check IMMEDIATE first — these override everything
  for (const { pattern, symptom } of IMMEDIATE_PATTERNS) {
    if (pattern.test(message)) {
      return {
        isEmergency: true,
        symptom,
        response: `${name}, call 911 right now. Tell them you're experiencing ${symptom} and that you have heart failure. Do not wait — call immediately. If someone is with you, have them call while you stay still. I'm alerting your care team.`,
      };
    }
  }

  // Check TRIAGE — chest pain without acute modifiers
  for (const { pattern, symptom } of TRIAGE_PATTERNS) {
    if (pattern.test(message)) {
      return {
        isEmergency: false,
        isTriage: true,
        symptom,
        triagePrompt: `CHEST PAIN TRIAGE PROTOCOL — The patient reports chest symptoms. You MUST ask these questions one at a time before making any recommendation:

1. "Can you tell me exactly where you feel the pain or discomfort?"
2. "What does it feel like — is it sharp, pressure, burning, or aching?"
3. "When did it start, and what were you doing when it began?"

AFTER getting answers, assess:
- If CARDIAC-SOUNDING (pressure/squeezing, center of chest, exertion-related, radiating to arm/jaw/back, with shortness of breath or sweating): Tell them to call 911 immediately.
- If MUSCULOSKELETAL (sharp, positional, reproducible with movement, localized to one spot): Recommend contacting their doctor within 24 hours. Do NOT say call 911.
- If UNCERTAIN: err on the side of caution — recommend calling their doctor now or going to the ER.

NEVER skip the triage questions. NEVER immediately say "call 911" for chest pain without asking first.`,
      };
    }
  }

  return { isEmergency: false };
}
