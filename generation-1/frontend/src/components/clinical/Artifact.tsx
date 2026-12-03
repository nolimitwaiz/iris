'use client';
import { cn } from '@/lib/utils';

/**
 * Tool output rendered as a clinical artifact rather than prose.
 *
 * The agent returns structured data for all 20 tools; the old chat surface rendered none
 * of it on the patient home and 7 of 20 anywhere. Anything without a bespoke renderer
 * falls through to a readable summary instead of vanishing.
 */

interface ArtifactProps {
  tool: string;
  data: any;
}

function Frame({ label, children, tone }: { label: string; children: React.ReactNode; tone?: string }) {
  return (
    <div className="rounded-2xl border border-foreground/[0.07] overflow-hidden">
      <div className="px-4 py-2 flex items-center gap-2 border-b border-foreground/[0.05]">
        <span
          className="w-1 h-1 rounded-full shrink-0"
          style={{ background: tone || 'currentColor', opacity: tone ? 1 : 0.25 }}
        />
        <span className="text-[10px] uppercase tracking-[0.14em] text-foreground/35">{label}</span>
      </div>
      <div className="px-4 py-3">{children}</div>
    </div>
  );
}

/** Weight series as a sparkline with the change called out. */
function WeightTrend({ data }: { data: any }) {
  const series: Array<{ weight: number }> = data?.recent_weights || [];
  const pts = series.map(s => Number(s.weight)).filter(Number.isFinite).reverse();
  const change = Number(data?.weekly_change ?? data?.daily_change ?? 0);
  const alert = !!data?.fluid_retention_alert;

  const min = Math.min(...pts), max = Math.max(...pts);
  const span = max - min || 1;
  const path = pts.map((p, i) => {
    const x = pts.length > 1 ? (i / (pts.length - 1)) * 100 : 50;
    const y = 30 - ((p - min) / span) * 26;
    return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');

  return (
    <Frame label="weight trend" tone={alert ? '#D4776B' : undefined}>
      <div className="flex items-end gap-4">
        <div>
          <div className="text-3xl font-light tabular-nums leading-none">
            {data?.current_weight ?? '—'}
            <span className="text-sm text-foreground/30 ml-1">lbs</span>
          </div>
          {Number.isFinite(change) && change !== 0 && (
            <div className={cn('text-xs mt-1.5 tabular-nums', alert ? 'text-[#D4776B]' : 'text-foreground/40')}>
              {change > 0 ? '↑' : '↓'} {Math.abs(change).toFixed(1)} lbs
            </div>
          )}
        </div>
        {pts.length > 1 && (
          <svg viewBox="0 0 100 32" preserveAspectRatio="none" className="flex-1 h-10 min-w-0">
            <path d={path} fill="none" stroke={alert ? '#D4776B' : 'currentColor'}
              strokeOpacity={alert ? 1 : 0.35} strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
          </svg>
        )}
      </div>
      {alert && <p className="text-xs text-[#D4776B] mt-3">Fluid retention pattern — flagged for your care team.</p>}
    </Frame>
  );
}

/** Interaction check as a verdict, not a paragraph. */
function MedInteractions({ data }: { data: any }) {
  const flagged: any[] = data?.interactions || [];
  const critical = !!data?.has_critical_interactions;
  const asked = data?.new_medication;

  return (
    <Frame label={asked ? `interaction check · ${asked}` : 'medications'} tone={critical ? '#D4776B' : '#5B8A6F'}>
      {flagged.length === 0 ? (
        <p className="text-sm text-foreground/55">
          No interactions found with your current medications.
        </p>
      ) : (
        <div className="space-y-2.5">
          {flagged.slice(0, 4).map((f, i) => (
            <div key={i} className="flex gap-2.5">
              <span
                className="mt-1.5 w-1.5 h-1.5 rounded-full shrink-0"
                style={{ background: f.severity === 'high' ? '#D4776B' : '#D69E2E' }}
              />
              <div className="min-w-0">
                <div className="text-sm">{f.medication || f.drug || 'Interaction'}</div>
                {f.warning && <div className="text-xs text-foreground/45 mt-0.5">{f.warning}</div>}
              </div>
            </div>
          ))}
        </div>
      )}
      {data?.universal_warning && (
        <p className="text-xs text-foreground/45 mt-3 pt-3 border-t border-foreground/[0.05]">
          {data.universal_warning}
        </p>
      )}
      {!!data?.current_medications?.length && (
        <div className="flex flex-wrap gap-1.5 mt-3">
          {data.current_medications.slice(0, 6).map((m: any, i: number) => (
            <span key={i} className="text-[11px] px-2 py-0.5 rounded-full bg-foreground/[0.04] text-foreground/50">
              {typeof m === 'string' ? m : m.name}
            </span>
          ))}
        </div>
      )}
    </Frame>
  );
}

/** NYHA as a four-stop scale — a class number means nothing on its own. */
function Nyha({ data }: { data: any }) {
  const cls = Number(data?.nyha_class) || 0;
  return (
    <Frame label="heart function" tone={cls >= 3 ? '#D4776B' : undefined}>
      <div className="flex items-center gap-1.5 mb-2">
        {[1, 2, 3, 4].map(n => (
          <div
            key={n}
            className="h-1.5 flex-1 rounded-full transition-colors"
            style={{
              background: n <= cls
                ? (cls >= 3 ? '#D4776B' : '#E8783A')
                : 'color-mix(in oklab, currentColor 10%, transparent)',
            }}
          />
        ))}
      </div>
      <div className="text-sm">
        Class {cls || '—'}
        {data?.description && <span className="text-foreground/45"> · {data.description}</span>}
      </div>
    </Frame>
  );
}

function Providers({ data }: { data: any }) {
  const list: any[] = data?.providers || [];
  return (
    <Frame label={`${data?.providers_found ?? list.length} nearby`}>
      <div className="space-y-3">
        {list.slice(0, 3).map((p, i) => (
          <div key={i} className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-sm truncate">{p.name}</div>
              <div className="text-xs text-foreground/40 truncate">
                {[p.specialty, p.city].filter(Boolean).join(' · ')}
              </div>
            </div>
            {p.phone && (
              <a href={`tel:${p.phone}`} className="text-xs text-[#E8783A] shrink-0 tabular-nums">
                {p.phone}
              </a>
            )}
          </div>
        ))}
      </div>
    </Frame>
  );
}

function Coverage({ data }: { data: any }) {
  if (!data?.has_insurance) {
    return (
      <Frame label="coverage">
        <p className="text-sm text-foreground/55">{data?.message || 'No insurance on file.'}</p>
      </Frame>
    );
  }
  const total = Number(data?.deductible?.total) || 0;
  const remaining = Number(data?.deductible?.remaining) || 0;
  const pct = total ? Math.max(0, Math.min(100, ((total - remaining) / total) * 100)) : 0;
  return (
    <Frame label="coverage">
      <div className="text-sm mb-2">{data.plan_name || data.insurance_company}</div>
      {total > 0 && (
        <>
          <div className="h-1.5 rounded-full bg-foreground/[0.06] overflow-hidden">
            <div className="h-full rounded-full bg-[#E8783A]" style={{ width: `${pct}%` }} />
          </div>
          <div className="text-xs text-foreground/40 mt-1.5 tabular-nums">
            ${(total - remaining).toLocaleString()} of ${total.toLocaleString()} deductible met
          </div>
        </>
      )}
    </Frame>
  );
}

function Escalation({ data }: { data: any }) {
  return (
    <Frame label="sent to your care team" tone="#D4776B">
      <p className="text-sm text-foreground/70">{data?.reason || 'Flagged for review.'}</p>
      {data?.recommended_action && (
        <p className="text-xs text-foreground/45 mt-1.5">{data.recommended_action}</p>
      )}
    </Frame>
  );
}

/** Anything without a bespoke renderer still shows, rather than disappearing. */
function Generic({ tool, data }: ArtifactProps) {
  const entries = Object.entries(data || {})
    .filter(([, v]) => v !== null && v !== undefined && typeof v !== 'object')
    .slice(0, 5);
  if (!entries.length) return null;
  return (
    <Frame label={tool.replace(/_/g, ' ')}>
      <dl className="space-y-1">
        {entries.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-4 text-xs">
            <dt className="text-foreground/35">{k.replace(/_/g, ' ')}</dt>
            <dd className="text-foreground/65 text-right truncate">{String(v)}</dd>
          </div>
        ))}
      </dl>
    </Frame>
  );
}

export function Artifact({ tool, data }: ArtifactProps) {
  if (!data) return null;
  switch (tool) {
    case 'check_weight_trend': return <WeightTrend data={data} />;
    case 'check_med_interactions': return <MedInteractions data={data} />;
    case 'assess_nyha_class': return <Nyha data={data} />;
    case 'find_providers':
    case 'find_affordable_care': return <Providers data={data} />;
    case 'check_insurance_coverage': return <Coverage data={data} />;
    case 'escalate_to_provider':
    case 'relay_to_provider': return <Escalation data={data} />;
    default: return <Generic tool={tool} data={data} />;
  }
}
