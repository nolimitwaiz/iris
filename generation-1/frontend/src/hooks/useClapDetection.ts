'use client';
import { useEffect, useRef } from 'react';

export function useClapDetection(onDoubleclap: () => void, enabled: boolean = true) {
  const lastClapRef = useRef(0);

  useEffect(() => {
    if (typeof window === 'undefined' || !enabled) return;

    let audioCtx: AudioContext | null = null;
    let analyser: AnalyserNode | null = null;
    let animId: number;
    let stream: MediaStream | null = null;

    const setup = async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        audioCtx = new AudioContext();
        analyser = audioCtx.createAnalyser();
        analyser.fftSize = 256;
        const source = audioCtx.createMediaStreamSource(stream);
        source.connect(analyser);

        const dataArray = new Uint8Array(analyser.frequencyBinCount);
        let cooldown = false;

        const detect = () => {
          if (!analyser) return;
          analyser.getByteFrequencyData(dataArray);

          // Find peak amplitude
          let peak = 0;
          for (let i = 0; i < dataArray.length; i++) {
            if (dataArray[i] > peak) peak = dataArray[i];
          }

          // Clap = sharp spike above 200
          if (peak > 200 && !cooldown) {
            cooldown = true;
            const now = Date.now();
            const timeSinceLastClap = now - lastClapRef.current;

            if (timeSinceLastClap < 600 && timeSinceLastClap > 100) {
              // Double clap detected
              onDoubleclap();
              lastClapRef.current = 0;
            } else {
              lastClapRef.current = now;
            }

            // Cooldown — prevent rapid retriggering
            setTimeout(() => { cooldown = false; }, 200);
          }

          animId = requestAnimationFrame(detect);
        };

        animId = requestAnimationFrame(detect);
      } catch {
        // Mic permission denied — clap detection won't work
      }
    };

    setup();

    return () => {
      cancelAnimationFrame(animId);
      if (stream) stream.getTracks().forEach(t => t.stop());
      if (audioCtx) audioCtx.close();
    };
  }, [enabled, onDoubleclap]);
}
