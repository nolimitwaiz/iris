'use client';
import { useRef, useEffect, useCallback } from 'react';

export type IrisPhase = 'idle' | 'listening' | 'thinking' | 'speaking' | 'error' | 'breathing';

const PHASES: Record<string, any> = {
  idle: {
    amp: (t: number) => 2,
    speed: 0.4, ease: 0.025,
    layers: [
      { as:0.3, freqs:[3,7,13], amps:[0.5,0.3,0.2], alpha:0.05, lw:0.8, sm:0.6, po:0 },
      { as:0.5, freqs:[4,9,14], amps:[0.45,0.35,0.2], alpha:0.1, lw:1, sm:0.75, po:1.8 },
      { as:0.75, freqs:[3,6,11,17], amps:[0.35,0.3,0.2,0.15], alpha:0.18, lw:1.4, sm:0.9, po:3.2 },
      { as:1.0, freqs:[2,5,9,15,21], amps:[0.25,0.25,0.2,0.17,0.13], alpha:0.6, lw:1.8, sm:1.0, po:0 },
    ],
    color: { dark: [255,255,255], light: [80,80,80] },
  },
  listening: {
    amp: (t: number) => 10 + Math.sin(t * 0.7) * 4 + Math.sin(t * 1.3) * 2,
    speed: 0.8, ease: 0.06,
    layers: [
      { as:0.3, freqs:[2,4,6], amps:[0.5,0.35,0.15], alpha:0.08, lw:0.8, sm:0.6, po:0 },
      { as:0.5, freqs:[2,5,8], amps:[0.45,0.35,0.2], alpha:0.15, lw:1, sm:0.75, po:1.5 },
      { as:0.75, freqs:[2,4,7], amps:[0.4,0.35,0.25], alpha:0.25, lw:1.4, sm:0.85, po:2.8 },
      { as:1.0, freqs:[2,3,5,8], amps:[0.35,0.3,0.2,0.15], alpha:0.75, lw:2, sm:1.0, po:0 },
    ],
    color: { dark: [80,220,130], light: [40,170,90] },
  },
  thinking: {
    amp: (t: number) => 8 + Math.sin(t * 4.5) * 4 + Math.sin(t * 7) * 2,
    speed: 3.5, ease: 0.06,
    layers: [
      { as:0.3, freqs:[4,9,14], amps:[0.45,0.35,0.2], alpha:0.05, lw:0.8, sm:0.7, po:0 },
      { as:0.55, freqs:[5,11,17], amps:[0.4,0.35,0.25], alpha:0.1, lw:1, sm:0.8, po:1.5 },
      { as:0.8, freqs:[3,8,14], amps:[0.4,0.35,0.25], alpha:0.18, lw:1.3, sm:0.9, po:3 },
      { as:1.0, freqs:[3,7,12,18], amps:[0.3,0.3,0.25,0.15], alpha:0.65, lw:1.6, sm:1.0, po:0 },
    ],
    color: { dark: [200,200,255], light: [100,100,180] },
  },
  speaking: {
    amp: (t: number) => 16 + Math.sin(t * 2.1) * 6 + Math.sin(t * 3.9) * 3 + Math.sin(t * 6.3) * 2,
    speed: 2.2, ease: 0.06,
    layers: [
      { as:0.25, freqs:[3,8,15], amps:[0.4,0.35,0.25], alpha:0.07, lw:0.8, sm:0.7, po:0 },
      { as:0.5, freqs:[4,10,16], amps:[0.4,0.35,0.25], alpha:0.13, lw:1, sm:0.8, po:1.2 },
      { as:0.75, freqs:[3,7,13,19], amps:[0.3,0.3,0.25,0.15], alpha:0.22, lw:1.4, sm:0.9, po:2.5 },
      { as:1.0, freqs:[2,5,11,17,23], amps:[0.22,0.22,0.22,0.18,0.16], alpha:0.8, lw:2, sm:1.0, po:0 },
    ],
    color: { dark: [255,165,50], light: [220,130,20] },
  },
  error: {
    amp: (t: number) => 6 + Math.sin(t * 8) * 3 + Math.sin(t * 13) * 2,
    speed: 6, ease: 0.15,
    layers: [
      { as:0.4, freqs:[7,13,19,29], amps:[0.3,0.3,0.25,0.15], alpha:0.1, lw:0.8, sm:1.2, po:0 },
      { as:0.7, freqs:[5,11,23,31], amps:[0.25,0.3,0.25,0.2], alpha:0.15, lw:1, sm:1.1, po:1 },
      { as:1.0, freqs:[3,9,17,27,37], amps:[0.2,0.2,0.25,0.2,0.15], alpha:0.55, lw:1.5, sm:1.0, po:0 },
    ],
    color: { dark: [230,60,60], light: [200,50,50] },
  },
  breathing: {
    amp: (t: number) => 4 + Math.sin(t * 0.5) * 2,
    speed: 0.3, ease: 0.06,
    layers: [
      { as:0.5, freqs:[2,3,5], amps:[0.5,0.3,0.2], alpha:0.12, lw:1, sm:0.5, po:0 },
      { as:0.8, freqs:[2,4,6], amps:[0.4,0.35,0.25], alpha:0.25, lw:1.5, sm:0.7, po:1.5 },
      { as:1.0, freqs:[2,3,5,7], amps:[0.35,0.3,0.2,0.15], alpha:0.7, lw:2, sm:1.0, po:0 },
    ],
    color: { dark: [100,180,255], light: [60,130,200] },
  },
};

interface Props {
  phase: IrisPhase;
  voiceActive: boolean;
  frequencyData?: number[];
  className?: string;
}

export function WaveBar({ phase, voiceActive, frequencyData, className }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const vRef = useRef({ voice: voiceActive, phase });
  const freqRef = useRef<number[]>(new Array(128).fill(0));
  const smoothFreqRef = useRef<number[]>(new Array(128).fill(0));
  const stRef = useRef({
    t: 0, m: 0, amp: 0, breath: 0,
    cr: 255, cg: 255, cb: 255,
    noise: Array.from({ length: 20 }, () => Math.random() * Math.PI * 2),
    bx: 0, by: 0, bw: 0, bh: 0,
  });

  useEffect(() => { vRef.current.voice = voiceActive; }, [voiceActive]);
  useEffect(() => { vRef.current.phase = phase; }, [phase]);
  useEffect(() => { if (frequencyData) freqRef.current = frequencyData; }, [frequencyData]);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const dpr = window.devicePixelRatio || 1;
    let animId: number;

    const fit = () => {
      const r = c.getBoundingClientRect();
      c.width = r.width * dpr;
      c.height = r.height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const w = Math.min(r.width - 48, 520);
      stRef.current.bw = w;
      stRef.current.bh = 48;
      stRef.current.bx = (r.width - w) / 2;
      stRef.current.by = (r.height - 48) / 2; // centered vertically
    };
    fit();
    window.addEventListener('resize', fit);

    function rrPt(angle: number, cx: number, cy: number, hw: number, hh: number, r: number): [number, number] {
      const co = Math.cos(angle), si = Math.sin(angle);
      let x: number, y: number;
      if (Math.abs(co) * hh > Math.abs(si) * hw) {
        x = (co > 0 ? 1 : -1) * hw;
        y = si * hw / (Math.abs(co) || 0.001);
      } else {
        x = co * hh / (Math.abs(si) || 0.001);
        y = (si > 0 ? 1 : -1) * hh;
      }
      const cxr = hw - r, cyr = hh - r;
      if (Math.abs(x) > cxr && Math.abs(y) > cyr) {
        const a = Math.atan2(y - (y > 0 ? cyr : -cyr), x - (x > 0 ? cxr : -cxr));
        x = (x > 0 ? cxr : -cxr) + Math.cos(a) * r;
        y = (y > 0 ? cyr : -cyr) + Math.sin(a) * r;
      }
      return [cx + x, cy + y];
    }

    const loop = () => {
      const rect = c.getBoundingClientRect();
      const W = rect.width, H = rect.height;
      const $ = stRef.current;
      const V = vRef.current;
      const ph = PHASES[V.phase] || PHASES.idle;

      ctx.clearRect(0, 0, W, H);
      $.t += 0.016;
      $.breath += 0.006;
      const breathe = Math.sin($.breath) * 0.006;
      for (let i = 0; i < $.noise.length; i++) $.noise[i] += 0.003 + i * 0.0004;

      $.m += ((V.voice ? 1 : 0) - $.m) * 0.045;
      const m = $.m;

      // Auto dark/light based on system preference
      const isDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      const tc = isDark ? ph.color.dark : ph.color.light;
      $.cr += (tc[0] - $.cr) * 0.45;
      $.cg += (tc[1] - $.cg) * 0.45;
      $.cb += (tc[2] - $.cb) * 0.45;
      const R = Math.round($.cr), G = Math.round($.cg), B = Math.round($.cb);

      const bcx = $.bx + $.bw / 2, bcy = $.by + $.bh / 2;
      const hw = $.bw / 2, hh = $.bh / 2, br = $.bh / 2;
      // Responsive ring radius — smaller, centered
      const screenW = window.innerWidth;
      const ringScale = screenW >= 1024 ? 0.14 : screenW >= 768 ? 0.15 : 0.13;
      const ringR = Math.min(W, H) * ringScale;
      const safeY = Math.min(bcy, H - 54 - ringR - 30);
      const cx = bcx, cy = bcy + (safeY - bcy) * m;

      const targetAmp = ph.amp($.t) * m;
      $.amp += (targetAmp - $.amp) * ph.ease;

      const isErr = V.phase === 'error';
      const isSpk = V.phase === 'speaking';
      const spd = ph.speed;

      // Ghost bar outline — hide completely when morphed to orb
      if (m < 0.85) {
        const ga = isDark ? (1 - m) * 0.10 : (1 - m) * 0.12;
        ctx.beginPath();
        ctx.moveTo($.bx + br, $.by);
        ctx.lineTo($.bx + $.bw - br, $.by);
        ctx.arcTo($.bx + $.bw, $.by, $.bx + $.bw, $.by + br, br);
        ctx.lineTo($.bx + $.bw, $.by + $.bh - br);
        ctx.arcTo($.bx + $.bw, $.by + $.bh, $.bx + $.bw - br, $.by + $.bh, br);
        ctx.lineTo($.bx + br, $.by + $.bh);
        ctx.arcTo($.bx, $.by + $.bh, $.bx, $.by + $.bh - br, br);
        ctx.lineTo($.bx, $.by + br);
        ctx.arcTo($.bx, $.by, $.bx + br, $.by, br);
        ctx.closePath();
        ctx.strokeStyle = `rgba(${R},${G},${B},${ga})`;
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      // Smooth FFT frequency data
      const freq = freqRef.current;
      for (let fi = 0; fi < 128; fi++) {
        smoothFreqRef.current[fi] += (freq[fi] - smoothFreqRef.current[fi]) * 0.3;
      }
      const fftMix = V.voice ? 0.5 : 0;

      // Wave ring
      if (m > 0.005) {
        const mcx = bcx + (cx - bcx) * m;
        const mcy = bcy + (cy - bcy) * m;

        for (const l of ph.layers) {
          ctx.beginPath();
          for (let i = 0; i <= 512; i++) {
            const angle = (i / 512) * Math.PI * 2;
            const cosA = Math.cos(angle), sinA = Math.sin(angle);
            const [rx, ry] = rrPt(angle, bcx, bcy, hw, hh, br);
            const cpx = cx + cosA * (ringR * (1 + breathe));
            const cpy = cy + sinA * (ringR * (1 + breathe));
            let px = rx + (cpx - rx) * m;
            let py = ry + (cpy - ry) * m;

            let wave = 0;
            for (let f = 0; f < l.freqs.length; f++)
              wave += Math.sin(angle * l.freqs[f] + $.t * spd * l.sm + l.po + $.noise[f % $.noise.length]) * l.amps[f];
            // Blend FFT voice data
            if (fftMix > 0) {
              const binIdx = Math.floor((i / 512) * 128) % 128;
              wave = wave * (1 - fftMix) + (smoothFreqRef.current[binIdx] || 0) * fftMix * 1.5;
            }
            if (isErr && $.amp > 3) wave += (Math.random() - 0.5) * 0.15;
            if (isSpk && $.amp > 10) wave += Math.sin(angle * 29 + $.t * 8) * 0.05 * ($.amp / 40);

            const dx = px - mcx, dy = py - mcy;
            const dist = Math.sqrt(dx * dx + dy * dy) || 1;
            px += (dx / dist) * wave * $.amp * l.as;
            py += (dy / dist) * wave * $.amp * l.as;
            i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
          }
          ctx.closePath();
          const barA = isDark ? 0.08 : 0.10;
          ctx.strokeStyle = `rgba(${R},${G},${B},${barA + (l.alpha - barA) * m})`;
          ctx.lineWidth = 1 + (l.lw - 1) * m;
          ctx.lineJoin = 'round';
          ctx.stroke();
        }

        // Glow
        if ($.amp * m > 4) {
          const gl = ph.layers[ph.layers.length - 1];
          ctx.beginPath();
          for (let i = 0; i <= 512; i++) {
            const angle = (i / 512) * Math.PI * 2;
            const cosA = Math.cos(angle), sinA = Math.sin(angle);
            const [rx, ry] = rrPt(angle, bcx, bcy, hw, hh, br);
            const cpx = cx + cosA * ringR, cpy = cy + sinA * ringR;
            let px = rx + (cpx - rx) * m, py = ry + (cpy - ry) * m;
            let wave = 0;
            for (let f = 0; f < gl.freqs.length; f++)
              wave += Math.sin(angle * gl.freqs[f] + $.t * spd + $.noise[f % $.noise.length]) * gl.amps[f];
            const dx = px - mcx, dy = py - mcy;
            const dist = Math.sqrt(dx * dx + dy * dy) || 1;
            px += (dx / dist) * wave * $.amp * 0.85;
            py += (dy / dist) * wave * $.amp * 0.85;
            i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.strokeStyle = `rgba(${R},${G},${B},${Math.min($.amp * m * 0.004, 0.1)})`;
          ctx.lineWidth = 5;
          ctx.lineJoin = 'round';
          ctx.stroke();
        }
      }

      animId = requestAnimationFrame(loop);
    };

    animId = requestAnimationFrame(loop);
    return () => {
      window.removeEventListener('resize', fit);
      cancelAnimationFrame(animId);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className={className}
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}
    />
  );
}
