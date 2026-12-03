import type { Evidence, HypothesisId } from './types.js';

export interface HypothesisSpec {
  id: HypothesisId;
  label: string;
  supports: (e: Evidence) => boolean;
  contradicts: (e: Evidence) => boolean;
  unknowns: (evidence: Evidence[]) => string[];
}

function fact(e: Evidence, key: string): unknown {
  return e.facts[key];
}

export const HYPOTHESES: HypothesisSpec[] = [
  {
    id: 'H1',
    label: 'fluid accumulation',
    supports: (e) => {
      const daily = fact(e, 'dailyChange');
      const weekly = fact(e, 'weeklyChange');
      if (typeof daily === 'number' && daily >= 1) return true;
      if (typeof weekly === 'number' && weekly >= 3) return true;
      if (fact(e, 'symptom') === 'edema' || fact(e, 'symptom') === 'dyspnea') return true;
      if (fact(e, 'nsaid') === true || fact(e, 'missedMeds') === true || fact(e, 'diureticDecreased') === true) return true;
      if (e.channel === 'wearable' && (fact(e, 'hrTrend') === 'up' || fact(e, 'sleepTrend') === 'down')) return true;
      return false;
    },
    contradicts: (e) => {
      const daily = fact(e, 'dailyChange');
      const weekly = fact(e, 'weeklyChange');
      if (typeof daily === 'number' && daily <= 0 && fact(e, 'symptom') == null) return true;
      if (typeof weekly === 'number' && weekly <= 0) return true;
      if (fact(e, 'scaleDoubt') === true) return true;
      if (fact(e, 'isolatedJump') === true) return true;
      if (typeof fact(e, 'variance') === 'number') return true;
      return false;
    },
    unknowns: (ev) => {
      const u: string[] = [];
      if (!ev.some(e => e.source === 'weight_trend')) u.push('no recent weight series');
      if (!ev.some(e => fact(e, 'symptom') === 'edema')) u.push('edema not examined');
      return u;
    },
  },
  {
    id: 'H2',
    label: 'medication effect',
    supports: (e) =>
      fact(e, 'nsaid') === true
      || fact(e, 'missedMeds') === true
      || fact(e, 'diureticDecreased') === true
      || fact(e, 'medIncreased') === true,
    contradicts: (e) => {
      // Adherence with no med-change evidence is handled as unknown, not a strong contradict
      // unless we have an explicit "took all meds" without NSAID/diuretic change.
      return fact(e, 'infection') === true && !fact(e, 'nsaid') && !fact(e, 'missedMeds');
    },
    unknowns: (ev) => {
      const u: string[] = [];
      if (!ev.some(e => fact(e, 'missedMeds') === true || fact(e, 'nsaid') === true || fact(e, 'diureticDecreased') === true)) {
        u.push('medication changes not confirmed');
      }
      return u;
    },
  },
  {
    id: 'H3',
    label: 'infection',
    supports: (e) => fact(e, 'infection') === true || fact(e, 'fever') === true
      || (fact(e, 'symptom') === 'cough' && (e.confidence === 'high' || e.confidence === 'medium')),
    contradicts: (e) => {
      const daily = fact(e, 'dailyChange');
      if (typeof daily === 'number' && daily >= 2 && fact(e, 'infection') !== true && fact(e, 'fever') !== true) return true;
      if (fact(e, 'symptom') === 'edema' && fact(e, 'infection') !== true && fact(e, 'fever') !== true) return true;
      return false;
    },
    unknowns: (ev) => {
      const u: string[] = [];
      if (!ev.some(e => fact(e, 'fever') === true)) u.push('no temperature in the record');
      if (!ev.some(e => e.source === 'record' && fact(e, 'infection') === true)) u.push('no labs for infection');
      return u;
    },
  },
  {
    id: 'H4',
    label: 'measurement artifact',
    supports: (e) => {
      if (fact(e, 'scaleDoubt') === true) return true;
      if (typeof fact(e, 'variance') === 'number') return true;
      const daily = fact(e, 'dailyChange');
      // Isolated jump with no congestion symptoms lives on the same evidence object only
      // if that's all we have — workers see the pool, so isolated jump is scored in supervisor
      // via a dedicated flag:
      if (e.facts.isolatedJump === true) return true;
      if (typeof daily === 'number' && daily >= 2 && e.facts.noCongestion === true) return true;
      return false;
    },
    contradicts: (e) =>
      fact(e, 'symptom') === 'edema'
      || fact(e, 'symptom') === 'dyspnea'
      || fact(e, 'nsaid') === true
      || fact(e, 'missedMeds') === true,
    unknowns: (ev) => {
      const u: string[] = [];
      if (!ev.some(e => e.source === 'weight_series')) u.push('not enough repeat weights to judge noise');
      return u;
    },
  },
];
