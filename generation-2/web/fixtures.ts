/**
 * Development fixture: one realistic TurnOutput that exercises every Block type.
 * Used when no engine or server is reachable (shown with a visible "demo data" label)
 * and as the reference for the renderer. All people, places and numbers are fictional.
 */
import type { Refs, Surface, SpokenLine, TurnOutput, Fact } from '../src/core/types.ts';

const NOW = Date.now();
const H = 3600_000;
const at = (hours: number): string => new Date(NOW + hours * H).toISOString();

type RefFact = Fact & { provenance: string; label: string };

function fact(
  id: string, subject: string, attr: string, value: Fact['value'], unit: string | undefined,
  hoursAgo: number, source: Fact['source'], provenance: string, label: string, situationId: string,
  confidence = 1,
): RefFact {
  return {
    id, subject, attr, value, unit, observedAt: at(-hoursAgo), recordedAt: at(-hoursAgo),
    source, confidence, situationId, provenance, label,
  };
}

const scale = { kind: 'device', label: 'your scale' } as const;
const you = { kind: 'patient', label: 'you' } as const;
const plan = { kind: 'clinician', label: 'your care plan from Dr. Patel' } as const;
const bill = { kind: 'document', ref: 'doc-bill', label: 'Bill from St. Mary’s' } as const;
const eob = { kind: 'document', ref: 'doc-eob', label: 'Aetna EOB' } as const;
const label = { kind: 'document', ref: 'doc-label', label: 'your pill bottle label' } as const;

const weights: Array<[number, number]> = [
  [150, 183.9], [126, 184.2], [102, 184.0], [78, 184.4], [54, 184.1], [30, 184.4], [2, 187.4],
];

const facts: Record<string, RefFact> = {};
weights.forEach(([h, v], i) => {
  const id = `f-w${i + 1}`;
  const last = i === weights.length - 1;
  facts[id] = fact(id, 'me', 'weight', v, 'lb', h, scale,
    last ? 'your scale · today 7:02 am' : i === weights.length - 2 ? 'your scale · yesterday' : 'your scale',
    last ? 'Weight this morning' : 'Weight', 's-hf');
});
Object.assign(facts, {
  'f-ankles': fact('f-ankles', 'me', 'symptom.ankle_swelling', true, undefined, 0.2, you, 'you said · 10 min ago', 'Ankle swelling', 's-hf'),
  'f-thresh': fact('f-thresh', 'me', 'careplan.weight_gain_call', 2, 'lb in a day', 720, plan, 'care plan · Dr. Patel', 'Call threshold', 's-hf'),
  'f-bill-dos': fact('f-bill-dos', 'bill:er-sept', 'bill.date_of_service', '2026-09-12', undefined, 48, bill, 'your bill · 2 days ago', 'Date of service', 's-bill'),
  'f-eob-dos': fact('f-eob-dos', 'bill:er-sept', 'eob.date_of_service', '2026-09-12', undefined, 26, eob, 'your EOB · yesterday', 'Date of service', 's-bill'),
  'f-bill-code': fact('f-bill-code', 'bill:er-sept', 'bill.visit_code', '99285 (level 5)', undefined, 48, bill, 'your bill · 2 days ago', 'Visit level', 's-bill', 0.93),
  'f-eob-code': fact('f-eob-code', 'bill:er-sept', 'eob.visit_code', '99284 (level 4)', undefined, 26, eob, 'your EOB · yesterday', 'Visit level', 's-bill'),
  'f-bill-owe': fact('f-bill-owe', 'bill:er-sept', 'bill.patient_owes', 1240, 'USD', 48, bill, 'your bill · 2 days ago', 'Bill says you owe', 's-bill'),
  'f-eob-owe': fact('f-eob-owe', 'bill:er-sept', 'eob.patient_responsibility', 310, 'USD', 26, eob, 'your EOB · yesterday', 'EOB says you owe', 's-bill'),
  'f-eob-paid': fact('f-eob-paid', 'bill:er-sept', 'eob.plan_paid', 1688.5, 'USD', 26, eob, 'your EOB · yesterday', 'Plan paid', 's-bill'),
  'f-pills': fact('f-pills', 'med:furosemide', 'med.remaining', 6, 'tablets', 1, label, 'you counted · 1 h ago', 'Tablets left', 's-refill'),
  'f-refills': fact('f-refills', 'med:furosemide', 'med.refills_left', 0, undefined, 1, label, 'pill bottle label · 1 h ago', 'Refills left on the label', 's-refill', 0.88),
});

const letterBody = `To: St. Mary's Hospital, Patient Billing
Re: Emergency visit on September 12, 2026 — account ending 4417

I received a bill for this visit that does not match the Explanation of Benefits from my plan.

1. The bill lists visit level 99285 (level 5). My EOB lists 99284 (level 4).
2. The bill says I owe $1,240.00. My EOB says my responsibility is $310.00.

Please hold this account while you review it, correct the bill to match the processed claim, and send me an itemized statement. Please do not send this account to collections during the review.

Thank you,
[Your name]
[Phone]`;

const refs: Refs = {
  facts,
  actions: {
    'a-msg': {
      id: 'a-msg', capability: 'message_care_team', title: 'Message Dr. Patel’s office about your weight',
      effect: 'external', args: {}, status: 'awaiting_approval', createdAt: at(-0.1), updatedAt: at(-0.1),
      situationId: 's-hf', artifactId: 'd-msg', words: 'ready — needs your OK to send',
    },
    'a-letter': {
      id: 'a-letter', capability: 'draft_billing_dispute', title: 'Billing dispute letter to St. Mary’s',
      effect: 'draft', args: {}, status: 'done', createdAt: at(-0.5), updatedAt: at(-0.5), situationId: 's-bill',
      artifactId: 'd-letter', words: 'drafted — not sent',
      receipt: { kind: 'artifact_hash', ref: '9c41e07d2b8a', at: at(-0.5), detail: 'draft only; nothing was sent' },
    },
    'a-refill': {
      id: 'a-refill', capability: 'request_refill', title: 'Ask Dr. Patel’s office for a furosemide refill',
      effect: 'external', args: {}, status: 'blocked', createdAt: at(-1), updatedAt: at(-0.9), situationId: 's-refill',
      words: 'ready for you to send — I can’t send it from here',
      reason: 'Not sent: no connector configured on this device. The text is ready for you to send; tell me when you have.',
    },
    'a-reminder': {
      id: 'a-reminder', capability: 'set_reminder', title: 'Reminder to weigh in tomorrow at 7 am',
      effect: 'local', args: {}, status: 'done', createdAt: at(-0.1), updatedAt: at(-0.1), situationId: 's-hf',
      words: 'done on this device', receipt: { kind: 'local_effect', ref: 'reminder:weigh-in', at: at(-0.1) },
    },
  },
  artifacts: {
    'd-letter': {
      id: 'd-letter', kind: 'letter', title: 'Billing dispute — St. Mary’s, Sept 12 visit', body: letterBody,
      hash: '9c41e07d2b8a5f13c0e4d6a1b7f29e38', createdAt: at(-0.5), factRefs: ['f-bill-code', 'f-eob-code', 'f-bill-owe', 'f-eob-owe'],
    },
  },
  commitments: {
    'c-iris': {
      id: 'c-iris', owner: 'iris', what: 'Check in about your weight and swelling', due: at(20), createdAt: at(-0.1),
      status: 'open', source: { kind: 'agent' }, situationId: 's-hf', dueWords: 'tomorrow morning',
    },
    'c-office': {
      id: 'c-office', owner: 'Dr. Patel’s office', what: 'Call you back about the refill', due: at(6), createdAt: at(-0.9),
      status: 'open', source: { kind: 'institution', label: 'you said they promised' }, situationId: 's-refill', dueWords: 'by 5 pm today',
    },
    'c-hospital': {
      id: 'c-hospital', owner: 'St. Mary’s billing', what: 'Send an itemized bill', due: at(240), createdAt: at(-0.5),
      status: 'open', source: { kind: 'institution' }, situationId: 's-bill', dueWords: 'within 10 days of your request',
    },
    'c-me-call': {
      id: 'c-me-call', owner: 'me', what: 'Call St. Mary’s billing and ask them to hold the account', due: at(48), createdAt: at(-0.5),
      status: 'open', source: { kind: 'agent' }, situationId: 's-bill', dueWords: 'by Friday',
    },
    'c-me-appeal': {
      id: 'c-me-appeal', owner: 'me', what: 'Appeal the visit-level downgrade with Aetna if the hospital disagrees',
      due: at(180 * 24 - 26), createdAt: at(-0.5), status: 'open', source: { kind: 'knowledge', label: 'plan appeal rules' },
      situationId: 's-bill', hard: true, dueWords: 'by March 31, 2027',
    },
  },
  situations: {
    's-hf': {
      id: 's-hf', kind: 'hf_weight_gain', title: 'Weight up with ankle swelling', subject: 'me', openedAt: at(-0.2),
      status: 'open', observed: {}, asked: [],
      hypotheses: [
        { id: 'fluid', label: 'Fluid building up', p: 0.62 },
        { id: 'salt', label: 'A salty meal, passing', p: 0.23 },
        { id: 'scale', label: 'Scale or clothing difference', p: 0.15 },
      ],
    },
    's-bill': {
      id: 's-bill', kind: 'bill_vs_eob', title: 'ER bill from St. Mary’s', subject: 'bill:er-sept', openedAt: at(-48),
      status: 'open', observed: {}, asked: [], hypotheses: [],
    },
    's-refill': {
      id: 's-refill', kind: 'refill', title: 'Furosemide refill', subject: 'med:furosemide', openedAt: at(-1),
      status: 'open', observed: {}, asked: [], hypotheses: [],
    },
  },
  trends: {
    'me|weight|7': weights.map(([h, v], i) => ({ at: at(-h), value: v, factId: `f-w${i + 1}` })),
  },
};

const surfaces: Surface[] = [
  {
    id: 'sf-hf', situationId: 's-hf', title: 'Your weight jumped overnight', tone: 'attention', createdAt: at(-0.1),
    blocks: [
      { t: 'say', text: 'Your weight is up more than your care plan allows in a day, and you told me your ankles are swollen. That together usually means fluid.', refs: ['f-w7', 'f-w6', 'f-thresh'] },
      { t: 'fact', factId: 'f-w7' },
      { t: 'trend', subject: 'me', attr: 'weight', days: 7, label: 'Weight, last 7 days' },
      { t: 'belief', situationId: 's-hf' },
      { t: 'ask', questionId: 'q-breath', situationId: 's-hf', prompt: 'Are you more short of breath than usual, or needing extra pillows to sleep?', answer: { kind: 'yesno' }, why: 'This decides whether the message to your care team should go today or can wait for tomorrow’s weigh-in.' },
      { t: 'action', actionId: 'a-msg' },
      { t: 'action', actionId: 'a-reminder' },
      { t: 'commitment', commitmentId: 'c-iris' },
      { t: 'alert', level: 'plan', text: 'Your care plan: chest pain, fainting, or trouble breathing at rest means call 911 now.', call: '911' },
    ],
  },
  {
    id: 'sf-bill', situationId: 's-bill', title: 'The ER bill doesn’t match your EOB', tone: 'attention', createdAt: at(-0.5),
    blocks: [
      { t: 'say', text: 'The hospital billed a higher visit level than your insurer processed, so the amount they ask for is higher than what your EOB says you owe.', refs: ['f-bill-owe', 'f-eob-owe'] },
      { t: 'alert', level: 'deadline', text: 'Hold off on paying this bill until it matches your EOB.' },
      { t: 'compare', title: 'Bill vs. EOB', rows: [
        { label: 'Date of service', left: 'f-bill-dos', right: 'f-eob-dos', match: true },
        { label: 'Visit level', left: 'f-bill-code', right: 'f-eob-code', match: false },
        { label: 'You owe', left: 'f-bill-owe', right: 'f-eob-owe', match: false },
        { label: 'Plan paid', right: 'f-eob-paid', match: null },
      ] },
      { t: 'artifact', artifactId: 'd-letter' },
      { t: 'action', actionId: 'a-letter' },
      { t: 'commitment', commitmentId: 'c-me-call' },
      { t: 'commitment', commitmentId: 'c-me-appeal' },
      { t: 'ask', questionId: 'q-paid', situationId: 's-bill', prompt: 'Have you already paid anything toward this visit? If so, how much?', answer: { kind: 'money' }, why: 'A payment changes what the corrected bill should say.' },
      { t: 'timeline', situationId: 's-bill' },
    ],
  },
  {
    id: 'sf-refill', situationId: 's-refill', title: 'Furosemide is running low', tone: 'calm', createdAt: at(-0.9),
    blocks: [
      { t: 'say', text: 'You have about a week of furosemide left and no refills on the label.', refs: ['f-pills', 'f-refills'] },
      { t: 'fact', factId: 'f-pills' },
      { t: 'fact', factId: 'f-refills', label: 'Refills left' },
      { t: 'action', actionId: 'a-refill' },
      { t: 'commitment', commitmentId: 'c-office' },
      { t: 'ask', questionId: 'q-pharmacy', situationId: 's-refill', prompt: 'Which pharmacy should the refill go to?', answer: { kind: 'choice', options: [
        { value: 'cvs-main', label: 'CVS on Main St' }, { value: 'walgreens-5th', label: 'Walgreens on 5th' }, { value: 'mail', label: 'Mail order' },
      ] } },
      { t: 'choices', options: [
        { label: 'What does furosemide do?', say: 'What does furosemide do?' },
        { label: 'Remind me tonight', say: 'Remind me tonight to call about the refill' },
        { label: 'Show my medicines', say: 'Show my medicines' },
      ] },
    ],
  },
  {
    id: 'sf-card', title: 'Add your insurance card', tone: 'calm', createdAt: at(-2),
    blocks: [
      { t: 'ask', questionId: 'q-card', situationId: 's-refill', prompt: 'Paste the text from your insurance card so I can check which pharmacies are in network.', answer: { kind: 'document', docKind: 'insurance_card' }, why: 'Nothing leaves this device; I only read the plan and pharmacy fields.' },
    ],
  },
];

const spoken: SpokenLine[] = [
  { surfaceId: 'sf-hf', block: 0, text: 'Your weight is up more than your care plan allows in a day, and you said your ankles are swollen. That together usually means fluid.' },
  { surfaceId: 'sf-hf', block: 4, text: 'Are you more short of breath than usual, or needing extra pillows to sleep?' },
  { surfaceId: 'sf-hf', block: 5, text: 'I have a message to Dr. Patel’s office ready. It needs your OK to send.' },
  { surfaceId: 'sf-bill', block: 0, text: 'Separately, the ER bill doesn’t match your EOB. Hold off on paying it.' },
  { surfaceId: 'sf-bill', block: 4, text: 'I drafted a letter to the hospital. It has not been sent.' },
];

export const demoOutput: TurnOutput = {
  surfaces,
  speech: spoken.map(s => s.text).join(' '),
  spoken,
  refs,
  mode: 'offline',
  trace: [{ stage: 'fixture', ms: 0, detail: 'web/fixtures.ts' }],
};

/** Sample documents for the paste panel and for `ask` blocks of kind `document`. Fictional. */
export const sampleDocuments: Record<string, string> = {
  bill: `ST. MARY'S HOSPITAL — PATIENT STATEMENT (SAMPLE)
Account: ****4417        Statement date: 09/28/2026
Date of service: 09/12/2026   Emergency department
CPT 99285  ED visit, high severity ........ $2,450.00
Labs (BMP, BNP, troponin) .................. $  618.50
Chest X-ray, 2 views ....................... $  260.00
Total charges .............................. $3,328.50
Insurance payments/adjustments ............. -$2,088.50
AMOUNT YOU OWE ............................. $1,240.00
Due by 10/28/2026`,
  eob: `AETNA — EXPLANATION OF BENEFITS (SAMPLE) — THIS IS NOT A BILL
Member: J. Sample    Claim #: 26-0912-55810
Provider: St. Mary's Hospital   Service date: 09/12/2026
Service           Billed     Allowed    Plan paid   You owe
ED visit 99284    $2,450.00  $1,140.00  $  830.00   $310.00
Labs              $  618.50  $  402.00  $  402.00   $  0.00
Radiology         $  260.00  $  456.50  $  456.50   $  0.00
Totals            $3,328.50  $1,998.50  $1,688.50   $310.00
Remark: Visit level adjusted to 99284 based on documentation.`,
  denial: `AETNA — NOTICE OF ADVERSE BENEFIT DETERMINATION (SAMPLE)
Date: 09/30/2026   Member: J. Sample   Claim #: 26-0912-55810
We denied coverage for: Cardiac MRI (CPT 75561) requested by Dr. A. Patel.
Reason: Not medically necessary under clinical policy 0187. CARC 50.
You may file an internal appeal within 180 days of receiving this notice.
Send appeals to: Aetna Appeals, PO Box 0000, Sample City, ST 00000.`,
  rx_label: `CVS PHARMACY #0000 (SAMPLE)
FUROSEMIDE 40 MG TABLET
TAKE 1 TABLET BY MOUTH EVERY MORNING
QTY: 30   REFILLS: 0   Rx# 000-0000
Dr. A. Patel    Filled: 09/03/2026   Discard after: 09/03/2027`,
  insurance_card: `AETNA OPEN ACCESS — MEMBER CARD (SAMPLE)
Member: J. Sample   ID: W000000000 (sample)
Group: 000000   Plan: Choice POS II
RxBIN: 610502   RxPCN: ADV   RxGRP: RX0000
PCP copay $25   Specialist $50   ER $300 (waived if admitted)
Pharmacy network: CVS Caremark`,
};

/** Map loosely named document kinds onto sample keys. */
export function sampleFor(kind: string): string | undefined {
  const k = kind.toLowerCase().replace(/[^a-z]+/g, '_').replace(/^_|_$/g, '');
  const alias: Record<string, string> = {
    denial_letter: 'denial', letter: 'denial', label: 'rx_label', pill_label: 'rx_label', pill_bottle_label: 'rx_label',
    bottle: 'rx_label', prescription_label: 'rx_label', card: 'insurance_card', insurance: 'insurance_card', statement: 'bill',
  };
  return sampleDocuments[k] ?? sampleDocuments[alias[k] ?? ''];
}
