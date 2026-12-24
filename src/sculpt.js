import * as THREE from 'three';

// Sculpting smooth toys in code. The farm toys (creatures/toys.js) are moulded
// plastic: a leg melts into a body, a nose into a face. Rather than sticking balls
// and tubes together, a toy here is one SHAPE: a function (x, y, z) → how far that
// point is outside the surface (negative = inside). Simple shapes are melted
// together with smin(), and sculpt() wraps a skin round the result.
//
// Then it's painted, two ways, both with clean edges:
//   paint:  everything inside another shape gets a color (a hoof, a muzzle): the
//           skin's triangles are cut along the line where the two meet
//   decals: thin things laid on the surface, following its curves: eyes, spots,
//           straps, a smile
// The colors are in the corners of the triangles, not in a picture, so a whole toy
// is ONE thing to draw, all toys share one material (toyMaterial()), and the smoke
// tests can build them without a browser.

// ---- shapes -----------------------------------------------------------------
// (Math.hypot is many times slower than this, and a toy takes millions of them)
export const len = (x, y, z = 0) => Math.sqrt(x * x + y * y + z * z);
// two shapes melted together over a distance k; and the bit of `a` that's outside `b`
export const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
export const minus = (a, b, k) => -smin(-a, b, k);
// an egg, its radii rx, ry, rz
export const egg = (x, y, z, rx, ry, rz) => {
  const k0 = len(x / rx, y / ry, z / rz);
  return k0 < 1e-6 ? -Math.min(rx, ry, rz) : (k0 * (k0 - 1)) / len(x / (rx * rx), y / (ry * ry), z / (rz * rz));
};
// a sausage from a to b, ra thick at one end and rb at the other
export const limb = (x, y, z, ax, ay, az, bx, by, bz, ra, rb = ra) => {
  const dx = bx - ax, dy = by - ay, dz = bz - az, px = x - ax, py = y - ay, pz = z - az;
  const t = Math.min(1, Math.max(0, (px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz)));
  return len(px - dx * t, py - dy * t, pz - dz * t) - (ra + (rb - ra) * t);
};

// ---- the skin ----------------------------------------------------------------
// shape: the toy; box: [[x0, y0, z0], [x1, y1, z1]] that holds all of it; cell: how
// fine the skin is; color: what it's made of; paint: [[color, shape], …], each over
// the ones before it; decals: see below. Returns a BufferGeometry.
export function sculpt({ shape, box, cell, color, paint = [], decals = [] }) {
  const [lo, hi] = box, n = lo.map((v, i) => Math.ceil((hi[i] - v) / cell) + 1);
  const [nx, ny, nz] = n, at = (i, j, k) => i + nx * (j + ny * k);
  // how far every grid point is from the surface — worked out only near it: in blocks
  // of STEP cells, first one point in the middle, and the rest only if it's close
  const STEP = 4, val = new Float32Array(nx * ny * nz), far = STEP * cell * 0.9 * 1.7;
  for (let k0 = 0; k0 < nz; k0 += STEP) for (let j0 = 0; j0 < ny; j0 += STEP) for (let i0 = 0; i0 < nx; i0 += STEP) {
    const mid = shape(lo[0] + (i0 + 1.5) * cell, lo[1] + (j0 + 1.5) * cell, lo[2] + (k0 + 1.5) * cell), all = Math.abs(mid) > far;
    for (let k = k0; k < Math.min(nz, k0 + STEP); k++) for (let j = j0; j < Math.min(ny, j0 + STEP); j++) for (let i = i0; i < Math.min(nx, i0 + STEP); i++)
      val[at(i, j, k)] = all ? mid : shape(lo[0] + i * cell, lo[1] + j * cell, lo[2] + k * cell);
  }
  // which way is out, at a point; and the nearest bit of surface to it
  const E = cell * 0.4;
  const out = (x, y, z) => { // (measured at four points round it, the corners of a tent)
    const a = shape(x + E, y - E, z - E), b = shape(x - E, y - E, z + E), c = shape(x - E, y + E, z - E), d = shape(x + E, y + E, z + E);
    const gx = a - b - c + d, gy = -a - b + c + d, gz = -a + b - c + d, l = len(gx, gy, gz) || 1;
    return [gx / l, gy / l, gz / l, l / (4 * E)];
  };
  const settle = (p) => {
    const [gx, gy, gz, g] = out(...p); // (g is about 1 but at a crease, where chasing one side or the other would leave it ragged)
    const d = Math.max(-cell, Math.min(cell, shape(...p) / Math.max(0.5, g))) * Math.min(1, Math.max(0.15, (g - 0.75) * 5));
    p[0] -= gx * d; p[1] -= gy * d; p[2] -= gz * d;
    return p;
  };
  // one point in every cell the surface goes through, in the middle of where it
  // does; then a square between the four cells round every edge it crosses
  const pts = [], id = new Int32Array(nx * ny * nz).fill(-1), v = new Float64Array(8);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let mask = 0;
    for (let c = 0; c < 8; c++) { v[c] = val[at(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))]; if (v[c] < 0) mask |= 1 << c; }
    if (mask === 0 || mask === 255) continue;
    let x = 0, y = 0, z = 0, m = 0;
    for (let a = 0; a < 8; a++) for (const bit of [1, 2, 4]) {
      const b = a | bit;
      if (b === a || (v[a] < 0) === (v[b] < 0)) continue;
      const t = v[a] / (v[a] - v[b]);
      x += (a & 1) + (bit === 1 ? t : 0); y += ((a >> 1) & 1) + (bit === 2 ? t : 0); z += (a >> 2) + (bit === 4 ? t : 0); m++;
    }
    id[at(i, j, k)] = pts.length;
    pts.push(settle([lo[0] + (i + x / m) * cell, lo[1] + (j + y / m) * cell, lo[2] + (k + z / m) * cell]));
  }
  let tris = []; // [a, b, c, color]
  const base = 0, colors = [color];
  const quad = (a, b, c, d, flip) => { if (Math.min(a, b, c, d) < 0) return; if (flip) tris.push([a, c, b, base], [a, d, c, base]); else tris.push([a, b, c, base], [a, c, d, base]); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const s = val[at(i, j, k)] < 0;
    if (s !== val[at(i + 1, j, k)] < 0) quad(id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i, j - 1, k)], !s);
    if (s !== val[at(i, j + 1, k)] < 0) quad(id[at(i - 1, j, k - 1)], id[at(i - 1, j, k)], id[at(i, j, k)], id[at(i, j, k - 1)], !s);
    if (s !== val[at(i, j, k + 1)] < 0) quad(id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i, j, k)], id[at(i - 1, j, k)], !s);
  }

  // ---- paint: cut the triangles along each color's edge. Two that share a side
  // are cut at the very same point of it, so no cracks open
  for (const [c, inside] of paint) {
    const col = colors.push(c) - 1, d = pts.map((p) => inside(...p)), cuts = new Map(), next = [];
    const split = (a, b) => {
      const [p, q] = a < b ? [a, b] : [b, a], key = p * 1048576 + q;
      if (!cuts.has(key)) {
        let t0 = 0, t1 = 1; // home in on where the edge crosses the line
        const A = pts[p], B = pts[q], on = (t) => [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t], sa = d[p] < 0;
        for (let n = 0; n < 9; n++) { const t = (t0 + t1) / 2; if (inside(...on(t)) < 0 === sa) t0 = t; else t1 = t; }
        cuts.set(key, pts.push(settle(on((t0 + t1) / 2))) - 1);
      }
      return cuts.get(key);
    };
    for (const [a, b, e, was] of tris) {
      const k = [a, b, e], ins = k.map((i) => d[i] < 0), count = ins.filter(Boolean).length;
      if (count === 0) { next.push([a, b, e, was]); continue; }
      if (count === 3) { next.push([a, b, e, col]); continue; }
      const odd = ins.indexOf(count === 1), p = k[odd], q = k[(odd + 1) % 3], r = k[(odd + 2) % 3], pq = split(p, q), pr = split(p, r); // the corner on its own
      const mine = count === 1 ? col : was, theirs = count === 1 ? was : col;
      next.push([p, pq, pr, mine], [pq, q, r, theirs], [pq, r, pr, theirs]);
    }
    tris = next;
  }

  // ---- put it together: every corner once for each color it touches
  const pos = [], nrm = [], rgb = [], idx = [], seen = new Map(), shade = colors.map((c) => new THREE.Color(c));
  const add = (p, o, c) => { pos.push(...p); nrm.push(o[0], o[1], o[2]); rgb.push(c.r, c.g, c.b); return pos.length / 3 - 1; };
  for (const [a, b, c, col] of tris) for (const i of [a, b, c]) {
    const key = i * 64 + col;
    if (!seen.has(key)) seen.set(key, add(pts[i], out(...pts[i]), shade[col]));
    idx.push(seen.get(key));
  }

  // ---- decals: thin things laid on the surface, following it. Later ones lie on top
  // of earlier ones. Each has a color, and is one of:
  //   oval: [ru, rv, tilt] or area: [[u, v], …] (corners of a smooth outline), laid out
  //     flat round `at`, a point close to the surface, then dropped onto it. turn: which
  //     way it's put on from (0 = the front, π/2 = the toy's left side, radians); tip:
  //     how far from above. (u runs to the toy's left if it's put on from the front.)
  //   line: [[u, v], …], in the same way: a stroke through those points
  //   wrap: [[x, y, z], …]: a strap through those points, each pulled onto the surface
  //     width: a stroke's or strap's: a number, or one for each point
  decals.forEach((D, layer) => {
    const c = new THREE.Color(D.color), lift = (D.lift ?? 0.0035) + layer * 0.0002, turn = D.turn ?? 0, tip = D.tip ?? 0, first = idx.length;
    const back = [Math.sin(turn) * Math.cos(tip), Math.sin(tip), Math.cos(turn) * Math.cos(tip)]; // from the surface out to where it comes from
    const right = [Math.cos(turn), 0, -Math.sin(turn)], up = [back[1] * right[2] - back[2] * right[1], back[2] * right[0] - back[0] * right[2], back[0] * right[1] - back[1] * right[0]];
    const stick = (p) => { const o = out(...p); return add(p.map((x, i) => x + o[i] * lift), o, c); };
    const drop = (u, w) => {
      const p = D.at.map((f, i) => f + right[i] * u + up[i] * w + back[i] * (D.off ?? 0.1));
      for (let n = 0, gone = 0; n < 60 && gone < 0.25; n++) { const d = shape(...p); if (d < 0.0004) break; const go = Math.min(d * 0.8, 0.05); gone += go; for (let i = 0; i < 3; i++) p[i] -= back[i] * go; }
      return stick(p);
    };
    const pull = (p) => { p = [...p]; for (let n = 0; n < 12; n++) { const [gx, gy, gz] = out(...p), d = shape(...p); if (Math.abs(d) < 0.0004) break; p[0] -= gx * d * 0.9; p[1] -= gy * d * 0.9; p[2] -= gz * d * 0.9; } return p; };
    // rows of points across a strip or round a ring, joined up
    const join = (rows, wrap) => { for (let r = 1; r < rows.length; r++) { const A = rows[r - 1], B = rows[r], m = A.length; for (let i = 0; i < (wrap ? m : m - 1); i++) { const j = (i + 1) % m; idx.push(A[i], B[i], B[j], A[i], B[j], A[j]); } } };
    // a smooth curve through some points, about `step` apart: [[…point, width], …]
    const curve = (L, closed, step) => {
      const m = L.length, pt = (i) => L[closed ? (i + m) % m : Math.min(m - 1, Math.max(0, i))], wide = (i) => (Array.isArray(D.width) ? D.width[Math.min(i, D.width.length - 1)] : D.width ?? 0), fine = [];
      for (let i = 0; i < (closed ? m : m - 1); i++) {
        const [p0, p1, p2, p3] = [-1, 0, 1, 2].map((o) => pt(i + o)), n = Math.max(1, Math.ceil(Math.sqrt(p1.reduce((q, v, x) => q + (p2[x] - v) ** 2, 0)) / step));
        for (let k = 0; k < n; k++) { const t = k / n; fine.push([...p1.map((_, x) => 0.5 * (2 * p1[x] + (p2[x] - p0[x]) * t + (2 * p0[x] - 5 * p1[x] + 4 * p2[x] - p3[x]) * t * t + (3 * p1[x] - p0[x] - 3 * p2[x] + p3[x]) * t * t * t)), wide(i) + (wide(i + 1) - wide(i)) * t]); }
      }
      if (!closed) fine.push([...L.at(-1), wide(m - 1)]);
      return fine;
    };
    const ACROSS = [-1, -0.4, 0.4, 1];
    if (D.oval || D.area) { // rings, from the middle out
      const RINGS = 5, rim = D.area ? curve(D.area, true, 0.012) : Array.from({ length: 28 }, (_, i) => {
        const [ru, rv, tilt = 0] = D.oval, a = (i / 28) * Math.PI * 2, x = Math.cos(a) * ru, y = Math.sin(a) * rv;
        return [x * Math.cos(tilt) - y * Math.sin(tilt), x * Math.sin(tilt) + y * Math.cos(tilt)];
      });
      const mid = [0, 1].map((x) => rim.reduce((q, p) => q + p[x], 0) / rim.length);
      join(Array.from({ length: RINGS + 1 }, (_, r) => rim.map(([u, w]) => drop(mid[0] + ((u - mid[0]) * r) / RINGS, mid[1] + ((w - mid[1]) * r) / RINGS))), true);
    } else if (D.line) {
      const fine = curve(D.line, false, D.step ?? 0.012);
      join(fine.map(([u, w, h], i) => {
        const [a, b] = [fine[Math.max(0, i - 1)], fine[Math.min(fine.length - 1, i + 1)]], l = len(b[0] - a[0], b[1] - a[1]) || 1, end = i === 0 || i === fine.length - 1 ? 0.55 : 1; // (rounded off)
        return ACROSS.map((k) => drop(u + ((b[1] - a[1]) / l) * k * h * end * 0.5, w - ((b[0] - a[0]) / l) * k * h * end * 0.5));
      }), false);
    } else {
      const fine = curve(D.wrap, false, D.step ?? 0.02).map((q) => [pull(q.slice(0, 3)), q[3]]);
      join(fine.map(([p, h], i) => {
        const a = fine[Math.max(0, i - 1)][0], b = fine[Math.min(fine.length - 1, i + 1)][0], o = out(...p), t = b.map((v, x) => v - a[x]);
        const side = [o[1] * t[2] - o[2] * t[1], o[2] * t[0] - o[0] * t[2], o[0] * t[1] - o[1] * t[0]], l = len(...side) || 1;
        return ACROSS.map((k) => stick(pull(p.map((v, x) => v + (side[x] / l) * k * h * 0.5))));
      }), false);
    }
    // face them all outward
    const P = (i) => [pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]];
    for (let t = first; t < idx.length; t += 3) {
      const [a, b, e] = [P(idx[t]), P(idx[t + 1]), P(idx[t + 2])], o = idx[t + 1] * 3;
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], wx = e[0] - a[0], wy = e[1] - a[1], wz = e[2] - a[2];
      if ((uy * wz - uz * wy) * nrm[o] + (uz * wx - ux * wz) * nrm[o + 1] + (ux * wy - uy * wx) * nrm[o + 2] < 0) [idx[t + 1], idx[t + 2]] = [idx[t + 2], idx[t + 1]];
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3));
  g.setIndex(idx);
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

// shiny plastic, every toy's: a little of its own color shows even in the dark, as
// with the tiles (tiles.js)
let plastic = null;
export function toyMaterial() {
  if (plastic) return plastic;
  plastic = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 55, specular: 0x4a4a4a });
  plastic.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * 0.2;');
  };
  return plastic;
}
