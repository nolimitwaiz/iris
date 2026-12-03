import type { ReactNode } from 'react';
import Link from 'next/link';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Bell,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Clock3,
  HeartPulse,
  MessageSquareText,
  Mic,
  Paperclip,
  Pill,
  Search,
  Send,
  ShieldAlert,
  Sparkles,
  Stethoscope,
  Users,
} from 'lucide-react';

import { cn } from '@/lib/utils';

type ThreadItem = {
  role: 'assistant' | 'user' | 'system';
  content: string;
  meta?: string;
};

type InsightItem = {
  title: string;
  body: string;
  tone?: 'neutral' | 'warning' | 'success';
};

const conceptLinks = [
  {
    href: '/concepts/conversation/onboarding',
    title: 'Onboarding',
    desc: 'A single setup conversation instead of disconnected screens.',
  },
  {
    href: '/concepts/conversation/patient',
    title: 'Patient app',
    desc: 'Conversation-first care home with a context rail for reminders, trends, and appointments.',
  },
  {
    href: '/concepts/conversation/provider',
    title: 'Provider app',
    desc: 'Clinical workspace with a patient rail, live thread, and action queue.',
  },
];

const onboardingThread: ThreadItem[] = [
  { role: 'assistant', content: 'Welcome to Iris. I can set you up in less than two minutes.', meta: 'Setup assistant' },
  { role: 'assistant', content: 'How will you use Iris today?', meta: 'Choose one' },
  { role: 'user', content: 'Patient' },
  { role: 'assistant', content: 'Great. I will personalize check-ins, reminders, and support around your heart health.', meta: 'Next: name' },
  { role: 'assistant', content: 'What should I call you?', meta: 'You can type or tap a quick reply' },
];

const patientThread: ThreadItem[] = [
  { role: 'system', content: 'Morning check-in available. You also have a cardiology visit on Thursday at 2:00 PM.' },
  { role: 'assistant', content: 'Good morning, Waiz. How are you feeling compared with yesterday?', meta: 'Suggested: check in, ask a question, upload a photo' },
  { role: 'user', content: 'A little more tired. I also gained 2 pounds this week.' },
  {
    role: 'assistant',
    content:
      'Thanks for telling me. That weight change and fatigue are worth paying attention to. I would like to ask two short follow-up questions, and I have also prepared a care summary on the right so you can review the key points.',
    meta: 'Risk status: yellow',
  },
];

const patientInsights: InsightItem[] = [
  {
    title: 'What changed',
    body: 'Weight up 2.1 lb this week. Fatigue worse than baseline. No urgent breathing symptoms reported yet.',
    tone: 'warning',
  },
  {
    title: 'What Iris recommends',
    body: 'Answer two follow-up questions now. If shortness of breath is worse, contact your care team today.',
  },
  {
    title: 'Today context',
    body: 'Medication reminder at 8:00 PM. Cardiology follow-up Thursday, Apr 9.',
    tone: 'success',
  },
];

const providerThread: ThreadItem[] = [
  { role: 'assistant', content: 'Daily briefing ready. Two patients need review this morning.', meta: 'Provider workspace' },
  { role: 'user', content: 'Show me who needs attention first.' },
  {
    role: 'assistant',
    content:
      'Martha Kent is highest priority. She has a 3.4 lb weight increase over 72 hours, worsening fatigue, and two missed evening medications. I prepared a summary and suggested actions in the queue.',
    meta: 'Escalation priority: high',
  },
];

const providerPatients = [
  { name: 'Martha Kent', state: 'High priority', detail: 'Weight up 3.4 lb in 72h', active: true },
  { name: 'Daniel Ross', state: 'Needs review', detail: 'Medication adherence dropped', active: false },
  { name: 'Angela Price', state: 'Stable', detail: 'No new concerns', active: false },
  { name: 'James Bell', state: 'Pre-visit prep', detail: 'Summary due tomorrow', active: false },
];

const providerQueue: InsightItem[] = [
  {
    title: 'Recommended action',
    body: 'Call patient today and review fluid retention symptoms. Confirm whether diuretic instructions were followed.',
    tone: 'warning',
  },
  {
    title: 'Iris summary',
    body: 'Trend pattern suggests early decompensation risk. Escalation is based on weight trend, fatigue, and adherence.',
  },
  {
    title: 'Care team handoff',
    body: 'Relay a plain-language instruction to the patient after review.',
    tone: 'success',
  },
];

const patientStats = [
  { label: 'Risk', value: 'Yellow', icon: AlertTriangle },
  { label: 'Next visit', value: 'Thu 2:00 PM', icon: Calendar },
  { label: 'Med reminder', value: '8:00 PM', icon: Pill },
];

const providerStats = [
  { label: 'Need review', value: '2', icon: AlertTriangle },
  { label: 'Pending summaries', value: '4', icon: Activity },
  { label: 'Sentry queue', value: '1', icon: ShieldAlert },
];

function ConceptPageFrame({
  eyebrow,
  title,
  description,
  backHref = '/concepts',
  children,
}: {
  eyebrow: string;
  title: string;
  description: string;
  backHref?: string;
  children: ReactNode;
}) {
  return (
    <div className="min-h-dvh bg-background px-4 py-6 md:px-6 md:py-8">
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute left-1/2 top-0 h-[28rem] w-[28rem] -translate-x-1/2 rounded-full bg-primary/10 blur-3xl" />
        <div className="absolute right-0 top-40 h-72 w-72 rounded-full bg-emerald-500/8 blur-3xl" />
      </div>
      <div className="mx-auto max-w-7xl">
        <Link
          href={backHref}
          className="mb-5 inline-flex items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" />
          Back
        </Link>

        <div className="mb-6 md:mb-8">
          <p className="text-xs font-medium uppercase tracking-[0.22em] text-primary">{eyebrow}</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight md:text-4xl">{title}</h1>
          <p className="mt-3 max-w-3xl text-sm leading-6 text-muted-foreground md:text-base">{description}</p>
        </div>

        {children}
      </div>
    </div>
  );
}

function SurfaceCard({
  title,
  body,
  tone = 'neutral',
  icon,
}: InsightItem & { icon?: ReactNode }) {
  return (
    <div
      className={cn(
        'rounded-3xl border p-4 shadow-sm backdrop-blur-sm',
        tone === 'warning' && 'border-amber-200/70 bg-amber-50/80 dark:border-amber-900/60 dark:bg-amber-950/20',
        tone === 'success' && 'border-emerald-200/70 bg-emerald-50/80 dark:border-emerald-900/60 dark:bg-emerald-950/20',
        tone === 'neutral' && 'border-border bg-card/85'
      )}
    >
      <div className="flex items-start gap-3">
        {icon ? (
          <div className="mt-0.5 rounded-2xl bg-background/80 p-2 text-muted-foreground shadow-sm">{icon}</div>
        ) : null}
        <div>
          <div className="text-sm font-semibold">{title}</div>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">{body}</p>
        </div>
      </div>
    </div>
  );
}

function SectionKicker({ children }: { children: ReactNode }) {
  return <div className="text-[11px] font-semibold uppercase tracking-[0.22em] text-primary/80">{children}</div>;
}

function StatTile({
  label,
  value,
  icon,
}: {
  label: string;
  value: string;
  icon: React.ComponentType<{ className?: string }>;
}) {
  const Icon = icon;

  return (
    <div className="rounded-2xl border border-border bg-card/80 p-4 shadow-sm">
      <div className="flex items-center gap-2 text-muted-foreground">
        <Icon className="h-4 w-4" />
        <span className="text-xs">{label}</span>
      </div>
      <div className="mt-3 text-lg font-semibold tracking-tight">{value}</div>
    </div>
  );
}

function MobilePreviewFrame({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  return (
    <div className="mx-auto w-full max-w-[320px] rounded-[36px] border border-border bg-[#101010] p-3 shadow-[0_30px_80px_rgba(0,0,0,0.2)]">
      <div className="rounded-[28px] bg-background p-4">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <div className="text-sm font-semibold">{title}</div>
            <div className="text-[11px] text-muted-foreground">{subtitle}</div>
          </div>
          <div className="h-1.5 w-14 rounded-full bg-foreground/10" />
        </div>
        {children}
      </div>
    </div>
  );
}

function ThreadBubble({ item }: { item: ThreadItem }) {
  if (item.role === 'system') {
    return (
      <div className="rounded-2xl border border-primary/20 bg-primary/5 px-4 py-3 text-sm text-foreground/80">
        {item.content}
      </div>
    );
  }

  const isUser = item.role === 'user';

  return (
    <div className={cn('flex', isUser ? 'justify-end' : 'justify-start')}>
      <div
        className={cn(
          'max-w-[92%] rounded-3xl px-4 py-3 text-sm leading-6 shadow-sm',
          isUser ? 'bg-foreground text-background' : 'border border-border bg-card text-foreground'
        )}
      >
        <p>{item.content}</p>
        {item.meta ? (
          <p className={cn('mt-2 text-[11px]', isUser ? 'text-background/70' : 'text-muted-foreground')}>
            {item.meta}
          </p>
        ) : null}
      </div>
    </div>
  );
}

function Composer({ placeholder, compact = false }: { placeholder: string; compact?: boolean }) {
  return (
    <div className={cn('rounded-[28px] border border-border bg-card/90 p-2 shadow-sm', compact && 'rounded-[24px]')}>
      <div className="flex items-center gap-2">
        <button className="flex h-10 w-10 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted">
          <Paperclip className="h-4 w-4" />
        </button>
        <div className="flex-1 rounded-full bg-muted/60 px-4 py-3 text-sm text-muted-foreground">{placeholder}</div>
        <button className="flex h-10 w-10 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted">
          <Mic className="h-4 w-4" />
        </button>
        <button className="flex h-10 w-10 items-center justify-center rounded-full bg-foreground text-background shadow-sm">
          <Send className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

export function ConversationConceptIndex() {
  return (
    <ConceptPageFrame
      eyebrow="New concept"
      title="Conversation-first workspace"
      description="A new TypeScript concept that redesigns Iris around a cleaner conversational interface. Voice becomes one input mode, not the identity of the whole product. The shell is shared across onboarding, patient, and provider."
    >
      <div className="grid gap-4 lg:grid-cols-[1.15fr_0.85fr]">
        <div className="rounded-[32px] border border-border bg-card/85 p-6 shadow-sm">
          <div className="flex items-center gap-2 text-sm font-medium text-primary">
            <MessageSquareText className="h-4 w-4" />
            Best concept direction
          </div>
          <h2 className="mt-3 text-2xl font-semibold tracking-tight">
            A calm conversational product, not a dashboard and not a chatbot toy
          </h2>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground">
            The thread is primary. Important outputs become structured side surfaces like summaries,
            reminders, escalations, and next steps. The same interaction grammar powers setup, patient
            care, and provider review.
          </p>

          <div className="mt-6 grid gap-3 md:grid-cols-3">
            <SurfaceCard
              title="Onboarding"
              body="A single setup conversation with branching choices, quick replies, and subtle progress."
              icon={<Sparkles className="h-4 w-4" />}
            />
            <SurfaceCard
              title="Patient"
              body="Thread-first care home with contextual modules for reminders, trends, and appointments."
              icon={<HeartPulse className="h-4 w-4" />}
            />
            <SurfaceCard
              title="Provider"
              body="Clinical workspace with patient rail, conversation center, and action queue."
              icon={<Stethoscope className="h-4 w-4" />}
            />
          </div>

          <div className="mt-6 grid gap-3 md:grid-cols-3">
            <StatTile label="Primary shell" value="Conversation" icon={MessageSquareText} />
            <StatTile label="Secondary layer" value="Context rail" icon={Bell} />
            <StatTile label="Best use of voice" value="Input mode" icon={Mic} />
          </div>
        </div>

        <div className="rounded-[32px] border border-border bg-card/85 p-6 shadow-sm">
          <div className="text-sm font-medium text-primary">Prototype routes</div>
          <div className="mt-4 space-y-3">
            {conceptLinks.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="flex items-center justify-between rounded-2xl border border-border bg-background/75 px-4 py-4 transition-colors hover:border-primary/40 hover:bg-primary/5"
              >
                <div className="pr-4">
                  <div className="text-sm font-semibold">{link.title}</div>
                  <div className="mt-1 text-xs leading-5 text-muted-foreground">{link.desc}</div>
                  <div className="mt-2 text-[11px] text-primary/80">{link.href}</div>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
              </Link>
            ))}
          </div>

          <div className="mt-5 rounded-2xl border border-dashed border-border px-4 py-4 text-xs leading-6 text-muted-foreground">
            This concept is mock-only and written in TypeScript so you can compare structure, spacing,
            and conversation flow before wiring anything to the backend.
          </div>
        </div>
      </div>

      <div className="mt-5 grid gap-4 xl:grid-cols-[1.1fr_0.9fr]">
        <div className="rounded-[32px] border border-border bg-card/85 p-6 shadow-sm">
          <SectionKicker>Design principles</SectionKicker>
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            <SurfaceCard
              title="Calm by default"
              body="The interface should feel quiet and trustworthy when nothing urgent is happening."
              icon={<Sparkles className="h-4 w-4" />}
            />
            <SurfaceCard
              title="Conversation first"
              body="The thread is the main surface. Dashboards and cards become support, not the whole product."
              icon={<MessageSquareText className="h-4 w-4" />}
            />
            <SurfaceCard
              title="Structured when needed"
              body="Important outputs become modules like reminders, summaries, and action items."
              icon={<CheckCircle2 className="h-4 w-4" />}
              tone="success"
            />
            <SurfaceCard
              title="One system across roles"
              body="Onboarding, patient, and provider should all feel like the same product with different density."
              icon={<Users className="h-4 w-4" />}
            />
          </div>
        </div>

        <div className="rounded-[32px] border border-border bg-card/85 p-6 shadow-sm">
          <SectionKicker>Web + mobile feel</SectionKicker>
          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <div className="rounded-3xl border border-border bg-background/80 p-4">
              <div className="text-sm font-semibold">Web app</div>
              <div className="mt-1 text-xs leading-5 text-muted-foreground">
                Spacious thread, side context, and more visible care intelligence.
              </div>
              <div className="mt-4 rounded-3xl border border-border bg-card p-4">
                <div className="flex items-center justify-between">
                  <div className="text-sm font-medium">Iris conversation</div>
                  <div className="rounded-full bg-muted px-3 py-1 text-[11px] text-muted-foreground">Context rail open</div>
                </div>
                <div className="mt-4 space-y-2">
                  <ThreadBubble item={patientThread[1]} />
                  <ThreadBubble item={patientThread[2]} />
                </div>
              </div>
            </div>

            <MobilePreviewFrame title="iPhone concept" subtitle="Single thumb-first flow">
              <div className="space-y-3">
                <div className="rounded-2xl border border-primary/20 bg-primary/5 px-3 py-2 text-xs text-foreground/80">
                  Check-in reminder available
                </div>
                <div className="rounded-3xl border border-border bg-card px-4 py-3 text-sm">
                  How are you feeling today compared with yesterday?
                </div>
                <div className="flex justify-end">
                  <div className="max-w-[85%] rounded-3xl bg-foreground px-4 py-3 text-sm text-background">
                    More tired than yesterday
                  </div>
                </div>
                <div className="rounded-2xl border border-amber-200/70 bg-amber-50/80 px-4 py-3 text-sm dark:border-amber-900/60 dark:bg-amber-950/20">
                  Quick summary: fatigue worse than baseline, follow-up recommended.
                </div>
                <Composer placeholder="Type or tap mic..." compact />
              </div>
            </MobilePreviewFrame>
          </div>
        </div>
      </div>
    </ConceptPageFrame>
  );
}

export function ConversationOnboardingConcept() {
  return (
    <ConceptPageFrame
      eyebrow="Concept view"
      title="Conversational onboarding"
      description="Setup becomes one guided conversation with quick choices, soft progress, and fewer abrupt screen changes."
      backHref="/concepts/conversation"
    >
      <div className="grid gap-5 xl:grid-cols-[0.95fr_1.05fr]">
        <section className="rounded-[32px] border border-border bg-card/85 p-5 shadow-sm md:p-6">
          <div className="flex items-center justify-between border-b border-border pb-4">
            <div>
              <div className="text-sm font-semibold">Setup conversation</div>
              <div className="text-xs text-muted-foreground">One prompt at a time</div>
            </div>
            <div className="rounded-full bg-primary/10 px-3 py-1 text-xs font-medium text-primary">Step 1 of 4</div>
          </div>

          <div className="mt-5 space-y-3">
            {onboardingThread.map((item, index) => (
              <ThreadBubble key={`${item.role}-${index}`} item={item} />
            ))}
          </div>

          <div className="mt-5 flex flex-wrap gap-2">
            {['Patient', 'Provider', 'Caregiver'].map((chip) => (
              <button
                key={chip}
                className={cn(
                  'rounded-full border px-4 py-2 text-sm transition-colors',
                  chip === 'Patient'
                    ? 'border-primary/40 bg-primary/10 text-primary'
                    : 'border-border bg-background text-muted-foreground'
                )}
              >
                {chip}
              </button>
            ))}
          </div>

          <div className="mt-5">
            <Composer placeholder="Type your name or choose a quick reply..." compact />
          </div>
        </section>

        <section className="space-y-4">
          <div className="rounded-[32px] border border-border bg-card/85 p-5 shadow-sm">
            <SectionKicker>Mobile preview</SectionKicker>
            <div className="mt-4">
              <MobilePreviewFrame title="Setup" subtitle="Feels like one conversation">
                <div className="space-y-3">
                  <ThreadBubble item={onboardingThread[0]} />
                  <ThreadBubble item={onboardingThread[1]} />
                  <div className="flex flex-wrap gap-2">
                    {['Patient', 'Provider'].map((chip) => (
                      <div key={chip} className="rounded-full border border-border bg-background px-3 py-1.5 text-xs">
                        {chip}
                      </div>
                    ))}
                  </div>
                </div>
              </MobilePreviewFrame>
            </div>
          </div>
          <SurfaceCard
            title="Why this is better"
            body="The current setup flow feels like separate screens. This concept turns setup into a calm thread so role selection, permissions, and identity all feel like one experience."
            icon={<Sparkles className="h-4 w-4" />}
          />
          <SurfaceCard
            title="Quick actions"
            body="Role chips, permission prompts, and access-code entry all live inside the same interaction grammar, so onboarding feels lighter and more premium."
            icon={<CheckCircle2 className="h-4 w-4" />}
            tone="success"
          />
          <SurfaceCard
            title="Next steps"
            body="After setup, the thread can flow naturally into the first patient check-in or the provider briefing without an abrupt route-feeling transition."
            icon={<ChevronRight className="h-4 w-4" />}
          />
        </section>
      </div>
    </ConceptPageFrame>
  );
}

export function ConversationPatientConcept() {
  return (
    <ConceptPageFrame
      eyebrow="Concept view"
      title="Patient conversational home"
      description="The patient app becomes a focused care conversation with structured support on the side instead of a noisy dashboard."
      backHref="/concepts/conversation"
    >
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <section className="rounded-[32px] border border-border bg-card/85 p-4 shadow-sm md:p-5">
          <div className="flex items-center justify-between border-b border-border pb-4">
            <div>
              <div className="text-sm font-semibold">Iris conversation</div>
              <div className="text-xs text-muted-foreground">Conversation first, structure second</div>
            </div>
            <div className="flex items-center gap-2 rounded-full bg-muted px-3 py-1 text-xs text-muted-foreground">
              <Search className="h-3.5 w-3.5" />
              Ask, speak, or upload
            </div>
          </div>

          <div className="mt-5 space-y-3">
            {patientThread.map((item, index) => (
              <ThreadBubble key={`${item.role}-${index}`} item={item} />
            ))}
          </div>

          <div className="mt-5 flex flex-wrap gap-2">
            {['Check in now', 'Show my weight trend', 'What should I watch for?'].map((chip) => (
              <button
                key={chip}
                className="rounded-full border border-border bg-background px-4 py-2 text-sm text-foreground transition-colors hover:bg-primary/5"
              >
                {chip}
              </button>
            ))}
          </div>

          <div className="mt-5 grid gap-3 md:grid-cols-3">
            {patientStats.map((stat) => (
              <StatTile key={stat.label} label={stat.label} value={stat.value} icon={stat.icon} />
            ))}
          </div>

          <div className="mt-5">
            <Composer placeholder="Message Iris..." />
          </div>
        </section>

        <aside className="space-y-4">
          <div className="rounded-[32px] border border-border bg-card/85 p-5 shadow-sm">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Bell className="h-4 w-4 text-primary" />
              Care context
            </div>
            <div className="mt-4 space-y-3">
              <SurfaceCard
                title={patientInsights[0].title}
                body={patientInsights[0].body}
                tone={patientInsights[0].tone}
                icon={<AlertTriangle className="h-4 w-4" />}
              />
              <SurfaceCard
                title={patientInsights[1].title}
                body={patientInsights[1].body}
                tone={patientInsights[1].tone}
                icon={<HeartPulse className="h-4 w-4" />}
              />
              <SurfaceCard
                title={patientInsights[2].title}
                body={patientInsights[2].body}
                tone={patientInsights[2].tone}
                icon={<Calendar className="h-4 w-4" />}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <SurfaceCard title="Weight trend" body="+2.1 lb this week" icon={<Activity className="h-4 w-4" />} />
            <SurfaceCard title="Medication" body="Evening dose at 8:00 PM" icon={<Pill className="h-4 w-4" />} />
          </div>

          <div className="rounded-[32px] border border-border bg-card/85 p-5 shadow-sm">
            <SectionKicker>iOS behavior</SectionKicker>
            <p className="mt-3 text-sm leading-6 text-muted-foreground">
              On mobile, this same concept collapses into a single thread with the care context in a bottom
              sheet. The structure stays the same, but the UI feels more focused and thumb-friendly.
            </p>
          </div>
        </aside>
      </div>
    </ConceptPageFrame>
  );
}

export function ConversationProviderConcept() {
  return (
    <ConceptPageFrame
      eyebrow="Concept view"
      title="Provider conversational workspace"
      description="The provider app becomes a triage and review workspace: patient rail on the left, live reasoning and conversation in the center, action queue on the right."
      backHref="/concepts/conversation"
    >
      <div className="grid gap-5 xl:grid-cols-[280px_minmax(0,1fr)_340px]">
        <aside className="rounded-[32px] border border-border bg-card/85 p-4 shadow-sm">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Users className="h-4 w-4 text-primary" />
            Patients
          </div>
          <div className="mt-4 space-y-2">
            {providerPatients.map((patient) => (
              <div
                key={patient.name}
                className={cn(
                  'rounded-2xl border px-4 py-3',
                  patient.active ? 'border-primary/35 bg-primary/5' : 'border-border bg-background/75'
                )}
              >
                <div className="text-sm font-semibold">{patient.name}</div>
                <div className="mt-1 text-xs text-muted-foreground">{patient.detail}</div>
                <div className="mt-2 text-[11px] font-medium text-primary/80">{patient.state}</div>
              </div>
            ))}
          </div>
        </aside>

        <section className="rounded-[32px] border border-border bg-card/85 p-4 shadow-sm md:p-5">
          <div className="flex items-center justify-between border-b border-border pb-4">
            <div>
              <div className="text-sm font-semibold">Clinical conversation</div>
              <div className="text-xs text-muted-foreground">Ask Iris about one patient at a time</div>
            </div>
            <div className="rounded-full bg-amber-100 px-3 py-1 text-xs font-medium text-amber-700 dark:bg-amber-950/30 dark:text-amber-300">
              High-priority review
            </div>
          </div>

          <div className="mt-5 space-y-3">
            {providerThread.map((item, index) => (
              <ThreadBubble key={`${item.role}-${index}`} item={item} />
            ))}
          </div>

          <div className="mt-5">
            <Composer placeholder="Ask about this patient, request a summary, or draft an instruction..." />
          </div>

          <div className="mt-5 grid gap-3 md:grid-cols-3">
            {providerStats.map((stat) => (
              <StatTile key={stat.label} label={stat.label} value={stat.value} icon={stat.icon} />
            ))}
          </div>
        </section>

        <aside className="space-y-4">
          <SurfaceCard
            title="Action queue"
            body="Recommended next steps appear here instead of being buried in chat text."
            icon={<ShieldAlert className="h-4 w-4" />}
          />
          {providerQueue.map((item, index) => (
            <SurfaceCard
              key={`${item.title}-${index}`}
              title={item.title}
              body={item.body}
              tone={item.tone}
              icon={
                index === 0 ? (
                  <AlertTriangle className="h-4 w-4" />
                ) : index === 1 ? (
                  <MessageSquareText className="h-4 w-4" />
                ) : (
                  <Clock3 className="h-4 w-4" />
                )
              }
            />
          ))}
        </aside>
      </div>
    </ConceptPageFrame>
  );
}
