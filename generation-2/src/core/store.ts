/**
 * Append-only store. Every mutation is a `put` of a whole row into a table, appended to a
 * log. Replaying the log rebuilds state exactly, so any answer Iris gave can be audited by
 * replaying to that moment. Persistence is an adapter: JSONL on a server, localStorage in
 * a browser tab, nothing at all in tests.
 */
import type { Action, Artifact, Commitment, Contradiction, Fact, Situation, Iso, Id } from './types.ts';

export interface Utterance { id: Id; at: Iso; text: string; from: 'patient' | 'iris' }
export interface DocumentRec { id: Id; at: Iso; kind: string; label: string; text: string; fields: Record<string, string> }
export interface Setting { id: Id; value: unknown }

export interface Tables {
  facts: Fact;
  contradictions: Contradiction;
  actions: Action;
  artifacts: Artifact;
  commitments: Commitment;
  situations: Situation;
  utterances: Utterance;
  documents: DocumentRec;
  settings: Setting;
}
export type TableName = keyof Tables;

export interface LogRecord { seq: number; table: TableName; row: { id: Id } }

export interface Persistence {
  load(): LogRecord[];
  append(rec: LogRecord): void;
}

export const memoryPersistence = (): Persistence => ({ load: () => [], append: () => {} });

const TABLES: TableName[] = [
  'facts', 'contradictions', 'actions', 'artifacts', 'commitments',
  'situations', 'utterances', 'documents', 'settings',
];

export class Store {
  private tables = new Map<TableName, Map<Id, any>>();
  private seq = 0;
  private counters = new Map<string, number>();
  readonly log: LogRecord[] = [];
  private persistence: Persistence;

  constructor(persistence: Persistence = memoryPersistence()) {
    this.persistence = persistence;
    for (const t of TABLES) this.tables.set(t, new Map());
    for (const rec of persistence.load()) this.apply(rec, false);
  }

  private apply(rec: LogRecord, persist: boolean) {
    this.tables.get(rec.table)!.set(rec.row.id, rec.row);
    this.seq = Math.max(this.seq, rec.seq);
    // keep id counters ahead of replayed ids so new ids never collide
    const m = /^([a-z]+)(\d+)$/.exec(rec.row.id);
    if (m) this.counters.set(m[1], Math.max(this.counters.get(m[1]) ?? 0, Number(m[2])));
    this.log.push(rec);
    if (persist) this.persistence.append(rec);
  }

  id(prefix: string): Id {
    const n = (this.counters.get(prefix) ?? 0) + 1;
    this.counters.set(prefix, n);
    return `${prefix}${n}`;
  }

  put<T extends TableName>(table: T, row: Tables[T]): Tables[T] {
    const copy = structuredClone(row);
    this.apply({ seq: ++this.seq, table, row: copy }, true);
    return copy;
  }

  get<T extends TableName>(table: T, id: Id): Tables[T] | undefined {
    return this.tables.get(table)!.get(id);
  }

  all<T extends TableName>(table: T): Tables[T][] {
    return [...this.tables.get(table)!.values()];
  }

  setting<V>(id: string, fallback: V): V {
    const s = this.get('settings', id);
    return s ? (s.value as V) : fallback;
  }

  setSetting(id: string, value: unknown) {
    this.put('settings', { id, value });
  }

  /** Full state for clients and for the offline brain to persist. */
  snapshot() {
    const out: Record<string, unknown[]> = {};
    for (const t of TABLES) out[t] = this.all(t);
    return out;
  }
}
