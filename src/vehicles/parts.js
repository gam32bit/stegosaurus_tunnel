import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// Bits every vehicle and character is made with: pictures drawn in code,
// rounded boxes and cylinders, the hatch a driver sits in, and train steam.

export function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export const roundRect = (g, x, y, w, h, r) => {
  g.beginPath();
  g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
};

// box(…) and cyl(…): add a rounded box / a cylinder to `root` (or to `parent`)
export function shapes(root) {
  const box = (w, h, d, mat, x, y, z, r = 0.04, parent = root) => {
    const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2, h / 2, d / 2)), mat);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };
  const cyl = (rt, rb, h, mat, x, y, z, axis = 'y', seg = 24, parent = root) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
    if (axis === 'z') m.rotation.x = Math.PI / 2;
    if (axis === 'x') m.rotation.z = Math.PI / 2;
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };
  return { box, cyl };
}

// The round opening in a roof that the driver's head and shoulders poke out
// of: a dark hole with a rim. (The hole is drawn on top of the roof; the body
// goes straight down through it, so nothing has to be cut away.)
export function hatch(parent, rim, x, y, z, r = 0.19) {
  const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.026, 10, 32), rim);
  ring.rotation.x = Math.PI / 2;
  ring.position.set(x, y + 0.012, z);
  const hole = new THREE.Mesh(new THREE.CircleGeometry(r, 28), new THREE.MeshBasicMaterial({ color: 0x0b0d14 }));
  hole.rotation.x = -Math.PI / 2;
  hole.position.set(x, y + 0.012, z);
  parent.add(ring, hole);
}

// a soft round puff, drawn white so each sprite can fade on its own
let puffTex = null;
export function puffTexture() {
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
export class Steam {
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
