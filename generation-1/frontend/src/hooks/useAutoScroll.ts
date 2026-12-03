'use client';
import { useEffect, useRef } from 'react';

export function useAutoScroll(deps: any[]) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // Always scroll to bottom on new messages
    requestAnimationFrame(() => {
      el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return ref;
}
