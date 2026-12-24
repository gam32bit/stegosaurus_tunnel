import * as THREE from 'three';
import { TileSet, SHAPES, PALETTE, TILE, kit, seeded } from './tiles.js';

// The wall of magnet tiles behind the pick-a-driver, pick-a-vehicle and
// pick-a-level screens. It stands between him and the level, and fills the screen.
// It clicks together out of loose tiles as the camera comes down from the title;
// and once he's picked a level it breaks apart, and there the level is.
//
//   build(sec)   put it up: tile by tile over `sec` seconds, or (0) at once
//   burst()      break it: a ripple from the middle, the tiles knocked away and
//                outward, to fall and shrink to nothing
//   clear()      no wall, no pieces
// up: it's standing, whole. (Then nothing behind it can be seen, and the game
// doesn't draw the level at all.)
const U = 2;                 // one tile edge (m)
const COLS = 28, ROWS = 14;  // how many tiles across and up (even: large squares are two)
const GRAV = 22;
const smooth = (x) => { const k = Math.min(1, Math.max(0, x)); return k * k * (3 - 2 * k); };

// Which tile goes where (pure data: the smoke test checks they fill it with no gap
// and no overlap). A quilt: large squares, squares, and squares cut corner to
// corner, no two neighbors alike. Each: { shape, x, y: its middle (tiles, from the
// middle of the bottom edge), turn (radians), color }.
export function quilt(cols = COLS, rows = ROWS, seed = 12) {
  const rand = seeded(seed), used = new Set(), color = new Map(), out = [];
  const colors = [...PALETTE, TILE.green];
  const pick = (cells, not) => {
    const near = new Set([not]);
    for (const [c, r] of cells) for (const [dc, dr] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1]]) near.add(color.get(`${c + dc},${r + dr}`));
    let k;
    do k = colors[(rand() * colors.length) | 0]; while (near.has(k));
    for (const [c, r] of cells) color.set(`${c},${r}`, k);
    return k;
  };
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    if (used.has(`${c},${r}`)) continue;
    const x = c - cols / 2, roll = rand();
    if (roll < 0.34 && c + 1 < cols && r + 1 < rows && !used.has(`${c + 1},${r}`)) {
      const cells = [[c, r], [c + 1, r], [c, r + 1], [c + 1, r + 1]];
      cells.forEach(([a, b]) => used.add(`${a},${b}`));
      out.push({ shape: 'big', x: x + 1, y: r + 1, turn: 0, color: pick(cells) });
    } else if (roll < 0.6) { // two corner triangles, cut one way or the other
      const k = rand() < 0.5 ? 0 : 0.5, a = pick([[c, r]]), b = pick([[c, r]], a);
      for (const [half, col] of [[0, a], [1, b]]) out.push({ shape: 'rt', x: x + 0.5, y: r + 0.5, turn: (k + half) * Math.PI, color: col });
    } else out.push({ shape: 'sq', x: x + 0.5, y: r + 0.5, turn: 0, color: pick([[c, r]]) });
  }
  return out;
}

export class Backdrop {
  // where: how far past the start line it stands (m); dim: how bright its tiles are
  // (1 = as bright as the creatures'), so whoever stands in front stands out
  constructor(scene, track, { where, dim }) {
    this.root = new THREE.Group();
    track.frame(where, this.root); // (x = left, so he sees the back of it; tiles look alike from both sides)
    scene.add(this.root);
    this.root.updateMatrixWorld(true);
    this.sets = { sq: new TileSet('sq', kit().solid.sq), big: new TileSet('big', kit().solid.big), rt: new TileSet('rt', kit().solid.rt) };
    const rand = seeded(4), m = new THREE.Matrix4();
    this.pieces = quilt().map((q) => {
      const nd = new THREE.Object3D(), pts = SHAPES[q.shape].pts;
      this.root.add(nd);
      // (a corner triangle turns about the middle of the square it's half of)
      const mid = q.shape === 'rt' ? [0.5, 0.5] : [0, 0];
      m.makeScale(U, U, 1).setPosition(-mid[0] * U, -mid[1] * U, 0);
      this.sets[q.shape].add(nd, m, new THREE.Color(q.color).multiplyScalar(dim));
      return { nd, home: new THREE.Vector3(q.x * U, q.y * U, 0), turn: q.turn, r: rand(), a: rand() * 2 - 1, b: rand() * 2 - 1, vel: new THREE.Vector3(), pts };
    });
    for (const s of Object.values(this.sets)) s.build(scene);
    this.onClick = null; // a tile snapped into place (for a sound): called a few times while it builds
    this.clear();
  }

  _show(on) { this.showing = on; for (const s of Object.values(this.sets)) s.mesh.visible = on; }
  _sync() { this.root.updateMatrixWorld(true); for (const s of Object.values(this.sets)) s.syncMatrices(); }
  _home(p) { p.nd.position.copy(p.home); p.nd.rotation.set(0, 0, p.turn); p.nd.scale.setScalar(1); }

  clear() { this.mode = 'off'; this._show(false); }

  get up() { return this.mode === 'up'; }

  build(sec = 0) {
    if (this.mode === 'up' || (this.mode === 'build' && sec)) return;
    this._show(true);
    this.t = 0; this.sec = sec; this.clicks = 0;
    this.mode = 'build';
    this.update(0);
  }

  burst() {
    if (this.mode !== 'up') return;
    this.mode = 'burst';
    this.t = 0;
    for (const p of this.pieces) {
      this._home(p);
      const out = Math.hypot(p.home.x, p.home.y - 3) || 1;
      p.at = out * 0.011; // the ripple
      p.vel.set((p.home.x / out) * (5 + 7 * p.r) + 2 * p.a, ((p.home.y - 3) / out) * 5 + 5 * p.r, 7 + 9 * p.r + 2 * p.b); // (+z: away from him)
      p.landed = 0;
    }
  }

  update(dt) {
    if (this.mode === 'off' || this.mode === 'up') return;
    this.t += dt;
    if (this.mode === 'build') {
      const FLY = 0.42, wide = Math.max(0.01, this.sec - FLY); // each tile takes FLY seconds to come in, the low ones first
      let whole = true;
      for (const p of this.pieces) {
        const at = wide * (0.72 * (p.home.y / (ROWS * U)) + 0.28 * p.r), k = this.sec ? smooth((this.t - at) / FLY) : 1, far = 1 - k;
        if (k < 1) whole = false;
        p.nd.position.set(p.home.x + 5 * p.a * far, p.home.y + 3 * p.b * far, -7 * far); // from in front of the wall, so nothing hides it
        p.nd.rotation.set(2.4 * p.b * far, 2.4 * p.a * far, p.turn + 1.5 * p.a * far);
        p.nd.scale.setScalar(Math.max(0.001, Math.min(1, k * 1.6)));
      }
      if (this.sec && this.clicks < 7 && this.t > FLY + (this.clicks * wide) / 7) { this.clicks++; if (this.onClick) this.onClick(); }
      if (whole) { this.mode = 'up'; for (const p of this.pieces) this._home(p); }
    } else {
      let any = false;
      for (const p of this.pieces) {
        const age = this.t - p.at;
        if (age <= 0) { any = true; continue; }
        const small = 1 - smooth((age - 0.75 - 0.4 * p.r) / 0.5);
        p.nd.scale.setScalar(Math.max(0.0001, small));
        if (small <= 0) continue;
        any = true;
        p.vel.y -= GRAV * dt;
        p.nd.position.addScaledVector(p.vel, dt);
        if (p.nd.position.y < 0.4 && p.vel.y < 0) { p.nd.position.y = 0.4; p.vel.y *= -0.35; p.vel.x *= 0.7; p.vel.z *= 0.7; }
        p.nd.rotation.x += (3 + 5 * p.r) * dt; // (they topple away from him)
        p.nd.rotation.y += 5 * p.a * dt;
        p.nd.rotation.z += 4 * p.b * dt;
      }
      if (!any) { this.clear(); return; }
    }
    this._sync();
  }

  // does it fill this camera's whole screen? (for the test: every corner of the
  // screen, and the middle of its top edge, must look at the wall or at the floor in front of it)
  fills(camera) {
    const v = new THREE.Vector3(), eye = new THREE.Vector3(), inv = this.root.matrixWorld.clone().invert();
    camera.updateMatrixWorld();
    eye.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(inv);
    let room = Infinity;
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 1], [-1, 0], [1, 0]]) {
      v.set(sx, sy, 0.5).unproject(camera).applyMatrix4(inv).sub(eye);
      if (v.z <= 0) return -Infinity;              // looking away from it
      const k = -eye.z / v.z, x = eye.x + v.x * k, y = eye.y + v.y * k;
      if (y < 0) { const f = -eye.y / v.y; room = Math.min(room, (COLS * U) / 2 - Math.abs(eye.x + v.x * f)); continue; }
      room = Math.min(room, (COLS * U) / 2 - Math.abs(x), ROWS * U - y);
    }
    return room; // how much wall is left past the edge of the screen, at the tightest corner (m; < 0 = it doesn't fill it)
  }
}
