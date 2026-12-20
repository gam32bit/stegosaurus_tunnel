import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { kit } from './tiles.js';

// The pick-a-vehicle screen. The car and the train sit side by side on the
// dark floor in front of the creature's open mouth, each slowly turning on a
// glowing ring, taking turns to give a little "pick me!" hop.
//
// Each stands on a little turntable of four magnet tiles inside its ring.
// He taps one (anywhere on its half of the screen — no aiming needed). It
// shows off: the car revs and flashes its siren, the train chugs, toots and
// puffs. Tapping the other one during the show-off changes his mind. Then the
// tiles under the one he didn't pick slide open like a trap door and it drops
// through the floor, while the chosen one rides its ring to the start line —
// the camera holds still for this, then the creature's intro plays (intro.js)
// and the camera swoops down behind it. The ring stays under it at the start
// and fades away once he drives off (see trail()).
//
// The car is on the LEFT of the screen, the train on the RIGHT.
const SPOT_S = 0.5;   // how far along the track the two spots are
const SPOT_X = 1.3;   // how far either side of the middle
const REACH = SPOT_X + 1.08; // a spot's center to the far tip of a vehicle turned sideways
const ORDER = ['car', 'train'];

function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 4, 64, 64, 63);
  gr.addColorStop(0, 'rgba(255,255,255,0.9)');
  gr.addColorStop(0.6, 'rgba(255,255,255,0.35)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const RING_COLOR = { car: 0x4f8dff, train: 0xffa23a };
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
    const tex = glowTexture();
    ORDER.forEach((name, i) => {
      const lx = i === 0 ? SPOT_X : -SPOT_X; // track x is LEFT
      const pos = track.toWorld(SPOT_S, lx, 0);
      const stage = new THREE.Group();
      stage.position.copy(pos);
      const mat = new THREE.MeshBasicMaterial({ color: RING_COLOR[name], transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
      const ring = new THREE.Mesh(new THREE.RingGeometry(1.1, 1.28, 56), mat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.02;
      const pool = new THREE.Mesh(new THREE.CircleGeometry(1.3, 40),
        new THREE.MeshBasicMaterial({ map: tex, color: RING_COLOR[name], transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.5 }));
      pool.rotation.x = -Math.PI / 2;
      pool.position.y = 0.015;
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
      stage.add(ring, pool, deck);
      stage.visible = false;
      scene.add(stage);
      this.spots[name] = { pos, stage, ring, pool, deck, hole, flaps, tileMat, spin: i * Math.PI * 0.7 + 0.6, flare: 0 };
    });
    this.onDrop = null; // set by the game: the trap door opens (for a sound)
    this.camPos = new THREE.Vector3();
    // aimed a little high: the vehicles sit low, near his thumbs. The biggest
    // heads (three tiles a wall) tower higher, so it tips up more to keep the
    // eyes in view, the vehicles a little lower still
    this.camLook = track.toWorld(1.2, 0, 2.1 + 2.2 * Math.max(0, (cfg.stego.across ?? 1) - 2));
    this.chosen = null;
  }

  // set the stage: both vehicles on their spots, nobody chosen yet
  enter() {
    this.t = 0;
    this.chosen = null;
    this.reactT = 0;
    this.leaving = false;
    this.leaveT = 0;
    this.nextHop = 0.8;
    this.hopWho = 0;
    for (const name of ORDER) {
      const v = this.vehicles[name], sp = this.spots[name];
      v.group.visible = true;
      v.group.position.copy(sp.pos);
      v.group.rotation.set(0, sp.spin, 0);
      v.reset();
      sp.stage.visible = true;
      sp.stage.position.copy(sp.pos); // a ring that rode to the start line comes home
      sp.stage.scale.setScalar(1);
      sp.deck.rotation.set(0, sp.spin, 0);
      for (const f of sp.flaps) f.position.x = 0; // trap doors shut
      sp.hole.visible = false;
      sp.fade = 1;
      this._opacity(sp, 1);
      sp.flare = 0;
      sp.from = null;
      sp.dropped = false;
    }
  }

  _opacity(sp, k) {
    sp.fadeK = k;
    sp.tileMat.opacity = 0.85 * k;
    sp.hole.material.opacity = k;
  }

  // after the swoop, while he's at the start line and driving off: the
  // chosen one's ring stays on the floor where he started, and fades away
  // once he's on the move. Call every frame; moving = he's driving.
  trail(dt, moving) {
    const sp = this.chosen && this.spots[this.chosen];
    if (!sp || !sp.stage.visible) return;
    if (moving) sp.fade = Math.max(0, sp.fade - dt * 1.6);
    const k = sp.fade;
    this._opacity(sp, k);
    const pulse = 0.5 + 0.5 * Math.sin(this.t * 3);
    this.t += dt;
    sp.ring.material.opacity = (0.55 + 0.3 * pulse) * k;
    sp.pool.material.opacity = (0.4 + 0.15 * pulse) * k;
    if (k <= 0) sp.stage.visible = false;
  }

  // a fresh ride without coming back here: no rings at the start line
  hide() { for (const sp of Object.values(this.spots)) sp.stage.visible = false; }

  // the camera's place while picking: low, near the vehicles' own height, so
  // they stand big in front of the creature — and as close as the screen's
  // shape allows with both still fully in view while they turn
  pose(camera) {
    const halfW = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect;
    const dist = THREE.MathUtils.clamp((REACH * 1.04) / halfW, 4.8, 14);
    this.track.toWorld(SPOT_S - dist, 0, 1.45, this.camPos);
    camera.position.copy(this.camPos);
    camera.lookAt(this.camLook);
  }

  // a tap on one half of the screen. Returns true if it changed the choice.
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

  // the chosen one heads for the start line (startPos/startYaw); the other leaves
  leave() { this.leaving = true; this.leaveT = 0; }

  update(dt, startPos, startYaw) {
    this.t += dt;
    if (this.chosen) this.reactT += dt;
    if (!this.chosen && this.t > this.nextHop) { // "pick me!", taking turns
      this.vehicles[ORDER[this.hopWho++ % 2]].kick();
      this.nextHop = this.t + 1.4;
    }
    for (const name of ORDER) {
      const v = this.vehicles[name], sp = this.spots[name];
      sp.flare = Math.max(0, sp.flare - dt * 0.9);
      const pulse = 0.5 + 0.5 * Math.sin(this.t * 3 + (name === 'car' ? 0 : Math.PI));
      const picked = this.chosen === name;
      const dim = this.chosen && !picked ? 0.35 : 1;
      sp.ring.material.opacity = Math.min(1, (0.45 + 0.3 * pulse + sp.flare) * dim);
      sp.pool.material.opacity = Math.min(1, (0.35 + 0.15 * pulse + 0.6 * sp.flare) * dim);
      sp.ring.scale.setScalar(1 + 0.12 * sp.flare);

      sp.ring.material.opacity *= sp.fadeK;
      sp.pool.material.opacity *= sp.fadeK;

      if (!this.leaving) {
        sp.spin += dt * this.cfg.pick.spin * (picked ? 2.2 : 1);
        v.group.rotation.y = sp.spin;
        sp.deck.rotation.y = sp.spin; // the turntable turns with it
        v.update(dt, 0, 0, 0);
        continue;
      }
      const k = Math.min(1, this.leaveT / this.cfg.pick.leave);
      if (picked) {
        // ride the ring to the start line, turning the short way round to
        // face the mouth; the ring and turntable come along underneath
        const e = k * k * (3 - 2 * k);
        if (!sp.from) sp.from = { pos: v.group.position.clone(), yaw: v.group.rotation.y };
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
        if (!sp.from) sp.from = { pos: v.group.position.clone(), yaw: v.group.rotation.y };
        const ease = (a, b) => { const x = THREE.MathUtils.clamp((k - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
        const open = ease(0.04, 0.2) * (1 - ease(0.62, 0.8));
        for (const f of sp.flaps) f.position.x = f.userData.side * HATCH * 1.02 * open;
        sp.hole.visible = open > 0.001;
        const fallT = Math.max(0, (k - 0.15) * this.cfg.pick.leave); // seconds since it started to fall
        if (fallT > 0 && !sp.dropped) { sp.dropped = true; if (this.onDrop) this.onDrop(); }
        v.group.position.copy(sp.from.pos);
        v.group.position.y = -0.5 * 16 * fallT * fallT;
        v.group.rotation.set(0.35 * Math.min(1, fallT * 3), sp.from.yaw + fallT * 2.5, 0);
        v.update(dt, 0, 0, 0);
        if (v.group.position.y < -2.5) v.group.visible = false;
        this._opacity(sp, 1 - ease(0.78, 1));
      }
    }
    if (this.leaving) {
      this.leaveT += dt;
      if (this.leaveT >= this.cfg.pick.leave) {
        // the other one's spot is gone; the chosen one's ring stays at the
        // start line under it until he drives off (trail())
        for (const [name, sp] of Object.entries(this.spots)) { if (name !== this.chosen) sp.stage.visible = false; sp.from = null; }
        return true; // done: the ride can begin
      }
    }
    return false;
  }
}
