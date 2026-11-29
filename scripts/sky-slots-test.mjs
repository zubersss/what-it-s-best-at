// The sky field's snapshots on the GPU (src/sky/skyField.js): the 'now' maps must be blended
// from the textures that hold the pair of snapshots round the clock, whatever arrived when.
// A snapshot once took its texture by its position in the list, numbered again at every
// arrival: the game drew f x the newer snapshot (an empty sky at the start of every two
// minutes) and nothing headless or in Node saw it, since Node blends the bytes themselves.
// Here the field runs with a renderer that only keeps count: which snapshot's bytes each
// texture was last written with, and which textures each blend read.
// Then the field with a worker that takes half a second a snapshot, as a phone's does: the maps
// must keep up with a clock at x60, x600 and x3600, forwards and backwards, and a jump of the
// clock must be seen as one (the new field faded in over two seconds, and only the pair round
// the new time asked for).
//   node scripts/sky-slots-test.mjs [--break reslot|slow|nojump]
// --break reslot numbers the slots again at every arrival, as it was: the check must fail.
// --break slow: the old lead (half a second of the clock's rate), one strip a frame, nothing asked ahead.
// --break nojump: the rate taken with the frame's own step in it before the jump test, as it was.
let wall = 0;
Object.defineProperty(globalThis, 'performance', { value: { now: () => wall }, configurable: true });
const { SkyField, SLOTS } = await import('../src/sky/skyField.js');
const { default: haven } = await import('../src/worlds/haven.js');

const BREAK = process.argv.includes('--break') ? process.argv[process.argv.indexOf('--break') + 1] : null;
let failed = 0;
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };

// a renderer that keeps count
function fakeRenderer(log) {
  let bound = null;
  const gl = {
    TEXTURE_2D: 1, RGBA8: 2, RG8: 3, RGBA: 4, RG: 5, UNSIGNED_BYTE: 6, NEAREST: 7, REPEAT: 8, CLAMP_TO_EDGE: 9,
    TEXTURE_MIN_FILTER: 10, TEXTURE_MAG_FILTER: 11, TEXTURE_WRAP_S: 12, TEXTURE_WRAP_T: 13,
    createTexture: () => ({ src: null, rows: 0 }), deleteTexture() {}, texStorage2D() {}, texParameteri() {},
    texSubImage2D(target, level, x, y, w, h, fmt, type, data) { bound.src = data; bound.rows = y + h; },
  };
  return {
    getContext: () => gl,
    state: { bindTexture(target, t) { bound = t; }, unbindTexture() { bound = null; } },
    setRenderTarget() {}, setScissorTest() {}, setScissor() {}, clear() {},
    render(quad) { const u = quad.material.uniforms; log.push([u.t0.value.sourceTexture, u.t1.value.sourceTexture, u.uF.value]); },
  };
}

const world = { ...haven, weather: { ...haven.weather, field: { width: 64 } } };
const log = [];
const field = new SkyField(fakeRenderer(log));
if (BREAK === 'reslot') {
  const take = field._take.bind(field);
  field._take = (t, snap) => { take(t, snap); field.slots.forEach((q, k) => { q.slot = k; }); };
}
field.setWorld(world, { preset: 'fair', origin: haven.scene.start });

// One frame: the clock at t; every blend of the frame must have read the pair's own bytes.
let blends = 0, wrong = 0, first = null, pairs = new Set();
function frame(t) {
  wall += 33; log.length = 0;
  field.update(t);
  if (!log.length) return;
  const [t0, t1] = field.pair, snaps = field.snaps, s0 = snaps.get(t0), s1 = snaps.get(t1);
  pairs.add(t0);
  for (const [a, b] of log) {
    blends++;
    const ok = s0 && s1 && [s0.A, s0.B, s0.C].includes(a.src) && [s1.A, s1.B, s1.C].includes(b.src) && a !== b;
    if (!ok) { wrong++; first = first ?? `at t = ${t.toFixed(0)} s (pair ${t0}, ${t1})`; }
  }
}
// forwards at 30 s a second for 25 minutes of the clock, back again, then two jumps
let t = 1890000;
for (let k = 0; k < 1500; k++) frame(t += 1);
check(pairs.size >= 10, `the clock ran forwards through ${pairs.size} pairs of snapshots`);
check(blends > 0 && wrong === 0, `forwards: every blend read the pair's own two snapshots (${blends} blends, ${wrong} wrong${first ? ', first ' + first : ''})`);
blends = wrong = 0; first = null; pairs = new Set();
for (let k = 0; k < 1500; k++) frame(t -= 1);
check(pairs.size >= 10 && blends > 0 && wrong === 0, `backwards through ${pairs.size} pairs: the same (${blends} blends, ${wrong} wrong${first ? ', first ' + first : ''})`);
blends = wrong = 0; first = null;
for (const jump of [36000, -90000]) { t += jump; for (let k = 0; k < 400; k++) frame(t += 1); }
check(blends > 0 && wrong === 0, `after two jumps of the clock: the same (${blends} blends, ${wrong} wrong${first ? ', first ' + first : ''})`);
check(field.slots.length <= SLOTS && new Set(field.slots.map((q) => q.slot)).size === field.slots.length, `no two held snapshots share a texture (${field.slots.map((q) => q.slot).join(', ')})`);

// ---- a worker that takes its time: fast clocks, and a jump ------------------------------------------
const MAKE = 500, FRAME = 1000 / 30;
const world2 = { ...haven };          // (the field at its own size: 40 strips a snapshot)
function slowField() {
  const lg = [], f = new SkyField(fakeRenderer(lg));
  if (BREAK === 'slow') f.faults.slow = true;
  if (BREAK === 'nojump') f.faults.rateFirst = true;
  f.setWorld(world2, { preset: 'fair', origin: haven.scene.start });
  const one = f.producer.snapshot(0), q = { pending: null, asked: [] };
  f.worker = { postMessage(m) { if (m.kind === 'snap') { q.pending = { t: m.t, due: wall + MAKE }; q.asked.push(m.t); } }, terminate() {} };
  const step = (t, rate) => {
    wall += FRAME; lg.length = 0;
    if (q.pending && wall >= q.pending.due) { const p = q.pending; q.pending = null; f._arrive(p.t, { ...one, t: p.t }); }
    f.update(t, rate);
    return lg.length > 0 && f.pair && f.pair[0] <= t && t <= f.pair[1];
  };
  return { f, q, step };
}
for (const rate of [60, 600, 3600, -600, -3600]) {
  const { f, q, step } = slowField();
  let t2 = 1890000, good = 0, n = 0, gap = 0, worst = 0;
  for (let k = 0; k < 30 * 36; k++) {
    const ok = step(t2 += rate * FRAME / 1000, rate);
    if (k < 30 * 6) continue;                    // (six seconds to begin with)
    n++; if (ok) { good++; gap = 0; } else { gap += FRAME / 1000; worst = Math.max(worst, gap); }
  }
  check(good / n > 0.9 && worst < 1.0, `the clock at x${rate} for half a minute: the maps are of the clock's own moment in ${(100 * good / n).toFixed(0)} % of frames (longest without: ${worst.toFixed(2)} s; ${q.asked.length} snapshots asked, a step of ${f._step()} s)`);
}
{
  const { f, q, step } = slowField();
  let t2 = 1890000;
  for (let k = 0; k < 30 * 8; k++) step(t2 += FRAME / 1000, 1);
  const before = q.asked.length;
  t2 += 7200;                                    // a bookmark two hours on
  let low = 1, firstBlend = null, full = null;
  for (let k = 0; k < 30 * 8; k++) {
    const ok = step(t2 += FRAME / 1000, 1);
    low = Math.min(low, f.fade);
    if (ok && firstBlend == null) firstBlend = wall;
    if (firstBlend != null && full == null && f.fade >= 1) full = wall;
  }
  const after = q.asked.slice(before), far = after.filter((x) => Math.abs(x - t2) > 600).length, took = full != null ? (full - firstBlend) / 1000 : NaN;
  check(low < 0.05 && took > 1.5 && took < 2.6, `a jump of two hours is seen as a jump: the new field fades in over ${Number.isFinite(took) ? took.toFixed(2) : '?'} s (from ${low.toFixed(2)})`);
  check(after.length >= 2 && after.length <= 4 && far === 0, `after it only the pair round the new time is asked for (${after.length} snapshots, ${far} of them far from the clock)`);
}
console.log(failed ? `${failed} FAILED` : 'all passed');
process.exit(failed ? 1 : 0);
