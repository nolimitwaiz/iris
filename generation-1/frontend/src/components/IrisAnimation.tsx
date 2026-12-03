'use client';
import { useRef, useEffect, useCallback } from 'react';

export type IrisPhase = 'idle' | 'listening' | 'thinking' | 'speaking' | 'error' | 'breathing';

interface Props {
  phase?: IrisPhase;
  theme?: 'dark' | 'light';
  onTap?: () => void;
}

const COLORS: Record<string, { dark: number[]; light: number[] }> = {
  idle:      { dark: [255,255,255], light: [80,80,80] },
  listening: { dark: [80,220,130],  light: [40,170,90] },
  thinking:  { dark: [200,200,255], light: [100,100,180] },
  speaking:  { dark: [255,165,50],  light: [220,130,20] },
  error:     { dark: [230,60,60],   light: [200,50,50] },
  breathing: { dark: [100,180,255], light: [60,130,200] },
};

const NUM_LINES = 100;

interface Line {
  sx: number; sy: number; angle: number; dist: number;
  delay: number; len: number; thick: number; freq: number;
  waveAmp: number; seed: number; pull: number;
}

function spawnLines(W: number, H: number, cx: number, cy: number): Line[] {
  const lines: Line[] = [];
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

export default function IrisAnimation({ phase = 'idle', theme = 'dark', onTap }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const themeRef = useRef(theme);
  const phaseRef = useRef(phase);

  const st = useRef({
    time: 0, progress: 1, ringAlpha: 1, amp: 0,
    cr: 255, cg: 255, cb: 255,
    noise: Array.from({ length: 20 }, () => Math.random() * Math.PI * 2),
    breath: 0,
    activated: true,
  });

  useEffect(() => { themeRef.current = theme; }, [theme]);
  useEffect(() => { phaseRef.current = phase; }, [phase]);

  const handleTap = useCallback(() => {
    if (onTap) onTap();
  }, [onTap]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d')!;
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
      const base = Math.min(W, H) * 0.25;
      const s = st.current;
      const dark = themeRef.current === 'dark';
      const p = phaseRef.current;

      ctx.clearRect(0, 0, W, H);
      s.time += 0.016;
      s.breath += 0.006;
      const breathe = Math.sin(s.breath) * 0.006;
      for (let i = 0; i < s.noise.length; i++) s.noise[i] += 0.003 + i * 0.0004;

      if (s.activated) s.progress = Math.min(s.progress + 0.009, 1);
      else s.progress = Math.max(s.progress - 0.012, 0);

      // Color
      const tc = (COLORS[p] || COLORS.idle)[dark ? 'dark' : 'light'];
      s.cr += (tc[0] - s.cr) * 0.45;
      s.cg += (tc[1] - s.cg) * 0.45;
      s.cb += (tc[2] - s.cb) * 0.45;
      const cR = Math.round(s.cr), cG = Math.round(s.cg), cB = Math.round(s.cb);

      // Ring — always visible
      {
        const ra = s.ringAlpha;
        type Layer = { as: number; freqs: number[]; amps: number[]; alpha: number; lw: number; sm: number; po: number };
        let speed: number, layers: Layer[], targetAmp: number, easeRate: number;

        if (p === 'listening') {
          targetAmp = 22 + Math.sin(s.time * 0.9) * 10 + Math.sin(s.time * 1.7) * 6;
          speed = 0.8; easeRate = 0.06;
          layers = [
            { as:0.3, freqs:[2,4,6], amps:[0.5,0.35,0.15], alpha:0.08, lw:0.8, sm:0.6, po:0 },
            { as:0.5, freqs:[2,5,8], amps:[0.45,0.35,0.2], alpha:0.15, lw:1, sm:0.75, po:1.5 },
            { as:0.75, freqs:[2,4,7], amps:[0.4,0.35,0.25], alpha:0.25, lw:1.4, sm:0.85, po:2.8 },
            { as:1.0, freqs:[2,3,5,8], amps:[0.35,0.3,0.2,0.15], alpha:0.75, lw:2, sm:1.0, po:0 },
          ];
        } else if (p === 'speaking') {
          targetAmp = 35 + Math.sin(s.time * 2.1) * 14 + Math.sin(s.time * 3.9) * 9 + Math.sin(s.time * 6.3) * 5;
          speed = 2.2; easeRate = 0.06;
          layers = [
            { as:0.25, freqs:[3,8,15], amps:[0.4,0.35,0.25], alpha:0.07, lw:0.8, sm:0.7, po:0 },
            { as:0.5, freqs:[4,10,16], amps:[0.4,0.35,0.25], alpha:0.13, lw:1, sm:0.8, po:1.2 },
            { as:0.75, freqs:[3,7,13,19], amps:[0.3,0.3,0.25,0.15], alpha:0.22, lw:1.4, sm:0.9, po:2.5 },
            { as:1.0, freqs:[2,5,11,17,23], amps:[0.22,0.22,0.22,0.18,0.16], alpha:0.8, lw:2, sm:1.0, po:0 },
          ];
        } else if (p === 'thinking') {
          targetAmp = 14 + Math.sin(s.time * 4.5) * 8 + Math.sin(s.time * 7) * 4;
          speed = 3.5; easeRate = 0.06;
          layers = [
            { as:0.3, freqs:[4,9,14], amps:[0.45,0.35,0.2], alpha:0.05, lw:0.8, sm:0.7, po:0 },
            { as:0.55, freqs:[5,11,17], amps:[0.4,0.35,0.25], alpha:0.1, lw:1, sm:0.8, po:1.5 },
            { as:0.8, freqs:[3,8,14], amps:[0.4,0.35,0.25], alpha:0.18, lw:1.3, sm:0.9, po:3 },
            { as:1.0, freqs:[3,7,12,18], amps:[0.3,0.3,0.25,0.15], alpha:0.65, lw:1.6, sm:1.0, po:0 },
          ];
        } else if (p === 'error') {
          targetAmp = 10 + Math.sin(s.time * 8) * 6 + Math.sin(s.time * 13) * 4;
          speed = 6; easeRate = 0.15;
          layers = [
            { as:0.4, freqs:[7,13,19,29], amps:[0.3,0.3,0.25,0.15], alpha:0.1, lw:0.8, sm:1.2, po:0 },
            { as:0.7, freqs:[5,11,23,31], amps:[0.25,0.3,0.25,0.2], alpha:0.15, lw:1, sm:1.1, po:1 },
            { as:1.0, freqs:[3,9,17,27,37], amps:[0.2,0.2,0.25,0.2,0.15], alpha:0.55, lw:1.5, sm:1.0, po:0 },
          ];
        } else if (p === 'breathing') {
          targetAmp = 4 + Math.sin(s.time * 0.5) * 2;
          speed = 0.3; easeRate = 0.06;
          layers = [
            { as:0.5, freqs:[2,3,5], amps:[0.5,0.3,0.2], alpha:0.12, lw:1, sm:0.5, po:0 },
            { as:0.8, freqs:[2,4,6], amps:[0.4,0.35,0.25], alpha:0.25, lw:1.5, sm:0.7, po:1.5 },
            { as:1.0, freqs:[2,3,5,7], amps:[0.35,0.3,0.2,0.15], alpha:0.7, lw:2, sm:1.0, po:0 },
          ];
        } else {
          targetAmp = 2; speed = 0.4; easeRate = 0.025;
          layers = [
            { as:0.3, freqs:[3,7,13], amps:[0.5,0.3,0.2], alpha:0.05, lw:0.8, sm:0.6, po:0 },
            { as:0.5, freqs:[4,9,14], amps:[0.45,0.35,0.2], alpha:0.1, lw:1, sm:0.75, po:1.8 },
            { as:0.75, freqs:[3,6,11,17], amps:[0.35,0.3,0.2,0.15], alpha:0.18, lw:1.4, sm:0.9, po:3.2 },
            { as:1.0, freqs:[2,5,9,15,21], amps:[0.25,0.25,0.2,0.17,0.13], alpha:0.6, lw:1.8, sm:1.0, po:0 },
          ];
        }

        s.amp += (targetAmp - s.amp) * easeRate;

        for (const l of layers) {
          ctx.beginPath();
          for (let i = 0; i <= 512; i++) {
            const angle = (i / 512) * Math.PI * 2;
            let wave = 0;
            for (let f = 0; f < l.freqs.length; f++)
              wave += Math.sin(angle * l.freqs[f] + s.time * speed * l.sm + l.po + s.noise[f % s.noise.length]) * l.amps[f];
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
      onClick={handleTap}
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', cursor: 'pointer' }}
    />
  );
}
