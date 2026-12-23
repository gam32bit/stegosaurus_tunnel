import * as THREE from 'three';

// The magnet-tile kit: the five pieces in the real set —
//   sq    the square
//   big   the large square (two squares across, with a cross pressed in)
//   tri   the equilateral triangle
//   rt    the corner triangle (half a square, cut corner to corner)
//   tall  the tall spire (a square's width across the bottom, two up each side)
// drawn the way the real ones look in the reference photos: a see-through
// tinted pane, a thicker and more solid rim, dark magnet strips set into the
// rim, and a faint shape pressed into the middle. The rim is most of what
// makes them read as tiles. All five share one edge length, so they fit
// together edge to edge like the real ones (see Tiler, below).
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
  // from the full set's photo: its two greens, and its deep blue
  green: 0x3fcf6e,
  mint: 0x8fe8bf,
  deep: 0x1d3fc4,
};
export const PALETTE = [TILE.yellow, TILE.orange, TILE.red, TILE.pink, TILE.purple, TILE.blue, TILE.teal, TILE.sky];

const SQRT3_2 = Math.sqrt(3) / 2;

// ---- the art -------------------------------------------------------------
const PX = 256;
const PANE = 'rgba(255,255,255,0.28)';
const RIM = 'rgba(255,255,255,0.95)';
const BEVEL = 'rgba(255,255,255,0.62)';
const MAGNET = 'rgba(18,18,24,0.92)';
const SOLID_PANE = 0.35; // how bright the middle of a solid tile is, next to its rim

function finishTexture(c) {
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// ---- the shapes, in tile units (1 = one edge), standing in the XY plane,
// facing +Z. Each sits the way it's easiest to stand it on something:
//   sq    1×1, centered on the origin
//   big   2×2, centered on the origin
//   tri   base along y=0 from x=−½ to ½, point up
//   rt    the square corner at the origin, legs along +x and +y
//   tall  base along y=0 from x=−½ to ½, point up (its two long sides are 2)
export const TALL_H = Math.sqrt(4 - 0.25); // how high the spire stands: 1.94 tiles
export const SHAPES = {
  sq: { pts: [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]], pad: 0, inner: 0.5, mag: [[0.2, 0.42], [0.58, 0.8]], magIn: 13 },
  big: { pts: [[-1, -1], [1, -1], [1, 1], [-1, 1]], pad: 0, cross: true, mag: [[0.2, 0.42], [0.58, 0.8]], magIn: 13 },
  tri: { pts: [[-0.5, 0], [0.5, 0], [0, SQRT3_2]], pad: 10, inner: 0.48, mag: [[0.24, 0.42], [0.58, 0.76]], magIn: 12 },
  rt: { pts: [[0, 0], [1, 0], [0, 1]], pad: 10, inner: 0.46, mag: [[0.24, 0.42], [0.58, 0.76]], magIn: 12 },
  tall: { pts: [[-0.5, 0], [0.5, 0], [0, TALL_H]], pad: 10, inner: 0.52, mag: [[0.24, 0.42], [0.58, 0.76]], magIn: 12 },
};

// where a shape's corners land on its canvas (PX canvas pixels per tile edge)
function layout(shape) {
  const { pts, pad } = SHAPES[shape];
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const x0 = Math.min(...xs), y1 = Math.max(...ys);
  const w = Math.ceil((Math.max(...xs) - x0) * PX + 2 * pad), h = Math.ceil((y1 - Math.min(...ys)) * PX + 2 * pad);
  const toPx = ([x, y]) => [(x - x0) * PX + pad, (y1 - y) * PX + pad];
  return { w, h, toPx, px: pts.map(toPx) };
}

// One drawing for every shape: pane, pressed-in shape, rim, magnets.
function tileArt(shape) {
  const S = SHAPES[shape], L = layout(shape);
  const c = document.createElement('canvas');
  c.width = L.w; c.height = L.h;
  const g = c.getContext('2d');
  const P = L.px, n = P.length;
  const path = (pts) => { g.beginPath(); g.moveTo(...pts[0]); for (let i = 1; i < pts.length; i++) g.lineTo(...pts[i]); g.closePath(); };
  const cx = P.reduce((a, p) => a + p[0], 0) / n, cy = P.reduce((a, p) => a + p[1], 0) / n;
  g.save();
  path(P);
  g.clip();
  g.fillStyle = PANE;
  g.fillRect(0, 0, L.w, L.h);
  g.strokeStyle = BEVEL;
  g.lineWidth = 6;
  if (S.cross) { // the large square: pressed in as four squares
    g.beginPath(); g.moveTo(cx, 0); g.lineTo(cx, L.h); g.moveTo(0, cy); g.lineTo(L.w, cy); g.stroke();
  } else { // the same shape, smaller, about the middle
    path(P.map(([x, y]) => [cx + (x - cx) * S.inner, cy + (y - cy) * S.inner]));
    g.stroke();
  }
  path(P); // the stroke is centered on the edge, so half of 52 shows inside
  g.strokeStyle = RIM;
  g.lineWidth = 52;
  g.stroke();
  // magnet strips sunk into the rim: two for every tile-length of edge
  g.strokeStyle = MAGNET;
  g.lineWidth = 8;
  for (let e = 0; e < n; e++) {
    const [ax, ay] = P[e], [bx, by] = P[(e + 1) % n];
    const len = Math.hypot(bx - ax, by - ay) / PX, spans = Math.max(1, Math.round(len));
    // inward normal (the shapes are convex, so toward the middle)
    let nx = -(by - ay), ny = bx - ax;
    if (nx * (cx - ax) + ny * (cy - ay) < 0) { nx = -nx; ny = -ny; }
    const nl = Math.hypot(nx, ny), ox = (nx / nl) * S.magIn, oy = (ny / nl) * S.magIn;
    for (let k = 0; k < spans; k++)
      for (const [t0, t1] of S.mag) {
        const a = (k + t0) / spans, b = (k + t1) / spans;
        g.beginPath();
        g.moveTo(ax + (bx - ax) * a + ox, ay + (by - ay) * a + oy);
        g.lineTo(ax + (bx - ax) * b + ox, ay + (by - ay) * b + oy);
        g.stroke();
      }
  }
  g.restore();
  return finishTexture(c);
}

function tileGeo(shape) {
  const { pts } = SHAPES[shape], L = layout(shape);
  const pos = [], uv = [], nrm = [];
  for (let i = 1; i < pts.length - 1; i++) // a fan: every shape here is convex
    for (const j of [0, i, i + 1]) {
      const [x, y] = pts[j], [px, py] = L.toPx(pts[j]);
      pos.push(x, y, 0); nrm.push(0, 0, 1); uv.push(px / L.w, 1 - py / L.h);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

let shared = null;
// Built lazily (needs a DOM canvas). One lit material per shape for the
// creatures, plus an unlit additive "glow" version for the gates.
export function kit() {
  if (shared) return shared;
  const art = {}, geo = {};
  for (const k of Object.keys(SHAPES)) { art[k] = tileArt(k); geo[k] = tileGeo(k); }
  const lit = {}, glow = {}, solid = {};
  for (const k of Object.keys(SHAPES)) {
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
    // the same tile with something dark right behind it: it looks just like one
    // over the dark floor, but nothing shows through. For the barn's floors and
    // road (a storey seen through a storey is a tangle) and its animals.
    solid[k] = new THREE.MeshLambertMaterial({ map: art[k], side: THREE.DoubleSide });
    solid[k].onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb = mix(diffuseColor.rgb * SOLID_PANE, diffuseColor.rgb, diffuseColor.a); diffuseColor.a = 1.0;'.replace('SOLID_PANE', SOLID_PANE.toFixed(2)))
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * 0.34;');
    };
    glow[k] = new THREE.MeshBasicMaterial({
      map: art[k], transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
  }
  shared = { art, geo, lit, glow, solid };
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

// ---- building with real tiles ---------------------------------------------
// A Tiler lays tiles edge to edge the way hands do: on a flat panel, in TILE
// UNITS (1 = one tile edge). There is no size argument anywhere — every tile
// comes out exactly the kit's size (`unit` meters per edge), so nothing built
// with it can be stretched or shrunk. (The smoke test checks every creature
// tile anyway.)
//
//   const P = tiler.panel(node, M, s)  // a panel: M (a Matrix4, turn + move,
//                                      // in meters) puts its (0, 0) on the node;
//                                      // its u runs along +x, v up +y, faces +z
//   P.sq(u, v, color)        square, lower-left corner at (u, v)
//   P.big(u, v, color)       large square, lower-left corner at (u, v)
//   P.tri(u, v, color)       triangle, base from (u, v) to (u+1, v), point up
//   P.triDown(u, v, color)   triangle, top edge from (u, v) to (u+1, v), point down
//   P.rt(u, v, corner, color) corner triangle filling half the square at (u, v);
//                            `corner` = where its square corner is: bl br tr tl
//   P.tall(u, v, color)      spire, base from (u, v) to (u+1, v), point up
//   P.diamond(u, v, color)   square turned 45°, standing on its bottom point (u, v)
// `s` (distance along the track) is only for the glow waves.
const _tq = new THREE.Quaternion(), _tz = new THREE.Vector3(0, 0, 1), _tp = new THREE.Vector3(), _ts = new THREE.Vector3();
export class Tiler {
  constructor(sets, unit) { this.sets = sets; this.unit = unit; }
  panel(node, M = new THREE.Matrix4(), s = 0) { return new Panel(this, node, M, s); }
}
const RT_CORNER = { bl: [0, 0, 0], br: [1, 0, 0.5], tr: [1, 1, 1], tl: [0, 1, 1.5] }; // offset u, v, turns of π
class Panel {
  constructor(tiler, node, M, s) { this.t = tiler; this.node = node; this.M = M; this.s = s; }
  at(s) { this.s = s; return this; }
  _add(shape, u, v, turn, color) {
    const T = this.t.unit;
    _tq.setFromAxisAngle(_tz, turn);
    const local = new THREE.Matrix4().compose(_tp.set(u * T, v * T, 0), _tq, _ts.set(T, T, 1));
    this.t.sets[shape].add(this.node, local.premultiply(this.M), color, this.s);
    return this;
  }
  sq(u, v, c) { return this._add('sq', u + 0.5, v + 0.5, 0, c); }
  big(u, v, c) { return this._add('big', u + 1, v + 1, 0, c); }
  tri(u, v, c) { return this._add('tri', u + 0.5, v, 0, c); }
  triDown(u, v, c) { return this._add('tri', u + 0.5, v, Math.PI, c); }
  tall(u, v, c) { return this._add('tall', u + 0.5, v, 0, c); }
  rt(u, v, corner, c) { const [du, dv, k] = RT_CORNER[corner]; return this._add('rt', u + du, v + dv, k * Math.PI, c); }
  diamond(u, v, c) { return this._add('sq', u, v + Math.SQRT1_2, Math.PI / 4, c); }
}

// a rigid Matrix4 (turn, then move) for panels: yaw about up, then roll about
// forward, then pitch about the side — the same order as place() above
export function pose({ x = 0, y = 0, z = 0, yaw = 0, roll = 0, pitch = 0 } = {}) {
  _e.set(pitch, yaw, roll, 'ZYX');
  _q.setFromEuler(_e);
  return new THREE.Matrix4().compose(_p.set(x, y, z), _q, _s.set(1, 1, 1));
}

// The same, from where the panel's corner (0, 0) sits and which way its u (along)
// and v (up) edges run, all in the node's meters.
const _N = new THREE.Vector3();
export function frameOf(origin, U, V) {
  _N.crossVectors(U, V);
  return new THREE.Matrix4().makeBasis(U, V, _N).setPosition(origin);
}
export const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
export const ALONG = v3(0, 0, 1), UP = v3(0, 1, 0), ACROSS = v3(1, 0, 0);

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
