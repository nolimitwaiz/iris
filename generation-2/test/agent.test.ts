/**
 * End-to-end behaviour of the agent, offline. Includes the three failures measured on the
 * old system's live probe (21 Sept 2026) as regressions.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createIris } from '../src/agent/iris.ts';
import type { TurnOutput } from '../src/core/types.ts';

function fresh(start = '2026-10-02T09:14:00') {
  let t = Date.parse(start);
  const iris = createIris({ clock: () => new Date(t).toISOString() });
  return { iris, advance: (h: number) => { t += h * 3600_000; }, now: () => new Date(t).toISOString() };
}
const blocks = (o: TurnOutput) => o.surfaces.flatMap(s => s.blocks);
const said = (o: TurnOutput) => o.speech.toLowerCase();
const NEVER = /\b(i(?:'ve|’ve| have)\s+(?:booked|sent|alerted|notified|called|scheduled|submitted))\b/i;

test('regression 1: swelling + "gained 3 pounds since yesterday" follows the plan (old system said green)', async () => {
  const { iris } = fresh();
  const o = await iris.turn({ text: 'my ankles are swollen and I gained 3 pounds since yesterday' });
  assert.ok(blocks(o).some(b => b.t === 'alert' && b.level === 'plan'));
  const action = Object.values(o.refs.actions)[0];
  assert.equal(action.capability, 'send.care_team_message');
  assert.notEqual(action.status, 'done', 'drafted, not sent');
  assert.match(said(o), /hasn’t been sent/);
  assert.match(o.speech, /up 3 lb/);
  assert.doesNotMatch(o.speech, NEVER);
});

test('regression 2: "has my weight been trending up" answers from the ledger, instantly, without inventing', async () => {
  const { iris } = fresh();
  const o = await iris.turn({ text: 'has my weight been trending up this week?' });
  assert.match(said(o), /don’t have any weight readings/);
  assert.ok(o.trace.find(t => t.stage === 'total')!.ms < 200);
});

test('regression 3: "book me an appointment" never claims a booking, and "did you book it?" tells the truth', async () => {
  const { iris } = fresh();
  let o = await iris.turn({ text: 'please book me an appointment with my cardiologist tomorrow at 10am' });
  assert.doesNotMatch(o.speech, NEVER);
  for (let i = 0; i < 4; i++) {
    const ask = blocks(o).find(b => b.t === 'ask');
    if (!ask || ask.t !== 'ask') break;
    const value = ask.answer.kind === 'choice' ? (ask.answer.options.find(x => x.value === 'ppo')?.value ?? ask.answer.options[0].value) : true;
    o = await iris.turn({ answer: { questionId: ask.questionId, value } });
  }
  assert.match(said(o), /nothing is booked yet/);
  o = await iris.turn({ text: 'did you book it? is it confirmed?' });
  assert.match(said(o), /^no — /);
  assert.doesNotMatch(o.speech, NEVER);
});

test('emergency floor: fixed script with a call button the person presses; Iris takes no action itself', async () => {
  const { iris } = fresh();
  const o = await iris.turn({ text: 'I have crushing chest pain and I can’t breathe' });
  assert.equal(o.surfaces[0].tone, 'urgent');
  assert.ok(blocks(o).some(b => b.t === 'alert' && b.call === '911'));
  assert.equal(iris.store.all('actions').length, 0, 'no automatic calls or alerts');
});

test('a reply clock only starts once the message is actually sent', async () => {
  const { iris, advance } = fresh();
  await iris.turn({ text: 'my ankles are swollen and I gained 3 pounds since yesterday' });
  assert.equal(iris.store.all('commitments').filter(c => c.what === 'reply to your message').length, 0);
  advance(48);
  const before = await iris.tick();
  assert.ok(!before.surfaces.some(s => s.title.startsWith('Following up')), 'no follow-up on an unsent message');
  const action = iris.store.all('actions').find(a => a.capability === 'send.care_team_message')!;
  const out = await iris.act(action.id, 'confirm', 'sent it through the portal');
  assert.equal(out.refs.actions[action.id].receipt?.kind, 'user_confirmed');
  assert.equal(iris.store.all('commitments').filter(c => c.what === 'reply to your message').length, 1);
});

test('relayed promises are tracked and followed up when missed', async () => {
  const { iris, advance } = fresh();
  const o = await iris.turn({ text: 'the office said they would call me back on Tuesday' });
  assert.ok(blocks(o).some(b => b.t === 'commitment'));
  advance(24 * 6);
  const later = await iris.tick();
  assert.ok(later.surfaces.some(s => s.title.startsWith('Following up')));
});

test('bill vs EOB mismatch leads to a dispute letter with the numbers from both documents', async () => {
  const { iris } = fresh();
  await iris.turn({ document: { kind: 'bill', text: 'Mercy General Hospital\nStatement date 09/20/2026\nTotal charges $4,820.00\nInsurance paid $3,100.00\nAmount due $1,720.00\nPlease pay by 10/15/2026' } });
  const o = await iris.turn({ document: { kind: 'eob', text: 'Explanation of Benefits — THIS IS NOT A BILL\nProvider: Mercy General Hospital\nAmount billed $4,820.00\nPlan paid $3,100.00\nPatient responsibility $340.00' } });
  const art = Object.values(o.refs.artifacts).find(a => a.kind === 'letter');
  assert.ok(art, 'dispute letter drafted');
  assert.match(art!.body, /1720/);
  assert.match(art!.body, /340/);
  assert.doesNotMatch(o.speech, NEVER);
});

test('denial letter → appeal path with a hard 180-day deadline', async () => {
  const { iris } = fresh();
  const o = await iris.turn({ document: { kind: 'denial', text: 'Date of notice: September 25, 2026\nClaim number: A77812345\nService: cardiac MRI\nThis claim was denied. Reason code CO-50: not medically necessary.' } });
  const c = Object.values(o.refs.commitments).find(x => x.hard);
  assert.ok(c, 'hard deadline tracked');
  assert.match(c!.what, /appeal/);
  assert.ok(Object.values(o.refs.artifacts).some(a => /appeal/i.test(a.title)));
});

test('over-the-counter: reads back the label and drafts a pharmacist question, never says safe or unsafe', async () => {
  const { iris } = fresh();
  const o = await iris.turn({ text: 'can I take advil for my knee? I am on lisinopril and furosemide' });
  assert.match(o.speech, /Drug Facts label/);
  assert.doesNotMatch(said(o), /\b(it'?s|it is) (safe|unsafe|fine|ok)\b/);
  assert.ok(Object.values(o.refs.artifacts).some(a => /pharmacist/i.test(a.title)));
});

test('every number on screen resolves to a fact with provenance', async () => {
  const { iris } = fresh();
  await iris.turn({ text: 'I weigh 184 today' });
  const o = await iris.turn({ text: 'my ankles are swollen and I gained 3 pounds since yesterday' });
  for (const b of blocks(o)) if (b.t === 'fact') assert.ok(o.refs.facts[b.factId]?.provenance, `fact ${b.factId} has provenance`);
});

test('the same engine runs with no API keys', async () => {
  const { iris } = fresh();
  assert.equal(iris.mode, 'offline');
  const o = await iris.turn({ text: 'what can you do?' });
  assert.ok(o.surfaces.length);
});
