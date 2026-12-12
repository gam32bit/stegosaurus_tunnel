import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { makeLamp } from './lamps.js';
import { bake } from './bake.js';

// The train (references/train/): a chunky red-orange toy steam engine. A cab
// at the back with a cream roof overhanging all round, a round boiler in
// front with a navy smokestack (narrow at the bottom, a fat cap on top), a
// teal ringed headlamp in a cream collar, a cream ribbed cowcatcher, yellow
// wheels joined by an orange rod on each side, white "TRAIN" and stripes on
// the boiler, and a little white hook at the back.
//
// In the game the stack puffs steam (more the faster it goes, a big puff on
// every tap) and the headlamp throws a warm yellow glow onto the tiles ahead.
// The chase camera mostly sees the back: the cab, the cream roof, the hook,
// and the stack poking up in front.
//
// Local forward is +z, +x is the train's left — the same as the car.

// Its outline for the tunnel-fit check: [height, half-width] pairs —
// the side rods, the wheel tops, the roof's overhang, the stack's cap.
export const TRAIN_PROFILE = [[0.42, 0.62], [0.6, 0.53], [1.24, 0.47], [1.49, 0.235]];
export const TRAIN_HALF_LEN = 0.88;

const RED = 0xe2441d, RED_DARK = 0xc8391a, CREAM = 0xf1e6cc, NAVY = 0x25304f,
  TEAL = 0x1d8f86, YELLOW = 0xf8b81e, SLATE = 0x4b5368, SILVER = 0xd5d8de, LAMP = 0xffcf4a;

const R = 0.25;            // wheel radius
const AXLE_Y = R;
const WHEEL_Z = [-0.45, 0.2];
const CRANK = 0.12;        // how far off the axle the rod's pins sit
const STACK = new THREE.Vector3(0, 1.5, 0.2); // top of the smokestack

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const roundRect = (g, x, y, w, h, r) => {
  g.beginPath();
  g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
};

// cab window: near-black glass, two white slashes
const windowArt = () => canvasTex(128, 112, (g, w, h) => {
  g.fillStyle = '#1b1f2b';
  roundRect(g, 0, 0, w, h, 22); g.fill();
  g.strokeStyle = '#eef3f6'; g.lineWidth = 9; g.lineCap = 'round';
  for (const dx of [0, 24]) { g.beginPath(); g.moveTo(44 + dx, 82); g.lineTo(68 + dx, 30); g.stroke(); }
});

// headlamp: teal rings round a glowing middle
const lampArt = () => canvasTex(256, 256, (g) => {
  const rings = [[124, '#11695f'], [106, '#5fc0b3'], [90, '#11695f'], [72, '#d6eeea'], [58, '#178077'], [34, '#7fd0c4'], [18, '#11695f']];
  for (const [r, c] of rings) { g.fillStyle = c; g.beginPath(); g.arc(128, 128, r, 0, Math.PI * 2); g.fill(); }
  g.fillStyle = '#0a4f48';
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; g.beginPath(); g.arc(128 + Math.cos(a) * 114, 128 + Math.sin(a) * 114, 4, 0, Math.PI * 2); g.fill(); }
});

// "TRAIN" with the stripes toward the nose; flip for the other side
const letterArt = (stripesFirst) => canvasTex(256, 64, (g, w) => {
  g.fillStyle = '#ffffff';
  g.font = 'italic 800 44px "Arial Rounded MT Bold", "Nunito", system-ui, sans-serif';
  g.textBaseline = 'middle';
  const stripes = (x0) => { for (let i = 0; i < 6; i++) { g.beginPath(); const x = x0 + i * 9; g.moveTo(x, 44); g.lineTo(x + 4, 44); g.lineTo(x + 9, 22); g.lineTo(x + 5, 22); g.closePath(); g.fill(); } };
  if (stripesFirst) { stripes(14); g.textAlign = 'left'; g.fillText('TRAIN', 82, 34); }
  else { g.textAlign = 'right'; g.fillText('TRAIN', w - 82, 34); stripes(w - 72); }
});

// a soft round puff, drawn white so each sprite can fade on its own
let puffTex = null;
function puffTexture() {
  if (puffTex) return puffTex;
  puffTex = canvasTex(64, 64, (g) => {
    const gr = g.createRadialGradient(32, 32, 2, 32, 32, 31);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.55, 'rgba(255,255,255,0.75)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  });
  return puffTex;
}

// Steam puffs live in the world (not on the train), so they drift and hang
// behind it as it pulls away. They keep most of the train's speed and die
// young, so they never reach the camera riding close behind.
class Steam {
  constructor(scene, cfg, n = 28) {
    this.cfg = cfg;
    this.pool = [];
    const tex = puffTexture();
    for (let i = 0; i < n; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: 0xf4f6fb, transparent: true, depthWrite: false, opacity: 0 }));
      sp.visible = false;
      sp.renderOrder = 5;
      scene.add(sp);
      this.pool.push({ sp, vel: new THREE.Vector3(), life: 0, ttl: 1, size: 0.3, grow: 0.6 });
    }
    this.next = 0;
    this.acc = 0;
  }

  puff(at, carry, big = false) {
    const p = this.pool[this.next++ % this.pool.length];
    p.life = 0;
    p.ttl = this.cfg.train.puffLife * (big ? 1.25 : 1) * (0.85 + Math.random() * 0.3);
    p.size = big ? 0.26 : 0.17;
    p.grow = big ? 0.6 : 0.4;
    p.sp.visible = true;
    p.sp.position.copy(at);
    // a puff keeps most of the train's speed, so it trails just behind the
    // stack; at high speed it keeps more, so it never drifts back more than
    // ~2.5 m over its life (the camera sits ~5 m behind)
    const v = carry.length();
    p.vel.copy(carry).multiplyScalar(1 - Math.min(0.18, 2.5 / Math.max(1e-3, v * p.ttl)));
    p.vel.x += (Math.random() - 0.5) * 0.5;
    p.vel.z += (Math.random() - 0.5) * 0.5;
    p.vel.y = (big ? 2.8 : 2.2) + Math.random() * 0.6;
  }

  update(dt) {
    for (const p of this.pool) {
      if (!p.sp.visible) continue;
      p.life += dt;
      if (p.life >= p.ttl) { p.sp.visible = false; continue; }
      const k = p.life / p.ttl;
      p.vel.y -= 1.2 * dt; // slows as it rises
      p.sp.position.addScaledVector(p.vel, dt);
      const s = p.size + p.grow * Math.sqrt(k);
      p.sp.scale.set(s, s, 1);
      p.sp.material.opacity = 0.5 * Math.min(1, k * 8) * (1 - k);
    }
  }

  clear() { for (const p of this.pool) p.sp.visible = false; }
}

export function makeTrain(cfg, scene) {
  const tc = cfg.train;
  const group = new THREE.Group();
  const body = new THREE.Group(); // everything that hops and leans
  group.add(body);

  const red = new THREE.MeshPhongMaterial({ color: RED, emissive: 0x3a0d04, specular: 0x553322, shininess: 40 });
  const redDark = new THREE.MeshPhongMaterial({ color: RED_DARK, emissive: 0x2a0a03, specular: 0x442211, shininess: 30 });
  const cream = new THREE.MeshPhongMaterial({ color: CREAM, emissive: 0x2a2620, specular: 0x333333, shininess: 25 });
  const creamRib = new THREE.MeshPhongMaterial({ color: 0xe2d6b8, emissive: 0x201c14, shininess: 20 });
  const navy = new THREE.MeshPhongMaterial({ color: NAVY, emissive: 0x080b18, specular: 0x8899cc, shininess: 70 });
  const yellow = new THREE.MeshPhongMaterial({ color: YELLOW, emissive: 0x3a2400, specular: 0x665522, shininess: 40 });
  const slate = new THREE.MeshPhongMaterial({ color: SLATE, emissive: 0x0d0f16, specular: 0x777788, shininess: 50 });
  const tread = new THREE.MeshLambertMaterial({ color: 0x23242b });
  const silver = new THREE.MeshPhongMaterial({ color: SILVER, specular: 0xffffff, shininess: 90 });
  const white = new THREE.MeshLambertMaterial({ color: 0xf6f7fa, emissive: 0x3a3c40 });
  const seam = new THREE.MeshBasicMaterial({ color: 0x8a2810 });

  const box = (w, h, d, mat, x, y, z, r = 0.04, parent = body) => {
    const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2, h / 2, d / 2)), mat);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };
  const cyl = (rt, rb, h, mat, x, y, z, axis = 'y', seg = 24, parent = body) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
    if (axis === 'z') m.rotation.x = Math.PI / 2;
    if (axis === 'x') m.rotation.z = Math.PI / 2;
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };

  // ---- body: chassis, cab, roof, boiler ------------------------------------
  box(0.84, 0.36, 1.28, red, 0, 0.42, -0.2, 0.07);            // chassis, z −0.84 … 0.44
  box(0.76, 0.52, 0.66, red, 0, 0.85, -0.5, 0.08);            // cab
  box(0.94, 0.15, 0.88, cream, 0, 1.165, -0.5, 0.065);       // thick roof, overhanging all round
  cyl(0.3, 0.3, 0.62, red, 0, 0.78, 0.12, 'z', 32);           // boiler
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.13, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), red);
  dome.position.set(0, 1.04, 0.2);
  body.add(dome);
  // seams on the back, like the toy's four square panels
  box(0.012, 0.86, 0.01, seam, 0, 0.67, -0.846, 0.004);
  box(0.62, 0.012, 0.01, seam, 0, 0.6, -0.846, 0.004);
  // cab side windows in raised frames
  const winTex = windowArt();
  for (const side of [-1, 1]) {
    box(0.03, 0.34, 0.4, redDark, side * 0.38, 0.86, -0.5, 0.06);
    const win = new THREE.Mesh(new THREE.PlaneGeometry(0.33, 0.27), new THREE.MeshLambertMaterial({ map: winTex, emissive: 0x111111 }));
    win.position.set(side * 0.397, 0.86, -0.5);
    win.rotation.y = side * Math.PI / 2;
    body.add(win);
  }
  // little piston cylinder and step on each side
  for (const side of [-1, 1]) {
    cyl(0.07, 0.07, 0.26, redDark, side * 0.43, 0.52, 0.14, 'z', 16);
    for (const z of [0.04, 0.24]) cyl(0.078, 0.078, 0.025, redDark, side * 0.43, 0.52, z, 'z', 16);
    box(0.04, 0.08, 0.12, redDark, side * 0.43, 0.47, 0.37, 0.015);
  }
  // TRAIN and stripes on the boiler, stripes toward the nose on both sides
  for (const side of [-1, 1]) {
    // laid on the boiler's curve a little above its middle
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.115),
      new THREE.MeshBasicMaterial({ map: letterArt(side > 0), transparent: true, depthWrite: false }));
    const up = 0.27; // radians above the boiler's side
    m.position.set(side * 0.306 * Math.cos(up), 0.78 + 0.306 * Math.sin(up), 0.11);
    m.rotation.set(0, side * Math.PI / 2, side * up, 'ZYX');
    body.add(m);
  }

  // ---- smokestack: narrow at the bottom, flaring up to a fat round cap --------
  // one turned profile, bottom to top: the flaring neck, the fat rounded
  // cap, and a dark hole in the middle of it
  const stackPts = [[0.095, 1.0], [0.11, 1.12], [0.175, 1.28], [0.21, 1.295], [0.232, 1.33], [0.236, 1.39],
    [0.222, 1.46], [0.18, 1.495], [0.12, 1.5], [0.1, 1.48], [0.0, 1.48]].map(([r, y]) => new THREE.Vector2(r, y));
  const stack = new THREE.Mesh(new THREE.LatheGeometry(stackPts, 32), navy);
  stack.position.set(STACK.x, 0, STACK.z);
  body.add(stack);
  cyl(0.098, 0.098, 0.01, new THREE.MeshBasicMaterial({ color: 0x0b0e18 }), STACK.x, 1.483, STACK.z, 'y', 20);

  // ---- front: cream collar, teal ringed headlamp, ribbed cowcatcher --------
  cyl(0.33, 0.33, 0.1, cream, 0, 0.78, 0.46, 'z', 32);
  box(0.5, 0.3, 0.1, cream, 0, 0.5, 0.46, 0.03);
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.25, 40),
    new THREE.MeshBasicMaterial({ map: lampArt() })); // a lit lamp: its own colors, whatever the light
  lens.position.set(0, 0.78, 0.512);
  body.add(lens);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.06, 16, 10), new THREE.MeshBasicMaterial({ color: LAMP }));
  bulb.position.set(0, 0.78, 0.52);
  body.add(bulb);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: puffTexture(), color: LAMP, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.8,
  }));
  halo.position.set(0, 0.78, 0.58);
  halo.scale.set(0.55, 0.55, 1);
  body.add(halo);

  const catcher = new THREE.Shape();
  catcher.moveTo(0.42, 0.06); catcher.lineTo(0.84, 0.06); catcher.lineTo(0.64, 0.46); catcher.lineTo(0.42, 0.46);
  catcher.closePath();
  const cg = new THREE.ExtrudeGeometry(catcher, { depth: 0.78, bevelEnabled: true, bevelSize: 0.025, bevelThickness: 0.025, bevelSegments: 2 });
  cg.translate(0, 0, -0.39);
  const cm = new THREE.Mesh(cg, cream);
  cm.rotation.y = -Math.PI / 2; // the shape is drawn as (forward, up); turn it so "forward" is +z
  body.add(cm);
  // ribs down the sloping face
  const slope = Math.atan2(0.46 - 0.06, 0.84 - 0.64);
  const ribLen = Math.hypot(0.4, 0.2);
  for (let i = 0; i < 6; i++) {
    const x = -0.3 + i * 0.12;
    const rib = cyl(0.022, 0.022, ribLen * 0.9, creamRib, x, 0.276, 0.771, 'y', 8);
    rib.rotation.x = -(Math.PI / 2 - slope);
  }

  // ---- the hook at the back -----------------------------------------------
  const boss = new THREE.Mesh(new THREE.SphereGeometry(0.06, 14, 10), red);
  boss.position.set(0.16, 0.3, -0.85);
  body.add(boss);
  box(0.05, 0.035, 0.18, white, 0.16, 0.3, -0.95, 0.015);
  cyl(0.04, 0.04, 0.12, white, 0.16, 0.35, -1.03, 'y', 14);

  // ---- wheels and rods ----------------------------------------------------
  const wheels = [];
  const spokeMat = new THREE.MeshPhongMaterial({ color: 0x6c7488, shininess: 40 });
  for (const side of [-1, 1])
    for (const z of WHEEL_Z) {
      const w = new THREE.Group();
      w.position.set(side * 0.47, AXLE_Y, z);
      cyl(R, R, 0.09, yellow, side * 0.01, 0, 0, 'x', 32, w);       // yellow tire
      cyl(R * 0.94, R * 0.94, 0.12, tread, -side * 0.025, 0, 0, 'x', 28, w); // dark tread ring behind it
      cyl(0.185, 0.185, 0.1, slate, side * 0.012, 0, 0, 'x', 24, w); // spoked middle
      for (let k = 0; k < 8; k++) {
        const arm = new THREE.Group();
        arm.rotation.x = (k / 8) * Math.PI * 2;
        const sp = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.022, 0.15), spokeMat);
        sp.position.set(side * 0.064, 0, 0.09);
        arm.add(sp);
        w.add(arm);
      }
      cyl(0.045, 0.045, 0.04, silver, side * 0.07, 0, 0, 'x', 14, w); // hub cap
      cyl(0.03, 0.03, 0.09, silver, side * 0.08, 0, CRANK, 'x', 10, w); // crank pin
      group.add(w); // wheels don't hop with the body
      wheels.push(w);
    }
  const rods = [];
  const span = WHEEL_Z[1] - WHEEL_Z[0];
  for (const side of [-1, 1]) {
    const rod = new THREE.Group();
    box(0.03, 0.075, span + 0.16, redDark, 0, 0, 0, 0.03, rod);
    for (const z of [-span / 2, span / 2]) cyl(0.028, 0.028, 0.05, silver, side * 0.02, 0, z, 'x', 10, rod);
    rod.userData.side = side;
    group.add(rod);
    rods.push(rod);
  }

  group.traverse((o) => { if (o.isMesh || o.isSprite) o.renderOrder = 4; });
  // weld the dozens of little shapes into a few draws (the wheels and rods
  // move, so each is welded on its own)
  bake(body);
  wheels.forEach(bake);
  rods.forEach(bake);

  // the headlamp's glow: one lamp just ahead of the nose, one farther on
  // (the near one sits out past the cowcatcher, so it lights the floor and
  // walls rather than washing out the train's own white front)
  const near = makeLamp(0, 0.3, 2.1);
  near.color.setHex(0xffc23a);
  const far = makeLamp(0, 0.7, 0.86 + tc.lampAhead);
  far.color.setHex(0xffa81f);
  body.add(near.anchor, far.anchor);

  const steam = new Steam(scene, cfg);
  const stackW = new THREE.Vector3(), carry = new THREE.Vector3(), last = new THREE.Vector3();
  let bounce = 0, bounceV = 0, lean = 0, roll = 0, showOff = 0, acc = 0, flare = 0, havePos = false, chuffs = 0;

  const stackWorld = () => { group.updateMatrixWorld(true); return stackW.copy(STACK).applyMatrix4(body.matrixWorld); };

  let beat = 0;
  const api = {
    name: 'train',
    onBeat: null, // set by the game: called on every steady puff (true on the strong one of each pair)
    group,
    profile: TRAIN_PROFILE,
    halfLen: TRAIN_HALF_LEN,
    cam: { height: tc.camHeight, lookUp: tc.camLookUp },
    lamps: [near, far],
    // every tap: a hop and a big puff
    kick() { bounceV += 1.3; chuffs++; },
    // picked: a big hop, a cloud of steam, the headlamp flares
    react() { bounceV += 2.6; showOff = 1.4; flare = 1; chuffs += 3; },
    // forget the last position (after being teleported to the start)
    reset() { havePos = false; steam.clear(); },
    update(dt, speed, steer, boostK = 0) {
      showOff = Math.max(0, showOff - dt);
      flare = Math.max(0, flare - dt * 0.8);
      roll += (speed * dt) / R;
      for (const w of wheels) w.rotation.x = roll;
      // the rods stay level and go round with the crank pins
      for (const rod of rods)
        rod.position.set(rod.userData.side * 0.575, AXLE_Y - CRANK * Math.sin(roll), (WHEEL_Z[0] + WHEEL_Z[1]) / 2 + CRANK * Math.cos(roll));
      bounceV += (-bounce * 140 - bounceV * 9) * dt;
      bounce += bounceV * dt;
      body.position.y = Math.max(-0.03, bounce * 0.05);
      body.rotation.x = -bounce * 0.04;
      lean += (steer * 0.1 - lean) * Math.min(1, dt * 6);
      body.rotation.z = -lean;

      // headlamp: steady warm glow, brighter in a boost or when showing off
      const I = tc.lampIntensity * (1 + 0.35 * boostK + 0.8 * flare);
      near.intensity = I * 0.4; near.distance = tc.lampRange * 0.6;
      far.intensity = I; far.distance = tc.lampRange;
      halo.material.opacity = 0.65 + 0.35 * Math.max(flare, boostK);
      bulb.scale.setScalar(1 + 0.4 * flare);

      // steam: a steady chuff-chuff that quickens with speed, plus a puff per tap
      stackWorld();
      if (havePos && dt > 0) carry.subVectors(stackW, last).divideScalar(dt); else carry.set(0, 0, 0);
      last.copy(stackW);
      havePos = true;
      const rate = showOff > 0 ? 7 : THREE.MathUtils.lerp(tc.puffRate, tc.puffRateFast, Math.min(1, speed / cfg.cruise));
      acc += dt * rate;
      while (acc >= 1) { acc -= 1; steam.puff(stackW, carry); if (api.onBeat) api.onBeat(beat++ % 2 === 0); }
      while (chuffs > 0) { chuffs--; steam.puff(stackW, carry, true); }
      steam.update(dt);
    },
  };
  return api;
}
