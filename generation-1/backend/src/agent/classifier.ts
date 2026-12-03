export interface ClassificationResult {
  intent: string;
  isClinical: boolean;
  forcedTools: string[];
  extractedValues: Record<string, any>;
}

const WEIGHT = [/\b(\d{2,3})\s*(lbs?|pounds?)\b/i, /\bweigh\w*\s+(\d{2,3})\b/i, /\bgained?\s+(\d+)\s*(lbs?|pounds?)\b/i, /\blost\s+(\d+)\s*(lbs?|pounds?)\b/i, /\bweight\s+(is|was|went)\s+(up|down)\b/i, /\bscale\s+say/i, /\b(gained|lost)\s+weight\b/i];
const SYMPTOM = [/\b(swollen|swell|edema|puffy|puff)\b/i, /\b(short\s*of\s*breath|breathless|can'?t\s*breathe|winded|out\s*of\s*breath)\b/i, /\b(dizzy|dizziness|lightheaded)\b/i, /\b(tired|fatigue|exhausted|no\s*energy|weak)\b/i, /\b(ankle|leg|feet|foot)\s*(swollen|puffy)\b/i, /\b(nausea|vomit)\b/i, /\b(can'?t|trouble)\s*sleep\b/i, /\b(getting\s*worse|worsening)\b/i, /\bcough\w*\s*(at\s*night|lying|worse)\b/i, /\b(chest\s*(tight|pressure|discomfort))\b/i];
const MEDICATION = [/\b(can\s+I\s+take|should\s+I\s+take|is\s+it\s+safe\s+to\s+take|is\s+it\s+ok\s+to\s+take)\b/i, /\b(advil|ibuprofen|ibprofen|tylenol|aspirin|nsaid|aleve|motrin|naproxen)\b/i, /\b(medication|medicine|pill|drug)\s*(interact|mix|combine|with)\b/i, /\b(side\s*effect|reaction)\b/i, /\b(skip|miss|forgot)\s*(my\s*)?(med|medication|pill|dose)\b/i, /\b(give|gave)\s+me\s+(a\s+)?(medicine|pill|drug)\b/i];
const DIET = [/\b(eat|food|foods|diet|meal|sodium|salt|salty|cook|recipe|nutrition)\b/i, /\b(can\s+I\s+eat|should\s+I\s+(eat|avoid))\b/i, /\b(fluid|water|drink)\s*(intake|restrict|limit)\b/i, /\b(potassium|restaurant|fast\s*food|takeout|hungry|appetite|snack)\b/i, /\bwhat\s*(should|can)\s*I\s*(eat|have|avoid)\b/i];
const EXERCISE = [/\b(exercise|workout|walk(ing)?|run(ning)?|jog|swim|bike|cycling|gym|active|activity|steps|stairs)\b/i, /\b(can\s+I\s+(exercise|walk|run))\b/i, /\bis\s+it\s+safe\s+to\s+(walk|exercise|go)\b/i, /\b(physical\s*(therapy|activity))\b/i];
const PROVIDER = [/\b(find|need|looking\s*for)\s*(me\s*)?(a\s*)?(doctor|cardiolog|specialist|clinic|provider)\b/i, /\b(new\s+doctor|recommend\s*(a\s*)?doctor)\b/i, /\bnear\s*me\b/i, /\breferral\b/i];
const INSURANCE = [/\b(afford|can'?t\s+pay|too\s+expensive|free\s*(clinic|care)|sliding\s*scale)\b/i, /\b(uninsured|no\s+insurance|lost\s*(my\s*)?insurance|medicaid|medicare)\b/i, /\b(assistance\s*program|financial\s*help|help\s*paying)\b/i];
const CHECKIN = [/\b(check\s*in|checking\s*in|daily\s*report)\b/i, /\btook\s*(all\s*)?(my\s*)?(meds|medication|pills)\b/i];
const GOAL = [/\b(goal|target|progress|track)\b/i, /\b(want\s+to\s+(lose|gain|walk|exercise))\b/i];
const EMOTIONAL = [/\b(scared|afraid|anxious|worried|depressed|sad|lonely|hopeless|overwhelm)\b/i, /\bfeel\s+(terrible|awful|bad|down|lost)\b/i];
const METRICS = [/\b(my|show|what)\s*(vitals?|metrics?|numbers?|readings?|stats?)\b/i, /\b(blood\s*pressure|bp|heart\s*rate|pulse|oxygen|spo2|o2)\s*(history|trend|readings?|numbers?)?\b/i, /\b(how\s+is|what\s+is)\s+my\s+(blood\s*pressure|bp|heart\s*rate|pulse)\b/i];
const DETERIORATION = [
  /\bwhat\s+changed\b/i,
  /\bwhy\b.{0,40}\b(worse|swollen|gaining|breath|so\s+tired)\b/i,
  /\bfeel(ing)?\s+worse\b/i,
  /\b(getting|got)\s+worse\b/i,
];
const APPOINTMENT = [/\b(schedule|book|make|set\s*up|need)\s*(an?\s*)?(appointment|visit|checkup)\b/i, /\b(see|visit)\s*(my\s*)?(doctor|cardiologist|provider)\b/i, /\b(reschedule|cancel|change)\s*(my\s*)?(appointment|visit)\b/i, /\b(when\s+is|do\s+I\s+have)\s*(my\s*)?(next\s*)?(appointment|visit)\b/i, /\bfollow\s*up\b/i];

function test(patterns: RegExp[], msg: string): boolean { return patterns.some(p => p.test(msg)); }

/**
 * Asking *about* the weight history, as opposed to reporting a number.
 *
 * Every WEIGHT pattern needs a figure or an explicit "went up/down", so "has my weight been
 * trending up?" matched nothing, no tool was forced, and Iris answered from whatever number
 * happened to be in the conversation — confidently, and without ever reading the record.
 * A trend question is the one case where the answer is *only* in the data.
 *
 * Kept separate from WEIGHT because these must never log a check-in: the patient is asking
 * a question, not stepping on a scale.
 */
const WEIGHT_TREND_QUERY = [
  /\b(weight|weigh)\w*\s*(been\s+)?(trend\w*|going|creeping|climbing|drifting|changing)\b/i,
  /\b(trend\w*|going|creeping|climbing)\s*(up|down|higher|lower)\b.*\bweight\b/i,
  /\b(how'?s|hows|what'?s|whats|check)\s*(my\s*)?weight\b/i,
  /\bweight\s*(trend|history|chart|log|record|pattern)\b/i,
  /\b(am\s+i|have\s+i\s+been)\s+(gaining|losing)\b/i,
];

function extractWeight(msg: string): number | null {
  for (const p of WEIGHT) {
    const m = msg.match(p);
    if (m?.[1] && !isNaN(parseInt(m[1]))) return parseInt(m[1]);
  }
  return null;
}

export function classifyMessage(message: string): ClassificationResult {
  const w = extractWeight(message);

  // ═══ MULTI-SIGNAL CHECK-IN — detect FIRST (weight + meds + mood = check-in) ═══
  const hasWeight = test(WEIGHT, message);
  const hasMeds = /\b(took|taking|missed|skipped)\s*(all\s*)?(my\s*)?(meds|medication|pills?|dose|medicine)\b/i.test(message);
  const hasMood = /\b(feel|feeling)\s+(okay|ok|good|great|fine|bad|terrible|tired|alright|better|worse|so-so)\b/i.test(message) || /\bi'?m\s+(okay|ok|good|fine|doing\s+(well|okay|fine))\b/i.test(message);
  const checkinSignals = [hasWeight, hasMeds, hasMood].filter(Boolean).length;

  if (checkinSignals >= 2 || (test(CHECKIN, message) && checkinSignals >= 1)) {
    const tools = ['log_daily_checkin'];
    if (hasWeight && w) tools.push('check_weight_trend');
    return { intent: 'checkin', isClinical: true, forcedTools: tools, extractedValues: { weight_lbs: w } };
  }

  // ═══ SINGLE-INTENT DETECTION ═══
  // Trend question before the number check: "am I gaining?" carries no figure, and the
  // answer must come from the record rather than from the conversation.
  if (test(WEIGHT_TREND_QUERY, message)) {
    return { intent: 'weight_report', isClinical: true, forcedTools: ['check_weight_trend'], extractedValues: {} };
  }
  if (hasWeight) {
    const tools = ['check_weight_trend'];
    if (test(SYMPTOM, message)) tools.push('assess_nyha_class');
    return { intent: 'weight_report', isClinical: true, forcedTools: tools, extractedValues: { weight_lbs: w } };
  }
  if (test(SYMPTOM, message)) return { intent: 'symptom_report', isClinical: true, forcedTools: ['assess_nyha_class'], extractedValues: {} };
  if (test(MEDICATION, message)) return { intent: 'medication_question', isClinical: true, forcedTools: ['check_med_interactions'], extractedValues: {} };
  if (test(METRICS, message)) return { intent: 'health_metrics', isClinical: true, forcedTools: ['get_health_metrics'], extractedValues: {} };
  if (test(APPOINTMENT, message)) return { intent: 'appointment', isClinical: false, forcedTools: ['manage_appointment'], extractedValues: {} };
  if (test(PROVIDER, message)) return { intent: 'provider_search', isClinical: false, forcedTools: ['find_providers'], extractedValues: {} };
  if (test(INSURANCE, message)) return { intent: 'insurance_question', isClinical: false, forcedTools: ['find_affordable_care'], extractedValues: {} };
  if (test(DIET, message)) return { intent: 'diet_question', isClinical: true, forcedTools: ['get_dietary_guidance'], extractedValues: {} };
  if (test(EXERCISE, message)) return { intent: 'exercise_question', isClinical: true, forcedTools: ['get_exercise_guidance'], extractedValues: {} };
  if (test(DETERIORATION, message) || (/\bwhat'?s\s+going\s+on\b/i.test(message) && (test(SYMPTOM, message) || test(WEIGHT, message)))) {
    return {
      intent: 'deterioration_investigate',
      isClinical: true,
      forcedTools: ['get_health_metrics', 'assess_nyha_class'],
      extractedValues: {},
    };
  }
  if (test(GOAL, message)) return { intent: 'goal_question', isClinical: false, forcedTools: ['manage_patient_goals'], extractedValues: {} };
  if (test(EMOTIONAL, message)) return { intent: 'emotional', isClinical: false, forcedTools: [], extractedValues: {} };
  return { intent: 'casual', isClinical: false, forcedTools: [], extractedValues: {} };
}

// ═══ PROVIDER CLASSIFIER ═══
const P_ATTENTION = [
  /\b(who\s+needs|attention|urgent|critical|needs\s+me|needs\s+my)\b/i,
  /\b(alert|escalat|concern|flag)\b/i,
  // Silence is the other way a patient needs you. get_attention_needed already reports
  // days_silent, but without this the question routed to no tool at all and Iris answered
  // "I can't filter by that" while holding the answer.
  /\b(haven'?t|have\s+not|hasn'?t|has\s+not)\s+(heard|spoken|talked|seen)\b/i,
  /\b(no\s+contact|not\s+heard\s+from|gone\s+quiet|fallen\s+off|dropped\s+off|inactive|silent)\b/i,
  /\b(hasn'?t|haven'?t|have\s+not|has\s+not)\s+(checked\s*-?\s*in|logged|responded)\b/i,
];
const P_SUMMARY = [/\b(summarize|summary|how\s+is|tell\s+me\s+about|what'?s\s+(going\s+on|happening)\s+with)\b/i, /\b(update\s+on|status\s+of|check\s+on)\b/i];
const P_INSTRUCT = [/\b(tell|message|instruct|inform|let\s+\w+\s+know|send)\s+\w+/i, /\b(increase|decrease|change|adjust|start|stop|switch)\s+\w*\s*(medication|med|dose|dosage|furosemide|lisinopril|metoprolol)/i];
const P_SCHEDULE = [/\b(schedule|book|get\s+\w+\s+in|follow.?up\s+for|appointment\s+for)\b/i];
const P_REPORT = [/\b(generate|write|draft|create)\s+(a\s+)?(report|note|letter|summary|SOAP|referral|pre.?auth)\b/i];
const P_DIGEST = [/\b(daily|today|this\s+morning|overview|digest|briefing|start\s+of\s+day)\b/i];
const P_INTEL_PACK = [/\b(prep|prepare|intelligence\s*pack|pre.?visit|before\s+(the\s+)?appointment)\b/i];
const P_DISCHARGE = [/\b(post.?discharge|discharge\s+protocol|high.?alert\s+mode)\b/i];
const P_LIST = [/\b(my\s+patients?|patient\s+list|all\s+patients?|how\s+are\s+(they|my\s+patients)|roster)\b/i];

export function classifyProviderMessage(message: string): ClassificationResult {
  if (test(P_ATTENTION, message)) return { intent: 'provider_attention', isClinical: true, forcedTools: ['get_attention_needed'], extractedValues: {} };
  if (test(P_INSTRUCT, message)) return { intent: 'provider_instruct', isClinical: true, forcedTools: ['send_patient_instruction'], extractedValues: {} };
  if (test(P_REPORT, message)) return { intent: 'provider_report', isClinical: true, forcedTools: ['generate_clinical_report'], extractedValues: {} };
  if (test(P_SCHEDULE, message)) return { intent: 'provider_schedule', isClinical: true, forcedTools: ['schedule_patient_appointment'], extractedValues: {} };
  if (test(P_SUMMARY, message)) return { intent: 'provider_summary', isClinical: true, forcedTools: ['get_patient_summary'], extractedValues: {} };
  if (test(P_DIGEST, message)) return { intent: 'provider_digest', isClinical: true, forcedTools: ['get_daily_digest'], extractedValues: {} };
  if (test(P_LIST, message)) return { intent: 'provider_list', isClinical: true, forcedTools: ['get_patient_list'], extractedValues: {} };
  if (test(P_INTEL_PACK, message)) return { intent: 'provider_intel_pack', isClinical: true, forcedTools: ['generate_intelligence_pack'], extractedValues: {} };
  if (test(P_DISCHARGE, message)) return { intent: 'provider_discharge', isClinical: true, forcedTools: [], extractedValues: {} };
  // Fallback: let Gemini decide with provider tools available
  return { intent: 'provider_general', isClinical: true, forcedTools: [], extractedValues: {} };
}
