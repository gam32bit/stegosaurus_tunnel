import * as THREE from 'three';
import { CFG } from './config.js';
import { stegoTrack, barnTrack, ovalTrack } from './track.js';
import { buildStego } from './creatures/stego.js';
import { buildBarn } from './creatures/barn.js';
import { buildOval } from './creatures/oval.js';
import { Rider, laneLimit } from './rider.js';
import { makeCar } from './vehicles/car.js';
import { makeTrain } from './vehicles/train.js';
import { makeYellow } from './vehicles/yellow.js';
import { makeBlue } from './vehicles/blue.js';
import { LampRig } from './vehicles/lamps.js';
import { CHARACTERS, Character } from './characters.js';
import { StageCam } from './stage.js';
import { Backdrop } from './backdrop.js';
import { makeScenery } from './scenery.js';
import { WhoScreen } from './who.js';
import { PickScreen } from './pick.js';
import { SpeedLines } from './speedlines.js';
import { Controls } from './controls.js';
import { TunnelCam } from './camera.js';
import { Sfx } from './sfx.js';
import { Sparkles } from './sparkles.js';
import { planCourse, CourseBrain, Course } from './checkpoints.js';
import { Rivals, MID } from './rivals.js';
import { TileSet, place, kit, PALETTE } from './tiles.js';
import { planIntro, fitCircle, barnViews, ovalViews, IntroClock, restPose, RIDE_POSE, creatureFrame } from './intro.js';

// The game. The title, with the stegosaurus looking about behind it; then, in front
// of a wall of magnet tiles (backdrop.js), he picks who's driving (who.js), what they
// drive (pick.js) and which level. The wall breaks apart, and there it is, waiting,
// head up and mouth shut. Then it comes alive (intro.js): the camera flies all the way
// round it while it wags its tail, it roars, a rainbow runs down its body, it
// opens wide and lowers its head to the floor, and the camera swoops down behind
// the vehicle. The driver walks up and hops in, and a street light counts down
// 3, 2, 1, GO, while the other racers (the vehicles and drivers he didn't pick:
// rivals.js) pull up. Hold to go, through the walls, over the rainbow pads, and
// into the other racers, who go flying; then out the tail to a celebration: the driver jumps out and dances, the tail wags, tile
// confetti pops out of its spikes. Then four buttons: ride again, or pick another
// driver, vehicle or level.
//
// There are three LEVELS: the stegosaurus, the barn (creatures/barn.js) and the race
// track (creatures/oval.js), each with its own road, walls and creature. "The
// creature" below is whichever one is up. The barn and the race track have no head to
// lower, so they do their own thing in each of those places: the rooster on the roof
// crows, the farm calls, the drawbridge comes down; the statue neighs, the horses he's
// about to race hop round to face the road.
//
// States: title → who → pick → level → intro → swoop → board → count → ready →
// ride → finish. Every timed thing runs on the game's own clock (later()), so
// test scripts that step the game see exactly what a phone would.
//
// URL extras for grown-ups: ?debug (speed/fps overlay), ?auto (drives itself),
// ?v=car, train, yellow or blue (straight to the start line in it, no screens, no
// intro, no first countdown), ?who=guy, baby, boy or dog (…with this driver),
// ?level=barn or oval (…on this level), ?racers=0 to 3 (how many others), ?screen=who, pick or level (start on that
// screen), ?s=200 (start partway along), ?nointro (ride again goes straight to the start line), ?freeze (no
// clock — for test screenshots).
const params = new URLSearchParams(location.search);

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(); // (this, the fog's color and the floor's are each level's own: useLevel)
scene.fog = new THREE.Fog(0, CFG.cam.fogStart, CFG.cam.fogEnd);
scene.add(new THREE.HemisphereLight(0xd6deff, 0x1c1f2c, 2.4));
const sun = new THREE.DirectionalLight(0xffffff, 1.6);
sun.position.set(30, 60, -20);
scene.add(sun);

// the plain floor. It's cut into squares because it's so wide: as one piece,
// rounding put it in front of the rings lying on it when seen from close by
const floor = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000, 40, 40), new THREE.MeshLambertMaterial({ polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 8 })); // (offset: always behind tiles that lie on it, however far off they're seen from)
floor.rotation.x = -Math.PI / 2;
floor.position.y = -0.01;
floor.renderOrder = -60; // (first, then what's painted on it: scenery.js)
scene.add(floor);

const camera = new THREE.PerspectiveCamera(CFG.cam.fovPortrait, window.innerWidth / window.innerHeight, 0.08, 1200);

// every vehicle is built once; whichever aren't riding are simply hidden.
// Their glow comes from one shared pair of lights (see lamps.js).
const vehicles = { car: makeCar(CFG), train: makeTrain(CFG, scene), yellow: makeYellow(CFG, scene), blue: makeBlue(CFG, scene) };
for (const v of Object.values(vehicles)) {
  v.group.rotation.order = 'YXZ'; // turn first, then tip nose-up/down with the slope
  scene.add(v.group);
}
const rig = new LampRig(scene);
let ride = vehicles.car; // the one he picked
const people = Object.fromEntries(CHARACTERS.map((name) => [name, new Character(name, scene, CFG)]));
let driver = people[params.get('who')] ?? people[CHARACTERS[0]]; // …and who's driving it
const sparkles = new Sparkles(scene, CFG.boost.trailRate);

// ---- the levels ----------------------------------------------------------------
// Everything that belongs to one: its road, its creature, its walls.
// They're all built as the page loads, each in a group of its own, and only the
// one he's playing shows. (All their roads start out the same way — straight and
// flat from the start line — so the screens before a race suit any of them.)
//   cry: the creature's big moment, in the intro and (happy) at the finish. If it
//        says how long it lasts (s), the driver's line at the finish waits for it
const levels = {};
function addLevel(id, track, build, { at, cam = {}, views, cry }) {
  const group = new THREE.Group();
  scene.add(group);
  const creature = build(group, track, CFG), items = planCourse(CFG, at);
  const course = new Course(group, track, creature.shape, CFG, items);
  course.sparkles = sparkles; // the boost pad's rising stars
  const scenery = makeScenery(group, id, track, creature.outline, CFG);
  // points all over it, and all along its road too: its picture on the card shows all of them
  const whole = [...creature.outline];
  for (let s = track.marks.mouth; s < track.marks.finish; s += 8) for (const lx of [-5, 5]) whole.push(track.toWorld(s, lx, 0));
  levels[id] = { id, group, track, creature, items, brain: new CourseBrain(items, CFG.course.padSeen), course, scenery, whole, cam: { ...CFG.cam, ...cam }, views, cry };
}
addLevel('stego', stegoTrack(CFG), buildStego, { cry: (happy) => { sfx.roar(happy); } });
addLevel('barn', barnTrack(CFG), buildBarn, { at: CFG.barn, cam: CFG.barn.cam, views: barnViews, cry: (happy) => sfx.animal('rooster', { happy }) });
addLevel('oval', ovalTrack(CFG), buildOval, { at: CFG.oval, cam: CFG.oval.cam, views: () => ovalViews(CFG), cry: (happy) => sfx.animal('statue', { happy }) });
let level, track, creature, items, brain, course; // the one that's up (useLevel sets them)

const rider = new Rider(levels.stego.track, CFG, 0);
const sfx = new Sfx(CFG.sound);
const cam = new TunnelCam(camera, levels.stego.track, CFG);
scene.add(camera); // so the speed lines riding on it get drawn
const speedLines = new SpeedLines(camera, CFG);
const who = new WhoScreen(scene, levels.stego.track, people, CFG);
const pick = new PickScreen(scene, levels.stego.track, vehicles, CFG);
const stage = new StageCam(camera); // the camera on the screens before a race
const wall = new Backdrop(scene, levels.stego.track, { where: CFG.screens.wall, dim: CFG.screens.wallDim }); // …and what's behind them
wall.onClick = () => sfx.click();
for (const id of ['barn', 'oval']) levels[id].creature.onCall = (kind, loud, how) => sfx.animal(kind, { loud, ...how });

function useLevel(id) {
  level = levels[id];
  ({ track, creature, items, brain, course } = level);
  for (const l of Object.values(levels)) l.group.visible = l === level && !wall.up; // (nothing pokes through the wall)
  // how far each vehicle may weave: the train is taller, and the stegosaurus's A-frame narrows upward
  for (const v of Object.values(vehicles)) v.maxLane = laneLimit(creature.shape, v.profile, CFG[id].weave);
  rider.track = track;
  rider.maxLane = ride.maxLane;
  cam.use(track, level.cam);
  scene.fog.color.copy(level.scenery.haze);
  scene.background.copy(level.scenery.haze);
  if (!wall.up) floor.material.color.copy(level.scenery.floor); // (in front of the wall it changes gently: tick)
}
useLevel('stego');

// Another level, behind the wall: as new, its creature waiting.
function changeLevel(id) {
  if (id === level.id) return;
  useLevel(id);
  creature.calm();
  creature.pose(restPose(CFG));
  brain.reset();
  course.reset();
}

// ---- finish confetti: tiles popping out of the tail spikes -------------------
// Each burst point (the spike tips, the car) shoots its share of tiles up and
// out; they tumble down, bounce on the floor and shrink away.
const confetti = (() => {
  const root = new THREE.Group();
  scene.add(root);
  const sets = [new TileSet('sq'), new TileSet('tri')];
  const pieces = [];
  for (let i = 0; i < CFG.finish.confetti; i++) {
    const nd = new THREE.Object3D();
    nd.scale.setScalar(0);
    root.add(nd);
    sets[i % 2].add(nd, place({ size: 1 }), PALETTE[i % PALETTE.length]);
    pieces.push({ nd, vel: new THREE.Vector3(), spin: new THREE.Vector3(), life: 99, size: 0.45 + 0.5 * ((i * 0.618) % 1) });
  }
  root.updateMatrixWorld(true);
  sets.forEach((s) => { s.build(scene); s.mesh.renderOrder = 3; });
  return {
    burst(points) {
      pieces.forEach((p, i) => {
        const from = points[i % points.length];
        const low = from.y < 2; // from the car: a fountain; from up on a spike: a popper
        p.nd.position.copy(from).add(new THREE.Vector3(0, low ? 1 : 0, 0));
        const a = Math.random() * Math.PI * 2, r = (low ? 2 : 3) + Math.random() * (low ? 5 : 7);
        p.vel.set(Math.cos(a) * r, (low ? 7 : 4) + Math.random() * 7, Math.sin(a) * r);
        p.spin.set(Math.random() * 10 - 5, Math.random() * 10 - 5, Math.random() * 10 - 5);
        p.life = 0;
        p.nd.scale.setScalar(p.size);
      });
    },
    update(dt) {
      for (const p of pieces) {
        if (p.life > 6) continue;
        p.life += dt;
        p.vel.y -= 14 * dt;
        p.nd.position.addScaledVector(p.vel, dt);
        if (p.nd.position.y < 0.1) { p.nd.position.y = 0.1; p.vel.multiplyScalar(0.5); p.vel.y = Math.abs(p.vel.y); }
        p.nd.rotation.x += p.spin.x * dt; p.nd.rotation.y += p.spin.y * dt; p.nd.rotation.z += p.spin.z * dt;
        if (p.life > 5) p.nd.scale.setScalar(p.size * Math.max(0, 6 - p.life));
      }
      root.updateMatrixWorld(true);
      sets.forEach((s) => s.syncMatrices());
    },
    hide() { for (const p of pieces) { p.life = 99; p.nd.scale.setScalar(0); } },
  };
})();

// ---- the other racers -------------------------------------------------------------
// The vehicles and drivers he didn't pick. rivals.js decides what they do; here they're
// put on the road, and make their noise. (They're the same ones the pick screens show.)
const rivals = new Rivals(CFG);
const lens = { s: 0, lx: 0 };
// How many: picked on the level screen (0 to 3), and remembered on this phone or computer
const howMany = (n) => (/^[0-3]$/.test(n ?? '') ? Number(n) : null);
const remembered = () => { try { return localStorage.getItem('stego-racers'); } catch { return null; } }; // (a browser may not allow it)
let racers = howMany(params.get('racers')) ?? howMany(remembered()) ?? CFG.rivals.count;
const mix = (list) => { for (let i = list.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [list[i], list[j]] = [list[j], list[i]]; } return list; };
const wideOf = (v) => Math.max(...v.profile.map(([, w]) => w));
function rivalsIn(rollIn = 0) { // rollIn: seconds they take to drive up to the start line (0 = they're just there)
  rivalsOut();
  const crew = mix(Object.values(people).filter((p) => p !== driver));
  const toys = mix(Object.values(vehicles).filter((v) => v !== ride)).slice(0, racers);
  rider.halfLen = ride.halfLen;
  rider.halfWide = wideOf(ride);
  rivals.lineUp(toys.map((toy, i) => ({ toy, who: crew[i], maxLane: toy.maxLane, halfLen: toy.halfLen, halfWide: wideOf(toy) })),
    { track, shape: creature.shape, high: CFG[level.id].toss }, rollIn);
  for (const { toy, who } of rivals.list) {
    toy.reset();
    who.reset();
    who.sitIn(toy);
    toy.group.visible = who.group.visible = true;
  }
  placeRivals(0);
}
function rivalsOut() {
  for (const { toy, who } of rivals.list) {
    who.reset();
    who.group.visible = false;
    toy.reset(); // (its steam goes too)
    toy.group.rotation.set(0, 0, 0);
    toy.group.visible = false;
  }
  rivals.clear();
}
const base = new THREE.Quaternion(), turn = new THREE.Euler(0, 0, 0, 'YXZ'), middle = new THREE.Vector3();
function placeRivals(dt) {
  for (const r of rivals.list) {
    const { toy, who } = r, g = toy.group, up = r.mode !== 'race';
    base.setFromEuler(turn.set(-track.pitch(r.s), track.heading(r.s) + r.yaw, 0));
    g.quaternion.copy(base).multiply(r.q);
    g.position.copy(track.toWorld(r.s, r.lx, r.h, middle)).sub(middle.set(0, MID, 0).applyQuaternion(g.quaternion)); // (it tumbles about its middle)
    if (!dt) continue;
    toy.update(dt, up ? 0 : r.v, up ? 0 : THREE.MathUtils.clamp(-r.vx / 6, -1, 1), 0);
    who.whee = up || celebrated ? 1 : 0; // arms up!
    who.update(dt);
  }
}
// a moment of their race, once he's moved. Then it's drawn, and heard
function runRivals(dt) {
  if (!rivals.list.length) return;
  lens.s = rider.s - level.cam.dist - rider.boostK * CFG.boost.pullBack;
  lens.lx = -rider.lane * level.cam.follow;
  const race = creature.race, herd = race?.runners.map((h) => ({ s: h.s, v: h.v, lx: h.lx, up: race.jump(h) > 2 }));
  const wallAt = brain.wallAhead(rider.s + ride.halfLen);
  for (const { type, r, by } of rivals.step(dt, rider, { go: state !== 'count', wall: wallAt, lens, herd })) {
    const near = Math.abs(r.s - rider.s) < 40;
    track.toWorld(r.s, r.lx, r.h, spot);
    if (type === 'bump') {
      sfx.bump(r.who.name, r.mode === 'air');
      sfx.yell(r.who.name);
      sparkles.pop(spot);
      r.toy.kick();
      if (!by) { cam.shake(CFG.rivals.shake); ride.kick(); driver.kick(); }
    } else if (type === 'crash' && near) {
      sfx.tumble();
      sparkles.pop(spot);
    } else if (type === 'wall') { const ev = brain.smash(wallAt); if (ev) handle(ev); }
    else if (type === 'back') r.toy.reset(); // (it may have been moved: its steam starts afresh)
  }
  placeRivals(dt);
}

// ---- the pictures on the buttons, drawn once as the page loads --------------
// With the game's own renderer, so they show exactly the drivers, vehicles and
// creature he knows.
function drawPictures() {
  const snap = new THREE.Scene();
  snap.background = new THREE.Color(0xeef1f6);
  snap.add(new THREE.HemisphereLight(0xffffff, 0x8a90a0, 2.6));
  const key = new THREE.DirectionalLight(0xffffff, 2.2);
  key.position.set(3, 5, 4);
  snap.add(key);
  const c = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  renderer.setPixelRatio(1);
  // things = [[what, x, z, yaw], …]; seen from `eye`, looking at `at`
  const shoot = (things, eye, at, id) => {
    for (const [o, x, z, yaw] of things) {
      o.group.position.set(x, 0, z);
      o.group.rotation.set(0, yaw, 0);
      o.group.visible = true;
      snap.add(o.group);
    }
    c.position.set(...eye);
    c.lookAt(...at);
    renderer.setSize(256, 256, false);
    renderer.render(snap, c);
    document.querySelector(id).src = renderer.domElement.toDataURL('image/png');
    for (const [o] of things) { scene.add(o.group); o.group.visible = false; }
  };
  shoot([[people.guy, -0.36, -0.35, 0.2], [people.boy, 0.36, -0.35, -0.2], [people.baby, -0.36, 0.4, 0.15], [people.dog, 0.36, 0.4, -0.15]], [0, 1.45, 3.2], [0, 0.36, 0], '#pickwho img');
  shoot([[vehicles.car, -0.8, 0.8, 0.7], [vehicles.train, 0.8, 0.8, -0.7], [vehicles.yellow, -0.75, -1.1, 0.6], [vehicles.blue, 0.75, -1.1, -0.6]],
    [0, 3.6, 6.6], [0, 0.62, 0], '#pickagain img');
  // each level from up in the air, all of it: on its card, and all three on the finish button
  const lens = new THREE.PerspectiveCamera(30, 1, 1, 1400), eye = new THREE.Vector3(), at = new THREE.Vector3();
  const all = document.createElement('canvas'), g = all.getContext('2d');
  all.width = all.height = 256;
  g.fillStyle = '#eef1f6';
  g.fillRect(0, 0, 256, 256);
  renderer.setSize(480, 480, false);
  CFG.levels.filter((l) => levels[l.id]).forEach((l, i) => {
    useLevel(l.id);
    creature.pose(restPose(CFG));
    creature.update(0, 0, 0);
    course.update(0, 0);
    setFog(1);
    fitCircle(level.whole, lens, { intro: { circleUp: l.view.up, circleFill: l.view.fill } })(THREE.MathUtils.degToRad(l.view.from), eye, at);
    lens.position.copy(eye);
    lens.lookAt(at);
    renderer.render(scene, lens); // (once as it is, so everything in it is ready to draw when the wall breaks…
    const clear = creature.sets.map((s) => [s.mesh, s.mesh.material, s.shape]); // …and once for the picture, with solid tiles: this small, see-through ones are a blur)
    for (const [mesh, , shape] of clear) mesh.material = kit().solid[shape];
    renderer.render(scene, lens);
    for (const [mesh, was] of clear) mesh.material = was;
    document.querySelector(`.card[data-level="${l.id}"] img`).src = renderer.domElement.toDataURL('image/jpeg', 0.9);
    const [x, y] = [[70, 74], [186, 74], [128, 180]][i];
    g.save();
    g.beginPath(); g.arc(x, y, 60, 0, Math.PI * 2); g.clip();
    g.drawImage(renderer.domElement, x - 60, y - 60, 120, 120);
    g.restore();
  });
  document.querySelector('#picklevel img').src = all.toDataURL('image/png');
  wall.build(0); // (drawn once now, so it doesn't stutter the first time it's seen)
  renderer.render(scene, lens);
  wall.clear();
  useLevel('stego');
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
}

// ---- the game's own timers (not setTimeout: they pause with the game, and a
// fresh ride clears them, so nothing from the last ride fires into this one)
let t = 0;
let timers = [];
const later = (sec, fn) => timers.push({ at: t + sec, fn });
function runTimers() {
  if (!timers.length) return;
  const due = timers.filter((tm) => tm.at <= t);
  timers = timers.filter((tm) => tm.at > t);
  for (const tm of due) tm.fn();
}

// ---- game state -------------------------------------------------------------
let state = 'title'; // title → who → pick → level → intro → swoop → board → count → ready → ride → finish
let since = 0;       // when this screen appeared
let intro = null;    // the intro's clock while the creature comes alive
const look = new THREE.Vector3(); // where the camera is looking during the intro
const setFog = (k) => {
  scene.fog.near = THREE.MathUtils.lerp(level.cam.fogStart, CFG.intro.fogStart, k);
  scene.fog.far = THREE.MathUtils.lerp(level.cam.fogEnd, CFG.intro.fogEnd, k);
};
// How close to the lens things still get drawn (m). In the tunnel that has to
// be very close; out on the intro's big circle, hundreds of meters off, it has
// to be further, or the tiles lying on the floor would flicker through it.
const NEAR = camera.near, NEAR_INTRO = 1;
const setNear = (n) => { if (camera.near !== n) { camera.near = n; camera.updateProjectionMatrix(); } };
const $ = (id) => document.getElementById(id);
const hint = $('hint'), menu = $('menu'), picked = $('picked'), ask = $('ask');
const fwd = new THREE.Vector3(), back = new THREE.Vector3(), ahead = new THREE.Vector3(), spot = new THREE.Vector3();
const startPos = new THREE.Vector3();
let hintShown = false, celebrated = false;
// index.html shows and hides things by mode; `question` is the screen's heading
const ui = (mode, question = '') => { document.body.dataset.mode = mode; heading(question); };
const heading = (text) => {
  if (text) { tileWords(ask, text); ask.setAttribute('aria-label', text.replace('\n', ' ')); }
  ask.classList.toggle('show', !!text);
};
// write something in magnet tiles, a letter on each (index.html, .tiles); \n starts a new row
function tileWords(el, text) {
  const C = ['#ff3b4e', '#ff9a1f', '#f5c400', '#1fbf6b', '#2f7dff', '#9a5cd8'], R = [-6, 4, -3, 5, -4, 3];
  el.replaceChildren(...text.split('\n').map((line, r) => {
    const row = document.createElement('span');
    let i = 0;
    for (const letter of line) {
      if (letter === ' ') { row.append(document.createElement('u')); continue; }
      const tile = document.createElement('i');
      tile.textContent = letter;
      if (letter === '’') tile.className = 'slim';
      tile.style.cssText = `--c: ${C[(i + 2 * r) % 6]}; --r: ${R[(i + r) % 6]}deg; --n: ${r * 6 + i}`;
      row.append(tile);
      i++;
    }
    return row;
  }));
}
const enter = (name, question) => {
  state = name; since = t; ui(name, question);
  // the wall of tiles is up behind the three pick screens: it clicks together while the
  // camera comes down from the title, and is just there after a finish
  if (name === 'title') wall.clear(); else wall.build(stage.arrived ? 0 : CFG.screens.fly * 0.9);
};
// it's been up long enough for taps to count, and the camera has got there
const settled = () => t - since >= CFG.screens.settle && stage.arrived;

// "You selected YELLOW TRAIN", popping in (again, if he changes his mind)
function bannerIn(name, color) {
  picked.className = '';
  picked.querySelector('b').textContent = name;
  picked.style.setProperty('--color', color);
  picked.classList.toggle('long', name.length > 9);
  void picked.offsetWidth; // restart the pop
  picked.classList.add('show');
}
const bannerOut = () => { if (picked.classList.contains('show')) picked.classList.replace('show', 'out'); };

// everything from the last race put back as new: walls standing, the other racers
// gone, confetti gone, nobody talking; the creature's head down and mouth open
function resetRace() {
  timers = [];
  sfx.quiet(); // nothing from the last ride talks over this one
  sfx.songOff();
  sfx.engineOff();
  lightAway();
  bannerOut();
  intro = null;
  celebrated = false;
  setFog(0);
  setNear(NEAR);
  wall.clear();
  creature.calm();
  creature.pose(RIDE_POSE);
  rider.reset(Number(params.get('s')) || track.marks.start);
  rider.maxLane = ride.maxLane;
  rider.onFinish = onFinish;
  rivalsOut();
  brain.reset();
  brain.skipTo(rider.s + ride.halfLen);
  course.reset();
  cam.reset();
  cam.fit(ride.cam);
  confetti.hide();
  menu.classList.remove('show');
}

// only these stand about: the chosen vehicle (or none), and the driver (or none)
function show(vehicle, person) {
  for (const v of Object.values(vehicles)) v.group.visible = v === vehicle;
  for (const p of Object.values(people)) { p.reset(); p.group.visible = p === person; }
}

// the chosen vehicle on the start line, its driver in the seat, ready to go
function restart() {
  resetRace();
  show(ride, driver);
  ride.reset();
  ride.group.position.copy(rider.pos);
  ride.group.rotation.set(-rider.pitch, rider.yaw, 0);
  driver.sitIn(ride);
  rig.use(...ride.lamps);
  rig.bright = 1;
  state = 'ready';
  ui('ride');
}

// where the driver waits by the start line until it's time to get in
const waitSpot = () => track.toWorld(track.marks.start + CFG.board.from, CFG.board.side, 0, spot);

// ---- the street light: 3, 2, 1, GO ---------------------------------------------
// It runs on the game's own timers, so a fresh ride clears it. Only on green
// does the state become 'ready', which is what lets a tap drive.
const light = $('light');
const lamps = [...light.children];
const lightIn = () => { lamp(null); light.classList.add('show'); };
const lightAway = () => light.classList.remove('show');
// light one lamp (red, yellow, green; null = all dark) with something written in it
function lamp(color, text = '') {
  for (const el of lamps) {
    const on = el.classList.contains(color);
    const again = on && el.classList.contains('on') && !el.classList.contains('again');
    el.classList.toggle('on', on);
    el.classList.toggle('again', again);
    el.firstChild.textContent = on ? text : '';
  }
}
function startCountdown(lead) {
  const c = CFG.countdown;
  state = 'count';
  ui('count');
  lightIn();
  rivalsIn(Math.min(CFG.rivals.rollIn, lead + 2.7 * c.beat)); // (they're there before it's green)
  [['red', '3'], ['red', '2'], ['yellow', '1']].forEach(([color, n], i) => later(lead + i * c.beat, () => { lamp(color, n); sfx.beep(); }));
  later(lead + 3 * c.beat, () => {
    lamp('green', 'GO');
    sfx.beep(true);
    state = 'ready';
    ui('ride');
    showHint();
    later(c.green, lightAway);
    if (controls.throttle) drive(); // he's holding on already, however long he has been: green means go
  });
}

// the first time a ride is ready to go, show how to drive
function showHint() {
  if (hintShown) return;
  hintShown = true;
  hint.style.opacity = '1';
}

// ---- the title: the stegosaurus, alive, and a big play button ----------------------
const F = creatureFrame(levels.stego.track), SIZE = F.size.z / 234; // (sized for the stegosaurus; scales with a longer creature)
const pivot = F.head.clone().lerp(F.mid, 0.35), UP = new THREE.Vector3(0, 1, 0), out = new THREE.Vector3();
// in front of the head and a little to one side, drifting gently to and fro
function titleView(camera, pos, lookAt) {
  out.copy(F.axis).applyAxisAngle(UP, THREE.MathUtils.degToRad(15 + 5 * Math.sin(t * 0.22)));
  const c = CFG.title[camera.aspect > 1 ? 'sideways' : 'upright'];
  pos.copy(pivot).addScaledVector(out, c.back * SIZE).setY(c.up * SIZE);
  lookAt.copy(F.head).lerp(F.mid, 0.06).setY(c.aim);
  lookAt.addScaledVector(out.crossVectors(UP, out).normalize(), -c.right * SIZE);
}
tileWords($('name'), 'STEGO\nSAURUS\nTUNNEL');
let woke = -99; // when he tapped the title
function toTitle() {
  resetRace();
  show(null, null);
  who.hide(); pick.hide();
  rig.use();
  creature.wag(t, 'intro');
  stage.to(titleView, 0, 1);
  woke = -99;
  enter('title');
}
// the head on the title: looking about; and a big happy roar as he taps play
function titleHead() {
  const rest = restPose(CFG), a = t - woke, calm = state === 'title' ? 1 : Math.max(0, 1 - a / 1.4);
  const roar = a < 1.3 ? Math.sin((Math.PI * a) / 1.3) : 0;
  creature.pose({
    lift: rest.lift + 3 * Math.sin(t * 0.9) * calm + 9 * roar,
    mouth: THREE.MathUtils.clamp(0.1 * Math.max(0, Math.sin(t * 0.9 - 0.6)) * calm + 0.85 * roar, 0, 1),
    shake: 0.11 * Math.sin(t * 0.55) * calm + 0.06 * Math.sin(a * 19) * roar,
  });
}
function start() {
  sfx.unlock(); // a click is a real "user did something" — phones allow sound from here
  if (state !== 'title') return;
  woke = t;
  sfx.roar(true);
  creature.wagEnd(t);
  toWho(CFG.screens.fly);
}

// ---- who's driving? ---------------------------------------------------------------
// glide: seconds for the camera to get there from the title (0 = cut, from a finish)
function toWho(glide = 0) {
  if (!glide) { resetRace(); creature.pose(restPose(CFG)); }
  show(null, null);
  pick.hide();
  rig.use();
  who.enter();
  stage.to(who.view, glide);
  enter('who', 'WHO’S\nDRIVING?');
}
function chooseWho(name) {
  if (state !== 'who' || who.leaving || !settled()) return;
  if (who.chosen === name) { who.spots[name].flare = 1; return; } // again: just a flash (the line plays on)
  driver = people[name];
  const line = sfx.say(name, 'start');
  if (who.choose(name, line)) bannerIn(driver.label, WHO_COLORS[name]);
  heading('');
}
const WHO_COLORS = { guy: '#3ddc97', baby: '#ffc928', boy: '#ff8a4d', dog: '#4fb3ff' };

// ---- which vehicle? ----------------------------------------------------------------
// the four on their spots, the driver among them
function toPick(fromWho = false) {
  if (!fromWho) {
    resetRace();
    creature.pose(restPose(CFG));
    show(null, driver);
    who.hide();
    stage.to(pick.view, 0);
  }
  pick.view(camera, spot, ahead); // (stands everything where this screen's shape wants it)
  driver.reset();
  driver.group.visible = true;
  driver.place(pick.driverPos, track.heading(0) + Math.PI);
  pick.moved = false;
  pick.enter();
  rig.use(vehicles.car.lamps[0], vehicles.train.lamps[0]);
  rig.bright = CFG.screens.lamps;
  enter('pick', 'PICK YOUR\nRIDE!');
}
let lastShowOff = -9;
function choose(name) {
  sfx.unlock();
  if (state !== 'pick' || pick.leaving || !settled()) return;
  const changed = pick.choose(name);
  if (changed) {
    bannerIn(CFG.pick.names[name], RIDE_COLORS[name]);
    heading('');
    driver.hop();
    rig.use(...vehicles[name].lamps);
  }
  if (!changed && t - lastShowOff < 0.6) return; // don't stack the same sound
  lastShowOff = t;
  sfx.showOff(vehicles[name], (sec, fn) => later(sec, () => { if (pick.chosen === name) fn(); }));
}
const RIDE_COLORS = { car: '#4f8dff', train: '#ff5a3c', yellow: '#ffc928', blue: '#6d8bff' };
// turn the driver's head toward one of the vehicles
function watch(name) {
  const p = driver.group.position, v = vehicles[name].group.position;
  let d = Math.atan2(v.x - p.x, v.z - p.z) - driver.group.rotation.y;
  d = Math.atan2(Math.sin(d), Math.cos(d));
  driver.lookAt = THREE.MathUtils.clamp(d, -1.25, 1.25);
}
// the show-off is over: the others drop through their trap doors, the chosen one
// rides its ring to the start line, and the driver hops over to wait beside it
function setOff() {
  ride = vehicles[pick.chosen];
  rider.maxLane = ride.maxLane;
  cam.fit(ride.cam);
  rig.bright = 1;
  startPos.copy(rider.pos);
  pick.leave();
  stage.to(startView, CFG.pick.leave);
  driver.lookAt = null;
  driver.hopTo(waitSpot().clone(), { up: 0.8, dur: 0.7, crouch: 0.12 });
}

// ---- which level? ------------------------------------------------------------------
// the start line's view: his vehicle and driver, and (once the wall's gone) the creature waiting
const startView = (camera, pos, lookAt) => pick.pose(camera, pos, lookAt);
// everything ready to go but the driver, who stands waiting beside it
function atStartLine() {
  restart();
  creature.pose(restPose(CFG));
  driver.reset();
  driver.place(waitSpot(), track.heading(0));
  who.hide(); pick.hide();
  stage.to(startView, 0);
}
function toLevel(fromPick = false) {
  if (!fromPick) atStartLine();
  bannerOut();
  enter('level', 'WHERE TO?');
}
function chooseLevel(id) {
  sfx.unlock();
  if (state !== 'level' || !settled()) return;
  const wanted = CFG.levels.find((l) => l.id === id);
  const card = document.querySelector(`.card[data-level="${id}"]`);
  if (!wanted.ready) { // nothing there yet: it shakes its head
    sfx.notYet();
    card.classList.remove('no');
    void card.offsetWidth;
    card.classList.add('no');
    return;
  }
  sfx.next();
  bannerIn(wanted.name, '#3ddc97');
  driver.hop();
  changeLevel(id); // (behind the wall)
  pick.lift(creature.ringY ?? 0);
  startIntro(CFG.level.hold, stage.look);
  later(CFG.level.breakAfter, () => { if (state !== 'intro') return; wall.burst(); sfx.boom(); driver.hop(); });
}
for (const l of CFG.levels) {
  const b = document.createElement('button');
  b.className = l.ready ? 'card' : 'card soon';
  b.dataset.level = l.id;
  b.innerHTML = l.ready ? '<img alt="" /><b></b>' : '<i>?</i><b></b>';
  b.querySelector('b').textContent = l.name;
  b.addEventListener('click', () => chooseLevel(l.id));
  $('levels').append(b);
}

// …and how many other racers? 0 to 3; the lit one is what it is now
const racerTiles = ['#8a93ab', '#2f7dff', '#ff9a1f', '#ff3b4e'].map((color, n) => {
  const b = document.createElement('button');
  b.textContent = n;
  b.dataset.racers = n;
  b.style.setProperty('--c', color);
  b.addEventListener('click', () => {
    sfx.unlock();
    if (state !== 'level' || !settled()) return;
    racers = n;
    try { localStorage.setItem('stego-racers', n); } catch { /* it's just not remembered */ }
    showRacers();
    sfx.click();
  });
  $('racers').append(b);
  return b;
});
const showRacers = () => racerTiles.forEach((b, n) => b.setAttribute('aria-pressed', n === racers));
showRacers();

// the creature comes alive (see intro.js); the camera flies from where it is
function startIntro(hold, lookingAt) {
  creature.calm();
  creature.pose(restPose(CFG));
  intro = new IntroClock(planIntro(track, CFG, { pos: camera.position.clone(), look: lookingAt.clone() }, hold,
    { fov: camera.fov, aspect: camera.aspect }, creature.outline, level.views?.(creature)));
  look.copy(lookingAt);
  setNear(NEAR_INTRO);
  state = 'intro';
  ui('intro');
}

// what the intro says to do, as it happens
function introCue(cue) {
  if (cue === 'fly') { sfx.swoosh(); bannerOut(); creature.wag(t, 'intro'); }
  else if (cue === 'roar') level.cry(false);
  else if (cue === 'wave') { creature.wave(t); sfx.shimmer(); }
  else if (cue === 'open') creature.wagEnd(t); // the tail settles as the head comes down
  else if (cue === 'thud') sfx.thud();
  else if (cue === 'skip') { sfx.hush(); creature.calm(); bannerOut(); wall.clear(); }
  else if (cue === 'done') {
    creature.pose(RIDE_POSE);
    setFog(0);
    setNear(NEAR);
    // skipped from far out on the circle: cut to the head first, rather than
    // rushing hundreds of meters through the dark (and through the creature)
    if (intro.skipped) {
      const end = intro.plan.cam(intro.plan.T.end, new THREE.Vector3(), ahead);
      if (camera.position.distanceTo(end) > 60) { camera.position.copy(end); look.copy(ahead); }
    }
    cam.swoopFrom(look, intro.skipped ? CFG.intro.skipSwoop : CFG.intro.swoop);
    intro = null;
    state = 'swoop';
    ui('swoop');
  }
}

// ---- getting in -------------------------------------------------------------------
// the driver walks up beside the vehicle and hops in; the yellow train lifts its
// white block to let them in, the blue one's roof dips as they land on it
const seatNow = () => driver.seatSpot(ride);
function startBoarding() {
  const b = CFG.board, s0 = track.marks.start;
  state = 'board';
  ui('board');
  driver.reset();
  driver.place(waitSpot(), track.heading(0));
  driver.walkTo(track.toWorld(s0 - 0.35, b.side, 0))
    .then(() => { ride.open?.(1); sfx.boing(); })
    .hopTo(seatNow, { up: b.up, dur: b.dur, yaw: track.heading(0), onLand: getIn })
    .wait(b.settle)
    .then(() => startCountdown(CFG.countdown.lead));
}
function getIn() {
  driver.sitIn(ride);
  ride.thump();
  sfx.bomp();
  lightIn(); // now the street light swings down, all dark
  if (ride.open) { ride.open(0); later(0.2, () => sfx.click()); }
}
// …and out again at the finish: a big jump to a spot beside the nose, facing the
// camera, and then they dance
function jumpOut() {
  const f = CFG.finish, h = rider.yaw;
  fwd.set(Math.sin(h), 0, Math.cos(h));
  const to = rider.pos.clone().addScaledVector(fwd, f.outAhead);
  to.x += Math.cos(h) * f.outSide; to.z -= Math.sin(h) * f.outSide;
  ride.open?.(1);
  ride.thump();
  sfx.boing();
  driver.getOut();
  driver.hurry = 1; // (taps while they were getting in may have rushed them)
  driver.whee = 0;
  driver.hopTo(to, { up: f.outUp, dur: 0.75, crouch: 0.12, yaw: h + 0.25, onLand: () => {
    sfx.bomp();
    ride.open?.(0);
    driver.mode = 'cheer';
    driver.t = 0;
    sparkles.fountain(to);
  } });
}

// crossing the line: fanfare and stars right away; once the car has pulled
// up, its driver jumps out and dances, the creature roars happily and wags its
// tail, a rainbow runs from the tip of its tail back up its body, tiles pop out
// of its tail spikes like confetti, the driver says their line once the roar is
// done (then "you did it!", if there's a recording), and the four buttons pop in
function onFinish() {
  state = 'finish';
  celebrated = false;
  sfx.songOff(); // the race is over, and so is its song
  sfx.fanfare();
  creature.flash(track.marks.bodyEnd, t, 1);
  sparkles.fountain(rider.pos);
}
function celebrate() {
  celebrated = true;
  ui('finish');
  cam.closeIn();
  later(CFG.finish.outAfter, jumpOut);
  const cry = level.cry(true) ?? 0;
  creature.wag(t);
  creature.wave(t, track.marks.bodyEnd + 10, -CFG.finish.waveSpeed);
  confetti.burst([...creature.spikeTips(), rider.pos.clone()]);
  sparkles.fountain(rider.pos);
  later(0.35, () => sparkles.fountain(rider.pos));
  later(Math.max(CFG.finish.voiceAfter, Math.min(cry + 0.15, CFG.finish.buttonsAfter)), () => { sfx.say(driver.name, 'end'); sfx.voice('finish'); });
  later(CFG.finish.buttonsAfter, () => { if (state === 'finish') menu.classList.add('show'); });
}

// a train's steady "CHUFF-chuff", on the same beat as its puffs of steam. The
// blue one always chugs; the others only if their song's recording is missing
// (the songs have their own chugging)
for (const v of Object.values(vehicles)) v.onBeat = (strong) => {
  if (v !== ride || v.kind !== 'train' || sfx.hasSong(v.song)) return;
  if ((state === 'ride' || state === 'finish') && rider.speed > 1) sfx.chug(rider.speed / CFG.cruise, strong);
};

pick.onDrop = () => sfx.drop();
pick.onHop = watch;
const controls = new Controls(document.body, CFG);
controls.onRelease = () => sfx.unlock(); // a phone only lets sound start when a finger lifts
controls.onPedal = () => {
  sfx.unlock();
  if (state === 'intro') { intro.tap(); return; } // a tap skips the intro (after a moment) — it never drives
  if (state === 'board') { driver.hurry = CFG.board.hurry; return; }     // hurry up!
  if (state === 'count') { engineTap(); return; } // red light: it hops and revs on the spot
  if (state === 'ready' || state === 'ride') drive(); // taps only drive once the light is green
};
// what every tap sounds and looks like: a hop, and a rev or a chuff
function engineTap() {
  ride.kick();
  driver.kick();
  if (ride.kind === 'train') sfx.chuff(rider.speed / CFG.cruise);
  else sfx.rev(rider.speed / CFG.cruise);
}
// a tap that drives; the first one starts the race, and a train's song
function drive() {
  if (state === 'ready') hint.style.opacity = '0';
  state = 'ride';
  rider.pedal();
  if (ride.song) sfx.songOn(ride.song);
  engineTap();
  back.set(-Math.sin(rider.yaw), 0, -Math.cos(rider.yaw));
  sparkles.burst(rider.pos, back, rider.boostK > 0);
}
// ride again, same driver, same vehicle: back in front of the creature, which
// stands up again and comes alive as before
function rideAgain() {
  if (params.has('nointro')) { startOver(); return; }
  atStartLine();
  stage.update(0);
  startIntro(CFG.intro.holdAgain, stage.look);
}
// start over mid-ride: straight back to the start line and the street light, the
// driver already in the seat, no intro
function startOver() { restart(); pick.hide(); startCountdown(CFG.countdown.leadAgain); }

const onTap = (id, fn) => $(id).addEventListener('click', (e) => { sfx.unlock(); fn(e); });
onTap('title', start);
onTap('zone', (e) => { // the whole screen is one button on these two: the nearest one is picked
  if (state === 'who') chooseWho(who.nearest(e.clientX, e.clientY, camera));
  else if (state === 'pick') choose(pick.nearest(e.clientX, e.clientY, camera));
});
// whoever the pointer touches hops. (A phone has no pointer: there it's a finger, as it
// lands or slides across them)
for (const type of ['pointermove', 'pointerdown']) $('zone').addEventListener(type, (e) => {
  if (!settled()) return;
  if (state === 'who') who.point(e.clientX, e.clientY, camera);
  else if (state === 'pick') pick.point(e.clientX, e.clientY, camera);
});
onTap('again', rideAgain);
onTap('pickwho', () => toWho());
onTap('pickagain', () => toPick());
onTap('picklevel', () => toLevel());
onTap('restart', startOver);

function handle(ev) {
  fwd.set(Math.sin(rider.yaw), 0, Math.cos(rider.yaw));
  track.toWorld(ev.item.s, 0, 1.2, ahead);
  if (ev.type === 'wall') {
    course.trigger(ev, t, rider.speed, fwd);
    creature.smashed?.(ev.item.s);
    sfx.crash();
    setTimeout(() => sfx.cheer(), 320);
    cam.shake(CFG.course.smashShake);
    creature.flash(ev.item.s, t, 0.7);
  } else if (ev.type === 'reveal') {
    course.trigger(ev, t);
    sfx.reveal();
    track.toWorld(ev.item.s, 0, 0.5, ahead);
    sparkles.fountain(ahead);
  } else if (ev.type === 'boost') {
    course.trigger(ev, t);
    rider.startBoost();
    sfx.whoosh();
    sfx.horn(ride);
    creature.flash(ev.item.s, t, 1);
  }
}

// the screens and scenes where nothing he does drives; and those the stage camera films
const BEFORE = new Set(['title', 'who', 'pick', 'level', 'intro', 'swoop', 'board']);
const ON_STAGE = new Set(['title', 'who', 'pick', 'level']);

function tick(dt) {
  t += dt;
  controls.update(dt);
  runTimers();
  const auto = params.has('auto');
  wall.update(dt);
  floor.material.color.lerp(level.scenery.floor, Math.min(1, dt * 6));
  // nothing behind the wall can be seen, so it isn't drawn, and holds still
  const seen = level.group.visible = !wall.up;
  if (seen) course.update(dt, t);

  if (BEFORE.has(state)) {
    if (state === 'title' || state === 'who') titleHead();
    if (state === 'who') {
      const gone = who.update(dt);
      if (who.ready) { // off to the vehicles
        bannerOut();
        stage.to(pick.view, CFG.screens.glide); // (first: it settles where the driver stands on this screen's shape)
        who.leave(pick.driverPos);
      }
      if (gone) toPick(true);
    } else if (state === 'pick') {
      if (pick.moved && !pick.leaving) { pick.moved = false; driver.group.position.copy(pick.driverPos); } // the phone was turned
      if (pick.chosen && !pick.leaving) watch(pick.chosen);
      const gone = pick.update(dt, startPos, rider.yaw);
      if (pick.ready) setOff();
      if (gone) { for (const v of Object.values(vehicles)) v.group.visible = v === ride; toLevel(true); }
    } else if (state !== 'title') {
      ride.update(dt, 0, 0, 0); // waiting at the start line: lights flashing, steam puffing
      pick.trail(dt, false);    // its ring glowing under it
    }
    if (ON_STAGE.has(state)) {
      stage.update(dt); // (re-fits if the phone turns)
      setFog(stage.fog);
      setNear(stage.fog > 0.03 ? NEAR_INTRO : NEAR);
    }
    if (state === 'intro') {
      for (const cue of intro.step(dt)) introCue(cue);
      if (state === 'intro') {
        creature.pose(intro.head);
        setFog(intro.fog);
        intro.plan.cam(intro.t, camera.position, look);
        camera.lookAt(look);
      }
    }
    if (state === 'swoop' || state === 'board') {
      cam.update(dt, rider);
      if (state === 'swoop' && !cam.swooping) { bannerOut(); startBoarding(); }
    }
    for (const p of Object.values(people)) if (p.group.visible) p.update(dt);
    if (seen) { creature.run?.(dt, t, rider, false); creature.update(t, rider.s, rider.boostK); }
    speedLines.update(dt, 0);
    sparkles.update(dt);
    confetti.update(dt);
    rig.update();
    return;
  }
  // (the race track's horses are off as soon as the light is green, or he's under way)
  creature.run?.(dt, t, rider, state !== 'count');
  creature.update(t, rider.s, rider.boostK);

  // nothing drives until the light is green: a finger held down through the swoop
  // or the count doesn't set off on its own before then
  rider.throttle = state === 'ride' && (controls.throttle || auto);
  if (auto && state === 'ready') state = 'ride';
  rider.steer = state === 'count' ? 0 : auto ? Math.sin(t * 0.8) * 0.9 : controls.steer; // (no sliding about at the red light)
  rider.update(dt);
  if (state === 'ride') for (const ev of brain.update(rider.s + ride.halfLen)) handle(ev);
  runRivals(dt);
  if (state === 'finish' && !celebrated && rider.speed < 0.8) celebrate();

  ride.group.position.copy(rider.pos);
  ride.group.rotation.set(-rider.pitch, rider.yaw, 0); // (order YXZ: turn, then tip up the slope)
  ride.update(dt, rider.speed, rider.steer, rider.boostK);
  driver.whee = state === 'ride' ? rider.boostK : 0; // arms up!
  driver.update(dt);
  if (state === 'finish' && celebrated) rig.bright += (CFG.finish.lamps - rig.bright) * Math.min(1, dt * 2); // so they don't dazzle the camera in front
  rig.update();
  // the car's engine hums with its speed (silent when stopped)
  if (ride.kind === 'car') sfx.engine(rider.speed / CFG.cruise);

  confetti.update(dt);
  if (rider.boostK > 0) {
    back.set(-Math.sin(rider.yaw), 0, -Math.cos(rider.yaw));
    sparkles.trail(rider.pos, back, dt, rider.boostK);
  }
  speedLines.update(dt, rider.boostK);
  pick.trail(dt, state !== 'ready' && state !== 'count'); // the start-line ring fades once he's off
  sparkles.update(dt);
  cam.update(dt, rider);
}

function onResize() {
  renderer.setSize(window.innerWidth, window.innerHeight);
  cam.resize(window.innerWidth, window.innerHeight);
}
window.addEventListener('resize', onResize);
drawPictures();
onResize();
if (levels[params.get('level')]) useLevel(params.get('level'));
// ?v=… (or ?auto) goes straight to the start line; ?screen=… to that screen
const skipTo = params.get('screen') ? null : params.get('v') ?? (params.has('auto') ? 'car' : null);
if (vehicles[params.get('v')]) ride = vehicles[params.get('v')];
if (vehicles[skipTo]) { restart(); rivalsIn(); if (!params.has('freeze')) showHint(); }
else ({ who: toWho, pick: toPick, level: toLevel }[params.get('screen')] ?? toTitle)();

// ---- debug overlay + test hooks ---------------------------------------------
const debugEl = document.getElementById('debug');
const debug = params.has('debug');
if (debug) debugEl.style.display = 'block';
let frames = 0, fpsTime = 0, fps = 0;
window.__game = {
  rider, levels, cam, rivals, scene, renderer, camera, CFG, vehicles, people, who, pick, stage, sfx, THREE,
  // whichever level is up…
  get level() { return level.id; },
  get track() { return track; },
  get creature() { return creature; },
  get brain() { return brain; },
  get course() { return course; },
  stego: levels.stego.creature,
  useLevel, changeLevel,
  wall,
  get maxLane() { return ride.maxLane; },
  get vehicle() { return ride.name; },
  get driver() { return driver; },
  get racers() { return racers; },
  get state() { return state; },
  get intro() { return intro; },
  get t() { return t; },
  start, chooseWho, choose, chooseLevel, toTitle, toWho, toPick, toLevel, rideAgain, startOver,
  // from the pick screen to the start of the intro, picking this vehicle and this level
  setOffIn(v, id = 'stego') {
    const g = window.__game, until = (s) => { let n = 0; while (state !== s && n++ < 600) g.advance(1 / 60, { render: false }); };
    g.advance(CFG.screens.settle + 0.05, { render: false });
    choose(v);
    until('level');
    g.advance(CFG.screens.settle + 0.05, { render: false });
    chooseLevel(id);
  },
  // run the game forward without waiting for real time (for test stills)
  advance(sec, { render = true } = {}) {
    for (let i = 0; i < Math.round(sec * 60); i++) tick(1 / 60);
    if (render) renderer.render(scene, camera);
  },
  tap() { controls.onPedal(); },
  render() { renderer.render(scene, camera); },
};

// Build every shader program now, while the page loads, so nothing has to be
// built mid-ride (a visible stutter on the phone): things out of view at the
// start, like the boost pads up the back, would otherwise wait until first seen.
renderer.compile(scene, camera);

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
      `fps ${fps}   ${state}${intro ? ' ' + intro.t.toFixed(1) + 's' : ''}   ${ride.name}\nspeed ${rider.speed.toFixed(1)} (cruise ${CFG.cruise})\n` +
      `at ${rider.s.toFixed(0)} / ${track.marks.finish.toFixed(0)}\n` +
      `lane ${rider.lane.toFixed(2)} of ±${ride.maxLane.toFixed(2)}\n` +
      `boost ${rider.boostK.toFixed(2)}\nracers ${rivals.list.map((r) => `${r.toy.name} ${(r.s - rider.s).toFixed(0)}${r.mode === 'race' ? '' : ' ' + r.mode}`).join('  ')}`;
  }
});
