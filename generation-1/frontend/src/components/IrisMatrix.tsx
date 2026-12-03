'use client';
import { useRef, useEffect } from 'react';

export type MatrixPhase = 'idle' | 'listening' | 'thinking' | 'speaking' | 'error';

interface Props {
  phase?: MatrixPhase;
  active?: boolean;
  /** 0..1 mic amplitude, drives the listening rings. */
  volumeLevel?: number;
  /** 128 bins, 0..1. Drives the speaking spectrum. */
  frequencyData?: number[];
  /** Rendered into the grid when idle. Empty string for a pure field. */
  label?: string;
  /** Distance between dot centers, px. */
  spacing?: number;
  /** Radius of a fully inactive dot, px. */
  dotRadius?: number;
  className?: string;
}

const ACCENT = [232, 120, 58]; // #E8783A

/**
 * A dot matrix that doubles as the voice surface.
 *
 * Every dot holds an activation level that eases toward a per-phase target, so the
 * wordmark doesn't cut to the reactive field — it dissolves into it and reassembles.
 * One substrate for every state rather than swapping components per phase.
 */
export function IrisMatrix({
  phase = 'idle',
  active = true,
  volumeLevel = 0,
  frequencyData,
  label = 'IRIS',
  spacing = 14,
  dotRadius = 2,
  className,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // Refs so the animation loop reads live values without restarting.
  const phaseRef = useRef(phase);
  const volRef = useRef(volumeLevel);
  const freqRef = useRef<number[] | undefined>(frequencyData);
  const activeRef = useRef(active);

  phaseRef.current = phase;
  volRef.current = volumeLevel;
  freqRef.current = frequencyData;
  activeRef.current = active;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let cols = 0, rows = 0, ox = 0, oy = 0, W = 0, H = 0;
    let level: Float32Array = new Float32Array(0);   // current activation
    let mask: Float32Array = new Float32Array(0);    // 1 where the label covers a dot
    let raf = 0;
    let t = 0;

    /**
     * Sample the label into the grid so any string works without a hand-coded font.
     *
     * Rasterised at SS× the grid resolution and area-averaged down. Drawing straight into
     * a cols×rows bitmap loses the strokes entirely — at that size antialiasing eats them
     * and the letters read as noise.
     */
    function buildMask() {
      mask = new Float32Array(cols * rows);
      if (!label || cols < 4 || rows < 4) return;

      const SS = 8;
      const w = cols * SS;
      const h = rows * SS;
      const off = document.createElement('canvas');
      off.width = w;
      off.height = h;
      const octx = off.getContext('2d');
      if (!octx) return;

      octx.textAlign = 'center';
      octx.textBaseline = 'middle';

      // Largest size that fits both axes, so wide grids don't stretch the wordmark.
      let size = Math.floor(h * 0.62);
      for (; size > 4; size--) {
        octx.font = `800 ${size}px system-ui, sans-serif`;
        if (octx.measureText(label).width <= w * 0.86) break;
      }
      octx.font = `800 ${size}px system-ui, sans-serif`;
      octx.fillStyle = '#fff';
      octx.fillText(label, w / 2, h / 2);

      const px = octx.getImageData(0, 0, w, h).data;
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          let sum = 0;
          for (let sy = 0; sy < SS; sy++) {
            const row = (y * SS + sy) * w;
            for (let sx = 0; sx < SS; sx++) {
              sum += px[(row + x * SS + sx) * 4 + 3];
            }
          }
          mask[y * cols + x] = sum / (SS * SS * 255);
        }
      }
    }

    function resize() {
      const rect = canvas!.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = rect.width;
      H = rect.height;
      canvas!.width = Math.max(1, Math.floor(W * dpr));
      canvas!.height = Math.max(1, Math.floor(H * dpr));
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);

      cols = Math.max(1, Math.floor(W / spacing));
      rows = Math.max(1, Math.floor(H / spacing));
      ox = (W - (cols - 1) * spacing) / 2;
      oy = (H - (rows - 1) * spacing) / 2;

      level = new Float32Array(cols * rows);
      buildMask();
      // Always leave a rendered frame behind, even if the loop is stopped — a
      // backgrounded or off-screen tab should show a still image, not a blank canvas.
      // Activation eases 16% per frame, so settle it before the one visible paint.
      if (ctx) for (let i = 0; i < 24; i++) paint();
    }

    /** Where each phase wants this dot to sit, 0..1. */
    function target(cx: number, cy: number, i: number, nd: number, ang: number): number {
      const p = phaseRef.current;

      if (!activeRef.current || p === 'idle') {
        // Wordmark, with a slow diagonal shimmer crossing it. Coverage drives intensity
        // directly so edge dots sit between on and off rather than hard-clipping.
        const shimmer = 0.5 + 0.5 * Math.sin(t * 0.9 - (cx + cy) * 0.25);
        const ink = mask[i];
        return ink > 0.18
          ? Math.min(1, 0.45 + ink * 0.45 + shimmer * 0.2)
          : 0.05 + shimmer * 0.04;
      }

      if (p === 'listening') {
        // Sonar rings out from center, plus the pull inward from the edges.
        const vol = Math.min(1, volRef.current * 1.6);
        const ring = Math.sin(nd * 9 - t * 3.4);
        const pull = Math.max(0, Math.sin(nd * 4 + t * 2.2)) * 0.35;
        return Math.max(0.05, (0.35 + vol * 0.65) * Math.max(0, ring) + pull * vol);
      }

      if (p === 'thinking') {
        // A band sweeping around the field.
        const sweep = Math.cos(ang - t * 1.5);
        const band = Math.max(0, sweep - 0.55) / 0.45;
        return 0.08 + band * 0.85 * (1 - nd * 0.35);
      }

      if (p === 'speaking') {
        // Radial spectrum: bass at the centre, treble at the rim.
        const f = freqRef.current;
        if (f && f.length) {
          const bin = Math.min(f.length - 1, Math.floor(nd * (f.length - 1)));
          const v = f[bin] ?? 0;
          return Math.max(0.06, Math.min(1, v * 1.5 + 0.1));
        }
        const wave = Math.max(0, Math.sin(nd * 7 - t * 4));
        return 0.1 + wave * 0.7;
      }

      // error — a slow uniform pulse
      return 0.25 + 0.35 * (0.5 + 0.5 * Math.sin(t * 4));
    }

    /** Render exactly one frame. Safe to call when the loop is stopped. */
    function paint() {
      t += reduced ? 0.004 : 0.016;
      ctx!.clearRect(0, 0, W, H);
      ctx!.globalAlpha = 1; // reset — alpha is varied per dot below

      // Use the inherited colour as-is and vary alpha via globalAlpha. Parsing the
      // computed string is not safe here — Tailwind v4 emits color-mix()/oklch for
      // opacity variants, which no naive rgb regex survives.
      const p = phaseRef.current;
      const inherited = getComputedStyle(canvas!).color || 'rgb(120,120,120)';
      const tint = activeRef.current && p !== 'idle'
        ? `rgb(${ACCENT[0]},${ACCENT[1]},${ACCENT[2]})`
        : inherited;
      const cxm = (cols - 1) / 2;
      const cym = (rows - 1) / 2;
      const maxD = Math.hypot(cxm, cym) || 1;
      const ease = reduced ? 0.06 : 0.16;

      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          const i = y * cols + x;
          const dx = x - cxm;
          const dy = y - cym;
          const nd = Math.hypot(dx, dy) / maxD;
          const ang = Math.atan2(dy, dx);

          const want = target(x, y, i, nd, ang);
          level[i] += (want - level[i]) * ease;
          const a = level[i];

          // Active dots grow and darken together — the reference reads as stark ink on
          // pale grey, so keep the inactive floor low and let actives run near solid.
          const r = dotRadius * (0.62 + a * 1.85);

          ctx!.globalAlpha = 0.07 + Math.pow(a, 1.35) * 0.93;
          ctx!.beginPath();
          ctx!.arc(ox + x * spacing, oy + y * spacing, r, 0, Math.PI * 2);
          ctx!.fillStyle = tint;
          ctx!.fill();
        }
      }
    }

    function loop() {
      paint();
      raf = requestAnimationFrame(loop);
    }
    // `raf` doubles as the running flag — 0 means stopped.

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    // Only animate while actually on screen and the tab is in front. Each instance runs
    // its own rAF loop over every dot, so an off-screen grid is pure battery burn — and
    // a page can hold several at once.
    let onScreen = false;
    const start = () => {
      if (raf || !onScreen || document.hidden) return;
      raf = requestAnimationFrame(loop);
    };
    const stop = () => {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    };

    const io = new IntersectionObserver(([e]) => {
      onScreen = e.isIntersecting;
      onScreen ? start() : stop();
    }, { threshold: 0 });
    io.observe(canvas);

    const onVis = () => (document.hidden ? stop() : start());
    document.addEventListener('visibilitychange', onVis);

    return () => {
      stop();
      io.disconnect();
      ro.disconnect();
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [label, spacing, dotRadius]);

  return <canvas ref={canvasRef} className={className} style={{ width: '100%', height: '100%' }} />;
}
