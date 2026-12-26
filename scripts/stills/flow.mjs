// The whole game through its real buttons, on a phone held upright and on one
// lying on its side: title → driver → vehicle → level → intro → getting in →
// countdown → a race → the celebration → each of the four finish buttons.
// Checks that everything he can tap is on the screen and that a tap on it picks
// it, that mashing never skips a screen or moves the vehicle before green, and
// that the driver is where they should be all along. With a folder, it saves
// stills of every step. Same setup as shots.mjs:
//   npx vite --port 5199 --strictPort & sleep 3; \
//   HOME=$TMPDIR XDG_CONFIG_HOME=$TMPDIR node scripts/stills/flow.mjs [out-dir] [upright|sideways]; kill %1
const { chromium } = await import('playwright-core').catch(() =>
  import(new URL('../../../vroom/node_modules/playwright-core/index.mjs', import.meta.url)));
const out = process.argv[2] === '-' ? null : process.argv[2], only = process.argv[3];
const browser = await chromium.launch({
  executablePath: '/home/gam32bit/.cache/ms-playwright/chromium_headless_shell-1234/chrome-headless-shell-linux64/chrome-headless-shell',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
});
let failures = 0;
const errs = [];
await Promise.all([['upright', 412, 860], ['sideways', 860, 412]].filter(([w]) => !only || w === only).map(async ([way, width, height]) => {
  const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${way}: ${name}${detail ? '  (' + detail + ')' : ''}`); if (!ok) failures++; };
  const page = await browser.newPage({ viewport: { width, height } });
  page.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(`${m.type()}: ${m.text()}`); });
  await page.goto('http://localhost:5199/?freeze');
  await page.waitForFunction(() => window.__game, null, { timeout: 30000 });
  await page.evaluate(() => document.getElementById('hint').style.setProperty('visibility', 'hidden'));
  const adv = (sec) => page.evaluate((sec) => window.__game.advance(sec), sec);
  const shot = async (name) => { if (!out) return; await page.waitForTimeout(700); await page.screenshot({ path: `${out}/${way}-${name}.png` }); };
  const state = () => page.evaluate(() => window.__game.state);
  // step until the game reaches a state, tapping every `every` frames if asked; the furthest the vehicle got meanwhile
  const until = (cond, every = 0) => page.evaluate(([cond, every]) => {
    const g = window.__game, f = new Function('g', `return ${cond}`);
    let n = 0, moved = 0;
    while (!f(g) && n++ < 9000) { if (every && n % every === 0) g.tap(); g.advance(1 / 60, { render: false }); if (g.state !== 'ride' && g.state !== 'finish') moved = Math.max(moved, g.rider.s, g.rider.speed); }
    g.render();
    return moved;
  }, [cond, every]);
  // where each thing he can pick is on the screen: the middle and the edges of its box
  const boxes = (kind) => page.evaluate((kind) => {
    const g = window.__game, T = g.THREE, v = new T.Vector3(), set = kind === 'who' ? g.people : g.vehicles;
    g.render();
    return Object.fromEntries(Object.entries(set).map(([name, o]) => {
      o.group.updateWorldMatrix(true, true);
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      o.group.traverse((m) => { // every point of every piece of it
        const p = m.isMesh && m.visible && m.geometry.attributes.position;
        for (let i = 0; p && i < p.count; i++) {
          v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld).project(g.camera);
          const x = (v.x + 1) / 2 * innerWidth, y = (1 - v.y) / 2 * innerHeight;
          x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
        }
      });
      return [name, { x0, x1, y0, y1, x: (x0 + x1) / 2, y: (y0 + y1) / 2 }];
    }));
  }, kind);
  const onScreen = (b) => Object.values(b).every((r) => r.x0 >= 0 && r.x1 <= width && r.y0 >= 0 && r.y1 <= height);
  const spread = (b) => Object.entries(b).map(([n, r]) => `${n} ${r.x0.toFixed(0)}–${r.x1.toFixed(0)} × ${r.y0.toFixed(0)}–${r.y1.toFixed(0)}`).join(', ');
  const where = () => page.evaluate(() => { const g = window.__game, d = g.driver, p = d.group.getWorldPosition(new g.THREE.Vector3());
    return { who: d.name, seated: !!d.vehicle, mode: d.mode, off: +p.distanceTo(g.vehicles[g.vehicle].group.position).toFixed(2), seen: d.group.visible }; });
  const seenBox = () => page.evaluate(() => { // the driver's head and feet, in pixels
    const g = window.__game, d = g.driver, v = new g.THREE.Vector3();
    return [0.05, d.height].map((y) => { d.group.localToWorld(v.set(0, y, 0)).project(g.camera); return [Math.round((v.x + 1) / 2 * innerWidth), Math.round((1 - v.y) / 2 * innerHeight)]; });
  });

  // from here on, on every frame of the pick screens, moving or still: is any of the level drawn
  // though the wall is up (the stegosaurus's snout reaches through it)? does the wall fill the screen?
  // And while the wall's going up, with the level still there: does the stegosaurus stay behind it?
  await page.evaluate(() => { const g = window.__game, T = g.THREE, step = g.stage.update.bind(g.stage); g.poked = 0; g.spare = Infinity; g.behind = Infinity;
    const v = new T.Vector3(), m = new T.Matrix4(), inv = g.wall.root.matrixWorld.clone().invert(), wall = g.wall.update.bind(g.wall);
    g.wall.update = (dt) => { wall(dt); if (g.wall.mode === 'build' && g.wall.t) for (const { mesh } of g.stego.sets) for (let i = 0, p = mesh.geometry.attributes.position; i < mesh.count; i++) { mesh.getMatrixAt(i, m); m.premultiply(mesh.matrixWorld).premultiply(inv); for (let j = 0; j < p.count; j++) g.behind = Math.min(g.behind, v.fromBufferAttribute(p, j).applyMatrix4(m).z); } };
    g.stage.update = (dt) => { step(dt); if (dt && g.wall.up) { if (Object.values(g.levels).some((l) => l.group.visible)) g.poked++; g.spare = Math.min(g.spare, g.wall.fills(g.camera)); } }; });
  // the question in tiles, once they've dropped in: all of it on the screen, and clear of what's under it (y, pixels)
  const asks = async (words, under) => {
    const r = await page.evaluate(() => {
      for (const a of document.getAnimations()) if (['drop', 'cardin'].includes(a.animationName)) a.finish();
      const all = [...document.querySelectorAll('#ask.show i')], b = all.map((el) => el.getBoundingClientRect());
      const cards = [...document.querySelectorAll('.card')].map((el) => el.getBoundingClientRect().top).filter(Boolean);
      return { text: all.map((el) => el.textContent).join(''), x0: Math.min(...b.map((q) => q.left)), x1: Math.max(...b.map((q) => q.right)), y0: Math.min(...b.map((q) => q.top)), y1: Math.max(...b.map((q) => q.bottom)), cards: Math.min(...cards) };
    });
    const low = under ?? r.cards;
    check(`it asks ${words} in tiles, all on the screen and clear of what's under it`, r.text === words && r.x0 >= 0 && r.x1 <= width && r.y0 >= 0 && r.y1 <= low, `${r.x0.toFixed(0)}–${r.x1.toFixed(0)} × ${r.y0.toFixed(0)}–${r.y1.toFixed(0)}, above ${low.toFixed(0)}`);
  };

  // ---- every vehicle fits: with each driver aboard, nothing sticks out further
  // than the outline that decides how far it may weave in the tunnel
  const tight = await page.evaluate(() => {
    const g = window.__game, T = g.THREE, v = new T.Vector3(), inv = new T.Matrix4(), room = g.stego.shape.halfWidthAt, bad = [];
    for (const o of Object.values(g.vehicles)) for (const d of Object.values(g.people)) {
      d.reset(); d.sitIn(o); d.update(0);
      o.group.updateWorldMatrix(true, true);
      inv.copy(o.group.matrixWorld).invert();
      let least = Infinity;
      o.group.traverse((m) => { const p = m.isMesh && m.geometry.attributes.position; for (let i = 0; p && i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld).applyMatrix4(inv); least = Math.min(least, room(v.y) - Math.abs(v.x)); } });
      const said = Math.min(...o.profile.map(([h, hw]) => room(h) - hw));
      if (least < said - 0.05) bad.push(`${d.name} in ${o.name}: ${(said - least).toFixed(2)} m wider than its outline`);
      d.reset(); d.group.visible = false;
    }
    return bad;
  });
  check('every driver in every vehicle stays within its outline', tight.length === 0, tight.join('; '));

  // ---- the blue train's roof goes up and down: how far, over 3 s of rolling
  for (const [how, every] of [['rolling along by itself', 0], ['with taps', 12]]) {
    const r = await page.evaluate((every) => {
      const g = window.__game, b = g.vehicles.blue, ys = [];
      b.reset(); b.group.rotation.set(0, 0, 0);
      for (let i = 0; i < 180; i++) { if (every && i % every === 0) b.kick(); b.update(1 / 60, 21, 0, 0); ys.push(b.seat.getWorldPosition(new g.THREE.Vector3()).y - b.group.position.y); }
      let ups = 0; const mid = (Math.max(...ys) + Math.min(...ys)) / 2;
      for (let i = 1; i < ys.length; i++) if (ys[i - 1] < mid && ys[i] >= mid) ups++;
      b.reset();
      return { swing: Math.max(...ys) - Math.min(...ys), ups };
    }, every);
    check(`the blue train's roof goes up and down ${how}`, r.swing > 0.1 && r.ups >= 3, `${r.swing.toFixed(2)} m, ${r.ups} times in 3 s`);
  }

  // ---- the title
  await adv(1.2);
  check('it opens on the title', (await state()) === 'title');
  await shot('01-title');
  // the camera drifts from side to side: at the far end of it (7.1 s in) the tail is nearest the edge
  await page.evaluate(() => { const g = window.__game; g.advance(7.14 - g.t); });
  const whole = await page.evaluate(() => { const g = window.__game, v = new g.THREE.Vector3(), p = g.stego.outline.map((q) => { v.copy(q).project(g.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }), xs = p.map((q) => q[0]), ys = p.map((q) => q[1]); return [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)].map(Math.round); });
  check('the whole stegosaurus is in view behind the title, nose to tail', whole[0] >= 0 && whole[1] <= width && whole[2] >= 0 && whole[3] <= height, whole.join(', '));
  await page.mouse.click(width * 0.2, height * 0.5); // anywhere at all
  check('a tap anywhere starts', (await state()) === 'who');
  await page.mouse.click(width * 0.5, height * 0.6); // a second tap straight after
  check('…and a second tap right after it picks nobody', (await page.evaluate(() => window.__game.who.chosen)) === null);
  await adv(0.8); await shot('02-diving');
  await page.mouse.click(width * 0.5, height * 0.6);
  check('…nor does one while the camera is still flying down to them', (await page.evaluate(() => window.__game.who.chosen)) === null);
  await adv(1.6); await shot('03-who');
  // ---- behind these screens: the wall of tiles, all over the screen, and no level
  const wallUp = async (name) => { const w = await page.evaluate(() => { const g = window.__game; return { mode: g.wall.mode, spare: +g.wall.fills(g.camera).toFixed(1), levels: Object.values(g.levels).filter((l) => l.group.visible).length }; }); check(`behind the ${name} there's nothing but the wall of tiles, right to the edges`, w.mode === 'up' && w.spare > 0 && w.levels === 0, JSON.stringify(w)); };
  await wallUp('drivers');
  // ---- nobody hops by themselves; whoever the pointer comes to does, once
  await page.evaluate(() => { const g = window.__game; g.hops = []; for (const [n, p] of Object.entries(g.people)) { const hop = p.hop.bind(p); p.hop = () => { g.hops.push(n); hop(); }; } const on = g.pick.onHop; g.pick.onHop = (v, ...a) => { g.hops.push(v); on?.(v, ...a); }; });
  const hops = async (sec) => { await page.evaluate(() => { window.__game.up = new Set(); }); await page.evaluate((sec) => { const g = window.__game; for (let i = 0; i < sec * 60; i++) { g.advance(1 / 60, { render: false }); for (const [n, p] of Object.entries(g.people)) if (p.group.visible && p.group.position.y > 0.05) g.up.add(n); } g.render(); }, sec); return page.evaluate(() => [...window.__game.up].join()); };
  check('left alone, the drivers just stand there', (await hops(5)) === '');
  // ---- the drivers
  let b = await boxes('who');
  check('all four drivers are on the screen', Object.keys(b).length === 4 && onScreen(b), spread(b));
  await asks('WHO’SDRIVING?', Math.min(...Object.values(b).map((r) => r.y0)));
  for (const n of ['dog', 'guy', 'baby', 'boy']) {
    await page.mouse.move(b[n].x, b[n].y);
    const up = await hops(1), still = await hops(2);
    check(`the pointer on ${n} makes ${n} hop, once, and nobody else`, up === n && still === '', `hopped: ${up || 'nobody'}, then ${still || 'nobody'}`);
  }
  for (const n of ['guy', 'baby', 'dog', 'boy']) {
    await page.mouse.click(b[n].x, b[n].y);
    await adv(0.35);
    check(`a tap on ${n} picks ${n}`, (await page.evaluate(() => window.__game.who.chosen)) === n);
    if (n === 'boy') await shot('04-who-picked');
  }
  await until('g.who.leaving'); await adv(0.75); await shot('05-who-leaving');
  await until("g.state === 'pick'");
  await adv(2.2); await shot('06-pick');
  // ---- the vehicles
  b = await boxes('vehicles');
  check('all four vehicles are on the screen', onScreen(b), spread(b));
  await asks('PICKYOURRIDE!', Math.min(...Object.values(b).map((r) => r.y0)));
  check('the chosen driver stands among them', (await where()).who === 'boy' && (await where()).seen);
  await wallUp('vehicles');
  await page.mouse.move(width / 2, 4); await page.evaluate(() => { window.__game.hops.length = 0; }); await hops(5);
  check('left alone, the vehicles just stand there', (await page.evaluate(() => window.__game.hops.length)) === 0);
  for (const n of ['car', 'train', 'blue', 'yellow']) {
    await page.evaluate(() => { window.__game.hops.length = 0; });
    await page.mouse.move(b[n].x, b[n].y); await hops(2);
    check(`the pointer on the ${n} makes the ${n} hop, once`, (await page.evaluate(() => window.__game.hops.join())) === n && (await page.evaluate(() => window.__game.pick.chosen)) === null);
  }
  for (const n of ['car', 'train', 'blue', 'yellow']) {
    await page.mouse.click(b[n].x, b[n].y);
    await adv(0.3);
    check(`a tap on the ${n} picks it`, (await page.evaluate(() => window.__game.pick.chosen)) === n);
  }
  await adv(0.3); await shot('07-pick-picked');
  await until('g.pick.leaving'); await adv(0.8); await shot('08-trap-doors');
  await until("g.state === 'level'");
  await adv(0.7); await shot('09-level');
  await wallUp('level cards');
  await asks('WHERETO?');
  const behind = await page.evaluate(() => +window.__game.behind.toFixed(2));
  check('…nor while the wall is going up: the stegosaurus stays behind it', behind > 0 && behind < 5, `${behind} m to spare`);
  const thru = await page.evaluate(() => [window.__game.poked, +window.__game.spare.toFixed(1)]);
  check('nothing pokes through the wall, nor shows past its edges, while the camera moves from screen to screen', thru[0] === 0 && thru[1] > 0, `${thru[0]} frames; ${thru[1]} m to spare`);
  // ---- the levels
  await page.click('.card[data-level="stego"]');
  check('the stegosaurus card starts the intro', (await state()) === 'intro');
  await adv(0.3); await shot('10-level-picked');
  b = await seenBox();
  await until("g.wall.mode === 'burst'"); await adv(0.3); await shot('10b-wall-breaks');
  check('the wall breaks away, and there the level is', (await page.evaluate(() => Object.values(window.__game.levels).filter((l) => l.group.visible).map((l) => l.id).join())) === 'stego');
  await until('g.intro.t >= g.intro.plan.T.fly0');
  const left = await page.evaluate(() => { const g = window.__game; g.wall.root.updateMatrixWorld(true); return g.wall.pieces.filter((p) => { const v = p.nd.getWorldPosition(new g.THREE.Vector3()).project(g.camera); return p.nd.scale.x > 0.5 && v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1; }).length; });
  check('…all of it, by the time the camera sets off', left <= 3, `${left} loose tiles still in sight`);
  await until("g.wall.mode === 'off'");
  check('the driver waits by the start line in full view', b.every(([x, y]) => x > 15 && x < width - 15 && y > 0 && y < height), JSON.stringify(b));
  // ---- getting in: watch it once without tapping
  await until("g.state === 'board'");
  await adv(0.4); await shot('11-walking-up');
  let px = await seenBox();
  check('the driver walks up in full view', px.every(([x, y]) => x > 0 && x < width && y > 0 && y < height), JSON.stringify(px));
  await until('g.driver.gait === "air"'); await adv(0.3); await shot('12-hopping-in');
  await until('!!g.driver.vehicle'); await adv(0.1); await shot('13-in');
  await until("g.state === 'count'"); await adv(0.5); await shot('14-count');
  let w = await where();
  check('…and is in the seat before the light counts', w.seated && w.who === 'boy', JSON.stringify(w));
  await until("g.state === 'ready'");
  await until('g.rider.s > 30', 9); await shot('15-riding');
  await until('g.rider.boostK > 0.9', 9); await shot('16-boost');
  await until("g.state === 'finish' && g.rider.speed < 0.8", 9);
  await adv(0.75); await shot('17-jumping-out');
  await adv(1.6); await shot('18-party');
  w = await where();
  check('after the finish the driver is out and dancing', !w.seated && w.mode === 'cheer', JSON.stringify(w));
  px = await seenBox();
  check('…in full view', px.every(([x, y]) => x > 0 && x < width && y > 0 && y < height), JSON.stringify(px));
  await until("document.getElementById('menu').classList.contains('show')");
  await page.waitForTimeout(900); // real time: the buttons pop in on a page animation
  await adv(0.4); await shot('19-finish-buttons');
  const bs = await page.evaluate(() => [...document.querySelectorAll('#menu button')].map((el) => { const r = el.getBoundingClientRect(); return [el.id, r.left, r.top, r.right, r.bottom].map((v) => (typeof v === 'number' ? Math.round(v) : v)); }));
  check('all four finish buttons are on the screen, big enough for small fingers', bs.length === 4 && bs.every(([, l, t, r, bt]) => l >= 0 && t >= 0 && r <= width && bt <= height && r - l >= 60), JSON.stringify(bs));
  px = await seenBox();
  check('…and don\'t cover the dancing driver', bs.every(([, l, t, r]) => px[0][1] < t + 6 || px[0][0] < l - 25 || px[0][0] > r + 25), `feet at ${px[0]}`);
  // ---- each finish button, coming back to a finish each time by the quick way
  const race = async () => { await until("g.state === 'finish'", 9); await until("document.getElementById('menu').classList.contains('show')"); await page.waitForTimeout(900); };
  await page.click('#again');
  check('ride again goes straight into the intro', (await state()) === 'intro');
  w = await where();
  check('…with the driver waiting beside the vehicle', !w.seated && w.seen && w.off < 3, JSON.stringify(w));
  // mashing all the way: intro, getting in, countdown
  const moved = await until("g.state === 'ready'", 5);
  w = await where();
  check('mashing all the way through never moves the vehicle before green', moved === 0, `${moved}`);
  check('…and the driver still gets in', w.seated, JSON.stringify(w));
  // …and having been hurried in, they still jump out at the finish in their own time
  await until("g.state === 'finish' && g.driver.gait === 'air'", 9);
  const air = await page.evaluate(() => { const g = window.__game; let n = 0; while (g.driver.gait === 'air' && n++ < 300) g.advance(1 / 60, { render: false }); return n / 60; });
  check('…and jumps out at the finish at the normal speed', air > 0.65 && air < 0.85, `${air.toFixed(2)} s in the air`);
  await page.evaluate(() => { window.__game.startOver(); });
  await until("g.state === 'ready'");
  // start over, mid-ride: the driver stays in the seat
  await until('g.rider.s > 40', 9);
  await page.click('#restart');
  w = await where();
  check('starting over mid-ride keeps the driver in the seat', w.seated && (await state()) === 'count', JSON.stringify(w));
  await until("g.state === 'ready'"); await race();
  await page.click('#picklevel');
  check('the level button goes to the level screen', (await state()) === 'level');
  w = await where();
  check('…same vehicle, same driver', w.who === 'boy' && (await page.evaluate(() => window.__game.vehicle)) === 'yellow' && !w.seated, JSON.stringify(w));
  await adv(0.8); await shot('20-level-again');
  await page.click('.card[data-level="stego"]');
  await until("g.state === 'ready'", 5); await race();
  await page.click('#pickagain');
  check('the vehicle button goes to the vehicles', (await state()) === 'pick');
  await adv(2.2); await shot('21-pick-again');
  b = await boxes('vehicles');
  check('…all four back on the screen', onScreen(b), spread(b));
  await page.mouse.click(b.blue.x, b.blue.y);
  await until("g.state === 'level'"); await adv(0.7);
  await page.click('.card[data-level="stego"]');
  await until("g.state === 'ready'", 5);
  check('…and the blue train is the one at the start line', (await page.evaluate(() => { const g = window.__game, v = g.vehicles[g.vehicle]; return [g.vehicle, v.group.visible, v.group.position.distanceTo(g.rider.pos) < 0.01].join(); })) === 'blue,true,true');
  const others = await page.evaluate(() => { const g = window.__game; return g.rivals.list.map((r) => ({ toy: r.toy.name, who: r.who.name, seated: r.who.vehicle === r.toy, seen: r.toy.group.visible && r.who.group.visible, ahead: r.s - g.rider.s })); });
  check('…with the other three beside it, driven by the three who aren’t driving his', others.length === 3 && new Set(['blue', ...others.map((o) => o.toy)]).size === 4 && new Set([await page.evaluate(() => window.__game.driver.name), ...others.map((o) => o.who)]).size === 4 && others.every((o) => o.seated && o.seen && o.ahead > 2 && o.ahead < 9), others.map((o) => `${o.who} in ${o.toy}, ${o.ahead.toFixed(1)} m ahead`).join('; '));
  await race();
  await page.click('#pickwho');
  check('the driver button goes to the drivers', (await state()) === 'who');
  await adv(1); await shot('22-who-again');
  b = await boxes('who');
  check('…all four back on the screen', Object.keys(b).length === 4 && onScreen(b), spread(b));
  await page.mouse.click(b.guy.x, b.guy.y);
  await until("g.state === 'pick'");
  check('…and picking Guy brings Guy to the vehicles', (await where()).who === 'guy');
  // turn the phone round while the vehicles are up: they must rearrange and still all fit
  await page.setViewportSize({ width: height, height: width });
  await page.waitForTimeout(200);
  await adv(2.2);
  b = await boxes('vehicles');
  const fits = Object.values(b).every((r) => r.x0 >= 0 && r.x1 <= height && r.y0 >= 0 && r.y1 <= width);
  check('turning the phone rearranges them and they all still fit', fits, spread(b));
}));
console.log(errs.length ? errs.join('\n') : 'no errors');
console.log(failures ? `\n${failures} FAILED` : '\nall passed');
await browser.close();
process.exit(failures || errs.length ? 1 : 0);
