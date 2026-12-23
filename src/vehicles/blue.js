import * as THREE from 'three';
import { makeLamp } from './lamps.js';
import { bake } from './bake.js';
import { canvasTex, roundRect, shapes, hatch } from './parts.js';
import { steamEngine } from './engine.js';

// The blue train (references/…/blue_train/): the "Happy Journey" push-along. A
// soft periwinkle body with a rounded top, sitting in a cream skirt with a
// big round cowcatcher; a red panda's face on the nose; a fat cream chimney;
// orange wheels; a cream railing and an orange tow tab at the back.
//
// Its best trick: the cream roof is a big button. Push it down and it pops
// back up. Here every tap pushes it, and it keeps pumping up and down as the
// train rolls along — with the driver sitting in it, going up and down too.
//
// Local forward is +z, +x is its left.
// (the outline, with the roof all the way up: skirt, body, roof, driver)
export const BLUE_PROFILE = [[0.3, 0.52], [0.95, 0.4], [1.42, 0.46], [1.88, 0.2]];
export const BLUE_HALF_LEN = 0.95;

const R = 0.21, WHEEL_Z = [-0.5, 0.42];
const STACK = new THREE.Vector3(0, 1.36, 0.36);
const ROOF_Z = -0.3;

// the red panda: cream round the edge, an orange mask, black eyes, white
// eyebrow dots, a little nose and an open mouth
const pandaArt = () => canvasTex(512, 512, (g) => {
  g.fillStyle = '#efe6cd'; g.fillRect(0, 0, 512, 512);
  g.translate(256, 262); g.scale(1.42, 1.5); g.translate(-256, -282);
  g.fillStyle = '#d9571b';
  g.beginPath(); g.ellipse(256, 232, 152, 112, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#efe6cd'; // the cream muzzle dips up into the mask
  g.beginPath(); g.ellipse(256, 344, 116, 78, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#17130f';
  for (const x of [166, 346]) { g.beginPath(); g.arc(x, 270, 26, 0, Math.PI * 2); g.fill(); }
  g.fillStyle = '#ffffff';
  for (const x of [158, 338]) { g.beginPath(); g.arc(x, 261, 8, 0, Math.PI * 2); g.fill(); }
  g.fillStyle = '#f7ecd6';
  for (const [x, r] of [[196, -0.3], [316, 0.3]]) { g.beginPath(); g.ellipse(x, 212, 11, 18, r, 0, Math.PI * 2); g.fill(); }
  g.fillStyle = '#17130f';
  g.beginPath(); g.ellipse(256, 288, 21, 14, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#e8705f'; g.beginPath(); g.ellipse(256, 326, 17, 18, 0, 0, Math.PI); g.fill();
  g.strokeStyle = '#17130f'; g.lineWidth = 7; g.lineCap = 'round';
  g.beginPath(); g.arc(234, 312, 22, 0.1 * Math.PI, 0.85 * Math.PI); g.stroke();
  g.beginPath(); g.arc(278, 312, 22, 0.15 * Math.PI, 0.9 * Math.PI); g.stroke();
});

const plaqueArt = () => canvasTex(320, 220, (g, w, h) => {
  g.fillStyle = '#efe6cd'; roundRect(g, 0, 0, w, h, 34); g.fill();
  g.strokeStyle = '#d9cfb2'; g.lineWidth = 8; roundRect(g, 5, 5, w - 10, h - 10, 30); g.stroke();
  g.fillStyle = '#6a3517'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = '900 78px "Arial Rounded MT Bold", "Nunito", system-ui, sans-serif';
  g.save(); g.translate(w / 2, 88); g.scale(0.92, 1); g.fillText('HAPPY', 0, 0); g.restore();
  g.font = '900 42px "Arial Rounded MT Bold", "Nunito", system-ui, sans-serif';
  g.fillText('JOURNEY', w / 2, 158);
});

// the slots in the cowcatcher, drawn round its curve
const slotArt = () => canvasTex(1024, 128, (g, w, h) => {
  g.fillStyle = '#ede4ca'; g.fillRect(0, 0, w, h);
  const slot = (x, y, len) => {
    g.fillStyle = '#cdc3a4'; roundRect(g, x - 13, y, 26, len, 13); g.fill();
    g.fillStyle = '#dfd5b8'; roundRect(g, x - 7, y + 6, 16, len - 9, 8); g.fill();
  };
  for (let i = -2; i <= 2; i++) slot(w / 2 + i * 42, 26, 76);
  for (const s of [-1, 1]) for (const d of [150, 190]) slot(w / 2 + s * d, 62, 40);
  for (const s of [-1, 1]) for (const d of [290, 325, 360]) slot(w / 2 + s * d, 30, 70);
});

// a flat-bottomed shape with a round-shouldered top, from the middle out
function arch(hw, y0, y1, r) {
  const s = new THREE.Shape();
  s.moveTo(-hw, y0); s.lineTo(hw, y0);
  // (each arc draws the line to its own start; drawing it here too would leave two
  // points a hair apart, and a notch in the rounded edge)
  s.absarc(hw - r, y1 - r, r, 0, Math.PI / 2, false);
  s.absarc(-hw + r, y1 - r, r, Math.PI / 2, Math.PI, false);
  s.closePath();
  return s;
}
const slab = (shape, depth, bevel, mat, z) => {
  const m = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 4, curveSegments: 10 }), mat);
  m.position.z = z;
  return m;
};

export function makeBlue(cfg, scene) {
  const bc = cfg.blue;
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);

  const blue = new THREE.MeshPhongMaterial({ color: 0x8b9ccb, emissive: 0x12182c, specular: 0x556688, shininess: 35 });
  const blueDeep = new THREE.MeshPhongMaterial({ color: 0x7d8fc0, emissive: 0x0f1526, specular: 0x445577, shininess: 30 });
  const cream = new THREE.MeshPhongMaterial({ color: 0xefe6cd, emissive: 0x2a261a, specular: 0x444433, shininess: 30 });
  const creamDim = new THREE.MeshPhongMaterial({ color: 0xded4b8, emissive: 0x201d14, shininess: 20 });
  const orange = new THREE.MeshPhongMaterial({ color: 0xf57a14, emissive: 0x351400, specular: 0x775533, shininess: 50 });
  const { box, cyl } = shapes(body);

  // ---- the blue body: round-shouldered, with a raised panel at each end ----
  body.add(slab(arch(0.35, 0.3, 0.98, 0.2), 1.12, 0.045, blue, -0.72));
  body.add(slab(arch(0.27, 0.34, 0.9, 0.18), 0.05, 0.025, blueDeep, 0.44));  // round the face
  body.add(slab(arch(0.25, 0.34, 0.86, 0.16), 0.03, 0.025, blueDeep, -0.8)); // the back panel
  for (const side of [-1, 1]) for (const [y, z] of [[0.9, 0.36], [0.78, 0.4], [0.62, 0.41]]) { // little bumps on the shoulders
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), blue);
    b.position.set(side * (y > 0.85 ? 0.33 : 0.39), y, z - 0.06);
    b.scale.x = 0.6;
    body.add(b);
  }
  const plaque = plaqueArt();
  for (const side of [-1, 1]) {
    box(0.03, 0.31, 0.45, cream, side * 0.398, 0.68, -0.24, 0.015);
    const p = new THREE.Mesh(new THREE.PlaneGeometry(0.43, 0.295), new THREE.MeshLambertMaterial({ map: plaque, emissive: 0x18150e }));
    p.position.set(side * 0.415, 0.68, -0.24);
    p.rotation.y = side * Math.PI / 2;
    body.add(p);
  }

  // ---- the cream skirt, its arches over the wheels, the cowcatcher ----
  box(0.86, 0.2, 1.36, cream, 0, 0.27, -0.12, 0.05);
  box(0.92, 0.1, 0.24, cream, 0, 0.17, -0.8, 0.045);
  for (const side of [-1, 1]) for (const z of WHEEL_Z) {
    const a = new THREE.Mesh(new THREE.TorusGeometry(R + 0.045, 0.038, 10, 22, Math.PI), cream);
    a.rotation.y = Math.PI / 2;
    a.position.set(side * 0.455, R + 0.01, z);
    body.add(a);
  }
  const plow = [[0.5, 0.05], [0.505, 0.09], [0.48, 0.12], [0.4, 0.3], [0.33, 0.4], [0.2, 0.44], [0, 0.45]];
  const pg = new THREE.LatheGeometry(plow.map(([r, y]) => new THREE.Vector2(r, y)), 40, -Math.PI / 2, Math.PI);
  const pm = new THREE.Mesh(pg, new THREE.MeshPhongMaterial({ map: slotArt(), emissive: 0x2a261a, specular: 0x444433, shininess: 30, side: THREE.DoubleSide }));
  pm.position.set(0, 0, 0.47);
  pm.scale.z = 0.92;
  body.add(pm);

  // ---- the railing and the tow tab ----
  box(0.8, 0.05, 0.06, cream, 0, 0.6, -0.88, 0.022);
  for (const x of [-0.37, -0.13, 0.13, 0.37]) box(0.045, 0.3, 0.045, cream, x, 0.46, -0.88, 0.02);
  box(0.76, 0.3, 0.02, creamDim, 0, 0.45, -0.85, 0.01);
  box(0.1, 0.035, 0.2, orange, 0, 0.13, -0.98, 0.017);
  const tab = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.024, 8, 20), orange);
  tab.rotation.x = Math.PI / 2; tab.position.set(0, 0.13, -1.08);
  body.add(tab);

  // ---- the chimney ----
  cyl(0.15, 0.165, 0.08, blueDeep, 0, 1.05, STACK.z, 'y', 28);
  const cap = [[0.12, 1.06], [0.165, 1.1], [0.178, 1.13], [0.178, 1.25], [0.16, 1.29], [0.1, 1.305], [0.095, 1.325], [0, 1.34]];
  const chimney = new THREE.Mesh(new THREE.LatheGeometry(cap.map(([r, y]) => new THREE.Vector2(r, y)), 32), cream);
  chimney.position.z = STACK.z;
  body.add(chimney);

  // ---- the red panda ----
  const head = new THREE.Group();
  head.position.set(0, 0.64, 0.56);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.245, 32, 24), cream);
  skull.scale.set(1.04, 0.92, 0.62);
  head.add(skull);
  // the face, wrapped over the front of the head
  const fg = new THREE.SphereGeometry(0.2465, 32, 24, Math.PI * 0.12, Math.PI * 0.76, Math.PI * 0.16, Math.PI * 0.7);
  const face = new THREE.Mesh(fg, new THREE.MeshPhongMaterial({ map: pandaArt(), emissive: 0x221c12, specular: 0x333333, shininess: 30 }));
  face.scale.copy(skull.scale);
  head.add(face);
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.085, 18, 14), cream);
    ear.position.set(side * 0.175, 0.2, -0.02); ear.scale.z = 0.6;
    const inner = new THREE.Mesh(new THREE.SphereGeometry(0.052, 14, 10), orange);
    inner.position.set(side * 0.178, 0.198, 0.025); inner.scale.z = 0.55;
    head.add(ear, inner);
  }
  body.add(head);

  // ---- the two little lamps beside it ----
  const lens = new THREE.MeshBasicMaterial({ color: 0xfff1c4 });
  for (const side of [-1, 1]) {
    cyl(0.062, 0.05, 0.13, blueDeep, side * 0.36, 0.47, 0.53, 'z', 18);
    cyl(0.044, 0.044, 0.012, lens, side * 0.36, 0.47, 0.6, 'z', 18);
  }

  // ---- wheels: orange, in a white tire ----
  const wheels = [];
  for (const side of [-1, 1]) for (const z of WHEEL_Z) {
    const w = new THREE.Group();
    w.position.set(side * 0.43, R, z);
    cyl(R, R, 0.1, cream, 0, 0, 0, 'x', 32, w);
    cyl(0.15, 0.15, 0.115, orange, side * 0.002, 0, 0, 'x', 28, w);
    cyl(0.085, 0.1, 0.02, orange, side * 0.064, 0, 0, 'x', 24, w);
    for (let k = 0; k < 4; k++) { // dimples, so he can see it turn
      const a = (k / 4) * Math.PI * 2;
      cyl(0.016, 0.016, 0.012, creamDim, side * 0.061, Math.sin(a) * 0.122, Math.cos(a) * 0.122, 'x', 8, w);
    }
    group.add(w);
    wheels.push(w);
  }

  // ---- the roof that goes up and down: a cream box that slides into the body,
  // under a fat arched top with bumps along its edges. Its own y = 0 is the
  // top of the blue body, all the way up.
  const roof = new THREE.Group();
  {
    const { box: b } = shapes(roof);
    b(0.52, 0.56, 0.5, cream, 0, 0.02, 0, 0.04);
    const arc = new THREE.Shape(); // the crescent, seen from the front
    arc.absarc(0, -0.18, 0.58, Math.PI * 0.25, Math.PI * 0.75, false);
    arc.absarc(0, -0.27, 0.5, Math.PI * 0.73, Math.PI * 0.27, true);
    arc.closePath();
    const top = new THREE.Mesh(new THREE.ExtrudeGeometry(arc, { depth: 0.52, bevelEnabled: true, bevelSize: 0.045, bevelThickness: 0.045, bevelSegments: 4, curveSegments: 20 }), cream);
    top.position.z = -0.26;
    roof.add(top);
    for (const z of [-0.23, 0.23]) for (const a of [0.31, 0.41, 0.59, 0.69]) {
      const bump = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 8), cream);
      bump.position.set(Math.cos(a * Math.PI) * 0.625, -0.18 + Math.sin(a * Math.PI) * 0.625, z);
      roof.add(bump);
    }
    hatch(roof, creamDim, 0, 0.443, 0, 0.18);
  }
  const UP = 0.98;
  roof.position.set(0, UP, ROOF_Z);

  bake(body); // (before the roof joins it: that's welded on its own)
  wheels.forEach(bake);
  bake(roof);
  body.add(roof);

  const near = makeLamp(0, 0.35, 2.7); // (well ahead: any closer washes out his pale front)
  near.color.setHex(0xfff0c0);
  const far = makeLamp(0, 0.7, 0.9 + bc.lampAhead);
  far.color.setHex(0xffe2a0);
  body.add(near.anchor, far.anchor);
  const seat = new THREE.Object3D(); // on the roof, so the driver goes up and down with it
  seat.position.set(0, 0.6, 0);
  roof.add(seat);
  group.traverse((o) => { if (o.isMesh || o.isSprite) o.renderOrder = 4; });

  const engine = steamEngine({ cfg, scene, group, body, wheels, radius: R, stack: STACK });
  const run = engine.update, hop = engine.kick, wow = engine.react, dip = engine.thump, calm = engine.reset;
  let y = 0, v = 0, rolling = false; // how far the roof is pushed down (0 = up)
  engine.onPuff = (strong) => { if (rolling && strong) v -= bc.pump; }; // rolling along: it pumps on the beat
  return Object.assign(engine, {
    name: 'blue',
    kind: 'train',
    song: null, // the plain chugging, puffing and tooting
    group, seat,
    profile: BLUE_PROFILE,
    halfLen: BLUE_HALF_LEN,
    cam: { height: bc.camHeight, lookUp: bc.camLookUp },
    lamps: [near, far],
    kick() { hop(); v -= bc.push; },
    react() { wow(); v -= bc.push * 1.4; },
    thump() { dip(); v -= bc.push * 1.6; }, // the driver lands on it: right down, and it springs back
    reset() { calm(); y = v = 0; },
    get roofDown() { return -y; },
    update(dt, speed, steer, boostK = 0) {
      rolling = speed > 1 || engine.showOff > 0;
      run(dt, speed, steer);
      v += (-y * 230 - v * 11) * dt;
      y += v * dt;
      if (y < -bc.travel) { y = -bc.travel; v = Math.max(0, v); } // all the way down
      if (y > 0.02) { y = 0.02; v = Math.min(0, v); }               // …and it stops at the top
      roof.position.y = UP + y;
      const I = bc.lampIntensity * (1 + 0.35 * boostK + 0.8 * engine.flare);
      near.intensity = I * 0.22; near.distance = bc.lampRange * 0.6;
      far.intensity = I; far.distance = bc.lampRange;
    },
  });
}
