import test from 'node:test';
import assert from 'node:assert/strict';
import { findUngroundedMeasurements } from './grounding.js';

const tools = (data: any) => [{ tool: 'check_weight_trend', data }];

test('flags a weight the evidence never contained', () => {
  // The exact shape Sentry kept holding: "a 2-pound weight gain to 168 lbs".
  const r = findUngroundedMeasurements({
    responseText: "You're at 168 lbs, up 2 from last time.",
    toolResults: tools({ trend: 'insufficient_data', readings: [] }),
    userMessage: 'how am I doing',
  });
  assert.equal(r.length, 2);
  assert.deepEqual(r.map(c => c.value).sort(), ['168', '2']);
});

test('accepts numbers that came from tool data', () => {
  const r = findUngroundedMeasurements({
    responseText: "You're at 195 lbs, up 4 from last week.",
    toolResults: tools({ current_weight: 195, weeklyChange: 4 }),
    userMessage: 'how am I doing',
  });
  assert.deepEqual(r, []);
});

test('accepts numbers the patient just said', () => {
  const r = findUngroundedMeasurements({
    responseText: '191 — steady since last time.',
    toolResults: [],
    userMessage: 'I weigh 191 today',
  });
  assert.deepEqual(r, []);
});

test('accepts numbers from the stored profile', () => {
  const r = findUngroundedMeasurements({
    responseText: 'Last I have is 180 lbs.',
    toolResults: [],
    patientContext: { last_weight: 180 },
  });
  assert.deepEqual(r, []);
});

test('does not flag guideline thresholds', () => {
  const r = findUngroundedMeasurements({
    responseText: "If you're up more than 2 pounds in a day or 5 in a week, let me know.",
    toolResults: [],
    userMessage: 'what should I watch for',
  });
  assert.deepEqual(r, []);
});

test('does not flag sodium or other non-measurement numbers', () => {
  const r = findUngroundedMeasurements({
    responseText: 'Keep sodium under 1500mg per day. Call 911 if it gets worse.',
    toolResults: [],
  });
  assert.deepEqual(r, []);
});

test('flags an invented blood pressure', () => {
  const r = findUngroundedMeasurements({
    responseText: 'Your BP was 140/90 at last check.',
    toolResults: tools({}),
  });
  assert.equal(r.length, 1);
  assert.equal(r[0].kind, 'blood_pressure');
});

test('flags an invented heart rate', () => {
  const r = findUngroundedMeasurements({
    responseText: 'Your heart rate is sitting around 88 bpm.',
    toolResults: tools({}),
  });
  assert.equal(r[0].kind, 'heart_rate');
  assert.equal(r[0].value, '88');
});

test('an honest non-answer produces nothing to flag', () => {
  // The behaviour the prompt change is meant to make available.
  const r = findUngroundedMeasurements({
    responseText: "I don't have a recent weight for you. Did you step on the scale today?",
    toolResults: tools({ trend: 'insufficient_data' }),
    userMessage: 'how is my weight',
  });
  assert.deepEqual(r, []);
});

test('reports the surrounding text so a reviewer can see the claim', () => {
  const r = findUngroundedMeasurements({
    responseText: 'Good news — you are down 3 since Tuesday.',
    toolResults: [],
  });
  assert.equal(r.length, 1);
  assert.match(r[0].snippet, /down 3/);
});
