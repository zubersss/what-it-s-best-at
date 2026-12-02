// What drawing the damage map costs the page, without a browser (seconds): the marks of a few sword
// casts (a wide band with ragged edges, a lattice, a disc) drawn whole in screenshot mode, timed, with
// the bytes allocated meanwhile (the garbage collector's work). For before/after numbers of a change to
// the map's drawing; the same machine, the same run.
//   node --expose-gc scripts/damage-draw-bench.mjs [--runs 5] [--module ../src/powers/<a copy of damageMap.js>.js]
import { Scars } from '../src/powers/scars.js';
const modPath = process.argv.includes('--module') ? process.argv[process.argv.indexOf('--module') + 1] : '../src/powers/damageMap.js';
const { DamageMap } = await import(modPath);
import { latLonToDir } from '../src/core/ephemeris.js';

const runs = +(process.argv[process.argv.indexOf('--runs') + 1] || 5) || 5;
const R = 250000, world = { id: 'test', radius: R, terrain: { maxAltitude: 6000, minAltitude: -100 } };
const u = latLonToDir(-30, 40); let ex = -u[1], ey = u[0]; const el = Math.hypot(ex, ey); ex /= el; ey /= el;
const e = [ex, ey, 0], n = [-u[2] * ey, u[2] * ex, u[0] * ey - u[1] * ex];
const hs = { waterDepth: 0, height() { return 200 + 0; } };
const G = (x, y) => { const p = [u[0] * R + e[0] * x + n[0] * y, u[1] * R + e[1] * x + n[1] * y, u[2] * R + e[2] * x + n[2] * y], l = Math.hypot(...p); return p.map((c) => c / l * (R + 200)); };
const rig = { pos: (() => { const p = G(0, 0), l = Math.hypot(...p); return { x: p[0] / l * (l + 2), y: p[1] / l * (l + 2), z: p[2] / l * (l + 2) }; })() };
const times = [], bytes = [];
const sc = new Scars(); sc.setWorld('test');
const dm = new DamageMap(null, sc, hs); dm.setWorld(world, hs);
for (let r = 0; r < runs; r++) {
  sc.clear?.(); dm._allDirty();
  sc.clock = 0;
  sc.mark({ shape: 'capsule', a: G(-200, -300), b: G(600, 4500), r: 400, gone: 1, cut: 1, edge: 8 });
  sc.mark({ shape: 'capsule', a: G(-900, 200), b: G(3000, 900), r: 60, gone: 1, edge: 4 });
  sc.mark({ shape: 'lattice', at: G(300, -600), r: 250, spacing: 18, width: 3, angle: 0.4, gone: 1, edge: 3 });
  sc.mark({ shape: 'disc', at: G(-500, 700), r: 180, burn: 1, lean: { mode: 'out', amount: 1 }, edge: 6 });
  global.gc?.();
  const m0 = process.memoryUsage().heapUsed, t0 = performance.now();
  dm.update(rig, 0.1 + r, true); dm.update(rig, 0.1 + r, true);
  times.push(performance.now() - t0); bytes.push(process.memoryUsage().heapUsed - m0);
}
const order = times.map((t) => t.toFixed(0)).join(" "); times.sort((a, b) => a - b);
console.log(`damage map drawn whole (the same map drawn again, every tile): ${times.map((t) => t.toFixed(0)).join(' ')} ms (middle ${times[runs >> 1].toFixed(0)}); heap grew ${(Math.max(...bytes) / 1e6).toFixed(1)} MB at most (without a collection between)`);
