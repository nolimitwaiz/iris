/**
 * Core invariants. Silent, in-memory, fixed clock, no network.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { Store } from '../src/core/store.ts';
import { Ledger } from '../src/core/ledger.ts';
import { Actions } from '../src/core/actions.ts';
import { checkClaims } from '../src/core/claims.ts';
import { sha256 } from '../src/core/hash.ts';
import { decide, validateModel } from '../src/kernel/kernel.ts';
import type { Model } from '../src/kernel/kernel.ts';
import { SITUATIONS } from '../src/situations/index.ts';
import { CAPABILITIES } from '../src/capabilities/index.ts';

const T = '2026-10-02T09:00:00.000Z';
const at = (h: number) => new Date(Date.parse(T) + h * 3600_000).toISOString();

test('sha256 matches the standard test vector', () => {
  assert.equal(sha256('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.equal(sha256(''), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
});

test('kernel: plans two steps ahead for complementary evidence (greedy would defer)', () => {
  // y and k are fair bits; recall reveals k, inspect reveals y XOR k; each costs 0.05; deferring costs 0.30.
  const H = ['y0k0', 'y0k1', 'y1k0', 'y1k1'];
  const det = (f: (h: string) => string) => Object.fromEntries(H.map(h => [h, { a: f(h) === 'a' ? 1 : 0, b: f(h) === 'b' ? 1 : 0 }]));
  const m: Model = {
    hypotheses: H,
    prior: { y0k0: 0.25, y0k1: 0.25, y1k0: 0.25, y1k1: 0.25 },
    evidence: [
      { id: 'recall', via: 'ask', prompt: '', answer: { kind: 'yesno' }, cost: 0.05, outcomes: ['a', 'b'], likelihood: det(h => (h[3] === '0' ? 'a' : 'b')) },
      { id: 'inspect', via: 'ask', prompt: '', answer: { kind: 'yesno' }, cost: 0.05, outcomes: ['a', 'b'], likelihood: det(h => (h[1] === h[3] ? 'a' : 'b')) },
    ],
    terminals: [
      { id: 'say0', kind: 'act', label: '', loss: { y0k0: 0, y0k1: 0, y1k0: 1, y1k1: 1 } },
      { id: 'say1', kind: 'act', label: '', loss: { y0k0: 1, y0k1: 1, y1k0: 0, y1k1: 0 } },
      { id: 'defer', kind: 'wait', label: '', loss: { y0k0: 0.3, y0k1: 0.3, y1k0: 0.3, y1k1: 0.3 } },
    ],
  };
  assert.deepEqual(validateModel(m), []);
  const d = decide(m, m.prior, m.evidence);
  assert.equal(d.kind, 'ask');
  assert.ok(Math.abs(d.expectedLoss - 0.1) < 1e-9, `expected 0.10, got ${d.expectedLoss}`);
  assert.equal(d.certified, true);
});

test('every authored situation model is a valid probability model', () => {
  for (const s of SITUATIONS) if (s.model) assert.deepEqual(validateModel(s.model), [], s.kind);
});

test('ledger: newer state supersedes, series dedupe, stated change kept, no invented baseline', () => {
  const store = new Store();
  const l = new Ledger(store);
  l.assert({ attr: 'coverage.plan_type', value: 'HMO', source: { kind: 'patient' } }, at(0));
  l.assert({ attr: 'coverage.plan_type', value: 'PPO', source: { kind: 'patient' }, observedAt: at(1) }, at(1));
  assert.equal(l.current('me', 'coverage.plan_type')?.value, 'PPO');
  assert.equal(store.all('facts').filter(f => f.retiredBy).length, 1);

  l.assert({ attr: 'weight', value: 184, source: { kind: 'patient' }, observedAt: at(0) }, at(0));
  l.assert({ attr: 'weight', value: 184.2, source: { kind: 'device' }, observedAt: at(0.5) }, at(0.5));
  assert.equal(l.live('me', 'weight').length, 1, 'same reading from two sources counted once');
  assert.equal(l.delta('me', 'weight', 24, at(1)), undefined, 'no yesterday reading → no delta, never a guess');

  l.assert({ attr: 'weight', value: 187.4, source: { kind: 'device' }, observedAt: at(24) }, at(24));
  assert.equal(l.delta('me', 'weight', 24, at(24))?.value, 3.2);
});

test('ledger: two sources disagreeing about the same moment opens a contradiction', () => {
  const l = new Ledger(new Store());
  l.assert({ attr: 'bill.patient_owes', subject: 'bill:1', value: 340, source: { kind: 'document' } }, at(0));
  l.assert({ attr: 'bill.patient_owes', subject: 'bill:1', value: 1340, source: { kind: 'patient' } }, at(0.1));
  assert.equal(l.contradictions().length, 1);
});

test('actions: drafts are done with a hash; external waits, blocks without a connector, and only a person or connector closes it', async () => {
  const store = new Store();
  const acts = new Actions(store, new Ledger(store));
  acts.register(...CAPABILITIES);
  const draft = acts.propose('draft.checklist', { topic: 'drug_cost', drug: 'entresto' }, T);
  assert.equal(draft.status, 'done');
  assert.equal(draft.receipt?.kind, 'artifact_hash');

  const ext = acts.propose('send.letter', { template: 'records_request', to: 'records' }, T, 's1');
  assert.equal(ext.status, 'awaiting_approval');
  assert.ok(ext.artifactId, 'the letter exists before approval');
  const blocked = await acts.approve(ext.id, T);
  assert.equal(blocked.status, 'blocked');
  assert.throws(() => acts.complete(ext.id, { kind: 'artifact_hash', ref: 'x', at: T }, T), /cannot complete/);
  const done = acts.confirmByPerson(ext.id, 'mailed it', T);
  assert.equal(done.status, 'done');
  assert.equal(done.receipt?.kind, 'user_confirmed');
});

test('claims: an unreceipted completion claim or an unsupported number is caught', () => {
  const issues = checkClaims('I’ve alerted your care team. Your weight is 191 lb.', [], []);
  assert.equal(issues.filter(i => i.kind === 'unreceipted_action').length, 1);
  assert.equal(issues.filter(i => i.kind === 'unsupported_number').length, 1);
  assert.equal(checkClaims('I haven’t sent anything yet.', [], []).length, 0);
  assert.equal(checkClaims('Call 911 now.', [], []).length, 0);
});
