import * as THREE from 'three';
import { sculpt, toyMaterial, smin, minus, egg, limb, len } from '../sculpt.js';

// The toy farm: the farmer, the hen, the pig, the cow and the horse
// (references/farmanddog.zip), sculpted (sculpt.js) to match the photos. They live in
// the barn (barn.js), and the horses run on the race track (oval.js).
//
// Like the real ones each is a single piece of plastic: nothing on it bends, so it
// moves the way a hand moves it — it hops, rocks and turns.
//
// Sizes below are shares of the toy's height: each stands 1 tall on y = 0, facing
// +z, its middle at x = z = 0; +x is its own left. makeToy() blows it up.

const { abs, min, max, sin, cos, atan2, exp } = Math;
const seam = (a, b) => smin(a, b, 0.022);              // two parts that meet in a crease
const near = (f, by = 0.006) => (...p) => f(...p) - by; // a part, for painting: out to its seam

// eyes as they're painted on all of them: a dark upright oval with a white dot, and
// a brow over it, higher at its inner end. x, y, z: about where the left one is;
// turn: how far round to the side it looks
const eyes = (x, y, z, { r = [0.021, 0.031], brow = 0.06, turn = 0, color = 0x1c1412 } = {}) => [1, -1].flatMap((s) => {
  const at = [s * x, y, z], t = s * turn;
  return [
    { color, at, turn: t, oval: r },
    { color: 0xffffff, at, turn: t, area: [[-0.3, 0.62], [0.05, 0.75], [0.12, 0.42], [-0.2, 0.25]].map(([u, v]) => [u * r[0], v * r[1]]) },
    { color, at, turn: t, line: [[-s * r[0] * 0.95, brow * 1.04], [-s * r[0] * 0.2, brow * 1.13], [s * r[0] * 0.7, brow * 1.06], [s * r[0] * 1.5, brow * 0.82]], width: [0.006, 0.0125, 0.011, 0.004], step: 0.006 },
  ];
});

const STRAP = 0x1c86c9, RING = 0.6; // the horse's bridle, and how dark the middle of its rings is next to it
const COAT = 0xf2b377, BLANKET = 0xf2b277; // (a racehorse's blanket: the plain horse has one too, but it's the color of the horse)

const KINDS = {
  // ---- the pig: an egg with a face, big ears, a red snout and red feet
  pig() {
    const ear = (ax, y, z) => { // a leaf, cupped to the front, its tip bent over
      const u = (ax - 0.32) * 0.766 + (y - 0.845) * 0.643, v = (y - 0.845) * 0.766 - (ax - 0.32) * 0.643;
      const d = smin(egg(u, v, z - 0.05, 0.17, 0.088, 0.05), limb(ax, y, z, 0.4, 0.915, 0.06, 0.475, 0.945, 0.1, 0.055, 0.03), 0.06);
      return minus(d, egg(u + 0.005, v - 0.005, z - 0.12, 0.145, 0.066, 0.06), 0.025);
    };
    const snout = (x, y, z) => { // a tilted plug, wider at the bottom, its edge rounded
      const zz = (z - 0.405) * 0.96 + (y - 0.53) * 0.28, yy = (y - 0.53) * 0.96 - (z - 0.405) * 0.28, w = 0.128 - 0.3 * max(-0.1, min(0.1, yy));
      const a = (len(x / w, yy / 0.118) - 1) * 0.115 + 0.03, b = abs(zz) - 0.045;
      return len(max(0, a), max(0, b)) - 0.03 + min(0, max(a, b));
    };
    const shape = (x, y, z) => {
      const ax = abs(x);
      let d = egg(x, y - 0.4, z + 0.12, 0.335, 0.33, 0.4);
      d = smin(d, egg(x, y - 0.6, z - 0.08, 0.265, 0.245, 0.27), 0.18);
      d = smin(d, limb(ax, y, z, 0.14, 0.06, 0.12, 0.15, 0.25, 0.08, 0.125, 0.14), 0.05);
      d = smin(d, limb(ax, y, z, 0.155, 0.06, -0.31, 0.16, 0.25, -0.26, 0.125, 0.14), 0.05);
      d = smin(d, ear(ax, y, z), 0.03);
      d = smin(d, limb(x, y, z, 0.03, 0.82, 0.08, 0.045, 0.905, 0.1, 0.038, 0.024), 0.02);
      d = smin(d, limb(x, y, z, -0.035, 0.82, 0.08, -0.05, 0.875, 0.1, 0.036, 0.022), 0.02);
      d = smin(d, egg(ax - 0.165, y - 0.465, z - 0.27, 0.05, 0.03, 0.05), 0.05); // the cheeks its smile ends in
      // the curl of a tail, lying on its rump
      d = smin(d, limb(x, y, z, 0, 0.58, -0.47, 0.035, 0.52, -0.505, 0.034, 0.028), 0.015);
      d = smin(d, limb(x, y, z, 0.035, 0.52, -0.505, -0.01, 0.44, -0.52, 0.028, 0.022), 0.012);
      d = smin(d, limb(x, y, z, -0.01, 0.44, -0.52, 0.03, 0.36, -0.52, 0.022, 0.016), 0.012);
      return max(seam(d, snout(x, y, z)), -y);
    };
    const red = 0xd32436;
    return {
      shape, box: [[-0.53, -0.03, -0.6], [0.53, 1.02, 0.52]], cell: 0.028, color: 0xf3a077,
      paint: [[red, (x, y) => y - 0.095], [red, near(snout)]],
      decals: [
        ...eyes(0.125, 0.69, 0.31, { r: [0.025, 0.035], brow: 0.068, turn: 0.3 }),
        ...[1, -1].map((s) => ({ color: 0xa3152a, at: [s * 0.048, 0.535, 0.49], oval: [0.015, 0.02, s * 0.3] })),
        ...[1, -1].map((s) => ({ color: 0xd57a55, at: [s * 0.185, 0.47, 0.29], turn: s * 0.55, line: [[-s * 0.055, -0.028], [0, -0.022], [s * 0.035, 0.012]], width: [0.004, 0.012, 0.004] })),
      ],
    };
  },

  // ---- the cow: white, a big brown muzzle, a black mop, a yellow bell. Its head is
  // turned a little to its left, like the real one's
  cow() {
    const A = 0.42, ca = cos(A), sa = sin(A), PZ = 0.1; // the head turns about here
    const hx = (x, z) => x * ca - (z - PZ) * sa, hz = (x, z) => x * sa + (z - PZ) * ca + PZ;
    const muzzle = (x, y, z) => egg(x, y - 0.545 - 0.022 * cos(x * 10), z - 0.4, 0.225, 0.11, 0.14);
    const horn = (ax, y, z) => smin(limb(ax, y, z, 0.165, 0.81, 0.14, 0.225, 0.89, 0.14, 0.062, 0.05), limb(ax, y, z, 0.225, 0.89, 0.14, 0.245, 0.97, 0.14, 0.05, 0.026), 0.04);
    const LOCKS = [[-0.095, 0.83, 0.33], [0, 0.815, 0.36], [0.085, 0.83, 0.34], [-0.14, 0.87, 0.25], [0.14, 0.87, 0.25]], SPIKES = [[-0.08, 0.22], [0.01, 0.19], [0.09, 0.22], [-0.035, 0.28], [0.055, 0.29]];
    const mop = (x, y, z) => {
      const rough = egg(x, y - 0.87, z - 0.24, 0.2, 0.14, 0.2);
      if (rough > 0.1) return rough;
      let d = egg(x, y - 0.865, z - 0.24, 0.15, 0.075, 0.14);
      for (const [px, py, pz] of LOCKS) d = smin(d, egg(x - px, y - py, z - pz, 0.046, 0.066, 0.055), 0.012);
      for (const [px, pz] of SPIKES) d = smin(d, limb(x, y, z, px, 0.9, pz, px * 1.15, 0.955, pz - 0.03, 0.04, 0.022), 0.014);
      return d;
    };
    const skull = (x, y, z) => smin(egg(x, y - 0.69, z - 0.19, 0.22, 0.2, 0.2), egg(x, y - 0.61, z - 0.28, 0.19, 0.13, 0.13), 0.08);
    const ear = (ax, y, z) => { const u = (ax - 0.32) * 0.94 + (y - 0.765) * 0.342, v = (y - 0.765) * 0.94 - (ax - 0.32) * 0.342; return minus(egg(u, v, z - 0.1, 0.14, 0.068, 0.045), egg(u - 0.015, v, z - 0.155, 0.11, 0.046, 0.05), 0.02); };
    const trunk = (x, y, z) => {
      const ax = abs(x);
      let d = egg(x, y - 0.43, z + 0.16, 0.235, 0.215, 0.33);
      d = smin(d, limb(x, y, z, 0, 0.36, -0.02, 0, 0.66, 0.14, 0.215, 0.17), 0.1);
      d = smin(d, limb(ax, y, z, 0.12, 0.05, 0.09, 0.115, 0.34, 0.03, 0.13, 0.125), 0.07);
      return smin(d, limb(ax, y, z, 0.13, 0.05, -0.36, 0.115, 0.34, -0.31, 0.125, 0.13), 0.07);
    };
    const bell = (x, y, z) => { const h = max(0, min(1, (0.4 - y) / 0.15)), r = 0.034 + 0.05 * h * h; return max(len(x, (z - 0.225 - 0.04 * h) * 1.2) - r, abs(y - 0.325) - 0.07); };
    const shape = (x, y, z) => {
      const X = hx(x, z), Z = hz(x, z), AX = abs(X);
      let d = smin(trunk(x, y, z), limb(x, y, z, 0.01, 0.57, -0.47, 0, 0.36, -0.5, 0.022, 0.024), 0.02); // the tail, and its tuft
      d = smin(d, egg(x, y - 0.29, z + 0.51, 0.036, 0.055, 0.03), 0.02);
      d = seam(d, bell(x, y, z));
      d = smin(d, skull(X, y, Z), 0.04);
      d = smin(d, ear(AX, y, Z), 0.03);
      return max(seam(seam(seam(d, muzzle(X, y, Z)), horn(AX, y, Z)), mop(X, y, Z)), -y);
    };
    const spin = (p) => [p[0] * ca + (p[2] - PZ) * sa, p[1], -p[0] * sa + (p[2] - PZ) * ca + PZ];
    const onHead = (list) => list.map((D) => ({ ...D, at: spin(D.at), turn: (D.turn ?? 0) + A }));
    const H = (f) => near((x, y, z) => f(hx(x, z), y, hz(x, z))), brown = 0xb1694a, dark = 0x3a3736, yellow = 0xf3cf1d;
    return {
      shape, box: [[-0.46, -0.03, -0.58], [0.46, 1.02, 0.6]], cell: 0.0245, color: 0xf6f4f2,
      paint: [[0x6e6a66, (x, y, z) => y - 0.085 - 0.02 * cos(x * 12) - 0.015 * cos(z * 14)],
        [yellow, near(bell)],
        [brown, H(muzzle)], [brown, H((x, y, z) => horn(abs(x), y, z))], [dark, H(mop)]],
      decals: [
        ...onHead([
          { color: 0x85888a, at: [0.115, 0.735, 0.355], turn: 0.35, oval: [0.062, 0.08, -0.1] }, // the patch round one eye
          ...eyes(0.105, 0.715, 0.36, { brow: 0.058, turn: 0.35 }),
          ...[1, -1].map((s) => ({ color: 0x8f5038, at: [s * 0.085, 0.575, 0.53], turn: s * 0.2, oval: [0.021, 0.013, s * 0.5] })),
          { color: 0x8a4c35, at: [0, 0.49, 0.5], line: [[-0.15, 0.03], [-0.08, 0.004], [0, -0.002], [0.08, 0.004], [0.15, 0.03]], width: [0.004, 0.009, 0.009, 0.009, 0.004] },
        ]),
        { color: yellow, lift: 0.008, width: 0.042, wrap: Array.from({ length: 17 }, (_, i) => { const a = ((i - 8) / 8) * Math.PI; return [0.24 * sin(a), 0.53 - 0.15 * cos(a), 0.03 + 0.2 * cos(a)]; }) }, // its collar
        // its spots, on both flanks
        ...[1, -1].flatMap((s) => [[-0.17, 0.42, [0.05, 0.1, s * 0.25]], [-0.29, 0.52, [0.042, 0.06, -s * 0.3]], [-0.34, 0.36, [0.036, 0.055, s * 0.5]]]
          .map(([z, y, oval]) => ({ color: dark, at: [s * 0.24, y, z], turn: s * 1.5708, oval }))),
      ],
    };
  },

  // ---- the horse: honey-colored, a brown mane and tail, a blue bridle. look: how far its head is turned to its left (radians)
  horse({ look = 0 } = {}) {
    const strap = STRAP;
    const ca = cos(look), sa = sin(look), PZ = 0.02;
    const hx = (x, z) => x * ca - (z - PZ) * sa, hz = (x, z) => x * sa + (z - PZ) * ca + PZ;
    const head = (x, y, z) => smin(egg(x, y - 0.745, z - 0.2, 0.17, 0.18, 0.185), egg(x, y - 0.6, z - 0.37, 0.155, 0.122, 0.145), 0.06);
    const mane = (x, y, z) => { // a thick crest from between the ears down the back of the neck
      const rough = limb(x, y, z, 0, 0.88, 0.2, 0.02, 0.58, -0.14, 0.17, 0.12);
      if (rough > 0.1) return rough;
      let d = limb(x, y, z, 0, 0.9, 0.12, 0, 0.8, -0.03, 0.092, 0.095);
      d = smin(d, limb(x, y, z, 0, 0.8, -0.03, 0, 0.62, -0.13, 0.095, 0.075), 0.03);
      d = smin(d, limb(x, y, z, 0.02, 0.62, -0.13, 0.035, 0.52, -0.17, 0.07, 0.036), 0.03);
      // the forelock, falling over its forehead in three locks
      d = smin(d, limb(x, y, z, 0, 0.9, 0.18, 0, 0.88, 0.29, 0.095, 0.07), 0.02);
      d = smin(d, limb(x, y, z, 0.01, 0.88, 0.3, 0.035, 0.79, 0.365, 0.06, 0.026), 0.012);
      d = smin(d, limb(x, y, z, -0.04, 0.88, 0.29, -0.055, 0.81, 0.35, 0.05, 0.026), 0.012);
      return smin(d, limb(x, y, z, 0.06, 0.88, 0.28, 0.095, 0.82, 0.33, 0.048, 0.024), 0.012);
    };
    const ear = (ax, y, z) => { const u = (ax - 0.142) * 0.97 - (y - 0.94) * 0.24, v = (y - 0.94) * 0.97 + (ax - 0.142) * 0.24; return minus(egg(u, v, z - 0.13, 0.06, 0.105, 0.045), egg(u, v, z - 0.18, 0.038, 0.076, 0.042), 0.014); };
    const tail = (x, y, z) => smin(limb(x, y, z, 0, 0.55, -0.43, 0.01, 0.47, -0.53, 0.055, 0.08), limb(x, y, z, 0.01, 0.47, -0.53, 0.015, 0.23, -0.54, 0.08, 0.04), 0.04) + 0.006 * sin(x * 80 + y * 10);
    const web = (x, y, z) => max(abs(x) - 0.05, y - 0.3, abs(z + 0.13) - 0.17); // the plastic under its belly
    const shape = (x, y, z) => {
      const ax = abs(x), X = hx(x, z), Z = hz(x, z);
      let d = egg(x, y - 0.42, z + 0.17, 0.21, 0.195, 0.3);
      d = smin(d, limb(x, y, z, 0, 0.44, -0.02, 0, 0.72, 0.06, 0.195, 0.14), 0.09);
      d = smin(d, limb(ax, y, z, 0.108, 0.05, 0.09, 0.1, 0.36, 0.03, 0.1, 0.11), 0.06);
      d = smin(d, limb(ax, y, z, 0.118, 0.05, -0.37, 0.105, 0.36, -0.31, 0.1, 0.12), 0.06);
      d = smin(d, web(x, y, z), 0.03);
      d = smin(d, head(X, y, Z), 0.045);
      d = smin(d, ear(abs(X), y, Z), 0.02);
      return max(seam(seam(d, mane(X, y, Z)), tail(x, y, z)), -y);
    };
    const spin = (p) => [p[0] * ca + (p[2] - PZ) * sa, p[1], -p[0] * sa + (p[2] - PZ) * ca + PZ];
    const brown = 0x7d4d20, dark = 0x82521f;
    return {
      shape, box: [[-0.36, -0.03, -0.66], [0.36, 1.08, 0.55]], cell: 0.025, color: COAT,
      paint: [[brown, (x, y, z) => y - 0.088 - 0.012 * cos(z * 20)], [brown, near(web, 0.012)], [dark, near((x, y, z) => mane(hx(x, z), y, hz(x, z)))], [dark, near(tail)]],
      decals: [
        // the bridle: a strap over the nose, one up each cheek to behind the ear, a bit of
        // one going back under the jaw, and a round ring where they meet
        { color: strap, wrap: [[-0.165, 0.635, 0.25], [-0.15, 0.66, 0.33], [-0.08, 0.69, 0.39], [0, 0.7, 0.4], [0.08, 0.69, 0.39], [0.15, 0.66, 0.33], [0.165, 0.635, 0.25]], width: 0.038 },
        ...[1, -1].flatMap((s) => [
          { color: strap, wrap: [[s * 0.165, 0.635, 0.25], [s * 0.18, 0.72, 0.17], [s * 0.17, 0.82, 0.1], [s * 0.13, 0.9, 0.08]], width: 0.036 },
          { color: strap, wrap: [[s * 0.178, 0.7, 0.18], [s * 0.17, 0.68, 0.13], [s * 0.155, 0.66, 0.085]], width: 0.036 },
          { color: strap, at: [s * 0.165, 0.632, 0.26], turn: s * 1.45, oval: [0.044, 0.044], lift: 0.01 },
          { color: new THREE.Color(strap).multiplyScalar(RING), at: [s * 0.165, 0.632, 0.26], turn: s * 1.45, oval: [0.028, 0.028], lift: 0.012 },
        ]),
        // the grooves its mane is combed in, from the crest down each side; and its tail's
        ...[1, -1].flatMap((s) => Array.from({ length: 7 }, (_, i) => { const t = i / 6, y = 0.94 - 0.3 * t, z = 0.05 - 0.24 * t; return { color: 0x57340f, wrap: [[s * 0.012, y + 0.02, z - 0.02], [s * 0.06, y, z + 0.015], [s * 0.1, y - 0.06, z + 0.04]], width: [0.004, 0.011, 0.004] }; })),
        ...[1, -1].flatMap((s) => [0.03, 0.065].map((x) => ({ color: 0x57340f, wrap: [[s * x, 0.54, -0.56], [s * x * 1.2, 0.44, -0.61], [s * x * 0.8, 0.3, -0.6]], width: [0.004, 0.011, 0.004] }))),
        ...[-0.055, 0.0, 0.055].map((x) => ({ color: 0x57340f, wrap: [[x * 0.6, 0.97, 0.2], [x, 0.935, 0.3], [x * 1.4 + 0.012, 0.86, 0.37]], width: [0.004, 0.01, 0.004] })),
        { color: BLANKET, lift: 0.006, width: 0.27, step: 0.03, wrap: [[-0.215, 0.36, -0.2], [-0.2, 0.47, -0.2], [-0.11, 0.59, -0.2], [0, 0.62, -0.2], [0.11, 0.59, -0.2], [0.2, 0.47, -0.2], [0.215, 0.36, -0.2]] },
        ...eyes(0.115, 0.745, 0.35, { r: [0.022, 0.035], brow: 0.064, turn: 0.55 }),
        ...[1, -1].map((s) => ({ color: 0xd98f5a, at: [s * 0.065, 0.585, 0.5], turn: s * 0.3, oval: [0.015, 0.011, s * 0.5] })),
      ].map((D) => ({ ...D, ...(D.at && { at: spin(D.at) }), ...(D.wrap && { wrap: D.wrap.map(spin) }), turn: (D.turn ?? 0) + look })),
    };
  },

  // ---- the hen: a round orange body, a white head and shoulders with a scalloped
  // edge, a red comb, a yellow beak and big yellow feet
  hen() {
    const comb = (x, y, z) => {
      let d = limb(x, y, z, 0, 0.8, 0.225, 0, 0.885, 0.165, 0.052, 0.092);
      d = smin(d, egg(x, y - 0.895, z - 0.035, 0.09, 0.105, 0.085), 0.012);
      d = smin(d, egg(x, y - 0.81, z + 0.065, 0.075, 0.085, 0.07), 0.012);
      return smin(d, egg(x, y - 0.71, z + 0.09, 0.055, 0.06, 0.052), 0.012) + 0.3 * max(0, abs(x) - 0.05);
    };
    const beak = (x, y, z) => { // big and rounded, hooked over at the tip
      const X = x * 0.92, d = smin(limb(X, y, z, 0, 0.6, 0.18, 0, 0.585, 0.31, 0.098, 0.058), limb(X, y, z, 0, 0.585, 0.31, 0, 0.545, 0.38, 0.058, 0.03), 0.04);
      return smin(d, limb(X, y, z, 0, 0.545, 0.2, 0, 0.53, 0.32, 0.07, 0.035), 0.02);
    };
    const wattle = (x, y, z) => egg(x, y - 0.43, z - 0.275, 0.058, 0.07, 0.05);
    const feet = (x, y, z) => {
      const ax = abs(x);
      let d = egg(ax - 0.125, y - 0.035, z - 0.03, 0.13, 0.055, 0.21);
      for (const t of [-0.075, 0, 0.075]) d = smin(d, egg(ax - 0.13 - t, y - 0.03, z - 0.21 + abs(t) * 0.5, 0.034, 0.036, 0.05), 0.02);
      return d;
    };
    const cape = (x, y, z) => { // the white: a head that spreads into shoulders, its edge scalloped
      const d = smin(egg(x, y - 0.7, z - 0.085, 0.192, 0.18, 0.187), egg(x, y - 0.465, z - 0.02, 0.29, 0.13, 0.285), 0.13);
      const a = atan2(x, z - 0.03), edge = 0.445 - 0.055 * Math.sqrt(abs(sin(a * 5.5))) + 0.045 * (1 - cos(a));
      return max(d, edge - y);
    };
    const body = (x, y, z) => {
      const ax = abs(x);
      let d = egg(x, y - 0.32, z + 0.05, 0.31, 0.255, 0.33);
      // the tail: a few points up off its back
      for (const [px, h, pz] of [[0, 0.62, -0.36], [0.085, 0.56, -0.33], [0.075, 0.45, -0.38]]) d = smin(d, limb(ax, y, z, px * 0.6, 0.4, -0.22, px, h, pz, 0.1, 0.028), 0.05);
      // the wings, and a few feathers
      d = smin(d, egg(ax - 0.288, (y - 0.38) * 0.9 + (z + 0.04) * 0.42, (z + 0.04) * 0.9 - (y - 0.38) * 0.42, 0.045, 0.085, 0.13), 0.025);
      d = smin(d, limb(ax, y, z, 0.292, 0.31, -0.14, 0.284, 0.25, -0.18, 0.038, 0.028), 0.015);
      d = smin(d, limb(ax, y, z, 0.25, 0.36, -0.245, 0.245, 0.29, -0.27, 0.036, 0.026), 0.015);
      return smin(d, limb(ax, y, z, 0.18, 0.3, -0.31, 0.175, 0.23, -0.31, 0.036, 0.026), 0.015);
    };
    const shape = (x, y, z) => max(seam(seam(seam(seam(smin(body(x, y, z), cape(x, y, z), 0.012), comb(x, y, z)), wattle(x, y, z)), beak(x, y, z)), feet(x, y, z)), -y);
    const red = 0xd8231c, gold = 0xf7c21c;
    return {
      shape, box: [[-0.4, -0.03, -0.47], [0.4, 1.04, 0.46]], cell: 0.0225, color: 0xee6224,
      paint: [[gold, near(feet)], [0xf8f7f4, near(cape, 0.005)], [red, near(comb)], [red, near(wattle)], [gold, near(beak)]],
      decals: [
        ...eyes(0.128, 0.725, 0.215, { r: [0.024, 0.039], brow: 0.07, turn: 0.75 }),
        ...[1, -1].map((s) => ({ color: 0xc68a08, at: [s * 0.07, 0.565, 0.29], turn: s * 1.2, off: 0.08, line: [[-s * 0.07, -0.014], [-s * 0.03, -0.022], [s * 0.012, -0.014]], width: [0.004, 0.01, 0.004] })),
      ],
    };
  },

  // ---- the farmer: a grey cowboy hat, a brown jacket over green, blue trousers and
  // big brown boots; a little yellow hen on one hand and the other fist in the air
  farmer() {
    const head = (x, y, z) => egg(x, y - 0.65, z - 0.005, 0.198, 0.152, 0.165);
    const hair = (x, y, z) => { // short at the back, down to the ears at the sides
      const d = egg(x, y - 0.67, z + 0.012, 0.212, 0.16, 0.182) + 0.004 * sin(atan2(x, z) * 26);
      return max(d, z - 0.065 + 1.6 * max(0, 0.7 - y), 0.575 - y);
    };
    const brim = (x, y, z) => { // a sheet: up at the sides, dipping at the front and back
      const u = x / 0.335, w = (z - 0.01) / 0.27, side = max(0, abs(u) - 0.4), steep = (0.72 * side) / 0.335;
      return max(abs(y - 0.782 - 0.36 * side * side + 0.022 * w * w) / Math.sqrt(1 + steep * steep) - 0.015, (len(u, w) - 1) * 0.27);
    };
    const crown = (x, y, z) => {
      const t = max(0, min(1, (y - 0.78) / 0.2)), dent = 0.035 * exp(-((x / 0.05) ** 2)) * (0.7 + z * 2);
      return max((len(x / (0.185 - 0.055 * t), (z + 0.005) / (0.165 - 0.035 * t)) - 1) * 0.15, y - 0.985 + dent - 0.012 * cos(x * 14), 0.75 - y);
    };
    const braid = (x, y, z) => len((len(x / 0.19, (z + 0.005) / 0.17) - 1) * 0.17, y - 0.82 + 0.02 * (z / 0.17) ** 2) - 0.017;
    const hat = (x, y, z) => smin(smin(brim(x, y, z), crown(x, y, z), 0.03), braid(x, y, z), 0.012);
    const legs = (x, y, z) => limb(abs(x), y, z, 0.082, 0.02, 0.02, 0.07, 0.25, 0, 0.118, 0.1);
    const jacket = (x, y, z) => {
      const t = max(0, min(1, (0.5 - y) / 0.3));
      let d = max((len(x / (0.12 + 0.085 * t), z / (0.1 + 0.06 * t)) - 1) * 0.12, 0.215 - y, y - 0.52);
      d = smin(d, limb(x, y, z, 0.07, 0.45, 0, 0.225, 0.505, 0.03, 0.072, 0.06), 0.04);
      return smin(d, limb(x, y, z, -0.07, 0.44, 0, -0.2, 0.37, 0.07, 0.072, 0.058), 0.04);
    };
    const fist = (x, y, z) => { let d = egg(x - 0.285, y - 0.555, z - 0.045, 0.058, 0.062, 0.058); for (const k of [-1, 0, 1]) d = smin(d, egg(x - 0.298 - 0.004 * k, y - 0.606 + 0.008 * abs(k), z - 0.05 - 0.032 * k, 0.026, 0.022, 0.018), 0.012); return d; };
    const palm = (x, y, z) => egg(x + 0.255, y - 0.325, z - 0.11, 0.066, 0.042, 0.066);
    const chick = (x, y, z) => { // the little hen: it looks out to his right and forward
      const X = -(x + 0.275) * 0.75 + (z - 0.13) * 0.66, Z = (x + 0.275) * 0.66 + (z - 0.13) * 0.75, Y = y - 0.42; // (X: along it, from tail to beak)
      const rough = len(X, Y - 0.03, Z);
      if (rough > 0.32) return rough - 0.2;
      let d = egg(X, Y, Z, 0.105, 0.075, 0.075);
      d = smin(d, limb(X, Y, Z, 0.06, 0.03, 0, 0.075, 0.115, 0, 0.055, 0.032), 0.03);
      d = smin(d, limb(X, Y, Z, -0.07, 0.02, 0, -0.14, 0.095, 0, 0.05, 0.022), 0.03);
      d = smin(d, limb(X, Y, Z, 0.1, 0.105, 0, 0.125, 0.098, 0, 0.018, 0.012), 0.01);
      return smin(d, egg(X - 0.07, Y - 0.152, Z, 0.024, 0.02, 0.014), 0.01);
    };
    const shape = (x, y, z) => {
      let skin = smin(head(x, y, z), egg(abs(x) - 0.2, y - 0.64, z + 0.0, 0.024, 0.044, 0.032), 0.015); // ears
      skin = smin(skin, egg(x, y - 0.632, z - 0.168, 0.022, 0.018, 0.02), 0.02);                         // nose
      skin = smin(skin, limb(x, y, z, 0, 0.47, 0, 0, 0.56, 0, 0.078, 0.07), 0.03);
      const S = (a, b) => smin(a, b, 0.014);
      const d = S(S(S(S(S(S(S(skin, hair(x, y, z)), hat(x, y, z)), legs(x, y, z)), jacket(x, y, z)), fist(x, y, z)), palm(x, y, z)), chick(x, y, z));
      return max(d, -y);
    };
    const coat = 0xb05c26, yellow = 0xe9d23a, line = 0x7f3d14, on = (f) => near(f, 0.004);
    return {
      shape, box: [[-0.46, -0.03, -0.32], [0.4, 1.02, 0.33]], cell: 0.02, color: 0xf6bd9b,
      paint: [[0x5f3517, on((x, y, z) => max(legs(x, y, z), y - 0.125))], [0x1583c4, on((x, y, z) => max(legs(x, y, z), 0.125 - y))], [coat, on(jacket)],
        [0x70391a, on(hair)], [0xaab3ae, near(hat, 0.009)], [0xd9cf2b, on(chick)]],
      decals: [
        // the braid of the hat's band: a stitch every so often, slanting
        ...Array.from({ length: 26 }, (_, i) => { const at = (a, h) => [0.21 * sin(a), 0.82 - 0.02 * cos(a) ** 2 + h, 0.19 * cos(a)], a = (i / 26) * 2 * Math.PI; return { color: 0x828c88, wrap: [at(a - 0.06, -0.013), at(a, 0), at(a + 0.06, 0.013)], width: [0.004, 0.008, 0.004] }; }),
        ...eyes(0.075, 0.665, 0.16, { r: [0.018, 0.029], brow: 0.055, turn: 0.35, color: 0x3a1714 }),
        { color: 0x6b2a20, at: [0, 0.585, 0.16], line: [[-0.05, 0.008], [-0.028, -0.006], [0, -0.01], [0.03, -0.002], [0.05, 0.016]], width: [0.004, 0.009, 0.011, 0.009, 0.004] },
        { color: 0x1d7f5c, at: [0, 0.35, 0.13], line: [[0, 0.115], [0.004, 0.03], [0.01, -0.128]], width: [0.03, 0.055, 0.085] }, // the green under his jacket…
        ...[1, -1].map((s) => ({ color: yellow, at: [0, 0.35, 0.13], line: [[s * 0.014, 0.115], [0.004 + s * 0.027, 0.03], [0.01 + s * 0.042, -0.128]], width: 0.007 })), // …and its zip
        ...[1, -1].map((s) => ({ color: line, at: [s * 0.03, 0.47, 0.1], line: [[-s * 0.012, -0.03], [s * 0.035, -0.028], [s * 0.055, 0.012]], width: 0.008 })), // collar
        ...[1, -1].flatMap((s) => [[[-0.034, 0.045], [0.034, 0.045]], [[0.034, 0.045], [0.034, -0.045]], [[0.034, -0.045], [-0.034, -0.045]], [[-0.034, -0.045], [-0.034, 0.045]]]
          .map((side) => ({ color: line, at: [s * 0.11, 0.33, 0.1], turn: s * 0.4, line: side, width: 0.006 }))), // pockets
        { color: yellow, at: [0.11, 0.33, 0.1], turn: 0.4, line: [[0.004, -0.035], [0, 0.01], [-0.004, 0.04]], width: [0.005, 0.012, 0.018] }, // the ear of wheat on one
        ...[1, -1].flatMap((s) => [ // laces, and the stitching round the toes
          { color: 0xd02a3a, at: [s * 0.085, 0.085, 0.13], line: [[-0.028, 0.025], [0.028, -0.012]], width: 0.008 },
          { color: 0xd02a3a, at: [s * 0.085, 0.085, 0.13], line: [[0.028, 0.025], [-0.028, -0.012]], width: 0.008 },
          ...[-2, -1, 0, 1, 2].map((k) => ({ color: 0xe3c66a, at: [s * 0.085 + k * 0.026, 0.045, 0.13], line: [[-0.008, 0], [0.008, 0]], width: 0.006 })),
        ]),
        ...[1, -1].map((s) => ({ color: 0x26220c, at: [-0.33 + 0.022 * s, 0.545, 0.185], turn: -0.72 + s * 0.6, oval: [0.006, 0.009] })),
      ],
    };
  },
};
export const TOYS = Object.keys(KINDS);

// each one's skin is made once and shared by however many of it there are
const skins = new Map();
// (look: how it differs from the plain one: strap = the color of a horse's bridle)
export function toySkin(kind, look = {}) {
  const { strap, ...shape } = look, key = kind + JSON.stringify(shape);
  if (!skins.has(key)) skins.set(key, sculpt(KINDS[kind](shape)));
  const skin = skins.get(key);
  if (strap === undefined) return skin;
  // the same horse with another color of bridle, and a blanket to match: only the colors are its own
  const g = new THREE.BufferGeometry().copy(skin), to = new THREE.Color(strap);
  for (const k of ['position', 'normal']) g.setAttribute(k, skin.attributes[k]);
  g.setIndex(skin.index);
  const c = g.attributes.color.array, same = (i, f, k) => abs(c[i] - f.r * k) + abs(c[i + 1] - f.g * k) + abs(c[i + 2] - f.b * k) < 1e-4;
  const swap = [[new THREE.Color(STRAP), 1], [new THREE.Color(STRAP), RING], [new THREE.Color(BLANKET), 1]];
  for (let i = 0; i < c.length; i += 3) for (const [f, k] of swap) if (same(i, f, k)) { c[i] = to.r * k; c[i + 1] = to.g * k; c[i + 2] = to.b * k; break; }
  return g;
}

// One toy, `size` meters tall. Returns its node to place, its mesh (which hops, on
// the node), how much room it takes (m: height, and how far it reaches from its
// middle to the front, the back and each side), and live(t, age): how it moves at
// time t, `age` seconds after it last called.
export function makeToy(kind, size, look) {
  const node = new THREE.Object3D(), body = new THREE.Mesh(toySkin(kind, look), toyMaterial()), b = body.geometry.boundingBox;
  body.scale.setScalar(size);
  node.add(body);
  const phase = TOYS.indexOf(kind) * 1.7;
  return {
    kind, node, body, size, height: b.max.y * size, front: b.max.z * size, back: -b.min.z * size, half: max(b.max.x, -b.min.x) * size, hop: 0.09 * size,
    live(t, age) {
      // two quick hops and a wiggle as it calls; a slow sway the rest of the time
      const calling = age < 1.2 ? 1 - age / 1.2 : 0;
      body.position.y = age < 0.9 ? this.hop * abs(sin((age / 0.45) * Math.PI)) : 0;
      body.rotation.set(-0.16 * calling * sin(age * 14), 0.05 * sin(t * 0.9 + phase) + 0.16 * calling * sin(age * 15), 0.012 * sin(t * 1.4 + phase));
    },
  };
}
