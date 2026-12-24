import * as THREE from 'three';
import { Steam } from './parts.js';

// What every train does the same way, whatever it looks like: the wheels roll,
// the body hops on each tap and leans into the turns, and the stack puffs
// steam on a steady beat that quickens with speed. Each train adds its own
// tricks on top (the red one's rods, the yellow one's button, the blue one's
// bouncing roof).
//
//   group   the whole train          body    everything that hops and leans
//   wheels  what rolls (radius R)    stack   where the steam comes out (in body)
export function steamEngine({ cfg, scene, group, body, wheels, radius, stack }) {
  const tc = cfg.train;
  const steam = new Steam(scene, cfg);
  const at = new THREE.Vector3(), carry = new THREE.Vector3(), last = new THREE.Vector3();
  let bounce = 0, bounceV = 0, lean = 0, acc = 0, chuffs = 0, beat = 0, havePos = false;
  const e = {
    onBeat: null,  // set by the game: called on every steady puff (true on the strong one of each pair)
    onPuff: null,  // the same moment, for the train's own moving parts
    roll: 0, showOff: 0, flare: 0,
    kick() { bounceV += 1.3; chuffs++; },                                      // every tap: a hop and a big puff
    react() { bounceV += 2.6; e.showOff = 1.4; e.flare = 1; chuffs += 3; },    // picked: a big hop, a cloud of steam
    thump() { bounceV -= 1.6; },                                               // the driver landing in it: it dips
    reset() { havePos = false; steam.clear(); },                               // after being teleported
    update(dt, speed, steer) {
      e.showOff = Math.max(0, e.showOff - dt);
      e.flare = Math.max(0, e.flare - dt * 0.8);
      e.roll += (speed * dt) / radius;
      for (const w of wheels) w.rotation.x = e.roll;
      bounceV += (-bounce * 140 - bounceV * 9) * dt;
      bounce += bounceV * dt;
      body.position.y = Math.max(-0.03, bounce * 0.05);
      body.rotation.x = -bounce * 0.04;
      lean += (steer * cfg.steerLean - lean) * Math.min(1, dt * 6);
      body.rotation.z = -lean;

      // steam: a steady chuff-chuff that quickens with speed, plus a puff per tap
      group.updateMatrixWorld(true);
      at.copy(stack).applyMatrix4(body.matrixWorld);
      if (havePos && dt > 0) carry.subVectors(at, last).divideScalar(dt); else carry.set(0, 0, 0);
      last.copy(at);
      havePos = true;
      const rate = e.showOff > 0 ? 7 : THREE.MathUtils.lerp(tc.puffRate, tc.puffRateFast, Math.min(1, speed / cfg.cruise));
      acc += dt * rate;
      while (acc >= 1) {
        acc -= 1;
        steam.puff(at, carry);
        const strong = beat++ % 2 === 0;
        if (e.onPuff) e.onPuff(strong);
        if (e.onBeat) e.onBeat(strong);
      }
      while (chuffs > 0) { chuffs--; steam.puff(at, carry, true); }
      steam.update(dt);
    },
  };
  return e;
}
