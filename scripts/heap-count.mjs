// What a line of sight through the low cloud costs, counted by the shader itself in the real
// game (never a frame rate): the march compiled to count (CLOUD_READS: every read of the clouds'
// noise and of the field's maps adds one, and each pixel of the small picture hands back its
// reads and its steps), run twice at one view in one page: the heaps beyond 900 m as a surface
// (sky/heapHull.js), and marched in four slices as before (cloudVolume.hull = false). For each:
// the steps and the texture reads a line of sight makes over all the slices of the small picture,
// on average and at most, and how many sheets are laid over the main picture from it.
//   node scripts/heap-count.mjs [--distdir <build>] [--query "world=haven&shot=air3k"] [--size 880x412] [--dsf 1.25]
import { open, opt, flag } from './lib/browser.mjs';
import { HULL } from '../src/sky/heapHull.js';

const query = opt('query', 'world=haven&shot=air3k');
const size = (opt('size', '880x412').match(/^(\d+)x(\d+)$/) || [0, 880, 412]).slice(1).map(Number);
const { base, page, errors, goto, close } = await open({ dist: flag('dist'), width: size[0], height: size[1], dsf: +opt('dsf', 1.25) });
await goto(`${base}?${query}`);
await page.waitForFunction(() => window.__shotReady === true || window.__shotError, null, { timeout: 1500000, polling: 500 });

const res = await page.evaluate(() => {
  const a = window.__app, r = a.renderer, gl = r.getContext(), cv = a.cloudVolume;
  if (!cv.active) return { error: 'the cloud volume is not drawn at this view' };
  cv.march.defines.CLOUD_READS = 1; cv.march.needsUpdate = true;
  const half = (h) => { const s = (h & 0x8000) ? -1 : 1, e = (h >> 10) & 0x1f, f = h & 0x3ff; return e === 0 ? s * f * 5.9604644775390625e-8 : e === 31 ? (f ? NaN : s * Infinity) : s * Math.pow(2, e - 15) * (1 + f / 1024); };
  const readRT = (rt, w, h2) => {
    r.setRenderTarget(rt);
    const type = gl.getParameter(gl.IMPLEMENTATION_COLOR_READ_TYPE);
    let out;
    if (type === gl.FLOAT) { out = new Float32Array(w * h2 * 4); gl.readPixels(0, 0, w, h2, gl.RGBA, gl.FLOAT, out); }
    else { const u = new Uint16Array(w * h2 * 4); gl.readPixels(0, 0, w, h2, gl.RGBA, gl.HALF_FLOAT, u); out = new Float32Array(u.length); for (let i = 0; i < u.length; i++) out[i] = half(u[i]); }
    r.setRenderTarget(null);
    return out;
  };
  // the sheets laid over the main picture from the small one: counted at the renderer
  const run = (hull) => {
    cv.hull = hull;
    let marched = 0;
    const orig = cv.render.bind(cv);
    cv.render = (...rest) => { marched++; return orig(...rest); };
    a.sky.beforeScene({ renderer: r, post: a.post, rig: a.rig, worldRadius: a.world.radius, time: 0, treesWanted: false });
    cv.render = orig;
    const w = cv.tw, h = cv.th, buf = readRT(cv.target, w, h);
    const COLS = 4, ROWS = 2, tw = w / COLS, th = h / ROWS;
    let lines = 0, cloud = 0, steps = 0, reads = 0, mostR = 0, mostS = 0, whole = 0, counted = 0;
    const bySlice = [];
    for (let s = 0; s < COLS * ROWS; s++) bySlice.push({ slice: s, pixels: 0, steps: 0, reads: 0 });
    for (let y = 0; y < th; y++) for (let x = 0; x < tw; x++) {
      let n = 0, rd = 0, any = false;
      for (let s = 0; s < COLS * ROWS; s++) {
        const col = Math.floor(s / ROWS), row = s % ROWS, i = ((row * th + y) * w + col * tw + x) * 4;
        const st = buf[i + 1], all = buf[i + 3];
        if (!(st > 0) && !(all > 0)) continue;
        counted++; if (Math.abs(st - Math.round(st)) < 1e-3) whole++;
        n += st; rd += all; if (buf[i + 2] > 0.3) any = true;
        bySlice[s].pixels++; bySlice[s].steps += st; bySlice[s].reads += all;
      }
      lines++; steps += n; reads += rd; if (any) cloud++;
      if (rd > mostR) mostR = rd;
      if (n > mostS) mostS = n;
    }
    // the sheets: draw calls of the lay, counted by wrapping the renderer for one lay
    let sheets = 0;
    const rr = r.render.bind(r);
    r.render = (...rest) => { sheets++; };
    try { cv.lay(1, 1e6, a.rig); } catch (e) { sheets = -1; }
    r.render = rr;
    return { hull: cv.hullNow, wet: [0, 1, 2].map((j) => cv._wetIn(j)), marched, lines, cloud, steps: steps / lines, reads: reads / lines, mostR, mostS, whole, counted, sheets, bySlice: bySlice.filter((b) => b.pixels > 0).map((b) => ({ slice: b.slice, pixels: b.pixels, steps: +(b.steps / b.pixels).toFixed(1), reads: +(b.reads / b.pixels).toFixed(1) })) };
  };
  const surface = run(true), march = run(false);
  cv.hull = true;
  delete cv.march.defines.CLOUD_READS; cv.march.needsUpdate = true;
  return { surface, march };
});
if (res.error) { console.log(res.error); await close(); process.exit(1); }
let bad = 0;
for (const [name, v] of [['the heaps as a surface', res.surface], ['the heaps marched as before', res.march]]) {
  console.log(`${name}: ${v.lines} lines of sight (${(100 * v.cloud / v.lines).toFixed(0)} % on cloud): ${v.steps.toFixed(1)} steps and ${v.reads.toFixed(1)} texture reads a line on average, ${Math.round(v.mostS)} steps and ${Math.round(v.mostR)} reads at most; ${v.sheets} sheets laid over the main picture`);
  console.log('   by slice of the small picture (pixels that did any work, their mean steps, their mean reads): ' + v.bySlice.map((b) => `${b.slice}: ${b.pixels}, ${b.steps}, ${b.reads}`).join(' | '));
  if (!(v.marched >= 1) || !(v.counted > 0) || v.whole !== v.counted) { console.log(`FAIL the counting shader did not hand back counts (${v.marched} marches, ${v.whole} of ${v.counted} whole)`); bad++; }
}
if (res.surface.hull !== true || res.march.hull !== false) { console.log('FAIL the switch did not take'); bad++; }
// (THE MARCH AS IT WAS, before it was found to make every ray's steps twice where no storm cell
// stood on the ray, scripts/heap-hull-test.mjs --break twice: this march's own count, twice over)
console.log(`the march as it was before its double steps were mended: about ${(2 * res.march.steps).toFixed(0)} steps and ${(2 * res.march.reads).toFixed(0)} texture reads a line`);
// the surface may read more than the MENDED march by a quarter (its search for the hull), never more than the march as it was.
// THE SHEETS LAID over the main picture: the surface's own, the two slices of the first 900 m, and
// for each of the three slices behind it that a deck, a storm cell or rain can stand in, that
// slice's sheet and the part of the surface in its distances after it (and one part more for what is
// nearer than the nearest such slice). So: 3 on a fair day, 4 to 7 with one or two such slices, and 8 with all three, where the march lays 6 whatever the
// weather. The two more are passes that read the small picture and throw the pixel away; whether
// they cost anything is the phone's to say (the benchmark's row heaps-march).
if (!(res.surface.reads < 1.25 * res.march.reads)) { console.log(`FAIL the surface reads over a quarter more than the mended march (${res.surface.reads.toFixed(1)} against ${res.march.reads.toFixed(1)} a line)`); bad++; }
// (the near slices marched before the surface: those of cloudVolume.js SLICE_Z [0, 300, 900, ...] that
// begin under HULL.NEAR: two while it was 900 m, one since it is 300)
const nearN = [0, 300, 900, 2400, 5000, 9000].indexOf(HULL.NEAR);
const wetN = res.surface.wet.filter(Boolean).length, due = wetN === 0 ? nearN + 1 : nearN + 2 * wetN + (res.surface.wet[0] ? 0 : 1);
console.log(`slices behind the surface that may hold a deck, a cell or rain here: ${wetN} of 3 (${res.surface.wet.join(', ')}); sheets due ${due}, laid ${res.surface.sheets}; the march lays ${res.march.sheets}`);
if (res.surface.sheets !== due) { console.log(`FAIL the surface lays ${res.surface.sheets} sheets over the main picture where ${due} are due`); bad++; }
if (errors.length) { console.log('PAGE ERRORS: ' + errors.slice(0, 3).join(' | ')); bad++; }
console.log(bad ? `heap-count: ${bad} FAILED` : 'heap-count: the surface is within its count');
await close();
process.exit(bad ? 1 : 0);
