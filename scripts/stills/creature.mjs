// Portraits of the whole creature from outside, for judging its silhouette:
// a side view from far off at ground level, a three-quarter view from in front
// (the pick screen's side, raised), and straight down from above. The views
// are worked out from the creature's own size, so they frame it whatever its
// shape. Run like the other stills scripts:
//   npx vite --port 5199 --strictPort & sleep 3; \
//   HOME=$TMPDIR XDG_CONFIG_HOME=$TMPDIR node scripts/stills/creature.mjs <out-dir> [prefix]; kill %1
const { chromium } = await import('playwright-core').catch(() =>
  import(new URL('../../../vroom/node_modules/playwright-core/index.mjs', import.meta.url)));
const out = process.argv[2] || '.';
const prefix = process.argv[3] || 'creature';
const browser = await chromium.launch({
  executablePath: '/home/gam32bit/.cache/ms-playwright/chromium_headless_shell-1234/chrome-headless-shell-linux64/chrome-headless-shell',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 1200, height: 700 } });
const errs = [];
page.on('pageerror', (e) => errs.push(e.message));
await page.goto('http://localhost:5199/?freeze&v=car');
await page.waitForFunction(() => window.__game);
await page.evaluate(() => {
  document.getElementById('hint')?.remove();
  for (const id of ['pips', 'restart']) document.getElementById(id)?.style.setProperty('display', 'none');
  window.__game.advance(0.1);
});

const views = ['side', 'front', 'top'];
for (const view of views) {
  const info = await page.evaluate((view) => {
    const g = window.__game, THREE = g.THREE;
    // the creature's extent, from its tiles
    const box = new THREE.Box3();
    for (const set of [g.stego.sq, g.stego.tri]) { set.mesh.computeBoundingBox(); box.union(set.mesh.boundingBox); }
    const c = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
    // its long axis: from the mouth toward the hips (or the box's far end)
    const m = g.track.marks;
    const mouth = g.track.toWorld(m.mouth, 0, 0);
    const toward = m.hips ? g.track.toWorld(m.hips, 0, 0) : c;
    const axis = new THREE.Vector3(toward.x - mouth.x, 0, toward.z - mouth.z).normalize();
    const side = new THREE.Vector3(-axis.z, 0, axis.x);
    // how long and wide it is along those directions
    let a0 = Infinity, a1 = -Infinity, w0 = Infinity, w1 = -Infinity;
    for (const x of [box.min.x, box.max.x]) for (const z of [box.min.z, box.max.z]) {
      const a = (x - c.x) * axis.x + (z - c.z) * axis.z, w = (x - c.x) * side.x + (z - c.z) * side.z;
      a0 = Math.min(a0, a); a1 = Math.max(a1, a); w0 = Math.min(w0, w); w1 = Math.max(w1, w);
    }
    const mid = c.clone().addScaledVector(axis, (a0 + a1) / 2), len = a1 - a0, tall = size.y;
    const cam = g.camera;
    cam.far = 6000; cam.fov = 30;
    if (g.scene.fog) g.scene.fog.far = 6000;
    const hfov = (v) => 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(v / 2)) * cam.aspect);
    if (view === 'side') {
      const d = (len / 2) / Math.tan(hfov(cam.fov) / 2) * 1.12;
      cam.position.copy(mid).addScaledVector(side, -d); cam.position.y = 4;
      cam.up.set(0, 1, 0); cam.lookAt(mid.x, tall * 0.42, mid.z);
    } else if (view === 'front') { // three-quarter "hero" view from ahead and to one side
      cam.fov = 40;
      const d = (len / 2) / Math.tan(hfov(cam.fov) / 2) * 1.05;
      cam.position.copy(mid).addScaledVector(axis, -d * 0.8).addScaledVector(side, -d * 0.75); cam.position.y = 12;
      cam.up.set(0, 1, 0); cam.lookAt(mid.x, tall * 0.35, mid.z);
    } else {
      cam.position.set(c.x, Math.max(len, (w1 - w0) / cam.aspect) * 1.9 + tall, c.z);
      cam.up.copy(axis); cam.lookAt(c);
    }
    cam.updateProjectionMatrix();
    g.render();
    cam.up.set(0, 1, 0);
    return `size ${size.x.toFixed(0)} × ${size.y.toFixed(0)} (tall) × ${size.z.toFixed(0)} m`;
  }, view);
  await page.screenshot({ path: `${out}/${prefix}-${view}.png` });
  console.log(view, info);
}
console.log(errs.length ? errs : 'no errors');
await browser.close();
