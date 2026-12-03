'use client';
import { useMemo } from 'react';

interface ProactiveEvent {
  event_type?: string;
}

function timeOfDay(hour: number) {
  if (hour < 12) return { timeGreeting: 'Good morning', greeting: 'How are you doing this morning?' };
  if (hour < 17) return { timeGreeting: 'Good afternoon', greeting: "How's your day going?" };
  return { timeGreeting: 'Good evening', greeting: 'How are you feeling this evening?' };
}

/**
 * Time-of-day greeting and first name.
 *
 * This used to fetch proactive events itself, which duplicated the polling the patient
 * page already does — two independent requests for the same data on every mount — and the
 * `greeting` it derived from them was never read by the caller. Events are now passed in
 * so there is a single fetch owner.
 */
export function useContextualGreeting(
  patientId: string | null,
  patientName: string,
  events: ProactiveEvent[] = [],
) {
  const hasProviderMessage = events.some(e => e?.event_type === 'provider_instruction_delivery');

  return useMemo(() => {
    const { timeGreeting, greeting } = timeOfDay(new Date().getHours());
    return {
      timeGreeting,
      greeting: hasProviderMessage ? 'You have a message from your care team.' : greeting,
      firstName: patientName?.trim().split(/\s+/)[0] || '',
    };
  }, [patientName, hasProviderMessage]);
}
