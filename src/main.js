import * as THREE from 'three';
import { CFG } from './config.js';
import { stegoTrack } from './track.js';
import { buildStego } from './creatures/stego.js';
import { Rider, laneLimit } from './rider.js';
import { makeCar } from './vehicles/car.js';
import { Controls } from './controls.js';
import { TunnelCam } from './camera.js';
import { Sfx } from './sfx.js';
import { Sparkles } from './sparkles.js';
import { planCourse, CourseBrain, Course } from './checkpoints.js';
import { TileSet, place, PALETTE } from './tiles.js';

// Phase 1: the stegosaurus ride with the blue car. The car waits outside the
// open mouth; tap to go, through the gates and walls, over the rainbow pads,
// out under the tail to a little celebration and a ride-again button.
//
// URL extras for grown-ups: ?debug (speed/fps overlay), ?auto (drives itself),
// ?s=200 (start partway along), ?freeze (no clock — for test screenshots).
const params = new URLSearchParams(location.search);
const BG = 0x0c0e15;

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(BG);
scene.fog = new THREE.Fog(BG, 30, 125);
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
const car = makeCar(CFG);
scene.add(car.group);
const maxLane = laneLimit(stego.shape.halfWidthAt, car.profile, CFG.maxLaneOffset);
const rider = new Rider(track, CFG, maxLane);
const items = planCourse(CFG);
const brain = new CourseBrain(items);
const course = new Course(scene, track, stego.shape, CFG, items);
const sparkles = new Sparkles(scene, CFG.boost.trailRate);
course.sparkles = sparkles; // the boost pad's rising stars
const sfx = new Sfx();
const cam = new TunnelCam(camera, track, CFG);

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

// ---- game state -------------------------------------------------------------
let state = 'ready'; // ready → ride → finish
let t = 0;
const hint = document.getElementById('hint');
const again = document.getElementById('again');
const fwd = new THREE.Vector3(), back = new THREE.Vector3(), ahead = new THREE.Vector3();

function restart() {
  rider.reset(Number(params.get('s')) || track.marks.start);
  rider.onFinish = onFinish;
  brain.reset();
  while (brain.next < items.length && items[brain.next].s <= rider.s + car.halfLen) brain.next++;
  course.reset();
  cam.reset();
  confetti.hide();
  clearPips();
  again.classList.remove('show');
  state = 'ready';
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
  setTimeout(() => again.classList.add('show'), 1600);
}

const controls = new Controls(document.body, CFG);
controls.onFirstTouch = () => {
  hint.style.opacity = '0';
  setTimeout(() => hint.remove(), 700);
};
controls.onPedal = () => {
  sfx.unlock(); // the first tap is what lets a phone play sound
  if (state === 'finish') return;
  state = 'ride';
  rider.pedal();
  car.kick();
  sfx.vroom(rider.speed / CFG.cruise);
  back.set(-Math.sin(rider.yaw), 0, -Math.cos(rider.yaw));
  sparkles.burst(rider.pos, back, rider.boostK > 0);
};
again.addEventListener('click', () => { sfx.unlock(); restart(); });
document.getElementById('restart').addEventListener('click', () => { sfx.unlock(); restart(); });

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
    clearPips(true);
    stego.flash(ev.item.s, t, 1);
  }
}

function tick(dt) {
  t += dt;
  controls.update(dt);
  const auto = params.has('auto');
  rider.throttle = state !== 'finish' && (controls.throttle || auto);
  if (auto && state === 'ready') state = 'ride';
  rider.steer = auto ? Math.sin(t * 0.8) * 0.9 : controls.steer;
  rider.update(dt);
  if (state === 'ride') for (const ev of brain.update(rider.s + car.halfLen)) handle(ev);
  if (state === 'finish' && !celebrated && rider.speed < 0.8) celebrate();

  car.group.position.copy(rider.pos);
  car.group.rotation.y = rider.yaw;
  car.update(dt, rider.speed, rider.steer, rider.boostK);

  stego.update(t, rider.s, rider.boostK);
  course.update(dt, t);
  confetti.update(dt);
  if (rider.boostK > 0) {
    back.set(-Math.sin(rider.yaw), 0, -Math.cos(rider.yaw));
    sparkles.trail(rider.pos, back, dt, rider.boostK);
  }
  sparkles.update(dt);
  cam.update(dt, rider);
}

function onResize() {
  renderer.setSize(window.innerWidth, window.innerHeight);
  cam.resize(window.innerWidth, window.innerHeight);
}
window.addEventListener('resize', onResize);
onResize();
restart();

// ---- debug overlay + test hooks ---------------------------------------------
const debugEl = document.getElementById('debug');
const debug = params.has('debug');
if (debug) debugEl.style.display = 'block';
let frames = 0, fpsTime = 0, fps = 0;
window.__game = {
  rider, brain, course, stego, track, cam, scene, renderer, camera, CFG, maxLane,
  get state() { return state; },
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
      `fps ${fps}   ${state}\nspeed ${rider.speed.toFixed(1)} (cruise ${CFG.cruise})\n` +
      `at ${rider.s.toFixed(0)} / ${track.marks.finish.toFixed(0)}\n` +
      `lane ${rider.lane.toFixed(2)} of ±${maxLane.toFixed(2)}\n` +
      `boost ${rider.boostK.toFixed(2)}  pips ${brain.meter}`;
  }
});
