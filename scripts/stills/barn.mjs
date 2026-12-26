// The barn through its real buttons, on a phone held upright and one on its side:
// the level screen → the barn's card (the wall of tiles breaks, and there's the barn) →
// the intro → a race → the celebration → ride again → back to the stegosaurus. (The
// screens before that are flow.mjs's.) With a folder, it saves stills. Run it like flow.mjs:
//   npx vite --port 5199 --strictPort & sleep 3; \
//   HOME=$TMPDIR XDG_CONFIG_HOME=$TMPDIR node scripts/stills/barn.mjs [out-dir] [upright|sideways]; kill %1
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
    const g = window.__game, said = (g.heard = []), animal = g.sfx.animal.bind(g.sfx);
    g.sfx.animal = (kind, how) => { if (!kind.endsWith('-bump')) said.push(kind); return animal(kind, how); }; // note every call (but not what the other racers shout)
    return g.renderer.info.programs.length;
  });
  const adv = (sec) => page.evaluate((sec) => window.__game.advance(sec), sec);
  const shot = async (name) => { if (!out) return; await page.waitForTimeout(500); await page.screenshot({ path: `${out}/${way}-${name}.png` }); };
  const get = (what) => page.evaluate((what) => new Function('g', `return ${what}`)(window.__game), what);
  const until = (cond, every = 0) => page.evaluate(([cond, every]) => {
    const g = window.__game, f = new Function('g', `return ${cond}`);
    let n = 0;
    while (!f(g) && n++ < 9000) { if (every && n % every === 0) g.tap(); g.advance(1 / 60, { render: false }); }
    g.render();
    return n;
  }, [cond, every]);
  const shown = () => page.evaluate(() => Object.values(window.__game.levels).filter((l) => l.group.visible).map((l) => l.id).join());

  await page.evaluate(() => window.__game.toLevel());
  await adv(1.5);
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || a.effect.getTiming().iterations === Infinity), null, { timeout: 15000 }).catch(() => {}); // (the cards have popped in)
  const cards = await page.evaluate(() => [...document.querySelectorAll('.card')].map((el) => { const r = el.getBoundingClientRect(); return [el.dataset.level, r.left, r.top, r.right, r.bottom].map((v) => (typeof v === 'number' ? Math.round(v) : v)); }));
  check('all three level cards are on the screen, none over another', cards.length === 3 && cards.every(([, l, t, r, b]) => l >= 0 && t >= 0 && r <= width && b <= height && r - l > 90) && cards.every((a, i) => cards.every((b, j) => i >= j || a[3] <= b[1] || b[3] <= a[1] || a[4] <= b[2] || b[4] <= a[2])), JSON.stringify(cards));
  const car = await page.evaluate(() => { const g = window.__game, v = g.vehicles[g.vehicle].group.getWorldPosition(new g.THREE.Vector3()).setY(0.8).project(g.camera); return [Math.round((v.x + 1) / 2 * innerWidth), Math.round((1 - v.y) / 2 * innerHeight)]; });
  check("…and don't cover the vehicle", cards.every(([, l, t, r, b]) => car[0] < l || car[0] > r || car[1] < t || car[1] > b), `vehicle at ${car}`);
  await shot('01-level');

  await page.click('.card[data-level="barn"]');
  check('the barn card starts the intro', (await get('g.state')) === 'intro' && (await get('g.level')) === 'barn');
  const wide = await get('g.rider.maxLane');
  check("…and he can weave as far as the barn's own road is wide, no further", wide > 3 && wide <= (await get('g.CFG.barn.weave')), `±${wide.toFixed(2)} m`);
  await adv(0.75); await shot('02-wall-breaks');
  await until("g.wall.mode === 'off'");
  check('…and only the barn is there once the wall is gone', (await shown()) === 'barn' && (await get('g.levels.barn.group.position.y')) === 0);
  await until('g.intro && g.intro.t > 6'); await shot('03-round-it');
  await until('g.intro && g.intro.t > g.intro.plan.T.roar0 + 0.8'); await shot('04-rooster');
  check('the rooster crows, and the other animals call on the way round', (await get("g.heard.includes('rooster')")) && (await get('new Set(g.heard).size')) === 6, await get('g.heard.join(" ")'));
  await until("g.state === 'ready'");
  await page.evaluate(() => { window.__game.heard.length = 0; });
  await until('g.rider.s > 60', 9); await shot('05-ramp');
  const steps = [[118, '06-window'], [145, '07-loft'], [290, '08-down'], [377, '09-third-floor'], [436, '10-second-floor'], [502, '11-ground-floor'], [572, '12-doors']];
  let boosts = 0, was = false;
  for (const [s, name] of steps) {
    const n = await page.evaluate((s) => { const g = window.__game; let k = 0, ups = 0, on = g.wasOn ?? false; while (g.rider.s < s && k++ < 9000) { if (k % 9 === 0) g.tap(); g.advance(1 / 60, { render: false }); const now = g.rider.boostK > 0.5; if (now && !on) ups++; on = now; } g.wasOn = on; g.render(); return ups; }, s);
    boosts += n;
    await shot(name);
  }
  check('both boosts came', boosts === 2, `${boosts}`);
  await until("g.state === 'finish'", 9);
  check('every animal called to him on the way, each in its turn, and the farmer last', (await get('g.heard.filter((k) => k !== "rooster").join()')) === 'hen,hen,pig,pig,cow,cow,horse,farmer', await get('g.heard.join()'));
  // the party, a frame at a time, on the game's own clock: once the driver starts
  // their line, no animal makes a sound until it's over
  const party = await page.evaluate(async () => {
    const g = window.__game, s = g.sfx, line = `${g.driver.name}-end`;
    s.unlock();
    for (let i = 0; i < 100 && !s.clips.has(line); i++) await new Promise((r) => setTimeout(r, 100));
    s.quiet();
    Object.defineProperty(s.ctx, 'currentTime', { configurable: true, get: () => g.t });
    s.busyUntil = 0; s.calls.clear();
    let from = null, to = null, over = 0, before = new Set(), crow = 0, n = 0;
    const speak = s._speak;
    s._speak = function (buf, group) { speak.call(this, buf, group); if (buf === this.clips.get(line)) { to = this.busyUntil - 0.3; from = to - buf.duration; } };
    while (!document.getElementById('menu').classList.contains('show') || (to !== null && g.t < to)) {
      if (n++ > 1500) break;
      g.advance(1 / 60, { render: false });
      const calling = [...s.calls].filter(([, c]) => g.t < c.until);
      if (from === null) for (const [k, c] of calling) { before.add(k); if (k === 'rooster') crow = c.until; }
      if (from !== null && g.t >= from && g.t < to && calling.length) over++;
    }
    s._speak = speak; delete s.ctx.currentTime; s.quiet(); g.render();
    return { said: from !== null, over, before: [...before].join(), waited: from === null ? null : +(from - crow).toFixed(2), secs: +(to - from).toFixed(1) };
  });
  check("the rooster finishes crowing, then the animals hush for the driver's line", party.said && party.over === 0 && party.before.includes('rooster') && party.waited >= 0, JSON.stringify(party));
  await page.waitForTimeout(900); await shot('13-party');
  const px = await page.evaluate(() => { const g = window.__game, d = g.driver, v = new g.THREE.Vector3(); return [0.05, d.height].map((y) => { d.group.localToWorld(v.set(0, y, 0)).project(g.camera); return [Math.round((v.x + 1) / 2 * innerWidth), Math.round((1 - v.y) / 2 * innerHeight)]; }); });
  check('the driver is out and dancing, in full view', (await get('g.driver.mode')) === 'cheer' && px.every(([x, y]) => x > 0 && x < width && y > 0 && y < height), JSON.stringify(px));

  await page.click('#again');
  check('ride again rides the barn again', (await get('g.state')) === 'intro' && (await get('g.level')) === 'barn');
  const order = 'hen,hen,pig,pig,cow,cow,horse,farmer', calls = () => get('g.heard.filter((k) => k !== "rooster").join()');
  await until("g.state !== 'intro'", 5); // (mashing: a tap skips the intro)
  await page.evaluate(() => { window.__game.heard.length = 0; });
  await until("g.state === 'ready'", 5);
  await until('g.rider.s > 395', 9);
  check('…and the animals call again as he passes, none of them left over from the skipped intro', (await calls()) === 'hen,hen,pig,pig', await calls());
  await page.click('#restart');
  await page.evaluate(() => { window.__game.heard.length = 0; });
  await until("g.state === 'ready'"); await until("g.state === 'finish'", 9);
  check('…and once more from the top after starting over', (await calls()) === order, await calls());
  await until("document.getElementById('menu').classList.contains('show')"); await page.waitForTimeout(900);
  await page.click('#picklevel');
  await adv(1); await page.waitForTimeout(900);
  await page.click('.card[data-level="stego"]');
  await until("g.wall.mode === 'off'");
  check('…and from the level screen he can go back to the stegosaurus', (await get('g.level')) === 'stego' && (await shown()) === 'stego');
  await page.evaluate(() => { window.__game.heard.length = 0; });
  await until("g.state === 'ready'", 5);
  await until("g.state === 'finish' && g.rider.speed < 0.5", 9); await adv(2.5);
  check('…and race it to the end, with no farm animals to be heard', (await get('g.heard.length')) === 0 && (await get('g.driver.mode')) === 'cheer', await get('`heard: ${g.heard.join() || "none"}; driver: ${g.driver.mode}`'));
  await shot('14-stegosaurus-again');
  const now = await get('g.renderer.info.programs.length');
  check('changing levels never makes the phone stop to prepare anything new', now === programs, `${programs} shader programs, then ${now}`);
}));
console.log(errs.length ? [...new Set(errs)].join('\n') : 'no errors');
console.log(failures ? `\n${failures} FAILED` : '\nall passed');
await browser.close();
process.exit(failures || errs.length ? 1 : 0);
