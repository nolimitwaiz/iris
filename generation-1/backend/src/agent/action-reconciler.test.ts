import test from 'node:test';
import assert from 'node:assert/strict';
import { claimsProviderNotification } from './action-reconciler.js';

test('detects completed notification claims', () => {
  const claims = [
    "I've passed this information about your weight and the swelling on to your care team.",
    "I've let your care team know.",
    "I've flagged this for your care team to review.",
    "I'm alerting your care team.",
    "I have notified your doctor about this.",
    "I've already shared this with your provider.",
    "I've sent this over to your nurse.",
  ];
  for (const c of claims) {
    assert.equal(claimsProviderNotification(c), true, `should flag: ${c}`);
  }
});

test('does not fire on offers or promises', () => {
  const offers = [
    "I can let your care team know if you'd like.",
    "Do you want me to flag this for your doctor?",
    "I'll pass this along to your care team.",
    "I will notify your provider if it gets worse.",
    "Want me to reach out to your care team?",
    "I'm going to let your care team know if this continues.",
    "Should I contact your doctor?",
  ];
  for (const o of offers) {
    assert.equal(claimsProviderNotification(o), false, `should NOT flag: ${o}`);
  }
});

test('does not fire on unrelated clinical text', () => {
  const benign = [
    "195 — that's up 4. Usually means fluid. Any swelling?",
    "Skip the Advil — works against your heart meds. Tylenol's safer.",
    "I've been thinking about your weight trend.",
    "Your care team set your target at 1500mg of sodium.",
  ];
  for (const b of benign) {
    assert.equal(claimsProviderNotification(b), false, `should NOT flag: ${b}`);
  }
});

test('an offer in one sentence does not mask a claim in another', () => {
  const mixed = "I've flagged this for your care team. I can also set a reminder if you want.";
  assert.equal(claimsProviderNotification(mixed), true);
});

test('handles curly apostrophes', () => {
  assert.equal(claimsProviderNotification('I’ve let your care team know.'), true);
  assert.equal(claimsProviderNotification('I’ll let your care team know.'), false);
});
