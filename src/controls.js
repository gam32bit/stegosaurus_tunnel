// Toddler controls: press and hold to go (a tap is a push of the pedal, too), and which
// side of the screen you press picks the lean — left side veers left, right side veers right,
// gently near the middle, and all the way over anywhere further out than
// `steerReach`. Let go and it stays there a moment (so tapping on one side
// takes him right to the edge of the road, and keeps him there), then drifts
// back to center, the same way speed coasts away between taps.
// A second finger only steers: a grown-up can put one down on either side of the screen
// to steer for him while he holds on. When it lifts, his own finger steers again.
// On a computer, hold the up arrow (or space) to go, and left and right steer: one of
// them can do each.
export class Controls {
  constructor(el, cfg) {
    this.cfg = cfg;
    this.throttle = false;
    this.steer = 0;
    this.onFirstTouch = null;
    this.onPedal = null;
    this.onRelease = null; // a phone only allows sound to start when a finger LIFTS
    this._fingers = new Map(); // every finger that's down → which side it's on; the last one down steers
    this._idle = 0;   // seconds since the last finger (or arrow key) lifted
    this._keys = new Set(); // the keys being held down

    el.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button')) return;
      const first = this._fingers.size === 0, side = this._sideOf(e.clientX);
      this._fingers.delete(e.pointerId);
      this._fingers.set(e.pointerId, side);
      // even the quickest tap leans a bit — the tapBoost of steering
      this.steer += (side - this.steer) * this.cfg.steerTapNudge;
      this._go();
      if (!first) return; // only the first finger is a push of the pedal
      if (this.onFirstTouch) { this.onFirstTouch(); this.onFirstTouch = null; }
      if (this.onPedal) this.onPedal();
    });
    el.addEventListener('pointermove', (e) => {
      if (this._fingers.has(e.pointerId)) this._fingers.set(e.pointerId, this._sideOf(e.clientX));
    });
    const release = (e) => {
      if (this.onRelease && e.type === 'pointerup') this.onRelease();
      this._fingers.delete(e.pointerId);
      this._go();
    };
    el.addEventListener('pointerup', release);
    el.addEventListener('pointercancel', release);
    el.addEventListener('contextmenu', (e) => e.preventDefault());

    window.addEventListener('keydown', (e) => this._key(e, true));
    window.addEventListener('keyup', (e) => this._key(e, false));
    // he's gone to another window or app with something held down: nobody will say it was let go
    window.addEventListener('blur', () => { this._fingers.clear(); this._keys.clear(); this._go(); });
  }

  // holding anything down goes
  _go() { this.throttle = this._fingers.size > 0 || this._keys.has('ArrowUp') || this._keys.has('Space'); }

  // -1 on the left, +1 on the right, 0 dead center; full lock arrives well
  // before the edge of the screen, where fingers really land
  _sideOf(x) {
    const half = window.innerWidth / 2;
    return Math.max(-1, Math.min(1, (x - half) / (half * this.cfg.steerReach)));
  }

  // called once per frame: lean toward the held side, or (after a moment) drift home
  update(dt) {
    const keys = this._keys.has('ArrowRight') - this._keys.has('ArrowLeft'); // (a key steers over a finger: whoever's on the keys means it)
    const target = keys || ([...this._fingers.values()].at(-1) ?? 0);
    if (this._fingers.size > 0 || keys !== 0) {
      this.steer += (target - this.steer) * Math.min(1, dt * this.cfg.steerResponse);
      this._idle = 0;
    } else if ((this._idle += dt) > this.cfg.steerHold) {
      const d = this.cfg.steerReturn * dt;
      this.steer = Math.abs(this.steer) <= d ? 0 : this.steer - Math.sign(this.steer) * d;
    }
  }

  _key(e, down) {
    if (e.repeat || !['ArrowUp', 'Space', 'ArrowLeft', 'ArrowRight'].includes(e.code)) return;
    if (down) this._keys.add(e.code); else this._keys.delete(e.code);
    this._go();
    if (down && (e.code === 'ArrowUp' || e.code === 'Space') && this.onPedal) this.onPedal();
  }
}
