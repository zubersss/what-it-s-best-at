// Grass tables after two cuts in a row (src/life/grass.js _restale/_askWorkers, the ASKED state), with the
// real Grass over grass-damage-test's made-up land: a worker job sent before the second cut reached the
// workers, answered after the grass looked at that cut. (A worker answers what it knew when the job
// reached it: the stand-in pool works each job out when it is sent and hands the answer back later.)
// From the cold review of 2026-12-02 (its replay, made a check): the late answer must not leave the
// entries at the first cut's height.   node scripts/grass-race-test.mjs [--break newer]
import * as THREE from 'three';
import { Grass } from '../src/life/grass.js';
import { grassJob } from '../src/life/grassSample.js';

const R = 250000, lat0 = 0.35, lon0 = 1.1;
const en = (d) => { const la = Math.asin(d[2] / Math.hypot(d[0], d[1], d[2])), lo = Math.atan2(d[1], d[0]); return [(lo - lon0) * R * Math.cos(lat0), (la - lat0) * R]; };
const land = (e, n) => 20 * Math.sin(e / 70) * Math.cos(n / 55) + 0.4 * Math.sin(e / 3.1 + n / 2.3);
const pointAt = (e, n, h) => { const la = lat0 + n / R, lo = lon0 + e / (R * Math.cos(la)); return [Math.cos(la) * Math.cos(lo) * (R + h), Math.cos(la) * Math.sin(lo) * (R + h), Math.sin(la) * (R + h)]; };
const craters = [];
const hs = {
  radius: R, waterDepth: 0, baseSlope: 0.05,
  height(x, y, z) { const [e, n] = en([x, y, z]); let h = land(e, n); for (const c of craters) { const d = Math.hypot(e - c.e, n - c.n); if (d < c.r) h -= c.depth * (1 - (d / c.r) ** 2); } return h; },
  coverAt() { return 10; },
};
const shared = { uGrassWave: { value: new THREE.Vector4() }, uGrassTone: { value: new THREE.Vector4() }, uWind: { value: new THREE.Vector4(0.6, 0.8, 0, 4) } };
const held = [];       // jobs in flight: their answers, worked out when sent
let answerNow = false;
const workers = {
  get idle() { return answerNow ? 1 : held.length < 4 ? 1 : 0; },
  run(m) { if (m.type !== 'grass') return new Promise(() => {}); const ans = grassJob(hs, gr.flowerTable, m); return new Promise((res) => held.push(() => res(ans))); },
};
const terrain = {
  shared, hs, coverSerial: 1, ringSerial: 1, tiles: { busy: false }, workers, epoch: 1, radius: R, deformSerial: 0, deformBusy: false,
  deformedSince(serial, c, r) { for (let k = serial; k < craters.length; k++) { const p = craters[k].at; if (Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]) < craters[k].r + r) return true; } return false; },
};
const rig = { agl: 1.7, pos: new THREE.Vector3(...pointAt(0, 0, land(0, 0) + 1.7)), localUp: [0, 0, 1] };
const renderer = { getDrawingBufferSize: (v) => v.set(1100, 515), initTexture() {} };
const gr = new Grass(terrain, shared.uWind);
// (--break newer: the answer's own test of a newer cut asks about a place far away, as if it were not there)
if (process.argv.includes('--break')) gr._placeOf = () => [0, 0, 0];
gr.setWorld({ life: { grass: { below: 80, mid: 220 } }, surface: {} });

gr.eager = true; gr.update(rig, 1 / 30, renderer); gr.update(rig, 1 / 30, renderer); gr.eager = false;
const flush = async () => { while (held.length) { held.shift()(); await Promise.resolve(); await Promise.resolve(); } };

// the first cut: a crater 20 m east of the eye
craters.push({ e: 20, n: 4, r: 9, depth: 4, at: pointAt(20, 4, land(20, 4)) }); terrain.deformSerial = 1;
gr.update(rig, 1 / 30, renderer);                        // restale; the job goes to a worker
const inFlight = held.length;
// the second cut, at the same place, before that job is answered; its ground is not on screen (deformBusy false)
craters.push({ e: 20, n: 4, r: 9, depth: 6, at: pointAt(20, 4, land(20, 4)) }); terrain.deformSerial = 2;
gr.update(rig, 1 / 30, renderer);                        // the grass looks at the second cut now
await flush();                                           // the first job's answer arrives
answerNow = true;
for (let f = 0; f < 120; f++) { gr.update(rig, 1 / 30, renderer); await flush(); }
const T = gr.tables.near;
let inside = 0, wrong = 0, worst = 0;
for (let s = 0; s < T.n * T.n; s++) {
  if (T.held[s * 2] === 0x7fffffff) continue;
  const i = T.held[s * 2], j = T.held[s * 2 + 1], x = i * T.cell - gr.origin[0], y = j * T.cell - gr.origin[1], A = gr.anchor, e = gr._e, n = gr._n;
  const d = [A.x + e[0] * x + n[0] * y, A.y + e[1] * x + n[1] * y, A.z + e[2] * x + n[2] * y], l = Math.hypot(...d), u = [d[0] / l, d[1] / l, d[2] / l];
  const [pe, pn] = en(u); if (Math.hypot(pe - 20, pn - 4) > 8) continue;
  inside++; const dh = Math.abs(T.data[s * 4] - hs.height(...u)); if (dh > 0.01) { wrong++; worst = Math.max(worst, dh); }
}
const ok = inFlight > 0 && inside > 20 && wrong === 0;
console.log(`${ok ? 'ok  ' : 'FAIL'} jobs in flight when the second cut came: ${inFlight}; after 120 more frames, ${wrong} of the ${inside} near-table entries in the crater hold a height up to ${worst.toFixed(2)} m off the ground (asked ${gr.answered}, restaled ${gr.restaled}, busy ${gr.busy})`);

process.exit(ok ? 0 : 1);
