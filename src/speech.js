// Text-to-speech using the browser's built-in voices (works offline on most devices).

export class Voice {
  constructor() {
    this.enabled = 'speechSynthesis' in window;
    this.voice = null;
    this.onSpeakStart = () => {};
    this.onSpeakEnd = () => {};
    this.onBoundary = () => {};
    this.muted = false;
    if (this.enabled) {
      const pick = () => { this.voice = Voice.chooseVoice(speechSynthesis.getVoices()); };
      pick();
      speechSynthesis.addEventListener?.('voiceschanged', pick);
    }
  }

  static chooseVoice(voices) {
    const en = voices.filter((v) => /^en/i.test(v.lang));
    const prefs = [/daniel/i, /arthur/i, /george/i, /oliver/i, /male/i, /fred/i, /ralph/i, /gordon/i, /aaron/i, /google uk english male/i, /en-gb/i];
    for (const re of prefs) {
      const v = en.find((x) => re.test(x.name) || re.test(x.lang));
      if (v) return v;
    }
    return en[0] ?? voices[0] ?? null;
  }

  speak(text) {
    if (!text) return Promise.resolve();
    if (!this.enabled || this.muted) {
      // Still animate the mouth for roughly the time it would take to say it.
      this.onSpeakStart(text);
      return new Promise((r) => setTimeout(() => { this.onSpeakEnd(); r(); }, Math.min(6000, 60 * text.length)));
    }
    return new Promise((resolve) => {
      const u = new SpeechSynthesisUtterance(text);
      if (this.voice) u.voice = this.voice;
      u.rate = 0.92;
      u.pitch = 0.75;
      u.onstart = () => this.onSpeakStart(text);
      u.onboundary = () => this.onBoundary();
      const end = () => { this.onSpeakEnd(); resolve(); };
      u.onend = end;
      u.onerror = end;
      speechSynthesis.speak(u);
    });
  }

  cancel() {
    if (this.enabled) speechSynthesis.cancel();
  }
}
