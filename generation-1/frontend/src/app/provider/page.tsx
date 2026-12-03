'use client';
import { useEffect, useState, useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { providerApi, patientApi, makeVoiceClient } from '@/lib/api';
import type { ChatMessage } from '@/lib/types';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { MessageBubble } from '@/components/chat/MessageBubble';
import { ThinkingIndicator } from '@/components/chat/ThinkingIndicator';
import { cn } from '@/lib/utils';
import { useVoice } from '@/hooks/useVoice';
import { IrisOrbField, type OrbPhase } from '@/components/IrisOrbField';

import {
  Users, AlertTriangle, Shield, ChevronRight, ArrowRight,
  Activity, Clock, Scale, X, MessageCircle, Mic, Send, Square
} from 'lucide-react';

function timeAgo(date: string): string {
  const diff = Date.now() - new Date(date).getTime();
  const hours = Math.floor(diff / (1000 * 60 * 60));
  if (hours < 1) return 'just now';
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

export default function ProviderDashboard() {
  const router = useRouter();
  const [providerId, setProviderId] = useState('');
  const [providerName, setProviderName] = useState('');
  const [patients, setPatients] = useState<any[]>([]);
  const [escalations, setEscalations] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // Chat
  const [text, setText] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatLoading, setChatLoading] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const msgRef = useRef<HTMLDivElement>(null);

  // Voice
  const [voice, setVoice] = useState(false);
  const [phase, setPhase] = useState<OrbPhase>('idle');
  const [briefing, setBriefing] = useState('');
  const apiClient = useRef(makeVoiceClient('provider'));
  const { voiceState, partialTranscript, volumeLevel, frequencyData, toggle: toggleVoice, stop: stopVoice } =
    useVoice(apiClient.current, providerId || 'pending');

  useEffect(() => {
    if (voice) {
      const map: Record<string, OrbPhase> = { IDLE: 'idle', LISTENING: 'listening', PROCESSING: 'thinking', SPEAKING: 'speaking' };
      setPhase(map[voiceState] || 'listening');
    }
  }, [voiceState, voice]);

  useEffect(() => {
    const id = localStorage.getItem('iris_provider_id');
    const name = localStorage.getItem('iris_provider_name');
    if (!id) { router.push('/'); return; }
    setProviderId(id);
    setProviderName(name || 'Doctor');

    Promise.all([
      providerApi.getPatients(id).catch(() => ({ patients: [] })),
      providerApi.getEscalations(id).catch(() => ({ escalations: [] })),
    ]).then(([pData, eData]) => {
      setPatients(pData.patients || []);
      setEscalations(eData.escalations || []);
      setLoading(false);
    });

    // Fetch briefing
    fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'}/api/provider/briefing`)
      .then(r => r.json())
      .then(data => { if (data.briefing) setBriefing(data.briefing); })
      .catch(() => {});
  }, [router]);

  // Auto-scroll
  useEffect(() => {
    if (msgRef.current) msgRef.current.scrollTop = msgRef.current.scrollHeight;
  }, [messages, chatLoading]);

  const sendMessage = useCallback(async () => {
    const msg = text.trim();
    if (!msg || chatLoading || !providerId) return;
    if (!chatOpen) setChatOpen(true);

    setMessages(prev => [...prev, { id: crypto.randomUUID(), role: 'user', content: msg, timestamp: new Date() }]);
    setText('');
    setChatLoading(true);

    try {
      const result = await patientApi.sendMessage(msg, providerId, 'provider');
      setMessages(prev => [...prev, {
        id: crypto.randomUUID(), role: 'assistant',
        content: result.response || result.text || "I'm here to help.",
        toolResults: result.toolResults || [],
        timestamp: new Date(),
      }]);
    } catch {
      setMessages(prev => [...prev, {
        id: crypto.randomUUID(), role: 'assistant',
        content: "I'm having trouble connecting.",
        timestamp: new Date(),
      }]);
    }
    setChatLoading(false);
  }, [text, chatLoading, providerId, chatOpen]);

  const activeEscalations = escalations.filter(e => !e.resolved);
  // "Dr. Demo" → "Dr. Demo", "Sarah Chen" → "Sarah". A title alone is not a greeting.
  function displayProviderName(full?: string): string {
    const parts = (full || '').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return 'Doctor';
    return /^(dr|doctor|prof|professor|mr|mrs|ms|nurse|np|pa)\.?$/i.test(parts[0])
      ? parts.slice(0, 2).join(' ')
      : parts[0];
  }
  // Count the patients the "Needs attention" list actually shows. The previous source,
  // `p.has_escalation`, is never set on the patient record, so the card read 0 while the
  // list underneath it rendered open escalations.
  const urgentPatients = Array.from(
    new Set(activeEscalations.map((e: any) => e.patient_id).filter(Boolean)),
  );

  return (
    <div className="p-6 md:p-8 max-w-[1400px] mx-auto w-full space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">

      {/* Voice Overlay */}
      {voice && (
        <div className="fixed inset-0 z-[60] bg-background">
          <IrisOrbField phase={phase} volumeLevel={volumeLevel} frequencyData={frequencyData} />
          <div onClick={() => toggleVoice()} className="absolute inset-0 z-[1] cursor-pointer" />
          <button onClick={() => { stopVoice(); setVoice(false); setPhase('idle'); }}
            className="absolute top-5 right-5 z-10 w-9 h-9 rounded-full bg-muted/50 flex items-center justify-center">
            <X className="w-4 h-4 text-muted-foreground" />
          </button>
          {partialTranscript && (
            <div className="absolute top-[28%] left-0 right-0 text-center px-8 z-10 pointer-events-none">
              <p className="text-lg font-light text-foreground/50">{partialTranscript}</p>
            </div>
          )}
          <div className="absolute bottom-[28%] left-0 right-0 text-center z-10 pointer-events-none">
            <p className="text-xs font-medium uppercase tracking-widest text-muted-foreground/40">
              {voiceState === 'LISTENING' ? 'listening' : voiceState === 'PROCESSING' ? 'thinking' : voiceState === 'SPEAKING' ? 'speaking' : 'tap to speak'}
            </p>
          </div>
        </div>
      )}

      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            {/* Keep the title with the surname — naive first-token split renders
                "Dr. Demo" as "Welcome back, Dr." */}
            Welcome back, {displayProviderName(providerName)}
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            {new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}
          </p>
        </div>
      </div>

      {/* Iris Briefing */}
      {briefing && (
        <Card className="glass-card border-primary/20 bg-primary/5">
          <CardContent className="p-4">
            <div className="flex items-start gap-3">
              <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center shrink-0 mt-0.5">
                <Activity className="w-4 h-4 text-primary" />
              </div>
              <div className="flex-1">
                <p className="text-sm leading-relaxed">{briefing}</p>
                <p className="text-[10px] text-primary/50 mt-1.5 font-medium">— Iris</p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* ═══ STATS ROW ═══ */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Card className="glass-card">
          <CardContent className="p-4 flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#6B9BD2]/10 flex items-center justify-center">
              <Users className="w-5 h-5 text-[#6B9BD2]" />
            </div>
            <div>
              <div className="text-2xl font-bold">{patients.length}</div>
              <div className="text-xs text-muted-foreground">Patients</div>
            </div>
          </CardContent>
        </Card>

        <Link href="/provider/escalations">
          <Card className={cn("glass-card hover:bg-white/60 dark:hover:bg-white/8 transition-all cursor-pointer",
            activeEscalations.length > 0 && "border-[#D4776B]/30"
          )}>
            <CardContent className="p-4 flex items-center gap-3">
              <div className={cn("w-10 h-10 rounded-2xl flex items-center justify-center",
                activeEscalations.length > 0 ? "bg-[#D4776B]/10" : "bg-muted"
              )}>
                <AlertTriangle className={cn("w-5 h-5",
                  activeEscalations.length > 0 ? "text-[#D4776B]" : "text-muted-foreground"
                )} />
              </div>
              <div>
                <div className="text-2xl font-bold">{activeEscalations.length}</div>
                <div className="text-xs text-muted-foreground">Escalations</div>
              </div>
            </CardContent>
          </Card>
        </Link>

        <Link href="/provider/sentry">
          <Card className="glass-card hover:bg-white/60 dark:hover:bg-white/8 transition-all cursor-pointer">
            <CardContent className="p-4 flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-[#5B8A6F]/10 flex items-center justify-center">
                <Shield className="w-5 h-5 text-[#5B8A6F]" />
              </div>
              <div>
                <div className="text-2xl font-bold">Active</div>
                <div className="text-xs text-muted-foreground">Sentry</div>
              </div>
            </CardContent>
          </Card>
        </Link>

        <Card className="glass-card">
          <CardContent className="p-4 flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-primary/10 flex items-center justify-center">
              <Activity className="w-5 h-5 text-primary" />
            </div>
            <div>
              <div className="text-2xl font-bold">{urgentPatients.length}</div>
              <div className="text-xs text-muted-foreground">Need Attention</div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* ═══ ESCALATIONS (if any) ═══ */}
      {activeEscalations.length > 0 && (
        <div>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-[#D4776B]">Needs Attention</h2>
            <Link href="/provider/escalations" className="text-xs text-muted-foreground hover:text-foreground transition-colors flex items-center gap-1">
              View all <ChevronRight className="w-3 h-3" />
            </Link>
          </div>
          <div className="space-y-2">
            {activeEscalations.slice(0, 3).map((esc: any) => (
              <Link key={esc.id} href={`/provider/patient/${esc.patient_id}`}>
                <Card className="glass-card border-[#D4776B]/20 hover:bg-[#D4776B]/5 transition-all cursor-pointer">
                  <CardContent className="p-4 flex items-center justify-between">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="font-medium text-sm">{esc.patients?.name || 'Patient'}</span>
                        <Badge variant={esc.urgency === 'urgent' ? 'destructive' : 'secondary'} className="text-[10px]">
                          {esc.urgency}
                        </Badge>
                        {esc.source === 'proactive_engine' && (
                          <Badge variant="outline" className="text-[10px]">Auto-detected</Badge>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground truncate">{esc.reason}</p>
                      <div className="flex items-center gap-1 mt-1 text-[10px] text-muted-foreground/70">
                        <Clock className="w-3 h-3" />{timeAgo(esc.created_at)}
                      </div>
                    </div>
                    <div className="flex gap-1.5 shrink-0">
                      <Button size="sm" variant="outline" className="h-7 text-[10px] px-2"
                        onClick={(e) => { e.preventDefault(); setChatOpen(true); setText(`Tell ${esc.patients?.name || 'the patient'} `); }}>
                        Message
                      </Button>
                      <Button size="sm" variant="outline" className="h-7 text-[10px] px-2"
                        onClick={(e) => { e.preventDefault(); setChatOpen(true); setText(`Schedule ${esc.patients?.name || 'the patient'} for a follow-up`); }}>
                        Schedule
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* ═══ PATIENT LIST ═══ */}
      <div>
        <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground mb-3">
          All Patients ({patients.length})
        </h2>
        {patients.length === 0 && !loading && (
          <Card className="glass-card border-dashed">
            <CardContent className="p-12 text-center">
              <Users className="w-10 h-10 text-muted-foreground/30 mx-auto mb-3" />
              <p className="text-sm text-muted-foreground">No patients yet. Ask Iris to help.</p>
            </CardContent>
          </Card>
        )}
        <div className="space-y-1.5">
          {patients.map((p: any) => (
            <Link key={p.id} href={`/provider/patient/${p.id}`}>
              <Card className="glass-card hover:bg-white/60 dark:hover:bg-white/8 transition-all cursor-pointer group">
                <CardContent className="p-4 flex items-center gap-4">
                  {/* Risk indicator */}
                  <div className={cn(
                    "w-2.5 h-2.5 rounded-full shrink-0",
                    p.has_escalation ? "bg-[#D4776B]"
                      : p.nyha_class >= 3 ? "bg-[#D4A76A]"
                        : "bg-[#5B8A6F]"
                  )} />

                  <div className="flex-1 min-w-0">
                    <div className="font-medium text-sm">{p.name || 'Unnamed'}</div>
                    <div className="flex items-center gap-3 text-xs text-muted-foreground mt-0.5">
                      {p.nyha_class && (
                        <span className="flex items-center gap-1">
                          <Activity className="w-3 h-3" /> NYHA {p.nyha_class}
                        </span>
                      )}
                      {p.last_weight && (
                        <span className="flex items-center gap-1">
                          <Scale className="w-3 h-3" /> {p.last_weight} lbs
                        </span>
                      )}
                      {p.hf_type && <span>{p.hf_type}</span>}
                    </div>
                  </div>

                  {p.has_escalation && (
                    <Badge variant="destructive" className="text-[10px] shrink-0">Alert</Badge>
                  )}
                  <ChevronRight className="w-4 h-4 text-muted-foreground/30 group-hover:text-muted-foreground transition-colors shrink-0" />
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      </div>

      {/* ═══ CHAT PANEL ═══ */}
      {chatOpen && (
        <div className="fixed top-0 right-0 bottom-0 w-full md:w-[420px] bg-background border-l border-border/50 z-50 flex flex-col shadow-2xl animate-in slide-in-from-right-4 duration-300">
          <div className="flex items-center justify-between px-5 pt-5 pb-3 border-b border-border/50">
            <div className="flex items-center gap-2">
              <div className="w-2 h-2 rounded-full bg-[#5B8A6F] animate-pulse" />
              <span className="text-sm font-semibold">Iris Clinical Assistant</span>
            </div>
            <button onClick={() => setChatOpen(false)} className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-muted transition-colors">
              <X className="w-4 h-4 text-muted-foreground" />
            </button>
          </div>
          <div ref={msgRef} className="flex-1 overflow-y-auto px-4 py-4 space-y-3">
            {messages.length === 0 && (
              <div className="text-center text-muted-foreground text-sm pt-12">
                <p className="mb-1">Ask Iris about your patients.</p>
                <p className="text-xs">e.g. "Which patients need attention today?"</p>
              </div>
            )}
            {messages.map(msg => (
              <MessageBubble key={msg.id} message={msg} />
            ))}
            {chatLoading && <ThinkingIndicator />}
          </div>
          <div className="px-4 pb-4 pt-2 border-t border-border/50">
            <div className="flex items-center gap-2 h-12 px-4 rounded-full bg-muted/50 border border-border/50">
              <input value={text} onChange={e => setText(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') sendMessage(); }}
                placeholder="Ask about your patients..."
                className="flex-1 h-10 bg-transparent border-none outline-none text-sm placeholder:text-muted-foreground/60"
              />
              <button onClick={() => { setChatOpen(false); setVoice(true); setTimeout(() => toggleVoice(), 500); }}
                className="w-8 h-8 rounded-full border border-border/50 flex items-center justify-center text-muted-foreground/50 hover:text-foreground transition-colors shrink-0">
                <Mic className="w-3.5 h-3.5" />
              </button>
              <button onClick={() => chatLoading ? setChatLoading(false) : sendMessage()} className={cn(
                "w-8 h-8 rounded-full flex items-center justify-center transition-all",
                chatLoading ? "bg-primary text-white" : text.trim() ? "bg-primary text-white" : "text-muted-foreground/30"
              )}>
                {chatLoading ? <Square className="w-3 h-3 fill-current" /> : <ArrowRight className="w-4 h-4" />}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Chat FAB */}
      {!chatOpen && (
        <button
          onClick={() => setChatOpen(true)}
          className="fixed bottom-6 right-6 w-14 h-14 rounded-full bg-primary text-white shadow-lg shadow-primary/30 flex items-center justify-center hover:scale-105 transition-transform z-40"
        >
          <MessageCircle className="w-6 h-6" />
        </button>
      )}
    </div>
  );
}
