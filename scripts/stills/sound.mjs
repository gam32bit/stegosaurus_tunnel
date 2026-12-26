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
    await page.goto(`http://localhost:5199/?freeze&racers=0&v=${v}`); // (nobody to bump into: each bump makes sounds of its own, and how many there are is luck)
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
    check('car: hammering taps rev the one engine, no pile-up of sounds', calm.osc > 0 && mash.osc - calm.osc <= 2 && mash.src - calm.src <= 2,
      `${mash.osc - calm.osc} extra tones, ${mash.src - calm.src} extra hisses for ${mash.taps - calm.taps} extra taps`);
  }
  // the train's sounds are timed by the sound clock, so it runs in real time:
  // 6 seconds of driving, tapping gently, then hammering. (Its song plays in
  // place of the steady chug, so what's left is one chuff per tap.)
  const live = async (every, v, page) => {
    await page.goto(`http://localhost:5199/?racers=0&v=${v}`);
    await page.waitForFunction(() => window.__game);
    return page.evaluate((every) => new Promise((res) => {
      const g = window.__game;
      g.sfx.unlock();
      let chugs = 0; // the steady chugging, apart from the taps' chuffs
      const chug = g.sfx.chug;
      g.sfx.chug = function (...a) { chugs++; return chug.apply(this, a); };
      g.tap();
      const m0 = { ...window.__made }, t0 = performance.now(), s0 = g.rider.s;
      const id = setInterval(() => g.tap(), every);
      setTimeout(() => {
        clearInterval(id);
        const secs = (performance.now() - t0) / 1000;
        res({ src: window.__made.src - m0.src, chugs, secs, speed: g.rider.speed, moved: g.rider.s - s0 });
      }, 6000);
    }), every);
  };
  // (the red train and the blue one side by side, each on its own page)
  const page2 = await ctx.newPage();
  await page2.addInitScript(() => {
    window.__made = { osc: 0, src: 0 };
    const P = AudioContext.prototype, b = P.createBufferSource;
    P.createBufferSource = function () { window.__made.src++; return b.call(this); };
  });
  const [calm, blue] = await Promise.all([live(150, 'train', page), live(150, 'blue', page2)]);
  const [mash, wild] = await Promise.all([live(10, 'train', page), live(10, 'blue', page2)]);
  console.log(`      train, tapping gently: ${(calm.src / calm.secs).toFixed(1)} hisses a second; hammering: ${(mash.src / mash.secs).toFixed(1)} a second (speed ${mash.speed.toFixed(0)})`);
  check('train: every tap still gives a chuff over the song', calm.src / calm.secs >= 4, `${(calm.src / calm.secs).toFixed(1)} a second`);
  check('train: hammering doesn\'t turn it into a buzz (≤ 25 hisses a second)', mash.src / mash.secs <= 25, `${(mash.src / mash.secs).toFixed(1)} a second`);
  // the blue train has no song: it chugs steadily as it rolls, and chuffs with each tap
  console.log(`      blue train, tapping gently: ${(blue.src / blue.secs).toFixed(1)} hisses a second; hammering: ${(wild.src / wild.secs).toFixed(1)} a second`);
  check('blue train: chugs steadily by itself; the red one leaves that to its song', blue.chugs >= 6 && calm.chugs === 0, `${blue.chugs} chugs in ${blue.secs.toFixed(0)} s, the red one ${calm.chugs}`);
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
    S.start = function (...a) { this.__c = { name: [...(window.__game?.sfx.clips ?? [])].find(([, b]) => b === this.buffer)?.[0], secs: +this.buffer.duration.toFixed(2), rate: this.playbackRate.value, loop: this.loop, from: this.loopStart, to: this.loopEnd, stopped: false }; window.__clips.push(this.__c); return start.apply(this, a); };
    S.stop = function (...a) { if (this.__c) this.__c.stopped = true; return stop.apply(this, a); };
  });
  // (a wall's crash is the recording as it is; a racer coming down plays it a bit higher)
  const tumbles = () => page.evaluate(() => window.__clips.filter((c) => c.name === 'crash' && c.rate > 1).length);
  const songs = () => page.evaluate(() => window.__clips.filter((c) => c.loop && c.secs > 15));
  const count = (name) => page.evaluate((name) => window.__clips.filter((c) => c.name === name && c.rate === 1).length, name), crashes = () => count('crash'), booms = () => count('boom');
  const ready = () => page.waitForFunction(() => ['train-song', 'crash', 'boom'].every((n) => window.__game.sfx.clips.has(n)), null, { timeout: 15000 });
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
  check('one boom so far, the wall of tiles breaking when he picked the level, and no crash', (await booms()) === 1 && (await crashes()) === 0, `${await booms()} and ${await crashes()}`);
  await page.evaluate(() => window.__game.tap());
  const s1 = await songs();
  check('the song starts with his first tap after green, looping one exact round of the tune', s1.length === 1 && Math.abs(s1[0].to - s1[0].from - 19.017143) < 1e-6 && s1[0].to < s1[0].secs, JSON.stringify(s1));
  await page.evaluate(() => { const g = window.__game, end = g.track.marks.finish - 1; let n = 0; while (g.rider.s < end && n++ < 6000) { if (n % 9 === 0) g.tap(); g.advance(1 / 60, { render: false }); } });
  const last = await songs();
  check('it plays on, unbroken, right up to the finish line', last.length === 1 && !last[0].stopped);
  await page.evaluate(() => { const g = window.__game; let n = 0; while (g.state !== 'finish' && n++ < 600) g.advance(1 / 60, { render: false }); });
  check('…and stops the moment he crosses it', (await songs())[0].stopped && (await page.evaluate(() => window.__game.rider.speed)) > 5);
  await adv(3);
  check('each of the three walls plays the crash', (await crashes()) === 3 && (await booms()) === 1, `${await crashes()} crashes on the way`);
  check('…and the racers he sends flying come down with one of their own', (await tumbles()) >= 3, `${await tumbles()} of them`);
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
  check('the car rides without it (and still crashes through its walls)', (await songs()).length === 2 && (await crashes()) === 6 && (await booms()) === 2, `${await crashes()} crashes in all, and ${await booms()} booms, one each time he picked the level`);
  await page.evaluate(() => { const s = window.__game.sfx, b = s.clips.get('boom'); s.clips.delete('boom'); s.boom(); s.clips.set('boom', b); });
  check('if the boom were ever missing, the crash would play', (await crashes()) === 7 && (await booms()) === 2);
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
  const said = (skip = 0) => page.evaluate((skip) => window.__said.filter((c) => c.name !== 'crash' && c.name !== 'boom').slice(skip), skip); // (all but the walls: part 7 counts those)
  const names = async (skip) => (await said(skip)).map((c) => c.name).join(', ');
  await page.goto('http://localhost:5199/?freeze');
  await page.waitForFunction(() => window.__game);
  await page.evaluate(() => { window.__game.advance(0.2); window.__game.start(); });
  const ten = ['baby-end', 'baby-start', 'boom', 'boy-end', 'boy-start', 'crash', 'guy-end', 'guy-start', 'train-song', 'yellow-song'];
  await page.waitForFunction((ten) => ten.every((n) => window.__game.sfx.clips.has(n)), ten, { timeout: 15000 }).catch(() => {});
  const have = await page.evaluate(() => [...window.__game.sfx.clips.keys()].sort().join(', '));
  check('all ten of the first recordings load', ten.every((n) => have.split(', ').includes(n)), have); // (the dog's and the animals': part 10)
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
// 9. the farm, and the dog: each one's made-up stand-in is worked out here without
// playing it, to see how loud and how long it is; then a pretend recording (a plain
// tone) must take the cow's place, and nobody else's. (The pig and the dog's finish line
// have no recording, as far as this part of the test is told.)
if (part(9)) {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 860 } });
  const page = await ctx.newPage();
  const clips = JSON.parse((await import('node:fs')).readFileSync(new URL('../../public/sounds/clips.json', import.meta.url), 'utf8'));
  await page.route('**/sounds/clips.json', (r) => r.fulfill({ json: { ...clips, cow: ['cow-pretend'], 'baby-bump': ['cow-pretend'], 'guy-bump': [], pig: [], 'dog-start': ['dog-start-pretend'], 'dog-end': [] } }));
  const tone = Buffer.alloc(44 + 2 * 44100 * 0.5); // half a second of an A, as a .wav
  tone.write('RIFF', 0); tone.writeUInt32LE(tone.length - 8, 4); tone.write('WAVEfmt ', 8); tone.writeUInt32LE(16, 16); tone.writeUInt16LE(1, 20); tone.writeUInt16LE(1, 22);
  tone.writeUInt32LE(44100, 24); tone.writeUInt32LE(88200, 28); tone.writeUInt16LE(2, 32); tone.writeUInt16LE(16, 34); tone.write('data', 36); tone.writeUInt32LE(tone.length - 44, 40);
  for (let i = 0; i < 22050; i++) tone.writeInt16LE(Math.round(8000 * Math.sin((i / 44100) * 440 * 2 * Math.PI)), 44 + 2 * i);
  await page.route('**/sounds/cow-pretend.mp3', (r) => r.fulfill({ contentType: 'audio/wav', body: tone }));
  let send; const sent = new Promise((r) => { send = r; }); // (the dog's takes its time, to test a line that's asked for before it's in)
  await page.route('**/sounds/dog-start-pretend.mp3', async (r) => { await sent; await r.fulfill({ contentType: 'audio/wav', body: tone }); });
  await page.goto('http://localhost:5199/?freeze&level=barn');
  await page.waitForFunction(() => window.__game);
  const heard = await page.evaluate(async () => {
    const g = window.__game, res = {}, level = (d) => { let sum = 0, n = 0, peak = 0, end = 0; for (let i = 0; i < d.length; i++) { const a = Math.abs(d[i]); peak = Math.max(peak, a); if (a > 0.01) { end = i; sum += a * a; n++; } } return { db: 10 * Math.log10(sum / Math.max(1, n)), peak, secs: end / 44100 }; };
    for (const kind of ['rooster', 'hen', 'pig', 'cow', 'horse', 'farmer', 'dog-start', 'dog-end', 'guy-bump', 'baby-bump', 'boy-bump', 'dog-bump']) {
      const s = Object.create(g.sfx);
      Object.assign(s, { ctx: new OfflineAudioContext(1, 44100 * 3, 44100), calls: new Map(), clips: new Map(), last: {}, live: new Set(), busyUntil: 0, _ensure: () => true });
      if (kind.endsWith('-bump')) s.yell(kind.slice(0, -5)); else if (kind.startsWith('dog')) s.say('dog', kind.slice(4)); else s.animal(kind);
      res[kind] = level((await s.ctx.startRendering()).getChannelData(0));
    }
    return res;
  });
  for (const [kind, h] of Object.entries(heard))
    check(`the ${kind}'s stand-in is loud enough, and not too loud or too long`, h.db > -26 && h.db < -10 && h.peak < 0.95 && h.secs > 0.4 && h.secs < 2.2, `${h.db.toFixed(0)} dB, peak ${h.peak.toFixed(2)}, ${h.secs.toFixed(1)} s (recordings are leveled to -20 dB)`);
  await page.evaluate(() => window.__game.sfx.unlock());
  await page.waitForFunction(() => window.__game.sfx.clips.has('cow-pretend'), null, { timeout: 15000 }).catch(() => {});
  const who = await page.evaluate(() => {
    const s = window.__game.sfx, made = [], real = s._standIn;
    s._standIn = function (kind, ...a) { made.push(kind); return real.call(this, kind, ...a); };
    for (const k of ['cow', 'pig']) { s.animal(k); s.animal(k); } // (the second call comes while it's still calling)
    const calling = [...s.calls.keys()].join(), busy = s.busyUntil > s.ctx.currentTime;
    s.hush();
    return { made: made.join(), calling, busy, after: s.calls.size };
  });
  check("a recording takes the stand-in's place, just for that animal", who.made === 'pig' && who.calling === 'cow,pig', JSON.stringify(who));
  // another racer: bumping into the baby plays the baby's own recording, into the man in green his stand-in
  const bumped = await page.evaluate(() => {
    const g = window.__game, s = g.sfx, heard = [], stand = s._standIn, pick = s._pick, out = {};
    s._standIn = function (kind, ...a) { heard.push(`made-up ${kind}`); return stand.call(this, kind, ...a); };
    s._pick = function (group) { const b = pick.call(this, group); if (b && group.endsWith('-bump')) heard.push(`recorded ${group}`); return b; };
    const him = Object.keys(g.people).find((n) => n !== 'baby' && n !== 'guy');
    g.toWho(); g.advance(1, { render: false }); g.chooseWho(him); while (g.state !== 'pick') g.advance(1 / 60, { render: false });
    g.setOffIn('car', 'barn'); while (g.state !== 'ready') { g.tap(); g.advance(1 / 60, { render: false }); }
    s.quiet(); heard.length = 0;
    for (const who of ['baby', 'guy']) { const r = g.rivals.list.find((q) => q.who.name === who); g.rivals.list.forEach((q) => { q.s = g.rider.s + (q === r ? 1.2 : 12); q.lx = 0; q.mode = 'race'; q.v = 0; }); g.rider.speed = 20; s.calls.clear(); g.advance(1 / 60, { render: false }); out[who] = heard.splice(0).join(); }
    s._standIn = stand; s._pick = pick;
    return out;
  });
  check('bumping into somebody makes that driver shout: their own recording, or the made-up one', bumped.baby === 'recorded baby-bump' && bumped.guy === 'made-up guy-bump', JSON.stringify(bumped));
  check('…an animal never keeps a cheer waiting, and all of them stop when he leaves', !who.busy && who.after === 0);
  // the dog: with a recording that's still on its way, he says nothing yet, then says it
  // as soon as it's in; and at the finish, where he has none, he barks
  const dog = (what) => page.evaluate((what) => {
    const s = window.__game.sfx;
    if (!s.dogLog) { s.dogLog = []; const real = s._standIn, speak = s._speak; s._standIn = function (kind, ...a) { this.dogLog.push(`bark ${kind}`); return real.call(this, kind, ...a); }; s._speak = function (buf, ...a) { this.dogLog.push(`recording ${[...this.clips].find(([, b]) => b === buf)?.[0]}`); return speak.call(this, buf, ...a); }; }
    if (what) s.say('dog', what);
    return s.dogLog.join();
  }, what);
  const first = await dog('start');
  send();
  await page.waitForFunction(() => window.__game.sfx.dogLog.length > 0, null, { timeout: 5000 }).catch(() => {});
  const then = await dog(), end = await dog('end');
  check("the dog's own recording plays as soon as it's in, and he only barks where he has none", first === '' && then === 'recording dog-start-pretend' && end === `${then},bark dog-end`, JSON.stringify({ first, then, end }));
  await ctx.close();
}
// 10. who plays which recording. The real ones, in the real game, on its own clock; every
// one is noted by name and by how fast it's played (that's its pitch)
if (part(10)) {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 860 } });
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    window.__said = [];
    const S = AudioBufferSourceNode.prototype, start = S.start;
    S.start = function (...a) { const name = [...(window.__game?.sfx.clips ?? [])].find(([, b]) => b === this.buffer)?.[0]; if (name && name !== 'crash' && name !== 'boom') window.__said.push({ name, rate: +this.playbackRate.value.toFixed(3) }); return start.apply(this, a); };
  });
  await page.goto('http://localhost:5199/?freeze');
  await page.waitForFunction(() => window.__game);
  await page.evaluate(() => { const g = window.__game; g.sfx.unlock(); g.toWho(); g.advance(1); });
  const ALL = ['guy-bump-1', 'baby-bump-1', 'boy-bump-1', 'dog-bump-1', 'dog-start-1', 'dog-end-1', 'rooster-1', 'hen-1', 'cow-1', 'pig-1', 'horse-1', 'statue-1', 'farmer-1'];
  await page.waitForFunction((all) => all.every((n) => window.__game.sfx.clips.has(n)), ALL, { timeout: 15000 }).catch(() => {});
  const missing = await page.evaluate((all) => all.filter((n) => !window.__game.sfx.clips.has(n)), ALL);
  check("the dog's, the animals' and the four bumped drivers' recordings all load", missing.length === 0, missing.length ? `missing: ${missing}` : `${ALL.length} of them`);
  // run it until something's so, and say what was heard on the way
  const hear = (what, cond, every = 0) => page.evaluate(([what, cond, every]) => {
    const g = window.__game, go = new Function('g', what), until = new Function('g', `return ${cond}`);
    Object.defineProperty(g.sfx.ctx, 'currentTime', { configurable: true, get: () => g.t });
    window.__said.length = 0;
    go(g);
    let n = 0;
    while (!until(g) && n++ < 9000) { if (every && n % every === 0) g.tap(); g.advance(1 / 60, { render: false }); }
    window.__shouts = window.__said.filter((x) => x.name.endsWith('-bump-1')).map((x) => x.name); // (the other racers': looked at on their own)
    return window.__said.filter((x) => !x.name.endsWith('-bump-1')).map((x) => ({ ...x }));
  }, [what, cond, every]);
  const names = (list) => [...new Set(list.map((x) => x.name))].sort().join(', ');
  check('picking the dog plays his line', names(await hear("g.chooseWho('dog')", "g.state === 'pick'")) === 'dog-start-1');
  let h = await hear("g.setOffIn('car', 'barn')", "g.state === 'intro' && g.intro.t > g.intro.plan.T.roar0 + 1");
  check('the barn: the rooster on the roof has the barn chicken, once, and the rest their own', names(h) === 'cow-1, farmer-1, hen-1, horse-1, pig-1, rooster-1' && h.filter((x) => x.name === 'rooster-1').length === 1, names(h));
  await hear('', "g.state === 'ready'");
  h = await hear('', "g.state === 'finish'", 9);
  check('…on the ride: chickens, pigs, cows, and the horse, as he passes each, and the farmer waiting outside', h.map((x) => x.name).join() === 'hen-1,hen-1,pig-1,pig-1,cow-1,cow-1,horse-1,farmer-1', h.map((x) => x.name).join());
  const shouts = await page.evaluate(() => window.__shouts);
  check('…and whoever he bumps into shouts, in their own voice: never the dog, who is driving', shouts.length >= 3 && !shouts.includes('dog-bump-1') && shouts.every((n) => ALL.includes(n)), shouts.join(', '));
  h = await hear('', "document.getElementById('menu').classList.contains('show')");
  check('…and at the finish the rooster crows, then the dog says his line', h.some((x) => x.name === 'rooster-1') && h.filter((x) => x.name === 'dog-end-1').length === 1, names(h));
  h = await hear("g.toPick(); g.advance(0.7); g.setOffIn('car', 'oval')", "g.state === 'intro' && g.intro.t > g.intro.plan.T.roar0 + 1");
  const rates = [...new Set(h.filter((x) => x.name === 'horse-1').map((x) => x.rate))];
  check('the race track: the big tile horse has the horse race recording, all to itself', names(h) === 'horse-1, statue-1' && h.filter((x) => x.name === 'statue-1').length === 1, names(h));
  check('…and the four he races each have a voice of their own', rates.length === 4 && Math.min(...rates) > 0.75 && Math.max(...rates) < 1.3, `played at ${rates.join(', ')} of the recording's speed`);
  await hear('', "g.state === 'ready'");
  h = await hear('', "g.state === 'finish'", 9);
  check('…which each one uses as he passes it', new Set(h.map((x) => x.rate)).size === 4 && names(h) === 'horse-1', h.map((x) => x.rate).join(', '));
  await ctx.close();
}
console.log(failures ? `\n${failures} FAILED` : '\nall passed');
await browser.close();
process.exit(failures ? 1 : 0);
