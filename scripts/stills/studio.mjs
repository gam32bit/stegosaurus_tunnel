// Stills of every vehicle and character from the studio page (four views
// each), for comparing with the photos. Same setup as shots.mjs:
//   npx vite --port 5199 --strictPort & sleep 3; \
//   HOME=$TMPDIR XDG_CONFIG_HOME=$TMPDIR node scripts/stills/studio.mjs <out-dir> [extra query] [car,guy,…]; kill %1
const { chromium } = await import('playwright-core').catch(() =>
  import(new URL('../../../vroom/node_modules/playwright-core/index.mjs', import.meta.url)));
const out = process.argv[2];
const extra = process.argv[3] || '';
const browser = await chromium.launch({
  executablePath: '/home/gam32bit/.cache/ms-playwright/chromium_headless_shell-1234/chrome-headless-shell-linux64/chrome-headless-shell',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const errs = [];
const only = process.argv[4]?.split(',');
const who = ['guy', 'baby', 'boy', 'dog'], toys = ['pig', 'cow', 'horse', 'hen', 'farmer'];
const subjects = [['car'], ['train'], ['yellow'], ['blue']].map(([v], i) => [v, `v=${v}&who=${who[i % 4]}`])
  .concat(who.map((w) => [w, `v=none&who=${w}&ty=0.36&dist=1.9`]), toys.map((k) => [k, `toy=${k}`])).filter(([n]) => !only || only.includes(n));
const jobs = subjects.flatMap(([name, query]) => ['three', 'side', 'back', 'front'].map((view) => [name, view, query]));
await Promise.all([0, 1, 2, 3].map(async () => { // four pages side by side
  const page = await browser.newPage({ viewport: { width: 640, height: 560 }, deviceScaleFactor: 1 });
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(`${m.type()}: ${m.text()}`); });
  page.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message));
  for (let j = jobs.shift(); j; j = jobs.shift()) {
    const [name, view, query] = j;
    await page.goto(`http://localhost:5199/studio.html?still&view=${view}&${query}${extra}`);
    await page.waitForFunction(() => window.__ready, null, { timeout: 30000 });
    await page.screenshot({ path: `${out}/studio-${name}-${view}.png` });
  }
}));
console.log(errs.length ? errs.join('\n') : 'no errors');
await browser.close();
