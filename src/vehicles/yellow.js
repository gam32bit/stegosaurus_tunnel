import * as THREE from 'three';
import { makeLamp } from './lamps.js';
import { bake } from './bake.js';
import { canvasTex, shapes } from './parts.js';
import { steamEngine } from './engine.js';

// The yellow train (references/…/yellow train/): a building-block engine. A
// yellow nose with a smiling face, and on it a funnel with a big red button
// in it; behind, a tall white block with four fat studs on top, standing on a
// lime-green block, on an orange chassis with four chunky yellow wheels and a
// coupling at each end.
//
// The white block has a cloud-shaped window in its BACK, where the toy's
// passenger looks out — so the chase camera sees the driver sitting inside.
// He gets in the way it's done with the real one: the white block lifts off,
// he hops onto the green one, and the white block comes down over him.
//
// Every tap pushes the red button in the funnel. (The real block is a third
// taller; at that height it would block the view of the tunnel.)
//
// Local forward is +z, +x is its left.
export const YELLOW_PROFILE = [[0.3, 0.6], [0.56, 0.58], [1.22, 0.38], [1.5, 0.35]];
export const YELLOW_HALF_LEN = 0.92;

const R = 0.28, W = 0.74;
const Z0 = -0.78, ZM = 0.0, Z1 = 0.78; // the back, where the tower meets the nose, the front
const FLOOR = 0.6, TOP = 1.22;         // the white block, from the green one up to its lid
const FUNNEL = new THREE.Vector3(0, 1.42, 0.42);

const faceArt = () => canvasTex(256, 150, (g) => {
  for (const x of [66, 190]) {
    // an eye: white, with a big black pupil looking off to one side
    g.save();
    g.beginPath(); g.ellipse(x, 58, 34, 36, 0, 0, Math.PI * 2); g.clip();
    g.fillStyle = '#ffffff'; g.fillRect(x - 40, 10, 80, 100);
    g.fillStyle = '#15161c'; g.beginPath(); g.ellipse(x + 11, 56, 29, 36, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#ffffff'; g.beginPath(); g.arc(x + 4, 40, 9, 0, Math.PI * 2); g.fill();
    g.restore();
    g.strokeStyle = '#3a2f12'; g.lineWidth = 4; g.beginPath(); g.ellipse(x, 58, 34, 36, 0, 0, Math.PI * 2); g.stroke();
  }
  g.strokeStyle = '#4a3414'; g.lineWidth = 11; g.lineCap = 'round';
  g.beginPath(); g.arc(128, 92, 19, 0.25 * Math.PI, 0.75 * Math.PI); g.stroke();
});

// the speaker: a patch of little holes
const speakerArt = () => canvasTex(96, 96, (g) => {
  g.fillStyle = '#8a6a10';
  for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) { g.beginPath(); g.arc(12 + i * 14.5, 12 + j * 14.5, 4, 0, Math.PI * 2); g.fill(); }
});

// the window: flat along the bottom, puffy like a cloud everywhere else
function cloud(cx, cy, rx, ry) {
  const p = new THREE.Path();
  const N = 72, a0 = -0.16 * Math.PI, a1 = 1.16 * Math.PI;
  for (let i = 0; i <= N; i++) {
    const a = a0 + ((a1 - a0) * i) / N, puff = 0.9 + 0.13 * Math.abs(Math.sin((a - a0) * 2.65));
    const x = cx + Math.cos(a) * rx * puff, y = cy + Math.sin(a) * ry * puff;
    if (i) p.lineTo(x, y); else p.moveTo(x, y);
  }
  p.closePath();
  return p;
}

export function makeYellow(cfg, scene) {
  const yc = cfg.yellow;
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);

  const yellow = new THREE.MeshPhongMaterial({ color: 0xf7cf12, emissive: 0x3a2a00, specular: 0x776633, shininess: 50 });
  const orange = new THREE.MeshPhongMaterial({ color: 0xf4811c, emissive: 0x331400, specular: 0x664422, shininess: 40 });
  const lime = new THREE.MeshPhongMaterial({ color: 0xaebf1c, emissive: 0x20260a, specular: 0x555522, shininess: 40 });
  const white = new THREE.MeshPhongMaterial({ color: 0xf1f0ee, emissive: 0x2a2a2e, specular: 0x444444, shininess: 40 });
  const red = new THREE.MeshPhongMaterial({ color: 0xe5231b, emissive: 0x3a0502, specular: 0x885544, shininess: 70 });
  const { box, cyl } = shapes(body);

  // ---- chassis and couplings ----
  box(W, 0.19, Z1 - Z0, orange, 0, 0.215, 0, 0.03);
  box(0.16, 0.05, 0.16, orange, 0, 0.17, Z1 + 0.05, 0.02);
  const claw = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.028, 8, 18, Math.PI * 1.45), orange);
  claw.rotation.set(Math.PI / 2, 0, Math.PI * 0.775); // open at the front
  claw.position.set(0, 0.17, Z1 + 0.17);
  body.add(claw);
  box(0.18, 0.05, 0.2, orange, 0, 0.17, Z0 - 0.07, 0.02);
  cyl(0.04, 0.04, 0.15, orange, 0, 0.21, Z0 - 0.15, 'y', 14);

  // ---- the nose: a box with a round top, a smiling face, a speaker ----
  box(W, 0.42, Z1 - ZM, yellow, 0, 0.51, (Z1 + ZM) / 2, 0.035);
  cyl(0.32, 0.32, Z1 - ZM + 0.03, yellow, 0, 0.66, (Z1 + ZM) / 2 + 0.015, 'z', 40);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.35), new THREE.MeshLambertMaterial({ map: faceArt(), transparent: true, emissive: 0x222222 }));
  face.position.set(0, 0.62, Z1 + 0.034);
  body.add(face);
  const speaker = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 0.15), new THREE.MeshBasicMaterial({ map: speakerArt(), transparent: true, depthWrite: false }));
  const tilt = 0.85; // lying on the curve of the nose's round top
  speaker.position.set(0.326 * Math.cos(tilt), 0.66 + 0.326 * Math.sin(tilt), 0.17);
  speaker.rotation.set(0, Math.PI / 2, tilt, 'ZYX');
  body.add(speaker);

  // ---- the funnel ----
  cyl(0.19, 0.2, 0.07, yellow, 0, 0.985, FUNNEL.z, 'y', 30);
  const bowl = [[0.165, 1.0], [0.165, 1.1], [0.2, 1.13], [0.275, 1.27], [0.292, 1.3], [0.292, 1.33], [0.268, 1.33], [0.245, 1.28], [0.19, 1.2], [0, 1.2]];
  const funnel = new THREE.Mesh(new THREE.LatheGeometry(bowl.map(([r, y]) => new THREE.Vector2(r, y)), 36), yellow);
  funnel.position.z = FUNNEL.z;
  body.add(funnel);

  // ---- the green block the driver stands on ----
  box(W, FLOOR - 0.3, ZM - Z0, lime, 0, (FLOOR + 0.3) / 2, (Z0 + ZM) / 2, 0.02);

  // ---- wheels: fat, dished, with a peg in the middle ----
  const wheels = [];
  const tire = [[0, -0.07], [0.2, -0.07], [0.265, -0.06], [R, -0.03], [R, 0.05], [0.262, 0.08], [0.225, 0.08], [0.195, 0.045], [0.12, 0.035], [0.105, 0.08], [0.06, 0.085], [0.05, 0.06], [0, 0.06]];
  const tireGeo = new THREE.LatheGeometry(tire.map(([r, y]) => new THREE.Vector2(r, y)), 36);
  for (const side of [-1, 1]) for (const z of [-0.45, 0.47]) {
    const w = new THREE.Group();
    w.position.set(side * 0.48, R, z);
    const t = new THREE.Mesh(tireGeo, yellow);
    t.rotation.z = -side * Math.PI / 2;
    w.add(t);
    for (let k = 0; k < 3; k++) { // ribs, so he can see it turn
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.05, 0.34), orange);
      rib.position.x = side * 0.036;
      rib.rotation.x = (k / 3) * Math.PI;
      w.add(rib);
    }
    group.add(w);
    wheels.push(w);
  }

  // ---- the parts that move on their own ----
  const button = new THREE.Group();
  button.position.set(0, 1.2, FUNNEL.z);
  const knob = [[0, 0.24], [0.1, 0.24], [0.14, 0.18], [0.145, 0.17], [0.145, -0.1], [0, -0.1]].reverse();
  button.add(new THREE.Mesh(new THREE.LatheGeometry(knob.map(([r, y]) => new THREE.Vector2(r, y)), 28), red));

  // the white block: four walls (the back one with the window), a lid, four studs.
  // Its origin is the back edge of the green block, so it can tip back as it lifts.
  const tower = new THREE.Group();
  const H = TOP - FLOOR, L = ZM - Z0, wall = 0.045;
  {
    const { box: b, cyl: c } = shapes(tower);
    const zMid = L / 2;
    for (const side of [-1, 1]) b(wall, H, L, white, side * (W / 2 - wall / 2), H / 2, zMid, 0.015);
    b(W, H, wall, white, 0, H / 2, L - wall / 2, 0.015);
    b(W - 0.09, H - 0.06, 0.02, lime, 0, H / 2, L - wall - 0.012, 0.005); // green inside, like the toy
    b(W, 0.05, L, white, 0, H - 0.025, zMid, 0.02);
    const back = new THREE.Shape();
    back.moveTo(-W / 2 + 0.005, 0.003); back.lineTo(W / 2 - 0.005, 0.003); back.lineTo(W / 2 - 0.005, H - 0.01); back.lineTo(-W / 2 + 0.005, H - 0.01); back.closePath();
    back.holes.push(cloud(0, 0.3, 0.29, 0.27));
    const bg = new THREE.ExtrudeGeometry(back, { depth: wall, bevelEnabled: false, curveSegments: 8 });
    tower.add(new THREE.Mesh(bg, white));
    for (const x of [-0.175, 0.175]) for (const z of [zMid - 0.185, zMid + 0.185]) {
      c(0.145, 0.15, 0.22, white, x, H + 0.11, z, 'y', 28);
      c(0.105, 0.145, 0.055, white, x, H + 0.247, z, 'y', 28);
    }
  }
  tower.position.set(0, FLOOR, Z0);

  bake(body); // (before the moving parts join it: each of those is welded on its own)
  wheels.forEach(bake);
  bake(button); bake(tower);
  body.add(button, tower);

  const near = makeLamp(0, 0.35, 2.7); // (well ahead: any closer washes out his face)
  near.color.setHex(0xffd84a);
  const far = makeLamp(0, 0.75, Z1 + yc.lampAhead);
  far.color.setHex(0xffc020);
  body.add(near.anchor, far.anchor);
  const seat = new THREE.Object3D();
  seat.position.set(0, 0.95, -0.4);
  body.add(seat);
  group.traverse((o) => { if (o.isMesh || o.isSprite) o.renderOrder = 4; });

  const engine = steamEngine({ cfg, scene, group, body, wheels, radius: R, stack: FUNNEL });
  const run = engine.update, hop = engine.kick, wow = engine.react, calm = engine.reset;
  let push = 0, pushV = 0, open = 0, wantOpen = 0;
  const press = (v) => { pushV -= v; };
  return Object.assign(engine, {
    name: 'yellow',
    kind: 'train',
    song: 'yellow',
    group, seat,
    profile: YELLOW_PROFILE,
    halfLen: YELLOW_HALF_LEN,
    cam: { height: yc.camHeight, lookUp: yc.camLookUp },
    lamps: [near, far],
    kick() { hop(); press(2.2); },
    react() { wow(); press(3); },
    // the white block lifts off to let the driver in or out (0 = down, 1 = up)
    open(k, now = false) { wantOpen = k; if (now) open = k; },
    get opened() { return open; },
    reset() { calm(); wantOpen = open = 0; push = pushV = 0; },
    update(dt, speed, steer, boostK = 0) {
      run(dt, speed, steer);
      pushV += (-push * 260 - pushV * 16) * dt;
      push = THREE.MathUtils.clamp(push + pushV * dt, -0.12, 0.03);
      button.position.y = 1.2 + push;
      open += THREE.MathUtils.clamp(wantOpen - open, -dt * 5, dt * 4);
      const e = open * open * (3 - 2 * open);
      tower.position.y = FLOOR + 0.95 * e;
      tower.rotation.x = -0.3 * e;
      const I = yc.lampIntensity * (1 + 0.35 * boostK + 0.8 * engine.flare);
      near.intensity = I * 0.22; near.distance = yc.lampRange * 0.6;
      far.intensity = I; far.distance = yc.lampRange;
    },
  });
}
