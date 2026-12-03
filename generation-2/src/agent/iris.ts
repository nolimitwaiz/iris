/**
 * Iris 2 — the agent.
 *
 * One turn:
 *   safety floor (fixed public warning signs, never deliberates)
 *   → understand (offline parse; optional model enrichment)
 *   → write the ledger (measurements, stated changes, symptoms, documents, promises)
 *   → route to situations (open problem threads)
 *   → for each: observe what the ledger already knows, then the decision kernel picks
 *     act / ask one question / wait, by expected loss
 *   → actions (drafts run now; anything external waits for a yes and a receipt)
 *   → compose surfaces, check every claim and number, derive speech from the same blocks
 *
 * Runs with no network and no keys. Same file runs in Node and in a browser tab.
 */
import { Store, memoryPersistence } from '../core/store.ts';
import type { Persistence } from '../core/store.ts';
import { Ledger } from '../core/ledger.ts';
import { Actions } from '../core/actions.ts';
import { checkClaims, repair } from '../core/claims.ts';
import { decide, update } from '../kernel/kernel.ts';
import type { Belief } from '../kernel/kernel.ts';
import { parse, readAnswer } from '../language/nlu.ts';
import type { Parse } from '../language/nlu.ts';
import { readDocument } from '../language/documents.ts';
import type { LanguageModel } from '../language/llm.ts';
import { RED_FLAGS, DEFAULT_HF_PLAN, DEADLINES } from '../knowledge/rules.ts';
import type { CarePlan } from '../knowledge/rules.ts';
import { CAPABILITIES } from '../capabilities/index.ts';
import { SITUATIONS } from '../situations/index.ts';
import type { SituationDef, SitCtx, ActOutcome } from '../situations/framework.ts';
import { resolveRefs, speak, dueWords } from '../ui/compose.ts';
import type { Block, Id, Iso, Situation, Surface, TurnInput, TurnOutput, Value, Action } from '../core/types.ts';
import type { DocumentRec } from '../core/store.ts';
import type { Connector } from '../core/actions.ts';

export interface IrisOptions {
  persistence?: Persistence;
  model?: LanguageModel;
  plan?: CarePlan;
  clock?: () => Iso;
  connectors?: Connector[];
  situations?: SituationDef[];
}

interface Pending { questionId: Id; situationId: Id; sourceId: string; kind: string; options?: Array<{ value: string; label: string }> }

export class Iris {
  readonly store: Store;
  readonly ledger: Ledger;
  readonly actions: Actions;
  readonly defs = new Map<string, SituationDef>();
  model?: LanguageModel;
  private clock: () => Iso;

  constructor(opts: IrisOptions = {}) {
    this.store = new Store(opts.persistence ?? memoryPersistence());
    this.ledger = new Ledger(this.store);
    this.actions = new Actions(this.store, this.ledger);
    this.actions.register(...CAPABILITIES);
    for (const c of opts.connectors ?? []) this.actions.addConnector(c);
    for (const d of opts.situations ?? SITUATIONS) this.defs.set(d.kind, d);
    this.model = opts.model;
    this.clock = opts.clock ?? (() => new Date().toISOString());
    if (opts.plan) this.store.setSetting('plan', opts.plan);
  }

  get plan(): CarePlan { return this.store.setting<CarePlan>('plan', DEFAULT_HF_PLAN); }
  get mode(): 'offline' | 'llm' { return this.model ? 'llm' : 'offline'; }

  // ── public operations ─────────────────────────────────────────────────────

  async turn(input: TurnInput): Promise<TurnOutput> {
    const now = input.now ?? this.clock();
    const t0 = performance.now();
    const trace: TurnOutput['trace'] = [];
    const mark = (stage: string, detail?: string) => trace.push({ stage, ms: Math.round((performance.now() - t0) * 10) / 10, detail });
    const surfaces: Surface[] = [];

    // 1. document
    if (input.document) {
      surfaces.push(...this.ingestDocument(input.document.text, input.document.kind, input.document.label, now));
      mark('document');
    }

    // 2. structured answer to a pending question
    if (input.answer) {
      surfaces.push(...this.answer(input.answer.questionId, input.answer.value, now));
      mark('answer');
    }

    if (input.text) {
      const text = input.text.trim();
      this.store.put('utterances', { id: this.store.id('u'), at: now, text, from: 'patient' });

      // 3. safety floor — fixed script, before anything else, never personalised
      const flags = RED_FLAGS.filter(f => f.pattern.test(text));
      if (flags.length) {
        surfaces.push(this.surface('Important', 'urgent', flags.map(f => ({ t: 'alert' as const, level: 'emergency' as const, text: f.say, call: f.call })), now));
        mark('safety', flags.map(f => f.id).join(','));
      }

      // 4. understand
      let p = parse(text, now);
      mark('understand', 'offline parser');

      // 5. is this the answer to the question we just asked?
      const pending = this.store.setting<Pending | null>('pending', null);
      const asAnswer = pending ? this.textAsAnswer(text, pending, p, now) : undefined;
      if (pending && asAnswer !== undefined) {
        surfaces.push(...this.answer(pending.questionId, asAnswer, now));
        mark('answer', pending.sourceId);
      } else {
        // 6. write what was said into the ledger
        const written = this.writeParse(p, now);
        mark('ledger', `${written} facts`);
        if (p.intents.includes('did_it')) surfaces.push(...this.personDidIt(now));

        // "did you book it?" is answered from the action record, never from memory of the chat
        if (p.intents.includes('action_status') && !p.intents.includes('did_it')) {
          surfaces.push(this.actionStatus(now));
          return this.output(surfaces, now, trace, t0);
        }

        // 7. route
        let routed = this.route(p, now);
        if (!routed.length && this.model && !flags.length) {
          try {
            const extra = await this.model.understand(text, now);
            const added: Parse = {
              ...p, intents: [], measures: [], deltas: [],
              symptoms: (extra.symptoms ?? []).filter(s => !p.symptoms.includes(s)),
              meds: [], otc: [], commitments: (extra.commitments ?? []).filter(c => c?.owner && c?.what && c?.due),
            };
            this.writeParse(added, now, true);
            p = mergeParse(p, extra);
            routed = this.route(p, now, extra.topic);
            mark('understand', `model: ${this.model.name}`);
          } catch (e: any) { mark('understand', `model failed: ${e?.message ?? e}`); }
        }
        // the person moved on to something new: their new topic gets the next question, and the
        // unanswered one goes back in the queue (it will be asked again once this settles)
        const stale = this.store.setting<Pending | null>('pending', null);
        if (stale && routed.length && routed[0].id !== stale.situationId) {
          const old = this.store.get('situations', stale.situationId);
          if (old) this.store.put('situations', { ...old, asked: old.asked.filter(a => a !== stale.sourceId) });
          this.store.setSetting('pending', null);
        }
        for (const sit of routed) {
          const askedAlready = this.store.setting<Pending | null>('pending', null)?.situationId;
          surfaces.push(...this.run(sit, now, p, !askedAlready || askedAlready === sit.id));
        }
        mark('decide', routed.map(s => {
          const d = this.store.get('situations', s.id)?.lastDecision;
          return d ? `${s.kind}:${d.kind} ${d.choice}${d.certified ? ' (certified)' : ''}` : `${s.kind}:act`;
        }).join(' · '));

        // 8. promises the person relayed or made
        const newCommitments = this.store.all('commitments').filter(c => c.createdAt === now && c.source.kind !== 'agent' && c.source.kind !== 'knowledge');
        if (newCommitments.length && !routed.length) {
          surfaces.push(this.surface('I’ll keep track of that', 'calm', [
            { t: 'say', text: newCommitments.length === 1 ? 'Got it — I’ll follow up if it doesn’t happen.' : 'Got it — I’ll follow up on each of these.' },
            ...newCommitments.map(c => ({ t: 'commitment' as const, commitmentId: c.id })),
          ], now));
        }

        // 9. plain information ("I'm on lisinopril and furosemide") is acknowledged, not ignored
        const learned = this.store.all('facts').filter(f => f.recordedAt === now && f.source.kind === 'patient' && !f.retiredBy);
        if (!routed.length && !flags.length && !newCommitments.length && !surfaces.length && learned.length && !p.intents.includes('action_status')) {
          const meds = learned.filter(f => f.attr === 'med.active').map(f => String(f.value));
          surfaces.push(this.surface('Noted', 'calm', [
            { t: 'say', text: meds.length ? `Added ${meds.join(' and ')} to your medicine list.` : 'Noted — it’s in your record.' },
            ...learned.map(f => ({ t: 'fact' as const, factId: f.id })),
          ], now));
        }

        // 10. everything else
        if (!routed.length && !flags.length && !newCommitments.length && !surfaces.length) {
          surfaces.push(...await this.conversation(p, now));
        }
      }
    }
    return this.output(surfaces, now, trace, t0);
  }

  /** Approve, confirm or cancel an action. */
  async act(id: Id, op: 'approve' | 'confirm' | 'cancel', note = '', nowIn?: Iso): Promise<TurnOutput> {
    const now = nowIn ?? this.clock();
    const t0 = performance.now();
    let a: Action;
    if (op === 'approve') a = await this.actions.approve(id, now);
    else if (op === 'confirm') a = this.actions.confirmByPerson(id, note || 'you told me you did it', now);
    else a = this.actions.cancel(id, now);
    const blocks: Block[] = [{ t: 'action', actionId: a.id }];
    if (a.status === 'done') blocks.push(...this.startClocks(a, now));
    if (a.status === 'done' && a.receipt?.kind === 'user_confirmed') blocks.unshift({ t: 'say', text: 'Marked done — you confirmed it. I’ll watch for the reply.' });
    if (a.status === 'blocked') blocks.unshift({ t: 'say', text: a.reason ?? 'I can’t send this from here.' });
    if (a.artifactId) blocks.push({ t: 'artifact', artifactId: a.artifactId });
    return this.output([this.surface(a.title, 'calm', blocks, now, a.situationId)], now, [{ stage: 'act', ms: 0, detail: `${op} → ${a.status}` }], t0);
  }

  /** Proactive pass: overdue promises, upcoming deadlines, reminders, the daily check-in. */
  async tick(nowIn?: Iso): Promise<TurnOutput> {
    const now = nowIn ?? this.clock();
    const t0 = performance.now();
    const surfaces: Surface[] = [];
    const nudged = this.store.setting<Record<string, Iso>>('nudged', {});
    const dayAgo = (iso?: Iso) => !iso || Date.parse(now) - Date.parse(iso) > 20 * 3600_000;

    for (const c of this.store.all('commitments').filter(c => c.status === 'open')) {
      const due = Date.parse(c.due);
      const left = due - Date.parse(now);
      if (c.owner === 'iris') {
        if (left <= 0) {
          this.store.put('commitments', { ...c, status: 'kept' });
          surfaces.push(this.surface('Reminder', 'calm', [{ t: 'say', text: c.what.replace(/^remind you: /, 'Reminder: ') }], now, c.situationId));
        }
        continue;
      }
      if (!dayAgo(nudged[c.id])) continue;
      if (c.owner !== 'me' && left < 0) {
        nudged[c.id] = now;
        const act = this.actions.propose('call.script', { to: c.owner, purpose: 'follow_up', what: c.what, due: dueWords(c.due, now).replace('overdue — was due ', '') }, now, c.situationId);
        const owner = c.owner.charAt(0).toUpperCase() + c.owner.slice(1);
        surfaces.push(this.surface(`Following up: ${owner}`, 'attention', [
          { t: 'say', text: `${owner} said they would ${c.what.replace(/\bme\b/g, 'you')}. That was due and I haven’t seen it happen. If they’ve done it, tell me; otherwise here is what to say.` },
          { t: 'commitment', commitmentId: c.id }, { t: 'action', actionId: act.id }, ...(act.artifactId ? [{ t: 'artifact' as const, artifactId: act.artifactId }] : []),
        ], now, c.situationId));
      } else if (c.owner === 'me' && left < (c.hard ? 14 : 2) * 86400_000) {
        nudged[c.id] = now;
        surfaces.push(this.surface(c.hard ? 'Deadline coming up' : 'Coming up', c.hard ? 'attention' : 'calm', [
          ...(c.hard ? [{ t: 'alert' as const, level: 'deadline' as const, text: `${c.what} — ${dueWords(c.due, now)}.` }] : []),
          { t: 'commitment', commitmentId: c.id },
        ], now, c.situationId));
      }
    }
    this.store.setSetting('nudged', nudged);

    // daily care-plan check-in, once a morning, only if the person uses a care plan
    const hour = new Date(now).getHours();
    const lastCheck = this.store.setting<Iso | null>('checkin.last', null);
    const usesPlan = this.store.all('situations').some(s => s.kind === 'careplan');
    if (usesPlan && hour >= 7 && dayAgo(lastCheck ?? undefined) && !this.ledger.series('me', 'weight', 0.6, now).length) {
      this.store.setSetting('checkin.last', now);
      const sit = this.openSituation(this.defs.get('careplan')!, now, undefined, undefined, 'me');
      surfaces.push(...this.run(sit, now));
    }
    return this.output(surfaces, now, [{ stage: 'tick', ms: 0, detail: `${surfaces.length} surfaces` }], t0);
  }

  /** The standing home view: open problems, what others owe you, what you owe. */
  home(nowIn?: Iso): TurnOutput {
    const now = nowIn ?? this.clock();
    const open = this.store.all('situations').filter(s => s.status === 'open');
    const commitments = this.store.all('commitments').filter(c => c.status === 'open' && c.owner !== 'iris')
      .sort((a, b) => Date.parse(a.due) - Date.parse(b.due));
    const waitingOnYou = this.store.all('actions').filter(a => a.effect === 'external' && (a.status === 'awaiting_approval' || a.status === 'blocked'))
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
    const blocks: Block[] = waitingOnYou.map(a => ({ t: 'action' as const, actionId: a.id }));
    if (!open.length && !commitments.length && !waitingOnYou.length) {
      blocks.push({ t: 'say', text: 'Nothing open. Tell me about a bill, a denial, a refill, an appointment, your records, or how you’re feeling today.' });
    }
    for (const s of open) blocks.push({ t: 'belief', situationId: s.id });
    for (const c of commitments) blocks.push({ t: 'commitment', commitmentId: c.id });
    const weights = this.ledger.series('me', 'weight', 14, now);
    if (weights.length) blocks.push({ t: 'trend', subject: 'me', attr: 'weight', days: 14, label: 'Weight, last 14 days' });
    return this.output([this.surface('Home', 'calm', blocks, now)], now, [], performance.now());
  }

  // ── understanding → ledger ────────────────────────────────────────────────

  private writeParse(p: Parse, now: Iso, fromModel = false): number {
    let n = 0;
    const src = { kind: 'patient' as const, label: fromModel ? 'you said (read by the language model)' : undefined };
    if (p.intents.includes('correction') && p.measures.length) {
      for (const m of p.measures) {
        const last = this.ledger.current('me', m.attr);
        if (last && last.source.kind === 'patient' && Date.parse(now) - Date.parse(last.recordedAt) < 3 * 3600_000) {
          this.ledger.correct(last.id, m.value, src, now); n++;
        } else { this.ledger.assert({ attr: m.attr, value: m.value, unit: m.unit, source: src }, now); n++; }
      }
    } else {
      for (const m of p.measures) { this.ledger.assert({ attr: m.attr, value: m.value, unit: m.unit, source: src }, now); n++; }
    }
    for (const d of p.deltas) {
      this.ledger.assert({ attr: d.hours === 24 ? 'weight.change_1d' : 'weight.change_7d', value: d.value, unit: 'lb', source: src }, now); n++;
    }
    for (const s of p.symptoms) {
      if (s === 'pain' && !/\b(swell|breath)/i.test(p.text)) { /* generic pain is logged, not interpreted */ }
      this.ledger.assert({ attr: 'symptom', value: s, source: src }, now); n++;
    }
    if (/\b(i('?m| am) on|i take|i'?m taking|prescribed|started (on|taking)?|my meds are)\b/i.test(p.text)) {
      for (const m of p.meds) { this.ledger.assert({ attr: 'med.active', value: m.toLowerCase(), source: src }, now); n++; }
    }
    for (const c of p.commitments) {
      this.store.put('commitments', {
        id: this.store.id('c'), owner: c.owner, what: c.what, due: c.due, createdAt: now, status: 'open',
        source: { kind: c.owner === 'me' ? 'patient' : 'institution', label: c.owner === 'me' ? 'you said' : `you said ${c.owner} told you` },
      });
    }
    const name = /\b(?:my name is|call me|i'?m)\s+([A-Z][a-z]+)\b/.exec(p.text);
    if (name && !['Not', 'On', 'Taking', 'Fine', 'Okay', 'Ok', 'Good', 'Feeling', 'Still', 'Out', 'So'].includes(name[1])) this.store.setSetting('profile.name', name[1]);
    return n;
  }

  private ingestDocument(text: string, kind: string | undefined, label: string | undefined, now: Iso): Surface[] {
    const id = this.store.id('doc');
    const read = readDocument(text, now, kind, id);
    // which situation does it belong to?
    const def = [...this.defs.values()].find(d => d.docKinds?.includes(read.kind));
    const docRec: DocumentRec = { id, at: now, kind: read.kind, label: label ?? read.label, text, fields: read.fields };
    this.store.put('documents', docRec);
    if (!def) {
      for (const f of read.facts) this.ledger.assert({ ...f, subject: f.attr.startsWith('coverage.') || f.attr.startsWith('med.') || f.attr.startsWith('rx.') ? 'me' : 'me' }, now);
      return [this.surface(docRec.label, 'calm', [
        { t: 'say', text: `I read your ${read.kind.replace('_', ' ')} and saved ${Object.keys(read.fields).length} details from it.` },
      ], now)];
    }
    // attach an EOB to the most recent open bill, otherwise open a new situation
    let sit = this.store.all('situations').filter(s => s.kind === def.kind && s.status === 'open')
      .sort((a, b) => Date.parse(b.openedAt) - Date.parse(a.openedAt))
      .find(s => read.kind === 'eob' || read.kind === 'denial' || read.kind === 'rx_label' ? true : !this.docsFor(s).some(d => d.kind === read.kind));
    if (!sit) sit = this.openSituation(def, now, undefined, docRec);
    this.store.put('documents', { ...docRec, fields: { ...docRec.fields, situation: sit.id } });
    for (const f of read.facts) {
      const subj = f.attr.startsWith('bill.') || f.attr.startsWith('eob.') || f.attr.startsWith('denial.') ? sit.subject : 'me';
      this.ledger.assert({ ...f, subject: subj, situationId: sit.id }, now);
    }
    // any question waiting for exactly this document is now answered by it
    const pending = this.store.setting<Pending | null>('pending', null);
    if (pending?.situationId === sit.id) this.store.setSetting('pending', null);
    return this.run(this.store.get('situations', sit.id)!, now);
  }

  private docsFor(s: Situation): DocumentRec[] {
    return this.store.all('documents').filter(d => d.fields.situation === s.id).sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  }

  // ── situations and the kernel ─────────────────────────────────────────────

  private route(p: Parse, now: Iso, topic?: string): Situation[] {
    const scored = [...this.defs.values()]
      .map(d => ({ d, s: d.match(p) + (topic && topic === d.kind ? 0.6 : 0) }))
      .filter(x => x.s >= 0.6)
      .sort((a, b) => b.s - a.s)
      .slice(0, 2);
    return scored.map(({ d }) => {
      const subject = d.subject?.(p, undefined, String(this.store.all('situations').length + 1)) ?? 'me';
      const open = this.store.all('situations').filter(s => s.kind === d.kind && s.status === 'open')
        .sort((a, b) => Date.parse(b.openedAt) - Date.parse(a.openedAt));
      // a follow-up that doesn't name the thing ("can you book it for Friday") continues the latest one
      const generic = /(?:^|:)(?:\d+|a-visit|a visit)$/.test(subject);
      const existing = open.find(s => s.subject === subject) ??
        (generic || ['careplan', 'bill', 'denial'].includes(d.kind) ? open[0] : undefined);
      if (existing && d.kind === 'careplan' && Date.parse(now) - Date.parse(existing.openedAt) > 18 * 3600_000) {
        // yesterday's check is over; today's starts fresh
        this.store.put('situations', { ...existing, status: 'dormant' });
        return this.openSituation(d, now, p, undefined, subject);
      }
      return existing ?? this.openSituation(d, now, p, undefined, subject);
    });
  }

  private openSituation(def: SituationDef, now: Iso, p?: Parse, doc?: DocumentRec, subject?: string): Situation {
    const id = this.store.id('s');
    const subj = subject ?? def.subject?.(p, doc, id) ?? 'me';
    return this.store.put('situations', {
      id, kind: def.kind, title: def.title({ parse: p, doc }), subject: subj, openedAt: now,
      status: 'open', observed: {}, asked: [],
    });
  }

  private ctx(sit: Situation, now: Iso): SitCtx {
    return { sit, ledger: this.ledger, store: this.store, now, plan: this.plan, docs: this.docsFor(sit) };
  }

  private belief(def: SituationDef, sit: Situation): Belief {
    let b: Belief = { ...def.model!.prior };
    for (const [srcId, outcome] of Object.entries(sit.observed)) {
      const src = def.model!.evidence.find(e => e.id === srcId);
      if (!src) continue;
      try { b = update(b, src, outcome); } catch { /* impossible under every hypothesis: ignore that reading, keep prior */ }
    }
    return b;
  }

  /** Observe, decide, and either ask or act. */
  private run(sitIn: Situation, now: Iso, _p?: Parse, mayAsk = true): Surface[] {
    let sit = sitIn;
    const def = this.defs.get(sit.kind)!;
    if (!def.model) return [this.applyAct(def, sit, 'default', now)];

    const observed = { ...sit.observed };
    for (const e of def.model.evidence) {
      if (observed[e.id]) continue;
      const o = def.observe?.(e.id, this.ctx({ ...sit, observed }, now));
      if (o) observed[e.id] = o;
    }
    sit = this.store.put('situations', { ...sit, observed });
    const belief = this.belief(def, sit);
    const avail = def.model.evidence.filter(e => !sit.observed[e.id] && !sit.asked.includes(e.id));
    const decision = decide(def.model, belief, avail);
    sit = this.store.put('situations', { ...sit, lastDecision: decision });

    if (decision.kind === 'ask' && !mayAsk) {
      // one question at a time: this thread waits its turn and asks once the other is settled
      return [this.surface(sit.title, 'calm', [
        { t: 'say', text: 'I’ll come back to this one as soon as we’ve finished the question above.' },
        { t: 'belief', situationId: sit.id },
      ], now, sit.id)];
    }
    if (decision.kind === 'ask') {
      const src = def.model.evidence.find(e => e.id === decision.choice)!;
      const qid = `q-${sit.id}-${src.id}`;
      sit = this.store.put('situations', { ...sit, asked: [...sit.asked, src.id] });
      this.store.setSetting('pending', { questionId: qid, situationId: sit.id, sourceId: src.id, kind: src.answer.kind,
        options: src.answer.kind === 'choice' ? src.answer.options : undefined } satisfies Pending);
      const v = decision.valueOfAsking!;
      const why = `Asking first: the chance of choosing the wrong next step drops from ${pct(v.now)} to ${pct(Math.max(0, v.after - src.cost))}.`;
      const blocks: Block[] = [];
      const known = Object.keys(sit.observed).length;
      blocks.push({ t: 'ask', questionId: qid, situationId: sit.id, prompt: src.prompt, answer: src.answer, why });
      blocks.push({ t: 'belief', situationId: sit.id });
      blocks.push(...(def.blocks?.(this.ctx(sit, now)) ?? []));
      return [this.surface(sit.title, 'calm', blocks, now, sit.id)];
    }
    return [this.applyAct(def, sit, decision.choice, now)];
  }

  private applyAct(def: SituationDef, sit: Situation, terminal: string, now: Iso): Surface {
    const out: ActOutcome = def.act(terminal, this.ctx(sit, now));
    const blocks: Block[] = [];
    if (out.alert) blocks.push({ t: 'alert', level: out.alert.level, text: out.alert.text });
    blocks.push({ t: 'say', text: out.say, refs: out.refs });
    for (const id of out.refs ?? []) blocks.push({ t: 'fact', factId: id });
    const proposed: Action[] = [];
    for (const prop of out.propose ?? []) {
      const a = this.actions.propose(prop.capability, prop.args, now, sit.id);
      proposed.push(a);
      blocks.push({ t: 'action', actionId: a.id });
      if (a.artifactId) blocks.push({ t: 'artifact', artifactId: a.artifactId });
    }
    // commitments that only make sense once something is sent wait on that action
    const carrier = proposed.find(a => a.effect === 'external' && a.status !== 'done');
    const pendingClocks = (out.commitments ?? []).filter(c => c.whenSent);
    if (carrier && pendingClocks.length) {
      const onDone = pendingClocks.map(({ whenSent: _w, ...c }) => ({ ...c, days: (Date.parse(c.due) - Date.parse(now)) / 86400_000 }));
      this.store.put('actions', { ...this.store.get('actions', carrier.id)!, args: { ...carrier.args, onDone } });
    }
    for (const c of (out.commitments ?? []).filter(c => !c.whenSent || !carrier)) {
      const exists = this.store.all('commitments').find(x => x.situationId === sit.id && x.what === c.what && x.status === 'open');
      const { whenSent: _w, ...plain } = c;
      const row = exists ?? this.store.put('commitments', { ...plain, id: this.store.id('c'), createdAt: now, status: 'open' });
      blocks.push({ t: 'commitment', commitmentId: row.id });
    }
    blocks.push(...(out.blocks ?? []));
    if (def.model) blocks.push({ t: 'belief', situationId: sit.id });
    blocks.push(...(def.blocks?.(this.ctx(sit, now)) ?? []));
    if (out.resolve) this.store.put('situations', { ...this.store.get('situations', sit.id)!, status: 'resolved' });
    const tone = out.alert?.level === 'plan' ? 'attention' : 'calm';
    return this.surface(sit.title, tone, blocks, now, sit.id);
  }

  // ── answers ───────────────────────────────────────────────────────────────

  private textAsAnswer(text: string, pending: Pending, p: Parse, now: Iso): Value | undefined {
    if (pending.kind === 'choice' && pending.options) {
      const low = text.toLowerCase();
      const hit = pending.options.find(o => low.includes(o.label.toLowerCase()) || low === o.value || low.includes(o.value.replace(/_/g, ' ')));
      if (hit) return hit.value;
      if (p.yesno !== undefined && pending.options.some(o => o.value === 'yes')) return p.yesno ? 'yes' : 'no';
      return undefined;
    }
    if (pending.kind === 'document') return p.yesno === false ? 'no_document' : undefined;
    const v = readAnswer(text, pending.kind, now);
    if (v === undefined) return undefined;
    // a long sentence that merely contains a number is a new topic, not an answer
    if (pending.kind === 'number' && text.split(/\s+/).length > 8 && !p.measures.length) return undefined;
    return v;
  }

  private answer(questionId: Id, value: Value, now: Iso): Surface[] {
    const m = /^q-(s\d+)-(.+)$/.exec(questionId);
    if (!m) return [];
    const sit = this.store.get('situations', m[1]);
    if (!sit) return [];
    const def = this.defs.get(sit.kind)!;
    const src = def.model?.evidence.find(e => e.id === m[2]);
    this.store.setSetting('pending', null);
    if (!src) return [];
    let outcome: string | undefined;
    if (value === 'no_document') outcome = 'unknown';
    else {
      const r = def.interpret?.(src.id, value, this.ctx(sit, now));
      if (r) {
        for (const f of r.facts ?? []) this.ledger.assert({ ...f, situationId: sit.id }, now);
        outcome = r.outcome;
      } else if (typeof value === 'boolean') outcome = value ? 'yes' : 'no';
      else outcome = String(value);
    }
    if (outcome && !src.outcomes.includes(outcome)) outcome = src.outcomes.includes('unknown') ? 'unknown' : undefined;
    const fresh = this.store.get('situations', sit.id)!;
    const next = this.store.put('situations', { ...fresh, observed: outcome ? { ...fresh.observed, [src.id]: outcome } : fresh.observed });
    const out = this.run(next, now);
    // this thread is settled for now; a thread that was waiting its turn may ask next
    if (!this.store.setting<Pending | null>('pending', null)) {
      const waiting = this.store.all('situations').find(s => s.status === 'open' && s.id !== sit.id &&
        s.lastDecision?.kind === 'ask' && !s.asked.includes(s.lastDecision.choice));
      if (waiting) out.push(...this.run(waiting, now));
    }
    return out;
  }

  private actionStatus(now: Iso): Surface {
    const external = this.store.all('actions').filter(a => a.effect === 'external' && a.status !== 'cancelled')
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)).slice(0, 4);
    if (!external.length) {
      return this.surface('Nothing in progress', 'calm', [{ t: 'say', text: 'I haven’t prepared or sent anything yet, so nothing has been booked, sent or confirmed.' }], now);
    }
    const done = external.filter(a => a.status === 'done' && (a.receipt?.kind === 'connector' || a.receipt?.kind === 'user_confirmed'));
    const text = done.length === external.length
      ? 'Here’s what’s been done, and how we know.'
      : `No — ${external.length - done.length === 1 ? 'that hasn’t' : 'those haven’t'} happened yet. Nothing is booked or sent until someone confirms it. Here’s exactly where things stand.`;
    return this.surface('Where things stand', 'calm', [{ t: 'say', text }, ...external.map(a => ({ t: 'action' as const, actionId: a.id }))], now);
  }

  private personDidIt(now: Iso): Surface[] {
    const waiting = this.store.all('actions').filter(a => a.effect === 'external' && (a.status === 'awaiting_approval' || a.status === 'blocked'))
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
    if (!waiting.length) return [];
    const a = this.actions.confirmByPerson(waiting[0].id, 'you told me you did it', now);
    return [this.surface(a.title, 'calm', [{ t: 'say', text: 'Marked done — you confirmed it.' }, { t: 'action', actionId: a.id }, ...this.startClocks(a, now)], now, a.situationId)];
  }

  /** Start the reply clocks that were waiting for this action to actually happen. */
  private startClocks(a: Action, now: Iso): Block[] {
    const pending = (a.args.onDone as Array<any> | undefined) ?? [];
    const blocks: Block[] = [];
    for (const c of pending) {
      const { days, ...rest } = c;
      const row = this.store.put('commitments', {
        ...rest, id: this.store.id('c'), createdAt: now, status: 'open',
        due: new Date(Date.parse(now) + days * 86400_000).toISOString(),
      });
      blocks.push({ t: 'commitment', commitmentId: row.id });
    }
    if (pending.length) this.store.put('actions', { ...this.store.get('actions', a.id)!, args: { ...a.args, onDone: [] } });
    return blocks;
  }

  // ── conversation that isn't a problem thread ──────────────────────────────

  private async conversation(p: Parse, now: Iso): Promise<Surface[]> {
    const name = this.store.setting<string>('profile.name', '');
    if (p.intents.includes('status') || p.intents.includes('agenda')) {
      const h = this.home(now);
      return [{ ...h.surfaces[0], title: 'Where things stand' }];
    }
    if (p.intents.includes('greet')) {
      const open = this.store.all('commitments').filter(c => c.status === 'open' && c.owner !== 'iris').length;
      return [this.surface('Hi', 'calm', [{ t: 'say', text: `Hi${name ? ` ${name}` : ''}. ${open ? `You have ${open === 1 ? 'one thing' : 'a few things'} open — ask me “what’s open” any time.` : 'What’s going on?'}` }], now)];
    }
    if (p.intents.includes('thanks')) return [this.surface('', 'calm', [{ t: 'say', text: 'Anytime.' }], now)];

    // "how's my weight been?" — answered from the ledger only, instantly, or not at all
    const asked = /\b(weight|blood pressure|\bbp\b|heart rate|pulse|sugar|glucose|oxygen)\b/i.exec(p.text);
    if (asked && /\b(trend|been|lately|how'?s|how is|what'?s|what is|going (up|down)|this week|history|chart|show)\b/i.test(p.text)) {
      const attr = /weight/i.test(asked[1]) ? 'weight' : /blood|bp/i.test(asked[1]) ? 'bp.systolic' : /heart|pulse/i.test(asked[1]) ? 'heart_rate' : /sugar|glucose/i.test(asked[1]) ? 'glucose' : 'spo2';
      const xs = this.ledger.series('me', attr, 14, now);
      const label = asked[1].toLowerCase().replace(/^bp$/, 'blood pressure');
      if (!xs.length) {
        const stated = attr === 'weight' ? (this.ledger.current('me', 'weight.change_7d') ?? this.ledger.current('me', 'weight.change_1d')) : undefined;
        const statedText = stated && typeof stated.value === 'number'
          ? ` The only thing I have is what you told me: ${stated.value > 0 ? 'up' : 'down'} ${Math.abs(stated.value as number)} lb ${stated.attr.endsWith('7d') ? 'this week' : 'since yesterday'}.` : '';
        return [this.surface(`Your ${label}`, 'calm', [
          { t: 'say', text: `I don’t have any ${label} readings yet, so I can’t show you a trend.${statedText} Tell me today’s number and I’ll start the chart.`, refs: stated ? [stated.id] : [] },
          ...(stated ? [{ t: 'fact' as const, factId: stated.id }] : []),
        ], now)];
      }
      const last = xs[xs.length - 1];
      const first = xs[0];
      const change = typeof last.value === 'number' && typeof first.value === 'number' && xs.length > 1 ? Math.round(((last.value as number) - (first.value as number)) * 10) / 10 : undefined;
      const text = xs.length === 1
        ? `I have one ${label} reading: ${last.value} ${last.unit ?? ''}. I need a few more days to show a trend.`
        : `From ${first.value} to ${last.value} ${last.unit ?? ''} over ${xs.length} readings${change !== undefined ? ` (${change > 0 ? 'up' : change < 0 ? 'down' : 'no change,'} ${Math.abs(change)})` : ''}.`;
      const changeFact = change !== undefined ? this.ledger.assert({ subject: 'derived', attr: `${attr}.change_window`, value: Math.abs(change), unit: last.unit, source: { kind: 'agent', label: 'Iris worked out from your readings' } }, now) : undefined;
      return [this.surface(`Your ${label}`, 'calm', [
        { t: 'say', text: text.replace(/\s+/g, ' ').trim(), refs: [first.id, last.id, ...(changeFact ? [changeFact.id] : [])] },
        { t: 'trend', subject: 'me', attr, days: 14, label: `${label[0].toUpperCase()}${label.slice(1)}, last 14 days` },
      ], now)];
    }
    if (this.model) {
      try {
        const context = this.contextForModel(now);
        const reply = await this.model.reply(p.text, context);
        return [this.surface('', 'calm', [{ t: 'say', text: reply.trim() }], now)];
      } catch { /* fall through to the offline answer */ }
    }
    return [this.surface('How I can help', 'calm', [
      { t: 'say', text: 'I work for you, not the hospital or the insurer. I can check a bill against your insurer’s statement, fight a denial, get a refill unstuck, prepare an appointment request, get your records, and run your daily care-plan check. I never say something is done unless it is.' },
      { t: 'choices', options: [
        { label: 'Check a bill', say: 'I got a medical bill I don’t understand' },
        { label: 'A claim was denied', say: 'my insurance denied a claim' },
        { label: 'Refill problem', say: 'I can’t get my refill' },
        { label: 'Daily check-in', say: 'daily check in' },
        { label: 'Get my records', say: 'I need a copy of my medical records' },
      ] },
    ], now)];
  }

  private contextForModel(now: Iso): string {
    const meds = this.ledger.members('me', 'med.active');
    const open = this.store.all('situations').filter(s => s.status === 'open').map(s => s.title);
    return [`Today: ${new Date(now).toDateString()}`, `Medicines on file: ${meds.join(', ') || 'none'}`, `Open problems: ${open.join('; ') || 'none'}`].join('\n');
  }

  // ── output ────────────────────────────────────────────────────────────────

  private surface(title: string, tone: Surface['tone'], blocks: Block[], now: Iso, situationId?: Id): Surface {
    return { id: this.store.id('v'), title, tone, blocks, createdAt: now, situationId };
  }

  private output(surfacesIn: Surface[], now: Iso, trace: TurnOutput['trace'], t0: number): TurnOutput {
    // emergency alerts first, always
    const surfaces = [...surfacesIn].sort((a, b) => (a.tone === 'urgent' ? -1 : 0) - (b.tone === 'urgent' ? -1 : 0));
    // claim check on every sentence we are about to say
    const allActions = this.store.all('actions');
    const allow = [
      ...this.plan.callIf.map(r => r.value ?? 0), ...Object.values(DEADLINES).map(d => d.days), 400, 4, 240, 120, 180,
    ];
    for (const s of surfaces) {
      for (const b of s.blocks) {
        if (b.t !== 'say') continue;
        const refFacts = (b.refs ?? []).map(id => this.ledger.get(id)).filter(Boolean) as any[];
        const issues = checkClaims(b.text, allActions, refFacts, allow);
        if (issues.length) {
          b.text = repair(b.text, issues);
          trace.push({ stage: 'claims', ms: 0, detail: issues.map(i => `${i.kind}: ${i.detail}`).join('; ') });
        }
      }
    }
    const refs = resolveRefs(surfaces, this.store, this.ledger, this.defs, now);
    const { speech, spoken } = speak(surfaces, refs);
    trace.push({ stage: 'total', ms: Math.round((performance.now() - t0) * 10) / 10 });
    return { surfaces, speech, spoken, refs, mode: this.mode, trace };
  }
}

function pct(x: number): string { return `${Math.round(Math.min(1, Math.max(0, x)) * 100)}%`; }

function mergeParse(p: Parse, extra: Partial<Parse>): Parse {
  const uniq = <T>(xs: T[]) => [...new Set(xs)];
  return {
    ...p,
    symptoms: uniq([...p.symptoms, ...(extra.symptoms ?? [])]),
    meds: uniq([...p.meds, ...(extra.meds ?? [])]),
    otc: uniq([...p.otc, ...(extra.otc ?? [])]),
  };
}

export function createIris(opts: IrisOptions = {}): Iris { return new Iris(opts); }
