import { SpeechRecognizer } from './SpeechRecognizer.js';
import { SpeechSynthesizer } from './SpeechSynthesizer.js';
import { SentenceSplitter } from './SentenceSplitter.js';

export class VoiceController {
  constructor(apiClient, onStateChange) {
    this.api = apiClient;
    this.onStateChange = onStateChange;

    this.recognizer = new SpeechRecognizer();
    this.synthesizer = new SpeechSynthesizer();
    this.splitter = new SentenceSplitter();

    this.state = 'IDLE';
    this.patientId = null;
    this.transcript = '';
    this.enabled = false;

    this.setup();
  }

  setup() {
    if (!this.recognizer.isSupported() || !this.synthesizer.isSupported()) {
      return;
    }

    this.recognizer.init();
    this.synthesizer.init();
    this.enabled = true;

    this.recognizer.onVolumeLevel = (level) => {
      this.onStateChange({ state: this.state, volumeLevel: level });
    };

    this.recognizer.onFrequencyData = (data) => {
      this.onStateChange({ state: this.state, frequencyData: data });
    };

    this.recognizer.onPartialTranscript = (partial) => {
      // Barge-in: if Iris is speaking and user starts talking, interrupt
      if (this.state === 'SPEAKING' && partial.trim().length > 3) {
        this.synthesizer.interrupt();
        this.setState('LISTENING');
      }
      this.onStateChange({
        state: 'LISTENING',
        partialTranscript: partial,
      });
    };

    this.recognizer.onTranscript = (transcript) => {
      this.transcript += (this.transcript ? ' ' : '') + transcript;
    };

    this.recognizer.onSilence = () => {
      if (this.transcript.trim()) {
        this.processTranscript();
      }
    };

    this.recognizer.onError = (error) => {
      console.error('STT error:', error);
      this.setState('IDLE');
    };

    this.synthesizer.onSpeakingFrequency = (data) => {
      this.onStateChange({ state: this.state, frequencyData: data });
    };

    this.synthesizer.onStart = () => {
      this.setState('SPEAKING');
    };

    this.synthesizer.onEnd = () => {
      // After Iris speaks, auto-return to listening so user can keep talking
      // Silence threshold is 3s so no infinite loop
      if (this.enabled && this.state === 'SPEAKING') {
        this.startListening();
      }
    };

    this.synthesizer.onSentenceStart = (sentence) => {
      this.onStateChange({
        state: 'SPEAKING',
        currentSentence: sentence,
      });
    };
  }

  async requestMicPermission() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach(track => track.stop());
      return true;
    } catch (error) {
      console.error('Mic permission denied:', error);
      return false;
    }
  }

  async toggle() {
    if (!this.enabled) return;

    switch (this.state) {
      case 'IDLE': {
        const hasPermission = await this.requestMicPermission();
        if (hasPermission) {
          this.startListening();
        } else {
          this.onStateChange({ state: 'IDLE', error: 'mic_denied' });
        }
        break;
      }
      case 'LISTENING':
        this.recognizer.stop();
        if (this.transcript.trim()) {
          this.processTranscript();
        } else {
          this.setState('IDLE');
        }
        break;
      case 'SPEAKING':
        this.interrupt();
        break;
      case 'PROCESSING':
        break;
    }
  }

  startListening() {
    this.transcript = '';
    this.recognizer.start();
    this.setState('LISTENING');
  }

  async processTranscript() {
    const message = this.transcript.trim();
    this.transcript = '';
    this.recognizer.stop();
    this.setState('PROCESSING');

    this.onStateChange({
      state: 'PROCESSING',
      userMessage: message,
    });

    try {
      if (typeof this.api.streamMessage === 'function') {
        await this.speakStreaming(message);
      } else {
        await this.speakBuffered(message);
      }
    } catch (error) {
      console.error('Voice pipeline error:', error);
      await this.synthesizer.speakResponse([
        "I'm having trouble connecting right now.",
        "If anything feels urgent, please reach out to your care team.",
      ]);
      this.setState('IDLE');
    }
  }

  /**
   * Speak the response as it is generated: each completed sentence goes to TTS while
   * the model is still writing the rest. Cuts the silence between the patient finishing
   * their sentence and Iris starting to talk.
   */
  async speakStreaming(message) {
    this.splitter.resetStream();

    let full = '';
    let metadata = null;
    let started = false;
    const start = () => { if (!started) { started = true; this.synthesizer.beginStream(); } };

    for await (const event of this.api.streamMessage(message, this.patientId)) {
      if (event.type === 'text') {
        full += event.content;
        for (const sentence of this.splitter.pushStream(event.content)) {
          start();
          this.synthesizer.enqueueSentence(sentence);
        }
        this.onStateChange({ state: this.state, irisResponse: full });
      } else if (event.type === 'replace') {
        // A safety check superseded text already spoken — stop and say the real answer.
        full = event.content;
        this.splitter.resetStream();
        start();
        this.synthesizer.replaceStream(this.splitter.split(full));
        this.onStateChange({ state: this.state, irisResponse: full });
      } else if (event.type === 'metadata') {
        metadata = event;
        if (event.patientId) this.patientId = event.patientId;
        if (event.responseText) full = event.responseText;
      } else if (event.type === 'start') {
        if (event.patientId) this.patientId = event.patientId;
      } else if (event.type === 'error') {
        throw new Error(event.message || 'stream error');
      }
    }

    for (const sentence of this.splitter.flushStream()) {
      start();
      this.synthesizer.enqueueSentence(sentence);
    }
    start();

    this.onStateChange({
      state: 'SPEAKING',
      irisResponse: full,
      status: metadata?.status,
      flags: metadata?.flags,
      metricsCaptured: metadata?.metricsCaptured,
      toolResults: metadata?.toolResults,
      patientId: this.patientId,
    });

    await this.synthesizer.endStream();
  }

  /** Non-streaming fallback for clients that only expose sendMessage. */
  async speakBuffered(message) {
    const result = await this.api.sendMessage(message, this.patientId);
    if (result.patientId) this.patientId = result.patientId;

    this.onStateChange({
      state: 'SPEAKING',
      irisResponse: result.response,
      status: result.status,
      flags: result.flags,
      metricsCaptured: result.metricsCaptured,
      streak: result.streak,
      showCareSummary: result.showCareSummary,
      patientId: result.patientId,
    });

    await this.synthesizer.speakResponse(this.splitter.split(result.response));
  }

  interrupt() {
    this.synthesizer.interrupt();
    this.startListening();
  }

  setState(newState) {
    this.state = newState;
    this.onStateChange({ state: newState });
  }

  stop() {
    this.enabled = false;
    this.state = 'IDLE';
    this.transcript = '';
    this.recognizer.stop();
    this.synthesizer.interrupt();
    this.onStateChange({ state: 'IDLE' });
  }

  destroy() {
    this.enabled = false;
    this.state = 'IDLE';
    this.transcript = '';
    this.recognizer.stop();
    this.synthesizer.interrupt();
  }
}
