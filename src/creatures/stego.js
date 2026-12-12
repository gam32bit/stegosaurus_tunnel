import * as THREE from 'three';
import { TileSet, place, seeded, colorPicker, TILE } from '../tiles.js';

// The stegosaurus, built the way the real one on the rug was: square tiles
// leaning together into an A-frame tunnel, triangle "plates" standing along
// the ridge. Here it has a head (skull, raised upper jaw with teeth, a lower
// jaw lying on the floor with a pink tongue, two eyes), four stubby legs and
// a raised tail ending in spikes that the car drives out underneath.
//
// Phase 1: it is already in its "mouth open, head down" pose and only
// breathes; the intro (roar, jaw opening, head lowering) arrives in Phase 3,
// which is why the jaw is its own rig node.

const D = THREE.MathUtils.degToRad;
const SQRT3_2 = Math.sqrt(3) / 2;
const HEAD_K = 1.45;       // the skull is a size up from the neck
const MOUTH_OPEN = D(4);   // upper jaw tilt: ~4° is open wide, −26° is shut

// The tunnel's cross-section — the rider uses this to keep the car inside.
export function stegoShape(cfg) {
  const T = cfg.stego.tile, lean = D(cfg.stego.lean);
  const b = T * Math.cos(lean), H = T * Math.sin(lean); // b = half-width at the floor
  return { T, lean, b, H, halfWidthAt: (y) => Math.max(0, b * (1 - y / H)) };
}

const fract = (x) => x - Math.floor(x);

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
  let prev = { l: 0, r: 0, f: 0, p: 0 };
  for (let r = 0; r < 2; r++) {
    const ring = new THREE.Object3D();
    ring.position.z = (r + 0.5) * ringLen;
    head.add(ring);
    const cl = pick([prev.l]), cr = pick([prev.r, cl]), cf = pick([prev.f, cl, cr]);
    aframe(ring, HEAD_K, cl, cr, { len: ringLen, floor: cf, s: m.mouth + ring.position.z });
    prev = { ...prev, l: cl, r: cr, f: cf };
  }

  // ---- body: the neck onward, normal size ---------------------------------
  const bodyStart = m.mouth + skullLen;
  const n = Math.round((m.bodyEnd - bodyStart) / T);
  const segLen = (m.bodyEnd - bodyStart) / n;
  const segs = [];
  for (let i = 0; i < n; i++) {
    const s = bodyStart + (i + 0.5) * segLen;
    const nd = node(s);
    // on a bend the outside edge has farther to go; stretch to close the gap
    const stretch = 1 + Math.abs(track.curvature(s)) * b;
    const cl = pick([prev.l]), cr = pick([prev.r, cl]), cf = pick([prev.f, cl, cr]);
    aframe(nd, 1, cl, cr, { len: segLen, floor: cf, stretch, s });
    // plates: two staggered rows up the ridge, small at the neck, biggest
    // over the hips, small again toward the tail
    const u = i / (n - 1);
    const size = T * (0.3 + 0.64 * Math.exp(-(((u - 0.45) / 0.3) ** 2)));
    const side = i % 2 ? 1 : -1;
    const cp = pick([prev.p]);
    tri.add(nd, place({ x: side * 0.16, y: H - 0.12, yaw: Math.PI / 2, roll: side * 0.2, size }), cp, s);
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
  head.add(jaw);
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
  head.add(lower);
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

  // ---- legs: stubby tile columns just outside the walls -----------------
  for (const u of [0.16, 0.7]) {
    const s = m.mouth + u * cfg.stego.bodyLength;
    const nd = node(s);
    for (const side of [1, -1]) {
      const w = 1.7, h = 1.7, cx = side * (b + 0.95), col = pick();
      sq.add(nd, place({ x: cx, y: h / 2, z: w / 2, size: w, sy: h / w }), col, s);
      sq.add(nd, place({ x: cx, y: h / 2, z: -w / 2, size: w, sy: h / w }), col, s);
      sq.add(nd, place({ x: cx + w / 2, y: h / 2, yaw: Math.PI / 2, size: w, sy: h / w }), col, s);
      sq.add(nd, place({ x: cx - w / 2, y: h / 2, yaw: Math.PI / 2, size: w, sy: h / w }), col, s);
      sq.add(nd, place({ x: cx, y: h, pitch: -Math.PI / 2, size: w }), col, s);
    }
  }

  // ---- tail: lifts off the back and rises, so the car exits underneath ---
  const tailSegs = [];
  let z = 0, sc = 0.46;
  for (let k = 0; k < 10; k++) {
    sc = 0.46 * (1 - 0.075 * k);
    const len = T * sc;
    const zc = z + len / 2;
    const nd = node(m.bodyEnd + zc);
    nd.position.y = 1.95 + 0.1 * zc + 0.0035 * zc * zc;
    nd.rotateX(-Math.atan(0.1 + 0.007 * zc)); // tip the segment up to follow the rise
    aframe(nd, sc, pick(), pick(), { len, s: m.bodyEnd + zc });
    tailSegs.push(nd);
    z += len * 0.97;
  }
  // the spikes at the end of the tail, splayed out
  const tip = tailSegs[tailSegs.length - 1];
  for (const [side, zz] of [[1, -0.35], [-1, -0.35], [1, 0.45], [-1, 0.45]])
    tri.add(tip, place({ x: side * 0.2, y: sc * H * 0.85, z: zz, yaw: Math.PI / 2, roll: side * D(60), size: 1.7 }),
      zz < 0 ? TILE.white : TILE.yellow, m.bodyEnd + z);

  root.updateMatrixWorld(true);
  sq.build(scene);
  tri.build(scene);

  // ---- life: breathing, plus glow waves for checkpoints and the boost ----
  const pulses = [];
  let glowing = false;
  const sets = [sq, tri];

  function update(t, riderS, boostK) {
    const br = cfg.stego.breathe;
    for (const g of segs) {
      const k = 1 + br * (0.5 + 0.5 * Math.sin(t * 1.6 - g.i * 0.11)); // only ever swells — never narrower
      g.nd.scale.set(k, k, 1);
    }
    root.updateMatrixWorld(true);
    sq.syncMatrices();
    tri.syncMatrices();

    while (pulses.length && t - pulses[0].t0 > 2.5) pulses.shift();
    if (!pulses.length && boostK <= 0 && !glowing) return;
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

  return {
    root, shape, segs, head, jaw, eyes, tailSegs, sq, tri, update,
    flash(s, t, k = 1) { pulses.push({ s, t0: t, k }); },
  };
}
