import * as THREE from 'three';

// The camera on the screens before a race (title, driver, vehicle, level). Each
// screen has a view: a function (camera, pos, look) that says where to be and
// what to look at on this phone's screen. Going to the next screen glides from
// wherever the camera is now to that screen's view.
export class StageCam {
  constructor(camera) {
    this.camera = camera;
    this.look = new THREE.Vector3();
    this.fog = 0;          // 0 = the ride's fog, 1 = pushed far back (to see the whole creature)
    this._p = new THREE.Vector3(); this._l = new THREE.Vector3();
    this._p0 = new THREE.Vector3(); this._l0 = new THREE.Vector3();
    this.k = 1;
  }

  // go to a view over `dur` seconds (0 = cut straight there)
  to(view, dur = 0, fog = 0) {
    this._p0.copy(this.camera.position);
    this._l0.copy(this.look);
    this.fog0 = this.fog; this.fog1 = fog;
    this.view = view; this.dur = dur;
    this.k = dur > 0 ? 0 : 1;
    this.update(0);
  }

  get arrived() { return this.k >= 1; }

  update(dt) {
    if (this.k < 1) this.k = Math.min(1, this.k + dt / this.dur);
    const e = this.k * this.k * (3 - 2 * this.k);
    this.view(this.camera, this._p, this._l);
    this.camera.position.lerpVectors(this._p0, this._p, e);
    this.look.lerpVectors(this._l0, this._l, e);
    this.camera.lookAt(this.look);
    this.fog = this.fog0 + (this.fog1 - this.fog0) * e;
  }
}

// How far back to stand, in the direction `back` (from what it looks at toward
// the camera), for every point to be on the screen. `drop` moves the middle of
// it down the screen (0.3 = 30% of the way to the bottom), leaving room above;
// `fill` is how much of the screen's width and height it may take up.
const right = new THREE.Vector3(), over = new THREE.Vector3(), q = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
export function standBack(camera, points, aim, back, { drop = 0, fill = 0.96 } = {}, outPos, outLook) {
  const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), tanH = tanV * camera.aspect;
  right.crossVectors(UP, back).normalize();
  over.crossVectors(back, right);
  let d = 0;
  for (const p of points) {
    q.subVectors(p, aim);
    const y = q.dot(over);
    d = Math.max(d, q.dot(back) + Math.max(Math.abs(q.dot(right)) / (tanH * fill), Math.abs(y) / (tanV * fill * (1 + (y > 0 ? drop : -drop)))));
  }
  outPos.copy(aim).addScaledVector(back, d);
  outLook.copy(aim).addScaledVector(over, drop * tanV * d);
  return d;
}

// is the pointer (pixels) on something standing at `foot`, `half` wide either side
// of its middle and `tall` high?
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _r = new THREE.Vector3();
export function pointingAt(camera, x, y, foot, half, tall) {
  _r.setFromMatrixColumn(camera.matrixWorld, 0).multiplyScalar(half);
  onScreen(camera, _a.copy(foot), _a);
  onScreen(camera, _b.copy(foot).setY(foot.y + tall), _b);
  const top = Math.min(_a.y, _b.y), low = Math.max(_a.y, _b.y), mid = (_a.x + _b.x) / 2;
  const wide = Math.abs(onScreen(camera, _b.copy(foot).add(_r), _b).x - _a.x);
  return Math.abs(x - mid) <= wide && y >= top - 4 && y <= low + wide * 0.4;
}

// where a world point is on the screen, in pixels from the top left
export function onScreen(camera, point, out = new THREE.Vector3()) {
  out.copy(point).project(camera);
  return out.set((out.x + 1) * 0.5 * window.innerWidth, (1 - out.y) * 0.5 * window.innerHeight, out.z);
}
