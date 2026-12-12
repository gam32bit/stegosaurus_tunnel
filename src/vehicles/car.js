import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// The blue car (references/blue-car/): a see-through deep-blue body sitting
// LOW over chunky clear wheels — the way it looked before it broke — with a
// mint "U" stripe on the hood and a swoosh down each side, black windows and
// grille, white headlights, silver bumpers and pink taillights. Inside its
// clear chassis, red and blue lights flash back and forth like a police car,
// and (as in the tunnel videos) the flashes splash across the tile walls.
//
// Local forward is +z, +x is the car's left. The chase camera mostly sees
// the back: rear bumper, pink taillights, rear window.

// Its outline for the tunnel-fit check: [height, half-width] pairs.
export const CAR_PROFILE = [[0.24, 0.55], [0.58, 0.55], [0.9, 0.42]];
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
  // cabin with black windows
  box(0.82, 0.32, 0.86, blue, 0, 0.74, -0.12, 0.12);
  const rear = box(0.68, 0.22, 0.04, glass, 0, 0.75, -0.56, 0.02);
  rear.rotation.x = 0.45;
  const front = box(0.7, 0.22, 0.04, glass, 0, 0.75, 0.32, 0.02);
  front.rotation.x = -0.55;
  for (const x of [-0.415, 0.415]) box(0.03, 0.18, 0.56, glass, x, 0.77, -0.12, 0.015);

  // mint U on the hood (opening toward the windshield) and a side swoosh
  for (const x of [-0.24, 0.24]) box(0.08, 0.02, 0.4, mint, x, 0.605, 0.6, 0.01);
  box(0.56, 0.02, 0.08, mint, 0, 0.605, 0.8, 0.01);
  for (const x of [-0.535, 0.535]) {
    const sw = box(0.02, 0.07, 0.95, mint, x, 0.5, -0.08, 0.01);
    sw.rotation.x = 0.12;
  }

  // front: grille, headlights, bumper. Rear: bumper, taillights.
  box(0.5, 0.08, 0.04, black, 0, 0.5, 0.875, 0.02);
  for (const x of [-0.36, 0.36]) box(0.17, 0.07, 0.04, white, x, 0.52, 0.865, 0.03);
  box(0.94, 0.1, 0.08, silver, 0, 0.29, 0.88, 0.04);
  box(0.94, 0.14, 0.09, silver, 0, 0.32, -0.88, 0.05);
  for (const x of [-0.37, 0.37]) box(0.2, 0.07, 0.04, pink, x, 0.56, -0.875, 0.03);

  // wheels: chunky clear plastic with a blue-tinted hub
  const wheels = [];
  const tire = new THREE.CylinderGeometry(0.25, 0.25, 0.2, 24);
  const hub = new THREE.CylinderGeometry(0.13, 0.13, 0.22, 16);
  const spoke = new THREE.BoxGeometry(0.21, 0.04, 0.4);
  for (const x of [-0.47, 0.47])
    for (const z of [-0.54, 0.54]) {
      const w = new THREE.Group();
      w.position.set(x, 0.25, z);
      const t = new THREE.Mesh(tire, clear); t.rotation.z = Math.PI / 2;
      const h = new THREE.Mesh(hub, clearHub); h.rotation.z = Math.PI / 2;
      const sp = new THREE.Mesh(spoke, clearHub);
      w.add(t, h, sp);
      group.add(w); // wheels don't bounce with the body
      wheels.push(w);
    }

  // the siren: two lights inside the clear chassis, plus little glowing LEDs
  const ledGeo = new THREE.SphereGeometry(0.07, 12, 8);
  const mk = (color, x, z) => {
    const light = new THREE.PointLight(color, 0, cfg.car.sirenRange, 2);
    light.position.set(x, 0.32, z);
    const led = new THREE.Mesh(ledGeo, new THREE.MeshBasicMaterial({ color, transparent: true }));
    led.position.copy(light.position);
    body.add(light, led);
    return { light, led };
  };
  const red = mk(0xff2a2a, 0.22, 0.25);
  const bluL = mk(0x2a5cff, -0.22, -0.25);

  body.traverse((o) => { if (o.isMesh) o.renderOrder = 4; });
  group.traverse((o) => { if (o.isMesh) o.renderOrder = 4; });

  let bounce = 0, bounceV = 0, phase = 0, lean = 0;

  return {
    group,
    profile: CAR_PROFILE,
    halfLen: CAR_HALF_LEN,
    // every tap: a little hop
    kick() { bounceV += 1.6; },
    update(dt, speed, steer, boostK = 0) {
      for (const w of wheels) w.rotation.x += (speed * dt) / 0.25;
      // springy hop
      bounceV += (-bounce * 140 - bounceV * 9) * dt;
      bounce += bounceV * dt;
      body.position.y = Math.max(-0.03, bounce * 0.06);
      body.rotation.x = -bounce * 0.05;
      lean += (steer * 0.12 - lean) * Math.min(1, dt * 6);
      body.rotation.z = -lean;
      // siren: red, red, blue, blue — twice as fast while boosting
      phase += dt * cfg.car.sirenRate * (1 + boostK);
      const step = Math.floor(phase * 2) % 4;
      const blink = (phase * 2) % 1 < 0.7;
      const r = step < 2 && blink, bl = step >= 2 && blink;
      const I = cfg.car.sirenIntensity * (1 + 0.4 * boostK);
      red.light.intensity = r ? I : 0;
      bluL.light.intensity = bl ? I : 0;
      red.led.material.opacity = r ? 1 : 0.15;
      bluL.led.material.opacity = bl ? 1 : 0.15;
    },
  };
}
