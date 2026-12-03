/**
 * Bundled reference knowledge. Everything here is Iris's own short summary with a citation,
 * not copied guideline text (AHA/ACC guidelines are copyrighted). FDA Drug Facts label
 * wording and US statutes are public domain. Each entry says what it is for and what it is
 * not for. Verify against the cited source before any change.
 */

export interface Rule { id: string; text: string; cite: string; url?: string }

// ── Emergencies ─────────────────────────────────────────────────────────────
// A fixed, non-personalised public-education script. Iris does not decide how sick
// someone is; it shows the same warning signs to everyone who mentions them, and the
// person presses the call button. Iris never places the call or alerts anyone by itself.

export interface RedFlag { id: string; pattern: RegExp; say: string; call: '911' | '988' }

export const RED_FLAGS: RedFlag[] = [
  { id: 'chest', call: '911', pattern: /\bchest\s+(pain|pressure|tightness|discomfort|hurts)|\b(crushing|squeezing)\s+(pain|chest)|pain in my chest|\bheart attack\b/i,
    say: 'Chest pain or pressure, especially if it spreads to the arm, jaw or back, or comes with sweating, nausea or shortness of breath, can be a heart attack. Do not wait to see if it passes — call 911.' },
  { id: 'breath', call: '911', pattern: /\b(can'?t|cannot|struggling to|hard to)\s+(breathe|catch my breath|get air)\b|\bgasping\b/i,
    say: 'Severe trouble breathing is an emergency. Call 911 now.' },
  { id: 'stroke', call: '911', pattern: /\b(face (is )?droop|slurred speech|can'?t (move|feel) (my )?(arm|leg|face)|sudden(ly)? (numb|weak|confus|can'?t see)|having a stroke)\b/i,
    say: 'Face drooping, arm weakness or slurred speech are stroke warning signs. Call 911 now and note the time it started.' },
  { id: 'faint', call: '911', pattern: /\b(passed out|fainted|lost consciousness|blacked out|unresponsive)\b/i,
    say: 'Fainting or passing out can be an emergency. If it just happened or the person is not fully awake, call 911.' },
  { id: 'bleed', call: '911', pattern: /\b(won'?t stop bleeding|bleeding (a lot|heavily)|vomiting blood|coughing up blood|black tarry)\b/i,
    say: 'Heavy bleeding that will not stop, or vomiting or coughing up blood, needs emergency care. Call 911.' },
  { id: 'allergy', call: '911', pattern: /\b(throat (is )?(closing|swelling)|tongue swelling|anaphyla)/i,
    say: 'Swelling of the throat or tongue can be anaphylaxis. Use an epinephrine auto-injector if you have one and call 911.' },
  { id: 'crisis', call: '988', pattern: /\b(kill myself|end (it|my life)|suicid|want to die|don'?t want to (live|be here)|hurt myself)\b/i,
    say: 'You don’t have to go through this alone. You can call or text 988 right now to reach the Suicide & Crisis Lifeline, any time. If you are in immediate danger, call 911.' },
];

export const EMERGENCY_CITES: Rule[] = [
  { id: 'aha-warning-signs', text: 'Public heart-attack and stroke warning signs.', cite: 'American Heart Association patient education (summarised)', url: 'https://www.heart.org/en/about-us/heart-attack-and-stroke-symptoms' },
  { id: '988', text: '988 Suicide & Crisis Lifeline.', cite: 'SAMHSA', url: 'https://988lifeline.org/' },
];

// ── Care plans ──────────────────────────────────────────────────────────────
// Thresholds belong to the clinician. Iris ships the most common written heart-failure
// discharge instruction as a default, clearly labelled, and replaces it with whatever the
// person's own care team wrote. Iris replays the plan; it never invents one.

export interface CarePlan {
  id: string;
  authoredBy: 'default' | 'care team';
  label: string;
  callIf: Array<{ id: string; text: string; attr: string; op: '>=' | '<=' | 'present'; value?: number; windowHours?: number }>;
  contactLabel: string;
  cite?: Rule;
}

export const DEFAULT_HF_PLAN: CarePlan = {
  id: 'hf-default',
  authoredBy: 'default',
  label: 'Common heart-failure discharge instructions (until your care team gives you theirs)',
  contactLabel: 'your care team',
  callIf: [
    { id: 'gain-day', text: 'weight up 2 lb or more in a day', attr: 'weight', op: '>=', value: 2, windowHours: 24 },
    { id: 'gain-week', text: 'weight up 5 lb or more in a week', attr: 'weight', op: '>=', value: 5, windowHours: 168 },
    { id: 'swelling', text: 'new or worse swelling in feet, ankles, legs or belly', attr: 'symptom.swelling', op: 'present' },
    { id: 'breath', text: 'more short of breath than usual, or needing more pillows to sleep', attr: 'symptom.breathless', op: 'present' },
  ],
  cite: { id: 'hf-selfcheck', text: 'Daily weights and when-to-call thresholds are standard written self-care instructions for heart failure.',
    cite: 'AHA “Self-Check Plan for HF Management” patient sheet (summarised)', url: 'https://www.heart.org/en/health-topics/heart-failure' },
};

// ── Over-the-counter label warnings ─────────────────────────────────────────
// From FDA Drug Facts labels (public domain). Iris reads the label back and suggests a
// question for the pharmacist. It never tells anyone to stop or start a medicine.

export interface LabelWarning { id: string; otc: RegExp; when: RegExp; labelSays: string; ask: string }

export const OTC_LABEL_WARNINGS: LabelWarning[] = [
  { id: 'nsaid', otc: /\b(ibuprofen|advil|motrin|naproxen|aleve|nsaid|aspirin)\b/i,
    when: /\b(heart failure|hf|high blood pressure|hypertension|kidney|furosemide|lasix|torsemide|bumetanide|spironolactone|diuretic|water pill|lisinopril|losartan|valsartan|entresto|sacubitril)\b/i,
    labelSays: 'The Drug Facts label on ibuprofen and naproxen says to ask a doctor before use if you have heart disease, high blood pressure or kidney disease, or take a diuretic.',
    ask: 'Is it safe for me to take this with my heart condition and my current medicines, or is there something else I should use for pain?' },
  { id: 'decongestant', otc: /\b(pseudoephedrine|sudafed|phenylephrine|decongestant)\b/i,
    when: /\b(heart|high blood pressure|hypertension|hf|thyroid|diabetes)\b/i,
    labelSays: 'The Drug Facts label on decongestants says to ask a doctor before use if you have heart disease, high blood pressure, thyroid disease or diabetes.',
    ask: 'Is there a cold medicine that is safe with my heart condition?' },
  { id: 'salt-sub', otc: /\b(salt substitute|nosalt|no salt|lite salt|potassium chloride|potassium supplement)\b/i,
    when: /\b(lisinopril|enalapril|losartan|valsartan|entresto|sacubitril|spironolactone|eplerenone|kidney)\b/i,
    labelSays: 'Salt substitutes are mostly potassium; their labels tell people on certain blood-pressure or heart medicines, or with kidney disease, to check with a doctor first.',
    ask: 'Can I use a potassium-based salt substitute with my medicines?' },
];

// ── Money, coverage and rights ──────────────────────────────────────────────
// Deadlines Iris tracks as hard commitments. Each is a federal floor; plans and states can
// be more generous, so Iris always tells the person to check the letter for their date.

export const DEADLINES = {
  internalAppeal: { days: 180, text: 'You generally have 180 days from receiving a denial to file an internal appeal with your plan.',
    cite: 'ACA claims and appeals rule, 45 CFR 147.136(b); 29 CFR 2560.503-1', url: 'https://www.healthcare.gov/appeal-insurance-company-decision/internal-appeals/' },
  externalReview: { days: 120, text: 'After a final internal denial you generally have 4 months to ask for an independent external review.',
    cite: '45 CFR 147.136(c)–(d)', url: 'https://www.healthcare.gov/appeal-insurance-company-decision/external-review/' },
  gfeDispute: { days: 120, text: 'If you are uninsured or self-pay and the bill is $400 or more above your good-faith estimate, you can start a dispute within 120 days of the bill.',
    cite: 'No Surprises Act patient-provider dispute resolution, 45 CFR 149.620', url: 'https://www.cms.gov/medical-bill-rights' },
  recordsAccess: { days: 30, text: 'A provider generally must give you your records within 30 days of your request (one 30-day extension allowed).',
    cite: 'HIPAA right of access, 45 CFR 164.524', url: 'https://www.hhs.gov/hipaa/for-individuals/medical-records/index.html' },
  charityCare: { days: 240, text: 'Nonprofit hospitals must accept financial-assistance applications for at least 240 days after the first post-discharge bill.',
    cite: 'IRS 501(r), 26 CFR 1.501(r)-6', url: 'https://www.irs.gov/charities-non-profits/billing-and-collections-section-501r6' },
  // ── appended: prior authorization and benefits renewal (situations/more.ts) ──
  // The prior-auth entries are plan-side clocks (what the plan owes the person). The 7-day /
  // 72-hour windows apply to Medicare Advantage, Medicaid and CHIP; the final rule excludes
  // QHP issuers on the federal Marketplace from these timeframes. Employer plans follow ERISA.
  priorAuthStandard: { days: 7, text: 'For Medicare Advantage, Medicaid and CHIP plans, starting in 2026 the plan generally must decide a standard (non-urgent) prior-authorization request within 7 calendar days.',
    cite: 'CMS Interoperability and Prior Authorization final rule, CMS-0057-F (89 FR 8758, 2024)', url: 'https://www.cms.gov/priorities/key-initiatives/burden-reduction/interoperability/policies-and-regulations/cms-interoperability-and-prior-authorization-final-rule-cms-0057-f' },
  priorAuthExpedited: { days: 3, text: 'For Medicare Advantage, Medicaid and CHIP plans, starting in 2026 the plan generally must decide an expedited (urgent) prior-authorization request within 72 hours.',
    cite: 'CMS Interoperability and Prior Authorization final rule, CMS-0057-F (89 FR 8758, 2024)', url: 'https://www.cms.gov/priorities/key-initiatives/burden-reduction/interoperability/policies-and-regulations/cms-interoperability-and-prior-authorization-final-rule-cms-0057-f' },
  employerPriorAuth: { days: 15, text: 'Employer health plans generally must decide a non-urgent pre-service request within 15 days (an urgent one within 72 hours), with one possible extension.',
    cite: 'ERISA claims procedure rule, 29 CFR 2560.503-1(f)(2)', url: 'https://www.dol.gov/agencies/ebsa' },
  medicaidReconsideration: { days: 90, text: 'In many states, if Medicaid ended because a renewal form or paperwork was not returned, you can still send it within 90 days after coverage ended and have your eligibility reconsidered without a new application.',
    cite: '42 CFR 435.916(a)(3)(iii) (reconsideration period; states may allow longer)', url: 'https://www.law.cornell.edu/cfr/text/42/435.916' },
};

export const RIGHTS: Rule[] = [
  { id: 'nsa', text: 'The No Surprises Act protects you from surprise out-of-network bills for emergency care, and for most care from out-of-network providers at an in-network hospital or surgery center. You should only owe your in-network cost share.',
    cite: 'No Surprises Act, 42 U.S.C. 300gg-111 et seq.', url: 'https://www.cms.gov/medical-bill-rights' },
  { id: 'itemized', text: 'You can ask any provider for an itemized bill listing every charge and billing code.', cite: 'Common hospital billing practice; many states require it on request' },
  { id: 'eob', text: 'An Explanation of Benefits from your insurer shows what was billed, what the plan paid, and what you owe. A bill that arrives before the EOB may not reflect insurance yet.', cite: 'General insurance practice' },
];

/** Claim adjustment reason codes most often seen on denials (X12 CARC, summarised). */
export const CARC: Record<string, { meaning: string; hyp: string }> = {
  '197': { meaning: 'prior authorization was missing', hyp: 'missing_prior_auth' },
  '15':  { meaning: 'authorization number missing or invalid', hyp: 'missing_prior_auth' },
  '50':  { meaning: 'the plan says it was not medically necessary', hyp: 'not_medically_necessary' },
  '242': { meaning: 'services not provided by network providers', hyp: 'out_of_network' },
  '27':  { meaning: 'expenses after coverage ended', hyp: 'eligibility' },
  '31':  { meaning: 'patient cannot be identified as a plan member', hyp: 'eligibility' },
  '16':  { meaning: 'the claim is missing information', hyp: 'coding_or_clerical' },
  '4':   { meaning: 'the procedure code is inconsistent with the modifier', hyp: 'coding_or_clerical' },
  '18':  { meaning: 'duplicate claim', hyp: 'coding_or_clerical' },
};

// ── Appended: rights used by the additional situations (situations/more.ts) ─────────
// Short summaries with citations. Iris never says someone qualifies; the hospital, plan or
// agency decides.

export const MORE_RIGHTS: Rule[] = [
  { id: 'expedited_pa', text: 'You can ask your plan for an expedited (fast) decision when you believe waiting the standard time could seriously jeopardize your life, health or ability to regain maximum function. A request from your doctor carries the most weight.',
    cite: '42 CFR 422.570 (Medicare Advantage); 42 CFR 438.210(d)(2) (Medicaid managed care); 29 CFR 2560.503-1 (employer plans)' },
  { id: 'fap_ecas', text: 'A nonprofit hospital must have a written financial assistance policy, give you an application on request, and generally pause extraordinary collection actions (such as credit reporting or lawsuits) while a complete application is being processed.',
    cite: 'IRS 501(r), 26 CFR 1.501(r)-4 and 1.501(r)-6', url: 'https://www.irs.gov/charities-non-profits/billing-and-collections-section-501r6' },
  { id: 'medicaid_retro', text: 'In many states, Medicaid can cover bills from up to three months before the month you apply, if you would have qualified then.',
    cite: '42 CFR 435.915(a) (some states have waivers that limit this)' },
  { id: 'hipaa_family', text: 'Even without a signed form, a provider may share information with a family member who is involved in the patient’s care if the patient does not object; the provider decides. A signed HIPAA authorization makes it clear.',
    cite: 'HIPAA Privacy Rule, 45 CFR 164.510(b) and 164.508', url: 'https://www.hhs.gov/hipaa/for-individuals/family-members-friends/index.html' },
  { id: 'fsa_substantiation', text: 'FSA and HRA administrators must check that card purchases were eligible medical expenses. An itemized receipt (date, provider or store, what it was, amount) or an Explanation of Benefits usually satisfies them; a card slip alone usually does not.',
    cite: 'IRS Rev. Rul. 2003-43; Notice 2006-69 (summarised)' },
];
