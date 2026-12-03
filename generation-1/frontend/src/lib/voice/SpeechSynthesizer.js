// Voice presets — best voice per platform
const VOICE_PRESETS = {
  warm: {
    rate: 0.92,
    pitch: 1.0,
    preferences: [
      // Apple (best quality) — Enhanced versions first
      v => v.name.includes('Samantha') && v.name.includes('Enhanced'),
      v => v.name.includes('Samantha (Premium'),
      v => v.name === 'Samantha' || v.name.includes('Samantha'),
      v => v.name.includes('Karen') && v.name.includes('Enhanced'),
      v => v.name.includes('Karen') && v.lang.startsWith('en'),
      v => v.name === 'Moira',
      // Windows
      v => v.name.includes('Microsoft Zira'),
      v => v.name.includes('Microsoft Aria'),
      // Google / Chrome
      v => v.name.includes('Google UK English Female'),
      v => v.name.includes('Google US English'),
      // Android Samsung
      v => v.name.includes('Samsung') && v.lang.startsWith('en'),
      // Generic fallbacks
      v => v.lang.startsWith('en') && v.name.toLowerCase().includes('female'),
      v => v.lang.startsWith('en-US'),
      v => v.lang.startsWith('en'),
    ],
  },
  calm: {
    rate: 0.88,
    pitch: 0.95,
    preferences: [
      v => v.name.includes('Samantha'),
      v => v.name.includes('Daniel'),
      v => v.name.includes('Karen'),
      v => v.name.includes('Moira'),
      v => v.lang.startsWith('en-GB'),
      v => v.lang.startsWith('en'),
    ],
  },
  clear: {
    rate: 1.0,
    pitch: 1.0,
    preferences: [
      v => v.name.includes('Samantha'),
      v => v.name.includes('Google US English'),
      v => v.name.includes('Google UK English Female'),
      v => v.lang.startsWith('en-US'),
      v => v.lang.startsWith('en'),
    ],
  },
};

export class SpeechSynthesizer {
  constructor(preset = 'warm') {
    this.synth = window.speechSynthesis;
    this.voice = null;
    this.preset = VOICE_PRESETS[preset] || VOICE_PRESETS.warm;
    this.isSpeaking = false;
    this.interrupted = false;
    this.currentUtterance = null;
    this.onStart = null;
    this.onEnd = null;
    this.onSentenceStart = null;
    this.onSentenceEnd = null;
    this.availableVoices = [];
    this.useGoogleTTS = true; // Try Google Cloud TTS first
    this.audioContext = null;
    this.speakingAnalyser = null;
    this.speakingAnimFrame = null;
    this.onSpeakingFrequency = null; // callback for Iris's voice frequency data
  }

  isSupported() {
    return 'speechSynthesis' in window;
  }

  async init() {
    if (!this.isSupported()) return false;

    await new Promise((resolve) => {
      const voices = this.synth.getVoices();
      if (voices.length > 0) return resolve();
      this.synth.onvoiceschanged = () => resolve();
      setTimeout(resolve, 1500);
    });

    this.availableVoices = this.synth.getVoices().filter(v => v.lang.startsWith('en'));
    this.selectVoice();
    return true;
  }

  selectVoice(presetName) {
    if (presetName && VOICE_PRESETS[presetName]) {
      this.preset = VOICE_PRESETS[presetName];
    }

    const voices = this.synth.getVoices();
    for (const pref of this.preset.preferences) {
      const match = voices.find(pref);
      if (match) {
        this.voice = match;
        return;
      }
    }
    this.voice = voices.find(v => v.lang.startsWith('en')) || voices[0];
  }

  setPreset(presetName) {
    if (VOICE_PRESETS[presetName]) {
      this.preset = VOICE_PRESETS[presetName];
      this.selectVoice();
    }
  }

  getAvailableVoices() {
    return this.availableVoices.map(v => ({
      name: v.name,
      lang: v.lang,
      isSelected: v === this.voice,
    }));
  }

  setVoiceByName(name) {
    const match = this.synth.getVoices().find(v => v.name === name);
    if (match) this.voice = match;
  }

  async speakWithGoogleTTS(text) {
    try {
      const apiBase = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';
      const res = await fetch(`${apiBase}/api/tts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
      });
      if (!res.ok || res.status === 204) return false;

      const blob = await res.blob();
      if (blob.size === 0) return false;

      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audio.crossOrigin = 'anonymous';

      return new Promise((resolve) => {
        audio.onplay = () => {
          this.isSpeaking = true;
          if (this.onSentenceStart) this.onSentenceStart(text);

          // Analyze Iris's voice for orb reactivity
          try {
            // Create fresh context for each audio to avoid createMediaElementSource errors
            if (this.audioContext) { try { this.audioContext.close(); } catch {} }
            this.audioContext = new (window.AudioContext || window.webkitAudioContext)();
            const source = this.audioContext.createMediaElementSource(audio);
            this.speakingAnalyser = this.audioContext.createAnalyser();
            this.speakingAnalyser.fftSize = 256;
            source.connect(this.speakingAnalyser);
            this.speakingAnalyser.connect(this.audioContext.destination);

            const dataArray = new Uint8Array(this.speakingAnalyser.frequencyBinCount);
            const tick = () => {
              if (!this.isSpeaking || !this.speakingAnalyser) return;
              this.speakingAnalyser.getByteFrequencyData(dataArray);
              if (this.onSpeakingFrequency) {
                const freqArray = new Array(128);
                for (let i = 0; i < 128; i++) freqArray[i] = i < dataArray.length ? dataArray[i] / 255 : 0;
                this.onSpeakingFrequency(freqArray);
              }
              this.speakingAnimFrame = requestAnimationFrame(tick);
            };
            this.speakingAnimFrame = requestAnimationFrame(tick);
          } catch (e) { /* audio analysis optional */ }
        };
        audio.onended = () => {
          this.isSpeaking = false;
          if (this.speakingAnimFrame) cancelAnimationFrame(this.speakingAnimFrame);
          if (this.onSpeakingFrequency) this.onSpeakingFrequency(new Array(128).fill(0));
          URL.revokeObjectURL(url);
          if (this.onSentenceEnd) this.onSentenceEnd(text);
          resolve(true);
        };
        audio.onerror = () => {
          this.isSpeaking = false;
          if (this.speakingAnimFrame) cancelAnimationFrame(this.speakingAnimFrame);
          URL.revokeObjectURL(url);
          resolve(false);
        };
        audio.play().catch(() => {
          // Autoplay blocked (iOS) — fall back to browser TTS
          URL.revokeObjectURL(url);
          resolve(false);
        });
      });
    } catch {
      return false;
    }
  }

  // Browser TTS fallback for when Google TTS autoplay is blocked (iOS)
  speakWithBrowserTTS(text) {
    return new Promise((resolve) => {
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.voice = this.voice;
      utterance.rate = this.preset.rate;
      utterance.pitch = this.preset.pitch;
      utterance.volume = 1.0;
      utterance.onend = () => resolve(true);
      utterance.onerror = () => resolve(false);
      this.synth.speak(utterance);
    });
  }

  speakSentence(text) {
    return new Promise(async (resolve) => {
      if (this.interrupted) { resolve(); return; }

      // Try Google Cloud TTS first
      if (this.useGoogleTTS) {
        const success = await this.speakWithGoogleTTS(text);
        if (success) { resolve(); return; }
        // Google TTS failed (autoplay blocked on iOS, or no API key) — fall through to browser TTS
      }

      // Browser TTS fallback (works on iOS Safari natively)
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.voice = this.voice;
      utterance.rate = this.preset.rate;
      utterance.pitch = this.preset.pitch;
      utterance.volume = 1.0;
      this.currentUtterance = utterance;

      utterance.onstart = () => {
        this.isSpeaking = true;
        if (this.onSentenceStart) this.onSentenceStart(text);
      };

      utterance.onend = () => {
        this.isSpeaking = false;
        this.currentUtterance = null;
        if (this.onSentenceEnd) this.onSentenceEnd(text);
        resolve();
      };

      utterance.onerror = () => {
        this.isSpeaking = false;
        this.currentUtterance = null;
        resolve();
      };

      this.synth.speak(utterance);
    });
  }

  async speakResponse(sentences) {
    this.interrupted = false;
    if (this.onStart) this.onStart();

    for (const sentence of sentences) {
      if (this.interrupted) break;
      await this.speakSentence(sentence);
      if (!this.interrupted) {
        await new Promise(r => setTimeout(r, 180));
      }
    }

    if (this.onEnd) this.onEnd();
  }

  // ═══ STREAMING PLAYBACK ═══
  // Sentences can be pushed while earlier ones are still playing, so speech starts as
  // soon as the model produces its first sentence instead of after the full response.

  beginStream() {
    this.interrupted = false;
    this.streamQueue = [];
    this.streamClosed = false;
    this.pumping = false;
    this.streamDone = new Promise((resolve) => { this.resolveStream = resolve; });
    if (this.onStart) this.onStart();
  }

  enqueueSentence(sentence) {
    if (this.interrupted || !sentence) return;
    this.streamQueue.push(sentence);
    this.pump();
  }

  async pump() {
    if (this.pumping) return;
    this.pumping = true;

    while (!this.interrupted) {
      const next = this.streamQueue.shift();
      if (next === undefined) {
        if (this.streamClosed) break;
        // Ran dry but more text is still coming — a later enqueue restarts the pump.
        this.pumping = false;
        return;
      }
      await this.speakSentence(next);
      if (!this.interrupted) await new Promise(r => setTimeout(r, 180));
    }

    this.pumping = false;
    this.finishStream();
  }

  /** Signal no more sentences; resolves once everything queued has been spoken. */
  endStream() {
    this.streamClosed = true;
    if (!this.pumping) this.finishStream();
    return this.streamDone || Promise.resolve();
  }

  /** Drop anything queued and speak this instead (a safety check replaced the text). */
  replaceStream(sentences) {
    this.streamQueue = sentences.slice();
    this.synth.cancel();
    const audios = document.querySelectorAll('audio');
    audios.forEach(a => { a.pause(); a.currentTime = 0; });
    if (!this.pumping) this.pump();
  }

  finishStream() {
    if (!this.resolveStream) return;
    const resolve = this.resolveStream;
    this.resolveStream = null;
    if (this.onEnd) this.onEnd();
    resolve();
  }

  interrupt() {
    this.interrupted = true;
    this.synth.cancel();
    this.isSpeaking = false;
    this.currentUtterance = null;
    // Stop any playing audio element
    const audios = document.querySelectorAll('audio');
    audios.forEach(a => { a.pause(); a.currentTime = 0; });
    // Unblock anyone awaiting endStream()
    this.streamQueue = [];
    this.streamClosed = true;
    if (this.resolveStream) {
      const resolve = this.resolveStream;
      this.resolveStream = null;
      resolve();
    }
  }
}
