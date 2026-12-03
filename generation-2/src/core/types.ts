/**
 * Iris 2 — shared contracts.
 *
 * Three rules hold the whole system together:
 *  1. Every number Iris says or shows comes from a Fact in the ledger, with provenance.
 *  2. No action is ever described as done without a Receipt.
 *  3. Every promise any party makes (Iris, clinic, insurer, pharmacy, the patient) is a
 *     Commitment with a due time, and the agenda follows up on it.
 *
 * Everything here is plain data, so the same engine runs on a server, in a browser tab
 * with no network, or on a phone.
 */

export type Iso = string;
export type Id = string;
export type Value = number | string | boolean | null;

// ── Provenance ──────────────────────────────────────────────────────────────

/** Who the information came from. The UI shows this on every value. */
export type SourceKind =
  | 'patient'      // the person told Iris
  | 'device'       // a scale, cuff, watch
  | 'document'     // a photographed or pasted bill, EOB, letter, label
  | 'record'       // an imported health record
  | 'institution'  // clinic, insurer, pharmacy told the patient (relayed)
  | 'clinician'    // the care team, e.g. care-plan thresholds
  | 'agent'        // Iris derived it (always labelled as derived)
  | 'knowledge';   // a bundled reference, e.g. a statutory deadline

export interface Provenance {
  kind: SourceKind;
  ref?: Id;        // utterance, document, or derivation id
  label?: string;  // human words: "your scale", "your EOB from Aetna"
}

// ── Ledger ──────────────────────────────────────────────────────────────────

/**
 * How an attribute behaves over time.
 *  state  — one current value; a newer observation retires the older one
 *  series — observations accumulate (weights, blood pressures)
 *  set    — membership changes (active medications)
 */
export type AttrKind = 'state' | 'series' | 'set';

export interface Fact {
  id: Id;
  subject: string;     // 'me', or an object id such as 'bill:er-march'
  attr: string;        // 'weight', 'bill.patient_owes', 'med.active'
  value: Value;
  unit?: string;
  observedAt: Iso;     // when it was true in the world
  recordedAt: Iso;     // when Iris learned it
  source: Provenance;
  confidence: number;  // extraction confidence, 0..1; not a clinical probability
  situationId?: Id;
  supersedes?: Id[];
  retiredBy?: Id;
  retiredReason?: 'superseded' | 'corrected' | 'removed';
}

export interface Contradiction {
  id: Id;
  subject: string;
  attr: string;
  factIds: [Id, Id];
  openedAt: Iso;
  resolvedBy?: Id;
}

// ── Actions, capabilities and receipts ──────────────────────────────────────

/**
 * What an action can touch. This is the whole permission model.
 *  read     — look at the ledger or bundled knowledge
 *  draft    — produce an artifact (letter, script, summary); nothing leaves the device
 *  local    — change something on the device (reminder, calendar file, log)
 *  external — touch the outside world (send, call, submit); needs approval AND a connector
 */
export type EffectClass = 'read' | 'draft' | 'local' | 'external';

export type ActionStatus =
  | 'proposed'           // Iris thinks this should happen
  | 'awaiting_approval'  // needs the person's yes
  | 'running'
  | 'done'               // only with a Receipt
  | 'blocked'            // cannot run here (no connector, offline); reason given
  | 'failed'
  | 'cancelled';

export interface Receipt {
  kind:
    | 'artifact_hash'   // a draft exists; content hash proves which text
    | 'local_effect'    // a reminder or calendar entry was written on this device
    | 'connector'       // an external system acknowledged it
    | 'user_confirmed'; // the person told Iris they did it themselves
  ref: string;
  at: Iso;
  detail?: string;
}

export interface Action {
  id: Id;
  capability: string;
  title: string;
  effect: EffectClass;
  args: Record<string, unknown>;
  status: ActionStatus;
  createdAt: Iso;
  updatedAt: Iso;
  situationId?: Id;
  artifactId?: Id;
  receipt?: Receipt;
  reason?: string;     // why blocked / failed
}

export interface Artifact {
  id: Id;
  kind: 'letter' | 'script' | 'summary' | 'message' | 'calendar' | 'checklist';
  title: string;
  body: string;
  hash: string;
  createdAt: Iso;
  factRefs: Id[];      // facts the text was built from
}

// ── Commitments ─────────────────────────────────────────────────────────────

export type CommitmentStatus = 'open' | 'kept' | 'broken' | 'cancelled';

export interface Commitment {
  id: Id;
  owner: string;       // 'iris' | 'me' | 'Dr. Patel’s office' | 'Aetna' | 'CVS'
  what: string;
  due: Iso;
  createdAt: Iso;
  status: CommitmentStatus;
  source: Provenance;
  situationId?: Id;
  hard?: boolean;      // a legal or plan deadline, not a courtesy
  followUp?: { capability: string; args: Record<string, unknown> };
}

// ── Situations and the decision kernel ──────────────────────────────────────

/** An open problem thread: one bill, one denial, one refill, one day of a care plan. */
export interface Situation {
  id: Id;
  kind: string;            // key into the situation library
  title: string;
  subject: string;         // ledger subject this situation is about
  openedAt: Iso;
  status: 'open' | 'resolved' | 'dormant';
  observed: Record<string, string>;  // evidence source id → outcome already applied
  asked: string[];                   // evidence ids already asked (never ask twice)
  lastDecision?: Decision;
}

export interface Decision {
  kind: 'act' | 'ask' | 'wait';
  choice: string;              // terminal action id, or evidence source id
  expectedLoss: number;
  certified: boolean;          // bounds proved this choice optimal within the model
  depth: number;               // lookahead used
  alternatives: Array<{ choice: string; kind: 'act' | 'ask'; lower: number; upper: number }>;
  belief: Record<string, number>;
  /** For questions: expected loss of acting now vs after asking. */
  valueOfAsking?: { now: number; after: number };
}

// ── Generative UI ───────────────────────────────────────────────────────────

/**
 * A Surface is the unit of interface. Blocks reference ledger ids rather than carrying
 * numbers, so the renderer can always show where a value came from, and a validator can
 * reject any surface that mentions something that does not exist.
 */
export type AnswerSpec =
  | { kind: 'yesno' }
  | { kind: 'number'; unit?: string; min?: number; max?: number }
  | { kind: 'choice'; options: Array<{ value: string; label: string }> }
  | { kind: 'date' }
  | { kind: 'money' }
  | { kind: 'document'; docKind: string }
  | { kind: 'text' };

export type Block =
  | { t: 'say'; text: string; refs?: Id[] }
  | { t: 'fact'; factId: Id; label?: string }
  | { t: 'trend'; subject: string; attr: string; days: number; label?: string }
  | { t: 'ask'; questionId: Id; situationId: Id; prompt: string; answer: AnswerSpec; why?: string }
  | { t: 'belief'; situationId: Id }
  | { t: 'action'; actionId: Id }
  | { t: 'artifact'; artifactId: Id }
  | { t: 'commitment'; commitmentId: Id }
  | { t: 'compare'; title: string; rows: Array<{ label: string; left?: Id; right?: Id; match: boolean | null }> }
  | { t: 'alert'; level: 'emergency' | 'plan' | 'deadline'; text: string; call?: '911' | '988' }
  | { t: 'choices'; options: Array<{ label: string; say: string }> }
  | { t: 'timeline'; situationId: Id };

export interface Surface {
  id: Id;
  situationId?: Id;
  title: string;
  tone: 'calm' | 'attention' | 'urgent';
  blocks: Block[];
  createdAt: Iso;
}

// ── Turns ───────────────────────────────────────────────────────────────────

export interface TurnInput {
  text?: string;
  answer?: { questionId: Id; value: Value };
  document?: { text: string; kind?: string; label?: string };
  now?: Iso;
}

/** Everything a renderer needs to resolve the ids in a set of surfaces, so it can stay stateless. */
export interface Refs {
  facts: Record<Id, Fact & { provenance: string; label: string }>;
  actions: Record<Id, Action & { words: string }>;
  artifacts: Record<Id, Artifact>;
  commitments: Record<Id, Commitment & { dueWords: string }>;
  situations: Record<Id, Situation & { hypotheses: Array<{ id: string; label: string; p: number }> }>;
  trends: Record<string, Array<{ at: Iso; value: number; factId: Id }>>;   // key `${subject}|${attr}|${days}`
}

/** One spoken line, pointing at the block it voices, so the screen can follow the voice. */
export interface SpokenLine { surfaceId: Id; block: number; text: string }

export interface TurnOutput {
  surfaces: Surface[];
  speech: string;           // the spoken projection of the surfaces, derived, never written separately
  spoken: SpokenLine[];
  refs: Refs;
  mode: 'offline' | 'llm';
  trace: Array<{ stage: string; ms: number; detail?: string }>;
}
