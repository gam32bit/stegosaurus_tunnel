// Logic smoke test — no browser needed. Drives the real track, rider and
// walls' and pads' rules through thousands of simulated toddler taps and checks the
// promises the game makes: he can't leave the tunnel, tapping can never cut a
// boost short, the walls and boost pads come when they should, every ride ends.
import { CFG } from '../src/config.js';
import { stegoTrack } from '../src/track.js';
import * as THREE from 'three';
import { stegoShape, stegoPlan, stegoOutline, layoutStego, poseHead, wagAt, wagKinds } from '../src/creatures/stego.js';
import { SHAPES } from '../src/tiles.js';
import { Rider, laneLimit } from '../src/rider.js';
import { CAR_PROFILE, CAR_HALF_LEN } from '../src/vehicles/car.js';
import { TRAIN_PROFILE, TRAIN_HALF_LEN } from '../src/vehicles/train.js';
import { YELLOW_PROFILE, YELLOW_HALF_LEN } from '../src/vehicles/yellow.js';
import { BLUE_PROFILE, BLUE_HALF_LEN } from '../src/vehicles/blue.js';
import { planCourse, CourseBrain, wallTiles } from '../src/checkpoints.js';
import { bendLean } from '../src/camera.js';
import { checkWeave } from './weave.mjs';
import { planIntro, creatureFrame, IntroClock, headAt, introTimes, restPose, RIDE_POSE } from '../src/intro.js';

let failures = 0;
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`);
  if (!ok) failures++;
};

// a repeatable "random" so a failure can be replayed
function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

const DT = 1 / 60;
// every batch of the stegosaurus's tiles, [its shape, the batch]: the see-through ones and the solid floor
const allSets = (L) => [...Object.values(L.sets), ...Object.values(L.ground)].map((set) => [set.shape, set]);
const track = stegoTrack(CFG);
const shape = stegoShape(CFG);
const m = track.marks;
// each vehicle: its outline, its nose, and how high the camera rides behind it
const VEHICLES = [
  { name: 'car', profile: CAR_PROFILE, halfLen: CAR_HALF_LEN, camH: CFG.cam.height, camLook: CFG.cam.lookUp },
  { name: 'train', profile: TRAIN_PROFILE, halfLen: TRAIN_HALF_LEN, camH: CFG.train.camHeight, camLook: CFG.train.camLookUp },
  { name: 'yellow', profile: YELLOW_PROFILE, halfLen: YELLOW_HALF_LEN, camH: CFG.yellow.camHeight, camLook: CFG.yellow.camLookUp },
  { name: 'blue', profile: BLUE_PROFILE, halfLen: BLUE_HALF_LEN, camH: CFG.blue.camHeight, camLook: CFG.blue.camLookUp },
];
for (const v of VEHICLES) v.maxLane = laneLimit(shape, v.profile, CFG.stego.weave);
const maxLane = VEHICLES[0].maxLane; // the boost checks below use the car

// ---- the track -------------------------------------------------------------
check('marks in order', m.start < m.mouth && m.mouth < m.bodyEnd && m.bodyEnd < m.finish && m.finish < m.end,
  JSON.stringify(m));
{
  let worst = 0;
  const a = track.toWorld(0, 0, 0), b = track.toWorld(0, 0, 0);
  for (let s = 0; s < m.end - 1; s += 1) {
    track.toWorld(s, 0, 0, a); track.toWorld(s + 1, 0, 0, b);
    worst = Math.max(worst, Math.abs(a.distanceTo(b) - 1));
  }
  check('distance along the track is real distance', worst < 0.01, `worst error ${worst.toFixed(4)} per meter`);
  // the coil is MEANT to turn tightly now; the tightest turn must be the
  // coil's top, never anything sharper (a kink would snap the camera)
  let maxK = 0;
  for (let s = 0; s < m.end; s += 0.5) maxK = Math.max(maxK, Math.abs(track.curvature(s)));
  check('no turn is tighter than the top of the coil', 1 / maxK >= CFG.stego.coilTight - 0.3,
    `tightest turn radius ${(1 / maxK).toFixed(1)} m (coil top ${CFG.stego.coilTight} m)`);
  let steep = 0;
  for (let s = 0; s < m.end; s += 0.5) steep = Math.max(steep, Math.abs(track.pitch(s)));
  check('no slope steeper than 15°', steep <= THREE.MathUtils.degToRad(15), `steepest ${THREE.MathUtils.radToDeg(steep).toFixed(1)}°`);
  // the frame things are placed in points the same way the track goes
  let worstDir = 0;
  const o = new THREE.Object3D(), f = new THREE.Vector3(), d = new THREE.Vector3();
  for (let s = 1; s < m.end - 1; s += 3) {
    track.frame(s, o); o.updateMatrixWorld(true);
    f.set(0, 0, 1).transformDirection(o.matrixWorld);
    d.subVectors(track.toWorld(s + 0.25, 0, 0), track.toWorld(s - 0.25, 0, 0)).normalize();
    worstDir = Math.max(worstDir, f.angleTo(d));
  }
  check('tiles and vehicles face the way the track really goes', worstDir < 0.01, `worst ${THREE.MathUtils.radToDeg(worstDir).toFixed(2)}°`);
  // flat and level on the ground where the pick screen and the finish are
  let ends = 0;
  for (const [a0, a1] of [[0, m.mouth + 2 * CFG.stego.tile * 1.45], [m.finish - 30, m.end]])
    for (let s = a0; s <= a1; s += 0.5) ends = Math.max(ends, Math.abs(track.elevation(s)), Math.abs(track.pitch(s)));
  check('the start and the finish are flat on the ground', ends < 1e-6, `worst ${ends.toExponential(1)}`);
  console.log(`      the ride: climbs to ${track.elevation(m.hips).toFixed(0)} m at the hips, then ${CFG.stego.tailLoops} loops down the tail; finish at ${m.finish.toFixed(0)} m`);
}

// ---- the creature is built from real tiles -----------------------------------
// Every tile in it must be one of the set's five pieces at exactly its real
// size: no stretching, no shrinking, no squashing, and nothing that isn't a
// tile (the old eyes were spheres, the nostrils circles).
{
  const L = layoutStego(track, CFG);
  const T = CFG.stego.tile;
  const c0 = new THREE.Vector3(), c1 = new THREE.Vector3(), c2 = new THREE.Vector3();
  let bad = [], count = 0;
  const kinds = {};
  for (const [name, set] of allSets(L)) {
    kinds[name] = (kinds[name] ?? 0) + set.tiles.length;
    for (const t of set.tiles) {
      count++;
      t.local.extractBasis(c0, c1, c2);
      const off = Math.max(Math.abs(c0.length() - T), Math.abs(c1.length() - T), Math.abs(c2.length() - 1), Math.abs(c0.dot(c1)) / T);
      let nodeScale = 0;
      for (let o = t.node; o; o = o.parent) nodeScale = Math.max(nodeScale, Math.abs(o.scale.x - 1), Math.abs(o.scale.y - 1), Math.abs(o.scale.z - 1));
      if (off > 1e-6 || nodeScale > 1e-9) bad.push(`${name} at s=${t.s.toFixed(0)}: ${(c0.length() / T).toFixed(2)}×${(c1.length() / T).toFixed(2)}`);
    }
  }
  check('every creature tile is a real tile at its real size', bad.length === 0,
    bad.length ? `${bad.length} wrong, e.g. ${bad.slice(0, 3).join('; ')}` : `${count} tiles: ${Object.entries(kinds).map(([k, v]) => `${v} ${k}`).join(', ')}`);
  if (CFG.stego.size === 'bigger') check('no more tiles than the phone should manage', count <= 2300, `${count}, at most 2300 (1887 were tried on it, and ran well)`);
  let other = 0;
  L.root.traverse((o) => { if (o.isMesh) other++; });
  check('…and nothing in it is anything but tiles', other === 0, `${other} other shapes`);
  // where the tunnel bends, its tiles aren't stretched to close the outside
  // of the bend: like the real ones, they fan out and leave a sliver there
  let sliver = 0;
  const P = new THREE.Vector3(), Q = new THREE.Vector3();
  for (const g of L.segs) {
    const next = L.segs[g.i + 1];
    if (!next) break;
    for (const side of [1, -1]) {
      g.nd.localToWorld(P.set(side * shape.b, 0, T / 2));
      next.nd.localToWorld(Q.set(side * shape.b, 0, -T / 2));
      sliver = Math.max(sliver, P.distanceTo(Q));
    }
  }
  console.log(`      widest sliver where the tunnel's tiles fan out round a bend: ${sliver.toFixed(2)} m (a tile is ${T} m)`);
  // …but not in the floor, which he drives on: there's a tile under every bit of it (an
  // extra row lies under each join that opens up)
  const ground = [], W = new THREE.Matrix4(), tri = new THREE.Triangle(), q = new THREE.Vector3();
  L.root.updateMatrixWorld(true);
  for (const set of Object.values(L.ground)) for (const t of set.tiles) {
    W.multiplyMatrices(t.node.matrixWorld, t.local);
    const pts = SHAPES[set.shape].pts.map(([x, y]) => new THREE.Vector3(x, y, 0).applyMatrix4(W));
    ground.push({ pts, mid: pts.reduce((a, b) => a.add(b), new THREE.Vector3()).divideScalar(pts.length) });
  }
  let holes = 0, n = 0, worst = 0, at = 0;
  for (let s = m.mouth + 0.3; s < m.bodyEnd - 0.3; s += 0.7) {
    const by = ground.filter((t) => t.mid.distanceTo(track.toWorld(s, 0, 0, P)) < shape.b + 5);
    for (let lx = -5.8; lx <= 5.8; lx += 0.58) {
      track.toWorld(s, lx, 0, P);
      let d = Infinity;
      for (const { pts } of by) for (let i = 1; i < pts.length - 1; i++) d = Math.min(d, tri.set(pts[0], pts[i], pts[i + 1]).closestPointToPoint(P, q).distanceTo(P));
      n++; if (d > 0.15) holes++;
      if (d > worst) { worst = d; at = s; }
    }
  }
  check('the floor has no holes in it, from the mouth to the tail', worst < 0.35 && holes / n < 0.02, `${(100 * holes / n).toFixed(1)}% of it is seams, at most ${worst.toFixed(2)} m from a tile, at ${at.toFixed(0)} m`);
}

// ---- the creature never runs into itself -----------------------------------
{
  const plan = stegoPlan(track, CFG);
  const a = new THREE.Vector3(), b = new THREE.Vector3();
  const tall = (s) => shape.H + plan.plate(s) + 0.6; // tunnel + its plates + a little air
  let worstTrack = Infinity, at = '';
  for (let s1 = 0; s1 < m.end; s1 += 1.5) for (let s2 = s1 + 40; s2 < m.end; s2 += 1.5) {
    track.toWorld(s1, 0, 0, a); track.toWorld(s2, 0, 0, b);
    const [lo, slo, hi, shi] = a.y < b.y ? [a, s1, b, s2] : [b, s2, a, s1];
    // near enough sideways to matter: the upper one's body (as wide as its
    // belly) over the lower one's tunnel and its outward-leaning plates
    if (Math.hypot(a.x - b.x, a.z - b.z) >= plan.bellyHalf(shi) + shape.b + Math.sin(0.2) * plan.plate(slo) + 1) continue;
    const gap = hi.y - plan.belly(shi) - (lo.y + tall(slo));
    if (gap < worstTrack) { worstTrack = gap; at = `${s1.toFixed(0)} over/under ${s2.toFixed(0)}`; }
  }
  check('where the tail crosses under itself, there is air between', worstTrack > 0,
    worstTrack === Infinity ? 'no crossings' : `tightest ${worstTrack.toFixed(1)} m (at ${at})`);
  let worstLeg = Infinity, legAt = '';
  const legR = Math.hypot(plan.legWide, plan.legLong) / 2; // the leg's footprint, corner to middle
  for (const L of plan.legs) {
    const foot = track.toWorld(L.s, L.side * L.x, 0); foot.y = 0;
    for (let s = 0; s < m.end; s += 1) {
      if (Math.abs(s - L.s) < 25) continue; // its own stretch of back, which it holds up
      track.toWorld(s, 0, 0, a);
      if (a.y - plan.belly(s) > L.top) continue; // passes over the leg's top, belly and all
      // the plates lean outward a little; they only matter if they reach down
      // past the top of the leg
      const reach = plan.bellyHalf(s) + (a.y + shape.H < L.top ? Math.sin(0.2) * plan.plate(s) + 0.3 : 0);
      const gap = Math.hypot(a.x - foot.x, a.z - foot.z) - (legR + reach);
      if (gap < worstLeg) { worstLeg = gap; legAt = `leg at ${L.s.toFixed(0)} vs track at ${s}`; }
    }
  }
  check('no leg stands in the way of the track', worstLeg > 1, `closest ${worstLeg.toFixed(1)} m (${legAt})`);
}

// How high the head reaches, from its tiles, reared as far as it ever rears
// with its mouth wide open (the intro camera must keep clear of it).
let headTop = 0;
{
  const L = layoutStego(track, CFG);
  poseHead(L, { lift: CFG.intro.roarUp, mouth: 1 });
  L.root.updateMatrixWorld(true);
  const W = new THREE.Matrix4(), p = new THREE.Vector3();
  const under = (o) => { for (; o; o = o.parent) if (o === L.head) return true; return false; };
  for (const [name, set] of allSets(L))
    for (const t of set.tiles) {
      if (!under(t.node)) continue;
      W.multiplyMatrices(t.node.matrixWorld, t.local);
      for (const [x, y] of SHAPES[name].pts) headTop = Math.max(headTop, p.set(x, y, 0).applyMatrix4(W).y);
    }
  console.log(`      the head reaches ${headTop.toFixed(1)} m up, reared ${CFG.intro.roarUp}° with its mouth wide open`);
}
// how close a point comes to any of the head's tiles, with the head posed
const headClear = (() => {
  const L = layoutStego(track, CFG);
  const under = (o) => { for (; o; o = o.parent) if (o === L.head) return true; return false; };
  const tiles = [];
  for (const [name, set] of allSets(L))
    for (const t of set.tiles) if (under(t.node)) tiles.push({ t, pts: SHAPES[name].pts });
  const W = new THREE.Matrix4(), tri = new THREE.Triangle(), q = new THREE.Vector3();
  const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  return (pose, P) => {
    poseHead(L, pose);
    L.head.updateMatrixWorld(true);
    let d = Infinity;
    for (const { t, pts } of tiles) {
      W.multiplyMatrices(t.node.matrixWorld, t.local);
      for (let i = 1; i < pts.length - 1; i++) { // the shape as a fan of triangles
        v[0].set(pts[0][0], pts[0][1], 0).applyMatrix4(W);
        v[1].set(pts[i][0], pts[i][1], 0).applyMatrix4(W);
        v[2].set(pts[i + 1][0], pts[i + 1][1], 0).applyMatrix4(W);
        tri.set(v[0], v[1], v[2]).closestPointToPoint(P, q);
        d = Math.min(d, q.distanceTo(P));
      }
    }
    return d;
  };
})();

// ---- the camera can always see the vehicle ------------------------------------
// The chase camera rides a few meters behind, inside the tunnel. On the coil,
// over the crest and down the drop, the straight line from the camera to the
// vehicle (and to where it looks ahead) must stay inside the tunnel the whole
// way — never through a wall, the floor or the roof.
{
  const L = new THREE.Vector3(), U = new THREE.Vector3(), P = new THREE.Vector3(), C = new THREE.Vector3(), F = new THREE.Vector3();
  const local = (pt, s) => { // world → (lx, y) in the tunnel, near s
    for (let i = 0; i < 3; i++) { track.toWorld(s, 0, 0, C); track.forward(s, F); s += P.subVectors(pt, C).dot(F); }
    track.toWorld(s, 0, 0, C);
    const h = track.heading(s), p = track.pitch(s);
    L.set(Math.cos(h), 0, -Math.sin(h)); U.set(-Math.sin(p) * Math.sin(h), Math.cos(p), -Math.sin(p) * Math.cos(h));
    P.subVectors(pt, C);
    return { lx: P.dot(L), y: P.dot(U) };
  };
  const c = CFG.cam;
  let worst = Infinity, at = '';
  const cam = new THREE.Vector3(), tgt = new THREE.Vector3(), q = new THREE.Vector3();
  for (const v of VEHICLES) for (const boost of [0, 1]) for (const lane of [-v.maxLane, 0, v.maxLane])
    for (let s = c.dist + 3; s < m.finish; s += 2) {
      const back = c.dist + boost * CFG.boost.pullBack;
      const [leanCam, leanLook] = bendLean(track.curvature(s), back + c.lookAhead, c); // as the camera does
      track.toWorld(s - back, -lane * c.follow + leanCam, v.camH + boost * 0.12, cam);
      for (const [ts, tl, ty] of [[s, -lane, 0.6], [s + c.lookAhead, -lane * c.follow + leanLook, v.camLook]]) {
        track.toWorld(ts, tl, ty, tgt);
        for (let f = 0; f < 0.95; f += 0.1) { // f = 0 is the camera itself
          q.lerpVectors(cam, tgt, f);
          const { lx, y } = local(q, s - back + f * (ts - s + back));
          const margin = Math.min(y - 0.05, shape.H - 0.1 - y, shape.halfWidthAt(Math.max(0, y)) - Math.abs(lx));
          if (margin < worst) { worst = margin; at = `${v.name} at ${s} m${boost ? ', boosting' : ''}, lane ${lane.toFixed(2)}`; }
        }
      }
    }
  check('the camera always sees the vehicle through the tunnel, never through a wall', worst > 0, `tightest ${worst.toFixed(2)} m (${at})`);
}

// ---- nothing stands in his way ------------------------------------------------
// every real tile of the creature, as it is in the ride (head down, mouth open), against
// every vehicle as far over as it goes: the jaws, the walls, and the spikes he comes out between
{
  const L = layoutStego(track, CFG), W = new THREE.Matrix4(), tri = new THREE.Triangle(), q = new THREE.Vector3(), p = new THREE.Vector3(), tiles = [];
  poseHead(L, RIDE_POSE);
  L.root.updateMatrixWorld(true);
  for (const [name, set] of allSets(L)) for (const t of set.tiles) {
    W.multiplyMatrices(t.node.matrixWorld, t.local);
    const pts = SHAPES[name].pts.map(([x, y]) => new THREE.Vector3(x, y, 0).applyMatrix4(W)), mid = pts.reduce((a, b) => a.add(b), new THREE.Vector3()).divideScalar(pts.length);
    tiles.push({ name, pts, mid, r: Math.max(...pts.map((a) => a.distanceTo(mid))) });
  }
  let worst = 1, at = '';
  for (const v of VEHICLES) for (let s = 0; s < m.end; s += 1) for (const side of [1, -1]) for (const [h, hw] of v.profile) {
    track.toWorld(s, side * (v.maxLane + hw), Math.max(0.4, h), p);
    for (const t of tiles) if (t.mid.distanceTo(p) - t.r < worst) for (let i = 1; i < t.pts.length - 1; i++) {
      const d = tri.set(t.pts[0], t.pts[i], t.pts[i + 1]).closestPointToPoint(p, q).distanceTo(p);
      if (d < worst) { worst = d; at = `${v.name} at ${s} m vs a ${t.name}`; }
    }
  }
  check('nothing stands in his way, for any vehicle, as far over as it goes', worst > 0.25, worst === 1 ? 'nothing within a meter' : `closest ${worst.toFixed(2)} m: ${at}`);
  checkWeave(check, { track, items: planCourse(CFG), shape, cam: CFG.cam, cfg: CFG, vehicles: VEHICLES });
}

// ---- staying inside the tunnel ---------------------------------------------
for (const v of VEHICLES) {
  check(`${v.name}: weave room is visible but fits`, v.maxLane > 3 && v.maxLane <= CFG.stego.weave, `±${v.maxLane.toFixed(2)} m`);
  for (const [h, hw] of v.profile)
    check(`${v.name} fits at height ${h}`, v.maxLane + hw <= shape.halfWidthAt(h) - 0.1,
      `${(v.maxLane + hw).toFixed(2)} vs wall at ${shape.halfWidthAt(h).toFixed(2)}`);
  const top = Math.max(...v.profile.map(([h]) => h));
  check(`${v.name}'s top clears the roof`, top < shape.H - 0.8, `${top} vs ridge at ${shape.H.toFixed(2)}`);
}

function toddler(seed, { holdChance = 0.3, maxT = 200, v = VEHICLES[0] } = {}) {
  const r = rng(seed);
  const rider = new Rider(track, CFG, v.maxLane);
  const brain = new CourseBrain(planCourse(CFG));
  let t = 0, nextTap = 0, holdUntil = -1, steer = 0, worstLane = 0, worstCam = -Infinity, boosts = 0;
  const camH = v.camH + 0.12; // + the boost's lift
  while (!rider.finished && t < maxT) {
    t += DT;
    if (t >= nextTap) {
      rider.pedal();
      steer = r() * 2 - 1;
      if (r() < holdChance) holdUntil = t + 0.3 + r() * 2;
      nextTap = t + 0.12 + r() * 1.1;
    }
    rider.throttle = t < holdUntil;
    rider.steer = rider.throttle || t < nextTap - 0.6 ? steer : 0;
    rider.update(DT);
    for (const ev of brain.update(rider.s + v.halfLen)) if (ev.type === 'boost') { rider.startBoost(); boosts++; }
    worstLane = Math.max(worstLane, Math.abs(rider.lane));
    worstCam = Math.max(worstCam, Math.abs(-rider.lane * CFG.cam.follow + bendLean(track.curvature(rider.s), CFG.cam.dist + CFG.boost.pullBack + CFG.cam.lookAhead, CFG.cam)[0]) - shape.halfWidthAt(camH));
  }
  return { rider, t, worstLane, worstCam, boosts };
}

for (const v of VEHICLES) {
  let worstLane = 0, worstCam = -Infinity, slowest = 0, fastest = Infinity, unfinished = 0, boostsOk = true;
  const maxLane = v.maxLane;
  for (let seed = 1; seed <= 40; seed++) {
    const run = toddler(seed, { holdChance: (seed % 5) / 5, v });
    worstLane = Math.max(worstLane, run.worstLane);
    worstCam = Math.max(worstCam, run.worstCam);
    if (!run.rider.finished) unfinished++;
    else { slowest = Math.max(slowest, run.t); fastest = Math.min(fastest, run.t); }
    if (run.boosts !== 2) boostsOk = false;
  }
  check(`${v.name}: 40 toddler rides never weave past the walls`, worstLane <= maxLane + 1e-9, `widest ${worstLane.toFixed(3)} of ±${maxLane.toFixed(3)}`);
  check(`${v.name}: camera stays inside the tunnel`, worstCam < -0.3, `closest ${(-worstCam).toFixed(2)} m from a wall`);
  check(`${v.name}: every ride reaches the tail`, unfinished === 0, `${unfinished} unfinished`);
  check(`${v.name}: every ride gets both boosts`, boostsOk);
  console.log(`      ${v.name} ride time for a tapping toddler: ${fastest.toFixed(0)}–${slowest.toFixed(0)} s`);
}

// ---- the boost -----------------------------------------------------------
// Two identical cars hit the pad at the same moment; one is hammered with
// taps, one isn't. The tapped one must never be the slower of the two.
function boostRace(tapEvery, holding) {
  const a = new Rider(track, CFG, maxLane), b = new Rider(track, CFG, maxLane);
  for (const r of [a, b]) { r.reset(150); r.speed = CFG.cruise; r.throttle = holding; r.startBoost(); }
  let worst = Infinity, peak = 0;
  for (let i = 0; i < 60 * 8; i++) {
    if (tapEvery && i % tapEvery === 0) b.pedal();
    a.update(DT); b.update(DT);
    worst = Math.min(worst, b.speed - a.speed);
    peak = Math.max(peak, a.speed);
  }
  return { worst, peak };
}
for (const [every, hold] of [[1, true], [3, true], [7, false], [20, true]]) {
  const r = boostRace(every, hold);
  check(`tapping every ${every} frame(s)${hold ? ' while holding' : ''} never slows a boost`, r.worst >= -1e-9,
    `worst ${r.worst.toFixed(4)} m/s`);
}
{
  const { peak } = boostRace(0, false);
  check('a boost reaches close to double speed even without tapping', peak >= 1.8 * CFG.cruise,
    `${peak.toFixed(1)} vs cruise ${CFG.cruise}`);
  const r = new Rider(track, CFG, maxLane);
  r.reset(150); r.speed = CFG.cruise; r.throttle = true; r.startBoost();
  let t = 0;
  while (r.boostK > 0 || r.boostT > 0) { r.update(DT); t += DT; }
  for (let i = 0; i < 120; i++) r.update(DT);
  check('the boost ends and settles back to cruise', Math.abs(r.speed - CFG.cruise) < 0.01 && t < 6,
    `lasted ${t.toFixed(1)} s, now ${r.speed.toFixed(2)}`);
  // how far one tap carries (for the record — config.js tapBoost/coastDecel)
  r.reset(0); r.pedal();
  let tt = 0; while (r.speed > 0) { r.update(DT); tt += DT; }
  console.log(`      one tap from a stop rolls ${r.s.toFixed(1)} m over ${tt.toFixed(1)} s`);
  check('one tap carries him a good way (≥ 5 m)', r.s >= 5, `${r.s.toFixed(1)} m`);

  // the fastest possible finish: boosting AND tapping every frame as he
  // crosses the line. He must roll to a stop well before the end of the
  // runway, where the car would otherwise stop dead.
  r.reset(m.finish - 40); r.throttle = true; r.startBoost();
  for (let i = 0; i < 60; i++) { r.update(DT); r.pedal(); }
  const crossing = r.speed;
  let n = 0;
  while (r.speed > 0 && n++ < 60 * 20) { r.update(DT); r.pedal(); }
  check('a tapped boost across the finish rolls to a stop before the runway ends', r.s < m.end - 3,
    `crossed at ${crossing.toFixed(0)} m/s, stopped ${(r.s - m.finish).toFixed(0)} m past the line of ${(m.end - m.finish).toFixed(0)}`);
}

// ---- walls and pads ------------------------------------------------------------
{
  const items = planCourse(CFG), walls = items.filter((i) => i.kind === 'wall'), pads = items.filter((i) => i.kind === 'pad');
  check('three walls to smash and two boost pads', walls.length === 3 && pads.length === 2 && items.length === 5, items.map((i) => `${i.kind} ${i.s}`).join(', '));
  check('…and after each pad, the road is clear for a moment', pads.every((p) => walls.every((w) => w.s < p.s || w.s - p.s >= 30)));
  check('everything is inside the body', items.every((i) => i.s > m.mouth + 10 && i.s < m.bodyEnd - 10));
  const brain = new CourseBrain(items, CFG.course.padSeen), seen = [], at = {};
  for (let s = 0; s < m.end; s += 0.5) for (const ev of brain.update(s)) { seen.push(ev.type); if (ev.type === 'reveal') at[ev.item.s] = s; }
  check('each pad pops up ahead of him, and then boosts him: nothing to earn', seen.join(' ') === 'wall reveal boost wall wall reveal boost', seen.join(' '));
  check('…far enough off to be seen coming', pads.every((p) => p.s - at[p.s] >= CFG.course.padSeen - 1), pads.map((p) => `${p.s - at[p.s]} m`).join(', '));
  brain.reset();
  const first = brain.wallAhead(0), ev = brain.smash(first);
  check('a racer he knocks through a wall smashes it, once, and nothing else', ev.type === 'wall' && ev.item.s === walls[0].s && brain.smash(first) === null && brain.wallAhead(0) === walls[1].s && !brain.update(first + 1).some((e) => e.type === 'wall'));
}

// ---- the smash walls are real tiles too ----------------------------------------
// Full-size triangles, edge to edge, inside the tunnel, filling nearly all of it.
{
  const { tiles, lean, y0 } = wallTiles(shape), T = shape.T, h = (Math.sqrt(3) / 2) * T;
  let out = -Infinity, top = 0;
  for (const w of tiles) for (const [x, y] of w.down ? [[-T / 2, h / 3], [T / 2, h / 3], [0, (-2 * h) / 3]] : [[-T / 2, -h / 3], [T / 2, -h / 3], [0, (2 * h) / 3]]) {
    const up = y0 + (w.up + y) * Math.cos(lean);
    top = Math.max(top, up);
    out = Math.max(out, Math.abs(w.x + x) - shape.halfWidthAt(up));
  }
  const filled = (tiles.length * T * h * Math.cos(lean)) / 2 / (shape.b * shape.H);
  check('a smash wall is whole triangle tiles that fit the tunnel', tiles.length === shape.N ** 2 && out < 0.05 && top < shape.H,
    `${tiles.length} tiles, leaning back ${THREE.MathUtils.radToDeg(lean).toFixed(0)}°, widest ${out.toFixed(2)} m past the tunnel's walls`);
  check('…and fill it, so he can\'t miss', filled > 0.85, `${(100 * filled).toFixed(0)}% of the opening`);
}

// ---- the tail wag ----------------------------------------------------------------
// The intro's big wag swings the end of the tail a long way: it must never
// swing into the rest of him, and nothing in it may be a wall or a pad (those
// stand still while the tail moves).
{
  const W = wagKinds(CFG).intro, plan = stegoPlan(track, CFG), from = m.bodyEnd - W.length;
  const a = new THREE.Vector3(), b = new THREE.Vector3();
  let worst = Infinity, at = '', swing = 0;
  for (let age = 0; age < 6; age += 0.05) for (let s = from; s <= m.bodyEnd; s += 4) {
    const { x } = wagAt(W, s, m.bodyEnd, age);
    track.toWorld(s, x, 0, a);
    swing = Math.max(swing, Math.abs(x));
    for (let s2 = m.mouth; s2 < s - 45; s2 += 3) {
      track.toWorld(s2, 0, 0, b);
      if (b.y - plan.belly(s2) > a.y + shape.H + plan.plate(s)) continue; // passes well above it
      const gap = Math.hypot(a.x - b.x, a.z - b.z) - plan.bellyHalf(s2) - shape.b;
      if (gap < worst) { worst = gap; at = `${s.toFixed(0)} m vs ${s2.toFixed(0)} m`; }
    }
    for (const L of plan.legs) {
      const foot = track.toWorld(L.s, L.side * L.x, 0, b);
      const gap = Math.hypot(a.x - foot.x, a.z - foot.z) - Math.hypot(plan.legWide, plan.legLong) / 2 - shape.b;
      if (gap < worst) { worst = gap; at = `${s.toFixed(0)} m vs a leg`; }
    }
  }
  check('the wagging tail never hits the rest of him', worst > 0, `swings ${swing.toFixed(0)} m each way, closest ${worst.toFixed(1)} m (${at})`);
  check('no wall or pad stands in the part that wags', planCourse(CFG).every((i) => i.s < from), `wags from ${from.toFixed(0)} m on`);
  check('the tail is still again before the ride', W.fall < CFG.intro.lower - 0.2, `settles in ${W.fall} s of the ${CFG.intro.lower} s the head takes to come down`);
}

// ---- the intro ---------------------------------------------------------------
// The creature waits head-up, roars, then lowers its head onto the floor for
// the ride. It must end EXACTLY in the pose the ride was built around, a skip
// at any moment must land there too, and the taps that picked his vehicle
// must not skip it. The camera must stay above the floor and clear of the
// creature the whole way.
{
  const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;
  const samePose = (p, q, eps = 1e-9) => near(p.lift, q.lift, eps) && near(p.mouth, q.mouth, eps) && near(p.shake, q.shake, eps);
  // the pick screen's camera (pick.js pose(): 7.4–14 m back, depending on the screen's shape)
  // on a phone lying on its side, and on one held upright
  const froms = [[7.4, 'on its side', { fov: CFG.cam.fovLandscape, aspect: 860 / 412 }], [14, 'upright', { fov: CFG.cam.fovPortrait, aspect: 412 / 860 }]]
    .map(([d, screen, view]) => ({ pos: track.toWorld(0.5 - d, 0, 1.45), look: track.toWorld(1.2, 0, 4.3), screen, view }));
  const outline = stegoOutline(track, CFG);
  for (const [hold, label] of [[CFG.level.hold, 'after picking'], [CFG.intro.holdAgain, 'on ride again']]) {
    const T = introTimes(CFG, hold);
    check(`intro ${label}: starts in the waiting pose (head up ${CFG.intro.headUp}°, mouth shut)`, samePose(headAt(0, T), restPose(CFG)) && samePose(headAt(T.roar0 - 1e-6, T), restPose(CFG)));
    check(`intro ${label}: ends exactly in the ride pose`, samePose(headAt(T.end, T), RIDE_POSE) && samePose(headAt(T.end + 5, T), RIDE_POSE)
      && samePose(headAt(T.end - 1e-6, T), RIDE_POSE, 1e-4), JSON.stringify(headAt(T.end - 1e-6, T)));
    // no snaps: the head and jaw move smoothly the whole way, never below the floor
    let worstLift = 0, worstMouth = 0, lowest = Infinity;
    let prev = headAt(0, T);
    for (let t = DT; t <= T.end + 0.5; t += DT) {
      const h = headAt(t, T);
      worstLift = Math.max(worstLift, Math.abs(h.lift - prev.lift));
      worstMouth = Math.max(worstMouth, Math.abs(h.mouth - prev.mouth));
      lowest = Math.min(lowest, h.lift);
      prev = h;
    }
    // (the roar snaps the jaw open fast — ~4° a frame — on purpose)
    check(`intro ${label}: the head moves smoothly and never dips below the floor`, worstLift < 1.5 && worstMouth < 0.15 && lowest >= 0,
      `biggest step ${worstLift.toFixed(2)}° and ${worstMouth.toFixed(3)} of the jaw per frame; lowest ${lowest.toFixed(2)}°`);

    for (const from of froms) {
      const plan = planIntro(track, CFG, from, hold, from.view, outline);
      // unskipped: every cue once, in order, "done" last
      const clk = new IntroClock(plan);
      const cues = [];
      let n = 0;
      while (!clk.done && n++ < 60 * 30) cues.push(...clk.step(DT));
      const want = ['fly', 'roar', 'wave', 'open', 'thud', 'done'];
      check(`intro ${label} (camera ${from.pos.z.toFixed(0)} m): every cue once, in order`, cues.join() === want.join(), cues.join());
      check(`…and it lasts about ${T.end.toFixed(1)} s`, near(clk.t, T.end, DT + 1e-9), `${clk.t.toFixed(2)} s`);

      // taps: ignored until skipFrom, then one tap jumps to the end and nothing else plays
      let earlyOk = true, skipOk = true;
      for (let at = 0; at < T.end - 2 * DT; at += 0.1) {
        const c = new IntroClock(plan);
        const before = [];
        while (c.t < at) before.push(...c.step(DT));
        const skipped = c.tap();
        if (c.t < T.skipFrom - 1e-9) { if (skipped) earlyOk = false; continue; }
        const after = [];
        while (!c.done) after.push(...c.step(DT));
        if (!skipped || after.join() !== 'skip,done' || !samePose(c.head, RIDE_POSE) || c.fog !== 0) skipOk = false;
      }
      if (from === froms[0]) {
        check(`intro ${label}: taps before ${T.skipFrom.toFixed(1)} s are ignored (the taps that picked)`, earlyOk);
        check(`intro ${label}: a tap at any later moment skips straight to the ride pose`, skipOk);
      }

      // the camera: holds still through the trap door, never under the floor,
      // never jumps, and stays clear of the creature
      const P = new THREE.Vector3(), L = new THREE.Vector3(), Q = new THREE.Vector3(), c = new THREE.Vector3();
      const plan2 = stegoPlan(track, CFG);
      let held = 0, lowY = Infinity, jerk = 0, clear = Infinity, where = '';
      // how far it moves in a frame is judged against how far off the creature
      // is: out on the big circle a few meters is nothing. Same for turning.
      const mid = creatureFrame(track).mid, dir = new THREE.Vector3(), dir0 = new THREE.Vector3(), cam3 = new THREE.PerspectiveCamera(from.view.fov, from.view.aspect, 0.1, 2000);
      let turned = 0, spin = 0, a0 = null, seen = 0, off = 0, nd = new THREE.Vector3();
      plan.cam(0, Q, L);
      dir0.subVectors(L, Q).normalize();
      for (let t = 0; t <= T.end; t += DT) {
        plan.cam(t, P, L);
        if (t <= T.hold) held = Math.max(held, P.distanceTo(from.pos));
        lowY = Math.min(lowY, P.y);
        const near = Math.min(P.distanceTo(mid), P.distanceTo(L));
        jerk = Math.max(jerk, P.distanceTo(Q) / Math.max(near, 8));
        Q.copy(P);
        spin = Math.max(spin, THREE.MathUtils.radToDeg(dir.subVectors(L, P).normalize().angleTo(dir0)));
        dir0.copy(dir);
        if (t < T.roar0) {
          const a = Math.atan2(P.x - mid.x, P.z - mid.z);
          if (a0 !== null) turned += Math.atan2(Math.sin(a - a0), Math.cos(a - a0));
          a0 = a;
          // out on the big circle, every bit of him is on the screen
          if (t > T.fly0 && plan.circle(t, new THREE.Vector3(), new THREE.Vector3()) > 0.999) {
            seen += DT;
            cam3.position.copy(P); cam3.lookAt(L); cam3.updateMatrixWorld(true);
            for (const p of outline) { nd.copy(p).project(cam3); off = Math.max(off, Math.abs(nd.x), Math.abs(nd.y)); }
          }
        }
        // clearance: from the tunnel's spine and its plates (straight up from the
        // ridge), and from the head (the skull, raised as high as it rears)
        // the head: its real tiles, posed the way the intro holds it at t
        const hd = headClear(plan.head(t), P);
        if (hd < clear) { clear = hd; where = `the head at ${t.toFixed(2)} s`; }
        for (let s = m.mouth + 12; s <= m.bodyEnd; s += 1.5) {
          const top = shape.H + plan2.plate(s);
          track.toWorld(s, 0, 0, c);
          const dy = P.y - c.y, flat = Math.hypot(P.x - c.x, P.z - c.z);
          const d = dy > top ? Math.hypot(flat, dy - top) : dy < 0 ? Math.hypot(flat, dy) : flat;
          if (d < clear) { clear = d; where = `s=${s.toFixed(0)} at ${t.toFixed(2)} s`; }
        }
      }
      check(`intro camera ${label} (from ${from.pos.z.toFixed(0)} m): holds still through the trap door`, held < 1e-6, `moved ${held.toFixed(3)} m`);
      check(`…never under the floor, never jumps, stays clear of the creature`, lowY > 1 && jerk < 0.06 && spin < 2.5 && clear > 6,
        `lowest ${lowY.toFixed(1)} m, biggest step ${(100 * jerk).toFixed(1)}% of the way to him, fastest turn ${spin.toFixed(1)}°/frame, closest ${clear.toFixed(1)} m (${where})`);
      check(`…goes all the way round him`, Math.abs(Math.abs(turned) - 2 * Math.PI) < 0.45, `${THREE.MathUtils.radToDeg(Math.abs(turned)).toFixed(0)}°`);
      check(`…with all of him on the screen, phone ${from.screen}`, seen > 2.5 && off <= 1, `for ${seen.toFixed(1)} s, reaching ${(100 * off).toFixed(0)}% of the way to the edges`);
      check(`…and the fog is back to the ride's by the end`, plan.fog(0) === 0 && plan.fog(T.end) === 0 && plan.fog((T.roar0 + T.lower0) / 2) === 1);
    }
  }
}

// ---- the wall of tiles behind the pick screens ---------------------------------
{
  const { quilt } = await import('../src/backdrop.js'), COLS = 28, ROWS = 14, q = quilt(COLS, ROWS), cell = new Map();
  // how much of each little square is covered, by which corner
  const put = (c, r, what) => cell.set(`${c},${r}`, [...(cell.get(`${c},${r}`) ?? []), what]);
  for (const p of q) {
    const c = p.x + COLS / 2, r = p.y;
    if (p.shape === 'big') for (const [a, b] of [[-1, -1], [0, -1], [-1, 0], [0, 0]]) put(c + a, r + b, 'whole');
    else put(c - 0.5, r - 0.5, p.shape === 'sq' ? 'whole' : Math.round(p.turn / (Math.PI / 2)) % 4);
  }
  const ok = (w) => w && ((w.length === 1 && w[0] === 'whole') || (w.length === 2 && w.every((k) => k !== 'whole') && Math.abs(w[0] - w[1]) === 2));
  let bad = 0;
  for (let c = 0; c < COLS; c++) for (let r = 0; r < ROWS; r++) if (!ok(cell.get(`${c},${r}`))) bad++;
  check('the wall of tiles has no gap in it, and no tile over another', bad === 0 && cell.size === COLS * ROWS, `${q.length} tiles over ${cell.size} squares`);
}

console.log(failures ? `\n${failures} FAILED` : '\nall passed');
process.exit(failures ? 1 : 0);
