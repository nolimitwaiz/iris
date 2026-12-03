/**
 * Money problems: "is this bill right?" and "my claim was denied".
 * These are where patients lose the most money and appeal the least (under 1% of denied
 * in-network ACA claims are appealed), and none of it is a medical device.
 */
import type { SituationDef, SitCtx } from './framework.ts';
import { yesno } from './framework.ts';
import { DEADLINES, RIGHTS, CARC } from '../knowledge/rules.ts';

const days = (iso: string, n: number) => new Date(Date.parse(iso) + n * 86400_000).toISOString();

function val(ctx: SitCtx, attr: string) { return ctx.ledger.current(ctx.sit.subject, attr) ?? ctx.ledger.current('me', attr); }

// ── Bill check ──────────────────────────────────────────────────────────────

export const billCheck: SituationDef = {
  kind: 'bill',
  docKinds: ['bill', 'eob'],
  title: ({ doc }) => (doc?.fields.provider ? `Bill from ${doc.fields.provider}` : 'A medical bill'),
  match: p => (/\b(bill|statement|charged|charge|balance|owe|invoice|collections?)\b/i.test(p.text) ? 0.75 : 0) + (p.money.length ? 0.2 : 0),
  subject: (_p, doc, hint) => `bill:${doc?.fields.claim_number ?? doc?.fields.provider?.toLowerCase().replace(/\W+/g, '-') ?? hint}`,
  hypothesisLabels: {
    correct: 'The bill matches what you owe',
    before_insurance: 'Insurance hasn’t been applied yet',
    error: 'The bill has an error or doesn’t match your EOB',
    protected: 'You may be protected from this charge (No Surprises Act)',
  },
  model: {
    hypotheses: ['correct', 'before_insurance', 'error', 'protected'],
    prior: { correct: 0.45, before_insurance: 0.2, error: 0.2, protected: 0.15 },
    evidence: [
      { id: 'eob_match', via: 'document', cost: 0.04, outcomes: ['match', 'mismatch', 'unknown'],
        prompt: 'Do you have the Explanation of Benefits from your insurer for this visit? Paste or photograph it and I’ll compare it line by line.',
        answer: { kind: 'document', docKind: 'eob' },
        likelihood: {
          correct: { match: 0.9, mismatch: 0.05, unknown: 0.05 },
          before_insurance: { match: 0.05, mismatch: 0.3, unknown: 0.65 },
          error: { match: 0.1, mismatch: 0.8, unknown: 0.1 },
          protected: { match: 0.3, mismatch: 0.6, unknown: 0.1 },
        } },
      { id: 'insurance_applied', via: 'ask', cost: 0.02, outcomes: ['yes', 'no'],
        prompt: 'Does the bill show a payment or adjustment from your insurance?', answer: { kind: 'yesno' },
        likelihood: { correct: yesno(0.85), before_insurance: yesno(0.08), error: yesno(0.6), protected: yesno(0.7) } },
      { id: 'surprise', via: 'ask', cost: 0.03, outcomes: ['yes', 'no', 'unsure'],
        prompt: 'Was this emergency care, or care from a provider you didn’t choose at an in-network hospital?',
        answer: { kind: 'choice', options: [{ value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }, { value: 'unsure', label: 'Not sure' }] },
        likelihood: {
          correct: { yes: 0.1, no: 0.8, unsure: 0.1 }, before_insurance: { yes: 0.15, no: 0.75, unsure: 0.1 },
          error: { yes: 0.15, no: 0.75, unsure: 0.1 }, protected: { yes: 0.85, no: 0.05, unsure: 0.1 },
        } },
    ],
    terminals: [
      { id: 'pay', kind: 'act', label: 'Pay it (and track the due date)', loss: { correct: 0, before_insurance: 0.5, error: 0.8, protected: 0.9 } },
      { id: 'wait_eob', kind: 'wait', label: 'Hold until the EOB arrives', loss: { correct: 0.1, before_insurance: 0, error: 0.4, protected: 0.4 } },
      { id: 'dispute', kind: 'act', label: 'Ask for an itemized bill and dispute the error', loss: { correct: 0.25, before_insurance: 0.3, error: 0, protected: 0.3 } },
      { id: 'nsa', kind: 'act', label: 'Invoke No Surprises Act protection', loss: { correct: 0.3, before_insurance: 0.4, error: 0.3, protected: 0 } },
    ],
  },
  observe(src, ctx) {
    const s = ctx.sit.subject;
    if (src === 'eob_match') {
      const bill = ctx.ledger.current(s, 'bill.patient_owes');
      const eob = ctx.ledger.current(s, 'eob.patient_owes');
      if (bill && eob && typeof bill.value === 'number' && typeof eob.value === 'number') {
        return Math.abs(bill.value - eob.value) < 1 ? 'match' : 'mismatch';
      }
      return undefined;
    }
    if (src === 'insurance_applied') {
      if (ctx.ledger.current(s, 'bill.insurance_applied')) return 'yes';
      const paid = ctx.ledger.current(s, 'bill.insurance_paid');
      if (paid && typeof paid.value === 'number') return paid.value > 0 ? 'yes' : 'no';
      return undefined;
    }
    if (src === 'surprise') {
      const er = ctx.ledger.current(s, 'bill.emergency') ?? ctx.ledger.current(s, 'eob.emergency');
      const oon = ctx.ledger.current(s, 'bill.network') ?? ctx.ledger.current(s, 'eob.network');
      if (er && oon?.value === 'out') return 'yes';
      return undefined;
    }
    return undefined;
  },
  act(t, ctx) {
    const s = ctx.sit.subject;
    const owes = ctx.ledger.current(s, 'bill.patient_owes');
    const eobOwes = ctx.ledger.current(s, 'eob.patient_owes');
    const due = ctx.ledger.current(s, 'bill.due');
    const provider = ctx.docs.find(d => d.fields.provider)?.fields.provider ?? 'the provider';
    const refs = [owes, eobOwes, due].filter(Boolean).map(f => f!.id);
    const compare = owes || eobOwes ? [{
      t: 'compare' as const, title: 'Bill vs. Explanation of Benefits',
      rows: [{ label: 'You owe', left: owes?.id, right: eobOwes?.id, match: owes && eobOwes ? Math.abs((owes.value as number) - (eobOwes.value as number)) < 1 : null }],
    }] : [];

    if (t === 'pay') {
      return {
        say: `This bill lines up with what your insurer says you owe${owes ? ` ($${owes.value})` : ''}. I’ll keep track of the due date.`,
        refs, blocks: compare,
        commitments: due ? [{ owner: 'me', what: `pay ${provider}`, due: String(due.value), source: { kind: 'document', ref: due.source.ref }, situationId: ctx.sit.id }] : [],
        resolve: true,
      };
    }
    if (t === 'wait_eob') {
      return {
        say: `It looks like this bill was sent before your insurance processed it. ${RIGHTS.find(r => r.id === 'eob')!.text} You can call ${provider}’s billing office and ask them to hold it until the claim is processed. I’ll watch for the EOB.`,
        refs,
        propose: [{ capability: 'call.script', args: { to: `${provider} billing office`, purpose: 'hold_until_insurance', refs } }],
        commitments: [{ owner: 'Your insurer', what: 'send the Explanation of Benefits for this visit', due: days(ctx.now, 30), source: { kind: 'knowledge' }, situationId: ctx.sit.id }],
      };
    }
    if (t === 'dispute') {
      return {
        say: `The bill doesn’t match what your insurer says you owe. I’ve drafted a letter asking ${provider} for an itemized bill and a correction. It hasn’t been sent.`,
        refs, blocks: compare,
        propose: [{ capability: 'send.letter', args: { template: 'itemized_dispute', to: `${provider} billing office`, refs } }],
        commitments: [{ owner: provider, what: 'send an itemized bill and corrected statement', due: days(ctx.now, 30), source: { kind: 'agent' }, situationId: ctx.sit.id, whenSent: true }],
      };
    }
    // nsa
    const nsa = RIGHTS.find(r => r.id === 'nsa')!;
    return {
      say: `${nsa.text} I’ve drafted a letter to ${provider} citing it. It hasn’t been sent.`,
      refs, blocks: compare,
      propose: [{ capability: 'send.letter', args: { template: 'nsa', to: `${provider} billing office`, refs, cite: nsa.cite } }],
      commitments: [{ owner: provider, what: 'correct the bill to your in-network share', due: days(ctx.now, 30), source: { kind: 'agent' }, situationId: ctx.sit.id, whenSent: true }],
    };
  },
};

// ── Claim denial ────────────────────────────────────────────────────────────

const CATS = ['missing_prior_auth', 'coding_or_clerical', 'out_of_network', 'not_medically_necessary', 'eligibility'] as const;
const diag = (h: string) => {
  const r: Record<string, number> = {};
  for (const c of CATS) r[c] = c === h ? 0.75 : 0.0375;
  r.unknown = 0.1;
  return r;
};

export const denial: SituationDef = {
  kind: 'denial',
  docKinds: ['denial'],
  title: ({ doc }) => `Denied: ${doc?.fields.service ?? 'a claim'}`,
  match: p => (/\b(denied|denial|rejected|not covered|won'?t cover|refused to (pay|cover))\b/i.test(p.text) ? 0.9 : 0),
  subject: (_p, doc, hint) => `claim:${doc?.fields.claim_number ?? hint}`,
  hypothesisLabels: {
    missing_prior_auth: 'Prior authorization was missing',
    coding_or_clerical: 'A coding or paperwork error',
    out_of_network: 'The provider was out of network',
    not_medically_necessary: 'The plan says it wasn’t medically necessary',
    eligibility: 'Coverage wasn’t active',
  },
  model: {
    hypotheses: [...CATS],
    prior: { missing_prior_auth: 0.25, coding_or_clerical: 0.25, out_of_network: 0.15, not_medically_necessary: 0.25, eligibility: 0.1 },
    evidence: [
      { id: 'reason', via: 'document', cost: 0.03, outcomes: [...CATS, 'unknown'],
        prompt: 'Can you paste or photograph the denial letter? The reason code tells us which fight this is.',
        answer: { kind: 'document', docKind: 'denial' },
        likelihood: Object.fromEntries(CATS.map(h => [h, diag(h)])) },
      { id: 'pa', via: 'ask', cost: 0.02, outcomes: ['yes', 'no'],
        prompt: 'Did your doctor’s office get prior authorization before the service?', answer: { kind: 'yesno' },
        likelihood: { missing_prior_auth: yesno(0.15), coding_or_clerical: yesno(0.6), out_of_network: yesno(0.5), not_medically_necessary: yesno(0.7), eligibility: yesno(0.5) } },
      { id: 'in_network', via: 'ask', cost: 0.02, outcomes: ['yes', 'no'],
        prompt: 'Was the provider in your plan’s network?', answer: { kind: 'yesno' },
        likelihood: { missing_prior_auth: yesno(0.85), coding_or_clerical: yesno(0.85), out_of_network: yesno(0.1), not_medically_necessary: yesno(0.85), eligibility: yesno(0.8) } },
      { id: 'active', via: 'ask', cost: 0.02, outcomes: ['yes', 'no'],
        prompt: 'Was your coverage active on the date of service?', answer: { kind: 'yesno' },
        likelihood: { missing_prior_auth: yesno(0.97), coding_or_clerical: yesno(0.97), out_of_network: yesno(0.97), not_medically_necessary: yesno(0.97), eligibility: yesno(0.2) } },
    ],
    terminals: [
      { id: 'resubmit', kind: 'act', label: 'Ask the provider to fix and resubmit the claim',
        loss: { missing_prior_auth: 0.5, coding_or_clerical: 0, out_of_network: 0.8, not_medically_necessary: 0.7, eligibility: 0.8 } },
      { id: 'retro_auth', kind: 'act', label: 'Ask the provider to request retroactive authorization',
        loss: { missing_prior_auth: 0, coding_or_clerical: 0.5, out_of_network: 0.7, not_medically_necessary: 0.5, eligibility: 0.8 } },
      { id: 'appeal', kind: 'act', label: 'File an internal appeal with a letter of medical necessity',
        loss: { missing_prior_auth: 0.3, coding_or_clerical: 0.4, out_of_network: 0.4, not_medically_necessary: 0, eligibility: 0.7 } },
      { id: 'network_exception', kind: 'act', label: 'Request a network exception',
        loss: { missing_prior_auth: 0.7, coding_or_clerical: 0.7, out_of_network: 0, not_medically_necessary: 0.7, eligibility: 0.8 } },
      { id: 'eligibility', kind: 'act', label: 'Verify your coverage dates with the plan',
        loss: { missing_prior_auth: 0.6, coding_or_clerical: 0.6, out_of_network: 0.6, not_medically_necessary: 0.6, eligibility: 0 } },
    ],
  },
  observe(src, ctx) {
    if (src === 'reason') {
      const c = val(ctx, 'denial.category');
      return c && c.value !== 'unknown' ? String(c.value) : undefined;
    }
    return undefined;
  },
  act(t, ctx) {
    const date = val(ctx, 'denial.date');
    const deadline = days(String(date?.value ?? ctx.now), DEADLINES.internalAppeal.days);
    const doc = ctx.docs[0];
    const service = doc?.fields.service ?? 'the denied service';
    const code = doc?.fields.reason_code;
    const codeWords = code && CARC[code] ? ` The letter’s code ${code} means ${CARC[code].meaning}.` : '';
    const appealDeadline = {
      owner: 'me', what: `file an internal appeal for ${service}`, due: deadline, hard: true,
      source: { kind: 'knowledge' as const, label: DEADLINES.internalAppeal.cite }, situationId: ctx.sit.id,
    };
    const deadlineAlert = { level: 'deadline' as const, text: `${DEADLINES.internalAppeal.text} Check your letter for your exact date.` };
    const base = { refs: date ? [date.id] : [], commitments: [appealDeadline], alert: deadlineAlert };

    switch (t) {
      case 'resubmit': return { ...base, say: `This looks like a paperwork or coding problem, which the provider can usually fix by resubmitting.${codeWords} I’ve written what to say to their billing office.`,
        propose: [{ capability: 'call.script', args: { to: 'the provider’s billing office', purpose: 'resubmit_claim', service } }] };
      case 'retro_auth': return { ...base, say: `The denial points to missing prior authorization.${codeWords} The provider can often ask your plan for it after the fact. I’ve drafted the request to their office.`,
        propose: [{ capability: 'send.letter', args: { template: 'retro_auth', to: 'your doctor’s office', service } }] };
      case 'appeal': return { ...base, say: `Your plan says it wasn’t medically necessary.${codeWords} That is exactly what an internal appeal is for, and a letter from your doctor explaining why you need it is the strongest evidence. I’ve drafted your appeal and a request to your doctor for that letter. Neither has been sent.`,
        propose: [
          { capability: 'send.letter', args: { template: 'appeal', to: 'your health plan — appeals', service, code } },
          { capability: 'send.letter', args: { template: 'lmn_request', to: 'your doctor’s office', service } },
        ] };
      case 'network_exception': return { ...base, say: `The denial is about the provider being out of network.${codeWords} If no in-network provider could do this in time, you can ask for a network exception. I’ve drafted the request.`,
        propose: [{ capability: 'send.letter', args: { template: 'network_exception', to: 'your health plan', service } }] };
      default: return { ...base, say: `The plan may think your coverage wasn’t active on that date.${codeWords} I’ve written what to ask the plan so you can confirm your coverage dates.`,
        propose: [{ capability: 'call.script', args: { to: 'your health plan member services', purpose: 'verify_eligibility', service } }] };
    }
  },
};
