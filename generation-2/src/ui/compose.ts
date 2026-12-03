/**
 * Turns surfaces into what a client needs: the resolved references (so the renderer is
 * stateless and every value carries its provenance), and the spoken projection.
 *
 * Speech is never written separately from the screen. It is derived from the same blocks,
 * line by line, each line pointing at the block it voices, so the screen can highlight what
 * Iris is saying and the two can never disagree.
 */
import { attrSpec, provenanceLabel, ago } from '../core/ledger.ts';
import { statusWords } from '../core/actions.ts';
import type { Ledger } from '../core/ledger.ts';
import type { Store } from '../core/store.ts';
import type { Block, Refs, SpokenLine, Surface, Iso } from '../core/types.ts';
import type { SituationDef } from '../situations/framework.ts';

export function dueWords(due: Iso, now: Iso): string {
  const ms = Date.parse(due) - Date.parse(now);
  const d = Math.round(ms / 86400_000);
  const date = new Date(due).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  if (ms < 0) return `overdue — was due ${date}`;
  if (d === 0) return 'due today';
  if (d === 1) return 'due tomorrow';
  return `due ${date} (${d} days)`;
}

export function resolveRefs(surfaces: Surface[], store: Store, ledger: Ledger, defs: Map<string, SituationDef>, now: Iso): Refs {
  const refs: Refs = { facts: {}, actions: {}, artifacts: {}, commitments: {}, situations: {}, trends: {} };
  const addFact = (id: string) => {
    const f = ledger.get(id);
    if (f && !refs.facts[id]) refs.facts[id] = { ...f, provenance: provenanceLabel(f, now), label: attrSpec(f.attr).label };
  };
  const addSituation = (id: string) => {
    const s = store.get('situations', id);
    if (!s || refs.situations[id]) return;
    const def = defs.get(s.kind);
    const belief = s.lastDecision?.belief ?? def?.model?.prior ?? {};
    refs.situations[id] = {
      ...s,
      hypotheses: Object.entries(belief).map(([h, p]) => ({ id: h, label: def?.hypothesisLabels?.[h] ?? h, p }))
        .sort((a, b) => b.p - a.p),
    };
  };
  const addAction = (id: string) => {
    const a = store.get('actions', id);
    if (!a || refs.actions[id]) return;
    refs.actions[id] = { ...a, words: statusWords(a) };
    if (a.artifactId) { const art = store.get('artifacts', a.artifactId); if (art) refs.artifacts[art.id] = art; }
  };
  for (const s of surfaces) {
    if (s.situationId) addSituation(s.situationId);
    for (const b of s.blocks) {
      switch (b.t) {
        case 'fact': addFact(b.factId); break;
        case 'say': (b.refs ?? []).forEach(addFact); break;
        case 'action': addAction(b.actionId); break;
        case 'artifact': { const art = store.get('artifacts', b.artifactId); if (art) refs.artifacts[art.id] = art; break; }
        case 'commitment': { const c = store.get('commitments', b.commitmentId); if (c) refs.commitments[c.id] = { ...c, dueWords: dueWords(c.due, now) }; break; }
        case 'belief': case 'ask': addSituation(b.situationId); break;
        case 'timeline': {
          addSituation(b.situationId);
          for (const f of store.all('facts')) if (f.situationId === b.situationId) addFact(f.id);
          for (const a of store.all('actions')) if (a.situationId === b.situationId) addAction(a.id);
          for (const c of store.all('commitments')) if (c.situationId === b.situationId) refs.commitments[c.id] = { ...c, dueWords: dueWords(c.due, now) };
          break;
        }
        case 'compare': for (const r of b.rows) { if (r.left) addFact(r.left); if (r.right) addFact(r.right); } break;
        case 'trend': {
          const key = `${b.subject}|${b.attr}|${b.days}`;
          refs.trends[key] = ledger.series(b.subject, b.attr, b.days, now)
            .filter(f => typeof f.value === 'number')
            .map(f => ({ at: f.observedAt, value: f.value as number, factId: f.id }));
          refs.trends[key].forEach(p => addFact(p.factId));
          break;
        }
      }
    }
  }
  return refs;
}

/** The spoken projection of a list of surfaces. */
export function speak(surfaces: Surface[], refs: Refs): { speech: string; spoken: SpokenLine[] } {
  const spoken: SpokenLine[] = [];
  for (const s of surfaces) {
    s.blocks.forEach((b: Block, i: number) => {
      const text = lineFor(b, refs);
      if (text) spoken.push({ surfaceId: s.id, block: i, text });
    });
  }
  return { speech: spoken.map(l => l.text).join(' '), spoken };
}

function lineFor(b: Block, refs: Refs): string | undefined {
  switch (b.t) {
    case 'alert': return b.text;
    case 'say': return b.text;
    case 'ask': return b.prompt;
    case 'action': {
      const a = refs.actions[b.actionId];
      return a ? `${a.title}: ${a.words}.` : undefined;
    }
    case 'commitment': {
      const c = refs.commitments[b.commitmentId];
      if (!c) return undefined;
      return c.owner === 'me' ? `You: ${c.what}, ${c.dueWords}.` : `${c.owner}: ${c.what}, ${c.dueWords}.`;
    }
    default: return undefined;   // facts, trends, beliefs and drafts are for the eyes
  }
}

export { ago };
