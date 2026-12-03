/**
 * The claim checker. Runs on every sentence before it reaches the person, whether the text
 * came from a template or a language model.
 *
 *  1. Completion claims ("I've booked", "it's been sent", "I alerted your care team") must
 *     match an action that is `done` with an outside-world receipt. Otherwise the sentence
 *     is rewritten to the honest state, or dropped.
 *  2. Every number must equal the value of a fact the text references (or be on a short
 *     allow-list: 911, 988, times, dates, counts). An unmatched number fails the text.
 *
 * In 2026 studies, "false success" (an agent reporting completion the environment does not
 * show) is the largest single class of agent failure. This makes it unrepresentable.
 */
import type { Action, Fact } from './types.ts';

const DONE_VERBS = '(booked|scheduled|sent|submitted|filed|called|faxed|emailed|messaged|notified|alerted|contacted|told|refilled|ordered|cancell?ed|paid|requested|confirmed|reached out to|let)';
const CLAIM = new RegExp(
  `\\b(?:i(?:['’]ve| have)?|we(?:['’]ve| have)?|iris(?: has)?|it(?:['’]s| has been| was)|they(?:['’]ve| have) been|has been|have been|was|were)\\s+(?:already\\s+|just\\s+)?${DONE_VERBS}\\b`, 'i');

const CAP_WORDS: Array<[RegExp, RegExp]> = [
  [/\b(book|schedul|appointment)/i, /appointment|schedule|calendar/i],
  [/\b(send|sent|messag|email|notif|alert|contact|told|let)/i, /send|message|email|portal|care_team|notify/i],
  [/\b(call)/i, /call/i],
  [/\b(fax)/i, /fax/i],
  [/\b(refill|order)/i, /refill|pharmacy/i],
  [/\b(file|submit|appeal|request)/i, /appeal|request|submit|file|dispute/i],
  [/\b(remind)/i, /reminder/i],
];

export interface ClaimIssue { sentence: string; kind: 'unreceipted_action' | 'unsupported_number'; detail: string }

export function sentences(text: string): string[] {
  return text.split(/(?<=[.!?])\s+(?=[A-Z0-9"“])/).map(s => s.trim()).filter(Boolean);
}

export function checkClaims(text: string, actions: Action[], facts: Fact[], allowNumbers: number[] = []): ClaimIssue[] {
  const issues: ClaimIssue[] = [];
  const done = actions.filter(a => a.status === 'done' && a.receipt &&
    (a.receipt.kind === 'connector' || a.receipt.kind === 'user_confirmed' || a.receipt.kind === 'local_effect'));
  const factNums = facts.flatMap(f => (typeof f.value === 'number' ? [Math.abs(f.value)] : []));
  const allowed = new Set([911, 988, 1, 2, 3, 24, 7, 30, ...allowNumbers.map(Math.abs)]);

  for (const s of sentences(text)) {
    if (CLAIM.test(s) && !/\b(not|n['’]t|haven['’]t|hasn['’]t|never|once you|when you|if you|should|will|can|could|would)\b|n['’]t\b/i.test(s)) {
      const matched = done.some(a => CAP_WORDS.some(([w, cap]) => w.test(s) && cap.test(a.capability)));
      if (!matched) issues.push({ sentence: s, kind: 'unreceipted_action', detail: 'claims a completed action with no receipt' });
    }
    // strip things that look numeric but are not values: times, dates, phone numbers, codes
    const scrub = s
      .replace(/\b\d{1,2}:\d{2}\s*(am|pm)?\b/gi, ' ')
      .replace(/\b\d{1,2}\/\d{1,2}(\/\d{2,4})?\b/g, ' ')
      .replace(/\b(19|20)\d{2}\b/g, ' ')
      .replace(/\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}/g, ' ')
      .replace(/\b[A-Z]{1,3}-?\d{1,4}\b/g, ' ');
    for (const m of scrub.matchAll(/\$?\b\d{1,3}(?:,\d{3})*(?:\.\d+)?\b/g)) {
      const n = Number(m[0].replace(/[$,]/g, ''));
      if (allowed.has(n)) continue;
      if (factNums.some(v => Math.abs(v - n) < 0.051)) continue;
      issues.push({ sentence: s, kind: 'unsupported_number', detail: `${m[0]} is not in any referenced fact` });
    }
  }
  return issues;
}

/** Remove or soften offending sentences. Used as the last line of defence. */
export function repair(text: string, issues: ClaimIssue[]): string {
  if (!issues.length) return text;
  const bad = new Set(issues.map(i => i.sentence));
  const out = sentences(text).map(s => {
    if (!bad.has(s)) return s;
    const issue = issues.find(i => i.sentence === s)!;
    if (issue.kind === 'unreceipted_action') {
      return s.replace(CLAIM, m => m.replace(/\b(i(?:['’]ve| have)?|we(?:['’]ve| have)?|iris(?: has)?)\s+(?:already\s+|just\s+)?/i, 'I have NOT yet '))
        .replace(/I have NOT yet (\w+)/, (_m, v) => `Nothing has been ${v} yet`);
    }
    return '';
  }).filter(Boolean);
  return out.join(' ');
}
