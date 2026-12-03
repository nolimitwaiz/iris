import test from 'node:test';
import assert from 'node:assert/strict';
import { extractProfileSlots, askedSlot } from './onboarding-extractor.js';

test('captures a name without swallowing the next answer', () => {
  const r = extractProfileSlots({ lastUserMessage: 'call me Waiz' });
  assert.equal(r.name, 'Waiz');
});

test('does not treat "male" as part of the name', () => {
  // The original bug: /i on [A-Z][a-z]+ matched "male", producing "Waiz male".
  const r = extractProfileSlots({ lastUserMessage: 'call me Waiz male' });
  assert.equal(r.name, 'Waiz');
});

test('never overwrites a name that is already known', () => {
  const r = extractProfileSlots({
    lastUserMessage: 'male',
    lastAssistantMessage: 'Male or female?',
    known: { name: 'Waiz' },
  });
  assert.equal(r.name, undefined);
  assert.equal(r.gender, 'male');
});

test('captures a bare age answer', () => {
  // The original bug: "62" matched neither age pattern, so age stayed null.
  const r = extractProfileSlots({
    lastUserMessage: '62',
    lastAssistantMessage: 'How old are you, Waiz?',
  });
  assert.equal(r.age, 62);
});

test('a bare number answering the weight question is weight, not age', () => {
  const r = extractProfileSlots({
    lastUserMessage: '191',
    lastAssistantMessage: "What's your current weight in pounds?",
  });
  assert.equal(r.last_weight, 191);
  assert.equal(r.age, undefined);
});

test('"I\'m 62" while being asked age does not become a weight', () => {
  const r = extractProfileSlots({
    lastUserMessage: '62',
    lastAssistantMessage: 'How old are you?',
  });
  assert.equal(r.last_weight, undefined);
  assert.equal(r.age, 62);
});

test('parses height in feet and inches', () => {
  assert.equal(extractProfileSlots({ lastUserMessage: '5 foot 10' }).height_inches, 70);
  assert.equal(extractProfileSlots({ lastUserMessage: "5'10" }).height_inches, 70);
});

test('parses explicit weight with units', () => {
  assert.equal(extractProfileSlots({ lastUserMessage: '191 pounds' }).last_weight, 191);
  assert.equal(extractProfileSlots({ lastUserMessage: 'I weigh 195' }).last_weight, 195);
});

test('rejects an implausible bare age', () => {
  const r = extractProfileSlots({ lastUserMessage: '7', lastAssistantMessage: 'How old are you?' });
  assert.equal(r.age, undefined);
});

test('identifies which slot a question is asking for', () => {
  assert.equal(askedSlot('What should I call you?'), 'name');
  assert.equal(askedSlot('Male or female?'), 'gender');
  assert.equal(askedSlot('How old are you?'), 'age');
  assert.equal(askedSlot("What's your current weight in pounds?"), 'last_weight');
  assert.equal(askedSlot('And how tall are you?'), 'height_inches');
  assert.equal(askedSlot("What's on your mind?"), null);
});

test('full onboarding sequence fills every slot exactly once', () => {
  const script: Array<[string, string]> = [
    ['What should I call you?', 'call me Waiz'],
    ['Male or female?', 'male'],
    ['How old are you, Waiz?', '62'],
    ["What's your current weight in pounds?", '191 pounds'],
    ['And how tall are you?', '5 foot 10'],
  ];
  const known: Record<string, any> = {};
  for (const [ask, reply] of script) {
    const got = extractProfileSlots({ lastUserMessage: reply, lastAssistantMessage: ask, known });
    Object.assign(known, got);
  }
  assert.deepEqual(known, {
    name: 'Waiz',
    gender: 'male',
    age: 62,
    last_weight: 191,
    height_inches: 70,
  });
});
