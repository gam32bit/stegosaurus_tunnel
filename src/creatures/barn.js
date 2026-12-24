import * as THREE from 'three';
import { TileSet, Tiler, kit, seeded, colorPicker, frameOf, v3, ALONG, UP, ACROSS, TILE, PALETTE, TALL_H } from '../tiles.js';
import { Glow } from './glow.js';
import { makeAnimal } from './animals.js';
import { makeToy } from './toys.js';

// The barn: the tunnel Dylan calls the barn, grown four storeys tall. Built out
// of real magnet tiles like the stegosaurus (stego.js), every one its true size.
//
//   - From the build in the photos: a roof of large squares in cool colors, each
//     ring of it its own color, on warm walls; a row of tall triangles splayed
//     out to the ground down both sides, like legs; a road two tiles wide.
//   - The ROAD, rainbow squares with a fence of triangles leaning out along both
//     edges: up a ramp to the window under the roof, down through the storeys in
//     figure-eights (track.js draws the line), and out of the doors in the side.
//     The foot of the ramp is a drawbridge: it's up until the race.
//   - The STOREYS: floors of large squares, each its own color, left open
//     wherever the road comes down through them.
//   - The WINDOW is a hexagon of triangles, and one of the smash walls
//     (checkpoints.js): he crashes in through it. It has a white frame.
//   - The DOORS, red and white crosses, swing open as he comes.
//   - The TOY FARM (toys.js): the hens, pigs, cows and horse, a floor each, and the
//     farmer waving outside. The rooster on the roof is made of tiles (animals.js).
//
// Where things are: the barn's own x is the track's left, its z runs back from
// the front wall, y up from the ground, in meters.

const D = THREE.MathUtils.degToRad;
const S3 = Math.sqrt(3) / 2;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ---- the numbers everything is built from (pure: the smoke test checks them)
export const LOW_ROWS = 5, LOW_STEEP = D(60);     // the roof's steep lower part: this many tiles up the slope
const TOP_ROWS = 6;                               // …and its flatter top part, up to the ridge
export const HEADROOM = 5.5;                      // the floors are open wherever the road below needs this much (m)
export const FENCE_OUT = 1.9;                     // clear floor kept either side of the road, for the fence (m)
export const BRIDGE = 3;                          // the drawbridge is this many tiles long
// how far open the doors are when he's at s (radians): all the way well before he can see round the last bend
export const doorsOpen = (s, m) => D(112) * smooth(m.door - 75, m.door - 35, s);

// The road's cross-section, for the rider and the checkpoints: it's open, so he's
// kept to the road itself. A wall across it is two rows of triangles, widening
// as the fence does; the window's is the whole hexagon.
export function barnShape(cfg) {
  const T = cfg.barn.tile, b = T, H = 2 * S3 * T;
  const rows = (list) => list.flatMap((a, row) => { // a = how many tiles wide the row is at the bottom; + widens, − narrows
    const wide = Math.abs(a), out = [], down = a > 0 ? wide + 1 : wide - 1;
    for (let j = 0; j < wide; j++) out.push({ x: (j - (wide - 1) / 2) * T, up: (row + 1 / 3) * S3 * T, down: false });
    for (let j = 0; j < down; j++) out.push({ x: (j - (down - 1) / 2) * T, up: (row + 2 / 3) * S3 * T, down: true });
    return out;
  });
  return {
    T, N: 2, b, H, clear: 0.05, halfWidthAt: () => b,
    wallTiles: (item, track) => ({ tiles: rows(item.s === track.marks.window ? [2, 3, -4, -3] : [2, 3]), lean: 0, y0: 0.04 }),
    gateTiles() { // straight sides just off the road's edges and a peaked top, like the barn itself
      const out = [], size = 1.05, eave = 3.7, peak = 6.2, x = b + 0.55, slant = Math.atan2(peak - eave, x);
      for (const side of [1, -1]) {
        for (let j = 0; j < 3; j++) out.push({ x: side * x, y: 0.6 + j * 1.2, size });
        for (let j = 0; j < 3; j++) { const k = (j + 0.6) / 3.4; out.push({ x: side * x * (1 - k), y: eave + (peak - eave) * k, roll: -side * slant, size }); }
      }
      out.push({ x: 0, y: peak + 0.1, roll: Math.PI / 4, size });
      return out;
    },
  };
}

// ---- who's at home -----------------------------------------------------------------
// Upright, a phone only shows what's nearly straight ahead, so each one stands
// where the road points before it bends away, or on the outside of a bend, facing
// him as he comes. x, y, z: the barn's own, in meters; yaw: which way it faces (0 =
// toward the back of the barn); size: how tall (m; a storey is 8); at: where along
// the track he is when it calls out to him (m). The smoke test checks that they all
// fit, and that he sees each of them.
export const HERD = (P) => [
  // the hayloft: one straight ahead as he crashes in, one as he comes back round
  { kind: 'hen', size: 6.5, x: -4, y: 3 * P.storey, z: 66, yaw: 3.05, at: 132 },
  { kind: 'hen', size: 6.5, x: 22, y: 3 * P.storey, z: 62, yaw: -0.16, at: 256 },
  // the third floor
  { kind: 'pig', size: 6, x: 19, y: 2 * P.storey, z: 47, yaw: -2.99, at: 372 },
  { kind: 'pig', size: 6, x: -5, y: 2 * P.storey, z: 66, yaw: 2.5, at: 389 },
  // the second
  { kind: 'cow', size: 6.6, x: -25, y: P.storey, z: 84, yaw: 2.25, at: 405 },
  { kind: 'cow', size: 6.6, x: 9, y: P.storey, z: 100, yaw: -2.43, at: 450 },
  // the ground floor
  { kind: 'horse', size: 6.8, x: -11, y: 0, z: 30, yaw: 0.47, at: 498 },
  // outside, beyond where he stops: he's what you see through the open doors
  { kind: 'farmer', size: 14, x: P.X + 73, y: 0, z: P.door.z + 0.5, yaw: -1.57, at: 580 },
  // up on the roof, over the front: he looks down the ramp at whoever's coming
  { kind: 'rooster', x: 0, y: P.ridge - 0.79 * P.T, z: 7, yaw: Math.PI, at: Infinity },
];

export function barnPlan(track, cfg) {
  const c = cfg.barn, T = c.tile, m = track.marks;
  const front = track.toWorld(m.window, 0, 0).z;                     // the front wall
  const X = (c.wide * T) / 2, Z = c.long * T;                        // half as wide, and as long
  const storey = c.storey * T, eaves = storey * (c.storeys - 1);     // the walls end at the hayloft's floor
  const knee = { x: X - LOW_ROWS * T * Math.cos(LOW_STEEP), y: eaves + LOW_ROWS * T * Math.sin(LOW_STEEP) }; // where the roof changes slope
  const flat = Math.acos(knee.x / (TOP_ROWS * T));                   // the top part's slope: whole tiles reach the ridge
  const ridge = knee.y + TOP_ROWS * T * Math.sin(flat);
  const door = track.toWorld(m.door, 0, 0);
  const road = [];                                                   // the road, every meter, in the barn's own x, y, z
  for (let s = m.mouth; s <= m.end; s += 1) { const p = track.toWorld(s, 0, 0); road.push({ s, x: p.x, y: p.y, z: p.z - front }); }
  // how close the road comes to a rectangle of floor, where it's between lo and hi high
  const roadNear = (x0, x1, z0, z1, lo, hi) => {
    let d = Infinity;
    for (const r of road) if (r.y > lo && r.y < hi) d = Math.min(d, Math.hypot(Math.max(x0 - r.x, 0, r.x - x1), Math.max(z0 - r.z, 0, r.z - z1)));
    return d;
  };
  // must this piece of the floor at height y be left out, for the road to come through?
  const open = (x0, x1, z0, z1, y) => roadNear(x0, x1, z0, z1, y - HEADROOM, y - 0.3) < T + FENCE_OUT;
  const floors = [];
  for (let k = 1; k < c.storeys; k++) {
    const y = k * storey, pieces = []; // { x, z, big }: whole large squares, or squares where one doesn't fit
    for (let x = -X; x < X; x += 2 * T) for (let z = 0; z < Z; z += 2 * T) {
      if (!open(x, x + 2 * T, z, z + 2 * T, y)) { pieces.push({ x, z, big: true }); continue; }
      for (const dx of [0, T]) for (const dz of [0, T]) if (!open(x + dx, x + dx + T, z + dz, z + dz + T, y)) pieces.push({ x: x + dx, z: z + dz, big: false });
    }
    floors.push({ y, pieces });
  }
  return { T, X, Z, front, storey, eaves, knee, flat, ridge, door: { z: door.z - front, half: 2 * T, high: 2 * T }, road, roadNear, open, floors };
}

// Lays out the whole barn — nodes and tiles, no drawing — so the smoke test can
// check every tile without a browser.
export function layoutBarn(track, cfg) {
  const c = cfg.barn, m = track.marks, shape = barnShape(cfg), P = barnPlan(track, cfg);
  const { T, X, Z, eaves, knee, flat, ridge } = P;
  const named = (list) => list.map((n) => TILE[n]);
  const root = new THREE.Group();
  root.name = 'barn';
  const kinds = () => ({ sq: new TileSet('sq'), big: new TileSet('big'), tri: new TileSet('tri'), rt: new TileSet('rt'), tall: new TileSet('tall') });
  const still = kinds();                           // never moves: laid out once
  const moving = kinds();                          // the drawbridge and the doors
  const floor = kinds(), bridge = kinds();         // the floors and the road; the drawbridge's bit of it (solid: see tiles.js)
  const animals = kinds();                         // the rooster (solid too)
  const tiler = new Tiler(still, T), mover = new Tiler(moving, T), paver = new Tiler(floor, T);
  const house = new THREE.Object3D();
  house.position.z = P.front;
  root.add(house);

  // each tile lights up with the stretch of road nearest to it
  const near = (x, y, z) => { let best = 0, bd = Infinity; for (const r of P.road) { if (r.s > m.finish) break; const d = (r.x - x) ** 2 + 2 * (r.y - y) ** 2 + (r.z - z) ** 2; if (d < bd) { bd = d; best = r.s; } } return best; };
  const mid = new THREE.Vector3();
  const panel = (origin, U, V, by = tiler) => { // a panel of the house whose tiles each find their own s
    const M = frameOf(origin, U, V), p = by.panel(house, M);
    const wrap = {};
    for (const [k, du, dv] of [['sq', 0.5, 0.5], ['big', 1, 1], ['tri', 0.5, 0.3], ['triDown', 0.5, -0.3], ['tall', 0.5, 0.7]])
      wrap[k] = (u, v, color) => { mid.set((u + du) * T, (v + dv) * T, 0).applyMatrix4(M); p.at(near(mid.x, mid.y, mid.z))[k](u, v, color); return wrap; };
    wrap.rt = (u, v, corner, color) => { mid.set((u + 0.5) * T, (v + 0.5) * T, 0).applyMatrix4(M); p.at(near(mid.x, mid.y, mid.z)).rt(u, v, corner, color); return wrap; };
    return wrap;
  };

  // ---- walls: boards of color, each a large square wide, all the way up -------
  const warm = colorPicker(seeded(21), named(c.wallColors)), cool = colorPicker(seeded(22), named(c.roofColors));
  const rings = c.long / 2, boards = c.wide / 2, up = (c.storeys - 1) * c.storey / 2;
  const doorAt = Math.round((P.door.z - P.door.half) / (2 * T));               // the ring the doors start at
  for (const side of [1, -1]) {
    const W = panel(v3(side * X, 0, 0), ALONG, UP);
    for (let i = 0; i < rings; i++) {
      const color = warm();
      for (let k = 0; k < up; k++) if (!(side > 0 && k === 0 && (i === doorAt || i === doorAt + 1))) W.big(2 * i, 2 * k, color);
    }
  }
  for (const z of [0, Z]) {
    const W = panel(v3(-X, 0, z), ACROSS, UP);
    for (let i = 0; i < boards; i++) { const color = warm(); for (let k = 0; k < up; k++) W.big(2 * i, 2 * k, color); }
    // the gable: rows of triangles as steep as the roof's lower part…
    const G = panel(v3(0, eaves, z), ACROSS, UP), n = c.wide, hex = (u, v, r) => Math.max(Math.abs(v - 2 * S3), S3 * Math.abs(u) + 0.5 * Math.abs(v - 2 * S3)) < r * S3;
    const tri = (u, v, dv, color, down) => {
      const frame = hex(u + 0.5, v + dv, 3), window = hex(u + 0.5, v + dv, 2);
      if (z === 0 && window) return;                                 // (the window: checkpoints.js fills it)
      G[down ? 'triDown' : 'tri'](u, v, frame && !window ? TILE.white : color());
    };
    for (let r = 0; r < LOW_ROWS; r++) {
      const a = n - r;
      for (let j = 0; j < a; j++) tri(-a / 2 + j, r * S3, S3 / 3, warm, false);
      for (let j = 0; j < a - 1; j++) tri(-a / 2 + j + 0.5, (r + 1) * S3, -S3 / 3, warm, true);
    }
    // …then as many whole squares as fit under its top part, a corner triangle at each end
    const T2 = panel(v3(0, knee.y, z), ACROSS, UP), half = (v) => (knee.x / T) * (1 - (v * T) / (ridge - knee.y));
    for (let v = 0; v + 1 <= (ridge - knee.y) / T; v++) {
      const w = Math.floor(half(v + 1));
      for (let u = -w; u < w; u++) T2.sq(u, v, warm());
      if (w + 1 <= half(v)) T2.rt(w, v, 'bl', TILE.white).rt(-w - 1, v, 'br', TILE.white);
    }
  }

  // ---- the roof: a color to each ring --------------------------------------------
  for (const side of [1, -1]) {
    const low = panel(v3(side * X, eaves, 0), ALONG, v3(-side * Math.cos(LOW_STEEP), Math.sin(LOW_STEEP), 0));
    const top = panel(v3(side * knee.x, knee.y, 0), ALONG, v3(-side * Math.cos(flat), Math.sin(flat), 0));
    const ring = colorPicker(seeded(23), named(c.roofColors)); // (the same colors both sides)
    for (let i = 0; i < rings; i++) {
      const color = ring();
      for (let v = 0; v + 1 < LOW_ROWS; v += 2) low.big(2 * i, v, color);
      if (LOW_ROWS % 2) low.sq(2 * i, LOW_ROWS - 1, color).sq(2 * i + 1, LOW_ROWS - 1, color);
      for (let v = 0; v < TOP_ROWS; v += 2) top.big(2 * i, v, color);
    }
  }

  // ---- the tall triangles splayed out down both sides, points on the ground -------
  const legs = colorPicker(seeded(24)), LEG = D(45), legTop = TALL_H * T * Math.cos(LEG);
  for (const side of [1, -1]) {
    const L = panel(v3(side * X, legTop, 0), ALONG, v3(side * Math.sin(LEG), -Math.cos(LEG), 0));
    for (let i = 0; i < c.long; i++) {
      const z = (i + 0.5) * T;
      if (side > 0 && Math.abs(z - P.door.z) < 2 * P.door.half) continue; // room for the doors to swing
      L.tall(i, 0, legs());
    }
  }

  // ---- the floors, each storey its own color, checked light and dark ---------------
  const FLOOR = [[TILE.teal, TILE.mint], [TILE.pink, TILE.purple], [TILE.yellow, TILE.orange]];
  P.floors.forEach((f, k) => {
    const F = panel(v3(0, f.y - 0.05, 0), ACROSS, ALONG, paver), pair = FLOOR[k % FLOOR.length];
    for (const { x, z, big } of f.pieces) {
      const color = pair[(Math.floor(x / (2 * T)) + Math.floor(z / (2 * T)) + 99) % 2];
      F[big ? 'big' : 'sq'](x / T, z / T, color);
    }
  });

  // ---- the road, its fence, and the trestle under the ramp ---------------------------
  const pick = colorPicker(seeded(25)), rail = colorPicker(seeded(26)), splay = D(c.fenceSplay);
  const checks = [...c.checkpoints, m.door - 1];
  const n = Math.round((m.finish + T - m.mouth) / T), segs = [];
  const layer = new Tiler(bridge, T), hinge = new THREE.Object3D(), bridgeAt = m.mouth + BRIDGE * T;
  { const nd = new THREE.Object3D(); track.frame(bridgeAt, nd); root.add(nd); nd.add(hinge); }
  root.updateMatrixWorld(true);
  let last = [0, 0];
  for (let i = 0; i < n; i++) {
    const s = m.mouth + (i + 0.5) * T, nd = new THREE.Object3D(), up = i < BRIDGE;
    track.frame(s, nd);
    root.add(nd);
    if (i < BRIDGE) hinge.attach(nd);
    const a = pick([last[0]]), b = pick([last[1], a]);
    // (where the road bends its squares lap over at the inside: every other pair lies a hair higher)
    (up ? layer : paver).panel(nd, frameOf(v3(-T, 0.02 + 0.02 * (i % 2), -T / 2), ACROSS, ALONG), s).sq(0, 0, a).sq(1, 0, b);
    last = [a, b];
    segs.push({ nd, s, i });
    if (checks.some((q) => Math.abs(q - s) < T * 0.75)) continue; // no fence through a gate, a wall or a doorway
    for (const side of [1, -1])
      (up ? mover : tiler).panel(nd, frameOf(v3(side * T, 0.02, -T / 2), ALONG, v3(side * Math.sin(splay), Math.cos(splay), 0)), s).tri(0, 0, rail());
  }
  // under the ramp, wherever a whole number of tiles just reaches it
  const post = colorPicker(seeded(27));
  for (let k = 1; k * T < eaves; k++) {
    let s = m.mouth;
    while (track.elevation(s) < k * T + 0.3) s += 0.25;
    const p = track.toWorld(s, 0, 0), t = tiler.panel(root, frameOf(v3(-T, 0, p.z), ACROSS, UP), s);
    const color = post();
    for (let v = 0; v < k; v++) t.sq(0, v, color).sq(1, v, color);
  }

  // ---- the doors in the side: a cross of white and red on each -------------------------
  const doors = [1, -1].map((side) => { // side: which jamb it hangs on (+1 = the back one)
    const nd = new THREE.Object3D();
    nd.position.set(X, 0, P.door.z + side * P.door.half);
    house.add(nd);
    const W = mover.panel(nd, frameOf(v3(0, 0, side > 0 ? -2 * T : 0), ALONG, UP), m.door), w = TILE.white, r = TILE.red;
    W.rt(0, 0, 'br', r).rt(0, 0, 'tl', w).rt(1, 0, 'bl', r).rt(1, 0, 'tr', w);
    W.rt(0, 1, 'tr', r).rt(0, 1, 'bl', w).rt(1, 1, 'tl', r).rt(1, 1, 'br', w);
    return { nd, side };
  });

  // ---- the toys, and the rooster --------------------------------------------------------
  const herd = HERD(P).map((spec) => {
    const a = spec.size ? makeToy(spec.kind, spec.size) : makeAnimal(spec.kind, animals, T, near(spec.x, spec.y, spec.z));
    a.node.position.set(spec.x, spec.y, spec.z);
    a.node.rotation.y = spec.yaw;
    house.add(a.node);
    return { ...spec, ...a };
  });

  root.updateMatrixWorld(true);
  // the colors they glow in: a rainbow across the whole barn, not all alike
  const W = new THREE.Vector3();
  for (const sets of [still, floor]) for (const set of Object.values(sets)) for (const tile of set.tiles) {
    W.setFromMatrixPosition(tile.local).applyMatrix4(tile.node.matrixWorld);
    tile.hue = W.x * 0.012 + W.y * 0.016 + W.z * 0.009;
    tile.dim = sets === floor ? 0.45 : 0.7;
  }
  return { root, house, shape, plan: P, still, moving, floor, bridge, animals, segs, hinge, bridgeAt, doors, herd };
}

// Points all over the outside of the barn, and of the ramp near it: the intro
// keeps all of them on the screen as the camera goes round.
export function barnOutline(track, cfg, P = barnPlan(track, cfg)) {
  const out = [];
  for (let z = 0; z <= P.Z; z += P.Z / 8) for (const side of [1, -1]) {
    const add = (x, y) => out.push(v3(side * x, y, P.front + z));
    add(P.X + 5.5, 0); add(P.X, P.eaves); add(P.knee.x, P.knee.y); add(0, P.ridge);
  }
  out.push(v3(0, P.ridge + 14, P.front + 6)); // the rooster
  for (const side of [1, -1]) out.push(track.toWorld(track.marks.finish + 6, side * 7.5, 2)); // the end of the road, out of the doors
  for (let s = track.marks.window - 50; s < track.marks.window; s += 10) for (const lx of [5, -5]) out.push(track.toWorld(s, lx, 0));
  return out;
}

export function buildBarn(scene, track, cfg) {
  const L = layoutBarn(track, cfg), { root, shape, plan: P, hinge, doors, herd } = L, m = track.marks;
  scene.add(root);
  const list = (...parts) => parts.flatMap((p) => Object.values(p)).filter((s) => s.tiles.length);
  const solid = list(L.floor, L.bridge, L.animals), live = list(L.moving, L.bridge, L.animals); // (only the live ones ever move)
  const sets = [...solid, ...list(L.still, L.moving)];
  for (const set of solid) set.material = kit().solid[set.shape];
  for (const set of sets) set.build(scene);
  const herdSets = Object.values(L.animals), glow = new Glow(sets.filter((s) => !herdSets.includes(s)), m.mouth, m.bodyEnd); // (the rooster keeps his own colors)

  let head = { lift: 0, mouth: 1, shake: 0 }, party = null, onCall = () => {};
  // how it's held. For the barn (see intro.js): lift = how far the drawbridge is
  // up, mouth = the rooster's beak, shake = the rooster's head from side to side
  const pose = (p) => { head = { ...head, ...p }; };

  // an animal hops, and calls. On the ride each has a voice of its own (he passes the
  // second pig before the first has finished); when they all jump about at the end, it's
  // one of a kind at a time
  const call = (a, t, loud = 1, how) => { a.hopAt = t; onCall(a.kind, loud, how); };

  function update(t, riderS, boostK) {
    hinge.rotation.x = D(head.lift * 2.6);
    // the doors swing open as he comes down to them (and stay open)
    const wide = doorsOpen(riderS, m);
    for (const d of doors) d.nd.rotation.y = d.side * -wide;
    for (const a of herd) {
      if (!a.called && riderS > a.at && riderS < a.at + 12) { a.called = true; call(a, t, 1, { by: `${a.kind} ${herd.indexOf(a)}` }); }
    }
    if (party) {
      const age = t - party.t0;
      if (age > party.time) party = null;
      else for (const a of herd) if (age >= a.next) { a.next += party.every(a); call(a, t, party.loud); }
    }
    // (his beak only opens while the drawbridge is up: on the ride `mouth` stays 1)
    const crow = head.mouth * Math.min(1, Math.max(0, head.lift) / 8);
    for (const a of herd) a.live(t, t - (a.hopAt ?? -99), a.kind === 'rooster' ? { crow, shake: head.shake } : null);
    root.updateMatrixWorld(true);
    for (const set of live) set.syncMatrices();
    glow.update(t, riderS, boostK);
  }

  return {
    root, shape, segs: L.segs, plan: P, hinge, doors, herd, sets, outline: barnOutline(track, cfg, P), update, pose,
    // every animal that calls says so here: (which, how loud 0..1)
    set onCall(fn) { onCall = fn; },
    flash(s, t, k = 1) { glow.flash(s, t, k); },
    wave(t, from = m.mouth, speed = cfg.intro.waveSpeed * 1.4) { glow.run(t, from, speed); },
    get waving() { return glow.waving; },
    // the animals' turn: in the intro one after another, while the camera goes
    // round ('intro'), or all jumping for joy at the finish ('finish')
    wag(t, kind = 'finish') {
      const order = herd.filter((a) => a.kind !== 'rooster');
      party = kind === 'intro' ? { t0: t, time: cfg.intro.circle, every: () => Infinity, loud: 0.8 } : { t0: t, time: cfg.finish.wagTime, every: () => 1.1 + Math.random() * 0.5, loud: 0.5 };
      for (const a of herd) a.next = Infinity;
      order.forEach((a, i) => { a.next = kind === 'intro' ? 1 + (i * (cfg.intro.circle - 2)) / order.length : 0.8 + 0.23 * i; });
    },
    wagEnd() { party = null; },
    get wagging() { return party !== null; },
    calm() {
      party = null;
      for (const a of herd) { a.called = false; a.hopAt = -99; }
      glow.off();
    },
    // where the finish's confetti pops from: over the doors, and the splayed legs beside them
    spikeTips: () => [-1.6, -0.6, 0.6, 1.6].map((k) => v3(P.X + 1, P.door.high + 1.5, P.front + P.door.z + k * P.door.half)),
  };
}
