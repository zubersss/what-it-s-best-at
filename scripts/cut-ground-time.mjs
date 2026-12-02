// How long the ground a sword's cut changes takes to be drawn (docs/briefs/sword-cut.md, point 3): the
// real game in play mode at a place, one cast at the reticle, and from the moment its deformation is
// handed to the terrain (Terrain.deform) to the moment the last drawn patch it touched has been built
// again and landed (Terrain.deformStats): the patches, the workers' building in ms (fair on any
// machine: it is JavaScript), the frames it took and the wall time here (not fair: software WebGL makes
// each frame long). The phone's time is about the workers' ms over its CONFIG.WORKERS workers, times
// how much slower its cores are than this machine's, plus a frame or two to land the set.
//   node scripts/cut-ground-time.mjs --distdir <frozen build> [--query "lat=..&lon=..&alt=.."] [--cast sword.3] [--charge 0.6] [--settle 60]
import { open, opt } from './lib/browser.mjs';

const [W, H] = opt('size', '880x412').split('x').map(Number);
const spec = opt('cast', 'sword.3'), charge = +opt('charge', '0.6'), settle = +opt('settle', 60);
const { base, page, goto, close } = await open({ dist: !!opt('distdir', null), touch: true, width: W, height: H, dsf: +opt('dsf', '0.5') });
await goto(`${base}?world=haven&hud=1${opt('query', '') ? '&' + opt('query', '') : ''}`);
await page.waitForFunction(() => window.__app && window.__app.loaded, null, { timeout: 600000 });
await page.waitForSelector('#start button.primary:not([disabled])', { timeout: 600000 });
await page.click('#start button.primary', { noWaitAfter: true, timeout: 240000 });
const t0 = Date.now();
while (Date.now() - t0 < settle * 1000) await page.waitForTimeout(2000);
// (the ground at rest first: nothing being built)
for (let k = 0; k < 120; k++) { if (await page.evaluate(() => window.__app.terrain.workers.busy === 0 && !window.__app.terrain.deformBusy)) break; await page.waitForTimeout(1000); }
const [pid, n] = spec.split('.');
const before = await page.evaluate(() => ({ frame: window.__app.frameCount, agl: Math.round(window.__app.rig.agl) }));
await page.evaluate(([pid, n, c]) => { window.__castAt = performance.now(); window.__app.powers.cast(pid, +n, c); }, [pid, n, charge]);
// (the deformation is handed over when the ability strikes: the qi at once, the cleave after its rise and fall)
let st = null;
const tw = Date.now();
while (Date.now() - tw < 900000) {
  st = await page.evaluate(() => { const t = window.__app.terrain, s = t.deformStats; return s ? { ...s, since: s.at - window.__castAt, busy: t.deformBusy, pending: t.deformPending, inFlight: t.deformInFlight, ready: t.readyDeform.length, frame: window.__app.frameCount } : null; });
  if (st && st.since >= 0 && st.landed >= 0) break;
  await page.waitForTimeout(500);
}
const workers = await page.evaluate(() => window.__app.terrain.workers.count ?? window.__app.terrain.workers.workers?.length ?? 3);
console.log(`${spec} at ${charge}, ${before.agl} m over the ground (${opt('query', 'the opening view')}):`);
if (!st || st.landed < 0) console.log('  did not land in 15 minutes', JSON.stringify(st));
else {
  console.log(`  ${st.drawn} drawn patches touched; ${st.built} built again in ${st.ms.toFixed(0)} ms of the workers' time (${(st.ms / Math.max(1, st.built)).toFixed(0)} ms a patch)`);
  console.log(`  landed ${st.frames} frames after the strike; here ${st.landed.toFixed(0)} ms (software WebGL frames); the strike ${st.since.toFixed(0)} ms after the cast`);
  console.log(`  the phone, as a guess: ${(st.ms / workers).toFixed(0)} ms of building over ${workers} workers (at this machine's speed a core), plus a frame or two to land`);
}
await close();
