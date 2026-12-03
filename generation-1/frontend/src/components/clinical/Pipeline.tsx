'use client';
import { cn } from '@/lib/utils';

export type StageName =
  | 'triage' | 'classify' | 'retrieve' | 'compile' | 'investigate' | 'tools'
  | 'generate' | 'ground' | 'sentry' | 'correct' | 'reconcile' | 'deliver';

export interface StageEvent {
  stage: StageName;
  status: 'start' | 'done' | 'skip';
  detail?: string;
  data?: any;
  ms?: number;
}

/** Order the agent actually executes in. */
const ORDER: StageName[] = [
  'classify', 'retrieve', 'tools', 'investigate', 'generate', 'ground', 'sentry', 'correct', 'reconcile', 'deliver',
];

const LABEL: Record<StageName, string> = {
  triage: 'Triage',
  classify: 'Read the question',
  retrieve: 'Pull guidelines',
  compile: 'Compile state',
  investigate: 'Weigh hypotheses',
  tools: 'Check your record',
  generate: 'Draft the answer',
  ground: 'Verify every claim',
  sentry: 'Clinical review',
  correct: 'Revise',
  reconcile: 'Reconcile actions',
  deliver: 'Deliver',
};

/** Stages that only appear when they actually fire. */
const CONDITIONAL: StageName[] = ['correct', 'reconcile', 'triage', 'compile', 'investigate'];

const TONE: Record<string, string> = {
  held: '#D4776B',
  flagged: '#D69E2E',
  approved: '#5B8A6F',
};

/**
 * The agent's pipeline, live.
 *
 * Iris is a multi-stage system — classify, retrieve, call tools, generate, ground-check,
 * gate, reconcile — and a UI that shows only the final sentence hides all of it, including
 * the moments that matter most (a claim failing verification, a clinical hold). This
 * renders the machine working.
 */
export function Pipeline({ events, compact }: { events: StageEvent[]; compact?: boolean }) {
  if (!events.length) return null;

  const byStage = new Map<StageName, StageEvent>();
  const toolRuns: StageEvent[] = [];
  for (const e of events) {
    if (e.stage === 'tools' && e.status === 'done') toolRuns.push(e);
    // last event per stage wins — 'done' supersedes 'start'
    byStage.set(e.stage, e);
  }

  const visible = ORDER.filter(s => byStage.has(s) || !CONDITIONAL.includes(s));
  const activeIdx = visible.findIndex(s => byStage.get(s)?.status === 'start');

  return (
    <div className={cn('space-y-1', compact && 'space-y-0.5')}>
      {visible.map((s, i) => {
        const e = byStage.get(s);
        const running = e?.status === 'start';
        const skipped = e?.status === 'skip';
        const done = e?.status === 'done';
        const pending = !e && (activeIdx === -1 || i > activeIdx);

        const verdictTone = s === 'sentry' && e?.detail ? TONE[e.detail] : undefined;

        return (
          <div key={s} className="flex items-baseline gap-2.5 text-[11px] leading-5">
            <span
              className={cn(
                'w-1.5 h-1.5 rounded-full shrink-0 translate-y-[-1px] transition-all',
                running && 'animate-pulse',
              )}
              style={{
                background: verdictTone
                  ? verdictTone
                  : done ? 'currentColor'
                  : running ? '#E8783A'
                  : 'transparent',
                border: pending || skipped ? '1px solid currentColor' : undefined,
                opacity: pending ? 0.18 : skipped ? 0.25 : done ? 0.45 : 1,
              }}
            />
            <span
              className={cn(
                'transition-colors',
                running ? 'text-foreground/70' : done ? 'text-foreground/45' : 'text-foreground/20',
              )}
            >
              {LABEL[s]}
            </span>

            {/* Each tool that ran, listed under the tools row */}
            {s === 'tools' && toolRuns.length > 0 && (
              <span className="text-foreground/30">
                {toolRuns.map(t => t.detail?.replace(/_/g, ' ')).join(' · ')}
              </span>
            )}

            {s !== 'tools' && e?.detail && (
              <span style={verdictTone ? { color: verdictTone } : undefined}
                className={verdictTone ? '' : 'text-foreground/30'}>
                {e.detail}
              </span>
            )}

            {typeof e?.ms === 'number' && e.ms > 250 && (
              <span className="ml-auto tabular-nums text-foreground/20">{(e.ms / 1000).toFixed(1)}s</span>
            )}
          </div>
        );
      })}
    </div>
  );
}
