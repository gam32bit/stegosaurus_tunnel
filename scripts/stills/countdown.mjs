// The street light: 3, 2, 1, GO. Checks that nothing he does before green moves
// him, that the lamps go in order, that green and "taps drive now" are the same
// moment, that starting over counts down again and the pick screen never does —
// and takes a still of each beat. Same setup as shots.mjs:
//   npx vite --port 5199 --strictPort & sleep 3; \
//   HOME=$TMPDIR XDG_CONFIG_HOME=$TMPDIR node scripts/stills/countdown.mjs <out-dir>; kill %1
const { chromium } = await import('playwright-core').catch(() =>
  import(new URL('../../../vroom/node_modules/playwright-core/index.mjs', import.meta.url)));
const out = process.argv[2];
const browser = await chromium.launch({
  executablePath: '/home/gam32bit/.cache/ms-playwright/chromium_headless_shell-1234/chrome-headless-shell-linux64/chrome-headless-shell',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
});
let failures = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`); if (!ok) failures++; };
const errs = [];
await Promise.all([['train', 412, 860, 'upright'], ['car', 860, 412, 'sideways']].map(async ([who, width, height, way]) => {
  const page = await browser.newPage({ viewport: { width, height } });
  page.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message));
  await page.goto('http://localhost:5199/?freeze&screen=pick');
  await page.waitForFunction(() => window.__game);
  // what the light shows: "red 3", "dark", or "away"
  await page.evaluate(() => { window.lit = () => {
    const l = document.getElementById('light'), on = l.querySelector('.on');
    return !l.classList.contains('show') ? 'away' : on ? `${on.classList[1]} ${on.textContent}` : 'dark';
  }; });
  const lit = () => page.evaluate(() => window.lit());
  await page.evaluate((who) => { window.__game.setOffIn(who); window.__game.advance(0.5); }, who);
  check(`${who}: no light on the pick screen or in the intro`, (await lit()) === 'away');
  // through the intro and the countdown, tapping all the time, noting every change
  const log = await page.evaluate(() => {
    const g = window.__game, seen = [];
    let n = 0, moved = 0, t0 = 0;
    while (g.state !== 'count' && n++ < 2000) g.advance(1 / 60, { render: false });
    t0 = g.t;
    while (g.state === 'count' && n++ < 4000) {
      if (n % 7 === 0) g.tap();
      g.advance(1 / 60, { render: false });
      moved = Math.max(moved, g.rider.s, g.rider.speed, Math.abs(g.rider.lane));
      const now = `${window.lit()} [${g.state}]`;
      if (now !== seen.at(-1)) seen.push(now);
    }
    return { seen, moved, secs: g.t - t0 };
  });
  check(`${who}: red 3, red 2, yellow 1, then green on the very moment taps start to drive`,
    log.seen.join(', ') === 'dark [count], red 3 [count], red 2 [count], yellow 1 [count], green GO [ready]', `${log.seen.join(', ')}; ${log.secs.toFixed(1)} s`);
  check(`${who}: tapping at the red light never moves him`, log.moved === 0, `${log.moved}`);
  await page.evaluate(() => { window.__game.tap(); window.__game.advance(0.3); });
  check(`${who}: the first tap after green drives`, await page.evaluate(() => window.__game.state === 'ride' && window.__game.rider.speed > 0));
  await page.evaluate(() => window.__game.advance(1));
  check(`${who}: the light swings away`, (await lit()) === 'away');
  // start over, mid-ride, with the real button: back to the light. Stills of each beat.
  await page.click('#restart');
  const st = await page.evaluate(() => [window.__game.state, window.__game.rider.s, getComputedStyle(document.getElementById('restart')).visibility]);
  check(`${who}: starting over goes back to the light (and hides the button that did it)`, st.join() === 'count,0,hidden', st.join());
  const c = await page.evaluate(() => window.__game.CFG.countdown);
  await page.evaluate((s) => window.__game.advance(s), c.leadAgain + 0.1);
  for (const n of ['3', '2', '1', 'go']) {
    await page.waitForTimeout(650); // real time: the light and its lamps move by page animation
    if (out) await page.screenshot({ path: `${out}/c-${way}-${n}.png` });
    if (n !== 'go') await page.evaluate((s) => window.__game.advance(s), c.beat);
  }
  // the light hangs clear above the driver and the vehicle, whichever they are and however
  // short the screen (a phone's browser takes some of it for its own bars)
  const cover = [];
  for (const [w, h] of way === 'upright' ? [[412, 860], [412, 720], [360, 640], [390, 560]] : [[860, 412], [740, 320]]) {
    await page.setViewportSize({ width: w, height: h });
    for (const v of ['car', 'train', 'yellow', 'blue']) {
      await page.evaluate((v) => { const g = window.__game; g.toPick(); g.setOffIn(v); let n = 0; while (g.state !== 'count' && n++ < 3000) { g.tap(); g.advance(1 / 60, { render: false }); } g.advance(1.2); }, v);
      await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || a.effect.getTiming().iterations === Infinity), null, { timeout: 5000 }).catch(() => {});
      cover.push(await page.evaluate(([v, w, h]) => {
        const g = window.__game, box = new g.THREE.Box3(), p = new g.THREE.Vector3(), low = document.getElementById('light').getBoundingClientRect().bottom;
        let top = Infinity;
        for (const o of [g.vehicles[v].group, g.driver.group]) { o.updateWorldMatrix(true, true); box.setFromObject(o); for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) { p.set(x, y, z).project(g.camera); top = Math.min(top, (1 - p.y) / 2 * innerHeight); } }
        return { on: `${v} ${w}×${h}`, room: Math.round(top - low), high: Math.round((100 * low) / innerHeight) };
      }, [v, w, h]));
    }
  }
  const least = cover.reduce((a, b) => (b.room < a.room ? b : a));
  check(`${way}: the light never covers the driver or the vehicle, on any screen`, least.room > 8, `at least ${least.room} px of air (${least.on}); it hangs down ${Math.max(...cover.map((c) => c.high))}% of the screen at most`);
  await page.setViewportSize({ width, height });
  await page.evaluate(() => { const g = window.__game; g.startOver(); let n = 0; while (g.state !== 'ready' && n++ < 3000) g.advance(1 / 60, { render: false }); });
  // a finger put down at the red light and still there on green sets off by itself
  await page.click('#restart');
  await page.evaluate((s) => window.__game.advance(s), c.leadAgain + 2 * c.beat);
  await page.mouse.move(width / 2, height * 0.8);
  await page.mouse.down();
  await page.evaluate((s) => window.__game.advance(s, { render: false }), c.beat * 0.8);
  const held = await page.evaluate(() => [window.__game.state, window.__game.rider.s]);
  await page.evaluate((s) => window.__game.advance(s), c.beat * 0.6);
  check(`${who}: holding on through the red light sets off on green`, held.join() === 'count,0' && await page.evaluate(() => window.__game.state === 'ride'), held.join());
  await page.mouse.up();
  // …and so does one that was down before the count even began, or a key held all along
  for (const how of ['finger', 'key']) {
    await page.evaluate(() => window.__game.advance(0.5));
    if (how === 'finger') await page.mouse.down(); else await page.keyboard.down('ArrowUp');
    await page.evaluate(() => { const g = window.__game; g.startOver(); g.advance(1); });
    const red = await page.evaluate(() => [window.__game.state, window.__game.rider.s].join());
    await page.evaluate(() => { const g = window.__game; let n = 0; while (g.state === 'count' && n++ < 600) g.advance(1 / 60, { render: false }); g.advance(1.5); });
    const v = await page.evaluate(() => [window.__game.state, window.__game.rider.speed]);
    check(`${who}: a ${how} held since before the count waits for green, then goes`, red === 'count,0' && v[0] === 'ride' && v[1] > 15, `${red}; ${v[1].toFixed(0)} m/s`);
    if (how === 'finger') await page.mouse.up(); else await page.keyboard.up('ArrowUp');
  }
  // mid-countdown, back to the pick screen: the light goes and never comes back by itself
  await page.evaluate(() => { const g = window.__game; g.startOver(); g.advance(1); g.toPick(); g.advance(4); });
  check(`${who}: the pick screen puts it away for good`, (await lit()) === 'away' && await page.evaluate(() => window.__game.state === 'pick'));
}));
console.log(errs.length ? errs.join('\n') : 'no errors');
console.log(failures ? `\n${failures} FAILED` : '\nall passed');
await browser.close();
process.exit(failures ? 1 : 0);
