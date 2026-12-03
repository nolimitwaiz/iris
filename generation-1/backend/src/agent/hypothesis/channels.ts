import type { Confidence, Evidence, ObservationInput } from './types.js';

const WEIGHT: Record<Confidence, number> = { high: 2, medium: 1.2, low: 0.6 };

export function evidenceWeight(e: Evidence): number {
  return WEIGHT[e.confidence];
}

function push(
  out: Evidence[],
  channel: Evidence['channel'],
  claim: string,
  source: string,
  confidence: Confidence,
  facts: Record<string, unknown>,
): void {
  out.push({
    id: `E${out.length + 1}`,
    channel,
    claim,
    source,
    confidence,
    facts,
  });
}

export function collectEvidence(input: ObservationInput): Evidence[] {
  const out: Evidence[] = [];
  const msg = input.message || '';
  const w = input.weight;
  const rec = input.record || {};
  const wear = input.wearable || {};

  // ── Temporal: what changed ──
  if (w?.dailyChange != null && Number.isFinite(w.dailyChange)) {
    const d = w.dailyChange;
    if (Math.abs(d) >= 0.5) {
      push(
        out, 'temporal',
        `Weight ${d > 0 ? 'up' : 'down'} ${Math.abs(d).toFixed(1)} lbs from the last reading`,
        'weight_trend',
        Math.abs(d) >= 2 ? 'high' : Math.abs(d) >= 1 ? 'medium' : 'low',
        { dailyChange: d, current: w.current ?? null },
      );
    }
  }
  if (w?.weeklyChange != null && Number.isFinite(w.weeklyChange) && Math.abs(w.weeklyChange) >= 2) {
    const d = w.weeklyChange;
    push(
      out, 'temporal',
      `Weight ${d > 0 ? 'up' : 'down'} ${Math.abs(d).toFixed(1)} lbs over the week`,
      'weight_trend',
      Math.abs(d) >= 5 ? 'high' : 'medium',
      { weeklyChange: d },
    );
  }
  if (w?.recent && w.recent.length >= 3) {
    const vals = w.recent;
    const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
    const variance = vals.reduce((a, b) => a + (b - mean) ** 2, 0) / vals.length;
    if (variance > 4) {
      push(out, 'temporal', 'Recent weights jump around more than a smooth trend', 'weight_series', 'medium', { variance, recent: vals });
    }
  }

  const edema = rec.edema || /\b(swollen|swell|edema|puffy|ankles?)\b/i.test(msg);
  const dyspnea = rec.dyspnea || /\b(short\s*of\s*breath|breathless|winded|can't\s*breathe|out of breath)\b/i.test(msg);
  const cough = rec.cough || /\bcough/i.test(msg);
  if (edema) push(out, 'temporal', 'Swelling reported', 'symptoms', 'high', { symptom: 'edema' });
  if (dyspnea) push(out, 'temporal', 'Breathlessness reported', 'symptoms', 'high', { symptom: 'dyspnea' });
  if (cough) push(out, 'temporal', 'Cough reported', 'symptoms', 'medium', { symptom: 'cough' });

  // ── Wearable ──
  if (wear.hrTrend === 'up') push(out, 'wearable', 'Heart-rate trend is up', 'wearable', 'medium', { hrTrend: 'up', hrLatest: wear.hrLatest ?? null });
  if (wear.hrTrend === 'down') push(out, 'wearable', 'Heart-rate trend is down', 'wearable', 'low', { hrTrend: 'down' });
  if (wear.sleepTrend === 'down') push(out, 'wearable', 'Sleep looks lower than recent nights', 'wearable', 'medium', { sleepTrend: 'down' });
  if (wear.activityTrend === 'down') push(out, 'wearable', 'Activity is down', 'wearable', 'low', { activityTrend: 'down' });

  // ── Record ──
  const nsaid = rec.nsaidMentioned || /\b(advil|ibuprofen|ibprofen|aleve|motrin|naproxen|nsaid)\b/i.test(msg);
  const missed = rec.missedMeds || /\b(skip|miss|forgot)\s*(my\s*)?(med|medication|pill|dose|lasix|furosemide)\b/i.test(msg);
  const diureticDown = rec.diureticDecreased || /\b(cut|lower|decreas|reduc).{0,24}\b(lasix|furosemide|diuretic|water\s*pill)\b/i.test(msg)
    || /\b(lasix|furosemide|diuretic).{0,24}\b(cut|lower|decreas|reduc|less)\b/i.test(msg);
  const medUp = rec.medIncreased || /\b(increas|higher dose|upped).{0,20}\b(med|dose|lasix|furosemide)\b/i.test(msg);
  const infection = rec.infectionLanguage || rec.fever
    || /\b(fever|chills?|infection|flu|sick|green\s*sputum|pneumonia)\b/i.test(msg);
  const fever = rec.fever || /\b(fever|chills?|temperature)\b/i.test(msg);
  const scaleDoubt = rec.scaleDoubt
    || /\b(scale|weigh).{0,20}\b(wrong|off|clothes|after eating)\b/i.test(msg)
    || /\b(clothes\s*on|after\s*eating)\b/i.test(msg);

  if (nsaid) push(out, 'record', 'NSAID mentioned (can cause fluid retention)', 'medications', 'high', { nsaid: true });
  if (missed) push(out, 'record', 'Missed or skipped a dose', 'medications', 'high', { missedMeds: true });
  if (diureticDown) push(out, 'record', 'Diuretic dose described as decreased', 'medications', 'high', { diureticDecreased: true });
  if (medUp) push(out, 'record', 'A medication dose was described as increased', 'medications', 'medium', { medIncreased: true });
  if (infection) push(out, 'record', 'Infection-type symptoms or language', 'record', fever ? 'high' : 'medium', { infection: true, fever });
  if (scaleDoubt) push(out, 'record', 'Patient doubts the measurement', 'record', 'medium', { scaleDoubt: true });

  const meds = (input.medications || []).map(m => m.toLowerCase());
  const onLoop = meds.some(m => /furosemide|lasix|torsemide|bumetanide|diuretic/.test(m));
  if (onLoop) push(out, 'record', 'Loop diuretic is on the medication list', 'medications', 'low', { loopDiuretic: true });

  return out;
}
