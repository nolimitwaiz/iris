'use client';
import { useRef, useEffect } from 'react';
import type { IrisPhase } from './WaveBar';

const COLORS: Record<string, { dark: number[]; light: number[] }> = {
  idle:      { dark: [255,255,255], light: [80,80,80] },
  listening: { dark: [80,220,130],  light: [40,170,90] },
  thinking:  { dark: [200,200,255], light: [100,100,180] },
  speaking:  { dark: [255,165,50],  light: [220,130,20] },
  error:     { dark: [230,60,60],   light: [200,50,50] },
  breathing: { dark: [100,180,255], light: [60,130,200] },
};

const NUM_LINES = 100;

function spawnLines(W: number, H: number, cx: number, cy: number) {
  const lines: any[] = [];
  for (let i = 0; i < NUM_LINES; i++) {
    const side = Math.floor(Math.random() * 4);
    let sx: number, sy: number;
    if (side === 0) { sx = Math.random() * W; sy = -20 - Math.random() * 40; }
    else if (side === 1) { sx = Math.random() * W; sy = H + 20 + Math.random() * 40; }
    else if (side === 2) { sx = -20 - Math.random() * 40; sy = Math.random() * H; }
    else { sx = W + 20 + Math.random() * 40; sy = Math.random() * H; }
    const angle = Math.atan2(cy - sy, cx - sx);
    const dist = Math.sqrt((cx - sx) ** 2 + (cy - sy) ** 2);
    lines.push({
      sx, sy, angle, dist, delay: Math.random() * 0.2,
      len: 40 + Math.random() * 100, thick: 0.5 + Math.random() * 1.5,
      freq: 0.8 + Math.random() * 3, waveAmp: 3 + Math.random() * 10,
      seed: Math.random() * Math.PI * 2, pull: 0.45 + Math.random() * 0.55,
    });
  }
  return lines;
}

interface Props {
  phase: IrisPhase;
  active: boolean;
  volumeLevel?: number;
  frequencyData?: number[];
  showLines?: boolean; // false = ring only (for ambient display), true = converging lines + ring (voice mode)
}

export function VoiceCanvas({ phase, active, volumeLevel = 0, frequencyData, showLines = true }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const vRef = useRef({ phase, active });
  const stRef = useRef({
    time: 0, progress: 0, ringAlpha: 0, amp: 0, breath: 0,
    cr: 255, cg: 255, cb: 255,
    noise: Array.from({ length: 20 }, () => Math.random() * Math.PI * 2),
    lines: [] as any[],
  });

  const volRef = useRef(0);
  const freqRef = useRef<number[]>(new Array(128).fill(0));
  const smoothFreqRef = useRef<number[]>(new Array(128).fill(0));
  useEffect(() => { vRef.current.phase = phase; }, [phase]);
  useEffect(() => { volRef.current = volumeLevel; }, [volumeLevel]);
  useEffect(() => { if (frequencyData) freqRef.current = frequencyData; }, [frequencyData]);
  const showLinesRef = useRef(showLines);
  useEffect(() => { showLinesRef.current = showLines; }, [showLines]);

  useEffect(() => {
    vRef.current.active = active;
    if (active && canvasRef.current && showLinesRef.current) {
      const r = canvasRef.current.getBoundingClientRect();
      stRef.current.lines = spawnLines(r.width, r.height, r.width / 2, r.height / 2);
      stRef.current.progress = 0;
      stRef.current.ringAlpha = 0;
      stRef.current.amp = 0;
    }
  }, [active]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dpr = window.devicePixelRatio || 1;
    let animId: number;

    const resize = () => {
      const r = canvas.getBoundingClientRect();
      canvas.width = r.width * dpr;
      canvas.height = r.height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const draw = () => {
      const r = canvas.getBoundingClientRect();
      const W = r.width, H = r.height, cx = W / 2, cy = H / 2;
      // Responsive ring radius — bigger on larger screens
      const screenW = window.innerWidth;
      const radiusScale = screenW >= 1024 ? 0.28 : screenW >= 768 ? 0.24 : 0.20;
      const base = Math.min(W, H) * radiusScale;
      const s = stRef.current;
      const p = vRef.current.phase;
      const isActive = vRef.current.active;

      ctx.clearRect(0, 0, W, H);
      s.time += 0.016;
      s.breath += 0.006;
      const breathe = Math.sin(s.breath) * 0.006;
      for (let i = 0; i < s.noise.length; i++) s.noise[i] += 0.003 + i * 0.0004;

      if (isActive) s.progress = Math.min(s.progress + 0.009, 1);
      else s.progress = Math.max(s.progress - 0.012, 0);

      const converge = Math.min(s.progress / 0.55, 1);
      const ringFade = showLinesRef.current ? Math.max((s.progress - 0.35) / 0.65, 0) : 1;
      s.ringAlpha += ((ringFade > 0 ? 1 : 0) - s.ringAlpha) * (showLinesRef.current ? 0.05 : 0.15);

      const tc = (COLORS[p] || COLORS.idle).dark;
      s.cr += (tc[0] - s.cr) * 0.45;
      s.cg += (tc[1] - s.cg) * 0.45;
      s.cb += (tc[2] - s.cb) * 0.45;
      const cR = Math.round(s.cr), cG = Math.round(s.cg), cB = Math.round(s.cb);

      // Converging lines
      if (showLinesRef.current && s.lines.length > 0 && converge > 0 && converge < 1) {
        for (const l of s.lines) {
          let t = Math.max(converge - l.delay, 0) / (1 - l.delay);
          t = Math.min(t, 1);
          const gravity = 1 - Math.pow(1 - t, 2.2 * l.pull);
          const fadeOut = 1 - Math.pow(gravity, 2.5);
          if (fadeOut <= 0.003) continue;

          const traveled = l.dist * gravity;
          const hx = l.sx + Math.cos(l.angle) * traveled;
          const hy = l.sy + Math.sin(l.angle) * traveled;
          const stretch = gravity < 0.5 ? 1 + gravity * 2 : Math.max(0.05, (1 - gravity) * 3.5);
          const tailLen = l.len * stretch * (1 - gravity * gravity);
          const tx = hx - Math.cos(l.angle) * tailLen;
          const ty = hy - Math.sin(l.angle) * tailLen;
          const perpX = -Math.sin(l.angle);
          const perpY = Math.cos(l.angle);
          const waveDecay = (1 - gravity) * (1 - gravity);

          ctx.beginPath();
          for (let si = 0; si <= 28; si++) {
            const frac = si / 28;
            let px = tx + (hx - tx) * frac;
            let py = ty + (hy - ty) * frac;
            const envelope = Math.sin(frac * Math.PI);
            const wave = Math.sin(frac * l.freq * Math.PI + s.time * 3 + l.seed) * l.waveAmp * waveDecay * envelope;
            const shimmer = Math.sin(frac * l.freq * 1.8 * Math.PI + s.time * 5 + l.seed * 2.7) * l.waveAmp * 0.2 * waveDecay * envelope;
            px += perpX * (wave + shimmer);
            py += perpY * (wave + shimmer);
            si === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
          }

          const brightness = Math.min(gravity * 2.5, 1) * fadeOut;
          const alpha = 0.10 + brightness * 0.20;
          ctx.strokeStyle = `rgba(255,255,255,${alpha})`;
          ctx.lineWidth = l.thick * Math.max(fadeOut, 0.2);
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.stroke();
        }
      }

      // Ring
      if (s.ringAlpha > 0.005) {
        const ra = s.ringAlpha;
        let speed: number, layers: any[], targetAmp: number, easeRate: number;

        if (p === 'listening') {
          targetAmp = 12 + Math.sin(s.time * 0.7) * 5 + Math.sin(s.time * 1.3) * 3;
          speed = 0.8; easeRate = 0.06;
          layers = [
            { as:0.3, freqs:[2,4,6], amps:[0.5,0.35,0.15], alpha:0.08, lw:0.8, sm:0.6, po:0 },
            { as:0.5, freqs:[2,5,8], amps:[0.45,0.35,0.2], alpha:0.15, lw:1, sm:0.75, po:1.5 },
            { as:0.75, freqs:[2,4,7], amps:[0.4,0.35,0.25], alpha:0.25, lw:1.4, sm:0.85, po:2.8 },
            { as:1.0, freqs:[2,3,5,8], amps:[0.35,0.3,0.2,0.15], alpha:0.75, lw:2, sm:1.0, po:0 },
          ];
        } else if (p === 'speaking') {
          targetAmp = 25 + Math.sin(s.time * 2.1) * 10 + Math.sin(s.time * 3.9) * 6;
          speed = 2.2; easeRate = 0.06;
          layers = [
            { as:0.25, freqs:[3,8,15], amps:[0.4,0.35,0.25], alpha:0.07, lw:0.8, sm:0.7, po:0 },
            { as:0.5, freqs:[4,10,16], amps:[0.4,0.35,0.25], alpha:0.13, lw:1, sm:0.8, po:1.2 },
            { as:0.75, freqs:[3,7,13,19], amps:[0.3,0.3,0.25,0.15], alpha:0.22, lw:1.4, sm:0.9, po:2.5 },
            { as:1.0, freqs:[2,5,11,17,23], amps:[0.22,0.22,0.22,0.18,0.16], alpha:0.8, lw:2, sm:1.0, po:0 },
          ];
        } else if (p === 'thinking') {
          targetAmp = 10 + Math.sin(s.time * 4.5) * 5 + Math.sin(s.time * 7) * 3;
          speed = 3.5; easeRate = 0.06;
          layers = [
            { as:0.3, freqs:[4,9,14], amps:[0.45,0.35,0.2], alpha:0.05, lw:0.8, sm:0.7, po:0 },
            { as:0.55, freqs:[5,11,17], amps:[0.4,0.35,0.25], alpha:0.1, lw:1, sm:0.8, po:1.5 },
            { as:0.8, freqs:[3,8,14], amps:[0.4,0.35,0.25], alpha:0.18, lw:1.3, sm:0.9, po:3 },
            { as:1.0, freqs:[3,7,12,18], amps:[0.3,0.3,0.25,0.15], alpha:0.65, lw:1.6, sm:1.0, po:0 },
          ];
        } else {
          targetAmp = 4 + Math.sin(s.time * 0.5) * 2;
          speed = 0.3; easeRate = 0.06;
          layers = [
            { as:0.5, freqs:[2,3,5], amps:[0.5,0.3,0.2], alpha:0.12, lw:1, sm:0.5, po:0 },
            { as:0.8, freqs:[2,4,6], amps:[0.4,0.35,0.25], alpha:0.25, lw:1.5, sm:0.7, po:1.5 },
            { as:1.0, freqs:[2,3,5,7], amps:[0.35,0.3,0.2,0.15], alpha:0.7, lw:2, sm:1.0, po:0 },
          ];
        }

        // Smooth frequency data to prevent jitter
        const freq = freqRef.current;
        for (let i = 0; i < 128; i++) {
          smoothFreqRef.current[i] += (freq[i] - smoothFreqRef.current[i]) * 0.3;
        }
        const smoothFreq = smoothFreqRef.current;

        // Amplitude: base sine waves + FFT voice data
        const volBoost = 1.0 + volRef.current * 1.5;
        s.amp += (targetAmp * volBoost - s.amp) * easeRate;

        // How much FFT drives the shape (0 = pure sine, 1 = pure voice)
        const fftMix = (p === 'listening' || p === 'speaking') ? 0.6 : 0;

        for (const l of layers) {
          ctx.beginPath();
          for (let i = 0; i <= 512; i++) {
            const angle = (i / 512) * Math.PI * 2;

            // Base wave from sine harmonics
            let wave = 0;
            for (let f = 0; f < l.freqs.length; f++)
              wave += Math.sin(angle * l.freqs[f] + s.time * speed * l.sm + l.po + s.noise[f % s.noise.length]) * l.amps[f];

            // FFT voice displacement — map 128 bins around the 512-point circle
            if (fftMix > 0) {
              const binIndex = Math.floor((i / 512) * 128) % 128;
              const fftValue = smoothFreq[binIndex] || 0;
              wave = wave * (1 - fftMix) + fftValue * fftMix * 1.5;
            }

            if (p === 'error' && s.amp > 3) wave += (Math.random() - 0.5) * 0.15;
            const rad = base * (1 + breathe) + wave * s.amp * l.as * ra;
            ctx.lineTo(cx + Math.cos(angle) * rad, cy + Math.sin(angle) * rad);
          }
          ctx.closePath();
          ctx.strokeStyle = `rgba(${cR},${cG},${cB},${l.alpha * ra})`;
          ctx.lineWidth = l.lw;
          ctx.lineJoin = 'round';
          ctx.stroke();
        }

        // Glow
        if (s.amp * ra > 4) {
          ctx.save();
          ctx.filter = `blur(${Math.min(s.amp * ra * 0.35, 18)}px)`;
          const gl = layers[layers.length - 1];
          ctx.beginPath();
          for (let i = 0; i <= 512; i++) {
            const angle = (i / 512) * Math.PI * 2;
            let wave = 0;
            for (let f = 0; f < gl.freqs.length; f++)
              wave += Math.sin(angle * gl.freqs[f] + s.time * speed + s.noise[f % s.noise.length]) * gl.amps[f];
            const rad = base * (1 + breathe) + wave * s.amp * 0.85 * ra;
            ctx.lineTo(cx + Math.cos(angle) * rad, cy + Math.sin(angle) * rad);
          }
          ctx.closePath();
          ctx.strokeStyle = `rgba(${cR},${cG},${cB},${Math.min(s.amp * ra * 0.005, 0.16)})`;
          ctx.lineWidth = 4;
          ctx.stroke();
          ctx.restore();
        }
      }

      animId = requestAnimationFrame(draw);
    };

    animId = requestAnimationFrame(draw);
    return () => { window.removeEventListener('resize', resize); cancelAnimationFrame(animId); };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
    />
  );
}
