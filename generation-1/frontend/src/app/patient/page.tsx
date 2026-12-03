'use client';
import { useState, useRef, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { patientApi, makeVoiceClient } from '@/lib/api';
import type { ChatMessage } from '@/lib/types';
import { useVoice } from '@/hooks/useVoice';
import { useWakeWord } from '@/hooks/useWakeWord';
import { usePatientData } from '@/hooks/usePatientData';
import { useContextualGreeting } from '@/hooks/useContextualGreeting';
import { WaveBar } from '@/components/WaveBar';
import type { IrisPhase } from '@/components/WaveBar';
import { cn } from '@/lib/utils';
import { Mic, Paperclip, ArrowUp, Square, X, Settings, Home, Activity, ChevronDown } from 'lucide-react';

// Backend decides: should the response be a card or stay in thread?
function chooseSurface(result: any): 'thread' | 'card' {
  if (result.status === 'red' || result.status === 'emergency') return 'card';
  if (result.flags?.length > 0) return 'card';
  if (result.metricsCaptured?.weight) return 'card';
  return 'thread';
}

interface ActionCard {
  id: string;
  content: string;
  type: 'response' | 'alert';
}

export default function PatientHome() {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const msgRef = useRef<HTMLDivElement>(null);

  const [patientId, setPatientId] = useState('');
  const [patientName, setPatientName] = useState('');
  const [text, setText] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [cards, setCards] = useState<ActionCard[]>([]);
  const [loading, setLoading] = useState(false);
  const [voice, setVoice] = useState(false);
  const [phase, setPhase] = useState<IrisPhase>('idle');
  const [ready, setReady] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [imgData, setImgData] = useState<{ base64: string; mime: string } | null>(null);
  const [proactiveEvents, setProactiveEvents] = useState<any[]>([]);

  // Auth
  useEffect(() => {
    const id = localStorage.getItem('iris_patient_id');
    const name = localStorage.getItem('iris_patient_name');
    if (!id) { router.push('/'); return; }
    patientApi.checkPatientExists(id).then((r: any) => {
      if (!r?.exists) { localStorage.clear(); router.push('/'); return; }
      setPatientId(id);
      setPatientName(r.name || name || '');
      setReady(true);
    }).catch(() => { localStorage.clear(); router.push('/'); });

    // New patient intro
    const isNew = localStorage.getItem('iris_new_patient');
    if (isNew) {
      localStorage.removeItem('iris_new_patient');
      // Only open voice mode if they actually enabled it during setup. Patients who
      // chose "Skip for now" get the spoken intro but stay on the text surface.
      const voiceEnabled = localStorage.getItem('iris_voice_enabled') === 'true';
      setTimeout(() => {
        if (voiceEnabled) setVoice(true);
        setTimeout(() => {
          const pName = name || '';
          const apiBase = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';
          fetch(`${apiBase}/api/tts`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text: `Hi ${pName.split(' ')[0] || 'there'}. I'm Iris. What's on your mind?` })
          }).then(res => {
            if (res.ok && res.status !== 204) return res.blob().then(blob => {
              const audio = new Audio(URL.createObjectURL(blob));
              audio.play().catch(() => {}); audio.onended = () => URL.revokeObjectURL(audio.src);
            });
          }).catch(() => {});
        }, 1500);
      }, 1000);
    }

    // Load history
    patientApi.getChatHistory(id).then(data => {
      if (data.messages?.length) {
        setMessages(data.messages.slice(-10).map((m: any) => ({
          id: m.id || crypto.randomUUID(),
          role: m.role === 'model' ? 'assistant' as const : m.role as 'user' | 'assistant',
          content: m.content || '', timestamp: new Date(m.created_at),
        })));
      }
    }).catch(() => {});
  }, [router]);

  const { patient, checkins, appointments } = usePatientData(patientId || null);
  const { timeGreeting, firstName } = useContextualGreeting(patientId || null, patientName, proactiveEvents);

  // Proactive events
  useEffect(() => {
    if (!patientId) return;
    const fetch = async () => { try { const d = await patientApi.getProactiveEvents(patientId); setProactiveEvents(d.events || []); } catch {} };
    fetch(); const i = setInterval(fetch, 30000); return () => clearInterval(i);
  }, [patientId]);

  // Voice
  const apiClient = useRef(makeVoiceClient('patient'));
  const { voiceState, partialTranscript, volumeLevel, frequencyData, toggle: toggleVoice, stop: stopVoice, isSupported: voiceSupported } = useVoice(apiClient.current, patientId || 'pending');

  useEffect(() => {
    if (voice) { const map: Record<string, IrisPhase> = { IDLE: 'idle', LISTENING: 'listening', PROCESSING: 'thinking', SPEAKING: 'speaking' }; setPhase(map[voiceState] || 'listening'); }
  }, [voiceState, voice]);

  useEffect(() => { if (msgRef.current) msgRef.current.scrollTop = msgRef.current.scrollHeight; }, [messages, loading]);

  // Voice greeting handled by new-patient intro above

  const enterVoice = useCallback(() => { if (!patientId) return; setVoice(true); setTimeout(() => toggleVoice(), 500); }, [patientId, toggleVoice]);
  const exitVoice = () => { stopVoice(); setVoice(false); setPhase('idle'); };

  // Wake word: "Hey Iris" activates voice mode when idle
  useWakeWord(enterVoice, ready && !voice);
  const openThread = () => { setChatOpen(true); setTimeout(() => inputRef.current?.focus(), 100); };
  const closeThread = () => { setChatOpen(false); };
  const dismissCard = (id: string) => { setCards(prev => prev.filter(c => c.id !== id)); };

  // Send
  const sendMessage = useCallback(async (msgText?: string) => {
    const msg = msgText || text.trim();
    if ((!msg && !imgData) || loading || !patientId) return;
    if (!chatOpen) setChatOpen(true);

    setMessages(prev => [...prev, { id: crypto.randomUUID(), role: 'user', content: msg || '[Photo]', image: imgData ? `data:${imgData.mime};base64,${imgData.base64}` : undefined, timestamp: new Date() }]);
    setText(''); setLoading(true);

    try {
      let result;
      if (imgData) { result = await patientApi.sendImageMessage(msg || '', patientId, imgData.base64, imgData.mime); setImgData(null); }
      else { result = await patientApi.sendMessage(msg, patientId, 'patient'); }

      const surface = chooseSurface(result);
      setMessages(prev => [...prev, { id: crypto.randomUUID(), role: 'assistant', content: result.response || "I'm here to help.", timestamp: new Date() }]);

      if (surface === 'card') {
        setCards(prev => [...prev, { id: crypto.randomUUID(), content: result.response || '', type: result.status === 'emergency' ? 'alert' : 'response' }]);
      }
    } catch {
      setMessages(prev => [...prev, { id: crypto.randomUUID(), role: 'assistant', content: "Having trouble connecting.", timestamp: new Date() }]);
    }
    setLoading(false);
  }, [text, loading, patientId, chatOpen, imgData]);

  const pendingImageRef = useRef<{ base64: string; mime: string } | null>(null);
  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const r = reader.result as string;
      const data = { base64: r.split(',')[1], mime: file.type };
      pendingImageRef.current = data;
      setImgData(data);
      if (!chatOpen) setChatOpen(true);
      // Auto-send the image immediately
      if (!loading && patientId) {
        setMessages(prev => [...prev, { id: crypto.randomUUID(), role: 'user', content: '[Photo]', image: `data:${data.mime};base64,${data.base64}`, timestamp: new Date() }]);
        setLoading(true);
        try {
          const result = await patientApi.sendImageMessage('', patientId, data.base64, data.mime);
          setMessages(prev => [...prev, { id: crypto.randomUUID(), role: 'assistant', content: result.response || "I can see that.", timestamp: new Date() }]);
          if (chooseSurface(result) === 'card') {
            setCards(prev => [...prev, { id: crypto.randomUUID(), content: result.response || '', type: result.status === 'emergency' ? 'alert' : 'response' }]);
          }
        } catch {
          setMessages(prev => [...prev, { id: crypto.randomUUID(), role: 'assistant', content: "Having trouble analyzing that.", timestamp: new Date() }]);
        }
        setLoading(false);
        setImgData(null);
        pendingImageRef.current = null;
      }
    };
    reader.readAsDataURL(file); e.target.value = '';
  };

  const acknowledgeEvent = async (eventId: string) => { try { await patientApi.acknowledgeEvent(eventId, patientId); setProactiveEvents(prev => prev.filter(e => e.id !== eventId)); } catch {} };

  const isActive = chatOpen || voice;
  if (!ready) return <div className="w-full h-dvh bg-background" />;

  return (
    <div className="flex flex-col h-dvh bg-background overflow-hidden" style={{ fontFamily: "-apple-system, BlinkMacSystemFont, 'DM Sans', system-ui, sans-serif" }}>
      <input ref={fileRef} type="file" accept="image/*,application/pdf" onChange={handleFile} className="hidden" />

      {/* ═══ WAVEBAR — always present ═══ */}
      <div className="fixed inset-0 z-20 pointer-events-none">
        <WaveBar phase={voice ? phase : (loading ? 'thinking' : 'idle')} voiceActive={voice} frequencyData={voice ? frequencyData : undefined} />
      </div>

      {/* ═══ VOICE OVERLAY ═══ */}
      {voice && (
        <>
          <div onClick={() => toggleVoice()} className="fixed inset-0 z-40 cursor-pointer" />
          <button onClick={exitVoice} className="fixed top-5 right-5 z-50 w-11 h-11 rounded-full bg-foreground/[0.04] flex items-center justify-center active:scale-90">
            <X className="w-4 h-4 text-foreground/25" />
          </button>
          {partialTranscript && (
            <div className="fixed top-[22%] left-6 right-6 z-50 pointer-events-none">
              <div className="max-w-[400px] mx-auto px-4 py-2.5 rounded-2xl bg-foreground/[0.04] text-foreground/50 text-sm italic text-center">
                {partialTranscript}
              </div>
            </div>
          )}
          <div className="fixed bottom-[22%] left-0 right-0 text-center z-50 pointer-events-none">
            <p className="text-[11px] font-light tracking-[0.08em] text-foreground/10">
              {voiceState === 'LISTENING' ? 'listening' : voiceState === 'PROCESSING' ? 'thinking' : voiceState === 'SPEAKING' ? 'speaking' : 'tap to speak'}
            </p>
          </div>
        </>
      )}

      {/* ═══ AMBIENT HOME ═══ */}
      <div className={cn("flex-1 overflow-y-auto px-6 pb-40 transition-all duration-500", "pt-[max(56px,calc(env(safe-area-inset-top)+40px))]",
        isActive && "opacity-0 pointer-events-none scale-95"
      )}>
        <div className="flex items-center justify-between mb-10">
          <div>
            <p className="text-[11px] text-foreground/10 font-light">{timeGreeting}</p>
            <h1 className="text-sm font-medium text-foreground/35">{firstName || 'iris'}</h1>
          </div>
          <Link href="/patient/settings">
            <div className="w-11 h-11 rounded-full flex items-center justify-center hover:bg-foreground/[0.03] transition-colors">
              <Settings className="w-5 h-5 text-foreground/15" />
            </div>
          </Link>
        </div>

        {/* Proactive (one max) */}
        {proactiveEvents.length > 0 && (
          <div className="max-w-[420px] mx-auto mb-4">
            <div className="px-4 py-3 rounded-2xl bg-foreground/[0.025] border border-foreground/[0.03] text-[13px] text-foreground/35 leading-relaxed">
              {proactiveEvents[0].message_for_patient || proactiveEvents[0].message}
              <button onClick={() => acknowledgeEvent(proactiveEvents[0].id)} className="block mt-2 text-[10px] text-foreground/10">dismiss</button>
            </div>
          </div>
        )}

        {/* Action cards from responses */}
        {cards.length > 0 && (
          <div className="max-w-[420px] mx-auto space-y-2 mb-4">
            {cards.slice(-3).map(card => (
              <div key={card.id} className={cn("px-4 py-3.5 rounded-2xl border text-[13px] leading-relaxed",
                card.type === 'alert' ? "bg-[#D4776B]/8 border-[#D4776B]/12 text-foreground/60" : "bg-foreground/[0.025] border-foreground/[0.03] text-foreground/45"
              )} style={{ animation: 'cardUp 0.3s ease-out' }}>
                {card.content}
                <button onClick={() => dismissCard(card.id)} className="block mt-2 text-[10px] text-foreground/10">got it</button>
              </div>
            ))}
          </div>
        )}

        {/* Appointment */}
        {appointments.length > 0 && (
          <div className="max-w-[420px] mx-auto">
            <div className="px-3 py-2 rounded-xl bg-foreground/[0.015] text-[11px] text-foreground/20 flex items-center gap-2">
              <span>next visit</span>
              <span className="text-foreground/30 font-medium">
                {appointments[0].provider_name || 'Doctor'} · {new Date(appointments[0].scheduled_at).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* ═══ THREAD (bottom sheet) ═══ */}
      {chatOpen && !voice && (
        <div className="fixed inset-x-0 bottom-0 z-35 rounded-t-3xl bg-background/[0.97] backdrop-blur-xl border-t border-border/10" style={{ top: '10%', animation: 'sheetUp 0.35s ease-out' }}>
          <div className="flex items-center justify-between px-5 pt-4 pb-1">
            <span className="text-xs font-medium text-foreground/25">iris</span>
            <button onClick={closeThread} className="w-11 h-11 rounded-full flex items-center justify-center"><ChevronDown className="w-5 h-5 text-foreground/20" /></button>
          </div>
          <div className="w-8 h-0.5 rounded-full bg-white/5 mx-auto mb-3" />

          <div ref={msgRef} className="overflow-y-auto px-5 pb-4" style={{ maxHeight: 'calc(100% - 120px)' }}>
            <div className="max-w-[520px] mx-auto space-y-2">
              {messages.map(msg => (
                <div key={msg.id} style={{ animation: 'cardUp 0.25s ease-out' }}>
                  <div className={cn("px-4 py-2.5 rounded-2xl text-[13px] leading-relaxed",
                    msg.role === 'user' ? "bg-foreground/[0.06] text-foreground/75 ml-auto max-w-[78%] rounded-br-sm" : "text-foreground/50 mr-auto max-w-[85%]"
                  )}>{msg.content}</div>
                </div>
              ))}
              {loading && <div className="text-[12px] text-white/10 py-2 animate-pulse">thinking...</div>}
            </div>
          </div>

          {/* Thread input */}
          <div className="px-5 pb-[max(12px,env(safe-area-inset-bottom))] pt-1">
            <div className="search-glow">
              <div className="flex items-center h-12 px-2 gap-1.5 rounded-full relative z-10 bg-foreground/[0.02] border border-foreground/[0.03]">
                <button onClick={() => fileRef.current?.click()} className="w-11 h-11 rounded-full bg-[#E8783A]/8 flex items-center justify-center shrink-0 active:scale-90">
                  <Paperclip className="w-4 h-4 text-[#E8783A]/50" />
                </button>
                <input ref={inputRef} value={text} onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') sendMessage(); }}
                  placeholder="message iris..." autoFocus
                  className="flex-1 h-10 bg-transparent border-none outline-none text-sm text-foreground/60 placeholder:text-muted-foreground/30 font-light" />
                {voiceSupported && (
                  <button onClick={enterVoice} className="w-11 h-11 rounded-full bg-[#E8783A]/8 flex items-center justify-center shrink-0 active:scale-90">
                    <Mic className="w-4 h-4 text-[#E8783A]/50" />
                  </button>
                )}
                <button onClick={() => sendMessage()} className={cn("w-11 h-11 rounded-full flex items-center justify-center shrink-0 transition-all active:scale-90",
                  loading ? "bg-[#E8783A]" : text.trim() ? "bg-[#E8783A]" : "bg-[#E8783A]/8")}>
                  {loading ? <Square className="w-3.5 h-3.5 fill-current" /> : <ArrowUp className="w-4 h-4 text-white" />}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ═══ HOME PILL ═══ */}
      {!chatOpen && !voice && (
        <div className="fixed left-5 right-5 max-w-[520px] mx-auto z-30" style={{ top: 'calc(50% - 24px)' }}>
          <div className="search-glow">
            <div className="flex items-center h-13 px-2 gap-1.5 rounded-full relative z-10 bg-foreground/[0.02] border border-foreground/[0.03]">
              <button onClick={() => fileRef.current?.click()} className="w-11 h-11 rounded-full bg-[#E8783A]/8 flex items-center justify-center shrink-0 active:scale-90">
                <Paperclip className="w-4 h-4 text-[#E8783A]/50" />
              </button>
              <input value={text} onChange={e => setText(e.target.value)} onFocus={openThread} onKeyDown={e => { if (e.key === 'Enter') { openThread(); sendMessage(); } }}
                placeholder="ask iris anything..."
                className="flex-1 h-11 bg-transparent border-none outline-none text-sm text-foreground/50 placeholder:text-muted-foreground/30 font-light" />
              {voiceSupported && (
                <button onClick={enterVoice} className="w-11 h-11 rounded-full bg-[#E8783A]/8 flex items-center justify-center shrink-0 active:scale-90">
                  <Mic className="w-4 h-4 text-[#E8783A]/50" />
                </button>
              )}
              <button onClick={() => { openThread(); sendMessage(); }} className={cn("w-11 h-11 rounded-full flex items-center justify-center shrink-0 transition-all active:scale-90",
                text.trim() ? "bg-[#E8783A]" : "bg-[#E8783A]/8")}>
                <ArrowUp className="w-4 h-4 text-white" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ═══ NAV ═══ */}
      {!isActive && (
        <div className="fixed bottom-5 left-0 right-0 z-20 flex justify-center gap-5 text-[10px] text-white/8 font-light safe-area-bottom">
          <Link href="/patient" className="text-foreground/20">home</Link>
          <Link href="/patient/health" className="hover:text-foreground/15 transition-colors">health</Link>
          <Link href="/patient/settings" className="hover:text-foreground/15 transition-colors">settings</Link>
        </div>
      )}

      <style>{`
        @keyframes sheetUp { from { transform: translateY(100%); } to { transform: translateY(0); } }
        @keyframes cardUp { from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: translateY(0); } }
        input::placeholder { font-weight: 300; }
      `}</style>
    </div>
  );
}
