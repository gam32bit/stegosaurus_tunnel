// Toddler controls: every tap is a pedal push, and which side of the screen
// you tap picks the lean — left side veers left, right side veers right,
// gently near the middle, and all the way over anywhere further out than
// `steerReach`. Let go and it stays there a moment (so tapping on one side
// takes him right to the edge of the road, and keeps him there), then drifts
// back to center, the same way speed coasts away between taps.
// Arrow keys / space work too, for grown-up desktop testing.
export class Controls {
  constructor(el, cfg) {
    this.cfg = cfg;
    this.throttle = false;
    this.steer = 0;
    this.onFirstTouch = null;
    this.onPedal = null;
    this.onRelease = null; // a phone only allows sound to start when a finger LIFTS
    this._pointerId = null;
    this._target = 0; // where steer is headed while a finger is down
    this._idle = 0;   // seconds since the last finger (or arrow key) lifted
    this._keySteer = 0;
    this._keyGo = false;

    el.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button')) return;
      if (this._pointerId !== null) return; // first finger drives
      this._pointerId = e.pointerId;
      this._target = this._sideOf(e.clientX);
      // even the quickest tap leans a bit — the tapBoost of steering
      this.steer += (this._target - this.steer) * this.cfg.steerTapNudge;
      this.throttle = true;
      if (this.onFirstTouch) { this.onFirstTouch(); this.onFirstTouch = null; }
      if (this.onPedal) this.onPedal();
    });
    el.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this._pointerId) return;
      this._target = this._sideOf(e.clientX);
    });
    const release = (e) => {
      if (this.onRelease && e.type === 'pointerup') this.onRelease();
      if (e.pointerId !== this._pointerId) return;
      this._pointerId = null;
      this.throttle = this._keyGo;
    };
    el.addEventListener('pointerup', release);
    el.addEventListener('pointercancel', release);
    el.addEventListener('contextmenu', (e) => e.preventDefault());

    window.addEventListener('keydown', (e) => this._key(e, true));
    window.addEventListener('keyup', (e) => this._key(e, false));
  }

  // -1 on the left, +1 on the right, 0 dead center; full lock arrives well
  // before the edge of the screen, where fingers really land
  _sideOf(x) {
    const half = window.innerWidth / 2;
    return Math.max(-1, Math.min(1, (x - half) / (half * this.cfg.steerReach)));
  }

  // called once per frame: lean toward the held side, or (after a moment) drift home
  update(dt) {
    const target = this._pointerId !== null ? this._target : this._keySteer;
    if (this._pointerId !== null || this._keySteer !== 0) {
      this.steer += (target - this.steer) * Math.min(1, dt * this.cfg.steerResponse);
      this._idle = 0;
    } else if ((this._idle += dt) > this.cfg.steerHold) {
      const d = this.cfg.steerReturn * dt;
      this.steer = Math.abs(this.steer) <= d ? 0 : this.steer - Math.sign(this.steer) * d;
    }
  }

  _key(e, down) {
    if (e.repeat) return;
    if (e.code === 'ArrowUp' || e.code === 'Space') {
      this._keyGo = down;
      if (down && this.onPedal) this.onPedal();
      if (this._pointerId === null) this.throttle = this._keyGo;
    }
    if (e.code === 'ArrowLeft') this._keySteer = down ? -1 : 0;
    if (e.code === 'ArrowRight') this._keySteer = down ? 1 : 0;
  }
}
