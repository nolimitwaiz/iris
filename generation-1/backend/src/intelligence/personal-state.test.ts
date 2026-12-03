import test from 'node:test';
import assert from 'node:assert/strict';
import { compilePersonalState, type DailySignals } from './personal-state.js';

function daily(restingHeartRate: number, weightLbs = 180): DailySignals {
  return { recordedAt: `2026-01-${String(restingHeartRate).padStart(2, '0')}`, restingHeartRate, weightLbs, sleepHours: 7, dailySteps: 4000 };
}

test('marks a stable personal baseline as stable', () => {
  const records = Array.from({ length: 8 }, (_, index) => ({ recordedAt: `2026-01-${String(index + 1).padStart(2, '0')}`, restingHeartRate: 70, weightLbs: 180, sleepHours: 7, dailySteps: 4000 }));
  assert.equal(compilePersonalState(records).state, 'stable');
});

test('asks for a check-in when two signals deviate from baseline', () => {
  const records = Array.from({ length: 7 }, (_, index) => ({ recordedAt: `2026-01-${String(index + 1).padStart(2, '0')}`, restingHeartRate: 70, weightLbs: 180, sleepHours: 7, dailySteps: 4000 }));
  records.push({ recordedAt: '2026-01-08', restingHeartRate: 84, weightLbs: 190, sleepHours: 7, dailySteps: 4000 });
  const state = compilePersonalState(records);
  assert.equal(state.state, 'check_in');
  assert.ok(state.recommendedQuestion);
});
