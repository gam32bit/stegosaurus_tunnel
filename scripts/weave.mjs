// Weaving as hard as he can, on any level: shared by the three smoke tests. Drives the
// real rider with the real chase camera behind it, flinging it from one side of the
// road to the other, and says how it went:
//   edge    how near the vehicle ever comes to the side of a phone held upright (1 = it
//           touches the edge of the screen), and where
//   turn    how far round its nose ever swings from the way the road goes (degrees)
//   swing   how far round the view ever swings from where it would be looking if he kept to the
//           middle, wherever the road is straight (degrees): it should only slide along with him
//   shove   the hardest he's ever pushed sideways (m/s²): a slide that starts or stops dead is
//           hundreds, and looks like a jerk
//   gate    the least room it ever has to a gate's tiles (m), and which vehicle
//   wide    how far off the middle it really got (as a share of its maxLane)
import * as THREE from 'three';
import { TunnelCam } from '../src/camera.js';
import { Rider } from '../src/rider.js';
import { Controls } from '../src/controls.js';
import { gateTiles } from '../src/checkpoints.js';

export function weave({ track, items, shape, cam, cfg, vehicles }) {
  const DT = 1 / 60, out = { edge: 0, edgeAt: '', turn: 0, swing: 0, shove: 0, gate: Infinity, gateBy: '', wide: Infinity }, p = new THREE.Vector3(), box = new THREE.Object3D();
  box.rotation.order = 'YXZ';
  const pads = items.filter((i) => i.kind === 'pad').map((i) => i.s);
  for (const v of vehicles) {
    let wide = 0;
    // (every: seconds between one side and the other; tap: he crawls, a tap now and then)
    for (const [every, tap] of [[0.5, 0], [1.1, 0], [2.3, 0], [0.8, 2.2]]) {
      const lens = new THREE.PerspectiveCamera(cfg.cam.fovPortrait, 412 / 860, 0.08, 1200), chase = new TunnelCam(lens, track, cfg), rider = new Rider(track, cfg, v.maxLane);
      chase.use(track, cam); chase.fit({ height: v.camH, lookUp: v.camLook }); chase.resize(412, 860); chase.reset();
      chase.update(1, rider);
      const calm = new THREE.PerspectiveCamera(), middle = new TunnelCam(calm, track, cfg); // (the same camera, behind somebody who keeps to the middle)
      middle.use(track, cam); middle.fit({ height: v.camH, lookUp: v.camLook }); middle.resize(412, 860); middle.reset(); middle.update(1, rider);
      let left = [...pads], t = 0, next = 0;
      while (!rider.finished && t < 400) {
        t += DT;
        rider.throttle = !tap;
        if (tap && t > next) { rider.pedal(); next = t + tap; }
        rider.steer = Math.floor(t / every) % 2 ? 1 : -1;
        const was = rider.laneVel;
        rider.update(DT);
        out.shove = Math.max(out.shove, Math.abs(rider.laneVel - was) / DT);
        if (!tap && rider.s > left[0]) { rider.startBoost(); left.shift(); }
        if (rider.finished) break;
        chase.update(DT, rider);
        middle.update(DT, { s: rider.s, lane: 0, pos: rider.pos, boostK: rider.boostK, finished: false });
        let straight = true;
        for (let d = -10; d <= 10; d += 2) if (Math.abs(track.curvature(rider.s + d)) > 0.0005) straight = false;
        if (straight) { const a = lens.getWorldDirection(new THREE.Vector3()), b = calm.getWorldDirection(p); out.swing = Math.max(out.swing, THREE.MathUtils.radToDeg(Math.abs(Math.atan2(a.x * b.z - a.z * b.x, a.x * b.x + a.z * b.z)))); out.straights = (out.straights ?? 0) + 1; }
        wide = Math.max(wide, Math.abs(rider.lane));
        out.turn = Math.max(out.turn, Math.abs(THREE.MathUtils.radToDeg(rider.yaw - track.heading(rider.s))));
        box.position.copy(rider.pos); box.rotation.set(-rider.pitch, rider.yaw, 0); box.updateMatrixWorld(true);
        lens.updateMatrixWorld(true);
        for (const [h, hw] of v.profile) for (const x of [hw, -hw]) for (const z of [v.halfLen, -v.halfLen]) {
          p.set(x, h, z).applyMatrix4(box.matrixWorld).project(lens);
          if (Math.abs(p.x) > out.edge) { out.edge = Math.abs(p.x); out.edgeAt = `${v.name} at ${rider.s.toFixed(0)} m${rider.boostK > 0.5 ? ', boosting' : ''}`; }
        }
      }
    }
    out.wide = Math.min(out.wide, wide / v.maxLane);
    // a gate's tiles are squares standing across the road: how close does its outline come, as far over as it goes?
    for (const g of shape.gateTiles?.() ?? gateTiles(shape)) for (const [h, hw] of v.profile) for (const side of [1, -1]) for (let k = 0; k <= 1; k += 0.1) {
      const dx = side * (v.maxLane + hw) * k - (g.x ?? 0), dy = h - g.y, a = g.roll ?? 0, half = (g.size ?? 1) / 2;
      const u = Math.abs(dx * Math.cos(a) + dy * Math.sin(a)) - half, w = Math.abs(-dx * Math.sin(a) + dy * Math.cos(a)) - half;
      const d = u > 0 && w > 0 ? Math.hypot(u, w) : Math.max(u, w);
      if (d < out.gate) { out.gate = d; out.gateBy = v.name; }
    }
  }
  return out;
}

// Does he get there with ordinary taps? The real controls, on a phone held upright: a
// finger half way between the middle of the screen and its side, down for a tenth of a
// second, a bit more than twice a second; first on one side, then on the other. Returns how
// long the slower of the two took (s): from the middle to one edge of the road, or from
// there right across to the other. (Steering straight at the edge, as weave() does, says
// nothing about whether fingers can.)
export function tapAcross({ track, cfg, v, hold = false }) {
  const was = globalThis.window, on = {}, DT = 1 / 60;
  globalThis.window = { innerWidth: 412, addEventListener() {} };
  const controls = new Controls({ addEventListener: (k, f) => { on[k] = f; } }, cfg), rider = new Rider(track, cfg, v.maxLane);
  controls.onPedal = () => rider.pedal();
  rider.reset(20); rider.speed = cfg.cruise * 0.7; // (under way)
  let slow = 0;
  for (const side of [1, -1]) {
    const e = { pointerId: 1, clientX: 206 + side * 103, type: 'pointerup', target: { closest: () => null } };
    let t = 0, down = false;
    while (side * rider.lane < 0.95 * v.maxLane && t < 9) {
      const want = hold || t % 0.45 < 0.1;
      if (want !== down) on[want ? 'pointerdown' : 'pointerup'](e);
      down = want; t += DT;
      controls.update(DT); rider.throttle = controls.throttle; rider.steer = controls.steer; rider.update(DT);
    }
    if (down) on.pointerup(e);
    slow = Math.max(slow, t);
  }
  globalThis.window = was;
  return slow;
}

// the same few promises for every level
export function checkWeave(check, level) {
  const w = weave(level);
  check('however hard he weaves, the whole vehicle stays on a phone held upright', w.edge < 0.97, `reaching ${(100 * w.edge).toFixed(0)}% of the way to the edge: ${w.edgeAt}`);
  check('…it really gets right across', w.wide > 0.9, `${(100 * w.wide).toFixed(0)}% of its room`);
  check('…always facing straight down the road, and the view never swings round either', w.turn < 0.5 && w.straights > 100 && w.swing < 0.5, `nose at most ${w.turn.toFixed(1)}° round, view ${w.swing.toFixed(1)}° (${w.straights} looks)`);
  check('…and slides smoothly: never starts, stops or turns back with a jerk', w.shove < 45, `pushed sideways at most ${w.shove.toFixed(0)} m/s²`);
  check('…and never touches a gate', w.gate > 0.02, `${w.gate.toFixed(2)} m to spare (${w.gateBy})`);
  // from the widest bit of him to the edge of the road, or in a tunnel to the wall
  const gap = Math.max(...level.vehicles.map((v) => Math.min(...v.profile.map(([h, hw]) => level.shape.halfWidthAt(h) - hw - v.maxLane))));
  check('…he can go right to the edge of the road, whatever he drives', gap < 0.45, `within ${gap.toFixed(2)} m of it`);
  const taps = Math.max(...level.vehicles.map((v) => tapAcross({ ...level, v }))), held = Math.max(...level.vehicles.map((v) => tapAcross({ ...level, v, hold: true })));
  check('…with ordinary taps, half way out from the middle of the screen', taps < 4 && held < 4, `${taps.toFixed(1)} s right across, ${held.toFixed(1)} s holding`);
}
