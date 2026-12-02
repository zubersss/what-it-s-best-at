// Replay: resolveDeform's spill walk keeps lo/hi from earlier passes (a higher level) when the level drops:
// a stretch of the cut beyond a ridge, not joined to the water at the final level, is flooded.
// A synthetic height source along the equator (the cut runs east from lon 0): ground g(m), a river at m 495..505.
import { resolveDeform, makeDeform } from '/home/user/what-it-s-best-at/src/terrain/height/deform.js';
const R = 250000;
const g = (m) => (m < 300 ? 100 : m < 400 ? 140 : m < 700 ? 105 : m < 800 ? 70 : 105);
const river = (m) => m >= 495 && m <= 505;
const mOf = (x, y) => Math.atan2(y, x) * R;
const hs = {
  radius: R, waterDepth: 0, flowE: 0, flowN: 0,
  height(x, y, z, mw) {
    const m = mOf(x, y);
    if (river(m)) { this.waterDepth = 1; this.flowE = 0; this.flowN = 1; return 100; }
    this.waterDepth = 0; this.flowE = 0; this.flowN = 0; return g(m);
  },
};
const world = { radius: R, terrain: { minAltitude: -100 } };
const L = 1000, a = [R, 0, 0], b = [R * Math.cos(L / R), R * Math.sin(L / R), 0];
const rec = resolveDeform(hs, { kind: 'cut', a, b, width: 20, depth: 50 }, world);
console.log('flood stretches [from, to, level, src]:', JSON.stringify(rec.flood.map((s) => s.map((v) => Math.round(v)))));
// the op at places along the cut's middle: the water there
const op = makeDeform(world); op.add(rec);
const at = (m) => {
  const t = m / R, x = Math.cos(t), y = Math.sin(t), z = 0;
  const c = { x, y, z, px: x * R, py: y * R, pz: 0, h: 0, slope: 0, minWL: 2, water: 0, flowE: 0, flowN: 0, dem: null, dug: 0, map: null };
  const s = hs.height(x, y, z, 2); c.water = hs.waterDepth; c.h = s; c.flowE = hs.flowE; c.flowN = hs.flowN;
  op(c); return { m, floor: +(c.h - c.water).toFixed(1), surface: +c.h.toFixed(1), water: +c.water.toFixed(1) };
};
for (const m of [150, 250, 350, 450, 500, 600, 750, 900]) console.log(JSON.stringify(at(m)));
console.log('--- across the join of the two stretches, every 2 m:');
const row = []; for (let m = 494; m <= 528; m += 2) { const r = at(m); row.push(`${m}:${r.surface}`); }
console.log(row.join('  '));
