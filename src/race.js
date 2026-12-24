// The horses' race. Pure numbers — no drawing, no sound, no clock of its own — so
// the smoke test can run it against every kind of driving. (oval.js draws them.)
//
// It isn't a fair race, and isn't meant to be. How far each horse is in front of him
// goes by how far round he is (config.js, oval.horses): so they bolt off in front,
// he reels them in one at a time, one comes back at him, and he passes the last
// just before the line, whether he taps like mad or hardly at all. If he stops, they
// wait for him. They run smoothly: each has its own speed, and only ever chases the
// spot where it ought to be. And they're polite: he has the whole road to weave about
// in, right to its edges, so whichever horse he's beside moves over to let him by: toward
// the edge if he's nearer the middle than it is, toward the middle if he's out at the edge.
const REACH = 8; // a jump starts this far before a wall, and lands as far after it (m)
// Which side of him it goes by on is settled while it's still a bit in front of him (this
// many meters, and further the faster he's catching it: it needs this many seconds), and
// stays so until it's CLEAR m behind him, out of the camera's way
const SETTLE = 3.5, SETTLE_TIME = 0.4, CLEAR = 12;
const passing = (r, rider) => { const d = r.s - rider.s; return d > -CLEAR && d < SETTLE + SETTLE_TIME * Math.max(0, rider.speed - r.v); };
const SLIDE = 10; // the quickest they go sideways (m/s): quicker than he can
const smooth = (k) => k * k * (3 - 2 * k);
const ease = (a, b, x) => smooth(Math.min(1, Math.max(0, (x - a) / (b - a))));

// how far in front of him a horse should be when he's at s
export function gapAt(gaps, s) {
  if (s <= gaps[0][0]) return gaps[0][1];
  for (let i = 1; i < gaps.length; i++) {
    const [s0, g0] = gaps[i - 1], [s1, g1] = gaps[i];
    if (s <= s1) return g0 + (g1 - g0) * smooth((s - s0) / (s1 - s0));
  }
  return gaps.at(-1)[1];
}

export class Race {
  // horses: { field: [{ lane, grid, gaps, after }, …], most, berth, jump }; walls: how far along each wall is (m)
  // decel: how fast he slows down past the finish (config.js, finishDecel)
  constructor(cfg, { finish, walls = [], decel = 32 }) {
    this.c = cfg;
    this.finish = finish;
    this.walls = walls;
    this.decel = decel;
    this.runners = cfg.field.map((h) => ({ ...h, s: h.grid, v: 0, lx: h.lane, inside: false, ahead: true, over: null })); // (over: the wall it's jumping)
    this.reset();
  }

  // line up for a fresh race (where, he says with his first step)
  reset() { this.fresh = true; this.down = new Set(); }
  // that wall's been smashed: no need to jump it
  smashed(s) { this.down.add(s); }

  // How far left of the middle a horse would like to run (m): in its own lane, but where
  // that's closer to him than `berth`, over to one side. It starts to move as he comes up
  // behind it, and only goes back once he's well past (or it's well past him).
  across(r, rider) {
    const { berth, berthInside, edge } = this.c, side = Math.sign(r.lane), own = Math.abs(r.lane), d = r.s - rider.s;
    const his = -side * (rider.lane ?? 0); // how far out he is, on this horse's side of the road (his lane is + to the right)
    // does it go by between him and the middle of the road, or on the outside of him?
    if (this.fresh || !passing(r, rider)) r.inside = his > Math.min(own, edge - berth - 0.2) + (r.inside ? -0.3 : 0.3); // (0.3: or it would dither)
    const over = r.inside ? Math.min(own, his - berthInside) : Math.min(edge, Math.max(own, his + berth));
    const beside = d > 0 ? 1 - ease(11, 17, d) : 1 - ease(13, 20, -d); // (13: behind the camera)
    return side * (own + (over - own) * beside);
  }

  // Everyone moves sideways: the horses toward where they'd like to be, but never into
  // each other; and he gets told how much of the road is open to him (rider.room)
  spread(dt, rider) {
    const { berth, berthInside, apart } = this.c, room = [-Infinity, Infinity];
    for (const r of this.runners) {
      let to = this.across(r, rider);
      if (this.fresh) r.lx = to;
      for (const q of this.runners) if (q !== r && Math.abs(q.s - r.s) < 4) to = q.lx > r.lx ? Math.min(to, q.lx - apart) : Math.max(to, q.lx + apart);
      r.lx += Math.max(-SLIDE * dt, Math.min(SLIDE * dt, to - r.lx));
      if (!passing(r, rider)) continue;
      const by = (r.inside ? berthInside : berth) - 0.13; // (it's quicker than he is, so it's out of his way before he gets this close, unless it has nowhere to go)
      if (r.lx < -(rider.lane ?? 0)) room[1] = Math.min(room[1], -r.lx - by); else room[0] = Math.max(room[0], -r.lx + by);
    }
    rider.room = room;
  }

  // rider: { s, lane, speed, finished }; go: the light is green. Returns the horses he has
  // just passed, and those that have just passed him: [{ runner, i, passed }]
  step(dt, rider, go) {
    const news = [], { most } = this.c;
    this.runners.forEach((r, i) => {
      const gap = go || rider.s > 1 ? gapAt(r.gaps, rider.s) : r.grid;
      if (this.fresh) { r.s = rider.s + (rider.s > 1 ? gap : r.grid); r.v = 0; r.ahead = r.s > rider.s; r.over = null; return; }
      const want = rider.s + gap, slope = (gapAt(r.gaps, rider.s + 0.5) - gapAt(r.gaps, rider.s - 0.5));
      if (rider.finished) { // he's won: each pulls up at its own spot behind where he'll stop
        const left = Math.max(0, rider.s + rider.speed ** 2 / (2 * this.decel) + r.after - r.s);
        r.v = left < 0.02 ? Math.max(0, r.v - 60 * dt) : r.v ** 2 > 12 * left ? r.v - (r.v ** 2 / (2 * left)) * dt : Math.max(r.v - 12 * dt, Math.min(r.v + 12 * dt, Math.sqrt(12 * left), 7));
      } else r.v += (7 * (want - r.s) + 5 * (rider.speed * (1 + slope) - r.v)) * dt;
      r.v = Math.max(0, r.v); // never backward
      let s = Math.min(r.s + r.v * dt, rider.s + most);
      if (!rider.finished) s = Math.min(s, this.finish - 1); // never over the line before him
      if (s < r.s) s = r.s;
      r.v = dt > 0 ? (s - r.s) / dt : 0;
      r.s = s;
      // a jump, once begun, is finished, even if he smashes the wall underneath it
      if (r.over !== null && s - r.over >= REACH) r.over = null;
      r.over ??= this.walls.find((w) => Math.abs(s - w) < REACH && !this.down.has(w)) ?? null;
      const ahead = r.s > rider.s + (r.ahead ? -1.5 : 1.5); // (he's well past before it counts)
      if (ahead !== r.ahead) { r.ahead = ahead; if (!rider.finished) news.push({ runner: r, i, passed: !ahead }); }
    });
    this.spread(dt, rider);
    this.fresh = false;
    return news;
  }

  // how high off the road that horse is, jumping a wall (m); ahead: or how high it
  // will be this much further on
  jump(r, ahead = 0) {
    if (r.over === null) return 0;
    const k = (r.s + ahead - r.over) / REACH;
    return this.c.jump * Math.max(0, 1 - k * k);
  }

  // his place in the race just now: 1 = in front of all of them
  place(s) { return 1 + this.runners.filter((r) => r.s > s).length; }
}
