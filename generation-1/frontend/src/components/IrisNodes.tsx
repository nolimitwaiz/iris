'use client';
import { useRef, useEffect } from 'react';
import { useResolvedTheme } from '@/lib/theme';

export type OrbPhase = 'idle' | 'listening' | 'thinking' | 'speaking' | 'error';

/** Plain-language colour coding — same words everywhere the phase is named. */
export const PHASE_LABEL: Record<OrbPhase, { colour: string; verb: string; hex: string }> = {
  idle:      { colour: 'grey',   verb: 'resting',      hex: '#84827F' },
  listening: { colour: 'green',  verb: 'listening',    hex: '#48B06E' },
  thinking:  { colour: 'blue',   verb: 'thinking',     hex: '#568CD6' },
  speaking:  { colour: 'orange', verb: 'speaking',     hex: '#E8783A' },
  error:     { colour: 'red',    verb: "didn't catch that", hex: '#D6483E' },
};

interface Props {
  phase?: OrbPhase;
  /** 0..1 mic amplitude. */
  volumeLevel?: number;
  /** 128 bins, 0..1. */
  frequencyData?: number[];
  /** Outer-ring node count. */
  density?: number;
  /** Legacy orb-field prop → density. @deprecated */
  rings?: number;
  className?: string;
  /** Legacy concept-page aliases. Prefer `phase` / `volumeLevel`. */
  state?: string;
  active?: boolean;
  showPull?: boolean;
  micLevel?: number;
}

type RGB = [number, number, number];

const TONE: Record<OrbPhase, RGB> = {
  idle: [132, 130, 127],
  listening: [72, 176, 110],
  thinking: [86, 140, 214],
  speaking: [232, 120, 58],
  error: [214, 72, 62],
};

const NEUTRAL_ON_DARK: RGB = [138, 136, 133];
const NEUTRAL_ON_LIGHT: RGB = [92, 88, 84];

const PULL_COUNT = 100;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const mix = (a: RGB, b: RGB, t: number): RGB =>
  [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);

interface PullLine {
  sx: number; sy: number;
  angle: number; dist: number;
  delay: number; len: number;
  thick: number; freq: number;
  waveAmp: number; seed: number; pull: number;
}

function spawnPull(W: number, H: number, cx: number, cy: number): PullLine[] {
  const lines: PullLine[] = [];
  for (let i = 0; i < PULL_COUNT; i++) {
    const side = Math.floor(Math.random() * 4);
    let sx: number, sy: number;
    if (side === 0) { sx = Math.random() * W; sy = -20 - Math.random() * 40; }
    else if (side === 1) { sx = Math.random() * W; sy = H + 20 + Math.random() * 40; }
    else if (side === 2) { sx = -20 - Math.random() * 40; sy = Math.random() * H; }
    else { sx = W + 20 + Math.random() * 40; sy = Math.random() * H; }
    const angle = Math.atan2(cy - sy, cx - sx);
    const dist = Math.hypot(cx - sx, cy - sy);
    lines.push({
      sx, sy, angle, dist,
      delay: Math.random() * 0.2,
      len: 40 + Math.random() * 100,
      thick: 0.5 + Math.random() * 1.5,
      freq: 0.8 + Math.random() * 3,
      waveAmp: 3 + Math.random() * 10,
      seed: Math.random() * Math.PI * 2,
      pull: 0.45 + Math.random() * 0.55,
    });
  }
  return lines;
}

/**
 * Iris's voice presence — classic radial nodes.
 *
 * Colour is the phase. Motion is the reaction. A patient should read the state from
 * across the room: grey rests, green opens to the voice, blue works, orange talks back,
 * red contracts.
 */
export function IrisNodes({
  phase: phaseProp,
  volumeLevel: volumeProp,
  frequencyData,
  density: densityProp,
  rings,
  className,
  state,
  active: activeProp,
  showPull = true,
  micLevel,
}: Props) {
  const phase = (phaseProp || state || 'idle') as OrbPhase;
  const volumeLevel = volumeProp ?? micLevel ?? 0;
  const density = densityProp ?? (rings != null ? Math.max(48, rings * 8) : 80);
  const active = activeProp ?? true;

  const ref = useRef<HTMLCanvasElement>(null);
  const theme = useResolvedTheme();
  const phaseRef = useRef(phase); phaseRef.current = phase;
  const volRef = useRef(volumeLevel); volRef.current = volumeLevel;
  const freqRef = useRef(frequencyData); freqRef.current = frequencyData;
  const activeRef = useRef(active); activeRef.current = active;

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const light = theme === 'light';
    const neutral = light ? NEUTRAL_ON_LIGHT : NEUTRAL_ON_DARK;
    const inkGain = light ? 0.92 : 1;

    let raf = 0;
    let W = 0, H = 0;
    let t = 0, breath = 0, rotation = 0;
    let pullProgress = 0, nodesAlpha = 0, amp = 0, micAmp = 0;
    let tone: RGB = [...neutral];
    let pullLines: PullLine[] = [];
    let lastActive = false;
    let lastPhase: OrbPhase = phaseRef.current;
    const nodePhases = Array.from({ length: density }, () => Math.random() * Math.PI * 2);

    function resize() {
      const rect = canvas!.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = rect.width; H = rect.height;
      canvas!.width = Math.max(1, W * dpr);
      canvas!.height = Math.max(1, H * dpr);
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function frame() {
      const dt = reduced ? 0.004 : 0.016;
      t += dt;
      breath += 0.005;
      ctx!.clearRect(0, 0, W, H);

      const cx = W / 2, cy = H / 2;
      const p = phaseRef.current;
      const isActive = activeRef.current;
      const vol = clamp01(volRef.current);
      const freq = freqRef.current;

      // Re-pull when presence turns on, or when leaving idle into a live phase —
      // that is what makes the home screen feel like it "wakes up".
      if ((isActive && !lastActive) || (p !== 'idle' && lastPhase === 'idle' && showPull)) {
        pullLines = spawnPull(W, H, cx, cy);
        pullProgress = 0;
      }
      lastActive = isActive;
      lastPhase = p;

      // Phase colour — snap a little faster so coding is readable.
      const want = p === 'idle' ? neutral : TONE[p];
      tone = [
        tone[0] + (want[0] - tone[0]) * 0.14,
        tone[1] + (want[1] - tone[1]) * 0.14,
        tone[2] + (want[2] - tone[2]) * 0.14,
      ];
      const R = tone[0] | 0, G = tone[1] | 0, B = tone[2] | 0;

      micAmp += (vol - micAmp) * 0.18;
      rotation += p === 'thinking' ? 0.0045 : p === 'error' ? 0.007 : p === 'speaking' ? 0.0016 : 0.0009;

      if (isActive) pullProgress = Math.min(pullProgress + 0.011, 1);
      else pullProgress = Math.max(pullProgress - 0.015, 0);
      const converge = Math.min(pullProgress / 0.55, 1);
      if (pullProgress > 0.28) nodesAlpha = Math.min(nodesAlpha + 0.03, 1);
      if (!isActive) nodesAlpha = Math.max(nodesAlpha - 0.025, 0);
      if (isActive) nodesAlpha = Math.min(nodesAlpha + 0.025, 1);

      // ── Pull lines — tinted with the arriving phase colour ──────────
      if (showPull && converge > 0 && converge < 1 && pullLines.length > 0) {
        for (const l of pullLines) {
          let u = Math.max(converge - l.delay, 0) / (1 - l.delay);
          u = Math.min(u, 1);
          const gravity = 1 - Math.pow(1 - u, 2.2 * l.pull);
          const fadeOut = 1 - Math.pow(gravity, 2.5);
          if (fadeOut <= 0.003) continue;

          const traveled = l.dist * gravity;
          const hx = l.sx + Math.cos(l.angle) * traveled;
          const hy = l.sy + Math.sin(l.angle) * traveled;
          const stretch = gravity < 0.5 ? 1 + gravity * 2 : Math.max(0.05, (1 - gravity) * 3.5);
          const tailLen = l.len * stretch * (1 - gravity * gravity);
          const tx = hx - Math.cos(l.angle) * tailLen;
          const ty = hy - Math.sin(l.angle) * tailLen;
          const perpX = -Math.sin(l.angle), perpY = Math.cos(l.angle);
          const waveDecay = (1 - gravity) * (1 - gravity);

          ctx!.beginPath();
          for (let si = 0; si <= 24; si++) {
            const frac = si / 24;
            let px = tx + (hx - tx) * frac;
            let py = ty + (hy - ty) * frac;
            const env = Math.sin(frac * Math.PI);
            const wave = Math.sin(frac * l.freq * Math.PI + t * 3 + l.seed) * l.waveAmp * waveDecay * env;
            px += perpX * wave;
            py += perpY * wave;
            si === 0 ? ctx!.moveTo(px, py) : ctx!.lineTo(px, py);
          }
          const pullRgb = mix(neutral, tone, 0.55);
          ctx!.strokeStyle = `rgba(${pullRgb[0] | 0},${pullRgb[1] | 0},${pullRgb[2] | 0},${(0.12 + Math.min(gravity * 2.5, 1) * fadeOut * 0.28) * inkGain})`;
          ctx!.lineWidth = l.thick * Math.max(fadeOut, 0.2);
          ctx!.lineCap = 'round';
          ctx!.stroke();
        }
      }

      // ── Radial nodes ────────────────────────────────────────────────
      if (nodesAlpha > 0.005) {
        const na = nodesAlpha;
        // Bigger silhouette — was 0.16, reads small on the home hero.
        const baseRadius = Math.min(W, H) * 0.24;
        const innerRadius = baseRadius * 0.14;
        const breathe = Math.sin(breath) * (2.2 + micAmp * 3);
        const micBoost = micAmp * 52;

        // Motion budgets per phase — deliberately distinct, not just recoloured idle.
        let targetAmp: number, speed: number;
        if (p === 'listening') {
          targetAmp = 18 + Math.sin(t * 2.1) * 7 + micBoost;
          speed = 1.9;
        } else if (p === 'thinking') {
          targetAmp = 9 + Math.sin(t * 5.8) * 6;
          speed = 5.2;
        } else if (p === 'speaking') {
          targetAmp = 20 + Math.sin(t * 2.4) * 8 + Math.sin(t * 4.5) * 5 + micBoost * 0.55;
          speed = 2.7;
        } else if (p === 'error') {
          targetAmp = 5 + Math.sin(t * 9) * 4;
          speed = 7;
        } else {
          // Idle still reacts to volume so a living signal on the home screen moves it.
          targetAmp = 3.5 + micAmp * 14 + Math.sin(t * 0.7) * 1.2;
          speed = 0.4;
        }

        const ease = p === 'idle' ? 0.045 : p === 'error' ? 0.16 : 0.11;
        amp += (targetAmp - amp) * ease;

        // Whole field swells with energy — colour change alone is not enough.
        const swell = 1 + micAmp * (p === 'listening' || p === 'speaking' ? 0.14 : 0.06);

        type Node = { x: number; y: number; ix: number; iy: number; disp: number };
        const nodes: Node[] = [];

        for (let i = 0; i < density; i++) {
          const baseAngle = (i / density) * Math.PI * 2;
          const angle = baseAngle + rotation;
          const ph = nodePhases[i] ?? 0;
          let wave =
            Math.sin(baseAngle * 3 + t * speed + ph) * 0.3 +
            Math.sin(baseAngle * 7 + t * speed * 1.3 + ph * 0.7) * 0.25 +
            Math.sin(baseAngle * 13 + t * speed * 0.8 + ph * 1.3) * 0.2 +
            Math.sin(baseAngle * 19 + t * speed * 1.6 + ph * 0.4) * 0.15;

          if (p === 'thinking') {
            // Two-lobe bias — silhouette of work, not just faster noise.
            wave += Math.max(0, Math.cos(baseAngle * 2 - t * 2.1)) * 0.35;
          }
          if (p === 'error' && amp > 3) wave += (Math.random() - 0.5) * 0.35;

          if (freq?.length && (p === 'listening' || p === 'speaking')) {
            const bin = Math.floor((i / density) * Math.min(freq.length, 128));
            wave += (freq[bin] || 0) * 0.45;
          }

          const displacement = wave * amp + breathe;
          const nr = (baseRadius + displacement) * swell;
          const cos = Math.cos(angle), sin = Math.sin(angle);
          nodes.push({
            x: cx + cos * nr,
            y: cy + sin * nr,
            ix: cx + cos * innerRadius * swell,
            iy: cy + sin * innerRadius * swell,
            disp: Math.abs(displacement),
          });
        }

        // Spokes — stronger colour so phase reads from the lines, not only the dots.
        for (const n of nodes) {
          const intensity = Math.min(n.disp / 26, 1);
          ctx!.beginPath();
          ctx!.moveTo(n.ix, n.iy);
          ctx!.lineTo(n.x, n.y);
          ctx!.strokeStyle = `rgba(${R},${G},${B},${(0.12 + intensity * 0.32) * na * inkGain})`;
          ctx!.lineWidth = 0.8 + intensity * 0.7;
          ctx!.stroke();
        }

        // Outer ring
        ctx!.beginPath();
        ctx!.moveTo((nodes[density - 1].x + nodes[0].x) / 2, (nodes[density - 1].y + nodes[0].y) / 2);
        for (let i = 0; i < density; i++) {
          const curr = nodes[i], next = nodes[(i + 1) % density];
          ctx!.quadraticCurveTo(curr.x, curr.y, (curr.x + next.x) / 2, (curr.y + next.y) / 2);
        }
        ctx!.closePath();
        ctx!.strokeStyle = `rgba(${R},${G},${B},${0.55 * na * inkGain})`;
        ctx!.lineWidth = 1.4;
        ctx!.lineJoin = 'round';
        ctx!.stroke();

        // Rim dots
        for (const n of nodes) {
          const intensity = Math.min(n.disp / 20, 1);
          const size = 1.15 + intensity * 2.4 + micAmp * 0.8;
          // Active phases push further toward pure phase colour.
          const colourMix = p === 'idle' ? 0.4 + intensity * 0.4 : 0.55 + intensity * 0.55;
          const rgb = mix(neutral, tone, clamp01(colourMix));

          if (intensity > 0.45 || (p !== 'idle' && intensity > 0.25)) {
            const g = ctx!.createRadialGradient(n.x, n.y, 0, n.x, n.y, size * 4.5);
            g.addColorStop(0, `rgba(${rgb[0] | 0},${rgb[1] | 0},${rgb[2] | 0},${(0.2 * Math.max(intensity, 0.4) * na).toFixed(3)})`);
            g.addColorStop(1, `rgba(${rgb[0] | 0},${rgb[1] | 0},${rgb[2] | 0},0)`);
            ctx!.fillStyle = g;
            ctx!.beginPath(); ctx!.arc(n.x, n.y, size * 4.5, 0, Math.PI * 2); ctx!.fill();
          }

          ctx!.globalAlpha = (0.4 + intensity * 0.55) * na * inkGain;
          ctx!.beginPath();
          ctx!.arc(n.x, n.y, size, 0, Math.PI * 2);
          ctx!.fillStyle = `rgb(${rgb[0] | 0},${rgb[1] | 0},${rgb[2] | 0})`;
          ctx!.fill();
        }

        // Centre
        const cR = 1.8 + micAmp * 3;
        ctx!.globalAlpha = (0.18 + micAmp * 0.4) * na * inkGain;
        ctx!.beginPath();
        ctx!.arc(cx, cy, cR, 0, Math.PI * 2);
        ctx!.fillStyle = `rgb(${R},${G},${B})`;
        ctx!.fill();
        ctx!.globalAlpha = 1;
      }

      raf = requestAnimationFrame(frame);
    }

    resize();
    if (activeRef.current && showPull) {
      const r = canvas.getBoundingClientRect();
      pullLines = spawnPull(r.width, r.height, r.width / 2, r.height / 2);
      lastActive = true;
    }
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, [density, theme, showPull]);

  return (
    <canvas
      ref={ref}
      className={className}
      style={{ width: '100%', height: '100%' }}
    />
  );
}
