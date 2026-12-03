'use client';
import { useState, useEffect } from 'react';
import { MemorySurface, type MemoryNode, type MemoryEdge } from '@/components/clinical/MemorySurface';

/**
 * Everything known about the patient, on one traversable surface.
 *
 * Previously this drew chat messages alone, which made it a picture of the conversation
 * rather than of the person — weights, escalations, appointments and Iris's own tool calls
 * all existed and none of them appeared. /api/patient/:id/timeline merges every source onto
 * one axis so the surface can show the thing that actually matters in heart failure: the
 * disagreement between what someone says, what was measured, and what was done about it.
 */

const DAY = 86_400_000;

/** How long ago, in the words a person would use. Mirrors the agent's temporal context. */
function ago(ms: number): string {
  const d = Math.floor(ms / DAY);
  if (d <= 0) {
    const h = Math.floor(ms / 3_600_000);
    if (h <= 0) return 'just now';
    return `${h}h ago`;
  }
  if (d === 1) return 'yesterday';
  if (d < 7) return `${d}d ago`;
  if (d < 30) return `${Math.round(d / 7)}w ago`;
  if (d < 365) return `${Math.round(d / 30)}mo ago`;
  return `${Math.round(d / 365)}y ago`;
}

export default function MemoryPage() {
  const [nodes, setNodes] = useState<MemoryNode[]>([]);
  const [edges, setEdges] = useState<MemoryEdge[]>([]);
  const [selected, setSelected] = useState<MemoryNode | null>(null);
  const [loading, setLoading] = useState(true);
  const [span, setSpan] = useState<{ from: string; to: string } | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});

  useEffect(() => {
    const id = localStorage.getItem('iris_patient_id');
    if (!id) { setLoading(false); return; }

    const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';
    fetch(`${API}/api/patient/${id}/timeline`)
      .then(r => r.json())
      .then((d: any) => {
        const evs: any[] = d.events || [];
        if (!evs.length) { setLoading(false); return; }

        /*
         * u is real elapsed time, not event index.
         *
         * Index spacing made three events across six months look identical to three in one
         * afternoon — the axis meant to show gaps was erasing them. By timestamp, silence
         * occupies arc: a bare stretch of surface *is* the fortnight nobody heard anything.
         */
        const times = evs.map(e => new Date(e.at).getTime());
        const first = times[0];
        const last = times[times.length - 1];
        const span = Math.max(1, last - first);
        const now = Date.now();

        setNodes(evs.map((e, i) => ({
          id: e.id || `e${i}`,
          t: (times[i] - first) / span,
          stance: e.stance,
          kind: e.kind,
          significance: e.weight,
          label: `${ago(now - times[i])} · ${e.label}`,
        })));

        // Consecutive symptom mentions are the pattern worth seeing — a recurrence, not
        // just two separate complaints.
        const es: MemoryEdge[] = [];
        const symptomIdx = evs.map((e, i) => (e.kind === 'symptom' ? i : -1)).filter(i => i >= 0);
        for (let k = 1; k < symptomIdx.length; k++) {
          es.push({
            from: evs[symptomIdx[k - 1]].id,
            to: evs[symptomIdx[k]].id,
            relation: 'recurrence_of',
          });
        }
        // An escalation is preceded by whatever prompted it; link it to the event before.
        evs.forEach((e, i) => {
          if (e.kind === 'escalation' && i > 0) {
            es.push({ from: evs[i - 1].id, to: e.id, relation: 'worsening_of' });
          }
        });
        setEdges(es);

        setCounts(d.counts || {});
        setSpan({ from: ago(now - first), to: ago(now - last) });
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  return (
    <div className="min-h-dvh bg-background text-foreground px-5 py-10">
      <div className="max-w-3xl mx-auto">
        <h1 className="text-lg font-medium">Memory</h1>
        <p className="text-xs text-foreground/35 mt-1 mb-6 leading-relaxed max-w-md">
          History wound onto a single surface. Around is <strong className="text-foreground/55">real elapsed
          time</strong>, so a bare stretch is a stretch nobody heard from you. Across is stance — what you
          reported on one edge, what Iris observed on the other. The twist means they are
          the same side: keep going and the same moment returns from the opposite view.
        </p>

        <div className="rounded-3xl border border-foreground/[0.07] overflow-hidden text-foreground">
          {loading ? (
            <div className="h-[420px] grid place-items-center text-sm text-foreground/25">reading history…</div>
          ) : nodes.length === 0 ? (
            <div className="h-[420px] grid place-items-center text-sm text-foreground/25">
              No history yet.
            </div>
          ) : (
            <MemorySurface nodes={nodes} edges={edges} onSelect={setSelected} />
          )}
        </div>

        <div className="flex flex-wrap gap-4 mt-4 text-[11px] text-foreground/35">
          {/* Only legend entries this patient actually has — an empty key is noise. */}
          {([
            ['symptom', '#D4776B'], ['measurement', '#E8783A'], ['medication', '#6B9BD2'],
            ['escalation', '#D43C32'], ['appointment', '#9682C8'], ['action', '#6EB496'],
            ['said', '#96948F'], ['replied', '#787674'], ['note', '#7D7D7D'],
          ] as const)
            .filter(([label]) => counts[label])
            .map(([label, color]) => (
              <span key={label} className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full" style={{ background: color }} />
                {label} <span className="text-foreground/25">{counts[label]}</span>
              </span>
            ))}
          {span && (
            <span className="text-foreground/45">
              spans {span.from} → {span.to}
            </span>
          )}
          <span className="ml-auto">drag to rotate · click to pause</span>
        </div>

        {selected && (
          <div className="mt-6 p-4 rounded-2xl border border-foreground/[0.07]">
            <div className="text-[10px] uppercase tracking-[0.14em] text-foreground/30 mb-1">
              {selected.kind} · {selected.stance < 0 ? 'you reported'
                : selected.stance > 0.8 ? 'recorded'
                : 'Iris observed'}
            </div>
            <p className="text-sm text-foreground/75">{selected.label}</p>
          </div>
        )}
      </div>
    </div>
  );
}
