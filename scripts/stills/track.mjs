// The race track through its real buttons, on a phone held upright and one on its side:
// the level screen → its card → the intro (the statue neighs) → a race against the
// horses → he wins, they all jump for joy → ride again → start over. With a folder, it
// saves stills. (smoke-track.mjs has the rules of the race.) Run it like flow.mjs:
//   npx vite --port 5199 --strictPort & sleep 3; \
//   HOME=$TMPDIR XDG_CONFIG_HOME=$TMPDIR node scripts/stills/track.mjs [out-dir] [upright|sideways]; kill %1
const { chromium } = await import('playwright-core').catch(() =>
  import(new URL('../../../vroom/node_modules/playwright-core/index.mjs', import.meta.url)));
const out = process.argv[2] === '-' ? null : process.argv[2];
const browser = await chromium.launch({
  executablePath: '/home/gam32bit/.cache/ms-playwright/chromium_headless_shell-1234/chrome-headless-shell-linux64/chrome-headless-shell',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
});
let failures = 0;
const errs = [];
await Promise.all([['upright', 412, 860], ['sideways', 860, 412]].filter(([w]) => !process.argv[3] || w === process.argv[3]).map(async ([way, width, height]) => {
  const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${way}: ${name}${detail ? '  (' + detail + ')' : ''}`); if (!ok) failures++; };
  const page = await browser.newPage({ viewport: { width, height } });
  page.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message));
  page.on('console', (msg) => { if (msg.type() === 'error' || msg.type() === 'warning') errs.push(`${msg.type()}: ${msg.text()}`); });
  await page.goto('http://localhost:5199/?freeze');
  await page.waitForFunction(() => window.__game, null, { timeout: 30000 });
  const programs = await page.evaluate(() => {
    document.getElementById('hint').style.setProperty('visibility', 'hidden');
    const g = window.__game, animal = g.sfx.animal.bind(g.sfx);
    g.heard = [];
    g.sfx.animal = (kind, how) => { g.heard.push(`${how?.by ?? kind}`); return animal(kind, how); };
    // where something is on the screen: 0,0 = the middle, ±1 = the edges
    g.seen = (o, y = 0) => { const v = o.getWorldPosition(new g.THREE.Vector3()); v.y += y; v.project(g.camera); return [+v.x.toFixed(2), +v.y.toFixed(2), v.z < 1]; };
    return g.renderer.info.programs.length;
  });
  const shot = async (name) => { if (!out) return; await page.waitForTimeout(500); await page.screenshot({ path: `${out}/${way}-${name}.png` }); };
  const get = (what) => page.evaluate((what) => new Function('g', `return ${what}`)(window.__game), what);
  // step until something's so, tapping every `every` frames if asked, and keeping an eye on the horses
  const until = (cond, every = 0) => page.evaluate(([cond, every]) => {
    const g = window.__game, f = new Function('g', `return ${cond}`), look = (g.look ??= { bad: [], moved: 0, high: 0 });
    let n = 0;
    while (!f(g) && n++ < 9000) {
      if (every && n % every === 0) g.tap();
      g.advance(1 / 60, { render: false });
      for (const [i, a] of (g.creature.herd ?? []).entries()) if (a.color) {
        const r = g.creature.race.runners[i], p = a.node.position, at = g.track.toWorld(r.s, r.lx, 0);
        if (Math.hypot(at.x - p.x, at.z - p.z) > 0.01 || !(p.y > 0) || !Number.isFinite(p.x)) look.bad.push(`${a.color} at ${r.s}`);
        if (g.state === 'count' || g.state === 'board') look.moved = Math.max(look.moved, r.v);
        look.high = Math.max(look.high, p.y);
      }
    }
    g.render();
    return n;
  }, [cond, every]);

  await page.evaluate(() => { const g = window.__game; g.toLevel(); g.advance(1.5); });
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || a.effect.getTiming().iterations === Infinity), null, { timeout: 15000 }).catch(() => {});
  await page.click('.card[data-level="oval"]');
  check('the race track card starts the intro', (await get('g.state')) === 'intro' && (await get('g.level')) === 'oval');
  check('…and he has the whole of its wide road to weave in', Math.abs((await get('g.rider.maxLane')) - (await get('g.CFG.oval.weave'))) < 0.01, `±${await get('g.rider.maxLane')} m`);
  await until("g.wall.mode === 'burst'"); await page.evaluate(() => window.__game.advance(0.35)); await shot('01-wall-breaks');
  await until('g.intro.t >= g.intro.plan.T.fly0 - 0.1'); await shot('02-line-up'); // (just before the camera sets off)
  const faces = await page.evaluate(() => { const g = window.__game, to = new g.THREE.Vector3(); return g.creature.herd.map((a) => { a.node.getWorldDirection(to); return [...g.seen(a.node, 2), +to.z.toFixed(2)]; }); });
  check('the wall breaks, and there are the four horses, looking back at him', faces.every(([x, y, front, z]) => front && Math.abs(x) < 1 && Math.abs(y) < 1 && z < -0.9), JSON.stringify(faces));
  // high up, going round: is the grass green all over (nothing flickering through it)?
  await until('g.intro.t > g.intro.plan.T.fly0 + 4'); await shot('03-round-it');
  const grass = await page.evaluate(() => {
    const g = window.__game, gl = g.renderer.getContext(), v = new g.THREE.Vector3(), px = new Uint8Array(4), o = g.CFG.oval;
    let n = 0, dark = 0;
    g.render();
    for (let x = 0.25; x < 1.8; x += 0.05) for (let z = -0.7; z <= 0.7; z += 0.05) {
      if (Math.hypot(x - 1, z) > 0.6) continue;
      v.set(x * o.wide, 0, z * (o.long + o.straight / 2)).project(g.camera);
      if (Math.abs(v.x) > 0.98 || Math.abs(v.y) > 0.98) continue;
      gl.readPixels(Math.round((v.x + 1) / 2 * gl.drawingBufferWidth), Math.round((v.y + 1) / 2 * gl.drawingBufferHeight), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      n++; if (px[1] < 70) dark++;
    }
    return { n, dark };
  });
  check('from high up the grass is whole, with no dark patches', grass.n > 100 && grass.dark / grass.n < 0.02, JSON.stringify(grass));
  // the statue, as it's really drawn: how high its highest tile is, and its shape
  const statue = () => page.evaluate(() => {
    const g = window.__game, m = new g.THREE.Matrix4(), ys = [], on = (n) => { for (; n; n = n.parent) if (n === g.creature.statue.node) return true; return false; };
    for (const set of g.creature.sets) set.tiles.forEach((t, i) => { if (on(t.node)) { set.mesh.getMatrixAt(i, m); ys.push(m.elements[13]); } });
    return { top: Math.max(...ys), all: ys.map((y) => y.toFixed(3)).join() };
  });
  const stood = await statue();
  await until('g.intro.t > g.intro.plan.T.roar0 + 0.9'); await shot('04-statue');
  const reared = await statue();
  check('the statue neighs, and the horses call on the way round', (await get("g.heard.filter((k) => k === 'statue').length")) === 1 && (await get("g.heard.filter((k) => k.startsWith('racers')).length")) === 4, await get('g.heard.join(" ")'));
  await until("g.state === 'count'"); await shot('05-lights');
  check('the statue rears up as it neighs, then stands as it did before', reared.top > stood.top + 5 && (await statue()).all === stood.all, `its highest tile at ${stood.top.toFixed(0)} m, then ${reared.top.toFixed(0)} m`);
  const back = await page.evaluate(() => { const g = window.__game, to = new g.THREE.Vector3(); return g.creature.herd.map((a) => +a.node.getWorldDirection(to).z.toFixed(2)); });
  check('by the street light they have hopped round to face the road', back.every((z) => z > 0.99), back.join());
  await until("g.state === 'ready'");
  check('…and nobody jumps the lights', (await get('g.look.moved')) === 0);
  await until('g.rider.s > 40', 9); await shot('06-off');
  for (const [s, name] of [[104, '07-jump'], [125, '08-smash'], [230, '09-boost'], [410, '10-far-side'], [500, '11-second-boost'], [560, '12-home-straight']]) { await until(`g.rider.s > ${s}`, 9); await shot(name); }
  const place = await get('g.creature.race.place(g.rider.s)');
  await until("g.state === 'finish'", 9);
  check('he wins', (await get('g.creature.race.place(g.rider.s)')) === 1, `${place} of 5 on the home straight, first at the line`);
  check('the horses run where the race says, and jump the walls', (await get('g.look.bad.length')) === 0 && (await get('g.look.high')) > 4, `${await get('g.look.bad.slice(0, 3).join()')} highest ${(await get('g.look.high')).toFixed(1)} m`);
  await until("g.driver.mode === 'cheer' && g.driver.gait !== 'air'"); await until('g.creature.race.runners.every((r) => r.v < 0.01)');
  await page.evaluate(() => window.__game.advance(0.4)); await shot('13-party');
  const party = await page.evaluate(() => { const g = window.__game, d = g.driver; return { driver: [g.seen(d.group, 0.05), g.seen(d.group, d.height)], horses: g.creature.herd.map((a) => g.seen(a.node, 1.5)), mode: d.mode }; });
  check('at the finish the driver dances in full view…', party.mode === 'cheer' && party.driver.every(([x, y]) => Math.abs(x) < 1 && Math.abs(y) < 1), JSON.stringify(party.driver));
  check('…with at least two horses to be seen behind', party.horses.filter(([x, y, front]) => front && Math.abs(x) < 1 && Math.abs(y) < 1).length >= 2, JSON.stringify(party.horses));
  await until("document.getElementById('menu').classList.contains('show')"); await page.waitForTimeout(900); await shot('14-buttons');
  await page.click('#again');
  check('ride again lines them up again', (await get('g.state')) === 'intro' && (await get('g.level')) === 'oval');
  await until("g.state === 'ready'", 5);
  const onGrid = () => page.evaluate(() => { const g = window.__game; return g.creature.race.runners.map((r) => +(r.s - r.grid).toFixed(3)); }); // (how far off its spot each one is)
  let off = await onGrid(); // (this is the very frame the light turns green)
  check('…even with taps all the way through', off.every((d) => Math.abs(d) < 0.03), off.join());
  await until('g.rider.s > 300', 9);
  await page.click('#restart');
  await page.evaluate(() => window.__game.advance(0.1));
  off = await onGrid();
  check('…and so does starting over', off.every((d) => d === 0), off.join());
  await until("g.state === 'ready'"); await until("g.state === 'finish'", 9);
  check('…and he wins again', (await get('g.creature.race.place(g.rider.s)')) === 1);
  const now = await get('g.renderer.info.programs.length');
  check('nothing on it makes the phone stop to prepare anything new', now === programs, `${programs} shader programs, then ${now}`);
}));
console.log(errs.length ? [...new Set(errs)].join('\n') : 'no errors');
console.log(failures ? `\n${failures} FAILED` : '\nall passed');
await browser.close();
process.exit(failures || errs.length ? 1 : 0);
