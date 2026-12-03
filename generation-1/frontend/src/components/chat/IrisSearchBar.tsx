'use client';
import { useRef, useEffect } from 'react';

const COLORS: Record<string, { dark: number[]; light: number[] }> = {
  idle:      { dark: [255,255,255], light: [80,80,80] },
  listening: { dark: [80,220,130],  light: [40,170,90] },
  thinking:  { dark: [200,200,255], light: [100,100,180] },
  speaking:  { dark: [255,165,50],  light: [220,130,20] },
  error:     { dark: [230,60,60],   light: [200,50,50] },
  breathing: { dark: [100,180,255], light: [60,130,200] },
};

interface Props {
  voiceActive: boolean;
  phase: string;
  theme?: 'dark' | 'light';
}

export function IrisSearchBar({ voiceActive, phase, theme = 'light' }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const voiceRef = useRef(voiceActive);
  const phaseRef = useRef(phase);
  const themeRef = useRef(theme);

  const st = useRef({
    time: 0, morph: 0, amp: 0,
    cr: 80, cg: 80, cb: 80,
    noise: Array.from({ length: 20 }, () => Math.random() * Math.PI * 2),
    breath: 0,
    barX: 0, barY: 0, barW: 0, barH: 0, barR: 0,
  });

  useEffect(() => { voiceRef.current = voiceActive; }, [voiceActive]);
  useEffect(() => { phaseRef.current = phase; }, [phase]);
  useEffect(() => { themeRef.current = theme; }, [theme]);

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
      const barW = Math.min(r.width - 48, 560);
      const barH = 54;
      st.current.barX = (r.width - barW) / 2;
      st.current.barY = r.height - 36 - barH;
      st.current.barW = barW;
      st.current.barH = barH;
      st.current.barR = barH / 2;
    };
    resize();
    window.addEventListener('resize', resize);

    function roundedRectPoint(angle: number, cx: number, cy: number, hw: number, hh: number, radius: number): [number, number] {
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      let x: number, y: number;
      if (Math.abs(cos) * hh > Math.abs(sin) * hw) {
        x = Math.sign(cos) * hw;
        y = sin * (hw / Math.abs(cos || 0.0001));
      } else {
        x = cos * (hh / Math.abs(sin || 0.0001));
        y = Math.sign(sin) * hh;
      }
      const cornerX = hw - radius;
      const cornerY = hh - radius;
      if (Math.abs(x) > cornerX && Math.abs(y) > cornerY) {
        const ccx = Math.sign(x) * cornerX;
        const ccy = Math.sign(y) * cornerY;
        const ca = Math.atan2(y - ccy, x - ccx);
        x = ccx + Math.cos(ca) * radius;
        y = ccy + Math.sin(ca) * radius;
      }
      return [cx + x, cy + y];
    }

    const draw = () => {
      const r = canvas.getBoundingClientRect();
      const W = r.width, H = r.height;
      const s = st.current;
      const dark = themeRef.current === 'dark';
      const isVoice = voiceRef.current;
      const p = phaseRef.current;

      ctx.clearRect(0, 0, W, H);
      s.time += 0.016;
      s.breath += 0.006;
      for (let i = 0; i < s.noise.length; i++) s.noise[i] += 0.003 + i * 0.0004;

      const morphTarget = isVoice ? 1 : 0;
      const morphDelta = morphTarget - s.morph;
      const morphSpeed = 0.09 + 0.06 * Math.abs(morphDelta); // faster when far, slower when close
      s.morph += morphDelta * morphSpeed;
      const m = s.morph;

      const barCx = s.barX + s.barW / 2;
      const barCy = s.barY + s.barH / 2;
      const barHW = s.barW / 2;
      const barHH = s.barH / 2;
      const circR = Math.min(W, H) * 0.095;

      // Safe Y: lift circle center up so wave stays within canvas
      const maxWaveRadius = circR + 40;
      const safeY = H - 36 - maxWaveRadius;
      const cx = barCx;
      const cy = barCy + (safeY - barCy) * m;

      // Color
      const tc = isVoice
        ? (COLORS[p] || COLORS.idle)[dark ? 'dark' : 'light']
        : (dark ? [255,255,255] : [80,80,80]);
      s.cr += (tc[0] - s.cr) * 0.45;
      s.cg += (tc[1] - s.cg) * 0.45;
      s.cb += (tc[2] - s.cb) * 0.45;
      const cR = Math.round(s.cr), cG = Math.round(s.cg), cB = Math.round(s.cb);

      // Amplitude
      let targetAmp = 0, speed = 0.4, easeRate = 0.025;
      if (m > 0.01) {
        if (p === 'listening') { targetAmp = 12 + Math.sin(s.time * 0.7) * 5 + Math.sin(s.time * 1.3) * 3; speed = 0.8; easeRate = 0.06; }
        else if (p === 'speaking') { targetAmp = 25 + Math.sin(s.time * 2.1) * 10 + Math.sin(s.time * 3.9) * 6 + Math.sin(s.time * 6.3) * 3; speed = 2.2; easeRate = 0.06; }
        else if (p === 'thinking') { targetAmp = 10 + Math.sin(s.time * 4.5) * 5 + Math.sin(s.time * 7) * 3; speed = 3.5; easeRate = 0.06; }
        else if (p === 'error') { targetAmp = 8 + Math.sin(s.time * 8) * 4 + Math.sin(s.time * 13) * 3; speed = 6; easeRate = 0.15; }
        else { targetAmp = 2; }
      }
      s.amp += (targetAmp * m - s.amp) * easeRate;
      const breathe = Math.sin(s.breath) * 0.006 * m;

      // Layers
      let layers;
      if (p === 'error' && m > 0.5) {
        layers = [
          { as:0.4, freqs:[7,13,19,29], amps:[0.3,0.3,0.25,0.15], alpha:0.1, lw:0.8, sm:1.2, po:0 },
          { as:0.7, freqs:[5,11,23,31], amps:[0.25,0.3,0.25,0.2], alpha:0.15, lw:1, sm:1.1, po:1 },
          { as:1.0, freqs:[3,9,17,27,37], amps:[0.2,0.2,0.25,0.2,0.15], alpha:0.55, lw:1.5, sm:1.0, po:0 },
        ];
      } else if (p === 'speaking' && m > 0.5) {
        layers = [
          { as:0.25, freqs:[3,8,15], amps:[0.4,0.35,0.25], alpha:0.07, lw:0.8, sm:0.7, po:0 },
          { as:0.5, freqs:[4,10,16], amps:[0.4,0.35,0.25], alpha:0.13, lw:1, sm:0.8, po:1.2 },
          { as:0.75, freqs:[3,7,13,19], amps:[0.3,0.3,0.25,0.15], alpha:0.22, lw:1.4, sm:0.9, po:2.5 },
          { as:1.0, freqs:[2,5,11,17,23], amps:[0.22,0.22,0.22,0.18,0.16], alpha:0.8, lw:2, sm:1.0, po:0 },
        ];
      } else {
        layers = [
          { as:0.3, freqs:[2,4,6], amps:[0.5,0.35,0.15], alpha:0.08, lw:0.8, sm:0.6, po:0 },
          { as:0.5, freqs:[2,5,8], amps:[0.45,0.35,0.2], alpha:0.15, lw:1, sm:0.75, po:1.5 },
          { as:0.75, freqs:[2,4,7], amps:[0.4,0.35,0.25], alpha:0.25, lw:1.4, sm:0.85, po:2.8 },
          { as:1.0, freqs:[2,3,5,8], amps:[0.35,0.3,0.2,0.15], alpha:0.75, lw:2, sm:1.0, po:0 },
        ];
      }

      // ── DRAW ──
      if (m < 0.02) {
        // Static pill outline
        const x = s.barX, y = s.barY, w = s.barW, h = s.barH, rr = s.barR;

        // Draw base outline
        ctx.beginPath();
        ctx.moveTo(x + rr, y);
        ctx.lineTo(x + w - rr, y);
        ctx.arcTo(x + w, y, x + w, y + rr, rr);
        ctx.lineTo(x + w, y + h - rr);
        ctx.arcTo(x + w, y + h, x + w - rr, y + h, rr);
        ctx.lineTo(x + rr, y + h);
        ctx.arcTo(x, y + h, x, y + h - rr, rr);
        ctx.lineTo(x, y + rr);
        ctx.arcTo(x, y, x + rr, y, rr);
        ctx.closePath();
        ctx.strokeStyle = `rgba(${cR},${cG},${cB},${dark ? 0.1 : 0.12})`;
        ctx.lineWidth = 1;
        ctx.stroke();

        // Two flowing glow spots — clockwise from top, counterclockwise from bottom
        const perim = 2 * (w - 2 * rr) + 2 * (h - 2 * rr) + 2 * Math.PI * rr;
        const getPointOnPerimeter = (frac: number): [number, number] => {
          let pos = (frac % 1) * perim;
          const topLen = w - 2 * rr;
          if (pos < topLen) return [x + rr + pos, y];
          pos -= topLen;
          const trCorner = Math.PI * rr / 2;
          if (pos < trCorner) { const a = pos / rr; return [x + w - rr + Math.sin(a) * rr, y + rr - Math.cos(a) * rr]; }
          pos -= trCorner;
          const rightLen = h - 2 * rr;
          if (pos < rightLen) return [x + w, y + rr + pos];
          pos -= rightLen;
          const brCorner = Math.PI * rr / 2;
          if (pos < brCorner) { const a = pos / rr; return [x + w - rr + Math.cos(a) * rr, y + h - rr + Math.sin(a) * rr]; }
          pos -= brCorner;
          const botLen = w - 2 * rr;
          if (pos < botLen) return [x + w - rr - pos, y + h];
          pos -= botLen;
          const blCorner = Math.PI * rr / 2;
          if (pos < blCorner) { const a = pos / rr; return [x + rr - Math.sin(a) * rr, y + h - rr + Math.cos(a) * rr]; }
          pos -= blCorner;
          const leftLen = h - 2 * rr;
          if (pos < leftLen) return [x, y + h - rr - pos];
          pos -= leftLen;
          const a = pos / rr;
          return [x + rr - Math.cos(a) * rr, y + rr - Math.sin(a) * rr];
        };

        // Glow 1: clockwise from top
        const [gx1, gy1] = getPointOnPerimeter(s.time * 0.12);
        const pulse1 = 0.2 + Math.sin(s.time * 2) * 0.08;
        const grad1 = ctx.createRadialGradient(gx1, gy1, 0, gx1, gy1, 50);
        grad1.addColorStop(0, `rgba(232,120,58,${pulse1})`);
        grad1.addColorStop(0.5, `rgba(232,120,58,${pulse1 * 0.3})`);
        grad1.addColorStop(1, 'rgba(232,120,58,0)');
        ctx.fillStyle = grad1;
        ctx.fillRect(gx1 - 50, gy1 - 50, 100, 100);

        // Glow 2: counterclockwise from bottom (offset by 0.5)
        const [gx2, gy2] = getPointOnPerimeter(1 - s.time * 0.1);
        const pulse2 = 0.15 + Math.sin(s.time * 1.7 + 1) * 0.06;
        const grad2 = ctx.createRadialGradient(gx2, gy2, 0, gx2, gy2, 45);
        grad2.addColorStop(0, `rgba(212,167,106,${pulse2})`);
        grad2.addColorStop(0.5, `rgba(212,167,106,${pulse2 * 0.3})`);
        grad2.addColorStop(1, 'rgba(212,167,106,0)');
        ctx.fillStyle = grad2;
        ctx.fillRect(gx2 - 45, gy2 - 45, 90, 90);
      } else {
        for (const l of layers) {
          ctx.beginPath();
          for (let i = 0; i <= 512; i++) {
            const angle = (i / 512) * Math.PI * 2;
            const cosA = Math.cos(angle);
            const sinA = Math.sin(angle);

            const [rx, ry] = roundedRectPoint(angle, barCx, barCy, barHW, barHH, s.barR);
            const circPx = cx + cosA * (circR * (1 + breathe));
            const circPy = cy + sinA * (circR * (1 + breathe));
            let px = rx + (circPx - rx) * m;
            let py = ry + (circPy - ry) * m;

            let wave = 0;
            for (let f = 0; f < l.freqs.length; f++)
              wave += Math.sin(angle * l.freqs[f] + s.time * speed * l.sm + l.po + s.noise[f % s.noise.length]) * l.amps[f];
            if (p === 'error' && s.amp > 3) wave += (Math.random() - 0.5) * 0.15;

            // Use midpoint center for wave normal calculation during morph
            const midCx = barCx + (cx - barCx) * m;
            const midCy = barCy + (cy - barCy) * m;
            const dist = Math.sqrt((px - midCx) ** 2 + (py - midCy) ** 2);
            const nx = dist > 0 ? (px - midCx) / dist : cosA;
            const ny = dist > 0 ? (py - midCy) / dist : sinA;
            px += nx * wave * s.amp * l.as;
            py += ny * wave * s.amp * l.as;

            i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
          }
          ctx.closePath();
          const barAlpha = dark ? 0.1 : 0.15;
          ctx.strokeStyle = `rgba(${cR},${cG},${cB},${barAlpha + (l.alpha - barAlpha) * m})`;
          ctx.lineWidth = 1 + (l.lw - 1) * m;
          ctx.lineJoin = 'round';
          ctx.stroke();
        }

        // Glow
        if (s.amp > 4 && m > 0.5) {
          ctx.save();
          ctx.filter = `blur(${Math.min(s.amp * m * 0.35, 18)}px)`;
          const gl = layers[layers.length - 1];
          ctx.beginPath();
          for (let i = 0; i <= 512; i++) {
            const angle = (i / 512) * Math.PI * 2;
            const cosA = Math.cos(angle);
            const sinA = Math.sin(angle);
            const [rx, ry] = roundedRectPoint(angle, barCx, barCy, barHW, barHH, s.barR);
            const circPx = cx + cosA * circR;
            const circPy = cy + sinA * circR;
            let px = rx + (circPx - rx) * m;
            let py = ry + (circPy - ry) * m;
            let wave = 0;
            for (let f = 0; f < gl.freqs.length; f++)
              wave += Math.sin(angle * gl.freqs[f] + s.time * speed + s.noise[f % s.noise.length]) * gl.amps[f];
            const midCx2 = barCx + (cx - barCx) * m;
            const midCy2 = barCy + (cy - barCy) * m;
            const dist = Math.sqrt((px - midCx2) ** 2 + (py - midCy2) ** 2);
            const nx = dist > 0 ? (px - midCx2) / dist : cosA;
            const ny = dist > 0 ? (py - midCy2) / dist : sinA;
            px += nx * wave * s.amp * 0.85;
            py += ny * wave * s.amp * 0.85;
            i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.strokeStyle = `rgba(${cR},${cG},${cB},${Math.min(s.amp * m * 0.005, 0.16)})`;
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
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}
    />
  );
}
