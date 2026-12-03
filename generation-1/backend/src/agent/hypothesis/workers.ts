import { HYPOTHESES } from './catalog.js';
import { evidenceWeight } from './channels.js';
import type { Evidence, HypothesisReport } from './types.js';
import { HYPOTHESIS_LABELS } from './types.js';

/** Isolated weight jump without congestion → H4 gets a handle on that evidence. */
export function annotateEvidence(evidence: Evidence[]): Evidence[] {
  const congestion = evidence.some(
    e => e.facts.symptom === 'edema' || e.facts.symptom === 'dyspnea',
  );
  const jumps = evidence.filter(e => typeof e.facts.dailyChange === 'number' && (e.facts.dailyChange as number) >= 2);
  if (jumps.length === 1 && !congestion) {
    jumps[0].facts.noCongestion = true;
    jumps[0].facts.isolatedJump = true;
  }
  return evidence;
}

export function runWorkers(evidence: Evidence[]): HypothesisReport[] {
  const pool = annotateEvidence(evidence);
  return HYPOTHESES.map((spec) => {
    const support = pool.filter(spec.supports);
    const contradict = pool.filter(spec.contradicts);
    const score =
      support.reduce((s, e) => s + evidenceWeight(e), 0)
      - contradict.reduce((s, e) => s + evidenceWeight(e), 0);
    return {
      id: spec.id,
      label: HYPOTHESIS_LABELS[spec.id],
      support,
      contradict,
      unknowns: spec.unknowns(pool),
      score: Math.round(score * 10) / 10,
    };
  });
}
