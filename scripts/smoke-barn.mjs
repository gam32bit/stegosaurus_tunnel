// The barn's logic test — no browser needed (smoke.mjs is the stegosaurus's, and
// has the driving rules they share). Checks what the barn promises: nothing ever
// stands in the road or between the camera and the car, he sees every animal on a
// phone held upright, the ride is as long as the stegosaurus's, and it's all real tiles.
import * as THREE from 'three';
import { CFG } from '../src/config.js';
import { stegoTrack, barnTrack } from '../src/track.js';
import { layoutBarn, barnShape, barnOutline, doorsOpen, FENCE_OUT, BRIDGE } from '../src/creatures/barn.js';
import { SHAPES } from '../src/tiles.js';
import { Rider, laneLimit } from '../src/rider.js';
import { CAR_PROFILE, CAR_HALF_LEN } from '../src/vehicles/car.js';
import { TRAIN_PROFILE, TRAIN_HALF_LEN } from '../src/vehicles/train.js';
import { YELLOW_PROFILE, YELLOW_HALF_LEN } from '../src/vehicles/yellow.js';
import { BLUE_PROFILE, BLUE_HALF_LEN } from '../src/vehicles/blue.js';
import { planCourse, CourseBrain } from '../src/checkpoints.js';
import { bendLean } from '../src/camera.js';
import { checkWeave } from './weave.mjs';
import { planIntro, barnViews, IntroClock, headAt, introTimes, RIDE_POSE } from '../src/intro.js';

let failures = 0;
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`);
  if (!ok) failures++;
};
const deg = THREE.MathUtils.radToDeg, V = () => new THREE.Vector3();
const track = barnTrack(CFG), m = track.marks, shape = barnShape(CFG), c = { ...CFG.cam, ...CFG.barn.cam }, DT = 1 / 60;
const VEHICLES = [
  { name: 'car', profile: CAR_PROFILE, halfLen: CAR_HALF_LEN, camH: CFG.cam.height, camLook: CFG.cam.lookUp },
  { name: 'train', profile: TRAIN_PROFILE, halfLen: TRAIN_HALF_LEN, camH: CFG.train.camHeight, camLook: CFG.train.camLookUp },
  { name: 'yellow', profile: YELLOW_PROFILE, halfLen: YELLOW_HALF_LEN, camH: CFG.yellow.camHeight, camLook: CFG.yellow.camLookUp },
  { name: 'blue', profile: BLUE_PROFILE, halfLen: BLUE_HALF_LEN, camH: CFG.blue.camHeight, camLook: CFG.blue.camLookUp },
];
for (const v of VEHICLES) v.maxLane = laneLimit(shape, v.profile, CFG.barn.weave);

// ---- the road ----------------------------------------------------------------
{
  check('marks in order', m.start < m.mouth && m.mouth < m.window && m.window < m.door && m.door < m.finish && m.finish < m.end);
  const other = stegoTrack(CFG).marks.finish;
  check("about as long a race as the stegosaurus's", Math.abs(m.finish / other - 1) < 0.05, `${m.finish.toFixed(0)} m vs ${other.toFixed(0)} m`);
  let worst = 0, maxK = 0, steep = 0, dir = 0, ends = 0;
  const a = V(), b = V(), f = V(), o = new THREE.Object3D();
  for (let s = 0; s < m.end - 1; s += 0.5) {
    worst = Math.max(worst, Math.abs(track.toWorld(s, 0, 0, a).distanceTo(track.toWorld(s + 1, 0, 0, b)) - 1));
    maxK = Math.max(maxK, Math.abs(track.curvature(s)));
    steep = Math.max(steep, Math.abs(track.pitch(s)));
    if (s < 0.5) continue;
    track.frame(s, o); o.updateMatrixWorld(true);
    dir = Math.max(dir, f.set(0, 0, 1).transformDirection(o.matrixWorld).angleTo(b.subVectors(track.toWorld(s + 0.25, 0, 0, b), track.toWorld(s - 0.25, 0, 0, a)).normalize()));
  }
  check('distance along the road is real distance', worst < 0.01, `worst error ${worst.toFixed(4)} per meter`);
  check('no turn is tighter than 15 m', 1 / maxK >= 15, `${(1 / maxK).toFixed(1)} m`);
  check('no slope steeper than 15°', deg(steep) <= 15, `${deg(steep).toFixed(1)}°`);
  check('tiles and vehicles face the way the road really goes', dir < 0.01);
  for (const [s0, s1] of [[0, m.mouth], [m.door - 5, m.end]]) for (let s = s0; s <= s1; s += 0.5) ends = Math.max(ends, Math.abs(track.elevation(s)), Math.abs(track.pitch(s)));
  check('the start and the finish are flat on the ground', ends < 1e-3, `worst ${ends.toExponential(1)}`);
  const floors = new Set(); for (let s = m.window; s < m.door; s++) if (Math.abs(track.pitch(s)) < 1e-6) floors.add(Math.round(track.elevation(s)));
  check('it goes through every storey, top to bottom', floors.size === CFG.barn.storeys, [...floors].join(' → ') + ' m up');
}

// ---- the tiles ---------------------------------------------------------------
const L = layoutBarn(track, CFG), P = L.plan;
const lists = { still: L.still, moving: L.moving, floor: L.floor, bridge: L.bridge, animals: L.animals };
for (const d of L.doors) d.nd.rotation.y = d.side * -doorsOpen(m.door, m); // (the doors as they are when he gets there)
L.root.updateMatrixWorld(true);
const tiles = []; // every one of them: its corners in the world, its middle and how far they are from it
{
  const c0 = V(), c1 = V(), c2 = V(), W = new THREE.Matrix4(), T = P.T, bad = [], kinds = {};
  const owner = (nd) => { for (let o = nd; o; o = o.parent) { const a = L.herd.find((h) => h.node === o); if (a) return a; } return null; };
  for (const [part, sets] of Object.entries(lists)) for (const [name, set] of Object.entries(sets)) for (const t of set.tiles) {
    kinds[name] = (kinds[name] ?? 0) + 1;
    t.local.extractBasis(c0, c1, c2);
    let off = Math.max(Math.abs(c0.length() - T), Math.abs(c1.length() - T), Math.abs(c2.length() - 1), Math.abs(c0.dot(c1)) / T);
    for (let o = t.node; o; o = o.parent) off = Math.max(off, Math.abs(o.scale.x - 1), Math.abs(o.scale.y - 1), Math.abs(o.scale.z - 1));
    if (off > 1e-6) bad.push(`${part} ${name}`);
    W.multiplyMatrices(t.node.matrixWorld, t.local);
    const pts = SHAPES[name].pts.map(([x, y]) => new THREE.Vector3(x, y, 0).applyMatrix4(W));
    const mid = pts.reduce((q, p) => q.add(p), V()).divideScalar(pts.length);
    tiles.push({ part, name, pts, mid, r: Math.max(...pts.map((p) => p.distanceTo(mid))), animal: part === 'animals' ? owner(t.node) : null, s: t.s });
  }
  check('every tile is a real tile at its real size', bad.length === 0, bad.length ? bad.slice(0, 5).join(', ') : `${tiles.length} tiles: ${Object.entries(kinds).map(([k, v]) => `${v} ${k}`).join(', ')}`);
  const other = [], toys = L.herd.filter((a) => a.kind !== 'rooster');
  L.root.traverse((o) => { if (o.isMesh) other.push(o); });
  check('…and nothing in it is anything but tiles and the toy farm', other.length === toys.length && toys.every((a) => other.includes(a.body)), `${toys.length} toys`);
  check('no more tiles than the phone should manage', tiles.length <= 2200, `${tiles.length}, at most 2200 (1887 were tried on it, and ran well)`);
}
// points all over each toy's skin (every 5th corner of it), in the world
for (const a of L.herd) if (a.body) {
  const at = a.body.geometry.attributes.position;
  a.pts = [];
  for (let i = 0; i < at.count; i += 5) a.pts.push(new THREE.Vector3().fromBufferAttribute(at, i).applyMatrix4(a.body.matrixWorld));
}
const tri = new THREE.Triangle(), q0 = V();
const fan = (t, fn) => { for (let i = 1; i < t.pts.length - 1; i++) fn(t.pts[0], t.pts[i], t.pts[i + 1]); };
const toTile = (p, t) => { let d = Infinity; fan(t, (a, b, d3) => { d = Math.min(d, tri.set(a, b, d3).closestPointToPoint(p, q0).distanceTo(p)); }); return d; };
// the nearest tile to a point, up to `far` away
const nearest = (p, far, which = tiles) => { let d = far, tile = null; for (const t of which) if (t.mid.distanceTo(p) - t.r < d) { const e = toTile(p, t); if (e < d) { d = e; tile = t; } } return { d, tile }; };
const ray = new THREE.Ray(), hit = V(), half = V();
// the first tile that a straight line from a to b goes through
const between = (a, b, which) => {
  const far = a.distanceTo(b); ray.origin.copy(a); ray.direction.subVectors(b, a).divideScalar(far); half.lerpVectors(a, b, 0.5);
  for (const t of which) {
    if (t.mid.distanceTo(half) > t.r + far / 2 || ray.distanceSqToPoint(t.mid) > t.r * t.r) continue;
    let through = false;
    fan(t, (x, y, z) => { if (ray.intersectTriangle(x, y, z, false, hit) && hit.distanceTo(a) < far) through = true; });
    if (through) return t;
  }
  return null;
};
const named = (t) => (t.animal ? `the ${t.animal.kind}` : `${t.part} ${t.name}`) + ` at (${(t.mid.x).toFixed(0)}, ${t.mid.y.toFixed(0)}, ${(t.mid.z - P.front).toFixed(0)})`;

// ---- nothing in the road ---------------------------------------------------------
{
  const p = V(), cam = V(), look = V(), car = V();
  const solid = tiles; // (the toys are checked below: they all stand well clear of the road, so none can get in the way)
  let worst = Infinity, at = '', blocked = null, camWorst = Infinity, camAt = '';
  for (const v of VEHICLES) {
    const top = Math.max(...v.profile.map(([h]) => h));
    for (let s = m.mouth; s < m.end; s += 1) for (const lane of [-v.maxLane, v.maxLane]) for (const [h, hw] of v.profile) for (const side of [1, -1]) {
      track.toWorld(s, -lane + side * hw, Math.max(0.35, h), p);
      const n = nearest(p, 0.3, solid);
      if (n.tile && n.d < worst) { worst = n.d; at = `${v.name} at ${s.toFixed(0)} m vs ${named(n.tile)}`; }
    }
    track.toWorld(0, 0, top, p);
    for (const boost of [0, 1]) for (const lane of [-v.maxLane, 0, v.maxLane]) for (let s = c.dist + 3; s < m.finish; s += 1) {
      const back = c.dist + boost * CFG.boost.pullBack;
      const [leanCam, leanLook] = bendLean(track.curvature(s), back + c.lookAhead, c);
      track.toWorld(s - back, -lane * c.follow + leanCam, v.camH + boost * 0.12, cam);
      track.toWorld(s, -lane, 0.6, car);
      track.toWorld(s + c.lookAhead, -lane * c.follow + leanLook, v.camLook, look);
      const b = between(cam, car, solid) ?? between(cam, look, solid);
      if (b && !blocked) blocked = `${v.name} at ${s.toFixed(0)} m, lane ${lane.toFixed(1)}: ${named(b)}`;
      const n = nearest(cam, 0.6, solid);
      if (n.tile && n.d < camWorst) { camWorst = n.d; camAt = `${v.name} at ${s.toFixed(0)} m vs ${named(n.tile)}`; }
    }
  }
  check('nothing stands in the road, for any vehicle in any lane', worst > 0.1, worst === Infinity ? 'nothing within 0.3 m' : `closest ${worst.toFixed(2)} m: ${at}`);
  check('nothing ever comes between the camera and the car', !blocked, blocked ?? '');
  check('…and the camera itself never brushes a tile', camWorst > 0.4, camWorst === Infinity ? 'nothing within 0.6 m' : `closest ${camWorst.toFixed(2)} m: ${camAt}`);
}

// ---- the window, the doors, the walls --------------------------------------------
{
  const items = planCourse(CFG, CFG.barn), cps = items.filter((i) => i.kind !== 'pad'), pads = items.filter((i) => i.kind === 'pad');
  check('checkpoints alternate gate, wall, gate…', cps.every((x, i) => x.kind === (i % 2 ? 'wall' : 'gate')), cps.map((x) => `${x.kind[0]}${x.s}`).join(' '));
  const window = cps.find((x) => x.s === m.window);
  check('the window is one of the smash walls', window?.kind === 'wall');
  // the first boost: on the ramp, right before the first wall, and long enough to take him through the window
  const [first, second] = pads, wall = cps.find((x) => x.kind === 'wall'), before = cps.filter((x) => x.s < first.s).at(-1);
  check('the first boost is on the ramp, right before the first wall he breaks through', pads.length === 2 && first.s > m.mouth + BRIDGE * P.T + 3 && wall.s < m.window && wall.s - first.s === 20 && !cps.some((x) => x.s > first.s && x.s < wall.s), `pad ${first.s} m, wall ${wall.s} m, window ${m.window} m`);
  check('…with a moment to see it coming, once the gate before it brings it out', first.s - before.s >= 15, `${first.s - before.s} m`);
  { const r = new Rider(track, CFG, 0); r.reset(first.s); r.speed = CFG.cruise; r.startBoost(); while (r.s < m.window) r.update(DT); check('…and he is still in it when he crashes in through the window', r.boostT > 0.5, `${r.boostT.toFixed(1)} s of it left`); }
  // the second: once he's gone past the horse. (Past = it has left the screen of a phone held upright)
  { const horse = L.herd.find((a) => a.kind === 'horse'), half = Math.atan(Math.tan(THREE.MathUtils.degToRad(CFG.cam.fovPortrait / 2)) * (412 / 860)), cam = V(), look = V(); let gone = 0;
    for (let s = 496; s < m.door; s += 0.5) { track.toWorld(s - c.dist, 0, 0, cam); track.toWorld(s + c.lookAhead, 0, 0, look); const a = Math.atan2(horse.x - cam.x, horse.z + P.front - cam.z) - Math.atan2(look.x - cam.x, look.z - cam.z); if (Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) < half) gone = s; }
    check('the second boost is right after he passes the horse, and before the doors', second.s > gone && second.s - gone < 12 && second.s < m.door - 30 && !cps.some((x) => x.s > second.s), `the horse leaves the screen at ${gone} m, pad ${second.s} m, doors ${m.door.toFixed(0)} m`); }
  const seen = [], brain = new CourseBrain(items);
  for (let s = 0; s < m.end; s += 0.5) for (const ev of brain.update(s)) seen.push(ev.type[0] + (ev.meter ?? ''));
  // (the pips are full whenever a boost is waiting: at once for the first; for the second, with the last three before it)
  check('the rules pay out in order', seen.join(' ') === 'g3 r b w0 g0 w1 g2 w3 r b', seen.join(' '));
  checkWeave(check, { track, items, shape, cam: c, cfg: CFG, vehicles: VEHICLES });

  // the window's triangles fill exactly the hole left in the front wall
  const h = (Math.sqrt(3) / 2) * P.T, tri3 = (w) => (w.down ? [[-P.T / 2, h / 3], [P.T / 2, h / 3], [0, (-2 * h) / 3]] : [[-P.T / 2, -h / 3], [P.T / 2, -h / 3], [0, (2 * h) / 3]]);
  const W = shape.wallTiles(window, track), at = track.toWorld(m.window, 0, 0), front = tiles.filter((t) => t.part === 'still' && Math.abs(t.mid.z - P.front) < 0.01 && t.mid.y > P.eaves - 5);
  let edge = 0, covered = 0;
  for (const w of W.tiles) {
    const mid = V().set(w.x, at.y + W.y0 + w.up, P.front);
    if (nearest(mid, 0.5, front).d < 0.4) covered++;
    for (const [x, y] of tri3(w)) { const d = nearest(V().set(w.x + x, at.y + W.y0 + w.up + y, P.front), 9, front).d; if (Math.hypot(w.x + x, w.up + y - 2 * h) > 1.6 * P.T) edge = Math.max(edge, d); }
  }
  check('its glass is whole triangles that fill the hole in the front wall', W.tiles.length === 24 && covered === 0 && edge < 0.3, `${W.tiles.length} tiles, ${edge.toFixed(2)} m from its frame`);
  const plain = shape.wallTiles(cps.find((x) => x.kind === 'wall' && x !== window), track).tiles;
  const wide = Math.min(...[0.3, 1.5, 3].map((y) => 2 * Math.max(...plain.flatMap((w) => tri3(w).filter(([, dy]) => Math.abs(w.up + dy - y) < h).map(([dx]) => Math.abs(w.x + dx))))));
  check("the walls inside reach across the road, so he can't miss", wide >= 2 * shape.b - 0.01, `${wide.toFixed(1)} m of ${(2 * shape.b).toFixed(1)}`);
  const door = track.toWorld(m.door, 0, 0), h1 = track.heading(m.door);
  check('the road goes out through the middle of the doors, straight', Math.abs(door.x - P.X) < 0.05 && Math.abs(door.z - P.front - P.door.z) < 0.05 && Math.abs(Math.sin(h1) - 1) < 1e-3, `x ${door.x.toFixed(2)}, z ${(door.z - P.front).toFixed(2)}, heading ${deg(h1).toFixed(1)}°`);
  check('the doors are wide open before he can reach them', doorsOpen(m.door - 30, m) === doorsOpen(m.door, m) && doorsOpen(m.window, m) === 0);
}

// ---- the animals ------------------------------------------------------------------
{
  const inside = L.herd.filter((a) => a.z < P.Z && a.kind !== 'rooster' && Math.abs(a.x) < P.X), house = tiles.filter((t) => t.part === 'still' || t.part === 'moving');
  const road = [];
  for (let s = m.mouth; s < m.end; s += 0.5) road.push(track.toWorld(s, 0, 0));
  const kinds = new Set(L.herd.map((a) => a.kind));
  check('hens, pigs, cows and the horse, a floor each; the farmer outside and the rooster on the roof', [...kinds].join() === 'hen,pig,cow,horse,farmer,rooster' && L.herd.find((a) => a.kind === 'farmer').x > P.X + 20 && [...new Set(inside.map((a) => a.y))].every((y) => new Set(inside.filter((a) => a.y === y).map((a) => a.kind)).size === 1) && new Set(inside.map((a) => a.y)).size === CFG.barn.storeys, L.herd.map((a) => a.kind).join(', '));
  const cam = V(), look = V(), dir = V(), to = V(), solid = tiles.filter((t) => t.part === 'floor');
  {
    const pts = tiles.filter((t) => t.animal?.kind === 'rooster').flatMap((t) => t.pts), over = pts.map((p) => p.y - (P.ridge - Math.abs(p.x) * Math.tan(P.flat)));
    const low = Math.min(...pts.map((p) => p.y)), feet = pts.map((p, i) => [p, over[i]]).filter(([p]) => p.y < low + 0.1).map(([, d]) => d);
    check('the rooster stands on the roof: feet on it, nothing sunk into it', feet.length === 4 && Math.max(...feet) < 0.4 && Math.min(...over) > -0.4, `feet ${Math.max(...feet).toFixed(2)} m over it, lowest bit ${Math.min(...over).toFixed(2)} m`);
  }
  for (const a of L.herd) {
    const pts = a.pts ?? tiles.filter((t) => t.animal === a).flatMap((t) => t.pts);
    let clear = Infinity, wall = Infinity, sink = Infinity;
    for (const p of pts) {
      sink = Math.min(sink, p.y - a.y);
      for (const r of road) if (p.y > r.y - 0.6 && p.y < r.y + 6) clear = Math.min(clear, Math.hypot(p.x - r.x, p.z - r.z) - shape.b);
    }
    if (a.pts) for (let i = 0; i < pts.length; i += 7) wall = Math.min(wall, nearest(pts[i], 3, house).d);
    check(`the ${a.kind} at ${a.y} m up stands clear of the road and the walls`, clear > FENCE_OUT && wall > 0.1 && sink > -0.1, `${clear.toFixed(1)} m from the road's edge, ${wall === Infinity ? 'over 3' : wall.toFixed(1)} m from a wall`);
    if (a.kind !== 'rooster' && a.y > 0) {
      // under its feet and over its head
      const feet = pts.filter((p) => p.y < a.y + 0.6), deck = P.floors.find((f) => f.y === a.y).pieces, over = P.floors.find((f) => f.y > a.y);
      const on = feet.every((p) => deck.some((d) => p.x >= d.x - 0.7 && p.x <= d.x + (d.big ? 2 : 1) * P.T + 0.7 && p.z - P.front >= d.z - 0.7 && p.z - P.front <= d.z + (d.big ? 2 : 1) * P.T + 0.7));
      const tall = Math.max(...pts.map((p) => p.y)) + a.hop;
      check('…with floor under all of it, and room to hop', on && (!over || tall < over.y), over ? `${(over.y - tall).toFixed(1)} m to spare` : 'under the roof');
    }
    if (a.kind === 'rooster') continue;
    // on a phone held upright, riding down the middle: how long it's on the
    // screen, with no floor in the way (a boost makes it shorter)
    const wideness = Math.atan(Math.tan(THREE.MathUtils.degToRad(CFG.cam.fovPortrait / 2)) * (412 / 860)), head = V().set(a.x, a.y + a.height * 0.6, P.front + a.z);
    let first = null, last = null, n = 0;
    for (let s = m.window; s < m.end - 20; s += 0.5) {
      track.toWorld(s - c.dist, 0, c.height, cam); track.toWorld(s + c.lookAhead, 0, c.lookUp, look);
      dir.subVectors(look, cam); to.subVectors(head, cam);
      const off = Math.atan2(to.x, to.z) - Math.atan2(dir.x, dir.z), size = to.length();
      if (Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) > wideness || size > 100 || Math.abs(Math.atan2(to.y, Math.hypot(to.x, to.z)) - Math.atan2(dir.y, Math.hypot(dir.x, dir.z))) > THREE.MathUtils.degToRad(CFG.cam.fovPortrait / 2) || between(cam, head, solid)) continue;
      if (Math.abs(track.elevation(s) - a.y) > 9) continue; // (glimpses through the floors don't count)
      first ??= s; last = s; n++;
    }
    const sec = (n * 0.5) / CFG.cruise;
    check('…and he sees it well, upright', sec >= 0.5 && a.at >= first - 14 && a.at <= last, `for ${sec.toFixed(1)} s, between ${first} and ${last} m; it calls at ${a.at}`);
  }
}

// ---- toddlers driving it ------------------------------------------------------------
const rng = (seed) => { let s = seed >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); };
for (const v of VEHICLES) {
  let lane = 0, slow = 0, fast = Infinity, lost = 0, both = true;
  for (let seed = 1; seed <= 40; seed++) {
    const r = rng(seed), rider = new Rider(track, CFG, v.maxLane), brain = new CourseBrain(planCourse(CFG, CFG.barn));
    let t = 0, tap = 0, hold = -1, steer = 0, boosts = 0;
    while (!rider.finished && t < 200) {
      t += DT;
      if (t >= tap) { rider.pedal(); steer = r() * 2 - 1; if (r() < (seed % 5) / 5) hold = t + 0.3 + r() * 2; tap = t + 0.12 + r() * 1.1; }
      rider.throttle = t < hold; rider.steer = rider.throttle || t < tap - 0.6 ? steer : 0;
      rider.update(DT);
      for (const ev of brain.update(rider.s + v.halfLen)) if (ev.type === 'boost') { rider.startBoost(); boosts++; }
      lane = Math.max(lane, Math.abs(rider.lane));
    }
    if (!rider.finished) lost++;
    if (boosts !== 2) both = false;
    slow = Math.max(slow, t); fast = Math.min(fast, t);
  }
  check(`${v.name}: 40 toddler rides all finish, on the road, with both boosts`, lost === 0 && both && lane <= v.maxLane + 1e-9, `${fast.toFixed(0)}–${slow.toFixed(0)} s, weaving up to ${lane.toFixed(2)} m of ${v.maxLane.toFixed(2)}`);
}
{
  const r = new Rider(track, CFG, VEHICLES[0].maxLane);
  r.reset(m.finish - 40); r.throttle = true; r.startBoost();
  for (let i = 0; i < 60; i++) { r.update(DT); r.pedal(); }
  for (let n = 0; r.speed > 0 && n < 1200; n++) { r.update(DT); r.pedal(); }
  const nose = Math.min(...L.herd.find((a) => a.kind === 'farmer').pts.map((p) => p.x));
  check('a tapped boost across the finish stops before the runway ends, and well before the farmer', r.s < m.end - 3 && nose - r.pos.x > CFG.finish.camDist + 4, `stopped ${(r.s - m.finish).toFixed(0)} m past the line, ${(nose - r.pos.x).toFixed(0)} m short of him`);
}

// ---- the intro ----------------------------------------------------------------------
{
  const views = barnViews({ plan: P }), outline = barnOutline(track, CFG);
  const reach = V(), camera = V(), look = V(), was = V(), wasLook = V();
  // the outline must really hold all of it (but for the far end of the ramp, and the farmer)
  let out = 0;
  { const x = Math.max(...outline.map((p) => p.x)), y = Math.max(...outline.map((p) => p.y)), z = Math.max(...outline.map((p) => p.z));
    for (const t of tiles) if (t.part !== 'moving' && t.part !== 'floor') for (const p of t.pts) if (p.z > P.front) out = Math.max(out, Math.abs(p.x) - x, p.y - y, p.z - z); }
  check('the outline the intro keeps on the screen holds the whole barn', out < 1, `${out.toFixed(1)} m past it`);
  for (const [d, screen, view] of [[7.4, 'on its side', { fov: CFG.cam.fovLandscape, aspect: 860 / 412 }], [14, 'upright', { fov: CFG.cam.fovPortrait, aspect: 412 / 860 }]]) {
    const T = introTimes(CFG, CFG.level.hold), from = { pos: track.toWorld(0.5 - d, 0, 1.45), look: track.toWorld(1.2, 0, 4.3) };
    const plan = planIntro(track, CFG, from, CFG.level.hold, view, outline, views), clock = new IntroClock(plan), cues = [];
    for (let n = 0; !clock.done && n < 1800; n++) cues.push(...clock.step(DT));
    check(`intro, phone ${screen}: every cue once, ending in the ride pose`, cues.join() === 'fly,roar,wave,open,thud,done' && Math.abs(headAt(T.end, T).lift - RIDE_POSE.lift) < 1e-9, cues.join());
    let low = Infinity, near = Infinity, at = '', spin = 0, off = 0, sec = 0, turned = 0, a0 = null;
    const lens = new THREE.PerspectiveCamera(view.fov, view.aspect, 0.1, 2000), mid = views.frame.mid;
    plan.cam(0, was, wasLook);
    const dir0 = wasLook.clone().sub(was).normalize(), dir = V();
    for (let t = 0, i = 0; t <= T.end; t += DT, i++) {
      plan.cam(t, camera, look);
      low = Math.min(low, camera.y);
      spin = Math.max(spin, deg(dir.subVectors(look, camera).normalize().angleTo(dir0))); dir0.copy(dir);
      if (i % 4 === 0) { const n = nearest(camera, 12); if (n.tile && n.d < near) { near = n.d; at = `${named(n.tile)} at ${t.toFixed(1)} s`; } for (const a of L.herd) if (a.pts) for (let j = 0; j < a.pts.length; j += 60) { const d = a.pts[j].distanceTo(camera); if (d < near) { near = d; at = `the ${a.kind} at ${t.toFixed(1)} s`; } } }
      if (t >= T.roar0) continue;
      const a = Math.atan2(camera.x - mid.x, camera.z - mid.z);
      if (a0 !== null) turned += Math.atan2(Math.sin(a - a0), Math.cos(a - a0));
      a0 = a;
      if (t > T.fly0 && plan.circle(t, V(), V()) > 0.999) {
        sec += DT; lens.position.copy(camera); lens.lookAt(look); lens.updateMatrixWorld(true);
        for (const p of outline) { reach.copy(p).project(lens); off = Math.max(off, Math.abs(reach.x), Math.abs(reach.y)); }
      }
    }
    check('…the camera never goes under the floor or into the barn, and never whips round', low > 1 && near > 5 && spin < 2.5, `lowest ${low.toFixed(1)} m, closest ${near === Infinity ? 'over 12' : near.toFixed(1)} m (${at}), fastest turn ${spin.toFixed(1)}°/frame`);
    check('…all the way round, with all of the barn on the screen', Math.abs(Math.abs(turned) - 2 * Math.PI) < 0.8 && sec > 2.5 && off <= 1, `${deg(Math.abs(turned)).toFixed(0)}°, for ${sec.toFixed(1)} s, reaching ${(100 * off).toFixed(0)}% of the way to the edges`);
  }
}

console.log(failures ? `\n${failures} FAILED` : '\nall passed');
process.exit(failures ? 1 : 0);
