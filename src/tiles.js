import * as THREE from 'three';

// The magnet-tile kit. Every creature, gate and wall is built from just two
// pieces — the square and the equilateral triangle — drawn the way the real
// ones look in the reference photos: a see-through tinted pane, a thicker and
// more solid rim, dark magnet strips set into the rim, and a faint square
// pressed into the middle. The rim is most of what makes them read as tiles.
//
// The art is drawn once in white and tinted per tile, so hundreds of tiles of
// every color share ONE draw call per shape (THREE.InstancedMesh). Each tile is
// pinned to a "rig node" (a plain Object3D): move, scale or rotate the node and
// every tile on it follows — that is how the creature breathes, roars and
// opens its jaw without any per-tile bookkeeping.

// Colors picked off the photos (sRGB).
export const TILE = {
  yellow: 0xf7c531,
  orange: 0xf2871c,
  red: 0xe5412c,
  pink: 0xf27aaa,
  purple: 0x9a5cd8,
  blue: 0x3b6ee0,
  teal: 0x1eb3a4,
  sky: 0x6bc6ef,
  white: 0xf4f6ff,
};
export const PALETTE = [TILE.yellow, TILE.orange, TILE.red, TILE.pink, TILE.purple, TILE.blue, TILE.teal, TILE.sky];

const SQRT3_2 = Math.sqrt(3) / 2;

// ---- the art -------------------------------------------------------------
const PX = 256;
const PANE = 'rgba(255,255,255,0.28)';
const RIM = 'rgba(255,255,255,0.95)';
const BEVEL = 'rgba(255,255,255,0.62)';
const MAGNET = 'rgba(18,18,24,0.92)';

function finishTexture(c) {
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function squareArt() {
  const c = document.createElement('canvas');
  c.width = c.height = PX;
  const g = c.getContext('2d');
  g.fillStyle = PANE;
  g.fillRect(0, 0, PX, PX);
  g.strokeStyle = BEVEL; // the pressed-in square in the middle
  g.lineWidth = 6;
  g.strokeRect(64, 64, PX - 128, PX - 128);
  g.strokeStyle = RIM;
  g.lineWidth = 26;
  g.strokeRect(13, 13, PX - 26, PX - 26);
  // two magnet strips per edge, sunk into the rim
  g.fillStyle = MAGNET;
  for (const [a, b] of [[0.2, 0.42], [0.58, 0.8]]) {
    const x0 = a * PX, len = (b - a) * PX;
    g.fillRect(x0, 9, len, 8);              // top
    g.fillRect(x0, PX - 17, len, 8);        // bottom
    g.fillRect(9, x0, 8, len);              // left
    g.fillRect(PX - 17, x0, 8, len);        // right
  }
  return finishTexture(c);
}

// triangle corners on the canvas, matching the geometry's UVs below
const TRI_PTS = [[10, 236], [246, 236], [128, 236 - 236 * SQRT3_2]];
function triangleArt() {
  const c = document.createElement('canvas');
  c.width = c.height = PX;
  const g = c.getContext('2d');
  const path = (pts) => { g.beginPath(); g.moveTo(...pts[0]); g.lineTo(...pts[1]); g.lineTo(...pts[2]); g.closePath(); };
  g.save();
  path(TRI_PTS);
  g.clip();
  g.fillStyle = PANE;
  g.fillRect(0, 0, PX, PX);
  // pressed-in triangle, 50% size about the centroid
  const cx = (TRI_PTS[0][0] + TRI_PTS[1][0] + TRI_PTS[2][0]) / 3;
  const cy = (TRI_PTS[0][1] + TRI_PTS[1][1] + TRI_PTS[2][1]) / 3;
  path(TRI_PTS.map(([x, y]) => [cx + (x - cx) * 0.48, cy + (y - cy) * 0.48]));
  g.strokeStyle = BEVEL;
  g.lineWidth = 6;
  g.stroke();
  path(TRI_PTS); // the stroke is centered on the edge, so half of 52 shows inside
  g.strokeStyle = RIM;
  g.lineWidth = 52;
  g.stroke();
  // magnet strips along each edge, inset into the rim
  g.strokeStyle = MAGNET;
  g.lineWidth = 8;
  for (let e = 0; e < 3; e++) {
    const [ax, ay] = TRI_PTS[e], [bx, by] = TRI_PTS[(e + 1) % 3];
    const nx = cx - (ax + bx) / 2, ny = cy - (ay + by) / 2;
    const nl = Math.hypot(nx, ny);
    const ox = (nx / nl) * 12, oy = (ny / nl) * 12;
    for (const [t0, t1] of [[0.24, 0.42], [0.58, 0.76]]) {
      g.beginPath();
      g.moveTo(ax + (bx - ax) * t0 + ox, ay + (by - ay) * t0 + oy);
      g.lineTo(ax + (bx - ax) * t1 + ox, ay + (by - ay) * t1 + oy);
      g.stroke();
    }
  }
  g.restore();
  return finishTexture(c);
}

// ---- the shapes (unit size, standing in the XY plane, facing +Z) ----------
// Square: 1×1 centered on the origin. Triangle: side 1, base on y=0 centered
// on x=0, point up at y=√3/2 — so a triangle "stands" on whatever it's put on.
function squareGeo() { return new THREE.PlaneGeometry(1, 1); }
function triangleGeo() {
  const g = new THREE.BufferGeometry();
  const P = [-0.5, 0, 0, 0.5, 0, 0, 0, SQRT3_2, 0];
  const uv = TRI_PTS.flatMap(([x, y]) => [x / PX, 1 - y / PX]);
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

let shared = null;
// Built lazily (needs a DOM canvas). One lit material per shape for the
// creatures, plus an unlit additive "glow" version for the gates.
export function kit() {
  if (shared) return shared;
  const art = { sq: squareArt(), tri: triangleArt() };
  const geo = { sq: squareGeo(), tri: triangleGeo() };
  const lit = {}, glow = {};
  for (const k of ['sq', 'tri']) {
    lit[k] = new THREE.MeshLambertMaterial({
      map: art[k], transparent: true, depthWrite: false, side: THREE.DoubleSide,
    });
    // Translucent plastic catches the room light and glows its own color even
    // in the dark: add a share of each tile's own tint back as emission. The
    // tint lives per instance, so this is spliced into the shader rather than
    // set with the material's single emissive color.
    lit[k].onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * 0.34;');
    };
    glow[k] = new THREE.MeshBasicMaterial({
      map: art[k], transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
  }
  shared = { art, geo, lit, glow };
  return shared;
}

// ---- a batch of tiles of one shape --------------------------------------
const _m = new THREE.Matrix4();
const _c = new THREE.Color();

export class TileSet {
  constructor(shape, material = null) {
    this.shape = shape;
    this.material = material;
    this.tiles = []; // { node, local, base: Color, glow, hue }
    this.mesh = null;
  }

  // local: where the tile sits on its node (a Matrix4 — see place() below);
  // s: roughly where along the track it is, for glow waves
  add(node, local, color, s = 0) {
    this.tiles.push({ node, local: local.clone(), base: new THREE.Color(color), glow: 0, tint: null, s });
    return this.tiles.length - 1;
  }

  build(parent) {
    const K = kit();
    this.mesh = new THREE.InstancedMesh(K.geo[this.shape], this.material ?? K.lit[this.shape], Math.max(1, this.tiles.length));
    this.mesh.count = this.tiles.length;
    this.mesh.frustumCulled = false; // tiles move; a stale bounding sphere would cull live ones
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.tiles.forEach((t, i) => this.mesh.setColorAt(i, t.base));
    if (this.mesh.instanceColor) this.mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    parent.add(this.mesh);
    this.syncMatrices();
    return this.mesh;
  }

  // call after moving any rig node (nodes must have fresh matrixWorld)
  syncMatrices() {
    const t = this.tiles;
    for (let i = 0; i < t.length; i++) {
      _m.multiplyMatrices(t[i].node.matrixWorld, t[i].local);
      this.mesh.setMatrixAt(i, _m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  // per-tile color: base tint, washed toward `tint` (default white) by glow 0..1
  syncColors() {
    const t = this.tiles;
    for (let i = 0; i < t.length; i++) {
      const g = t[i].glow;
      _c.copy(t[i].base);
      if (g > 0) _c.lerp(t[i].tint ?? WHITE, Math.min(1, g));
      this.mesh.setColorAt(i, _c);
    }
    this.mesh.instanceColor.needsUpdate = true;
  }
}
const WHITE = new THREE.Color(0xffffff);

// Builds a tile's local matrix: sized, then turned — pitch about the side
// axis first, then yaw about up, then roll about the forward axis (all about
// the node's own axes) — then moved. E.g. a wall: yaw 90° stands the tile
// along the track, roll leans it in; a floor tile: pitch −90° lays it flat.
const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
export function place({ x = 0, y = 0, z = 0, size = 1, sx = 1, sy = 1, yaw = 0, roll = 0, pitch = 0 } = {}) {
  _e.set(pitch, yaw, roll, 'ZYX');
  _q.setFromEuler(_e);
  return new THREE.Matrix4().compose(_p.set(x, y, z), _q, _s.set(size * sx, size * sy, 1));
}

// A small deterministic random source so the creature is the same every ride.
export function seeded(seed = 7) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Picks palette colors so neighbours never match (like a hand-built tunnel).
// Optionally from just some of the colors (a "family").
export const WARM = [TILE.yellow, TILE.orange, TILE.red, TILE.pink];
export const COOL = [TILE.blue, TILE.teal, TILE.sky, TILE.purple];
export function colorPicker(rand, palette = PALETTE) {
  let last = [];
  return (avoid = []) => {
    let c;
    if (avoid.length >= palette.length - 1) avoid = avoid.slice(0, palette.length - 2);
    do c = palette[(rand() * palette.length) | 0];
    while (avoid.includes(c) || last.includes(c));
    last = [c];
    return c;
  };
}
