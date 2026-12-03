'use client';

import { useState } from 'react';

type View =
  | 'patient-home'
  | 'patient-chat'
  | 'patient-checkin'
  | 'provider-dashboard'
  | 'provider-assistant';

function NavButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={
        active
          ? 'w-full rounded-xl bg-primary/10 px-3 py-2 text-left text-sm font-medium text-primary'
          : 'w-full rounded-xl px-3 py-2 text-left text-sm text-muted-foreground hover:bg-muted/60'
      }
    >
      {children}
    </button>
  );
}

function Chip({
  label,
  tone = 'neutral',
}: {
  label: string;
  tone?: 'neutral' | 'ok' | 'warn' | 'risk';
}) {
  const cls =
    tone === 'ok'
      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
      : tone === 'warn'
        ? 'border-amber-200 bg-amber-50 text-amber-700'
        : tone === 'risk'
          ? 'border-rose-200 bg-rose-50 text-rose-700'
          : 'border-border bg-muted/40 text-muted-foreground';

  return <span className={`inline-block rounded-full border px-2 py-1 text-xs ${cls}`}>{label}</span>;
}

function Composer({ placeholder }: { placeholder: string }) {
  return (
    <div className="mt-4 flex items-center gap-2 rounded-full border border-border bg-background p-2">
      <button className="rounded-lg border border-border px-2 py-1 text-xs">Voice</button>
      <input value={placeholder} readOnly className="flex-1 bg-transparent px-1 text-sm outline-none" />
      <button className="rounded-lg bg-primary px-3 py-1 text-xs text-white">Send</button>
    </div>
  );
}

export default function ConceptPreviewPage() {
  const [view, setView] = useState<View>('patient-home');

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <header className="sticky top-0 z-20 border-b border-border bg-background/90 px-4 py-3 backdrop-blur">
        <div className="mx-auto flex w-full max-w-7xl items-center justify-between">
          <div>
            <p className="text-xs text-muted-foreground">Iris Concept</p>
            <h1 className="text-lg font-semibold">Frontend Local Preview</h1>
          </div>
          <span className="rounded-full border border-border px-3 py-1 text-xs text-muted-foreground">/concept</span>
        </div>
      </header>

      <div className="mx-auto grid w-full max-w-7xl grid-cols-1 gap-4 px-4 py-4 md:grid-cols-[260px_1fr]">
        <aside className="h-fit rounded-2xl border border-border bg-card p-3">
          <p className="mb-1 px-1 text-[11px] uppercase tracking-wide text-muted-foreground">Patient Concept</p>
          <div className="space-y-1">
            <NavButton active={view === 'patient-home'} onClick={() => setView('patient-home')}>
              Patient Home
            </NavButton>
            <NavButton active={view === 'patient-chat'} onClick={() => setView('patient-chat')}>
              Patient Chat
            </NavButton>
            <NavButton active={view === 'patient-checkin'} onClick={() => setView('patient-checkin')}>
              Patient Check-in
            </NavButton>
          </div>

          <p className="mb-1 mt-4 px-1 text-[11px] uppercase tracking-wide text-muted-foreground">Provider Concept</p>
          <div className="space-y-1">
            <NavButton active={view === 'provider-dashboard'} onClick={() => setView('provider-dashboard')}>
              Provider Dashboard
            </NavButton>
            <NavButton active={view === 'provider-assistant'} onClick={() => setView('provider-assistant')}>
              Provider Assistant Panel
            </NavButton>
          </div>
        </aside>

        <main className="rounded-2xl border border-border bg-card p-4">
          {view === 'patient-home' && (
            <section>
              <h2 className="text-2xl font-semibold">Patient Home</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Unified assistant identity, proactive cards, persistent composer.
              </p>
              <div className="mt-4 grid grid-cols-12 gap-3">
                <div className="col-span-12 rounded-2xl border border-border bg-background p-4">
                  <h3 className="text-sm font-semibold">Iris Context Line</h3>
                  <p className="mt-1 text-xs text-muted-foreground">
                    How are you doing today? I can help with meds, symptoms, and care planning.
                  </p>
                </div>
                <div className="col-span-12 rounded-2xl border border-border bg-background p-4 md:col-span-7">
                  <h3 className="text-sm font-semibold">Health Snapshot</h3>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Chip label="Weight: 172 lbs" tone="ok" />
                    <Chip label="NYHA: II" tone="warn" />
                    <Chip label="Meds: Taken" tone="ok" />
                  </div>
                </div>
                <div className="col-span-12 rounded-2xl border border-border bg-background p-4 md:col-span-5">
                  <h3 className="text-sm font-semibold">Next Appointment</h3>
                  <p className="mt-1 text-xs text-muted-foreground">Dr. Patel · Tue, Apr 7 · 10:30 AM</p>
                </div>
                <div className="col-span-12 rounded-2xl border border-border bg-background p-4">
                  <h3 className="text-sm font-semibold">Proactive Messages</h3>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Iris: You missed your evening medication. Would you like to log it now?
                  </p>
                  <div className="mt-3 flex gap-2">
                    <button className="rounded-lg bg-primary px-3 py-1.5 text-xs text-white">Taken</button>
                    <button className="rounded-lg border border-border px-3 py-1.5 text-xs">Later</button>
                  </div>
                </div>
              </div>
              <Composer placeholder="Ask Iris anything..." />
            </section>
          )}

          {view === 'patient-chat' && (
            <section>
              <h2 className="text-2xl font-semibold">Patient Chat</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Streaming conversation with visible risk state and unified composer.
              </p>
              <div className="mt-3">
                <Chip label="Status: Yellow" tone="warn" />
              </div>
              <div className="mt-3 space-y-2 rounded-2xl border border-border bg-background p-3">
                <div className="ml-auto max-w-[80%] rounded-xl bg-primary/10 p-3 text-sm">
                  I feel more short of breath than usual today.
                </div>
                <div className="max-w-[80%] rounded-xl border border-border bg-muted/30 p-3 text-sm">
                  Thanks for telling me. I want to check a few things quickly to keep you safe.
                </div>
                <div className="max-w-[80%] rounded-xl border border-border bg-muted/30 p-3 text-sm">
                  Can you share your current weight and whether swelling increased?
                </div>
              </div>
              <Composer placeholder="Type your message..." />
            </section>
          )}

          {view === 'patient-checkin' && (
            <section>
              <h2 className="text-2xl font-semibold">Patient Check-in</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Single flow with clear steps and immediate result summary.
              </p>
              <div className="mt-4 grid grid-cols-12 gap-3">
                <div className="col-span-12 rounded-2xl border border-border bg-background p-4">
                  <h3 className="text-sm font-semibold">Step 2 of 4: Symptoms</h3>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Select all that apply: shortness of breath, swelling, fatigue, dizziness.
                  </p>
                </div>
                <div className="col-span-12 rounded-2xl border border-border bg-background p-4 md:col-span-6">
                  <h3 className="text-sm font-semibold">Weight</h3>
                  <p className="mt-1 text-xs text-muted-foreground">172 lbs</p>
                </div>
                <div className="col-span-12 rounded-2xl border border-border bg-background p-4 md:col-span-6">
                  <h3 className="text-sm font-semibold">Medications</h3>
                  <p className="mt-1 text-xs text-muted-foreground">All scheduled meds taken</p>
                </div>
                <div className="col-span-12 rounded-2xl border border-border bg-background p-4">
                  <h3 className="text-sm font-semibold">Result Preview</h3>
                  <div className="mt-2">
                    <Chip label="Low immediate risk" tone="ok" />
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground">
                    Next step: Continue current plan and recheck tomorrow morning.
                  </p>
                </div>
              </div>
            </section>
          )}

          {view === 'provider-dashboard' && (
            <section>
              <h2 className="text-2xl font-semibold">Provider Dashboard</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Triage-first layout with Iris briefing and quick actions.
              </p>
              <div className="mt-4 rounded-2xl border border-border bg-background p-4">
                <h3 className="text-sm font-semibold">Iris Daily Briefing</h3>
                <p className="mt-1 text-xs text-muted-foreground">
                  2 patients need attention. 1 escalation is urgent and linked to overnight symptoms.
                </p>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
                {[
                  ['42', 'Patients'],
                  ['3', 'Escalations'],
                  ['1', 'Urgent'],
                  ['On', 'Sentry'],
                ].map(([value, label]) => (
                  <div key={label} className="rounded-2xl border border-border bg-background p-4 text-center">
                    <p className="text-2xl font-bold">{value}</p>
                    <p className="text-xs text-muted-foreground">{label}</p>
                  </div>
                ))}
              </div>
              <div className="mt-3 rounded-2xl border border-border bg-background p-4">
                <h3 className="text-sm font-semibold">Needs Attention</h3>
                <p className="mt-1 text-xs text-muted-foreground">
                  <span className="mr-2 inline-block rounded-full border border-rose-200 bg-rose-50 px-2 py-1 text-rose-700">
                    Urgent
                  </span>
                  John M. · Increased dyspnea + weight gain
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button className="rounded-lg border border-border px-3 py-1.5 text-xs">Open Chart</button>
                  <button className="rounded-lg border border-border px-3 py-1.5 text-xs">Message</button>
                  <button className="rounded-lg bg-primary px-3 py-1.5 text-xs text-white">
                    Schedule Follow-up
                  </button>
                </div>
              </div>
            </section>
          )}

          {view === 'provider-assistant' && (
            <section>
              <h2 className="text-2xl font-semibold">Provider Assistant Panel</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Same chat behavior as patient side, tuned for clinical workflows.
              </p>
              <div className="mt-3 space-y-2 rounded-2xl border border-border bg-background p-3">
                <div className="ml-auto max-w-[80%] rounded-xl bg-primary/10 p-3 text-sm">
                  Who needs attention in the next 24 hours?
                </div>
                <div className="max-w-[80%] rounded-xl border border-border bg-muted/30 p-3 text-sm">
                  Three patients are flagged. Highest risk: John M. due to symptom trend and adherence drop.
                </div>
                <div className="max-w-[80%] rounded-xl border border-border bg-muted/30 p-3 text-sm">
                  I can draft outreach messages for each patient if you want.
                </div>
              </div>
              <p className="mt-2 text-xs text-muted-foreground">
                Suggested: "Daily digest", "Prep for clinic", "Generate outreach plan"
              </p>
              <Composer placeholder="Ask about your panel..." />
            </section>
          )}
        </main>
      </div>
    </div>
  );
}
