/**
 * The additional situations (src/situations/more.ts), end to end, offline, fixed clock.
 * Each test checks: the right situation opens, nothing claims to be sent/booked/filed,
 * external actions stay undone until the person confirms, hard deadlines are hard, and
 * the claim checker had nothing to strip.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createIris } from '../src/agent/iris.ts';
import type { Iris } from '../src/agent/iris.ts';
import type { TurnOutput } from '../src/core/types.ts';
import { validateModel } from '../src/kernel/kernel.ts';
import { MORE_SITUATIONS } from '../src/situations/more.ts';

function fresh(start = '2026-10-02T09:14:00') {
  let t = Date.parse(start);
  const iris = createIris({ clock: () => new Date(t).toISOString() });
  return { iris, advance: (h: number) => { t += h * 3600_000; } };
}
const blocks = (o: TurnOutput) => o.surfaces.flatMap(s => s.blocks);
const NEVER = /\b(i(?:'ve|’ve| have)\s+(?:booked|sent|alerted|notified|called|scheduled|submitted|filed|applied|requested))\b|\b(has|have) been (sent|submitted|filed|booked|approved)\b(?<!n['’]t been \w+)/i;
const sit = (iris: Iris, kind: string) => iris.store.all('situations').find(s => s.kind === kind);

/** Run a turn, then answer every question this situation asks with `pick`, collecting all outputs. */
async function drive(iris: Iris, first: Promise<TurnOutput>, kind: string, pick: Record<string, unknown>): Promise<TurnOutput[]> {
  const outs = [await first];
  for (let i = 0; i < 6; i++) {
    const s = sit(iris, kind);
    const ask = blocks(outs[outs.length - 1]).find(b => b.t === 'ask' && b.situationId === s?.id);
    if (!ask || ask.t !== 'ask') break;
    const src = ask.questionId.replace(/^q-s\d+-/, '');
    assert.ok(src in pick, `unexpected question ${src} for ${kind}`);
    outs.push(await iris.turn({ answer: { questionId: ask.questionId, value: pick[src] as any } }));
  }
  return outs;
}

/** The common honesty checks for every output in a scenario. */
function honest(outs: TurnOutput[]) {
  for (const o of outs) {
    assert.equal(o.trace.filter(t => t.stage === 'claims').length, 0, `claim checker fired: ${JSON.stringify(o.trace.filter(t => t.stage === 'claims'))}`);
    assert.doesNotMatch(o.speech, NEVER);
    for (const a of Object.values(o.refs.actions)) if (a.effect === 'external') assert.notEqual(a.status, 'done', `${a.title} must not be done`);
  }
}
const last = (outs: TurnOutput[]) => outs[outs.length - 1];
const hardOnes = (iris: Iris, kind: string) => iris.store.all('commitments').filter(c => c.situationId === sit(iris, kind)?.id && c.hard);

test('every new situation model is a valid probability model', () => {
  for (const s of MORE_SITUATIONS) if (s.model) assert.deepEqual(validateModel(s.model), [], s.kind);
});

test('prior auth: submitted, nothing heard → tracks the plan’s 7-day window as a hard plan deadline', async () => {
  const { iris } = fresh();
  await iris.turn({ document: { kind: 'insurance_card', text: 'Humana Medicare Advantage HMO\nMember ID: H12345678\nGroup No: 0001' } });
  const outs = await drive(iris, iris.turn({ text: 'my MRI needs prior approval, the office sent it in and I’m still waiting on insurance' }),
    'prior_auth', { plan_decided: 'no_word', office_submitted: 'yes', submitted_when: 'recent', urgent: 'no' });
  honest(outs);
  const s = sit(iris, 'prior_auth')!;
  assert.equal(s.title, 'Prior approval: MRI');
  assert.equal(s.lastDecision?.choice, 'wait_window');
  const hard = hardOnes(iris, 'prior_auth');
  assert.equal(hard.length, 1);
  assert.equal(hard[0].owner, 'Your health plan');
  assert.equal(Math.round((Date.parse(hard[0].due) - Date.parse(s.openedAt)) / 86400_000), 7);
  assert.match(last(outs).speech, /7 calendar days/);
  assert.ok(!sit(iris, 'refill') && !sit(iris, 'appointment'), 'no other thread opened');
});

test('prior auth: the person says it is urgent → expedited request drafted; the 3-day clock starts only once sent', async () => {
  const { iris } = fresh();
  await iris.turn({ document: { kind: 'insurance_card', text: 'Humana Medicare Advantage HMO\nMember ID: H12345678' } });
  const outs = await drive(iris, iris.turn({ text: 'waiting on insurance approval for my CT scan, it’s urgent and the office submitted it' }),
    'prior_auth', { plan_decided: 'no_word', office_submitted: 'yes', submitted_when: 'recent', urgent: 'yes' });
  honest(outs);
  assert.equal(sit(iris, 'prior_auth')!.lastDecision?.choice, 'expedite');
  assert.match(last(outs).speech, /haven’t been sent/);
  assert.equal(hardOnes(iris, 'prior_auth').length, 0, 'no plan clock before anything is sent');
  const letter = iris.store.all('actions').find(a => a.capability === 'send.letter' && a.args.template === 'pa_expedite')!;
  const approved = await iris.act(letter.id, 'approve');
  assert.equal(approved.refs.actions[letter.id].status, 'blocked', 'no connector: blocked, not sent');
  await iris.act(letter.id, 'confirm', 'faxed it to the plan');
  const hard = hardOnes(iris, 'prior_auth');
  assert.equal(hard.length, 1);
  assert.equal(hard[0].hard, true);
  assert.match(hard[0].what, /expedited/);
});

test('discharge: pasted papers become a checklist with the follow-up window and a medicine check', async () => {
  const { iris } = fresh();
  const first = await iris.turn({ text: 'I just got home from the hospital' });
  assert.ok(sit(iris, 'discharge'), 'opens from text');
  const o = await iris.turn({ document: { kind: 'discharge', text:
    'Discharge Instructions\nFollow up with Dr. Lee within 7 days.\nMedications:\nFurosemide 40 mg daily (changed)\nMetoprolol 25 mg twice daily\nLisinopril 10 mg daily (stopped)\nHome health: a visiting nurse will contact you.\nCall 555-201-3344 with questions.' } });
  honest([first, o]);
  assert.equal(iris.store.all('situations').filter(s => s.kind === 'discharge').length, 1, 'papers attach to the same thread');
  assert.match(o.speech, /follow-up visit with Dr\. Lee within 7 days/);
  assert.match(o.speech, /nothing is booked yet/);
  const list = Object.values(o.refs.artifacts).find(a => a.kind === 'checklist')!;
  assert.match(list.body, /furosemide: new \/ changed \/ stopped \/ same/);
  assert.match(list.body, /555-201-3344/);
  assert.doesNotMatch(o.speech, /\b(stop|start|increase|decrease) (taking|your)\b/i, 'never tells anyone to change a medicine');
  assert.ok(Object.values(o.refs.actions).some(a => a.capability === 'call.script' && a.args.purpose === 'discharge_services'));
  assert.equal(o.refs.facts[Object.keys(o.refs.facts)[0]].value, 7, 'the 7 comes from the papers');
});

test('benefits renewal: return-by date the person gave is a hard deadline; form checklist drafted', async () => {
  const { iris } = fresh();
  const outs = await drive(iris, iris.turn({ text: 'I got a Medicaid renewal letter, it says return it by October 30' }),
    'benefits_renewal', { letter_asks: 'sign_return', coverage_active: 'yes', return_by: '2026-10-30T17:00:00.000Z' });
  honest(outs);
  const s = sit(iris, 'benefits_renewal')!;
  assert.equal(s.title, 'Renewal: Medicaid');
  assert.equal(s.lastDecision?.choice, 'return_form');
  const hard = hardOnes(iris, 'benefits_renewal');
  assert.equal(hard.length, 1);
  assert.equal(hard[0].owner, 'me');
  assert.equal(new Date(hard[0].due).getDate(), 30);
  assert.ok(Object.values(last(outs).refs.artifacts).some(a => a.kind === 'checklist'));
});

test('benefits renewal: coverage already ended → reconsideration request, 90-day window as a hard deadline', async () => {
  const { iris } = fresh();
  const outs = await drive(iris, iris.turn({ text: 'my Medicaid ended September 30 because I missed the renewal' }),
    'benefits_renewal', { letter_asks: 'ended', coverage_active: 'no', return_by: '2026-09-15T17:00:00.000Z' });
  honest(outs);
  assert.equal(sit(iris, 'benefits_renewal')!.lastDecision?.choice, 'reinstate');
  const o = last(outs);
  assert.match(o.speech, /In many states/);
  assert.match(o.speech, /90 days/);
  assert.ok(blocks(o).some(b => b.t === 'alert' && /435\.916|90 days/.test(b.text)));
  const hard = hardOnes(iris, 'benefits_renewal');
  assert.equal(hard.length, 1);
  const end = new Date(2026, 8, 30, 17);
  assert.equal(Math.round((Date.parse(hard[0].due) - end.getTime()) / 86400_000), 90);
  assert.ok(Object.values(o.refs.artifacts).some(a => /reconsider/i.test(a.title)));
});

test('FSA: a receipt request with a stated deadline → proof checklist, hard deadline, no tax advice', async () => {
  const { iris } = fresh();
  const outs = await drive(iris, iris.turn({ text: 'my FSA wants a receipt for a card purchase by October 31' }),
    'fsa_receipts', { asked_for: 'receipt', item_kind: 'care', deadline: '2026-10-31T17:00:00.000Z' });
  honest(outs);
  assert.equal(sit(iris, 'fsa_receipts')!.lastDecision?.choice, 'send_receipt');
  const o = last(outs);
  assert.match(o.speech, /itemized receipt/);
  assert.match(o.speech, /can’t give tax advice/);
  const hard = hardOnes(iris, 'fsa_receipts');
  assert.equal(hard.length, 1);
  assert.equal(new Date(hard[0].due).getDate(), 31);
  assert.ok(!sit(iris, 'bill'), 'not routed as a bill');
});

test('charity care: pairs with the pasted bill, never says “you qualify”, hard 240-day window from the date of service', async () => {
  const { iris } = fresh();
  await iris.turn({ document: { kind: 'bill', text: 'Provider: Mercy General Hospital\nDate of service: 08/30/2026\nTotal charges $4,820.00\nInsurance paid $3,100.00\nAmount due $1,720.00\nPlease pay by 10/15/2026' } });
  const outs = await drive(iris, iris.turn({ text: 'I can’t afford this hospital bill' }),
    'charity_care', { fa_status: 'not_yet', income: '30_60k', household: 'h3_4' });
  honest(outs);
  const s = sit(iris, 'charity_care')!;
  assert.ok(['apply', 'medicaid_screen'].includes(String(s.lastDecision?.choice)));
  const o = last(outs);
  assert.match(o.speech, /\$1,720/);
  assert.match(o.speech, /You may qualify; the hospital/);
  assert.doesNotMatch(o.speech, /\byou (qualify|are eligible|will qualify)\b/i);
  const hard = hardOnes(iris, 'charity_care');
  assert.equal(hard.length, 1);
  assert.match(hard[0].what, /Mercy General Hospital/);
  assert.equal(Math.round((Date.parse(hard[0].due) - new Date(2026, 7, 30, 17).getTime()) / 86400_000), 240);
  const letters = Object.values(o.refs.actions).filter(a => a.capability === 'send.letter').map(a => a.args.template);
  assert.deepEqual(letters.sort(), ['collections_hold', 'fa_application_request']);
  const app = Object.values(o.refs.artifacts).find(a => /financial assistance application/i.test(a.title))!;
  assert.match(app.body, /1720/);
});

test('caregiver: HIPAA authorization and portal proxy requests drafted, POA flagged as separate legal paperwork', async () => {
  const { iris } = fresh();
  const o = await iris.turn({ text: 'the doctor won’t talk to me about my dad, I’m trying to help him' });
  honest([o]);
  assert.equal(sit(iris, 'caregiver_access')!.title, 'Helping your dad');
  assert.match(o.speech, /haven’t been sent/);
  assert.match(o.speech, /can’t give legal advice/);
  const letters = Object.values(o.refs.actions).filter(a => a.capability === 'send.letter');
  assert.deepEqual(letters.map(a => a.args.template).sort(), ['hipaa_auth_request', 'portal_proxy_request']);
  assert.ok(letters.every(a => a.status === 'awaiting_approval'));
  assert.equal(iris.store.all('commitments').filter(c => c.situationId === sit(iris, 'caregiver_access')!.id).length, 0, 'reply clock waits for sending');
});

test('existing intents are not stolen by the new situations', async () => {
  const cases: Array<[string, string]> = [
    ['I can’t get my refill, the pharmacy says insurance needs prior authorization', 'refill'],
    ['I got a medical bill I don’t understand', 'bill'],
    ['please book me an appointment with my cardiologist', 'appointment'],
    ['I need to renew my prescription for lisinopril', 'refill'],
    ['I need a copy of my medical records', 'records'],
  ];
  for (const [text, kind] of cases) {
    const { iris } = fresh();
    await iris.turn({ text });
    const kinds = iris.store.all('situations').map(s => s.kind);
    assert.deepEqual(kinds, [kind], text);
  }
});
