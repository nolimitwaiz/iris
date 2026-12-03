'use client';
import { useEffect, useState } from 'react';
import type { OrbPhase } from '@/components/IrisNodes';

/**
 * Synthetic presence signal for screens without a live mic (welcome, sign-in).
 * Keeps the radial field reacting so colour + motion read as alive, not a still.
 */
export function usePresenceSignal(phase: OrbPhase): { volumeLevel: number; frequencyData: number[] } {
  const [volumeLevel, setVolumeLevel] = useState(0.35);
  const [frequencyData, setFrequencyData] = useState<number[]>(() => new Array(128).fill(0));

  useEffect(() => {
    let raf = 0;
    let t = 0;
    const tick = () => {
      t += 0.028;

      if (phase === 'listening') {
        const v = 0.42 + Math.abs(Math.sin(t * 1.15)) * 0.48 + Math.abs(Math.sin(t * 2.7)) * 0.12;
        setVolumeLevel(Math.min(1, v));
        setFrequencyData(Array.from({ length: 128 }, (_, i) => {
          const decay = Math.exp(-i / 70);
          return Math.max(0, (0.35 + 0.65 * Math.abs(Math.sin(t * 1.8 + i * 0.14))) * decay);
        }));
      } else if (phase === 'speaking') {
        const v = 0.5 + Math.abs(Math.sin(t * 2.2)) * 0.4;
        setVolumeLevel(Math.min(1, v));
        setFrequencyData(Array.from({ length: 128 }, (_, i) => {
          const decay = 0.4 + 0.6 * Math.exp(-i / 90);
          return Math.max(0, (Math.sin(t * 2.4 + i * 0.17) * 0.5 + 0.5) * decay);
        }));
      } else if (phase === 'thinking') {
        setVolumeLevel(0.28 + Math.abs(Math.sin(t * 3.2)) * 0.18);
        setFrequencyData(new Array(128).fill(0));
      } else if (phase === 'error') {
        setVolumeLevel(0.35 + Math.abs(Math.sin(t * 6)) * 0.35);
        setFrequencyData(new Array(128).fill(0));
      } else {
        // idle — slow living breath so the home field never freezes
        setVolumeLevel(0.22 + Math.abs(Math.sin(t * 0.55)) * 0.28);
        setFrequencyData(new Array(128).fill(0));
      }

      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [phase]);

  return { volumeLevel, frequencyData };
}
