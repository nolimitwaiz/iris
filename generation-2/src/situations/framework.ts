/**
 * A Situation definition = one kind of problem a patient runs into, written as data:
 *  - what could be going on (hypotheses about the state of the task, never a diagnosis)
 *  - what evidence would tell them apart, what each costs to get, and how likely each answer is
 *  - what each possible action costs if it turns out to be the wrong one
 *  - how to observe evidence for free from the ledger, and how to act
 *
 * The kernel does the rest. Adding a new problem means adding one of these, not new code
 * paths in the agent.
 */
import type { Ledger, AssertInput } from '../core/ledger.ts';
import type { Store, DocumentRec } from '../core/store.ts';
import type { Block, Commitment, Iso, Situation, Value } from '../core/types.ts';
import type { Model } from '../kernel/kernel.ts';
import type { Parse } from '../language/nlu.ts';
import type { CarePlan } from '../knowledge/rules.ts';

export interface SitCtx {
  sit: Situation;
  ledger: Ledger;
  store: Store;
  now: Iso;
  plan: CarePlan;
  /** Documents attached to this situation, newest first. */
  docs: DocumentRec[];
}

export interface Proposal { capability: string; args: Record<string, unknown> }

export interface ActOutcome {
  /** Plain sentences. Numbers must come from facts listed in `refs`. */
  say: string;
  refs?: string[];
  propose?: Proposal[];
  /**
   * `whenSent`: the clock only starts once the first external action here is actually done
   * (receipted). A reply cannot be overdue for a message that was never sent.
   */
  commitments?: Array<Omit<Commitment, 'id' | 'createdAt' | 'status'> & { whenSent?: boolean }>;
  alert?: { level: 'plan' | 'deadline'; text: string };
  blocks?: Block[];
  resolve?: boolean;
}

export interface SituationDef {
  kind: string;
  /** Short noun phrase for the home rail. */
  title(ctx: { parse?: Parse; doc?: DocumentRec }): string;
  /** 0..1: how strongly this utterance is about this kind of problem. */
  match(p: Parse): number;
  /** Document kinds that open or attach to this situation. */
  docKinds?: string[];
  /** Ledger subject for facts about this problem. Defaults to 'me'. */
  subject?(p: Parse | undefined, doc: DocumentRec | undefined, idHint: string): string;
  model?: Model;
  hypothesisLabels?: Record<string, string>;
  /** Free evidence from the ledger or documents. Undefined = not known yet. */
  observe?(sourceId: string, ctx: SitCtx): string | undefined;
  /** Turn the person's answer into an outcome, and any facts worth keeping. */
  interpret?(sourceId: string, value: Value, ctx: SitCtx): { outcome?: string; facts?: AssertInput[] };
  /** Called when the kernel settles on an action (or immediately if there is no model). */
  act(terminalId: string, ctx: SitCtx): ActOutcome;
  /** Standing display blocks for this situation (trends, comparisons). */
  blocks?(ctx: SitCtx): Block[];
}

/** Helpers for authoring likelihood tables tersely. */
export const row = (o: Record<string, number>) => o;
export const yesno = (pYes: number) => ({ yes: pYes, no: Number((1 - pYes).toFixed(6)) });
