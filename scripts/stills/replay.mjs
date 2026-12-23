// Rides in a row through the real page's buttons: checks ride again, pick
// again (to the train) and restart reset everything, and takes the finish and
// first-wall stills. Ride again and picking play the creature's intro; the
// toddler-style tapping in drive() skips it, which checks the skip as well.
//
// Run with the game served on port 5199, server and script in ONE shell
// command (in Claude's sandbox each command gets its own network):
//   npx vite --port 5199 --strictPort & sleep 3; \
//   HOME=$TMPDIR XDG_CONFIG_HOME=$TMPDIR node scripts/stills/replay.mjs <out-dir>; kill %1
// Use `npx vite preview` instead of `npx vite` to test the built game (dist/).
// The browser is Playwright's chrome-headless-shell (full Chromium won't start
// in the sandbox); it draws with SwiftShader, so it says nothing about phone fps.
// playwright-core is not a stego dependency: borrow vroom's copy (read only)
const { chromium } = await import('playwright-core').catch(() =>
  import(new URL('../../../vroom/node_modules/playwright-core/index.mjs', import.meta.url)));
const out = process.argv[2];
const browser = await chromium.launch({
  executablePath: '/home/gam32bit/.cache/ms-playwright/chromium_headless_shell-1234/chrome-headless-shell-linux64/chrome-headless-shell',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 412, height: 860 }, deviceScaleFactor: 1.5 });
const errs = [];
page.on('pageerror', (e) => errs.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await page.goto('http://localhost:5199/?freeze&v=car'); // starts in the car, skipping the pick screen
await page.waitForFunction(() => window.__game);
await page.evaluate(() => document.getElementById('hint')?.remove());
const P = await page.evaluate(() => { // where things are on the course (so this follows config.js)
  const g = window.__game, it = g.brain.items, m = g.track.marks;
  const of = (k) => it.filter((i) => i.kind === k).map((i) => i.s);
  return { gate: of('gate'), wall: of('wall'), pad: of('pad'), bodyEnd: m.bodyEnd, mid: (m.mouth + m.bodyEnd) / 2 };
});

// drive until a condition, tapping like a toddler; collect brain events
const drive = (until, extraSec = 0) => page.evaluate(([until, extraSec]) => {
  const g = window.__game;
  g.k = g.k || 0;
  g.log = g.log || [];
  const step = () => { if (g.k++ % 9 === 0) g.tap(); g.advance(1 / 60, { render: false }); };
  const cond = new Function('g', `return ${until}`);
  let n = 0;
  while (!cond(g) && n++ < 9000) step();
  for (let i = 0; i < extraSec * 60; i++) step();
  g.render();
  const wallsStanding = [...g.course.walls.values()].filter((w) => !w.burst).length;
  return { s: +g.rider.s.toFixed(1), speed: +g.rider.speed.toFixed(1), state: g.state, meter: g.brain.meter,
    boosts: g.boostCount ?? null, wallsStanding, steps: n };
}, [until, extraSec]);

// the pick screen's spots: ring shown, where (vs home), doors, the vehicle's height
const pickState = () => page.evaluate(() => {
  const g = window.__game;
  return Object.entries(g.pick.spots).map(([n, sp]) => {
    const v = g.vehicles[n];
    const away = sp.stage.position.distanceTo(sp.pos);
    return `${n}: ring ${sp.stage.visible ? (away < 0.01 ? 'home' : `moved ${away.toFixed(1)}m`) : 'hidden'}` +
      ` fade ${sp.fadeK.toFixed(2)} doors ${sp.flaps[1].position.x.toFixed(2)} hole ${sp.hole.visible}` +
      ` | ${n} ${v.group.visible ? 'shown' : 'hidden'} y ${v.group.position.y.toFixed(2)}`;
  }).join('; ');
});
const banner = () => page.evaluate(() => {
  const el = document.getElementById('picked');
  return `"${el.textContent.trim().replace(/\s+/g, ' ')}" class="${el.className}"`;
});
const pipState = () => page.evaluate(() => [...document.querySelectorAll('#pips i')].map((el) => getComputedStyle(el).backgroundColor));

// count events by wrapping course.trigger
await page.evaluate(() => {
  const g = window.__game; const orig = g.course.trigger.bind(g.course);
  g.counts = { gate: 0, wall: 0, reveal: 0, boost: 0 };
  g.course.trigger = (ev, ...rest) => { g.counts[ev.type]++; return orig(ev, ...rest); };
});
const counts = () => page.evaluate(() => { const c = { ...window.__game.counts }; Object.keys(window.__game.counts).forEach((k) => (window.__game.counts[k] = 0)); return c; });

console.log('ride 1 at first wall:', JSON.stringify(await drive(`g.rider.s >= ${P.wall[0] - 10}`)));
await page.screenshot({ path: `${out}/04-wall-ahead.png` });
console.log('ride 1:', JSON.stringify(await drive("g.state === 'finish' && g.rider.speed < 0.8", 0.5)));
console.log('  events', JSON.stringify(await counts()));
await page.evaluate(() => window.__game.advance(3.5)); // the buttons pop in on the game's own clock
await page.waitForTimeout(800); // real time: the pip drain is a page animation
await page.screenshot({ path: `${out}/09-finish.png` });
console.log('  buttons shown:', await page.evaluate(() => document.getElementById('menu').classList.contains('show')));
console.log('  pip colors after finish:', JSON.stringify(await pipState()));

await page.click('#again');
await page.waitForTimeout(700);
// ride again plays the intro; drive() below taps through it (a tap skips it)
console.log('after #again: state', await page.evaluate(() => window.__game.state), 'pips', JSON.stringify(await pipState()),
  'buttons hidden', await page.evaluate(() => !document.getElementById('menu').classList.contains('show')));
console.log('ride 2 at first wall:', JSON.stringify(await drive(`g.rider.s >= ${P.wall[0] - 10}`)));
await page.screenshot({ path: `${out}/12-ride2-wall.png` });
console.log('ride 2:', JSON.stringify(await drive("g.state === 'finish' && g.rider.speed < 0.8")));
console.log('  events', JSON.stringify(await counts()));

// pick again → the train
await page.evaluate(() => window.__game.advance(4)); // the end buttons pop in on the game's clock
await page.click('#pickagain');
await page.waitForTimeout(300);
await page.evaluate(() => window.__game.advance(1.2)); // ?freeze: nothing redraws until the game is stepped
console.log('after #pickagain: state', await page.evaluate(() => window.__game.state),
  'walls standing', await page.evaluate(() => [...window.__game.course.walls.values()].filter((w) => !w.burst).length),
  'buttons hidden', await page.evaluate(() => !document.getElementById('menu').classList.contains('show')));
await page.screenshot({ path: `${out}/13-pick-again.png` });
console.log('  pick screen reset:', await pickState());
await page.evaluate(() => window.__game.choose('train'));
await page.evaluate(() => window.__game.advance(0.4));
console.log('  banner:', await banner());
await page.evaluate(() => window.__game.advance(1.6)); // into the trap door
console.log('  mid-drop:', await pickState());
await page.screenshot({ path: `${out}/14-trap-door.png` });
await page.evaluate(() => window.__game.advance(1.0));
console.log('after picking the train:', await page.evaluate(() => `state ${window.__game.state}, ${window.__game.vehicle}, lane room ±${window.__game.maxLane.toFixed(2)}, car visible ${window.__game.vehicles.car.group.visible}`));
console.log('  at the start line:', await pickState(), '| banner', await banner());
await page.screenshot({ path: `${out}/15-ring-at-start.png` });
await page.evaluate(() => { window.__game.advance(1); window.__game.chooseLevel('stego'); });
console.log('ride 3 (train) a few taps in:', JSON.stringify(await drive('g.rider.s >= 12')), '| rings', await pickState());
console.log('ride 3 (train):', JSON.stringify(await drive("g.state === 'finish' && g.rider.speed < 0.8")));
console.log('  events', JSON.stringify(await counts()));

await page.evaluate(() => window.__game.advance(4)); // the end buttons pop in on the game's clock
await page.click('#again');
console.log('ride 4 (train) mid:', JSON.stringify(await drive(`g.rider.s >= ${P.mid}`)));
await page.click('#restart');
await page.waitForTimeout(800);
console.log('after #restart mid-ride: state', await page.evaluate(() => window.__game.state), 's', await page.evaluate(() => window.__game.rider.s),
  'boostK', await page.evaluate(() => window.__game.rider.boostK), 'pips', JSON.stringify(await pipState()));
console.log('ride 5 (train):', JSON.stringify(await drive("g.state === 'finish' && g.rider.speed < 0.8")), 'vehicle', await page.evaluate(() => window.__game.vehicle));
console.log('  events', JSON.stringify(await counts()));
await page.evaluate(() => window.__game.advance(4));
// pick again, and this time the car: the train must drop, and everything reset
await page.click('#pickagain');
await page.waitForTimeout(300);
await page.evaluate(() => window.__game.advance(1.2));
console.log('after 2nd #pickagain:', await pickState(), '| banner', await banner());
await page.evaluate(() => window.__game.choose('car'));
await page.evaluate(() => window.__game.advance(4.0));
console.log('after picking the car:', await page.evaluate(() => `state ${window.__game.state}, ${window.__game.vehicle}`), await pickState());
await page.evaluate(() => window.__game.chooseLevel('stego'));
console.log('ride 6 (car):', JSON.stringify(await drive("g.state === 'finish' && g.rider.speed < 0.8")), 'vehicle', await page.evaluate(() => window.__game.vehicle));
console.log('  events', JSON.stringify(await counts()));
console.log('errors:', errs.length ? errs : 'none');
await browser.close();
