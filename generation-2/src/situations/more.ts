/**
 * Additional patient problems. Each export follows the SituationDef contract in
 * framework.ts. Kept separate so new problem kinds can be added without touching the core.
 *
 *   prior_auth        tracking a prior authorization the doctor's office submitted
 *   discharge         turning discharge papers into a checklist
 *   benefits_renewal  Medicaid / Medicare Savings / SNAP-style renewal paperwork
 *   fsa_receipts      FSA / HSA / HRA substantiation, claims and year-end deadlines
 *   charity_care      hospital financial assistance on a large hospital bill
 *   caregiver_access  a family member getting the access they need to help
 *
 * None of these is a medical device. Hypotheses describe the state of a task, never the
 * person's health. Iris never says someone qualifies for anything (the hospital, plan or
 * agency decides), never judges urgency (the person does), and never gives legal or tax
 * advice. Every external step is a draft until the person sends it and says so.
 */
import type { SituationDef, SitCtx } from './framework.ts';
import type { Fact, Value } from '../core/types.ts';
import { parse as parseText, parseDate } from '../language/nlu.ts';
import { DEADLINES, MORE_RIGHTS } from '../knowledge/rules.ts';

const DAY = 86400_000;
const days = (iso: string, n: number) => new Date(Date.parse(iso) + n * DAY).toISOString();
const choice = (...opts: Array<[string, string]>) => ({ kind: 'choice' as const, options: opts.map(([value, label]) => ({ value, label })) });
const right = (id: string) => MORE_RIGHTS.find(r => r.id === id)!.text;
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const money = (v: Value) => (typeof v === 'number' ? v.toLocaleString('en-US', { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 }) : String(v));

/** What the person has said since this situation opened, newest first. */
function saidSince(ctx: SitCtx): Array<{ id: string; at: string; text: string }> {
  const from = Date.parse(ctx.sit.openedAt);
  return ctx.store.all('utterances').filter(u => u.from === 'patient' && Date.parse(u.at) >= from)
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}
const said = (ctx: SitCtx, re: RegExp) => saidSince(ctx).some(u => re.test(u.text));

/** Phrases that introduce a date the person has to meet: "by Oct 30", "due Friday", "deadline is …". */
const DUE_CUE = /\b(?:due|by|before|deadline(?: is)?|until|no later than)\s+(?:on\s+|is\s+)?([^.!?;]{1,40})/gi;
const END_CUE = /\b(?:ended|ends|ending|stopped|terminated|cut off|cancell?ed|expires?|expired)\s+(?:on\s+|as of\s+)?([^.!?;]{1,40})/gi;
const firstClause = (s: string) => s.split(/,|\b(?:and|but|so|because|which|then|when)\b/i)[0];

/**
 * A date the person stated for this situation: the ledger first, otherwise anything they
 * said since it opened after a deadline cue. A date found in speech is recorded as a fact
 * with the person as its source, so it can be shown and cited.
 */
function statedDate(ctx: SitCtx, attr: string, cues: RegExp[] = [DUE_CUE]): Fact | undefined {
  const known = ctx.ledger.current(ctx.sit.subject, attr);
  if (known) return known;
  for (const u of saidSince(ctx)) {
    for (const cue of cues) {
      for (const m of u.text.matchAll(cue)) {
        const d = parseDate(firstClause(m[1]), u.at);
        if (d) return ctx.ledger.assert({ subject: ctx.sit.subject, attr, value: d, source: { kind: 'patient', ref: u.id, label: 'you said' }, situationId: ctx.sit.id }, ctx.now);
      }
    }
  }
  return undefined;
}

const isFuture = (f: Fact | undefined, now: string) => !!f && Date.parse(String(f.value)) >= Date.parse(now);

/** A date answer → a fact plus an outcome relative to now. */
function dateAnswer(ctx: SitCtx, attr: string, value: Value, soonDays?: number): { outcome: string; facts?: any[] } {
  const iso = typeof value === 'string' && !Number.isNaN(Date.parse(value)) ? new Date(value).toISOString() : undefined;
  if (!iso) return { outcome: 'unknown' };
  const left = Date.parse(iso) - Date.parse(ctx.now);
  const outcome = soonDays === undefined ? (left < 0 ? 'passed' : 'upcoming') : (left <= soonDays * DAY ? 'soon' : 'later');
  return { outcome, facts: [{ subject: ctx.sit.subject, attr, value: iso, source: { kind: 'patient' } }] };
}

/** A choice answer, kept as a fact on the situation's subject. */
const keep = (ctx: SitCtx, attr: string, value: Value) =>
  ({ outcome: String(value), facts: [{ subject: ctx.sit.subject, attr, value: String(value), source: { kind: 'patient' as const } }] });

// ── 1. Prior authorization ──────────────────────────────────────────────────

const PA = /\b(prior[- ](auth\w*|approval)|pre-?auth\w*|pre-?approv\w*|pre-?certif\w*|(waiting|wait) (on|for) (the |my )?(insurance|insurer|plan|health plan)(['’]s)? (to )?approv\w*|(waiting|wait) (on|for) (insurance|plan) approval|(insurance|insurer|plan) (has to|needs to|must) approve|needs? (insurance |prior )?approval)\b/i;
const SERVICE = /\b(mri|ct scan|cat scan|pet scan|ct|ultrasound|x-?ray|mammogram|surgery|operation|procedure|infusion|injection|physical therapy|sleep study|colonoscopy|endoscopy|biopsy|cpap|wheelchair|scan|test|treatment|equipment)\b/i;
const SERVICE_NAMES: Record<string, string> = { 'mri': 'MRI', 'ct': 'CT scan', 'ct-scan': 'CT scan', 'cat-scan': 'CT scan', 'pet-scan': 'PET scan', 'cpap': 'CPAP', 'x-ray': 'X-ray', 'xray': 'X-ray' };
const serviceName = (key: string) => (/^\d+$/.test(key) ? 'the test or treatment' : SERVICE_NAMES[key] ?? key.replace(/-/g, ' '));

function payerKind(ctx: SitCtx): 'impacted' | 'unknown' {
  const pt = String(ctx.ledger.current('me', 'coverage.plan_type')?.value ?? '').toUpperCase();
  return /MEDICARE ADVANTAGE|MEDICAID|CHIP/.test(pt) ? 'impacted' : 'unknown';
}

export const priorAuth: SituationDef = {
  kind: 'prior_auth',
  title: ({ parse }) => `Prior approval: ${serviceName(slug(parse?.text.match(SERVICE)?.[0] ?? '0'))}`,
  match: p => {
    if (!PA.test(p.text)) return 0;
    // drug prior auths at the pharmacy belong to the refill thread
    return /\b(refill|ran out|running out|pharmacy|pharmacist)\b/i.test(p.text) ? 0.5 : 0.9;
  },
  subject: (p, _d, hint) => `pa:${slug(p?.text.match(SERVICE)?.[0] ?? '') || hint}`,
  hypothesisLabels: {
    not_submitted: 'The office may not have submitted it yet',
    pending_in_time: 'Submitted — the plan is still within its decision window',
    pending_overdue: 'Submitted — the plan is past its usual window',
    needs_expedited: 'Submitted — you want a faster (expedited) decision',
    denied: 'The plan turned it down',
    approved_not_scheduled: 'Approved — not scheduled yet',
  },
  model: {
    hypotheses: ['not_submitted', 'pending_in_time', 'pending_overdue', 'needs_expedited', 'denied', 'approved_not_scheduled'],
    prior: { not_submitted: 0.2, pending_in_time: 0.25, pending_overdue: 0.15, needs_expedited: 0.1, denied: 0.1, approved_not_scheduled: 0.2 },
    evidence: [
      { id: 'plan_decided', via: 'ask', cost: 0.02, outcomes: ['no_word', 'approved', 'denied'],
        prompt: 'Have you heard anything from your plan about it yet?',
        answer: choice(['no_word', 'Nothing yet'], ['approved', 'It was approved'], ['denied', 'It was turned down']),
        likelihood: {
          not_submitted: { no_word: 0.96, approved: 0.02, denied: 0.02 }, pending_in_time: { no_word: 0.94, approved: 0.03, denied: 0.03 },
          pending_overdue: { no_word: 0.94, approved: 0.03, denied: 0.03 }, needs_expedited: { no_word: 0.94, approved: 0.03, denied: 0.03 },
          denied: { no_word: 0.05, approved: 0.02, denied: 0.93 }, approved_not_scheduled: { no_word: 0.05, approved: 0.93, denied: 0.02 },
        } },
      { id: 'office_submitted', via: 'ask', cost: 0.02, outcomes: ['yes', 'no', 'unsure'],
        prompt: 'Did your doctor’s office tell you they sent the request to your plan?',
        answer: choice(['yes', 'Yes, they sent it'], ['no', 'Not yet'], ['unsure', 'Not sure']),
        likelihood: {
          not_submitted: { yes: 0.05, no: 0.6, unsure: 0.35 }, pending_in_time: { yes: 0.85, no: 0.02, unsure: 0.13 },
          pending_overdue: { yes: 0.85, no: 0.02, unsure: 0.13 }, needs_expedited: { yes: 0.7, no: 0.1, unsure: 0.2 },
          denied: { yes: 0.9, no: 0.02, unsure: 0.08 }, approved_not_scheduled: { yes: 0.9, no: 0.02, unsure: 0.08 },
        } },
      { id: 'submitted_when', via: 'ask', cost: 0.02, outcomes: ['recent', 'over_week', 'unsure'],
        prompt: 'About when did they send it?',
        answer: choice(['recent', 'Within the last week'], ['over_week', 'More than a week ago'], ['unsure', 'Not sure']),
        likelihood: {
          not_submitted: { recent: 0.1, over_week: 0.1, unsure: 0.8 }, pending_in_time: { recent: 0.8, over_week: 0.05, unsure: 0.15 },
          pending_overdue: { recent: 0.05, over_week: 0.8, unsure: 0.15 }, needs_expedited: { recent: 0.5, over_week: 0.3, unsure: 0.2 },
          denied: { recent: 0.45, over_week: 0.4, unsure: 0.15 }, approved_not_scheduled: { recent: 0.45, over_week: 0.4, unsure: 0.15 },
        } },
      { id: 'urgent', via: 'ask', cost: 0.03, outcomes: ['yes', 'no'],
        prompt: 'Do you, or your doctor, think waiting the standard time could seriously harm your health? That’s your call, not mine — it decides whether to ask the plan for a faster review.',
        answer: choice(['yes', 'Yes, it can’t wait'], ['no', 'No, the usual time is OK']),
        likelihood: {
          not_submitted: { yes: 0.15, no: 0.85 }, pending_in_time: { yes: 0.08, no: 0.92 }, pending_overdue: { yes: 0.1, no: 0.9 },
          needs_expedited: { yes: 0.95, no: 0.05 }, denied: { yes: 0.1, no: 0.9 }, approved_not_scheduled: { yes: 0.05, no: 0.95 },
        } },
    ],
    terminals: [
      { id: 'ask_office', kind: 'act', label: 'Ask the office to submit it (or confirm they did)',
        loss: { not_submitted: 0, pending_in_time: 0.3, pending_overdue: 0.3, needs_expedited: 0.4, denied: 0.6, approved_not_scheduled: 0.6 } },
      { id: 'wait_window', kind: 'wait', label: 'Track the plan’s decision window',
        loss: { not_submitted: 0.7, pending_in_time: 0, pending_overdue: 0.5, needs_expedited: 0.8, denied: 0.7, approved_not_scheduled: 0.5 } },
      { id: 'chase_plan', kind: 'act', label: 'Ask the plan for the status',
        loss: { not_submitted: 0.4, pending_in_time: 0.2, pending_overdue: 0, needs_expedited: 0.5, denied: 0.5, approved_not_scheduled: 0.4 } },
      { id: 'expedite', kind: 'act', label: 'Request an expedited review',
        loss: { not_submitted: 0.5, pending_in_time: 0.4, pending_overdue: 0.3, needs_expedited: 0, denied: 0.7, approved_not_scheduled: 0.7 } },
      { id: 'denied_next', kind: 'act', label: 'Start on the denial: peer-to-peer and appeal',
        loss: { not_submitted: 0.7, pending_in_time: 0.7, pending_overdue: 0.7, needs_expedited: 0.7, denied: 0, approved_not_scheduled: 0.7 } },
      { id: 'schedule', kind: 'act', label: 'Schedule it inside the approval dates',
        loss: { not_submitted: 0.8, pending_in_time: 0.8, pending_overdue: 0.8, needs_expedited: 0.8, denied: 0.8, approved_not_scheduled: 0 } },
    ],
  },
  observe(src, ctx) {
    const kept = ctx.ledger.current(ctx.sit.subject, `pa.${src}`);
    if (kept) return String(kept.value);
    if (src === 'plan_decided') {
      if (said(ctx, /\b(denied|rejected|turned (it )?down|refused)\b/i)) return 'denied';
      if (said(ctx, /\bapproved\b/i) && !said(ctx, /\b(not|n['’]t|never|yet to be)\s+(been\s+)?approved\b/i)) return 'approved';
    }
    if (src === 'office_submitted') {
      if (said(ctx, /\b(hasn['’]?t|haven['’]?t|didn['’]?t|did not|not yet|never)\s+(been\s+)?(submitted|sent|filed|faxed)/i)) return 'no';
      if (said(ctx, /\b(submitted|sent (it )?in|sent it|faxed|filed)\b/i)) return 'yes';
    }
    if (src === 'urgent' && said(ctx, /\b(urgent|asap|as soon as possible|can['’]?t wait|expedit\w*)\b/i)) return 'yes';
    return undefined;
  },
  interpret: (src, value, ctx) => keep(ctx, `pa.${src}`, value === true ? 'yes' : value === false ? 'no' : value),
  act(t, ctx) {
    const service = serviceName(ctx.sit.subject.replace(/^pa:/, ''));
    const impacted = payerKind(ctx) === 'impacted';
    const plan = 'Your health plan';
    switch (t) {
      case 'ask_office': return {
        say: `It sounds like the request may not have gone to your plan yet. Only your doctor’s office can submit a prior authorization, so I’ve written what to ask them. Once they send it, I’ll track the plan’s decision window.`,
        propose: [{ capability: 'call.script', args: { to: 'your doctor’s office', purpose: 'pa_office_check', service } }],
        commitments: [{ owner: 'Your doctor’s office', what: `submit the prior authorization for ${service} to your plan`, due: days(ctx.now, 2), source: { kind: 'agent' }, situationId: ctx.sit.id, whenSent: true }],
      };
      case 'wait_window': return {
        say: `You said your doctor’s office sent the request, so now the plan has to decide. ${impacted
          ? 'For your kind of plan, the plan generally must decide a standard request within 7 calendar days.'
          : 'Medicare Advantage, Medicaid and CHIP plans generally must decide a standard request within 7 calendar days, and most employer plans within 15.'} I’ll follow up with you if there’s no answer by then. If waiting could seriously harm your health, you can ask for a faster (expedited) review — that’s your call.`,
        alert: impacted ? { level: 'deadline', text: DEADLINES.priorAuthStandard.text } : undefined,
        commitments: [{ owner: plan, what: `decide on the prior authorization for ${service}`, due: days(ctx.now, DEADLINES.priorAuthStandard.days), hard: impacted,
          source: impacted ? { kind: 'knowledge', label: DEADLINES.priorAuthStandard.cite } : { kind: 'agent' }, situationId: ctx.sit.id }],
      };
      case 'chase_plan': return {
        say: `It’s been longer than plans usually take. I’ve written what to ask your plan: when it got the request, where it stands, and whether anything is missing from your doctor. If waiting could seriously harm your health, you can ask for a faster (expedited) review — that’s your call.`,
        propose: [{ capability: 'call.script', args: { to: 'your health plan’s member services', purpose: 'pa_plan_status', service } }],
        commitments: [{ owner: plan, what: `tell you its decision on ${service}`, due: days(ctx.now, 2), source: { kind: 'agent' }, situationId: ctx.sit.id, whenSent: true }],
      };
      case 'expedite': return {
        say: `You told me waiting the standard time could seriously harm your health. That’s your call to make, and you have the right to ask your plan for an expedited (fast) review; a request from your doctor carries the most weight. I’ve drafted your request to the plan and written what to ask your doctor’s office. They haven’t been sent. I’ll start the plan’s clock once you’ve sent it.`,
        alert: impacted ? { level: 'deadline', text: DEADLINES.priorAuthExpedited.text } : undefined,
        propose: [
          { capability: 'send.letter', args: { template: 'pa_expedite', to: 'your health plan — prior authorization (utilization management)', service, impacted } },
          { capability: 'call.script', args: { to: 'your doctor’s office', purpose: 'pa_expedite_office', service } },
        ],
        commitments: [{ owner: plan, what: `decide on your expedited request for ${service}`, due: days(ctx.now, DEADLINES.priorAuthExpedited.days), hard: impacted,
          source: impacted ? { kind: 'knowledge', label: DEADLINES.priorAuthExpedited.cite } : { kind: 'agent' }, situationId: ctx.sit.id, whenSent: true }],
      };
      case 'denied_next': return {
        say: `Your plan turned it down. You can appeal, and your doctor can often ask for a peer-to-peer review with the plan’s doctor. I’ve written what to ask your doctor’s office. If you paste or photograph the denial letter, I’ll start the appeal and track its deadline.`,
        propose: [{ capability: 'call.script', args: { to: 'your doctor’s office', purpose: 'pa_denied_office', service } }],
      };
      default: return {
        say: `Your plan approved it. Approvals come with an authorization number and the dates they’re good for, so ask for both when you schedule. I’ve written what to say; nothing is booked yet. Tell me the date once you have one.`,
        propose: [{ capability: 'call.script', args: { to: `the office doing the ${service}`, purpose: 'pa_schedule', service } }],
        commitments: [{ owner: 'me', what: `call to schedule the ${service}`, due: days(ctx.now, 1), source: { kind: 'agent' }, situationId: ctx.sit.id }],
      };
    }
  },
};

// ── 2. Leaving the hospital ─────────────────────────────────────────────────

const WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, ten: 10, fourteen: 14 };
const SERVICES = /\b(home health|visiting nurse|home care|home infusion|oxygen|walker|wheelchair|hospital bed|commode|cpap|medical equipment|dme|physical therapy|occupational therapy)\b/i;

function readDischarge(text: string, now: string) {
  const fu = /follow[- ]?up[^\n]{0,100}?\b(?:within|in)\s+(\d{1,2}|one|two|three|four|five|six|seven|ten|fourteen)\s*(day|week)s?/i.exec(text);
  const n = fu ? (Number(fu[1]) || WORDS[fu[1].toLowerCase()]) * (/week/i.test(fu[2]) ? 7 : 1) : undefined;
  const withWho = /follow[- ]?up(?: appointment| visit)?\s+with\s+((?:dr\.?\s+)?[A-Za-z][\w.'’-]*(?:\s+(?!within\b|in\b|on\b|at\b|by\b|for\b)[A-Za-z][\w.'’-]*){0,3})/i.exec(text)?.[1]?.replace(/\.$/, '');
  const meds = new Set(parseText(text, now).meds);
  for (const m of text.matchAll(/^[\s\-•*]*([A-Z][a-zA-Z-]{2,})\s+\d+(?:\.\d+)?\s?(?:mg|mcg|units?|ml)\b/gm)) meds.add(m[1].toLowerCase());
  const callLines = text.split('\n').map(l => l.trim())
    .filter(l => /\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}/.test(l) || /\bcall\b/i.test(l)).slice(0, 8);
  return { n, withWho, meds: [...meds], callLines, services: SERVICES.test(text) };
}

const GENERIC_DISCHARGE = [
  { heading: 'Follow-up', items: ['Find the follow-up visit on your papers, or ask your doctor’s office whether they want to see you, and when', 'Ask the office to get your hospital discharge summary before the visit', 'Bring your papers and all your medicine bottles to the visit'] },
  { heading: 'Medicines', items: ['Compare the medicine list on your papers with the bottles you have at home', 'Mark which ones the papers say are new, changed, stopped or the same', 'Ask your pharmacist to go through the whole list with you', 'Pick up any new prescriptions the hospital sent to your pharmacy'] },
  { heading: 'Who to call', items: ['Write down who to call with questions (the hospital unit, your doctor’s office) and their numbers', 'Keep your papers’ own “when to call” instructions where you can see them'] },
  { heading: 'Home care and equipment', items: ['If home care or equipment was arranged, write down who is providing it and when they will come or deliver'] },
];

export const discharge: SituationDef = {
  kind: 'discharge',
  docKinds: ['discharge'],
  title: () => 'Leaving the hospital',
  match: p => (/\b(discharged|discharge (papers|instructions|summary|paperwork)|(home|back|out) from the hospital|out of the hospital|left the hospital|leaving the hospital|getting out of the hospital)\b/i.test(p.text) ? 0.85 : 0),
  subject: (_p, _d, hint) => `discharge:${hint}`,
  act(_t, ctx) {
    const doc = ctx.docs.find(d => d.kind === 'discharge');
    if (!doc) {
      return {
        say: 'Welcome home. If you paste or photograph your discharge papers, I’ll turn them into a checklist: the follow-up visit, which medicines changed, who to call, and any equipment or home care. Here’s the general list to start.',
        propose: [{ capability: 'draft.list', args: { title: 'After the hospital: a checklist', sections: GENERIC_DISCHARGE,
          note: 'Iris organises your papers; it does not give medical advice. Follow your care team’s instructions.' } }],
      };
    }
    const d = readDischarge(doc.text, ctx.now);
    const fuFact = d.n ? (ctx.ledger.current(ctx.sit.subject, 'discharge.followup_days') ??
      ctx.ledger.assert({ subject: ctx.sit.subject, attr: 'discharge.followup_days', value: d.n, unit: 'days', source: { kind: 'document', ref: doc.id, label: 'your discharge papers' }, situationId: ctx.sit.id }, ctx.now)) : undefined;
    const withWords = d.withWho ? ` with ${d.withWho}` : '';
    const parts = ['I read your discharge papers and turned them into a checklist.'];
    parts.push(fuFact
      ? `They ask for a follow-up visit${withWords} within ${fuFact.value} days. I’ve written what to say when you call to book it; nothing is booked yet.`
      : 'I didn’t see a follow-up visit in them, so it’s worth asking your doctor’s office whether they want to see you, and when.');
    if (d.meds.length) parts.push(`They list ${d.meds.length === 1 ? 'a medicine' : 'several medicines'}. The checklist has a medicine check: mark which ones the papers say are new, changed or stopped, and go through it with your pharmacist or doctor. I can’t tell you what to take, but they can.`);
    if (d.services) parts.push('They mention home care or equipment; I’ve written what to ask if it hasn’t been set up or doesn’t arrive.');

    const sections = [
      { heading: 'Follow-up', items: [
        fuFact ? `Book the follow-up visit${withWords} (your papers say within ${fuFact.value} days)` : 'Ask your doctor’s office whether you need a follow-up visit, and when',
        'Ask the office to get your hospital discharge summary before the visit',
        'Bring your papers and all your medicine bottles to the visit'] },
      { heading: 'Medicines (from your papers)', items: [
        'Compare the medicine list on your papers with the bottles you have at home',
        ...d.meds.map(m => `${m}: new / changed / stopped / same? (circle what the papers say)`),
        'Ask your pharmacist to go through the whole list with you',
        'Pick up any new prescriptions the hospital sent to your pharmacy'] },
      { heading: 'Who to call', items: d.callLines.length ? d.callLines.map(l => `Your papers say: ${l}`)
        : ['Write down who to call with questions (the hospital unit, your doctor’s office) and their numbers'] },
      ...(d.services ? [{ heading: 'Home care and equipment', items: ['Confirm what was ordered and who is providing it', 'Write down when they will come or deliver', 'If it hasn’t started or arrived when expected, call the number on your papers'] }] : []),
    ];
    return {
      say: parts.join(' '),
      refs: fuFact ? [fuFact.id] : [],
      propose: [
        { capability: 'draft.list', args: { title: 'After the hospital: your checklist', sections, refs: fuFact ? [fuFact.id] : [],
          note: 'Iris organises your papers; it does not give medical advice. Follow your care team’s instructions.' } },
        { capability: 'call.script', args: { to: 'your doctor’s office', purpose: 'discharge_followup', with: d.withWho, within: fuFact?.value } },
        ...(d.services ? [{ capability: 'call.script', args: { to: 'the home care agency or equipment company', purpose: 'discharge_services' } }] : []),
      ],
      commitments: [
        { owner: 'me', what: 'call to book your follow-up visit', due: days(ctx.now, 1), source: { kind: 'agent' }, situationId: ctx.sit.id },
        ...(fuFact ? [{ owner: 'me', what: `have your follow-up visit${withWords}`, due: days(doc.at, Number(fuFact.value)),
          source: { kind: 'document' as const, ref: doc.id, label: 'your discharge papers' }, situationId: ctx.sit.id }] : []),
      ],
    };
  },
};

// ── 3. Benefits renewal ─────────────────────────────────────────────────────

const PROGRAMS: Array<[RegExp, string]> = [
  [/\bmedi-?cal\b/i, 'Medi-Cal'], [/\bmasshealth\b/i, 'MassHealth'], [/\bmedicare savings|\bmsp\b|\bqmb\b|\bslmb\b/i, 'Medicare Savings Program'],
  [/\bextra help\b|low[- ]income subsidy/i, 'Extra Help'], [/\bchip\b/i, 'CHIP'], [/\bmedicaid\b/i, 'Medicaid'],
  [/\bsnap\b|food stamps|\bebt\b|calfresh/i, 'SNAP'],
];
const PROGRAM_WORDS = /\b(medicaid|medi-?cal|masshealth|chip|snap|food stamps|ebt|calfresh|medicare savings|msp|qmb|slmb|extra help|benefits)\b/i;
const RENEW = /\b(renew(al)?|re-?certif\w*|recert|redetermin\w*|annual review|re-?enroll\w*)\b/i;
const LOST = /\b(lost|losing|ended|ending|cut off|terminated|cancell?ed|kicked off|dropped)\b[^.?!]{0,30}\b(medicaid|medi-?cal|masshealth|chip|snap|food stamps|benefits)\b|\b(medicaid|medi-?cal|masshealth|chip|snap|food stamps|benefits)\b[^.?!]{0,30}\b(ended|ends|stopped|was cancell?ed|was terminated|got cut off)\b/i;
const MEDICAID_LIKE = new Set(['Medicaid', 'Medi-Cal', 'MassHealth', 'CHIP', 'Medicare Savings Program']);
const programOf = (text: string) => PROGRAMS.find(([re]) => re.test(text))?.[1];

const RENEWAL_DOCS = [
  { heading: 'Documents offices commonly ask for (ask which ones you need)', items: [
    'Proof of income: recent pay stubs, an employer letter, or benefit letters (Social Security, unemployment, pension)',
    'If self-employed: recent records of income and expenses',
    'Proof of where you live: a lease, a utility bill, or a letter from where you stay',
    'ID and Social Security numbers for everyone applying',
    'Anything the letter lists by name — match each item on the letter to a document'] },
  { heading: 'Sending it', items: [
    'Write your case number on every page', 'Send copies, not originals, and keep a set yourself',
    'Get proof you sent it: an upload confirmation, a fax receipt, or a mailing receipt', 'Call a few days later to confirm they have it'] },
];

export const benefitsRenewal: SituationDef = {
  kind: 'benefits_renewal',
  title: ({ parse }) => `Renewal: ${programOf(parse?.text ?? '') ?? 'your benefits'}`,
  match: p => {
    if (/\b(prescriptions?|refills?|rx|meds?|medicines?|license|passport|lease|subscription)\b/i.test(p.text)) return 0;
    if ((RENEW.test(p.text) && PROGRAM_WORDS.test(p.text)) || LOST.test(p.text)) return 0.9;
    return /\b(renewal|recertification|redetermination) (form|letter|packet|paperwork)\b/i.test(p.text) ? 0.65 : 0;
  },
  subject: (p, _d, hint) => `renewal:${slug(programOf(p?.text ?? '') ?? '') || hint}`,
  hypothesisLabels: {
    form_only: 'The form just needs to be filled in, signed and returned',
    documents_needed: 'They need proof (income, address, ID)',
    work_hours_reporting: 'They ask you to report work, school or volunteer hours',
    already_lost_coverage: 'Coverage already ended — ask for reconsideration',
  },
  model: {
    hypotheses: ['form_only', 'documents_needed', 'work_hours_reporting', 'already_lost_coverage'],
    prior: { form_only: 0.35, documents_needed: 0.3, work_hours_reporting: 0.15, already_lost_coverage: 0.2 },
    evidence: [
      { id: 'letter_asks', via: 'ask', cost: 0.02, outcomes: ['sign_return', 'documents', 'hours', 'ended', 'unsure'],
        prompt: 'What does the letter ask you to do?',
        answer: choice(['sign_return', 'Fill out, sign and return the form'], ['documents', 'Send proof (pay stubs, ID, bills)'],
          ['hours', 'Report work, school or volunteer hours'], ['ended', 'It says my coverage ended'], ['unsure', 'Not sure']),
        likelihood: {
          form_only: { sign_return: 0.7, documents: 0.05, hours: 0.02, ended: 0.02, unsure: 0.21 },
          documents_needed: { sign_return: 0.1, documents: 0.65, hours: 0.03, ended: 0.02, unsure: 0.2 },
          work_hours_reporting: { sign_return: 0.05, documents: 0.1, hours: 0.65, ended: 0.02, unsure: 0.18 },
          already_lost_coverage: { sign_return: 0.05, documents: 0.05, hours: 0.05, ended: 0.65, unsure: 0.2 },
        } },
      { id: 'return_by', via: 'ask', cost: 0.015, outcomes: ['upcoming', 'passed', 'unknown'],
        prompt: 'What date does the letter say to return it by? I’ll track it as a hard deadline.',
        answer: { kind: 'date' },
        likelihood: {
          form_only: { upcoming: 0.8, passed: 0.05, unknown: 0.15 }, documents_needed: { upcoming: 0.8, passed: 0.05, unknown: 0.15 },
          work_hours_reporting: { upcoming: 0.8, passed: 0.05, unknown: 0.15 }, already_lost_coverage: { upcoming: 0.2, passed: 0.6, unknown: 0.2 },
        } },
      { id: 'coverage_active', via: 'ask', cost: 0.02, outcomes: ['yes', 'no', 'unsure'],
        prompt: 'Is your coverage still active today?',
        answer: choice(['yes', 'Yes'], ['no', 'No, it ended'], ['unsure', 'Not sure']),
        likelihood: {
          form_only: { yes: 0.9, no: 0.03, unsure: 0.07 }, documents_needed: { yes: 0.9, no: 0.03, unsure: 0.07 },
          work_hours_reporting: { yes: 0.85, no: 0.05, unsure: 0.1 }, already_lost_coverage: { yes: 0.1, no: 0.8, unsure: 0.1 },
        } },
    ],
    terminals: [
      { id: 'return_form', kind: 'act', label: 'Fill in, sign and return the form', loss: { form_only: 0, documents_needed: 0.4, work_hours_reporting: 0.5, already_lost_coverage: 0.7 } },
      { id: 'gather_docs', kind: 'act', label: 'Gather and send the documents', loss: { form_only: 0.15, documents_needed: 0, work_hours_reporting: 0.4, already_lost_coverage: 0.7 } },
      { id: 'report_hours', kind: 'act', label: 'Report hours or ask about an exemption', loss: { form_only: 0.4, documents_needed: 0.4, work_hours_reporting: 0, already_lost_coverage: 0.7 } },
      { id: 'reinstate', kind: 'act', label: 'Ask for reconsideration and reinstatement', loss: { form_only: 0.7, documents_needed: 0.7, work_hours_reporting: 0.7, already_lost_coverage: 0 } },
    ],
  },
  observe(src, ctx) {
    if (src === 'return_by') {
      const f = statedDate(ctx, 'renewal.return_by');
      return f ? (isFuture(f, ctx.now) ? 'upcoming' : 'passed') : undefined;
    }
    const kept = ctx.ledger.current(ctx.sit.subject, `renewal.${src}`);
    if (kept) return String(kept.value);
    if (src === 'coverage_active' && said(ctx, LOST)) return 'no';
    if (src === 'letter_asks') {
      if (said(ctx, LOST)) return 'ended';
      if (said(ctx, /\b(work|volunteer|community service|job training)\s+(hours|requirements?)\b|\bwork requirement|community engagement/i)) return 'hours';
      if (said(ctx, /\b(pay ?stubs?|proof of|verification|bank statements?|documents)\b/i)) return 'documents';
    }
    return undefined;
  },
  interpret(src, value, ctx) {
    if (src === 'return_by') return dateAnswer(ctx, 'renewal.return_by', value);
    return keep(ctx, `renewal.${src}`, value === true ? 'yes' : value === false ? 'no' : value);
  },
  act(t, ctx) {
    const program = ctx.sit.title.replace(/^Renewal: /, '').replace(/^your benefits$/, 'benefits');
    const office = `your ${program} office`;
    const medicaidLike = MEDICAID_LIKE.has(program);
    const rb = statedDate(ctx, 'renewal.return_by');
    const future = isFuture(rb, ctx.now);
    const refs = rb ? [rb.id] : [];
    const deadline = future ? [{ owner: 'me', what: `return your ${program} renewal`, due: String(rb!.value), hard: true,
      source: { kind: 'patient' as const, label: 'the return-by date you gave me' }, situationId: ctx.sit.id }] : [];
    const dateWords = future ? 'I’m tracking the return-by date you gave me as a hard deadline.'
      : 'Tell me the return-by date on the letter and I’ll track it as a hard deadline.';
    const sendAlert = { level: 'deadline' as const, text: 'Return it by the date on your letter, and keep proof that you sent it.' };

    if (t === 'reinstate') {
      const end = statedDate(ctx, 'renewal.coverage_end', [END_CUE]);
      const anchor = end ?? (rb && !future ? rb : undefined);   // the return-by date is on or before the end date, so it is the safe anchor
      const due = anchor ? days(String(anchor.value), DEADLINES.medicaidReconsideration.days) : undefined;
      const tracked = medicaidLike && due && Date.parse(due) > Date.parse(ctx.now);
      return {
        say: `It sounds like your ${program} coverage ended because the renewal wasn’t finished. ${medicaidLike
          ? `In many states you can still send the renewal in within 90 days after coverage ended and have it reconsidered without a new application. ${tracked ? 'I’m tracking that window as a hard deadline, counted from the date you gave me.' : 'Tell me the date coverage ended and I’ll track that window.'}`
          : 'Ask the office whether you can still finish the renewal or need to reapply.'} I’ve drafted a reconsideration request and written what to ask the office. They haven’t been sent. You can also reapply at any time.`,
        refs: anchor ? [anchor.id] : [],
        alert: medicaidLike ? { level: 'deadline', text: `${DEADLINES.medicaidReconsideration.text} Ask the office for your exact date.` } : undefined,
        propose: [
          { capability: 'send.letter', args: { template: 'medicaid_reconsideration', to: office, program } },
          { capability: 'call.script', args: { to: office, purpose: 'renewal_reinstate', program } },
        ],
        commitments: [
          ...(tracked ? [{ owner: 'me', what: `send your ${program} renewal and reconsideration request`, due: due!, hard: true,
            source: { kind: 'knowledge' as const, label: DEADLINES.medicaidReconsideration.cite }, situationId: ctx.sit.id }] : []),
          { owner: `The ${program} office`, what: 'answer your reconsideration request', due: days(ctx.now, 30), source: { kind: 'agent' }, situationId: ctx.sit.id, whenSent: true },
        ],
      };
    }
    if (t === 'gather_docs') return {
      say: `Your ${program} renewal needs proof of some things, like income or where you live. I’ve made a checklist of documents offices commonly ask for, and written what to ask so you know exactly which ones they need and how to send them. ${dateWords}`,
      refs, alert: sendAlert, commitments: deadline,
      propose: [
        { capability: 'draft.list', args: { title: `${program} renewal: documents`, sections: RENEWAL_DOCS, refs } },
        { capability: 'call.script', args: { to: office, purpose: 'renewal_check', program } },
      ],
    };
    if (t === 'report_hours') return {
      say: `Your renewal asks about work, school, training or volunteer hours. Some states now ask certain adults to report these, and some people are exempt; only the office decides who is. I’ve written what to ask and a checklist of proof to keep. ${dateWords}`,
      refs, alert: sendAlert, commitments: deadline,
      propose: [
        { capability: 'draft.list', args: { title: `${program} renewal: reporting hours`, refs, sections: [
          { heading: 'Ask the office', items: ['Who has to report hours, how many, and for which months', 'How to report them (online, phone, mail)', 'Whether any exemption might apply to you, and what proof it needs'] },
          { heading: 'Proof to keep', items: ['Pay stubs or an employer letter showing hours', 'School or training enrollment and attendance', 'A signed letter from where you volunteer, with dates and hours'] },
          ...RENEWAL_DOCS.slice(1)] } },
        { capability: 'call.script', args: { to: office, purpose: 'renewal_check', program, hours: true } },
      ],
    };
    return {
      say: `Your ${program} letter asks you to fill out, sign and return the renewal form. I’ve made a checklist so nothing gets missed, including getting proof that you sent it. ${dateWords}`,
      refs, alert: sendAlert, commitments: deadline,
      propose: [{ capability: 'draft.list', args: { title: `${program} renewal: the form`, refs, sections: [
        { heading: 'The form', items: ['Answer every question; write “none” rather than leaving a blank', 'Update anything that changed: address, income, who lives with you', 'Sign and date every page that asks for a signature'] },
        ...RENEWAL_DOCS.slice(1)] } }],
    };
  },
};

// ── 4. FSA / HSA / HRA ──────────────────────────────────────────────────────

const ACCOUNT = /\b(fsa|hsa|hra|flexible spending|health savings account|health reimbursement|flex (spending )?(account|card))\b/i;
const FSA_CUE = /\b(?:ends|expires|end of|closes)\s+(?:on\s+)?([^.!?;]{1,40})/gi;
const accountOf = (ctx: SitCtx) => {
  const all = saidSince(ctx).map(u => u.text).join(' ');
  return /\bhsa\b|health savings/i.test(all) ? 'HSA' : /\bhra\b|health reimbursement/i.test(all) ? 'HRA' : 'FSA';
};
const FSA_DOCS = [
  { heading: 'What usually counts as proof', items: [
    'An itemized receipt showing the date, the provider or store name, what it was (the service or item), and the amount',
    'Or the Explanation of Benefits from your insurer for that visit',
    'A card slip or a “balance due” statement alone usually isn’t enough',
    'For an item that can be medical or everyday, a letter of medical necessity from your doctor'] },
  { heading: 'Sending it', items: [
    'Upload it on the administrator’s website or app, or send it the way the request says', 'Keep a copy and the confirmation'] },
];

export const fsaReceipts: SituationDef = {
  kind: 'fsa_receipts',
  title: ({ parse }) => `${/\bhsa\b|health savings/i.test(parse?.text ?? '') ? 'HSA' : /\bhra\b/i.test(parse?.text ?? '') ? 'HRA' : 'FSA'} paperwork`,
  match: p => (ACCOUNT.test(p.text)
    ? (/\b(receipts?|substantiat\w*|reimburs\w*|claims?|use it or lose it|letter of medical necessity|lmn|run-?out|grace period|carry ?over|deadline|documentation)\b/i.test(p.text) ? 0.95 : 0.85)
    : /\buse it or lose it\b/i.test(p.text) ? 0.8 : 0),
  subject: (_p, _d, hint) => `fsa:${hint}`,
  hypothesisLabels: {
    receipt_needed: 'They want proof for a card purchase',
    claim_to_file: 'A reimbursement claim needs to be filed',
    lmn_needed: 'They need a letter of medical necessity',
    year_end: 'Money left before a plan deadline',
  },
  model: {
    hypotheses: ['receipt_needed', 'claim_to_file', 'lmn_needed', 'year_end'],
    prior: { receipt_needed: 0.35, claim_to_file: 0.25, lmn_needed: 0.15, year_end: 0.25 },
    evidence: [
      { id: 'asked_for', via: 'ask', cost: 0.02, outcomes: ['receipt', 'claim', 'letter', 'leftover', 'unsure'],
        prompt: 'What do you need to do?',
        answer: choice(['receipt', 'They want a receipt for a card purchase'], ['claim', 'I need to file to get paid back'],
          ['letter', 'They want a letter from my doctor'], ['leftover', 'I have money left before a deadline'], ['unsure', 'Not sure']),
        likelihood: {
          receipt_needed: { receipt: 0.7, claim: 0.05, letter: 0.08, leftover: 0.02, unsure: 0.15 },
          claim_to_file: { receipt: 0.05, claim: 0.7, letter: 0.03, leftover: 0.07, unsure: 0.15 },
          lmn_needed: { receipt: 0.1, claim: 0.05, letter: 0.65, leftover: 0.02, unsure: 0.18 },
          year_end: { receipt: 0.03, claim: 0.12, letter: 0.02, leftover: 0.68, unsure: 0.15 },
        } },
      { id: 'item_kind', via: 'ask', cost: 0.02, outcomes: ['care', 'otc', 'dual', 'unsure'],
        prompt: 'What was it for?',
        answer: choice(['care', 'A doctor, dental or vision visit, or a prescription'], ['otc', 'Over-the-counter medicine or supplies'],
          ['dual', 'Something that can be medical or not (gym, massage, supplements, special food)'], ['unsure', 'Not sure']),
        likelihood: {
          receipt_needed: { care: 0.55, otc: 0.25, dual: 0.1, unsure: 0.1 }, claim_to_file: { care: 0.55, otc: 0.25, dual: 0.1, unsure: 0.1 },
          lmn_needed: { care: 0.05, otc: 0.1, dual: 0.75, unsure: 0.1 }, year_end: { care: 0.3, otc: 0.3, dual: 0.15, unsure: 0.25 },
        } },
      { id: 'deadline', via: 'ask', cost: 0.02, outcomes: ['soon', 'later', 'unknown'],
        prompt: 'What’s the deadline — for sending this, or for using or claiming the money? I’ll track it.',
        answer: { kind: 'date' },
        likelihood: {
          receipt_needed: { soon: 0.4, later: 0.3, unknown: 0.3 }, claim_to_file: { soon: 0.35, later: 0.4, unknown: 0.25 },
          lmn_needed: { soon: 0.3, later: 0.4, unknown: 0.3 }, year_end: { soon: 0.55, later: 0.25, unknown: 0.2 },
        } },
    ],
    terminals: [
      { id: 'send_receipt', kind: 'act', label: 'Send the itemized receipt or EOB', loss: { receipt_needed: 0, claim_to_file: 0.3, lmn_needed: 0.5, year_end: 0.5 } },
      { id: 'file_claim', kind: 'act', label: 'File the reimbursement claim', loss: { receipt_needed: 0.3, claim_to_file: 0, lmn_needed: 0.5, year_end: 0.4 } },
      { id: 'request_lmn', kind: 'act', label: 'Ask your doctor for a letter of medical necessity', loss: { receipt_needed: 0.4, claim_to_file: 0.4, lmn_needed: 0, year_end: 0.6 } },
      { id: 'year_end_check', kind: 'act', label: 'Confirm the plan’s deadlines with the administrator', loss: { receipt_needed: 0.5, claim_to_file: 0.3, lmn_needed: 0.6, year_end: 0 } },
    ],
  },
  observe(src, ctx) {
    if (src === 'deadline') {
      const f = statedDate(ctx, 'fsa.deadline', [DUE_CUE, FSA_CUE]);
      return f ? (Date.parse(String(f.value)) - Date.parse(ctx.now) <= 30 * DAY ? 'soon' : 'later') : undefined;
    }
    const kept = ctx.ledger.current(ctx.sit.subject, `fsa.${src}`);
    if (kept) return String(kept.value);
    if (src === 'asked_for') {
      if (said(ctx, /\b(letter of medical necessity|lmn|doctor['’]?s (letter|note))\b/i)) return 'letter';
      if (said(ctx, /\b(receipts?|substantiat\w*|documentation|proof)\b/i)) return 'receipt';
      if (said(ctx, /\b(use it or lose it|money left|left over|leftover|balance left)\b/i)) return 'leftover';
      if (said(ctx, /\b(reimburs\w*|pay me back|paid back|file a claim|submit a claim)\b/i)) return 'claim';
    }
    return undefined;
  },
  interpret(src, value, ctx) {
    if (src === 'deadline') return dateAnswer(ctx, 'fsa.deadline', value, 30);
    return keep(ctx, `fsa.${src}`, value);
  },
  act(t, ctx) {
    const acct = accountOf(ctx);
    const dl = statedDate(ctx, 'fsa.deadline', [DUE_CUE, FSA_CUE]);
    const future = isFuture(dl, ctx.now);
    const refs = dl ? [dl.id] : [];
    const what: Record<string, string> = {
      send_receipt: `send your ${acct} the receipt or EOB it asked for`, file_claim: `file your ${acct} claim`,
      request_lmn: `send your ${acct} the letter of medical necessity`, year_end_check: `meet your ${acct} deadline`,
    };
    const commitments: any[] = future ? [{ owner: 'me', what: what[t] ?? what.send_receipt, due: String(dl!.value), hard: true,
      source: { kind: 'patient', label: 'the deadline you gave me' }, situationId: ctx.sit.id }] : [];
    const dateWords = future ? ' I’m tracking the deadline you gave me as a hard deadline.' : ' Tell me the deadline and I’ll track it.';
    const noTax = ' Whether something is eligible is your plan’s decision, and I can’t give tax advice.';
    const hsa = acct === 'HSA' ? ' With an HSA, keep the receipts even after you’re paid back.' : '';

    switch (t) {
      case 'file_claim': return {
        say: `To get paid back, file a claim with your ${acct} administrator and attach proof of the expense. I’ve made a checklist of what usually counts, and written what to ask about the claim deadline.${dateWords}${hsa}${noTax}`,
        refs, commitments,
        propose: [
          { capability: 'draft.list', args: { title: `${acct} claim: what to send`, refs, sections: [{ heading: 'The claim', items: ['Fill in the administrator’s claim form, online or on paper', 'Attach proof for each expense'] }, ...FSA_DOCS] } },
          { capability: 'call.script', args: { to: `your ${acct} administrator`, purpose: 'fsa_admin', account: acct } },
        ],
      };
      case 'request_lmn': return {
        say: `For things that can be medical or everyday, plans usually want a letter of medical necessity from your doctor. I’ve drafted the request to your doctor’s office; it hasn’t been sent.${dateWords}${noTax}`,
        refs,
        propose: [{ capability: 'send.letter', args: { template: 'fsa_lmn_request', to: 'your doctor’s office', account: acct } }],
        commitments: [...commitments, { owner: 'Your doctor’s office', what: 'write the letter of medical necessity', due: days(ctx.now, 7), source: { kind: 'agent' }, situationId: ctx.sit.id, whenSent: true }],
      };
      case 'year_end_check': return {
        say: `Plans differ: some give a grace period after the plan year or let some money carry over, and most give extra time to send in claims for the past year. I’ve written what to ask your ${acct} administrator so you know your exact dates, and a checklist.${dateWords}${noTax}`,
        refs, commitments,
        propose: [
          { capability: 'call.script', args: { to: `your ${acct} administrator`, purpose: 'fsa_admin', account: acct } },
          { capability: 'draft.list', args: { title: `${acct}: before the deadline`, refs, sections: [
            { heading: 'Ask the administrator', items: ['The last day to have expenses for this plan year', 'The last day to send in claims (the run-out period)', 'Whether your plan has a grace period or a carryover'] },
            { heading: 'Gather', items: ['Receipts or EOBs for anything you already paid and haven’t claimed'] }, ...FSA_DOCS.slice(1)] } },
        ],
      };
      default: return {
        say: `Your ${acct} administrator wants proof the card purchase was an eligible expense. A card slip usually isn’t enough: send an itemized receipt (date, provider or store, what it was, amount) or your insurer’s Explanation of Benefits. I’ve made a checklist.${dateWords}${hsa}${noTax}`,
        refs, commitments,
        propose: [{ capability: 'draft.list', args: { title: `${acct}: proof for a card purchase`, refs, sections: FSA_DOCS } }],
      };
    }
  },
};

// ── 5. Hospital financial assistance (charity care) ─────────────────────────

const AFFORD = /\b(can['’]?t afford|cannot afford|unable to pay|can['’]?t pay|no way (i|we) can pay|financial (assistance|aid|hardship)|charity care|hardship|too (big|high|much) (for me )?to pay)\b/i;
const INCOME_LABELS: Record<string, string> = { under_30k: 'under $30,000 a year', '30_60k': '$30,000–$60,000 a year', '60_100k': '$60,000–$100,000 a year', over_100k: 'over $100,000 a year' };
const HOUSEHOLD_LABELS: Record<string, string> = { h1: '1 person', h2: '2 people', h3_4: '3–4 people', h5plus: '5 or more people' };

/** The bill this is about: the most recent bill thread, with what its documents said. */
function relatedBill(ctx: SitCtx) {
  const bills = ctx.store.all('situations').filter(s => s.kind === 'bill').sort((a, b) => Date.parse(b.openedAt) - Date.parse(a.openedAt));
  const s = bills.find(b => b.status === 'open') ?? bills[0];
  if (!s) return undefined;
  const doc = ctx.store.all('documents').filter(d => d.fields.situation === s.id && d.kind === 'bill').sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0];
  const dos = doc?.fields.date_of_service ? parseDate(doc.fields.date_of_service, doc.at) : undefined;
  return { subject: s.subject, owes: ctx.ledger.current(s.subject, 'bill.patient_owes'), provider: doc?.fields.provider, dos, docId: doc?.id };
}

export const charityCare: SituationDef = {
  kind: 'charity_care',
  title: () => 'Financial assistance for a hospital bill',
  match: p => (AFFORD.test(p.text) && /\b(bill|hospital|medical|er|emergency room|surgery|statement|balance|owe)\b/i.test(p.text) ? 0.95
    : /\b(charity care|financial assistance)\b/i.test(p.text) ? 0.9 : 0),
  subject: (_p, _d, hint) => `charity:${hint}`,
  hypothesisLabels: {
    apply: 'Ask the hospital for financial assistance — you may qualify; the hospital decides',
    medicaid_screen: 'Also ask whether Medicaid could cover this bill',
    waiting: 'You’ve applied — waiting on the hospital’s decision',
    turned_down: 'You applied and were turned down — ask for reconsideration',
  },
  model: {
    hypotheses: ['apply', 'medicaid_screen', 'waiting', 'turned_down'],
    prior: { apply: 0.55, medicaid_screen: 0.15, waiting: 0.15, turned_down: 0.15 },
    evidence: [
      { id: 'fa_status', via: 'ask', cost: 0.02, outcomes: ['not_yet', 'waiting', 'turned_down', 'unsure'],
        prompt: 'Have you already applied to the hospital for financial assistance?',
        answer: choice(['not_yet', 'Not yet'], ['waiting', 'I applied and I’m waiting'], ['turned_down', 'I applied and was turned down'], ['unsure', 'Not sure']),
        likelihood: {
          apply: { not_yet: 0.8, waiting: 0.03, turned_down: 0.02, unsure: 0.15 }, medicaid_screen: { not_yet: 0.8, waiting: 0.03, turned_down: 0.02, unsure: 0.15 },
          waiting: { not_yet: 0.05, waiting: 0.85, turned_down: 0.02, unsure: 0.08 }, turned_down: { not_yet: 0.05, waiting: 0.02, turned_down: 0.85, unsure: 0.08 },
        } },
      { id: 'income', via: 'ask', cost: 0.02, outcomes: ['under_30k', '30_60k', '60_100k', 'over_100k', 'skip'],
        prompt: 'Roughly what is your household’s yearly income? It goes on the application; the hospital decides who qualifies.',
        answer: choice(['under_30k', 'Under $30,000'], ['30_60k', '$30,000–$60,000'], ['60_100k', '$60,000–$100,000'], ['over_100k', 'Over $100,000'], ['skip', 'Prefer not to say']),
        likelihood: {
          apply: { under_30k: 0.15, '30_60k': 0.3, '60_100k': 0.3, over_100k: 0.15, skip: 0.1 },
          medicaid_screen: { under_30k: 0.55, '30_60k': 0.25, '60_100k': 0.05, over_100k: 0.02, skip: 0.13 },
          waiting: { under_30k: 0.2, '30_60k': 0.2, '60_100k': 0.2, over_100k: 0.2, skip: 0.2 },
          turned_down: { under_30k: 0.2, '30_60k': 0.2, '60_100k': 0.2, over_100k: 0.2, skip: 0.2 },
        } },
      { id: 'household', via: 'ask', cost: 0.02, outcomes: ['h1', 'h2', 'h3_4', 'h5plus'],
        prompt: 'How many people are in your household, counting you?',
        answer: choice(['h1', 'Just me'], ['h2', 'Two'], ['h3_4', 'Three or four'], ['h5plus', 'Five or more']),
        likelihood: {
          apply: { h1: 0.3, h2: 0.3, h3_4: 0.3, h5plus: 0.1 }, medicaid_screen: { h1: 0.25, h2: 0.25, h3_4: 0.35, h5plus: 0.15 },
          waiting: { h1: 0.25, h2: 0.25, h3_4: 0.25, h5plus: 0.25 }, turned_down: { h1: 0.25, h2: 0.25, h3_4: 0.25, h5plus: 0.25 },
        } },
    ],
    terminals: [
      { id: 'apply', kind: 'act', label: 'Request the application and a collections hold', loss: { apply: 0, medicaid_screen: 0.25, waiting: 0.5, turned_down: 0.5 } },
      { id: 'medicaid_screen', kind: 'act', label: 'Request the application, a Medicaid screening and a collections hold', loss: { apply: 0.1, medicaid_screen: 0, waiting: 0.5, turned_down: 0.5 } },
      { id: 'follow_up', kind: 'act', label: 'Follow up on your application', loss: { apply: 0.7, medicaid_screen: 0.7, waiting: 0, turned_down: 0.5 } },
      { id: 'reconsider', kind: 'act', label: 'Ask for the reason and reconsideration', loss: { apply: 0.7, medicaid_screen: 0.7, waiting: 0.5, turned_down: 0 } },
    ],
  },
  observe(src, ctx) {
    const kept = ctx.ledger.current(ctx.sit.subject, `fa.${src}`);
    if (kept) return String(kept.value);
    if (src === 'fa_status') {
      if (said(ctx, /\b(applied|application)\b/i) && said(ctx, /\b(denied|turned (me )?down|rejected|didn['’]?t qualify|said no)\b/i)) return 'turned_down';
      if (said(ctx, /\b(i|we) (already )?(applied|sent (in )?(the|my|an) application|filled out (the|their|an) application)\b/i)) return 'waiting';
    }
    return undefined;
  },
  interpret: (src, value, ctx) => keep(ctx, `fa.${src}`, value),
  act(t, ctx) {
    const bill = relatedBill(ctx);
    const provider = bill?.provider ?? 'the hospital';
    const owes = bill?.owes;
    const refs = owes ? [owes.id] : [];
    const income = INCOME_LABELS[String(ctx.ledger.current(ctx.sit.subject, 'fa.income')?.value)];
    const household = HOUSEHOLD_LABELS[String(ctx.ledger.current(ctx.sit.subject, 'fa.household')?.value)];
    const office = `${provider} — financial assistance office`;

    if (t === 'follow_up') return {
      say: `You’ve applied, so ${provider} owes you a decision. ${right('fap_ecas')} I’ve written what to ask if you haven’t heard back, and I’ll check in with you in 30 days.`,
      refs,
      propose: [{ capability: 'call.script', args: { to: office, purpose: 'fa_status', provider } }],
      commitments: [{ owner: provider.charAt(0).toUpperCase() + provider.slice(1), what: 'decide on your financial-assistance application', due: days(ctx.now, 30), source: { kind: 'agent' }, situationId: ctx.sit.id }],
    };
    if (t === 'reconsider') return {
      say: `If ${provider} turned down your application, you can ask for the reason in writing, a copy of its policy, and reconsideration. If part of the bill remains, you can also ask for an interest-free payment plan you can afford. I’ve drafted that request. It hasn’t been sent.`,
      refs,
      propose: [{ capability: 'send.letter', args: { template: 'fa_reconsideration', to: office } }],
      commitments: [{ owner: provider.charAt(0).toUpperCase() + provider.slice(1), what: 'answer your reconsideration request', due: days(ctx.now, 30), source: { kind: 'agent' }, situationId: ctx.sit.id, whenSent: true }],
    };

    // apply / medicaid_screen
    const medicaid = t === 'medicaid_screen';
    const windowEnd = bill?.dos ? days(bill.dos, DEADLINES.charityCare.days) : undefined;
    const tracked = windowEnd && Date.parse(windowEnd) > Date.parse(ctx.now);
    const lead = owes ? `For a balance of $${money(owes.value)}, it’s` : 'It’s';
    const say = [
      medicaid
        ? `${lead} worth asking ${provider} for financial assistance (sometimes called charity care), and asking it to check whether Medicaid could cover this bill. ${right('medicaid_retro')}`
        : `${lead} worth asking ${provider} for financial assistance (sometimes called charity care).`,
      medicaid ? 'You may qualify; the hospital and the Medicaid agency decide.' : 'You may qualify; the hospital decides, using its own written policy.',
      'I’ve drafted a request for the application and a request to keep the bill out of collections while it’s reviewed. They haven’t been sent.',
      tracked ? 'I’m tracking the application window as a hard deadline, counted from your date of service to be safe.'
        : 'The application window counts from your first bill after you left the hospital, so check that date.',
    ].join(' ');
    return {
      say, refs,
      alert: { level: 'deadline', text: `${DEADLINES.charityCare.text} Many hospitals accept applications for longer; ask.` },
      propose: [
        { capability: 'send.letter', args: { template: 'fa_application_request', to: office, refs, household, income, medicaid } },
        { capability: 'send.letter', args: { template: 'collections_hold', to: `${provider} — patient financial services` } },
        { capability: 'draft.list', args: { title: 'Financial assistance: what to gather', sections: [
          { heading: 'Usually asked for', items: ['Proof of income for everyone in your household (pay stubs, benefit letters, or a tax return)', 'If you have no income: a short signed letter saying how you get by', 'The bill, and your insurance card if you have one', 'Any letters from Medicaid or the Marketplace'] },
          { heading: 'While you apply', items: ['Write down every call: date, who you spoke with, what they said', 'Ask for the hold on collections in writing', 'Keep every letter they send you'] }] } },
      ],
      commitments: [
        ...(tracked ? [{ owner: 'me', what: `apply for financial assistance at ${provider}`, due: windowEnd!, hard: true,
          source: { kind: 'knowledge' as const, label: DEADLINES.charityCare.cite }, situationId: ctx.sit.id }] : []),
        { owner: provider.charAt(0).toUpperCase() + provider.slice(1), what: 'send you the financial-assistance application', due: days(ctx.now, 14), source: { kind: 'agent' }, situationId: ctx.sit.id, whenSent: true },
      ],
    };
  },
};

// ── 6. Caregiver access ─────────────────────────────────────────────────────

const REL = /\bmy (mom|mother|dad|father|parents?|husband|wife|spouse|partner|grandma|grandmother|grandpa|grandfather|son|daughter|brother|sister|aunt|uncle)\b/i;
const HELPING = /\b(helping|help (him|her|them|my)|caregiv\w*|caring for|care of|look(ing)? after|won['’]?t (talk|tell|speak|share|give)|refus\w* to (talk|tell|share|speak)|talk to me|speak (to|with) me|on (his|her|their) behalf|access to (his|her|their)|(his|her|their) (portal|records|chart)|proxy|power of attorney|poa|hipaa)\b/i;
const CAREGIVER_DIRECT = /\b(caregiver|proxy access|power of attorney|hipaa (form|authori[sz]ation|release)|release of information)\b/i;

export const caregiverAccess: SituationDef = {
  kind: 'caregiver_access',
  title: ({ parse }) => `Helping your ${parse?.text.match(REL)?.[1]?.toLowerCase() ?? 'family member'}`,
  match: p => (REL.test(p.text) && HELPING.test(p.text) ? 0.9 : CAREGIVER_DIRECT.test(p.text) ? 0.85 : 0),
  subject: (p, _d, hint) => `caregiver:${p?.text.match(REL)?.[1]?.toLowerCase() ?? hint}`,
  act(_t, ctx) {
    const rel = ctx.sit.title.replace(/^Helping your /, '');
    const patient = `[your ${rel}’s full name]`;
    const office = `your ${rel}’s doctor’s office`;
    return {
      say: `Here’s how to set things up so you can help your ${rel}. First, your ${rel} can sign the office’s HIPAA authorization naming you, so they can talk with you; I’ve drafted a request for that form. Second, most patient portals offer proxy (caregiver) access; I’ve drafted that request too. They haven’t been sent. Even without a form, the office may talk with a family member who is involved in care if your ${rel} doesn’t object, but that’s their call. A health care power of attorney is a separate legal document for making decisions. I can’t give legal advice, but your state’s official form or a local elder-law or legal aid clinic can help.`,
      propose: [
        { capability: 'send.letter', args: { template: 'hipaa_auth_request', to: office, relation: rel, patient } },
        { capability: 'send.letter', args: { template: 'portal_proxy_request', to: office, relation: rel, patient } },
        { capability: 'draft.list', args: { title: `Helping your ${rel}: access checklist`, sections: [
          { heading: 'Talking with the doctor’s office', items: ['Ask the office for its HIPAA authorization (release) form', `Your ${rel} fills it in and signs it, naming you`, 'Return it, ask them to note it in the chart, and keep a copy', `If your ${rel} can’t sign, ask the office what they need instead (for example, power of attorney or guardianship papers)`] },
          { heading: 'Patient portal', items: ['Ask about proxy (caregiver) access; most portals have a form', `Your ${rel} usually has to agree`, `Use proxy access rather than your ${rel}’s own password`] },
          { heading: 'Decisions and legal papers', items: ['A health care power of attorney (health care proxy) names who makes medical decisions if the patient can’t; it is separate from the HIPAA form', 'Use your state’s official form, or ask a local elder-law clinic, legal aid office or Area Agency on Aging', 'Give a copy to each doctor’s office and the hospital'] },
          { heading: 'Keep handy', items: ['A list of medicines, doctors and pharmacies', 'Insurance cards, front and back'] }],
          note: 'General information, not legal advice.' } },
      ],
      commitments: [{ owner: `Your ${rel}’s doctor’s office`, what: 'send the HIPAA authorization form', due: days(ctx.now, 7), source: { kind: 'agent' }, situationId: ctx.sit.id, whenSent: true }],
    };
  },
};

export const MORE_SITUATIONS: SituationDef[] = [priorAuth, discharge, benefitsRenewal, fsaReceipts, charityCare, caregiverAccess];
