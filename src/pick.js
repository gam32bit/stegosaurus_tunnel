import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { kit } from './tiles.js';
import { makeRing, glowRing } from './spot.js';
import { standBack, onScreen, pointingAt } from './stage.js';

// The pick-a-vehicle screen. The four vehicles come up out of the floor in
// front of the wall of tiles (backdrop.js), each slowly turning on a glowing ring.
// Whichever one the pointer (or a finger) touches gives a little "pick me!" hop, and
// his driver, who stands among them, looks at it. On a phone held upright they stand
// two by two (the tall ones behind), on one lying on its side all in a row.
//
// Each stands on a little turntable of four magnet tiles inside its ring.
// He taps one (a tap anywhere picks the nearest — no aiming needed). It shows
// off: the car revs and flashes its siren, a train chugs, toots and puffs.
// Tapping another one during the show-off changes his mind. Then the tiles
// under the ones he didn't pick slide open like trap doors and they drop
// through the floor, while the chosen one rides its ring to the start line.
// The ring stays under it at the start and fades away once he drives off (see
// trail()).
const ORDER = ['car', 'train', 'yellow', 'blue'];
const SPOT_S = 0.5;
// where each one stands: [how far left of the middle, how far along the track]
const UPRIGHT = { car: [1.24, -1.9], train: [-1.24, -1.9], yellow: [1.3, 2.3], blue: [-1.3, 2.3], driver: [0, 0.3] };
const SIDEWAYS = { car: [3.6, 0.5], train: [1.2, 0.5], yellow: [-1.2, 0.5], blue: [-3.6, 0.5], driver: [0, -1.2] };
const ROOM = 1.06; // how much floor each one needs to turn in (m, from its middle)
const REACH = 1.3 + 1.08; // the start line's view shows this much either side of the middle

const RING_COLOR = { car: 0x4f8dff, train: 0xff7a3a, yellow: 0xffe14d, blue: 0xb9c8ff };
const HATCH = 0.92; // one trap-door tile; the turntable is 2 × 2 of them, just inside the ring

// one half of the trap door: two magnet tiles side by side, lying flat,
// running from the middle (x = 0) outward along x
function flapGeometry(side) {
  const parts = [-1, 1].map((zs) => {
    const g = new THREE.PlaneGeometry(HATCH * 0.98, HATCH * 0.98);
    g.rotateX(-Math.PI / 2);
    g.translate((side * HATCH) / 2, 0, (zs * HATCH) / 2);
    return g;
  });
  return mergeGeometries(parts);
}

export class PickScreen {
  constructor(scene, track, vehicles, cfg) {
    this.track = track;
    this.vehicles = vehicles;
    this.cfg = cfg;
    this.spots = {};
    ORDER.forEach((name, i) => {
      const pos = new THREE.Vector3();
      const stage = new THREE.Group();
      const glow = makeRing(RING_COLOR[name], 1.28);
      // the turntable / trap door: a black hole under two sliding halves
      const hole = new THREE.Mesh(new THREE.PlaneGeometry(HATCH * 2, HATCH * 2),
        new THREE.MeshBasicMaterial({ color: 0x030308, transparent: true }));
      hole.rotation.x = -Math.PI / 2;
      hole.position.y = 0.018;
      hole.visible = false;
      const tileMat = new THREE.MeshBasicMaterial({ map: kit().art.sq, color: RING_COLOR[name], transparent: true, depthWrite: false, opacity: 0.85 });
      const flaps = [-1, 1].map((side) => {
        const f = new THREE.Mesh(flapGeometry(side), tileMat);
        f.position.y = 0.025;
        f.userData.side = side;
        return f;
      });
      const deck = new THREE.Group(); // turns with the vehicle
      deck.add(hole, ...flaps);
      stage.add(glow.ring, glow.pool, deck);
      stage.visible = false;
      scene.add(stage);
      this.spots[name] = { i, pos, stage, glow, deck, hole, flaps, tileMat, spin: i * Math.PI * 0.7 + 0.6, flare: 0, fade: 1, fadeK: 1 };
    });
    this.driverPos = new THREE.Vector3();
    this.points = [];
    this._arrange(true);
    this.onDrop = null; // set by the game: the trap doors open (for a sound)
    this.onHop = null;  // …and: this one is hopping (so the driver can look at it)
    // how high the start line's view (pose(), below) would like to aim: the
    // vehicle sits low, near his thumbs. The biggest heads (three tiles a wall)
    // tower higher, so it tips up more to keep the eyes in view
    this.lookUp = 2.1 + 2.2 * Math.max(0, (cfg.stego.across ?? 1) - 2);
    // the picking view: looking down on all four, as close as this screen
    // allows while they turn
    const aim = new THREE.Vector3(), up = new THREE.Vector3(0, 0.56, -1).normalize(), low = new THREE.Vector3(0, 0.26, -1).normalize();
    this.view = (camera, pos, look) => {
      const upright = camera.aspect < 1;
      if (upright !== this.upright && (!this.leaving || this.done)) this._arrange(upright); // the phone was turned
      track.toWorld(SPOT_S, 0, 0.7, aim);
      standBack(camera, this.points, aim, upright ? up : low, upright ? { drop: 0.3 } : { drop: 0.36 }, pos, look);
    };
    this.chosen = null;
    this.leaving = this.done = false;
  }

  // stand everything where it belongs for a phone held upright, or on its side
  _arrange(upright) {
    this.upright = upright;
    const at = upright ? UPRIGHT : SIDEWAYS;
    this.points.length = 0;
    for (const [name, sp] of Object.entries(this.spots)) {
      const [lx, s] = at[name];
      this.track.toWorld(s, lx, 0, sp.pos);
      sp.lx = lx;
      sp.stage.position.copy(sp.pos);
      this.vehicles[name].group.position.set(sp.pos.x, this.vehicles[name].group.position.y, sp.pos.z);
      for (let a = 0; a < 8; a++) for (const y of [0, 1.6])
        this.points.push(this.track.toWorld(s + ROOM * Math.cos(a * Math.PI / 4), lx + ROOM * Math.sin(a * Math.PI / 4), y));
    }
    this.track.toWorld(at.driver[1], at.driver[0], 0, this.driverPos);
    this.moved = true; // (the game moves the driver there too)
  }

  // set the stage: every vehicle about to rise onto its spot, nobody chosen yet
  enter() {
    Object.assign(this, { t: 0, chosen: null, reactT: 0, leaving: false, done: false, leaveT: 0, over: null });
    for (const [name, sp] of Object.entries(this.spots)) {
      const v = this.vehicles[name];
      v.group.visible = true;
      v.group.position.copy(sp.pos).setY(-3);
      v.group.rotation.set(0, sp.spin, 0);
      v.reset();
      sp.stage.visible = true;
      sp.stage.position.copy(sp.pos); // a ring that rode to the start line comes home
      sp.stage.scale.setScalar(1);
      sp.deck.rotation.set(0, sp.spin, 0);
      this._doors(sp, 0);
      sp.fade = 1;
      this._opacity(sp, 1);
      sp.flare = 0;
      sp.from = null;
      sp.dropped = false;
    }
  }

  _doors(sp, open) { // 0 = shut … 1 = wide open
    for (const f of sp.flaps) f.position.x = f.userData.side * HATCH * 1.02 * open;
    sp.hole.visible = open > 0.001;
  }

  _opacity(sp, k) {
    sp.fadeK = k;
    sp.tileMat.opacity = 0.85 * k;
    sp.hole.material.opacity = k;
  }

  // while he's at the start line and driving off: the chosen one's ring stays
  // on the floor where he started, and fades away once he's on the move. Call
  // every frame; moving = he's driving.
  trail(dt, moving) {
    const sp = this.chosen && this.spots[this.chosen];
    if (!sp || !sp.stage.visible) return;
    if (moving) sp.fade = Math.max(0, sp.fade - dt * 1.6);
    this.t += dt;
    this._opacity(sp, sp.fade);
    glowRing(sp.glow, this.t, 0, sp.fade);
    if (sp.fade <= 0) sp.stage.visible = false;
  }

  // the floor he starts from is this high: the rings go on top (the race track's road
  // runs right under the start line)
  lift(y) { for (const sp of Object.values(this.spots)) sp.pos.y = sp.stage.position.y = y; }

  // a fresh ride without coming back here: no rings at the start line
  hide() { for (const sp of Object.values(this.spots)) sp.stage.visible = false; }

  // the start line's view: low, near the vehicle's own height, so it stands
  // big in front of the creature. The level screen, and where the intro sets
  // off from.
  pose(camera, outPos, outLook) {
    const half = THREE.MathUtils.degToRad(camera.fov / 2), H = 1.45;
    const dist = THREE.MathUtils.clamp((REACH * 1.04) / (Math.tan(half) * camera.aspect), 7.4, 14);
    this.track.toWorld(SPOT_S - dist, 0, H, outPos);
    // tipped up, but never so far that the floor where the driver waits drops off the bottom
    const near = dist - SPOT_S + this.cfg.board.from - 0.45, ahead = dist - SPOT_S + 1.2;
    const tip = Math.min(Math.atan((this.lookUp - H) / ahead), half - Math.atan(H / near) - 0.03);
    this.track.toWorld(1.2, 0, H + Math.tan(tip) * ahead, outLook);
  }

  // the pointer is here (pixels): the vehicle it has just come to gives a little hop
  point(x, y, camera) {
    if (this.leaving) return;
    const on = ORDER.find((n) => pointingAt(camera, x, y, this.spots[n].pos, 1.0, 1.5)) ?? null;
    if (on === this.over) return;
    this.over = on;
    if (!on || on === this.chosen) return;
    this.vehicles[on].kick();
    if (this.onHop && !this.chosen) this.onHop(on);
  }

  // the vehicle nearest to a tap (pixels)
  nearest(x, y, camera) {
    const at = new THREE.Vector3();
    let best = null, bd = Infinity;
    for (const [name, sp] of Object.entries(this.spots)) {
      onScreen(camera, at.copy(sp.pos).setY(0.7), at);
      const d = Math.hypot(at.x - x, at.y - y);
      if (d < bd) { bd = d; best = name; }
    }
    return best;
  }

  // he picked one. Returns true if it changed the choice.
  choose(name) {
    if (this.leaving) return false;
    const changed = this.chosen !== name;
    this.chosen = name;
    this.vehicles[name].react();
    this.spots[name].flare = 1;
    if (changed) this.reactT = 0;
    return changed;
  }

  // true once the show-off is over and it's time to set off
  get ready() { return this.chosen !== null && !this.leaving && this.reactT >= this.cfg.pick.react; }

  // the chosen one heads for the start line (startPos/startYaw); the others leave
  leave() {
    this.leaving = true;
    this.leaveT = 0;
    let n = 0;
    for (const [name, sp] of Object.entries(this.spots)) sp.wait = name === this.chosen ? 0 : 0.13 * n++; // plop, plop, plop
  }

  update(dt, startPos, startYaw) {
    this.t += dt;
    if (this.chosen) this.reactT += dt;
    const T = this.cfg.pick.leave;
    for (const [name, sp] of Object.entries(this.spots)) {
      const v = this.vehicles[name];
      sp.flare = Math.max(0, sp.flare - dt * 0.9);
      const picked = this.chosen === name;
      glowRing(sp.glow, this.t + sp.i * 1.05, sp.flare, sp.fadeK * (this.chosen && !picked ? 0.35 : 1));

      if (!this.leaving) {
        // up through the floor, one after another, with a little overshoot
        const up = THREE.MathUtils.clamp((this.t - 0.1 - sp.i * 0.12) / 0.6, 0, 1);
        const back = 1 + 2.2 * (up - 1) ** 3 + 1.2 * (up - 1) ** 2; // 0 → a bit over 1 → 1
        v.group.position.set(sp.pos.x, picked || up >= 1 ? 0 : -2.4 * (1 - back), sp.pos.z);
        this._doors(sp, up <= 0 || up >= 1 ? 0 : Math.min(1, up * 5, (1 - up) * 5));
        sp.spin += dt * this.cfg.pick.spin * (picked ? 2.2 : 1);
        v.group.rotation.y = sp.spin;
        sp.deck.rotation.y = sp.spin; // the turntable turns with it
        v.update(dt, 0, 0, 0);
        continue;
      }
      const k = THREE.MathUtils.clamp((this.leaveT - sp.wait) / T, 0, 1);
      if (!sp.from) sp.from = { pos: v.group.position.clone().setY(0), yaw: v.group.rotation.y };
      if (picked) {
        // ride the ring to the start line, turning the short way round to
        // face the mouth; the ring and turntable come along underneath
        const e = k * k * (3 - 2 * k);
        let d = (startYaw - sp.from.yaw) % (Math.PI * 2);
        if (d > Math.PI) d -= Math.PI * 2;
        if (d < -Math.PI) d += Math.PI * 2;
        v.group.position.lerpVectors(sp.from.pos, startPos, e);
        v.group.rotation.y = sp.from.yaw + d * e;
        sp.stage.position.set(v.group.position.x, sp.pos.y, v.group.position.z);
        sp.deck.rotation.y = v.group.rotation.y;
        v.update(dt, 3 * (1 - Math.abs(2 * k - 1)), 0, 0);
      } else {
        // the trap door: the two halves slide apart, it drops through the
        // hole, the halves slide shut again and the ring fades out
        const ease = (a, b) => { const x = THREE.MathUtils.clamp((k - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
        this._doors(sp, ease(0.04, 0.2) * (1 - ease(0.62, 0.8)));
        const fallT = Math.max(0, (k - 0.15) * T); // seconds since it started to fall
        if (fallT > 0 && !sp.dropped) { sp.dropped = true; if (sp.wait === 0 && this.onDrop) this.onDrop(); }
        v.group.position.copy(sp.from.pos);
        v.group.position.y = -0.5 * 16 * fallT * fallT;
        v.group.rotation.set(0.35 * Math.min(1, fallT * 3), sp.from.yaw + fallT * 2.5, 0);
        v.update(dt, 0, 0, 0);
        if (v.group.position.y < -2.8) v.group.visible = false;
        this._opacity(sp, 1 - ease(0.78, 1));
      }
    }
    if (this.leaving && !this.done) {
      this.leaveT += dt;
      if (this.leaveT >= T + 0.3) {
        // the other ones' spots are gone; the chosen one's ring stays at the
        // start line under it until he drives off (trail())
        for (const [name, sp] of Object.entries(this.spots)) { if (name !== this.chosen) sp.stage.visible = false; sp.from = null; }
        return (this.done = true); // on to the next screen
      }
    }
    return false;
  }
}
