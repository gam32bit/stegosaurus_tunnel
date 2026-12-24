import * as THREE from 'three';

// The chase camera, adapted from vroom's — but it lives INSIDE the tunnel,
// low, like the floor-level videos. It is placed by distance along the track
// (a few meters behind the car), never by a straight line behind it, so on a
// bend it follows the curve instead of cutting through a wall. Boost pulls it
// back and widens the view; a wall burst shakes it.
//
// After the finish it swings round to look back at the car, and closeIn()
// brings it in close for the driver's party.
//
// Each vehicle sets how high the camera rides (the train is taller, so the
// camera sits higher to see over its roof), and swoopFrom() glides it in from
// wherever it was — the pick screen — instead of jumping.
// how far to shift the view toward the outside of a turn (curvature: + = left)
// for a line of sight `d` long. A straight sight line of length d on a turn of
// radius R cuts the corner by d²/8R; cam.turnSwing says how much of that to
// undo. The camera rides high, where the A-frame is narrow, so it moves only
// a little and the point it looks at (down low, where there's room) moves the
// rest: returns [camera shift, look-point shift]. See cam.turnSwing in config.
export const bendLean = (curvature, d, cam) => {
  const lean = ((-curvature * d * d) / 8) * cam.turnSwing;
  return [lean * cam.turnSwingCam, lean * cam.turnSwingLook];
};

export class TunnelCam {
  constructor(camera, track, cfg) {
    this.camera = camera;
    this.track = track;
    this.cfg = cfg;
    this.c = cfg.cam;
    this._pos = new THREE.Vector3();
    this._look = new THREE.Vector3();
    this._tmp = new THREE.Vector3();
    this.lx = 0;
    this.bend = 0;
    this.boost = 0;
    this.shakeT = 0;
    this.shakeAmp = 0;
    this.finishK = 0;
    this.closeK = 0;
    this.closing = false;
    this.orbit = 0;
    this._baseFov = camera.fov;
    this.height = cfg.cam.height;
    this.lookUp = cfg.cam.lookUp;
    this.swoopT = 0;
    this.swoopDur = 0;
    this._fromPos = new THREE.Vector3();
    this._fromLook = new THREE.Vector3();
  }

  // on this level's track, with its own camera settings (config: cam)
  use(track, c) { this.track = track; this.c = c; }

  // ride height for this vehicle: { height, lookUp }
  fit(v) { this.height = v.height; this.lookUp = v.lookUp; }
  // (a level can lift it a bit more: cam.rise)

  // glide in from the camera's current place over `dur` seconds
  swoopFrom(look, dur) {
    this._fromPos.copy(this.camera.position);
    this._fromLook.copy(look);
    this.swoopT = 0;
    this.swoopDur = dur;
  }

  // the vehicle has pulled up: come in close
  closeIn() { this.closing = true; }

  get swooping() { return this.swoopT < this.swoopDur; }

  shake(amp) { this.shakeAmp = Math.max(this.shakeAmp, amp); this.shakeT = 0.35; }

  reset() { this.finishK = 0; this.closeK = 0; this.closing = false; this.orbit = 0; this.boost = 0; this.lx = 0; this.bend = 0; this.swoopDur = 0; this.swoopT = 0; this._applyFov(true); }

  update(dt, rider) {
    const c = this.c, k = Math.min(1, dt * c.damp);
    this.boost += (rider.boostK - this.boost) * Math.min(1, dt * 4);
    // (the camera and the spot it looks at go across together, so the view slides with him and never swings round)
    this.lx += (-rider.lane * c.follow - this.lx) * Math.min(1, dt * c.followDamp);

    const back = c.dist + this.boost * this.cfg.boost.pullBack;
    // in a tight turn (the coiled tail) a straight line of sight cuts the
    // corner toward the inside wall; shift the view out of the turn by half
    // that much, so it runs down the middle of the tunnel instead
    this.bend += (this.track.curvature(rider.s) - this.bend) * k;
    const [leanCam, leanLook] = bendLean(this.bend, back + c.lookAhead, c);
    this.track.toWorld(rider.s - back, this.lx + leanCam, this.height + (c.rise ?? 0) + this.boost * 0.12, this._pos);
    this.track.toWorld(rider.s + c.lookAhead, this.lx + leanLook, this.lookUp, this._look);

    // past the finish: swing round in front of the car and look back at it,
    // with the creature's tail behind it
    if (rider.finished) this.finishK = Math.min(1, this.finishK + dt * 0.6);
    if (this.finishK > 0) {
      this.orbit += dt * 0.3;
      const e = this.finishK * this.finishK * (3 - 2 * this.finishK);
      const h = this.track.heading(rider.s);
      // only a little off straight-ahead: a phone held upright sees a narrow
      // slice side to side, and the car and the creature must both fit in it
      if (this.closing) this.closeK = Math.min(1, this.closeK + dt * 0.8);
      const f = this.cfg.finish, n = this.closeK * this.closeK * (3 - 2 * this.closeK);
      const a = 0.22 + (0.1 - 0.06 * n) * Math.sin(this.orbit);
      const fx = Math.sin(h), fz = Math.cos(h), lx = Math.cos(h), lz = -Math.sin(h);
      const r = 9 + (f.camDist * (this.camera.aspect > 1 ? 0.8 : 1) - 9) * n; // (a phone lying down can come closer)
      this._tmp.set(rider.pos.x + (fx * Math.cos(a) + lx * Math.sin(a)) * r, 3 + (f.camHeight - 3) * n,
        rider.pos.z + (fz * Math.cos(a) + lz * Math.sin(a)) * r);
      this._pos.lerp(this._tmp, e);
      const over = f.camAcross * n; // (moves the vehicle and its dancing driver into the middle)
      this._tmp.set(rider.pos.x - fx * 12 + lx * over, 1.6 + (f.camLookUp - 1.6) * n, rider.pos.z - fz * 12 + lz * over);
      this._look.lerp(this._tmp, e);
    }

    if (this.swoopT < this.swoopDur) {
      this.swoopT = Math.min(this.swoopDur, this.swoopT + dt);
      const x = this.swoopT / this.swoopDur, e = x * x * (3 - 2 * x);
      this._pos.lerpVectors(this._fromPos, this._pos, e);
      this._look.lerpVectors(this._fromLook, this._look, e);
    }

    if (this.shakeT > 0) {
      this.shakeT -= dt;
      const a = this.shakeAmp * Math.max(0, this.shakeT / 0.35);
      this._pos.x += (Math.random() - 0.5) * a;
      this._pos.y += (Math.random() - 0.5) * a;
      this._pos.z += (Math.random() - 0.5) * a;
      if (this.shakeT <= 0) this.shakeAmp = 0;
    }

    this.camera.position.copy(this._pos);
    this.camera.lookAt(this._look);
    this._applyFov();
  }

  _applyFov(force = false) {
    const fov = this._baseFov + this.boost * this.cfg.boost.fovKick;
    if (force || Math.abs(fov - this.camera.fov) > 0.01) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
  }

  resize(w, h) {
    this.camera.aspect = w / h;
    this._baseFov = h >= w ? this.c.fovPortrait : this.c.fovLandscape;
    this._applyFov(true);
  }
}
