import * as THREE from 'three';

// The other racers: whichever vehicles he didn't pick, driven by whoever he didn't pick.
// Pure numbers — no drawing, no sound, and its dice can be handed in — so the smoke
// test can race them against every kind of driving. (main.js draws them.)
//
// Nothing about their race is written down beforehand. Each one just goes by what it sees:
//   chase    it's behind him: catch up, and go by on whichever side has the room
//   lead     it's in front: weave about there, never far off, till it's its turn
//   dawdle   …to slow down, and he goes by; so it's behind him again, and round it goes
// They take turns at slowing down right in his way, so he drives into that one without
// steering at all. After a bump there's a breather before the next one's turn, and the
// others keep to one side of him.
// It stops for a wall that's still standing (he breaks those, or knocks one of them through),
// waits for him if he stops, and never crosses the line before him.
//
// And when he BUMPS into one, off it goes: spinning away like a top until it hits the side,
// or up into the air, head over heels, and down with a crash. It costs him nothing: he
// never slows down. A little later it's back on its wheels behind him, and the chase is on.
//
// Everything is measured along the road (s), across it (lx: how far left of its middle) and
// up from it (h), so whatever they do they follow its bends and hills, and can't leave it.

const GRAV = 20;
const MID = 0.62;              // the middle of a vehicle is this high off the road: it tumbles about that (m)
const SIZE = { wide: 0.55, long: 0.88, down: MID, up: 0.92 }; // …and it's this far from there to its sides, ends, wheels and driver's head
const ACCEL = 22, BRAKE = 30;  // how quickly they speed up, and slow down (m/s²)
const GRID = [{ s: 3.7, lx: 1.85 }, { s: 3.7, lx: -1.85 }, { s: 7, lx: 0.3 }]; // where they line up: how far in front of him, and how far to one side (m)
const BY = 2.5;                // …and how far to one side they go by him on their way there (m)
const BESIDE = [-9.5, 2.4];     // from behind the camera till it's past his nose (m): here it keeps to one side of him
const clamp = THREE.MathUtils.clamp;
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const LEVEL = new THREE.Quaternion();
const _v = new THREE.Vector3(), _q = new THREE.Quaternion();

export { MID };

export class Rivals {
  constructor(cfg, random = Math.random) {
    this.cfg = cfg;
    this.c = cfg.rivals;
    this.random = random;
    this.list = [];
  }

  // Onto the start line, just in front of him, where he can see them all. who: [{ name,
  // maxLane, halfLen, halfWide }, …]; road: { track, shape, high: how high one may be
  // thrown (m) }. rollIn: seconds they take to drive up to it, from behind him (0 = there at once)
  lineUp(who, road, rollIn = 0) {
    this.road = road;
    this.quiet = 0; // seconds since he last bumped one
    this.wait = this._between(this.c.breather) * 0.3; // …and how long till the next one gets in his way (not long, the first time)
    this.turn = null; // the one whose turn it is
    this.slots = null;
    this.rollIn = rollIn; this.rolled = 0;
    const side = this.random() < 0.5 ? 1 : -1, from = road.track.marks.start;
    this.list = who.map((w, i) => {
      const grid = { s: from + GRID[i].s, lx: side * GRID[i].lx };
      return {
        ...w, i, grid, s: grid.s, lx: grid.lx, h: MID, v: 0, vx: 0, vh: 0, yaw: 0,
        q: new THREE.Quaternion(), w: new THREE.Vector3(), t: 0, crashed: false,
        mode: 'race',             // race | spin | air | down | up (hopping back onto its wheels)
        mood: 'chase', off: 0, goal: this._between(this.c.lead), lane: 0, laneT: 0, his: 0,
      };
    });
    if (rollIn) this._roll(0);
  }
  _roll(dt) {
    this.rolled += dt;
    const done = this.rolled >= this.rollIn;
    for (const r of this.list) {
      const k = Math.min(1, this.rolled / this.rollIn), was = r.s, side = Math.sign(r.grid.lx) * (r.i === 2 ? -1 : 1);
      r.s = r.grid.s - (16 + 1.5 * r.i) * (1 - k) ** 2;
      const near = clamp((r.s - this.road.track.marks.start - 0.6) / (GRID[r.i].s - 1), 0, 1); // once it's past him, it moves over into its place
      r.lx = side * Math.min(BY, r.maxLane) * (1 - near) + r.grid.lx * near;
      r.v = dt > 0 && !done ? (r.s - was) / dt : 0;
    }
  }
  clear() { this.list = []; }

  _between([a, b]) { return a + (b - a) * this.random(); }

  // rider: { s, lane, speed, boostK, finished, halfLen, halfWide }. go: the light is green.
  // wall: how far along the next standing wall is (m; Infinity: none). lens: where the
  // camera is, { s, lx }. herd: the race track's horses, [{ s, v, lx, up }, …]. Returns
  // what happened: { type, r }:
  //   bump   he hit it (again: it was already on its way; by: another racer hit it, not he)
  //   crash  it came down, or hit the side
  //   back   it's on its wheels again
  //   wall   it flew into the wall, and that's smashed too
  step(dt, rider, { go = true, wall = Infinity, lens = null, herd = [] } = {}) {
    const news = [];
    if (!(dt > 0)) return news;
    if (!go) { if (this.rolled < this.rollIn) this._roll(dt); return news; }
    const his = -rider.lane;
    this.quiet += dt;
    if (rider.finished && !this.slots) this._park();
    if (!rider.finished) this._takeTurns(rider);
    for (const r of this.list) {
      if (r.mode === 'race') this._drive(r, dt, rider, his, wall, herd);
      else this._tumble(r, dt, rider, wall, news);
    }
    this._apart(dt, herd);
    if (!rider.finished) {
      if (lens) for (const r of this.list) this._makeWay(r, dt, rider, lens, news);
      for (const r of this.list) this._touch(r, rider, his, news);
      for (const a of this.list) if (a.mode === 'air' || a.mode === 'spin') for (const b of this.list) if (b.mode === 'race') this._knockOn(a, b, news);
    }
    return news;
  }

  // whose turn is it to get in his way? Whoever's nearest in front of him, once he's had a breather
  _takeTurns(rider) {
    const gap = (r) => r.s - rider.s, t = this.turn;
    if (t && (t.mode !== 'race' || gap(t) < 1)) this.turn = null; // it's been bumped, or he got by it
    if (this.turn || this.quiet < this.wait) return;
    const next = this.list.filter((r) => r.mode === 'race' && gap(r) > 3.5).sort((a, b) => a.s - b.s)[0];
    if (next) { this.turn = next; next.off = this.random() - 0.5; next.mood = 'dawdle'; }
  }

  // ---- driving ---------------------------------------------------------------------------
  _drive(r, dt, rider, his, wall, herd) {
    const c = this.c, m = this.road.track.marks, gap = r.s - rider.s, left = m.finish - rider.s, cruise = this.cfg.cruise;
    const far = c.behind + 2.6 * r.i; // (each a bit further than the last, so they don't come back on top of each other)
    if (gap < -far && !rider.finished) { r.s = rider.s - far; r.v = Math.max(r.v, rider.speed); } // (out of sight behind the camera, it's never further back than this)

    // ---- how fast
    let want;
    if (rider.finished) want = 0; // (below)
    else if (left < c.lastStretch) want = gap > -4 ? Math.min(rider.speed * 0.55, cruise * 0.6) : rider.speed * 0.9; // the end's in sight: he goes by them all
    else if (r.mood === 'chase') {
      want = rider.speed + clamp((r.goal - gap) * 2, 3, c.catchUp); // (boosting or not: whoever's just been left behind comes back for more)
      if (gap < BESIDE[0] + 1 && this.quiet < 0.7 * this.wait) want = rider.speed; // (he's only just bumped one: nobody comes by for a moment)
      if (gap >= r.goal - 0.5) r.mood = 'lead';
    } else if (r.mood === 'lead') {
      want = rider.speed + (r.goal - gap) * 0.8;
      if (gap < 1) r.mood = 'dawdle'; // (he's caught it up: let him by)
    } else {
      want = Math.min(rider.speed * c.dawdle, cruise * 0.8);
      if (gap < -2.5) this._chase(r);
    }
    const near = (gap - 0.7 * c.most) / (0.3 * c.most); // far enough ahead: ease off, and if he's stopped, so do they
    if (near > 0) want = Math.min(want, rider.speed * (1 - near));

    // ---- where across the road: it looks at a handful of places it could go, and takes the best
    const cap = r.maxLane, beside = gap > BESIDE[0] && gap < BESIDE[1] && !rider.finished;
    if ((r.laneT -= dt) <= 0) { r.laneT = this._between(c.weaveTime); r.lane = (this.random() * 2 - 1) * cap; r.his = his; } // (…and a glance back to see where he is: it won't notice him steering at it till the next one)
    const inWay = r === this.turn;
    const wish = rider.finished ? this.slots.get(r).lx : inWay ? clamp(his + r.off, -cap, cap) : gap < BESIDE[1] ? r.lx : r.lane;
    let lane = r.lx, best = Infinity;
    for (let k = -1; k <= 12; k++) {
      const at = k < 0 ? clamp(wish, -cap, cap) : ((k / 6) - 1) * cap;
      const through = (x) => (x - r.lx) * (x - at) < 0; // it would have to go right across x to get there
      let cost = (inWay ? 3 : 0.5) * Math.abs(at - wish) + 0.2 * Math.abs(at - r.lx);
      if (!inWay && gap >= BESIDE[1] && !rider.finished) cost += 4 * Math.max(0, c.aside - Math.abs(at - r.his)); // (it isn't its turn: out of his way)
      if (gap < BESIDE[1] && gap > BESIDE[0] - 6 && !rider.finished) { // coming by him: clear of him, and of the camera
        cost += 7 * Math.max(0, c.berth - Math.abs(at - his));
        if (beside && through(his)) cost += 30;
      }
      for (const q of [...herd, ...this.list]) { // clear of whoever is just in front of it, or next to it
        if (q === r || q.up === true || q.mode === 'air') continue;
        const d = q.s - r.s, room = q.mode ? 1.4 : 1.55, soon = (r.v - q.v) * 0.7; // (how much nearer they'll be in a moment)
        if (d < -4 + Math.min(0, soon) || d > 4 + Math.max(0, soon)) continue;
        cost += 6 * Math.max(0, room - Math.abs(at - q.lx));
        if (Math.abs(d) < 3.2 && through(q.lx)) cost += 12;
      }
      if (cost < best) { best = cost; lane = at; }
    }
    // not up beside him until it's over to one side
    if (gap > BESIDE[0] - 2 && gap < BESIDE[0] + 1.5 && Math.abs(r.lx - his) < 1.7 && !rider.finished) want = Math.min(want, rider.speed - 3);

    // ---- what it mustn't go past
    let stop = Math.min(wall - r.halfLen - c.wallRoom, rider.finished ? Infinity : m.finish - r.halfLen - 1.5);
    if (rider.finished) {
      const at = rider.s + rider.speed ** 2 / (2 * this.cfg.finishDecel);
      stop = Math.min(stop, Math.max(at - this.slots.get(r).back, m.bodyEnd + r.halfLen + 0.5));
      want = clamp((stop - r.s) * 2.2, 0, 17);
    }
    want = Math.min(want, stop > r.s ? Math.sqrt(2 * BRAKE * 0.8 * (stop - r.s)) : 0);
    r.v = Math.max(0, r.v + clamp(want - r.v, -BRAKE * dt, ACCEL * (gap < 0 ? 1.6 : 1) * dt));
    let s = r.s + r.v * dt;
    for (const q of this.list) { // it can't drive through the one in front, either
      if (q === r || q.mode === 'air' || q.s <= r.s || Math.abs(q.lx - r.lx) > r.halfWide + q.halfWide) continue;
      if (s > q.s - r.halfLen - q.halfLen) { s = Math.max(r.s, q.s - r.halfLen - q.halfLen); r.v = Math.min(r.v, q.v + 0.5); }
    }
    r.s = Math.max(r.s, Math.min(s, Math.max(stop, r.s), Math.max(r.s, rider.finished ? Infinity : rider.s + c.most)));

    const most = Math.min(c.slide, 0.6 + 0.5 * r.v), vx = clamp((lane - r.lx) * 3.5, -most, most);
    r.vx += clamp(vx - r.vx, -40 * dt, 40 * dt);
    r.lx = clamp(r.lx + r.vx * dt, -cap, cap);
    r.yaw += (Math.atan2(r.vx, Math.max(7, r.v)) * 0.8 - r.yaw) * Math.min(1, dt * 9); // it points where it's going
  }

  _chase(r) { r.mood = 'chase'; r.goal = this._between(this.c.lead); }

  // nobody drives through anybody: whoever's too close is moved over
  _apart(dt, herd) {
    const push = 7 * dt, L = this.list;
    for (const a of L) {
      if (a.mode !== 'race') continue;
      for (const b of L) if (b.i > a.i && b.mode === 'race' && Math.abs(a.s - b.s) < a.halfLen + b.halfLen + 0.1) {
        const d = a.lx - b.lx, over = a.halfWide + b.halfWide + 0.12 - Math.abs(d);
        if (over > 0) { const k = (d >= 0 ? 1 : -1) * Math.min(push, over / 2); a.lx = clamp(a.lx + k, -a.maxLane, a.maxLane); b.lx = clamp(b.lx - k, -b.maxLane, b.maxLane); }
      }
      for (const h of herd) if (!h.up && Math.abs(a.s - h.s) < 2.9) {
        const d = a.lx - h.lx, over = 1.4 - Math.abs(d);
        if (over > 0) a.lx = clamp(a.lx + (d >= 0 ? 1 : -1) * Math.min(1.7 * push, over), -a.maxLane, a.maxLane);
      }
    }
  }

  // he's won: each has a spot behind him to pull up at, where the camera (it's in front of
  // him now, looking back) can see it. The one furthest left takes the one on the left
  _park() {
    const spots = [{ back: 4.4, lx: 1.75 }, { back: 6.8, lx: 0.1 }, { back: 4.4, lx: -1.75 }];
    const order = [...this.list].sort((a, b) => b.lx - a.lx);
    this.slots = new Map(order.map((r, i) => { const at = spots[order.length === 2 && i === 1 ? 2 : i]; return [r, { ...at, lx: clamp(at.lx, -r.maxLane, r.maxLane) }]; }));
  }

  // Nothing drives, or lies, right in front of the camera. When he swerves toward one that's
  // just behind him, it's shouldered aside; with no room left there, it runs into the back of
  // him instead (and off it goes). Only one that's right beside the camera drops back out of sight
  _makeWay(r, dt, rider, lens, news) {
    const ahead = r.s - lens.s, clear = r.mode === 'race' ? 1.5 : 1.7;
    if (ahead < -2.4 || r.s > rider.s - 1 || r.h > 2.4) return;
    const d = r.lx - lens.lx, side = d >= 0 ? 1 : -1, over = clear - Math.abs(d);
    if (over <= 0) return;
    const cap = r.mode === 'race' ? r.maxLane : Math.max(0.3, this.road.shape.halfWidthAt(r.h + 0.4) - SIZE.long);
    const room = cap - side * r.lx;
    r.lx += side * Math.min(over, 14 * dt, Math.max(0, room));
    if (r.mode === 'race' && room < 0.05 && ahead > 1) { r.v = Math.max(r.v, rider.speed + 9); r.s += 5 * dt; }
    if (ahead < 1 && Math.abs(r.lx - lens.lx) < 0.95) this._dropBack(r, rider, news);
  }

  // ---- bumping ---------------------------------------------------------------------------
  _touch(r, rider, his, news) {
    if (r.mode === 'up' || rider.speed < 1.5 || r.h > 1.7) return;
    if (r.mode !== 'race' && r.t < 0.35) return; // (it's only just been hit)
    const d = r.s - rider.s, dl = r.lx - his;
    if (Math.abs(d) > r.halfLen + rider.halfLen || Math.abs(dl) > r.halfWide + rider.halfWide + this.c.reach) return;
    const again = r.mode !== 'race';
    this._send(r, { speed: rider.speed, dl, behind: d > 0.9 || again, his });
    this.quiet = 0;
    this.wait = this._between(this.c.breather);
    news.push({ type: 'bump', r, again, by: null });
  }

  // a racer on its way through the air, or spinning, takes any other it runs into with it
  _knockOn(a, b, news) {
    if (a.t < 0.08 || a.v < b.v + 3 || a.h > 1.7 || Math.abs(a.s - b.s) > a.halfLen + b.halfLen || Math.abs(a.lx - b.lx) > a.halfWide + b.halfWide) return;
    this._send(b, { speed: a.v * 0.85, dl: b.lx - a.lx, behind: true, his: a.lx });
    a.v *= 0.75;
    news.push({ type: 'bump', r: b, again: false, by: a });
  }

  // off it goes. speed: how fast whatever hit it was going; dl: how far to the left of that it is
  _send(r, { speed, dl, behind, his }) {
    const { track, shape, high } = this.road, R = this.random, k = Math.max(5, speed);
    const cap = shape.halfWidthAt(MID) - SIZE.long;
    let way = Math.abs(dl) > 0.12 ? Math.sign(dl) : R() < 0.5 ? 1 : -1;
    if (cap - way * r.lx < 1.2 && Math.abs(dl) < 0.8) way = -way; // (nowhere to go on that side)
    const end = track.marks.finish - r.s < 45; // close to the line: aside, not on ahead
    const fly = !end && R() < (behind ? this.c.fly : this.c.fly * 0.5);
    r.t = 0; r.crashed = false;
    r.yaw = r.mode === 'race' ? r.yaw : 0;
    if (fly) {
      r.mode = 'air';
      r.v = k * 1.1 + 5;
      r.vh = Math.min(this.c.toss * (0.75 + 0.25 * Math.min(2, k / this.cfg.cruise)), Math.sqrt(2 * GRAV * Math.max(0.5, high - r.h)));
      r.vx = way * (1.8 + 2.2 * R());
      r.w.set((R() < 0.7 ? 1 : -1) * (6 + 4 * R()), (R() - 0.5) * 6, -way * (2 + 4 * R())); // head over heels
    } else {
      r.mode = 'spin';
      r.v = end ? k * 0.6 : k * 1.08 + 3.5;
      r.vh = 0;
      r.vx = way * (4 + 2.5 * R());
      r.w.set(0, way * this.c.spin * (0.85 + 0.3 * R()), 0); // round and round like a top
      if (r.h > MID + 0.3) { r.mode = 'air'; r.vh = 3; }
    }
  }

  // how high the middle of it is when it's lying on the road the way it's turned now
  _rest(r) {
    const x = _v.copy(X).applyQuaternion(r.q).y, z = _v.copy(Z).applyQuaternion(r.q).y, y = _v.copy(Y).applyQuaternion(r.q).y;
    return Math.abs(x) * SIZE.wide + Math.abs(z) * SIZE.long + (y > 0 ? y * SIZE.down : -y * SIZE.up);
  }

  _tumble(r, dt, rider, wall, news) {
    const { track, shape } = this.road, crash = () => { if (!r.crashed) { r.crashed = true; news.push({ type: 'crash', r }); } };
    r.t += dt;
    if (r.mode === 'up') { // a hop, and it's back on its wheels
      const k = Math.min(1, r.t / 0.45);
      r.q.slerp(LEVEL, Math.min(1, dt * 12));
      r.h = MID + 4 * 0.8 * k * (1 - k);
      if (k === 1) { r.mode = 'race'; r.q.identity(); r.h = MID; r.v = r.vx = 0; }
      return;
    }
    if (r.mode !== 'down') { // turn
      const rate = r.w.length();
      if (rate > 1e-3) r.q.premultiply(_q.setFromAxisAngle(_v.copy(r.w).divideScalar(rate), rate * dt)).normalize();
    }
    const before = r.s;
    r.s += r.v * dt;
    r.lx += r.vx * dt;
    // it hits the side: the tunnel's wall, or the fence
    const cap = Math.max(0.3, shape.halfWidthAt(r.h + 0.4) - SIZE.long);
    if (Math.abs(r.lx) > cap) {
      const side = Math.sign(r.lx);
      r.lx -= side * Math.min(Math.abs(r.lx) - cap, 12 * dt); // (the walls lean in: ease it back rather than jump)
      if (r.vx * side > 0) r.vx *= -0.4;
      if (r.mode === 'spin') { crash(); r.mode = 'air'; r.vh = 4.5; r.w.set((this.random() - 0.5) * 4, r.w.y * 0.3, side * 7); r.v *= 0.8; } // over it goes
    }
    // it flies into a wall that's still standing: that goes too
    if (before < wall && r.s + r.halfLen >= wall && !rider.finished) news.push({ type: 'wall', r });
    const line = track.marks.finish - 1.5; // …and never over the line before him
    if (!rider.finished && r.s > line) { r.s = Math.max(before, line); r.v *= 0.2; }

    if (r.mode === 'spin') {
      r.v = Math.max(0, r.v - 7 * dt);
      r.w.y *= 1 - 0.5 * dt;
      if (r.t > 1.1) { crash(); r.mode = 'air'; r.vh = 4; r.w.set(3, r.w.y * 0.3, -6 * Math.sign(r.vx || 1)); } // it trips, and over it goes
    } else if (r.mode === 'air') {
      r.vh -= GRAV * dt;
      r.h += r.vh * dt;
      const rest = this._rest(r);
      if (r.h < rest) {
        r.h = rest;
        if (r.vh < 0) {
          if (r.t > 0.15) crash();
          r.v *= 0.8; r.vx *= 0.7; r.w.multiplyScalar(0.65);
          r.vh = -r.vh * 0.36;
          if (r.vh < 1.4) { r.mode = 'down'; r.vh = 0; }
        }
      }
    } else { // sliding to a stop, onto its side, its roof or its wheels, whichever is nearest
      r.v = Math.max(0, r.v - 17 * dt);
      r.vx *= Math.max(0, 1 - 5 * dt);
      let up = null, best = 0;
      for (const axis of [X, Y]) { const y = _v.copy(axis).applyQuaternion(r.q).y; if (Math.abs(y) > Math.abs(best)) { best = y; up = axis; } }
      _v.copy(up).applyQuaternion(r.q).multiplyScalar(Math.sign(best) || 1);
      const lie = _q.setFromUnitVectors(_v, Y).multiply(r.q);
      r.q.slerp(lie, Math.min(1, dt * 9));
      r.h += (this._rest(r) - r.h) * Math.min(1, dt * 15);
      if (r.t > this.c.downFor && r.v < 0.5) { // he's still about: back onto its wheels, where it lies
        news.push({ type: 'back', r });
        this._chase(r);
        r.t = 0;
        r.mode = 'up';
      }
    }
    if (r.s < rider.s - 10 && r.t > 0.5 && !rider.finished) this._dropBack(r, rider, news); // he's long gone, so it needn't wait
  }

  // behind him again and on its wheels, where he can't see it happen
  _dropBack(r, rider, news) {
    if (r.mode !== 'race') news.push({ type: 'back', r });
    r.s = Math.min(r.s, rider.s - this.c.behind - 2.6 * r.i);
    r.mode = 'race'; r.q.identity(); r.h = MID; r.yaw = 0; r.vx = 0; r.v = rider.speed;
    r.lx = clamp(r.lx, -r.maxLane, r.maxLane);
    this._chase(r);
  }
}
