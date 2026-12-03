'use client';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { IrisNodes, type OrbPhase } from '@/components/IrisNodes';
import { MemorySurface, type MemoryNode, type MemoryEdge } from '@/components/clinical/MemorySurface';

const PHASES: OrbPhase[] = ['idle', 'listening', 'thinking', 'speaking', 'error'];

const NOTE: Record<OrbPhase, string> = {
  idle: 'Grey · soft breath — resting.',
  listening: 'Green · rim opens with voice.',
  thinking: 'Blue · faster wave, rotating lobes.',
  speaking: 'Orange · larger undulation.',
  error: 'Red · tight jitter pulse.',
};

/** A denser sample graph so the surface reads as intended, not as eight lonely dots. */
function sampleGraph(): { nodes: MemoryNode[]; edges: MemoryEdge[] } {
  const kinds = ['symptom', 'measurement', 'medication', 'note', 'escalation'] as const;
  const nodes: MemoryNode[] = Array.from({ length: 34 }, (_, i) => {
    const t = i / 34;
    // patient-reported early, clinician-observed later, with drift
    const stance = Math.sin(t * Math.PI * 2.2) * 0.75;
    return {
      id: `n${i}`,
      t,
      stance,
      kind: kinds[i % kinds.length],
      label: `${kinds[i % kinds.length]} · week ${Math.floor(t * 12) + 1}`,
      significance: 0.3 + ((i * 37) % 100) / 140,
    };
  });
  const rel = ['worsening_of', 'recurrence_of', 'related_to', 'confirmed', 'overrode'] as const;
  const edges: MemoryEdge[] = [];
  for (let i = 0; i < nodes.length; i++) {
    if (i % 3 === 0 && i + 4 < nodes.length) {
      edges.push({ from: nodes[i].id, to: nodes[i + 4].id, relation: rel[i % rel.length] });
    }
    if (i % 5 === 0 && i + 11 < nodes.length) {
      edges.push({ from: nodes[i].id, to: nodes[i + 11].id, relation: 'recurrence_of' });
    }
  }
  return { nodes, edges };
}

export default function VisualsPage() {
  const [phase, setPhase] = useState<OrbPhase>('idle');
  const [vol, setVol] = useState(0.55);
  const [freq, setFreq] = useState<number[]>(new Array(128).fill(0));
  const [graph] = useState(sampleGraph);
  const [selected, setSelected] = useState<MemoryNode | null>(null);

  // stand-in audio so the reactive phases can be judged without a mic
  useEffect(() => {
    if (phase !== 'speaking') return;
    let raf = 0, t = 0;
    const tick = () => {
      t += 0.055;
      setFreq(Array.from({ length: 128 }, (_, i) => {
        const decay = 0.35 + 0.65 * Math.exp(-i / 90);
        return Math.max(0, (Math.sin(t * 2.1 + i * 0.16) * 0.5 + 0.5) * decay);
      }));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [phase]);

  // breathing volume while "listening" so the bloom is visible without a mic
  useEffect(() => {
    if (phase !== 'listening') return;
    let raf = 0, t = 0;
    const tick = () => {
      t += 0.03;
      setVol(0.35 + Math.abs(Math.sin(t)) * 0.6);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [phase]);

  return (
    <div className="min-h-dvh bg-background text-foreground px-6 py-10">
      <Link href="/concepts" className="inline-flex items-center gap-2 text-xs text-foreground/40 mb-10 hover:text-foreground/70">
        <ArrowLeft className="w-3.5 h-3.5" /> concepts
      </Link>

      <h1 className="text-2xl font-semibold mb-1">Visual system</h1>
      <p className="text-sm text-foreground/40 mb-12 max-w-lg">
        One substrate everywhere: a field of dots where meaning is carried by which ones
        light up. Never bars, never strokes.
      </p>

      {/* ── Voice ─────────────────────────────────────────────────────── */}
      <section className="mb-16">
        <h2 className="text-xs uppercase tracking-[0.16em] text-foreground/30 mb-5">voice</h2>

        <div className="flex flex-wrap gap-2 mb-8">
          {PHASES.map(p => (
            <button
              key={p}
              onClick={() => setPhase(p)}
              className={`px-4 h-9 rounded-full text-xs transition-all ${
                phase === p ? 'bg-[#E8783A] text-white' : 'bg-foreground/[0.05] text-foreground/50 hover:bg-foreground/[0.09]'
              }`}
            >
              {p}
            </button>
          ))}
        </div>

        <div className="rounded-3xl border border-border/40 p-8">
          <div className="h-[380px] mx-auto max-w-[380px]">
            <IrisNodes phase={phase} volumeLevel={vol} frequencyData={freq} />
          </div>
          <p className="text-xs text-foreground/35 text-center mt-4">{NOTE[phase]}</p>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mt-4">
          {PHASES.map(p => (
            <div key={p} className="rounded-2xl border border-border/40 p-3">
              <div className="h-28">
                <IrisNodes phase={p} volumeLevel={0.7} frequencyData={freq} density={48} />
              </div>
              <p className="text-[10px] text-foreground/35 text-center mt-1">{p}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ── Memory ────────────────────────────────────────────────────── */}
      <section>
        <h2 className="text-xs uppercase tracking-[0.16em] text-foreground/30 mb-5">memory</h2>
        <div className="rounded-3xl border border-border/40 p-4">
          <MemorySurface
            nodes={graph.nodes}
            edges={graph.edges}
            height={520}
            onSelect={setSelected}
          />
        </div>
        <div className="flex items-center justify-between mt-3">
          <p className="text-xs text-foreground/35">
            {selected ? `selected · ${selected.label}` : `${graph.nodes.length} nodes · ${graph.edges.length} relations`}
          </p>
          <p className="text-xs text-foreground/25">drag to rotate · click to pause</p>
        </div>
      </section>
    </div>
  );
}
