export type SignalName = 'restingHeartRate' | 'weightLbs' | 'sleepHours' | 'dailySteps';

export interface DailySignals {
  recordedAt: string;
  restingHeartRate?: number;
  weightLbs?: number;
  sleepHours?: number;
  dailySteps?: number;
}

export interface SignalDeviation {
  signal: SignalName;
  baseline: number;
  latest: number;
  percentChange: number;
  direction: 'higher' | 'lower';
}

export interface PersonalState {
  confidence: 'insufficient_data' | 'low' | 'medium' | 'high';
  state: 'stable' | 'watch' | 'check_in';
  deviations: SignalDeviation[];
  recommendedQuestion?: string;
}

const MIN_BASELINE_DAYS = 7;
const WATCH_THRESHOLD = 0.08;
const CHECK_IN_THRESHOLD = 0.15;

function average(values: number[]): number {
  return values.reduce((total, value) => total + value, 0) / values.length;
}

function signalValue(record: DailySignals, signal: SignalName): number | undefined {
  return record[signal];
}

/**
 * Produces a patient-relative state from daily aggregates. It deliberately
 * detects sustained deviations, not diagnoses or clinical recommendations.
 */
export function compilePersonalState(records: DailySignals[]): PersonalState {
  const ordered = [...records].sort((a, b) => Date.parse(a.recordedAt) - Date.parse(b.recordedAt));
  if (ordered.length < MIN_BASELINE_DAYS + 1) {
    return { confidence: 'insufficient_data', state: 'stable', deviations: [] };
  }

  const latest = ordered.at(-1)!;
  const baselineRecords = ordered.slice(-MIN_BASELINE_DAYS - 1, -1);
  const deviations: SignalDeviation[] = [];

  for (const signal of ['restingHeartRate', 'weightLbs', 'sleepHours', 'dailySteps'] as SignalName[]) {
    const values = baselineRecords.map(record => signalValue(record, signal)).filter((value): value is number => value !== undefined);
    const latestValue = signalValue(latest, signal);
    if (values.length < MIN_BASELINE_DAYS || latestValue === undefined) continue;

    const baseline = average(values);
    if (baseline === 0) continue;
    const percentChange = (latestValue - baseline) / baseline;
    if (Math.abs(percentChange) >= WATCH_THRESHOLD) {
      deviations.push({
        signal,
        baseline,
        latest: latestValue,
        percentChange,
        direction: percentChange > 0 ? 'higher' : 'lower',
      });
    }
  }

  const strongSignals = deviations.filter(deviation => Math.abs(deviation.percentChange) >= CHECK_IN_THRESHOLD);
  const state = strongSignals.length >= 1 || deviations.length >= 2 ? 'check_in' : deviations.length === 1 ? 'watch' : 'stable';
  const confidence = baselineRecords.length >= 14 ? 'high' : baselineRecords.length >= 10 ? 'medium' : 'low';

  const recommendedQuestion = state === 'check_in'
    ? 'I noticed a change from your usual pattern. Have you felt different, changed your routine, or had trouble following your care plan?'
    : undefined;

  return { confidence, state, deviations, recommendedQuestion };
}
