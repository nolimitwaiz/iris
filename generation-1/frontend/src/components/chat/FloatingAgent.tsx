'use client';
import { useState, useEffect, useCallback, useRef } from 'react';
import { MessageBubble } from '@/components/chat/MessageBubble';
import { ThinkingIndicator } from '@/components/chat/ThinkingIndicator';
import { IrisOrbField } from '@/components/IrisOrbField';
import type { OrbPhase } from '@/components/IrisOrbField';
import { useAutoScroll } from '@/hooks/useAutoScroll';
import { useVoice } from '@/hooks/useVoice';
import { patientApi, makeVoiceClient } from '@/lib/api';
import type { ChatMessage } from '@/lib/types';
import { Send, Square, Mic, X, Maximize2, Minimize2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useWakeWord } from '@/hooks/useWakeWord';
import { useClapDetection } from '@/hooks/useClapDetection';

const STATE_TO_PHASE: Record<string, OrbPhase> = {
  IDLE: 'idle', LISTENING: 'listening', PROCESSING: 'thinking', SPEAKING: 'speaking',
};

export function FloatingAgent() {
  const [mode, setMode] = useState<'bar' | 'chat' | 'voice'>('bar');
  const [isExpanded, setIsExpanded] = useState(false);
  const [role, setRole] = useState<'patient' | 'provider'>('patient');
  const [userId, setUserId] = useState('');
  const [userName, setUserName] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);

  const scrollRef = useAutoScroll([messages, mode]);
  const isSupported = typeof window !== 'undefined' && ('webkitSpeechRecognition' in window || 'SpeechRecognition' in window);

  const apiClient = makeVoiceClient(role as 'patient' | 'provider');
  const { voiceState, partialTranscript, toggle: toggleVoice } = useVoice(apiClient, userId);

  const handleWake = useCallback(() => {
    if (mode === 'bar') enterVoiceModeRef.current?.();
  }, [mode]);
  useWakeWord(handleWake, mode === 'bar');

  const handleClap = useCallback(() => {
    if (mode === 'bar') enterVoiceModeRef.current?.();
  }, [mode]);
  useClapDetection(handleClap, mode === 'bar');

  const enterVoiceModeRef = useRef<(() => void) | null>(null);

  const fetchHistory = useCallback(() => {
    if (userId) {
      patientApi.getChatHistory(userId).then(data => {
        if (data.messages?.length) {
          setMessages(data.messages.map((m: any) => ({
            id: m.id || crypto.randomUUID(),
            role: m.role === 'model' ? 'assistant' as const : m.role as 'user' | 'assistant',
            content: m.content || '', timestamp: new Date(m.created_at),
          })));
        }
      }).catch(() => {});
    }
  }, [userId]);

  useEffect(() => {
    const currentRole = (localStorage.getItem('iris_role') as 'patient' | 'provider') || 'patient';
    setRole(currentRole);
    const id = currentRole === 'patient' ? localStorage.getItem('iris_patient_id') : localStorage.getItem('iris_provider_id');
    const name = currentRole === 'patient' ? localStorage.getItem('iris_patient_name') : localStorage.getItem('iris_provider_name');
    if (id) setUserId(id);
    if (name) setUserName(name);
  }, []);

  useEffect(() => { fetchHistory(); }, [fetchHistory]);

  // Sync name from API
  useEffect(() => {
    if (userId && role === 'patient') {
      patientApi.getPatient(userId).then((p: any) => {
        if (p?.name) {
          localStorage.setItem('iris_patient_name', p.name);
          setUserName(p.name);
        }
      }).catch(() => {});
    }
  }, [userId, role]);

  const sendMessage = useCallback(async (text?: string) => {
    const msg = text || input.trim();
    if (!msg || loading || !userId) return;
    if (mode !== 'chat') setMode('chat');

    const userMsg: ChatMessage = { id: crypto.randomUUID(), role: 'user', content: msg, timestamp: new Date() };
    setMessages(prev => [...prev, userMsg]);
    setInput('');
    setLoading(true);

    try {
      let fullText = '';
      let metadata: any = {};
      try {
        for await (const event of patientApi.streamMessage(msg, userId, role)) {
          if (event.type === 'metadata') metadata = event;
          else if (event.type === 'text' || event.type === 'replace') {
            // 'replace' means a safety check superseded text already streamed out.
            fullText = event.type === 'replace' ? event.content : fullText + event.content;
            setMessages(prev => {
              const existing = prev.find(m => m.id === 'streaming');
              if (existing) return prev.map(m => m.id === 'streaming' ? { ...m, content: fullText } : m);
              return [...prev, { id: 'streaming', role: 'assistant' as const, content: fullText, timestamp: new Date() }];
            });
          } else if (event.type === 'done') {
            setMessages(prev => prev.map(m => m.id === 'streaming' ? { ...m, id: crypto.randomUUID(), content: fullText, toolResults: metadata.toolResults, flags: metadata.flags, metricsCaptured: metadata.metricsCaptured } : m));
          } else if (event.type === 'error') throw new Error(event.message);
        }
      } catch {
        const result = await patientApi.sendMessage(msg, userId, role);
        setMessages(prev => {
          const filtered = prev.filter(m => m.id !== 'streaming');
          return [...filtered, { id: crypto.randomUUID(), role: 'assistant', content: result.response || result.text || "I'm here to help.", toolResults: result.toolResults, flags: result.flags, metricsCaptured: result.metricsCaptured, timestamp: new Date() }];
        });
      }
    } catch {
      setMessages(prev => {
        const filtered = prev.filter(m => m.id !== 'streaming');
        return [...filtered, { id: crypto.randomUUID(), role: 'assistant', content: "I'm having trouble connecting. Please try again.", timestamp: new Date() }];
      });
    }
    setLoading(false);
  }, [input, loading, userId, mode, role]);

  const enterVoiceMode = () => {
    setMode('voice');
    const greetings = userName
      ? [`Hi ${userName.split(' ')[0]}, how are you feeling today?`, `Hey ${userName.split(' ')[0]}, what's on your mind?`]
      : ['Hi there, how are you feeling today?'];
    const greeting = greetings[Math.floor(Math.random() * greetings.length)];
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      const speak = () => {
        const utter = new SpeechSynthesisUtterance(greeting);
        utter.rate = 0.95;
        utter.pitch = 1.0;
        const voices = speechSynthesis.getVoices();
        const preferred = voices.find(v =>
          v.name.includes('Samantha') || v.name.includes('Karen') ||
          v.name.includes('Google UK English Female') || v.name.includes('Microsoft Zira') ||
          (v.lang === 'en-US' && v.name.includes('Female'))
        );
        if (preferred) utter.voice = preferred;
        utter.onend = () => toggleVoice();
        speechSynthesis.speak(utter);
      };
      if (speechSynthesis.getVoices().length > 0) speak();
      else speechSynthesis.onvoiceschanged = () => speak();
    } else {
      toggleVoice();
    }
  };

  const exitVoiceMode = () => {
    setMode('bar');
    if (voiceState !== 'IDLE') toggleVoice();
    fetchHistory();
  };

  enterVoiceModeRef.current = enterVoiceMode;

  if (!userId) return null;

  const voicePhase = mode === 'voice' ? (STATE_TO_PHASE[voiceState] || 'listening') : 'idle';

  const suggestedChips = role === 'patient'
    ? ['How am I doing?', 'Log my weight', 'Find a doctor']
    : ['Who needs attention?', 'Daily digest', 'Generate report'];

  return (
    <>
      {/* ═══ SEARCH BAR (bar mode) ═══ */}
      {mode === 'bar' && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 w-[min(560px,calc(100vw-32px))]">
          <form
            onSubmit={e => { e.preventDefault(); sendMessage(); }}
            className="flex items-center gap-1.5 h-12 rounded-2xl bg-white/60 dark:bg-black/40 backdrop-blur-2xl border border-white/40 dark:border-white/10 shadow-[0_4px_24px_rgba(0,0,0,0.06)] px-3"
          >
            <IrisOrbField phase={loading ? 'thinking' : 'idle'} className="flex-shrink-0" />
            <input
              value={input}
              onChange={e => setInput(e.target.value)}
              placeholder="Ask Iris anything..."
              className="flex-1 h-full bg-transparent border-none outline-none text-sm text-foreground/80 placeholder:text-foreground/25 font-light"
              disabled={loading}
            />
            {loading ? (
              <button type="button" onClick={() => setLoading(false)}
                className="w-9 h-9 flex items-center justify-center rounded-xl bg-primary/10">
                <Square className="w-3.5 h-3.5 text-primary" />
              </button>
            ) : (
              <>
                <button type="submit" disabled={!input.trim()}
                  className="w-9 h-9 flex items-center justify-center rounded-xl transition-all disabled:opacity-20 bg-primary/10 hover:bg-primary/20">
                  <Send className="w-3.5 h-3.5 text-primary" />
                </button>
                {isSupported && (
                  <button type="button" onClick={enterVoiceMode}
                    className="w-9 h-9 flex items-center justify-center rounded-xl bg-primary/10 hover:bg-primary/20 transition-all">
                    <Mic className="w-3.5 h-3.5 text-primary" />
                  </button>
                )}
              </>
            )}
          </form>
        </div>
      )}

      {/* ═══ VOICE MODE — full screen ═══ */}
      {mode === 'voice' && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-background/90 backdrop-blur-md animate-in fade-in duration-300">
          {/* Close button */}
          <button onClick={exitVoiceMode}
            className="absolute top-6 right-6 w-10 h-10 rounded-full bg-white/10 flex items-center justify-center hover:bg-white/20 transition-colors">
            <X className="w-5 h-5 text-foreground/50" />
          </button>

          {/* Transcript */}
          {partialTranscript && (
            <div className="absolute top-1/4 left-0 right-0 text-center px-8">
              <p className="text-lg font-light text-foreground/60">&ldquo;{partialTranscript}&rdquo;</p>
            </div>
          )}

          {/* Orb */}
          <button onClick={() => toggleVoice()} className="active:scale-95 transition-transform">
            <IrisOrbField phase={voicePhase} />
          </button>

          {/* Status */}
          <p className="mt-6 text-xs font-medium uppercase tracking-[0.12em] text-muted-foreground/40">
            {voiceState === 'LISTENING' ? 'Listening...' : voiceState === 'PROCESSING' ? 'Thinking...' : voiceState === 'SPEAKING' ? 'Speaking...' : 'Tap to speak'}
          </p>
        </div>
      )}

      {/* ═══ CHAT PANEL ═══ */}
      {mode === 'chat' && (
        <div
          className={cn(
            'fixed z-50 transition-all duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] overflow-hidden flex flex-col',
            'bg-white/80 dark:bg-black/70 backdrop-blur-3xl border-l border-white/40 dark:border-white/10',
            'shadow-[-8px_0_40px_rgba(0,0,0,0.1)]',
            isExpanded
              ? 'inset-0 md:inset-4 md:rounded-3xl md:border'
              : 'top-0 right-0 bottom-0 w-full sm:w-[420px]'
          )}
        >
          {/* Header */}
          <div className="flex items-center justify-between px-4 py-3 border-b border-border/20 bg-white/30 dark:bg-black/20">
            <div className="flex items-center gap-2.5">
              <IrisOrbField phase={loading ? 'thinking' : 'idle'} />
              <div className="font-semibold text-sm">Iris</div>
            </div>
            <div className="flex items-center gap-1 text-muted-foreground">
              <button onClick={() => setIsExpanded(!isExpanded)} className="p-1.5 hover:bg-black/5 dark:hover:bg-white/10 rounded-lg transition-colors hidden sm:block">
                {isExpanded ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
              </button>
              <button onClick={() => setMode('bar')} className="p-1.5 hover:bg-black/5 dark:hover:bg-white/10 rounded-lg transition-colors">
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Messages */}
          <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-4 space-y-3">
            {messages.length === 0 && (
              <div className="flex flex-col items-center justify-center h-full text-muted-foreground space-y-5">
                <IrisOrbField phase="idle" />
                <p className="text-sm">How can I help you today?</p>
                <div className="flex flex-wrap gap-2 justify-center">
                  {suggestedChips.map(chip => (
                    <button key={chip} onClick={() => sendMessage(chip)}
                      className="px-3 py-1.5 rounded-full text-xs bg-white/50 dark:bg-white/10 border border-white/30 dark:border-white/10 hover:bg-primary/10 hover:border-primary/30 transition-all text-foreground">
                      {chip}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {messages.map(msg => <MessageBubble key={msg.id} message={msg} />)}
            {loading && !messages.find(m => m.id === 'streaming') && <ThinkingIndicator />}
          </div>

          {/* Input */}
          <div className="p-3 border-t border-border/20">
            <form onSubmit={e => { e.preventDefault(); sendMessage(); }}
              className="flex items-center gap-1 rounded-2xl bg-white/70 dark:bg-black/50 backdrop-blur-xl border border-white/40 dark:border-white/10 pr-1 shadow-[0_0_15px_rgba(232,120,58,0.06)]">
              <input value={input} onChange={e => setInput(e.target.value)}
                placeholder={role === 'provider' ? 'Ask about your patients...' : 'Ask Iris anything...'}
                className="flex-1 h-11 text-[14px] rounded-2xl px-4 border-0 bg-transparent focus:outline-none"
                disabled={loading} autoFocus />
              {loading ? (
                <button type="button" className="h-9 w-9 rounded-full flex items-center justify-center hover:bg-black/5" onClick={() => setLoading(false)}>
                  <Square className="w-3.5 h-3.5 text-primary" />
                </button>
              ) : (
                <>
                  {isSupported && (
                    <button type="button" className="h-9 w-9 rounded-full flex items-center justify-center text-muted-foreground hover:text-primary" onClick={enterVoiceMode}>
                      <Mic className="w-4 h-4" />
                    </button>
                  )}
                  <button type="submit" className="h-9 w-9 rounded-full bg-primary text-white shadow-md flex items-center justify-center disabled:opacity-30" disabled={!input.trim()}>
                    <Send className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
            </form>
          </div>
        </div>
      )}
    </>
  );
}
