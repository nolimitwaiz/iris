/**
 * The temporal evidence ledger: Iris's world model of one person's situation.
 *
 * - A newer observation of a `state` attribute retires the older one (supersession).
 * - `series` attributes accumulate and support trends and day-over-day changes.
 * - Two sources disagreeing about the same thing at the same time opens a Contradiction,
 *   which the decision kernel can choose to resolve by asking.
 * - Values the patient states as changes ("up 3 pounds since yesterday") are kept as their
 *   own facts, so a care-plan rule can fire even when the device history is empty. That
 *   was the exact failure in the old system.
 */
import type { Store } from './store.ts';
import type { AttrKind, Contradiction, Fact, Iso, Provenance, Value } from './types.ts';

interface AttrSpec { kind: AttrKind; unit?: string; label: string; tolerance?: number }

/** Attribute registry. Unknown attributes default to `state`. */
export const ATTRS: Record<string, AttrSpec> = {
  'weight':              { kind: 'series', unit: 'lb', label: 'weight', tolerance: 0.4 },
  'weight.change_1d':    { kind: 'state', unit: 'lb', label: 'weight change since yesterday' },
  'weight.change_7d':    { kind: 'state', unit: 'lb', label: 'weight change this week' },
  'bp.systolic':         { kind: 'series', unit: 'mmHg', label: 'systolic blood pressure', tolerance: 3 },
  'bp.diastolic':        { kind: 'series', unit: 'mmHg', label: 'diastolic blood pressure', tolerance: 3 },
  'heart_rate':          { kind: 'series', unit: 'bpm', label: 'heart rate', tolerance: 3 },
  'glucose':             { kind: 'series', unit: 'mg/dL', label: 'blood glucose', tolerance: 5 },
  'spo2':                { kind: 'series', unit: '%', label: 'oxygen saturation', tolerance: 1 },
  'symptom':             { kind: 'series', label: 'symptom' },
  'med.active':          { kind: 'set', label: 'medication' },
  'med.otc':             { kind: 'set', label: 'over-the-counter medicine' },
  'condition':           { kind: 'set', label: 'condition' },
  'mood':                { kind: 'series', label: 'mood' },
};

export const attrSpec = (attr: string): AttrSpec =>
  ATTRS[attr] ?? { kind: 'state', label: attr.replace(/[._]/g, ' ') };

export interface AssertInput {
  subject?: string;
  attr: string;
  value: Value;
  unit?: string;
  observedAt?: Iso;
  source: Provenance;
  confidence?: number;
  situationId?: string;
}

export class Ledger {
  private store: Store;
  constructor(store: Store) { this.store = store; }

  /** Record an observation. Returns the new fact, applying supersession and contradiction rules. */
  assert(input: AssertInput, now: Iso): Fact {
    const spec = attrSpec(input.attr);
    const subject = input.subject ?? 'me';
    const fact: Fact = {
      id: this.store.id('f'),
      subject,
      attr: input.attr,
      value: input.value,
      unit: input.unit ?? spec.unit,
      observedAt: input.observedAt ?? now,
      recordedAt: now,
      source: input.source,
      confidence: input.confidence ?? 1,
      situationId: input.situationId,
    };

    if (spec.kind === 'state') {
      const prior = this.current(subject, input.attr);
      if (prior) {
        const sameValue = prior.value === fact.value;
        const overlapping = Math.abs(Date.parse(prior.observedAt) - Date.parse(fact.observedAt)) < 6 * 3600_000;
        const differentSource = prior.source.kind !== fact.source.kind;
        if (!sameValue && overlapping && differentSource && prior.source.kind !== 'agent') {
          // Two sources disagree about the same moment: keep both live and open a question.
          this.openContradiction(prior, fact, now);
        } else if (Date.parse(fact.observedAt) >= Date.parse(prior.observedAt)) {
          fact.supersedes = [prior.id];
          this.store.put('facts', { ...prior, retiredBy: fact.id, retiredReason: 'superseded' });
        }
      }
    } else if (spec.kind === 'series' && typeof fact.value === 'number') {
      // Same reading reported twice (patient says it, scale syncs it): link, don't double count.
      const dup = this.series(subject, input.attr, 1).find(f =>
        typeof f.value === 'number' &&
        Math.abs((f.value as number) - (fact.value as number)) <= (spec.tolerance ?? 0) &&
        Math.abs(Date.parse(f.observedAt) - Date.parse(fact.observedAt)) < 2 * 3600_000);
      if (dup) {
        fact.supersedes = [dup.id];
        this.store.put('facts', { ...dup, retiredBy: fact.id, retiredReason: 'superseded' });
      }
    } else if (spec.kind === 'set' && typeof fact.value === 'string' && fact.value.startsWith('-')) {
      // "-lisinopril" removes membership
      const name = fact.value.slice(1).toLowerCase();
      for (const f of this.live(subject, input.attr)) {
        if (String(f.value).toLowerCase() === name) this.store.put('facts', { ...f, retiredBy: fact.id, retiredReason: 'removed' });
      }
    }
    return this.store.put('facts', fact);
  }

  /** Correct a mistake: the old fact is retired as corrected, not deleted. */
  correct(factId: string, value: Value, source: Provenance, now: Iso): Fact | undefined {
    const old = this.store.get('facts', factId);
    if (!old) return undefined;
    const fact = this.store.put('facts', { ...old, id: this.store.id('f'), value, source, recordedAt: now, supersedes: [old.id], retiredBy: undefined, retiredReason: undefined });
    this.store.put('facts', { ...old, retiredBy: fact.id, retiredReason: 'corrected' });
    return fact;
  }

  get(id: string) { return this.store.get('facts', id); }

  live(subject: string, attr: string): Fact[] {
    return this.store.all('facts')
      .filter(f => f.subject === subject && f.attr === attr && !f.retiredBy)
      .filter(f => !(typeof f.value === 'string' && f.value.startsWith('-')))
      .sort((a, b) => Date.parse(a.observedAt) - Date.parse(b.observedAt));
  }

  current(subject: string, attr: string): Fact | undefined {
    const xs = this.live(subject, attr);
    return xs[xs.length - 1];
  }

  /** Series observations within the last `days` days, oldest first. */
  series(subject: string, attr: string, days: number, now?: Iso): Fact[] {
    const xs = this.live(subject, attr);
    if (!xs.length) return xs;
    const end = now ? Date.parse(now) : Date.parse(xs[xs.length - 1].observedAt);
    return xs.filter(f => end - Date.parse(f.observedAt) <= days * 86400_000 + 1);
  }

  members(subject: string, attr: string): string[] {
    return [...new Set(this.live(subject, attr).map(f => String(f.value)))];
  }

  /**
   * Change in a series over a window, computed only from measurements that exist.
   * Returns undefined rather than inventing a baseline.
   */
  delta(subject: string, attr: string, hours: number, now: Iso):
    { value: number; from: Fact; to: Fact } | undefined {
    const xs = this.live(subject, attr).filter(f => typeof f.value === 'number');
    if (xs.length < 2) return undefined;
    const to = xs[xs.length - 1];
    const target = Date.parse(to.observedAt) - hours * 3600_000;
    // the reading closest to `hours` before the latest, within ±40% of the window
    let best: Fact | undefined;
    for (const f of xs.slice(0, -1)) {
      const gap = Math.abs(Date.parse(f.observedAt) - target);
      if (gap <= hours * 0.4 * 3600_000 && (!best || gap < Math.abs(Date.parse(best.observedAt) - target))) best = f;
    }
    if (!best || Date.parse(now) - Date.parse(to.observedAt) > 36 * 3600_000) return undefined;
    return { value: round1((to.value as number) - (best.value as number)), from: best, to };
  }

  contradictions(open = true): Contradiction[] {
    return this.store.all('contradictions').filter(c => (open ? !c.resolvedBy : true));
  }

  resolveContradiction(id: string, keepFactId: string, now: Iso) {
    const c = this.store.get('contradictions', id);
    if (!c) return;
    const drop = c.factIds.find(f => f !== keepFactId);
    const dropFact = drop ? this.get(drop) : undefined;
    if (dropFact) this.store.put('facts', { ...dropFact, retiredBy: keepFactId, retiredReason: 'corrected' });
    this.store.put('contradictions', { ...c, resolvedBy: keepFactId });
    void now;
  }

  private openContradiction(a: Fact, b: Fact, now: Iso) {
    this.store.put('contradictions', {
      id: this.store.id('x'), subject: a.subject, attr: a.attr, factIds: [a.id, b.id], openedAt: now,
    });
  }
}

export const round1 = (x: number) => Math.round(x * 10) / 10;

/** Human words for where a fact came from, used on every displayed value. */
export function provenanceLabel(f: Fact, now: Iso): string {
  const who: Record<string, string> = {
    patient: 'you said', device: 'your device', document: 'from a document', record: 'your record',
    institution: 'they told you', clinician: 'your care team', agent: 'Iris worked out', knowledge: 'reference',
  };
  const base = f.source.label ?? who[f.source.kind] ?? f.source.kind;
  return `${base} · ${ago(f.observedAt, now)}`;
}

export function ago(at: Iso, now: Iso): string {
  const m = Math.round((Date.parse(now) - Date.parse(at)) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return d === 1 ? 'yesterday' : `${d} days ago`;
}
