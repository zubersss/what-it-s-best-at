// The figure is shaded by the very texel the ground under it is: the atlas read back from the
// GPU at the figure's feet against G.uWeather.x, which the figure, the near rocks, the lander,
// the leaves, the dust and the grass within 30 m are lit through. (Before this package that
// number was 1 on a world without Earth's weather maps: the figure stood in full Sun inside a
// cloud's shadow.) Run it against a build: node scripts/cloud-shade-probe.mjs <distdir> "<query>" --distdir <distdir> (exit 1: more than 0.05 apart)
import { open } from './lib/browser.mjs';
import { SHADE, shadeCrispJS } from '../src/sky/cloudShade.js';

const Q = process.argv[3] || '';
const { base, page, goto, close } = await open({ dist: true, width: 440, height: 206 });
await goto(`${base}?world=haven&shot=ledge&hero=1&heropose=stand&${Q}`);
await page.waitForTimeout(90000);
const got = await page.evaluate(() => {
  const app = window.__app, sh = app.terrain.shared, r = app.renderer;
  const t = app.sky?.treeShade?.target || app.treeShade?.target;
  const out = { weather: Array.from(sh.uWeather.value.toArray()), pos: app.rig.pos.toArray(), onFoot: !!app.rig.onFoot };
  if (!t || !sh.uShadeA) return { ...out, old: true };
  const N = 256, buf = new Uint8Array(N * N * 4);
  r.readRenderTargetPixels(t, 0, 512, N, N, buf);
  const u = (n) => Array.from(sh[n].value.toArray());
  const feet = app.rig.onFoot ? app.rig.feet.toArray() : app.rig.pos.toArray();
  return { ...out, bytes: Array.from(buf), feet, uShadeA: u('uShadeA'), uShadeE: u('uShadeE'), uShadeN: u('uShadeN'), uShadeCam: u('uShadeCam'), uShadeSun: u('uShadeSun') };
});
await close();
if (got.old) {
  console.log(`the build without the atlas: the figure is lit through uWeather.x = ${got.weather[0].toFixed(3)} (and the sky's share ${got.weather[1].toFixed(3)})`);
  process.exit(0);
}
// the atlas at the figure's feet: along the Sun to the reference sphere, then into the near window
const Rs = got.uShadeCam[3], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const p = got.feet, s = got.uShadeSun.slice(0, 3);
const b2 = dot(p, s), disc = b2 * b2 - (dot(p, p) - Rs * Rs);
const tt = Math.sqrt(Math.max(disc, 0)) - b2, q = p.map((x, i) => x + s[i] * tt);
const d = q.map((x) => x / Rs), ka = dot(d, got.uShadeA), k = Rs / ka;
const fx = (dot(d, got.uShadeE) * k - got.uShadeE[3]) / SHADE.NEAR_STEP, fy = (dot(d, got.uShadeN) * k - got.uShadeN[3]) / SHADE.NEAR_STEP;
// bilinear, as the shader reads it
const at = (i, j) => got.bytes[(Math.min(255, Math.max(0, j)) * 256 + Math.min(255, Math.max(0, i))) * 4] / 255;
const i0 = Math.floor(fx), j0 = Math.floor(fy), ax = fx - i0, ay = fy - j0;
const raw = (at(i0, j0) * (1 - ax) + at(i0 + 1, j0) * ax) * (1 - ay) + (at(i0, j0 + 1) * (1 - ax) + at(i0 + 1, j0 + 1) * ax) * ay;
const sun = 1 - got.uShadeSun[3] * shadeCrispJS(raw);
const off = Math.abs(sun - got.weather[0]);
console.log(`the figure stands at texel ${fx.toFixed(1)}, ${fy.toFixed(1)} of the near window`);
console.log(`  the atlas there: the Sun's share ${sun.toFixed(3)} (raw ${raw.toFixed(3)})`);
console.log(`  uWeather.x, which the figure is lit through: ${got.weather[0].toFixed(3)} (the sky's share ${got.weather[1].toFixed(3)})`);
console.log(off <= 0.05 ? `ok: within ${off.toFixed(4)} of the ground's own texel` : `FAIL: ${off.toFixed(4)} apart`);
process.exit(off <= 0.05 ? 0 : 1);
