import * as THREE from 'three';

// The intro: the creature comes alive before every ride. Pure numbers — no
// drawing, no sound, no clock of its own — so the smoke test can run it
// start to finish, skip it at every moment, and check where the camera goes.
// The game (main.js) steps it with its own clock and acts on what it says.
//
// Times, in seconds from the moment the ride was chosen (all in config.js, intro):
//   0 ─ hold ─ fly0 ─ fly ─ roar0 ─ roar ─ lower0 ─ lower ─ end → the swoop
//   hold:  the trap door swallows the other vehicle; the camera holds still
//   fly:   the camera rises and arcs out to see the whole creature
//   roar:  mouth wide, head rearing and shaking, a rainbow wave sets off down
//          the body; the camera keeps sweeping round
//   lower: the camera dives in to the head while the mouth opens wide, then
//          the head comes down until the lower jaw lies on the floor
//   end:   the ride pose. The game swoops the camera down behind the vehicle.

const smooth = (a, b, x) => {
  const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// the head's pose: lift = how far it's raised (degrees; 0 = down on the
// floor), mouth 0 = shut … 1 = wide open, shake = a turn side to side (radians)
export const restPose = (cfg) => ({ lift: cfg.intro.headUp, mouth: 0, shake: 0 });
export const RIDE_POSE = Object.freeze({ lift: 0, mouth: 1, shake: 0 });

export function introTimes(cfg, hold) {
  const c = cfg.intro;
  const fly0 = hold, roar0 = fly0 + c.fly, lower0 = roar0 + c.roar, end = lower0 + c.lower;
  return { hold, fly0, roar0, lower0, end, skipFrom: fly0 + c.skipAfter, wave: roar0 + 0.2, up: c.headUp, rear: c.roarUp };
}

// where the head is at time t
export function headAt(t, T) {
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
  if (t < T.end) {
    const a = t - T.lower0, dur = T.end - T.lower0;
    // the mouth opens wide first, then the head comes down and settles softly
    const down = smooth(0.3 * dur, dur, a);
    return { lift: T.up * (1 - down), mouth: smooth(0, 0.45 * dur, a), shake: 0 };
  }
  return { ...RIDE_POSE };
}

// how far the fog is pushed back (0 = the ride's, 1 = the intro's far view)
export function fogAt(t, T) {
  return smooth(T.fly0, T.fly0 + 0.6 * (T.roar0 - T.fly0), t) * (1 - smooth(T.lower0, T.lower0 + 0.6 * (T.end - T.lower0), t));
}

// the sound and light cues, by the time they happen
export function cueTimes(T) {
  return [['fly', T.fly0], ['roar', T.roar0], ['wave', T.wave], ['open', T.lower0], ['thud', T.end - 0.05], ['done', T.end]];
}

// ---- the camera's path -----------------------------------------------------
// A smooth curve through a few key places, each with its time:
//   from the pick screen's view → a little back → up and out to one side of
//   the creature's front → sweeping across to the other side as it roars →
//   in front of the head, looking at it and the vehicle waiting below.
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

export function planIntro(track, cfg, from, hold) {
  const T = introTimes(cfg, hold);
  const m = track.marks, c = cfg.intro;
  const F = creatureFrame(track);
  // the camera swings round a point between the head and the creature's
  // middle, looking toward the head: an upright phone can't take in the whole
  // length side-on, so the head sits low on the screen with the plated back
  // and the coiled tail rising up behind it
  const pivot = F.head.clone().lerp(F.mid, 0.35);
  const around = (deg, R, h) => {
    const d = F.axis.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(deg));
    return pivot.clone().addScaledVector(d, R).setY(h);
  };
  const toward = (k, y) => F.head.clone().lerp(F.mid, k).setY(y);
  const S = F.size.z / 234; // (sized for the stegosaurus; scales with a longer creature)
  const pos = [
    { t: 0, p: from.pos.clone() },
    { t: T.hold, p: from.pos.clone(), still: true }, // holds still for the trap door
    { t: T.roar0, p: around(c.arc, 82 * S, 29 * S) },   // up and round: the plates rise beside the head
    { t: T.lower0, p: around(c.arc * 0.4, 62 * S, 21 * S) }, // pushing in while it roars
    // in front of the head and a little to one side, looking at the mouth
    // with the vehicle in front of it
    { t: T.end, p: track.toWorld(m.start - 13, 5, 8.5) },
  ];
  const look = [
    { t: 0, p: from.look.clone() },
    { t: T.hold, p: from.look.clone(), still: true },
    { t: T.roar0, p: toward(0.05, 6) },
    { t: T.lower0, p: toward(0.02, 5) },
    { t: T.end, p: track.toWorld(m.mouth - 3, 0, 3.2) },
  ];
  return {
    T,
    frame: F,
    keys: { pos, look },
    cam(t, outPos, outLook) {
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
// `skipFrom` (so the taps that picked his vehicle can't skip it); after that,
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
