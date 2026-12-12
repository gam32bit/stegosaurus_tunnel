import * as THREE from 'three';
import { CFG } from './config.js';
import { stegoTrack } from './track.js';
import { buildStego } from './creatures/stego.js';
import { Rider, laneLimit } from './rider.js';
import { makeCar } from './vehicles/car.js';
import { makeTrain } from './vehicles/train.js';
import { LampRig } from './vehicles/lamps.js';
import { PickScreen } from './pick.js';
import { SpeedLines } from './speedlines.js';
import { Controls } from './controls.js';
import { TunnelCam } from './camera.js';
import { Sfx } from './sfx.js';
import { Sparkles } from './sparkles.js';
import { planCourse, CourseBrain, Course } from './checkpoints.js';
import { TileSet, place, PALETTE } from './tiles.js';

// The stegosaurus ride. First he picks the blue car or the train (pick.js);
// the camera swoops down behind it outside the open mouth. Tap to go, through
// the gates and walls, over the rainbow pads, out under the tail to a little
// celebration, a ride-again button and a pick-again button.
//
// States: pick → swoop → ready → ride → finish.
//
// URL extras for grown-ups: ?debug (speed/fps overlay), ?auto (drives itself),
// ?v=car or ?v=train (skip the pick screen), ?s=200 (start partway along),
// ?freeze (no clock — for test screenshots).
const params = new URLSearchParams(location.search);
const BG = 0x0c0e15;

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(BG);
scene.fog = new THREE.Fog(BG, CFG.cam.fogStart, CFG.cam.fogEnd);
scene.add(new THREE.HemisphereLight(0xd6deff, 0x1c1f2c, 2.4));
const sun = new THREE.DirectionalLight(0xffffff, 1.6);
sun.position.set(30, 60, -20);
scene.add(sun);

// the plain dark floor
const floor = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000), new THREE.MeshLambertMaterial({ color: 0x171a26 }));
floor.rotation.x = -Math.PI / 2;
floor.position.y = -0.01;
scene.add(floor);

const camera = new THREE.PerspectiveCamera(CFG.cam.fovPortrait, window.innerWidth / window.innerHeight, 0.08, 600);

const track = stegoTrack(CFG);
const stego = buildStego(scene, track, CFG);
// both vehicles are built once; whichever isn't riding is simply hidden.
// Their glow comes from one shared pair of lights (see lamps.js).
const vehicles = { car: makeCar(CFG), train: makeTrain(CFG, scene) };
for (const v of Object.values(vehicles)) {
  // how far it may weave: the train is taller, and the A-frame narrows upward
  v.maxLane = laneLimit(stego.shape.halfWidthAt, v.profile, CFG.maxLaneOffset);
  v.group.rotation.order = 'YXZ'; // turn first, then tip nose-up/down with the slope
  scene.add(v.group);
}
const rig = new LampRig(scene);
let ride = vehicles.car; // the one he picked
const rider = new Rider(track, CFG, ride.maxLane);
const items = planCourse(CFG);
const brain = new CourseBrain(items);
const course = new Course(scene, track, stego.shape, CFG, items);
const sparkles = new Sparkles(scene, CFG.boost.trailRate);
course.sparkles = sparkles; // the boost pad's rising stars
const sfx = new Sfx(CFG.sound);
const cam = new TunnelCam(camera, track, CFG);
scene.add(camera); // so the speed lines riding on it get drawn
const speedLines = new SpeedLines(camera, CFG);
const pick = new PickScreen(scene, track, vehicles, CFG);

// ---- finish confetti: a burst of little tiles ------------------------------
const confetti = (() => {
  const root = new THREE.Group();
  scene.add(root);
  const sets = [new TileSet('sq'), new TileSet('tri')];
  const pieces = [];
  for (let i = 0; i < 48; i++) {
    const nd = new THREE.Object3D();
    nd.scale.setScalar(0);
    root.add(nd);
    sets[i % 2].add(nd, place({ size: 0.55 }), PALETTE[i % PALETTE.length]);
    pieces.push({ nd, vel: new THREE.Vector3(), spin: new THREE.Vector3(), life: 99 });
  }
  root.updateMatrixWorld(true);
  sets.forEach((s) => { s.build(scene); s.mesh.renderOrder = 3; });
  return {
    burst(at) {
      for (const p of pieces) {
        p.nd.position.copy(at).add(new THREE.Vector3(0, 1, 0));
        const a = Math.random() * Math.PI * 2, r = 2 + Math.random() * 5;
        p.vel.set(Math.cos(a) * r, 7 + Math.random() * 7, Math.sin(a) * r);
        p.spin.set(Math.random() * 10 - 5, Math.random() * 10 - 5, Math.random() * 10 - 5);
        p.life = 0;
        p.nd.scale.setScalar(1);
      }
    },
    update(dt) {
      for (const p of pieces) {
        if (p.life > 6) continue;
        p.life += dt;
        p.vel.y -= 14 * dt;
        p.nd.position.addScaledVector(p.vel, dt);
        if (p.nd.position.y < 0.1) { p.nd.position.y = 0.1; p.vel.multiplyScalar(0.5); p.vel.y = Math.abs(p.vel.y); }
        p.nd.rotation.x += p.spin.x * dt; p.nd.rotation.y += p.spin.y * dt; p.nd.rotation.z += p.spin.z * dt;
        if (p.life > 5) p.nd.scale.setScalar(Math.max(0, 6 - p.life));
      }
      root.updateMatrixWorld(true);
      sets.forEach((s) => s.syncMatrices());
    },
    hide() { for (const p of pieces) { p.life = 99; p.nd.scale.setScalar(0); } },
  };
})();

// ---- the little tile pips at the top -------------------------------------
const pipsEl = document.getElementById('pips');
const pipEls = [...pipsEl.children];
const css = (hex) => '#' + new THREE.Color(hex).getHexString();
function setPips(n, color) {
  pipsEl.classList.remove('drain');
  pipEls.forEach((el, i) => {
    const on = i < n;
    if (on && !el.classList.contains('on')) {
      el.classList.add('on');
      el.style.background = color;
      el.style.boxShadow = `0 0 16px ${color}`;
    }
  });
  pipsEl.classList.toggle('full', n >= 3);
}
function clearPips(drain = false) {
  pipsEl.classList.toggle('drain', drain);
  pipsEl.classList.remove('full');
  pipEls.forEach((el) => { el.classList.remove('on'); el.style.background = ''; el.style.boxShadow = ''; });
}

// ---- the pick-again button's picture: the two vehicles, drawn once ----------
// Rendered with the game's own renderer into a little square, so the button
// shows exactly the car and train he knows.
function makePickAgainPicture() {
  const snap = new THREE.Scene();
  snap.background = new THREE.Color(0xeef1f6);
  snap.add(new THREE.HemisphereLight(0xffffff, 0x8a90a0, 2.6));
  const key = new THREE.DirectionalLight(0xffffff, 2.2);
  key.position.set(3, 5, 4);
  snap.add(key);
  // both turned three-quarters toward the camera, close together, so they
  // fit inside the round button: the car on the left, the train on the right
  const shots = [[vehicles.car, -0.62, 0.75], [vehicles.train, 0.66, -0.7]];
  for (const [v, x, yaw] of shots) {
    v.group.position.set(x, 0, 0);
    v.group.rotation.set(0, yaw, 0);
    v.group.visible = true;
    snap.add(v.group);
  }
  const c = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  c.position.set(0, 2.3, 6.9);
  c.lookAt(0, 0.62, 0);
  renderer.setSize(256, 256, false);
  renderer.render(snap, c);
  const url = renderer.domElement.toDataURL('image/png');
  for (const [v] of shots) scene.add(v.group);
  document.querySelector('#pickagain img').src = url;
}

// ---- game state -------------------------------------------------------------
let state = 'pick'; // pick → swoop → ready → ride → finish
let t = 0;
const hint = document.getElementById('hint');
const again = document.getElementById('again');
const pickAgain = document.getElementById('pickagain');
const picked = document.getElementById('picked');
const fwd = new THREE.Vector3(), back = new THREE.Vector3(), ahead = new THREE.Vector3();
const startPos = new THREE.Vector3();
let hintShown = false;
const ui = (mode) => { document.body.dataset.mode = mode; }; // index.html shows/hides buttons by mode

// put the chosen vehicle on the start line, everything else back as new
function restart() {
  rider.reset(Number(params.get('s')) || track.marks.start);
  rider.maxLane = ride.maxLane;
  rider.onFinish = onFinish;
  brain.reset();
  while (brain.next < items.length && items[brain.next].s <= rider.s + ride.halfLen) brain.next++;
  course.reset();
  cam.reset();
  cam.fit(ride.cam);
  confetti.hide();
  clearPips();
  again.classList.remove('show');
  pickAgain.classList.remove('show');
  for (const v of Object.values(vehicles)) v.group.visible = v === ride;
  ride.reset();
  ride.group.position.copy(rider.pos);
  ride.group.rotation.set(-rider.pitch, rider.yaw, 0);
  rig.use(...ride.lamps);
  sfx.engineOff();
  state = 'ready';
  ui('ride');
}

// the first time a ride is ready to go, show how to drive
function showHint() {
  if (hintShown) return;
  hintShown = true;
  hint.style.opacity = '1';
}

// back to the pick screen: both vehicles on their spots, camera up high
function toPick() {
  restart(); // walls standing, pips empty, confetti gone
  sfx.engineOff();
  picked.className = '';
  pick.enter();
  pick.pose(camera);
  rig.use(vehicles.car.lamps[0], vehicles.train.lamps[0]);
  state = 'pick';
  ui('pick');
}

// a tap on one half of the pick screen
let lastShowOff = 0;
function choose(name) {
  sfx.unlock(); // a click is a real "user did something" — phones allow sound from here
  if (state !== 'pick') return;
  const changed = pick.choose(name);
  if (changed) { // "You selected TRAIN", popping in again if he changes his mind
    picked.className = '';
    picked.querySelector('b').textContent = name.toUpperCase();
    void picked.offsetWidth; // restart the pop
    picked.className = 'show ' + name;
  }
  if (!changed && t - lastShowOff < 0.6) return; // don't stack the same sound
  lastShowOff = t;
  if (name === 'car') { sfx.rev(0, true); sfx.rev(0, true, 0.38); }   // "vroom VROOM"
  else { sfx.chugga(); setTimeout(() => { if (pick.chosen === 'train') sfx.toot(2); }, 820); } // "chugga-chugga, toot toot"
}

// the show-off is over: the other one leaves, the camera swoops in
function setOff() {
  ride = vehicles[pick.chosen];
  // the same fresh start as ride-again, except both vehicles stay where they
  // are for now: pick.js glides one to the start line and sends the other off
  const where = Object.values(vehicles).map((v) => [v, v.group.position.clone(), v.group.rotation.y]);
  restart();
  for (const [v, pos, yaw] of where) { v.group.visible = true; v.group.position.copy(pos); v.group.rotation.set(0, yaw, 0); }
  startPos.copy(rider.pos);
  cam.swoopFrom(pick.camLook, CFG.pick.swoop);
  pick.leave();
  state = 'swoop';
  ui('swoop');
}

// crossing the line: fanfare and stars right away; once the car has pulled
// up, the creature roars happily, tiles burst like confetti, and the
// ride-again button pops in
let celebrated = false;
function onFinish() {
  state = 'finish';
  celebrated = false;
  sfx.fanfare();
  stego.flash(track.marks.bodyEnd, t, 1);
  sparkles.fountain(rider.pos);
}
function celebrate() {
  celebrated = true;
  sfx.roar(true);
  stego.flash(track.marks.bodyEnd - 20, t, 1);
  confetti.burst(rider.pos);
  sparkles.fountain(rider.pos);
  setTimeout(() => sparkles.fountain(rider.pos), 350);
  setTimeout(() => { if (state === 'finish') { again.classList.add('show'); pickAgain.classList.add('show'); } }, 1600);
}

// the train's steady "CHUFF-chuff", on the same beat as its puffs of steam
vehicles.train.onBeat = (strong) => {
  if (ride === vehicles.train && (state === 'ride' || state === 'finish') && rider.speed > 1)
    sfx.chug(rider.speed / CFG.cruise, strong);
};

pick.onDrop = () => sfx.drop();
const controls = new Controls(document.body, CFG);
controls.onRelease = () => sfx.unlock(); // a phone only lets sound start when a finger lifts
controls.onPedal = () => {
  sfx.unlock();
  if (state !== 'ready' && state !== 'ride') return; // taps only drive during the ride
  if (state === 'ready') hint.style.opacity = '0';
  state = 'ride';
  rider.pedal();
  ride.kick();
  if (ride === vehicles.train) sfx.chuff(rider.speed / CFG.cruise);
  else sfx.rev(rider.speed / CFG.cruise);
  back.set(-Math.sin(rider.yaw), 0, -Math.cos(rider.yaw));
  sparkles.burst(rider.pos, back, rider.boostK > 0);
};
// ride again, same vehicle: no rings left on the floor from the pick screen
function rideAgain() { restart(); pick.hide(); }
again.addEventListener('click', () => { sfx.unlock(); rideAgain(); });
pickAgain.addEventListener('click', () => { sfx.unlock(); toPick(); });
document.getElementById('restart').addEventListener('click', () => { sfx.unlock(); rideAgain(); });
document.getElementById('pickcar').addEventListener('click', () => choose('car'));
document.getElementById('picktrain').addEventListener('click', () => choose('train'));

function handle(ev) {
  const color = ev.type === 'wall' ? css(PALETTE[(ev.item.n * 3) % PALETTE.length]) : 'conic-gradient(#ff4d6d,#ffe14d,#4dff88,#4dd2ff,#9d6bff,#ff4d6d)';
  fwd.set(Math.sin(rider.yaw), 0, Math.cos(rider.yaw));
  track.toWorld(ev.item.s, 0, 1.2, ahead);
  if (ev.type === 'gate') {
    course.trigger(ev, t);
    sfx.chime();
    setTimeout(() => sfx.cheer(), 260);
    stego.flash(ev.item.s, t, 0.9);
    sparkles.fountain(ahead);
    setPips(ev.meter, color);
  } else if (ev.type === 'wall') {
    course.trigger(ev, t, rider.speed, fwd);
    sfx.clatter();
    setTimeout(() => sfx.cheer(), 320);
    cam.shake(CFG.course.smashShake);
    stego.flash(ev.item.s, t, 0.7);
    setPips(ev.meter, color);
  } else if (ev.type === 'reveal') {
    course.trigger(ev, t);
    sfx.reveal();
    track.toWorld(ev.item.s, 0, 0.5, ahead);
    sparkles.fountain(ahead);
  } else if (ev.type === 'boost') {
    course.trigger(ev, t);
    rider.startBoost();
    sfx.whoosh();
    if (ride === vehicles.train) sfx.toot(2); else sfx.siren(1);
    clearPips(true);
    stego.flash(ev.item.s, t, 1);
  }
}

function tick(dt) {
  t += dt;
  controls.update(dt);
  const auto = params.has('auto');
  stego.update(t, rider.s, rider.boostK);
  course.update(dt, t);

  if (state === 'pick' || state === 'swoop') {
    if (state === 'pick') pick.pose(camera); // (re-fits if the phone turns)
    if (state === 'pick' && pick.ready) setOff();
    if (pick.update(dt, startPos, rider.yaw) && state === 'swoop') {
      for (const v of Object.values(vehicles)) v.group.visible = v === ride;
      state = 'ready';
      ui('ride');
      picked.className = picked.className.replace('show', 'out'); // fade the banner away
      showHint();
    }
    if (state === 'swoop') cam.update(dt, rider);
    speedLines.update(dt, 0);
    sparkles.update(dt);
    rig.update();
    return;
  }

  // taps drive only once the ride is under way: a finger still down from
  // the pick screen, or held through the swoop, doesn't set off on its own
  rider.throttle = state === 'ride' && (controls.throttle || auto);
  if (auto && state === 'ready') state = 'ride';
  rider.steer = auto ? Math.sin(t * 0.8) * 0.9 : controls.steer;
  rider.update(dt);
  if (state === 'ride') for (const ev of brain.update(rider.s + ride.halfLen)) handle(ev);
  if (state === 'finish' && !celebrated && rider.speed < 0.8) celebrate();

  ride.group.position.copy(rider.pos);
  ride.group.rotation.set(-rider.pitch, rider.yaw, 0); // (order YXZ: turn, then tip up the slope)
  ride.update(dt, rider.speed, rider.steer, rider.boostK);
  rig.update();
  // the car's engine hums with its speed (silent when stopped)
  if (ride === vehicles.car) sfx.engine(rider.speed / CFG.cruise);

  confetti.update(dt);
  if (rider.boostK > 0) {
    back.set(-Math.sin(rider.yaw), 0, -Math.cos(rider.yaw));
    sparkles.trail(rider.pos, back, dt, rider.boostK);
  }
  speedLines.update(dt, rider.boostK);
  pick.trail(dt, state !== 'ready'); // the start-line ring fades once he's off
  sparkles.update(dt);
  cam.update(dt, rider);
}

function onResize() {
  renderer.setSize(window.innerWidth, window.innerHeight);
  cam.resize(window.innerWidth, window.innerHeight);
}
window.addEventListener('resize', onResize);
onResize();
makePickAgainPicture();
onResize();
// ?v=car / ?v=train (or ?auto) skip the pick screen
const skipTo = params.get('v') ?? (params.has('auto') ? 'car' : null);
if (vehicles[skipTo]) { ride = vehicles[skipTo]; restart(); if (!params.has('freeze')) showHint(); } else toPick();

// ---- debug overlay + test hooks ---------------------------------------------
const debugEl = document.getElementById('debug');
const debug = params.has('debug');
if (debug) debugEl.style.display = 'block';
let frames = 0, fpsTime = 0, fps = 0;
window.__game = {
  rider, brain, course, stego, track, cam, scene, renderer, camera, CFG, vehicles, pick, sfx, THREE,
  get maxLane() { return ride.maxLane; },
  get vehicle() { return ride.name; },
  get state() { return state; },
  choose, toPick,
  // run the game forward without waiting for real time (for test stills)
  advance(sec, { render = true } = {}) {
    for (let i = 0; i < Math.round(sec * 60); i++) tick(1 / 60);
    if (render) renderer.render(scene, camera);
  },
  tap() { controls.onPedal(); },
  render() { renderer.render(scene, camera); },
};

const clock = new THREE.Clock();
// ?freeze: no clock at all — a test script drives the game with advance()
if (!params.has('freeze')) renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05);
  tick(dt);
  renderer.render(scene, camera);
  if (debug) {
    frames++; fpsTime += dt;
    if (fpsTime > 0.5) { fps = Math.round(frames / fpsTime); frames = 0; fpsTime = 0; }
    debugEl.textContent =
      `fps ${fps}   ${state}   ${ride.name}\nspeed ${rider.speed.toFixed(1)} (cruise ${CFG.cruise})\n` +
      `at ${rider.s.toFixed(0)} / ${track.marks.finish.toFixed(0)}\n` +
      `lane ${rider.lane.toFixed(2)} of ±${ride.maxLane.toFixed(2)}\n` +
      `boost ${rider.boostK.toFixed(2)}  pips ${brain.meter}`;
  }
});
