'use client';
import { useEffect, useState, useRef } from 'react';
import { IrisOrbField } from './IrisOrbField';
import type { OrbPhase } from './IrisOrbField';
import { useVoice } from '@/hooks/useVoice';
import { patientApi, makeVoiceClient } from '@/lib/api';
import type { ChatMessage } from '@/lib/types';
import '@/app/voice.css';

interface Props {
  patientId: string;
  messages: ChatMessage[];
  setMessages: React.Dispatch<React.SetStateAction<ChatMessage[]>>;
  onExit: () => void;
}

const STATE_TO_PHASE: Record<string, OrbPhase> = {
  IDLE: 'idle',
  LISTENING: 'listening',
  PROCESSING: 'thinking',
  SPEAKING: 'speaking',
};

const STATE_LABELS: Record<string, string> = {
  IDLE: '',
  LISTENING: 'listening',
  PROCESSING: 'thinking',
  SPEAKING: 'speaking',
};

export default function VoiceMode({ patientId, messages, setMessages, onExit }: Props) {
  const [exiting, setExiting] = useState(false);
  const exitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const apiClient = makeVoiceClient('patient');

  const { voiceState, partialTranscript, lastResponse, toggle, startListening, isSupported } = useVoice(apiClient, patientId);

  // Add messages from voice responses
  useEffect(() => {
    if (lastResponse?.irisResponse) {
      setMessages(prev => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: 'user' as const,
          content: (lastResponse as any).userMessage || '',
          timestamp: new Date(),
        },
        {
          id: crypto.randomUUID(),
          role: 'assistant' as const,
          content: lastResponse.irisResponse!,
          timestamp: new Date(),
        },
      ]);
    }
  }, [lastResponse, setMessages]);

  // Auto-start listening on mount
  useEffect(() => {
    const timer = setTimeout(() => startListening(), 600);
    return () => clearTimeout(timer);
  }, [startListening]);

  const handleExit = () => {
    setExiting(true);
    exitTimerRef.current = setTimeout(() => onExit(), 1200);
  };

  useEffect(() => {
    return () => {
      if (exitTimerRef.current) clearTimeout(exitTimerRef.current);
    };
  }, []);

  const phase = STATE_TO_PHASE[voiceState] || 'idle';

  if (!isSupported) {
    return (
      <div className="voice-mode voice-dark" onClick={onExit}>
        <div className="voice-error">
          Voice is not supported in this browser. Try Chrome or Safari.
        </div>
      </div>
    );
  }

  return (
    <div
      className={`voice-mode voice-dark ${exiting ? 'voice-exiting' : ''}`}
      onClick={() => {
        if (voiceState === 'IDLE') toggle();
      }}
    >
      <button className="voice-close" onClick={(e) => { e.stopPropagation(); handleExit(); }}>
        &times;
      </button>

      <div className="voice-center">
        <IrisOrbField phase={phase} />
      </div>

      {partialTranscript && (
        <div className="voice-transcript">{partialTranscript}</div>
      )}

      {STATE_LABELS[voiceState] && (
        <div className="voice-state-label" style={{ color: 'rgba(255,255,255,0.35)' }}>
          {STATE_LABELS[voiceState]}
        </div>
      )}
    </div>
  );
}
