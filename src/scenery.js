import * as THREE from 'three';
import { seeded } from './tiles.js';

// What's behind each level, instead of the dark: a jungle at sundown with volcanoes for
// the stegosaurus, rolling fields for the barn, and for the race track a day at the
// Derby, with the grandstand and its twin spires. All of it is simple shapes in flat
// colors, like cut-out paper, and duskier than real daylight: the tiles are see-through
// and the gates glow, and they'd fade away in front of anything bright.
//
// Two pieces for each level, drawn before everything else, one draw call apiece:
//   - the PANORAMA, all the way round: sky, hills, and whatever stands on them. It's
//     painted as if it were infinitely far off, so it moves with the camera and never
//     gets in the way of anything;
//   - the GROUND's markings (fields, ponds, mown stripes), flat on the floor.
// Everything far away fades into one color, `haze` (that's the fog), and so does the foot
// of the panorama: so there's no edge to be seen where the floor stops.
// The colors are in config.js (scenery). Directions here are in degrees: `az` is round to
// the left from the way he faces at the start, `el` is up from the horizon.
const D = THREE.MathUtils.degToRad, R = 60;
const at = (az, el) => [R * Math.sin(D(az)) * Math.cos(D(el)), R * Math.sin(D(el)), R * Math.cos(D(az)) * Math.cos(D(el))];
const mix = (a, b, k) => new THREE.Color(a).lerp(new THREE.Color(b), k);

// a pile of flat colored triangles, each painted over the ones before it
class Paper {
  constructor(place) { this.place = place; this.pos = []; this.col = []; }
  tri(pts, colors) { pts.forEach((p, i) => { this.pos.push(...this.place(...p)); const c = colors[i] ?? colors[0]; this.col.push(c.r, c.g, c.b); }); }
  quad(a, b, c, d, low, high = low) { this.tri([a, b, c], [low, low, high]); this.tri([a, c, d], [low, high, high]); } // (a, b: its foot)
  // any outline, [[az, el], …]; dx, dy, k: moved there and made k times as big (k < 0: facing the other way)
  shape(outline, color, dx = 0, dy = 0, k = 1) {
    const c = new THREE.Color(color), pts = outline.map(([x, y]) => new THREE.Vector2(dx + x * k, dy + y * Math.abs(k)));
    for (const t of THREE.ShapeUtils.triangulateShape(pts, [])) this.tri(t.map((i) => [pts[i].x, pts[i].y]), [c]);
  }
  box(x, y, w, h, color) { const c = new THREE.Color(color); this.quad([x - w / 2, y], [x + w / 2, y], [x + w / 2, y + h], [x - w / 2, y + h], c); }
  oval(x, y, rx, ry, color, n = 18) { this.shape(Array.from({ length: n }, (_, i) => [rx * Math.cos((i / n) * 2 * Math.PI), ry * Math.sin((i / n) * 2 * Math.PI)]), color, x, y); }
  // a line of hills or treetops all the way round: high(az) says how high; it melts into `foot` at the horizon
  ridge(high, top, foot, step = 1.5) {
    const a = new THREE.Color(foot), b = new THREE.Color(top);
    for (let az = 0; az < 360 - 1e-6; az += step) this.quad([az, 0], [az + step, 0], [az + step, high(az + step)], [az, high(az)], a, b);
  }
  mesh(material, order) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    const m = new THREE.Mesh(g, material);
    m.renderOrder = order;
    m.frustumCulled = false;
    return m;
  }
}

// hills that meet up with themselves after going all the way round
const waves = (seed, base, ...parts) => { const r = seeded(seed), ph = parts.map(() => r() * 6.28); return (az) => Math.max(0.1, parts.reduce((h, [times, high], i) => h + high * Math.sin(D(az) * times + ph[i]), base)); };

function sky(p, c) {
  const stops = [[-90, c.haze], [0, c.haze], [2.5, c.haze], [14, c.low], [38, c.mid], [90, c.top]].map(([el, k]) => [el, new THREE.Color(k)]);
  for (let i = 1; i < stops.length; i++) for (let az = 0; az < 360; az += 15)
    p.quad([az, stops[i - 1][0]], [az + 15, stops[i - 1][0]], [az + 15, stops[i][0]], [az, stops[i][0]], stops[i - 1][1], stops[i][1]);
}
const cloud = (p, az, el, k, color) => { for (const [x, y, r] of [[-3.4, 0, 1.5], [-1.4, 0.7, 2.1], [1.2, 0.9, 2.4], [3.5, 0.1, 1.6]]) p.oval(az + x * k, el + y * k, r * k * 1.25, r * k * 0.62, color); };

// ---- what's in each -----------------------------------------------------------------
const LONGNECK = [[-9, 0.9], [-5, 2.6], [-2.6, 3.7], [0.4, 3.9], [2.2, 3.4], [3.6, 5.2], [4.4, 7.9], [5.6, 8.5], [6.9, 8.1], [6.8, 7.6], [5.5, 7.4], [5, 5], [3.9, 2.2], [3.3, 1.5], [3.3, 0], [2.3, 0], [2.1, 1.4], [-1.2, 1.4], [-1.4, 0], [-2.4, 0], [-2.7, 1.8], [-5, 1.6]];
const FLYER = [[-3.2, 0.5], [-1.3, 0.75], [-0.3, 0.15], [0.35, 0.3], [0.8, 0.95], [0.75, 0.4], [1.8, 0.15], [0.7, 0], [0.4, -0.15], [1.1, -1.1], [-0.2, -0.35], [-0.9, -0.1]];
function palm(p, az, h, color) {
  p.shape([[-0.22, 0], [0.22, 0], [0.5, h], [0.25, h]], color, az, 0);
  for (const a of [-160, -125, -55, -20, 15, 165]) { const l = 2.3 * (h / 6), x = Math.cos(D(a)) * l, y = Math.sin(D(a)) * l * 0.55; p.shape([[0, 0], [x * 0.5 + 0.1, y * 0.35 + 0.62 * (h / 6)], [x, y], [x * 0.5, y * 0.4 + 0.12]], color, az + 0.37, h); }
}
function volcano(p, az, w, h, c) {
  const lip = w * 0.13;
  for (const [x, y, r] of [[0.2, 1.3, 1], [1.4, 3, 1.5], [3.2, 4.9, 2.1], [5.9, 6.6, 2.9]]) p.oval(az + x, h + y, r * 1.35, r * 0.85, c.smoke);
  p.shape([[-w, 0], [w, 0], [w * 0.52, h * 0.42], [lip, h], [lip * 0.4, h * 0.94], [-lip * 0.3, h * 0.97], [-lip, h], [-w * 0.45, h * 0.46]], c.rock, az);
  p.shape([[-lip, h], [-lip * 0.3, h * 0.97], [lip * 0.4, h * 0.94], [lip, h], [lip * 1.25, h * 0.86], [lip * 0.9, h * 0.62], [lip * 0.5, h * 0.8], [0, h * 0.5], [-lip * 0.4, h * 0.82], [-lip * 1.1, h * 0.7]], c.lava, az);
}
function jungle(p, c) {
  p.oval(-34, 5.2, 6.2, 6.2, c.sun, 36);
  volcano(p, 24, 17, 15, c); volcano(p, 151, 14, 11, c); volcano(p, 262, 15, 12, c);
  p.ridge(waves(3, 3.2, [3, 1], [7, 0.8], [13, 0.5]), mix(c.far, c.haze, 0.35), c.haze);
  for (const [az, k] of [[-13, 0.8], [96, -0.8], [104, -0.5], [205, 0.75], [306, -0.7]]) p.shape(LONGNECK, c.far, az, 1.1, k);
  for (const [az, el, k] of [[7, 22, 1.1], [-3, 26, 0.7], [118, 19, -1], [190, 24, 0.9], [290, 21, -1]]) p.shape(FLYER, c.far, az, el, k);
  const rand = seeded(8), trees = Array.from({ length: 72 }, (_, i) => [i * 5 + rand() * 3, 1 + rand() * 1.4, 2.4 + rand() * 2]); // round treetops…
  p.ridge(waves(4, 1.6, [5, 0.4], [11, 0.3]), c.near, mix(c.near, c.haze, 0.75));
  for (const [az, el, r] of trees) p.oval(az, el, r, r * 0.55, c.near, 12);
  for (let az = 4; az < 360; az += 17 + rand() * 12) palm(p, az, 4 + rand() * 3.4, c.near);            // …and palms standing up out of them
}
const roundTree = (p, az, el, k, leaf, trunk) => { p.box(az, el, 0.35 * k, 1.4 * k, trunk); p.oval(az, el + 2.2 * k, 1.35 * k, 1.5 * k, leaf, 14); };
function farm(p, c) {
  for (const [az, el, k] of [[16, 19, 1], [-22, 25, 0.8], [70, 17, 1.2], [128, 22, 0.9], [185, 18, 1.1], [240, 24, 1], [300, 19, 0.9]]) cloud(p, az, el, k, c.cloud);
  p.ridge(waves(5, 5.4, [2, 1.6], [5, 1.1]), mix(c.hill, c.haze, 0.62), c.haze);
  const mid = waves(6, 3.6, [3, 1.3], [4, 0.7]);
  p.ridge(mid, mix(c.hill, c.haze, 0.3), c.haze);
  // on the hills: a little farm with its silo, a windmill, trees
  for (const az of [33, 172, 283]) {
    const y = mid(az) - 0.7;
    p.box(az + 4.1, y, 1.7, 4.6, c.silo); p.oval(az + 4.1, y + 4.6, 0.85, 0.75, c.silo, 14);
    p.shape([[-2.5, 0], [2.5, 0], [2.5, 2.2], [1.6, 3.5], [0, 4.2], [-1.6, 3.5], [-2.5, 2.2]], c.shed, az, y);
    p.box(az, y, 1.5, 1.7, c.trim);
  }
  for (const az of [-14, 112, 224]) {
    const y = mid(az) - 0.4, h = 6;
    p.shape([[-0.85, 0], [-0.5, 0], [0, h], [0.5, 0], [0.85, 0], [0.16, h + 0.3], [-0.16, h + 0.3]], c.trim, az, y);
    for (let i = 0; i < 8; i++) { const a = (i / 8) * 2 * Math.PI + 0.2, t = 0.24; p.shape([[0.3 * Math.cos(a), 0.3 * Math.sin(a)], [1.9 * Math.cos(a - t), 1.9 * Math.sin(a - t)], [1.9 * Math.cos(a + t * 0.4), 1.9 * Math.sin(a + t * 0.4)]], c.trim, az, y + h + 0.2); }
  }
  const rand = seeded(9);
  for (let az = 0; az < 360; az += 9 + rand() * 14) roundTree(p, az, mid(az) - 0.5, 0.55 + rand() * 0.45, mix(c.tree, c.haze, 0.2), c.trunk);
  p.ridge(waves(7, 1.5, [4, 0.7], [7, 0.4]), c.hill, mix(c.hill, c.haze, 0.8));
}
function derby(p, c) {
  for (const [az, el, k] of [[20, 21, 1], [-30, 18, 1.2], [85, 22, 0.9], [150, 17, 1.1], [215, 23, 1], [285, 19, 1.1]]) cloud(p, az, el, k, c.cloud);
  p.ridge(waves(11, 3, [3, 0.7], [7, 0.5]), mix(c.tree, c.haze, 0.6), c.haze);
  const rand = seeded(10);
  for (let az = 0; az < 360; az += 4.5) p.oval(az + rand() * 2, 1.4 + rand(), 2.6 + rand(), 1.7 + rand() * 1.1, mix(c.tree, c.haze, 0.25), 12);
  // the grandstand: once ahead of him at the start (and all down the home straight), and a smaller one across the way
  const stand = (az, k) => {
    const b = (x, y, w, h, col) => p.box(az + x * k, y * k, w * k, h * k, col), s = (o, col, x = 0, y = 0) => p.shape(o, col, az + x * k, y * k, k);
    b(0, 0, 50, 6.2, c.wall);
    for (let i = 0; i < 3; i++) { b(0, 0.9 + i * 1.75, 48.6, 1.25, c.shade); for (let x = -23.7; x < 24; x += 0.82) b(x + rand() * 0.3, 1 + i * 1.75, 0.5, 0.5 + rand() * 0.35, c.crowd[(rand() * c.crowd.length) | 0]); }
    for (let x = -24.3; x <= 24.4; x += 5.4) b(x, 0.4, 0.4, 5.8, c.wall);
    s([[-26, 6.1], [26, 6.1], [23.5, 7.9], [-23.5, 7.9]], c.roof);
    for (const x of [-6.6, 6.6]) { // the twin spires
      b(x, 6.6, 3.1, 2.7, c.wall); b(x, 7.3, 0.9, 1.3, c.shade);
      s([[-2, 0], [2, 0], [0.75, 1.9], [0.18, 5.6], [-0.18, 5.6], [-0.75, 1.9]], c.roof, x, 9.2);
      b(x, 14.6, 0.14, 1.9, c.wall); s([[0, 0], [1.7, -0.45], [0, -0.95]], c.flag, x, 16.5);
    }
    for (let x = -21; x <= 21; x += 6) if (Math.abs(Math.abs(x) - 6.6) > 2) { b(x, 7.8, 0.12, 1.7, c.wall); s([[0, 0], [1.3, -0.35], [0, -0.75]], x % 4 ? c.flag : c.crowd[0], x, 9.5); }
  };
  stand(6, 1); stand(182, 0.62);
  // a hedge of roses, and the white rail in front of it, all the way round
  p.ridge(() => 1.05, c.hedge, mix(c.hedge, c.haze, 0.5), 4);
  for (let az = 0; az < 360; az += 1.3) p.oval(az + rand() * 0.8, 0.35 + rand() * 0.55, 0.2, 0.2, c.rose, 6);
}

// ---- the ground --------------------------------------------------------------------
// flat shapes on the floor, x (left) and z (ahead) in meters; keep(x, z, r) says whether
// a circle there is clear of the level
function fields(p, c, keep) { // a patchwork, every field in stripes
  const rand = seeded(14), W = 46, L = 62;
  for (let i = -9; i <= 9; i++) for (let j = -7; j <= 9; j++) {
    const x = i * W, z = j * L + 70, [a, b] = c.crops[(rand() * c.crops.length) | 0], along = rand() < 0.5, n = 8, w = W - 5, l = L - 5;
    if (!keep(x, z, Math.hypot(w, l) / 2)) continue;
    for (let k = 0; k < n; k++) p.box(x + (along ? (k - (n - 1) / 2) * (w / n) : 0), z + (along ? 0 : (k - (n - 1) / 2) * (l / n)) - (along ? l / 2 : l / n / 2), along ? w / n + 0.05 : w, along ? l : l / n + 0.05, k % 2 ? a : b);
  }
}
function clearings(p, c, keep) { // darker thickets, and ponds
  const rand = seeded(15);
  for (let i = 0; i < 130; i++) {
    const a = rand() * 2 * Math.PI, d = 40 + rand() * 420, x = Math.sin(a) * d, z = 100 + Math.cos(a) * d, r = 9 + rand() * 20, pond = i % 9 === 0;
    if (!keep(x, z, r * 1.4)) continue;
    const blob = Array.from({ length: 22 }, (_, k) => { const b = (k / 22) * 2 * Math.PI, q = r * (1 + 0.16 * Math.sin(3 * b + i) + 0.1 * Math.sin(5 * b)); return [q * 1.25 * Math.cos(b), q * Math.sin(b)]; });
    if (pond) p.shape(blob, c.shore, x, z, 1.16);
    p.shape(blob, pond ? c.water : i % 2 ? c.moss : c.fern, x, z);
  }
}
function turf(p, c, keep, track) { // mown in rings round the track, light and dark
  const m = track.marks, v = new THREE.Vector3(), N = 120, W = 11;
  for (let k = 0; k < 12; k++) for (let i = 0; i < N; i++) {
    const q = [[i, k], [i + 1, k], [i + 1, k + 1], [i, k + 1]].map(([a, b]) => { track.toWorld((a / N) * m.lap, -(12.5 + b * W), 0, v); return [v.x, v.z]; });
    p.quad(...q, new THREE.Color(k % 2 ? c.mown : c.grass));
  }
}
const KINDS = { stego: [jungle, clearings], barn: [farm, fields], oval: [derby, turf] };

let paint = null, chalk = null;
export function makeScenery(group, id, track, outline, cfg) {
  const c = cfg.scenery[id], [panorama, ground] = KINDS[id];
  paint ??= new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, depthTest: false, depthWrite: false, side: THREE.DoubleSide });
  // (the markings lie between the floor and the tiles lying on it: see the floor, in main.js)
  chalk ??= new THREE.MeshLambertMaterial({ vertexColors: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 4 });
  const far = new Paper(at);
  sky(far, c);
  panorama(far, c);
  const back = far.mesh(paint, -100);
  back.onBeforeRender = (r, s, camera) => back.matrixWorld.makeTranslation(camera.position.x, camera.position.y, camera.position.z); // always round the camera
  // clear of the road, and of the creature
  const taken = [...outline.map((q) => [q.x, q.z])];
  for (let s = -30; s < track.marks.end; s += 6) { const q = track.toWorld(s, 0, 0); taken.push([q.x, q.z]); }
  const keep = (x, z, r) => taken.every(([a, b]) => Math.hypot(a - x, b - z) > r + 9);
  const flat = new Paper((x, z) => [x, 0, z]);
  ground(flat, c, keep, track);
  const marks = flat.mesh(chalk, -50);
  // (which way up each triangle was cut doesn't matter, but the light has to know: + = this side up)
  const up = [], q = flat.pos;
  for (let i = 0; i < q.length; i += 9) { const y = Math.sign((q[i + 5] - q[i + 2]) * (q[i + 6] - q[i]) - (q[i + 3] - q[i]) * (q[i + 8] - q[i + 2])) || 1; up.push(0, y, 0, 0, y, 0, 0, y, 0); }
  marks.geometry.setAttribute('normal', new THREE.Float32BufferAttribute(up, 3));
  group.add(back, marks);
  return { haze: new THREE.Color(c.haze), floor: new THREE.Color(c.floor), back, marks };
}
