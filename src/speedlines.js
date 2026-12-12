import * as THREE from 'three';

// Speed lines for the boost: thin white streaks that shoot out toward the
// edges of the screen, cartoon-style, leaving the middle clear so the vehicle
// stays in plain view. They ride on the camera as ONE draw call (an instanced
// mesh of thin strips, each covering only a few pixels — cheap on a phone),
// and fade in and out with the boost. Numbers live in config.js (speedLines).

function streakTexture() {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 8;
  const g = c.getContext('2d');
  // faint at the inner end, bright in the middle, fading out at the tip
  const gr = g.createLinearGradient(0, 0, 64, 0);
  gr.addColorStop(0, 'rgba(255,255,255,0)');
  gr.addColorStop(0.35, 'rgba(255,255,255,1)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 2, 64, 4);
  g.fillStyle = 'rgba(255,255,255,0.35)';
  g.fillRect(0, 1, 64, 1);
  g.fillRect(0, 6, 64, 1);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3();
const _z = new THREE.Vector3(0, 0, 1), _c = new THREE.Color();

export class SpeedLines {
  // the camera must be added to the scene, or things riding on it never draw
  constructor(camera, cfg) {
    this.cfg = cfg.speedLines;
    this.camera = camera;
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.translate(0.5, 0, 0); // a strip from 0 to 1 along x: it starts at its spot and points outward
    this.mat = new THREE.MeshBasicMaterial({
      map: streakTexture(), transparent: true, opacity: 0, depthTest: false, depthWrite: false,
    });
    const n = this.cfg.count;
    this.mesh = new THREE.InstancedMesh(geo, this.mat, n);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1000; // over everything
    this.mesh.visible = false;
    camera.add(this.mesh);
    this.lines = [];
    for (let i = 0; i < n; i++) {
      const l = {};
      this._spawn(l, true);
      this.lines.push(l);
      // mostly white, a few with a faint rainbow tint to match the boost
      _c.setHSL(i / n, 1, i % 3 === 0 ? 0.82 : 0.97);
      this.mesh.setColorAt(i, _c);
    }
    this.mesh.instanceColor.needsUpdate = true;
  }

  _spawn(l, anywhere = false) {
    const c = this.cfg;
    l.ang = Math.random() * Math.PI * 2;
    l.r = anywhere ? c.clear + Math.random() * (1.25 - c.clear) : c.clear + Math.random() * 0.2;
    l.v = c.speed * (0.7 + Math.random() * 0.6);
    l.len = c.length * (0.6 + Math.random() * 0.8);
  }

  update(dt, k) {
    if (k <= 0.01) { this.mesh.visible = false; return; }
    this.mesh.visible = true;
    this.mat.opacity = this.cfg.opacity * Math.min(1, k * 1.3);
    const cam = this.camera, d = 1; // drawn on a sheet 1 m in front of the lens
    const ty = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * d, tx = ty * cam.aspect;
    for (let i = 0; i < this.lines.length; i++) {
      const l = this.lines[i];
      l.r += l.v * dt;
      if (l.r > 1.3) this._spawn(l);
      // place it on an oval the shape of the screen, pointing out from the middle
      const x = Math.cos(l.ang) * l.r * tx, y = Math.sin(l.ang) * l.r * ty;
      _p.set(x, y, -d);
      _q.setFromAxisAngle(_z, Math.atan2(y, x));
      _s.set(l.len * ty * (0.5 + l.r), this.cfg.width * ty, 1);
      _m.compose(_p, _q, _s);
      this.mesh.setMatrixAt(i, _m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
