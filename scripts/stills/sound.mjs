// The screens with a real touchscreen: title, driver, vehicle, level, then the
// intro and the countdown follow, and the next tap drives. It also asks: does ONE tap turn the sound on? Chrome only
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
// the parts side by side, e.g. `sound.mjs 1`, `sound.mjs 3,5,6`, `sound.mjs 7,8`.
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

// 1. the title: one tap anywhere, then on through the screens by touch
if (part(1)) {
  const page = await fresh();
  await page.touchscreen.tap(320, 420);
  await page.waitForTimeout(250);
  const st = await audio(page);
  soundCheck('one tap on the title starts the sound', st === 'running', `audio ${st}`);
  check('…and goes to the drivers', (await page.evaluate(() => window.__game.state)) === 'who');
  const waitFor = (cond) => page.waitForFunction((c) => new Function('g', `return ${c}`)(window.__game), cond, { timeout: 60000, polling: 100 }).catch(() => {});
  const at = (kind, name) => page.evaluate(([kind, name]) => { // where it is on the screen
    const g = window.__game, v = g[kind].spots[name].pos.clone().setY(0.4).project(g.camera);
    return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight];
  }, [kind, name]);
  await waitFor('g.stage.arrived');
  await page.touchscreen.tap(...await at('who', 'baby'));
  await page.waitForTimeout(100);
  check('a tap picks a driver', (await page.evaluate(() => window.__game.who.chosen)) === 'baby');
  await waitFor("g.state === 'pick' && g.stage.arrived && g.pick.t > 1.2");
  await page.touchscreen.tap(...await at('pick', 'train'));
  await page.waitForTimeout(100);
  check('a tap picks a vehicle', (await page.evaluate(() => window.__game.pick.chosen)) === 'train');
  await waitFor("g.state === 'level' && (g.cardsAt ??= g.t) + 1 < g.t"); // a second on the game's clock (slower than real time here)
  const card = await page.locator('.card[data-level="stego"]').boundingBox();
  await page.touchscreen.tap(card.x + card.width / 2, card.y + card.height / 2);
  await page.waitForTimeout(100);
  check('a tap on the card picks the level', (await page.evaluate(() => window.__game.state)) === 'intro');
  // a tap skips the intro; then getting in and the countdown (this software-drawn
  // browser runs slower than real time, so wait for it rather than a fixed time)
  const t0 = Date.now();
  await waitFor('g.intro.t > g.intro.plan.T.skipFrom + 0.2');
  await page.touchscreen.tap(206, 600);
  await page.waitForFunction(() => window.__game.state === 'ready', null, { timeout: 100000, polling: 100 }).catch(() => {});
  check('…then the ride is ready behind it', (await page.evaluate(() => [window.__game.state, window.__game.vehicle, window.__game.driver.name].join())) === 'ready,train,baby',
    `after ${((Date.now() - t0) / 1000).toFixed(1)} s real time`);
  // the next tap drives
  await page.touchscreen.tap(206, 600);
  await page.waitForTimeout(200);
  const r = await page.evaluate(() => [window.__game.state, window.__game.rider.speed]);
  check('a tap after the green light drives off', r[0] === 'ride' && r[1] > 0, `state ${r[0]}, speed ${r[1].toFixed(1)}`);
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
  const live = async (every, v = 'train') => {
    await page.goto(`http://localhost:5199/?v=${v}`);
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
  // the blue train has no song: it chugs steadily as it rolls, and chuffs with each tap
  const blue = await live(150, 'blue'), wild = await live(10, 'blue');
  console.log(`      blue train, tapping gently: ${(blue.src / blue.secs).toFixed(1)} hisses a second; hammering: ${(wild.src / wild.secs).toFixed(1)} a second`);
  check('blue train: chugs by itself on top of the chuffs', blue.src / blue.secs > calm.src / calm.secs + 1, `${(blue.src / blue.secs).toFixed(1)} a second, the red one ${(calm.src / calm.secs).toFixed(1)}`);
  check('blue train: hammering doesn\'t turn it into a buzz (≤ 35 hisses a second)', wild.src / wild.secs <= 35, `${(wild.src / wild.secs).toFixed(1)} a second`);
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
  await page.goto('http://localhost:5199/?freeze&screen=pick');
  await page.waitForFunction(() => window.__game);
  await page.evaluate(() => { window.__game.advance(0.7); window.__game.choose('train'); });
  await ready();
  check('no song yet while he can still change his mind', (await songs()).length === 0);
  const toLevel = () => page.evaluate(() => { const g = window.__game; let n = 0; while (g.state !== 'level' && n++ < 600) g.advance(1 / 60, { render: false }); g.advance(0.7, { render: false }); g.chooseLevel('stego'); });
  await toLevel();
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
  await page.evaluate(() => { window.__game.advance(0.7); window.__game.choose('car'); });
  await toLevel();
  await skipIntro();
  await drive();
  check('the car rides without it (and still crashes through its walls)', (await songs()).length === 2 && (await crashes()) === 6, `${await crashes()} crashes in all`);
  check('no sound file is missing', missing.length === 0, missing.join(', '));
  await ctx.close();
}
// 8. the yellow train's tune, and what each driver says and when. Every
// recording is noted by name as it starts.
if (part(8)) {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 860 } });
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    window.__said = [];
    const S = AudioBufferSourceNode.prototype, start = S.start, stop = S.stop;
    S.start = function (when = 0, from = 0, len) {
      const name = [...(window.__game?.sfx.clips ?? [])].find(([, b]) => b === this.buffer)?.[0];
      if (name) window.__said.push(this.__n = { name, at: Math.max(when, this.context.currentTime), from, len, loop: this.loop && [this.loopStart, this.loopEnd], secs: this.buffer.duration, stopped: false });
      return len === undefined ? start.call(this, when, from) : start.call(this, when, from, len);
    };
    S.stop = function (...a) { if (this.__n) this.__n.stopped = true; return stop.apply(this, a); };
  });
  const said = (skip = 0) => page.evaluate((skip) => window.__said.slice(skip), skip);
  const names = async (skip) => (await said(skip)).map((c) => c.name).join(', ');
  await page.goto('http://localhost:5199/?freeze');
  await page.waitForFunction(() => window.__game);
  await page.evaluate(() => { window.__game.advance(0.2); window.__game.start(); });
  await page.waitForFunction(() => window.__game.sfx.clips.size >= 9, null, { timeout: 15000 }).catch(() => {});
  const have = await page.evaluate(() => [...window.__game.sfx.clips.keys()].sort().join(', '));
  check('all nine recordings load', have === 'baby-end, baby-start, boy-end, boy-start, crash, guy-end, guy-start, train-song, yellow-song', have);
  await page.evaluate(() => window.__game.advance(2.2));
  await page.evaluate(() => { window.__game.chooseWho('guy'); window.__game.advance(0.3); });
  check('picking Guy plays Guy\'s line', (await names()) === 'guy-start', await names());
  await page.evaluate(() => { const g = window.__game; for (let i = 0; i < 6; i++) { g.chooseWho('guy'); g.advance(0.15, { render: false }); } });
  check('…and tapping him again and again doesn\'t start it over', (await names()) === 'guy-start' && !(await said())[0].stopped, await names());
  await page.evaluate(() => { window.__game.chooseWho('boy'); window.__game.advance(0.3); });
  check('changing to Baby Dylan cuts Guy off and plays his instead', (await names()) === 'guy-start, boy-start' && (await said())[0].stopped, await names());
  const left = await page.evaluate(() => { const g = window.__game; let n = 0; while (!g.who.leaving && n++ < 600) { if (n % 9 === 0) g.chooseWho('boy'); g.advance(1 / 60, { render: false }); } return g.who.reactT; });
  check('mashing on Baby Dylan plays his line just once, through to the end', (await names()) === 'guy-start, boy-start' && !(await said())[1].stopped, await names());
  check('…and the screen waits for it to finish, but no longer', left < (await said())[1].secs + 0.5 && left >= (await said())[1].secs, `left after ${left.toFixed(2)} s, the line is ${(await said())[1].secs.toFixed(2)} s`);
  await page.evaluate(() => { const g = window.__game; while (g.state !== 'pick') g.advance(1 / 60, { render: false }); g.setOffIn('yellow'); });
  const toot = (await said(2))[0];
  check('the yellow train shows off with its own two toots', toot?.name === 'yellow-song' && !toot.loop && toot.from === 0 && toot.len < 0.79, JSON.stringify(toot));
  await page.evaluate(() => { const g = window.__game; let n = 0; while (g.state !== 'ready' && n++ < 3000) { g.tap(); g.advance(1 / 60, { render: false }); } });
  check('…and is quiet until the green light', (await said(3)).length === 0, await names(3));
  await page.evaluate(() => window.__game.tap());
  const tune = (await said(3))[0];
  check('its tune starts on the first tap: the toots once, then round and round 16 beats', tune?.name === 'yellow-song' && tune.from === 0 && tune.loop && Math.abs(tune.loop[0] - 0.79) < 1e-6 && Math.abs(tune.loop[1] - 6.73) < 1e-6 && tune.loop[1] < tune.secs, JSON.stringify(tune));
  await page.evaluate(() => { const g = window.__game; let n = 0; while (g.state !== 'finish' && n++ < 6000) { if (n % 9 === 0) g.tap(); g.advance(1 / 60, { render: false }); } });
  check('…and stops at the finish line', (await said(3))[0].stopped);
  const before = (await said()).length;
  await page.evaluate(() => window.__game.advance(5, { render: false }));
  check('at the finish Baby Dylan says his finish line, once', (await names(before)) === 'boy-end', await names(before));
  await page.evaluate(() => window.__game.rideAgain());
  check('ride again cuts it off', (await said(before))[0].stopped);
  await ctx.close();
}
console.log(failures ? `\n${failures} FAILED` : '\nall passed');
await browser.close();
process.exit(failures ? 1 : 0);
