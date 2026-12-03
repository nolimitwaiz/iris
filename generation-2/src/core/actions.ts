/**
 * Tool access, rethought.
 *
 * The old system had 29 tools that could write anywhere and a regex that guessed which to
 * run. Here every capability declares exactly what it can touch (its effect class), and
 * the runtime enforces the lifecycle:
 *
 *   read, draft     run immediately; a draft's receipt is the hash of the text it produced
 *   local           runs on this device (reminder, calendar file); receipt = local effect
 *   external        always waits for the person's approval, then needs a connector. With no
 *                   connector (offline, no keys) it becomes `blocked` with the artifact ready
 *                   for the person to send themselves, and only their confirmation closes it.
 *
 * `done` is unreachable without a receipt of the right kind. That one rule is what makes
 * "I've alerted your care team" impossible unless it happened.
 */
import { sha256 } from './hash.ts';
import type { Ledger, AssertInput } from './ledger.ts';
import type { Store } from './store.ts';
import type { Action, Artifact, Commitment, EffectClass, Iso, Receipt } from './types.ts';

export interface CapabilityContext { store: Store; ledger: Ledger; now: Iso }

export interface CapabilityResult {
  artifact?: { kind: Artifact['kind']; title: string; body: string; factRefs?: string[] };
  facts?: AssertInput[];
  commitments?: Array<Omit<Commitment, 'id' | 'createdAt' | 'status'>>;
  localEffect?: string;      // description of what changed on the device
}

export interface Capability {
  name: string;
  effect: EffectClass;
  /** External things the person does themselves (a phone call). Never "approved"; only confirmed. */
  byPerson?: boolean;
  summary: string;
  title(args: Record<string, unknown>): string;
  /** For read/draft/local: produce the result. For external: produce what will be sent. */
  run(args: Record<string, unknown>, ctx: CapabilityContext): CapabilityResult;
}

/** A way to touch the outside world. None are configured by default. */
export interface Connector {
  name: string;
  handles: string[];                      // capability names
  available(): { ok: boolean; reason?: string };
  send(action: Action, artifact: Artifact | undefined): Promise<{ ref: string; detail?: string }>;
}

const RECEIPT_RULES: Record<EffectClass, Receipt['kind'][]> = {
  read: ['artifact_hash', 'local_effect'],
  draft: ['artifact_hash'],
  local: ['local_effect', 'user_confirmed'],
  external: ['connector', 'user_confirmed'],
};

export class Actions {
  private caps = new Map<string, Capability>();
  private connectors: Connector[] = [];
  private store: Store;
  private ledger: Ledger;

  constructor(store: Store, ledger: Ledger) { this.store = store; this.ledger = ledger; }

  register(...caps: Capability[]) { for (const c of caps) this.caps.set(c.name, c); }
  addConnector(c: Connector) { this.connectors.push(c); }
  capability(name: string) { return this.caps.get(name); }
  list() { return [...this.caps.values()]; }

  /** Propose an action. Non-external capabilities run immediately. */
  propose(capability: string, args: Record<string, unknown>, now: Iso, situationId?: string): Action {
    const cap = this.caps.get(capability);
    if (!cap) throw new Error(`unknown capability ${capability}`);
    const base: Action = {
      id: this.store.id('a'), capability, title: cap.title(args), effect: cap.effect, args,
      status: 'proposed', createdAt: now, updatedAt: now, situationId,
    };
    // Never create the same pending external action twice for one situation.
    const key = (x: Record<string, unknown>) => { const { onDone: _o, byPerson: _b, ...rest } = x; return JSON.stringify(rest); };
    const dup = this.store.all('actions').find(a => a.capability === capability && a.situationId === situationId &&
      ['proposed', 'awaiting_approval', 'blocked'].includes(a.status) && key(a.args) === key(args));
    if (dup) return dup;

    if (cap.effect === 'external') {
      const prepared = this.execute(cap, base, now);           // build the artifact to be sent
      if (cap.byPerson) {
        return this.store.put('actions', { ...prepared, status: 'blocked', receipt: undefined, updatedAt: now,
          args: { ...prepared.args, byPerson: true }, reason: 'You make this one. Tell me when it’s done and what they said.' });
      }
      return this.store.put('actions', { ...prepared, status: 'awaiting_approval', receipt: undefined, updatedAt: now });
    }
    return this.store.put('actions', this.execute(cap, base, now));
  }

  /** Person said yes to an external action. */
  async approve(id: string, now: Iso): Promise<Action> {
    const a = this.mustGet(id);
    if (a.status !== 'awaiting_approval' && a.status !== 'blocked') return a;
    const conn = this.connectors.find(c => c.handles.includes(a.capability));
    const avail = conn?.available() ?? { ok: false, reason: 'no connector configured on this device' };
    if (!conn || !avail.ok) {
      return this.store.put('actions', {
        ...a, status: 'blocked', updatedAt: now,
        reason: `Not sent: ${avail.reason}. The text is ready for you to send; tell me when you have.`,
      });
    }
    this.store.put('actions', { ...a, status: 'running', updatedAt: now });
    try {
      const art = a.artifactId ? this.store.get('artifacts', a.artifactId) : undefined;
      const r = await conn.send(a, art);
      return this.complete(id, { kind: 'connector', ref: r.ref, at: now, detail: r.detail }, now);
    } catch (e: any) {
      return this.store.put('actions', { ...a, status: 'failed', reason: String(e?.message ?? e), updatedAt: now });
    }
  }

  /** The person did it themselves ("I sent it", "I called them"). */
  confirmByPerson(id: string, note: string, now: Iso): Action {
    return this.complete(id, { kind: 'user_confirmed', ref: `you · ${now}`, at: now, detail: note }, now);
  }

  cancel(id: string, now: Iso): Action {
    const a = this.mustGet(id);
    return this.store.put('actions', { ...a, status: 'cancelled', updatedAt: now });
  }

  /** The only path to `done`. */
  complete(id: string, receipt: Receipt, now: Iso): Action {
    const a = this.mustGet(id);
    if (!RECEIPT_RULES[a.effect].includes(receipt.kind)) {
      throw new Error(`receipt ${receipt.kind} cannot complete a ${a.effect} action`);
    }
    return this.store.put('actions', { ...a, status: 'done', receipt, updatedAt: now, reason: undefined });
  }

  /** Is there evidence that something of this kind actually happened? */
  receiptedLike(pred: (a: Action) => boolean): Action[] {
    return this.store.all('actions').filter(a => a.status === 'done' && a.receipt && pred(a));
  }

  private execute(cap: Capability, a: Action, now: Iso): Action {
    const ctx: CapabilityContext = { store: this.store, ledger: this.ledger, now };
    let res: CapabilityResult;
    try { res = cap.run(a.args, ctx); } catch (e: any) {
      return { ...a, status: 'failed', reason: String(e?.message ?? e) };
    }
    for (const f of res.facts ?? []) this.ledger.assert({ ...f, situationId: f.situationId ?? a.situationId }, now);
    for (const c of res.commitments ?? []) {
      this.store.put('commitments', { ...c, id: this.store.id('c'), createdAt: now, status: 'open', situationId: c.situationId ?? a.situationId });
    }
    let out: Action = { ...a };
    if (res.artifact) {
      const hash = sha256(res.artifact.body);
      const art = this.store.put('artifacts', {
        id: this.store.id('d'), kind: res.artifact.kind, title: res.artifact.title, body: res.artifact.body,
        hash, createdAt: now, factRefs: res.artifact.factRefs ?? [],
      });
      out.artifactId = art.id;
      if (cap.effect === 'draft' || cap.effect === 'read') {
        out = { ...out, status: 'done', receipt: { kind: 'artifact_hash', ref: hash, at: now, detail: 'draft only; nothing was sent' } };
      }
    }
    if (cap.effect === 'local' && res.localEffect) {
      out = { ...out, status: 'done', receipt: { kind: 'local_effect', ref: res.localEffect, at: now } };
    }
    if (cap.effect === 'read' && out.status === 'proposed') {
      out = { ...out, status: 'done', receipt: { kind: 'local_effect', ref: 'read', at: now } };
    }
    return out;
  }

  private mustGet(id: string): Action {
    const a = this.store.get('actions', id);
    if (!a) throw new Error(`no action ${id}`);
    return a;
  }
}

/** Plain words for an action's state, used by the UI and by speech. Never overstates. */
export function statusWords(a: Action): string {
  if (a.args?.byPerson) {
    if (a.status === 'done') return 'done — you confirmed';
    if (a.status === 'blocked' || a.status === 'awaiting_approval') return 'script ready — you make the call';
  }
  switch (a.status) {
    case 'done':
      if (a.receipt?.kind === 'artifact_hash') return 'drafted — not sent';
      if (a.receipt?.kind === 'user_confirmed') return 'done — you confirmed';
      if (a.receipt?.kind === 'connector') return 'sent — confirmed by the other side';
      return 'done on this device';
    case 'awaiting_approval': return 'ready — needs your OK to send';
    case 'blocked': return 'ready for you to send — I can’t send it from here';
    case 'running': return 'sending…';
    case 'failed': return 'failed';
    case 'cancelled': return 'cancelled';
    default: return 'proposed';
  }
}
