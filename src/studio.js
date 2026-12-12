import * as THREE from 'three';
import { CFG } from './config.js';
import { makeCar } from './vehicles/car.js';
import { makeTrain } from './vehicles/train.js';
import { LampRig } from './vehicles/lamps.js';
import { Sfx } from './sfx.js';

// The vehicle studio: one vehicle at a time on a turntable, under the game's
// own lights, for comparing with the photos in references/. A grown-up tool,
// not part of the game; it only runs with `npm run dev` (open /studio.html).
//
// Buttons pick the vehicle and a view (¾, side, back = what the chase camera
// sees, front). "spin" turns the turntable, "roll" turns the wheels and
// puffs the steam as if driving, "show off" plays its pick-screen reaction
// with sound. Drag sideways to turn it by hand.
//
// URL extras for test stills: ?v=train&view=side&still (no buttons, frozen),
// ?yaw=2.4&pitch=0.25&dist=4.2&fov=30 for any angle, ?bare (black backdrop).
const q = new URLSearchParams(location.search);
const num = (k, d) => (q.has(k) ? parseFloat(q.get(k)) : d);
const still = q.has('still');
if (still) document.body.classList.add('still');

const VIEWS = { // yaw: 0 = looking at the nose, π = from behind (the chase view)
  three: { yaw: 0.75, pitch: 0.28, dist: 4.4 },
  side: { yaw: Math.PI / 2, pitch: 0.06, dist: 4.4 },
  back: { yaw: Math.PI, pitch: 0.2, dist: 4.4 },
  front: { yaw: 0, pitch: 0.12, dist: 4.4 },
};

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: still });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(q.has('bare') ? 0x000000 : 0x4a5266);
// the game's lights (main.js), so colors match what he'll see
scene.add(new THREE.HemisphereLight(0xd6deff, 0x1c1f2c, 2.4));
const sun = new THREE.DirectionalLight(0xffffff, 1.6);
sun.position.set(30, 60, -20);
scene.add(sun);
const fill = new THREE.DirectionalLight(0xffffff, 0.9); // a soft front light, like a lamp in the room
fill.position.set(-20, 25, 40);
scene.add(fill);
if (!q.has('bare')) {
  const floor = new THREE.Mesh(new THREE.CircleGeometry(4, 48), new THREE.MeshLambertMaterial({ color: 0x252a38 }));
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);
}
const rig = new LampRig(scene);
const sfx = new Sfx(CFG.sound);

const vehicles = { car: makeCar(CFG), train: makeTrain(CFG, scene) };
for (const v of Object.values(vehicles)) scene.add(v.group);
let current = null;
function show(name) {
  current = vehicles[name] ?? vehicles.car;
  for (const v of Object.values(vehicles)) v.group.visible = v === current;
  rig.use(...current.lamps);
  document.querySelectorAll('[data-v]').forEach((b) => b.classList.toggle('on', b.dataset.v === current.name));
}

const view = { ...(VIEWS[q.get('view')] ?? VIEWS.three) };
view.yaw = num('yaw', view.yaw);
view.pitch = num('pitch', view.pitch);
view.dist = num('dist', view.dist);
const target = new THREE.Vector3(0, num('ty', 0.6), 0);
const camera = new THREE.PerspectiveCamera(num('fov', 32), window.innerWidth / window.innerHeight, 0.05, 200);
let turn = 0; // the turntable's angle
function place() {
  const yaw = view.yaw - turn;
  camera.position.set(
    target.x + Math.sin(yaw) * Math.cos(view.pitch) * view.dist,
    target.y + Math.sin(view.pitch) * view.dist,
    target.z + Math.cos(yaw) * Math.cos(view.pitch) * view.dist,
  );
  camera.lookAt(target);
}
function setView(name) {
  Object.assign(view, VIEWS[name]);
  turn = 0;
  document.querySelectorAll('[data-view]').forEach((b) => b.classList.toggle('on', b.dataset.view === name));
}

let spinning = !still, rolling = false;
const spinBtn = document.getElementById('spin'), rollBtn = document.getElementById('roll');
const sync = () => { spinBtn.classList.toggle('on', spinning); rollBtn.classList.toggle('on', rolling); };
spinBtn.onclick = () => { spinning = !spinning; sync(); };
rollBtn.onclick = () => { rolling = !rolling; sync(); };
document.querySelectorAll('[data-v]').forEach((b) => (b.onclick = () => show(b.dataset.v)));
document.querySelectorAll('[data-view]').forEach((b) => (b.onclick = () => { setView(b.dataset.view); spinning = false; sync(); }));
const showOff = () => {
  sfx.unlock();
  current.react();
  // the same show-off as the pick screen
  if (current.name === 'car') { sfx.rev(0, true); sfx.rev(0, true, 0.38); } else { sfx.chugga(); setTimeout(() => sfx.toot(2), 820); }
};
document.getElementById('show').onclick = showOff;

// drag to turn; a tap (no drag) on the canvas shows off
let drag = null;
renderer.domElement.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, turn, moved: false }; });
window.addEventListener('pointermove', (e) => {
  if (!drag) return;
  if (Math.abs(e.clientX - drag.x) > 6) { drag.moved = true; spinning = false; sync(); }
  turn = drag.turn - (e.clientX - drag.x) * 0.01;
});
window.addEventListener('pointerup', () => { if (drag && !drag.moved) showOff(); drag = null; });

window.addEventListener('resize', () => {
  renderer.setSize(window.innerWidth, window.innerHeight);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
});

show(q.get('v') ?? 'car');
if (q.has('view')) setView(q.get('view'));
sync();

function frame(dt) {
  if (spinning) turn += dt * 0.45;
  place();
  current.update(dt, rolling ? 6 : 0, 0, 0);
  rig.update();
  renderer.render(scene, camera);
}
if (still) {
  for (let i = 0; i < 90; i++) current.update(1 / 60, num('speed', 0), 0, 0); // settle, puff a little steam
  frame(0);
  window.__ready = true;
} else {
  const clock = new THREE.Clock();
  renderer.setAnimationLoop(() => frame(Math.min(clock.getDelta(), 0.05)));
}
