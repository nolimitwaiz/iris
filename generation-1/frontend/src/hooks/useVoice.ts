'use client';
import { useState, useEffect, useRef, useCallback } from 'react';
import { VoiceController } from '@/lib/voice/VoiceController';

interface VoiceUpdate {
  state: string;
  partialTranscript?: string;
  irisResponse?: string;
  userMessage?: string;
}

export function useVoice(apiClient: any, patientId: string | null) {
  const [voiceState, setVoiceState] = useState('IDLE');
  const [partialTranscript, setPartialTranscript] = useState('');
  const [lastResponse, setLastResponse] = useState<VoiceUpdate | null>(null);
  const [volumeLevel, setVolumeLevel] = useState(0);
  const [frequencyData, setFrequencyData] = useState<number[]>(new Array(128).fill(0));
  const controllerRef = useRef<any>(null);

  useEffect(() => {
    const controller = new VoiceController(apiClient, (update: VoiceUpdate) => {
      setVoiceState(update.state);
      if (update.partialTranscript !== undefined) setPartialTranscript(update.partialTranscript);
      if (update.state === 'IDLE' || update.state === 'PROCESSING') setPartialTranscript('');
      if (update.irisResponse) setLastResponse(update);
      if ((update as any).volumeLevel !== undefined) setVolumeLevel((update as any).volumeLevel);
      if ((update as any).frequencyData) setFrequencyData((update as any).frequencyData);
    });
    controller.patientId = patientId;
    controllerRef.current = controller;

    return () => controller.destroy();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (controllerRef.current) controllerRef.current.patientId = patientId;
  }, [patientId]);

  const toggle = useCallback(() => controllerRef.current?.toggle(), []);
  const stop = useCallback(() => controllerRef.current?.stop(), []);
  const startListening = useCallback(() => controllerRef.current?.startListening(), []);
  const isSupported = typeof window !== 'undefined' && (() => {
    // iOS does NOT support Web Speech API for recognition
    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
    if (isIOS) return false;
    return 'webkitSpeechRecognition' in window || 'SpeechRecognition' in window;
  })();

  return { voiceState, partialTranscript, lastResponse, volumeLevel, frequencyData, toggle, stop, startListening, isSupported };
}
