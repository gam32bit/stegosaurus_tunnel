// Sounds. Same approach as vroom: the AudioContext is created inside a tap
// (phones only allow sound to start from a touch), recorded clips are fetched
// once after that, and every sound has a synthesized stand-in that plays
// until — or instead of — the recording.
//
// CLIP GROUPS: list recorded files (public/sounds/<name>.mp3) under the moment
// they belong to. When a group has clips, one is picked at random (never the
// same one twice in a row) instead of the stand-in. Joseph's recordings
// (cheers, "go go go", roars, "you did it") get listed here as they arrive.
export const CLIP_GROUPS = {
  cheer: [],     // after each gate or wall
  boost: [],     // driving onto the rainbow pad
  roar: [],      // the creature
  finish: [],    // out of the tail
};
export const CLIP_GAIN = 0.9;

export class Sfx {
  constructor() {
    this.ctx = null;
    this.clips = new Map();
    this.last = {};
    this.loading = false;
    this.busyUntil = 0; // a voice clip is playing until then — never stack voices
  }

  // call from inside a tap handler
  unlock() { return this._ensure(); }

  _ensure() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!this.ctx) this.ctx = new Ctx();
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    this._load();
    return this.ctx;
  }

  _load() {
    if (this.loading || !this.ctx) return;
    this.loading = true;
    for (const name of Object.values(CLIP_GROUPS).flat())
      fetch(`sounds/${name}.mp3`)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject()))
        .then((b) => this.ctx.decodeAudioData(b))
        .then((buf) => this.clips.set(name, buf))
        .catch(() => {}); // a missing clip just means the stand-in plays
  }

  // plays a random recorded clip from the group; false if none is ready
  _group(group) {
    const ready = CLIP_GROUPS[group].filter((n) => this.clips.has(n));
    if (!ready.length) return false;
    if (this.ctx.currentTime < this.busyUntil) return true; // someone's already talking
    let pick = ready[(Math.random() * ready.length) | 0];
    if (ready.length > 1 && pick === this.last[group]) pick = ready[(ready.indexOf(pick) + 1) % ready.length];
    this.last[group] = pick;
    const buf = this.clips.get(pick);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const g = this.ctx.createGain();
    g.gain.value = CLIP_GAIN;
    src.connect(g);
    g.connect(this.ctx.destination);
    src.start();
    this.busyUntil = this.ctx.currentTime + buf.duration + 0.3;
    return true;
  }

  // ---- little synth helpers ----
  _tone(type, f0, f1, t, dur, amp, dest = this.ctx.destination) {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.8);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(amp, t + Math.min(0.02, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(dest);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  _noise(t, dur, amp, type, freq, q = 1, f1 = null) {
    const buf = this.ctx.createBuffer(1, Math.max(1, (this.ctx.sampleRate * dur) | 0), this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    f.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(amp, t + Math.min(0.03, dur * 0.3));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f);
    f.connect(g);
    g.connect(this.ctx.destination);
    src.start(t);
  }

  // every tap: a soft little "vrm" that revs higher with speed
  vroom(frac = 0) {
    if (!this._ensure()) return;
    const t = this.ctx.currentTime;
    const f0 = 90 * (1 + 0.8 * frac);
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.value = 700 + 900 * frac;
    filt.connect(this.ctx.destination);
    const o = this.ctx.createOscillator();
    o.type = 'square';
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f0 * 2.2, t + 0.05);
    o.frequency.exponentialRampToValueAtTime(f0, t + 0.16);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.12, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    o.connect(g);
    g.connect(filt);
    o.start(t);
    o.stop(t + 0.2);
  }

  // gate: four rising bell notes (vroom's arrival chime)
  chime() {
    if (!this._ensure()) return;
    const t0 = this.ctx.currentTime;
    [523, 659, 784, 1047].forEach((f, i) => {
      this._tone('triangle', f, f, t0 + i * 0.09, 0.55, 0.13);
      this._tone('sine', f * 2, f * 2, t0 + i * 0.09, 0.4, 0.04);
    });
  }

  // wall: a clattering cascade of plastic tiles snapping and skittering
  clatter() {
    if (!this._ensure()) return;
    const t0 = this.ctx.currentTime;
    this._noise(t0, 0.18, 0.5, 'bandpass', 900, 0.8); // the big hit
    for (let i = 0; i < 14; i++) {
      const t = t0 + 0.03 + Math.pow(i / 14, 1.4) * 0.75 + Math.random() * 0.03;
      const amp = 0.32 * (1 - i / 16);
      this._noise(t, 0.05, amp, 'bandpass', 2200 + Math.random() * 2600, 2.5);
      this._tone('triangle', 1800 + Math.random() * 1600, 1500, t, 0.06, amp * 0.25);
    }
  }

  // stand-in for a cheer clip: a bright "ta-daa!"
  cheer() {
    if (!this._ensure()) return;
    if (this._group('cheer')) return;
    const t = this.ctx.currentTime + 0.12;
    for (const [f, dt, dur] of [[587, 0, 0.14], [880, 0.15, 0.5]]) {
      this._tone('sawtooth', f, f, t + dt, dur, 0.05);
      this._tone('square', f * 1.005, f * 1.005, t + dt, dur, 0.025);
    }
  }

  // the pad appearing: a sparkly upward run
  reveal() {
    if (!this._ensure()) return;
    const t0 = this.ctx.currentTime;
    [784, 988, 1175, 1568, 1976, 2349].forEach((f, i) => this._tone('sine', f, f, t0 + i * 0.05, 0.35, 0.09));
  }

  // boost: a rushing whoosh with a rising whistle, then the "go go go" clip
  whoosh() {
    if (!this._ensure()) return;
    const t = this.ctx.currentTime;
    this._noise(t, 1.4, 0.35, 'bandpass', 400, 1.2, 3200);
    this._tone('triangle', 420, 1500, t, 0.6, 0.16);
    this._tone('triangle', 630, 2250, t, 0.6, 0.06);
    this._group('boost');
  }

  // stand-in roar: a low growl that swells and rumbles
  roar(happy = false) {
    if (!this._ensure()) return;
    if (this._group('roar')) return;
    const t = this.ctx.currentTime;
    const dur = happy ? 1.1 : 1.6;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(500, t);
    filt.frequency.linearRampToValueAtTime(1300, t + dur * 0.4);
    filt.frequency.linearRampToValueAtTime(400, t + dur);
    filt.connect(this.ctx.destination);
    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 24;
    const lfoG = this.ctx.createGain();
    lfoG.gain.value = 18;
    lfo.connect(lfoG);
    for (const [f, a] of [[happy ? 140 : 95, 0.22], [happy ? 212 : 143, 0.12]]) {
      const o = this.ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(f, t);
      o.frequency.linearRampToValueAtTime(f * (happy ? 1.4 : 1.15), t + dur * 0.35);
      o.frequency.linearRampToValueAtTime(f * 0.8, t + dur);
      lfoG.connect(o.frequency);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(a, t + 0.15);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g);
      g.connect(filt);
      o.start(t);
      o.stop(t + dur + 0.05);
    }
    lfo.start(t);
    lfo.stop(t + dur + 0.05);
    this._noise(t, dur, 0.12, 'lowpass', 700);
  }

  // out the tail: a little fanfare, then the "you did it!" clip
  fanfare() {
    if (!this._ensure()) return;
    const t0 = this.ctx.currentTime;
    [[523, 0, 0.16], [659, 0.16, 0.16], [784, 0.32, 0.16], [1047, 0.5, 0.7]].forEach(([f, dt, dur]) => {
      this._tone('triangle', f, f, t0 + dt, dur + 0.2, 0.14);
      this._tone('sawtooth', f / 2, f / 2, t0 + dt, dur + 0.1, 0.03);
    });
    setTimeout(() => this._group('finish'), 900);
  }
}
