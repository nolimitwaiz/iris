/**
 * Voice in and out with the Web Speech API.
 *  - Recognition asks for on-device processing (`processLocally = true`) where the browser
 *    supports it; `voice.local` says whether that is the case.
 *  - Push-to-talk: startListening()/stopListening(). Optional "Hey Iris" wake phrase runs a
 *    continuous recogniser that only reacts to the phrase.
 *  - Speech: speak(text) resolves true when finished, false when cancelled (barge-in).
 * Everything degrades to text-only: canListen / canSpeak report what works.
 */

// Minimal typings; lib.dom no longer ships SpeechRecognition.
interface SRAlternative { transcript: string; confidence: number }
interface SRResult { readonly isFinal: boolean; readonly length: number; [i: number]: SRAlternative }
interface SRResultList { readonly length: number; [i: number]: SRResult }
interface SREvent extends Event { readonly resultIndex: number; readonly results: SRResultList }
interface SRErrorEvent extends Event { readonly error: string; readonly message?: string }
interface SR extends EventTarget {
  lang: string; continuous: boolean; interimResults: boolean; maxAlternatives: number;
  processLocally?: boolean;
  start(): void; stop(): void; abort(): void;
  onresult: ((e: SREvent) => void) | null;
  onerror: ((e: SRErrorEvent) => void) | null;
  onend: (() => void) | null;
  onstart: (() => void) | null;
}
interface SRCtor {
  new (): SR;
  available?: (o: { langs: string[]; processLocally: boolean }) => Promise<string>;
  install?: (o: { langs: string[]; processLocally: boolean }) => Promise<boolean>;
}

export interface VoiceEvents {
  onInterim(text: string): void;
  onFinal(text: string): void;
  onListening(on: boolean): void;
  onLevel(level: number): void;
  onError(message: string): void;
  /** Wake phrase heard with nothing after it; the app should start listening. */
  onWake(): void;
  /** Wake phrase heard while speaking: barge in. */
  onBargeIn(): void;
}

export interface Voice {
  readonly canListen: boolean;
  readonly canSpeak: boolean;
  /** True when recognition can be asked to stay on this device. */
  readonly local: boolean;
  startListening(): void;
  stopListening(): void;
  isListening(): boolean;
  speak(text: string): Promise<boolean>;
  cancelSpeech(): void;
  isSpeaking(): boolean;
  setWake(on: boolean): boolean;
  wakeOn(): boolean;
  /** Prefer voices that run on this device (on-device mode). */
  setLocalVoicesOnly(on: boolean): void;
}

const WAKE = /\b(?:hey|hi|ok(?:ay)?)[\s,]+iris\b[\s,.!?]*(.*)$/i;

const ERR_WORDS: Record<string, string> = {
  'not-allowed': 'Microphone permission was denied. You can type instead.',
  'service-not-allowed': 'Speech recognition is not allowed here. You can type instead.',
  'audio-capture': 'No microphone was found.',
  'network': 'Speech recognition needs a connection in this browser. You can type instead.',
  'language-not-supported': 'On-device speech for this language is not installed in this browser. You can type instead.',
};

export interface VoiceOptions {
  /** Hard-disable all audio: no recognition, no synthesis, no microphone (`?mute=1`). */
  muted?: boolean;
}

export function createVoice(ev: VoiceEvents, opts: VoiceOptions = {}): Voice {
  const w = window as unknown as { SpeechRecognition?: SRCtor; webkitSpeechRecognition?: SRCtor };
  const Ctor: SRCtor | undefined = opts.muted ? undefined : (w.SpeechRecognition ?? w.webkitSpeechRecognition);
  const synth: SpeechSynthesis | undefined = !opts.muted && 'speechSynthesis' in window ? window.speechSynthesis : undefined;
  const lang = navigator.language || 'en-US';
  const local = !!Ctor && 'processLocally' in Ctor.prototype;

  let listening = false;
  let cmd: SR | null = null;
  let wake: SR | null = null;
  let wakeWanted = false;
  let wakeRestart = 0;
  let localVoicesOnly = false;
  let triedInstall = false;

  // ── recogniser factory ────────────────────────────────────────────────────
  function make(continuous: boolean): SR | null {
    if (!Ctor) return null;
    const r = new Ctor();
    r.lang = lang;
    r.continuous = continuous;
    r.interimResults = true;
    r.maxAlternatives = 1;
    if (local) r.processLocally = true;
    return r;
  }

  async function maybeInstall(): Promise<void> {
    if (triedInstall || !Ctor?.install) return;
    triedInstall = true;
    try {
      const state = Ctor.available ? await Ctor.available({ langs: [lang], processLocally: true }) : 'downloadable';
      if (state === 'downloadable') {
        ev.onError('Installing on-device speech for this language. Try the mic again in a moment.');
        await Ctor.install({ langs: [lang], processLocally: true });
      }
    } catch { /* reported by the caller already */ }
  }

  // ── mic level (only while listening) ──────────────────────────────────────
  let stream: MediaStream | null = null;
  let audio: AudioContext | null = null;
  let levelRaf = 0;
  async function startLevel() {
    if (!navigator.mediaDevices?.getUserMedia) return;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      if (!listening) { stopLevel(); return; }
      audio = new AudioContext();
      const an = audio.createAnalyser();
      an.fftSize = 512;
      audio.createMediaStreamSource(stream).connect(an);
      const buf = new Float32Array(an.fftSize);
      const loop = () => {
        an.getFloatTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
        ev.onLevel(Math.min(1, Math.sqrt(sum / buf.length) * 6));
        levelRaf = requestAnimationFrame(loop);
      };
      loop();
    } catch { /* level is decoration; recognition reports real errors */ }
  }
  function stopLevel() {
    cancelAnimationFrame(levelRaf);
    stream?.getTracks().forEach(t => t.stop());
    stream = null;
    void audio?.close().catch(() => undefined);
    audio = null;
    ev.onLevel(0);
  }

  // ── push to talk ──────────────────────────────────────────────────────────
  function startListening() {
    if (listening) return;
    if (!Ctor) { ev.onError('Speech recognition is not available in this browser. You can type instead.'); return; }
    cancelSpeech();
    pauseWake();
    const r = make(false);
    if (!r) return;
    cmd = r;
    let finalText = '';
    let errored = false;
    r.onresult = e => {
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) finalText += res[0].transcript;
        else interim += res[0].transcript;
      }
      ev.onInterim((finalText + interim).trim());
    };
    r.onerror = e => {
      if (e.error === 'no-speech' || e.error === 'aborted') return;
      errored = true;
      ev.onError(ERR_WORDS[e.error] ?? `Speech recognition stopped (${e.error}).`);
      if (e.error === 'language-not-supported') void maybeInstall();
    };
    r.onend = () => {
      if (cmd !== r) return;
      cmd = null;
      listening = false;
      stopLevel();
      ev.onListening(false);
      const text = finalText.trim();
      if (text && !errored) ev.onFinal(text);
      resumeWake();
    };
    try {
      r.start();
      listening = true;
      ev.onListening(true);
      void startLevel();
    } catch (err) {
      cmd = null;
      ev.onError(`Could not start the microphone: ${(err as Error).message}`);
      resumeWake();
    }
  }

  function stopListening() {
    if (!cmd) return;
    try { cmd.stop(); } catch { /* already stopped */ }
  }

  // ── wake phrase ───────────────────────────────────────────────────────────
  function startWake() {
    if (!wakeWanted || wake || listening || !Ctor) return;
    const r = make(true);
    if (!r) return;
    wake = r;
    r.onresult = e => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        const m = WAKE.exec(res[0].transcript);
        if (!m) continue;
        if (speaking) ev.onBargeIn();
        if (!res.isFinal) continue;
        const rest = m[1].trim();
        wake = null;
        r.onend = null;
        try { r.abort(); } catch { /* ignore */ }
        if (rest.length > 2) { ev.onFinal(rest); scheduleWake(); }
        else ev.onWake();
        return;
      }
    };
    r.onerror = e => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed' || e.error === 'language-not-supported') {
        wakeWanted = false;
        ev.onError(ERR_WORDS[e.error] ?? 'The wake phrase is unavailable.');
      }
    };
    r.onend = () => { if (wake === r) { wake = null; scheduleWake(); } };
    try { r.start(); } catch { wake = null; scheduleWake(); }
  }
  function scheduleWake() {
    clearTimeout(wakeRestart);
    if (wakeWanted) wakeRestart = window.setTimeout(startWake, 400);
  }
  function pauseWake() {
    clearTimeout(wakeRestart);
    if (wake) { const r = wake; wake = null; r.onend = null; try { r.abort(); } catch { /* ignore */ } }
  }
  function resumeWake() { scheduleWake(); }

  // ── speech out ────────────────────────────────────────────────────────────
  let speaking = false;
  let pending: ((done: boolean) => void) | null = null;
  let speakRaf = 0;
  let pulse = 0;

  function pickVoice(): SpeechSynthesisVoice | undefined {
    const voices = synth?.getVoices() ?? [];
    const base = lang.split('-')[0];
    const pool = voices.filter(v => v.lang.startsWith(base) && (!localVoicesOnly || v.localService));
    return pool.find(v => v.lang === lang && v.default) ?? pool.find(v => v.lang === lang) ?? pool[0];
  }

  function levelLoop() {
    const t0 = performance.now();
    const loop = (now: number) => {
      pulse *= 0.9;
      const syll = 0.35 + 0.25 * Math.sin((now - t0) / 95) * Math.sin((now - t0) / 233);
      ev.onLevel(Math.min(1, Math.max(0, syll) + pulse));
      speakRaf = requestAnimationFrame(loop);
    };
    speakRaf = requestAnimationFrame(loop);
  }

  function finish(done: boolean) {
    const p = pending;
    pending = null;
    speaking = false;
    cancelAnimationFrame(speakRaf);
    ev.onLevel(0);
    p?.(done);
  }

  function speak(text: string): Promise<boolean> {
    if (!synth) return Promise.resolve(false);
    if (pending) finish(false);
    return new Promise<boolean>(resolve => {
      const u = new SpeechSynthesisUtterance(text);
      const v = pickVoice();
      if (v) u.voice = v;
      u.lang = v?.lang ?? lang;
      u.rate = 1.02;
      let settled = false;
      // Some engines never fire `end`; never hang the conversation on that.
      const guard = window.setTimeout(() => settle(true), 4000 + text.length * 90);
      function settle(done: boolean) { if (settled) return; settled = true; clearTimeout(guard); if (pending === resolve) finish(done); else resolve(done); }
      u.onend = () => settle(true);
      u.onerror = e => settle(e.error !== 'interrupted' && e.error !== 'canceled' ? true : false);
      u.onboundary = () => { pulse = 0.45; };
      pending = resolve;
      speaking = true;
      levelLoop();
      synth.speak(u);
    });
  }

  function cancelSpeech() {
    if (!synth) return;
    if (speaking || synth.speaking || synth.pending) synth.cancel();
    if (pending) finish(false);
  }

  // Voices load asynchronously in Chrome; asking once starts the load.
  synth?.getVoices();

  return {
    canListen: !!Ctor,
    canSpeak: !!synth,
    local,
    startListening,
    stopListening,
    isListening: () => listening,
    speak,
    cancelSpeech,
    isSpeaking: () => speaking,
    setWake(on) {
      wakeWanted = on && !!Ctor;
      if (wakeWanted) startWake(); else pauseWake();
      return wakeWanted;
    },
    wakeOn: () => wakeWanted,
    setLocalVoicesOnly(on) { localVoicesOnly = on; },
  };
}
