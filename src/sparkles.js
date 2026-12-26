import * as THREE from 'three';

// Star puffs that pop from behind the car on each tap, plus a continuous
// rainbow trail while boosting. Copied from vroom; the stego camera rides much
// closer behind the car (inside the tunnel), so the puffs here are smaller and
// kick back more gently — vroom's size filled the bottom of the screen.
// Fixed sprite pool, oldest recycled first — no allocation during play.
const POOL = 96;
const PER_BURST = 5;
const TURBO_BURST = 8;

const YELLOW = 0xffd75e;
const TURBO_COLORS = [0xff6ea8, 0x63d6ff, 0x8bf07d, 0xffa94d, 0xc79bff];
const ZERO = new THREE.Vector3();

// drawn white so each sprite's material color can tint it cleanly
function starTexture() {
  const s = 64;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const g = c.getContext('2d');
  g.translate(s / 2, s / 2);
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 10 : 26;
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    if (i) g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    else g.moveTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  g.closePath();
  g.shadowColor = '#ffffff';
  g.shadowBlur = 8;
  g.fillStyle = '#ffffff';
  g.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; // keep tints vivid under sRGB output
  return tex;
}

export class Sparkles {
  constructor(scene, trailRate = 22) {
    const tex = starTexture();
    this.trailRate = trailRate;
    this.pool = [];
    for (let i = 0; i < POOL; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
      sp.visible = false;
      scene.add(sp);
      this.pool.push({ sp, vel: new THREE.Vector3(), life: 0, ttl: 1, size: 1 });
    }
    this._next = 0;
    this._acc = 0;
  }

  _spawn(pos, back, color, size, ttl) {
    const p = this.pool[this._next++ % POOL];
    p.life = 0;
    p.ttl = ttl;
    p.size = size;
    p.sp.material.color.setHex(color);
    p.sp.visible = true;
    p.sp.position.copy(pos).addScaledVector(back, 1.0);
    p.sp.position.y += 0.3;
    p.vel.set((Math.random() - 0.5) * 2.0, 1.3 + Math.random() * 1.3, 0)
      .addScaledVector(back, 1.0 + Math.random() * 1.2);
    return p;
  }

  // back = unit vector opposite the direction of travel;
  // turbo bursts are bigger and rainbow-colored
  burst(pos, back, turbo = false) {
    const n = turbo ? TURBO_BURST : PER_BURST;
    for (let i = 0; i < n; i++) {
      const color = turbo ? TURBO_COLORS[(Math.random() * TURBO_COLORS.length) | 0] : YELLOW;
      this._spawn(pos, back, color, 0.12 + Math.random() * 0.1, 0.4 + Math.random() * 0.2);
    }
  }

  // celebration fountain — stars arcing up and out in every direction
  fountain(pos) {
    for (let i = 0; i < 20; i++) {
      const color = TURBO_COLORS[(Math.random() * TURBO_COLORS.length) | 0];
      const p = this._spawn(pos, ZERO, color, 0.28 + Math.random() * 0.24, 0.8 + Math.random() * 0.4);
      const a = Math.random() * Math.PI * 2;
      p.vel.set(Math.cos(a) * (1 + Math.random() * 2.2), 4.5 + Math.random() * 2.5, Math.sin(a) * (1 + Math.random() * 2.2));
    }
  }

  // a bump: a quick pop of stars, outward in every direction (bam!)
  pop(pos) {
    for (let i = 0; i < 9; i++) {
      const color = i % 3 ? YELLOW : 0xffffff, a = (i / 9) * Math.PI * 2 + Math.random();
      const p = this._spawn(pos, ZERO, color, 0.3 + Math.random() * 0.25, 0.35 + Math.random() * 0.2);
      p.vel.set(Math.cos(a) * 4, 2 + Math.random() * 3, Math.sin(a) * 4);
    }
  }

  // steady rainbow stream while turbo is held; k 0..1 scales the density
  trail(pos, back, dt, k) {
    this._acc += dt * this.trailRate * k;
    while (this._acc >= 1) {
      this._acc -= 1;
      const color = TURBO_COLORS[(Math.random() * TURBO_COLORS.length) | 0];
      const p = this._spawn(pos, back, color, 0.14 + Math.random() * 0.14, 0.3 + Math.random() * 0.25);
      p.vel.y *= 0.4; // hug the road like a wake, don't fountain
      p.vel.addScaledVector(back, 1.5);
    }
  }

  // rainbow stars drifting straight up off something (the boost pad), so it
  // can be spotted from far down the tunnel
  rise(pos, dt, rate, spread = 1.5) {
    this._riseAcc = (this._riseAcc ?? 0) + dt * rate;
    while (this._riseAcc >= 1) {
      this._riseAcc -= 1;
      const color = TURBO_COLORS[(Math.random() * TURBO_COLORS.length) | 0];
      const p = this._spawn(pos, ZERO, color, 0.22 + Math.random() * 0.2, 0.9 + Math.random() * 0.4);
      p.sp.position.x += (Math.random() - 0.5) * spread * 2;
      p.sp.position.z += (Math.random() - 0.5) * spread * 2;
      p.vel.set((Math.random() - 0.5) * 0.6, 6 + Math.random() * 2.5, (Math.random() - 0.5) * 0.6);
    }
  }

  update(dt) {
    for (const p of this.pool) {
      if (!p.sp.visible) continue;
      p.life += dt;
      if (p.life >= p.ttl) { p.sp.visible = false; continue; }
      p.vel.y -= 9 * dt;
      p.sp.position.addScaledVector(p.vel, dt);
      const k = 1 - p.life / p.ttl;
      p.sp.material.opacity = k;
      const s = p.size * (0.6 + 0.6 * k);
      p.sp.scale.set(s, s, 1);
    }
  }
}
