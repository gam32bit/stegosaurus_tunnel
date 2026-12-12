// Logic smoke test — no browser needed. Drives the real track, rider and
// checkpoint rules through thousands of simulated toddler taps and checks the
// promises the game makes: he can't leave the tunnel, tapping can never cut a
// boost short, the checkpoints alternate and pay out boosts, every ride ends.
import { CFG } from '../src/config.js';
import { stegoTrack } from '../src/track.js';
import { stegoShape } from '../src/creatures/stego.js';
import { Rider, laneLimit } from '../src/rider.js';
import { CAR_PROFILE, CAR_HALF_LEN } from '../src/vehicles/car.js';
import { TRAIN_PROFILE, TRAIN_HALF_LEN } from '../src/vehicles/train.js';
import { planCourse, CourseBrain } from '../src/checkpoints.js';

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
const track = stegoTrack(CFG);
const shape = stegoShape(CFG);
const m = track.marks;
// each vehicle: its outline, its nose, and how high the camera rides behind it
const VEHICLES = [
  { name: 'car', profile: CAR_PROFILE, halfLen: CAR_HALF_LEN, camH: CFG.cam.height },
  { name: 'train', profile: TRAIN_PROFILE, halfLen: TRAIN_HALF_LEN, camH: CFG.train.camHeight },
];
for (const v of VEHICLES) v.maxLane = laneLimit(shape.halfWidthAt, v.profile, CFG.maxLaneOffset);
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
  let maxK = 0;
  for (let s = 0; s < m.end; s += 0.5) maxK = Math.max(maxK, Math.abs(track.curvature(s)));
  check('bends are gentle', maxK < 1 / 30, `tightest turn radius ${(1 / maxK).toFixed(0)} m`);
}

// ---- staying inside the tunnel ---------------------------------------------
for (const v of VEHICLES) {
  check(`${v.name}: weave room is visible but fits`, v.maxLane > 0.6 && v.maxLane <= CFG.maxLaneOffset, `±${v.maxLane.toFixed(2)} m`);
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
    worstCam = Math.max(worstCam, Math.abs(rider.lane * CFG.cam.follow) - shape.halfWidthAt(camH));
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
  check(`${v.name}: every ride earns both boosts`, boostsOk);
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

// ---- checkpoints -------------------------------------------------------------
{
  const items = planCourse(CFG);
  const cps = items.filter((i) => i.kind !== 'pad');
  check('checkpoints alternate gate, wall, gate…', cps.every((c, i) => c.kind === (i % 2 ? 'wall' : 'gate')),
    cps.map((c) => c.kind[0]).join(''));
  const pads = items.filter((i) => i.kind === 'pad');
  check('a pad follows every third checkpoint', pads.length === Math.floor(cps.length / 3));
  let padsOk = true;
  for (const p of pads) {
    const before = cps.filter((c) => c.s < p.s).length;
    const next = cps.find((c) => c.s > p.s);
    if (before % 3 !== 0 || (next && next.s - p.s < 30)) padsOk = false;
  }
  check('each pad sits after its 3rd checkpoint, clear of the next', padsOk);
  check('everything is inside the body', items.every((i) => i.s > m.mouth + 10 && i.s < m.bodyEnd - 10));

  const brain = new CourseBrain(items);
  const seen = [];
  for (let s = 0; s < m.end; s += 0.5) for (const ev of brain.update(s)) seen.push(ev.type[0] + (ev.meter ?? ''));
  check('the rules pay out in order', seen.join(' ') === 'g1 w2 g3 r b w1 g2 w3 r b', seen.join(' '));
}

console.log(failures ? `\n${failures} FAILED` : '\nall passed');
process.exit(failures ? 1 : 0);
