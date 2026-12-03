/**
 * Access: getting an appointment, and getting your own records.
 *
 * Regression from the old system: "book me an appointment tomorrow at 10" produced "I've
 * alerted your care team… I'll let you know the moment they confirm", with no tool run.
 * Here an appointment is an external action: Iris prepares exactly what to ask for, and
 * nothing is called booked until someone confirms it.
 */
import type { SituationDef } from './framework.ts';
import { yesno } from './framework.ts';
import { DEADLINES } from '../knowledge/rules.ts';

const days = (iso: string, n: number) => new Date(Date.parse(iso) + n * 86400_000).toISOString();
const SPECIALTY = /\b(cardiologist|cardiology|dermatologist|neurologist|orthopedi[sc]t?|ortho|endocrinologist|gastroenterologist|gi doctor|pulmonologist|nephrologist|oncologist|psychiatrist|therapist|primary care|pcp|family doctor|eye doctor|ophthalmologist|dentist|ob-?gyn|gynecologist|urologist|rheumatologist|specialist|my doctor)\b/i;

export const appointment: SituationDef = {
  kind: 'appointment',
  title: ({ parse }) => `Appointment: ${parse?.text.match(SPECIALTY)?.[0] ?? 'a visit'}`,
  match: p => (/\b(appointment|book|schedule|see (a|my|the)|get in to see|visit with|referral)\b/i.test(p.text) ? 0.8 : 0),
  subject: (p, _d, hint) => `appt:${(p?.text.match(SPECIALTY)?.[0] ?? hint).toLowerCase().replace(/\s+/g, '-')}`,
  hypothesisLabels: {
    can_book: 'You can book it directly',
    needs_referral: 'Your plan needs a referral first',
    out_of_network: 'That provider is out of your network',
    long_wait: 'The wait is too long — look for alternatives',
  },
  model: {
    hypotheses: ['can_book', 'needs_referral', 'out_of_network', 'long_wait'],
    prior: { can_book: 0.5, needs_referral: 0.2, out_of_network: 0.1, long_wait: 0.2 },
    evidence: [
      { id: 'plan_type', via: 'ledger', cost: 0.05, outcomes: ['hmo', 'ppo', 'medicare', 'medicaid', 'unknown'],
        prompt: 'What kind of plan is it? It’s usually printed on your insurance card.',
        answer: { kind: 'choice', options: [
          { value: 'hmo', label: 'HMO' }, { value: 'ppo', label: 'PPO / EPO' }, { value: 'medicare', label: 'Medicare' },
          { value: 'medicaid', label: 'Medicaid' }, { value: 'unknown', label: 'Not sure' }] },
        likelihood: {
          can_book: { hmo: 0.1, ppo: 0.45, medicare: 0.3, medicaid: 0.05, unknown: 0.1 },
          needs_referral: { hmo: 0.6, ppo: 0.05, medicare: 0.05, medicaid: 0.2, unknown: 0.1 },
          out_of_network: { hmo: 0.25, ppo: 0.3, medicare: 0.15, medicaid: 0.2, unknown: 0.1 },
          long_wait: { hmo: 0.2, ppo: 0.35, medicare: 0.2, medicaid: 0.15, unknown: 0.1 },
        } },
      { id: 'in_network', via: 'ask', cost: 0.05, outcomes: ['yes', 'no'],
        prompt: 'Is the provider you want in your plan’s network?', answer: { kind: 'yesno' },
        likelihood: { can_book: yesno(0.95), needs_referral: yesno(0.9), out_of_network: yesno(0.05), long_wait: yesno(0.9) } },
      { id: 'soon_enough', via: 'ask', cost: 0.05, outcomes: ['yes', 'no'],
        prompt: 'Is their earliest opening soon enough for you?', answer: { kind: 'yesno' },
        likelihood: { can_book: yesno(0.9), needs_referral: yesno(0.7), out_of_network: yesno(0.7), long_wait: yesno(0.05) } },
    ],
    terminals: [
      { id: 'book', kind: 'act', label: 'Request the appointment', loss: { can_book: 0, needs_referral: 0.5, out_of_network: 0.7, long_wait: 0.4 } },
      { id: 'referral', kind: 'act', label: 'Get a referral from your primary care', loss: { can_book: 0.3, needs_referral: 0, out_of_network: 0.6, long_wait: 0.5 } },
      { id: 'in_network_alt', kind: 'act', label: 'Find an in-network alternative', loss: { can_book: 0.4, needs_referral: 0.5, out_of_network: 0, long_wait: 0.3 } },
      { id: 'waitlist', kind: 'act', label: 'Join the cancellation list and look at alternatives', loss: { can_book: 0.3, needs_referral: 0.5, out_of_network: 0.5, long_wait: 0 } },
    ],
  },
  observe(src, ctx) {
    if (src === 'plan_type') {
      const pt = ctx.ledger.current('me', 'coverage.plan_type');
      if (!pt) return undefined;
      const v = String(pt.value).toLowerCase();
      if (v.includes('hmo')) return 'hmo';
      if (v.includes('ppo') || v.includes('epo')) return 'ppo';
      if (v.includes('medicaid')) return 'medicaid';
      if (v.includes('medicare')) return 'medicare';
      return 'unknown';
    }
    return undefined;
  },
  interpret(src, value) {
    if (src === 'plan_type') return { outcome: String(value), facts: value !== 'unknown' ? [{ attr: 'coverage.plan_type', value: String(value).toUpperCase(), source: { kind: 'patient' } }] : [] };
    return { outcome: value === true || value === 'yes' ? 'yes' : 'no' };
  },
  act(t, ctx) {
    const who = ctx.sit.subject.replace(/^appt:/, '').replace(/-/g, ' ');
    const when = ctx.sit.title;
    switch (t) {
      case 'book': return {
        say: `I can’t book appointments from here, so nothing is booked yet. I’ve written exactly what to ask the ${who}’s office. When they give you a time, tell me and I’ll put it on your calendar.`,
        propose: [{ capability: 'request.appointment', args: { with: who, note: when } }],
        commitments: [{ owner: 'me', what: `call the ${who}’s office`, due: days(ctx.now, 1), source: { kind: 'agent' }, situationId: ctx.sit.id }],
      };
      case 'referral': return {
        say: `Your plan usually needs a referral before you see a ${who}. I’ve drafted the request to your primary care office. It hasn’t been sent.`,
        propose: [{ capability: 'send.letter', args: { template: 'referral_request', to: 'your primary care office', specialty: who } }],
        commitments: [{ owner: 'Your primary care office', what: `send the referral for the ${who}`, due: days(ctx.now, 3), source: { kind: 'agent' }, situationId: ctx.sit.id, whenSent: true }],
      };
      case 'in_network_alt': return {
        say: `Seeing an out-of-network ${who} can cost much more. Your plan’s online directory, or member services, can list in-network ones; I’ve written what to ask so you get ones taking new patients.`,
        propose: [{ capability: 'call.script', args: { to: 'your plan’s member services', purpose: 'find_in_network', specialty: who } }],
      };
      default: return {
        say: `If the wait is too long, ask to be put on the cancellation list, ask whether a nurse practitioner or another doctor in the practice can see you sooner, and ask your primary care office whether the referral can be marked urgent. I’ve written that out.`,
        propose: [{ capability: 'call.script', args: { to: `the ${who}’s office`, purpose: 'waitlist', specialty: who } }],
      };
    }
  },
};

export const records: SituationDef = {
  kind: 'records',
  title: () => 'Getting your medical records',
  match: p => (/\b(my (medical )?records|copy of my (chart|records|results|imaging)|test results from|get my (records|results|files))\b/i.test(p.text) ? 0.85 : 0),
  hypothesisLabels: { portal: 'They’re in your patient portal', formal: 'A formal records request is needed' },
  model: {
    hypotheses: ['portal', 'formal'],
    prior: { portal: 0.5, formal: 0.5 },
    evidence: [
      { id: 'in_portal', via: 'ask', cost: 0.02, outcomes: ['yes', 'no'],
        prompt: 'Does that provider have a patient portal you can log into, and are the records you need there?', answer: { kind: 'yesno' },
        likelihood: { portal: yesno(0.9), formal: yesno(0.15) } },
    ],
    terminals: [
      { id: 'portal', kind: 'act', label: 'Download them from the portal', loss: { portal: 0, formal: 0.6 } },
      { id: 'request', kind: 'act', label: 'Send a formal HIPAA right-of-access request', loss: { portal: 0.15, formal: 0 } },
    ],
  },
  act(t, ctx) {
    if (t === 'portal') return { say: 'Download them from the portal (look for “Download my record” or “Visit records”). You can paste anything you download here and I’ll keep it with your record.', resolve: true };
    return {
      say: `You have a legal right to your records. ${DEADLINES.recordsAccess.text} I’ve drafted the request; it hasn’t been sent, and I’ll start the clock when you tell me it has.`,
      alert: { level: 'deadline', text: DEADLINES.recordsAccess.text },
      propose: [{ capability: 'send.letter', args: { template: 'records_request', to: 'the provider’s medical records office' } }],
      commitments: [{ owner: 'The provider’s records office', what: 'send your records', due: days(ctx.now, DEADLINES.recordsAccess.days), hard: true,
        source: { kind: 'knowledge', label: DEADLINES.recordsAccess.cite }, situationId: ctx.sit.id, whenSent: true }],
    };
  },
};
