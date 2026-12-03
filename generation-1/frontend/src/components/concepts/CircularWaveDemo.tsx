'use client';

import { useEffect, useMemo, useState } from 'react';
import { VoiceCanvas } from '@/components/VoiceCanvas';
import type { IrisPhase } from '@/components/WaveBar';

const phases: IrisPhase[] = ['idle', 'listening', 'thinking', 'speaking', 'error'];

export function CircularWaveDemo({ title = 'Voice Orb Test Bed' }: { title?: string }) {
  const [phase, setPhase] = useState<IrisPhase>('idle');
  const [active, setActive] = useState(true);
  const [autoCycle, setAutoCycle] = useState(true);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!autoCycle) return;
    const interval = setInterval(() => {
      setPhase((prev) => {
        const idx = phases.indexOf(prev);
        return phases[(idx + 1) % phases.length];
      });
    }, 2500);
    return () => clearInterval(interval);
  }, [autoCycle]);

  useEffect(() => {
    const interval = setInterval(() => setTick((t) => t + 1), 100);
    return () => clearInterval(interval);
  }, []);

  const volumeLevel = useMemo(() => {
    if (!active) return 0;
    if (phase === 'speaking') return 0.45 + Math.abs(Math.sin(tick * 0.35)) * 0.55;
    if (phase === 'listening') return 0.2 + Math.abs(Math.sin(tick * 0.22)) * 0.45;
    if (phase === 'thinking') return 0.1 + Math.abs(Math.sin(tick * 0.15)) * 0.2;
    if (phase === 'error') return 0.3 + Math.abs(Math.sin(tick * 0.6)) * 0.5;
    return 0.12 + Math.abs(Math.sin(tick * 0.08)) * 0.15;
  }, [active, phase, tick]);

  const frequencyData = useMemo(() => {
    const arr = new Array(128).fill(0);
    const speed = phase === 'speaking' ? 0.9 : phase === 'listening' ? 0.45 : 0.2;
    const amp = phase === 'speaking' ? 0.9 : phase === 'listening' ? 0.7 : 0.35;
    for (let i = 0; i < 128; i++) {
      const wave =
        Math.sin((i / 12) + tick * speed) * 0.5 +
        Math.sin((i / 7) + tick * speed * 0.6) * 0.3 +
        Math.sin((i / 21) + tick * speed * 1.3) * 0.2;
      arr[i] = Math.max(0, wave * amp);
    }
    return arr;
  }, [phase, tick]);

  return (
    <section className="rounded-2xl border border-border bg-card p-4">
      <h2 className="text-sm font-semibold">{title}</h2>
      <p className="mt-1 text-xs text-muted-foreground">
        Real `VoiceCanvas` animation with local phase/volume/frequency simulation.
      </p>

      <div className="mt-3 flex flex-wrap gap-2">
        <button
          onClick={() => setActive((v) => !v)}
          className="rounded-lg border border-border px-2.5 py-1 text-xs"
        >
          {active ? 'Deactivate' : 'Activate'}
        </button>
        <button
          onClick={() => setAutoCycle((v) => !v)}
          className="rounded-lg border border-border px-2.5 py-1 text-xs"
        >
          {autoCycle ? 'Auto-cycle: ON' : 'Auto-cycle: OFF'}
        </button>
        {phases.map((p) => (
          <button
            key={p}
            onClick={() => {
              setAutoCycle(false);
              setPhase(p);
            }}
            className={
              p === phase
                ? 'rounded-lg bg-primary px-2.5 py-1 text-xs text-white'
                : 'rounded-lg border border-border px-2.5 py-1 text-xs'
            }
          >
            {p}
          </button>
        ))}
      </div>

      <div className="relative mt-4 h-52 overflow-hidden rounded-xl border border-dashed border-border bg-background">
        <VoiceCanvas
          phase={phase}
          active={active}
          showLines={false}
          volumeLevel={volumeLevel}
          frequencyData={frequencyData}
        />
        <div className="pointer-events-none absolute inset-x-0 bottom-2 text-center text-[11px] text-muted-foreground">
          phase: {phase} | active: {String(active)} | volume: {volumeLevel.toFixed(2)}
        </div>
      </div>
    </section>
  );
}

