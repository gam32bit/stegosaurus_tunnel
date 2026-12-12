// The pick screen with a real touchscreen: one tap picks, the intro and the
// swoop follow, the next tap drives. It also asks: does ONE tap turn the sound on? Chrome only
// lets sound start after a real touch (and counts a touch when the finger
// lifts), so this runs WITHOUT the autoplay flag the still scripts use, with
// a touchscreen, and taps like a finger. Same setup as shots.mjs:
//   npx vite --port 5199 --strictPort & sleep 3; \
//   HOME=$TMPDIR XDG_CONFIG_HOME=$TMPDIR node scripts/stills/sound.mjs; kill %1
const { chromium } = await import('playwright-core').catch(() =>
  import(new URL('../../../vroom/node_modules/playwright-core/index.mjs', import.meta.url)));
const browser = await chromium.launch({
  executablePath: '/home/gam32bit/.cache/ms-playwright/chromium_headless_shell-1234/chrome-headless-shell-linux64/chrome-headless-shell',
  // headless Chrome lets sound play freely unless told to behave like a phone
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=user-gesture-required'],
});
let failures = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`); if (!ok) failures++; };
const audio = (page) => page.evaluate(() => window.__game.sfx.ctx?.state ?? 'none');
// Careful: Playwright's evaluate() and waitForFunction() count as a "user
// gesture" and would unlock sound by themselves. So nothing reads the page
// until AFTER the simulated finger has tapped — just wait for it to load.
// (A context that failed to start stays suspended even after later gestures,
// so reading its state afterwards is fair.)
const fresh = async (q = '') => {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 860 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  await page.addInitScript(() => { // the control: a sound context the page tries to start on its own
    const c = new AudioContext();
    c.resume();
    setTimeout(() => { window.__ctl = c.state; }, 400);
  });
  await page.goto('http://localhost:5199/' + q);
  await page.waitForTimeout(2000);
  return page;
};

// 0. control first: does this browser really block sound without a tap?
// chrome-headless-shell (Dec 2026) does NOT, even with the flag — then the
// sound checks below can't tell anything, and only the phone can.
let enforced;
{
  const page = await fresh('?v=car');
  const st = await page.evaluate(() => window.__ctl);
  enforced = st === 'suspended';
  console.log(enforced ? 'this browser blocks sound until a tap, like a phone: the sound checks count'
    : `NOTE  this browser plays sound without any tap (control: ${st}), so the sound checks below can't\n      prove what a phone does. They are reported as "n/a"; check sound on the phone itself.`);
  await page.context().close();
}
const soundCheck = (name, ok, detail) => (enforced ? check(name, ok, detail) : console.log(`n/a   ${name}  (${detail})`));

// 1. the pick screen: one tap on the train's half
{
  const page = await fresh();
  await page.touchscreen.tap(320, 520);
  await page.waitForTimeout(250);
  const st = await audio(page);
  soundCheck('one tap on the train starts the sound', st === 'running', `audio ${st}`);
  check('…and picks the train', (await page.evaluate(() => window.__game.pick.chosen)) === 'train');
  // show-off + intro + swoop (~10.6 s of game time; this software-drawn browser
  // runs the game slower than real time, so wait for it rather than a fixed time)
  const t0 = Date.now();
  await page.waitForFunction(() => window.__game.state === 'ready', null, { timeout: 45000, polling: 100 }).catch(() => {});
  check('…then the ride is ready behind it', (await page.evaluate(() => [window.__game.state, window.__game.vehicle].join())) === 'ready,train',
    `after ${((Date.now() - t0) / 1000).toFixed(1)} s real time`);
  // the next tap drives
  await page.touchscreen.tap(206, 600);
  await page.waitForTimeout(200);
  const r = await page.evaluate(() => [window.__game.state, window.__game.rider.speed]);
  check('a tap after the swoop drives off', r[0] === 'ride' && r[1] > 0, `state ${r[0]}, speed ${r[1].toFixed(1)}`);
  await page.context().close();
}
// 2. the car's half
{
  const page = await fresh();
  await page.touchscreen.tap(90, 400);
  await page.waitForTimeout(250);
  const st = await audio(page);
  soundCheck('one tap on the car starts the sound', st === 'running', `audio ${st}`);
  check('one tap on the car picks the car', (await page.evaluate(() => window.__game.pick.chosen)) === 'car');
  await page.context().close();
}
// 3. skipping the pick screen (?v=car): the very first driving tap
{
  const page = await fresh('?v=car');
  await page.touchscreen.tap(206, 600);
  await page.waitForTimeout(250);
  const st = await audio(page);
  soundCheck('with ?v=car, the first driving tap starts the sound', st === 'running', `audio ${st}`);
  await page.context().close();
}
// 5. and does a mere finger-DOWN start it? (Chrome says no; only the lift.)
{
  const ctx = await browser.newContext({ viewport: { width: 412, height: 860 }, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  await page.goto('http://localhost:5199/?v=car');
  await page.waitForTimeout(2000);
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 206, y: 600 }] });
  await page.waitForTimeout(300);
  const down = await page.evaluate(() => window.__game.sfx.ctx?.state ?? 'none');
  if (enforced) console.log(`      (finger down only: audio ${down}${down === 'suspended' ? ' — as expected, why the game also unlocks on the lift' : ''})`);
  await ctx.close();
}
// 6. the engines don't pile up sounds. Every sound the game makes is counted
// as it's created; a whole ride with gentle taps and a whole ride hammering
// every frame must make about the same number (taps rev ONE engine), and the
// train's chugging must stay a steady beat, not a buzz. (This counts sounds;
// it can't hear them.)
{
  const ctx = await browser.newContext({ viewport: { width: 412, height: 860 } });
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    window.__made = { osc: 0, src: 0 };
    const P = AudioContext.prototype;
    const o = P.createOscillator, b = P.createBufferSource;
    P.createOscillator = function () { window.__made.osc++; return o.call(this); };
    P.createBufferSource = function () { window.__made.src++; return b.call(this); };
  });
  const ride = async (v, every) => {
    await page.goto(`http://localhost:5199/?freeze&v=${v}`);
    await page.waitForFunction(() => window.__game);
    return page.evaluate(([every]) => {
      const g = window.__game;
      g.sfx.unlock();
      const m0 = { ...window.__made };
      let n = 0, taps = 0;
      while (!(g.state === 'finish' && g.rider.speed < 0.8) && n < 60 * 120) {
        if (n++ % every === 0) { g.tap(); taps++; }
        g.advance(1 / 60, { render: false });
      }
      return { osc: window.__made.osc - m0.osc, src: window.__made.src - m0.src, taps, secs: n / 60 };
    }, [every]);
  };
  // the car: a frozen-clock ride is fine here — revs never make new sounds
  {
    const calm = await ride('car', 9), mash = await ride('car', 1);
    console.log(`      car: ${calm.taps} taps → ${calm.osc} tones, ${calm.src} hisses; ${mash.taps} taps → ${mash.osc} tones, ${mash.src} hisses`);
    check('car: hammering taps rev the one engine, no pile-up of sounds', mash.osc - calm.osc <= 12 && mash.src - calm.src <= 12,
      `${mash.osc - calm.osc} extra tones, ${mash.src - calm.src} extra hisses for ${mash.taps - calm.taps} extra taps`);
  }
  // the train's chugging is timed by the sound clock, so it runs in real time:
  // 6 seconds of driving, tapping gently, then hammering
  const live = async (every) => {
    await page.goto('http://localhost:5199/?v=train');
    await page.waitForFunction(() => window.__game);
    return page.evaluate((every) => new Promise((res) => {
      const g = window.__game;
      g.sfx.unlock();
      g.tap();
      const m0 = { ...window.__made }, t0 = performance.now(), s0 = g.rider.s;
      const id = setInterval(() => g.tap(), every);
      setTimeout(() => {
        clearInterval(id);
        const secs = (performance.now() - t0) / 1000;
        res({ src: window.__made.src - m0.src, secs, speed: g.rider.speed, moved: g.rider.s - s0 });
      }, 6000);
    }), every);
  };
  const calm = await live(150), mash = await live(10);
  console.log(`      train, tapping gently: ${(calm.src / calm.secs).toFixed(1)} hisses a second; hammering: ${(mash.src / mash.secs).toFixed(1)} a second (speed ${mash.speed.toFixed(0)})`);
  check('train: chugging is a steady beat while driving', calm.src / calm.secs >= 4, `${(calm.src / calm.secs).toFixed(1)} a second`);
  check('train: hammering doesn\'t turn it into a buzz (≤ 25 hisses a second)', mash.src / mash.secs <= 25, `${(mash.src / mash.secs).toFixed(1)} a second`);
  await ctx.close();
}
console.log(failures ? `\n${failures} FAILED` : '\nall passed');
await browser.close();
process.exit(failures ? 1 : 0);
