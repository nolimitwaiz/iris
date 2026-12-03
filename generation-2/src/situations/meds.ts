/**
 * Medicines: getting a refill through, and checking an over-the-counter product against
 * what its own label says. Iris never tells anyone to start, stop or change a medicine.
 */
import type { SituationDef } from './framework.ts';
import { OTC_LABEL_WARNINGS } from '../knowledge/rules.ts';

const days = (iso: string, n: number) => new Date(Date.parse(iso) + n * 86400_000).toISOString();

export const refill: SituationDef = {
  kind: 'refill',
  docKinds: ['rx_label'],
  title: ({ parse, doc }) => `Refill: ${doc?.fields.drug ?? parse?.meds[0] ?? 'a prescription'}`,
  match: p => (/\b(refill|ran out|running out|out of (my )?(pills|meds|medication)|renew (my )?prescription|pharmacy (said|says|won'?t)|can'?t get my)\b/i.test(p.text) ? 0.85 : 0),
  subject: (p, doc, hint) => `rx:${(doc?.fields.drug ?? p?.meds[0] ?? hint).toLowerCase()}`,
  hypothesisLabels: {
    refills_left: 'Refills remain — the pharmacy just needs the request',
    needs_renewal: 'No refills left — the prescriber must renew it',
    prior_auth: 'Insurance needs prior authorization',
    out_of_stock: 'The pharmacy is out of stock',
    cost: 'The price is the problem',
  },
  model: {
    hypotheses: ['refills_left', 'needs_renewal', 'prior_auth', 'out_of_stock', 'cost'],
    prior: { refills_left: 0.35, needs_renewal: 0.3, prior_auth: 0.12, out_of_stock: 0.08, cost: 0.15 },
    evidence: [
      { id: 'label_refills', via: 'document', cost: 0.02, outcomes: ['zero', 'some', 'unknown'],
        prompt: 'How many refills does the bottle label say are left?',
        answer: { kind: 'number', min: 0, max: 12 },
        likelihood: {
          refills_left: { zero: 0.02, some: 0.9, unknown: 0.08 }, needs_renewal: { zero: 0.85, some: 0.05, unknown: 0.1 },
          prior_auth: { zero: 0.3, some: 0.6, unknown: 0.1 }, out_of_stock: { zero: 0.2, some: 0.7, unknown: 0.1 },
          cost: { zero: 0.2, some: 0.7, unknown: 0.1 },
        } },
      { id: 'pharmacy_said', via: 'ask', cost: 0.03, outcomes: ['nothing', 'no_refills', 'needs_approval', 'out_of_stock', 'too_expensive'],
        prompt: 'Has the pharmacy told you anything about it?',
        answer: { kind: 'choice', options: [
          { value: 'nothing', label: 'Haven’t asked yet' }, { value: 'no_refills', label: 'No refills left' },
          { value: 'needs_approval', label: 'Insurance needs approval' }, { value: 'out_of_stock', label: 'Out of stock' },
          { value: 'too_expensive', label: 'It costs too much' }] },
        likelihood: {
          refills_left: { nothing: 0.9, no_refills: 0.03, needs_approval: 0.02, out_of_stock: 0.03, too_expensive: 0.02 },
          needs_renewal: { nothing: 0.3, no_refills: 0.64, needs_approval: 0.02, out_of_stock: 0.02, too_expensive: 0.02 },
          prior_auth: { nothing: 0.2, no_refills: 0.03, needs_approval: 0.72, out_of_stock: 0.02, too_expensive: 0.03 },
          out_of_stock: { nothing: 0.2, no_refills: 0.02, needs_approval: 0.02, out_of_stock: 0.74, too_expensive: 0.02 },
          cost: { nothing: 0.25, no_refills: 0.02, needs_approval: 0.03, out_of_stock: 0.02, too_expensive: 0.68 },
        } },
    ],
    terminals: [
      { id: 'request_refill', kind: 'act', label: 'Request the refill from the pharmacy', loss: { refills_left: 0, needs_renewal: 0.6, prior_auth: 0.6, out_of_stock: 0.6, cost: 0.6 } },
      { id: 'renewal', kind: 'act', label: 'Ask the prescriber to renew it', loss: { refills_left: 0.3, needs_renewal: 0, prior_auth: 0.5, out_of_stock: 0.7, cost: 0.6 } },
      { id: 'prior_auth', kind: 'act', label: 'Ask the prescriber to submit prior authorization', loss: { refills_left: 0.5, needs_renewal: 0.5, prior_auth: 0, out_of_stock: 0.7, cost: 0.5 } },
      { id: 'other_pharmacy', kind: 'act', label: 'Find a pharmacy that has it and transfer', loss: { refills_left: 0.4, needs_renewal: 0.7, prior_auth: 0.7, out_of_stock: 0, cost: 0.5 } },
      { id: 'cost_help', kind: 'act', label: 'Find a lower price or assistance', loss: { refills_left: 0.4, needs_renewal: 0.6, prior_auth: 0.5, out_of_stock: 0.6, cost: 0 } },
    ],
  },
  observe(src, ctx) {
    if (src === 'label_refills') {
      const r = ctx.ledger.current('me', 'rx.refills');
      if (r && typeof r.value === 'number') return r.value === 0 ? 'zero' : 'some';
    }
    return undefined;
  },
  interpret(src, value) {
    if (src === 'label_refills') {
      const n = typeof value === 'number' ? value : Number(value);
      if (!Number.isFinite(n)) return { outcome: 'unknown' };
      return { outcome: n === 0 ? 'zero' : 'some', facts: [{ attr: 'rx.refills', value: n, source: { kind: 'patient' } }] };
    }
    return { outcome: String(value) };
  },
  act(t, ctx) {
    const drug = ctx.sit.subject.replace(/^rx:/, '');
    const refs = [ctx.ledger.current('me', 'rx.refills')?.id].filter(Boolean) as string[];
    const prescriberReply = { owner: 'Your prescriber’s office', what: `respond about ${drug}`, due: days(ctx.now, 2), source: { kind: 'agent' as const }, situationId: ctx.sit.id, whenSent: true };
    switch (t) {
      case 'request_refill': return { refs, say: `There should be refills left on your ${drug}. I’ve written what to say to the pharmacy. Tell me when it’s ready and I’ll mark it done.`,
        propose: [{ capability: 'call.script', args: { to: 'your pharmacy', purpose: 'refill', drug } }],
        commitments: [{ owner: 'Your pharmacy', what: `have ${drug} ready`, due: days(ctx.now, 1), source: { kind: 'agent' }, situationId: ctx.sit.id, whenSent: true }] };
      case 'renewal': return { refs, say: `Your ${drug} has no refills left, so your prescriber needs to send a new prescription. I’ve drafted the request to their office. It hasn’t been sent.`,
        propose: [{ capability: 'send.letter', args: { template: 'renewal', to: 'your prescriber’s office', drug } }], commitments: [prescriberReply] };
      case 'prior_auth': return { refs, say: `Your insurance wants prior authorization for ${drug}. Only the prescriber can submit it. I’ve drafted a request asking them to, and I’ll follow up if nothing happens in two business days.`,
        propose: [{ capability: 'send.letter', args: { template: 'pa_request', to: 'your prescriber’s office', drug } }], commitments: [prescriberReply] };
      case 'other_pharmacy': return { refs, say: `Your pharmacy is out of ${drug}. Other pharmacies may have it; I’ve written a short script to check stock and ask for a transfer.`,
        propose: [{ capability: 'call.script', args: { to: 'nearby pharmacies', purpose: 'stock_check', drug } }] };
      default: return { refs, say: `If ${drug} costs too much, there are usually options: a generic or lower-tier alternative your prescriber can choose, a discount-card cash price, or the manufacturer’s assistance program. I’ve written a checklist and a question for your prescriber.`,
        propose: [{ capability: 'draft.checklist', args: { topic: 'drug_cost', drug } }, { capability: 'send.letter', args: { template: 'cost_question', to: 'your prescriber’s office', drug } }] };
    }
  },
};

/** No decision model: an over-the-counter mention always gets its label read back. */
export const otcCheck: SituationDef = {
  kind: 'otc',
  title: ({ parse }) => `Checking ${parse?.otc[0] ?? 'an over-the-counter medicine'}`,
  match: p => (p.otc.length && /\b(can i|should i|is it (ok|okay|safe)|safe to|took|taking|take)\b/i.test(p.text) ? 0.9 : 0),
  subject: (p, _d, hint) => `otc:${p?.otc[0] ?? hint}`,
  act(_t, ctx) {
    const product = ctx.sit.subject.replace(/^otc:/, '');
    const meds = ctx.ledger.members('me', 'med.active');
    const conditions = ctx.ledger.members('me', 'condition');
    const context = [...meds, ...conditions, ctx.plan.id.startsWith('hf') ? 'heart failure' : ''].join(' ');
    const hit = OTC_LABEL_WARNINGS.find(w => w.otc.test(product) && w.when.test(context));
    const otcFact = ctx.ledger.assert({ attr: 'med.otc', value: product, source: { kind: 'patient' }, situationId: ctx.sit.id }, ctx.now);
    if (!hit) {
      return { refs: [otcFact.id], resolve: true,
        say: `I’ve added ${product} to your medicine list. A pharmacist can check it against everything you take, for free.` };
    }
    return {
      refs: [otcFact.id], resolve: true,
      say: `${hit.labelSays} I can’t tell you whether it’s safe for you, but your pharmacist can, usually in a minute. I’ve written the question to ask.`,
      propose: [{ capability: 'draft.pharmacist_question', args: { product, question: hit.ask, meds } }],
    };
  },
};
