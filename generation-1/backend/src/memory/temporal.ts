import { db } from '../db/supabase.js';

/**
 * Iris's sense of time.
 *
 * Measured before writing this: asked "what is today's date?", Iris answered "It's October
 * 26th" on 8 August 2026. Not a refusal, not a hedge — a confident fabrication, and Sentry
 * passed it. The cause was simple: nothing in the prompt or the context bundle ever carried
 * a clock, so the model answered from whatever date its pretraining made plausible.
 *
 * Time is not decoration in this product. Heart failure is a disease of *rates* — three
 * pounds overnight is an emergency and three pounds over a month is nothing. An assistant
 * that cannot tell those apart cannot do the job, and a patient who has been silent for
 * eleven days is a clinical signal that only exists if something is counting.
 */

export interface TemporalContext {
  /** Local wall clock, spelled out for the model. */
  now: Date;
  nowText: string;
  partOfDay: 'morning' | 'afternoon' | 'evening' | 'night';
  /** Whole days since the patient last said anything. null when they never have. */
  daysSinceLastContact: number | null;
  /** Human phrasing of the gap — "yesterday", "6 days ago". */
  lastContactText: string | null;
  /** Whole days since their last recorded weight/check-in. */
  daysSinceLastCheckIn: number | null;
  checkedInToday: boolean;
}

const DAY = 86_400_000;

function partOf(h: number): TemporalContext['partOfDay'] {
  if (h < 5) return 'night';
  if (h < 12) return 'morning';
  if (h < 17) return 'afternoon';
  if (h < 22) return 'evening';
  return 'night';
}

/** Whole days between two instants, by calendar day rather than by 24h blocks. */
function daysBetween(then: Date, now: Date): number {
  const a = new Date(then.getFullYear(), then.getMonth(), then.getDate());
  const b = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((b.getTime() - a.getTime()) / DAY);
}

function gapText(days: number): string {
  if (days <= 0) return 'earlier today';
  if (days === 1) return 'yesterday';
  if (days < 7) return `${days} days ago`;
  if (days < 14) return 'about a week ago';
  if (days < 31) return `${Math.round(days / 7)} weeks ago`;
  if (days < 60) return 'about a month ago';
  return `${Math.round(days / 30)} months ago`;
}

export async function buildTemporalContext(patientId: string): Promise<TemporalContext> {
  const now = new Date();

  const [lastActivity, recentCheckIns] = await Promise.all([
    db.getLastActivity(patientId).catch(() => null),
    db.getRecentCheckIns(patientId, 30).catch(() => [] as any[]),
  ]);

  let daysSinceLastContact: number | null = null;
  let lastContactText: string | null = null;
  if (lastActivity) {
    daysSinceLastContact = daysBetween(new Date(lastActivity), now);
    lastContactText = gapText(daysSinceLastContact);
  }

  let daysSinceLastCheckIn: number | null = null;
  const latest = (recentCheckIns || [])[0];
  if (latest?.created_at) daysSinceLastCheckIn = daysBetween(new Date(latest.created_at), now);

  return {
    now,
    nowText: now.toLocaleString('en-US', {
      weekday: 'long', month: 'long', day: 'numeric', year: 'numeric',
      hour: 'numeric', minute: '2-digit',
    }),
    partOfDay: partOf(now.getHours()),
    daysSinceLastContact,
    lastContactText,
    daysSinceLastCheckIn,
    checkedInToday: daysSinceLastCheckIn === 0,
  };
}

/**
 * The block injected into the prompt.
 *
 * Phrased as facts rather than instructions. The model is bad at arithmetic on dates and
 * good at repeating a stated one, so the gap is computed here and handed over already
 * worded — "6 days ago" — instead of leaving it to infer from timestamps.
 */
export function formatTemporal(t: TemporalContext): string {
  const lines = [`Right now it is ${t.nowText}. It is ${t.partOfDay}.`];

  if (t.daysSinceLastContact === null) {
    lines.push('This is the first time this patient has spoken to you.');
  } else if (t.daysSinceLastContact === 0) {
    lines.push('You already spoke with them earlier today.');
  } else {
    lines.push(
      `You last spoke ${t.lastContactText} (${t.daysSinceLastContact} day${t.daysSinceLastContact === 1 ? '' : 's'} ago).`
    );
    if (t.daysSinceLastContact >= 7) {
      lines.push('That is a long gap. Acknowledge it warmly once — do not interrogate them about it.');
    }
  }

  if (t.daysSinceLastCheckIn === null) {
    lines.push('They have never recorded a weight.');
  } else if (t.checkedInToday) {
    lines.push('They have already logged a weight today — do not ask again.');
  } else {
    lines.push(`Their last recorded weight was ${gapText(t.daysSinceLastCheckIn)}.`);
  }

  lines.push(
    'Never state a date or a time span you were not given here. If asked something about ' +
    'timing this does not cover, say you are not sure rather than estimating.'
  );

  return lines.join(' ');
}
