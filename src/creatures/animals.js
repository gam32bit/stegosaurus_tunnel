import * as THREE from 'three';
import { Tiler, frameOf, v3, ALONG, UP, ACROSS, TILE, TALL_H } from '../tiles.js';

// The big animals built from real magnet tiles, every one its true size (the smoke
// tests check them): the ROOSTER up on the barn's roof (barn.js), and the HORSE, the
// statue by the race track (oval.js). As big as a tile-built animal really is next to
// a toy car: three tiles across the face.
//
// They share one shape, so they're a family: a box of a body, and a face with the
// stegosaurus's eyes (squares on their points, white over deep blue, so they look
// down at him) either side of the nose: a long nose, or a beak that opens.
//
// Each is laid out facing +z, its feet at y = 0, its middle at x = z = 0; x is its
// own left. All sizes below are in tiles.

const D = THREE.MathUtils.degToRad;
const S3 = Math.sqrt(3) / 2; // a triangle's height
const { white: WHITE, deep: DEEP, pink: PINK, red: RED, orange: ORANGE, yellow: YELLOW, purple: PURPLE, sky: SKY, teal: TEAL, blue: BLUE, green: GREEN } = TILE;

class Builder {
  constructor(sets, T, s) {
    Object.assign(this, { tiler: new Tiler(sets, T), T, s, node: new THREE.Object3D(), body: new THREE.Object3D() });
    this.node.add(this.body); // (the node stands where it's put; the body hops)
  }
  // a hinge at (x, y, z), to turn things on
  joint(x, y, z, parent = this.body) {
    const o = new THREE.Object3D();
    o.position.set(x * this.T, y * this.T, z * this.T);
    parent.add(o);
    return o;
  }
  // a flat panel whose corner sits at (x, y, z). V is the way its tiles point; U is
  // turned as far as it takes to be square to it, or the tiles would be skewed
  panel(x, y, z, U, V, on = this.body) {
    const v = V.clone().normalize(), u = U.clone().addScaledVector(v, -U.dot(v)).normalize();
    return this.tiler.panel(on, frameOf(v3(x * this.T, y * this.T, z * this.T), u, v), this.s);
  }
  // one triangle standing on the middle of its bottom edge at (x, y, z), pointing along V
  // (so a pair of them leaning apart match)
  spike(x, y, z, V, color, on = this.body) {
    const j = this.joint(x, y, z, on);
    this.panel(0, 0, 0, ACROSS, V, j).tri(-0.5, 0, color);
  }
  // the outside of a box w × h × l tiles, its low back right corner at (x, y, z).
  // Each side's color: one, or a function (u, v) → color; or left out for no side
  box(x, y, z, w, h, l, { front, back, sides, top, under }, on = this.body) {
    const fill = (P, a, b, c) => { if (c !== undefined) for (let u = 0; u < a; u++) for (let v = 0; v < b; v++) P.sq(u, v, typeof c === 'function' ? c(u, v) : c); };
    fill(this.panel(x, y, z + l, ACROSS, UP, on), w, h, front);
    fill(this.panel(x, y, z, ACROSS, UP, on), w, h, back);
    for (const k of [0, w]) fill(this.panel(x + k, y, z, ALONG, UP, on), l, h, sides);
    fill(this.panel(x, y + h, z, ACROSS, ALONG, on), w, l, top);
    fill(this.panel(x, y, z, ACROSS, ALONG, on), w, l, under);
  }
  // the two eyes, standing on their points just off the face, looking a little
  // outward; (y, z): their middles; apart: how far each is from the animal's own
  eyes(y, z, apart = 1, on = this.body) {
    for (const sd of [1, -1]) {
      const a = sd * D(16), across = v3(Math.cos(a), 0, -Math.sin(a)), k = Math.SQRT1_2;
      const U = across.clone().multiplyScalar(k).addScaledVector(UP, -k), V = across.clone().multiplyScalar(k).addScaledVector(UP, k);
      // (its corner is the point on its right as it looks: u runs down from there, v up)
      this.panel(sd * apart - k * across.x, y, z + 0.12 - k * across.z, U, V, on).rt(0, 0, 'tl', WHITE).rt(0, 0, 'br', DEEP);
    }
  }
  // stubby legs: triangles, points down, under the front and back of each side, splayed out
  legs(w, l, y, color) {
    const out = Math.sqrt(S3 * S3 - y * y) / S3, down = y / S3;
    for (const sd of [1, -1]) this.panel((sd * w) / 2, y, -l / 2, ALONG, v3(-sd * out, down, 0)).triDown(0, 0, color).triDown(l - 1, 0, color);
  }
  // a beak: two triangles, the upper hinged so it opens
  beak(y, z, upper, lower, on = this.body) {
    const up = this.joint(0, y, z, on), low = this.joint(0, y, z, on);
    this.panel(-0.5, 0.06, 0, ACROSS, v3(0, -0.12, 1), up).tri(0, 0, upper);
    this.panel(-0.5, 0, 0, ACROSS, v3(0, -0.2, 1), low).tri(0, 0, lower);
    return { up, low };
  }
}

const KINDS = {
  // tall, on legs, an arched neck, a long nose with a bridle round it, pointed ears,
  // a purple and pink mane and a long tail. It can rear: its hind legs stay where they
  // are, and all the rest of it swings up about the back of their tops
  horse(b) {
    const y = 1, coat = ORANGE;
    const hip = b.joint(0, y, -3), up = b.joint(0, -y, 3, hip); // (up: all but the hind legs, laid out as if there were no hinge)
    for (const x of [-1.5, 0.5]) b.box(x, 0, -3, 1, 1, 1, { front: RED, back: RED, sides: RED, top: RED });
    // each front leg swings from the front of its top; its hoof shows when it does
    const shoulders = [-1.5, 0.5].map((x) => { const j = b.joint(x, y, 1, up); b.box(0, -1, -1, 1, 1, 1, { front: RED, back: RED, sides: RED, top: RED, under: PURPLE }, j); return j; });
    b.box(-1.5, y, -3, 3, 1, 4, { front: coat, back: coat, sides: coat, top: coat, under: coat }, up);
    b.box(-0.5, y + 1, 0, 1, 1, 1, { front: coat, back: coat, sides: coat }, up);       // the neck
    const head = b.joint(0, y + 2, 0.5, up);
    b.box(-1.5, 0, -0.5, 3, 1, 1, { front: coat, back: coat, sides: coat, top: coat, under: coat }, head);
    b.eyes(0.62, 0.5, 1, head);
    b.box(-0.5, -0.35, 0.5, 1, 1, 3, { front: YELLOW, sides: (u) => [coat, SKY, YELLOW][u], top: (u, v) => [coat, SKY, YELLOW][v] }, head); // a long nose, the bridle round it
    const low = b.joint(0, -0.37, 0.5, head);
    b.panel(-0.5, 0, 0, ACROSS, v3(0, -0.08, 1), low).sq(0, 0, RED).sq(0, 1, RED).sq(0, 2, RED);
    for (const sd of [1, -1]) { b.spike(sd * 0.95, 1, 0.1, v3(sd * 0.12, 1, 0), RED, head); b.spike(sd * 0.95, 1, -0.15, v3(sd * 0.12, 1, 0), coat, head); }
    for (const x of [-0.12, 0.12]) { // the mane: a crest over its head and down its neck
      b.panel(x, 1, -0.5, ALONG, UP, head).tri(0, 0, PURPLE);
      for (const v of [0, 1, 2]) b.panel(x, y + 0.5 + v, 0, UP, v3(0, 0, -1), up).tri(0, 0, v % 2 ? PINK : PURPLE);
    }
    const tail = b.joint(0, y + 1, -3.02, up);
    for (const k of [-0.16, 0, 0.16]) b.panel(-0.5 + k, 0, 0, ACROSS, v3(k, -0.85, -0.5), tail).tall(0, 0, k ? PINK : PURPLE);
    return { height: 4.9, front: 4, back: 4.1, half: 1.8, beak: { low }, head, rears: { hip, shoulders, tail } };
  },
  // white, with a rainbow of tall tail feathers
  rooster(b) {
    const y = 0.8; // (his belly rests on the ridge, his feet on the slope either side)
    b.legs(3, 2, y, YELLOW);
    b.box(-1.5, y, -1, 3, 1, 2, { front: RED, back: RED, sides: (u) => (u ? RED : ORANGE), top: ORANGE });
    const head = b.joint(0, y + 1, 0.5);
    b.box(-1.5, 0, -0.5, 3, 1, 1, { front: WHITE, back: WHITE, sides: WHITE, top: WHITE }, head);
    b.eyes(0.75, 0.5, 1, head);
    const { up, low } = b.beak(0.45, 0.5, YELLOW, ORANGE, head);
    b.panel(-0.5, 0.15, 0.55, ACROSS, v3(0, -1, 0.15), head).tri(0, 0, RED);
    for (const k of [0, -0.5, 0.5]) b.spike(0.8 * k, 1, 0.2 - 0.1 * Math.abs(k), v3(k, 1, 0), RED, head);
    b.panel(0, 1, -0.7, ALONG, UP, head).tri(0, 0, RED);
    const wings = [1, -1].map((sd) => { const j = b.joint(sd * 1.5, y + 0.95, -0.9); b.panel(0, 0, 0, ALONG, v3(sd * 0.45, -1, 0), j).tri(0, 0, TEAL).tri(0.7, 0, SKY); return { j, sd }; });
    [PURPLE, BLUE, TEAL, GREEN, YELLOW].forEach((c, k) => { const a = D((k - 2) * 27); b.panel(-0.5 * Math.cos(a) + 0.35 * Math.sin(a), y + 0.75, -1.02 - 0.03 * k, v3(Math.cos(a), -Math.sin(a), 0), v3(Math.sin(a), Math.cos(a), -0.35)).tall(0, 0, c); });
    return { height: 3.7, front: 1.9, back: 1.8, half: 2.1, beak: { up, low }, wings, head };
  },
};
export const KIND_NAMES = Object.keys(KINDS);

// One animal. `s`: where along the track it is (for the glow). Returns its node to
// place, how much room it takes (m: height, and how far it reaches from its middle
// to the front, the back and each side), and live(t, age, pose): how it moves at
// time t, `age` seconds after it last called. pose: its part in the intro: the rooster's
// { crow, shake }, or the horse's { rear: 0 = on all fours … 1 = up on its hind legs, mouth, paw: seconds }.
export function makeAnimal(kind, sets, T, s) {
  const b = new Builder(sets, T, s), K = KINDS[kind](b);
  const phase = KIND_NAMES.indexOf(kind) * 1.7;
  const m = (k) => K[k] * T;
  return {
    node: b.node, height: m('height'), front: m('front'), back: m('back'), half: m('half'), hop: 0.35,
    live(t, age, pose) {
      // two quick hops and a wiggle as it calls; a slow sway the rest of the time
      const calling = age < 1.2 ? 1 - age / 1.2 : 0;
      b.body.position.y = age < 0.9 ? this.hop * Math.abs(Math.sin((age / 0.45) * Math.PI)) : 0;
      b.body.rotation.y = 0.035 * Math.sin(t * 0.9 + phase) + 0.1 * calling * Math.sin(age * 17);
      let open = age < 1.2 ? 0.5 + 0.5 * Math.sin(age * 16) : 0;
      if (K.rears) {
        const { rear = 0, mouth = 0, paw = 0 } = pose ?? {}, { hip, shoulders, tail } = K.rears;
        open = Math.max(open, mouth * rear);
        hip.rotation.x = -D(50) * rear;
        K.head.rotation.x = D(24) * rear; // (it still looks where it's facing, not at the sky)
        tail.rotation.x = D(66) * rear;   // (and its tail still hangs down behind it)
        shoulders.forEach((j, i) => { j.rotation.x = -D(38 + 26 * Math.sin(paw * 9 + i * Math.PI)) * rear; });
      } else if (pose) { // the rooster crows with his head thrown back
        open = Math.max(open, pose.crow ?? 0);
        K.head.rotation.set(-0.3 * open, pose.shake * 5 + 0.25 * Math.sin(t * 0.6), 0);
      }
      if (K.beak?.up) K.beak.up.rotation.x = -0.35 * open;
      if (K.beak?.low) K.beak.low.rotation.x = 0.4 * open;
      if (K.wings) for (const { j, sd } of K.wings) j.rotation.z = sd * ((0.9 + 0.25 * Math.sin(t * 22)) * Math.max(calling, pose?.crow ?? 0) + 0.05 * Math.sin(t * 1.3 + phase));
    },
  };
}
