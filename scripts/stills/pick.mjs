// Phase 2 stills: the pick screen, the show-off, the intro (see
// intro.mjs for its own stills), and a whole ride in the train. Same setup as shots.mjs:
//   npx vite --port 5199 --strictPort & sleep 3; \
//   HOME=$TMPDIR XDG_CONFIG_HOME=$TMPDIR node scripts/stills/pick.mjs <out-dir>; kill %1
const { chromium } = await import('playwright-core').catch(() =>
  import(new URL('../../../vroom/node_modules/playwright-core/index.mjs', import.meta.url)));
const out = process.argv[2];
const url = process.argv[3] || 'http://localhost:5199/';
const browser = await chromium.launch({
  executablePath: '/home/gam32bit/.cache/ms-playwright/chromium_headless_shell-1234/chrome-headless-shell-linux64/chrome-headless-shell',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
});
const page = await browser.newPage({ viewport: { width: 412, height: 860 }, deviceScaleFactor: 1.5 });
const errs = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(`${m.type()}: ${m.text()}`); });
page.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message));
await page.goto(url + '?freeze&screen=pick');
await page.waitForFunction(() => window.__game, null, { timeout: 30000 });
const adv = (sec) => page.evaluate((sec) => window.__game.advance(sec), sec);
const info = () => page.evaluate(() => { const g = window.__game, r = g.rider;
  return `state=${g.state} vehicle=${g.vehicle} s=${r.s.toFixed(1)} v=${r.speed.toFixed(1)} boost=${r.boostK.toFixed(2)} lane=${r.lane.toFixed(2)} maxLane=${g.maxLane.toFixed(2)}`; });
const shot = async (name) => { await page.screenshot({ path: `${out}/${name}.png` }); console.log(name, await info()); };

await adv(0.6);
await shot('p01-pick');
await adv(1.3);
await shot('p02-pick-later');
// tap the red train
await page.mouse.click(320, 640);
await adv(0.35);
await shot('p03-train-picked');
await adv(1.0);
await shot('p04-showoff-end');
await adv(0.5);
await shot('p05-trap-doors');
await page.evaluate(() => { const g = window.__game; let n = 0; while (g.state !== 'level' && n++ < 600) g.advance(1 / 60, { render: false }); g.advance(0.7, { render: false }); g.chooseLevel('stego'); while (g.state !== 'ready' && n++ < 4000) g.advance(1 / 60, { render: false }); g.render(); });
await shot('p06-ready');

const go = (target, extra = 0) => page.evaluate(([target, extra]) => {
  const g = window.__game;
  g.k = g.k || 0;
  let n = 0;
  const step = () => { if (g.k++ % 9 === 0) g.tap(); g.advance(1 / 60, { render: false }); };
  while (g.rider.s < target && n++ < 8000) step();
  for (let i = 0; i < extra * 60; i++) step();
  g.render();
}, [target, extra]);
const P = await page.evaluate(() => { // where things are on the course (so stills follow config.js)
  const g = window.__game, it = g.brain.items, m = g.track.marks;
  const of = (k) => it.filter((i) => i.kind === k).map((i) => i.s);
  return { gate: of('gate'), wall: of('wall'), pad: of('pad'), bodyEnd: m.bodyEnd, mid: (m.mouth + m.bodyEnd) / 2 };
});
await go(8);
await shot('t01-train-start');
await go(P.gate[0] - 10);
await shot('t02-gate-ahead');
await go(P.wall[0], 0.25);
await shot('t03-wall-smash');
await go(P.pad[0] - 14);
await shot('t04-pad-ahead');
await go(P.pad[0] + 10, 0.6);
await shot('t05-boost');
await go(P.mid);
await shot('t06-mid');
await go(P.bodyEnd + 18);
await shot('t07-tail-exit');
console.log(errs.length ? errs.join('\n') : 'no errors');
await browser.close();
