'use client';
import { useState, useRef, useEffect } from 'react';
import { IrisNodes, type OrbPhase } from '@/components/IrisNodes';
import { cn } from '@/lib/utils';
import { Mic, Paperclip, ArrowRight, Square, X } from 'lucide-react';

/**
 * CONCEPT 3: HYBRID CONVERSATIONAL
 *
 * - Radial nodes subtle in background (always breathing)
 * - Search bar in center with orange glow
 * - Type → search bar stays, cards stack ABOVE it (same width)
 * - Voice → nodes intensify, search bar fades, full voice mode
 * - Greeting floats above the search bar
 * - Most balanced approach — chat and voice coexist naturally
 */

export default function Concept3() {
  const [text, setText] = useState('');
  const [messages, setMessages] = useState<Array<{ role: string; content: string; id: string }>>([]);
  const [chatOpen, setChatOpen] = useState(false);
  const [voice, setVoice] = useState(false);
  const [voiceState, setVoiceState] = useState<OrbPhase>('idle');
  const [loading, setLoading] = useState(false);
  const msgRef = useRef<HTMLDivElement>(null);

  useEffect(() => { if (msgRef.current) msgRef.current.scrollTop = msgRef.current.scrollHeight; }, [messages]);

  useEffect(() => {
    if (!voice) { setVoiceState('idle'); return; }
    const seq: OrbPhase[] = ['listening', 'thinking', 'speaking', 'listening'];
    let i = 0; setVoiceState('listening');
    const id = setInterval(() => { i = (i + 1) % seq.length; setVoiceState(seq[i]); }, 3500);
    return () => clearInterval(id);
  }, [voice]);

  const send = () => {
    const msg = text.trim(); if (!msg) return;
    if (!chatOpen) setChatOpen(true);
    setMessages(prev => [...prev, { role: 'user', content: msg, id: crypto.randomUUID() }]);
    setText(''); setLoading(true);
    setTimeout(() => {
      setMessages(prev => [...prev, { role: 'assistant', content: `Demo: "${msg}"`, id: crypto.randomUUID() }]);
      setLoading(false);
    }, 1500);
  };

  return (
    <div className="w-screen h-dvh bg-background relative overflow-hidden">

      {/* ═══ AMBIENT NODE ANIMATION (always present, subtle) ═══ */}
      <div className={cn("fixed inset-0 z-0 transition-opacity duration-700",
        voice ? "opacity-100" : chatOpen ? "opacity-5" : "opacity-10"
      )}>
        <IrisNodes phase={voice ? voiceState : 'idle'} volumeLevel={voice ? 0.55 : 0.15} />
      </div>

      {/* ═══ VOICE CONTROLS ═══ */}
      {voice && (
        <>
          <div onClick={() => setVoice(false)} className="fixed inset-0 z-30 cursor-pointer" />
          <button onClick={() => setVoice(false)} className="fixed top-5 right-5 z-40 w-9 h-9 rounded-full bg-white/10 backdrop-blur-sm flex items-center justify-center">
            <X className="w-4 h-4 text-muted-foreground" />
          </button>
          <div className="fixed bottom-[20%] left-0 right-0 text-center z-40 pointer-events-none">
            <p className="text-xs font-light uppercase tracking-[0.1em] text-muted-foreground/30">{voiceState}</p>
          </div>
        </>
      )}

      {/* ═══ GREETING (above search bar, fades on chat) ═══ */}
      {!voice && (
        <div className={cn("fixed left-6 right-6 max-w-[520px] mx-auto z-20 text-center transition-all duration-300",
          chatOpen ? "opacity-0 pointer-events-none" : "opacity-100"
        )} style={{ top: 'calc(50% - 80px)' }}>
          <p className="text-xs text-muted-foreground/40 mb-1">Good evening</p>
          <h1 className="text-lg font-semibold text-foreground/80">Concept 3: Hybrid</h1>
        </div>
      )}

      {/* ═══ CHAT CARDS — stack above search bar ═══ */}
      {chatOpen && !voice && (
        <div className="fixed left-6 right-6 max-w-[520px] mx-auto z-20"
          style={{ top: '60px', bottom: 'calc(50% + 36px)' }}>
          {/* Header */}
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-medium text-muted-foreground/50">Iris</span>
            <button onClick={() => setChatOpen(false)} className="text-xs text-muted-foreground/30 hover:text-muted-foreground">close</button>
          </div>

          {/* Cards */}
          <div ref={msgRef} className="overflow-y-auto h-full space-y-2 pb-2">
            {messages.map(msg => (
              <div key={msg.id} className={cn(
                "p-3.5 rounded-2xl text-sm leading-relaxed",
                "animate-in slide-in-from-bottom-2 duration-300",
                msg.role === 'user'
                  ? "bg-primary text-white ml-auto max-w-[80%] rounded-br-sm shadow-sm"
                  : "bg-card border border-border/40 shadow-[0_2px_8px_rgba(0,0,0,0.04)] mr-auto max-w-[85%] rounded-bl-sm"
              )}>
                {msg.content}
              </div>
            ))}
            {loading && (
              <div className="bg-card border border-border/40 shadow-sm rounded-2xl rounded-bl-sm p-3.5 text-sm text-muted-foreground/30 mr-auto max-w-[85%] animate-pulse">
                thinking...
              </div>
            )}
          </div>
        </div>
      )}

      {/* ═══ SEARCH BAR — centered, same position always ═══ */}
      {!voice && (
        <div className="fixed left-6 right-6 max-w-[520px] mx-auto z-30" style={{ top: 'calc(50% - 24px)' }}>
          <div className="search-glow">
            <div className="flex items-center h-12 px-3 gap-1.5 rounded-full glass-pill relative z-10">
              <button className="w-8 h-8 rounded-full flex items-center justify-center text-muted-foreground/30 shrink-0">
                <Paperclip className="w-3.5 h-3.5" />
              </button>
              <input value={text} onChange={e => setText(e.target.value)}
                onFocus={() => { if (!chatOpen && messages.length === 0) setChatOpen(true); }}
                onKeyDown={e => { if (e.key === 'Enter') send(); }}
                placeholder="Ask Iris anything..."
                className="flex-1 h-10 bg-transparent border-none outline-none text-sm placeholder:text-muted-foreground/25" />
              <button onClick={() => setVoice(true)} className="w-8 h-8 rounded-full flex items-center justify-center text-muted-foreground/30 shrink-0">
                <Mic className="w-3.5 h-3.5" />
              </button>
              <button onClick={send} className={cn("w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition-all",
                loading ? "bg-primary text-white" : text.trim() ? "bg-foreground text-background" : "text-muted-foreground/15")}>
                {loading ? <Square className="w-3 h-3 fill-current" /> : <ArrowRight className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ═══ NAV DOTS ═══ */}
      {!voice && !chatOpen && (
        <div className="fixed bottom-8 left-0 right-0 z-20 flex justify-center gap-3">
          <div className="w-1.5 h-1.5 rounded-full bg-primary" />
          <div className="w-1.5 h-1.5 rounded-full bg-muted-foreground/20" />
          <div className="w-1.5 h-1.5 rounded-full bg-muted-foreground/20" />
        </div>
      )}
    </div>
  );
}
