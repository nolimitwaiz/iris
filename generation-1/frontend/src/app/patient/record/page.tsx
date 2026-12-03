'use client';
import { useState, useEffect, useCallback, useRef } from 'react';
import { patientApi, makeVoiceClient } from '@/lib/api';
import { useVoice } from '@/hooks/useVoice';
import { ACUITY, acuityOf, peakAcuity, type Acuity } from '@/lib/acuity';
import { IrisMatrix, type MatrixPhase } from '@/components/IrisMatrix';
import { Artifact } from '@/components/clinical/Artifact';
import { Understanding, type Inferred } from '@/components/clinical/Understanding';
import { Pipeline, type StageEvent } from '@/components/clinical/Pipeline';
import { ArrowUp, Mic, ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';

interface Turn {
  id: string;
  question: string;
  answer: string;
  status?: string;
  flags?: Array<{ severity: string; code: string; reason: string }>;
  toolResults?: Array<{ tool: string; data: any }>;
  reasoning?: string | null;
  held?: boolean;
  pending?: boolean;
  stages?: StageEvent[];
}

/** Tool name → what a patient would call it. Provenance has to be readable. */
const CONSULTED: Record<string, string> = {
  check_weight_trend: 'your weight history',
  assess_nyha_class: 'your symptom pattern',
  check_med_interactions: 'your medication list',
  get_health_metrics: 'your recent readings',
  recall_patient_history: 'your history with Iris',
  find_providers: 'nearby providers',
  find_affordable_care: 'assistance programs',
  check_insurance_coverage: 'your coverage',
  log_daily_checkin: 'today’s conversation',
  escalate_to_provider: 'your care team',
  relay_to_provider: 'your care team',
  get_dietary_guidance: 'dietary guidelines',
  get_exercise_guidance: 'activity guidelines',
  save_important_note: 'your notes',
  manage_appointment: 'your appointments',
};

const VOICE_TO_MATRIX: Record<string, MatrixPhase> = {
  IDLE: 'idle',
  LISTENING: 'listening',
  PROCESSING: 'thinking',
  SPEAKING: 'speaking',
};

export default function RecordSurface() {
  const [patientId, setPatientId] = useState('');
  const [name, setName] = useState('');
  const [turns, setTurns] = useState<Turn[]>([]);
  const [inferred, setInferred] = useState<Inferred>({});
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [openReasoning, setOpenReasoning] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const voiceClient = useRef(makeVoiceClient('patient'));
  const { voiceState, partialTranscript, volumeLevel, frequencyData, toggle: toggleVoice, isSupported: voiceSupported } =
    useVoice(voiceClient.current, patientId || 'pending');

  useEffect(() => {
    const id = localStorage.getItem('iris_patient_id') || '';
    setPatientId(id);
    setName(localStorage.getItem('iris_patient_name') || '');
    if (!id) return;
    patientApi.getPatient(id).then((p: any) => {
      setInferred(v => ({ ...v, nyhaClass: p?.nyha_class ?? null }));
    }).catch(() => {});
  }, []);

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [turns]);

  const acuity: Acuity = peakAcuity(turns.slice(-4).map(t => t.status));
  const tokens = ACUITY[acuity];

  const phase: MatrixPhase = busy
    ? 'thinking'
    : (VOICE_TO_MATRIX[voiceState] || 'idle');

  const send = useCallback(async (spoken?: string) => {
    const q = (spoken ?? text).trim();
    if (!q || busy || !patientId) return;
    const id = crypto.randomUUID();
    setText('');
    setBusy(true);
    setTurns(prev => [...prev, { id, question: q, answer: '', pending: true }]);

    try {
      // Stream so the pipeline renders as it executes rather than after.
      let meta: any = {};
      let streamed = '';
      for await (const ev of patientApi.streamMessage(q, patientId, 'patient')) {
        if (ev.type === 'stage') {
          const { type, ...stageEvent } = ev;
          setTurns(prev => prev.map(t => t.id === id
            ? { ...t, stages: [...(t.stages || []), stageEvent as StageEvent] }
            : t));
        } else if (ev.type === 'text') {
          streamed += ev.content;
          setTurns(prev => prev.map(t => t.id === id ? { ...t, answer: streamed } : t));
        } else if (ev.type === 'replace') {
          streamed = ev.content;
          setTurns(prev => prev.map(t => t.id === id ? { ...t, answer: streamed } : t));
        } else if (ev.type === 'metadata') {
          meta = ev;
        }
      }
      const r = { ...meta, response: meta.responseText || streamed };
      const m = r.metricsCaptured || {};
      // A held answer is the safety layer firing. The patient is told their care team
      // will follow up, so the surface should say so plainly rather than pass it off as
      // an ordinary reply.
      const held = /flagged this for your care team/i.test(r.response || '');

      setTurns(prev => prev.map(t => t.id === id ? {
        ...t,
        pending: false,
        answer: r.response || '',
        status: r.status,
        flags: r.flags || [],
        toolResults: r.toolResults || [],
        reasoning: r.clinicalReasoning || null,
        held,
      } : t));

      setInferred(v => ({
        ...v,
        weightTrend: m.weightTrend ?? v.weightTrend,
        nyhaClass: m.nyhaClass ?? v.nyhaClass,
        mood: m.mood ?? v.mood,
        symptoms: m.symptoms?.length ? m.symptoms : v.symptoms,
        lastHeard: new Date(),
      }));
    } catch {
      setTurns(prev => prev.map(t => t.id === id
        ? { ...t, pending: false, answer: 'I couldn’t reach your record just now.' }
        : t));
    }
    setBusy(false);
  }, [text, busy, patientId]);

  if (!patientId) {
    return (
      <div className="min-h-dvh grid place-items-center text-sm text-foreground/40">
        No patient session — start from the home screen.
      </div>
    );
  }

  const quiet = turns.length === 0;

  return (
    <div className="min-h-dvh bg-background text-foreground relative">
      <div
        className="fixed inset-0 pointer-events-none transition-all duration-1000"
        style={{ background: tokens.field }}
      />

      <div className="relative max-w-2xl mx-auto px-5 pt-8 pb-44">
        {/* The matrix is the interface, not an ornament — it carries agent state. */}
        <div className={cn('mx-auto transition-all duration-700', quiet ? 'h-56 w-full' : 'h-20 w-40')}>
          <IrisMatrix
            phase={phase}
            active
            volumeLevel={volumeLevel}
            frequencyData={frequencyData}
            label={quiet ? 'IRIS' : ''}
            spacing={quiet ? 12 : 8}
            dotRadius={quiet ? 1.8 : 1.2}
          />
        </div>

        {/* What Iris understands — direction, never readings */}
        <section className="mt-6 mb-10">
          <div className="flex items-baseline justify-between mb-2">
            <h2 className="text-[10px] uppercase tracking-[0.16em] text-foreground/25">
              what iris notices
            </h2>
            {tokens.label && (
              <span className="text-[10px] uppercase tracking-[0.14em]" style={{ color: tokens.accent }}>
                {tokens.label}
              </span>
            )}
          </div>
          <Understanding inferred={inferred} />
        </section>

        {quiet && (
          <p className="text-sm text-foreground/30 text-center leading-relaxed mb-10">
            Just talk to {name ? 'Iris' : 'Iris'} like you would a friend.<br />
            <span className="text-foreground/20">She picks up the rest on her own.</span>
          </p>
        )}

        <div className="space-y-8">
          {turns.map(turn => {
            const ta = ACUITY[acuityOf(turn.status)];
            const consulted = (turn.toolResults || [])
              .map(t => CONSULTED[t.tool]).filter(Boolean);

            return (
              <article key={turn.id}>
                <p className="text-sm text-foreground/40 mb-3">{turn.question}</p>

                <div className="pl-4 border-l-2 transition-colors duration-700" style={{ borderColor: ta.rule }}>
                  {!!turn.stages?.length && (
                    <div className="mb-3">
                      <Pipeline events={turn.stages} />
                    </div>
                  )}

                  {turn.answer
                    ? <p className="text-[15px] leading-relaxed text-foreground/85">{turn.answer}</p>
                    : turn.pending && !turn.stages?.length
                      ? <p className="text-sm text-foreground/25 animate-pulse">thinking…</p>
                      : null}

                  {turn.held && (
                    <p className="text-[11px] mt-2.5" style={{ color: ACUITY.yellow.accent }}>
                      Iris wasn’t confident enough to answer this one — a clinician will review it.
                    </p>
                  )}

                  {consulted.length > 0 && (
                    <p className="text-[11px] text-foreground/30 mt-2.5">read {consulted.join(' · ')}</p>
                  )}

                  {!!turn.toolResults?.length && (
                    <div className="mt-4 space-y-2.5">
                      {turn.toolResults.map((t, i) => <Artifact key={i} tool={t.tool} data={t.data} />)}
                    </div>
                  )}

                  {!!turn.flags?.length && (
                    <div className="mt-3 space-y-1">
                      {turn.flags.map((f, i) => (
                        <div key={i} className="flex items-center gap-2 text-[11px]"
                          style={{ color: ACUITY[acuityOf(f.severity)].accent }}>
                          <span className="w-1 h-1 rounded-full bg-current" />
                          {f.reason}
                        </div>
                      ))}
                    </div>
                  )}

                  {turn.reasoning && (
                    <>
                      <button
                        onClick={() => setOpenReasoning(openReasoning === turn.id ? null : turn.id)}
                        className="text-[11px] text-foreground/25 hover:text-foreground/50 mt-3 flex items-center gap-1"
                      >
                        <ChevronDown className={cn('w-3 h-3 transition-transform', openReasoning === turn.id && 'rotate-180')} />
                        how Iris got here
                      </button>
                      {openReasoning === turn.id && (
                        <p className="text-[11px] leading-relaxed text-foreground/40 mt-2 pl-4 border-l border-foreground/[0.07]">
                          {turn.reasoning}
                        </p>
                      )}
                    </>
                  )}
                </div>
              </article>
            );
          })}
        </div>
        <div ref={endRef} />
      </div>

      {/* Voice first. Typing is the fallback, not the other way round. */}
      <div className="fixed inset-x-0 bottom-0 bg-gradient-to-t from-background via-background to-transparent pt-10 pb-[max(16px,env(safe-area-inset-bottom))]">
        <div className="max-w-2xl mx-auto px-5">
          {partialTranscript && (
            <p className="text-sm text-foreground/45 mb-3 px-1">{partialTranscript}</p>
          )}
          <div className="flex items-center gap-2">
            {voiceSupported && (
              <button
                onClick={() => toggleVoice()}
                aria-label="Talk to Iris"
                className="w-12 h-12 rounded-full grid place-items-center shrink-0 transition-transform active:scale-95"
                style={{ background: tokens.accent, color: tokens.onAccent }}
              >
                <Mic className="w-5 h-5" />
              </button>
            )}
            <div className="flex-1 flex items-center gap-2 h-12 pl-4 pr-2 rounded-full border border-foreground/[0.08] bg-background">
              <input
                value={text}
                onChange={e => setText(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}
                placeholder={voiceSupported ? 'or type instead' : 'tell Iris how you’re doing'}
                className="flex-1 bg-transparent outline-none text-sm placeholder:text-foreground/25"
              />
              <button
                onClick={() => send()}
                disabled={!text.trim() || busy}
                className="w-9 h-9 rounded-full grid place-items-center shrink-0 transition-opacity disabled:opacity-20 bg-foreground/[0.06]"
              >
                <ArrowUp className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
