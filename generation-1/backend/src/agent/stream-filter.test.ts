import test from 'node:test';
import assert from 'node:assert/strict';
import { ThinkTagFilter } from './stream-filter.js';

/** Feed text one character at a time — the worst case for tag detection. */
function charByChar(text: string): string {
  const f = new ThinkTagFilter();
  let out = '';
  for (const ch of text) out += f.push(ch);
  return out + f.flush();
}

function inChunks(text: string, size: number): string {
  const f = new ThinkTagFilter();
  let out = '';
  for (let i = 0; i < text.length; i += size) out += f.push(text.slice(i, i + size));
  return out + f.flush();
}

test('passes through text with no think tags', () => {
  assert.equal(charByChar('Hey! What\'s up?'), 'Hey! What\'s up?');
});

test('strips a complete think block', () => {
  const raw = '<think>Patient emotion: neutral</think>Hey! What\'s going on?';
  assert.equal(charByChar(raw), 'Hey! What\'s going on?');
});

test('never leaks a partial tag, at any chunk boundary', () => {
  const raw = '<think>Patient emotion: sad</think>What\'s weighing on you?';
  for (let size = 1; size <= raw.length; size++) {
    const got = inChunks(raw, size);
    assert.equal(got, 'What\'s weighing on you?', `chunk size ${size}`);
    assert.ok(!got.includes('<'), `chunk size ${size} leaked a bracket`);
  }
});

test('keeps text that precedes a think block', () => {
  assert.equal(charByChar('Hi. <think>reasoning</think>How are you?'), 'Hi. How are you?');
});

test('handles multiple think blocks', () => {
  assert.equal(charByChar('<think>a</think>One. <think>b</think>Two.'), 'One. Two.');
});

test('discards an unclosed think block rather than leaking it', () => {
  assert.equal(charByChar('<think>reasoning that never closes'), '');
});

test('does not mistake other angle brackets for tags', () => {
  assert.equal(charByChar('Keep sodium <1500mg per day.'), 'Keep sodium <1500mg per day.');
});

test('text after an unclosed tag start is still held safely', () => {
  // "<thi" is a partial OPEN; it must not be emitted while it could still complete.
  const f = new ThinkTagFilter();
  assert.equal(f.push('Hello <thi'), 'Hello ');
  assert.equal(f.push('nk>secret</think> done'), ' done');
});

test('streamed output matches the buffered strip for a realistic response', () => {
  const raw = '<think>Patient emotion: anxious</think>195 — that\'s up 4. Usually means fluid. Any swelling?';
  const buffered = raw.replace(/<think>[\s\S]*?<\/think>/, '').trim();
  assert.equal(charByChar(raw).trim(), buffered);
});
