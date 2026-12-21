// Master Elias's voice. Two engines:
//  - "natural": Kokoro neural TTS running on the device (best quality, one-time ~90 MB download)
//  - "system": the browser's built-in voices, choosing the most natural one available
// The mouth follows the real loudness of the audio when the natural voice is used.

export const NATURAL_VOICES = [
  { id: 'bm_george', label: 'George (British, warm)' },
  { id: 'bm_fable', label: 'Fable (British, storyteller)' },
  { id: 'am_michael', label: 'Michael (American, calm)' },
  { id: 'am_fenrir', label: 'Fenrir (American, deep)' },
  { id: 'bm_lewis', label: 'Lewis (British, low)' },
];

export class Voice {
  constructor() {
    this.systemAvailable = 'speechSynthesis' in window;
    this.systemVoice = null;
    this.engine = 'natural';
    this.naturalVoice = 'bm_george';
    this.naturalState = 'idle'; // idle | loading | ready | failed
    this.onSpeakStart = () => {};
    this.onSpeakEnd = () => {};
    this.onBoundary = () => {};
    this.onStatus = () => {};
    this.muted = false;
    this.level = 0;            // current loudness 0..1 for lip sync (natural voice)
    this.hasLevel = false;
    this.pending = new Map();
    this.nextId = 1;
    if (this.systemAvailable) {
      const pick = () => { this.systemVoice = Voice.chooseSystemVoice(speechSynthesis.getVoices()); };
      pick();
      speechSynthesis.addEventListener?.('voiceschanged', pick);
    }
  }

  /** Prefer high-quality voices: Premium/Enhanced (macOS, iOS), Natural/Online (Edge), Google network voices. */
  static chooseSystemVoice(voices) {
    const en = voices.filter((v) => /^en/i.test(v.lang));
    const score = (v) => {
      let s = 0;
      if (/premium/i.test(v.name)) s += 50;
      if (/enhanced/i.test(v.name)) s += 40;
      if (/natural|neural|online/i.test(v.name)) s += 45;
      if (/google uk english male/i.test(v.name)) s += 30;
      if (/google/i.test(v.name)) s += 15;
      if (/daniel|arthur|oliver|george|ryan|thomas|guy|christopher|william/i.test(v.name)) s += 12;
      if (/en-gb/i.test(v.lang)) s += 5;
      if (/compact|eloquence|albert|bad news|bahh|bells|boing|bubbles|cellos|wobble|zarvox|trinoids|whisper|jester|organ|superstar|ralph|fred|junior|kathy|grandma|grandpa|rocko|shelley|flo|reed|sandy/i.test(v.name)) s -= 60;
      return s;
    };
    return [...en].sort((a, b) => score(b) - score(a))[0] ?? voices[0] ?? null;
  }

  /** Call from a click so audio is allowed to play. */
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        this.ctx = new AC();
        this.analyser = this.ctx.createAnalyser();
        this.analyser.fftSize = 512;
        this.analyser.connect(this.ctx.destination);
        this.levelBuf = new Float32Array(this.analyser.fftSize);
      }
    }
    this.ctx?.resume?.();
  }

  setEngine(engine, naturalVoice) {
    this.engine = engine;
    if (naturalVoice) this.naturalVoice = naturalVoice;
    if (engine === 'natural') this.loadNatural();
  }

  loadNatural() {
    if (this.naturalState === 'loading' || this.naturalState === 'ready') return this.naturalReady;
    this.naturalState = 'loading';
    this.naturalReady = new Promise((resolve) => {
      try {
        this.worker = new Worker(new URL('./tts-worker.js', import.meta.url), { type: 'module' });
      } catch (err) {
        this.naturalState = 'failed';
        this.onStatus({ state: 'failed', message: String(err) });
        resolve(false);
        return;
      }
      this.worker.onmessage = (e) => {
        const m = e.data;
        if (m.type === 'progress') this.onStatus({ state: 'loading', loaded: m.loaded, total: m.total });
        else if (m.type === 'ready') { this.naturalState = 'ready'; this.onStatus({ state: 'ready' }); resolve(true); }
        else if (m.type === 'audio') this.pending.get(m.id)?.resolve(m);
        else if (m.type === 'error') {
          if (m.id) this.pending.get(m.id)?.reject(new Error(m.message));
          else { this.naturalState = 'failed'; this.onStatus({ state: 'failed', message: m.message }); resolve(false); }
        }
      };
      this.worker.onerror = (e) => {
        this.naturalState = 'failed';
        this.onStatus({ state: 'failed', message: e.message || 'could not start the voice model' });
        resolve(false);
      };
      this.worker.postMessage({ type: 'load' });
    });
    return this.naturalReady;
  }

  synth(text) {
    if (this.naturalState !== 'ready') return Promise.reject(new Error('natural voice not ready'));
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.worker.postMessage({ type: 'speak', id, text, voice: this.naturalVoice });
    }).finally(() => this.pending.delete(id));
  }

  static sentences(text) {
    return text.match(/[^.!?]+[.!?]*\s*/g)?.map((s) => s.trim()).filter(Boolean) ?? [text];
  }

  speak(text) {
    if (!text) return Promise.resolve();
    if (this.muted) return this.fakeSpeak(text);
    if (this.engine === 'natural' && this.naturalState === 'ready' && this.ctx) return this.speakNatural(text);
    if (this.systemAvailable) return this.speakSystem(text);
    return this.fakeSpeak(text);
  }

  async speakNatural(text) {
    // Generate sentence by sentence, synthesising the next while the current one plays.
    const parts = Voice.sentences(text);
    let next = this.synth(parts[0]);
    this.onSpeakStart(text);
    try {
      for (let i = 0; i < parts.length; i++) {
        const audio = await next;
        if (i + 1 < parts.length) next = this.synth(parts[i + 1]);
        await this.play(audio.samples, audio.rate);
      }
    } catch (err) {
      console.warn('Natural voice failed, using the system voice', err);
      this.onSpeakEnd();
      return this.speakSystem(text);
    }
    this.onSpeakEnd();
  }

  play(samples, rate) {
    return new Promise((resolve) => {
      const buf = this.ctx.createBuffer(1, samples.length, rate);
      buf.copyToChannel(samples, 0);
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.connect(this.analyser);
      this.current = src;
      this.hasLevel = true;
      const tick = () => {
        if (this.current !== src) return;
        this.analyser.getFloatTimeDomainData(this.levelBuf);
        let sum = 0;
        for (const v of this.levelBuf) sum += v * v;
        this.level = Math.min(1, Math.sqrt(sum / this.levelBuf.length) * 6);
        requestAnimationFrame(tick);
      };
      src.onended = () => { if (this.current === src) { this.current = null; this.level = 0; this.hasLevel = false; } resolve(); };
      src.start();
      tick();
    });
  }

  speakSystem(text) {
    return new Promise((resolve) => {
      const u = new SpeechSynthesisUtterance(text);
      if (this.systemVoice) { u.voice = this.systemVoice; u.lang = this.systemVoice.lang; }
      u.rate = 0.95;
      u.pitch = 1;     // lowering the pitch makes most voices sound robotic
      u.onstart = () => this.onSpeakStart(text);
      u.onboundary = () => this.onBoundary();
      const end = () => { this.onSpeakEnd(); resolve(); };
      u.onend = end;
      u.onerror = end;
      speechSynthesis.speak(u);
    });
  }

  fakeSpeak(text) {
    // Still animate the mouth for roughly the time it would take to say it.
    this.onSpeakStart(text);
    return new Promise((r) => setTimeout(() => { this.onSpeakEnd(); r(); }, Math.min(6000, 60 * text.length)));
  }

  cancel() {
    if (this.systemAvailable) speechSynthesis.cancel();
    try { this.current?.stop(); } catch { /* already stopped */ }
  }
}
