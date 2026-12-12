import * as THREE from 'three';
import { TileSet, place, seeded, colorPicker, TILE, WARM, COOL } from '../tiles.js';
import { SKULL_K } from '../track.js';

// The stegosaurus — not the flat one on the rug any more, but the one it is
// in a kid's head. The ride tunnel is still the rug's A-frame of square tiles
// (so it fits the car exactly as before), but around it:
//   - the back ARCHES up from a low head to the hips, ~24 m in the air;
//   - a deep BELLY hangs under the body between the legs, so from outside
//     it is a big, deep-chested animal, not a hose;
//   - HUGE diamond PLATES stand in two staggered rows along the spine —
//     small at the neck, towering over the hips, shrinking down the tail;
//   - four PILLAR LEGS reach the ground, the back ones much longer;
//   - the TAIL curls round and round down to the ground, and ends in four
//     big SPIKES (the "thagomizer") that he drives out between.
// Plates are warm colors (yellow/orange/red/pink) and the body cool
// (blue/teal/sky/purple), so the outline reads from far off.
//
// The head hangs on a hinge at the back of the skull, at floor level, and
// the upper jaw on its own hinge, so the intro (intro.js) can pose them: while
// he waits, the head is up and the mouth shut; it roars, then opens wide and
// lowers its head until the lower jaw lies flat on the floor for him to drive
// over. That last pose — lift 0, mouth 1 — is the ride pose, exactly as the
// head was built before it could move.

const D = THREE.MathUtils.degToRad;
const SQRT3_2 = Math.sqrt(3) / 2;
const HEAD_K = SKULL_K;     // the skull is a size up from the neck
const MOUTH_OPEN = D(4);   // upper jaw tilt: ~4° is open wide, −26° is shut
const MOUTH_SHUT = D(-26);

// The tunnel's cross-section — the rider uses this to keep the car inside.
export function stegoShape(cfg) {
  const T = cfg.stego.tile, lean = D(cfg.stego.lean);
  const b = T * Math.cos(lean), H = T * Math.sin(lean); // b = half-width at the floor
  return { T, lean, b, H, halfWidthAt: (y) => Math.max(0, b * (1 - y / H)) };
}

const fract = (x) => x - Math.floor(x);
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// Where the big pieces go, as pure numbers (the smoke test checks them
// against the track: no leg may stand where the coiled tail runs).
//   plate(s): how tall the back plate at s is
//   belly(s): how far the belly hangs below the tunnel floor at s
//   legs: [{ s, side, w, top }] — top = how high the leg reaches
export function stegoPlan(track, cfg) {
  const st = cfg.stego, m = track.marks;
  const big = st.plates, bodyStart = m.mouth + 2 * st.tile * SKULL_K;
  const plate = (s) => {
    if (s < m.coilStart) return 2 + (big - 2) * smooth(bodyStart + 4, m.hips - 30, s);
    return Math.max(1.2, big * Math.exp(-(s - m.coilStart) / 32)); // shrinking fast down the tail
  };
  const sF = m.climb + 0.3 * (m.hips - m.climb), sH = m.hips - 18;
  const belly = (s) => {
    const bump = smooth(sF - 30, sF + 10, s) * (1 - smooth(sH, m.coilStart + 6, s));
    return Math.max(0, Math.min(st.belly * bump, track.elevation(s) - 2.2)); // never touching the ground
  };
  const legs = [];
  for (const [s, w] of [[sF, 5.2], [sH, 7]])
    for (const side of [1, -1]) legs.push({ s, side, w, top: track.elevation(s) });
  return { plate, belly, legs, sF, sH };
}

export function buildStego(scene, track, cfg) {
  const shape = stegoShape(cfg);
  const { T, lean, b, H } = shape;
  const roll = Math.PI / 2 - lean;
  const pick = colorPicker(seeded(11));
  const m = track.marks;

  const root = new THREE.Group();
  root.name = 'stego';
  scene.add(root);
  const sq = new TileSet('sq'), tri = new TileSet('tri');
  const node = (s, parent = root) => {
    const o = new THREE.Object3D();
    track.frame(s, o);
    parent.add(o);
    return o;
  };

  // one ring of the tunnel: two leaning walls and (optionally) a floor tile,
  // scaled by k, `len` long along the track
  const aframe = (nd, k, cl, cr, { len = T, floor = null, stretch = 1, s = 0 } = {}) => {
    const sx = (len / (k * T)) * stretch;
    sq.add(nd, place({ x: (k * b) / 2, y: (k * H) / 2, yaw: Math.PI / 2, roll, size: k * T, sx }), cl, s);
    sq.add(nd, place({ x: -(k * b) / 2, y: (k * H) / 2, yaw: Math.PI / 2, roll: -roll, size: k * T, sx }), cr, s);
    if (floor !== null)
      sq.add(nd, place({ y: 0.02, pitch: -Math.PI / 2, size: T, sx: (2 * k * b * 0.97) / T, sy: (len / T) * stretch }), floor, s);
  };

  // ---- skull: two big rings at the front -----------------------------------
  const Hs = H * HEAD_K, bs = b * HEAD_K, ringLen = T * HEAD_K;
  const skullLen = 2 * ringLen;
  const head = node(m.mouth);
  // the neck hinge: the whole head swings up about the back of the skull,
  // where its floor meets the neck's. `skull` undoes the hinge's offset, so
  // with the hinge at rest every piece sits where it always has.
  const hinge = new THREE.Object3D();
  hinge.position.set(0, 0, skullLen);
  head.add(hinge);
  const skull = new THREE.Object3D();
  skull.position.set(0, 0, -skullLen);
  hinge.add(skull);
  let prev = { l: 0, r: 0, f: 0, p: 0 };
  for (let r = 0; r < 2; r++) {
    const ring = new THREE.Object3D();
    ring.position.z = (r + 0.5) * ringLen;
    skull.add(ring);
    const cl = pick([prev.l]), cr = pick([prev.r, cl]), cf = pick([prev.f, cl, cr]);
    aframe(ring, HEAD_K, cl, cr, { len: ringLen, floor: cf, s: m.mouth + ring.position.z });
    prev = { ...prev, l: cl, r: cr, f: cf };
  }

  // ---- body: the neck onward, the ride-tunnel size all the way ------------
  const plan = stegoPlan(track, cfg);
  const cool = colorPicker(seeded(12), COOL), warm = colorPicker(seeded(13), WARM);
  const bodyStart = m.mouth + skullLen;
  const n = Math.round((m.bodyEnd - bodyStart) / T);
  const segLen = (m.bodyEnd - bodyStart) / n;
  const segs = [];
  const KUP = 1.35; // plates are diamonds stretched a bit taller than wide
  const _M = new THREE.Matrix4(), _R = new THREE.Matrix4(), _S = new THREE.Matrix4();
  // a diamond plate standing on the ridge, `h` tall, leaning out to one side
  const plateAt = (nd, h, side, color, s, inset = 0) => {
    const a = h / (KUP * Math.SQRT2);            // the square tile's side
    const tilt = -side * 0.2;                     // lean out, like the real rows
    const hh = h / 2;
    const m4 = new THREE.Matrix4()
      .makeTranslation(side * (0.25 + Math.sin(0.2) * hh) + side * inset, H - 0.35 + Math.cos(0.2) * hh, 0)
      .multiply(_R.makeRotationZ(tilt))
      .multiply(_M.makeRotationY(Math.PI / 2))
      .multiply(_S.makeScale(1, KUP, 1))
      .multiply(new THREE.Matrix4().makeRotationZ(Math.PI / 4))
      .multiply(new THREE.Matrix4().makeScale(a, a, 1));
    sq.add(nd, m4, color, s);
  };
  for (let i = 0; i < n; i++) {
    const s = bodyStart + (i + 0.5) * segLen;
    const nd = node(s);
    // on a bend the outside edge has farther to go; stretch to close the gap
    const stretch = 1 + Math.abs(track.curvature(s)) * b;
    const cl = cool([prev.l]), cr = cool([prev.r, cl]), cf = pick([prev.f, cl, cr]);
    aframe(nd, 1, cl, cr, { len: segLen, floor: cf, stretch, s });
    // the belly: two big panels hanging from the floor edges to a keel below
    const d = plan.belly(s);
    if (d > 0.4) {
      const slant = Math.hypot(b, d), rollB = Math.PI / 2 - Math.atan2(d, b);
      const cb = cool([cl, cr]);
      for (const side of [1, -1])
        sq.add(nd, place({ x: side * b / 2, y: -d / 2, yaw: Math.PI / 2, roll: -side * rollB, size: slant, sx: (segLen * stretch) / slant }), cb, s);
    }
    // plates: two staggered rows up the spine, each a warm diamond with a
    // smaller one of another color inside it on the big ones
    const h = plan.plate(s);
    const side = i % 2 ? 1 : -1;
    const cp = warm([prev.p]);
    plateAt(nd, h, side, cp, s);
    if (h > 6) plateAt(nd, h * 0.55, side, warm([cp]), s, 0.06);
    prev = { l: cl, r: cr, f: cf, p: cp };
    segs.push({ nd, s, i });
  }

  // ---- jaws ------------------------------------------------------------------
  // The upper jaw is a wide, low A-frame "snout" jutting out over the mouth
  // like a crocodile's, hinged along its back edge at jaw-line height so it
  // can swing shut onto the lower jaw (Phase 3). The mouth is the skull's
  // open front below it; the camera and car pass well under its teeth.
  const JAW_Y = 2.35, SNOUT = 5.2;
  const hS = Hs - JAW_Y;                       // snout height
  const sLean = Math.atan2(hS, bs);            // flatter than the body
  const sSlant = Math.hypot(hS, bs);
  const jaw = new THREE.Object3D();
  jaw.position.set(0, JAW_Y, 0);
  jaw.rotation.x = MOUTH_OPEN;
  skull.add(jaw);
  const cj = pick();
  const sRoll = Math.PI / 2 - sLean;
  sq.add(jaw, place({ x: bs / 2, y: hS / 2, z: -SNOUT / 2, yaw: Math.PI / 2, roll: sRoll, size: sSlant, sx: SNOUT / sSlant }), cj, m.mouth);
  sq.add(jaw, place({ x: -bs / 2, y: hS / 2, z: -SNOUT / 2, yaw: Math.PI / 2, roll: -sRoll, size: sSlant, sx: SNOUT / sSlant }), pick([cj]), m.mouth);
  const cn = pick([cj]);
  tri.add(jaw, place({ z: -SNOUT, size: 2 * bs, sy: hS / (2 * bs * SQRT3_2) }), cn, m.mouth); // the nose
  // upper teeth along both edges, pointing down
  for (const side of [1, -1])
    for (let z = -0.7; z > -SNOUT + 0.3; z -= 0.8)
      tri.add(jaw, place({ x: side * (bs - 0.3), z, yaw: Math.PI / 2, roll: Math.PI, size: 0.62 }), TILE.white, m.mouth);

  // lower jaw: a floor out in front of the mouth with low sides, teeth on
  // top of the sides, and a pink tongue down the middle
  const lower = new THREE.Object3D();
  skull.add(lower);
  sq.add(lower, place({ y: 0.02, z: -SNOUT / 2, pitch: -Math.PI / 2, size: SNOUT, sx: (2 * bs * 0.97) / SNOUT }), pick([cn]), m.mouth);
  sq.add(lower, place({ y: 0.06, z: -SNOUT * 0.45, pitch: -Math.PI / 2, size: 2.1, sy: 1.5 }), TILE.pink, m.mouth);
  const cs = pick();
  for (const side of [1, -1]) {
    sq.add(lower, place({ x: side * (bs - 0.15), y: 0.3, z: -SNOUT / 2, yaw: Math.PI / 2, size: SNOUT, sy: 0.6 / SNOUT }), cs, m.mouth);
    for (let z = -0.7; z > -SNOUT + 0.3; z -= 0.8)
      tri.add(lower, place({ x: side * (bs - 0.3), y: 0.6, z, yaw: Math.PI / 2, size: 0.62 }), TILE.white, m.mouth);
  }

  // nostrils on the nose
  const dark = new THREE.MeshBasicMaterial({ color: 0x14141c });
  const nostrils = [];
  for (const side of [1, -1]) {
    const ns = new THREE.Mesh(new THREE.CircleGeometry(0.13, 16), dark);
    ns.position.set(side * 0.4, hS * 0.26, -SNOUT - 0.03);
    ns.rotation.y = Math.PI;
    jaw.add(ns);
    nostrils.push(ns);
  }

  // big round eyes up on the snout, just behind the nose, so from the car
  // they peek over the top of it
  const whiteMat = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x8a8a8a });
  const pupilMat = new THREE.MeshBasicMaterial({ color: 0x14141c });
  const glintMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const eyeGeo = new THREE.SphereGeometry(1, 24, 16);
  const eyes = [];
  for (const side of [1, -1]) {
    const ex = 0.74;
    const eye = new THREE.Group();
    eye.position.set(side * ex, hS * (1 - ex / bs) + 0.4, -SNOUT + 1.6);
    const dir = new THREE.Vector3(side * 0.28, 0.12, -1).normalize();
    eye.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
    const w = new THREE.Mesh(eyeGeo, whiteMat); w.scale.set(0.72, 0.72, 0.5);
    const p = new THREE.Mesh(eyeGeo, pupilMat); p.scale.set(0.36, 0.4, 0.2); p.position.set(0, -0.05, 0.38);
    const g = new THREE.Mesh(eyeGeo, glintMat); g.scale.setScalar(0.1); g.position.set(0.12, 0.12, 0.53);
    eye.add(w, p, g);
    jaw.add(eye);
    eyes.push(eye);
  }

  // ---- legs: pillars of stacked tiles from the body down to the ground ----
  // (standing straight up in the world, not tipped with the slope)
  const legCol = colorPicker(seeded(14), [TILE.purple, TILE.blue, TILE.teal]);
  for (const L of plan.legs) {
    const nd = new THREE.Object3D();
    track.toWorld(L.s, L.side * (b + L.w / 2 - 0.9), 0, nd.position);
    nd.position.y = 0;
    nd.rotation.y = track.heading(L.s);
    root.add(nd);
    const w = L.w, top = L.top + 0.3, levels = Math.max(1, Math.round(top / w)), lh = top / levels;
    for (let k = 0; k < levels; k++) {
      const y = (k + 0.5) * lh, col = legCol();
      for (const [x, z, yaw] of [[0, w / 2, 0], [0, -w / 2, 0], [w / 2, 0, Math.PI / 2], [-w / 2, 0, Math.PI / 2]])
        sq.add(nd, place({ x, y, z, yaw, size: w, sy: lh / w }), col, L.s);
    }
    // a foot: three white toes poking out the front
    for (const tx of [-w * 0.3, 0, w * 0.3])
      tri.add(nd, place({ x: tx, y: 0.02, z: w / 2 + 0.05, pitch: -Math.PI / 2, size: w * 0.32 }), TILE.white, L.s);
  }

  // ---- the tail's spikes: two pairs at the very tip, splayed up and out ----
  const spikes = [];
  for (const [ds, len] of [[5, 12], [13, 10]]) {
    const st = m.bodyEnd - ds;
    const nd = node(st);
    spikes.push({ nd, s: st, tips: [1, -1].map((side) => new THREE.Vector3(side * (0.5 + Math.sin(D(48)) * len), H - 0.6 + Math.cos(D(48)) * len, 0)) });
    for (const side of [1, -1]) {
      const roll = -side * D(48), base = len * 0.3, sy = len / (base * SQRT3_2);
      // two crossed triangles make a spike that reads from every side
      tri.add(nd, place({ x: side * 0.5, y: H - 0.6, roll, size: base, sy }), ds < 10 ? TILE.white : TILE.yellow, st);
      tri.add(nd, place({ x: side * 0.5, y: H - 0.6, yaw: Math.PI / 2, roll, size: base, sy }), ds < 10 ? TILE.white : TILE.yellow, st);
    }
  }

  root.updateMatrixWorld(true);
  sq.build(scene);
  tri.build(scene);

  // ---- life: breathing, plus glow waves for checkpoints and the boost ----
  const pulses = [];
  let glowing = false;
  const sets = [sq, tri];
  // the roar's rainbow wave: a band of light running along the body from
  // `from` at `speed` m/s (negative runs back toward the head)
  let wave = null;
  const waveAt = (t) => wave.from + wave.speed * (t - wave.t0);
  // the happy tail wag at the finish: the last stretch of tail (and its
  // spikes) swishes side to side, most at the tip
  const fin = cfg.finish;
  const wagFrom = m.bodyEnd - fin.wagLength;
  const wagNodes = [...segs.filter((g) => g.s > wagFrom), ...spikes].map((g) => ({
    nd: g.nd, s: g.s, pos: g.nd.position.clone(), yaw: g.nd.rotation.y, left: new THREE.Vector3(Math.cos(g.nd.rotation.y), 0, -Math.sin(g.nd.rotation.y)),
  }));
  let wagT0 = null;

  // how the head is held: lift = how far it's raised (degrees, 0 = down on
  // the floor); mouth 0 = shut, 1 = wide open; shake = a turn of the head side
  // to side (radians). lift 0 + mouth 1 is the ride pose.
  function pose({ lift = 0, mouth = 1, shake = 0 } = {}) {
    hinge.rotation.set(D(lift), shake, 0);
    jaw.rotation.x = MOUTH_SHUT + (MOUTH_OPEN - MOUTH_SHUT) * mouth;
  }

  function wagUpdate(t) {
    if (wagT0 === null) return;
    const age = t - wagT0;
    const done = age >= fin.wagTime;
    const env = done ? 0 : Math.min(1, age / 0.3) * Math.min(1, (fin.wagTime - age) / 1.2);
    const w = 2 * Math.PI * fin.wagRate, kk = 0.05; // the swish lags a little toward the tip
    for (const n of wagNodes) {
      const u = Math.max(0, (n.s - wagFrom) / fin.wagLength), ph = w * age - kk * (n.s - wagFrom);
      const x = fin.wag * env * u * u * Math.sin(ph);
      const slope = fin.wag * env * ((2 * u) / fin.wagLength * Math.sin(ph) - u * u * kk * Math.cos(ph));
      n.nd.position.copy(n.pos).addScaledVector(n.left, x);
      n.nd.rotation.y = n.yaw + Math.atan(slope);
    }
    if (done) wagT0 = null;
  }

  function update(t, riderS, boostK) {
    const br = cfg.stego.breathe;
    for (const g of segs) {
      const k = 1 + br * (0.5 + 0.5 * Math.sin(t * 1.6 - g.i * 0.11)); // only ever swells — never narrower
      g.nd.scale.set(k, k, 1);
    }
    wagUpdate(t);
    root.updateMatrixWorld(true);
    sq.syncMatrices();
    tri.syncMatrices();

    while (pulses.length && t - pulses[0].t0 > 2.5) pulses.shift();
    let ws = null;
    if (wave) {
      ws = waveAt(t);
      if (ws > m.bodyEnd + 80 || ws < m.mouth - 80) { wave = null; ws = null; }
    }
    if (!pulses.length && boostK <= 0 && !glowing && ws === null) return;
    let any = false;
    for (const set of sets) {
      for (const tile of set.tiles) {
        let g = 0, hue = 0;
        if (boostK > 0) { // a rainbow that runs on ahead of the car
          const d = tile.s - riderS;
          g = boostK * 0.8 * Math.exp(-(((d - 22) / 42) ** 2));
          hue = fract(tile.s * 0.012 - t * 0.8);
        }
        for (const p of pulses) {
          const gp = p.k * Math.exp(-(((tile.s - p.s) / 9) ** 2)) * Math.exp(-(t - p.t0) * 2.2);
          if (gp > g) { g = gp; hue = fract(tile.s * 0.03 + t * 0.6); }
        }
        if (ws !== null) {
          // a bright front with a rainbow trail fading out behind it
          const d = (tile.s - ws) * Math.sign(wave.speed); // + = still ahead of the front
          const gw = d > 0 ? Math.exp(-((d / 7) ** 2)) : Math.exp(d / 34);
          if (gw > g) { g = gw; hue = fract(tile.s * 0.011 - t * 0.7); }
        }
        if (g > 0.01) {
          tile.glow = g;
          (tile.tint ??= new THREE.Color()).setHSL(hue, 1, 0.62);
          any = true;
        } else tile.glow = 0;
      }
    }
    sq.syncColors();
    tri.syncColors();
    glowing = any;
  }

  // world positions of the spike tips (for the finish's confetti poppers)
  const spikeTips = () => spikes.flatMap((sp) => sp.tips.map((tp) => sp.nd.localToWorld(tp.clone())));

  return {
    root, shape, segs, head, hinge, jaw, eyes, plan, sq, tri, update, pose, spikeTips,
    flash(s, t, k = 1) { pulses.push({ s, t0: t, k }); },
    // a rainbow running along the whole body (the roar's, or the finish's)
    wave(t, from = m.mouth, speed = cfg.intro.waveSpeed) { wave = { t0: t, from, speed }; },
    get waving() { return wave !== null; },
    wag(t) { wagT0 = t; },
    // straight back to standing still: no wave, no wag, every glow off
    calm() {
      wave = null;
      pulses.length = 0;
      if (wagT0 !== null) { wagT0 = -1e9; wagUpdate(0); }
      for (const set of sets) for (const tile of set.tiles) tile.glow = 0;
      sq.syncColors();
      tri.syncColors();
      glowing = false;
    },
  };
}
