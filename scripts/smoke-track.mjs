// The race track's logic test — no browser needed (smoke.mjs is the stegosaurus's, and
// has the driving rules they share). Checks what the race track promises: one lap, as
// long as the other races and closing up on itself; a road with no holes in it; horses
// that never touch him, each other or a wall, that he can see, and that he always beats.
import * as THREE from 'three';
import { CFG } from '../src/config.js';
import { stegoTrack, ovalTrack } from '../src/track.js';
import { layoutOval, ovalShape, ovalOutline } from '../src/creatures/oval.js';
import { Race } from '../src/race.js';
import { SHAPES } from '../src/tiles.js';
import { Rider, laneLimit } from '../src/rider.js';
import { CAR_PROFILE, CAR_HALF_LEN } from '../src/vehicles/car.js';
import { TRAIN_PROFILE, TRAIN_HALF_LEN } from '../src/vehicles/train.js';
import { YELLOW_PROFILE, YELLOW_HALF_LEN } from '../src/vehicles/yellow.js';
import { BLUE_PROFILE, BLUE_HALF_LEN } from '../src/vehicles/blue.js';
import { planCourse, CourseBrain } from '../src/checkpoints.js';
import { bendLean } from '../src/camera.js';
import { checkWeave } from './weave.mjs';
import { planIntro, ovalViews, IntroClock, headAt, introTimes, RIDE_POSE } from '../src/intro.js';

let failures = 0;
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`);
  if (!ok) failures++;
};
const deg = THREE.MathUtils.radToDeg, rad = THREE.MathUtils.degToRad, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const track = ovalTrack(CFG), m = track.marks, shape = ovalShape(CFG), o = CFG.oval, H = o.horses, c = { ...CFG.cam, ...o.cam }, DT = 1 / 60;
const VEHICLES = [
  { name: 'car', profile: CAR_PROFILE, halfLen: CAR_HALF_LEN, camH: CFG.cam.height, camLook: CFG.cam.lookUp },
  { name: 'train', profile: TRAIN_PROFILE, halfLen: TRAIN_HALF_LEN, camH: CFG.train.camHeight, camLook: CFG.train.camLookUp },
  { name: 'yellow', profile: YELLOW_PROFILE, halfLen: YELLOW_HALF_LEN, camH: CFG.yellow.camHeight, camLook: CFG.yellow.camLookUp },
  { name: 'blue', profile: BLUE_PROFILE, halfLen: BLUE_HALF_LEN, camH: CFG.blue.camHeight, camLook: CFG.blue.camLookUp },
];
for (const v of VEHICLES) v.maxLane = laneLimit(shape, v.profile, CFG.oval.weave);

// ---- the lap -------------------------------------------------------------------
{
  const other = stegoTrack(CFG).marks.finish, a = track.toWorld(0, 0, 0), b = track.toWorld(m.lap, 0, 0);
  check('marks in order', m.start < m.line && m.line < m.mouth && m.mouth < m.finish && m.finish < m.end);
  check("about as long a race as the stegosaurus's", Math.abs(m.finish / other - 1) < 0.05, `${m.finish.toFixed(0)} m vs ${other.toFixed(0)} m`);
  check('once round comes back to where it started, facing the same way', a.distanceTo(b) < 0.1 && Math.abs(track.heading(m.lap) - track.heading(0) - 2 * Math.PI) < 0.01, `${(100 * a.distanceTo(b)).toFixed(1)} cm out`);
  let maxK = 0, right = 0, off = 0;
  const x = [], z = [];
  for (let s = 0; s < m.lap; s += 0.5) { maxK = Math.max(maxK, track.curvature(s)); right = Math.min(right, track.curvature(s)); const p = track.toWorld(s, 0, 0); x.push(p.x); z.push(p.z); }
  for (let s = 0; s <= m.mouth; s += 0.5) off = Math.max(off, Math.abs(track.toWorld(s, 0, 0).x));
  check('gentle bends, all to the left', right >= 0 && 1 / maxK > 25, `tightest ${(1 / maxK).toFixed(0)} m`);
  check('the start is straight', off < 0.05, `${(100 * off).toFixed(1)} cm`);
  // an ellipse (with its straight bits cut out of the long way)?
  const long = Math.max(...z) - Math.min(...z), wide = Math.max(...x) - Math.min(...x);
  check('an ellipse: long and wide as asked', Math.abs(long - 2 * o.long - o.straight) < 0.5 && Math.abs(wide - 2 * o.wide) < 0.5, `${long.toFixed(0)} × ${wide.toFixed(0)} m`);
}

// ---- the tiles -----------------------------------------------------------------
const L = layoutOval(track, CFG);
L.root.updateMatrixWorld(true);
const tiles = [];
{
  const c0 = V(), c1 = V(), c2 = V(), W = new THREE.Matrix4(), bad = [], kinds = {};
  for (const part of ['still', 'ground', 'statue']) for (const [name, set] of Object.entries(L[part])) for (const t of set.tiles) {
    kinds[name] = (kinds[name] ?? 0) + 1;
    t.local.extractBasis(c0, c1, c2);
    let off = Math.max(Math.abs(c0.length() - o.tile), Math.abs(c1.length() - o.tile), Math.abs(c2.length() - 1), Math.abs(c0.dot(c1)) / o.tile);
    for (let n = t.node; n; n = n.parent) off = Math.max(off, Math.abs(n.scale.x - 1), Math.abs(n.scale.y - 1), Math.abs(n.scale.z - 1));
    if (off > 1e-6) bad.push(`${part} ${name}`);
    W.multiplyMatrices(t.node.matrixWorld, t.local);
    const pts = SHAPES[name].pts.map(([x, y]) => V(x, y, 0).applyMatrix4(W)), mid = pts.reduce((q, p) => q.add(p), V()).divideScalar(pts.length);
    tiles.push({ part, name, pts, mid, r: Math.max(...pts.map((p) => p.distanceTo(mid))) });
  }
  check('every tile is a real tile at its real size', bad.length === 0, bad.length ? bad.slice(0, 5).join(', ') : `${tiles.length} tiles: ${Object.entries(kinds).map(([k, v]) => `${v} ${k}`).join(', ')}`);
  const other = [];
  L.root.traverse((n) => { if (n.isMesh) other.push(n); });
  check('…and the only other things there are the four horses', other.length === 4 && L.herd.every((a) => other.includes(a.body)));
  check('no more tiles than the phone should manage', tiles.length <= 2200, `${tiles.length}, at most 2200 (1887 were tried on it, and ran well)`);
}
const tri = new THREE.Triangle(), q0 = V();
const fan = (t, fn) => { for (let i = 1; i < t.pts.length - 1; i++) fn(t.pts[0], t.pts[i], t.pts[i + 1]); };
const toTile = (p, t) => { let d = Infinity; fan(t, (a, b, e) => { d = Math.min(d, tri.set(a, b, e).closestPointToPoint(p, q0).distanceTo(p)); }); return d; };
const nearest = (p, far, which = tiles) => { let d = far, tile = null; for (const t of which) if (t.mid.distanceTo(p) - t.r < d) { const e = toTile(p, t); if (e < d) { d = e; tile = t; } } return { d, tile }; };
const named = (t) => t && `${t.part} ${t.name} at (${t.mid.x.toFixed(0)}, ${t.mid.y.toFixed(0)}, ${t.mid.z.toFixed(0)})`;
const standing = tiles.filter((t) => Math.max(...t.pts.map((p) => p.y)) > 0.3), flat = tiles.filter((t) => !standing.includes(t) && t.part === 'ground');
{
  // the road, all the way round and right across: is there a tile under every bit of it?
  let holes = 0, n = 0, worst = 0, at = 0;
  const p = V();
  for (let s = 0.3; s < m.lap; s += 1) { const by = flat.filter((t) => t.mid.distanceTo(track.toWorld(s, 0, 0, p)) < shape.b + 6); for (let lx = -shape.b + 0.15; lx < shape.b; lx += 0.45) { n++; track.toWorld(s, lx, 0.02, p); const d = nearest(p, 3, by).d; if (d > 0.03) holes++; if (d > worst) { worst = d; at = s; } } }
  check('the road has no holes in it, all the way round', worst < 0.35 && holes / n < 0.03, `${(100 * holes / n).toFixed(1)}% of it is seams, the widest ${(2 * worst).toFixed(2)} m across at ${at.toFixed(0)} m`);
  const lumps = Math.max(...flat.flatMap((t) => t.pts.map((q) => q.y)));
  check("…and it's flat: no tile stands up into a wheel", lumps < 0.05, `${lumps.toFixed(3)} m`);
}

// ---- the course -------------------------------------------------------------------
const items = planCourse(CFG, o), walls = items.filter((i) => i.kind === 'wall').map((i) => i.s);
{
  const cps = items.filter((i) => i.kind !== 'pad'), pads = items.filter((i) => i.kind === 'pad');
  check('checkpoints alternate gate, wall, gate…', cps.every((x, i) => x.kind === (i % 2 ? 'wall' : 'gate')), cps.map((x) => `${x.kind[0]}${x.s}`).join(' '));
  check('each pad sits after its 3rd checkpoint, with a moment to see what is next', pads.every((p) => { const n = cps.find((x) => x.s > p.s); return cps.filter((x) => x.s < p.s).length % 3 === 0 && (!n || n.s - p.s >= 20); }), pads.map((p) => p.s).join(', '));
  // (his run-out past the finish goes over the start again: nothing may be standing there)
  check('nothing stands in the last stretch, where he slows down over the start again', items.every((i) => i.s > m.end - m.lap + 5), `first at ${items[0].s} m, he may roll on to ${(m.end - m.lap).toFixed(0)}`);
  const seen = [], brain = new CourseBrain(items);
  for (let s = 0; s < m.end; s += 0.5) for (const ev of brain.update(s)) seen.push(ev.type[0] + (ev.meter ?? ''));
  checkWeave(check, { track, items, shape, cam: c, cfg: CFG, vehicles: VEHICLES });
  check('the rules pay out in order', seen.join(' ') === 'g1 w2 g3 r b w1 g2 w3 r b', seen.join(' '));
  const h = (Math.sqrt(3) / 2) * o.tile, W = shape.wallTiles(), wide = 2 * Math.max(...W.tiles.map((t) => Math.abs(t.x)));
  check("the walls reach right across the road, so he can't miss", wide >= 2 * shape.b - 0.01, `${wide.toFixed(1)} m of ${2 * shape.b}`);
  const gate = shape.gateTiles(), lane = Math.max(...H.field.map((r) => Math.abs(r.lane)));
  const low = Math.min(...gate.filter((g) => Math.abs(g.x) - g.size < lane + 1).map((g) => g.y - g.size * 0.71));
  check('…and the gates clear the horses galloping through', low > H.size * 1.1 + H.bound && Math.min(...gate.map((g) => Math.abs(g.x) + (g.y > 4 ? 99 : 0))) > lane + 1.5, `${low.toFixed(1)} m high over the outside lane, a horse is ${H.size}`);
  // jumping: every hoof is over the top of the wall for as long as any of the horse is
  const long = Math.max(...L.herd.map((a) => Math.max(a.front, a.back)));
  // (smash: how far short of the wall the first horse is when he smashes it)
  const past = (smash) => {
    const race = new Race(H, { finish: m.finish, walls, decel: CFG.finishDecel }), r = race.runners[0], rider = { s: walls[0] - 60, speed: 21, finished: false };
    let clear = Infinity, step = 0, was = 0, most = 0;
    race.step(DT, rider, true);
    while (r.s < walls[0] + 12) {
      if (walls[0] - r.s < smash) race.smashed(walls[0]);
      rider.s += 21 * DT; race.step(DT, rider, true);
      const y = race.jump(r);
      if (Math.abs(r.s - walls[0]) < long) clear = Math.min(clear, y - W.y0 - h);
      step = Math.max(step, Math.abs(y - was)); was = y; most = Math.max(most, y);
    }
    return { clear, step, most };
  };
  const over = past(-99), late = past(2), early = past(20);
  check('the horses jump right over the walls', over.clear > 0, `${(100 * over.clear).toFixed(0)} cm to spare`);
  check("…finish a jump even if he smashes the wall underneath, and don't bother if it's gone already", late.clear > 0 && Math.max(over.step, late.step) < 0.5 && early.most === 0, `never more than ${(100 * Math.max(over.step, late.step)).toFixed(0)} cm up or down in one frame`);
}

// ---- nothing in the way --------------------------------------------------------------
const half = Math.max(...L.herd.map((a) => a.half));
{
  const p = V(), cam = V();
  let worst = Infinity, at = '', camWorst = Infinity, camAt = '';
  for (const v of VEHICLES) {
    const wide = Math.max(...v.profile.map(([, hw]) => hw)), top = Math.max(...v.profile.map(([y]) => y));
    for (let s = 0; s < m.end; s += 1) for (const lane of [-v.maxLane, v.maxLane]) for (const y of [0.4, top]) for (const side of [1, -1]) {
      const n = nearest(track.toWorld(s, -lane + side * wide, y, p), 0.6, standing);
      if (n.d < worst) { worst = n.d; at = `${v.name} at ${s} m vs ${named(n.tile)}`; }
    }
    for (const boost of [0, 1]) for (const lane of [-v.maxLane, 0, v.maxLane]) for (let s = c.dist + 3; s < m.finish; s += 2) {
      const back = c.dist + boost * CFG.boost.pullBack, [lean] = bendLean(track.curvature(s), back + c.lookAhead, c);
      const x = -lane * c.follow + lean, y = v.camH + (c.rise ?? 0) + boost * 0.12;
      const n = nearest(track.toWorld(s - back, x, y, cam), 0.8, standing);
      if (n.d < camWorst) { camWorst = n.d; camAt = `${v.name} at ${s} m vs ${named(n.tile)}`; }
    }
  }
  check('nothing stands in the road, for any vehicle in any lane', worst > 0.3, worst === Infinity ? 'nothing within 0.6 m' : `closest ${worst.toFixed(2)} m: ${at}`);
  check('the camera never brushes a tile', camWorst > 0.5, camWorst === Infinity ? 'nothing within 0.8 m' : `closest ${camWorst.toFixed(2)} m: ${camAt}`);
  // whole races, weaving all over the road: everything here is a box, lying along the road
  // (d: how far apart along it, x: across it; the gap between two of them is the bigger one)
  let him = Infinity, himAt = '', each = Infinity, eachAt = '', lens = Infinity, seen = Infinity, out = 0, slide = 0;
  const front = Math.max(...L.herd.map((a) => a.front)), rear = Math.max(...L.herd.map((a) => a.back)), long = front + rear, mid = (front - rear) / 2;
  const apartBy = (d, dl, x, xl) => Math.max(Math.abs(d) - dl, Math.abs(x) - xl);
  for (const v of VEHICLES) for (const [every, steer] of [[0.6, 1], [1.3, 1], [2.9, 1], [9, 1], [1e9, 1], [1e9, -1], [4, 0.6]]) for (const style of ['go', 'dawdle']) {
    const rider = new Rider(track, CFG, v.maxLane), race = new Race(H, { finish: m.finish, walls, decel: CFG.finishDecel }), wide = Math.max(...v.profile.map(([, hw]) => hw));
    let t = 0, k = 0, pads = items.filter((i) => i.kind === 'pad').map((i) => i.s), was = null, x = 0;
    race.step(DT, rider, false);
    while (t < 300 && !(rider.finished && rider.speed === 0)) {
      t += DT; rider.throttle = style === 'go'; if (style === 'dawdle' && k++ % 40 === 0) rider.pedal();
      rider.steer = steer * (Math.floor(t / every) % 2 ? -1 : 1);
      rider.update(DT);
      if (rider.s > pads[0]) { rider.startBoost(); pads.shift(); }
      race.step(DT, rider, true);
      x += (-rider.lane * c.follow - x) * Math.min(1, DT * c.followDamp);
      const back = c.dist + rider.boostK * CFG.boost.pullBack;
      race.runners.forEach((r, i) => {
        const d = r.s + mid - rider.s, a = apartBy(d, long / 2 + v.halfLen, r.lx + rider.lane, half + wide);
        if (a < him) { him = a; himAt = `${v.name} and the ${r.color} one at ${rider.s.toFixed(0)} m`; }
        lens = Math.min(lens, apartBy(d + back, long / 2, r.lx - x, half));
        // …and does it ever stand between the camera and him? (where that line is as it goes past the horse)
        if (d < -v.halfLen - long / 2 && d > -back) seen = Math.min(seen, Math.abs(r.lx - (-rider.lane + ((x + rider.lane) * -d) / back)) - half);
        out = Math.max(out, Math.abs(r.lx) + half);
        if (was) slide = Math.max(slide, Math.abs(r.lx - was[i]) / DT);
        for (const q of race.runners.slice(i + 1)) { const e = apartBy(q.s - r.s, long, q.lx - r.lx, 2 * half); if (e < each) { each = e; eachAt = `the ${r.color} and ${q.color} ones, him at ${rider.s.toFixed(0)} m`; } }
      });
      was = race.runners.map((r) => r.lx);
    }
  }
  check('however he weaves, the horses move over and never touch him', him > 0.2, `at least ${him.toFixed(2)} m between them: ${himAt}`);
  // Steering at random, race after race, he now and then slides toward a horse just as it comes up
  // beside him. It must slow him down gently, not stop him dead; and still never touch him
  let shove = 0, close = Infinity;
  for (let seed = 1; seed <= 100; seed++) {
    let n = seed * 7919; const rnd = () => ((n = (Math.imul(n, 1664525) + 1013904223) >>> 0) / 4294967296);
    const v = VEHICLES[seed % VEHICLES.length], rider = new Rider(track, CFG, v.maxLane), race = new Race(H, { finish: m.finish, walls, decel: CFG.finishDecel }), wide = Math.max(...v.profile.map(([, hw]) => hw));
    race.step(DT, rider, true);
    for (let t = 0, tap = 0; t < 120 && !rider.finished; t += DT) {
      if (t >= tap) { rider.pedal(); rider.steer = Math.max(-1, Math.min(1, 4 * rnd() - 2)); tap = t + 0.25 + 0.6 * rnd(); }
      const before = rider.laneVel; rider.update(DT); race.step(DT, rider, true);
      shove = Math.max(shove, Math.abs(rider.laneVel - before) / DT);
      for (const r of race.runners) close = Math.min(close, apartBy(r.s + mid - rider.s, long / 2 + v.halfLen, r.lx + rider.lane, half + wide));
    }
  }
  check('…nor when he steers at random; and they never stop him with a jerk', close > 0.1 && shove < 45, `at least ${close.toFixed(2)} m between them; pushed sideways at most ${shove.toFixed(0)} m/s² in 100 races`);
  check('…they never touch each other', each > 0.1, `${each.toFixed(2)} m: ${eachAt}`);
  check('…or the camera, and none of them ever hides him from it', lens > 0.3 && seen > 0.1, `${lens.toFixed(2)} m from it, ${seen.toFixed(2)} m from its view of him`);
  check('…and stay on the road, without leaping sideways', out < shape.b - 0.1 && slide < 12, `${(shape.b - out).toFixed(2)} m from the edge, at most ${slide.toFixed(1)} m/s`);
  const lanes = H.field.map((h) => h.lane).sort((a, b) => a - b);
  let apart = Infinity, fence = Infinity;
  for (let i = 1; i < lanes.length; i++) apart = Math.min(apart, lanes[i] - lanes[i - 1] - 2 * half);
  for (let s = 0; s < m.lap; s += 1) for (const h of H.field) for (const side of [1, -1]) for (const y of [0.3, 1.5, 2.6]) fence = Math.min(fence, nearest(track.toWorld(s, h.lane + side * half, y, p), 1, standing).d);
  check('each horse has a lane to itself, clear of the next one and the fence', apart > 0.1 && fence > 0.15, `${apart.toFixed(2)} m apart, ${fence.toFixed(2)} m from the fence and the arch`);
}

// ---- the race: toddlers driving it -------------------------------------------------------
const rng = (seed) => { let s = seed >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); };
const wideness = Math.atan(Math.tan(rad(CFG.cam.fovPortrait / 2)) * (412 / 860));
// one whole race. drive(t, rider) → whether he taps now, and holds. boosts: does he get any
function ride(v, drive, { boosts = true, each } = {}) {
  const rider = new Rider(track, CFG, v.maxLane), brain = new CourseBrain(items), race = new Race(H, { finish: m.finish, walls, decel: CFG.finishDecel });
  const out = { t: 0, won: true, back: 0, far: 0, jumpy: 0, passed: new Set(), seen: race.runners.map(() => 0), news: 0, after: null, place: 0 };
  let was = null;
  for (let i = 0; i < 90; i++) race.step(DT, rider, false); // the street light
  while (out.t < 300 && !(rider.finished && rider.speed === 0 && (out.rest = (out.rest ?? 0) + DT) > 2)) {
    out.t += DT;
    if (!rider.finished) out.ride = out.t;
    const { tap, hold } = drive(out.t, rider);
    if (tap) rider.pedal();
    rider.throttle = hold;
    rider.update(DT);
    for (const ev of brain.update(rider.s + v.halfLen)) { if (ev.type === 'boost' && boosts) rider.startBoost(); if (ev.type === 'wall') race.smashed(ev.item.s); }
    if (rider.finished && !out.place) out.place = race.place(rider.s);
    for (const n of race.step(DT, rider, true)) { out.news++; if (n.passed) out.passed.add(n.i); }
    race.runners.forEach((r, i) => {
      if (was) { out.back = Math.max(out.back, was[i].s - r.s); out.jumpy = Math.max(out.jumpy, Math.abs(r.v - was[i].v)); }
      if (!rider.finished) {
        out.far = Math.max(out.far, r.s - rider.s);
        if (r.s >= m.finish) out.won = false;
        // on the screen of a phone held upright?
        const cam = track.toWorld(rider.s - c.dist, 0, 0), look = track.toWorld(rider.s + c.lookAhead, 0, 0), at = track.toWorld(r.s, r.lane, 0);
        const a = Math.atan2(at.x - cam.x, at.z - cam.z) - Math.atan2(look.x - cam.x, look.z - cam.z);
        if (Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) < wideness) out.seen[i] += DT;
      }
    });
    was = race.runners.map((r) => ({ s: r.s, v: r.v }));
    each?.(rider, race, out);
  }
  out.after = race.runners.map((r) => r.s - rider.s);
  out.done = rider.finished;
  return out;
}
const STYLES = {
  'mashing': () => { let n = 0; return () => ({ tap: n++ % 8 === 0, hold: false }); },
  'holding it down': () => () => ({ tap: false, hold: true }),
  'one lazy tap at a time': () => (t, r) => ({ tap: r.speed < 0.6, hold: false }),
  'stopping for a while, over and over': () => (t) => ({ tap: t % 7 < 2 && Math.round(t * 60) % 15 === 0, hold: false }),
};
for (let seed = 1; seed <= 12; seed++) STYLES[`toddler ${seed}`] = () => { const r = rng(seed); let next = 0, hold = -1; return (t) => { const tap = t >= next; if (tap) { if (r() < (seed % 5) / 5) hold = t + 0.3 + r() * 2; next = t + 0.12 + r() * 1.1; } return { tap, hold: t < hold }; }; };
{
  let slow = 0, fast = Infinity, lost = [], back = 0, far = 0, all = true, few = Infinity, least = '', news = 0, jumpy = 0, n = 0;
  for (const v of VEHICLES) for (const [style, make] of Object.entries(STYLES)) for (const boosts of [true, false]) {
    const r = ride(v, make(), { boosts });
    n++;
    if (!r.done || !r.won || r.place !== 1) lost.push(`${v.name}, ${style}: place ${r.place}`);
    if (r.passed.size < 4) all = false;
    back = Math.max(back, r.back); far = Math.max(far, r.far); news = Math.max(news, r.news); jumpy = Math.max(jumpy, r.jumpy);
    slow = Math.max(slow, r.ride); fast = Math.min(fast, r.ride);
    r.seen.forEach((s, i) => { if (s < few) { few = s; least = `the ${H.field[i].color} one, ${v.name}, ${style}`; } });
  }
  check(`he always wins: ${n} races, mashing to dawdling, with and without boosts`, lost.length === 0, lost.length ? lost.slice(0, 4).join('; ') : `${fast.toFixed(0)}–${slow.toFixed(0)} s`);
  check('…and passes every horse on the way', all && news <= 8, `up to ${news} times one passes the other`);
  check('the horses never run backward, or out of his sight in front', back <= 1e-9 && far <= H.most + 1e-9, `at most ${far.toFixed(1)} m ahead`);
  check('…and never lurch', jumpy < 3, `speed changes by at most ${jumpy.toFixed(1)} m/s in one frame`);
  check('he gets a good look at every one of them, on a phone held upright', few > 3, `${few.toFixed(1)} s at least: ${least}`);
}
{
  // he stops half way: they wait, wherever they are
  let still = 0, t0 = null;
  ride(VEHICLES[0], (t, r) => ({ tap: r.s < 250, hold: false }), { each: (rider, race, out) => {
    if (rider.s > 250 && rider.speed === 0) { t0 ??= out.t; if (out.t > t0 + 2.5) still = Math.max(still, ...race.runners.map((r) => r.v)); if (out.t > t0 + 8) out.t = 999; }
  } });
  check('if he stops, they wait for him', t0 !== null && still < 0.05, `drifting at ${still.toFixed(3)} m/s`);
  const race = new Race(H, { finish: m.finish, walls, decel: CFG.finishDecel }), at0 = { s: 0, speed: 0, finished: false };
  for (let i = 0; i < 60; i++) race.step(DT, at0, false);
  const grid = race.runners.map((r) => r.s), nose = Math.max(...L.herd.map((a) => a.front));
  check('they line up in front of him, behind the wall of tiles, and stay put till the green light', grid.every((s, i) => s === H.field[i].grid && s - nose > CFG.screens.wall + 0.3), grid.join(', ') + ` m; noses ${nose.toFixed(1)} m nearer`);
  check('…where an upright phone can see all four', H.field.every((h) => Math.atan2(Math.abs(h.lane) - half * 0.4, h.grid + c.dist) < wideness), H.field.map((h) => `${deg(Math.atan2(Math.abs(h.lane), h.grid + c.dist)).toFixed(0)}°`).join(' ') + ` of ${deg(wideness).toFixed(0)}°`);
  for (let i = 0; i < 90; i++) race.step(DT, at0, true);
  check('…and are off before he is', race.runners.every((r, i) => r.s > grid[i] + 1), race.runners.map((r) => r.s.toFixed(1)).join(', '));
  race.reset(); race.step(DT, at0, false);
  check('a fresh race lines them up again', race.runners.every((r, i) => r.s === grid[i] && r.v === 0));
}
{
  // the finish: they pull up behind him, clear of the dancing driver, the camera, and each other
  const f = CFG.finish, r = ride(VEHICLES[0], STYLES.mashing(), {}), nose = Math.max(...L.herd.map((a) => a.front));
  check('at the finish they pull up behind him', r.after.every((d, i) => Math.abs(d - H.field[i].after) < 0.3 && d + nose < -CAR_HALF_LEN - 1), r.after.map((d) => d.toFixed(1)).join(', ') + ' m');
  // (the camera is in front, looking back)
  const back = r.after.map((d, i) => deg(Math.atan2(Math.abs(H.field[i].lane - f.camAcross) - half, f.camDist - d)));
  check('…at least three of them where the camera sees them, on a phone held upright', back.filter((a) => a < deg(wideness)).length >= 3, back.map((a) => a.toFixed(0) + '°').join(' '));
}
{
  // everyone's hardest finish: a boost over the line, still tapping
  const r = new Rider(track, CFG, VEHICLES[0].maxLane);
  r.reset(m.finish - 40); r.throttle = true; r.startBoost();
  for (let i = 0; i < 60; i++) { r.update(DT); r.pedal(); }
  for (let n = 0; r.speed > 0 && n < 1200; n++) { r.update(DT); r.pedal(); }
  check('a tapped boost across the finish stops before the road does anything new', r.s < m.end - 3 && r.s - m.lap + CFG.finish.camDist + 2 < items[0].s, `stopped ${(r.s - m.finish).toFixed(0)} m past the line, ${(items[0].s - r.s + m.lap).toFixed(0)} m short of the first gate`);
}

// ---- the statue ----------------------------------------------------------------------
{
  const pts = tiles.filter((t) => t.part === 'statue').flatMap((t) => t.pts);
  let near = Infinity, low = Math.min(...pts.map((p) => p.y));
  for (let s = 0; s < m.lap; s += 1) { const p = track.toWorld(s, 0, 0); for (const q of pts) near = Math.min(near, Math.hypot(q.x - p.x, q.z - p.z) - shape.b); }
  check('the statue stands on the floor, outside the track and clear of the fence', near > o.tile * Math.sin(rad(o.fenceSplay)) + 1 && Math.abs(low) < 0.05 && L.nearest(o.statue.x, o.statue.z).lx < 0, `${near.toFixed(1)} m from the road`);
  const eye = track.toWorld(-c.dist, 0, 0), a = pts.map((p) => deg(Math.atan2(-(p.x - eye.x), p.z - eye.z)));
  check('…and he sees all of it from the start line, on a phone held upright', Math.max(...a.map(Math.abs)) < deg(wideness), `between ${Math.min(...a).toFixed(0)}° and ${Math.max(...a).toFixed(0)}° to the right`);
}

// every corner of the horse's tiles as it's held just now (without its stand), and which
// part of it each is on: a hind leg's (its tiles are on the one bit that never turns) or not
const horseTiles = Object.values(L.statue).flatMap((set) => set.tiles.map((t) => ({ t, pts: SHAPES[set.shape].pts }))).filter(({ t }) => { for (let n = t.node; n; n = n.parent) if (n === L.horse.node) return true; return false; });
const W4 = new THREE.Matrix4(), hold = (pose) => { L.horse.live(0, 99, pose); L.stand.updateMatrixWorld(true); };
const corners = () => horseTiles.flatMap(({ t, pts }) => { W4.multiplyMatrices(t.node.matrixWorld, t.local); return pts.map(([x, y]) => V(x, y, 0).applyMatrix4(W4)); });
{
  const T = introTimes(CFG, CFG.level.hold), top = o.tile, still = corners(), moved = () => corners().map((p, i) => p.distanceTo(still[i]));
  hold({ ...headAt(T.roar0 + 0.8, T), paw: 0.2 });
  const up = corners(), feet = still.map((p, i) => i).filter((i) => Math.abs(still[i].y - top) < 0.05), planted = feet.filter((i) => up[i].distanceTo(still[i]) < 1e-6), raised = feet.filter((i) => !planted.includes(i));
  check('in the intro the statue rears up: its hind feet stay put, its front ones paw the air', planted.length >= 16 && raised.length >= 16 && Math.min(...raised.map((i) => up[i].y)) > top + 2 * o.tile, `the front ones ${(Math.min(...raised.map((i) => up[i].y)) - top).toFixed(1)} m up, its head at ${Math.max(...up.map((p) => p.y)).toFixed(0)} m`);
  let low = Infinity, jump = 0, was = still;
  for (let t = T.roar0 - 1; t <= T.end + DT; t += DT) { hold({ ...headAt(t, T), paw: t }); const now = corners(); low = Math.min(low, ...now.map((p) => p.y)); jump = Math.max(jump, ...now.map((p, i) => p.distanceTo(was[i]))); was = now; }
  check('…smoothly, and nothing of it goes through its stand', low > top - 0.05 && jump < 2, `lowest ${(low - top).toFixed(2)} m over it, at most ${jump.toFixed(1)} m in one frame`);
  const after = Math.max(...moved());
  hold(headAt(T.roar0 + 0.8, T)); hold(RIDE_POSE); // (as when he skips it)
  check('…then stands as it stood, skipped or not', after < 1e-6 && Math.max(...moved()) < 1e-6);
}

// ---- the intro -------------------------------------------------------------------------
{
  const views = ovalViews(CFG), outline = ovalOutline(track, CFG), reach = V(), camera = V(), look = V(), was = V(), wasLook = V();
  const box = new THREE.Box3().setFromPoints(outline);
  let out = 0;
  for (const t of tiles) for (const p of t.pts) out = Math.max(out, box.distanceToPoint(p));
  check('the outline the intro keeps on the screen holds the whole track and the statue', out < 4, `${out.toFixed(1)} m past it`);
  for (const [d, screen, view] of [[7.4, 'on its side', { fov: CFG.cam.fovLandscape, aspect: 860 / 412 }], [14, 'upright', { fov: CFG.cam.fovPortrait, aspect: 412 / 860 }]]) {
    const T = introTimes(CFG, CFG.level.hold), from = { pos: track.toWorld(0.5 - d, 0, 1.45), look: track.toWorld(1.2, 0, 4.3) };
    const plan = planIntro(track, CFG, from, CFG.level.hold, view, outline, views), clock = new IntroClock(plan), cues = [];
    for (let n = 0; !clock.done && n < 1800; n++) cues.push(...clock.step(DT));
    check(`intro, phone ${screen}: every cue once, ending in the ride pose`, cues.join() === 'fly,roar,wave,open,thud,done' && Math.abs(headAt(T.end, T).lift - RIDE_POSE.lift) < 1e-9, cues.join());
    const lens = new THREE.PerspectiveCamera(view.fov, view.aspect, 0.1, 2000), mid = views.frame.mid, dir = V();
    let low = Infinity, near = Infinity, at = '', spin = 0, off = 0, sec = 0, turned = 0, a0 = null, seesIt = 0;
    plan.cam(0, was, wasLook);
    const dir0 = wasLook.clone().sub(was).normalize();
    for (let t = 0, i = 0; t <= T.end; t += DT, i++) {
      plan.cam(t, camera, look);
      low = Math.min(low, camera.y);
      spin = Math.max(spin, deg(dir.subVectors(look, camera).normalize().angleTo(dir0))); dir0.copy(dir);
      if (i % 3 === 0) { const n = nearest(camera, 12, standing); if (n.d < near) { near = n.d; at = `${named(n.tile)} at ${t.toFixed(1)} s`; } }
      lens.position.copy(camera); lens.lookAt(look); lens.updateMatrixWorld(true);
      if (t > T.roar0 && t < T.lower0 && i % 6 === 0) { hold({ ...headAt(t, T), paw: t }); for (const p of corners()) { reach.copy(p).project(lens); seesIt = Math.max(seesIt, Math.abs(reach.x), Math.abs(reach.y)); } }
      if (t >= T.roar0) continue;
      const a = Math.atan2(camera.x - mid.x, camera.z - mid.z);
      if (a0 !== null) turned += Math.atan2(Math.sin(a - a0), Math.cos(a - a0));
      a0 = a;
      if (t > T.fly0 && plan.circle(t, V(), V()) > 0.999) { sec += DT; for (const p of outline) { reach.copy(p).project(lens); off = Math.max(off, Math.abs(reach.x), Math.abs(reach.y)); } }
    }
    check('…the camera never goes under the floor or through a tile, and never whips round', low > 1 && near > 1.5 && spin < 2.5, `lowest ${low.toFixed(1)} m, closest ${near.toFixed(1)} m (${at}), fastest turn ${spin.toFixed(1)}°/frame`);
    check('…all the way round, with all of the track on the screen', Math.abs(Math.abs(turned) - 2 * Math.PI) < 1.2 && sec > 2.5 && off <= 1, `${deg(Math.abs(turned)).toFixed(0)}°, for ${sec.toFixed(1)} s, reaching ${(100 * off).toFixed(0)}% of the way to the edges`);
    check('…and all of the statue is on the screen as it rears and neighs', seesIt < 0.95, `reaching ${(100 * seesIt).toFixed(0)}% of the way to the edges`);
    hold(RIDE_POSE);
  }
}

console.log(failures ? `\n${failures} FAILED` : '\nall passed');
process.exit(failures ? 1 : 0);
