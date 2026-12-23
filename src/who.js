import * as THREE from 'three';
import { CHARACTERS } from './characters.js';
import { makeRing, glowRing } from './spot.js';
import { standBack, onScreen } from './stage.js';

// The pick-a-driver screen. The three of them stand in a row in front of the
// waiting creature, each on a glowing ring, looking about and taking turns to
// give a little "pick me!" hop. He taps one (a tap anywhere picks whoever is
// nearest). That one jumps for joy and says its line; tapping another one
// meanwhile changes his mind. Then the other two walk off, and the chosen one
// hops over to where the vehicles are about to come up.
const COLOR = { guy: 0x3dffb0, baby: 0xffe14d, boy: 0xff8a4d };
const S = 0.5, GAP = 0.62; // where along the track they stand, and how far apart (m)
const LEAVE = 1.05; // seconds for them to go, before the vehicles come up

export class WhoScreen {
  constructor(scene, track, people, cfg) {
    this.track = track;
    this.people = people;
    this.cfg = cfg;
    this.spots = {};
    CHARACTERS.forEach((name, i) => {
      const lx = (1 - i) * GAP; // track x is LEFT: the first one stands on the left
      const stage = new THREE.Group(), glow = makeRing(COLOR[name], 0.29);
      stage.position.copy(track.toWorld(S, lx, 0));
      stage.add(glow.ring, glow.pool);
      stage.visible = false;
      scene.add(stage);
      this.spots[name] = { lx, pos: stage.position.clone(), stage, glow, flare: 0, i };
    });
    // everything the camera must keep on the screen
    this.points = CHARACTERS.flatMap((n) => [-0.36, 0.36].flatMap((x) => [0, 0.95].map((y) => track.toWorld(S - 0.15, this.spots[n].lx + x, y))));
    this.aim = track.toWorld(S, 0, 0.42);
    this.back = new THREE.Vector3(0, 0.16, -1).normalize();
    this.toCamera = track.heading(S) + Math.PI; // the way they face
    this.view = (camera, pos, look) => {
      const wide = camera.aspect > 1;
      standBack(camera, this.points, this.aim, this.back, wide ? { drop: 0.34, fill: 0.8 } : { drop: 0.36, fill: 0.97 }, pos, look);
    };
    this.chosen = null;
  }

  enter() {
    Object.assign(this, { t: 0, chosen: null, reactT: 0, hold: 0, leaving: false, leaveT: 0, nextHop: 1.4, hopWho: 0 });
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

  hide() { for (const sp of Object.values(this.spots)) sp.stage.visible = false; }

  // whoever is nearest to a tap (pixels)
  nearest(x, y, camera) {
    const at = new THREE.Vector3();
    let best = null, bd = Infinity;
    for (const [name, sp] of Object.entries(this.spots)) {
      onScreen(camera, at.copy(sp.pos).setY(0.4), at);
      const d = Math.hypot(at.x - x, (at.y - y) * 0.4); // side to side counts most: they stand in a row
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
        const side = sp.i < me.i ? 1 : -1; // away from the chosen one
        p.walkTo(this.track.toWorld(S - 0.4, sp.lx + side * 3.2, 0), 2.6);
      }
    }
  }

  // true once they're gone
  update(dt) {
    this.t += dt;
    if (this.chosen) this.reactT += dt;
    else if (this.t > this.nextHop) { this.people[CHARACTERS[this.hopWho++ % 3]].hop(); this.nextHop = this.t + 1.3; }
    if (this.leaving) this.leaveT += dt;
    const fade = this.leaving ? Math.max(0, 1 - this.leaveT / 0.5) : 1;
    for (const [name, sp] of Object.entries(this.spots)) {
      sp.flare = Math.max(0, sp.flare - dt * 0.9);
      glowRing(sp.glow, this.t - sp.i * 1.2, sp.flare, fade * (this.chosen && this.chosen !== name ? 0.35 : 1));
    }
    if (!this.leaving) return false;
    // the two he didn't pick shrink away as they go (a phone lying down is so wide they don't get out of sight)
    const small = THREE.MathUtils.clamp((LEAVE - this.leaveT) / 0.3, 0.001, 1);
    for (const [name, p] of Object.entries(this.people)) if (name !== this.chosen) p.group.scale.setScalar(small);
    if (this.leaveT < LEAVE) return false;
    this.hide();
    for (const [name, p] of Object.entries(this.people)) if (name !== this.chosen) { p.reset(); p.group.scale.setScalar(1); p.group.visible = false; }
    return true;
  }
}
