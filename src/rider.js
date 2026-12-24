import * as THREE from 'three';

// The vehicle's progress along the track — vroom's driving rules, minus the
// road network: tap = instant push, hold = cruise, let go = coast; steering
// weaves within the tunnel and drifts back to center. It cannot leave the
// track: it only ever moves along the line, and its sideways weave is
// clamped to what fits inside the walls (see laneLimit).
//
// BOOST is its own timed mode. While it runs, the cruise speed AND the most a
// tap can add are both raised, and it carries him even if he lets go. Every
// step of the speed update is "monotone" — a faster car never ends a frame
// slower than a slower one would — and a tap can only ever add speed, so
// tapping during a boost can never cut it short. (vroom's boost most likely
// fizzled because each tap and each held frame pulled speed back to cruise.)

// How far the vehicle may weave either side of center on this level. A tunnel narrows
// toward the top, so every height on the vehicle's outline is checked:
// profile = [[height, half-width], …]; shape.clear = how much to keep off the
// walls (the gates' tiles stick out of them). The answer is the level's wish
// (config: weave) or the tightest fit, whichever is smaller.
export function laneLimit(shape, profile, wish) {
  let fit = Infinity;
  for (const [h, hw] of profile) fit = Math.min(fit, shape.halfWidthAt(h) - hw - shape.clear);
  return Math.max(0, Math.min(wish, fit));
}

export class Rider {
  constructor(track, cfg, maxLane) {
    this.track = track;
    this.cfg = cfg;
    this.maxLane = maxLane;
    this.pos = new THREE.Vector3();
    this.reset();
  }

  reset(s = this.track.marks.start) {
    this.s = s;
    this.speed = 0;
    this.lane = 0;          // + = toward the screen's right
    this.laneVel = 0;
    this.steer = 0;
    this.throttle = false;
    this.boostT = 0;        // seconds of full boost left
    this.boostK = 0;        // 0..1 how boosted right now (ramps in and out)
    this.finished = false;
    this.room = null;       // [from, to]: the lanes open to him just now, if there's something beside him (race.js)
    this.onFinish = null;
    this._pose();
  }

  get cruiseNow() {
    return this.cfg.cruise * (1 + (this.cfg.boost.factor - 1) * this.boostK);
  }

  // a tap: instant push, never a slowdown
  pedal() {
    if (this.finished) return;
    const cap = this.cruiseNow * this.cfg.tapMaxFactor;
    this.speed = Math.max(this.speed, Math.min(cap, this.speed + this.cfg.tapBoost));
  }

  startBoost() {
    this.boostT = this.cfg.boost.time;
  }

  update(dt) {
    const cfg = this.cfg, b = cfg.boost;

    if (this.boostT > 0) {
      this.boostT = Math.max(0, this.boostT - dt);
      this.boostK = Math.min(1, this.boostK + dt / b.rampUp);
    } else {
      this.boostK = Math.max(0, this.boostK - dt / b.fade);
    }

    const target = this.finished ? 0 : (this.throttle || this.boostK > 0) ? this.cruiseNow : 0;
    if (this.speed < target) {
      this.speed = Math.min(target, this.speed + (this.boostK > 0 ? b.accel : cfg.accel) * dt);
    } else if (this.finished) {
      this.speed = Math.max(0, this.speed - cfg.finishDecel * dt);
    } else {
      // overspeed (after a boost, or past tap-turbo) settles quickly down to
      // the tap-turbo ceiling, then coasts gently like vroom — never passing
      // the ceiling in one step, which keeps the update monotone
      const ceiling = cfg.cruise * cfg.tapMaxFactor;
      const v = this.speed > ceiling
        ? Math.max(ceiling, this.speed - b.settleDecel * dt)
        : this.speed - cfg.coastDecel * dt;
      this.speed = Math.max(target, v);
    }

    this.s += this.speed * dt;
    const m = this.track.marks;
    if (!this.finished && this.s >= m.finish) {
      this.finished = true;
      this.boostT = 0;
      if (this.onFinish) this.onFinish();
    }
    if (this.s > m.end - 1) { this.s = m.end - 1; this.speed = 0; }

    const prev = this.lane;
    // (past the finish he comes back to the middle as he rolls to a stop: the party's there)
    let want = this.finished ? 0 : THREE.MathUtils.clamp(this.steer, -1, 1) * this.maxLane;
    // (he can't go through a horse: he goes no further than the room it leaves him, easing to a
    // stop there. It never shoves him back, and it's quick enough to get clear while he stops)
    if (this.room) want = THREE.MathUtils.clamp(want, Math.min(prev, this.room[0]), Math.max(prev, this.room[1]));
    // He slides like a drawer: gathers speed sideways, and eases to a stop where he's going
    const most = Math.min(cfg.laneSpeed, cfg.laneSlip * this.speed), push = cfg.laneAccel * dt;
    const v = THREE.MathUtils.clamp((want - prev) * cfg.laneResponse, -most, most);
    this.laneVel = THREE.MathUtils.clamp(this.laneVel + THREE.MathUtils.clamp(v - this.laneVel, -push, push), -most, most);
    this.lane = THREE.MathUtils.clamp(prev + this.laneVel * dt, -this.maxLane, this.maxLane);
    this.laneVel = dt > 0 ? (this.lane - prev) / dt : 0;
    this._pose();
  }

  _pose() {
    // the track's local x is LEFT, lane is RIGHT
    this.track.toWorld(this.s, -this.lane, 0, this.pos);
    // his nose always points the way the road goes: steering slides him across it, it never turns him
    this.yaw = this.track.heading(this.s);
    this.pitch = this.track.pitch(this.s); // nose up the climbs, down the coil
  }
}
