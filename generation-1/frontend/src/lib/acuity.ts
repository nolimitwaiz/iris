/**
 * Acuity is the spine of the visual language.
 *
 * The agent returns a status on every turn (green → emergency). Rather than pinning a
 * badge somewhere, that status sets the temperature of the whole surface: field wash,
 * rule colour, accent. The screen should feel different when something is wrong, before
 * anyone reads a word.
 */
export type Acuity = 'green' | 'yellow' | 'red' | 'emergency';

export interface AcuityTokens {
  /** Ambient wash behind the surface. */
  field: string;
  /** Hairlines, rules, dividers. */
  rule: string;
  /** Accent for marks, values, active state. */
  accent: string;
  /** Text colour on accent. */
  onAccent: string;
  /** Short human label; empty when nothing is worth saying. */
  label: string;
}

export const ACUITY: Record<Acuity, AcuityTokens> = {
  green: {
    field: 'transparent',
    rule: 'color-mix(in oklab, currentColor 8%, transparent)',
    accent: '#E8783A',
    onAccent: '#fff',
    label: '',
  },
  yellow: {
    field: 'radial-gradient(120% 80% at 50% 0%, rgba(214,158,46,0.10), transparent 70%)',
    rule: 'rgba(214,158,46,0.28)',
    accent: '#D69E2E',
    onAccent: '#1a1a1a',
    label: 'worth watching',
  },
  red: {
    field: 'radial-gradient(120% 80% at 50% 0%, rgba(212,119,107,0.14), transparent 70%)',
    rule: 'rgba(212,119,107,0.34)',
    accent: '#D4776B',
    onAccent: '#fff',
    label: 'needs attention',
  },
  emergency: {
    field: 'radial-gradient(120% 90% at 50% 0%, rgba(212,60,50,0.20), transparent 72%)',
    rule: 'rgba(212,60,50,0.45)',
    accent: '#D43C32',
    onAccent: '#fff',
    label: 'urgent',
  },
};

export function acuityOf(status?: string): Acuity {
  if (status === 'emergency' || status === 'red' || status === 'yellow') return status;
  return 'green';
}

/** Highest acuity across a set of turns — drives the ambient field. */
export function peakAcuity(statuses: Array<string | undefined>): Acuity {
  const order: Acuity[] = ['green', 'yellow', 'red', 'emergency'];
  return statuses.reduce<Acuity>((peak, s) => {
    const a = acuityOf(s);
    return order.indexOf(a) > order.indexOf(peak) ? a : peak;
  }, 'green');
}
