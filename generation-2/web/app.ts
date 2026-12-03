/**
 * Iris 2 web client: bootstrap, engine selection (server · on-device · demo), the turn
 * loop, voice/screen sync, and the stable layout (pinned alerts, "now" column, home rail).
 */
import type { TurnInput, TurnOutput, Refs, Surface, SpokenLine } from '../src/core/types.ts';
import type { Hooks, ActOp } from './render.ts';
import type { OrbState } from './orb.ts';
import { renderSurface, refreshStatus, blockShell, commitmentEl, fmtDate, h } from './render.ts';
import { createOrb } from './orb.ts';
import { createVoice } from './voice.ts';
import { demoOutput, sampleFor } from './fixtures.ts';

document.documentElement.dataset.booted = '1';

// ── engines ─────────────────────────────────────────────────────────────────

type Mode = 'server' | 'device' | 'demo';

interface Engine {
  mode: Mode;
  label: string;
  detail: string;
  turn(input: TurnInput): Promise<TurnOutput>;
  act(id: string, op: ActOp, note?: string): Promise<TurnOutput>;
  tick(now?: string): Promise<TurnOutput>;
  home(): Promise<TurnOutput>;
  listen?(onOutput: (o: TurnOutput) => void, onStatus: (live: boolean) => void): () => void;
}

interface ServerInfo { mode: 'offline' | 'llm'; provider?: string; connectors?: string[] }

const msg = (e: unknown): string => (e instanceof Error ? e.message : String(e));

function emptyRefs(): Refs {
  return { facts: {}, actions: {}, artifacts: {}, commitments: {}, situations: {}, trends: {} };
}

/** Accept only something shaped like a TurnOutput; never invent content. */
function normalize(raw: unknown): TurnOutput {
  const o = raw as Partial<TurnOutput> | null;
  if (!o || typeof o !== 'object' || !Array.isArray(o.surfaces)) {
    throw new Error('The engine returned something that is not a TurnOutput.');
  }
  const r = (o.refs ?? {}) as Partial<Refs>;
  return {
    surfaces: o.surfaces,
    speech: typeof o.speech === 'string' ? o.speech : '',
    spoken: Array.isArray(o.spoken) ? o.spoken : [],
    mode: o.mode === 'llm' ? 'llm' : 'offline',
    trace: Array.isArray(o.trace) ? o.trace : [],
    refs: {
      facts: r.facts ?? {}, actions: r.actions ?? {}, artifacts: r.artifacts ?? {},
      commitments: r.commitments ?? {}, situations: r.situations ?? {}, trends: r.trends ?? {},
    },
  };
}

async function http(path: string, body?: unknown, timeoutMs = 60_000): Promise<unknown> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetch(path, body === undefined
      ? { signal: ctl.signal, headers: { accept: 'application/json' } }
      : { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(body), signal: ctl.signal });
    const text = await res.text();
    let data: unknown;
    try { data = text ? JSON.parse(text) : undefined; } catch { data = undefined; }
    if (!res.ok) {
      const err = (data as { error?: unknown } | undefined)?.error;
      throw new Error(`Server ${res.status}: ${typeof err === 'string' ? err : text.slice(0, 160) || res.statusText}`);
    }
    if (data === undefined) throw new Error(`${path} did not return JSON.`);
    return data;
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw new Error('The server took too long to answer.');
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

async function serverEngine(): Promise<Engine> {
  const info = await http('/api/info', undefined, 2500) as ServerInfo;
  if (!info || (info.mode !== 'offline' && info.mode !== 'llm')) throw new Error('/api/info is not an Iris server.');
  const provider = info.provider ?? (info.mode === 'llm' ? 'language model' : 'no model');
  const conns = info.connectors ?? [];
  return {
    mode: 'server',
    label: `Server · ${provider}`,
    detail: conns.length ? `Connectors: ${conns.join(', ')}.` : 'No connectors: Iris drafts, you send.',
    turn: async input => normalize(await http('/api/turn', input)),
    act: async (id, op, note) => normalize(await http('/api/act', note ? { id, op, note } : { id, op })),
    tick: async now => normalize(await http('/api/tick', now ? { now } : {})),
    home: async () => normalize(await http('/api/home')),
    listen(onOutput, onStatus) {
      if (!('EventSource' in window)) return () => undefined;
      const es = new EventSource('/api/events');
      es.onopen = () => onStatus(true);
      es.onerror = () => onStatus(false);
      es.onmessage = e => {
        try { onOutput(normalize(JSON.parse(e.data as string))); }
        catch (err) { showNotice(`A live update could not be read: ${msg(err)}`, 'error'); }
      };
      return () => es.close();
    },
  };
}

interface IrisLike {
  turn(i: TurnInput): unknown;
  act(id: string, op: ActOp, note?: string): unknown;
  tick(now?: string): unknown;
  home(): unknown;
}

async function deviceEngine(): Promise<Engine> {
  // Paths are variables so the type checker does not try to resolve engine modules that
  // another builder may still be writing.
  const irisPath = '/src/agent/iris.ts';
  const persistPath = '/src/core/persist-browser.ts';
  const [agent, persist] = await Promise.all([import(irisPath), import(persistPath)]) as [
    { createIris?: (o: { persistence: unknown }) => IrisLike | Promise<IrisLike> },
    { browserPersistence?: (name: string) => unknown },
  ];
  if (typeof agent.createIris !== 'function') throw new Error('src/agent/iris.ts has no createIris export.');
  if (typeof persist.browserPersistence !== 'function') throw new Error('src/core/persist-browser.ts has no browserPersistence export.');
  const iris = await agent.createIris({ persistence: persist.browserPersistence('iris2') });
  return {
    mode: 'device',
    label: 'On-device · no keys',
    detail: 'Runs in this tab. Nothing leaves this device.',
    turn: async input => normalize(await iris.turn(input)),
    act: async (id, op, note) => normalize(await iris.act(id, op, note)),
    tick: async now => normalize(await iris.tick(now)),
    home: async () => normalize(await iris.home()),
  };
}

function demoEngine(reason: string): Engine {
  const refuse = () => Promise.reject(new Error('No engine is connected, so this was not processed. The screen shows demo data.'));
  return {
    mode: 'demo',
    label: 'Demo data',
    detail: reason || 'No engine connected.',
    turn: refuse, act: refuse, tick: refuse,
    home: async () => demoOutput,
  };
}

async function connect(pref: Mode | null): Promise<{ engine: Engine; notes: string[] }> {
  const notes: string[] = [];
  if (pref === 'demo') return { engine: demoEngine('Demo requested.'), notes };
  if (pref !== 'device') {
    try { return { engine: await serverEngine(), notes }; }
    catch (e) { if (pref === 'server') notes.push(`Server not reachable (${msg(e)}).`); }
  }
  try { return { engine: await deviceEngine(), notes }; }
  catch (e) { notes.push(`On-device engine not available (${msg(e)}).`); }
  return { engine: demoEngine(notes.join(' ')), notes };
}

// ── DOM ─────────────────────────────────────────────────────────────────────

function $<T extends HTMLElement = HTMLElement>(sel: string): T {
  const el = document.querySelector<T>(sel);
  if (!el) throw new Error(`index.html is missing ${sel}`);
  return el;
}

const ui = {
  alerts: $('#alerts'),
  surfaces: $('#surfaces'),
  orbWrap: $('#orb-wrap'),
  orb: $<HTMLCanvasElement>('#orb'),
  status: $('#status'),
  caption: $('#caption'),
  stop: $<HTMLButtonElement>('#stop'),
  notice: $('#notice'),
  demoBadge: $('#demo-badge'),
  modeLabel: $('#mode-label'),
  modeDetail: $('#mode-detail'),
  modeButtons: Array.from(document.querySelectorAll<HTMLButtonElement>('[data-mode]')),
  railSituations: $('#rail-situations'),
  railOthers: $('#rail-others'),
  railMine: $('#rail-mine'),
  form: $<HTMLFormElement>('#composer'),
  input: $<HTMLInputElement>('#say-input'),
  send: $<HTMLButtonElement>('#send'),
  mic: $<HTMLButtonElement>('#mic'),
  micNote: $('#mic-note'),
  docBtn: $<HTMLButtonElement>('#doc-btn'),
  docDialog: $<HTMLDialogElement>('#doc-dialog'),
  docForm: $<HTMLFormElement>('#doc-form'),
  docText: $<HTMLTextAreaElement>('#doc-text'),
  docSample: $<HTMLButtonElement>('#doc-sample'),
  tomorrow: $<HTMLButtonElement>('#tomorrow'),
  clock: $('#clock'),
  clockText: $('#clock-text'),
  clockReset: $<HTMLButtonElement>('#clock-reset'),
  voiceOut: $<HTMLButtonElement>('#voice-out'),
  voiceOutLabel: $('#voice-out-label'),
  wake: $<HTMLButtonElement>('#wake'),
  theme: $<HTMLButtonElement>('#theme'),
};

const store = {
  get(k: string): string | null { try { return localStorage.getItem(k); } catch { return null; } },
  set(k: string, v: string | null) { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* private mode */ } },
};

// ── state ───────────────────────────────────────────────────────────────────

const MAX_SURFACES = 6;
const DAY = 86_400_000;

let engine: Engine = demoEngine('Starting.');
let merged: Refs = emptyRefs();
const entries = new Map<string, { surface: Surface; el: HTMLElement }>();
const pinned = new Map<string, HTMLElement>();
let phase: OrbState = 'idle';
let busy = 0;
let speakToken = 0;
let interacted = false;
// Muted by default: spoken replies play only after the person turns them on.
const muted = new URLSearchParams(location.search).get('mute') === '1';
let voiceOut = !muted && store.get('iris2.voiceOut') === 'on';
let offsetMs = Number(store.get('iris2.clockOffsetMs')) || 0;
let unlisten: (() => void) | null = null;
let deviceTimer = 0;
let errorTimer = 0;

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const simNow = () => new Date(Date.now() + offsetMs);

// ── orb, phase, caption ─────────────────────────────────────────────────────

const orb = createOrb(ui.orb);

const STATUS: Record<OrbState, string> = {
  idle: '', listening: 'Listening', thinking: 'Thinking', speaking: 'Speaking', error: 'Something went wrong',
};

function setPhase(p: OrbState) {
  phase = p;
  orb.setState(p);
  ui.orbWrap.dataset.state = p;
  document.body.dataset.phase = p;
  ui.status.textContent = STATUS[p] || (voice.wakeOn() ? 'Say “Hey Iris”' : '');
  ui.stop.hidden = !(p === 'speaking' || p === 'listening');
  ui.mic.setAttribute('aria-pressed', String(p === 'listening'));
  ui.mic.setAttribute('aria-label', p === 'listening' ? 'Stop listening' : 'Talk to Iris (hold, or tap)');
  clearTimeout(errorTimer);
  if (p === 'error') errorTimer = window.setTimeout(() => { if (phase === 'error') setPhase('idle'); }, 2600);
}

function setCaption(text: string, who: 'iris' | 'you' = 'iris') {
  ui.caption.textContent = text;
  ui.caption.dataset.who = who;
}

function showNotice(text: string, kind: 'error' | 'info' = 'info') {
  ui.notice.hidden = false;
  ui.notice.dataset.kind = kind;
  ui.notice.setAttribute('role', kind === 'error' ? 'alert' : 'status');
  ui.notice.replaceChildren(h('span', {}, text), h('button', { type: 'button', class: 'text-btn small', onclick: () => { ui.notice.hidden = true; } }, 'Dismiss'));
}

function showError(e: unknown) {
  setPhase('error');
  showNotice(msg(e), 'error');
}

// ── voice ───────────────────────────────────────────────────────────────────

const voice = createVoice({
  onInterim: t => { if (t) setCaption(t, 'you'); },
  onFinal: t => { void send({ text: t }, t); },
  onListening: on => {
    if (on) setPhase('listening');
    else if (phase === 'listening') setPhase('idle');
  },
  onLevel: l => orb.setLevel(l),
  onError: m => { setPhase('error'); showNotice(m, 'error'); },
  onWake: () => { stopSpeaking(); voice.startListening(); },
  onBargeIn: () => stopSpeaking(),
}, { muted });

function highlight(surfaceId: string, block: number) {
  clearHighlight();
  if (!surfaceId || block < 0) return;
  const el = document.querySelector<HTMLElement>(`[data-surface="${CSS.escape(surfaceId)}"][data-block="${block}"]`);
  if (!el) return;
  el.classList.add('speaking');
  el.scrollIntoView({ block: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' });
}

function clearHighlight() {
  document.querySelectorAll('.block.speaking').forEach(el => el.classList.remove('speaking'));
}

async function speakOut(out: TurnOutput) {
  const token = ++speakToken;
  const lines: SpokenLine[] = out.spoken.length ? out.spoken
    : out.speech ? [{ surfaceId: '', block: -1, text: out.speech }] : [];
  if (!lines.length) return;
  if (!voiceOut || !voice.canSpeak) {
    setCaption(out.speech || lines.map(l => l.text).join(' '));
    return;
  }
  for (const line of lines) {
    if (token !== speakToken) return;
    highlight(line.surfaceId, line.block);
    setCaption(line.text);
    setPhase('speaking');
    const finished = await voice.speak(line.text);
    if (!finished) break;
  }
  if (token === speakToken) { clearHighlight(); setPhase('idle'); }
}

function stopSpeaking() {
  speakToken++;
  voice.cancelSpeech();
  clearHighlight();
  if (phase === 'speaking') setPhase('idle');
}

// ── rendering the now column and alerts ─────────────────────────────────────

function mergeRefs(a: Refs, b: Refs): Refs {
  return {
    facts: { ...a.facts, ...b.facts },
    actions: { ...a.actions, ...b.actions },
    artifacts: { ...a.artifacts, ...b.artifacts },
    commitments: { ...a.commitments, ...b.commitments },
    situations: { ...a.situations, ...b.situations },
    trends: { ...a.trends, ...b.trends },
  };
}

const hooks: Hooks = {
  answer: (questionId, value) => perform(() => engine.turn(withNow({ answer: { questionId, value } }))),
  act: (id, op) => perform(() => engine.act(id, op)),
  say: text => { void send({ text }, text); },
  sample: kind => sampleFor(kind),
};

const isEmergency = (b: Surface['blocks'][number]) => b.t === 'alert' && b.level === 'emergency';

function pinEmergencies(s: Surface) {
  s.blocks.forEach((b, i) => {
    if (!isEmergency(b)) return;
    const key = `${s.id}:${i}`;
    const block = blockShell(s.id, i, b, merged, hooks);
    const dismiss = h('button', { type: 'button', class: 'text-btn small dismiss' }, 'Dismiss');
    const wrap = h('div', { class: 'pinned' }, block, dismiss);
    dismiss.addEventListener('click', () => { wrap.remove(); pinned.delete(key); ui.input.focus(); });
    const old = pinned.get(key);
    if (old) old.replaceWith(wrap); else ui.alerts.prepend(wrap);
    pinned.set(key, wrap);
  });
}

function updateEmpty() {
  const empty = ui.surfaces.querySelector('.empty');
  if (entries.size === 0 && !empty) {
    ui.surfaces.append(h('p', { class: 'empty' }, 'Tell Iris what is going on: a symptom, a bill, a refill, a letter.'));
  } else if (entries.size > 0 && empty) {
    empty.remove();
  }
}

function ingest(out: TurnOutput) {
  merged = mergeRefs(merged, out.refs);
  const fresh = new Set<string>();
  for (const s of [...out.surfaces].reverse()) {
    fresh.add(s.id);
    const el = renderSurface(s, merged, hooks, { omit: isEmergency });
    el.setAttribute('tabindex', '-1');
    if (!reducedMotion()) el.classList.add('enter');
    pinEmergencies(s);
    entries.get(s.id)?.el.remove();
    ui.surfaces.prepend(el);
    entries.set(s.id, { surface: s, el });
  }
  for (const [id, e] of entries) if (!fresh.has(id)) refreshStatus(e.el, e.surface, merged, hooks);
  const cards = Array.from(ui.surfaces.querySelectorAll<HTMLElement>(':scope > .surface'));
  for (const el of cards.slice(MAX_SURFACES)) {
    entries.delete(el.dataset.surfaceId ?? '');
    el.remove();
  }
  updateEmpty();
}

// ── home rail ───────────────────────────────────────────────────────────────

function renderRail(refs: Refs) {
  const sits = Object.values(refs.situations)
    .filter(s => s.status === 'open')
    .sort((a, b) => b.openedAt.localeCompare(a.openedAt));
  ui.railSituations.replaceChildren(...(sits.length ? sits.map(s => {
    const card = [...entries.values()].find(e => e.surface.situationId === s.id);
    const title = card
      ? h('button', { type: 'button', class: 'link', onclick: () => { card.el.focus(); card.el.scrollIntoView({ block: 'start', behavior: reducedMotion() ? 'auto' : 'smooth' }); } }, s.title)
      : h('span', {}, s.title);
    return h('li', {}, title, h('span', { class: 'muted small' }, `since ${fmtDate(s.openedAt)}`));
  }) : [h('li', { class: 'muted' }, 'Nothing open.')]));

  const open = Object.values(refs.commitments).filter(c => c.status === 'open').sort((a, b) => a.due.localeCompare(b.due));
  const others = open.filter(c => c.owner !== 'me');
  const mine = open.filter(c => c.owner === 'me');
  ui.railOthers.replaceChildren(...(others.length ? others.map(c => h('li', {}, commitmentEl(c))) : [h('li', { class: 'muted' }, 'No one owes you anything right now.')]));
  ui.railMine.replaceChildren(...(mine.length ? mine.map(c => h('li', {}, commitmentEl(c))) : [h('li', { class: 'muted' }, 'Nothing on your list.')]));
}

async function refreshHome() {
  try {
    const home = await engine.home();
    merged = mergeRefs(merged, home.refs);
    renderRail(home.refs);
    for (const e of entries.values()) refreshStatus(e.el, e.surface, merged, hooks);
  } catch (e) {
    ui.railSituations.replaceChildren(h('li', { class: 'error' }, `Home did not load: ${msg(e)}`));
  }
}

function renderMode(live?: boolean) {
  ui.modeLabel.textContent = engine.label;
  ui.modeDetail.textContent = engine.detail + (live === false ? ' Live updates reconnecting.' : live ? ' Live updates on.' : '');
  ui.demoBadge.hidden = engine.mode !== 'demo';
  document.body.dataset.mode = engine.mode;
  for (const b of ui.modeButtons) b.setAttribute('aria-pressed', String(b.dataset.mode === engine.mode));
}

// ── operations ──────────────────────────────────────────────────────────────

function withNow(input: TurnInput): TurnInput {
  return offsetMs ? { ...input, now: simNow().toISOString() } : input;
}

function updateComposer() {
  ui.send.disabled = busy > 0;
  document.body.toggleAttribute('data-busy', busy > 0);
}

/** Run one engine operation; render and speak the result, or show the failure. */
async function perform(op: () => Promise<TurnOutput>, echo?: string): Promise<boolean> {
  interacted = true;
  stopSpeaking();
  if (echo) setCaption(echo, 'you');
  setPhase('thinking');
  busy++;
  updateComposer();
  try {
    const out = await op();
    ui.notice.hidden = true;
    ingest(out);
    setPhase('idle');
    if (!out.surfaces.length && !out.speech) setCaption('Nothing new needs you right now.');
    void refreshHome();
    void speakOut(out);
    return true;
  } catch (e) {
    showError(e);
    return false;
  } finally {
    busy--;
    updateComposer();
  }
}

function send(input: TurnInput, echo?: string): Promise<boolean> {
  return perform(() => engine.turn(withNow(input)), echo);
}

/** Proactive output (SSE push or an on-device tick). Never interrupts the person. */
function receive(out: TurnOutput) {
  const known = out.surfaces.every(s => entries.get(s.id)?.surface.createdAt === s.createdAt);
  if (!out.surfaces.length || known) return;
  ingest(out);
  void refreshHome();
  if (interacted && voiceOut && busy === 0 && phase === 'idle') void speakOut(out);
  else if (out.speech) setCaption(out.speech);
}

async function deviceTick() {
  try { receive(await engine.tick(simNow().toISOString())); }
  catch (e) { showNotice(`Follow-up check failed: ${msg(e)}`, 'error'); }
}

// ── clock ───────────────────────────────────────────────────────────────────

function renderClock() {
  ui.clock.hidden = offsetMs === 0;
  ui.clockText.textContent = `Simulated: ${new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' }).format(simNow())}`;
}

function setOffset(ms: number) {
  offsetMs = ms;
  store.set('iris2.clockOffsetMs', ms ? String(ms) : null);
  renderClock();
}

// ── start / switch ──────────────────────────────────────────────────────────

function teardown() {
  unlisten?.();
  unlisten = null;
  clearInterval(deviceTimer);
  stopSpeaking();
  entries.clear();
  pinned.clear();
  merged = emptyRefs();
  ui.surfaces.replaceChildren();
  ui.alerts.replaceChildren();
  ui.notice.hidden = true;
}

async function start(pref: Mode | null) {
  teardown();
  setPhase('thinking');
  ui.status.textContent = 'Connecting';
  const { engine: next, notes } = await connect(pref);
  engine = next;
  renderMode();
  voice.setLocalVoicesOnly(engine.mode === 'device');
  if (notes.length && engine.mode !== pref) showNotice(notes.join(' '), engine.mode === 'demo' ? 'error' : 'info');
  try {
    const home = await engine.home();
    ingest(home);
    renderRail(home.refs);
    // Not spoken at load (no gesture yet); show only the lead line so the page opens calm.
    setCaption(engine.mode === 'demo' ? 'Showing demo data. Nothing here is real, and nothing you send is processed.' : (home.spoken[0]?.text ?? home.speech));
    setPhase('idle');
  } catch (e) {
    showError(e);
  }
  updateEmpty();
  if (engine.mode === 'device') {
    void deviceTick();
    deviceTimer = window.setInterval(() => { void deviceTick(); }, 5 * 60_000);
  }
  if (engine.listen) unlisten = engine.listen(receive, live => renderMode(live));
}

// ── wiring ──────────────────────────────────────────────────────────────────

ui.form.addEventListener('submit', e => {
  e.preventDefault();
  const text = ui.input.value.trim();
  if (!text || busy > 0) return;
  ui.input.value = '';
  void send({ text }, text);
});

// Mic: hold to talk (release ends), or tap to start and let it end on silence.
let downAt = 0;
let downStarted = false;
ui.mic.addEventListener('pointerdown', e => {
  if (e.button !== 0) return;
  e.preventDefault();
  interacted = true;
  if (voice.isListening()) { voice.stopListening(); downStarted = false; return; }
  stopSpeaking();
  voice.startListening();
  downAt = performance.now();
  downStarted = true;
  try { ui.mic.setPointerCapture(e.pointerId); } catch { /* ignore */ }
});
const release = () => {
  if (downStarted && performance.now() - downAt > 450) voice.stopListening();
  downStarted = false;
};
ui.mic.addEventListener('pointerup', release);
ui.mic.addEventListener('pointercancel', release);
ui.mic.addEventListener('contextmenu', e => e.preventDefault());
ui.mic.addEventListener('click', e => {
  if (e.detail !== 0) return; // pointer clicks are handled above; this is the keyboard path
  interacted = true;
  if (voice.isListening()) voice.stopListening();
  else { stopSpeaking(); voice.startListening(); }
});

if (muted) {
  ui.mic.disabled = true;
  ui.mic.title = 'Audio is disabled (?mute=1)';
  ui.wake.hidden = true;
  ui.micNote.textContent = 'Audio disabled (?mute=1): no speech in or out.';
} else if (!voice.canListen) {
  ui.mic.disabled = true;
  ui.mic.title = 'Voice input is not available in this browser';
  ui.wake.hidden = true;
  ui.micNote.textContent = 'Voice input is not available in this browser; type instead.';
} else {
  ui.micNote.textContent = voice.local ? 'Speech recognition stays on this device.' : 'Speech recognition uses your browser’s speech service.';
}

ui.stop.addEventListener('click', () => { stopSpeaking(); voice.stopListening(); ui.input.focus(); });

document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !ui.docDialog.open) { stopSpeaking(); voice.stopListening(); }
});

// Voice replies toggle
function renderVoiceOut() {
  ui.voiceOut.setAttribute('aria-pressed', String(voiceOut && voice.canSpeak));
  const on = voiceOut && voice.canSpeak;
  ui.voiceOut.title = muted ? 'Audio is disabled (?mute=1)' : on ? 'Turn spoken replies off' : 'Turn spoken replies on';
  ui.voiceOutLabel.textContent = on ? 'Voice on' : 'Voice off';
  ui.voiceOut.disabled = !voice.canSpeak;
}
ui.voiceOut.addEventListener('click', () => {
  voiceOut = !voiceOut;
  store.set('iris2.voiceOut', voiceOut ? 'on' : 'off');
  if (!voiceOut) stopSpeaking();
  renderVoiceOut();
});
renderVoiceOut();

// "Hey Iris" — off by default, never persisted: always-on listening is opt-in per visit.
ui.wake.addEventListener('click', () => {
  interacted = true;
  const on = voice.setWake(!voice.wakeOn());
  ui.wake.setAttribute('aria-pressed', String(on));
  if (phase === 'idle') setPhase('idle');
});

// Theme
function lightNow(): boolean {
  const t = document.documentElement.dataset.theme;
  return t ? t === 'light' : window.matchMedia('(prefers-color-scheme: light)').matches;
}
function renderTheme() {
  const light = lightNow();
  orb.setTheme(light);
  ui.theme.setAttribute('aria-label', light ? 'Switch to dark theme' : 'Switch to light theme');
  ui.theme.dataset.light = String(light);
}
ui.theme.addEventListener('click', () => {
  const next = lightNow() ? 'dark' : 'light';
  document.documentElement.dataset.theme = next;
  store.set('iris2.theme', next);
  renderTheme();
});
window.matchMedia('(prefers-color-scheme: light)').addEventListener('change', renderTheme);
renderTheme();

// Mode switch
for (const b of ui.modeButtons) {
  b.addEventListener('click', () => {
    const m = b.dataset.mode as Mode;
    store.set('iris2.mode', m);
    void start(m);
  });
}

// Documents
const DOC_LABEL: Record<string, string> = {
  bill: 'bill', eob: 'EOB', denial: 'denial letter', rx_label: 'pill bottle label', insurance_card: 'insurance card',
};
const docKind = () => (ui.docForm.querySelector<HTMLInputElement>('input[name="doc-kind"]:checked')?.value ?? 'bill');
ui.docBtn.addEventListener('click', () => { ui.docDialog.showModal(); ui.docText.focus(); });
ui.docSample.addEventListener('click', () => {
  const sample = sampleFor(docKind());
  if (sample) { ui.docText.value = sample; ui.docText.focus(); }
});
ui.docForm.addEventListener('submit', e => {
  e.preventDefault();
  const submitter = (e as SubmitEvent).submitter as HTMLButtonElement | null;
  if (submitter?.value === 'cancel') { ui.docDialog.close(); return; }
  const text = ui.docText.value.trim();
  if (!text) { ui.docText.focus(); return; }
  const kind = docKind();
  ui.docDialog.close();
  void send({ document: { text, kind } }, `Reading your ${DOC_LABEL[kind] ?? kind}`).then(ok => { if (ok) ui.docText.value = ''; });
});
ui.docDialog.addEventListener('close', () => ui.docBtn.focus());

// Simulated clock
ui.tomorrow.addEventListener('click', () => {
  const before = offsetMs;
  setOffset(offsetMs + DAY);
  const when = simNow();
  void perform(() => engine.tick(when.toISOString()), `Jumped to ${new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'short', day: 'numeric' }).format(when)}`)
    .then(ok => { if (!ok) setOffset(before); });
});
ui.clockReset.addEventListener('click', () => setOffset(0));
renderClock();

window.addEventListener('unhandledrejection', e => showNotice(`Unexpected error: ${msg(e.reason)}`, 'error'));

// Boot: ?mode=server|device|demo, then the saved choice, then auto (server → device → demo).
const q = new URLSearchParams(location.search).get('mode');
const pref = (q === 'server' || q === 'device' || q === 'demo' ? q : store.get('iris2.mode')) as Mode | null;
void start(pref === 'server' || pref === 'device' || pref === 'demo' ? pref : null);
