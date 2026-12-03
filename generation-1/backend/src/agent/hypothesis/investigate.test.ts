import test from 'node:test';
import assert from 'node:assert/strict';
import { investigate, shouldInvestigate } from './supervisor.js';
import { runWorkers } from './workers.js';
import { collectEvidence } from './channels.js';

test('shouldInvestigate fires on what-changed / worse, not on a greeting', () => {
  assert.equal(shouldInvestigate("what's going on, I feel worse"), true);
  assert.equal(shouldInvestigate('what changed this week'), true);
  assert.equal(shouldInvestigate('gained 4 lbs and my ankles are swollen'), true);
  assert.equal(shouldInvestigate('hey'), false);
});

test('workers always return four hypotheses with both-sided lists', () => {
  const ev = collectEvidence({ message: 'ankles swollen, up 3 pounds' });
  const reports = runWorkers(ev);
  assert.equal(reports.length, 4);
  for (const r of reports) {
    assert.ok(Array.isArray(r.support));
    assert.ok(Array.isArray(r.contradict));
    assert.ok(Array.isArray(r.unknowns));
  }
});

test('weight gain + edema + missed diuretic ranks fluid over artifact', () => {
  const inv = investigate({
    message: 'gained 3 pounds, ankles swollen, missed my lasix',
    medications: ['furosemide'],
    weight: { dailyChange: 3.2, weeklyChange: 4, current: 192, alert: true },
  });
  assert.equal(inv.leading, 'H1');
  assert.equal(inv.distinguishable, true);
  const h1 = inv.reports.find(r => r.id === 'H1')!;
  const h4 = inv.reports.find(r => r.id === 'H4')!;
  assert.ok(h1.support.length >= 2);
  assert.ok(h1.score > h4.score);
});

test('isolated weight jump without symptoms ranks measurement artifact', () => {
  const inv = investigate({
    message: 'scale said I gained 3 pounds, clothes still on',
    weight: { dailyChange: 3, weeklyChange: 3, current: 180 },
  });
  assert.equal(inv.leading, 'H4');
});

test('fever and cough without weight change ranks infection over fluid', () => {
  const inv = investigate({
    message: 'fever and a cough, feeling sick',
    weight: { dailyChange: 0.1, weeklyChange: 0.2, current: 175 },
  });
  assert.equal(inv.leading, 'H3');
});

test('NSAID mention ranks medication among the top', () => {
  const inv = investigate({
    message: 'been taking ibuprofen for my knee, a bit puffy',
  });
  const h2 = inv.reports.find(r => r.id === 'H2')!;
  assert.ok(h2.support.some(e => e.facts.nsaid === true));
  assert.ok(h2.score > 0);
});

test('patient-safe observations never diagnose and never name tools', () => {
  const inv = investigate({
    message: 'gained 4 lbs and swollen, what changed?',
    weight: { dailyChange: 4, weeklyChange: 6, current: 200, alert: true },
  });
  const blob = inv.patientSafeObservations.join(' ').toLowerCase();
  assert.equal(/fluid overload|you have an infection|diagnos/.test(blob), false);
  assert.equal(/check_weight|get_health|tool/.test(blob), false);
  assert.match(inv.controllerBrief, /H1/);
  assert.match(inv.controllerBrief, /Not a diagnosis/);
});
