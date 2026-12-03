'use client';
import { useState, useRef, useEffect } from 'react';
import { IrisNodes, type OrbPhase } from '@/components/IrisNodes';
import { cn } from '@/lib/utils';
import { Mic, ArrowRight, X, ChevronDown } from 'lucide-react';

/**
 * CONCEPT 2: ORB-CENTERED
 *
 * - Dark background. Radial nodes breathing centre-screen always.
 * - Search bar below the field
 * - Tap → voice mode (nodes intensify)
 * - Type → chat cards slide up as a bottom sheet over the field
 * - The field is always partially visible — it IS Iris
 */

export default function Concept2() {
  const [text, setText] = useState('');
  const [messages, setMessages] = useState<Array<{ role: string; content: string; id: string }>>([]);
  const [chatOpen, setChatOpen] = useState(false);
  const [voiceActive, setVoiceActive] = useState(false);
  const [voiceState, setVoiceState] = useState<OrbPhase>('idle');
  const [loading, setLoading] = useState(false);
  const msgRef = useRef<HTMLDivElement>(null);

  useEffect(() => { if (msgRef.current) msgRef.current.scrollTop = msgRef.current.scrollHeight; }, [messages]);

  useEffect(() => {
    if (!voiceActive) { setVoiceState('idle'); return; }
    const seq: OrbPhase[] = ['listening', 'thinking', 'speaking', 'listening'];
    let i = 0; setVoiceState('listening');
    const id = setInterval(() => { i = (i + 1) % seq.length; setVoiceState(seq[i]); }, 3500);
    return () => clearInterval(id);
  }, [voiceActive]);

  const send = () => {
    const msg = text.trim(); if (!msg) return;
    if (!chatOpen) setChatOpen(true);
    setMessages(prev => [...prev, { role: 'user', content: msg, id: crypto.randomUUID() }]);
    setText(''); setLoading(true);
    setTimeout(() => {
      setMessages(prev => [...prev, { role: 'assistant', content: `Demo: "${msg}"`, id: crypto.randomUUID() }]);
      setLoading(false);
    }, 1200);
  };

  return (
    <div className="w-screen h-dvh bg-[#050505] relative overflow-hidden">

      {/* ═══ NODE ANIMATION — always visible ═══ */}
      <div className={cn("fixed inset-0 z-0 transition-opacity duration-700",
        chatOpen ? "opacity-15" : "opacity-100"
      )}>
        <IrisNodes phase={voiceActive ? voiceState : 'idle'} volumeLevel={voiceActive ? 0.55 : 0.2} />
      </div>

      {/* ═══ VOICE CONTROLS ═══ */}
      {voiceActive && (
        <>
          <div onClick={() => setVoiceActive(false)} className="fixed inset-0 z-20 cursor-pointer" />
          <button onClick={() => setVoiceActive(false)} className="fixed top-5 right-5 z-30 w-9 h-9 rounded-full bg-white/5 flex items-center justify-center">
            <X className="w-4 h-4 text-white/30" />
          </button>
          <div className="fixed bottom-[18%] left-0 right-0 text-center z-30 pointer-events-none">
            <p className="text-[11px] font-light uppercase tracking-[0.08em] text-white/15">{voiceState}</p>
          </div>
        </>
      )}

      {/* ═══ TAP ORB ═══ */}
      {!chatOpen && !voiceActive && (
        <div onClick={() => setVoiceActive(true)} className="fixed z-10 cursor-pointer"
          style={{ top: 'calc(50% - 80px)', left: 'calc(50% - 80px)', width: 160, height: 160 }} />
      )}

      {/* ═══ LABEL below orb ═══ */}
      {!chatOpen && !voiceActive && (
        <div className="fixed z-10 left-0 right-0 text-center pointer-events-none" style={{ top: 'calc(50% + 100px)' }}>
          <p className="text-[11px] text-white/10 font-light">tap to talk</p>
        </div>
      )}

      {/* ═══ CHAT SHEET ═══ */}
      {chatOpen && (
        <div className="fixed inset-x-0 bottom-0 z-20 rounded-t-3xl border-t border-white/5"
          style={{ top: '20%', background: 'rgba(10,10,10,0.95)', backdropFilter: 'blur(30px)', animation: 'sheetUp 0.35s ease-out' }}>
          <div className="flex items-center justify-between px-6 pt-4 pb-1">
            <span className="text-sm font-medium text-white/50">Iris</span>
            <button onClick={() => setChatOpen(false)} className="w-8 h-8 rounded-full flex items-center justify-center">
              <ChevronDown className="w-5 h-5 text-white/25" />
            </button>
          </div>
          <div className="w-8 h-0.5 rounded-full bg-white/10 mx-auto mb-3" />

          <div ref={msgRef} className="overflow-y-auto px-5 pb-4" style={{ maxHeight: 'calc(100% - 120px)' }}>
            <div className="space-y-2">
              {messages.map(msg => (
                <div key={msg.id} className={cn("px-4 py-3 rounded-2xl text-sm leading-relaxed",
                  msg.role === 'user'
                    ? "bg-white/8 text-white/85 ml-auto max-w-[80%] rounded-br-sm"
                    : "bg-white/4 text-white/60 mr-auto max-w-[85%] rounded-bl-sm border border-white/[0.03]"
                )} style={{ animation: 'cardSlideUp 0.25s ease-out' }}>
                  {msg.content}
                </div>
              ))}
              {loading && <div className="bg-white/4 border border-white/[0.03] rounded-2xl rounded-bl-sm px-4 py-3 text-sm text-white/15 mr-auto max-w-[85%] animate-pulse">thinking...</div>}
            </div>
          </div>

          <div className="px-5 pb-[max(12px,env(safe-area-inset-bottom))] pt-2">
            <div className="flex items-center h-11 px-3 gap-1.5 rounded-full" style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.06)' }}>
              <input value={text} onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') send(); }}
                placeholder="message iris..." autoFocus
                className="flex-1 h-9 bg-transparent border-none outline-none text-sm text-white/70 placeholder:text-white/12 font-light" />
              <button onClick={send} className={cn("w-7 h-7 rounded-full flex items-center justify-center",
                text.trim() ? "bg-white/80 text-black" : "text-white/10")}>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ═══ SEARCH BAR — below orb ═══ */}
      {!chatOpen && !voiceActive && (
        <div className="fixed left-6 right-6 max-w-[460px] mx-auto z-10" style={{ bottom: '80px' }}>
          <div className="search-glow">
            <div className="flex items-center h-11 px-3 gap-1.5 rounded-full relative z-10"
              style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.03)', borderRadius: '9999px' }}>
              <input value={text} onChange={e => setText(e.target.value)}
                onFocus={() => setChatOpen(true)}
                placeholder="ask iris anything..."
                className="flex-1 h-9 bg-transparent border-none outline-none text-sm text-white/60 placeholder:text-white/10 font-light" />
              <button onClick={() => setVoiceActive(true)} className="w-7 h-7 rounded-full flex items-center justify-center text-white/20">
                <Mic className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ═══ NAV ═══ */}
      {!voiceActive && !chatOpen && (
        <div className="fixed bottom-4 left-0 right-0 z-5 flex justify-center gap-4 text-[10px] text-white/10 font-light">
          <span className="text-white/25">home</span><span>health</span><span>settings</span>
        </div>
      )}

      <style>{`
        @keyframes sheetUp { from { transform: translateY(100%); } to { transform: translateY(0); } }
        @keyframes cardSlideUp { from { opacity: 0; transform: translateY(16px); } to { opacity: 1; transform: translateY(0); } }
        input::placeholder { color: rgba(255,255,255,0.10) !important; }
      `}</style>
    </div>
  );
}
