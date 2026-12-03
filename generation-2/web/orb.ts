/**
 * The orb: a disc of dots on a canvas. Meaning is carried by which dots light up.
 *   idle      grey   slow breath from the centre
 *   listening green  a ring that opens with the voice level
 *   thinking  blue   a two-lobed sweep turning around the field
 *   speaking  orange ripples outward, driven by the speech level
 *   error     red    the field contracts and flickers
 * Honours prefers-reduced-motion by drawing a still frame per state.
 */

export type OrbState = 'idle' | 'listening' | 'thinking' | 'speaking' | 'error';

export interface Orb {
  setState(s: OrbState): void;
  setLevel(level: number): void;
  setTheme(light: boolean): void;
  destroy(): void;
}

type RGB = [number, number, number];

const TONE: Record<OrbState, RGB> = {
  idle: [132, 130, 127],
  listening: [72, 176, 110],
  thinking: [86, 140, 214],
  speaking: [232, 120, 58],
  error: [214, 72, 62],
};
const NEUTRAL_DARK: RGB = [96, 94, 91];
const NEUTRAL_LIGHT: RGB = [128, 122, 115];

const N = 96;
const GOLDEN = Math.PI * (3 - Math.sqrt(5));

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** Intensity 0..1 of dot (r, th) for a state at time t with level L. */
function lightOf(state: OrbState, r: number, th: number, seed: number, t: number, L: number): number {
  switch (state) {
    case 'listening': {
      const ring = 0.3 + 0.6 * L + 0.04 * Math.sin(t * 2.2);
      const d = r - ring;
      return clamp01(0.12 + 0.25 * L + 0.85 * Math.exp(-(d * d) / 0.018));
    }
    case 'thinking': {
      const lobe = Math.max(0, Math.cos(2 * (th - t * 1.9)));
      return clamp01(0.1 + 0.85 * Math.pow(lobe, 5) * (0.35 + 0.65 * r));
    }
    case 'speaking': {
      const wave = 0.5 + 0.5 * Math.sin(r * 10 - t * 5.5);
      return clamp01(0.14 + (0.35 + 0.6 * L) * Math.pow(wave, 3));
    }
    case 'error': {
      const flick = 0.5 + 0.5 * Math.sin(t * 11 + seed * 40);
      return clamp01(0.25 + 0.55 * flick * (1 - r * 0.5));
    }
    case 'idle':
    default: {
      const breath = 0.5 + 0.5 * Math.sin(t * 0.9 - r * 3.2);
      return clamp01(0.1 + 0.2 * breath + 0.3 * L);
    }
  }
}

const SCALE: Record<OrbState, number> = { idle: 0.86, listening: 1, thinking: 0.92, speaking: 1, error: 0.78 };

export function createOrb(canvas: HTMLCanvasElement): Orb {
  const ctx = canvas.getContext('2d');
  const dots = Array.from({ length: N }, (_, i) => ({
    r: Math.sqrt((i + 0.5) / N),
    th: i * GOLDEN,
    seed: Math.random(),
  }));

  let state: OrbState = 'idle';
  let prev: OrbState = 'idle';
  let blend = 1;               // 0 → prev, 1 → state
  let level = 0, smooth = 0;
  let tone: RGB = [...TONE.idle];
  let neutral: RGB = NEUTRAL_DARK;
  let scale = SCALE.idle;
  let W = 0, Hh = 0;
  let raf = 0, last = 0, t = 0;
  let destroyed = false;

  const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
  let reduced = mq.matches;

  function resize() {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = rect.width; Hh = rect.height;
    canvas.width = Math.max(1, Math.round(W * dpr));
    canvas.height = Math.max(1, Math.round(Hh * dpr));
    ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (reduced) draw();
  }

  function draw() {
    if (!ctx || W === 0) return;
    ctx.clearRect(0, 0, W, Hh);
    const cx = W / 2, cy = Hh / 2;
    const R = (Math.min(W, Hh) / 2) * 0.92 * scale * (1 + (state === 'listening' || state === 'speaking' ? 0.06 * smooth : 0));
    const dotR = Math.max(0.9, (R / Math.sqrt(N)) * 0.78);
    const L = reduced ? 0.4 : smooth;
    const tt = reduced ? 1.3 : t;
    for (const d of dots) {
      const a = lightOf(state, d.r, d.th, d.seed, tt, L);
      const b = blend < 1 ? lightOf(prev, d.r, d.th, d.seed, tt, L) : a;
      const k = b + (a - b) * blend;
      const push = state === 'listening' ? 1 + 0.05 * L * Math.sin(d.th * 3 + tt * 2) : 1;
      const x = cx + Math.cos(d.th) * d.r * R * push;
      const y = cy + Math.sin(d.th) * d.r * R * push;
      const rgb = mix(neutral, tone, clamp01(0.6 + k));
      ctx.globalAlpha = state === 'idle' ? 0.3 + 0.7 * k : 0.42 + 0.58 * k;
      ctx.fillStyle = `rgb(${rgb[0] | 0},${rgb[1] | 0},${rgb[2] | 0})`;
      ctx.beginPath();
      ctx.arc(x, y, dotR * (0.65 + 0.6 * k), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function frame(now: number) {
    if (destroyed) return;
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016;
    last = now;
    t += dt;
    smooth += (level - smooth) * Math.min(1, dt * 10);
    blend = Math.min(1, blend + dt / 0.45);
    const want = TONE[state];
    const k = Math.min(1, dt * 7);
    tone = mix(tone, want, k);
    scale += (SCALE[state] - scale) * Math.min(1, dt * 5);
    draw();
    raf = requestAnimationFrame(frame);
  }

  function start() {
    cancelAnimationFrame(raf);
    if (reduced) { tone = [...TONE[state]]; scale = SCALE[state]; blend = 1; draw(); return; }
    last = 0;
    raf = requestAnimationFrame(frame);
  }

  const onMotion = () => { reduced = mq.matches; start(); };
  mq.addEventListener('change', onMotion);
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  resize();
  start();

  return {
    setState(s) {
      if (s === state) return;
      prev = state; state = s; blend = reduced ? 1 : 0;
      if (reduced) { tone = [...TONE[s]]; scale = SCALE[s]; draw(); }
    },
    setLevel(l) { level = clamp01(l); },
    setTheme(light) { neutral = light ? NEUTRAL_LIGHT : NEUTRAL_DARK; if (reduced) draw(); },
    destroy() { destroyed = true; cancelAnimationFrame(raf); ro.disconnect(); mq.removeEventListener('change', onMotion); },
  };
}
