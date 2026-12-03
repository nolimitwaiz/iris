'use client';
import { useEffect, useState, useMemo, useCallback } from 'react';
import Link from 'next/link';
import { providerApi, patientApi } from '@/lib/api';
import { MemorySurface, type MemoryNode } from '@/components/clinical/MemorySurface';
import { IrisOrbField } from '@/components/IrisOrbField';
import { Search, List, Orbit, ArrowRight } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * The panel.
 *
 * A list of 85 escalations fails the way 150 unreviewed holds fail: volume without triage.
 * The clinician's real question is "which of my patients changed in a way that matters",
 * and a list cannot express change or disagreement.
 *
 * Three views over one dataset — language (Iris's briefing), shape (the strip), and
 * enumeration (the list, kept as a fallback rather than the default).
 *
 * On the strip: u is time since last contact, v is stance — self-report against observed
 * data. The twist is the point. The dangerous patient is the one who says they are fine
 * while the data disagrees, and that patient sits where the surface inverts.
 */

interface Patient {
  id: string;
  name?: string;
  last_weight?: number | null;
  nyha_class?: number | null;
  updated_at?: string;
  created_at?: string;
}

const DAY = 86_400_000;

export default function ProviderPanel() {
  const [providerId, setProviderId] = useState('');
  const [patients, setPatients] = useState<Patient[]>([]);
  const [escalations, setEscalations] = useState<any[]>([]);
  const [briefing, setBriefing] = useState('');
  const [stats, setStats] = useState<{ escalations?: number; urgent?: number; totalPatients?: number }>({});
  const [briefingLoading, setBriefingLoading] = useState(true);
  const [view, setView] = useState<'strip' | 'list'>('strip');
  const [query, setQuery] = useState('');
  const [answer, setAnswer] = useState('');
  const [asking, setAsking] = useState(false);
  const [selected, setSelected] = useState<MemoryNode | null>(null);

  useEffect(() => {
    const id = localStorage.getItem('iris_provider_id') || 'demo-provider';
    setProviderId(id);
    Promise.all([
      providerApi.getPatients(id).catch(() => ({ patients: [] })),
      providerApi.getEscalations(id).catch(() => ({ escalations: [] })),
    ]).then(([p, e]) => {
      setPatients(p.patients || []);
      setEscalations((e.escalations || []).filter((x: any) => !x.resolved));
    });

    // Bounded: the briefing is the headline, but it must never leave the page in a
    // permanent loading state if the backend is slow — fall through to the counts instead.
    const ctl = new AbortController();
    const bail = setTimeout(() => ctl.abort(), 12_000);
    fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'}/api/provider/briefing`, { signal: ctl.signal })
      .then(r => r.json())
      .then(d => { setBriefing(d.briefing || ''); setStats(d.stats || {}); })
      .catch(() => {})
      .finally(() => { clearTimeout(bail); setBriefingLoading(false); });
    return () => { clearTimeout(bail); ctl.abort(); };
  }, []);

  /** Patients that open escalations point at — the ones with something outstanding. */
  const flagged = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of escalations) {
      const w = e.urgency === 'emergency' ? 1 : e.urgency === 'urgent' ? 0.75 : 0.45;
      m.set(e.patient_id, Math.max(m.get(e.patient_id) ?? 0, w));
    }
    return m;
  }, [escalations]);

  const nodes = useMemo<MemoryNode[]>(() => {
    const now = Date.now();
    return patients.map((p) => {
      const last = new Date(p.updated_at || p.created_at || now).getTime();
      const daysSince = Math.min(30, Math.max(0, (now - last) / DAY));
      const acuity = flagged.get(p.id) ?? 0;

      // Stance: an open escalation is observed evidence (+); silence with no data is
      // self-report territory (−). Patients whose two sides disagree land near the twist.
      const reported = p.nyha_class ? (p.nyha_class - 2) / 2 : 0;
      const stance = Math.max(-1, Math.min(1, acuity > 0 ? 0.55 + acuity * 0.4 : -0.35 + reported * 0.5));

      return {
        id: p.id,
        t: daysSince / 30,
        stance,
        label: `${p.name || 'Unnamed'} · ${Math.round(daysSince)}d since contact`,
        kind: acuity >= 0.9 ? 'escalation' : acuity > 0 ? 'symptom' : 'note',
        significance: 0.25 + acuity * 0.75,
      } as MemoryNode;
    });
  }, [patients, flagged]);

  const ask = useCallback(async () => {
    const q = query.trim();
    if (!q || asking || !providerId) return;
    setAsking(true);
    setAnswer('');
    try {
      const r = await patientApi.sendMessage(q, providerId, 'provider');
      setAnswer(r.response || '');
    } catch {
      setAnswer("Couldn't reach Iris just now.");
    }
    setAsking(false);
  }, [query, asking, providerId]);

  // Distinct patients with something open — the same number the briefing quotes, so the
  // sentence and the counter can never disagree.
  const needsAttention = nodes.filter(n => (n.significance ?? 0) > 0.5);
  const attentionCount = stats.escalations ?? needsAttention.length;

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <div className="max-w-4xl mx-auto px-6 py-10">

        {/* ── Briefing: language first ─────────────────────────────── */}
        <section className="mb-9">
          <div className="flex items-start gap-4">
            <div className="w-14 h-14 shrink-0 -mt-1">
              <IrisOrbField phase={briefingLoading ? 'thinking' : 'idle'} rings={5} />
            </div>
            <div className="flex-1 min-w-0">
              <h1 className="text-[10px] uppercase tracking-[0.16em] text-foreground/30 mb-2">
                this morning
              </h1>
              {briefingLoading ? (
                <p className="text-sm text-foreground/25 animate-pulse">Iris is reading your panel…</p>
              ) : briefing ? (
                <p className="text-[15px] leading-relaxed text-foreground/80">{briefing}</p>
              ) : (
                <p className="text-sm text-foreground/40">
                  {attentionCount
                    ? `${attentionCount} of ${patients.length} patients have something outstanding.`
                    : `Nothing outstanding across ${patients.length} patients.`}
                </p>
              )}
            </div>
          </div>
        </section>

        {/* ── Ask: a question, not a filter ────────────────────────── */}
        <div className="flex items-center gap-2 h-12 pl-4 pr-2 rounded-full border border-foreground/[0.08] mb-3">
          <Search className="w-4 h-4 text-foreground/25 shrink-0" />
          <input
            value={query}
            onChange={e => setQuery(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') ask(); }}
            placeholder="who's gained weight this week?"
            className="flex-1 bg-transparent outline-none text-sm placeholder:text-foreground/25"
          />
          <button
            onClick={ask}
            disabled={!query.trim() || asking}
            className="w-9 h-9 rounded-full grid place-items-center bg-[#E8783A] text-white disabled:opacity-25 shrink-0"
          >
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        {answer && (
          <p className="text-sm leading-relaxed text-foreground/70 mb-8 pl-4 border-l-2 border-[#E8783A]/40">
            {answer}
          </p>
        )}

        {/* ── View switch ──────────────────────────────────────────── */}
        <div className="flex items-center justify-between mb-4">
          <p className="text-xs text-foreground/35">
            {patients.length} patients · {attentionCount} need attention
            {stats.urgent ? <span className="text-[#D43C32]"> · {stats.urgent} urgent</span> : null}
          </p>
          <div className="flex gap-1">
            {([['strip', Orbit], ['list', List]] as const).map(([v, Icon]) => (
              <button
                key={v}
                onClick={() => setView(v)}
                className={cn('w-9 h-9 rounded-full grid place-items-center transition-colors',
                  view === v ? 'bg-foreground/[0.08] text-foreground/70' : 'text-foreground/25 hover:text-foreground/50')}
              >
                <Icon className="w-4 h-4" />
              </button>
            ))}
          </div>
        </div>

        {view === 'strip' ? (
          <>
            <div className="rounded-3xl border border-foreground/[0.07] p-4">
              <MemorySurface nodes={nodes} height={480} onSelect={setSelected} />
            </div>
            <div className="flex items-center justify-between mt-3">
              <p className="text-xs text-foreground/40">
                {selected ? selected.label : 'around — time since contact · across — what they say vs what was seen'}
              </p>
              {selected && (
                <Link href={`/provider/patient/${selected.id}`} className="text-xs text-[#E8783A]">
                  open →
                </Link>
              )}
            </div>
          </>
        ) : (
          <div className="space-y-1.5">
            {nodes
              .slice()
              .sort((a, b) => (b.significance ?? 0) - (a.significance ?? 0))
              .map(n => (
                <Link
                  key={n.id}
                  href={`/provider/patient/${n.id}`}
                  className="flex items-center gap-3 px-4 py-3 rounded-xl border border-foreground/[0.06] hover:border-[#E8783A]/30 transition-colors"
                >
                  <span
                    className="w-1.5 h-1.5 rounded-full shrink-0"
                    style={{ background: (n.significance ?? 0) > 0.8 ? '#D43C32' : (n.significance ?? 0) > 0.5 ? '#D4776B' : 'currentColor', opacity: (n.significance ?? 0) > 0.5 ? 1 : 0.2 }}
                  />
                  <span className="text-sm truncate">{n.label}</span>
                </Link>
              ))}
          </div>
        )}
      </div>
    </div>
  );
}
