'use client';
import { cn } from '@/lib/utils';

export type IrisOrbPhase = 'idle' | 'listening' | 'thinking' | 'speaking' | 'error' | 'breathing';

interface Props {
  phase?: IrisOrbPhase;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_MAP = {
  sm: 'w-8 h-8',
  md: 'w-16 h-16',
  lg: 'w-32 h-32',
  xl: 'w-44 h-44',
};

export function IrisOrb({ phase = 'idle', size = 'md', className }: Props) {
  return (
    <div className={cn('iris-orb relative', SIZE_MAP[size], className)}>
      {/* Glow layer — blurred copy behind */}
      <div className={cn(
        'absolute inset-0 rounded-full opacity-50 blur-xl transition-all duration-700',
        'orb-glow',
        phase === 'listening' && 'orb-glow-listening',
        phase === 'thinking' && 'orb-glow-thinking',
        phase === 'speaking' && 'orb-glow-speaking',
        phase === 'error' && 'orb-glow-error',
        (phase === 'idle' || phase === 'breathing') && 'orb-glow-idle',
      )} />

      {/* Main gradient ring */}
      <div className={cn(
        'absolute inset-0 rounded-full',
        'orb-ring',
        phase === 'idle' && 'orb-idle',
        phase === 'breathing' && 'orb-breathing',
        phase === 'listening' && 'orb-listening',
        phase === 'thinking' && 'orb-thinking',
        phase === 'speaking' && 'orb-speaking',
        phase === 'error' && 'orb-error',
      )}>
        {/* Inner mask — creates the ring shape */}
        <div className="absolute inset-[3px] rounded-full bg-background/80 backdrop-blur-sm" />
      </div>

      {/* Center dot — subtle presence indicator */}
      <div className={cn(
        'absolute inset-0 flex items-center justify-center',
      )}>
        <div className={cn(
          'rounded-full transition-all duration-500',
          size === 'sm' ? 'w-1.5 h-1.5' : size === 'md' ? 'w-2.5 h-2.5' : size === 'lg' ? 'w-4 h-4' : 'w-5 h-5',
          phase === 'listening' && 'bg-[#5B8A6F]/60 orb-dot-pulse',
          phase === 'thinking' && 'bg-[#6B9BD2]/60 orb-dot-pulse-fast',
          phase === 'speaking' && 'bg-primary/60 orb-dot-pulse',
          phase === 'error' && 'bg-[#D4776B]/60',
          (phase === 'idle' || phase === 'breathing') && 'bg-foreground/10',
        )} />
      </div>
    </div>
  );
}

export default IrisOrb;
