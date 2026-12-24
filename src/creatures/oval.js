import * as THREE from 'three';
import { TileSet, Tiler, kit, seeded, colorPicker, frameOf, v3, ALONG, UP, ACROSS, TILE } from '../tiles.js';
import { Glow } from './glow.js';
import { makeAnimal } from './animals.js';
import { makeToy } from './toys.js';
import { Race } from '../race.js';

// The race track: an ellipse of a road, four squares wide, built out of real magnet
// tiles like everything else, every one its true size.
//
//   - The ROAD, rainbow squares: four rings of them, one inside another, each laid
//     by its own length, so they fit all the way round. A black-and-white line
//     across it, and an ARCH over that: the start, and the finish.
//   - The FENCE of triangles leaning out along both edges, and GRASS inside: large
//     squares in two greens.
//   - The STATUE: a horse built of tiles (animals.js) on a stand, outside the first
//     bend, straight ahead of him as he waits. It's a statue, so it stands still, but in
//     the intro it comes alive: it rears up on its hind legs and neighs.
//   - The HORSES he races (toys.js; race.js says where each of them is). They stand
//     at the line looking back at him, and hop round to face the road at the last
//     moment before the lights.
//
// It has the same parts as the other levels' creatures (stego.js, barn.js), so the
// game treats it like one. lx below is always how far left of the middle of the road.

const D = THREE.MathUtils.degToRad, S3 = Math.sqrt(3) / 2;
const ROAD_Y = 0.02;                              // the road lies this far off the floor…
export const RING_Y = 0.05;                       // …and the rings he starts from (pick.js) must lie on top of it (m)
export const CLEAR = 2.8;                         // the fence leans out this far past the road's edge, and a bit (m)
const POST = 3, BEAM = 2;                         // the arch: how tall its posts are, and its beam (tiles)
const clamp = THREE.MathUtils.clamp;

// The road's cross-section, for the rider and the checkpoints: wide and open.
export function ovalShape(cfg) {
  const o = cfg.oval, T = o.tile, b = (o.across * T) / 2;
  return {
    T, N: 1, b, H: S3 * T, pad: 7, clear: 0.15, halfWidthAt: () => b,
    // one row of triangles right across the road, low enough for a horse to jump
    wallTiles() {
      const tiles = [], n = o.across;
      for (let j = 0; j < n; j++) tiles.push({ x: (j - (n - 1) / 2) * T, up: (S3 * T) / 3, down: false });
      for (let j = 0; j <= n; j++) tiles.push({ x: (j - n / 2) * T, up: (2 * S3 * T) / 3, down: true });
      return { tiles, lean: 0, y0: ROAD_Y + 0.03 };
    },
    gateTiles() { // a wide, low arch
      const out = [], size = 1.25, x = b + 0.7, foot = 3.4, top = 7.6;
      for (const side of [1, -1]) for (const y of [0.7, 2.1, 3.5]) out.push({ x: side * x, y, size });
      for (let i = 1; i < 12; i++) { const a = (i / 12) * Math.PI; out.push({ x: x * Math.cos(a), y: foot + (top - foot) * Math.sin(a), roll: a, size }); }
      return out;
    },
  };
}

// Lays out the whole track — nodes and tiles, no drawing — so the smoke test can
// check every tile without a browser.
export function layoutOval(track, cfg) {
  const o = cfg.oval, m = track.marks, shape = ovalShape(cfg), { T, b } = shape;
  const root = new THREE.Group();
  root.name = 'oval';
  const kinds = () => ({ sq: new TileSet('sq'), big: new TileSet('big'), tri: new TileSet('tri'), rt: new TileSet('rt'), tall: new TileSet('tall') });
  const still = kinds(), ground = kinds(), statue = kinds(); // (only the statue ever moves. ground and statue: solid, see tiles.js)
  const tiler = new Tiler(still, T), paver = new Tiler(ground, T), carver = new Tiler(statue, T);

  // the middle of the road, every meter once round: which is nearest to a point?
  const line = [], p0 = v3(0, 0, 0);
  for (let s = 0; s < m.lap; s += 1) { track.toWorld(s, 0, 0, p0); line.push({ s, x: p0.x, z: p0.z, h: track.heading(s) }); }
  const nearest = (x, z) => { let best = null, d = Infinity; for (const p of line) { const e = (p.x - x) ** 2 + (p.z - z) ** 2; if (e < d) { d = e; best = p; } } const left = (x - best.x) * Math.cos(best.h) - (z - best.z) * Math.sin(best.h); return { s: best.s, lx: Math.sign(left) * Math.sqrt(d) }; };

  // Spots every T meters (as near as goes evenly) round the ring that runs lx to the
  // left of the middle; each { s, nd }: a node there, facing along the road
  const ring = (lx) => {
    const far = [0]; // how far round this ring is, for each step of s
    const STEP = 0.25, steps = Math.round(m.lap / STEP);
    for (let i = 1; i <= steps; i++) { const s = (i - 0.5) * STEP; far.push(far[i - 1] + STEP * (1 - track.curvature(clamp(s, 0.5, m.lap)) * lx)); }
    const n = Math.floor(far[steps] / T), out = [];
    for (let k = 0, i = 0; k < n; k++) {
      const want = ((k + 0.5) / n) * far[steps];
      while (far[i + 1] < want) i++;
      const s = (i + (want - far[i]) / (far[i + 1] - far[i])) * STEP, nd = new THREE.Object3D();
      track.toWorld(s, lx, 0, nd.position);
      nd.rotation.y = track.heading(s);
      root.add(nd);
      out.push({ s, nd, k });
    }
    return out;
  };

  // ---- the road ---------------------------------------------------------------------
  const segs = [], rand = seeded(31), near = (s, at, r) => Math.abs(((s - at + m.lap * 1.5) % m.lap) - m.lap / 2) < r;
  for (let j = 0; j < o.across; j++) {
    const lx = (j - (o.across - 1) / 2) * T, color = colorPicker(rand);
    for (const { s, nd, k } of ring(lx)) {
      const onLine = near(s, m.line, T); // the line: two rows of black and white (well, the set's white and its darkest blue)
      // (where the road bends, its squares lap over at the inside: every other one lies a hair higher)
      paver.panel(nd, frameOf(v3(-T / 2, ROAD_Y + 0.015 * ((k + j) % 2), -T / 2), ACROSS, ALONG), s)
        .sq(0, 0, onLine ? ((s > m.line ? 1 : 0) + j) % 2 ? TILE.white : TILE.deep : color());
      if (j === 0) segs.push({ nd, s });
    }
  }
  // ---- the fence, along both edges ------------------------------------------------------
  const rail = colorPicker(seeded(32)), splay = D(o.fenceSplay), checks = [...o.checkpoints];
  for (const side of [1, -1]) for (const { s, nd } of ring(side * b)) {
    if (near(s, m.line, 5) || checks.some((c) => near(s, c, 2.6))) continue; // no fence through the arch, a gate or a wall
    tiler.panel(nd, frameOf(v3(0, ROAD_Y, -T / 2), ALONG, v3(side * Math.sin(splay), Math.cos(splay), 0)), s).tri(0, 0, rail());
  }
  // ---- the grass: large squares, and squares where one doesn't fit -----------------------
  const xs = line.map((p) => p.x), zs = line.map((p) => p.z), G = 2 * T;
  const grass = paver.panel(root, frameOf(v3(0, 0.01, 0), ALONG, ACROSS)); // (u runs along z, v along x: so it faces up)
  const inside = (x, z, size) => [[0, 0], [1, 0], [0, 1], [1, 1], [0.5, 0], [0.5, 1], [0, 0.5], [1, 0.5]].every(([a, c]) => nearest(x + a * size, z + c * size).lx > b + CLEAR);
  for (let gx = Math.floor(Math.min(...xs) / G); gx * G < Math.max(...xs); gx++) for (let gz = Math.floor(Math.min(...zs) / G); gz * G < Math.max(...zs); gz++) {
    const x = gx * G, z = gz * G, color = (gx + gz) % 2 ? TILE.green : TILE.mint;
    if (nearest(x + T, z + T).lx < 0) continue;
    grass.at(nearest(x + T, z + T).s);
    if (inside(x, z, G)) { grass.big(z / T, x / T, color); continue; }
    for (const dx of [0, 1]) for (const dz of [0, 1]) if (inside(x + dx * T, z + dz * T, T)) grass.sq(z / T + dz, x / T + dx, color);
  }

  // ---- the arch over the line: posts and a beam of black and white, a rainbow on top -------
  const arch = new THREE.Object3D(), half = b / T + 1, flag = (u, v) => ((u + v) % 2 ? TILE.white : TILE.deep), bunting = colorPicker(seeded(33));
  track.frame(m.line, arch);
  root.add(arch);
  arch.updateMatrixWorld(true);
  const A = (x, y, z, U, V) => tiler.panel(arch, frameOf(v3(x * T, y * T, z * T), U, V), m.line);
  for (const z of [-0.5, 0.5]) {
    for (const x of [-half, half - 1]) { const P = A(x, 0, z, ACROSS, UP); for (let v = 0; v < POST; v++) P.sq(0, v, bunting()); }
    const B = A(-half, POST, z, ACROSS, UP);
    for (let u = 0; u < 2 * half; u++) { for (let v = 0; v < BEAM; v++) B.sq(u, v, flag(u, v)); B.tri(u, BEAM, bunting()); }
  }
  for (const x of [-half, -half + 1, half - 1, half]) { const P = A(x, 0, -0.5, ALONG, UP); for (let v = 0; v < POST; v++) P.sq(0, v, bunting()); }
  for (const x of [-half, half]) { const P = A(x, POST, -0.5, ALONG, UP); for (let v = 0; v < BEAM; v++) P.sq(0, v, flag(0, v)); }

  // ---- the statue ----------------------------------------------------------------------
  const st = o.statue, stand = new THREE.Object3D(), W = 5, L = 9, at = nearest(st.x, st.z).s;
  stand.position.set(st.x, 0, st.z);
  stand.rotation.y = D(st.yaw);
  root.add(stand);
  const S = (x, y, z, U, V) => carver.panel(stand, frameOf(v3(x * T, y * T, z * T), U, V), at);
  for (const k of [-0.5, 0.5]) {
    const f = S(-W / 2, 0, k * L, ACROSS, UP), e = S(k * W, 0, -L / 2, ALONG, UP);
    for (let u = 0; u < W; u++) f.sq(u, 0, u % 2 ? TILE.purple : TILE.yellow);
    for (let u = 0; u < L; u++) e.sq(u, 0, u % 2 ? TILE.purple : TILE.yellow);
  }
  const lid = S(-W / 2, 1, -L / 2, ACROSS, ALONG);
  for (let u = 0; u < W; u++) for (let v = 0; v < L; v++) lid.sq(u, v, (u + v) % 2 ? TILE.sky : TILE.white);
  const horse = makeAnimal('horse', statue, T, at);
  horse.node.position.y = T;
  horse.live(0, 99);
  stand.add(horse.node);

  // ---- the horses ----------------------------------------------------------------------
  const herd = o.horses.field.map((h) => {
    const a = makeToy('horse', o.horses.size, { strap: TILE[h.color] });
    root.add(a.node);
    return { ...a, ...h };
  });

  root.updateMatrixWorld(true);
  // the colors it glows in: a rainbow across the whole track, not all alike
  const V = v3(0, 0, 0);
  for (const sets of [still, ground, statue]) for (const set of Object.values(sets)) for (const tile of set.tiles) {
    V.setFromMatrixPosition(tile.local).applyMatrix4(tile.node.matrixWorld);
    tile.hue = V.x * 0.009 + V.y * 0.03 + V.z * 0.007;
    tile.dim = sets === ground ? 0.45 : 0.8;
  }
  return { root, shape, still, ground, statue, segs, stand, horse, herd, arch, half, nearest };
}

// Points all round the outside, and the top of the statue: the intro keeps all of
// them on the screen as the camera goes round.
export function ovalOutline(track, cfg) {
  const o = cfg.oval, b = (o.across * o.tile) / 2 + CLEAR, out = [], T = o.tile;
  for (let s = 0; s < track.marks.lap; s += track.marks.lap / 36) out.push(track.toWorld(s, -b, 0), track.toWorld(s, -b, 2));
  out.push(v3(o.statue.x - 18, 0, o.statue.z), v3(o.statue.x, 6 * T, o.statue.z));
  for (const lx of [-1, 1]) out.push(track.toWorld(track.marks.line, lx * (b + 2), (POST + BEAM + S3) * T));
  return out;
}

export function buildOval(scene, track, cfg) {
  const L = layoutOval(track, cfg), { root, shape, stand, horse, herd } = L, o = cfg.oval, m = track.marks, T = o.tile;
  scene.add(root);
  const list = (part) => Object.values(part).filter((s) => s.tiles.length);
  const statue = list(L.statue), solid = [...list(L.ground), ...statue], sets = [...solid, ...list(L.still)];
  for (const set of solid) set.material = kit().solid[set.shape];
  for (const set of sets) set.build(scene);
  const glow = new Glow(sets, m.mouth, m.bodyEnd);
  const race = new Race(o.horses, { finish: m.finish, walls: o.checkpoints.filter((_, i) => i % 2), decel: cfg.finishDecel });

  let head = { lift: 0, mouth: 1, shake: 0, rear: 0 }, standing = true, party = null, onCall = () => {};
  // how it's held. For the race track (see intro.js): lift = the horses look back at
  // him, and as it comes down they hop round to face the road; rear = the statue rears up
  const pose = (p) => { head = { ...head, ...p }; };
  // each of the four has a voice of its own (config: pitch); two at most neigh at once
  const neigh = (a, loud) => onCall('horse', loud, { pitch: a.pitch, by: `racers ${herd.indexOf(a) % 2}` });
  const call = (a, t, loud = 1) => { a.hopAt = t; neigh(a, loud); };

  // The horses run. Call it every frame, before update(). go: the light is green
  function run(dt, t, rider, go) {
    for (const { i, passed } of race.step(dt, rider, go)) if (passed) call(herd[i], t); // he's passed it: it neighs
    if (go && !race.off) { race.off = true; neigh(herd[0], 0.8); } // and they're off!
    if (!go) race.off = false;
  }

  function update(t, riderS, boostK) {
    if (party) {
      const age = t - party.t0;
      if (age > party.time) party = null;
      else for (const a of herd) if (age >= a.next) { a.next += party.every(); call(a, t, party.loud); }
    }
    // hopping round: 1 = looking back at him … 0 = facing the road
    const k = clamp(head.lift / cfg.intro.headUp, 0, 1), hopRound = 4 * 1.1 * k * (1 - k);
    herd.forEach((a, i) => {
      const r = race.runners[i], fast = clamp(r.v / 12, 0, 1), beat = (r.s / o.horses.stride + i * 0.37) * Math.PI;
      const high = race.jump(r), up = race.jump(r, 0.4) - race.jump(r, -0.4);
      a.live(t + i * 1.9, t - (a.hopAt ?? -99));
      track.toWorld(r.s, r.lx, 0, a.node.position);
      a.node.position.y = ROAD_Y + hopRound + Math.max(high, fast * o.horses.bound * Math.abs(Math.sin(beat)));
      a.node.rotation.set(0, track.heading(r.s) + Math.PI * k, 0);
      a.body.rotation.x += high ? -clamp(up * 0.45, -0.5, 0.5) : fast * 0.17 * Math.cos(beat * 2 + 0.6); // rocking as it gallops
    });
    if (head.rear > 0 || !standing) { // (…and once more when it's down again)
      horse.live(0, 99, { rear: head.rear, mouth: head.mouth, paw: t });
      stand.updateMatrixWorld(true);
      for (const set of statue) set.syncMatrices();
      standing = head.rear === 0;
    }
    glow.update(t, riderS, boostK);
  }

  return {
    root, shape, statue: horse, segs: L.segs, herd, race, sets, outline: ovalOutline(track, cfg), update, run, pose, ringY: RING_Y,
    // the horses call through here: (which, how loud 0..1, { pitch, by })
    set onCall(fn) { onCall = fn; },
    flash(s, t, k = 1) { glow.flash(s, t, k); },
    wave(t, from = m.mouth, speed = cfg.intro.waveSpeed * 1.4) { glow.run(t, from, speed); },
    get waving() { return glow.waving; },
    smashed(s) { race.smashed(s); },
    // the horses' turn: in the intro one after another, while the camera goes round
    // ('intro'), or all jumping for joy at the finish ('finish')
    wag(t, kind = 'finish') {
      party = kind === 'intro' ? { t0: t, time: cfg.intro.circle, every: () => Infinity, loud: 0.7 } : { t0: t, time: cfg.finish.wagTime, every: () => 1 + Math.random() * 0.4, loud: 0.5 };
      herd.forEach((a, i) => { a.next = kind === 'intro' ? 1 + (i * (cfg.intro.circle - 2)) / herd.length : 0.6 + 0.25 * i; });
    },
    wagEnd() { party = null; },
    get wagging() { return party !== null; },
    calm() {
      party = null;
      for (const a of herd) a.hopAt = -99;
      race.reset();
      glow.off();
    },
    // where the finish's confetti pops from: along the top of the arch
    spikeTips: () => [-0.75, -0.25, 0.25, 0.75].map((k) => L.arch.localToWorld(v3(k * L.half * T, (POST + BEAM) * T, 0))),
  };
}
