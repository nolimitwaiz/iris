/**
 * The decision kernel (the Jev idea, ported from cognitive-architecture/research/decision_addon).
 *
 * Iris keeps a belief over what is actually going on in a situation and chooses between
 * acting now, asking one more question, looking something up, or waiting, by expected
 * loss. It plans a few steps ahead because some questions are only worth asking together
 * (the complementary-evidence case a greedy policy misses), and it stops deliberating as
 * soon as interval bounds prove one choice is optimal within the model.
 *
 * Pure arithmetic, no model calls, no network. Runs identically offline.
 *
 * What it is NOT: a clinical triage engine. Hypotheses describe the state of a task
 * ("this bill was not run through insurance yet"), and clinical rules come only from the
 * clinician's written care plan, applied as observations.
 */
import type { AnswerSpec, Decision } from '../core/types.ts';

export type Belief = Record<string, number>;

export interface EvidenceSource {
  id: string;
  /** How Iris would obtain it: ask the person, read the ledger/documents, or look up reference data. */
  via: 'ask' | 'ledger' | 'document';
  prompt: string;
  answer: AnswerSpec;
  /** Cost of obtaining it, in the same units as terminal loss. Ledger reads are near zero. */
  cost: number;
  outcomes: string[];
  /** P(outcome | hypothesis). Rows must each sum to 1. */
  likelihood: Record<string, Record<string, number>>;
}

export interface Terminal {
  id: string;
  kind: 'act' | 'wait';
  label: string;
  /** Loss if this action is taken and hypothesis h is true. 0 = right move. */
  loss: Record<string, number>;
}

export interface Model {
  hypotheses: string[];
  prior: Belief;
  evidence: EvidenceSource[];
  terminals: Terminal[];
}

export function normalize(b: Belief): Belief {
  const z = Object.values(b).reduce((s, x) => s + x, 0);
  if (!(z > 0)) throw new Error('belief has no mass: observation impossible under every hypothesis');
  const out: Belief = {};
  for (const [h, p] of Object.entries(b)) out[h] = p / z;
  return out;
}

/** Bayes update. An outcome impossible under every hypothesis throws; never silent approval. */
export function update(b: Belief, src: EvidenceSource, outcome: string): Belief {
  const next: Belief = {};
  for (const h of Object.keys(b)) next[h] = b[h] * (src.likelihood[h]?.[outcome] ?? 0);
  return normalize(next);
}

export function predictive(b: Belief, src: EvidenceSource): Array<[string, number]> {
  return src.outcomes
    .map(o => [o, Object.keys(b).reduce((s, h) => s + b[h] * (src.likelihood[h]?.[o] ?? 0), 0)] as [string, number])
    .filter(([, p]) => p > 1e-12);
}

export function expectedLoss(b: Belief, t: Terminal): number {
  return Object.keys(b).reduce((s, h) => s + b[h] * (t.loss[h] ?? 0), 0);
}

function bestTerminal(b: Belief, ts: Terminal[]): { t: Terminal; loss: number } {
  let best = { t: ts[0], loss: expectedLoss(b, ts[0]) };
  for (const t of ts.slice(1)) {
    const l = expectedLoss(b, t);
    if (l < best.loss - 1e-12) best = { t, loss: l };
  }
  return best;
}

interface Bounds { lo: number; hi: number }

/**
 * Bounds on the value of a belief with `avail` sources left and `d` steps of lookahead.
 * Lower bound assumes future evidence is free and perfect; upper bound is achievable.
 * Both converge to the exact Bellman value when lookahead covers every remaining source.
 */
function valueBounds(m: Model, b: Belief, avail: EvidenceSource[], d: number): Bounds {
  const R = bestTerminal(b, m.terminals).loss;
  if (avail.length === 0) return { lo: R, hi: R };
  let lo = R, hi = R;
  for (const q of avail) {
    const qb = qBounds(m, b, avail, q, d);
    lo = Math.min(lo, qb.lo);
    hi = Math.min(hi, qb.hi);
  }
  return { lo, hi };
}

function qBounds(m: Model, b: Belief, avail: EvidenceSource[], q: EvidenceSource, d: number): Bounds {
  if (d <= 0) {
    // optimistic: the reading resolves everything; feasible: buy it, ignore it, act.
    return { lo: q.cost, hi: q.cost + bestTerminal(b, m.terminals).loss };
  }
  const rest = avail.filter(x => x.id !== q.id);
  let lo = q.cost, hi = q.cost;
  for (const [o, p] of predictive(b, q)) {
    const child = valueBounds(m, update(b, q, o), rest, d - 1);
    lo += p * child.lo;
    hi += p * child.hi;
  }
  return { lo, hi };
}

/**
 * Choose what to do next. Iterative deepening until the bounds certify the choice, or the
 * depth limit is reached (then the best upper bound is returned, marked uncertified).
 */
export function decide(m: Model, b: Belief, avail: EvidenceSource[], maxDepth = 3): Decision {
  const fullDepth = Math.min(maxDepth, avail.length);
  let result: Decision | undefined;
  for (let d = 0; d <= fullDepth; d++) {
    const options: Decision['alternatives'] = [];
    for (const t of m.terminals) {
      const l = expectedLoss(b, t);
      options.push({ choice: t.id, kind: 'act', lower: l, upper: l });
    }
    for (const q of avail) {
      const qb = qBounds(m, b, avail, q, d);
      options.push({ choice: q.id, kind: 'ask', lower: qb.lo, upper: qb.hi });
    }
    options.sort((x, y) => x.upper - y.upper || (x.kind === 'act' ? -1 : 1));
    const star = options[0];
    const certified = options.slice(1).every(o => star.upper <= o.lower + 1e-12);
    const now = bestTerminal(b, m.terminals);
    const isTerminal = star.kind === 'act';
    const term = isTerminal ? m.terminals.find(t => t.id === star.choice)! : undefined;
    result = {
      kind: isTerminal ? (term!.kind === 'wait' ? 'wait' : 'act') : 'ask',
      choice: star.choice,
      expectedLoss: star.upper,
      certified,
      depth: d,
      alternatives: options,
      belief: b,
      valueOfAsking: isTerminal ? undefined : { now: now.loss, after: star.upper },
    };
    if (certified) break;
  }
  return result!;
}

/** Sanity check for authored models: every likelihood row sums to 1. */
export function validateModel(m: Model): string[] {
  const errs: string[] = [];
  const priorSum = m.hypotheses.reduce((s, h) => s + (m.prior[h] ?? 0), 0);
  if (Math.abs(priorSum - 1) > 1e-6) errs.push(`prior sums to ${priorSum}`);
  for (const e of m.evidence) for (const h of m.hypotheses) {
    const row = e.likelihood[h];
    if (!row) { errs.push(`${e.id}: no likelihood row for ${h}`); continue; }
    const s = e.outcomes.reduce((a, o) => a + (row[o] ?? 0), 0);
    if (Math.abs(s - 1) > 1e-6) errs.push(`${e.id}/${h}: row sums to ${s}`);
  }
  for (const t of m.terminals) for (const h of m.hypotheses)
    if (t.loss[h] === undefined) errs.push(`${t.id}: no loss for ${h}`);
  return errs;
}
