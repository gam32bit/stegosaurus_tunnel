import * as THREE from 'three';
import { TileSet, Tiler, seeded, colorPicker, TILE, PALETTE, TALL_H } from '../tiles.js';
import { skullLength } from '../track.js';

// The stegosaurus, built the way Dylan would build it: out of real magnet
// tiles, every one its true size and shape — squares, large squares,
// triangles, corner triangles and tall spires, fitted edge to edge. Nothing
// is stretched or shrunk (tiles.js lays them; the smoke test checks them).
//
// The ride tunnel is the rug's A-frame of square tiles, `across` tiles to each
// wall and across the floor (config: stego.size picks 1, 2 or 3), and around it:
//   - PLATES in two staggered rows along the spine, each built from several
//     tiles: a single triangle at the neck, then diamonds of two triangles,
//     then hexagons, growing taller toward the hips (on the small one,
//     hexagons stretched by squares and topped with a spire; on the bigger
//     ones, broad pointed shields of triangles three and four tiles across),
//     then shrinking back to single triangles down the tail;
//   - a deep BODY: rows of square tiles hanging down both flanks below the
//     tunnel, stepping deeper toward the hips (corner triangles round off
//     each step), with a pale underside;
//   - four LEGS, columns of squares as thick as `across`, the back ones
//     longer, with white toes;
//   - the TAIL coils down to the ground and ends in four SPIKES — slim
//     pyramids of three spires each — that he drives out between;
//   - the HEAD: on the small one a box with a lid for an upper jaw, fangs and
//     diamond eyes on the lid; on the bigger ones a longer skull with a
//     toothless pointed beak, nostrils, and eyes standing up off the forehead
//     (smallHead and bigHead below say more). Eyes are white over a deep-blue
//     pupil, so he looks down at whoever waits at his mouth.
// The colors are the rainbow of the real tiles: cool walls, a rainbow floor,
// warm plates, the way Dylan built it.
//
// The head hangs on a hinge at the back of the skull, at floor level, and
// the upper jaw on its own hinge, so the intro (intro.js) can pose them: while
// he waits, the head is up and the mouth shut; it roars, then opens wide and
// lowers its head until the lower jaw lies flat on the floor for him to drive
// over. That last pose — lift 0, mouth 1 — is the ride pose.

const D = THREE.MathUtils.degToRad;
const S3 = Math.sqrt(3) / 2;  // a triangle's height, in tiles
const MOUTH_OPEN = D(28);     // the upper jaw (a lid hinged at the top front of the skull) tilts up this far
const MOUTH_SHUT = 0;         // …and lies flat, fangs down, to shut
const BIG_MOUTH_OPEN = D(30); // the big head's beak tilts up this far

// The tunnel's cross-section — the rider uses this to keep the car inside.
// N = how many tiles make each wall of the A-frame (and the floor across).
export function stegoShape(cfg) {
  const T = cfg.stego.tile, N = cfg.stego.across ?? 1, lean = D(cfg.stego.lean);
  const b = N * T * Math.cos(lean), H = N * T * Math.sin(lean); // b = half-width at the floor
  return { T, N, lean, b, H, halfWidthAt: (y) => Math.max(0, b * (1 - y / H)) };
}

const fract = (x) => x - Math.floor(x);
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

// The plates, smallest to biggest. Past the two smallest, each is a pointed
// shield of triangles standing on one tile of the ridge: rows of triangles
// widening a tile at a time to M tiles across, then (`band`) a row of
// squares or a large square across its middle, then rows narrowing back to
// one tile, and a triangle (or a spire) on top. Sizes in tiles.
//   tri    one triangle
//   rhomb  a diamond: a triangle on top of an upside-down one
//   hex    two tiles across: a hexagon of six triangles, a triangle on top
//   tall   …pulled taller by two squares across its middle
//   big    …by a large square instead
//   huge   …and topped with a spire instead of a triangle
//   kite3, kite3b, kite4, kite4b   three and four tiles across (the big
//          stegosaurus), the b ones with a row of squares across the middle
const kite = (M, band = 0, cap = 'tri') => ({ M, band, cap, w: M, h: 2 * (M - 1) * S3 + band + (cap === 'tri' ? S3 : TALL_H) });
export const PLATE_KINDS = {
  tri: { h: S3, w: 1 },
  rhomb: { h: 2 * S3, w: 1 },
  hex: kite(2),
  tall: kite(2, 1),
  big: kite(2, 2),
  huge: kite(2, 2, 'spire'),
  kite3: kite(3),
  kite3b: kite(3, 1),
  kite4: kite(4),
  kite4b: kite(4, 1),
};
// which plates each size of stegosaurus grows, smallest to biggest
const KIND_ORDER = { small: ['tri', 'rhomb', 'hex', 'tall', 'big', 'huge'], big: ['tri', 'rhomb', 'hex', 'tall', 'kite3', 'kite3b', 'kite4', 'kite4b'] };
const PLATE_TILT = 0.2;   // each row leans out this far (radians)
const PLATE_OUT = 0.25;   // and stands this far off the middle of the ridge

// The rows of tiles hanging down each flank below the tunnel floor, in the
// order they're added: first (A) N rows carrying the tunnel wall's slope on
// out and down, then two straight-down rows (B), then N rows sloping back in
// underneath (C). A belly "class" is how many rows it has.
//   rows[k]: { x, y, dir }   the row's bottom corner (x out from the middle), and
//                            which way it runs up from there: 'in' (A), 'up' (B), 'out' (C)
//   depth[c]: how deep class c reaches; flank[c]: how deep at the outer flank;
//   half[c]: the underside's half-width; wide[c]: the body's widest half-width
function bellyRows(shape) {
  const { T, N, b, lean } = shape;
  const c = T * Math.cos(lean), v = T * Math.sin(lean);
  const rows = [], depth = [0], flank = [0], half = [b], wide = [b];
  let x = b, y = 0;
  const add = (dir, nx, ny) => {
    x = nx; y = ny;
    rows.push({ x, y, dir });
    depth.push(-y);
    flank.push(dir === 'out' ? flank[flank.length - 1] : -y);
    half.push(x);
    wide.push(Math.max(wide[wide.length - 1], x));
  };
  for (let k = 0; k < N; k++) add('in', x + c, y - v);
  for (let k = 0; k < 2; k++) add('up', x, y - T);
  for (let k = 0; k < N; k++) add('out', x - c, y - v);
  return { rows, depth, flank, half, wide, max: rows.length };
}

// Where the big pieces go, as pure numbers (the smoke test checks them
// against the track: plates and belly must clear the coil passing under the
// hips, and no leg may stand where the coiled tail runs).
//   plates: [{ s, side, kind, h }]   h = how tall, in meters
//   plate(s): the tallest plate standing over s (for the clearance checks)
//   cls[i]: belly class of body segment i; belly(s): how deep it hangs at s;
//   bellyHalf(s): how wide it is (half-width)
//   legs: [{ s, side, x, levels, top, poke }]
export function stegoPlan(track, cfg) {
  const st = cfg.stego, m = track.marks, shape = stegoShape(cfg);
  const { T, b, H } = shape;
  const bodyStart = m.mouth + skullLength(st);
  const n = Math.round((m.bodyEnd - bodyStart) / T);
  const segLen = (m.bodyEnd - bodyStart) / n;
  const segAt = (s) => Math.min(n - 1, Math.max(0, Math.floor((s - bodyStart) / segLen)));
  const segS = (i) => bodyStart + (i + 0.5) * segLen;

  // ---- plates: walk down the spine, choosing the biggest that fits the
  // wanted height there, alternating sides
  const want = (s) => {
    if (s < m.coilStart) return 3.6 + (st.plates - 3.6) * smooth(bodyStart + 4, m.hips - 30, s);
    if (s > m.bodyEnd - st.platesStop) return 0;
    return Math.max(3.6, st.plates * Math.exp(-(s - m.coilStart) / st.plateFade));
  };
  const plates = [];
  let side = -1;
  for (let s = bodyStart + 3; s < m.bodyEnd - st.platesStop;) {
    const w = want(s);
    let kind = 'tri';
    for (const k of KIND_ORDER[shape.N === 1 ? 'small' : 'big']) if (PLATE_KINDS[k].h * T <= w + 0.6) kind = k;
    const K = PLATE_KINDS[kind];
    plates.push({ s, side, kind, h: K.h * T, w: K.w * T });
    side = -side;
    s += K.w === 1 ? st.plateGapSmall : (st.plateGapBig * K.w) / 2; // wider plates stand further apart
  }
  const plate = (s) => {
    let h = 0;
    for (const p of plates) if (Math.abs(s - p.s) < p.w / 2 + 0.5) h = Math.max(h, p.h);
    return h;
  };

  // ---- the belly: as deep as `belly` at its deepest, but keeping its
  // underside high enough off the ground for the legs to show, and clear of
  // the coil where the tail loops pass under the hips
  const rows = bellyRows(shape);
  const sF = lerp(m.climb, m.hips, st.frontLegs), sH = lerp(m.climb, m.hips, st.backLegs);
  const bump = (s) => smooth(sF - 30, sF + 12, s) * (1 - smooth(sH + 4, m.hips + 6, s));
  const room = (s) => lerp(st.legRoomFront, st.legRoomBack, smooth(sF, sH, s));
  const A = new THREE.Vector3(), B = new THREE.Vector3();
  const coilClear = (s) => { // the deepest the belly can hang at s without touching a loop below
    track.toWorld(s, 0, 0, A);
    let lim = Infinity;
    for (let s2 = m.coilStart + 40; s2 < m.end; s2 += 1) {
      track.toWorld(s2, 0, 0, B);
      if (Math.hypot(A.x - B.x, A.z - B.z) > rows.wide[rows.max] + b + 1.5 + Math.sin(PLATE_TILT) * plate(s2)) continue;
      if (B.y > A.y) continue;
      lim = Math.min(lim, A.y - (B.y + H + plate(s2) + 1));
    }
    return lim;
  };
  const cls = [];
  for (let i = 0; i < n; i++) {
    const s = segS(i);
    let d = Math.min(st.belly * bump(s), track.elevation(s) - room(s));
    if (d > 2) d = Math.min(d, coilClear(s));
    let c = 0;
    for (let k = 1; k <= rows.max; k++) if (rows.depth[k] <= d + 0.6) c = k;
    cls.push(c);
  }
  // at most one row deeper or shallower than the segment before, and no
  // lone deep segment (each step down gets a corner-triangle ramp)
  for (let pass = 0; pass < 8; pass++) {
    for (let i = 1; i < n; i++) cls[i] = Math.min(cls[i], cls[i - 1] + 1);
    for (let i = n - 2; i >= 0; i--) cls[i] = Math.min(cls[i], cls[i + 1] + 1);
    for (let i = 1; i < n - 1; i++) if (cls[i] > cls[i - 1] && cls[i] > cls[i + 1]) cls[i]--;
  }
  const belly = (s) => (s < bodyStart || s > m.bodyEnd ? 0 : rows.depth[cls[segAt(s)]]);
  const bellyHalf = (s) => (s < bodyStart || s > m.bodyEnd ? b : rows.wide[cls[segAt(s)]]);

  // ---- legs: a column of whole squares, standing on the ground and reaching
  // up just into the body's flank. Each pair stands where its column's
  // height comes closest to the body without falling short.
  const legs = [];
  const legX = rows.wide[rows.max]; // centered under the body's straight flank
  for (const [lo, hi] of [[sF - 6, sF + 6], [sH - 6, sH + 6]]) {
    let best = null;
    for (let s = lo; s <= hi; s += 0.5) {
      const c = cls[segAt(s)];
      if (!c) continue;
      const under = track.elevation(s) - rows.flank[c] * Math.cos(track.pitch(s));
      const levels = Math.ceil((under + 0.4) / T), poke = levels * T - under;
      if (!best || poke < best.poke) best = { s, levels, poke };
    }
    if (best) for (const sd of [1, -1]) legs.push({ s: best.s, side: sd, x: legX, levels: best.levels, top: best.levels * T, poke: best.poke });
  }

  return { bodyStart, n, segLen, segS, segAt, plates, plate, cls, rows, belly, bellyHalf, legs, sF, sH, legWide: st.legAcross * shape.N * T, legLong: st.legAlong * T };
}

// How the wagging tail lies: at distance s along the body, how far it's swung
// sideways (m) and how much it's turned there (a slope). W: size, rate, length,
// time, lag, rise, fall (buildStego, WAGS); age: seconds since it started.
export function wagAt(W, s, bodyEnd, age) {
  const from = bodyEnd - W.length, u = Math.max(0, (s - from) / W.length);
  if (u === 0 || age >= W.time) return { x: 0, slope: 0 };
  const env = Math.min(1, age / W.rise) * Math.min(1, (W.time - age) / W.fall);
  const kk = W.lag / W.length; // the swish reaches the tip a little late, like a whip
  const ph = 2 * Math.PI * W.rate * age - kk * (s - from);
  return {
    x: W.size * env * u * u * Math.sin(ph),
    slope: W.size * env * ((2 * u) / W.length * Math.sin(ph) - u * u * kk * Math.cos(ph)),
  };
}
export function wagKinds(cfg) {
  const fin = cfg.finish, big = cfg.intro.wag;
  return {
    finish: { size: fin.wag, rate: fin.wagRate, length: fin.wagLength, time: fin.wagTime, lag: 2, rise: 0.3, fall: 1.2 },
    intro: { size: big.size, rate: big.rate, length: big.length, time: Infinity, lag: 1.1, rise: 1, fall: 1 },
  };
}

// Points all over the outside of the creature — both edges of the tunnel, the
// ridge, the tips of the plates, the top of the raised head — as far out as
// the tail swings when it wags. The intro keeps all of them on the screen.
export function stegoOutline(track, cfg, plan = stegoPlan(track, cfg)) {
  const { b, H } = stegoShape(cfg), m = track.marks, big = cfg.intro.wag, out = [];
  for (let s = m.mouth; s < m.bodyEnd + 4; s += 4) {
    const u = Math.max(0, (Math.min(s, m.bodyEnd) - (m.bodyEnd - big.length)) / big.length), w = b + big.size * u * u;
    const head = s < plan.bodyStart ? cfg.stego.tile * 2 : 0;
    out.push(track.toWorld(s, w, 0), track.toWorld(s, -w, 0), track.toWorld(s, 0, H + Math.max(head, plan.plate(s))));
  }
  return out;
}

// A rigid panel frame for the Tiler, from where its corner (0, 0) sits and
// which way its u (along) and v (up) edges run, all in the node's meters.
const _N = new THREE.Vector3();
function frameOf(origin, U, V) {
  _N.crossVectors(U, V);
  return new THREE.Matrix4().makeBasis(U, V, _N).setPosition(origin);
}
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
const ALONG = v3(0, 0, 1), UP = v3(0, 1, 0), ACROSS = v3(1, 0, 0);

// Lays out the whole creature — nodes and tiles, no drawing — so the smoke
// test can check every tile without a browser.
export function layoutStego(track, cfg) {
  const st = cfg.stego, m = track.marks;
  const shape = stegoShape(cfg);
  const { T, lean, b, H } = shape;
  const plan = stegoPlan(track, cfg);
  const cosL = Math.cos(lean), sinL = Math.sin(lean);
  const named = (list) => list.map((c) => TILE[c] ?? c);
  const BODY = named(st.bodyColors), UNDER = named(st.bellyColors), PLATE = named(st.plateColors);

  const root = new THREE.Group();
  root.name = 'stego';
  const sets = { sq: new TileSet('sq'), big: new TileSet('big'), tri: new TileSet('tri'), rt: new TileSet('rt'), tall: new TileSet('tall') };
  const tiler = new Tiler(sets, T);
  const node = (s, parent = root) => {
    const o = new THREE.Object3D();
    track.frame(s, o);
    parent.add(o);
    return o;
  };
  const pick = colorPicker(seeded(11));
  const body = colorPicker(seeded(12), BODY), under = colorPicker(seeded(16), UNDER);

  // a wall of the A-frame tunnel (side +1 = left), N squares from the floor
  // up to the ridge, their back edges at z0; and the floor, N squares across.
  // `color` picks each square's color, given the one below or beside it.
  const N = shape.N;
  const wall = (nd, side, z0, color, s) => {
    const P = tiler.panel(nd, frameOf(v3(side * b, 0, z0), ALONG, v3(-side * cosL, sinL, 0)), s);
    let c = 0;
    for (let k = 0; k < N; k++) P.sq(0, k, (c = color([c])));
    return c;
  };
  const floor = (nd, z0, color, s, y = 0.02) => {
    const P = tiler.panel(nd, frameOf(v3((-N * T) / 2, y, z0), ACROSS, ALONG), s);
    let c = 0;
    for (let k = 0; k < N; k++) P.sq(k, 0, (c = color([c])));
    return c;
  };

  // ---- head -----------------------------------------------------------------
  // A box of a skull (a large square for its floor and its roof, two squares
  // down each side), the neck's first ring of A-frame behind it, and in front
  // the jaws: two squares on the floor (the lower jaw, with a pink tongue and
  // a tooth up each side) and a lid of two squares (the upper jaw, with two
  // fangs hanging off its front and the eyes standing on it).
  const skullLen = skullLength(st); // the stretch of track the skull and its neck ring cover
  const head = node(m.mouth);
  // the neck hinge: the whole head swings up about the back of the skull,
  // where its floor meets the neck's. `skull` undoes the hinge's offset, so
  // with the hinge at rest every piece sits where the track puts it.
  const hinge = new THREE.Object3D();
  hinge.position.set(0, 0, skullLen);
  head.add(hinge);
  const skull = new THREE.Object3D();
  skull.position.set(0, 0, -skullLen);
  hinge.add(skull);
  const hs = m.mouth;
  // ---- the one-tile head: a box of a skull with a lid for an upper jaw ----
  function smallHead() {
    const cSkull = body(), cRoof = body([cSkull]);
    tiler.panel(skull, frameOf(v3(-T, 0.02, 0), ACROSS, ALONG), hs).big(0, 0, pick([cSkull]));      // floor
    tiler.panel(skull, frameOf(v3(-T, T, 0), ACROSS, ALONG), hs).big(0, 0, cRoof);                  // roof
    for (const side of [1, -1]) {
      const P = tiler.panel(skull, frameOf(v3(side * T, 0, 0), ALONG, UP), hs);
      P.sq(0, 0, side > 0 ? cSkull : body([cSkull, cRoof])).sq(1, 0, body([cRoof]));
    }
    // the neck's first ring, inside the back of the skull and out behind it
    const z0 = skullLen - T;
    for (const side of [1, -1]) wall(skull, side, z0, body, hs + z0);
    floor(skull, z0, pick, hs + z0);

    // the jaws reach one tile out in front of the skull
    const J = T;
    // lower jaw: two squares on the floor, a tooth standing up each side
    const lower = new THREE.Object3D();
    skull.add(lower);
    const cLow = body([cSkull]);
    tiler.panel(lower, frameOf(v3(-T, 0.03, -J), ACROSS, ALONG), hs).sq(0, 0, cLow).sq(1, 0, body([cLow]));
    for (const side of [1, -1])
      tiler.panel(lower, frameOf(v3(side * T, 0, -J), ALONG, UP), hs).tri(0, 0, TILE.white);
    // the tongue: a pink square, turned to a diamond, lying in the mouth
    tiler.panel(lower, frameOf(v3(0, 0.08, -J + 0.2), ACROSS, ALONG), hs).diamond(0, 0, TILE.pink);

    // upper jaw: a lid of two squares, hinged along the top front edge of the skull
    const jaw = new THREE.Object3D();
    jaw.position.set(0, T, 0);
    jaw.rotation.x = MOUTH_OPEN;
    skull.add(jaw);
    tiler.panel(jaw, frameOf(v3(-T, 0, -J), ACROSS, ALONG), hs).sq(0, 0, cRoof).sq(1, 0, body([cRoof]));
    // two fangs hanging from its front edge, across the mouth (in the ride pose
    // they hang well above the car and the camera)
    tiler.panel(jaw, frameOf(v3(-T, 0, -J), ACROSS, UP), hs).triDown(0, 0, TILE.white).triDown(1, 0, TILE.white);
    // the eyes: each a diamond of two corner triangles standing on the lid near
    // its front — white, with a deep-blue pupil in its bottom half, so he looks
    // down at whoever is waiting at his mouth
    const eyes = [];
    for (const side of [1, -1]) {
      const eye = new THREE.Object3D();
      eye.position.set(side * st.eyeApart, 0, -J + st.eyeBack);
      eye.rotation.y = -side * D(st.eyeTurn); // its outer edge turned back: it looks forward and out
      jaw.add(eye);
      // a diamond standing on its point: a white corner triangle on top, a
      // deep-blue one underneath for the pupil (so he looks down)
      const P = tiler.panel(eye, frameOf(v3(0, Math.SQRT1_2 * T, 0), v3(side, 0, 0), UP).multiply(new THREE.Matrix4().makeRotationZ(Math.PI / 4)), hs);
      P.rt(-0.5, -0.5, 'tr', TILE.white).rt(-0.5, -0.5, 'bl', TILE.deep);
      eyes.push(eye);
    }
    return { lower, jaw, eyes, open: MOUTH_OPEN, shut: MOUTH_SHUT };
  }

  // ---- the big head (two tiles a wall and up): a long, low skull with a
  // toothless, pointed beak, like the real one's. It grows with the tunnel
  // (N = tiles a wall):
  //   the skull: a box N+1 tiles across, N high and N+1 long. The bottom
  //     tile of its front is the mouth; above it is the forehead, where the
  //     EYES are: squares on their points standing up off it (white over a
  //     deep-blue pupil, so he looks down at whoever stands at his mouth; on
  //     the biggest heads, hexagons of six triangles, the pupil low and toward
  //     the middle) — or, with bigEyes: 'flat', set into its top corners and
  //     wrapping round onto the sides.
  //   the beak (upper jaw): hinged along the forehead's bottom edge. Seen from
  //     above it narrows a tile from the skull, runs on a little, then narrows
  //     again to a point, one tile wide; two dark triangles near the point are
  //     its nostrils. Its sides hang down to the floor when it's shut; open,
  //     it lifts clear of the car.
  //   the lower jaw: the same outline lying on the floor, with a pink tongue.
  // The eyes and nostrils are the only white or dark-blue tiles on the head.
  function bigHead() {
    const W = N + 1;                          // the skull is this many tiles across…
    const LS = N + 1;                         // …and this many long
    const FWD = v3(0, 0, -1), DOWN = v3(0, -1, 0);
    const wx = (W * T) / 2;                   // half the skull's width
    const hJ = T;                             // the beak's hinge: the mouth is a tile high
    const top = N * T;
    let c = 0;
    const col = (avoid = []) => (c = pick([c, ...avoid]));
    // a w × h rectangle of a panel, large squares where they fit
    const fill = (P, w, h, skip = () => false) => {
      for (let v = 0; v < h; v += 2) for (let u = 0; u < w; u += 2) {
        if (u + 1 < w && v + 1 < h && ![0, 1].some((a) => [0, 1].some((b) => skip(u + a, v + b)))) { P.big(u, v, col()); continue; }
        for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) if (u + a < w && v + b < h && !skip(u + a, v + b)) P.sq(u + a, v + b, col());
      }
    };
    fill(tiler.panel(skull, frameOf(v3(-wx, 0.02, 0), ACROSS, ALONG), hs), W, LS); // floor
    fill(tiler.panel(skull, frameOf(v3(-wx, top, 0), ACROSS, ALONG), hs), W, LS);  // roof
    const flat = st.bigEyes === 'flat';
    // the forehead: from the mouth up, N−1 rows of squares (flat eyes: in
    // the top row's corners)
    const fh = tiler.panel(skull, frameOf(v3(-wx, hJ, 0), ACROSS, UP), hs);
    for (let v = 0; v < N - 1; v++) for (let u = 0; u < W; u++) {
      const eyeRow = flat && v === N - 2;
      if (eyeRow && u === 0) fh.rt(0, v, 'tl', TILE.white).rt(0, v, 'br', TILE.deep);
      else if (eyeRow && u === W - 1) fh.rt(u, v, 'tr', TILE.white).rt(u, v, 'bl', TILE.deep);
      else fh.sq(u, v, col());
    }
    // the sides, and the eye wrapping round the front top corner (white at
    // the back, the pupil forward)
    for (const side of [1, -1]) {
      const P = tiler.panel(skull, frameOf(v3(side * wx, 0, 0), ALONG, UP), hs);
      fill(P, LS, N, (u, v) => flat && u === 0 && v === N - 1);
      if (flat) P.rt(0, N - 1, 'tr', TILE.white).rt(0, N - 1, 'bl', TILE.deep);
    }
    // …or (bigEyes: 'diamond') eyes standing up off the forehead over its
    // outer squares: a square turned on its point, white over a deep-blue
    // pupil, turned a little out
    const eyes = [];
    if (!flat) for (const side of [1, -1]) {
      const eye = new THREE.Object3D();
      eye.rotation.y = -side * D(20);
      skull.add(eye);
      if (N < 3) {
        eye.position.set(side * (wx - T / 2), hJ + Math.SQRT1_2 * T + 0.05, -0.15);
        const P = tiler.panel(eye, frameOf(v3(0, 0, 0), v3(side, 0, 0), UP).multiply(new THREE.Matrix4().makeRotationZ(Math.PI / 4)), hs);
        P.rt(-0.5, -0.5, 'tr', TILE.white).rt(-0.5, -0.5, 'bl', TILE.deep);
      } else {
        // the biggest heads would dwarf a one-tile eye: each is a hexagon of six
        // triangles, two tiles across, its middle level with the roof — the
        // top half white against the sky, the pupil two triangles low and
        // toward the middle (u runs outward from the eye's middle)
        eye.position.set(side * (wx - T), top - S3 * T, -0.15);
        const P = tiler.panel(eye, frameOf(v3(0, 0, 0), v3(side, 0, 0), UP), hs);
        P.tri(-0.5, 0, TILE.deep).triDown(-1, S3, TILE.deep).triDown(0, S3, TILE.white);
        P.tri(-1, S3, TILE.white).tri(0, S3, TILE.white).triDown(-0.5, 2 * S3, TILE.white);
      }
      eyes.push(eye);
    }
    // the neck's first ring, inside the back of the skull and out behind it
    const z0 = skullLen - T;
    for (const side of [1, -1]) wall(skull, side, z0, body, hs + z0);
    floor(skull, z0, pick, hs + z0);

    // the jaws' outline, from above (u across from the right, v forward): a
    // row of triangles narrowing from the skull's W tiles to W−1, `run` rows
    // of squares on, then rows of triangles narrowing a tile each to 1
    const run = Math.max(0, Math.floor(2.75 - (W - 1) * S3 + 0.05));
    const tipRows = W - 2;
    const outline = (P, nostrils = false) => {
      for (let j = 0; j < W; j++) P.tri(j, 0, col());
      for (let j = 0; j < W - 1; j++) P.triDown(j + 0.5, S3, col());
      let v = S3, a = W - 1, u0 = 0.5;
      for (let r = 0; r < run; r++, v++) for (let j = 0; j < a; j++) P.sq(u0 + j, v, col());
      for (let r = 0; r < tipRows; r++, v += S3, a--, u0 += 0.5) {
        const last = r === tipRows - 1;
        for (let j = 0; j < a; j++) P.tri(u0 + j, v, nostrils && last ? TILE.deep : col());
        for (let j = 0; j < a - 1; j++) P.triDown(u0 + 0.5 + j, v + S3, col());
      }
      return P;
    };
    // the outline's right edge (side +1; mirrored for −1), back to front
    const edge = (side) => {
      const pts = [v3(side * wx, 0, 0)];
      let x = wx - T / 2, z = -S3 * T;
      pts.push(v3(side * x, 0, z));
      if (run) pts.push(v3(side * x, 0, (z -= run * T)));
      for (let r = 0; r < tipRows; r++) pts.push(v3(side * (x -= T / 2), 0, (z -= S3 * T)));
      return pts;
    };

    // the beak
    const jaw = new THREE.Object3D();
    jaw.position.set(0, hJ, 0);
    skull.add(jaw);
    outline(tiler.panel(jaw, frameOf(v3(-wx, 0, 0), ACROSS, FWD), hs), true);
    for (const side of [1, -1]) {
      const pts = edge(side);
      for (let k = 0; k + 1 < pts.length; k++) {
        const P = tiler.panel(jaw, frameOf(pts[k], pts[k + 1].clone().sub(pts[k]).normalize(), DOWN), hs);
        P.sq(0, 0, col());
      }
    }
    const tipL = edge(-1).at(-1);
    const bf = tiler.panel(jaw, frameOf(tipL, ACROSS, DOWN), hs);
    bf.sq(0, 0, col());

    // the lower jaw
    const lower = new THREE.Object3D();
    skull.add(lower);
    outline(tiler.panel(lower, frameOf(v3(-wx, 0.03, 0), ACROSS, FWD), hs));
    tiler.panel(lower, frameOf(v3(-wx, 0.09, 0), ACROSS, FWD), hs).diamond(W / 2, 0.2, TILE.pink); // the tongue

    return { lower, jaw, eyes, open: BIG_MOUTH_OPEN, shut: 0 };
  }

  const { lower, jaw, eyes, open: mouthOpen, shut: mouthShut } = N === 1 ? smallHead() : bigHead();
  jaw.rotation.x = mouthOpen;

  // ---- body: the neck onward, the ride tunnel all the way -------------------
  const { n, segLen, cls, rows } = plan;
  const bodyStart = plan.bodyStart;
  const segs = [];
  let prev = { l: 0, r: 0, f: 0 };
  for (let i = 0; i < n; i++) {
    const s = plan.segS(i);
    const nd = node(s);
    const cl = body([prev.l]), cr = body([prev.r, cl]), cf = pick([prev.f, cl, cr]);
    // the first square of each wall and the floor differs from the segment
    // before's; the rest from the square beside them
    let k0 = 0;
    const seq = (first) => (avoid) => (k0++ % N === 0 ? first : body(avoid));
    wall(nd, 1, -T / 2, seq(cl), s);
    wall(nd, -1, -T / 2, seq(cr), s);
    k0 = 0;
    floor(nd, -T / 2, (avoid) => (k0++ === 0 ? cf : pick(avoid)), s);
    prev = { l: cl, r: cr, f: cf };
    segs.push({ nd, s, i });

    // the belly's rows hanging down each flank; a step down (or up) to the
    // next segment's depth is ramped with a corner triangle instead of a square
    const c = cls[i], cBack = i > 0 ? cls[i - 1] : 0, cFront = i < n - 1 ? cls[i + 1] : 0;
    if (!c) continue;
    const ramp = c > cBack ? 'tr' : c > cFront ? 'tl' : null; // deepening ahead / shallowing ahead
    const full = ramp ? c - 1 : c;
    const ca = body([cl, cr]), cb = body([ca]), cc = under();
    for (const side of [1, -1]) {
      for (let k = 0; k < c; k++) {
        const r = rows.rows[k];
        const V = r.dir === 'in' ? v3(-side * cosL, sinL, 0) : r.dir === 'out' ? v3(side * cosL, sinL, 0) : UP;
        const col = r.dir === 'in' ? ca : r.dir === 'out' ? cc : k % 2 ? cb : body([cb]);
        const P = tiler.panel(nd, frameOf(v3(side * r.x, r.y, -T / 2), ALONG, V), s);
        if (k < full) P.sq(0, 0, col);
        else P.rt(0, 0, ramp, col);
      }
    }
    // the underside: closes off the deepest full row, whole squares across
    if (full > 0) {
      const y = -rows.depth[full], across = Math.floor((2 * rows.half[full]) / T + 0.05);
      const P = tiler.panel(nd, frameOf(v3((-across * T) / 2, y, -T / 2), ACROSS, ALONG), s);
      let cu = 0;
      for (let k = 0; k < across; k++) P.sq(k, 0, (cu = under([cu])));
    }
  }

  // ---- plates: each on the segment it stands over, two staggered rows ------
  let pc = 0;
  const plateCol = colorPicker(seeded(13), PLATE);
  for (const p of plan.plates) {
    const i = plan.segAt(p.s), sg = segs[i];
    const dz = p.s - sg.s;
    // the plate's panel: u along the spine (its base centered at u = 0),
    // v up it, leaning out to its side
    const M = new THREE.Matrix4().makeTranslation(p.side * PLATE_OUT, H - 0.3, dz)
      .multiply(new THREE.Matrix4().makeRotationZ(-p.side * PLATE_TILT))
      .multiply(frameOf(v3(0, 0, 0), ALONG, UP));
    const P = tiler.panel(sg.nd, M, p.s);
    const edge = plateCol([pc]), mid = plateCol([edge]), band = plateCol([edge, mid]);
    pc = edge;
    const K = PLATE_KINDS[p.kind];
    if (p.kind === 'tri') P.tri(-0.5, 0, edge);
    else if (p.kind === 'rhomb') P.triDown(-0.5, S3, edge).tri(-0.5, S3, mid);
    else {
      // rows widening from the one tile on the ridge to M across: a row from
      // a tiles to a+1 is a triangles pointing up and a+1 pointing down
      let v = 0;
      for (let a = 1; a < K.M; a++, v += S3) {
        for (let j = 0; j < a; j++) P.tri(-a / 2 + j, v, a === 1 ? mid : edge);
        for (let j = 0; j <= a; j++) P.triDown(-(a + 1) / 2 + j, v + S3, a === 1 ? edge : mid);
      }
      // the band across the middle
      if (K.band === 1) for (let j = 0; j < K.M; j++) P.sq(-K.M / 2 + j, v, j % 2 ? band : mid);
      if (K.band === 2) P.big(-1, v, mid);
      v += K.band;
      // rows narrowing back to one tile, then the cap
      for (let a = K.M; a > 1; a--, v += S3) {
        for (let j = 0; j < a; j++) P.tri(-a / 2 + j, v, edge);
        for (let j = 0; j < a - 1; j++) P.triDown(-(a - 1) / 2 + j, v + S3, mid);
      }
      if (K.cap === 'spire') P.tall(-0.5, v, edge);
      else P.tri(-0.5, v, edge);
    }
  }

  // ---- legs: columns of squares standing on the ground (straight up in the
  // world, not tipped with the slope), a white toe poking out the front ------
  const legCol = colorPicker(seeded(14), BODY);
  const W = plan.legWide / T, L = plan.legLong / T; // in tiles
  for (const leg of plan.legs) {
    const nd = new THREE.Object3D();
    track.toWorld(leg.s, leg.side * leg.x, 0, nd.position);
    nd.position.y = 0;
    nd.rotation.y = track.heading(leg.s);
    root.add(nd);
    const hw = (W * T) / 2, hl = (L * T) / 2;
    const front = tiler.panel(nd, frameOf(v3(-hw, 0, hl), ACROSS, UP), leg.s);
    const back = tiler.panel(nd, frameOf(v3(-hw, 0, -hl), ACROSS, UP), leg.s);
    const sides = [hw, -hw].map((x) => tiler.panel(nd, frameOf(v3(x, 0, -hl), ALONG, UP), leg.s));
    for (let k = 0; k < leg.levels; k++) {
      const col = legCol();
      for (let u = 0; u < W; u++) { front.sq(u, k, col); back.sq(u, k, col); }
      for (const P of sides) for (let u = 0; u < L; u++) P.sq(u, k, col);
    }
    const toes = tiler.panel(nd, frameOf(v3(-hw, 0.03, hl), ACROSS, ALONG), leg.s);
    for (let u = 0; u < W; u++) toes.tri(u, 0, TILE.white); // a toe poking out in front of each column
  }

  // ---- the tail's spikes: slim pyramids of three white spires, a pair on
  // the ridge of the second- and fourth-last segments, splayed up and out
  // like the plates (each rests one bottom edge along the ridge) -----------
  const spikes = [];
  const inR = 1 / (2 * Math.sqrt(3));                    // a triangle's middle to its edge, in tiles
  const apexUp = Math.sqrt(TALL_H * TALL_H - inR * inR); // how far a spike stands off its bottom, in tiles
  const splay = D(st.spikeSplay);
  for (const i of [n - 2, n - 4]) {
    const sg = segs[i];
    const tips = [];
    for (const side of [1, -1]) {
      const axis = v3(side * Math.sin(splay), Math.cos(splay), 0);   // the way it points
      const down = v3(side * Math.cos(splay), -Math.sin(splay), 0);  // its bottom, out and down from the ridge
      const A = v3(side * PLATE_OUT, H - 0.3, -T / 2), B = v3(side * PLATE_OUT, H - 0.3, T / 2);
      const C = A.clone().add(B).multiplyScalar(0.5).addScaledVector(down, S3 * T);
      const apex = A.clone().add(B).add(C).multiplyScalar(1 / 3).addScaledVector(axis, apexUp * T);
      const ring = [A, B, C];
      for (let e = 0; e < 3; e++) {
        const a = ring[e], c = ring[(e + 1) % 3];
        const eu = c.clone().sub(a).normalize();
        const ev = apex.clone().sub(a.clone().add(c).multiplyScalar(0.5)).normalize();
        tiler.panel(sg.nd, frameOf(a, eu, ev), sg.s).tall(0, 0, TILE.white);
      }
      tips.push(apex);
    }
    spikes.push({ nd: sg.nd, s: sg.s, tips });
  }

  root.updateMatrixWorld(true);
  return { root, shape, plan, sets, segs, spikes, head, hinge, skull, jaw, lower, eyes, mouthOpen, mouthShut };
}

// how the head is held: lift = how far it's raised (degrees, 0 = down on the
// floor); mouth 0 = shut, 1 = wide open; shake = a turn of the head side to
// side (radians). lift 0 + mouth 1 is the ride pose.
export function poseHead({ hinge, jaw, mouthOpen = MOUTH_OPEN, mouthShut = MOUTH_SHUT }, { lift = 0, mouth = 1, shake = 0 } = {}) {
  hinge.rotation.set(D(lift), shake, 0);
  jaw.rotation.x = mouthShut + (mouthOpen - mouthShut) * mouth;
}

export function buildStego(scene, track, cfg) {
  const L = layoutStego(track, cfg);
  const { root, shape, plan, segs, spikes, head, hinge, jaw, eyes } = L;
  const m = track.marks;
  scene.add(root);
  const sets = Object.values(L.sets);
  for (const set of sets) set.build(scene);

  // ---- life: breathing, plus glow waves for checkpoints and the boost ----
  const pulses = [];
  let glowing = false;
  // the roar's rainbow wave: a band of light running along the body from
  // `from` at `speed` m/s (negative runs back toward the head)
  let wave = null;
  const waveAt = (t) => wave.from + wave.speed * (t - wave.t0);
  // the tail wag: the last stretch of tail (and its spikes and plates, which
  // stand on it) swishes side to side, most at the tip. Two kinds: the happy
  // little one at the finish, seen from close by, and the big slow one in the
  // intro, seen from far off.
  const WAGS = wagKinds(cfg);
  const wagNodes = segs.filter((g) => g.s > m.bodyEnd - Math.max(WAGS.finish.length, WAGS.intro.length)).map((g) => ({
    nd: g.nd, s: g.s, pos: g.nd.position.clone(), yaw: g.nd.rotation.y, left: new THREE.Vector3(Math.cos(g.nd.rotation.y), 0, -Math.sin(g.nd.rotation.y)),
  }));
  let wagging = null; // { ...one of WAGS, t0 }

  const pose = (p) => poseHead(L, p);

  function wagUpdate(t) {
    if (!wagging) return;
    const age = t - wagging.t0;
    if (age >= wagging.time) { wagStop(); return; }
    for (const n of wagNodes) {
      const { x, slope } = wagAt(wagging, n.s, m.bodyEnd, age);
      n.nd.position.copy(n.pos).addScaledVector(n.left, x);
      n.nd.rotation.y = n.yaw + Math.atan(slope);
    }
  }
  // back to rest at once
  function wagStop() {
    if (!wagging) return;
    for (const n of wagNodes) { n.nd.position.copy(n.pos); n.nd.rotation.y = n.yaw; }
    wagging = null;
  }

  function update(t, riderS, boostK) {
    const br = cfg.stego.breathe;
    for (const g of segs) {
      const k = 1 + br * (0.5 + 0.5 * Math.sin(t * 1.6 - g.i * 0.11)); // only ever swells — never narrower
      g.nd.scale.set(k, k, 1);
    }
    wagUpdate(t);
    root.updateMatrixWorld(true);
    for (const set of sets) set.syncMatrices();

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
    for (const set of sets) set.syncColors();
    glowing = any;
  }

  // world positions of the spike tips (for the finish's confetti poppers)
  const spikeTips = () => spikes.flatMap((sp) => sp.tips.map((tp) => sp.nd.localToWorld(tp.clone())));

  return {
    root, shape, segs, head, hinge, jaw, eyes, plan, outline: stegoOutline(track, cfg, plan), sets, sq: L.sets.sq, tri: L.sets.tri, update, pose, spikeTips,
    jawOpen: L.mouthOpen, // the upper jaw's tilt when the mouth is wide open (the ride pose)
    flash(s, t, k = 1) { pulses.push({ s, t0: t, k }); },
    // a rainbow running along the whole body (the roar's, or the finish's)
    wave(t, from = m.mouth, speed = cfg.intro.waveSpeed) { wave = { t0: t, from, speed }; },
    get waving() { return wave !== null; },
    // wag the tail: 'finish' stops by itself; 'intro' goes on until wagEnd()
    // lets it settle (over its `fall` seconds)
    wag(t, kind = 'finish') { wagStop(); wagging = { ...WAGS[kind], t0: t }; },
    wagEnd(t) { if (wagging && wagging.time === Infinity) wagging.time = t - wagging.t0 + wagging.fall; },
    get wagging() { return wagging !== null; },
    // straight back to standing still: no wave, no wag, every glow off
    calm() {
      wave = null;
      pulses.length = 0;
      wagStop();
      for (const set of sets) for (const tile of set.tiles) tile.glow = 0;
      for (const set of sets) set.syncColors();
      glowing = false;
    },
  };
}
