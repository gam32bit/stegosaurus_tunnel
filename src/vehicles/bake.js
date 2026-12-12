import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// A model built from dozens of little shapes costs one draw call per shape,
// and a phone feels every one. This welds together the pieces under `node`
// that share a solid (non-see-through) material and never move relative to
// each other, so e.g. a whole wheel becomes a handful of draws instead of
// twenty. See-through pieces are left alone, because welding them would stop
// three.js from sorting them back-to-front.
export function bake(node) {
  node.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(node.matrixWorld).invert();
  const rel = new THREE.Matrix4();
  const byMat = new Map();
  node.traverse((o) => {
    if (!o.isMesh || o.material.transparent || Array.isArray(o.material)) return;
    if (!byMat.has(o.material)) byMat.set(o.material, []);
    byMat.get(o.material).push(o);
  });
  for (const [mat, meshes] of byMat) {
    if (meshes.length < 2) continue;
    const geos = meshes.map((m) => {
      const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
      g.clearGroups();
      return g.applyMatrix4(rel.multiplyMatrices(inv, m.matrixWorld));
    });
    const merged = new THREE.Mesh(mergeGeometries(geos), mat);
    merged.renderOrder = meshes[0].renderOrder;
    node.add(merged);
    for (const m of meshes) m.removeFromParent();
  }
}
