// The pick screen with a real touchscreen: one tap picks, the intro, the swoop
// and the countdown follow, the next tap drives. It also asks: does ONE tap turn the sound on? Chrome only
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
// It's slow in one go (~90 s): give it part numbers to run only those, and run
// the parts side by side, e.g. `sound.mjs 1`, `sound.mjs 2,3,5,6`, `sound.mjs 7`.
const parts = process.argv[2]?.split(',');
const part = (n) => !parts || parts.includes(String(n));
let failures = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`); if (!ok) failures++; };
const audio = (page) => page.evaluate(() => window.__game.sfx.ctx?.state ?? 'none');
// Careful: Playwright's evaluate() and waitForFunction() count as a "user
// gesture" and would unlock sound by themselves. So nothing reads the page
// until AFTER the simulated finger has tapped — just wait for it to load.
// (A context that failed to start stays suspended even after later gestures,
// so reading its state afterwards is fair.)
const fresh = async (q = '') => {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 860 }, hasTouch: true, isMobile: true });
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
if (part(1)) {
  const page = await fresh();
  await page.touchscreen.tap(320, 520);
  await page.waitForTimeout(250);
  const st = await audio(page);
  soundCheck('one tap on the train starts the sound', st === 'running', `audio ${st}`);
  check('…and picks the train', (await page.evaluate(() => window.__game.pick.chosen)) === 'train');
  // show-off + intro + swoop + countdown (~19 s of game time; this software-drawn browser
  // runs the game slower than real time, so wait for it rather than a fixed time)
  const t0 = Date.now();
  await page.waitForFunction(() => window.__game.state === 'ready', null, { timeout: 100000, polling: 100 }).catch(() => {});
  check('…then the ride is ready behind it', (await page.evaluate(() => [window.__game.state, window.__game.vehicle].join())) === 'ready,train',
    `after ${((Date.now() - t0) / 1000).toFixed(1)} s real time`);
  // the next tap drives
  await page.touchscreen.tap(206, 600);
  await page.waitForTimeout(200);
  const r = await page.evaluate(() => [window.__game.state, window.__game.rider.speed]);
  check('a tap after the green light drives off', r[0] === 'ride' && r[1] > 0, `state ${r[0]}, speed ${r[1].toFixed(1)}`);
  await page.context().close();
}
// 2. the car's half
if (part(2)) {
  const page = await fresh();
  await page.touchscreen.tap(90, 400);
  await page.waitForTimeout(250);
  const st = await audio(page);
  soundCheck('one tap on the car starts the sound', st === 'running', `audio ${st}`);
  check('one tap on the car picks the car', (await page.evaluate(() => window.__game.pick.chosen)) === 'car');
  await page.context().close();
}
// 3. skipping the pick screen (?v=car): the very first driving tap
if (part(3)) {
  const page = await fresh('?v=car');
  await page.touchscreen.tap(206, 600);
  await page.waitForTimeout(250);
  const st = await audio(page);
  soundCheck('with ?v=car, the first driving tap starts the sound', st === 'running', `audio ${st}`);
  await page.context().close();
}
// 5. and does a mere finger-DOWN start it? (Chrome says no; only the lift.)
if (part(5)) {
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
if (part(6)) {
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
  // the train's sounds are timed by the sound clock, so it runs in real time:
  // 6 seconds of driving, tapping gently, then hammering. (Its song plays in
  // place of the steady chug, so what's left is one chuff per tap.)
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
  check('train: every tap still gives a chuff over the song', calm.src / calm.secs >= 4, `${(calm.src / calm.secs).toFixed(1)} a second`);
  check('train: hammering doesn\'t turn it into a buzz (≤ 25 hisses a second)', mash.src / mash.secs <= 25, `${(mash.src / mash.secs).toFixed(1)} a second`);
  await ctx.close();
}
// 7. the red train's song and the wall's crash: which recordings play, when.
// Every recording is noted as it starts and stops.
if (part(7)) {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 860 } });
  const page = await ctx.newPage();
  const missing = [];
  page.on('response', (r) => { if (r.url().includes('/sounds/') && r.url().endsWith('.mp3') && !r.ok()) missing.push(r.url()); });
  await page.addInitScript(() => {
    window.__clips = [];
    const S = AudioBufferSourceNode.prototype, start = S.start, stop = S.stop;
    S.start = function (...a) { this.__c = { secs: +this.buffer.duration.toFixed(2), loop: this.loop, from: this.loopStart, to: this.loopEnd, stopped: false }; window.__clips.push(this.__c); return start.apply(this, a); };
    S.stop = function (...a) { if (this.__c) this.__c.stopped = true; return stop.apply(this, a); };
  });
  const songs = () => page.evaluate(() => window.__clips.filter((c) => c.loop && c.secs > 15));
  const crashes = () => page.evaluate(() => window.__clips.filter((c) => !c.loop && Math.abs(c.secs - 1.04) < 0.06).length);
  const ready = () => page.waitForFunction(() => window.__game.sfx.clips.has('train-song') && window.__game.sfx.clips.has('crash'), null, { timeout: 15000 });
  const adv = (sec) => page.evaluate((sec) => window.__game.advance(sec, { render: false }), sec);
  const drive = () => page.evaluate(() => { const g = window.__game; let n = 0; while (g.state !== 'finish' && n < 6000) { if (n++ % 9 === 0) g.tap(); g.advance(1 / 60, { render: false }); } g.advance(3, { render: false }); });
  const skipIntro = () => page.evaluate(() => { const g = window.__game; let n = 0; while (g.state !== 'ready' && n++ < 3000) { g.tap(); g.advance(1 / 60, { render: false }); } });
  await page.goto('http://localhost:5199/?freeze');
  await page.waitForFunction(() => window.__game);
  await page.evaluate(() => { window.__game.advance(0.2); window.__game.choose('train'); });
  await ready();
  check('no song yet while he can still change his mind', (await songs()).length === 0);
  await adv(1.4);
  await skipIntro(); // (tapping all the way through the intro and the countdown)
  check('still no song after the intro and the countdown, however much he taps', (await songs()).length === 0);
  await page.evaluate(() => window.__game.tap());
  const s1 = await songs();
  check('the song starts with his first tap after green, looping one exact round of the tune', s1.length === 1 && Math.abs(s1[0].to - s1[0].from - 19.017143) < 1e-6 && s1[0].to < s1[0].secs, JSON.stringify(s1));
  await page.evaluate(() => { const g = window.__game, end = g.track.marks.finish - 1; let n = 0; while (g.rider.s < end && n++ < 6000) { if (n % 9 === 0) g.tap(); g.advance(1 / 60, { render: false }); } });
  const last = await songs();
  check('it plays on, unbroken, right up to the finish line', last.length === 1 && !last[0].stopped);
  await page.evaluate(() => { const g = window.__game; let n = 0; while (g.state !== 'finish' && n++ < 600) g.advance(1 / 60, { render: false }); });
  check('…and stops the moment he crosses it', (await songs())[0].stopped && (await page.evaluate(() => window.__game.rider.speed)) > 5);
  await adv(3);
  check('each of the three walls plays the crash', (await crashes()) === 3, `${await crashes()} crashes`);
  await page.evaluate(() => window.__game.rideAgain());
  await adv(3);
  await skipIntro();
  check('ride again: quiet until the race', (await songs()).length === 1);
  await page.evaluate(() => { window.__game.tap(); window.__game.advance(2, { render: false }); });
  check('…then the song plays afresh', (await songs()).length === 2 && !(await songs())[1].stopped);
  await page.evaluate(() => window.__game.startOver());
  check('starting over mid-race stops it', (await songs())[1].stopped);
  await page.evaluate(() => window.__game.toPick());
  await page.evaluate(() => { window.__game.advance(0.2); window.__game.choose('car'); });
  await adv(1.4);
  await skipIntro();
  await drive();
  check('the car rides without it (and still crashes through its walls)', (await songs()).length === 2 && (await crashes()) === 6, `${await crashes()} crashes in all`);
  check('no sound file is missing', missing.length === 0, missing.join(', '));
  await ctx.close();
}
console.log(failures ? `\n${failures} FAILED` : '\nall passed');
await browser.close();
process.exit(failures ? 1 : 0);
