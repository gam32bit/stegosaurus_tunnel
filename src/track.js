import * as THREE from 'three';

// One smooth centerline from the start line (in front of the creature's open
// mouth) through the body and out past the tail. Everything — the car, the
// camera, every tile, every checkpoint — is placed by DISTANCE ALONG IT (s),
// so nothing can ever be off the track.
//
// The line is grown from a heading profile (which way it points at each s),
// which makes s exactly the distance traveled. Positions are tabulated every
// DS meters and interpolated.
//
// Local frame at any s: x = LEFT of travel, y = up, z = forward. (Left, not
// right, keeps the frame right-handed so tiles placed in it keep their faces.)
const DS = 0.25;

export class Track {
  constructor({ length, heading, marks }) {
    this.length = length;
    this.marks = marks;
    const n = Math.ceil(length / DS) + 2;
    this.n = n;
    this.px = new Float64Array(n);
    this.pz = new Float64Array(n);
    this.ph = new Float64Array(n);
    let x = 0, z = 0;
    for (let i = 0; i < n; i++) {
      const s = i * DS;
      this.ph[i] = heading(s);
      this.px[i] = x;
      this.pz[i] = z;
      const hm = heading(s + DS / 2); // midpoint rule keeps curves honest
      x += Math.sin(hm) * DS;
      z += Math.cos(hm) * DS;
    }
  }

  _at(s) {
    const f = THREE.MathUtils.clamp(s, 0, (this.n - 1) * DS) / DS;
    const i = Math.min(this.n - 2, Math.floor(f));
    return [i, f - i];
  }

  heading(s) {
    const [i, f] = this._at(s);
    return this.ph[i] + (this.ph[i + 1] - this.ph[i]) * f;
  }

  // 1/turn-radius; sign: + turns left
  curvature(s) {
    return (this.heading(s + 0.5) - this.heading(s - 0.5));
  }

  // centerline point; beyond either end it carries straight on
  _center(s, out) {
    const end = (this.n - 1) * DS;
    const [i, f] = this._at(s);
    out.x = this.px[i] + (this.px[i + 1] - this.px[i]) * f;
    out.z = this.pz[i] + (this.pz[i + 1] - this.pz[i]) * f;
    const over = s < 0 ? s : s > end ? s - end : 0;
    if (over) {
      const h = this.heading(s);
      out.x += Math.sin(h) * over;
      out.z += Math.cos(h) * over;
    }
    return out;
  }

  // local (x = left, y = up) at distance s → world position
  toWorld(s, lx, y, out = new THREE.Vector3()) {
    this._center(s, out);
    const h = this.heading(s);
    // left of travel = (cos h, 0, −sin h)
    out.x += Math.cos(h) * lx;
    out.z += -Math.sin(h) * lx;
    out.y = y;
    return out;
  }

  // puts an Object3D at distance s, facing along the track
  frame(s, obj) {
    this.toWorld(s, 0, 0, obj.position);
    obj.rotation.set(0, this.heading(s), 0);
    return obj;
  }
}

const smooth = (a, b, x) => {
  const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// The stegosaurus course. Straight run-up to the mouth, a body that snakes
// gently side to side, straight again under the raised tail to the finish.
export function stegoTrack(cfg) {
  const st = cfg.stego;
  const marks = { start: 0, mouth: 14 };
  marks.bodyEnd = marks.mouth + st.bodyLength;
  marks.finish = marks.bodyEnd + 10; // just under the tip of the tail
  marks.end = marks.finish + 50;
  const s0 = marks.mouth + 8;
  // lateral swing ≈ maxTurn · wave / 2π, so pick the turn that gives curveAmp
  const maxTurn = (st.curveAmp * 2 * Math.PI) / st.curveWave;
  const heading = (s) => {
    const env = smooth(s0, s0 + 40, s) * (1 - smooth(marks.bodyEnd - 50, marks.bodyEnd - 12, s));
    return maxTurn * env * Math.sin((2 * Math.PI * (s - s0)) / st.curveWave);
  };
  return new Track({ length: marks.end, heading, marks });
}
