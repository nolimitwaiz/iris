export class SpeechRecognizer {
  constructor() {
    this.recognition = null;
    this.isListening = false;
    this.onTranscript = null;
    this.onPartialTranscript = null;
    this.onSilence = null;
    this.onError = null;
    this.onVolumeLevel = null; // callback for real-time audio level (0-1)
    this.onFrequencyData = null; // callback for full FFT frequency array (128 bins)
    this.silenceTimer = null;
    this.silenceThreshold = 3000; // 3 seconds of silence before auto-send
    this.lastSpeechTime = 0;
    // Audio analysis
    this.audioContext = null;
    this.analyser = null;
    this.mediaStream = null;
    this.volumeAnimFrame = null;
  }

  isSupported() {
    // iOS Safari does NOT support Web Speech API for recognition
    // It may report webkitSpeechRecognition exists but it doesn't work
    if (typeof navigator !== 'undefined') {
      const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
      if (isIOS) return false;
    }
    return 'webkitSpeechRecognition' in window || 'SpeechRecognition' in window;
  }

  init() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) return false;

    this.recognition = new SpeechRecognition();
    this.recognition.continuous = true;
    this.recognition.interimResults = true;
    this.recognition.lang = 'en-US';
    this.recognition.maxAlternatives = 1;

    this.recognition.onresult = (event) => {
      let interimTranscript = '';
      let finalTranscript = '';

      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        if (result.isFinal) {
          finalTranscript += result[0].transcript;
        } else {
          interimTranscript += result[0].transcript;
        }
      }

      this.lastSpeechTime = Date.now();

      if (interimTranscript && this.onPartialTranscript) {
        this.onPartialTranscript(interimTranscript);
      }
      if (finalTranscript && this.onTranscript) {
        this.onTranscript(finalTranscript.trim());
      }
    };

    this.recognition.onerror = (event) => {
      if (event.error === 'no-speech') return;
      if (event.error === 'aborted') return;
      console.error('Speech recognition error:', event.error);
      if (this.onError) this.onError(event.error);
    };

    this.recognition.onend = () => {
      if (this.isListening) {
        try { this.recognition.start(); } catch (e) { /* already started */ }
      }
    };

    return true;
  }

  async startAudioAnalysis() {
    try {
      this.mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      this.audioContext = new (window.AudioContext || window.webkitAudioContext)();
      const source = this.audioContext.createMediaStreamSource(this.mediaStream);
      this.analyser = this.audioContext.createAnalyser();
      this.analyser.fftSize = 256;
      this.analyser.smoothingTimeConstant = 0.8;
      source.connect(this.analyser);

      const dataArray = new Uint8Array(this.analyser.frequencyBinCount);

      const tick = () => {
        if (!this.isListening || !this.analyser) return;
        this.analyser.getByteFrequencyData(dataArray);

        // Compute RMS volume
        let sum = 0;
        for (let i = 0; i < dataArray.length; i++) sum += dataArray[i] * dataArray[i];
        const rms = Math.sqrt(sum / dataArray.length) / 255;
        const level = Math.min(1, rms * 2.5);
        if (this.onVolumeLevel) this.onVolumeLevel(level);

        // Pass full frequency data (128 bins) for FFT-driven animation
        if (this.onFrequencyData) {
          // Convert to regular array of 0-1 values
          const freqArray = new Array(128);
          const binCount = Math.min(dataArray.length, 128);
          for (let i = 0; i < 128; i++) {
            freqArray[i] = i < binCount ? dataArray[i] / 255 : 0;
          }
          this.onFrequencyData(freqArray);
        }

        this.volumeAnimFrame = requestAnimationFrame(tick);
      };
      this.volumeAnimFrame = requestAnimationFrame(tick);
    } catch (e) {
      // Audio analysis failed — voice still works, just no volume feedback
      console.warn('Audio analysis unavailable:', e);
    }
  }

  stopAudioAnalysis() {
    if (this.volumeAnimFrame) {
      cancelAnimationFrame(this.volumeAnimFrame);
      this.volumeAnimFrame = null;
    }
    if (this.audioContext) {
      this.audioContext.close().catch(() => {});
      this.audioContext = null;
    }
    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach(t => t.stop());
      this.mediaStream = null;
    }
    this.analyser = null;
    if (this.onVolumeLevel) this.onVolumeLevel(0);
    if (this.onFrequencyData) this.onFrequencyData(new Array(128).fill(0));
  }

  start() {
    if (!this.recognition && !this.init()) return;
    this.isListening = true;
    this.lastSpeechTime = Date.now();
    try { this.recognition.start(); } catch (e) { /* may already be started */ }
    this.startSilenceDetection();
    this.startAudioAnalysis();
  }

  stop() {
    this.isListening = false;
    this.clearSilenceTimer();
    this.stopAudioAnalysis();
    if (this.recognition) {
      try { this.recognition.stop(); } catch (e) { /* may already be stopped */ }
    }
  }

  startSilenceDetection() {
    this.clearSilenceTimer();
    this.silenceTimer = setInterval(() => {
      const silenceDuration = Date.now() - this.lastSpeechTime;
      if (silenceDuration > this.silenceThreshold && this.isListening) {
        if (this.onSilence) this.onSilence();
      }
    }, 200);
  }

  clearSilenceTimer() {
    if (this.silenceTimer) {
      clearInterval(this.silenceTimer);
      this.silenceTimer = null;
    }
  }
}
