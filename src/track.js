import * as THREE from 'three';

// One smooth centerline from the start line (in front of the creature's open
// mouth) up the creature's back, round and down its coiled tail, and out past
// the tip. Everything — the car, the camera, every tile, every checkpoint — is
// placed by DISTANCE ALONG IT (s), so nothing can ever be off the track.
//
// The line is grown from two profiles: how sharply it turns at each s
// (curvature = 1 / turn radius, + = left) and how high it is (elevation).
// Each small step moves DS along the slope, so s is exactly the distance
// traveled, uphill and down. Positions are tabulated every DS meters and
// interpolated.
//
// Local frame at any s: x = LEFT of travel, y = UP from the tunnel floor
// (tilted with the slope), z = forward. (Left, not right, keeps the frame
// right-handed so tiles placed in it keep their faces.) The floor never
// banks sideways: on the coil the world swings past, it doesn't roll over.
const DS = 0.25;

export class Track {
  constructor({ length, curvature, elevation = () => 0, marks }) {
    this.length = length;
    this.marks = marks;
    const n = Math.ceil(length / DS) + 2;
    this.n = n;
    this.px = new Float64Array(n);
    this.py = new Float64Array(n);
    this.pz = new Float64Array(n);
    this.ph = new Float64Array(n); // heading
    this.pp = new Float64Array(n); // pitch (+ = nose up)
    let x = 0, z = 0, h = 0;
    for (let i = 0; i < n; i++) {
      const s = i * DS;
      const y = elevation(s);
      this.px[i] = x; this.py[i] = y; this.pz[i] = z; this.ph[i] = h;
      this.pp[i] = Math.asin(Math.max(-0.95, Math.min(0.95, (elevation(s + DS / 2) - elevation(s - DS / 2)) / DS)));
      // one step: turn by the curvature at the step's middle, then move along
      // the average heading, as far sideways as the slope leaves room for
      const h1 = h + curvature(s + DS / 2) * DS;
      const rise = elevation(s + DS) - y;
      const flat = Math.sqrt(Math.max(0, DS * DS - rise * rise));
      const hm = (h + h1) / 2;
      x += Math.sin(hm) * flat;
      z += Math.cos(hm) * flat;
      h = h1;
    }
  }

  _at(s) {
    const f = Math.min(Math.max(s, 0), (this.n - 1) * DS) / DS;
    const i = Math.min(this.n - 2, Math.floor(f));
    return [i, f - i];
  }

  heading(s) {
    const [i, f] = this._at(s);
    return this.ph[i] + (this.ph[i + 1] - this.ph[i]) * f;
  }

  pitch(s) {
    const [i, f] = this._at(s);
    return this.pp[i] + (this.pp[i + 1] - this.pp[i]) * f;
  }

  // height of the tunnel floor's center line above the ground
  elevation(s) {
    const [i, f] = this._at(s);
    return this.py[i] + (this.py[i + 1] - this.py[i]) * f;
  }

  // 1/turn-radius; sign: + turns left
  curvature(s) {
    return (this.heading(s + 0.5) - this.heading(s - 0.5));
  }

  // centerline point; beyond either end it carries straight on (level)
  _center(s, out) {
    const end = (this.n - 1) * DS;
    const [i, f] = this._at(s);
    out.x = this.px[i] + (this.px[i + 1] - this.px[i]) * f;
    out.y = this.py[i] + (this.py[i + 1] - this.py[i]) * f;
    out.z = this.pz[i] + (this.pz[i + 1] - this.pz[i]) * f;
    const over = s < 0 ? s : s > end ? s - end : 0;
    if (over) {
      const h = this.heading(s);
      out.x += Math.sin(h) * over;
      out.z += Math.cos(h) * over;
    }
    return out;
  }

  // local (x = left, y = up from the floor) at distance s → world position
  toWorld(s, lx, y, out = new THREE.Vector3()) {
    this._center(s, out);
    const h = this.heading(s), p = this.pitch(s);
    const sh = Math.sin(h), ch = Math.cos(h), sp = Math.sin(p), cp = Math.cos(p);
    // left = (cos h, 0, −sin h); up (tilted back on a climb) = (−sin p·sin h, cos p, −sin p·cos h)
    out.x += ch * lx - sp * sh * y;
    out.y += cp * y;
    out.z += -sh * lx - sp * ch * y;
    return out;
  }

  // the direction of travel at s (a unit vector, uphill on a climb)
  forward(s, out = new THREE.Vector3()) {
    const h = this.heading(s), p = this.pitch(s);
    return out.set(Math.cos(p) * Math.sin(h), Math.sin(p), Math.cos(p) * Math.cos(h));
  }

  // puts an Object3D at distance s, facing along the track (and up the slope)
  frame(s, obj) {
    this._center(s, obj.position);
    obj.rotation.order = 'YXZ'; // turn, then tip nose-up
    obj.rotation.set(-this.pitch(s), this.heading(s), 0);
    return obj;
  }
}

const smooth = (a, b, x) => {
  const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// The stegosaurus course, as the creature is shaped (see config.js, stego):
//   start → the mouth (on the ground) → a short flat neck → THE CLIMB up the
//   arched back to the hips, the highest point → a short run along the top →
//   THE TAIL, curled up: it coils down round and round, tight at the top and
//   loosening as it drops, until it uncurls into a straight tip on the ground
//   → the finish just past the tip.
// The coil turns left; its loops widen as they go, so each loop wraps around
// the ones above it and the track never runs into itself (smoke-tested).
export const SKULL_K = 1.45; // the skull is a size up from the body (stego.js uses this too)

// How much track the head covers, from the mouth back to where the neck's
// A-frame takes over (its first ring sits just inside the back of the skull).
// The small head is a 2-tile box; the big one (two tiles a wall and up) is a
// skull `across + 1` tiles long, so it grows with the tunnel.
export function skullLength(st) {
  const N = st.across ?? 1;
  return N === 1 ? 2 * st.tile * SKULL_K : (N + 2) * st.tile - 0.4;
}

export function stegoTrack(cfg) {
  const st = cfg.stego;
  const marks = { start: 0, mouth: 14 };
  marks.climb = marks.mouth + skullLength(st) + st.neck;        // the back starts to rise
  marks.hips = marks.climb + st.climb;                          // the top
  marks.coilStart = marks.hips + st.tailBase;                   // the tail starts to curl
  const R0 = st.coilTight, R1 = st.coilLoose, rin = st.curlIn, rout = st.curlOut;
  // the two easing stretches turn about rin/2R0 and rout/2R1 between them;
  // the coil makes up the rest of the loops. With the radius growing steadily
  // from R0 to R1 over a length L, the coil turns L·ln(R1/R0)/(R1−R0).
  const coilTurn = 2 * Math.PI * st.tailLoops - rin / (2 * R0) - rout / (2 * R1);
  const L = (coilTurn * (R1 - R0)) / Math.log(R1 / R0);
  marks.coilTop = marks.coilStart + rin;
  marks.coilBottom = marks.coilTop + L;
  marks.coilEnd = marks.coilBottom + rout;                      // uncurled: straight from here
  marks.bodyEnd = marks.coilEnd + st.tailTip;                   // the tip of the tail
  marks.finish = marks.bodyEnd + 4;
  marks.end = marks.finish + 50;

  // the neck swings the body off to one side as it starts to climb, so from
  // the pick screen the arched back and its plates rise BESIDE the head
  // instead of hiding straight behind it (sin² spread: turns neckTurn in all)
  const n0 = marks.mouth + skullLength(st), n1 = marks.climb + 50;
  const neckK = (THREE.MathUtils.degToRad(st.neckTurn) * 2) / (n1 - n0);
  const curvature = (s) => {
    if (s > n0 && s < n1) return neckK * Math.sin((Math.PI * (s - n0)) / (n1 - n0)) ** 2;
    if (s < marks.coilStart || s > marks.coilEnd) return 0;
    if (s < marks.coilTop) return smooth(marks.coilStart, marks.coilTop, s) / R0;
    if (s < marks.coilBottom) return 1 / (R0 + ((R1 - R0) * (s - marks.coilTop)) / L);
    return (1 - smooth(marks.coilBottom, marks.coilEnd, s)) / R1;
  };
  // up the back with a smooth start and a rounded top; then down the coil,
  // dropping steepest early in the first loop (a roller-coaster first drop,
  // which also puts plenty of air between that loop and the tail above it)
  // and easing gently onto the ground as the tail uncurls.
  // (1−u)^k·(1+k·u) is flat at both ends and steepest 1/k of the way down
  // (k = stego.firstDrop: bigger drops harder at the start of the coil).
  const P = st.height, K = st.firstDrop ?? 5;
  const down = marks.coilEnd - marks.hips;
  const elevation = (s) => {
    // the climb rises quickly off the neck to the shoulders, then keeps on
    // more gently up to the hips: 1 − (1−u)^2.5·(1+2.5u), flat at both ends
    if (s <= marks.hips) {
      const u = Math.max(0, (s - marks.climb) / (marks.hips - marks.climb));
      return P * (1 - (1 - u) ** 2.5 * (1 + 2.5 * u));
    }
    const u = Math.min(1, (s - marks.hips) / down);
    return P * (1 - u) ** K * (1 + K * u);
  };
  return new Track({ length: marks.end, curvature, elevation, marks });
}

// Rises from 0 to 1 over `len` meters from `from`, at a steady slope but for an
// eased stretch `e` long at either end.
export function slope(s, from, len, e) {
  const x = Math.min(len, Math.max(0, s - from)), g = 1 / (len - e);
  if (x < e) return (g * x * x) / (2 * e);
  if (x > len - e) return 1 - (g * (len - x) ** 2) / (2 * e);
  return g * (x - e / 2);
}

// The barn course (see config.js, barn): start → a straight ramp up to the
// window under the roof → round and down inside, a storey at a time, by the road
// in the config → out of the big doors, flat on the ground → the finish.
//   marks: mouth = the foot of the ramp; window; door; drops = [[from, to], …],
//          the ways down
export function barnTrack(cfg) {
  const b = cfg.barn, marks = { start: 0, mouth: 14 };
  marks.window = marks.mouth + b.ramp;
  const bends = []; // [from, to, curvature]
  let at = marks.window;
  for (const [way, size, R] of b.road) {
    if (way === 'straight') { at += size; continue; }
    const len = THREE.MathUtils.degToRad(size) * R + b.bendEase; // (the eased ends turn half as much)
    bends.push([at, (at += len), (way === 'left' ? 1 : -1) / R]);
  }
  marks.door = marks.bodyEnd = at;
  marks.finish = marks.door + b.runway;
  marks.end = marks.finish + 50;
  marks.drops = b.drops.map((d) => [marks.window + d, marks.window + d + b.dropLength]);
  const curvature = (s) => {
    for (const [from, to, k] of bends) if (s > from && s < to) return k * Math.min(1, (s - from) / b.bendEase, (to - s) / b.bendEase);
    return 0;
  };
  const storey = b.storey * b.tile, top = storey * (b.storeys - 1);
  const elevation = (s) => {
    if (s <= marks.window) return top * slope(s, marks.mouth, b.ramp, 14);
    let y = top;
    for (const [from, to] of marks.drops) y -= storey * slope(s, from, to - from, 9);
    return Math.abs(y) < 1e-9 ? 0 : y;
  };
  return new Track({ length: marks.end, curvature, elevation, marks });
}

// The race track (see config.js, oval): a big ellipse, driven once round, turning
// left all the way. He starts half way along one of its long sides, a little before
// the line, and finishes as he comes back over it. Both long sides have a short
// straight bit in the middle, so the start is as straight as the other levels', and
// the two halves still meet. Past the finish he rolls on into a second lap.
//   marks: mouth = just past the start line; lap = once round (m)
export function ovalTrack(cfg) {
  const o = cfg.oval, a = o.long, b = o.wide, before = o.straight * 0.44, after = o.straight - before;
  // round the ellipse in tiny steps: how far along, and how sharply it bends there
  const N = 4000, at = new Float64Array(N + 1), bend = new Float64Array(N + 1);
  for (let i = 0, was = 0; i <= N; i++) {
    const q = (i / N) * Math.PI * 2, fast = Math.hypot(a * Math.cos(q), b * Math.sin(q)); // (q = 0: the middle of a long side)
    bend[i] = (a * b) / fast ** 3;
    at[i] = i ? at[i - 1] + ((fast + was) / 2) * ((Math.PI * 2) / N) : 0;
    was = fast;
  }
  const round = at[N], lap = round + 2 * o.straight;
  const on = (d) => { // the bend, d meters round the ellipse
    let lo = 0, hi = N;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (at[mid] <= d) lo = mid; else hi = mid; }
    return bend[lo] + ((bend[hi] - bend[lo]) * (d - at[lo])) / (at[hi] - at[lo]);
  };
  const curvature = (s) => {
    let d = ((s % lap) + lap) % lap;
    if (d < after || d > lap - before) return 0;
    d -= after;
    if (d < round / 2) return on(d);
    if (d < round / 2 + o.straight) return 0; // (the far side's straight bit)
    return on(d - o.straight);
  };
  const marks = { start: 0, mouth: 14, line: o.line, lap };
  marks.finish = marks.bodyEnd = lap + o.line;
  marks.end = marks.finish + 50;
  return new Track({ length: marks.end, curvature, marks });
}
