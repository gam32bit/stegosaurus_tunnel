import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { makeLamp } from './lamps.js';
import { bake } from './bake.js';
import { hatch } from './parts.js';

// The blue car (references/blue-car/): a see-through deep-blue body sitting
// LOW over chunky clear wheels — the way it looked before it broke — with a
// mint "U" stripe on the hood and a swoosh down each side, black windows and
// grille, white headlights, silver bumpers and pink taillights. Inside its
// clear chassis, red and blue lights flash back and forth like a police car,
// and (as in the tunnel videos) the flashes splash across the tile walls.
//
// Local forward is +z, +x is the car's left. The chase camera mostly sees
// the back: rear bumper, pink taillights, rear window.
//
// Phase 2 touch-ups from the photos: the side swoosh now runs low along the
// door and sweeps up in front of the rear wheel; the pink taillights and the
// silver rear bumper wrap round the back corners; the clear wheels have a
// five-spoke star in the hub.
//
// Every vehicle offers the same handles: name, kind ('car' or 'train': which
// engine sounds), song (which tune plays in a race, if any), group, seat (where
// the middle of the driver's head goes), profile, halfLen, cam, lamps, kick()
// (a hop on each tap), react() (its pick-screen show-off), thump() (the driver
// landing in it), reset() and update(dt, speed, steer, boostK).

// Its outline for the tunnel-fit check: [height, half-width] pairs.
// (the last one is the driver's head, out of the sunroof)
export const CAR_PROFILE = [[0.24, 0.55], [0.58, 0.55], [0.92, 0.42], [1.34, 0.2]];
export const CAR_HALF_LEN = 0.9;

const BLUE = 0x1d4fd6, MINT = 0x58d6a2, SILVER = 0xc9ccd2, PINK = 0xff7fb2;

export function makeCar(cfg) {
  const group = new THREE.Group();
  const body = new THREE.Group(); // everything that bounces and leans
  group.add(body);

  const blue = new THREE.MeshPhongMaterial({
    color: BLUE, emissive: 0x0b1f66, specular: 0xaac4ff, shininess: 90,
    transparent: true, opacity: 0.8,
  });
  const glass = new THREE.MeshPhongMaterial({ color: 0x0a0d16, specular: 0x5566aa, shininess: 120 });
  const mint = new THREE.MeshLambertMaterial({ color: MINT, emissive: 0x1f5a40 });
  const silver = new THREE.MeshPhongMaterial({ color: SILVER, specular: 0xffffff, shininess: 80 });
  const white = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x9aa0aa });
  const pink = new THREE.MeshLambertMaterial({ color: PINK, emissive: 0xc0306a });
  const black = new THREE.MeshLambertMaterial({ color: 0x0c0c10 });
  const clear = new THREE.MeshPhongMaterial({
    color: 0xd8ecff, emissive: 0x223344, specular: 0xffffff, shininess: 100, transparent: true, opacity: 0.5,
  });
  const clearHub = new THREE.MeshPhongMaterial({
    color: 0xa8d8ff, emissive: 0x1a3a5a, shininess: 100, transparent: true, opacity: 0.75,
  });

  const box = (w, h, d, mat, x, y, z, r = 0.04) => {
    const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2, h / 2, d / 2)), mat);
    m.position.set(x, y, z);
    body.add(m);
    return m;
  };

  // clear chassis tub, and the body sitting right down on it
  box(0.92, 0.16, 1.62, clear, 0, 0.2, 0, 0.05);
  box(1.06, 0.36, 1.74, blue, 0, 0.42, 0, 0.14);
  // fender flares over each wheel
  for (const x of [-0.5, 0.5])
    for (const z of [-0.54, 0.54]) {
      const f = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.2, 18, 1, false, 0, Math.PI), blue);
      f.rotation.set(0, 0, Math.PI / 2); // axis across the car, open half facing down
      f.position.set(x, 0.3, z);
      body.add(f);
    }
  // cabin: a fastback, like the toy — raked windshield, short roof, and a
  // long sloping rear window down to a stubby tail. Drawn as a side outline
  // (forward, up) and pushed out sideways, with rounded edges.
  const CABIN = [[0.3, 0.58], [0.1, 0.88], [-0.22, 0.88], [-0.66, 0.6]];
  const outline = new THREE.Shape(CABIN.map(([z, y]) => new THREE.Vector2(z, y)));
  const cabGeo = new THREE.ExtrudeGeometry(outline, { depth: 0.74, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 3 });
  cabGeo.translate(0, 0, -0.37);
  const cab = new THREE.Mesh(cabGeo, blue);
  cab.rotation.y = -Math.PI / 2; // outline's "forward" becomes the car's forward
  body.add(cab);
  // windshield and rear window: dark panels lying on the slopes
  const pane = ([z0, y0], [z1, y1], w, frac) => {
    const L = Math.hypot(z1 - z0, y1 - y0);
    let nz = (y1 - y0) / L, ny = -(z1 - z0) / L; // a normal to the slope…
    if (ny < 0) { nz = -nz; ny = -ny; } // …pointing outward (upward)
    const m = box(w, 0.02, L * frac, glass, 0, (y0 + y1) / 2 + ny * 0.046, (z0 + z1) / 2 + nz * 0.046, 0.01);
    m.rotation.x = Math.atan2(-(y1 - y0), z1 - z0);
    return m;
  };
  pane(CABIN[0], CABIN[1], 0.64, 0.78);
  pane(CABIN[2], CABIN[3], 0.62, 0.8);
  // side windows, split by a pillar
  const sideGlass = new THREE.MeshPhongMaterial({ color: 0x0a0d16, specular: 0x5566aa, shininess: 120, side: THREE.DoubleSide });
  const winShape = new THREE.Shape([[0.235, 0.63], [0.085, 0.84], [-0.2, 0.84], [-0.55, 0.63]].map(([z, y]) => new THREE.Vector2(z, y)));
  for (const side of [-1, 1]) {
    const w = new THREE.Mesh(new THREE.ShapeGeometry(winShape), sideGlass);
    w.rotation.y = -Math.PI / 2;
    w.position.x = side * 0.416;
    body.add(w);
    box(0.02, 0.24, 0.06, blue, side * 0.418, 0.73, -0.1, 0.01);
  }

  hatch(body, silver, 0, 0.92, -0.06, 0.17); // the sunroof his driver pokes out of

  // mint U on the hood (opening toward the windshield) and a side swoosh
  for (const x of [-0.24, 0.24]) box(0.08, 0.02, 0.4, mint, x, 0.605, 0.6, 0.01);
  box(0.56, 0.02, 0.08, mint, 0, 0.605, 0.8, 0.01);
  // the swoosh: along the door at mid-height, then curving up in front of
  // the rear wheel. The body's top edge is rounded (radius 0.14 from 0.46 up),
  // so each piece is tucked in to sit on the surface.
  const sideAt = (y) => 0.53 - (y > 0.46 ? 0.14 - Math.sqrt(Math.max(0, 0.0196 - (y - 0.46) ** 2)) : 0) + 0.008;
  const SWOOSH = [[0.21, 0.42], [0.0, 0.42], [-0.08, 0.43], [-0.15, 0.46], [-0.2, 0.5], [-0.225, 0.54], [-0.235, 0.56]];
  for (const side of [-1, 1])
    for (let i = 0; i < SWOOSH.length - 1; i++) {
      const [z0, y0] = SWOOSH[i], [z1, y1] = SWOOSH[i + 1];
      const len = Math.hypot(z1 - z0, y1 - y0);
      const ym = (y0 + y1) / 2;
      const sw = box(0.02, 0.1, len + 0.05, mint, side * sideAt(ym + 0.03), ym, (z0 + z1) / 2, 0.01);
      sw.rotation.x = Math.atan2(y1 - y0, z0 - z1);
    }

  // front: grille, headlights, bumper. Rear: bumper, taillights.
  box(0.5, 0.08, 0.04, black, 0, 0.5, 0.875, 0.02);
  for (const x of [-0.36, 0.36]) box(0.17, 0.07, 0.04, white, x, 0.52, 0.865, 0.03);
  box(0.94, 0.1, 0.08, silver, 0, 0.29, 0.88, 0.04);
  box(0.94, 0.14, 0.09, silver, 0, 0.32, -0.88, 0.05);
  for (const x of [-0.49, 0.49]) box(0.07, 0.14, 0.2, silver, x, 0.32, -0.8, 0.03); // bumper wraps the corners
  for (const x of [-0.37, 0.37]) box(0.22, 0.08, 0.04, pink, x, 0.53, -0.875, 0.03);
  for (const x of [-0.53, 0.53]) box(0.03, 0.08, 0.17, pink, x, 0.52, -0.79, 0.015); // …and the taillights wrap round the sides

  // wheels: chunky clear plastic with a blue-tinted hub
  const wheels = [];
  const tire = new THREE.CylinderGeometry(0.25, 0.25, 0.2, 24);
  const hub = new THREE.CylinderGeometry(0.13, 0.13, 0.22, 16);
  const spoke = new THREE.BoxGeometry(0.215, 0.035, 0.16);
  for (const x of [-0.47, 0.47])
    for (const z of [-0.54, 0.54]) {
      const w = new THREE.Group();
      w.position.set(x, 0.25, z);
      const t = new THREE.Mesh(tire, clear); t.rotation.z = Math.PI / 2;
      const h = new THREE.Mesh(hub, clearHub); h.rotation.z = Math.PI / 2;
      w.add(t, h);
      for (let k = 0; k < 5; k++) { // a five-point star in the clear hub
        const arm = new THREE.Group();
        arm.rotation.x = (k / 5) * Math.PI * 2;
        const sp = new THREE.Mesh(spoke, clearHub);
        sp.position.z = 0.1;
        arm.add(sp);
        w.add(arm);
      }
      group.add(w); // wheels don't bounce with the body
      wheels.push(w);
    }

  // the siren: little glowing LEDs inside the clear chassis, and ONE lamp
  // (see lamps.js) that jumps between them, red then blue, to light the walls
  const ledGeo = new THREE.SphereGeometry(0.07, 12, 8);
  const mk = (color, x, z) => {
    const led = new THREE.Mesh(ledGeo, new THREE.MeshBasicMaterial({ color, transparent: true }));
    led.position.set(x, 0.32, z);
    body.add(led);
    return { led, color: new THREE.Color(color) };
  };
  const red = mk(0xff2a2a, 0.22, 0.25);
  const bluL = mk(0x2a5cff, -0.22, -0.25);
  const siren = makeLamp(0, 0.32, 0);
  siren.distance = cfg.car.sirenRange;
  body.add(siren.anchor);

  body.traverse((o) => { if (o.isMesh) o.renderOrder = 4; });
  group.traverse((o) => { if (o.isMesh) o.renderOrder = 4; });
  bake(body); // weld the solid trim (stripes, bumpers, lights, glass) into a few draws

  const seat = new THREE.Object3D();
  seat.position.set(0, 1.08, -0.06);
  body.add(seat);

  let bounce = 0, bounceV = 0, phase = 0, lean = 0, showOff = 0;

  return {
    name: 'car',
    kind: 'car',
    song: null,
    group, seat,
    profile: CAR_PROFILE,
    halfLen: CAR_HALF_LEN,
    cam: { height: cfg.cam.height, lookUp: cfg.cam.lookUp },
    lamps: [siren],
    // every tap: a little hop
    kick() { bounceV += 1.6; },
    // picked: a big hop and the siren going wild for a moment
    react() { bounceV += 3.2; showOff = 1.6; },
    thump() { bounceV -= 1.6; },
    reset() {},
    update(dt, speed, steer, boostK = 0) {
      showOff = Math.max(0, showOff - dt);
      const wild = showOff > 0 ? 1 : 0;
      for (const w of wheels) w.rotation.x += (speed * dt) / 0.25;
      // springy hop
      bounceV += (-bounce * 140 - bounceV * 9) * dt;
      bounce += bounceV * dt;
      body.position.y = Math.max(-0.03, bounce * 0.06);
      body.rotation.x = -bounce * 0.05;
      lean += (steer * cfg.steerLean - lean) * Math.min(1, dt * 6);
      body.rotation.z = -lean;
      // siren: red, red, blue, blue — twice as fast while boosting, faster
      // still while showing off on the pick screen
      phase += dt * cfg.car.sirenRate * (1 + boostK + 1.5 * wild);
      const step = Math.floor(phase * 2) % 4;
      const blink = (phase * 2) % 1 < 0.7;
      const r = step < 2 && blink, bl = step >= 2 && blink;
      const on = r ? red : bl ? bluL : null;
      siren.intensity = on ? cfg.car.sirenIntensity * (1 + 0.4 * boostK + 0.5 * wild) : 0;
      if (on) { siren.anchor.position.copy(on.led.position); siren.color.copy(on.color); }
      red.led.material.opacity = r ? 1 : 0.15;
      bluL.led.material.opacity = bl ? 1 : 0.15;
    },
  };
}
