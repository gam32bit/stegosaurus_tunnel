import * as THREE from 'three';
import { TileSet, place, seeded, colorPicker } from './tiles.js';

// What's on the road: smash-through WALLS (real, full-size triangles filling the
// tunnel, that burst when he hits one) and rainbow PADS (driving over one starts
// the boost). Both span the whole road, so he can't miss one.

// ---- the plan (pure data — the smoke test checks it) --------------------
// at = { walls, pads }: how far along each one is (m)
export function planCourse(cfg, at = cfg.course) {
  return [
    ...at.walls.map((s, i) => ({ kind: 'wall', s, n: i + 1 })),
    ...at.pads.map((s, i) => ({ kind: 'pad', s, n: i + 1 })),
  ].sort((a, b) => a.s - b.s);
}

// ---- the rules (pure logic — feed it how far the car's nose has got) ----
export class CourseBrain {
  constructor(items, seen = 35) {
    this.items = items;
    this.seen = seen; // a pad pops up when he's this far from it (config: padSeen)
    this.reset();
  }

  reset() {
    this.done = new Set(); // walls smashed, pads used
    this.shown = new Set();
  }

  // starting part way along: everything up to here is behind him
  skipTo(front) { for (const it of this.items) if (it.s <= front) { this.done.add(it); this.shown.add(it); } }

  // returns what just happened: reveal (a pad popped up ahead), wall (he's hit it),
  // boost (he's on the pad)
  update(front) {
    const ev = [];
    for (const it of this.items) {
      if (it.kind !== 'pad' || this.shown.has(it) || front < it.s - this.seen) continue;
      this.shown.add(it);
      if (front < it.s) ev.push({ type: 'reveal', item: it });
    }
    for (const it of this.items) {
      if (this.done.has(it) || front < it.s) continue;
      this.done.add(it);
      ev.push({ type: it.kind === 'pad' ? 'boost' : 'wall', item: it });
    }
    return ev;
  }

  // the wall that's still standing nearest ahead of s (how far along it is, m; Infinity: none)
  wallAhead(s) {
    return this.items.find((it) => it.kind === 'wall' && it.s > s && !this.done.has(it))?.s ?? Infinity;
  }
  // …a racer he sent flying has gone through it. (null: it's down already. Two of them
  // can go through at once)
  smash(s) {
    const item = this.items.find((it) => it.kind === 'wall' && it.s === s);
    if (!item || this.done.has(item)) return null;
    this.done.add(item);
    return { type: 'wall', item };
  }
}

// ---- a smash wall, tile by tile (pure data — the smoke test checks it) ----
// Real triangles, the same size as the creature's: they stack into one big
// triangle, as many tiles a side as the tunnel's walls (3 at size 'bigger': a
// row of five, then three, then one on top). The tunnel is a hair lower than
// that, so the wall stands leaning back a little, its point just under the
// ridge. Each tile is { x, up } — x from the middle, up the wall's slope — at
// the triangle's own middle, so it tumbles about its middle; down = point down.
const S3 = Math.sqrt(3) / 2; // a triangle's height, in tiles
export function wallTiles({ T, N, H }) {
  const tiles = [];
  for (let row = 0; row < N; row++) {
    const a = N - row; // this many point up in the row, one fewer point down between them
    for (let j = 0; j < a; j++) tiles.push({ x: (j - (a - 1) / 2) * T, up: (row + 1 / 3) * S3 * T, down: false, row });
    for (let j = 0; j < a - 1; j++) tiles.push({ x: (j - (a - 2) / 2) * T, up: (row + 2 / 3) * S3 * T, down: true, row });
  }
  const lean = Math.acos(Math.min(1, (H - 0.12) / (N * S3 * T)));
  return { tiles, lean, y0: 0.04 };
}

// (A creature's shape can bring its own wallTiles(), if it isn't an A-frame: the barn's does.)

// ---- how they look --------------------------------------------------------
const GRAV = 20;

function chevronArt() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const g = c.getContext('2d');
  const hues = ['#ff4d6d', '#ff9f1c', '#ffe14d', '#4dff88', '#4dd2ff', '#9d6bff'];
  // rainbow bands pointing forward (up the texture), two chevrons per band
  for (let i = 0; i < 6; i++) {
    g.fillStyle = hues[i];
    const y = i * (256 / 6);
    g.beginPath();
    g.moveTo(0, y + 42); g.lineTo(128, y); g.lineTo(256, y + 42);
    g.lineTo(256, y + 42 + 24); g.lineTo(128, y + 24); g.lineTo(0, y + 42 + 24);
    g.closePath();
    g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 1.6);
  return tex;
}

function haloArt() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,0.9)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.35)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const _face = new THREE.Vector3(), _down = new THREE.Vector3(), _flat = new THREE.Quaternion();
export class Course {
  constructor(scene, track, shape, cfg, items) {
    this.scene = scene;
    this.track = track;
    this.reach = (S3 * shape.T * 2) / 3; // a wall tile's middle to its corners
    this.cfg = cfg;
    this.items = items;
    const { b } = shape;
    const rand = seeded(5);
    this.debrisRoot = new THREE.Group();
    scene.add(this.debrisRoot);
    this.sets = [];
    this.walls = new Map();
    this.pads = new Map();

    for (const it of items) {
      const nd = new THREE.Object3D();
      track.frame(it.s, nd);
      scene.add(nd);
      nd.updateMatrixWorld(true);

      if (it.kind === 'wall') {
        // each tile on its own node, so it can fly when the wall bursts
        const set = new TileSet('tri');
        const { tiles, lean, y0 } = shape.wallTiles?.(it, track) ?? wallTiles(shape);
        const color = colorPicker(rand), pieces = [];
        for (const w of tiles) {
          const pn = new THREE.Object3D();
          pn.position.set(w.x, y0 + w.up * Math.cos(lean), w.up * Math.sin(lean));
          pn.rotation.x = lean;
          nd.add(pn);
          const mid = (S3 * shape.T) / 3; // the triangle's base to its middle
          set.add(pn, place({ size: shape.T, y: w.down ? mid : -mid, roll: w.down ? Math.PI : 0 }), color());
          pieces.push({ nd: pn, vel: new THREE.Vector3(), spin: new THREE.Vector3(), life: 0, live: false, home: pn.position.clone(), lean });
        }
        nd.updateMatrixWorld(true);
        set.build(scene);
        set.mesh.renderOrder = 1;
        this.sets.push(set);
        // the floor the pieces land on: the tunnel floor at the wall, sloping
        // with the track (the creature's back climbs and its tail drops)
        const floor = { y: track.elevation(it.s), grade: Math.tan(track.pitch(it.s)), at: nd.position.clone(), h: track.heading(it.s) };
        this.walls.set(it, { set, nd, pieces, burst: false, floor });
      } else {
        const mat = new THREE.MeshBasicMaterial({
          map: chevronArt(), transparent: true, depthWrite: false,
          blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
        });
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2 * (shape.pad ?? b) * 0.86, 3.4), mat);
        mesh.rotation.x = -Math.PI / 2;
        mesh.position.y = 0.07;
        mesh.renderOrder = 2;
        nd.add(mesh);
        // a flat strip is only a sliver from down the tunnel, so a big soft
        // rainbow glow hovers over it to be seen coming
        const halo = new THREE.Sprite(new THREE.SpriteMaterial({
          map: haloArt(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        }));
        halo.position.y = 1.1;
        halo.scale.set(4.2, 3.2, 1);
        halo.renderOrder = 2;
        nd.add(halo);
        nd.visible = false;
        this.pads.set(it, { nd, mesh, mat, halo, t: -1, used: false });
      }
    }
  }

  reset() {
    for (const w of this.walls.values()) {
      w.burst = false;
      for (const p of w.pieces) {
        p.live = false;
        if (p.nd.parent !== w.nd) w.nd.add(p.nd);
        p.nd.position.copy(p.home);
        p.nd.rotation.set(p.lean, 0, 0);
        p.nd.scale.setScalar(1);
      }
      w.nd.updateMatrixWorld(true);
    }
    for (const p of this.pads.values()) { p.nd.visible = false; p.t = -1; p.used = false; }
  }

  // react to a CourseBrain event; speed/forward of the car for the burst
  trigger(ev, t, speed, fwd) {
    if (ev.type === 'wall') this._burst(this.walls.get(ev.item), speed, fwd);
    else if (ev.type === 'reveal') { const p = this.pads.get(ev.item); p.nd.visible = true; p.t = t; }
    else if (ev.type === 'boost') { const p = this.pads.get(ev.item); p.used = true; p.usedAt = t; }
  }

  _burst(w, speed, fwd) {
    w.burst = true;
    const up = new THREE.Vector3(0, 1, 0);
    const left = new THREE.Vector3().crossVectors(up, fwd).normalize();
    const R = Math.random;
    for (const p of w.pieces) {
      const lx = p.home.x, side = Math.abs(lx) > 0.1 ? Math.sign(lx) : R() < 0.5 ? -1 : 1;
      this.debrisRoot.attach(p.nd); // keeps where it is in the world
      // the tiles are bigger than the car, so they're knocked on ahead of it,
      // faster than it's going, and off to both sides: he drives through the
      // hole and sees them tumble, and none of them comes back at the camera
      p.vel.copy(fwd).multiplyScalar(speed * (1.1 + 0.25 * R()) + 3 + 4 * R())
        .addScaledVector(left, side * (4 + 3 * R()) + lx * 0.6)
        .addScaledVector(up, 4 + 4 * R() + p.home.y * 0.6);
      p.spin.set((R() - 0.5) * 9, (R() - 0.5) * 6, (R() - 0.5) * 9);
      p.life = 0;
      p.live = true;
    }
  }

  update(dt, t) {
    // flying wall pieces: arc, tumble, bounce, settle, shrink away
    for (const w of this.walls.values()) {
      if (!w.burst) continue;
      for (const p of w.pieces) {
        if (!p.live) continue;
        p.life += dt;
        p.vel.y -= GRAV * dt;
        p.nd.position.addScaledVector(p.vel, dt);
        const f = w.floor, ahead = (p.nd.position.x - f.at.x) * Math.sin(f.h) + (p.nd.position.z - f.at.z) * Math.cos(f.h);
        p.nd.rotation.x += p.spin.x * dt;
        p.nd.rotation.y += p.spin.y * dt;
        p.nd.rotation.z += p.spin.z * dt;
        // it lands on whichever edge or corner is lowest (so a tile on its
        // edge stands taller than one lying flat), bounces, and falls flat
        _face.set(0, 0, 1).applyQuaternion(p.nd.quaternion);
        const fy = f.y + f.grade * ahead + 0.1 + this.reach * Math.sqrt(Math.max(0, 1 - _face.y * _face.y));
        // (only on the way down: knocked upward off the floor, it isn't slowed)
        if (p.nd.position.y < fy && p.vel.y <= 0) {
          p.nd.position.y = fy;
          p.vel.y = Math.abs(p.vel.y) * 0.3;
          p.vel.x *= 0.8; p.vel.z *= 0.8;
          p.spin.multiplyScalar(0.55);
          _flat.setFromUnitVectors(_face, _down.set(0, _face.y < 0 ? -1 : 1, 0)).multiply(p.nd.quaternion);
          p.nd.quaternion.slerp(_flat, Math.min(1, dt * 9));
        }
        if (p.life > 4.5) {
          const k = Math.max(0, 1 - (p.life - 4.5) / 0.6);
          p.nd.scale.setScalar(k);
          if (k === 0) p.live = false;
        }
      }
    }
    this.debrisRoot.updateMatrixWorld(true);
    for (const w of this.walls.values()) w.set.syncMatrices();

    // pads: pop up when revealed, chevrons stream forward, flash away when used
    for (const p of this.pads.values()) {
      if (!p.nd.visible) continue;
      p.mat.map.offset.y -= dt * 1.8;
      const age = t - p.t;
      let k = age < 0.5 ? 1 + 0.25 * Math.sin(age * Math.PI * 2) * (1 - age * 2) : 1;
      k *= Math.min(1, age * 3);
      p.mat.opacity = 0.75 + 0.25 * Math.sin(t * 8);
      p.halo.material.color.setHSL((t * 0.5) % 1, 1, 0.6);
      p.halo.material.opacity = 0.8 + 0.2 * Math.sin(t * 6);
      if (p.used) {
        const u = t - p.usedAt;
        k *= 1 + u * 1.5;
        p.mat.opacity = Math.max(0, 1 - u * 1.4);
        p.halo.material.opacity = p.mat.opacity;
        if (u > 0.8) p.nd.visible = false;
      } else if (this.sparkles) {
        this.sparkles.rise(p.nd.position, dt, 14, 1.6);
      }
      p.mesh.scale.set(k, k, 1);
      p.halo.scale.set(4.2 * k, 3.2 * k, 1);
    }
  }
}
