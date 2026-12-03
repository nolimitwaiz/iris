'use client';

import { VoiceCanvas } from '@/components/VoiceCanvas';
import type { IrisPhase } from '@/components/WaveBar';

export function IrisOrbPlacement({
  centered = false,
  phase = 'breathing',
  active = true,
}: {
  centered?: boolean;
  phase?: IrisPhase;
  active?: boolean;
}) {
  return (
    <div
      className={
        centered
          ? 'pointer-events-none fixed inset-0 z-30'
          : 'pointer-events-none fixed inset-x-0 bottom-16 z-30 flex justify-center'
      }
      aria-hidden
    >
      <div
        className={
          centered
            ? 'absolute left-1/2 top-1/2 h-72 w-72 -translate-x-1/2 -translate-y-1/2'
            : 'h-40 w-40'
        }
      >
        <VoiceCanvas phase={phase} active={active} showLines={false} />
      </div>
    </div>
  );
}

