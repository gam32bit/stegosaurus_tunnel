// Do recorded clips load and take turns? Serves a folder of clips as the
// game's sounds/ (clips.json + mp3s, as `npm run sounds` makes them) and checks:
//   - clips.json is read on the first tap and every clip loads;
//   - the intro's roar plays the recorded roar, and skipping the intro cuts it off;
//   - at the finish the happy roar plays, then "you did it!" waits its turn
//     right after it (never dropped, never on top of it).
// With no folder given it uses the game's own public/sounds/.
//   npx vite --port 5199 --strictPort & sleep 3; \
//   HOME=$TMPDIR XDG_CONFIG_HOME=$TMPDIR node scripts/stills/voices.mjs [clips-dir]; kill %1
// (It counts and times the sounds the game starts; it can't hear them.)
import fs from 'node:fs';
import path from 'node:path';
const { chromium } = await import('playwright-core').catch(() =>
  import(new URL('../../../vroom/node_modules/playwright-core/index.mjs', import.meta.url)));
const dir = process.argv[2];
const browser = await chromium.launch({
  executablePath: '/home/gam32bit/.cache/ms-playwright/chromium_headless_shell-1234/chrome-headless-shell-linux64/chrome-headless-shell',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
});
let failures = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`); if (!ok) failures++; };
const page = await browser.newPage({ viewport: { width: 412, height: 860 } });
const errs = [];
page.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message));
if (dir) {
  await page.route('**/sounds/**', (route) => {
    const f = path.join(dir, decodeURIComponent(new URL(route.request().url()).pathname.split('/sounds/')[1]));
    if (!fs.existsSync(f)) return route.fulfill({ status: 404, body: '' });
    route.fulfill({ path: f, contentType: f.endsWith('.json') ? 'application/json' : 'audio/mpeg' });
  });
}
// log every recorded clip the game starts: its length and when it's due
await page.addInitScript(() => {
  window.__starts = [];
  const orig = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (when = 0, ...rest) {
    if (this.buffer && !this.loop) window.__starts.push({ dur: this.buffer.duration, when: Math.max(when, this.context.currentTime), at: this.context.currentTime });
    return orig.call(this, when, ...rest);
  };
});
await page.goto('http://localhost:5199/?freeze&v=car');
await page.waitForFunction(() => window.__game, null, { timeout: 30000 });
await page.evaluate(() => window.__game.sfx.unlock());
const list = JSON.parse(fs.readFileSync(path.join(dir ?? 'public/sounds', 'clips.json'), 'utf8'));
const names = Object.values(list).flat();
await page.waitForFunction((names) => names.every((n) => window.__game.sfx.clips.has(n)), names, { timeout: 15000 }).catch(() => {});
const loaded = await page.evaluate(() => [...window.__game.sfx.clips.keys()]);
check('every clip in clips.json loads', names.every((n) => loaded.includes(n)), `${loaded.length} of ${names.length}`);
const durOf = await page.evaluate(() => Object.fromEntries([...window.__game.sfx.clips].map(([k, b]) => [k, b.duration])));
const isGroup = (s, g) => list[g].some((n) => Math.abs(durOf[n] - s.dur) < 1e-6);

// 1. the intro's roar, then a skip
if (list.roar.length) {
  await page.evaluate(() => { window.__starts.length = 0; window.__game.rideAgain(); });
  await page.evaluate(() => { const g = window.__game; while (g.intro && g.intro.t < g.intro.plan.T.roar0 + 0.3) g.advance(1 / 60, { render: false }); });
  const roars = (await page.evaluate(() => window.__starts)).filter((s) => isGroup(s, 'roar'));
  check('the intro roars with the recorded roar', roars.length === 1, `${roars.length} roar clip(s) started`);
  await page.evaluate(() => { window.__game.tap(); window.__game.advance(1 / 60); });
  await page.waitForTimeout(400);
  const cut = await page.evaluate(() => { const s = window.__game.sfx; return { gain: s.lastClip?.g.gain.value, free: s.busyUntil <= s.ctx.currentTime, state: window.__game.state }; });
  check('skipping the intro cuts the roar off and frees the voice', cut.gain < 0.02 && cut.free && cut.state !== 'intro', JSON.stringify(cut));
} else console.log('n/a   no roar clips to check');

// 2. the finish: the happy roar, then "you did it!" right after it
if (list.roar.length && list.finish.length) {
  await page.evaluate(() => { const g = window.__game; g.startOver(); window.__starts.length = 0;
    let k = 0, n = 0; while (g.state !== 'finish' && n++ < 9000) { if (k++ % 9 === 0) g.tap(); g.advance(1 / 60, { render: false }); }
    window.__starts.length = 0; // (only what happens from crossing the line on)
    for (let i = 0; i < 4 * 60; i++) g.advance(1 / 60, { render: false }); });
  const st = await page.evaluate(() => window.__starts);
  const roar = st.find((s) => isGroup(s, 'roar')), fin = st.find((s) => isGroup(s, 'finish'));
  check('at the finish the happy roar plays', !!roar);
  check('…and "you did it!" plays too, not dropped', !!fin);
  if (roar && fin) check('…after the roar has finished, not on top of it', fin.when >= roar.when + roar.dur + 0.1 - 1e-6,
    `roar ${roar.when.toFixed(2)}–${(roar.when + roar.dur).toFixed(2)} s, "you did it!" at ${fin.when.toFixed(2)} s`);
  // 3. "ride again" the moment the buttons appear: the next intro must still
  // roar — nothing left over from the finish ("you did it!" queued behind the
  // happy roar) may hold the voice or talk over it
  await page.evaluate(() => { const g = window.__game; let n = 0;
    while (!document.getElementById('menu').classList.contains('show') && n++ < 600) g.advance(1 / 60, { render: false });
    window.__starts.length = 0; g.rideAgain();
    while (g.intro && g.intro.t < g.intro.plan.T.roar0 + 0.1) g.advance(1 / 60, { render: false }); });
  const again = (await page.evaluate(() => window.__starts)).filter((s) => isGroup(s, 'roar'));
  check('ride again right away: the intro still roars', again.length === 1, `${again.length} roar clip(s) started`);
} else console.log('n/a   no roar + finish clips to check the finish order');
console.log(errs.length ? errs.join('\n') : 'no errors');
console.log(failures ? `\n${failures} FAILED` : '\nall passed');
await browser.close();
process.exit(failures ? 1 : 0);
