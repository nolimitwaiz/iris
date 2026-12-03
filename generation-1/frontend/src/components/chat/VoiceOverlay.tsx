'use client';

import { useEffect, useState, useRef } from 'react';
import { useVoice } from '@/hooks/useVoice';
import { patientApi, makeVoiceClient } from '@/lib/api';
import { IrisOrbField } from '@/components/IrisOrbField';
import type { OrbPhase } from '@/components/IrisOrbField';
import { Mic, X, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';

interface Props {
  patientId: string;
  onClose: () => void;
}

const STATE_TO_PHASE: Record<string, OrbPhase> = {
  IDLE: 'idle',
  LISTENING: 'listening',
  PROCESSING: 'thinking',
  SPEAKING: 'speaking',
};

const STATE_LABELS: Record<string, string> = {
  IDLE: 'Tap the mic to begin',
  LISTENING: 'Listening...',
  PROCESSING: 'Thinking...',
  SPEAKING: 'Speaking...',
};

export function VoiceOverlay({ patientId, onClose }: Props) {
  const [exiting, setExiting] = useState(false);
  const exitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const apiClient = makeVoiceClient('patient');

  const { voiceState, partialTranscript, lastResponse, toggle, startListening, isSupported } = useVoice(apiClient, patientId);

  // Auto-start listening on mount
  useEffect(() => {
    const timer = setTimeout(() => {
      if (isSupported) startListening();
    }, 600);
    return () => clearTimeout(timer);
  }, [startListening, isSupported]);

  const handleExit = () => {
    setExiting(true);
    // If voice is currently listening or speaking, toggle it off before exiting
    if (voiceState !== 'IDLE') {
      toggle();
    }
    
    exitTimerRef.current = setTimeout(() => {
      onClose();
    }, 500); // Wait for fade-out animation
  };

  useEffect(() => {
    return () => {
      if (exitTimerRef.current) clearTimeout(exitTimerRef.current);
    };
  }, []);

  const phase = STATE_TO_PHASE[voiceState] || 'idle';
  const isActive = voiceState !== 'IDLE';

  if (!isSupported) {
    return (
      <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-xl">
        <div className="bg-white/10 p-8 rounded-3xl backdrop-blur-3xl border border-white/20 text-white text-center">
          <h2 className="text-xl font-bold mb-2">Voice Not Supported</h2>
          <p className="text-muted-foreground mb-6">Your browser does not support the Web Speech API. Please try Chrome or Safari.</p>
          <Button onClick={onClose} variant="outline" className="border-white/20 text-white hover:bg-white/10">Close</Button>
        </div>
      </div>
    );
  }

  return (
    <div 
      className={cn(
        "fixed inset-0 z-[100] bg-black/90 backdrop-blur-2xl transition-opacity duration-500 flex flex-col items-center justify-center overflow-hidden",
        exiting ? "opacity-0 pointer-events-none" : "opacity-100"
      )}
    >
      {/* Background Gradient to assist the glowing aesthetic */}
      <div className="absolute inset-0 bg-gradient-to-t from-[#D4A76A]/5 via-transparent to-transparent pointer-events-none" />

      {/* Top Controls */}
      <div className="absolute top-8 right-8 z-50">
        <button 
          onClick={handleExit}
          className="w-12 h-12 rounded-full flex items-center justify-center bg-white/5 hover:bg-white/15 border border-white/10 text-white/70 hover:text-white transition-all backdrop-blur-lg"
        >
          <X className="w-6 h-6" />
        </button>
      </div>

      {/* Center: Massive Canvas Orb */}
      <div 
        className="relative w-full max-w-[600px] aspect-square flex items-center justify-center cursor-pointer transition-transform duration-700 ease-out"
        onClick={() => {
          if (voiceState === 'IDLE') toggle();
        }}
      >
        <div className={cn(
          "transition-opacity duration-1000",
          isActive ? "opacity-100" : "opacity-40 hover:opacity-100"
        )}>
           <IrisOrbField phase={phase} />
        </div>
      </div>

      {/* Bottom TextBox with Moving Orange Glow */}
      <div className="absolute bottom-12 left-0 right-0 flex flex-col items-center justify-center px-4">
        
        {/* Status Label */}
        <div className="mb-6 text-sm font-medium tracking-[0.2em] uppercase text-white/50 transition-colors">
          {STATE_LABELS[voiceState]}
        </div>

        {/* Glowing Container */}
        <div className="relative w-full max-w-2xl group cursor-pointer" onClick={() => toggle()}>
          {/* 
            The Moving Glow Element:
            We use absolute positioning to place a blurred div BEHIND the main glass textbox.
            It uses a conic-gradient that spins infinitely, producing a moving glow that wraps the box.
          */}
          <div className={cn(
            "absolute -inset-[2px] rounded-3xl opacity-50 blur-md transition-opacity duration-500",
            isActive ? "opacity-100" : "opacity-20 group-hover:opacity-60"
          )}>
            <div className="w-full h-full rounded-3xl animate-[spin_4s_linear_infinite]" 
                 style={{
                   background: "conic-gradient(from 0deg, transparent 0%, transparent 60%, rgba(212, 167, 106, 0.8) 80%, rgba(212, 167, 106, 1) 100%)",
                 }}
            />
          </div>

          <div className={cn(
            "absolute -inset-[2px] rounded-3xl opacity-50 blur-lg transition-opacity duration-500",
            isActive ? "opacity-100" : "opacity-0"
          )}>
            <div className="w-full h-full rounded-3xl animate-[spin_4s_linear_infinite]" 
                 style={{
                   background: "conic-gradient(from 180deg, transparent 0%, transparent 60%, rgba(212, 119, 107, 0.6) 80%, rgba(212, 119, 107, 1) 100%)",
                   animationDelay: "200ms"
                 }}
            />
          </div>

          {/* Core Glass TextBox */}
          <div className="relative bg-[#1A1A1A]/80 backdrop-blur-2xl border border-white/10 rounded-3xl p-6 min-h-[140px] flex items-center shadow-2xl overflow-hidden z-10">
            {/* Soft inner glow */}
            <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/20 to-transparent" />
            
            <div className="flex w-full items-center gap-6">
              {/* Mic Icon representing toggle state */}
              <div className={cn(
                "w-14 h-14 shrink-0 rounded-full flex items-center justify-center border transition-all duration-300",
                isActive ? "bg-red-500/20 border-red-500/50 text-red-400" : "bg-white/5 border-white/10 text-white/50"
              )}>
                {voiceState === 'PROCESSING' ? (
                  <Loader2 className="w-6 h-6 animate-spin text-[#D4A76A]" />
                ) : (
                  <Mic className={cn("w-6 h-6", voiceState === 'LISTENING' && "animate-pulse")} />
                )}
              </div>

              {/* Text Content */}
              <div className="flex-1 min-w-0">
                {voiceState === 'SPEAKING' && lastResponse?.irisResponse ? (
                  <p className="text-xl md:text-2xl font-light text-white leading-relaxed tracking-wide animate-in fade-in slide-in-from-bottom-2">
                    {lastResponse.irisResponse}
                  </p>
                ) : partialTranscript || (lastResponse?.userMessage && voiceState === 'PROCESSING') ? (
                  <p className="text-xl md:text-2xl font-light text-white/90 leading-relaxed italic animate-in fade-in slide-in-from-bottom-2">
                    "{partialTranscript || lastResponse?.userMessage}"
                  </p>
                ) : (
                  <p className="text-xl font-light text-white/30 hidden md:block">
                    {isActive ? "I'm listening..." : "Tap the orb or mic to speak"}
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>

      </div>
    </div>
  );
}
