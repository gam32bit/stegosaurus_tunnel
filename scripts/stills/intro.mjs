// Phase 3 stills and checks: the creature waiting on the pick screen, the
// intro start to finish (fly-round, roar, rainbow wave, head lowering, swoop),
// a skipped intro, and the finish celebration. Same setup as shots.mjs:
//   npx vite --port 5199 --strictPort & sleep 3; \
//   HOME=$TMPDIR XDG_CONFIG_HOME=$TMPDIR node scripts/stills/intro.mjs <out-dir>; kill %1
// Everything runs on the game's own clock (?freeze + advance()), so the stills
// land on the same moments every time.
const { chromium } = await import('playwright-core').catch(() =>
  import(new URL('../../../vroom/node_modules/playwright-core/index.mjs', import.meta.url)));
const out = process.argv[2];
const url = process.argv[3] || 'http://localhost:5199/';
const only = process.argv[4] || 'all'; // intro | skip | finish | all
const browser = await chromium.launch({
  executablePath: '/home/gam32bit/.cache/ms-playwright/chromium_headless_shell-1234/chrome-headless-shell-linux64/chrome-headless-shell',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
});
let failures = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`); if (!ok) failures++; };
const page = await browser.newPage({ viewport: { width: 412, height: 860 }, deviceScaleFactor: 1.5 });
const errs = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(`${m.type()}: ${m.text()}`); });
page.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message));
const adv = (sec) => page.evaluate((sec) => window.__game.advance(sec), sec);
const info = () => page.evaluate(() => {
  const g = window.__game, i = g.intro;
  const h = g.stego.hinge.rotation.x * 180 / Math.PI, j = g.stego.jaw.rotation.x * 180 / Math.PI;
  return `state=${g.state}${i ? ' t=' + i.t.toFixed(2) : ''} head=${h.toFixed(1)}° jaw=${j.toFixed(1)}° fog=${g.scene.fog.near.toFixed(0)}/${g.scene.fog.far.toFixed(0)} cam=(${g.camera.position.toArray().map((v) => v.toFixed(0))})`;
});
const shot = async (name) => { await page.screenshot({ path: `${out}/${name}.png` }); console.log(name, await info()); };
// step to an intro time (seconds since the pick); renders at the end
const toIntroT = (target) => page.evaluate((target) => {
  const g = window.__game;
  let n = 0;
  while (g.state === 'intro' && g.intro.t < target && n++ < 3000) g.advance(1 / 60, { render: false });
  g.render();
}, target);
const times = () => page.evaluate(() => window.__game.intro?.plan.T);

if (only === 'all' || only === 'intro') {
  await page.goto(url + '?freeze&screen=pick');
  await page.waitForFunction(() => window.__game, null, { timeout: 30000 });
  await adv(0.6);
  await shot('i01-pick-waiting');
  await page.evaluate(() => window.__game.setOffIn('train')); // its show-off, then the level, and off we go
  const T = await times();
  console.log('times', JSON.stringify(T));
  check('picking a level starts the intro', (await page.evaluate(() => window.__game.state)) === 'intro');
  // early taps (still mashing from the level screen) must not skip it
  await page.evaluate(() => { window.__game.tap(); window.__game.advance(1 / 60); });
  check('a tap in the first moment does not skip', (await page.evaluate(() => window.__game.state)) === 'intro' && !(await page.evaluate(() => window.__game.intro.skipped)));
  await toIntroT(0.7);
  await shot('i02-level-picked');
  // (the banner fades on a real-time page animation as the camera takes off;
  // this script's clock is frozen, so take it away by hand at that moment)
  await toIntroT(T.fly0 + 0.05);
  await page.evaluate(() => document.getElementById('picked').style.setProperty('display', 'none'));
  await toIntroT(T.fly0 + 1.0);
  await shot('i03-flying');
  await toIntroT(T.roar0 - 0.05);
  await shot('i04-wide');
  await toIntroT(T.roar0 + 0.5);
  await shot('i05-roar');
  await toIntroT(T.roar0 + 1.3);
  await shot('i06-wave');
  await toIntroT(T.lower0 + 0.5);
  await shot('i07-opening');
  await toIntroT(T.lower0 + 0.6 * (T.end - T.lower0));
  await shot('i08-lowering');
  await toIntroT(T.end - 0.02);
  await shot('i09-down');
  const pose = await page.evaluate(() => { const g = window.__game; g.advance(0.1); return [g.state, g.stego.hinge.rotation.x, g.stego.jaw.rotation.x - g.stego.jawOpen, g.scene.fog.near, g.scene.fog.far]; });
  check('after the intro: the swoop, head flat down, mouth wide, ride fog', pose[0] === 'swoop' && Math.abs(pose[1]) < 1e-9 &&
    Math.abs(pose[2]) < 1e-9 && pose[3] === 60 && pose[4] === 420, JSON.stringify(pose));
  await adv(0.5);
  await shot('i10-swoop');
  await page.evaluate(() => { const g = window.__game; let n = 0; while (g.state !== 'ready' && n++ < 600) g.advance(1 / 60, { render: false }); g.render(); });
  await shot('i11-ready');
  check('then ready to drive', (await page.evaluate(() => window.__game.state)) === 'ready');
  await page.evaluate(() => { window.__game.tap(); window.__game.advance(0.3); });
  const r = await page.evaluate(() => [window.__game.state, window.__game.rider.speed]);
  check('the next tap drives off', r[0] === 'ride' && r[1] > 0, `state ${r[0]}, speed ${r[1].toFixed(1)}`);
}

if (only === 'all' || only === 'skip') {
  // skip it: from the pick screen, tap during the flight
  await page.goto(url + '?freeze&screen=pick');
  await page.waitForFunction(() => window.__game, null, { timeout: 30000 });
  await adv(0.3);
  await page.evaluate(() => window.__game.setOffIn('car'));
  const T = await times();
  await toIntroT(T.roar0 + 0.6); // mid-roar, rainbow running
  await page.evaluate(() => document.getElementById('picked').style.setProperty('display', 'none'));
  await page.evaluate(() => window.__game.tap());
  await adv(1 / 60);
  const st = await page.evaluate(() => { const g = window.__game; return [g.state, g.stego.hinge.rotation.x, g.stego.jaw.rotation.x - g.stego.jawOpen, g.stego.waving, g.rider.speed]; });
  check('a tap mid-roar skips to the swoop, head down, mouth open, the rainbow stopped, the car still',
    st[0] === 'swoop' && st[1] === 0 && Math.abs(st[2]) < 1e-9 && st[3] === false && st[4] === 0, JSON.stringify(st));
  await adv(0.3);
  await shot('s01-skipped-swooping');
  await page.evaluate(() => { const g = window.__game; let n = 0; while (g.state !== 'ready' && n++ < 600) g.advance(1 / 60, { render: false }); g.render(); });
  check('…and is ready soon after', (await page.evaluate(() => window.__game.state)) === 'ready');
  await shot('s02-skipped-ready');
  // …and from the far side of the big circle, hundreds of meters off: it cuts
  // to the head, then swoops, never rushing through the creature
  await page.goto(url + '?freeze&screen=pick');
  await page.waitForFunction(() => window.__game, null, { timeout: 30000 });
  await adv(0.3);
  await page.evaluate(() => window.__game.setOffIn('car'));
  await toIntroT((await times()).fly0 + 4);
  await page.evaluate(() => document.getElementById('picked').style.setProperty('display', 'none'));
  const start = () => page.evaluate(() => { const g = window.__game; return g.camera.position.distanceTo(g.rider.pos); });
  const far = await start();
  await page.evaluate(() => window.__game.tap());
  await adv(1 / 60);
  const near = [await start()];
  await shot('s03-far-skip-cut');
  await adv(0.2); near.push(await start());
  await shot('s04-far-skip-swooping');
  await adv(0.3); near.push(await start());
  check('a skip from far out cuts to the head, then swoops', far > 200 && near.every((d) => d < 40), `from ${far.toFixed(0)} m to ${near.map((d) => d.toFixed(0)).join(', ')} m`);
  const lens = await page.evaluate(() => { const g = window.__game; return [g.camera.near, g.stego.wagging]; });
  check('…with the ride\'s lens back, and the tail still', lens[0] === 0.08 && lens[1] === false, JSON.stringify(lens));
}

if (only === 'all' || only === 'finish') {
  await page.goto(url + '?freeze&v=car');
  await page.waitForFunction(() => window.__game, null, { timeout: 30000 });
  await page.evaluate(() => document.getElementById('hint')?.remove());
  const drive = (cond, extra = 0) => page.evaluate(([cond, extra]) => {
    const g = window.__game; g.k = g.k || 0;
    const f = new Function('g', `return ${cond}`);
    const step = () => { if (g.k++ % 9 === 0) g.tap(); g.advance(1 / 60, { render: false }); };
    let n = 0;
    while (!f(g) && n++ < 9000) step();
    for (let i = 0; i < extra * 60; i++) step();
    g.render();
  }, [cond, extra]);
  await drive("g.state === 'finish' && g.rider.speed < 0.8");
  await adv(0.35);
  await shot('f01-pop');
  await adv(0.5);
  await shot('f02-wag');
  // the tail wags: the tip's spikes swing side to side, then come back to rest
  const wag = await page.evaluate(() => {
    const g = window.__game, segs = g.stego.segs, tip = segs[segs.length - 1].nd;
    const home = g.track.frame(segs[segs.length - 1].s, new g.THREE.Object3D()).position; // where it rests
    let most = 0, crossings = 0, prev = 0;
    for (let i = 0; i < 2 * 60; i++) {
      g.advance(1 / 60, { render: false });
      const d = tip.position.distanceTo(home), side = Math.sign(tip.position.clone().sub(home).dot(new g.THREE.Vector3(Math.cos(tip.rotation.y), 0, -Math.sin(tip.rotation.y))));
      most = Math.max(most, d);
      if (side && prev && side !== prev) crossings++;
      if (side) prev = side;
    }
    return { most, crossings };
  });
  check('the tail tip wags side to side', wag.most > 1 && wag.crossings >= 4, `swings up to ${wag.most.toFixed(2)} m, crossed the middle ${wag.crossings}× in 2 s`);
  await adv(0.02); // (draws the current moment)
  await page.waitForTimeout(600); // real time: the buttons pop in on a page animation
  await shot('f03-buttons');
  await adv(1.2);
  check('the four buttons appear on the game clock', await page.evaluate(() => document.getElementById('menu').classList.contains('show')));
  await adv(2.5);
  await shot('f04-settled');
  const rest = await page.evaluate(() => { const g = window.__game, segs = g.stego.segs; g.advance(1.5, { render: false });
    const tip = segs[segs.length - 1]; const p = new g.THREE.Object3D(); g.track.frame(tip.s, p); return tip.nd.position.distanceTo(p.position); });
  check('…and then comes back to rest exactly', rest < 1e-6, `${rest.toFixed(6)} m from home`);
  // ride again: back in front of the creature, head up, intro playing
  await page.click('#again');
  await adv(0.2);
  await page.waitForTimeout(700); // real time: the buttons shrink away on a page animation
  const ra = await page.evaluate(() => { const g = window.__game; return [g.state, g.stego.hinge.rotation.x > 0.1, g.rider.s, g.stego.waving]; });
  check('ride again plays the intro, head up again, at the start line', ra[0] === 'intro' && ra[1] && ra[2] === 0, JSON.stringify(ra));
  await shot('f05-ride-again');
}
console.log(errs.length ? errs.join('\n') : 'no errors');
console.log(failures ? `\n${failures} FAILED` : '\nall passed');
await browser.close();
process.exit(failures ? 1 : 0);
