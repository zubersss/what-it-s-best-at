// The field's snapshots on the GPU (src/sky/skyField.js), without a browser, in a second:
//   node scripts/sky-slots-test.mjs [--break renumber|oldest]
//
// The field keeps three snapshots, each in textures of its own, and blends the pair round the
// clock on the GPU. A replay with a stand-in GL that remembers which snapshot's bytes each
// texture holds, and a stand-in worker that answers a few frames later (as a real one does).
// Promises: at every blend, the two textures read hold exactly the pair's two snapshots,
//   1. with the clock as it passes (x1), 2. at x60, 3. running backwards at x60,
//   4. after a jump of an hour back and the clock going on;
//   and the field keeps up: a blend in at least 70 % of the frames (a backwards clock that let go
//   of the snapshot it needed next froze the field).
// (The review of 2026-11-25 found the newest snapshot written over the one before and the
// other of the pair read from a texture never written: the whole field pulsed from nothing to
// full every 120 s, and no test in Node saw it, since without a worker both come at once.)
// Fails (exit 1) on a broken promise; --break puts the old fault back to see a check fail.
import { SkyField } from '../src/sky/skyField.js';

const BREAK = (() => { const i = process.argv.indexOf('--break'); return i > 0 ? process.argv[i + 1] : null; })();

const world = { radius: 250000, dayHours: 24, weather: { field: { width: 16, height: 8 }, epoch: '2024-06-01T00:00:00Z' }, scene: { start: { lat: 40, lon: 10 } } };
let texId = 0, bound = null;
const written = new Map();
const gl = {
  TEXTURE_2D: 1, RGBA8: 2, RG8: 3, RGBA: 4, RG: 5, UNSIGNED_BYTE: 6, NEAREST: 7, REPEAT: 8, CLAMP_TO_EDGE: 9, TEXTURE_MIN_FILTER: 10, TEXTURE_MAG_FILTER: 11, TEXTURE_WRAP_S: 12, TEXTURE_WRAP_T: 13, LINEAR: 14,
  createTexture() { return { id: ++texId }; }, texStorage2D() {}, texParameteri() {}, deleteTexture() {}, pixelStorei() {},
  texSubImage2D(target, lvl, x, y, w, h, f, ty, data) { written.set(bound.id, data.__t); },
};
const reads = [];
const idOf = (tx) => tx?.sourceTexture?.id ?? tx?.image?.id;
const renderer = {
  getContext: () => gl, state: { bindTexture: (_, t) => { bound = t; }, unbindTexture() { bound = null; } },
  setRenderTarget() {}, setScissorTest() {}, setScissor() {}, clear() {}, initTexture() {},
  render(quad) { const u = quad.material.uniforms; if (u.t0 && u.t1) reads.push([written.get(idOf(u.t0.value)), written.get(idOf(u.t1.value))]); },
};
const queue = [];
globalThis.Worker = class { constructor() { this.onmessage = null; } postMessage(m) { if (m.kind === 'snap') queue.push(m); } terminate() {} };

let failed = 0;
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };

function run(name, steps) {
  written.clear(); queue.length = 0;
  const f = new SkyField(renderer);
  if (BREAK === 'renumber') { const take = f._take.bind(f); f._take = (t, s) => { take(t, s); f.slots.forEach((q, k) => { q.slot = k; }); }; }
  if (BREAK === 'oldest') { const take = f._take.bind(f); f._take = (t, s) => { const keep = f.lastT; f.lastT = 1e12; take(t, s); f.lastT = keep; }; }   // (the oldest goes, as before)
  f.setWorld(world, { preset: 'fair' });
  const deliver = () => {
    const m = queue.shift(); if (!m) return;
    const s = f.producer.snapshot(m.t);
    for (const k of ['A', 'B', 'C']) s[k].__t = m.t;
    f.worker.onmessage({ data: { kind: 'snap', id: m.id, t: m.t, s } });
  };
  let t = 100000, blends = 0, bad = 0, firstBad = '', frames = 0;
  for (const [n, dt, jump] of steps) {
    if (jump) t += jump;
    for (let i = 0; i < n; i++) {
      if (i % 3 === 0) deliver();
      frames += 1;
      reads.length = 0;
      f.update(t);
      for (const r of reads) {
        blends++;
        const want = f.pair ? [f.pair[0], f.pair[1]] : null;
        if (!want || r[0] !== want[0] || r[1] !== want[1]) { bad++; if (!firstBad) firstBad = `t ${t.toFixed(0)}: read ${JSON.stringify(r)}, pair ${JSON.stringify(want)}, slots ${f.slots.map((s) => `${s.t}@${s.slot}`).join(' ')}`; }
      }
      t += dt;
    }
  }
  // (and the field keeps up: a pair ready in most frames, not frozen waiting for a snapshot it let go)
  check(blends >= 0.7 * frames && bad === 0, `${name}: ${blends} blends in ${frames} frames, ${bad} read a texture not holding the pair's snapshot${firstBad ? ' (first: ' + firstBad + ')' : ''}`);
}

run('the clock as it passes (x1)', [[9000, 1 / 30]]);
run('x60', [[1200, 2]]);
run('backwards at x60', [[1200, -2]]);
run('an hour back, then on at x60', [[300, 2], [600, 2, -3600]]);

if (failed) { console.log(`sky-slots-test: ${failed} failed`); process.exit(1); }
console.log('sky-slots-test: all passed');
