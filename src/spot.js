import * as THREE from 'three';

// The glowing ring on the floor that everything he can choose stands on: a
// ring and a soft pool of light in it.
let tex = null;
function glowTexture() {
  if (tex) return tex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 4, 64, 64, 63);
  gr.addColorStop(0, 'rgba(255,255,255,0.9)');
  gr.addColorStop(0.6, 'rgba(255,255,255,0.35)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function makeRing(color, r) {
  const ring = new THREE.Mesh(new THREE.RingGeometry(r * 0.86, r, 56),
    new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.02;
  const pool = new THREE.Mesh(new THREE.CircleGeometry(r * 1.015, 40),
    new THREE.MeshBasicMaterial({ map: glowTexture(), color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.5 }));
  pool.rotation.x = -Math.PI / 2;
  pool.position.y = 0.015;
  return { ring, pool };
}

// a slow pulse; `flare` (0..1) is the flash as he picks it; `k` fades it all
export function glowRing({ ring, pool }, t, flare, k) {
  const pulse = 0.5 + 0.5 * Math.sin(t * 3);
  ring.material.opacity = Math.min(1, 0.45 + 0.3 * pulse + flare) * k;
  pool.material.opacity = Math.min(1, 0.35 + 0.15 * pulse + 0.6 * flare) * k;
  ring.scale.setScalar(1 + 0.12 * flare);
}
