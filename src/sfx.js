// Sounds. Same approach as vroom: the AudioContext is created inside a tap
// (phones only allow sound to start from a touch), recorded clips are fetched
// once after that, and every sound has a synthesized stand-in that plays
// until — or instead of — the recording.
//
// CLIP GROUPS: recorded files (public/sounds/<name>.mp3) by the moment they
// belong to. When a group has clips, one is picked at random (never the same
// one twice in a row) instead of the stand-in. Nobody edits these lists by
// hand: `npm run sounds` turns the voice memos in recordings/<group>/ into
// leveled mp3s and writes public/sounds/clips.json, which is read at the
// first tap and added here. (A name listed here directly also works.)
export const CLIP_GROUPS = {
  cheer: [],     // after each wall
  boost: [],     // driving onto the rainbow pad
  roar: [],      // the creature: the intro's roar, and the happy one at the finish
  finish: [],    // out of the tail ("you did it!")
  // the farm: each as he drives past it and in the intro. The rooster is the barn's
  // "roar". The horse is the barn's, and the four he races, each at a pitch of its own;
  // the race track's "roar" is the statue's: the big horse made of tiles
  cow: [], pig: [], horse: [], hen: [], farmer: [], rooster: [], statue: [],
  // the dog's lines, when he's picked and at the finish (the other drivers' are below)
  'dog-start': [], 'dog-end': [],
  // what each driver shouts when he bumps into them, and off they go
  'guy-bump': [], 'baby-bump': [], 'boy-bump': [], 'dog-bump': [],
};
export const CLIP_GAIN = 0.9;

// More recordings, always there (each has a stand-in, or is simply left out,
// if its file is missing):
//   crash         from vroom, for bursting through a wall on the ride
//   boom          for the wall that breaks to show the level he picked (made by
//                 `npm run sounds` from references/; the crash plays if it's missing)
//   train-song    the red toy train's own song, and
//   yellow-song   the yellow one's: two toots, then its tune. Both are cut into
//                 endless loops by scripts/song.py. Each starts playing at 0
//                 (or `from`) and then goes round between loopStart and loopEnd
//                 (seconds), exactly one round of the tune apart.
//   <driver>-start, <driver>-end   what each driver says when he's picked, and
//                 at the finish (made by `npm run sounds` from references/). The
//                 dog's are clip groups, above; until he has some, he barks
const CRASH = 'crash', BOOM = 'boom';
export const SONGS = {
  train: { name: 'train-song', from: 0.2, loopStart: 0.2, loopEnd: 0.2 + 19.017143 },
  yellow: { name: 'yellow-song', from: 0, loopStart: 0.79, loopEnd: 0.79 + 16 * 0.37125, toots: 0.72 },
};
const DRIVERS = ['guy', 'baby', 'boy'];

export class Sfx {
  constructor(opts = {}) {
    this.tapLength = opts.tapLength ?? 1.0; // seconds a tap's rev / chuff lasts (config.js: sound)
    this.songVolume = opts.songVolume ?? 0.4;
    this.crashVolume = opts.crashVolume ?? 0.9;
    this.bumpVolume = opts.bumpVolume ?? 0.6;
    this.songWanted = null; // the train that's racing, if its song should be playing
    this.song = null;        // { src, g } while it plays
    this.ctx = null;
    this.clips = new Map();
    this.last = {};
    this.loading = false;
    this.busyUntil = 0; // a voice clip is playing until then — never stack voices
    this.roarNow = null; // the roar that's sounding right now (a skip cuts it off)
    this.sayWanted = null; // a driver's line asked for before its recording had loaded
    this.live = new Set(); // recorded clips playing or queued to play (a fresh ride silences them)
    this.calls = new Map(); // the animals calling right now: which → { g, until }
    this.animalsWait = 0;   // …and they're all quiet until then (s): a driver is talking
    this.eng = null;    // the car's engine voice, made once
    this.engAt = 0;
    this.lastChuff = 0;
    // switching apps mid-ride: silence everything, pick up again on return
    if (typeof document !== 'undefined')
      document.addEventListener('visibilitychange', () => {
        if (!this.ctx) return;
        if (document.hidden) this.ctx.suspend().catch(() => {});
        else this.ctx.resume().catch(() => {});
      });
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
    const fetchClip = (name) =>
      fetch(`sounds/${name}.mp3`)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject()))
        .then((b) => this.ctx.decodeAudioData(b))
        .then((buf) => this.clips.set(name, buf))
        .catch(() => {}); // a missing clip just means the stand-in plays
    fetchClip(CRASH);
    fetchClip(BOOM);
    for (const [toy, song] of Object.entries(SONGS)) // (it may have been asked for before it arrived)
      fetchClip(song.name).then(() => { if (this.songWanted === toy) this.songOn(toy); });
    // a driver's line that was asked for just before its recording arrived is said now
    const late = (line) => { const w = this.sayWanted; if (w && line === `${w.who}-${w.moment}` && this.ctx.currentTime - w.at < 1.5) this.say(w.who, w.moment); };
    for (const who of DRIVERS) for (const moment of ['start', 'end']) fetchClip(`${who}-${moment}`).then(() => late(`${who}-${moment}`));
    // the list `npm run sounds` wrote (none yet = stand-ins only)
    fetch('sounds/clips.json')
      .then((r) => (r.ok ? r.json() : {}))
      .catch(() => ({}))
      .then((list) => {
        for (const [group, names] of Object.entries(list ?? {}))
          if (CLIP_GROUPS[group] && Array.isArray(names))
            for (const n of names) if (!CLIP_GROUPS[group].includes(n)) CLIP_GROUPS[group].push(n);
        for (const [group, names] of Object.entries(CLIP_GROUPS)) for (const name of names) fetchClip(name).then(() => late(group));
      });
  }

  // a recording from the group, at random but never the same one twice running
  // (null = none is ready)
  _pick(group) {
    const ready = (CLIP_GROUPS[group] ?? []).filter((n) => this.clips.has(n));
    if (!ready.length) return null;
    let pick = ready[(Math.random() * ready.length) | 0];
    if (ready.length > 1 && pick === this.last[group]) pick = ready[(ready.indexOf(pick) + 1) % ready.length];
    this.last[group] = pick;
    return this.clips.get(pick);
  }

  // plays a random recorded clip from the group; false if none is ready.
  // If someone's already talking it stays quiet — or, with wait, it queues up
  // to speak right after them (the finish's "you did it!" after the roar).
  _group(group, wait = false) {
    if (!CLIP_GROUPS[group].some((n) => this.clips.has(n))) return false;
    if (this.ctx.currentTime < this.busyUntil && !wait) return true; // someone's already talking
    this._speak(this._pick(group), group);
    return true;
  }

  // one recorded voice: now, or as soon as whoever is talking has finished
  _speak(buf, group) {
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const g = this.ctx.createGain();
    g.gain.value = CLIP_GAIN;
    src.connect(g);
    g.connect(this.ctx.destination);
    const at = Math.max(now, this.busyUntil - 0.15); // (the gap after a clip is 0.3 s; a queued one only needs half)
    src.start(at);
    this.busyUntil = at + buf.duration + 0.3;
    this.lastClip = { src, g, group, until: this.busyUntil };
    this.live.add(this.lastClip);
    const clip = this.lastClip;
    src.onended = () => this.live.delete(clip);
  }

  // a driver's own line: 'start' when he's picked (it cuts off whoever was
  // picked a moment before), 'end' at the finish (it waits for the roar).
  // Returns how long it lasts (s), or 0 if there's no recording.
  say(who, moment) {
    if (!this._ensure()) return 0;
    const line = `${who}-${moment}`, buf = this._pick(line) ?? this.clips.get(line);
    this.sayWanted = null;
    if (moment === 'start') this.quiet();
    if (!buf && CLIP_GROUPS[line]?.length === 0) { // the dog, before he has any recordings: he barks
      this._hushAnimals();
      const g = this.ctx.createGain(), at = Math.max(this.ctx.currentTime, this.busyUntil - 0.15);
      g.connect(this.ctx.destination);
      const dur = this._standIn(line, at, g);
      this.busyUntil = this.animalsWait = at + dur + 0.3;
      this.lastClip = { g, group: 'driver', until: this.busyUntil };
      this.live.add(this.lastClip);
      return dur;
    }
    if (!buf) { this.sayWanted = { who, moment, at: this.ctx.currentTime }; return 0; }
    this._hushAnimals();
    this._speak(buf, 'driver');
    this.animalsWait = this.busyUntil;
    return buf.duration;
  }

  // a fresh ride: anything still talking from the last one (the happy roar,
  // a "you did it!" queued behind it) stops now, and the next voice — the
  // intro's roar — is free to speak
  quiet() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    for (const c of this.live) {
      c.g.gain.cancelScheduledValues(t);
      c.g.gain.setTargetAtTime(0, t, 0.03);
      try { c.src?.stop(t + 0.15); } catch { /* already stopped */ }
    }
    this.live.clear();
    this._hushAnimals();
    this.animalsWait = 0;
    if (this.roarNow) { this.roarNow.gain.cancelScheduledValues(t); this.roarNow.gain.setTargetAtTime(0, t, 0.03); this.roarNow = null; }
    this.busyUntil = t;
  }

  // a spoken line (finish = "you did it!"); waits its turn if someone's talking
  voice(group) {
    if (!this._ensure()) return false;
    return this._group(group, true);
  }

  // the intro was skipped: cut the roar off (and let the next voice speak)
  hush() {
    if (!this.ctx) return;
    this._hushAnimals();
    const t = this.ctx.currentTime;
    if (this.roarNow) {
      const g = this.roarNow.gain;
      if (g.cancelAndHoldAtTime) g.cancelAndHoldAtTime(t); else g.cancelScheduledValues(t);
      g.setTargetAtTime(0, t, 0.04);
      this.roarNow = null;
    }
    if (this.lastClip?.group === 'roar' && t < this.lastClip.until) {
      const g = this.lastClip.g.gain;
      g.cancelScheduledValues(t);
      g.setTargetAtTime(0, t, 0.04);
      this.busyUntil = t;
    }
  }

  // ---- the trains' songs ----
  // A song starts with his first tap after the green light and goes round and
  // round until he crosses the finish line. Safe to call on every tap: it never
  // starts twice. The next race plays it from the top again.
  // (toy: 'train' = the red one, or 'yellow'; the blue train has no song)
  songOn(toy) {
    const song = SONGS[toy];
    if (!song) return;
    this.songWanted = toy;
    if (this.song || !this._ensure()) return;
    const buf = this.clips.get(song.name);
    if (!buf) return; // still loading: _load() calls back here when it's in
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.loopStart = song.loopStart;
    src.loopEnd = song.loopEnd;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(this.songVolume, t + 0.15);
    src.connect(g);
    g.connect(this.ctx.destination);
    src.start(t, song.from);
    this.song = { src, g };
  }

  songOff() {
    this.songWanted = null;
    if (!this.song) return;
    const { src, g } = this.song, t = this.ctx.currentTime;
    this.song = null;
    g.gain.cancelScheduledValues(t);
    g.gain.setTargetAtTime(0, t, 0.1);
    src.stop(t + 0.6);
  }

  hasSong(toy) { return !!SONGS[toy] && this.clips.has(SONGS[toy].name); }

  // ---- what each vehicle does to show off, and its horn ----
  // (v: the vehicle; after(seconds, fn): the caller's own timer)
  showOff(v, after) {
    if (v.kind === 'car') { this.rev(0, true); this.rev(0, true, 0.38); return; } // "vroom VROOM"
    this.chugga();                                                                // "chugga-chugga,
    after(0.82, () => this.horn(v));                                              //  toot toot"
  }

  horn(v) {
    if (v.kind === 'car') { this.siren(1); return; }
    const song = SONGS[v.song], buf = song?.toots && this._ensure() && this.clips.get(song.name);
    if (!buf) { this.toot(2); return; }
    // the yellow toy's own two toots, from the front of its recording
    const t = this.ctx.currentTime, src = this.ctx.createBufferSource(), g = this.ctx.createGain();
    src.buffer = buf;
    g.gain.setValueAtTime(0.75, t);
    g.gain.setValueAtTime(0.75, t + song.toots - 0.05);
    g.gain.linearRampToValueAtTime(0, t + song.toots);
    src.connect(g);
    g.connect(this.ctx.destination);
    src.start(t, 0, song.toots);
  }

  // ---- the countdown ----
  // the street light: the same friendly beep for 3, 2 and 1, then a higher,
  // longer one for GO
  beep(go = false) {
    if (!this._ensure()) return;
    const t = this.ctx.currentTime, f = go ? 1047 : 523, dur = go ? 0.75 : 0.28;
    this._tone('triangle', f, f, t, dur, 0.24);
    this._tone('square', f, f, t, dur * 0.8, 0.04);
    if (go) this._tone('triangle', 1319, 1319, t, dur, 0.12);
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

  // two seconds of hiss, made once and played from a random spot each time
  // (a fresh buffer per sound would churn memory on a phone at ~10 chuffs/s)
  _noiseBuf() {
    if (!this.noise) {
      const n = this.ctx.sampleRate * 2;
      this.noise = this.ctx.createBuffer(1, n, this.ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    }
    return this.noise;
  }

  _noise(t, dur, amp, type, freq, q = 1, f1 = null, dest = this.ctx.destination) {
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuf();
    src.loop = true;
    src.loopStart = 0;
    src.loopEnd = 2;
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
    g.connect(dest);
    src.start(t, Math.random() * 1.9);
    src.stop(t + dur + 0.05);
  }

  // ---- the car's engine ------------------------------------------------------
  // One engine voice, made once: two buzzy saws a hair apart (the "grr") over
  // a low square, through a filter, with a putter from the cylinders firing.
  // It hums quietly with speed and goes silent when the car stops; every tap
  // revs it ("vrrRRM") on top. Revs bend the pitch with detune, the hum sets
  // the base pitch, so the two never fight over the same knob.
  _engine() {
    if (this.eng) return this.eng;
    const c = this.ctx;
    const filt = c.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.value = 420;
    filt.Q.value = 3;
    const chop = c.createGain(); // the putter
    chop.gain.value = 0.75;
    const lfo = c.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 22;
    const lfoAmt = c.createGain();
    lfoAmt.gain.value = 0.25;
    lfo.connect(lfoAmt);
    lfoAmt.connect(chop.gain);
    const hum = c.createGain(); hum.gain.value = 0;
    const rev = c.createGain(); rev.gain.value = 0;
    filt.connect(chop);
    chop.connect(hum);
    chop.connect(rev);
    hum.connect(c.destination);
    rev.connect(c.destination);
    const oscs = [['sawtooth', 1, 0.5], ['sawtooth', 1.013, 0.35], ['square', 0.5, 0.45]].map(([type, mul, a]) => {
      const o = c.createOscillator();
      o.type = type;
      o.frequency.value = 50 * mul;
      const g = c.createGain();
      g.gain.value = a;
      o.connect(g);
      g.connect(filt);
      o.start();
      return { o, mul };
    });
    lfo.start();
    this.eng = { filt, lfo, hum, rev, oscs, bends: [...oscs.map((x) => x.o.detune), lfo.detune, filt.detune] };
    return this.eng;
  }

  // every frame: the engine's hum follows the car's speed (0 = silent)
  engine(frac) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    if (t - this.engAt < 1 / 15) return; // a few updates a second is plenty
    this.engAt = t;
    const e = this._engine();
    const f = Math.min(frac, 2.3);
    const base = 46 + 60 * f;
    for (const { o, mul } of e.oscs) o.frequency.setTargetAtTime(base * mul, t, 0.12);
    e.lfo.frequency.setTargetAtTime(base * 0.4, t, 0.12);
    e.filt.frequency.setTargetAtTime(380 + 420 * f, t, 0.12);
    e.hum.gain.setTargetAtTime(0.06 * Math.min(1, f * 1.5), t, 0.15);
  }

  // the engine off right now (back to the pick screen, a fresh ride)
  engineOff() {
    if (!this.eng) return;
    const t = this.ctx.currentTime;
    for (const g of [this.eng.hum.gain, this.eng.rev.gain]) { g.cancelScheduledValues(t); g.setTargetAtTime(0, t, 0.04); }
  }

  // a tap in the car: a quick rev up and back down
  rev(frac = 0, big = false, delay = 0) {
    if (!this._ensure()) return;
    const e = this._engine();
    const t = this.ctx.currentTime + delay;
    if (delay === 0) this.engine(frac); // wake the hum at the right pitch first
    // "vrrRRRMMMmmm": up fast, hold a moment, then wind down slowly — the
    // whole thing lasts about tapLength seconds (a big one, a bit less)
    const L = big ? 0.6 : this.tapLength;
    const hold = 0.25 * L, fall = 0.3 * L;
    const up = big ? 1100 : 800; // cents: a fifth-and-a-bit up, more for a big one
    for (const p of e.bends) {
      const k = p === e.filt.detune ? 1.8 : 1;
      p.cancelScheduledValues(t);
      p.setTargetAtTime(up * k, t, 0.04);
      p.setTargetAtTime(0, t + hold, fall);
    }
    const g = e.rev.gain;
    g.cancelScheduledValues(t);
    g.setTargetAtTime(big ? 0.2 : 0.15, t, 0.02);
    g.setTargetAtTime(0, t + hold, fall * 0.9);
  }

  // ---- the train's engine ------------------------------------------------------
  // a steam "CHUFF-chuff", one per puff of smoke from the stack, so what he
  // hears and what he sees keep the same beat
  chug(frac = 0, strong = false) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    if (t - this.lastChuff < 0.07) return; // a tap's big chuff just played
    const f = Math.min(frac, 1.6);
    this._noise(t, strong ? 0.14 : 0.1, (strong ? 0.2 : 0.11) * (0.6 + 0.4 * Math.min(1, f)), 'bandpass', 800 + 500 * f, 0.8, 320);
    if (strong) this._tone('sine', 80, 48, t, 0.11, 0.09);
  }

  // picked on the pick screen: the engine getting going, "chugga-chugga"
  chugga() {
    if (!this._ensure()) return;
    const t0 = this.ctx.currentTime;
    [0, 0.2, 0.36, 0.5, 0.62, 0.73].forEach((dt, i) => {
      const strong = i % 2 === 0;
      this._noise(t0 + dt, strong ? 0.15 : 0.11, strong ? 0.24 : 0.14, 'bandpass', 900 + i * 90, 0.8, 320);
      if (strong) this._tone('sine', 85, 50, t0 + dt, 0.11, 0.1);
    });
  }

  // the train's every tap: a breathy steam "chuff" with a soft low thump,
  // quicker and brighter with speed
  chuff(frac = 0) {
    if (!this._ensure()) return;
    const t = this.ctx.currentTime;
    if (t - this.lastChuff < 0.1) return; // fingers mashing: one chuff is plenty
    this.lastChuff = t;
    // one hiss: a sharp CHUFF that trails off into steam over tapLength seconds
    const L = this.tapLength;
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuf();
    src.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 0.8;
    f.frequency.setValueAtTime(1500 + 900 * Math.min(frac, 1.5), t);
    f.frequency.exponentialRampToValueAtTime(700, t + 0.15);
    f.frequency.exponentialRampToValueAtTime(2400, t + L); // the steam thins out and rises
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.24, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.07, t + 0.18);
    g.gain.exponentialRampToValueAtTime(0.0001, t + L);
    src.connect(f);
    f.connect(g);
    g.connect(this.ctx.destination);
    src.start(t, Math.random() * 1.9);
    src.stop(t + L + 0.05);
    // a new tap cuts the last one's tail short, so mashing never piles up
    if (this.lastTail) {
      const lg = this.lastTail.gain; // (hold where it is, then fade — no click)
      if (lg.cancelAndHoldAtTime) lg.cancelAndHoldAtTime(t); else lg.cancelScheduledValues(t);
      lg.setTargetAtTime(0.0001, t, 0.02);
    }
    this.lastTail = g;
    this._tone('sine', 110, 60, t, 0.14, 0.13);
  }

  // steam whistle: three pipes sounding a chord, breathy, a short "toot"
  // then a long "tooooot" that sags a little at the end
  toot(n = 2) {
    if (!this._ensure()) return;
    const t0 = this.ctx.currentTime;
    const notes = [[0, 0.2], [0.27, 0.6]].slice(-n);
    for (const [dt, dur] of notes) {
      const t = t0 + dt;
      const filt = this.ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.value = 2400;
      filt.connect(this.ctx.destination);
      for (const [f, a] of [[523, 0.09], [659, 0.075], [784, 0.06]]) {
        const o = this.ctx.createOscillator();
        o.type = 'triangle';
        o.frequency.setValueAtTime(f * 0.96, t);
        o.frequency.linearRampToValueAtTime(f, t + 0.05);
        o.frequency.setValueAtTime(f, t + dur - 0.08);
        o.frequency.linearRampToValueAtTime(f * 0.97, t + dur);
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(a, t + 0.04);
        g.gain.setValueAtTime(a, t + dur - 0.06);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.05);
        o.connect(g);
        g.connect(filt);
        o.start(t);
        o.stop(t + dur + 0.08);
      }
      this._noise(t, dur + 0.05, 0.05, 'bandpass', 2600, 1.5); // the breath of steam
    }
  }

  // steam letting off: a soft hiss
  hiss() {
    if (!this._ensure()) return;
    this._noise(this.ctx.currentTime, 0.7, 0.12, 'highpass', 3500, 0.7);
  }

  // the car's siren: "wee-woo wee-woo", soft-edged
  siren(times = 2) {
    if (!this._ensure()) return;
    const t0 = this.ctx.currentTime;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.value = 1800;
    filt.connect(this.ctx.destination);
    for (let i = 0; i < times * 2; i++) {
      const f = i % 2 ? 720 : 960;
      this._tone('square', f, f, t0 + i * 0.26, 0.25, 0.045, filt);
      this._tone('triangle', f, f, t0 + i * 0.26, 0.25, 0.08, filt);
    }
  }

  // the trap door on the pick screen: a falling slide-whistle "wheee-ooo"
  drop() {
    if (!this._ensure()) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(1500, t);
    o.frequency.exponentialRampToValueAtTime(260, t + 0.75);
    const vib = this.ctx.createOscillator(); // a little wobble, like a real slide whistle
    vib.frequency.value = 9;
    const vibAmt = this.ctx.createGain();
    vibAmt.gain.value = 22;
    vib.connect(vibAmt);
    vibAmt.connect(o.frequency);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.13, t + 0.04);
    g.gain.setValueAtTime(0.13, t + 0.55);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.8);
    o.connect(g);
    g.connect(this.ctx.destination);
    o.start(t); vib.start(t);
    o.stop(t + 0.85); vib.stop(t + 0.85);
  }

  // bursting through a wall. (It doesn't take turns with the voices, so it never
  // makes the cheer that follows wait.)
  crash() { this._smash(this.clips.get(CRASH)); }
  // the wall that breaks to show the level he picked
  boom() { this._smash(this.clips.get(BOOM) ?? this.clips.get(CRASH)); }

  // he's bumped into another racer: a rubbery "bonk!", and up goes a whistle as it flies off…
  // (but only if its driver has no recording: it would drown out what they say)
  bump(who, flying = false) {
    if (!this._ensure()) return;
    const t = this.ctx.currentTime, k = 0.9 + Math.random() * 0.25, a = this.bumpVolume;
    this._tone('sine', 340 * k, 110 * k, t, 0.22, 0.75 * a);
    this._tone('square', 510 * k, 190 * k, t, 0.1, 0.14 * a);
    this._noise(t, 0.09, 0.55 * a, 'lowpass', 1400);
    if (flying && !CLIP_GROUPS[`${who}-bump`].some((n) => this.clips.has(n))) this._tone('sine', 520 * k, 1700 * k, t + 0.08, 0.5, 0.13 * a);
  }
  // …and down it comes: the crash, smaller and a bit higher than a wall's
  tumble() { this._smash(this.clips.get(CRASH), this.bumpVolume, 1.3 + Math.random() * 0.25); }

  _smash(buf, volume = this.crashVolume, pitch = 1) {
    if (!this._ensure()) return;
    if (!buf) { this.clatter(volume / this.crashVolume); return; }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const g = this.ctx.createGain();
    g.gain.value = volume;
    src.playbackRate.value = pitch;
    src.connect(g);
    g.connect(this.ctx.destination);
    src.start();
  }

  // the crash's stand-in: a clattering cascade of plastic tiles snapping and skittering
  clatter(k = 1) {
    if (!this._ensure()) return;
    const t0 = this.ctx.currentTime;
    this._noise(t0, 0.18, 0.5 * k, 'bandpass', 900, 0.8); // the big hit
    for (let i = 0; i < 14; i++) {
      const t = t0 + 0.03 + Math.pow(i / 14, 1.4) * 0.75 + Math.random() * 0.03;
      const amp = 0.32 * (1 - i / 16) * k;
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

  // the creature's roar (a recording if there is one; this growl if not).
  // The happy one at the finish waits for a cheer that's still talking
  // rather than being dropped; the intro's plays on cue.
  roar(happy = false) {
    if (!this._ensure()) return;
    if (this._group('roar', happy)) return;
    const t = this.ctx.currentTime;
    const dur = happy ? 1.1 : 1.6;
    const bus = this.ctx.createGain(); // everything in the roar goes through here, so a skip can silence it
    bus.connect(this.ctx.destination);
    this.roarNow = bus;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(500, t);
    filt.frequency.linearRampToValueAtTime(1300, t + dur * 0.4);
    filt.frequency.linearRampToValueAtTime(400, t + dur);
    filt.connect(bus);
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
    this._noise(t, dur, 0.12, 'lowpass', 700, 1, null, bus);
  }

  // what a driver shouts as he bumps into them: a recording (<who>-bump), or the made-up one.
  // Like the animals below, it never makes a cheer wait
  yell(who) { return this.animal(`${who}-bump`); }

  // ---- the farm: the barn's animals and farmer, and the race track's horses ----
  // One calls: a recording if there is one (public/sounds/cow-….mp3 and so on),
  // or the made-up stand-in below. They aren't voices that take turns: a moo never
  // makes a cheer wait, or the other way round. But they all hush while a driver
  // says their line. loud: 0..1; happy = the finish; by = who's calling, if it isn't
  // the only one of its kind (each calls once at a time); pitch: 1 = as recorded, lower =
  // deeper and slower (a bigger animal). Returns how long it lasts (s).
  animal(kind, { loud = 1, happy = false, by = kind, pitch = 1 } = {}) {
    if (!this._ensure()) return 0;
    const t = this.ctx.currentTime, was = this.calls.get(by);
    if (t < this.animalsWait || (was && t < was.until)) return 0; // someone's talking, or it's still calling
    const g = this.ctx.createGain();
    g.connect(this.ctx.destination);
    const buf = this._pick(kind);
    let dur;
    if (buf) {
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = pitch;
      src.connect(g);
      src.start();
      dur = src.buffer.duration / pitch;
      g.gain.value = CLIP_GAIN * loud;
    } else {
      g.gain.value = loud;
      dur = this._standIn(kind, t, g, (happy ? 1.12 : 1) * pitch);
    }
    this.calls.set(by, { g, until: t + dur });
    return dur;
  }

  _hushAnimals() {
    const t = this.ctx.currentTime;
    for (const { g } of this.calls.values()) { g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(0, t, 0.03); }
    this.calls.clear();
  }

  // the stand-ins. Each sound is a buzz whose pitch slides through `notes`
  // ([seconds, Hz], …), shaped into a voice by a filter or two ([Hz, sharpness,
  // how loud], …), with a wobble in loudness (trem) or in pitch (vib): [times a
  // second, how much]. Returns how long it lasts (s).
  _standIn(kind, t, out, k = 1) {
    const cry = (at, notes, amp, mouth, { trem, vib, type = 'sawtooth', soft = 0.03 } = {}) => {
      const c = this.ctx, t0 = t + at, dur = notes.at(-1)[0];
      const o = c.createOscillator(), env = c.createGain(), shake = c.createGain();
      o.type = type;
      o.frequency.setValueAtTime(notes[0][1] * k, t0);
      for (const [dt, f] of notes.slice(1)) o.frequency.linearRampToValueAtTime(f * k, t0 + dt);
      env.gain.setValueAtTime(0.0001, t0);
      env.gain.linearRampToValueAtTime(amp, t0 + soft);
      env.gain.setValueAtTime(amp, t0 + Math.max(soft, dur * 0.7));
      env.gain.linearRampToValueAtTime(0.0001, t0 + dur);
      for (const [f, q, a] of mouth) {
        const b = c.createBiquadFilter(), g = c.createGain();
        b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; g.gain.value = a;
        o.connect(b); b.connect(g); g.connect(shake);
      }
      const wobble = ([rate, depth], to) => { const l = c.createOscillator(), g = c.createGain(); l.frequency.value = rate; g.gain.value = depth; l.connect(g); g.connect(to); l.start(t0); l.stop(t0 + dur + 0.02); };
      if (trem) { shake.gain.value = 1 - trem[1] / 2; wobble([trem[0], trem[1] / 2], shake.gain); }
      if (vib) wobble(vib, o.detune);
      shake.connect(env);
      env.connect(out);
      o.start(t0);
      o.stop(t0 + dur + 0.02);
      return at + dur;
    };
    if (kind === 'cow') return cry(0, [[0, 118], [0.3, 160], [1, 150], [1.6, 100]], 0.75, [[330, 2.5, 1], [720, 4, 0.5]], { soft: 0.18 }); // "mooo"
    if (kind === 'pig') { // "oink oink"
      for (const at of [0, 0.34]) { cry(at, [[0, 170], [0.1, 210], [0.24, 400]], 0.8, [[650, 3, 1], [1500, 5, 0.7]], { trem: [34, 0.9] }); this._noise(t + at, 0.16, 0.12, 'bandpass', 900, 2, null, out); }
      return 0.6;
    }
    if (kind === 'hen') { // "bok bok bok ba-GAWK"
      for (const at of [0, 0.17, 0.34]) cry(at, [[0, 460], [0.09, 330]], 0.6, [[1100, 2, 1]]);
      return cry(0.55, [[0, 480], [0.1, 960], [0.2, 900], [0.38, 560]], 0.7, [[1300, 2, 1], [2600, 4, 0.4]]);
    }
    if (kind === 'farmer') { // a whistle: "fwee-fwoo"
      const lips = [[1700, 0.6, 1]];
      cry(0, [[0, 1150], [0.16, 2100], [0.3, 2150]], 0.42, lips, { type: 'sine' });
      return cry(0.38, [[0, 1500], [0.1, 1950], [0.42, 1050]], 0.42, lips, { type: 'sine' });
    }
    if (kind === 'dog-start' || kind === 'dog-end') { // "woof woof", and once more at the finish
      const barks = kind === 'dog-start' ? [0, 0.32] : [0, 0.28, 0.62];
      for (const at of barks) { cry(at, [[0, 210], [0.06, 430], [0.2, 170]], 1, [[520, 1.8, 1], [1250, 3, 0.6]], { trem: [55, 0.35], soft: 0.012 }); this._noise(t + at, 0.09, 0.14, 'bandpass', 800, 1.5, null, out); }
      return barks.at(-1) + 0.2;
    }
    if (kind === 'dog-bump') { // "yipe yipe yipe!"
      for (const at of [0, 0.19, 0.38]) cry(at, [[0, 620], [0.05, 1250], [0.15, 700]], 0.8, [[1100, 1.8, 1], [2400, 3, 0.5]], { soft: 0.012 });
      return 0.54;
    }
    // "whoa-oa-oa!": deep from the man in green, high from the baby
    if (kind === 'guy-bump') return cry(0, [[0, 190], [0.18, 330], [0.45, 290], [0.85, 130]], 0.8, [[620, 2, 1], [1100, 3, 0.6]], { vib: [8, 90], soft: 0.03 });
    if (kind === 'boy-bump') return cry(0, [[0, 330], [0.15, 560], [0.4, 500], [0.75, 250]], 0.8, [[800, 2, 1], [1500, 3, 0.6]], { vib: [9, 100], soft: 0.03 });
    if (kind === 'baby-bump') return cry(0, [[0, 560], [0.2, 1000], [0.4, 900], [0.7, 1150]], 0.7, [[1100, 1.8, 1], [2600, 3, 0.5]], { vib: [10, 120], soft: 0.03 }); // "wheeee!"
    if (kind === 'horse' || kind === 'statue') { // "neigh-eh-eh-eh", and a snort
      const end = cry(0, [[0, 620], [0.25, 1150], [0.7, 980], [1.5, 420]], 0.6, [[1300, 1.8, 1], [2700, 3, 0.5]], { trem: [12, 0.7], vib: [12, 160], soft: 0.08 });
      this._noise(t + end + 0.05, 0.3, 0.16, 'lowpass', 900, 1, null, out);
      return end + 0.35;
    }
    // the rooster: "cock-a-doodle-DOOOO"
    const beak = [[1300, 1.8, 1], [2700, 3, 0.5]];
    cry(0, [[0, 520], [0.13, 590]], 0.6, beak);
    cry(0.17, [[0, 660], [0.1, 640]], 0.55, beak);
    cry(0.31, [[0, 700], [0.13, 760]], 0.6, beak);
    cry(0.48, [[0, 880], [0.18, 900]], 0.65, beak);
    return cry(0.7, [[0, 900], [0.12, 1040], [0.55, 960], [0.95, 640]], 0.75, beak, { vib: [6, 25] });
  }

  // the jaw landing on the floor: a soft, deep thump
  thud() {
    if (!this._ensure()) return;
    const t = this.ctx.currentTime;
    this._tone('sine', 90, 38, t, 0.45, 0.35);
    this._noise(t, 0.25, 0.18, 'lowpass', 260);
  }

  // a driver jumping: a springy "boing" up; landing in his seat: a soft "bomp"
  boing() {
    if (!this._ensure()) return;
    const t = this.ctx.currentTime;
    this._tone('triangle', 260, 680, t, 0.3, 0.14);
    this._tone('sine', 390, 1020, t + 0.02, 0.24, 0.05);
  }

  bomp() {
    if (!this._ensure()) return;
    const t = this.ctx.currentTime;
    this._tone('sine', 190, 70, t, 0.2, 0.26);
    this._noise(t, 0.06, 0.1, 'lowpass', 900);
  }

  // the yellow train's white block clicking back into place
  click() {
    if (!this._ensure()) return;
    const t = this.ctx.currentTime;
    this._noise(t, 0.05, 0.3, 'bandpass', 1700, 2);
    this._tone('triangle', 620, 380, t, 0.07, 0.14);
  }

  // moving on to the next screen; and a level that isn't there yet: "uh-uh"
  next() {
    if (!this._ensure()) return;
    const t = this.ctx.currentTime;
    [659, 988].forEach((f, i) => this._tone('triangle', f, f, t + i * 0.09, 0.3, 0.12));
  }

  notYet() {
    if (!this._ensure()) return;
    const t = this.ctx.currentTime;
    [330, 262].forEach((f, i) => this._tone('triangle', f, f, t + i * 0.16, 0.16, 0.13));
  }

  // the camera taking off: a soft rising rush of air (no voice clip)
  swoosh() {
    if (!this._ensure()) return;
    const t = this.ctx.currentTime;
    this._noise(t, 1.3, 0.16, 'bandpass', 300, 0.9, 1600);
  }

  // the roar's rainbow running down the body: a long sparkly run upward
  shimmer() {
    if (!this._ensure()) return;
    const t0 = this.ctx.currentTime;
    const notes = [523, 659, 784, 988, 1175, 1319, 1568, 1976, 2349, 2637];
    notes.forEach((f, i) => this._tone('sine', f, f, t0 + i * 0.11, 0.5, 0.06));
  }

  // out the tail: a little fanfare (the "you did it!" clip comes after the
  // creature's happy roar: main.js, celebrate())
  fanfare() {
    if (!this._ensure()) return;
    const t0 = this.ctx.currentTime;
    [[523, 0, 0.16], [659, 0.16, 0.16], [784, 0.32, 0.16], [1047, 0.5, 0.7]].forEach(([f, dt, dur]) => {
      this._tone('triangle', f, f, t0 + dt, dur + 0.2, 0.14);
      this._tone('sawtooth', f / 2, f / 2, t0 + dt, dur + 0.1, 0.03);
    });
  }
}
