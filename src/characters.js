import * as THREE from 'three';
import { bake } from './vehicles/bake.js';
import { canvasTex, shapes } from './vehicles/parts.js';

// The four drivers (references/…/guy, baby, baby_dylan, and the dog of
// farmanddog.zip), at the size they are next to the real toy trains:
//   guy   the man in green: a peg with a round head and shiny black hair
//   baby  the baby: a white peg with a yellow bib and a scalloped sun hat
//   boy   the building-block boy: brown hair, big eyes and freckles, a yellow
//         sweater with blue diamonds, red trousers — the one with arms and legs
//   dog   the dog: a black peg with a red collar, a white ball of a head with a
//         round muzzle, happy closed eyes and square folded ears
// (their names on the screen are in config.js, characters.names)
//
// The three pegs have no legs, so they walk the way he walks them by hand:
// waddling and hopping. The boy walks on his legs and swings his arms.
//
// A character does one thing after another from a little to-do list:
// walkTo(), hopTo(), wait(), then(). With nothing to do it stands and looks
// about, or cheers, or — once it's in a vehicle — sits.
//
// Local forward (the face) is +z, the same as the vehicles.

export const CHARACTERS = ['guy', 'baby', 'boy', 'dog'];

const smooth = (k) => k * k * (3 - 2 * k);
const clamp = THREE.MathUtils.clamp;
const DEG = Math.PI / 180;

// ---- shapes ------------------------------------------------------------------
const lathe = (pts, mat, seg = 32) => new THREE.Mesh(new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg), mat);

// a closed-up grid of points as a mesh: at(i, j) → [x, y, z]; it joins up
// round the i direction if `wrap`
function skin(ni, nj, wrap, at, mat) {
  const pos = [], idx = [], cols = wrap ? ni : ni + 1;
  for (let j = 0; j <= nj; j++) for (let i = 0; i < cols; i++) pos.push(...at(i / ni, j));
  for (let j = 0; j < nj; j++) for (let i = 0; i < ni; i++) {
    const a = j * cols + i, b = j * cols + ((i + 1) % cols), c = a + cols, d = b + cols;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return new THREE.Mesh(g, mat);
}

// hair and hats: a cap over a round head of radius r. a = the way it faces
// (0 = the front, ±π = the back); rim(a) = how far down it comes there (0 = the
// crown, π/2 = halfway down); bulge(a, v) = how much it swells (v: 0 crown … 1 rim)
function cap(r, rim, bulge, mat, ni = 64) {
  const rows = 14;
  return skin(ni, rows + 2, true, (u, j) => {
    const a = u * Math.PI * 2 > Math.PI ? u * Math.PI * 2 - Math.PI * 2 : u * Math.PI * 2;
    const v = Math.min(1, j / rows), th = Math.max(1e-3, v * rim(a));
    const R = r * (1 + bulge(a, v)) * (j <= rows ? 1 : j === rows + 1 ? 0.95 : 0.86); // the last rows tuck under: a thick edge
    return [R * Math.sin(th) * Math.sin(a), R * Math.cos(th), R * Math.sin(th) * Math.cos(a)];
  }, mat);
}

// The face, painted on the front of a round head. The picture is laid out in
// degrees from the middle of the face: d(x) right, d(y) up.
const PX = 512 / 108; // canvas pixels per degree
function face(r, skinMat, skinColor, paint) {
  const w = 512, h = Math.round(PX * 99), midY = h * 0.45;
  const map = canvasTex(w, h, (g) => {
    g.fillStyle = skinColor; g.fillRect(0, 0, w, h);
    g.lineCap = 'round'; g.lineJoin = 'round';
    const X = (x) => w / 2 + x * PX, Y = (y) => midY - y * PX;
    paint({
      g,
      dot: (x, y, rx, ry, color, turn = 0) => { g.fillStyle = color; g.beginPath(); g.ellipse(X(x), Y(y), rx * PX, ry * PX, turn, 0, Math.PI * 2); g.fill(); },
      line: (pts, width, color = '#15151a') => { g.strokeStyle = color; g.lineWidth = width * PX; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y)))); g.stroke(); },
      smile: (x, y, rad, from, to, width, color = '#15151a') => { g.strokeStyle = color; g.lineWidth = width * PX; g.beginPath(); g.arc(X(x), Y(y), rad * PX, from * DEG, to * DEG); g.stroke(); },
    });
  });
  const th0 = 90 * DEG - (midY / PX) * DEG;
  const m = skinMat.clone();
  m.color.set(0xffffff);
  m.map = map;
  return new THREE.Mesh(new THREE.SphereGeometry(r * 1.004, 36, 30, 36 * DEG, 108 * DEG, th0, 99 * DEG), m);
}

const plastic = (color, emissive = 0x000000, shininess = 60, specular = 0x555555) => new THREE.MeshPhongMaterial({ color, emissive, shininess, specular });

// ---- the man in green ----------------------------------------------------------
function buildGuy(parts) {
  const green = plastic(0x0fa877, 0x02281a), skinM = plastic(0xf3cdbb, 0x2a1c16, 30, 0x333333), hair = plastic(0x17171b, 0x050507, 90, 0x999999);
  parts.body.add(lathe([[0, 0], [0.105, 0], [0.113, 0.01], [0.113, 0.112], [0.15, 0.117], [0.157, 0.126], [0.157, 0.136], [0.149, 0.146],
    [0.148, 0.3], [0.145, 0.375], [0.134, 0.408], [0.11, 0.428], [0.07, 0.436], [0, 0.44]], green, 40));
  const H = parts.head;
  H.position.y = 0.56;
  H.add(new THREE.Mesh(new THREE.SphereGeometry(0.138, 36, 28), skinM));
  H.add(face(0.138, skinM, '#f3cdbb', ({ dot, line, smile, g }) => {
    for (const s of [-1, 1]) {
      dot(s * 16, 7, 5.2, 7.4, '#15151a');
      g.fillStyle = '#f3cdbb'; // the little wedge cut out of each eye
      const x = 256 + (s * 16 + 1) * PX, y = 0.45 * Math.round(PX * 99) - 8 * PX;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + 6 * PX, y - 5 * PX); g.lineTo(x + 6 * PX, y + 0.5 * PX); g.closePath(); g.fill();
      line([[s * 11, 18.5], [s * 17, 20.5], [s * 23, 18]], 1.3);
    }
    line([[0.5, 3], [-2.5, -5], [3, -4.2]], 1.4);
    smile(0, -6, 14.5, 28, 152, 1.9);
    smile(0, -15, 10, 58, 122, 1.4);
  }));
  // side-parted: high over the forehead, down to the ears and the nape
  const s01 = (a, b, x) => smooth(clamp((x - a) / (b - a), 0, 1));
  H.add(cap(0.148, (a) => (0.355 + 0.05 * Math.sin(a + 0.4) + 0.24 * s01(0.95, 1.35, Math.abs(a)) + 0.02 * s01(2, 3, Math.abs(a))) * Math.PI,
    (a, v) => 0.05 * Math.exp(-((a + 0.25) ** 2) / 0.5) * v - 0.035 * Math.exp(-((a - 0.62) ** 2) / 0.006) * s01(0.15, 0.6, v) + 0.012 * Math.sin(a * 9 + v * 3) * v * s01(0.9, 1.4, Math.abs(a)), hair));
  return { headY: 0.56, height: 0.71, half: 0.16 };
}

// ---- the baby --------------------------------------------------------------------
function buildBaby(parts) {
  const white = plastic(0xf4f4f0, 0x2a2a30), skinM = plastic(0xf0bdb4, 0x2a1614, 40, 0x444444), yellow = plastic(0xf7c80e, 0x382800), hat = plastic(0xe9f3ef, 0x222a2c, 70);
  const P = [[0, 0], [0.102, 0], [0.112, 0.01], [0.112, 0.108], [0.144, 0.11], [0.15, 0.12], [0.148, 0.15], [0.139, 0.195], [0.12, 0.24], [0.092, 0.275], [0.062, 0.292], [0, 0.296]];
  parts.body.add(lathe(P, white, 40));
  // the bib lies on the front, round-bottomed, with a band round the neck
  const at = (y) => { for (let i = 5; i < P.length; i++) if (P[i][1] >= y) { const [r0, y0] = P[i - 1], [r1, y1] = P[i]; return r0 + ((r1 - r0) * (y - y0)) / (y1 - y0); } return 0.06; };
  const half = 1.02;
  const bib = skin(28, 12, false, (u, j) => {
    const edge = j === 0 || j === 12 || u === 0 || u === 1;
    const a = (u * 2 - 1) * half, low = 0.262 - 0.112 * Math.sqrt(Math.max(0, 1 - (a / half) ** 2)), k = clamp((j - 1) / 10, 0, 1);
    const y = 0.286 + (low - 0.286) * k, r = at(y) + (edge ? -0.004 : 0.011);
    return [r * Math.sin(a), y + (edge ? 0 : 0.003), r * Math.cos(a)];
  }, yellow);
  yellow.side = THREE.DoubleSide;
  parts.body.add(bib);
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.013, 10, 30), yellow);
  band.rotation.x = Math.PI / 2; band.position.y = 0.291;
  parts.body.add(band);
  const H = parts.head;
  H.position.y = 0.4;
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.12, 36, 28), skinM);
  H.add(ball);
  H.add(face(0.12, skinM, '#f0bdb4', ({ dot, smile }) => {
    for (const s of [-1, 1]) { dot(s * 19, 4, 5, 5, '#15151a'); dot(s * 19 - 1.6, 5.8, 1.1, 1.1, '#ffffff'); }
    smile(0, -5, 11.5, 32, 148, 3.1);
  }));
  // the sun hat: eight petals, flaring out into a wavy brim, tipped back
  const petal = (a) => Math.cos(a * 8);
  const bonnet = cap(0.133, (a) => (0.485 - 0.05 * Math.cos(a) + 0.018 * petal(a)) * Math.PI,
    (a, v) => 0.2 * smooth(clamp((v - 0.66) / 0.34, 0, 1)) + 0.028 * petal(a) * v - 0.03 * (1 - Math.min(1, Math.abs(Math.sin(a * 4)) * 5)) * Math.min(1, v * 3) * (1 - v * 0.6), hat, 128);
  bonnet.scale.y = 1.4;
  bonnet.position.y = 0.006;
  bonnet.rotation.x = -0.14;
  H.add(bonnet);
  return { headY: 0.4, height: 0.59, half: 0.17 };
}

// ---- the building-block boy ----------------------------------------------------------
const sweaterArt = () => canvasTex(320, 256, (g) => {
  g.fillStyle = '#f3d312'; g.fillRect(0, 0, 320, 256);
  g.strokeStyle = '#17181d'; g.lineWidth = 7; g.lineJoin = 'round';
  g.fillStyle = '#ea4a1e'; // the collar: two round flaps
  for (const s of [-1, 1]) {
    g.beginPath(); g.moveTo(160 + s * 2, 62); g.bezierCurveTo(160 + s * 34, 54, 160 + s * 44, 34, 160 + s * 48, 12);
    g.bezierCurveTo(160 + s * 78, 10, 160 + s * 92, 34, 160 + s * 76, 58); g.bezierCurveTo(160 + s * 58, 86, 160 + s * 18, 84, 160 + s * 2, 62);
    g.closePath(); g.fill(); g.stroke();
  }
  g.fillStyle = '#1f86b8';
  const poly = (pts) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill(); g.stroke(); };
  for (const x of [-99, -33, 33, 99]) poly([[160 + x - 31, 170], [160 + x, 142], [160 + x + 31, 170], [160 + x, 198]]);
  for (const x of [-66, 0, 66]) { poly([[160 + x - 26, 112], [160 + x + 26, 112], [160 + x, 134]]); poly([[160 + x - 26, 230], [160 + x + 26, 230], [160 + x, 208]]); }
});

function buildBoy(parts) {
  const yellow = plastic(0xf3d312, 0x352c00), red = plastic(0xd81e16, 0x330402), skinM = plastic(0xf0a878, 0x2c1608, 40, 0x444444), hair = plastic(0xb0601c, 0x260f02, 80, 0x886644), dark = plastic(0xd68f5e, 0x201006, 20, 0x222222);
  const B = parts.body, { box } = shapes(B);
  box(0.29, 0.075, 0.17, red, 0, 0.225, 0, 0.02); // hips
  const T = new THREE.Shape([[-0.145, 0], [0.145, 0], [0.112, 0.205], [-0.112, 0.205]].map(([x, y]) => new THREE.Vector2(x, y)));
  const torso = new THREE.Mesh(new THREE.ExtrudeGeometry(T, { depth: 0.13, bevelEnabled: true, bevelSize: 0.018, bevelThickness: 0.018, bevelSegments: 4 }), yellow);
  torso.position.set(0, 0.262, -0.065);
  B.add(torso);
  const knit = yellow.clone(); knit.color.set(0xffffff); knit.map = sweaterArt();
  const front = new THREE.Shape([[-0.143, 0], [0.143, 0], [0.111, 0.203], [-0.111, 0.203]].map(([x, y]) => new THREE.Vector2(x, y)));
  const fg = new THREE.ShapeGeometry(front), uv = fg.attributes.uv; // (the picture stretched over the front)
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 0.3 + 0.5, uv.getY(i) / 0.205);
  const decal = new THREE.Mesh(fg, knit);
  decal.position.set(0, 0.263, 0.0845);
  B.add(decal);
  const { cyl } = shapes(B);
  cyl(0.05, 0.055, 0.05, yellow, 0, 0.49, 0, 'y', 20);

  // legs and arms swing on their own
  parts.legs = [-1, 1].map((s) => {
    const L = new THREE.Group();
    L.position.set(s * 0.074, 0.215, 0);
    const { box: b } = shapes(L);
    b(0.128, 0.2, 0.14, red, 0, -0.1, 0, 0.018);
    b(0.128, 0.085, 0.2, red, 0, -0.1725, 0.04, 0.03);
    B.add(L);
    return L;
  });
  parts.arms = [1, -1].map((s) => {
    const A = new THREE.Group();
    A.position.set(s * 0.128, 0.41, 0);
    const limb = (x0, y0, x1, y1, r) => {
      const len = Math.hypot(x1 - x0, y1 - y0);
      const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 6, 14), yellow);
      m.position.set((s * (x0 + x1)) / 2, (y0 + y1) / 2, 0);
      m.rotation.z = -s * Math.atan2(x1 - x0, y1 - y0);
      A.add(m);
    };
    limb(-0.01, 0, 0.06, 0.005, 0.034);
    limb(0.06, 0.005, 0.1, 0.05, 0.028);
    const hand = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.0165, 10, 22, Math.PI * 1.35), yellow);
    hand.position.set(s * 0.112, 0.103, 0);
    hand.rotation.z = Math.PI * 0.825; // the gap at the top
    hand.scale.z = 1.7;
    A.add(hand);
    A.userData.side = s;
    B.add(A);
    return A;
  });

  const H = parts.head;
  H.position.y = 0.6;
  const shape = [1.1, 0.86, 1.0];
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.125, 36, 28), skinM);
  ball.scale.set(...shape);
  H.add(ball);
  const f = face(0.125, skinM, '#f0a878', ({ dot, line, smile }) => {
    for (const s of [-1, 1]) {
      dot(s * 20, 3, 9.2, 11, '#ffffff');
      dot(s * 20 - 1.4, 3, 8, 10.4, '#15151a');
      dot(s * 20 - 3.6, 6.5, 2.2, 2.6, '#ffffff');
    }
    for (const [x, y] of [[-6, -1], [-2.5, 2], [1.5, 3], [5.5, 1.5], [2.5, -1], [6.5, -2.6]]) dot(x, y, 0.8, 0.8, '#7a3a12');
    line([[-4.5, -8], [-1.5, -5.4], [2, -5.4], [5, -8]], 1.3);
    smile(0, -10, 14, 30, 150, 1.7);
  });
  f.scale.set(...shape);
  H.add(f);
  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.03, 14, 10), dark);
    ear.position.set(s * 0.136, 0, 0); ear.scale.set(0.6, 1, 0.8);
    H.add(ear);
  }
  // a mop with a jagged fringe, combed in grooves
  const jag = (a) => 0.022 * Math.abs(((a * 3.2 + 10.3) % 1) * 2 - 1);
  const mop = cap(0.14, (a) => {
    const b = Math.abs(a), side = smooth(clamp((b - 0.95) / 0.35, 0, 1)), back = smooth(clamp((b - 1.75) / 0.5, 0, 1));
    return (0.4 + jag(a) * (1 - side) * 1.6 + 0.12 * side + 0.05 * back) * Math.PI;
  }, (a, v) => -0.035 * Math.max(0, Math.cos(a * 11 + v * 1.5)) ** 8 * smooth(clamp((v - 0.2) / 0.4, 0, 1)) + 0.03 * v, hair, 120);
  mop.scale.set(1.1, 0.93, 1.02);
  mop.position.y = 0.008;
  H.add(mop);
  return { headY: 0.6, height: 0.74, half: 0.25 };
}

// ---- the dog -------------------------------------------------------------------------
function buildDog(parts) {
  const black = plastic(0x1b1b20, 0x060608, 90, 0x999999), white = plastic(0xf3f0e6, 0x2c2a25, 50, 0x444444), red = plastic(0xe5231b, 0x380504);
  parts.body.add(lathe([[0, 0], [0.104, 0], [0.112, 0.008], [0.112, 0.098], [0.143, 0.102], [0.151, 0.112], [0.151, 0.262], [0.146, 0.292], [0.13, 0.312], [0.1, 0.32], [0, 0.322]], black, 40));
  // its collar: a ring with a bump every so often
  parts.body.add(lathe([[0.1, 0.318], [0.126, 0.318], [0.131, 0.323], [0.135, 0.355], [0.131, 0.362], [0.112, 0.362], [0.1, 0.345]], red, 40));
  for (let i = 0; i < 10; i++) {
    const a = ((i + 0.5) / 10) * Math.PI * 2, bump = new THREE.Mesh(new THREE.CapsuleGeometry(0.0115, 0.024, 4, 10), red);
    bump.position.set(0.133 * Math.sin(a), 0.34, 0.133 * Math.cos(a));
    parts.body.add(bump);
  }
  const H = parts.head, R = 0.15;
  H.position.y = 0.475;
  H.add(new THREE.Mesh(new THREE.SphereGeometry(R, 40, 30), white));
  H.add(face(R, white, '#f3f0e6', ({ smile }) => { for (const s of [-1, 1]) smile(s * 20, 27, 7.5, 192, 348, 3.4); }));
  // the muzzle: a fat round button, tipped down a little, its nose and smile printed on
  const M = 0.094, muzzle = lathe([[M, -0.06], [M, 0.008], [0.089, 0.026], [0.078, 0.039], [0.06, 0.047], [0.03, 0.051], [0, 0.052]], white.clone(), 40);
  const at = muzzle.geometry.attributes.position, uv = muzzle.geometry.attributes.uv;
  for (let i = 0; i < at.count; i++) uv.setXY(i, 0.5 + at.getX(i) / (2 * M), 0.5 - at.getZ(i) / (2 * M)); // laid flat on it, like a print
  muzzle.material.color.set(0xffffff);
  muzzle.material.map = canvasTex(256, 256, (g) => {
    const X = (x) => 128 + x * 128, Y = (y) => 128 - y * 128, ink = '#15151a';
    g.fillStyle = '#f3f0e6'; g.fillRect(0, 0, 256, 256);
    g.fillStyle = g.strokeStyle = ink; g.lineCap = 'round';
    g.beginPath(); g.ellipse(X(0), Y(0.32), 25, 19, 0, 0, Math.PI * 2); g.fill();
    g.lineWidth = 7; g.beginPath(); g.moveTo(X(0), Y(0.3)); g.lineTo(X(0), Y(-0.3)); g.stroke();
    g.lineWidth = 13;
    for (const s of [-1, 1]) {
      g.beginPath(); g.moveTo(X(0), Y(-0.3)); g.bezierCurveTo(X(s * 0.06), Y(-0.62), X(s * 0.46), Y(-0.62), X(s * 0.5), Y(-0.2)); g.stroke();
      for (const [x, y, r] of [[0.26, -0.12, 8], [0.46, -0.02, 5.5], [0.27, 0.12, 5.5]]) { g.beginPath(); g.arc(X(s * x), Y(y), r, 0, Math.PI * 2); g.fill(); }
    }
  });
  muzzle.rotation.x = Math.PI / 2 + 0.16;
  muzzle.position.set(0, -0.024, 0.118);
  H.add(muzzle);
  // the ears: one strip over the top of its head, up at each side and folded down
  // square. (a line through the middle of the strip, as thick as T and as deep as Z)
  const strip = (line, T, Z) => {
    const side = (k) => line.map(([x, y], i) => {
      const [ax, ay] = line[Math.max(0, i - 1)], [bx, by] = line[Math.min(line.length - 1, i + 1)], l = Math.hypot(bx - ax, by - ay);
      return new THREE.Vector2(x - ((by - ay) / l) * k * T * 0.5, y + ((bx - ax) / l) * k * T * 0.5);
    });
    const m = new THREE.Mesh(new THREE.ExtrudeGeometry(new THREE.Shape([...side(1), ...side(-1).reverse()]), { depth: Z - 0.012, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.004, bevelSegments: 3, curveSegments: 4 }), black);
    m.position.z = -Z / 2 + 0.006;
    return m;
  };
  const band = Array.from({ length: 13 }, (_, i) => { const a = ((i - 6) / 6) * 0.62; return [(R + 0.003) * Math.sin(a), (R + 0.003) * Math.cos(a)]; });
  H.add(strip(band, 0.014, 0.085));
  for (const s of [-1, 1]) {
    const ear = strip([[0.07, 0.112], [0.09, 0.158], [0.099, 0.175], [0.111, 0.186], [0.126, 0.188], [0.139, 0.18], [0.148, 0.166], [0.182, 0.074]].map(([x, y]) => [s * x, y]), 0.026, 0.112);
    H.add(ear);
  }
  return { headY: 0.475, height: 0.675, half: 0.2 };
}

const BUILD = { guy: buildGuy, baby: buildBaby, boy: buildBoy, dog: buildDog };

// ---- a character that moves ------------------------------------------------------------
export class Character {
  constructor(name, scene, cfg) {
    this.name = name;
    this.label = cfg.characters.names[name];
    this.scene = scene;
    this.c = cfg.characters;
    this.group = new THREE.Group();
    this.rig = new THREE.Group();   // squashes, stretches, tips and hops
    const parts = { body: new THREE.Group(), head: new THREE.Group(), arms: [], legs: [] };
    Object.assign(this, BUILD[name](parts)); // headY, height, half
    this.parts = parts;
    parts.body.add(parts.head);
    this.rig.add(parts.body);
    this.group.add(this.rig);
    // weld each part on its own, so the head, arms and legs can still move
    const loose = [parts.head, ...parts.arms, ...parts.legs];
    loose.forEach((p) => p.removeFromParent());
    [parts.body, ...loose].forEach(bake);
    loose.forEach((p) => parts.body.add(p));
    this.group.traverse((o) => { if (o.isMesh) o.renderOrder = 4; });
    scene.add(this.group);
    this.phase = Math.random() * 6;
    this.reset();
  }

  // forget everything: out of any vehicle, standing still
  reset() {
    this.getOut();
    this.todo = [];
    this.mode = 'idle'; // what it does with nothing on the list: idle | cheer | sit
    this.t = 0;
    this.gait = 'idle';
    this.step = 0;
    this.squash = 0; this.squashV = 0;
    this.whee = 0;      // 0..1: arms up, leaning back (a boost)
    this.arm = 0;       // 0..1: how far the arms are up
    this.hurry = 1;
    this.lookAt = null; // where to turn the head (a yaw, relative to the body), or null to look about
    this.rig.position.y = 0;
    this.rig.rotation.set(0, 0, 0);
  }

  place(pos, yaw = 0) {
    this.group.position.copy(pos);
    this.group.rotation.set(0, yaw, 0);
    return this;
  }

  get busy() { return this.todo.length > 0; }

  // ---- the to-do list ----
  _do(fn) { this.todo.push(fn); return this; } // fn(dt) returns true when it's done
  then(fn) { return this._do(() => { fn(); return true; }); }
  wait(sec) { let k = 0; return this._do((dt) => { this.gait = this.mode; return (k += dt) >= sec; }); }

  walkTo(pos, speed = this.c.walkSpeed) {
    const to = pos.clone();
    return this._do((dt) => {
      const p = this.group.position, dx = to.x - p.x, dz = to.z - p.z, d = Math.hypot(dx, dz), v = speed * this.hurry;
      if (d < 1e-3) return true;
      this._turn(Math.atan2(dx, dz), dt * 10 * this.hurry);
      const go = Math.min(d, v * dt);
      p.x += (dx / d) * go; p.z += (dz / d) * go;
      this.gait = 'walk';
      this.step += go;
      return go >= d - 1e-6;
    });
  }

  face(yaw, speed = 9) {
    return this._do((dt) => { this.gait = this.mode; return this._turn(yaw, dt * speed * this.hurry); });
  }

  // one big jump to a spot. `to` may be a function, for a spot that moves (a
  // seat). It crouches first, stretches in the air, and squashes as it lands.
  hopTo(to, { up = 0.9, dur = 0.6, crouch = 0.14, spin = 0, yaw = null, onLand = null } = {}) {
    const from = new THREE.Vector3(), at = new THREE.Vector3();
    let k = -crouch, y0 = 0;
    return this._do((dt) => {
      const speed = this.hurry;
      if (k < 0) {
        this.gait = 'crouch';
        k += dt * speed;
        if (yaw !== null) this._turn(yaw, dt * 12 * speed);
        if (k < 0) return false;
        from.copy(this.group.position); y0 = this.group.rotation.y;
      } else k += dt * speed;
      const u = Math.min(1, k / dur);
      at.copy(typeof to === 'function' ? to() : to);
      this.group.position.lerpVectors(from, at, u);
      this.group.position.y += 4 * up * u * (1 - u);
      if (spin) this.group.rotation.y = y0 + spin * smooth(u);
      this.gait = 'air';
      if (u < 1) return false;
      this.land();
      if (onLand) onLand();
      return true;
    });
  }

  land() { this.squashV = -3.4; }

  _turn(yaw, k) { // the short way round; true once it's there
    let d = (yaw - this.group.rotation.y) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    if (Math.abs(d) < 0.03) { this.group.rotation.y += d; return true; }
    this.group.rotation.y += d * Math.min(1, k);
    return false;
  }

  // ---- vehicles ----
  // where to stand (in the world) for the head to be in the vehicle's seat
  seatSpot(vehicle, out = new THREE.Vector3()) {
    vehicle.seat.updateWorldMatrix(true, false);
    return out.set(0, -this.headY, 0).applyMatrix4(vehicle.seat.matrixWorld);
  }

  // in it: from now on it goes wherever the vehicle's seat goes
  sitIn(vehicle) {
    this.vehicle = vehicle;
    vehicle.seat.add(this.group);
    this.group.position.set(0, -this.headY, 0);
    this.group.rotation.set(0, 0, 0);
    this.mode = 'sit';
  }

  // out again, onto the ground's own terms, exactly where it was
  getOut() {
    if (!this.vehicle) return;
    this.group.updateWorldMatrix(true, false);
    const p = new THREE.Vector3().setFromMatrixPosition(this.group.matrixWorld);
    const f = new THREE.Vector3(0, 0, 1).transformDirection(this.group.matrixWorld);
    this.scene.add(this.group);
    this.group.position.copy(p);
    this.group.rotation.set(0, Math.atan2(f.x, f.z), 0);
    this.vehicle = null;
    this.mode = 'idle';
  }

  // picked! a jump for joy with a full turn, then bouncing up and down
  react() {
    this.todo = [];
    this.mode = 'cheer';
    this.t = 0;
    this.group.position.y = 0;
    this.hopTo(this.group.position.clone(), { up: 0.4, dur: 0.5, crouch: 0.1, spin: Math.PI * 2 });
  }

  kick(k = 1) { this.squashV -= 1.5 * k; } // a tap: a little bounce in the seat
  hop() { if (!this.busy) this.hopTo(this.group.position.clone().setY(0), { up: 0.16, dur: 0.34, crouch: 0.08 }); } // "pick me!"

  update(dt) {
    this.t += dt;
    this.gait = this.mode;
    for (let left = 4; left > 0 && this.todo.length; left--) { // (an instant job hands straight on to the next)
      if (!this.todo[0](dt)) break;
      this.todo.shift();
    }
    const g = this.gait, t = this.t, c = this.c, { head, arms, legs } = this.parts;
    this.squashV += (-this.squash * 320 - this.squashV * 15) * dt;
    this.squash = clamp(this.squash + this.squashV * dt, -0.32, 0.25);
    let y = 0, roll = 0, tip = 0, sq = this.squash, arm = 0, swing = 0, sit = 0, turn = 0, wave = 0;
    if (g === 'walk') {
      const s = (this.step / c.stride) * Math.PI; // one step each half turn
      y = Math.abs(Math.sin(s)) * c.waddleUp;
      roll = Math.cos(s) * c.waddle * (legs.length ? 0.45 : 1);
      swing = Math.sin(s) * 0.75;
      tip = 0.06;
    } else if (g === 'crouch') { sq -= 0.16; arm = 0.1; }
    else if (g === 'air') { sq += 0.09; arm = 1; tip = 0.1; }
    else if (g === 'cheer') { // jump, jump, jump-and-turn; arms waving
      const beat = t / c.cheerBeat, n = Math.floor(beat) % 4, k = beat % 1;
      y = 4 * c.cheerUp * k * (1 - k) * (n === 3 ? 1.35 : 1);
      sq += 0.1 * Math.sin(k * Math.PI) - 0.13 * Math.max(0, 1 - k * 7) - 0.13 * Math.max(0, 1 - (1 - k) * 7);
      if (n === 3) turn = smooth(k) * Math.PI * 2;
      else roll = 0.13 * Math.sin(k * Math.PI) * (n % 2 ? 1 : -1);
      arm = 0.85; wave = 0.3 * Math.sin(t * 16);
    } else if (g === 'sit') {
      sit = 1;
      arm = this.whee; wave = 0.2 * this.whee * Math.sin(t * 18);
      tip = -0.16 * this.whee;
      roll = 0.07 * this.whee * Math.sin(t * 13);
    } else { sq += 0.012 * Math.sin(t * 2.6 + this.phase); }

    this.rig.position.y = y;
    this.rig.rotation.set(tip, turn, roll);
    this.rig.scale.set(1 - sq * 0.45, 1 + sq, 1 - sq * 0.45);
    const about = g === 'idle' ? 0.42 * Math.sin(t * 0.9 + this.phase) * Math.abs(Math.sin(t * 0.37 + this.phase)) : 0;
    const want = this.lookAt ?? about;
    head.rotation.y += (want - head.rotation.y) * Math.min(1, dt * 7);
    head.rotation.z = -roll * 0.5;
    this.arm += (arm - this.arm) * Math.min(1, dt * 12);
    arms.forEach((a) => { const s = a.userData.side; a.rotation.z = s * (-0.75 + 1.65 * this.arm + wave * s); a.rotation.x = -swing * s * 0.9; });
    legs.forEach((l, i) => { l.rotation.x = sit ? -1.35 : (i ? 1 : -1) * swing * 0.8; });
  }
}
