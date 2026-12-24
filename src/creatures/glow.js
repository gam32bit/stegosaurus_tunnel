import * as THREE from 'three';

// Light running through a creature's tiles: a flash round a gate or wall as he
// goes through it, a rainbow on ahead of him in a boost, and a band of rainbow
// running the length of the creature (the intro's, and the finish's). Every tile
// knows how far along the track it is (tile.s); that's all this goes by — but the
// barn's also have a hue of their own (tile.hue), since so many of them are near
// the same bit of road, and a big floor lights up less than the rest (tile.dim).
const fract = (x) => x - Math.floor(x);

export class Glow {
  // sets: the creature's TileSets; from, to: where along the track it starts and ends
  constructor(sets, from, to) {
    Object.assign(this, { sets, from, to, pulses: [], wave: null, glowing: false });
  }

  flash(s, t, k = 1) { this.pulses.push({ s, t0: t, k }); }

  // a band of light setting off from `from` at `speed` m/s (negative runs back
  // toward the start)
  run(t, from, speed) { this.wave = { t0: t, from, speed }; }
  get waving() { return this.wave !== null; }

  // everything dark again, at once
  off() {
    this.wave = null;
    this.pulses.length = 0;
    for (const set of this.sets) for (const tile of set.tiles) tile.glow = 0;
    for (const set of this.sets) set.syncColors();
    this.glowing = false;
  }

  update(t, riderS, boostK) {
    const { pulses, sets } = this;
    while (pulses.length && t - pulses[0].t0 > 2.5) pulses.shift();
    let ws = null, dir = 1;
    if (this.wave) {
      dir = Math.sign(this.wave.speed);
      ws = this.wave.from + this.wave.speed * (t - this.wave.t0);
      if (ws > this.to + 80 || ws < this.from - 80) { this.wave = null; ws = null; }
    }
    if (!pulses.length && boostK <= 0 && !this.glowing && ws === null) return;
    let any = false;
    for (const set of sets) {
      for (const tile of set.tiles) {
        let g = 0, hue = 0;
        if (boostK > 0) { // a rainbow that runs on ahead of the car
          const d = tile.s - riderS;
          g = boostK * 0.8 * Math.exp(-(((d - 22) / 42) ** 2));
          hue = fract(tile.s * 0.012 - t * 0.8);
        }
        for (const p of pulses) {
          const gp = p.k * Math.exp(-(((tile.s - p.s) / 9) ** 2)) * Math.exp(-(t - p.t0) * 2.2);
          if (gp > g) { g = gp; hue = fract(tile.s * 0.03 + t * 0.6); }
        }
        if (ws !== null) {
          // a bright front with a rainbow trail fading out behind it
          const d = (tile.s - ws) * dir; // + = still ahead of the front
          const gw = d > 0 ? Math.exp(-((d / 7) ** 2)) : Math.exp(d / 34);
          if (gw > g) { g = gw; hue = fract(tile.s * 0.011 - t * 0.7); }
        }
        if (g > 0.01) {
          if (tile.hue !== undefined) hue = fract(tile.hue - t * 0.5);
          tile.glow = g * (tile.dim ?? 1);
          (tile.tint ??= new THREE.Color()).setHSL(hue, 1, 0.62);
          any = true;
        } else tile.glow = 0;
      }
    }
    for (const set of sets) set.syncColors();
    this.glowing = any;
  }
}
