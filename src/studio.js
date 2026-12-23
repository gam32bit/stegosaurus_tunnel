import * as THREE from 'three';
import { CFG } from './config.js';
import { makeCar } from './vehicles/car.js';
import { makeTrain } from './vehicles/train.js';
import { makeYellow } from './vehicles/yellow.js';
import { makeBlue } from './vehicles/blue.js';
import { Character, CHARACTERS } from './characters.js';
import { TOYS, makeToy } from './creatures/toys.js';
import { LampRig } from './vehicles/lamps.js';
import { Sfx } from './sfx.js';

// The studio: one vehicle, character or farm toy at a time on a turntable, under the
// game's own lights, for comparing with the photos in references/. A grown-up tool,
// not part of the game; it only runs with `npm run dev` (open /studio.html).
//
// Buttons pick the vehicle, who's driving it (or a character on their own), and a view (¾, side, back = what the chase camera
// sees, front). "spin" turns the turntable, "roll" turns the wheels and
// puffs the steam as if driving, "show off" plays its pick-screen reaction
// with sound. Drag sideways to turn it by hand.
//
// URL extras for test stills: ?v=train&view=side&still (no buttons, frozen),
// ?who=baby (in the vehicle; with ?v=none, alone), ?toy=cow, ?do=cheer|walk,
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
rig.bright = CFG.screens.lamps; // as on the pick screen
const sfx = new Sfx(CFG.sound);

const vehicles = { car: makeCar(CFG), train: makeTrain(CFG, scene), yellow: makeYellow(CFG, scene), blue: makeBlue(CFG, scene) };
for (const v of Object.values(vehicles)) scene.add(v.group);
const people = Object.fromEntries(CHARACTERS.map((n) => [n, new Character(n, scene, CFG)]));
const toys = Object.fromEntries(TOYS.map((k) => [k, makeToy(k, 1.2)]));
for (const x of Object.values(toys)) scene.add(x.node);
let toy = null, called = -99, now = 0; // the farm toy that's up, and when it last hopped
let current = vehicles.car, who = null, act = q.get('do') ?? 'idle';
// v: a vehicle's name, 'none' = nobody's vehicle, just the character
function show(v, w = who, k = null) {
  toy = toys[k] ?? null;
  for (const x of Object.values(toys)) x.node.visible = x === toy;
  if (toy) { v = 'none'; w = null; }
  who = people[w] ? w : null;
  current = v === 'none' ? null : vehicles[v] ?? vehicles.car;
  for (const x of Object.values(vehicles)) x.group.visible = x === current;
  for (const [n, p] of Object.entries(people)) {
    p.reset();
    p.group.visible = n === who;
    p.place(new THREE.Vector3(), 0);
    if (n !== who) continue;
    if (current) p.sitIn(current);
    else if (act === 'walk') p._do((dt) => { p.gait = 'walk'; p.step += dt * CFG.characters.walkSpeed; return false; }); // on the spot
    else p.mode = act === 'cheer' ? 'cheer' : 'idle';
  }
  if (current) rig.use(...current.lamps); else rig.use(null);
  document.querySelectorAll('[data-v]').forEach((b) => b.classList.toggle('on', !toy && b.dataset.v === (current?.name ?? 'none')));
  document.querySelectorAll('[data-toy]').forEach((b) => b.classList.toggle('on', b.dataset.toy === toy?.kind));
  document.querySelectorAll('[data-who]').forEach((b) => b.classList.toggle('on', b.dataset.who === (who ?? '')));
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
document.querySelectorAll('[data-v]').forEach((b) => (b.onclick = () => { if (b.dataset.v === 'none' && !who) who = CHARACTERS[0]; show(b.dataset.v); }));
document.querySelectorAll('[data-who]').forEach((b) => (b.onclick = () => show(current?.name ?? 'none', b.dataset.who)));
document.querySelectorAll('[data-toy]').forEach((b) => (b.onclick = () => show('none', null, b.dataset.toy)));
document.querySelectorAll('[data-view]').forEach((b) => (b.onclick = () => { setView(b.dataset.view); spinning = false; sync(); }));
const showOff = () => {
  sfx.unlock();
  if (toy) { called = now; sfx.animal(toy.kind); return; }
  if (!current) { people[who]?.react(); sfx.say(who, 'start'); return; }
  current.react();
  sfx.showOff(current, (sec, fn) => setTimeout(fn, sec * 1000)); // the same show-off as the pick screen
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

show(q.get('v') ?? 'car', q.get('who'), q.get('toy'));
if (q.has('view')) setView(q.get('view'));
for (const k of ['yaw', 'pitch', 'dist']) view[k] = num(k, view[k]);
sync();

function frame(dt) {
  now += dt;
  if (toy) toy.live(now, now - called);
  if (spinning) turn += dt * 0.45;
  place();
  if (current) current.update(dt, rolling ? 6 : 0, 0, 0);
  if (who) people[who].update(dt);
  rig.update();
  renderer.render(scene, camera);
}
if (still) {
  for (let i = 0; i < num('n', 90); i++) { current?.update(1 / 60, num('speed', 0), 0, 0); if (who) people[who].update(1 / 60); } // settle, puff a little steam
  current?.open?.(num('open', 0), true);
  frame(0);
  window.__ready = true;
} else {
  const clock = new THREE.Clock();
  renderer.setAnimationLoop(() => frame(Math.min(clock.getDelta(), 0.05)));
}
