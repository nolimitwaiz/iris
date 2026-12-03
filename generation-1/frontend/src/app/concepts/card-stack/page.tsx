'use client';
import { useState, useRef, useEffect, useCallback } from 'react';
import { IrisNodes } from '@/components/IrisNodes';
import { cn } from '@/lib/utils';
import { Mic, Paperclip, ArrowUp, Square, X, ChevronDown } from 'lucide-react';
import { useVoice } from '@/hooks/useVoice';
import { patientApi, makeVoiceClient } from '@/lib/api';
import type { ChatMessage } from '@/lib/types';

/*
 * IRIS CANONICAL SHELL
 *
 * State machine: ambient → focus → voice/thread → resolve → ambient
 *
 * Surfaces:
 *   'none'    → just ambient orb + pill
 *   'thread'  → conversation sheet (bottom on phone, side on desktop)
 *   'card'    → action card emerges from orb
 *
 * The orb is ALWAYS present. It shifts between ambient (10% opacity) and
 * active (100% with convergence). Cards and thread are secondary layers.
 */

type IrisMode = 'ambient' | 'focus' | 'voice';
type Surface = 'none' | 'thread' | 'card';

interface Card {
  id: string;
  content: string;
  type: 'response' | 'alert' | 'action';
  timestamp: Date;
}

function chooseSurface(result: any): Surface {
  if (result.status === 'red' || result.status === 'emergency') return 'card';
  if (result.flags?.length > 0) return 'card';
  if (result.metricsCaptured?.weight) return 'card';
  return 'thread';
}

export default function IrisShell() {
  const [mode, setMode] = useState<IrisMode>('ambient');
  const [surface, setSurface] = useState<Surface>('none');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [cards, setCards] = useState<Card[]>([]);
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(false);
  const [patientId, setPatientId] = useState('');
  const [patientName, setPatientName] = useState('');
  const [proactiveEvents, setProactiveEvents] = useState<any[]>([]);

  const fileRef = useRef<HTMLInputElement>(null);
  const msgRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Auth
  useEffect(() => {
    const id = localStorage.getItem('iris_patient_id');
    const name = localStorage.getItem('iris_patient_name');
    if (id) { setPatientId(id); setPatientName(name || ''); }

    // Load history
    if (id) {
      patientApi.getChatHistory(id).then(data => {
        if (data.messages?.length) {
          setMessages(data.messages.slice(-10).map((m: any) => ({
            id: m.id || crypto.randomUUID(),
            role: m.role === 'model' ? 'assistant' as const : m.role as 'user' | 'assistant',
            content: m.content || '', timestamp: new Date(m.created_at),
          })));
        }
      }).catch(() => {});

      // Proactive events
      patientApi.getProactiveEvents(id).then(data => {
        setProactiveEvents(data.events || []);
      }).catch(() => {});
    }
  }, []);

  // Voice
  const apiClient = useRef(makeVoiceClient('patient'));
  const { voiceState, partialTranscript, volumeLevel, frequencyData, toggle: toggleVoice, stop: stopVoice } = useVoice(apiClient.current, patientId || 'pending');

  const voicePhase = mode === 'voice' ? (
    voiceState === 'LISTENING' ? 'listening' :
    voiceState === 'PROCESSING' ? 'thinking' :
    voiceState === 'SPEAKING' ? 'speaking' : 'idle'
  ) : 'idle';

  // Auto-scroll thread
  useEffect(() => { if (msgRef.current) msgRef.current.scrollTop = msgRef.current.scrollHeight; }, [messages, loading]);

  // ═══ ACTIONS ═══

  const enterVoice = () => {
    if (!patientId) return;
    setMode('voice');
    setTimeout(() => toggleVoice(), 500);
  };

  const exitVoice = () => {
    stopVoice();
    setMode(messages.length > 0 ? 'focus' : 'ambient');
  };

  const openFocus = () => {
    setMode('focus');
    setSurface('thread');
    setTimeout(() => inputRef.current?.focus(), 100);
  };

  const closeFocus = () => {
    setMode('ambient');
    setSurface('none');
  };

  const dismissCard = (id: string) => {
    setCards(prev => prev.filter(c => c.id !== id));
    if (cards.length <= 1) setSurface('none');
  };

  const sendMessage = useCallback(async (msgText?: string) => {
    const msg = msgText || text.trim();
    if (!msg || loading || !patientId) return;

    if (mode === 'ambient') { setMode('focus'); setSurface('thread'); }

    setMessages(prev => [...prev, { id: crypto.randomUUID(), role: 'user', content: msg, timestamp: new Date() }]);
    setText('');
    setLoading(true);

    try {
      const result = await patientApi.sendMessage(msg, patientId, 'patient');
      const destSurface = chooseSurface(result);

      setMessages(prev => [...prev, {
        id: crypto.randomUUID(), role: 'assistant',
        content: result.response || "I'm here to help.",
        timestamp: new Date(),
      }]);

      if (destSurface === 'card') {
        setCards(prev => [...prev, {
          id: crypto.randomUUID(),
          content: result.response || '',
          type: result.status === 'emergency' ? 'alert' : 'action',
          timestamp: new Date(),
        }]);
        setSurface('card');
      } else {
        setSurface('thread');
      }
    } catch {
      setMessages(prev => [...prev, {
        id: crypto.randomUUID(), role: 'assistant',
        content: "Having trouble connecting.",
        timestamp: new Date(),
      }]);
    }
    setLoading(false);
  }, [text, loading, patientId, mode]);

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => { e.target.value = ''; };
  const acknowledgeEvent = async (eventId: string) => {
    try { await patientApi.acknowledgeEvent(eventId, patientId); setProactiveEvents(prev => prev.filter(e => e.id !== eventId)); } catch {}
  };

  // ═══ DERIVED ═══
  const isActive = mode !== 'ambient';
  const hour = new Date().getHours();
  const timeGreeting = hour < 12 ? 'good morning' : hour < 17 ? 'good afternoon' : 'good evening';

  return (
    <div className="w-screen h-dvh bg-[#060606] relative overflow-hidden select-none" style={{ fontFamily: "-apple-system, BlinkMacSystemFont, 'DM Sans', system-ui, sans-serif" }}>
      <input ref={fileRef} type="file" accept="image/*,application/pdf" onChange={handleFile} className="hidden" />

      {/* ═══ IRIS PRESENCE — ambient field → active orb ═══ */}
      <div className={cn("fixed inset-0 transition-opacity duration-700",
        mode === 'voice' ? 'opacity-100 z-20' :
        mode === 'focus' ? 'opacity-8 z-0' :
        'opacity-12 z-10'
      )}>
        <IrisNodes
          phase={mode === 'voice' ? voicePhase : 'idle'}
          volumeLevel={mode === 'voice' ? volumeLevel : 0.15}
          frequencyData={mode === 'voice' ? frequencyData : undefined}
        />
      </div>

      {/* ═══ VOICE OVERLAY ═══ */}
      {mode === 'voice' && (
        <>
          <div onClick={() => toggleVoice()} className="fixed inset-0 z-30 cursor-pointer" />
          <button onClick={exitVoice} className="fixed top-5 right-5 z-40 w-8 h-8 rounded-full bg-white/[0.04] flex items-center justify-center active:scale-90">
            <X className="w-3.5 h-3.5 text-white/25" />
          </button>

          {/* Transcript as live card */}
          {partialTranscript && (
            <div className="fixed top-[20%] left-6 right-6 z-40 pointer-events-none">
              <div className="max-w-[400px] mx-auto px-4 py-2.5 rounded-2xl bg-white/[0.04] text-white/50 text-sm italic text-center">
                {partialTranscript}
              </div>
            </div>
          )}

          <div className="fixed bottom-[18%] left-0 right-0 text-center z-40 pointer-events-none">
            <p className="text-[11px] font-light tracking-[0.08em] text-white/12">{voicePhase}</p>
          </div>

          {/* Voice mode pill for text fallback */}
          <div className="fixed bottom-8 left-6 right-6 max-w-[480px] mx-auto z-40">
            <div className="flex items-center h-10 px-3 gap-1.5 rounded-full" style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.03)' }}>
              <input value={text} onChange={e => setText(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') sendMessage(); }}
                placeholder="or type here..."
                className="flex-1 h-8 bg-transparent border-none outline-none text-xs text-white/40 placeholder:text-white/8 font-light" />
              <button onClick={() => sendMessage()} className="w-6 h-6 rounded-full flex items-center justify-center text-white/10">
                <ArrowUp className="w-3 h-3" />
              </button>
            </div>
          </div>
        </>
      )}

      {/* ═══ AMBIENT HOME ═══ */}
      <div className={cn("fixed inset-0 flex flex-col items-center pt-20 px-6 transition-all duration-500",
        isActive ? "opacity-0 pointer-events-none scale-95" : "opacity-100 z-15"
      )}>
        <p className="text-[11px] text-white/12 mb-0.5 font-light">{timeGreeting}</p>
        <h1 className="text-sm font-medium text-white/30 mb-1">{patientName?.split(' ')[0] || 'iris'}</h1>

        {/* Tap orb area */}
        <div onClick={enterVoice} className="w-40 h-40 cursor-pointer mt-8" />

        {/* Proactive event (one max on home) */}
        {proactiveEvents.length > 0 && (
          <div className="fixed bottom-32 left-6 right-6 max-w-[400px] mx-auto">
            <div className="px-4 py-3 rounded-2xl bg-white/[0.03] border border-white/[0.03] text-[13px] text-white/40 leading-relaxed">
              {proactiveEvents[0].message_for_patient || proactiveEvents[0].message}
              <button onClick={() => acknowledgeEvent(proactiveEvents[0].id)} className="block mt-2 text-[10px] text-white/15">dismiss</button>
            </div>
          </div>
        )}
      </div>

      {/* ═══ THREAD (conversation sheet) ═══ */}
      {surface === 'thread' && mode === 'focus' && (
        <div className="fixed inset-x-0 bottom-0 z-25 rounded-t-3xl"
          style={{ top: '12%', background: 'rgba(12,12,12,0.97)', backdropFilter: 'blur(40px)', animation: 'sheetUp 0.35s ease-out' }}>
          <div className="flex items-center justify-between px-5 pt-4 pb-1">
            <span className="text-xs font-medium text-white/30">iris</span>
            <button onClick={closeFocus} className="w-7 h-7 rounded-full flex items-center justify-center">
              <ChevronDown className="w-4 h-4 text-white/20" />
            </button>
          </div>
          <div className="w-8 h-0.5 rounded-full bg-white/5 mx-auto mb-3" />

          <div ref={msgRef} className="overflow-y-auto px-5 pb-4" style={{ maxHeight: 'calc(100% - 120px)' }}>
            <div className="space-y-2">
              {messages.map(msg => (
                <div key={msg.id} style={{ animation: 'cardUp 0.25s ease-out' }}>
                  <div className={cn("px-4 py-2.5 rounded-2xl text-[13px] leading-relaxed",
                    msg.role === 'user'
                      ? "bg-white/[0.06] text-white/75 ml-auto max-w-[78%] rounded-br-sm"
                      : "text-white/50 mr-auto max-w-[85%]"
                  )}>
                    {msg.content}
                  </div>
                </div>
              ))}
              {loading && <div className="text-[12px] text-white/10 py-2 animate-pulse">thinking...</div>}
            </div>
          </div>

          {/* Thread input */}
          <div className="px-5 pb-[max(12px,env(safe-area-inset-bottom))] pt-1">
            <div className="search-glow">
              <div className="flex items-center h-11 px-2 gap-1.5 rounded-full relative z-10" style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.03)' }}>
                <button onClick={() => fileRef.current?.click()} className="w-8 h-8 rounded-full bg-[#E8783A]/8 flex items-center justify-center shrink-0 active:scale-90">
                  <Paperclip className="w-3.5 h-3.5 text-[#E8783A]/50" />
                </button>
                <input ref={inputRef} value={text} onChange={e => setText(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') sendMessage(); }}
                  placeholder="message iris..."
                  className="flex-1 h-9 bg-transparent border-none outline-none text-sm text-white/60 placeholder:text-white/10 font-light" autoFocus />
                <button onClick={enterVoice} className="w-8 h-8 rounded-full bg-[#E8783A]/8 flex items-center justify-center shrink-0 active:scale-90">
                  <Mic className="w-3.5 h-3.5 text-[#E8783A]/50" />
                </button>
                <button onClick={() => sendMessage()} className={cn("w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition-all active:scale-90",
                  loading ? "bg-[#E8783A]" : text.trim() ? "bg-[#E8783A]" : "bg-[#E8783A]/8")}>
                  {loading ? <Square className="w-3 h-3 fill-white text-white" /> : <ArrowUp className="w-3.5 h-3.5 text-white" />}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ═══ ACTION CARDS ═══ */}
      {surface === 'card' && cards.length > 0 && (
        <div className="fixed left-5 right-5 max-w-[440px] mx-auto z-30" style={{ bottom: '100px' }}>
          {cards.slice(-3).map((card, i) => (
            <div key={card.id} className="mb-2" style={{ animation: 'cardUp 0.3s ease-out' }}>
              <div className={cn("px-5 py-4 rounded-2xl border text-[13px] leading-relaxed",
                card.type === 'alert' ? "bg-[#D4776B]/8 border-[#D4776B]/15 text-white/70" :
                "bg-white/[0.03] border-white/[0.03] text-white/55"
              )}>
                {card.content}
                <button onClick={() => dismissCard(card.id)} className="block mt-2 text-[10px] text-white/15 hover:text-white/25">got it</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ═══ HOME PILL (ambient mode only) ═══ */}
      {mode === 'ambient' && (
        <div className="fixed left-5 right-5 max-w-[480px] mx-auto z-20" style={{ top: 'calc(50% + 60px)' }}>
          <div className="search-glow">
            <div className="flex items-center h-11 px-2 gap-1.5 rounded-full relative z-10" style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.03)' }}>
              <button onClick={() => fileRef.current?.click()} className="w-8 h-8 rounded-full bg-[#E8783A]/8 flex items-center justify-center shrink-0 active:scale-90">
                <Paperclip className="w-3.5 h-3.5 text-[#E8783A]/50" />
              </button>
              <input value={text} onChange={e => setText(e.target.value)}
                onFocus={openFocus}
                onKeyDown={e => { if (e.key === 'Enter') { openFocus(); sendMessage(); } }}
                placeholder="ask iris anything..."
                className="flex-1 h-9 bg-transparent border-none outline-none text-sm text-white/50 placeholder:text-white/10 font-light" />
              <button onClick={enterVoice} className="w-8 h-8 rounded-full bg-[#E8783A]/8 flex items-center justify-center shrink-0 active:scale-90">
                <Mic className="w-3.5 h-3.5 text-[#E8783A]/50" />
              </button>
              <button onClick={() => { openFocus(); sendMessage(); }} className="w-8 h-8 rounded-full bg-[#E8783A]/8 flex items-center justify-center shrink-0 active:scale-90">
                <ArrowUp className="w-3.5 h-3.5 text-[#E8783A]/40" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ═══ NAV ═══ */}
      {mode === 'ambient' && (
        <div className="fixed bottom-5 left-0 right-0 z-15 flex justify-center gap-5 text-[10px] text-white/8 font-light safe-area-bottom">
          <span className="text-white/20">home</span><span>health</span><span>settings</span>
        </div>
      )}

      <style>{`
        @keyframes sheetUp { from { transform: translateY(100%); } to { transform: translateY(0); } }
        @keyframes cardUp { from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: translateY(0); } }
        input::placeholder { color: rgba(255,255,255,0.08) !important; font-weight: 300; }
      `}</style>
    </div>
  );
}
