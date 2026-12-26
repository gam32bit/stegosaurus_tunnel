// The other racers (src/rivals.js), headless: hundreds of rides on all three levels, in
// every vehicle, by a child who only holds on, or holds on to one side, weaves, taps, or
// stops and starts. The promises: he has somebody to bump into without steering at all;
// it never slows him; they stay on the road, near him, and out of the camera's way; they
// leave the walls to him; and he wins. Then the controls: holding, and sharing the steering.
import * as THREE from 'three';
import { CFG } from '../src/config.js';
import { stegoTrack, barnTrack, ovalTrack } from '../src/track.js';
import { stegoShape } from '../src/creatures/stego.js';
import { barnShape } from '../src/creatures/barn.js';
import { ovalShape } from '../src/creatures/oval.js';
import { Rider, laneLimit } from '../src/rider.js';
import { planCourse, CourseBrain } from '../src/checkpoints.js';
import { Rivals } from '../src/rivals.js';
import { Race } from '../src/race.js';
import { Controls } from '../src/controls.js';
import { CAR_PROFILE, CAR_HALF_LEN } from '../src/vehicles/car.js';
import { TRAIN_PROFILE, TRAIN_HALF_LEN } from '../src/vehicles/train.js';
import { YELLOW_PROFILE, YELLOW_HALF_LEN } from '../src/vehicles/yellow.js';
import { BLUE_PROFILE, BLUE_HALF_LEN } from '../src/vehicles/blue.js';

let failures = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`); if (!ok) failures++; };
const rng = (seed) => { let s = seed >>> 0; const r = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); for (let i = 0; i < 20; i++) r(); return r; };
const DT = 1 / 60;
const TOYS = [['car', CAR_PROFILE, CAR_HALF_LEN], ['train', TRAIN_PROFILE, TRAIN_HALF_LEN], ['yellow', YELLOW_PROFILE, YELLOW_HALF_LEN], ['blue', BLUE_PROFILE, BLUE_HALF_LEN]]
  .map(([name, profile, halfLen]) => ({ name, profile, halfLen, halfWide: Math.max(...profile.map(([, w]) => w)) }));
const LEVELS = {
  stego: { track: stegoTrack(CFG), shape: stegoShape(CFG), at: CFG.course, cam: CFG.cam },
  barn: { track: barnTrack(CFG), shape: barnShape(CFG), at: CFG.barn, cam: { ...CFG.cam, ...CFG.barn.cam } },
  oval: { track: ovalTrack(CFG), shape: ovalShape(CFG), at: CFG.oval, cam: { ...CFG.cam, ...CFG.oval.cam } },
};
const STYLES = {
  'holding on, never steering': () => ({ hold: true, steer: 0 }),
  'holding on, pinned to the left': () => ({ hold: true, steer: -1 }),
  'holding on, pinned to the right': () => ({ hold: true, steer: 1 }),
  'holding on, while somebody steers': (t) => ({ hold: true, steer: Math.sin(t * 1.1) }),
  'a tap a second': (t) => ({ tap: Math.round(t * 60) % 60 === 0, steer: 0 }),
  'stopping and starting': (t) => ({ hold: t % 6 < 3, steer: Math.sin(t) }),
};

function ride(id, me, drive, seed, { rivals: some = true, count = 3 } = {}) {
  const { track, shape, at, cam } = LEVELS[id], m = track.marks, lane = (v) => laneLimit(shape, v.profile, CFG[id].weave);
  const rider = Object.assign(new Rider(track, CFG, lane(me)), { halfLen: me.halfLen, halfWide: me.halfWide });
  const brain = new CourseBrain(planCourse(CFG, at), CFG.course.padSeen);
  const race = id === 'oval' ? new Race(CFG.oval.horses, { finish: m.finish, walls: at.walls, decel: CFG.finishDecel }) : null;
  const R = new Rivals(CFG, rng(seed));
  const those = TOYS.filter((v) => v !== me);
  if (some) R.lineUp([...those.slice(seed % 3), ...those.slice(0, seed % 3)].slice(0, count).map((v) => ({ ...v, maxLane: lane(v) })), { track, shape, high: CFG[id].toss });
  const out = { bumps: 0, walls: 0, crashes: 0, first: 99, far: 0, won: true, early: 0, away: 0, off: 0, sunk: 0, lens: 0, horse: 0, jump: 0, gone: 0, byThem: 0, high: 0, frames: 0, time: 0, gap: 0, last: 0, trace: [] };
  race?.step(DT, rider, false);
  let t = 0, rest = 0;
  while (t < 200 && rest < 6) {
    t += DT;
    const d = drive(t, rider);
    if (d.tap) rider.pedal();
    rider.throttle = !!d.hold; rider.steer = d.steer;
    rider.update(DT);
    const hit = (ev) => { if (ev.type === 'boost') rider.startBoost(); if (ev.type === 'wall') race?.smashed(ev.item.s); };
    for (const ev of brain.update(rider.s + me.halfLen)) { hit(ev); if (ev.type === 'wall') out.walls++; }
    race?.step(DT, rider, true);
    const herd = race?.runners.map((h) => ({ s: h.s, v: h.v, lx: h.lx, up: race.jump(h) > 2 }));
    const wall = brain.wallAhead(rider.s + me.halfLen), lens = { s: rider.s - cam.dist - rider.boostK * CFG.boost.pullBack, lx: -rider.lane * cam.follow };
    const was = R.list.map((r) => [r.s, r.lx, r.h, r.mode]);
    for (const e of R.step(DT, rider, { wall, lens, herd })) {
      if (e.type === 'bump' && !e.again) { out.bumps++; if (!e.by) out.first = Math.min(out.first, t); out.gap = Math.max(out.gap, t - out.last); out.last = t; }
      if (e.type === 'crash') out.crashes++;
      if (e.type === 'wall') { const ev = brain.smash(wall); if (ev) { hit(ev); out.walls++; out.byThem++; } }
    }
    if (rider.finished) rest += DT; else { out.time = t; out.trace.push(rider.s); }
    R.list.forEach((r, i) => {
      if (![r.s, r.lx, r.h, r.v, ...r.q.toArray()].every(Number.isFinite)) out.off = Infinity;
      out.off = Math.max(out.off, Math.abs(r.lx) + (r.mode === 'race' ? r.halfWide : 0) - shape.halfWidthAt(r.mode === 'race' ? 0.4 : r.h));
      out.sunk = Math.max(out.sunk, 0.5 - r.h);
      out.high = Math.max(out.high, r.h);
      if (rider.finished) return;
      out.frames++;
      const gap = r.s - rider.s;
      out.far = Math.max(out.far, gap); if (r.mode === 'race' && gap > CFG.rivals.most && r.v > rider.speed) out.away++;
      if (r.s >= m.finish) out.won = false;
      if (r.mode === 'race' && r.s + r.halfLen > wall + 0.01) out.early++;
      // from one place to another in one frame, from somewhere in front of the camera: driving, or as it tumbles
      if (was[i][0] > lens.s + 1 && Math.hypot(r.s - was[i][0] - r.v * DT, r.lx - was[i][1], r.h - was[i][2]) > 0.8) { if (was[i][3] === 'race') out.jump++; else out.gone++; }
      if (Math.abs(r.s - lens.s) < 0.9 && Math.abs(r.lx - lens.lx) < 0.7 && r.h < 1.9) out.lens++;
      if (r.mode === 'race' && gap > -4) for (const h of herd ?? []) if (!h.up && Math.abs(h.s - r.s) < 2.2 && Math.abs(h.lx - r.lx) < 1) out.horse++;
    });
  }
  out.after = R.list.map((r) => ({ d: r.s - rider.s, lx: r.lx, mode: r.mode, v: r.v }));
  out.done = rider.finished;
  return out;
}

const SEEDS = 12;
for (const id of Object.keys(LEVELS)) {
  const all = [], by = {};
  for (const [style, drive] of Object.entries(STYLES)) by[style] = TOYS.flatMap((me, k) => Array.from({ length: SEEDS / 4 }, (_, i) => ride(id, me, drive, 1000 * k + 77 * i + 5)));
  for (const rs of Object.values(by)) all.push(...rs);
  const least = (rs) => Math.min(...rs.map((r) => r.bumps)), mean = (rs) => rs.reduce((a, r) => a + r.bumps, 0) / rs.length;
  const straight = by['holding on, never steering'];
  check(`${id}: just holding on, never steering, he sends at least 3 flying in every ride`, least(straight) >= 3, `${least(straight)} at least, ${mean(straight).toFixed(1)} on average`);
  check(`${id}: …but not one after another all the way: there's a breather in between, however he drives`, Object.values(by).every((rs) => mean(rs) < 8) && mean(straight) < 7.5, Object.entries(by).map(([s, rs]) => `${s}: ${mean(rs).toFixed(1)}`).join('; '));
  check(`${id}: …the first within 6 seconds, and never a long wait for the next`, Math.max(...straight.map((r) => r.first)) < 6 && Math.max(...straight.map((r) => r.gap)) < 11, `first at ${Math.max(...straight.map((r) => r.first)).toFixed(1)} s at the latest; ${Math.max(...straight.map((r) => r.gap)).toFixed(1)} s the longest wait`);
  check(`${id}: …and at least 2 however he drives`, least(all) >= 2, Object.entries(by).map(([s, rs]) => `${s}: ${least(rs)}–${Math.max(...rs.map((r) => r.bumps))}`).join('; '));
  check(`${id}: whoever goes flying comes down with a crash`, straight.every((r) => r.crashes >= r.bumps * 0.6), `${straight.reduce((a, r) => a + r.crashes, 0)} crashes from ${straight.reduce((a, r) => a + r.bumps, 0)} bumps`);
  // the same ride with nobody else on the road goes exactly as fast
  const alone = ride(id, TOYS[0], STYLES['holding on, never steering'], 5, { rivals: false }), with3 = ride(id, TOYS[0], STYLES['holding on, never steering'], 5);
  check(`${id}: a bump never slows him down`, with3.bumps > 0 && alone.trace.length === with3.trace.length && alone.trace.every((s, i) => Math.abs(s - with3.trace[i]) < 1e-9), `${with3.bumps} bumps, ${with3.time.toFixed(1)} s either way`);
  check(`${id}: he always wins`, all.every((r) => r.done && r.won), `${all.length} rides`);
  check(`${id}: they never race off out of his sight`, Math.max(...all.map((r) => r.far)) < 45 && all.every((r) => r.away === 0), `${Math.max(...all.map((r) => r.far)).toFixed(0)} m ahead at the very most, thrown there by a bump`);
  check(`${id}: they stay on the road, and out of the floor`, Math.max(...all.map((r) => r.off)) < 0.45 && Math.max(...all.map((r) => r.sunk)) < 0.05, `at most ${Math.max(...all.map((r) => r.off)).toFixed(2)} m past the edge`);
  check(`${id}: …and never go higher than they should`, Math.max(...all.map((r) => r.high)) <= CFG[id].toss + 0.1, `${Math.max(...all.map((r) => r.high)).toFixed(1)} m of ${CFG[id].toss}`);
  check(`${id}: they never break a wall by driving into it, and each one breaks just once`, all.every((r) => r.early === 0 && r.walls === 3));
  check(`${id}: nobody ever drives, or lies, right in front of the camera`, all.every((r) => r.lens === 0), `${all.reduce((a, r) => a + r.lens, 0)} frames`);
  check(`${id}: nobody jumps from one place to another where he can see it`, all.every((r) => r.jump === 0), `driving: ${all.reduce((a, r) => a + r.jump, 0)} times in ${all.length} rides; tumbling, as he passes it: ${all.reduce((a, r) => a + r.gone, 0)}; walls: ${all.reduce((a, r) => a + r.byThem, 0)} of ${all.reduce((a, r) => a + r.walls, 0)} by them`);
  if (id === 'oval') { const k = all.reduce((a, r) => a + r.horse, 0) / all.reduce((a, r) => a + r.frames, 0); check('oval: they keep clear of the horses', k < 0.01, `too close ${(100 * k).toFixed(2)}% of the time`); }
  // with only one or two others picked, there's still somebody to bump into
  for (const count of [1, 2]) {
    const rs = TOYS.flatMap((me, k) => Array.from({ length: 6 }, (_, i) => ride(id, me, STYLES['holding on, never steering'], 1000 * k + 77 * i + 5, { count })));
    check(`${id}: with ${count === 1 ? 'one other' : 'two others'}, just holding on, he still bumps into somebody again and again, and wins`, least(rs) >= 2 && rs.every((r) => r.done && r.won && r.away === 0 && r.jump === 0 && r.lens === 0 && r.walls === 3 && r.after.every((a) => a.mode === 'race' && a.d < -3)),
      `${least(rs)} at least, ${mean(rs).toFixed(1)} on average; first at ${Math.max(...rs.map((r) => r.first)).toFixed(1)} s at the latest; ${Math.max(...rs.map((r) => r.gap)).toFixed(1)} s the longest wait; seen jumping ${rs.reduce((a, r) => a + r.jump, 0)}, in front of the camera ${rs.reduce((a, r) => a + r.lens, 0)}`);
  }
  const f = straight.flatMap((r) => r.after);
  check(`${id}: at the finish they pull up behind him, on their wheels`, f.every((a) => a.mode === 'race' && a.d < -3 && a.d > -9.5 && a.v < 0.3), `${Math.max(...f.map((a) => a.d)).toFixed(1)} to ${Math.min(...f.map((a) => a.d)).toFixed(1)} m`);
}
{
  // the start: they roll up from behind him to their places, clear of him, and hold there till green
  for (const [id, { track, shape }] of Object.entries(LEVELS)) {
    let near = Infinity, back = 0;
    for (const me of TOYS) {
      const R = new Rivals(CFG, rng(3)), lane = (v) => laneLimit(shape, v.profile, CFG[id].weave), rider = Object.assign(new Rider(track, CFG, lane(me)), { halfLen: me.halfLen, halfWide: me.halfWide });
      R.lineUp(TOYS.filter((v) => v !== me).map((v) => ({ ...v, maxLane: lane(v) })), { track, shape, high: 4 }, CFG.rivals.rollIn);
      const from = R.list.map((r) => r.s);
      for (let t = 0; t < 4; t += DT) {
        R.step(DT, rider, { go: false });
        for (const r of R.list) if (Math.abs(r.s) < r.halfLen + me.halfLen) near = Math.min(near, Math.abs(r.lx) - r.halfWide - me.halfWide);
      }
      back = Math.min(back, ...from);
      const still = R.list.map((r) => r.s); R.step(DT, rider, { go: false });
      if (me === TOYS[0]) check(`${id}: they drive up from behind to the start line, and wait there for green`, back < -9 && R.list.every((r, i) => r.s === still[i] && r.s > 3 && r.s < 8 && r.v === 0), `to ${still.map((s) => s.toFixed(1)).join(', ')} m in front of him`);
    }
    check(`${id}: …without touching him on the way by`, near > 0.3, `${near.toFixed(2)} m to spare`);
  }
}

// ---- holding on, and sharing the steering --------------------------------------------------
{
  const was = globalThis.window, on = {}, keys = {};
  globalThis.window = { innerWidth: 400, addEventListener: (k, f) => { keys[k] = f; } };
  const c = new Controls({ addEventListener: (k, f) => { on[k] = f; } }, CFG);
  let pushes = 0; c.onPedal = () => pushes++;
  const finger = (id, x) => ({ pointerId: id, clientX: x, type: 'pointerup', target: { closest: () => null } }), key = (code, repeat = false) => ({ code, repeat });
  const settle = (sec = 1.5) => { for (let i = 0; i < sec * 60; i++) c.update(DT); return c.steer; };
  keys.keydown(key('ArrowUp'));
  for (let i = 0; i < 30; i++) keys.keydown(key('ArrowUp', true)); // (a held key repeats itself)
  check('holding the up arrow goes, and keeps going', c.throttle && settle(5) === 0 && c.throttle && pushes === 1);
  keys.keydown(key('ArrowLeft'));
  check('…while somebody else steers with left and right', c.throttle && settle() < -0.95);
  keys.keydown(key('ArrowRight')); keys.keyup(key('ArrowLeft'));
  check('…even rolling from one straight onto the other', c.throttle && settle() > 0.95);
  keys.keyup(key('ArrowRight'));
  check('…and lets go of the steering without stopping him', c.throttle && Math.abs(settle(4)) < 0.01);
  keys.keyup(key('ArrowUp'));
  check('letting go of the key coasts', !c.throttle);
  on.pointerdown(finger(1, 200));
  check('holding a finger down goes', c.throttle && Math.abs(settle()) < 0.01);
  on.pointerdown(finger(2, 20));
  check("a second finger steers for him, and isn't another push of the pedal", c.throttle && settle() < -0.95 && pushes === 2);
  on.pointermove(finger(1, 210));
  check('…whatever his own finger does meanwhile', settle() < -0.95);
  on.pointerup(finger(2, 20));
  check('…and when it lifts, his own steers again, still going', c.throttle && Math.abs(settle()) < 0.2);
  on.pointerdown(finger(3, 390)); on.pointerup(finger(1, 210));
  check('his finger can lift while the other stays: still going', c.throttle);
  keys.blur();
  check('going to another window lets go of everything', !c.throttle);
  globalThis.window = was;
}
console.log(failures ? `\n${failures} FAILED` : '\nall passed');
process.exit(failures ? 1 : 0);
