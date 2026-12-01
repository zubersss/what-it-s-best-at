// What a cast of a power hands the GPU to draw: one page load at a view, then each cast in turn
// (the powers' effects cleared between them), and for each the layers of its particles, shapes and
// thrown things over every pixel (src/perf/overdraw.js: a phone pays for big puffs in these
// layers), with seconds a frame on software WebGL before and with the cast (a COUNT OF WORK for
// comparing, never a frame rate).
//   node scripts/cast-cost.mjs --distdir <frozen build> [--query "pitch=-18"] [--casts fire.4@3,gravity.4@4]
//        [--size 880x412] [--dsf 1] [--frames 3] [--seconds 600] [--out dir]
// A cast is <power>.<1..4>@<age s>[:<charge>]: cast at the reticle at full charge (or that charge)
// and its clock run on to that age. Prints one line a cast; exits 1 if a cast could not be made.
import { open, opt } from './lib/browser.mjs';
import { png } from './lib/png.mjs';
import { mkdir, writeFile } from 'node:fs/promises';

const [W, H] = opt('size', '880x412').split('x').map(Number);
const out = opt('out', null), N = +opt('frames', '3');
const casts = opt('casts', 'wind.4@3,fire.3@4,fire.4@3,gravity.2@3,gravity.4@4,sword.2@3,sword.4@2').split(',');
if (out) await mkdir(out, { recursive: true });
const { base, page, errors, goto, close } = await open({ dist: true, width: W, height: H, dsf: +opt('dsf', '1') });
await goto(`${base}?world=haven&shot=${opt('shot', 'ledge')}&hero=1&${opt('query', '')}`);
const frame = () => page.evaluate(() => window.__stats?.frame ?? 0);
const waitFrames = async (n) => { const f0 = await frame(), t0 = Date.now(); while ((await frame()) < f0 + n) { await page.waitForTimeout(300); if (Date.now() - t0 > 900000) break; } return (Date.now() - t0) / 1000 / Math.max(1, (await frame()) - f0); };
const t0 = Date.now();
while (Date.now() - t0 < +opt('seconds', 600) * 1000) { await page.waitForTimeout(3000); if (await page.evaluate(() => window.__shotReady === true || !!window.__shotError)) break; }
console.log(`ready=${await page.evaluate(() => window.__shotReady === true)} after ${((Date.now() - t0) / 1000).toFixed(0)} s, ${W} x ${H}`);
await waitFrames(1);
console.log(`nothing cast: ${(await waitFrames(N)).toFixed(2)} s a frame`);
let failed = false;
for (const spec of casts) {
  const [what, rest] = spec.split('@'), [age, charge] = (rest || '2').split(':').map(Number), [pid, n] = what.split('.');
  const made = await page.evaluate(({ pid, n, age, charge }) => {
    const app = window.__app, p = app.powers, rig = app.rig, keys = { down: () => false, hit: () => false, up: () => false, lost: () => false };
    p.clearEffects();
    const a = p.cast(pid, n, charge || 1, rig);
    if (!a) return null;
    const STEP = 1 / 30;
    if (a.def.hold) { for (let t = 0; t < Math.min(age, a.def.maxHold || 6); t += STEP) { a.hold(STEP, p._cast(rig, a.def, charge || 1)); p._step(STEP, keys, rig, false); } a.release(p._cast(rig, a.def, charge || 1)); }
    else for (let t = 0; t < age; t += STEP) p._step(STEP, keys, rig, false);
    return { dist: Math.round(p.aim?.dist ?? -1), particles: p.particles.alive || 0, fx: p.fx.stats(), debris: p.debris.count || 0 };
  }, { pid, n, age, charge });
  if (!made) { console.log(`${spec}: no cast`); failed = true; continue; }
  await waitFrames(2);
  const parts = [];
  for (const part of ['particles', 'fx', 'debris']) {
    const r = await page.evaluate((part) => { const r = window.__app.overdraw(part); if (r.layers) r.layers = Array.from(r.layers); return r; }, part);
    if (r.error) { parts.push(`${part} ${r.error}`); continue; }
    parts.push(`${part} ${r.mean.toFixed(2)} a pixel (${(r.covered * 100).toFixed(0)} % covered, ${r.meanCovered.toFixed(1)} there, ${r.max}${r.max >= 255 ? '+' : ''} at most, ${r.triangles} tris)`);
    if (out && r.mean > 0) { const img = new Uint8Array(r.width * r.height * 3); for (let i = 0; i < r.layers.length; i++) { const v = Math.min(255, r.layers[i] * 8); img[i * 3] = img[i * 3 + 1] = img[i * 3 + 2] = v; } await writeFile(`${out}/${spec.replace(/[@:]/g, '_')}_${part}.png`, png(r.width, r.height, img)); }
  }
  const s = await waitFrames(N);
  console.log(`${spec} (aim ${made.dist} m; ${made.particles} particles, shapes ${JSON.stringify(made.fx)}, ${made.debris} thrown): ${s.toFixed(2)} s a frame | ${parts.join(' | ')}`);
}
await page.evaluate(() => window.__app.powers.clearEffects());
await waitFrames(1);
console.log(`cleared again: ${(await waitFrames(N)).toFixed(2)} s a frame`);
if (errors.length) console.log('PAGE ERRORS: ' + errors.slice(0, 4).join(' | '));
await close();
process.exit(failed ? 1 : 0);
