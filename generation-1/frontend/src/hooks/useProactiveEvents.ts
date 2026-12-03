'use client';
import { useState, useEffect, useCallback } from 'react';
import { patientApi } from '@/lib/api';
import type { ProactiveEvent } from '@/lib/types';

export function useProactiveEvents(patientId: string | null) {
  const [events, setEvents] = useState<ProactiveEvent[]>([]);

  useEffect(() => {
    if (!patientId) return;

    const poll = async () => {
      try {
        const data = await patientApi.getProactiveEvents(patientId);
        setEvents(data.events || []);
      } catch { /* silent */ }
    };

    poll();
    const interval = setInterval(poll, 30_000); // Poll every 30s
    return () => clearInterval(interval);
  }, [patientId]);

  const acknowledge = useCallback(async (eventId: string) => {
    if (!patientId) return;
    try {
      await patientApi.acknowledgeEvent(eventId, patientId);
      setEvents(prev => prev.filter(e => e.id !== eventId));
    } catch { /* silent */ }
  }, [patientId]);

  return { events, acknowledge };
}
