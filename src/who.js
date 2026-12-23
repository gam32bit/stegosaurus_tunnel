import * as THREE from 'three';
import { CHARACTERS } from './characters.js';
import { makeRing, glowRing } from './spot.js';
import { standBack, onScreen, pointingAt } from './stage.js';

// The pick-a-driver screen. The four of them stand in front of a wall of tiles
// (backdrop.js), each on a glowing ring, looking about: two by two on a phone held
// upright, all in a row on one lying on its side. Whoever the pointer (or a finger)
// touches gives a little "pick me!" hop. He taps one (a tap anywhere picks whoever
// is nearest). That one jumps for joy and says its line; tapping another one
// meanwhile changes his mind. Then the others walk off, and the chosen one hops
// over to where the vehicles are about to come up.
const COLOR = { guy: 0x3dffb0, baby: 0xffe14d, boy: 0xff8a4d, dog: 0x5ab8ff };
// where each one stands: [how far left of the middle, how far along the track]
const UPRIGHT = { guy: [0.4, 1.45], boy: [-0.4, 1.45], baby: [0.4, -0.1], dog: [-0.4, -0.1] }; // (the tall ones behind)
const SIDEWAYS = { guy: [0.99, 0.5], baby: [0.33, 0.5], boy: [-0.33, 0.5], dog: [-0.99, 0.5] };
const LEAVE = 1.05; // seconds for them to go, before the vehicles come up

export class WhoScreen {
  constructor(scene, track, people, cfg) {
    this.track = track;
    this.people = people;
    this.cfg = cfg;
    this.spots = {};
    CHARACTERS.forEach((name, i) => {
      const stage = new THREE.Group(), glow = makeRing(COLOR[name], 0.29);
      stage.add(glow.ring, glow.pool);
      stage.visible = false;
      scene.add(stage);
      this.spots[name] = { lx: 0, pos: stage.position, stage, glow, flare: 0, i };
    });
    this.points = []; // everything the camera must keep on the screen
    this.aim = new THREE.Vector3();
    this.toCamera = track.heading(0.5) + Math.PI; // the way they face
    this.chosen = null;
    this.leaving = false;
    this._arrange(true);
    const above = new THREE.Vector3(0, 0.5, -1).normalize(), level = new THREE.Vector3(0, 0.16, -1).normalize();
    this.view = (camera, pos, look) => {
      const upright = camera.aspect < 1;
      if (upright !== this.upright && !this.leaving) this._arrange(upright); // the phone was turned
      standBack(camera, this.points, this.aim, upright ? above : level, upright ? { drop: 0.22, fill: 0.97 } : { drop: 0.3, fill: 0.84 }, pos, look);
    };
  }

  // stand everyone where they belong for a phone held upright, or on its side
  _arrange(upright) {
    this.upright = upright;
    this.points.length = 0;
    for (const [name, sp] of Object.entries(this.spots)) {
      const [lx, s] = (upright ? UPRIGHT : SIDEWAYS)[name], p = this.people[name];
      sp.lx = lx;
      this.track.toWorld(s, lx, 0, sp.pos);
      if (sp.stage.visible) p.group.position.set(sp.pos.x, p.group.position.y, sp.pos.z);
      for (const x of [-0.32, 0.32]) for (const y of [0, 0.95]) this.points.push(this.track.toWorld(s - 0.15, lx + x, y));
    }
    this.track.toWorld(0.5, 0, 0.42, this.aim);
  }

  enter() {
    Object.assign(this, { t: 0, chosen: null, reactT: 0, hold: 0, leaving: false, leaveT: 0, over: null });
    for (const [name, sp] of Object.entries(this.spots)) {
      const p = this.people[name];
      p.reset();
      p.group.scale.setScalar(1);
      p.group.visible = true;
      p.place(sp.pos, this.toCamera);
      sp.stage.visible = true;
      sp.flare = 0;
    }
  }

  // the pointer is here (pixels): whoever it has just come to gives a little hop
  point(x, y, camera) {
    if (this.leaving) return;
    const on = Object.keys(this.spots).find((n) => pointingAt(camera, x, y, this.spots[n].pos, 0.25, 0.75)) ?? null;
    if (on === this.over) return;
    this.over = on;
    if (on && on !== this.chosen) this.people[on].hop();
  }

  hide() { for (const sp of Object.values(this.spots)) sp.stage.visible = false; }

  // whoever is nearest to a tap (pixels)
  nearest(x, y, camera) {
    const at = new THREE.Vector3();
    let best = null, bd = Infinity;
    for (const [name, sp] of Object.entries(this.spots)) {
      onScreen(camera, at.copy(sp.pos).setY(0.4), at);
      const d = Math.hypot(at.x - x, (at.y - y) * (this.upright ? 1 : 0.4)); // in a row, side to side counts most
      if (d < bd) { bd = d; best = name; }
    }
    return best;
  }

  // returns true if it changed the choice. `line`: how long what it says takes (s)
  choose(name, line = 0) {
    if (this.leaving || this.chosen === name) return false;
    if (this.chosen) { const old = this.people[this.chosen]; old.reset(); old.place(this.spots[this.chosen].pos, this.toCamera); }
    this.chosen = name;
    this.hold = Math.max(this.cfg.who.react, line + 0.2);
    this.reactT = 0;
    this.people[name].react();
    this.spots[name].flare = 1;
    return true;
  }

  get ready() { return this.chosen !== null && !this.leaving && this.reactT >= this.hold; }

  // off they go: the chosen one hops to `to`, the others walk off to the sides
  leave(to) {
    this.leaving = true;
    this.leaveT = 0;
    const me = this.spots[this.chosen];
    for (const [name, sp] of Object.entries(this.spots)) {
      const p = this.people[name];
      if (name === this.chosen) {
        p.mode = 'idle';
        p.todo = [];
        p.place(sp.pos, this.toCamera);
        p.hopTo(to, { up: 0.7, dur: 0.6, crouch: 0.12 });
      } else {
        const side = Math.sign(this.upright ? sp.lx : sp.lx - me.lx); // away from the chosen one, off the nearest side
        p.walkTo(this.track.toWorld(0.1 + (sp.pos.z > 0.9 ? 1 : 0), sp.lx + side * 3.2, 0), 2.6);
      }
    }
  }

  // true once they're gone
  update(dt) {
    this.t += dt;
    if (this.chosen) this.reactT += dt;
    if (this.leaving) this.leaveT += dt;
    const fade = this.leaving ? Math.max(0, 1 - this.leaveT / 0.5) : 1;
    for (const [name, sp] of Object.entries(this.spots)) {
      sp.flare = Math.max(0, sp.flare - dt * 0.9);
      glowRing(sp.glow, this.t - sp.i * 1.2, sp.flare, fade * (this.chosen && this.chosen !== name ? 0.35 : 1));
    }
    if (!this.leaving) return false;
    // the ones he didn't pick shrink away as they go (a phone lying down is so wide they don't get out of sight)
    const small = THREE.MathUtils.clamp((LEAVE - this.leaveT) / 0.3, 0.001, 1);
    for (const [name, p] of Object.entries(this.people)) if (name !== this.chosen) p.group.scale.setScalar(small);
    if (this.leaveT < LEAVE) return false;
    this.hide();
    for (const [name, p] of Object.entries(this.people)) if (name !== this.chosen) { p.reset(); p.group.scale.setScalar(1); p.group.visible = false; }
    return true;
  }
}
