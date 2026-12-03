'use client';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { IrisMatrix, type MatrixPhase } from '@/components/IrisMatrix';

const PHASES: MatrixPhase[] = ['idle', 'listening', 'thinking', 'speaking', 'error'];

const NOTES: Record<MatrixPhase, string> = {
  idle: 'Wordmark held in the grid, slow shimmer crossing it.',
  listening: 'Sonar rings out from centre, amplitude drives reach.',
  thinking: 'A band sweeps around the field.',
  speaking: 'Radial spectrum — bass at centre, treble at the rim.',
  error: 'Slow uniform pulse.',
};

export default function MatrixConcept() {
  const [phase, setPhase] = useState<MatrixPhase>('idle');
  const [vol, setVol] = useState(0.5);
  const [freq, setFreq] = useState<number[]>(new Array(128).fill(0));

  // Stand-in for real audio so the reactive phases can be judged without a mic.
  useEffect(() => {
    if (phase !== 'speaking') return;
    let raf = 0;
    let t = 0;
    const tick = () => {
      t += 0.05;
      setFreq(Array.from({ length: 128 }, (_, i) => {
        const decay = Math.exp(-i / 45);
        return Math.max(0, (Math.sin(t * 2 + i * 0.18) * 0.5 + 0.5) * decay);
      }));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [phase]);

  return (
    <div className="min-h-dvh bg-background text-foreground px-6 py-10">
      <Link href="/concepts" className="inline-flex items-center gap-2 text-xs text-foreground/40 mb-10 hover:text-foreground/70">
        <ArrowLeft className="w-3.5 h-3.5" /> concepts
      </Link>

      <h1 className="text-2xl font-semibold mb-1">Iris Matrix</h1>
      <p className="text-sm text-foreground/40 mb-10 max-w-lg">
        One dot field for every state. The wordmark dissolves into the reactive surface and
        reassembles — each dot eases toward its target rather than cutting between components.
      </p>

      {/* Live driver */}
      <div className="mb-10 p-6 rounded-3xl border border-border/40">
        <div className="flex flex-wrap gap-2 mb-6">
          {PHASES.map(p => (
            <button
              key={p}
              onClick={() => setPhase(p)}
              className={`px-4 h-9 rounded-full text-xs transition-all ${
                phase === p ? 'bg-[#E8783A] text-white' : 'bg-foreground/[0.04] text-foreground/50 hover:bg-foreground/[0.08]'
              }`}
            >
              {p}
            </button>
          ))}
        </div>

        <div className="h-72 max-w-lg mx-auto text-foreground">
          <IrisMatrix phase={phase} active volumeLevel={vol} frequencyData={freq} spacing={12} dotRadius={1.8} />
        </div>

        <p className="text-xs text-foreground/35 mt-4">{NOTES[phase]}</p>

        {phase === 'listening' && (
          <label className="flex items-center gap-3 mt-4 text-xs text-foreground/40">
            volume
            <input
              type="range" min={0} max={1} step={0.01} value={vol}
              onChange={e => setVol(Number(e.target.value))}
              className="flex-1 max-w-xs accent-[#E8783A]"
            />
            {vol.toFixed(2)}
          </label>
        )}
      </div>

      {/* All states at a glance */}
      <h2 className="text-xs uppercase tracking-widest text-foreground/30 mb-4">every state</h2>
      <div className="grid grid-cols-2 md:grid-cols-3 gap-4 mb-10">
        {PHASES.map(p => (
          <div key={p} className="rounded-2xl border border-border/40 p-4">
            <div className="h-36 text-foreground">
              <IrisMatrix phase={p} active volumeLevel={0.7} frequencyData={freq} />
            </div>
            <p className="text-[11px] text-foreground/35 mt-2">{p}</p>
          </div>
        ))}
      </div>

      {/* Density and label variants */}
      <h2 className="text-xs uppercase tracking-widest text-foreground/30 mb-4">density &amp; label</h2>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {[
          { spacing: 10, dotRadius: 1.6, label: 'IRIS', note: 'dense · 10px' },
          { spacing: 14, dotRadius: 2, label: 'IRIS', note: 'default · 14px' },
          { spacing: 20, dotRadius: 3, label: '', note: 'sparse · no label' },
        ].map(v => (
          <div key={v.note} className="rounded-2xl border border-border/40 p-4">
            <div className="h-36 text-foreground">
              <IrisMatrix phase="idle" active spacing={v.spacing} dotRadius={v.dotRadius} label={v.label} />
            </div>
            <p className="text-[11px] text-foreground/35 mt-2">{v.note}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
