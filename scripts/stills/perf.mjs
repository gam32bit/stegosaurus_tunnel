// How heavy the game is to draw: draw calls and shader programs on the pick
// screen and in each vehicle's ride (cruising and boosting), plus how long the
// game's own logic takes per frame. Shader programs must NOT grow when
// switching vehicles (that would mean a stutter on the phone while it
// recompiles). Run it like the other stills scripts:
//   npx vite --port 5199 --strictPort & sleep 3; \
//   HOME=$TMPDIR XDG_CONFIG_HOME=$TMPDIR node scripts/stills/perf.mjs; kill %1
// It can't measure the phone's real frame rate: read ?debug on the phone for that.
const { chromium } = await import('playwright-core').catch(() =>
  import(new URL('../../../vroom/node_modules/playwright-core/index.mjs', import.meta.url)));
const browser = await chromium.launch({ executablePath: '/home/gam32bit/.cache/ms-playwright/chromium_headless_shell-1234/chrome-headless-shell-linux64/chrome-headless-shell', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 412, height: 860 } });
await page.goto('http://localhost:5199/?freeze');
await page.waitForFunction(() => window.__game);
const before = await page.evaluate(() => window.__game.renderer.info.programs.length);
const info = (label) => page.evaluate((label) => { const g = window.__game; g.render(); const i = g.renderer.info; return `${label}: ${i.render.calls} draws, ${i.programs.length} shader programs so far`; }, label);
await page.evaluate(() => window.__game.advance(0.5));
console.log(await info('title'));
await page.evaluate(() => { window.__game.toWho(); window.__game.advance(0.5); });
console.log(await info('driver screen'));
await page.evaluate(() => { window.__game.toPick(); window.__game.advance(1.5); });
console.log(await info('pick screen'));
console.log('tiles in the creature:', await page.evaluate(() => { const g = window.__game; return g.stego.sets.reduce((n, s) => n + s.tiles.length, 0); }));
const cpu = (label) => page.evaluate((label) => { const g = window.__game; const t0 = performance.now(); g.advance(2, { render: false }); return `${label}: game logic ${((performance.now() - t0) / 120).toFixed(2)} ms per frame`; }, label);
for (const v of ['train', 'car', 'yellow', 'blue']) {
  // the intro's wide view, with the whole creature and its plates on screen,
  // and the swoop's end; then taps skip on through it into the ride
  await page.evaluate((v) => { const g = window.__game; g.setOffIn(v); while (g.intro.t < g.intro.plan.T.roar0 + 0.6) g.advance(1 / 60, { render: false }); }, v);
  console.log(await info(`${v} intro, roaring (whole creature in view)`));
  await page.evaluate(() => { const g = window.__game; let k = 0; while (g.rider.s < 60) { if (k++ % 9 === 0) g.tap(); g.advance(1 / 60, { render: false }); } });
  console.log(await info(`${v} ride at s=60`));
  await page.evaluate(() => { const g = window.__game; let k = 0; const pad = g.brain.items.find((i) => i.kind === 'pad').s; while (g.rider.s < pad + 10) { if (k++ % 9 === 0) g.tap(); g.advance(1 / 60, { render: false }); } });
  console.log(await info(`${v} ride in a boost`));
  console.log(await cpu(`${v} in a boost`));
  await page.evaluate(() => window.__game.toPick());
  await page.evaluate(() => window.__game.advance(0.3));
  console.log(await info('back on the pick screen'));
}
const programs = await page.evaluate(() => window.__game.renderer.info.programs.length);
console.log(programs === before ? `\nPASS  the shader programs never grew after loading (${before})` : `\nFAIL  shader programs grew from ${before} to ${programs}`);
await browser.close();
process.exit(programs === before ? 0 : 1);
