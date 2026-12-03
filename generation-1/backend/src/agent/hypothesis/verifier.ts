import type { HypothesisId, HypothesisReport, Investigation } from './types.js';

const MARGIN = 0.8;

export function verify(reports: HypothesisReport[], evidenceCount: number): Pick<
  Investigation,
  'leading' | 'distinguishable' | 'unknowns' | 'controllerBrief' | 'patientSafeObservations'
> {
  const ranked = [...reports].sort((a, b) => b.score - a.score);
  const top = ranked[0];
  const second = ranked[1];
  const distinguishable = !!top && top.score > 0 && (!second || top.score - second.score >= MARGIN);
  const leading: HypothesisId | null = distinguishable ? top.id : null;

  const unknowns = [...new Set(ranked.flatMap(r => r.unknowns))];

  const controllerBrief = [
    'HYPOTHESIS SEARCH (internal — do not name hypotheses or diagnoses to the patient)',
    ranked.map(r =>
      `${r.id} ${r.label} score=${r.score}  for=${r.support.length}  against=${r.contradict.length}`,
    ).join('\n'),
    leading
      ? `Leading: ${leading} (${top.label}). Not a diagnosis.`
      : 'No leading hypothesis — evidence does not distinguish.',
    `Unknowns: ${unknowns.join('; ') || 'none listed'}`,
    'Each worker searched FOR and AGAINST. Use observations only. Never diagnose. Never name tools.',
  ].join('\n');

  const patientSafeObservations = ranked
    .flatMap(r => [...r.support, ...r.contradict])
    .filter((e, i, all) => all.findIndex(x => x.id === e.id) === i)
    .filter(e => e.channel !== 'record' || !/NSAID|infection-type/i.test(e.claim))
    .slice(0, 6)
    .map(e => e.claim);

  // Always allow the numeric/temporal claims through
  const numeric = ranked.flatMap(r => r.support.concat(r.contradict))
    .filter(e => e.source === 'weight_trend' || e.source === 'symptoms' || e.channel === 'wearable')
    .filter((e, i, all) => all.findIndex(x => x.id === e.id) === i)
    .map(e => e.claim);

  const observations = [...new Set([...numeric, ...patientSafeObservations])].slice(0, 8);

  void evidenceCount;
  return { leading, distinguishable, unknowns, controllerBrief, patientSafeObservations: observations };
}
