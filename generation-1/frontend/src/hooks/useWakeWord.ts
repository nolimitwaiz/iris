'use client';
import { useEffect, useRef, useState } from 'react';

export function useWakeWord(onWake: () => void, enabled: boolean = true) {
  const [listening, setListening] = useState(false);
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;

  useEffect(() => {
    if (typeof window === 'undefined') return;
    // iOS Safari does NOT support SpeechRecognition — disable wake word entirely
    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
    if (isIOS) return;
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition || !enabled) return;

    const recognition = new SpeechRecognition();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = 'en-US';

    recognition.onresult = (event: any) => {
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const transcript = event.results[i][0].transcript.toLowerCase().trim();
        if (
          transcript.includes('hey iris') ||
          transcript.includes('hi iris') ||
          transcript.includes('okay iris') ||
          transcript === 'iris'
        ) {
          recognition.stop();
          setListening(false);
          onWake();
          return;
        }
      }
    };

    recognition.onend = () => {
      if (enabledRef.current) {
        try { recognition.start(); } catch { /* already started */ }
      }
    };

    recognition.onerror = (event: any) => {
      if (event.error === 'no-speech' || event.error === 'aborted') return;
      setTimeout(() => {
        if (enabledRef.current) {
          try { recognition.start(); } catch { /* */ }
        }
      }, 2000);
    };

    try {
      recognition.start();
      setListening(true);
    } catch { /* */ }

    return () => {
      recognition.onend = null;
      recognition.onresult = null;
      try { recognition.stop(); } catch { /* */ }
      setListening(false);
    };
  }, [enabled, onWake]);

  return listening;
}
