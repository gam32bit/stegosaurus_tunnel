// How many other racers: the four number tiles on the level screen, through the real
// page, on a phone held upright, on one lying on its side and on a computer. Checks that
// each can be tapped and covers nothing else he taps, that a race has exactly as many
// others as were picked (all the way to the finish, with none too), that "ride again"
// keeps the number, and that it's still there the next time the page is opened.
// With a folder, it saves stills. Same setup as shots.mjs:
//   npx vite --port 5199 --strictPort & sleep 3; \
//   HOME=$TMPDIR XDG_CONFIG_HOME=$TMPDIR node scripts/stills/racers.mjs [out-dir] [upright|sideways|computer|others]; kill %1
const { chromium } = await import('playwright-core').catch(() =>
  import(new URL('../../../vroom/node_modules/playwright-core/index.mjs', import.meta.url)));
const out = process.argv[2] === '-' ? null : process.argv[2], only = process.argv[3];
const browser = await chromium.launch({
  executablePath: '/home/gam32bit/.cache/ms-playwright/chromium_headless_shell-1234/chrome-headless-shell-linux64/chrome-headless-shell',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
});
let failures = 0;
const errs = [];
// each way of holding it races a different level, with each number in turn
await Promise.all([['upright', 412, 860, 'stego'], ['sideways', 860, 412, 'barn'], ['computer', 1440, 800, 'oval']].filter(([w]) => !only || w === only).map(async ([way, width, height, level]) => {
  const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${way}: ${name}${detail ? '  (' + detail + ')' : ''}`); if (!ok) failures++; };
  const ctx = await browser.newContext({ viewport: { width, height } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(`${m.type()}: ${m.text()}`); });
  const adv = (sec) => page.evaluate((sec) => window.__game.advance(sec), sec);
  const open = async (more = '') => {
    await page.goto(`http://localhost:5199/?freeze&screen=level${more}`);
    await page.waitForFunction(() => window.__game, null, { timeout: 30000 });
    await page.evaluate(() => document.getElementById('hint').style.setProperty('visibility', 'hidden'));
    await adv(1.5);
    await page.waitForTimeout(1200); // (the cards and tiles pop in on the browser's own clock)
  };
  const until = (cond, every = 0) => page.evaluate(([cond, every]) => {
    const g = window.__game, f = new Function('g', `return ${cond}`);
    let n = 0;
    while (!f(g) && n++ < 9000) { if (every && n % every === 0) g.tap(); g.advance(1 / 60, { render: false }); }
    g.render();
    return n < 9000;
  }, [cond, every]);
  const lit = () => page.evaluate(() => [...document.querySelectorAll('#racers button')].filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.dataset.racers).join());
  const others = () => page.evaluate(() => {
    const g = window.__game, mine = g.vehicles[g.vehicle], racing = new Set(g.rivals.list.flatMap((r) => [r.toy, r.who]));
    const seen = (o) => o.group.visible;
    return {
      n: g.rivals.list.length,
      stray: [...Object.values(g.vehicles), ...Object.values(g.people)].filter((o) => o !== mine && o !== g.driver && seen(o) && !racing.has(o)).length,
      unseen: [...racing].filter((o) => !seen(o)).length,
    };
  });

  await open();
  check('the first time ever, it\'s on 3', (await lit()) === '3', await lit());
  if (out) await page.screenshot({ path: `${out}/${way}-3.png` });
  const at = await page.evaluate(() => {
    const box = (e) => { const r = e.getBoundingClientRect(); return { x0: r.left, y0: r.top, x1: r.right, y1: r.bottom }; };
    return { tiles: [...document.querySelectorAll('#racers button')].map(box), label: box(document.querySelector('#racers b')), cards: [...document.querySelectorAll('.card')].map(box),
      top: [...document.querySelectorAll('#racers button')].every((e) => { const r = e.getBoundingClientRect(); return document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2) === e; }) };
  });
  const all = [...at.tiles, at.label], meet = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
  const small = Math.min(...at.tiles.map((r) => Math.min(r.x1 - r.x0, r.y1 - r.y0)));
  check('0, 1, 2 and 3 are all on the screen, big enough for a thumb', at.tiles.length === 4 && at.top && small >= 40 && all.every((r) => r.x0 >= 0 && r.y0 >= 0 && r.x1 <= width && r.y1 <= height), `${small.toFixed(0)} px each`);
  check('…and none of it covers a level card, or another number', !all.some((r) => at.cards.some((c) => meet(r, c))) && !at.tiles.some((r, i) => at.tiles.some((q, j) => j > i && meet(r, q))));

  for (const n of [0, 1, 2]) {
    await page.click(`#racers button[data-racers="${n}"]`);
    check(`a tap on ${n} lights it, and stays on this screen`, (await lit()) === String(n) && (await page.evaluate(() => window.__game.state)) === 'level', await lit());
    if (out && n === 0) { await page.waitForTimeout(500); await page.screenshot({ path: `${out}/${way}-0.png` }); }
    await page.click(`.card[data-level="${level}"]`);
    await until("g.state === 'ready'", 5);
    let o = await others();
    check(`…and there ${n === 1 ? 'is 1 other' : `are ${n} others`} at the start line, and nobody left standing about`, o.n === n && o.stray === 0 && o.unseen === 0, JSON.stringify(o));
    if (out) await page.screenshot({ path: `${out}/${way}-start-${n}.png` });
    const done = await until("g.state === 'finish'", 9);
    o = await others();
    check('…he gets to the finish, with the same ones', done && o.n === n && o.stray === 0, JSON.stringify(o));
    await until("document.getElementById('menu').classList.contains('show')");
    if (n === 1) {
      await page.waitForTimeout(700);
      await page.click('#again');
      await until("g.state === 'ready'", 5);
      check('ride again keeps the number', (await others()).n === 1);
      await until("g.state === 'finish'", 9);
      await until("document.getElementById('menu').classList.contains('show')");
    }
    await page.waitForTimeout(700);
    await page.click('#picklevel');
    await adv(1.5); await page.waitForTimeout(900);
    check('back on the level screen, it\'s still lit', (await lit()) === String(n), await lit());
  }

  await open();
  check('opened again another day, it\'s still on 2', (await lit()) === '2', await lit());
  await open('&racers=1');
  check('?racers=1 in the address wins, for that visit', (await lit()) === '1', await lit());
  await open();
  check('…and only for that visit', (await lit()) === '2', await lit());
  await page.evaluate(() => localStorage.setItem('stego-racers', 'nonsense'));
  await open();
  check('a remembered number that makes no sense is taken as 3', (await lit()) === '3', await lit());
  await ctx.close();
}));
// and it fits on other sizes of screen: small phones, a tablet, a big monitor
if (!only || only === 'others') {
  const page = await browser.newPage({ viewport: { width: 412, height: 860 } });
  await page.goto('http://localhost:5199/?freeze&screen=level');
  await page.waitForFunction(() => window.__game, null, { timeout: 30000 });
  await page.evaluate(() => window.__game.advance(1.5));
  await page.waitForTimeout(1200);
  const bad = [], sizes = [[320, 568], [360, 640], [390, 664], [568, 320], [667, 375], [915, 360], [768, 1024], [1024, 768], [1920, 1080]];
  for (const [w, h] of sizes) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(150);
    const ok = await page.evaluate(() => {
      const box = (e) => e.getBoundingClientRect(), mine = [...document.querySelectorAll('#racers button, #racers b')].map(box), cards = [...document.querySelectorAll('.card')].map(box);
      return mine.every((r) => r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && !cards.some((c) => r.left < c.right && c.left < r.right && r.top < c.bottom && c.top < r.bottom));
    });
    if (!ok) bad.push(`${w}x${h}`);
  }
  console.log(`${bad.length ? 'FAIL' : 'PASS'}  it fits on ${sizes.length} other sizes of screen, clear of the cards${bad.length ? `  (not on ${bad})` : ''}`);
  if (bad.length) failures++;
  await page.close();
}
// a browser that doesn't let pages remember anything (some private windows): it still works
if (!only || only === 'others') {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 860 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message));
  await page.addInitScript(() => Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('no', 'SecurityError'); } }));
  await page.goto('http://localhost:5199/?freeze&screen=level');
  await page.waitForFunction(() => window.__game, null, { timeout: 30000 });
  await page.evaluate(() => window.__game.advance(1.5));
  await page.waitForTimeout(1200);
  await page.click('#racers button[data-racers="0"]');
  const n = await page.evaluate(() => window.__game.racers);
  console.log(`${n === 0 ? 'PASS' : 'FAIL'}  where the browser won't remember anything, picking still works  (${n})`);
  if (n !== 0) failures++;
  await ctx.close();
}
for (const e of new Set(errs)) { console.log('FAIL  ' + e); failures++; }
console.log(failures ? `\n${failures} FAILED` : '\nall passed');
await browser.close();
process.exit(failures ? 1 : 0);
