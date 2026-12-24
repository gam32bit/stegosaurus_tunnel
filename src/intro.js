import * as THREE from 'three';

// The intro: the creature comes alive before every ride. Pure numbers — no
// drawing, no sound, no clock of its own — so the smoke test can run it
// start to finish, skip it at every moment, and check where the camera goes.
// The game (main.js) steps it with its own clock and acts on what it says.
//
// Times, in seconds from the moment the ride was chosen (all in config.js, intro):
//   0 ─ hold ─ fly0 ─ fly ─ roar0 ─ roar ─ lower0 ─ lower ─ end → the swoop
//   hold:  the picked level's name is up; the camera holds still
//   fly:   the camera rises and goes once all the way round the creature, far
//          enough off to fit the whole of it on this screen, while it wags its tail
//   roar:  mouth wide, head rearing and shaking, a rainbow wave sets off down
//          the body; the camera, back in front of the head, pushes in
//   lower: the camera dives in to the head while the mouth opens wide, then
//          the head comes down until the lower jaw lies on the floor
//   end:   the ride pose. The game swoops the camera down behind the vehicle.

const smooth = (a, b, x) => {
  const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// the head's pose: lift = how far it's raised (degrees; 0 = down on the
// floor), mouth 0 = shut … 1 = wide open, shake = a turn side to side (radians).
// rear is the race track's statue: 0 = on all fours … 1 = up on its hind legs
export const restPose = (cfg) => ({ lift: cfg.intro.headUp, mouth: 0, shake: 0, rear: 0 });
export const RIDE_POSE = Object.freeze({ lift: 0, mouth: 1, shake: 0, rear: 0 });

export function introTimes(cfg, hold) {
  const c = cfg.intro;
  const fly0 = hold, roar0 = fly0 + c.circle, lower0 = roar0 + c.roar, end = lower0 + c.lower;
  return { hold, fly0, roar0, lower0, end, skipFrom: fly0 + c.skipAfter, wave: roar0 + 0.2, up: c.headUp, rear: c.roarUp };
}

// The statue is a lot heavier than a head: it starts up a moment before it neighs, just
// as the camera gets there, stays up all through it, and comes down before the camera leaves
const rearAt = (t, T) => smooth(T.roar0 - 0.45, T.roar0 + 0.3, t) * (1 - smooth(T.lower0 + 0.05, T.lower0 + 0.65, t));

// where the head is at time t
export const headAt = (t, T) => (t < T.end ? { ...headPose(t, T), rear: rearAt(t, T) } : { ...RIDE_POSE });
function headPose(t, T) {
  if (t < T.roar0) return { lift: T.up, mouth: 0, shake: 0 };
  if (t < T.lower0) {
    const a = t - T.roar0, dur = T.lower0 - T.roar0;
    const open = smooth(0, 0.2, a) * (1 - smooth(dur - 0.4, dur, a)); // opens fast, shuts at the end
    const chatter = 0.12 * Math.sin(a * Math.PI * 2 * 6) * open;     // the jaw trembles with the roar
    const rear = smooth(0, 0.3, a) * (1 - smooth(dur - 0.5, dur, a)); // rears up as it roars
    return {
      lift: T.up + (T.rear - T.up) * rear,
      mouth: THREE.MathUtils.clamp(0.85 * open + chatter, 0, 1),
      shake: 0.075 * Math.sin(a * Math.PI * 2 * 3.2) * open,
    };
  }
  const a = t - T.lower0, dur = T.end - T.lower0;
  // the mouth opens wide first, then the head comes down and settles softly
  const down = smooth(0.3 * dur, dur, a);
  return { lift: T.up * (1 - down), mouth: smooth(0, 0.45 * dur, a), shake: 0 };
}

// how far the fog is pushed back (0 = the ride's, 1 = the intro's far view)
export function fogAt(t, T) {
  return smooth(T.fly0, T.fly0 + 0.2 * (T.roar0 - T.fly0), t) * (1 - smooth(T.lower0, T.lower0 + 0.6 * (T.end - T.lower0), t));
}

// the sound and light cues, by the time they happen
export function cueTimes(T) {
  return [['fly', T.fly0], ['roar', T.roar0], ['wave', T.wave], ['open', T.lower0], ['thud', T.end - 0.05], ['done', T.end]];
}

// ---- the camera's path -----------------------------------------------------
// First once round the creature (circle(), below), then a smooth curve through
// a few key places, each with its time: facing the head as it roars → pushing
// in → in front of the head, looking at it and the vehicle waiting below.
// (cubic Hermite through the keys, like Catmull-Rom but with real times, so
// the camera eases in and out instead of lurching)
function hermite(keys, t, out) {
  const n = keys.length;
  if (t <= keys[0].t) return out.copy(keys[0].p);
  if (t >= keys[n - 1].t) return out.copy(keys[n - 1].p);
  let i = 0;
  while (keys[i + 1].t < t) i++;
  const a = keys[i], b = keys[i + 1], dt = b.t - a.t, u = (t - a.t) / dt;
  const slope = (j) => {
    if (j === 0 || j === n - 1 || keys[j].still) return new THREE.Vector3(); // start and stop at rest
    return keys[j + 1].p.clone().sub(keys[j - 1].p).divideScalar(keys[j + 1].t - keys[j - 1].t);
  };
  const ma = slope(i).multiplyScalar(dt), mb = slope(i + 1).multiplyScalar(dt);
  const u2 = u * u, u3 = u2 * u;
  return out.copy(a.p).multiplyScalar(2 * u3 - 3 * u2 + 1)
    .addScaledVector(ma, u3 - 2 * u2 + u)
    .addScaledVector(b.p, -2 * u3 + 3 * u2)
    .addScaledVector(mb, u3 - u2);
}

// The creature's middle and the direction from it to its head, from the track
// (so the same flight works for any creature's shape).
export function creatureFrame(track) {
  const m = track.marks, p = new THREE.Vector3();
  const lo = new THREE.Vector3(Infinity, Infinity, Infinity), hi = lo.clone().negate();
  for (let s = m.mouth; s <= m.bodyEnd; s += 2) { track.toWorld(s, 0, 0, p); lo.min(p); hi.max(p); }
  const mid = lo.clone().add(hi).multiplyScalar(0.5);
  const head = track.toWorld(m.mouth + 6, 0, 3);
  const axis = new THREE.Vector3(head.x - mid.x, 0, head.z - mid.z).normalize();
  return { mid, head, axis, size: hi.clone().sub(lo) };
}

// Where to stand to see ALL of the creature from any side: for each direction
// round it (STEPS of them), the spot to look at and how far back to be so that
// every point of `outline` lands inside the screen. The screen's shape matters
// a lot: side-on, an upright phone has to back off much further than one lying
// on its side. Smoothed round the circle so the camera glides.
const STEPS = 72;
export function fitCircle(outline, view, cfg) {
  const tanV = Math.tan(THREE.MathUtils.degToRad(view.fov / 2)) * cfg.intro.circleFill, tanH = tanV * view.aspect;
  const up = THREE.MathUtils.degToRad(cfg.intro.circleUp), cu = Math.cos(up), su = Math.sin(up);
  const box = new THREE.Box3().setFromPoints(outline);
  const mid = box.getCenter(new THREE.Vector3());
  const back = new THREE.Vector3(), right = new THREE.Vector3(), over = new THREE.Vector3(), q = new THREE.Vector3();
  const axes = (i) => { // the camera's own directions when it stands at step i
    const a = (i / STEPS) * Math.PI * 2;
    back.set(Math.sin(a) * cu, su, Math.cos(a) * cu);  // from the creature to the camera
    right.set(Math.cos(a), 0, -Math.sin(a));
    over.crossVectors(back, right);
  };
  const need = (look) => { // how far back from `look` for everything to fit
    let d = 0;
    for (const p of outline) {
      q.subVectors(p, look);
      d = Math.max(d, q.dot(back) + Math.max(Math.abs(q.dot(right)) / tanH, Math.abs(q.dot(over)) / tanV));
    }
    return d;
  };
  const looks = [], dists = [];
  for (let i = 0; i < STEPS; i++) {
    axes(i);
    const look = mid.clone();
    for (let pass = 0; pass < 6; pass++) { // shift the aim until the creature sits in the middle
      const d = need(look);
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const p of outline) {
        q.subVectors(p, look);
        const z = d - q.dot(back), x = q.dot(right) / z, y = q.dot(over) / z;
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      }
      look.addScaledVector(right, ((x0 + x1) / 2) * d).addScaledVector(over, ((y0 + y1) / 2) * d);
    }
    looks.push(look);
  }
  const round = (list, zero, add) => list.map((_, i) => { // a soft average over ±20° of the circle
    let sum = zero(), n = 0;
    for (let k = -4; k <= 4; k++) { const w = 5 - Math.abs(k); sum = add(sum, list[(i + k + STEPS) % STEPS], w); n += w; }
    return [sum, n];
  });
  const softLooks = round(looks, () => new THREE.Vector3(), (a, v, w) => a.addScaledVector(v, w)).map(([v, n]) => v.divideScalar(n));
  softLooks.forEach((look, i) => { axes(i); dists.push(need(look)); });
  const softDists = round(dists, () => 0, (a, v, w) => a + v * w).map(([v, n]) => v / n);
  const spare = Math.max(1, ...softDists.map((d, i) => dists[i] / d)); // never closer than it needs to be
  // at any angle a (radians, 0 = the camera out along +z): where to be, where to look
  return (a, outPos, outLook) => {
    const f = ((((a / (Math.PI * 2)) % 1) + 1) % 1) * STEPS, i = Math.floor(f) % STEPS, j = (i + 1) % STEPS, k = f - Math.floor(f);
    outLook.lerpVectors(softLooks[i], softLooks[j], k);
    const d = (softDists[i] + (softDists[j] - softDists[i]) * k) * spare;
    outPos.set(outLook.x + Math.sin(a) * cu * d, outLook.y + su * d, outLook.z + Math.cos(a) * cu * d);
    return d;
  };
}

// The stegosaurus's views: for the roar the camera is in front of the head, a
// little to one side, so the head is big and low on the screen with the plated
// back rising behind it.
export function stegoViews(track) {
  const F = creatureFrame(track), pivot = F.head.clone().lerp(F.mid, 0.35);
  const S = F.size.z / 234; // (sized for the stegosaurus; scales with a longer creature)
  const around = (deg, R, h) => {
    const d = F.axis.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(deg));
    return pivot.clone().addScaledVector(d, R).setY(h);
  };
  const toward = (k, y) => F.head.clone().lerp(F.mid, k).setY(y);
  return {
    frame: F,
    roar: { pos: around(14, 88 * S, 27 * S), look: toward(0.05, 8) },
    roarIn: { pos: around(6, 68 * S, 21 * S), look: toward(0.02, 7) },
  };
}

// The barn's: up level with the roof, in front, for the rooster on top of it to
// crow.
export function barnViews({ plan: P }) {
  const v = (x, y, z) => new THREE.Vector3(x, y, P.front + z);
  return {
    frame: { mid: v(0, P.ridge / 2, P.Z / 2) },
    roar: { pos: v(46, 40, -78), look: v(0, 42, 4) },
    roarIn: { pos: v(17, 56, -36), look: v(0, P.ridge + 5, 6) },
  };
}

// The race track's: in front of the statue, low down, looking up at it as it rears.
export function ovalViews(cfg) {
  const { x, z } = cfg.oval.statue, v = (dx, y, dz) => new THREE.Vector3(x + dx, y, z + dz);
  return {
    frame: { mid: new THREE.Vector3(cfg.oval.wide, 0, 0), back: 0.7, turned: [0.3, 0.68, 0.92] },
    roar: { pos: v(-2, 11, -56), look: v(-2, 16, 2) },
    roarIn: { pos: v(-1, 9, -43), look: v(-3, 19, 3) },
    // …and back to him under the arch, between the horses
    home: { when: 0.62, pos: new THREE.Vector3(0, 6.5, cfg.oval.line + 8), look: new THREE.Vector3(-3, 5, cfg.oval.line + 60) },
  };
}

// `view`: this screen, { fov (degrees, top to bottom), aspect (width / height) }.
// `outline`: points all over the creature (stegoOutline), all of which stay on
// the screen on the way round.
// `views`: where the camera stands for the roar and as the way in comes down, and
// which way round the creature is: worked out from the track for the stegosaurus
// (stegoViews), or a level's own (barnViews, ovalViews). `home`, if there is one, is
// somewhere to go by on the way back to him (when: how far through that, 0..1).
export function planIntro(track, cfg, from, hold, view, outline, views = stegoViews(track)) {
  const T = introTimes(cfg, hold);
  const F = views.frame;
  const pos = [
    { t: T.roar0, p: views.roar.pos, still: true },
    { t: T.lower0, p: views.roarIn.pos }, // pushing in while it roars
    // in front of the head and a little to one side, looking at the mouth
    // with the vehicle in front of it
    { t: T.end, p: track.toWorld(track.marks.start - 13, 5, 8.5) },
  ];
  const look = [
    { t: T.roar0, p: views.roar.look, still: true },
    { t: T.lower0, p: views.roarIn.look },
    { t: T.end, p: track.toWorld(track.marks.mouth - 3, 0, 3.2) },
  ];

  if (views.home) for (const [list, p] of [[pos, views.home.pos], [look, views.home.look]]) list.splice(2, 0, { t: T.lower0 + (T.end - T.lower0) * views.home.when, p });

  // ---- once round the creature. The camera's angle round it goes from where
  // the pick screen left it, a full turn, to where the roar is seen from. At
  // the two ends it's close by the head; in between it's out on the big circle
  // that fits the whole creature (`out` blends from one to the other).
  const big = fitCircle(outline, view, cfg);
  const angle = (p) => Math.atan2(p.x - F.mid.x, p.z - F.mid.z), radius = (p) => Math.hypot(p.x - F.mid.x, p.z - F.mid.z);
  const a0 = angle(from.pos), r0 = radius(from.pos), r1 = radius(pos[0].p);
  let da = angle(pos[0].p) - a0;
  da -= Math.round(da / (Math.PI * 2)) * Math.PI * 2; // (the roar's angle is a few degrees off the start's)
  const turn = Math.PI * 2 + da;
  const EASE = 0.22; // speeds up over the first bit of the trip, slows down over the last
  const along = (u) => (u < EASE ? (u * u) / (2 * EASE) : u > 1 - EASE ? 1 - EASE - (1 - u) ** 2 / (2 * EASE) : u - EASE / 2) / (1 - EASE);
  // when it's all the way out, and when it starts back in (0..1 of the trip). turned:
  // …and if it turns its head at times of its own, when it's done turning to the middle
  // of the creature, and when it starts and finishes turning to where the roar will be
  const { away = 0.3, back = 0.74, turned = null } = F;
  // (from the start line it looks at something close by: the same way, but as far off as the rest)
  const ahead = from.look.clone().sub(from.pos).setLength(80).add(from.pos);
  const nearP = new THREE.Vector3(), nearL = new THREE.Vector3();
  const circle = (t, outPos, outLook) => {
    const u = THREE.MathUtils.clamp((t - T.fly0) / (T.roar0 - T.fly0), 0, 1);
    const k = along(u), a = a0 + turn * k, out = smooth(0, away, u) * (1 - smooth(back, 1, u));
    const r = r0 + (r1 - r0) * k;
    nearP.set(F.mid.x + Math.sin(a) * r, from.pos.y + (pos[0].p.y - from.pos.y) * k, F.mid.z + Math.cos(a) * r);
    if (turned) nearL.copy(u < 0.5 ? ahead : look[0].p); else nearL.lerpVectors(from.look, look[0].p, k);
    big(a, outPos, outLook);
    outPos.lerpVectors(nearP, outPos, out);
    outLook.lerpVectors(nearL, outLook, turned ? smooth(0, turned[0], u) * (1 - smooth(turned[1], turned[2], u)) : out);
    return out;
  };
  return {
    T,
    frame: F,
    circle,
    cam(t, outPos, outLook) {
      if (t < T.roar0) { circle(t, outPos, outLook); return outPos; } // (still while it holds)
      hermite(pos, t, outPos);
      hermite(look, t, outLook);
      // the ground shakes a little while it roars
      const a = t - T.roar0;
      if (a > 0 && a < T.lower0 - T.roar0) {
        const k = 0.35 * Math.sin(Math.PI * a / (T.lower0 - T.roar0));
        outPos.x += k * Math.sin(a * 41); outPos.y += k * Math.sin(a * 37 + 1); outPos.z += k * Math.sin(a * 29 + 2);
      }
      return outPos;
    },
    head: (t) => headAt(t, T),
    fog: (t) => fogAt(t, T),
    cues: cueTimes(T),
  };
}

// The intro's clock: what the game steps each frame. Taps are ignored until
// `skipFrom` (so the taps that picked the level can't skip it); after that,
// one tap jumps to the end. Returns the cues that fired this step.
export class IntroClock {
  constructor(plan) {
    this.plan = plan;
    this.t = 0;
    this.skipped = false;
    this.done = false;
  }

  // a tap during the intro: true if it skipped
  tap() {
    if (this.done || this.t < this.plan.T.skipFrom) return false;
    this.skipped = true;
    this.t = this.plan.T.end;
    return true;
  }

  step(dt) {
    if (this.done) return [];
    const t0 = this.t;
    if (this.skipped) {
      this.done = true;
      return ['skip', 'done']; // nothing in between plays
    }
    this.t += dt;
    const fired = this.plan.cues.filter(([, at]) => at > t0 && at <= this.t).map(([name]) => name);
    if (this.t >= this.plan.T.end) { this.done = true; if (!fired.includes('done')) fired.push('done'); }
    return fired;
  }

  get head() { return this.plan.head(this.t); }
  get fog() { return this.plan.fog(this.t); }
}
