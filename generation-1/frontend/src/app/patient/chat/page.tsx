'use client';
import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { MessageBubble } from '@/components/chat/MessageBubble';
import { ThinkingIndicator } from '@/components/chat/ThinkingIndicator';
import { useAutoScroll } from '@/hooks/useAutoScroll';
import { patientApi } from '@/lib/api';
import type { ChatMessage } from '@/lib/types';
import { Send, Mic, Square } from 'lucide-react';
import { cn } from '@/lib/utils';
import { IrisOrbField } from '@/components/IrisOrbField';
import { useVoice } from '@/hooks/useVoice';

export default function ChatPage() {
  const router = useRouter();
  const [role, setRole] = useState<'patient' | 'provider'>('patient');
  const [userId, setUserId] = useState('');
  const [userName, setUserName] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);

  const scrollRef = useAutoScroll([messages]);
  const isSupported = typeof window !== 'undefined' && ('webkitSpeechRecognition' in window || 'SpeechRecognition' in window);

  useEffect(() => {
    const currentRole = (localStorage.getItem('iris_role') as 'patient' | 'provider') || 'patient';
    setRole(currentRole);
    const id = currentRole === 'patient' ? localStorage.getItem('iris_patient_id') : localStorage.getItem('iris_provider_id');
    const name = currentRole === 'patient' ? localStorage.getItem('iris_patient_name') : localStorage.getItem('iris_provider_name');
    if (!id) { router.push('/'); return; }
    setUserId(id);
    setUserName(name?.split(' ')[0] || '');
  }, [router]);

  // Sync name from API
  useEffect(() => {
    if (userId) {
      patientApi.getPatient(userId).then((p: any) => {
        if (p?.name) {
          localStorage.setItem('iris_patient_name', p.name);
          setUserName(p.name.split(' ')[0]);
        }
      }).catch(() => {});
    }
  }, [userId]);

  useEffect(() => {
    if (userId) {
      patientApi.getChatHistory(userId).then(data => {
        if (data.messages?.length) {
          setMessages(data.messages.map((m: any) => ({
            id: m.id || crypto.randomUUID(),
            role: m.role === 'model' ? 'assistant' as const : m.role as 'user' | 'assistant',
            content: m.content || '',
            timestamp: new Date(m.created_at),
          })));
        }
      }).catch(() => {});
    }
  }, [userId]);

  const sendMessage = useCallback(async (text?: string) => {
    const msg = text || input.trim();
    if (!msg || loading || !userId) return;

    const userMsg: ChatMessage = { id: crypto.randomUUID(), role: 'user', content: msg, timestamp: new Date() };
    setMessages(prev => [...prev, userMsg]);
    setInput('');
    setLoading(true);

    try {
      let fullText = '';
      let metadata: any = {};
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
          setMessages(prev => prev.map(m => m.id === 'streaming' ? {
            ...m, id: crypto.randomUUID(), content: fullText,
            toolResults: metadata.toolResults, flags: metadata.flags,
          } : m));
        }
      }
    } catch {
      const result = await patientApi.sendMessage(msg, userId, role);
      setMessages(prev => {
        const filtered = prev.filter(m => m.id !== 'streaming');
        return [...filtered, {
          id: crypto.randomUUID(), role: 'assistant', content: result.response || result.text || "I'm here to help.",
          toolResults: result.toolResults, flags: result.flags, timestamp: new Date(),
        }];
      });
    }
    setLoading(false);
  }, [input, loading, userId, role]);

  const suggestedChips = role === 'patient'
    ? ['How am I doing?', 'Log my weight', 'What should I eat?', 'Find a doctor near me']
    : ['Who needs attention?', 'Daily digest', 'Prep for appointments'];

  if (!userId) return null;

  return (
    <div className="flex flex-col h-[calc(100vh-4rem)] max-w-lg mx-auto">

      {/* ═══ MESSAGES ═══ */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 pt-6 pb-4 space-y-3">
        {messages.length === 0 && (
          <div className="flex flex-col items-center justify-center h-full space-y-5">
            <IrisOrbField phase="idle" />
            <div className="text-center">
              <p className="text-sm font-medium">Hi{userName ? `, ${userName}` : ''}! How can I help?</p>
              <p className="text-xs text-muted-foreground mt-1">Ask me anything about your health</p>
            </div>
            <div className="flex flex-wrap gap-2 justify-center px-4">
              {suggestedChips.map(chip => (
                <button key={chip} onClick={() => sendMessage(chip)}
                  className="px-3.5 py-2 rounded-2xl text-xs font-medium bg-white/50 border border-white/30 hover:bg-primary/10 hover:border-primary/20 transition-all active:scale-95">
                  {chip}
                </button>
              ))}
            </div>
          </div>
        )}
        {messages.map(msg => <MessageBubble key={msg.id} message={msg} />)}
        {loading && !messages.find(m => m.id === 'streaming') && <ThinkingIndicator />}
      </div>

      {/* ═══ INPUT ═══ */}
      <div className="px-3 pb-3">
        <form onSubmit={e => { e.preventDefault(); sendMessage(); }}
          className="flex items-center gap-1.5 rounded-2xl bg-white/70 backdrop-blur-xl border border-white/40 px-3 py-1.5 shadow-sm">
          <input
            value={input}
            onChange={e => setInput(e.target.value)}
            placeholder="Ask Iris anything..."
            className="flex-1 h-10 text-sm bg-transparent border-none outline-none placeholder:text-foreground/25"
            disabled={loading}
            autoFocus
          />
          {loading ? (
            <button type="button" onClick={() => setLoading(false)}
              className="w-9 h-9 flex items-center justify-center rounded-xl bg-muted">
              <Square className="w-3.5 h-3.5 text-primary" />
            </button>
          ) : (
            <button type="submit" disabled={!input.trim()}
              className="w-9 h-9 flex items-center justify-center rounded-xl bg-primary text-white shadow-sm disabled:opacity-30 transition-all active:scale-95">
              <Send className="w-3.5 h-3.5" />
            </button>
          )}
        </form>
      </div>
    </div>
  );
}
