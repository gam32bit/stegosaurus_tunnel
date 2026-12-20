// Try tail-coil settings before putting them in config.js: for each set of
// stego overrides, how much air where the tail passes under itself (must stay
// above 0; aim for 1 m+), how long the track is, the steepest slope (keep
// under 15°) and the widest gap where tiles fan out round the tightest bend.
// Usage: node scripts/coil.mjs '[{"size":"biggest"}, {"tailLoops":2.5,"coilLoose":46}]'
import * as THREE from 'three';
import { CFG } from '../src/config.js';
import { stegoTrack } from '../src/track.js';
import { stegoShape, stegoPlan } from '../src/creatures/stego.js';
const tries = JSON.parse(process.argv[2]);
for (const t of tries) {
  const cfg = structuredClone(CFG);
  Object.assign(cfg.stego, t.size ? cfg.stego.sizes[t.size] : {}, t);
  const track = stegoTrack(cfg), shape = stegoShape(cfg), m = track.marks, plan = stegoPlan(track, cfg);
  const a = new THREE.Vector3(), b = new THREE.Vector3();
  const tall = (s) => shape.H + plan.plate(s) + 0.6;
  let worst = Infinity, at = '';
  for (let s1 = 0; s1 < m.end; s1 += 1.5) for (let s2 = s1 + 40; s2 < m.end; s2 += 1.5) {
    track.toWorld(s1, 0, 0, a); track.toWorld(s2, 0, 0, b);
    const [lo, slo, hi, shi] = a.y < b.y ? [a, s1, b, s2] : [b, s2, a, s1];
    if (Math.hypot(a.x - b.x, a.z - b.z) >= plan.bellyHalf(shi) + shape.b + Math.sin(0.2) * plan.plate(slo) + 1) continue;
    const gap = hi.y - plan.belly(shi) - (lo.y + tall(slo));
    if (gap < worst) { worst = gap; at = `${s1.toFixed(0)}/${s2.toFixed(0)}`; }
  }
  let steep = 0; for (let s = 0; s < m.end; s += 0.5) steep = Math.max(steep, Math.abs(track.pitch(s)));
  console.log(JSON.stringify(t), 'gap', worst.toFixed(1), at, 'length', m.end.toFixed(0), 'finish', m.finish.toFixed(0), 'steep', (steep * 180 / Math.PI).toFixed(1), 'sliver', (4 * shape.b / cfg.stego.coilTight).toFixed(2));
}
