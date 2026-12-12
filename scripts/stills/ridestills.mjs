// stills at chosen moments of a ride (the climb, the crest, the drop, the
// tightest loop, the tip, the finish), car or train:
//   node scripts/stills/ridestills.mjs <out-dir> [car|train]
const { chromium } = await import(new URL('file:///home/gam32bit/projects/vroom/node_modules/playwright-core/index.mjs'));
const out = process.argv[2], v = process.argv[3] || 'car';
const browser = await chromium.launch({ executablePath: '/home/gam32bit/.cache/ms-playwright/chromium_headless_shell-1234/chrome-headless-shell-linux64/chrome-headless-shell', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 412, height: 860 }, deviceScaleFactor: 1.5 });
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
await page.goto(`http://localhost:5199/?freeze&v=${v}`);
await page.waitForFunction(() => window.__game);
await page.evaluate(() => document.getElementById('hint')?.remove());
const at = async (name, expr, extra = 0) => {
  const info = await page.evaluate(([expr, extra]) => {
    const g = window.__game, m = g.track.marks; g.k = g.k || 0;
    const target = new Function('m', `return ${expr}`)(m);
    const step = () => { if (g.k++ % 9 === 0) g.tap(); g.advance(1 / 60, { render: false }); };
    let n = 0; while (g.rider.s < target && n++ < 9000) step();
    for (let i = 0; i < extra * 60; i++) step();
    g.render();
    return `s=${g.rider.s.toFixed(0)} height ${g.track.elevation(g.rider.s).toFixed(1)} v=${g.rider.speed.toFixed(0)} boost ${g.rider.boostK.toFixed(2)} state ${g.state}`;
  }, [expr, extra]);
  await page.screenshot({ path: `${out}/r-${v}-${name}.png` });
  console.log(name, info);
};
await at('1-climb', 'm.climb + 50');
await at('2-near-top', 'm.hips - 20');
await at('3-crest', 'm.hips + 8');
await at('4-drop', 'm.coilTop + 5');
await at('5-tight-loop', 'm.coilTop + 45');
await at('6-mid-coil', '(m.coilTop + m.coilBottom) / 2');
await at('7-bottom', 'm.coilBottom - 10');
await at('8-tip', 'm.bodyEnd - 8');
await at('9-finish', 'm.finish + 2', 3.5);
console.log(errs.length ? errs : 'no errors');
await browser.close();
