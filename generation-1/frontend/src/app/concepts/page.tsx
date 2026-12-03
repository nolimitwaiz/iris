'use client';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';

/**
 * Prototype index.
 *
 * Two tiers, deliberately labelled. SHIPPING surfaces are wired to the live agent and are
 * what the product actually is. PROTOTYPE surfaces are design explorations on mock state —
 * useful for judging direction, not indicative of anything working underneath. Everything
 * here was previously named c1/c2/c3, which made them impossible to tell apart.
 */

interface Build {
  href: string;
  name: string;
  desc: string;
  status: 'shipping' | 'prototype' | 'superseded';
  live: boolean;
}

const BUILDS: Build[] = [
  {
    href: '/concepts/visuals',
    name: 'Visual system',
    desc: 'The dot-field language: radial voice nodes across all five agent states, and the memory surface. Reference for everything else.',
    status: 'shipping',
    live: false,
  },
  {
    href: '/patient/record',
    name: 'Record — patient surface',
    desc: 'The real product. Live agent pipeline, tool artifacts, provenance, inferred state. Wired to the backend.',
    status: 'shipping',
    live: true,
  },
  {
    href: '/patient/memory',
    name: 'Memory — Möbius surface',
    desc: 'Patient history on a single twisted surface. Time around, stance across. Real graph data.',
    status: 'shipping',
    live: true,
  },
  {
    href: '/provider',
    name: 'Provider dashboard',
    desc: 'Roster, escalations, Sentry review queue. Most complete surface in the product.',
    status: 'shipping',
    live: true,
  },
  {
    href: '/concepts/matrix',
    name: 'Prototype · Iris Matrix',
    desc: 'Dot-matrix wordmark that dissolves into the reactive field. Superseded by radial nodes in Visual system.',
    status: 'superseded',
    live: false,
  },
  {
    href: '/concepts/conversation',
    name: 'Prototype · Conversation workspace',
    desc: 'Thread-first redesign across onboarding, patient and provider. Static mockup — no API calls.',
    status: 'prototype',
    live: false,
  },
  {
    href: '/concepts/card-stack',
    name: 'Prototype · Card stack',
    desc: 'Responses stack as depth-layered cards above a centred search bar.',
    status: 'prototype',
    live: false,
  },
  {
    href: '/concepts/guided-journey',
    name: 'Prototype · Guided journey',
    desc: 'Step-by-step flow rather than open conversation.',
    status: 'prototype',
    live: false,
  },
  {
    href: '/concepts/hybrid-chat-stack',
    name: 'Prototype · Hybrid chat + stack',
    desc: 'Conversation thread with clinical cards interleaved.',
    status: 'prototype',
    live: false,
  },
];

const BADGE: Record<Build['status'], { label: string; cls: string }> = {
  shipping: { label: 'shipping', cls: 'bg-[#5B8A6F]/12 text-[#5B8A6F]' },
  prototype: { label: 'prototype', cls: 'bg-[#E8783A]/12 text-[#E8783A]' },
  superseded: { label: 'superseded', cls: 'bg-foreground/[0.06] text-foreground/35' },
};

export default function ConceptsIndex() {
  const groups: Array<[string, Build['status']]> = [
    ['Shipping — wired to the live agent', 'shipping'],
    ['Prototypes — design explorations on mock state', 'prototype'],
    ['Superseded — kept for reference', 'superseded'],
  ];

  return (
    <div className="min-h-dvh bg-background text-foreground px-6 py-10 max-w-3xl mx-auto">
      <Link href="/" className="inline-flex items-center gap-2 text-xs text-foreground/40 mb-10 hover:text-foreground/70">
        <ArrowLeft className="w-3.5 h-3.5" /> home
      </Link>

      <h1 className="text-2xl font-semibold mb-1">Builds</h1>
      <p className="text-sm text-foreground/40 mb-12 max-w-lg">
        Every surface in the project. <strong className="text-foreground/60">Shipping</strong> means
        it talks to the real backend; <strong className="text-foreground/60">prototype</strong> means
        it renders mock state and proves nothing about what works.
      </p>

      {groups.map(([title, status]) => {
        const items = BUILDS.filter(b => b.status === status);
        if (!items.length) return null;
        return (
          <section key={status} className="mb-11">
            <h2 className="text-[10px] uppercase tracking-[0.16em] text-foreground/30 mb-4">{title}</h2>
            <div className="space-y-2">
              {items.map(b => (
                <Link
                  key={b.href}
                  href={b.href}
                  className="block px-5 py-4 rounded-2xl border border-foreground/[0.07] hover:border-[#E8783A]/35 transition-colors"
                >
                  <div className="flex items-center gap-2.5 mb-1">
                    <span className="text-sm font-medium">{b.name}</span>
                    <span className={`text-[10px] px-2 py-0.5 rounded-full ${BADGE[b.status].cls}`}>
                      {BADGE[b.status].label}
                    </span>
                    {b.live && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-foreground/[0.05] text-foreground/40">
                        needs session
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-foreground/40 leading-relaxed">{b.desc}</p>
                  <p className="text-[10px] text-foreground/20 mt-1.5 font-mono">{b.href}</p>
                </Link>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
