'use client';
import { useState, useEffect } from 'react';

const SHAPES = ['square', 'circle', 'triangle', 'heart'] as const;

interface Props {
  step?: string;
}

export function ThinkingIndicator({ step }: Props) {
  const [shapeIdx, setShapeIdx] = useState(0);

  useEffect(() => {
    const interval = setInterval(() => {
      setShapeIdx(i => (i + 1) % SHAPES.length);
    }, 800);
    return () => clearInterval(interval);
  }, []);

  const shape = SHAPES[shapeIdx];

  return (
    <div className="flex justify-start">
      <div className="bg-white/60 dark:bg-white/10 backdrop-blur-sm rounded-2xl rounded-bl-md px-4 py-3 flex items-center gap-3 shadow-sm">
        <div className="w-6 h-6 flex items-center justify-center transition-all duration-500">
          {shape === 'square' && (
            <div className="w-5 h-5 border-2 border-primary/60 rounded-sm shadow-[0_0_8px_rgba(232,120,58,0.3)] transition-all duration-300" />
          )}
          {shape === 'circle' && (
            <div className="w-5 h-5 border-2 border-primary/60 rounded-full shadow-[0_0_8px_rgba(232,120,58,0.3)] transition-all duration-300" />
          )}
          {shape === 'triangle' && (
            <div className="w-0 h-0 border-l-[9px] border-l-transparent border-r-[9px] border-r-transparent border-b-[16px] border-b-primary/60 drop-shadow-[0_0_4px_rgba(232,120,58,0.4)] transition-all duration-300" />
          )}
          {shape === 'heart' && (
            <svg viewBox="0 0 24 24" width="18" height="18" className="text-primary/60 drop-shadow-[0_0_4px_rgba(232,120,58,0.4)]">
              <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" fill="none" stroke="currentColor" strokeWidth="1.5"/>
            </svg>
          )}
        </div>
        <span className="text-sm text-muted-foreground">{step || 'Iris is thinking...'}</span>
      </div>
    </div>
  );
}
