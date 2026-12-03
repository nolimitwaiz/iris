/**
 * Hypothesis search is not a swarm.
 *
 * One supervisor opens three evidence channels, then creates four *task* workers
 * (fluid, medication, infection, measurement artifact). Each worker must return
 * support AND falsification. A verifier ranks them. Nothing here diagnoses.
 */

export type Channel = 'temporal' | 'wearable' | 'record';
export type HypothesisId = 'H1' | 'H2' | 'H3' | 'H4';
export type Confidence = 'high' | 'medium' | 'low';

export const HYPOTHESIS_LABELS: Record<HypothesisId, string> = {
  H1: 'fluid accumulation',
  H2: 'medication effect',
  H3: 'infection',
  H4: 'measurement artifact',
};

export interface Evidence {
  id: string;
  channel: Channel;
  claim: string;
  source: string;
  confidence: Confidence;
  facts: Record<string, unknown>;
}

export interface HypothesisReport {
  id: HypothesisId;
  label: string;
  support: Evidence[];
  contradict: Evidence[];
  unknowns: string[];
  score: number;
}

export interface Investigation {
  triggered: boolean;
  evidence: Evidence[];
  reports: HypothesisReport[];
  leading: HypothesisId | null;
  distinguishable: boolean;
  unknowns: string[];
  /** Internal — never shown to the patient. */
  controllerBrief: string;
  /** Grounded observations the model may say out loud. No diagnoses. */
  patientSafeObservations: string[];
}

export interface ObservationInput {
  message: string;
  medications?: string[];
  weight?: {
    current?: number | null;
    previous?: number | null;
    dailyChange?: number | null;
    weeklyChange?: number | null;
    trend?: string | null;
    alert?: boolean;
    recent?: number[];
  };
  wearable?: {
    hrTrend?: 'up' | 'down' | 'stable' | 'unknown';
    hrLatest?: number | null;
    sleepTrend?: 'up' | 'down' | 'stable' | 'unknown';
    activityTrend?: 'up' | 'down' | 'stable' | 'unknown';
  };
  record?: {
    missedMeds?: boolean;
    nsaidMentioned?: boolean;
    diureticDecreased?: boolean;
    medIncreased?: boolean;
    infectionLanguage?: boolean;
    edema?: boolean;
    dyspnea?: boolean;
    cough?: boolean;
    fever?: boolean;
    scaleDoubt?: boolean;
  };
}
