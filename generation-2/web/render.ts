/**
 * Surface → DOM. One function per Block type. Stateless: everything comes from the
 * surface and its `refs`. Rules (docs/API.md): numbers only from refs, each with its
 * provenance chip; action pills use `words`; no check mark for drafts.
 */
import type {
  Block, Surface, Refs, Value, Fact, AnswerSpec, Commitment, Action,
} from '../src/core/types.ts';

export type ActOp = 'approve' | 'confirm' | 'cancel';

export interface Hooks {
  /** Resolves true when the engine accepted the answer. */
  answer(questionId: string, value: Value): Promise<boolean>;
  act(actionId: string, op: ActOp): Promise<boolean>;
  say(text: string): void;
  sample(docKind: string): string | undefined;
}

type RefFact = Refs['facts'][string];
type RefAction = Refs['actions'][string];
type RefCommitment = Refs['commitments'][string];

// ── tiny DOM helper ─────────────────────────────────────────────────────────

type Child = Node | string | null | undefined | false;
type Attrs = Record<string, string | number | boolean | undefined | ((e: Event) => void)>;

export function h(tag: string, attrs: Attrs = {}, ...children: Child[]): HTMLElement {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === false) continue;
    if (typeof v === 'function') el.addEventListener(k.replace(/^on/, ''), v);
    else if (k === 'class') el.className = String(v);
    else if (k === 'text') el.textContent = String(v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of children) if (c !== null && c !== undefined && c !== false) el.append(c);
  return el;
}

const SVG_NS = 'http://www.w3.org/2000/svg';
function s(tag: string, attrs: Record<string, string | number>): SVGElement {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
}

// ── formatting ──────────────────────────────────────────────────────────────

const dateFmt = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
const dateTimeFmt = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

export function fmtDate(iso: string, withTime = false): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return (withTime ? dateTimeFmt : dateFmt).format(d);
}

const MONEY_UNITS = new Set(['usd', '$', 'dollars']);

export function fmtValue(v: Value, unit?: string): string {
  if (v === null) return 'unknown';
  if (typeof v === 'boolean') return v ? 'yes' : 'no';
  if (typeof v === 'number') {
    if (unit && MONEY_UNITS.has(unit.toLowerCase())) {
      return v.toLocaleString(undefined, { style: 'currency', currency: 'USD' });
    }
    return v.toLocaleString(undefined, { maximumFractionDigits: 2 }) + (unit ? ` ${unit}` : '');
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) {
    const d = new Date(`${v}T12:00:00`);
    if (!Number.isNaN(d.getTime())) return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(d);
  }
  return unit ? `${v} ${unit}` : v;
}

// ── shared pieces ───────────────────────────────────────────────────────────

function missing(what: string, id: string): HTMLElement {
  return h('span', { class: 'missing', role: 'note' }, `Missing ${what} (${id}) — not shown`);
}

export function provChip(f: RefFact): HTMLElement {
  const derived = f.source.kind === 'agent';
  const low = f.confidence < 0.9 && f.source.kind === 'document';
  return h('span', { class: 'chips' },
    h('span', { class: 'prov', 'data-kind': f.source.kind, title: f.source.label ?? f.source.kind }, f.provenance),
    derived ? h('span', { class: 'prov prov-flag' }, 'derived') : null,
    low ? h('span', { class: 'prov prov-flag', title: 'Read from a document; please check it' }, 'check this') : null,
    f.retiredBy ? h('span', { class: 'prov prov-flag' }, f.retiredReason ?? 'replaced') : null,
  );
}

/** Inline `label value · provenance` for a fact id, or a visible missing marker. */
function factInline(id: string | undefined, refs: Refs): HTMLElement {
  if (!id) return h('span', { class: 'muted' }, 'not shown');
  const f = refs.facts[id];
  if (!f) return missing('fact', id);
  return h('span', { class: 'fact-inline' }, h('span', { class: 'num' }, fmtValue(f.value, f.unit)), provChip(f));
}

const CHECK = '<svg viewBox="0 0 16 16" aria-hidden="true" width="12" height="12"><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';

function isSolid(a: Action): boolean {
  if (a.status !== 'done' || !a.receipt) return false;
  return a.receipt.kind === 'connector' || a.receipt.kind === 'user_confirmed' || a.receipt.kind === 'local_effect';
}

async function busy(btns: HTMLButtonElement[], run: () => Promise<boolean>): Promise<boolean> {
  btns.forEach(b => { b.disabled = true; });
  const ok = await run().catch(() => false);
  if (!ok) btns.forEach(b => { b.disabled = false; });
  return ok;
}

// ── block renderers ─────────────────────────────────────────────────────────

function sayBlock(b: Extract<Block, { t: 'say' }>, refs: Refs): HTMLElement {
  const wrap = h('div', { class: 'b-say' }, h('p', { class: 'say' }, b.text));
  if (b.refs?.length) {
    const list = h('ul', { class: 'sources', 'aria-label': 'Based on' });
    for (const id of b.refs) {
      const f = refs.facts[id];
      list.append(h('li', {}, f
        ? h('span', { class: 'source' }, h('span', { class: 'source-label' }, f.label), ' ', h('span', { class: 'num' }, fmtValue(f.value, f.unit)), ' ', provChip(f))
        : missing('fact', id)));
    }
    wrap.append(list);
  }
  return wrap;
}

function factBlock(b: Extract<Block, { t: 'fact' }>, refs: Refs): HTMLElement {
  const f = refs.facts[b.factId];
  if (!f) return h('div', { class: 'b-fact' }, missing('fact', b.factId));
  return h('div', { class: 'b-fact' },
    h('div', { class: 'fact-label' }, b.label ?? f.label),
    h('div', { class: 'fact-value num' }, fmtValue(f.value, f.unit)),
    provChip(f));
}

function trendBlock(b: Extract<Block, { t: 'trend' }>, refs: Refs): HTMLElement {
  const key = `${b.subject}|${b.attr}|${b.days}`;
  const pts = refs.trends[key] ?? [];
  const title = b.label ?? b.attr;
  const wrap = h('div', { class: 'b-trend' }, h('div', { class: 'fact-label' }, title));
  if (pts.length === 0) { wrap.append(h('p', { class: 'muted' }, 'No readings in this window.')); return wrap; }
  const last = pts[pts.length - 1];
  const lastFact = refs.facts[last.factId];
  const unit = lastFact?.unit;

  const W = 168, Hh = 40, pad = 4;
  const ts = pts.map(p => new Date(p.at).getTime());
  const t0 = Math.min(...ts), t1 = Math.max(...ts);
  const vs = pts.map(p => p.value);
  let lo = Math.min(...vs), hi = Math.max(...vs);
  if (hi - lo < 1e-9) { lo -= 1; hi += 1; }
  const x = (t: number) => pad + (t1 === t0 ? (W - 2 * pad) / 2 : ((t - t0) / (t1 - t0)) * (W - 2 * pad));
  const y = (v: number) => pad + (1 - (v - lo) / (hi - lo)) * (Hh - 2 * pad);

  const svg = s('svg', { viewBox: `0 0 ${W} ${Hh}`, width: W, height: Hh, class: 'spark', role: 'img',
    'aria-label': `${title}: latest ${fmtValue(last.value, unit)}` });
  svg.append(s('polyline', { points: pts.map((p, i) => `${x(ts[i]).toFixed(1)},${y(p.value).toFixed(1)}`).join(' '), class: 'spark-line' }));
  pts.forEach((p, i) => {
    const isLast = i === pts.length - 1;
    svg.append(s('circle', { cx: x(ts[i]).toFixed(1), cy: y(p.value).toFixed(1), r: isLast ? 3.2 : 1.8, class: isLast ? 'spark-dot last' : 'spark-dot' }));
  });
  wrap.append(h('div', { class: 'trend-row' }, svg,
    h('div', { class: 'trend-last' },
      h('span', { class: 'num trend-value' }, fmtValue(last.value, unit)),
      lastFact ? provChip(lastFact) : missing('fact', last.factId))));
  return wrap;
}

function askControl(spec: AnswerSpec, submit: (v: Value, btns: HTMLButtonElement[]) => void, hooks: Hooks, qid: string): HTMLElement {
  const id = `ans-${qid}`;
  const form = (field: HTMLElement, read: () => Value | undefined, label = 'Answer'): HTMLElement => {
    const btn = h('button', { type: 'submit', class: 'btn primary' }, label) as HTMLButtonElement;
    const f = h('form', { class: 'ask-form', novalidate: true }, field, btn);
    f.addEventListener('submit', e => {
      e.preventDefault();
      const v = read();
      if (v === undefined) { (field.querySelector('input,textarea') as HTMLElement | null)?.focus(); return; }
      submit(v, [btn]);
    });
    return f;
  };
  switch (spec.kind) {
    case 'yesno': {
      const yes = h('button', { type: 'button', class: 'btn' }, 'Yes') as HTMLButtonElement;
      const no = h('button', { type: 'button', class: 'btn' }, 'No') as HTMLButtonElement;
      yes.addEventListener('click', () => submit(true, [yes, no]));
      no.addEventListener('click', () => submit(false, [yes, no]));
      return h('div', { class: 'ask-row', role: 'group' }, yes, no);
    }
    case 'choice': {
      const btns = spec.options.map(o => h('button', { type: 'button', class: 'btn' }, o.label) as HTMLButtonElement);
      btns.forEach((b, i) => b.addEventListener('click', () => submit(spec.options[i].value, btns)));
      return h('div', { class: 'ask-row wrap', role: 'group' }, ...btns);
    }
    case 'number': {
      const input = h('input', { id, type: 'number', inputmode: 'decimal', step: 'any', class: 'field num',
        min: spec.min, max: spec.max, 'aria-label': spec.unit ? `Value in ${spec.unit}` : 'Value' }) as HTMLInputElement;
      return form(h('span', { class: 'field-wrap' }, input, spec.unit ? h('span', { class: 'unit' }, spec.unit) : null),
        () => { const n = input.valueAsNumber; return Number.isFinite(n) ? n : undefined; });
    }
    case 'money': {
      const input = h('input', { id, type: 'text', inputmode: 'decimal', class: 'field num', placeholder: '0.00', 'aria-label': 'Amount in dollars' }) as HTMLInputElement;
      return form(h('span', { class: 'field-wrap' }, h('span', { class: 'unit pre' }, '$'), input),
        () => { const n = Number(input.value.replace(/[$,\s]/g, '')); return input.value.trim() && Number.isFinite(n) ? n : undefined; });
    }
    case 'date': {
      const input = h('input', { id, type: 'date', class: 'field', 'aria-label': 'Date' }) as HTMLInputElement;
      return form(input, () => input.value || undefined);
    }
    case 'document': {
      const ta = h('textarea', { id, class: 'field doc', rows: 5, placeholder: 'Paste the text here', 'aria-label': `Paste your ${spec.docKind.replace(/_/g, ' ')}` }) as HTMLTextAreaElement;
      const sample = hooks.sample(spec.docKind);
      const sampleBtn = h('button', { type: 'button', class: 'btn ghost', disabled: !sample, title: sample ? undefined : 'No sample for this kind' }, 'Use a sample');
      sampleBtn.addEventListener('click', () => { if (sample) { ta.value = sample; ta.focus(); } });
      const f = form(ta, () => ta.value.trim() || undefined, 'Read it');
      f.insertBefore(sampleBtn, f.lastChild);
      f.classList.add('stack');
      return f;
    }
    case 'text':
    default: {
      const input = h('input', { id, type: 'text', class: 'field', 'aria-label': 'Your answer' }) as HTMLInputElement;
      return form(input, () => input.value.trim() || undefined);
    }
  }
}

function askBlock(b: Extract<Block, { t: 'ask' }>, _refs: Refs, hooks: Hooks): HTMLElement {
  const status = h('p', { class: 'ask-status', role: 'status' });
  const wrap = h('div', { class: 'b-ask' }, h('p', { class: 'ask-prompt', id: `askp-${b.questionId}` }, b.prompt));
  const control = askControl(b.answer, (v, btns) => {
    status.textContent = '';
    void busy([...btns, ...Array.from(control.querySelectorAll<HTMLButtonElement>('button'))], () => hooks.answer(b.questionId, v)).then(ok => {
      if (ok) {
        wrap.classList.add('answered');
        control.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input,textarea').forEach(i => { i.disabled = true; });
        // Echo only the label the person picked; numbers come back as facts with provenance.
        const picked = b.answer.kind === 'choice' ? b.answer.options.find(o => o.value === v)?.label
          : b.answer.kind === 'yesno' ? (v ? 'Yes' : 'No') : undefined;
        status.textContent = picked ? `Answered: ${picked}` : 'Answered';
      } else {
        status.textContent = 'That answer did not go through. Try again.';
        status.classList.add('error');
      }
    });
  }, hooks, b.questionId);
  control.setAttribute('aria-labelledby', `askp-${b.questionId}`);
  wrap.append(control, status);
  if (b.why) wrap.append(h('p', { class: 'why' }, b.why));
  return wrap;
}

function beliefBlock(b: Extract<Block, { t: 'belief' }>, refs: Refs): HTMLElement {
  const sit = refs.situations[b.situationId];
  if (!sit) return h('div', { class: 'b-belief' }, missing('situation', b.situationId));
  const hyps = [...sit.hypotheses].sort((a, c) => c.p - a.p);
  const list = h('ul', { class: 'belief', 'aria-label': 'What this most likely is' });
  const DOTS = 24;
  for (const hy of hyps) {
    const pct = Math.round(hy.p * 100);
    const lit = Math.round(hy.p * DOTS);
    const bar = h('span', { class: 'dotbar', role: 'img', 'aria-label': `${pct} percent` });
    for (let i = 0; i < DOTS; i++) bar.append(h('i', { class: i < lit ? 'on' : '' }));
    list.append(h('li', {}, h('span', { class: 'belief-label' }, hy.label), bar, h('span', { class: 'num belief-pct' }, `${pct}%`)));
  }
  return h('div', { class: 'b-belief' }, h('div', { class: 'fact-label' }, 'What this most likely is'), list,
    h('p', { class: 'why' }, 'Iris’s estimate from what you’ve told it, not a diagnosis.'));
}

export function actionEl(a: RefAction, hooks: Hooks): HTMLElement {
  const solid = isSolid(a);
  const pill = h('span', { class: `pill ${solid ? 'solid' : 'outline'}`, 'data-status': a.status });
  if (solid) pill.insertAdjacentHTML('afterbegin', CHECK);
  pill.append(a.words);
  const row = h('div', { class: 'action-row' });
  const btn = (label: string, op: ActOp, cls = 'btn') => {
    const b = h('button', { type: 'button', class: cls }, label) as HTMLButtonElement;
    b.addEventListener('click', () => { void busy(Array.from(row.querySelectorAll('button')), () => hooks.act(a.id, op)); });
    return b;
  };
  if (a.status === 'awaiting_approval') row.append(btn('Approve', 'approve', 'btn primary'), btn('Not now', 'cancel', 'btn ghost'));
  else if (a.status === 'blocked') row.append(btn('I sent it myself', 'confirm', 'btn'), btn('Cancel', 'cancel', 'btn ghost'));
  else if (a.status === 'failed' && (a.effect === 'external' || a.effect === 'local')) row.append(btn('I did it myself', 'confirm', 'btn'));
  else if (a.status === 'proposed') row.append(btn('Cancel', 'cancel', 'btn ghost'));
  return h('div', { class: 'b-action', 'data-action-id': a.id },
    h('div', { class: 'action-title' }, a.title),
    pill,
    a.reason && (a.status === 'blocked' || a.status === 'failed') ? h('p', { class: a.status === 'failed' ? 'why error' : 'why' }, a.reason) : null,
    row.childElementCount ? row : null);
}

function actionBlock(b: Extract<Block, { t: 'action' }>, refs: Refs, hooks: Hooks): HTMLElement {
  const a = refs.actions[b.actionId];
  return a ? actionEl(a, hooks) : h('div', { class: 'b-action' }, missing('action', b.actionId));
}

function artifactBlock(b: Extract<Block, { t: 'artifact' }>, refs: Refs): HTMLElement {
  const a = refs.artifacts[b.artifactId];
  if (!a) return h('div', { class: 'b-artifact' }, missing('document', b.artifactId));
  const done = h('span', { class: 'copy-status', role: 'status' });
  const copy = h('button', { type: 'button', class: 'btn' }, 'Copy');
  copy.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(a.body); done.textContent = 'Copied'; }
    catch { done.textContent = 'Copy failed — select the text instead'; }
    setTimeout(() => { done.textContent = ''; }, 2500);
  });
  const dl = h('button', { type: 'button', class: 'btn' }, 'Download');
  dl.addEventListener('click', () => {
    const url = URL.createObjectURL(new Blob([a.body], { type: 'text/plain;charset=utf-8' }));
    const link = h('a', { href: url, download: `${a.title.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').toLowerCase() || 'iris-draft'}.txt` });
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  return h('div', { class: 'b-artifact' },
    h('div', { class: 'artifact-head' },
      h('span', { class: 'artifact-title' }, a.title),
      h('span', { class: 'hash', title: `SHA-256 ${a.hash}` }, `${a.kind} · ${a.hash.slice(0, 8)}`)),
    h('pre', { class: 'artifact-body', tabindex: 0, 'aria-label': a.title }, a.body),
    h('div', { class: 'action-row' }, copy, dl, done));
}

export function commitmentEl(c: RefCommitment | (Commitment & { dueWords: string })): HTMLElement {
  const owner = c.owner === 'me' ? 'You' : c.owner === 'iris' ? 'Iris' : c.owner;
  return h('div', { class: 'b-commitment', 'data-commitment-id': c.id },
    h('div', { class: 'commit-line' },
      h('span', { class: 'owner' }, owner), ' ',
      h('span', { class: 'what' }, c.what)),
    h('div', { class: 'commit-meta' },
      h('time', { datetime: c.due }, c.dueWords),
      c.hard ? h('span', { class: 'badge hard' }, 'Hard deadline') : null,
      c.status !== 'open' ? h('span', { class: 'badge' }, c.status) : null));
}

function commitmentBlock(b: Extract<Block, { t: 'commitment' }>, refs: Refs): HTMLElement {
  const c = refs.commitments[b.commitmentId];
  return c ? commitmentEl(c) : h('div', { class: 'b-commitment' }, missing('commitment', b.commitmentId));
}

function compareBlock(b: Extract<Block, { t: 'compare' }>, refs: Refs): HTMLElement {
  const firstL = b.rows.map(r => r.left && refs.facts[r.left]).find(Boolean) as RefFact | undefined;
  const firstR = b.rows.map(r => r.right && refs.facts[r.right]).find(Boolean) as RefFact | undefined;
  const headL = firstL?.source.label ?? firstL?.source.kind ?? 'First';
  const headR = firstR?.source.label ?? firstR?.source.kind ?? 'Second';
  const table = h('table', { class: 'compare' },
    h('caption', {}, b.title),
    h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, h('span', { class: 'visually-hidden' }, 'Item')), h('th', { scope: 'col' }, headL), h('th', { scope: 'col' }, headR), h('th', { scope: 'col' }, h('span', { class: 'visually-hidden' }, 'Match')))));
  const body = h('tbody');
  for (const r of b.rows) {
    const state = r.match === false ? 'mismatch' : r.match === true ? 'match' : 'unknown';
    body.append(h('tr', { class: state },
      h('th', { scope: 'row' }, r.label),
      h('td', {}, factInline(r.left, refs)),
      h('td', {}, factInline(r.right, refs)),
      h('td', { class: 'match-cell' }, state === 'mismatch' ? 'Doesn’t match' : state === 'match' ? 'Matches' : '—')));
  }
  table.append(body);
  return h('div', { class: 'b-compare', tabindex: 0, role: 'region', 'aria-label': b.title }, table);
}

export function alertEl(b: Extract<Block, { t: 'alert' }>): HTMLElement {
  const el = h('div', { class: `b-alert ${b.level}`, role: b.level === 'emergency' ? 'alert' : 'note' },
    h('p', { class: 'alert-text' }, b.text));
  if (b.call) {
    el.append(h('a', { class: `call ${b.level === 'emergency' ? 'big' : ''}`, href: `tel:${b.call}` },
      `Call ${b.call}`));
  }
  return el;
}

function choicesBlock(b: Extract<Block, { t: 'choices' }>, hooks: Hooks): HTMLElement {
  const row = h('div', { class: 'b-choices', role: 'group', 'aria-label': 'Suggestions' });
  for (const o of b.options) {
    const c = h('button', { type: 'button', class: 'chip' }, o.label);
    c.addEventListener('click', () => hooks.say(o.say));
    row.append(c);
  }
  return row;
}

function timelineBlock(b: Extract<Block, { t: 'timeline' }>, refs: Refs): HTMLElement {
  const sit = refs.situations[b.situationId];
  if (!sit) return h('div', { class: 'b-timeline' }, missing('situation', b.situationId));
  type Row = { at: string; el: HTMLElement; kind: string };
  const rows: Row[] = [{ at: sit.openedAt, kind: 'open', el: h('span', {}, 'Opened: ', sit.title) }];
  for (const f of Object.values(refs.facts)) {
    if (f.situationId !== sit.id) continue;
    rows.push({ at: f.observedAt, kind: 'fact', el: h('span', {}, h('span', { class: 'source-label' }, f.label), ' ', h('span', { class: 'num' }, fmtValue(f.value, f.unit)), ' ', provChip(f)) });
  }
  for (const a of Object.values(refs.actions)) {
    if (a.situationId !== sit.id) continue;
    rows.push({ at: a.updatedAt, kind: 'action', el: h('span', {}, a.title, ' ', h('span', { class: `pill small ${isSolid(a) ? 'solid' : 'outline'}` }, a.words)) });
  }
  for (const c of Object.values(refs.commitments)) {
    if (c.situationId !== sit.id) continue;
    const owner = c.owner === 'me' ? 'You' : c.owner === 'iris' ? 'Iris' : c.owner;
    rows.push({ at: c.due, kind: 'commitment', el: h('span', {}, h('strong', {}, owner), ' ', c.what, ' · ', c.dueWords, c.hard ? h('span', { class: 'badge hard' }, 'Hard deadline') : null) });
  }
  rows.sort((x, y) => new Date(x.at).getTime() - new Date(y.at).getTime());
  const list = h('ol', { class: 'timeline' });
  for (const r of rows) {
    list.append(h('li', { 'data-kind': r.kind }, h('time', { datetime: r.at }, fmtDate(r.at, true)), r.el));
  }
  return h('div', { class: 'b-timeline' }, h('div', { class: 'fact-label' }, 'Timeline'), list);
}

// ── dispatch ────────────────────────────────────────────────────────────────

export function renderBlock(b: Block, refs: Refs, hooks: Hooks): HTMLElement {
  switch (b.t) {
    case 'say': return sayBlock(b, refs);
    case 'fact': return factBlock(b, refs);
    case 'trend': return trendBlock(b, refs);
    case 'ask': return askBlock(b, refs, hooks);
    case 'belief': return beliefBlock(b, refs);
    case 'action': return actionBlock(b, refs, hooks);
    case 'artifact': return artifactBlock(b, refs);
    case 'commitment': return commitmentBlock(b, refs);
    case 'compare': return compareBlock(b, refs);
    case 'alert': return alertEl(b);
    case 'choices': return choicesBlock(b, hooks);
    case 'timeline': return timelineBlock(b, refs);
    default: {
      const unknown = b as { t: string };
      return h('div', { class: 'missing' }, `Unsupported block “${unknown.t}”`);
    }
  }
}

/** Wrap a block with the data attributes the voice highlighter looks for. */
export function blockShell(surfaceId: string, index: number, b: Block, refs: Refs, hooks: Hooks): HTMLElement {
  const el = renderBlock(b, refs, hooks);
  el.classList.add('block');
  el.dataset.surface = surfaceId;
  el.dataset.block = String(index);
  el.dataset.t = b.t;
  return el;
}

export interface SurfaceOptions {
  /** Blocks for which this returns true are rendered elsewhere (pinned emergency alerts). */
  omit?: (b: Block, index: number) => boolean;
}

export function renderSurface(surface: Surface, refs: Refs, hooks: Hooks, opts: SurfaceOptions = {}): HTMLElement {
  const headId = `sh-${surface.id}`;
  const el = h('article', { class: 'surface', 'data-tone': surface.tone, 'data-surface-id': surface.id, 'aria-labelledby': headId },
    h('header', { class: 'surface-head' },
      h('h3', { id: headId }, surface.title),
      h('time', { datetime: surface.createdAt }, fmtDate(surface.createdAt, true))));
  const blocks = h('div', { class: 'blocks' });
  surface.blocks.forEach((b, i) => {
    if (opts.omit?.(b, i)) return;
    blocks.append(blockShell(surface.id, i, b, refs, hooks));
  });
  el.append(blocks);
  return el;
}

/** Re-render only status-bearing blocks of an existing surface with newer refs. */
export function refreshStatus(el: HTMLElement, surface: Surface, refs: Refs, hooks: Hooks): void {
  surface.blocks.forEach((b, i) => {
    if (b.t !== 'action' && b.t !== 'commitment' && b.t !== 'belief' && b.t !== 'timeline') return;
    const old = el.querySelector<HTMLElement>(`[data-surface="${CSS.escape(surface.id)}"][data-block="${i}"]`);
    if (!old) return;
    const hadFocus = old.contains(document.activeElement);
    const next = blockShell(surface.id, i, b, refs, hooks);
    old.replaceWith(next);
    if (hadFocus) {
      // Keep keyboard users where they were: the first control of the new block, or the block.
      const target = next.querySelector<HTMLElement>('button:not(:disabled), a, input, textarea') ?? next;
      if (target === next) next.tabIndex = -1;
      target.focus({ preventScroll: true });
    }
  });
}
