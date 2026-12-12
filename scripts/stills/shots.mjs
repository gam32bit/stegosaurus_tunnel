// Headless phone-size stills of the stego game at key moments (for review pages).
//
// Run with the game served on port 5199, server and script in ONE shell
// command (in Claude's sandbox each command gets its own network):
//   npx vite --port 5199 --strictPort & sleep 3; \
//   HOME=$TMPDIR XDG_CONFIG_HOME=$TMPDIR node scripts/stills/shots.mjs <out-dir>; kill %1
// Use `npx vite preview` instead of `npx vite` to test the built game (dist/).
// The browser is Playwright's chrome-headless-shell (full Chromium won't start
// in the sandbox); it draws with SwiftShader, so it says nothing about phone fps.
// playwright-core is not a stego dependency: borrow vroom's copy (read only)
const { chromium } = await import('playwright-core').catch(() =>
  import(new URL('../../../vroom/node_modules/playwright-core/index.mjs', import.meta.url)));
const out = process.argv[2];
const url = process.argv[3] || 'http://localhost:5199/';
const browser = await chromium.launch({
  executablePath: '/home/gam32bit/.cache/ms-playwright/chromium_headless_shell-1234/chrome-headless-shell-linux64/chrome-headless-shell',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
});
const page = await browser.newPage({ viewport: { width: 412, height: 860 }, deviceScaleFactor: 1.5 });
page.on('console', (m) => { if (m.type() !== 'log' || /error|warn/i.test(m.text())) console.log('console:', m.type(), m.text()); });
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
await page.goto(url + '?freeze&v=car'); // ?v=car skips the pick screen
await page.waitForFunction(() => window.__game, null, { timeout: 30000 });
const P = await page.evaluate(() => { // where things are on the course (so stills follow config.js)
  const g = window.__game, it = g.brain.items, m = g.track.marks;
  const of = (k) => it.filter((i) => i.kind === k).map((i) => i.s);
  return { gate: of('gate'), wall: of('wall'), pad: of('pad'), bodyEnd: m.bodyEnd, mid: (m.mouth + m.bodyEnd) / 2 };
});

const go = (target, extra = 0) => page.evaluate(([target, extra]) => {
  const g = window.__game;
  g.k = g.k || 0;
  let n = 0;
  const step = () => { if (g.k++ % 9 === 0) g.tap(); g.advance(1 / 60, { render: false }); };
  while (g.rider.s < target && n++ < 8000) step();
  for (let i = 0; i < extra * 60; i++) step();
  g.render();
  const r = g.rider;
  return `s=${r.s.toFixed(1)} v=${r.speed.toFixed(1)} boost=${r.boostK.toFixed(2)} lane=${r.lane.toFixed(2)} state=${g.state} pips=${g.brain.meter}`;
}, [target, extra]);
const shot = async (name, info) => { await page.screenshot({ path: `${out}/${name}.png` }); console.log(name, info); };

await page.evaluate(() => window.__game.advance(0.05));
await shot('01-start', await go(0));
await page.evaluate(() => document.getElementById('hint')?.remove());
await shot('02-gate-ahead', await go(P.gate[0] - 10));
await shot('03-gate-passed', await go(P.gate[0] + 0.5, 0.12));
await shot('05-wall-smash', await go(P.wall[0], 0.25));
await shot('06-pad-ahead', await go(P.pad[0] - 14));
await shot('07-boost', await go(P.pad[0] + 10, 0.6));
await shot('08-tail-exit', await go(P.bodyEnd + 18));
// the finish still comes from replay.mjs, which waits in real time for the button
// overview from up high
await page.evaluate((P) => {
  const g = window.__game;
  const mid = g.track.toWorld(P.mid, 0, 0);
  g.camera.position.set(mid.x + 240, 270, mid.z - 64);
  g.camera.fov = 50; g.camera.updateProjectionMatrix();
  g.camera.far = 2000; g.camera.updateProjectionMatrix();
  g.scene.fog.far = 2000;
  g.camera.lookAt(mid);
  g.render();
}, P);
await shot('10-overview', '');
// head close-up from outside
await page.evaluate(() => {
  const g = window.__game;
  const p = g.track.toWorld(-2, 7, 3.2);
  const at = g.track.toWorld(12, 0, 2.6);
  g.camera.position.copy(p); g.camera.fov = 55; g.camera.updateProjectionMatrix();
  g.camera.lookAt(at); g.render();
});
await shot('11-head', '');
await browser.close();
