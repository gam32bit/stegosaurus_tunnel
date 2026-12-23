// Head close-ups for working on the face: the real pick screen, then the head
// posed at the start line, side-on, roaring and waiting. Needs the dev server
// on port 5199 (npx vite --port 5199). Usage:
//   node scripts/stills/head.mjs <out-dir> <prefix> [tail | back | profile]
// (tail / back / profile: other views instead; see the view lists below)
const { chromium } = await import('playwright-core').catch(() =>
  import(new URL('../../../vroom/node_modules/playwright-core/index.mjs', import.meta.url)));
const out = process.argv[2], prefix = process.argv[3] || 'head';
const browser = await chromium.launch({
  executablePath: '/home/gam32bit/.cache/ms-playwright/chromium_headless_shell-1234/chrome-headless-shell-linux64/chrome-headless-shell',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 412, height: 860 }, deviceScaleFactor: 1.5 });
const errs = [];
page.on('pageerror', (e) => errs.push(e.message));
await page.goto('http://localhost:5199/?freeze&v=car');
await page.waitForFunction(() => window.__game);
await page.evaluate(() => {
  document.getElementById('hint')?.remove();
  for (const id of ['pips', 'restart']) document.getElementById(id)?.style.setProperty('display', 'none');
  window.__game.advance(0.1);
});
const only = process.argv[4];
// the pick screen as the game shows it
if (!only) {
  const p2 = await browser.newPage({ viewport: { width: 412, height: 860 }, deviceScaleFactor: 1.5 });
  await p2.goto('http://localhost:5199/?freeze&screen=level');
  await p2.waitForFunction(() => window.__game);
  await p2.evaluate(() => { document.getElementById('hint')?.remove(); window.__game.advance(0.5); });
  await p2.screenshot({ path: `${out}/${prefix}-pick.png` });
  await p2.close();
}
const tailViews = {
  tailside: { pose: { lift: 0, mouth: 1 }, cam: [-24, 9, 'E-6'], look: [0, 3, 'E-8'] },
  tailback: { pose: { lift: 0, mouth: 1 }, cam: [6, 7, 'E+16'], look: [0, 4, 'E-6'] },
};
const backViews = {
  // the back plates up close, from the left, a little below the hips
  plates: { pose: { lift: 0, mouth: 1 }, cam: [-52, 10, 'H-28'], look: [0, 12, 'H-28'] },
  // the creature from ahead: head, front legs, the back rising behind
  heroA: { pose: { lift: 12, mouth: 0.85 }, cam: [30, 28, -60], look: [-10, 10, 'C+50'] },
  heroB: { pose: { lift: 12, mouth: 0.85 }, cam: [-40, 28, -60], look: [-10, 10, 'C+50'] },
};
const profileViews = {
  profile: { pose: { lift: 8, mouth: 0 }, cam: [-44, 8, 14], look: [0, 6, 14] },
  profile3q: { pose: { lift: 8, mouth: 0.15 }, cam: [-30, 14, -8], look: [0, 5, 14] },
};
const views = only === 'tail' ? tailViews : only === 'back' ? backViews : only === 'profile' ? profileViews : {
  // the start line, behind the car, ride pose (what he sees before he drives in)
  ready: { pose: { lift: 0, mouth: 1 }, cam: [0, 1.55, -5], look: [0, 2.2, 14] },
  // the pick screen: head up, mouth shut, seen from up a little and in front
  waiting: { pose: { lift: 12, mouth: 0 }, cam: [0, 4, -12], look: [0, 6, 12] },
  // three-quarter from the side, mouth open
  side: { pose: { lift: 12, mouth: 0.85 }, cam: [-30, 10, -2], look: [0, 6, 14] },
  roar: { pose: { lift: 26, mouth: 0.85 }, cam: [10, 6, -16], look: [0, 9, 10] },
};
for (const [name, v] of Object.entries(views)) {
  await page.evaluate((v) => {
    const g = window.__game, t = g.track;
    const M = { E: t.marks.bodyEnd, H: t.marks.hips, C: t.marks.climb };
    for (const k of [v.cam, v.look]) if (typeof k[2] === 'string') k[2] = M[k[2][0]] + Number(k[2].slice(1));
    g.stego.pose(v.pose);
    g.stego.root.updateMatrixWorld(true);
    for (const s of g.stego.sets) s.syncMatrices();
    const cam = g.camera;
    t.toWorld(v.cam[2], v.cam[0], v.cam[1], cam.position);
    const L = t.toWorld(v.look[2], v.look[0], v.look[1]);
    cam.up.set(0, 1, 0); cam.lookAt(L); cam.fov = 60; cam.updateProjectionMatrix();
    g.render();
  }, v);
  await page.screenshot({ path: `${out}/${prefix}-${name}.png` });
}
console.log(errs.length ? errs : 'no errors');
await browser.close();
