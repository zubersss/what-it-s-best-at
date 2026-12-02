// The ground's shape as the powers leave it (terrain/height/deform.js, terrain/terrain.js,
// terrain/chunkWorker.js, terrain/chunkBuilder.js; docs/briefs/powers.md, section 6.C), without a
// browser (about a minute):
//   node scripts/deform-test.mjs [--break hash|widen|flood|worker|touch|set|corridor|order]
// Checks, on Haven:
//  A. an empty list changes nothing (heights, water, flow, slope, the shadow rays' ceiling: bit for
//     bit, against a height source without the op), nor does a deformation anywhere it does not reach;
//  B. each kind's profile (crater, bowl, pit, cut, plane, lattice) and the floor it never goes under;
//  C. water: a river cut through goes dry, the sea and a lake keep their surface and deepen, a pit
//     inland stays dry even under the sea's level, a crater dug beside the sea floods to its level,
//     a cut from the sea is a flooded inlet where its floor lies under the sea and dry beyond;
//  D. no aliasing: a cut's cross-section and a crater's volume are the same on a coarse patch as on
//     a fine one, and a coarse patch's samples never step over a narrow cut;
//  E. the large-scale slope stays continuous across a rim and a cut's wall;
//  F. the spatial hash finds every deformation from every cell it reaches, and a patch's prepared
//     list gives the same heights as the hash;
//  G. the page and a worker (the real chunkWorker.js, told by messages) build the same ground, as
//     deformations are added, beyond the pool (the oldest springs back) and when the list is set;
//  H. the terrain (the real Terrain's code over a stand-in pool of 64 patches, the worker answering
//     its jobs in order): the patches a crater changes are the ones built again, nothing else much,
//     they land in one frame, and afterwards every patch's ground and baked shadow is what a fresh
//     build gives (no patch missed, no shadow down-Sun left as it was); deformedSince answers;
//  I. the rims raise the shadow rays' ceiling; the floor rule keeps inside the air's tables;
//  J. builds of one patch that land out of order leave the one asked for last; a crater faded at a
//     far patch's detail does not have the patch's shadow baked again.
// --break: one fault put in, to see a check fail (hash: a cell forgets a deformation; widen: cuts
// are not widened on coarse patches; flood: nothing floods; worker: one message is not sent;
// touch: the terrain's test of what a deformation touches is too narrow; set: patches land as they
// come; corridor: no shadow baked again down-Sun; order: a build lands whenever it comes, newer or not).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BREAK = process.argv.includes('--break') ? process.argv[process.argv.indexOf('--break') + 1] : null;
// (the terrain's clock, a frame at a time, in part H; real time elsewhere)
const realPerf = globalThis.performance; let frameClock = false, nowMs = 0;
Object.defineProperty(globalThis, 'performance', { value: { now: () => (frameClock ? nowMs : realPerf.now()) }, configurable: true });
// (the real worker, in this process: its replies come back here)
let reply = null;
globalThis.self = { postMessage: (m) => { reply = m; } };
await import('../src/terrain/chunkWorker.js');
const toWorker = (m) => { reply = null; self.onmessage({ data: structuredClone(m) }); if (reply?.type === 'error') throw new Error(reply.message); return reply; };

const { getWorld } = await import('../src/worlds/index.js');
const { loadWorld } = await import('./lib/loadWorld.mjs');
const { createHeightSource } = await import('../src/terrain/height/heightSource.js');
const { resolveDeform, plainDeform, floorOf, compileDeform, reachAt } = await import('../src/terrain/height/deform.js');
const { madeWorldOf } = await import('./lib/madeCover.mjs');
const { mosaicWater } = await import('../src/terrain/tiles/hydrology.js');
const { ChunkBuilder } = await import('../src/terrain/chunkBuilder.js');
const { ShadowBaker } = await import('../src/terrain/shadowBake.js');
const { Terrain } = await import('../src/terrain/terrain.js');
const { Node } = await import('../src/terrain/quadtree.js');
const { dirToFace } = await import('../src/terrain/cubeSphere.js');
const { CONFIG } = await import('../src/config.js');
const { FLOOR_MIN } = await import('../src/powers/powerDefs.js');
const { POOL } = await import('../src/powers/scars.js');

const haven = getWorld('haven'), R = haven.radius, RAD = Math.PI / 180;
const { rasters } = await loadWorld('haven');
const cfg = { GRID: CONFIG.GRID, NORMAL_RES: CONFIG.NORMAL_RES, SHADOW_RES: CONFIG.SHADOW_RES };
let failed = 0;
const check = (name, ok, more = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${more ? ': ' + more : ''}`); if (!ok) failed++; };
const t00 = realPerf.now(), lap = (s) => console.log(`  (${s}: ${((realPerf.now() - t00) / 1000).toFixed(1)} s)`);

// --- places --------------------------------------------------------------------------------
const dirOf = (lat, lon) => { const a = lat * RAD, b = lon * RAD; return [Math.cos(a) * Math.cos(b), Math.cos(a) * Math.sin(b), Math.sin(a)]; };
const frameAt = (u) => { let e = [-u[1], u[0], 0]; const l = Math.hypot(e[0], e[1]) || 1; e = [e[0] / l, e[1] / l, 0]; return { e, n: [u[1] * e[2] - u[2] * e[1], u[2] * e[0] - u[0] * e[2], u[0] * e[1] - u[1] * e[0]] }; };
// (the unit direction e metres east and n metres north of u, along the ground)
const off = (u, e, n) => { const f = frameAt(u), x = u[0] + (f.e[0] * e + f.n[0] * n) / R, y = u[1] + (f.e[1] * e + f.n[1] * n) / R, z = u[2] + (f.e[2] * e + f.n[2] * n) / R, l = Math.hypot(x, y, z); return [x / l, y / l, z / l]; };
const pt = (u, h = 0) => [u[0] * (R + h), u[1] * (R + h), u[2] * (R + h)];
const plain = (opts) => createHeightSource(haven, rasters, null, opts);
let seed = 4242; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
const sample = (hs, u, mw) => { const h = hs.height(u[0], u[1], u[2], mw); return { h, w: hs.waterDepth, fe: hs.flowE, fn: hs.flowN, s: hs.baseSlope, nw: hs.nearWater }; };

// Haven's rivers and lakes round a place, by the tile worker's own path (as scripts/lib/havenWater.mjs,
// with the made world's lakes: scripts/lib/madeCover.mjs reads them).
const mw = madeWorldOf(haven), rain = new Uint8Array(fs.readFileSync(path.join(ROOT, 'public', haven.terrain.tiles.hydrology.rain)));
function ringsAt(lat, lon) {
  const out = []; let coarse = null;
  haven.terrain.tiles.elevation.rings.forEach((r) => {
    const n = 2 ** r.zoom, la = Math.max(-1.48, Math.min(1.48, lat * RAD)), mercY = Math.log(Math.tan(Math.PI / 4 + la / 2));
    const l = lon > 180 ? lon - 360 : lon, fx = ((l / 360 + 0.5) % 1 + 1) % 1 * n, fy = (1 - mercY / Math.PI) / 2 * n;
    const zoom = r.zoom, tx = Math.round(fx - 2), ty = Math.max(0, Math.min(n - 4, Math.round(fy - 2))), W = 1024;
    const h = mw.elevation(zoom, tx, ty, 4), g = mw.grid(zoom, tx, ty);
    const cell = 2 * Math.PI * R / (256 * n) * Math.cos(Math.atan(Math.sinh(Math.PI * (1 - 2 * (ty + 2) / n))));
    const m = mosaicWater({ zoom, tx, ty, hydrology: { minFlow: r.minFlow ?? 1 } }, h, W, cell, { rain, lakes: (x, y) => mw.lakeAt(g.lonOf(x), g.latOf(y)), coarse, join: true });
    coarse = m.mine;
    out.push({ data: new Int16Array(W * W), width: W, height: W, zoom, tx, ty, waterOnly: true, water: m.packed });
  });
  return out;
}
const withRings = (hs, rings) => { rings.forEach((r, slot) => hs.setRing(slot, r)); return hs; };

const START = dirOf(haven.scene.start.lat, haven.scene.start.lon);

// ===== A. an empty list changes nothing =====================================================
{
  const site = [-58.68, 26.80], rings = ringsAt(...site);
  const ref = withRings(plain({ noDeform: true }), rings), hs = withRings(plain(), rings);
  const mws = [0.02, 0.5, 4, 40, 400, 4000];
  const pts = []; for (let i = 0; i < 3000; i++) pts.push([dirOf(site[0] + (rnd() - 0.5) * 0.6, site[1] + (rnd() - 0.5) * 1.2), mws[i % mws.length]]);
  for (let i = 0; i < 600; i++) { const z = rnd() * 2 - 1, a = rnd() * 2 * Math.PI, c = Math.sqrt(1 - z * z); pts.push([[c * Math.cos(a), c * Math.sin(a), z], mws[i % mws.length]]); }
  const same = (a, b) => Object.is(a.h, b.h) && Object.is(a.w, b.w) && Object.is(a.fe, b.fe) && Object.is(a.fn, b.fn) && Object.is(a.s, b.s) && Object.is(a.nw, b.nw);
  const diff = (hsx) => { let d = 0, water = 0; for (const [u, m] of pts) { const a = sample(ref, u, m), b = sample(hsx, u, m); if (a.w > 0) water++; if (!same(a, b)) d++; } return { d, water }; };
  let r = diff(hs);
  let ceil = 0; for (let i = 0; i < 200; i++) { const u = pts[i][0]; if (!Object.is(ref.ceilingAt(...u), hs.ceilingAt(...u))) ceil++; }
  check(`A1 an empty list: ${pts.length} places at 6 details (${r.water} in water) the same to the last bit, and the ceiling at 200`, r.d === 0 && ceil === 0 && r.water > 50, `${r.d} differ, ${ceil} ceilings differ`);
  // a deformation on the far side of the world: nothing here changes, nor in a prepared patch
  const far = dirOf(-site[0], site[1] + 180);
  hs.addDeform({ kind: 'crater', at: pt(far), radius: 300, depth: 80, rim: 20, flood: null, low: 0 });
  hs.addDeform({ kind: 'cut', a: pt(off(far, -3000, 0)), b: pt(off(far, 3000, 0)), width: 100, depth: 200, flood: null, low: 0 });
  r = diff(hs);
  let prep = 0; hs.prepare(...dirOf(...site), 20000); for (let i = 0; i < 400; i++) { const [u, m] = pts[i]; const a = sample(ref, u, m), b = sample(hs, u, m); if (!same(a, b)) prep++; } hs.release();
  check(`A2 with deformations elsewhere: the same places the same to the last bit (prepared or not)`, r.d === 0 && prep === 0, `${r.d} + ${prep} differ`);
  lap('A');
}

// ===== B. each kind's profile and the floor ==================================================
{
  const base = plain(), hs = plain(), u0 = START;
  const g0 = base.height(...u0, 0.5);
  const d = (u, mw = 0.5) => hs.height(...u, mw) - base.height(...u, mw);
  // crater
  hs.setDeforms([{ kind: 'crater', at: pt(u0, g0), radius: 60, depth: 20, rim: 4, flood: null, low: 0 }]);
  let rimMax = -1e9, rimMin = 1e9, beyond = 0;
  for (let a = 0; a < 32; a++) { const ca = Math.cos(a / 32 * 2 * Math.PI), sa = Math.sin(a / 32 * 2 * Math.PI), v = d(off(u0, ca * 60, sa * 60)); rimMax = Math.max(rimMax, v); rimMin = Math.min(rimMin, v); beyond += Math.abs(d(off(u0, ca * 60 * 2.2 * 1.08, sa * 60 * 2.2 * 1.08))); }
  check('B1 a crater: its depth in the middle, its rim raised all round, nothing beyond its reach', Math.abs(d(u0) + 20) < 1e-6 && rimMax > 3 && rimMax < 4.1 && rimMin > 0.3 && beyond === 0, `middle ${d(u0).toFixed(3)}, rim ${rimMin.toFixed(2)}..${rimMax.toFixed(2)}, beyond ${beyond}`);
  // bowl
  hs.setDeforms([{ kind: 'bowl', at: pt(u0, g0), radius: 80, depth: 25, rim: 5, flood: null, low: 0 }]);
  const half = d(off(u0, 40, 0)), rb = []; for (let a = 0; a < 64; a++) rb.push(d(off(u0, Math.cos(a / 64 * 2 * Math.PI) * 88, Math.sin(a / 64 * 2 * Math.PI) * 88)));
  const broken = rb.filter((v) => v < 0.3).length, raised = rb.filter((v) => v > 2).length;
  check('B2 a bowl: (1 - t^2)^2 deep, its rim raised in places and broken in others, nothing beyond 1.5 radii', Math.abs(d(u0) + 25) < 1e-6 && Math.abs(half + 25 * 0.5625) < 1e-6 && broken > 3 && raised > 3 && d(off(u0, 125, 0)) === 0, `middle ${d(u0).toFixed(2)}, half way ${half.toFixed(3)}, rim: ${raised} raised, ${broken} broken of 64`);
  // pit
  hs.setDeforms([{ kind: 'pit', at: pt(u0, g0), radius: 20, depth: 40, flood: null, low: 0 }]);
  const pm = d(u0), pw = (hs.height(...off(u0, 18, 0), 0.5), hs.baseSlope);
  check('B3 a pit: about its depth over its floor, walls steeper than 45 degrees, nothing past its edge', pm < -36 && pm > -44 && d(off(u0, 10, 0)) < -36 && pw > 1 && d(off(u0, 20.5, 0)) === 0, `floor ${pm.toFixed(2)}, wall slope ${pw.toFixed(2)}`);
  // cut
  const ca = off(u0, -200, 0), cb = off(u0, 200, 0);
  hs.setDeforms([{ kind: 'cut', a: pt(ca), b: pt(cb), width: 12, depth: 30, flood: null, low: 0 }]);
  const cw = (hs.height(...off(u0, 0, 5.5), 0.5), hs.baseSlope);
  check('B4 a cut: its depth along its middle, nothing past its walls, its ends rising to the ground, steep walls', Math.abs(d(u0) + 30) < 1e-6 && Math.abs(d(off(u0, 120, 2)) + 30) < 1e-6 && d(off(u0, 0, 6.1)) === 0 && Math.abs(d(off(u0, -199.5, 0))) < 1 && d(off(u0, -201, 0)) === 0 && cw > 2, `middle ${d(u0).toFixed(3)}, wall slope ${cw.toFixed(1)}, end ${d(off(u0, -199.5, 0)).toFixed(3)}`);
  // cut with a floor
  hs.setDeforms([{ kind: 'cut', a: pt(ca), b: pt(cb), width: 12, depth: 300, floor: g0 - 10, flood: null, low: 0 }]);
  check('B5 a cut down to a floor: the ground above it taken down to it, no deeper', Math.abs(hs.height(...u0, 0.5) - (g0 - 10)) < 0.05, `${(hs.height(...u0, 0.5) - g0).toFixed(3)} m`);
  // plane: horizontal through a place on a slope; uphill shaved to it, downhill as it was
  { const f = frameAt(u0); let best = null; for (let a = 0; a < 16; a++) { const e = Math.cos(a / 16 * 2 * Math.PI), n = Math.sin(a / 16 * 2 * Math.PI), v = base.height(...off(u0, e * 30, n * 30), 0.5) - g0; if (!best || v > best.v) best = { e, n, v }; }
    const up = (k) => off(u0, best.e * k, best.n * k), n = u0, dd = R + g0;
    hs.setDeforms([{ kind: 'plane', a: pt(up(-80)), b: pt(up(80)), span: 60, n, d: dd, shave: 12, flood: null, low: 0 }]);
    const at = (k) => { const u = up(k), hp = dd / (u[0] * n[0] + u[1] * n[1] + u[2] * n[2]) - R, old = base.height(...u, 0.5), now = hs.height(...u, 0.5); return { hp, old, now }; };
    let shaved = 0, kept = 0, capped = 0, n1 = 0, n2 = 0, n3 = 0;
    for (let k = -50; k <= 50; k += 2.5) { const q = at(k); if (q.old <= q.hp) { n2++; if (Math.abs(q.now - q.old) < 1e-6) kept++; } else if (q.old - q.hp < 12) { n1++; if (Math.abs(q.now - q.hp) < 1e-6) shaved++; } else { n3++; if (Math.abs(q.now - (q.old - 12)) < 1e-6) capped++; } }
    check('B6 a plane: ground above it shaved down to it (at most `shave`), ground under it as it was', n1 > 3 && n2 > 3 && shaved === n1 && kept === n2 && capped === n3, `${shaved}/${n1} shaved to it, ${kept}/${n2} under it kept, ${capped}/${n3} shaved by the most; uphill ${best.v.toFixed(1)} m in 30 m`);
    void f;
  }
  // lattice
  hs.setDeforms([{ kind: 'lattice', at: pt(u0, g0), radius: 200, spacing: 20, width: 4, depth: 10, angle: 0, flood: null, low: 0 }]);
  let sum = 0, n = 0, onLine = 0, between = 0;
  for (let y = -60; y < 60; y += 1) for (let x = -60; x < 60; x += 1) { const v = d(off(u0, x + 0.5, y + 0.5)); sum += v; n++; }      // (six whole spacings each way)
  for (let k = -3; k <= 3; k++) { const v = d(off(u0, k * 20, 7)); if (v <= -6 + 1e-9 && v >= -10 - 1e-9) onLine++; if (d(off(u0, k * 20 + 10, 10)) === 0) between++; }
  const it = compileDeform({ kind: 'lattice', at: pt(u0, g0), radius: 200, spacing: 20, width: 4, depth: 10, angle: 0 }, R, floorOf(haven));
  check('B7 a lattice: its gashes 6 to 10 m deep on its lines, nothing between them, its mean what it says', onLine === 7 && between === 7 && Math.abs(sum / n + 10 * it.mean) < 10 * it.mean * 0.1, `${onLine}/7 on a line, ${between}/7 between, mean ${(sum / n).toFixed(3)} against ${(-10 * it.mean).toFixed(3)}`);
  // a lattice of wide gashes (Myriad Swords at full charge: 14 m every 30 m) is whole at full detail
  hs.setDeforms([{ kind: 'lattice', at: pt(u0, g0), radius: 400, spacing: 30, width: 14, depth: 40, angle: 0, flood: null, low: 0 }]);
  let wOn = 0, wOff = 0;
  for (let k = -3; k <= 3; k++) { const v = d(off(u0, k * 30, 15)); if (v <= -24 + 1e-6 && v >= -40 - 1e-6) wOn++; if (d(off(u0, k * 30 + 15, 15)) === 0) wOff++; }
  check('B7b a lattice of wide gashes (14 m every 30 m): whole at full detail, nothing between its gashes', wOn === 7 && wOff === 7, `${wOn}/7 on a line, ${wOff}/7 between`);
  // the floor
  const deep ={ kind: 'crater', at: pt(u0, g0), radius: 500, depth: 3000, rim: 0 };
  resolveDeform(hs, deep, haven); hs.setDeforms([deep]);
  check(`B8 the floor: a crater 3 km deep on ground ${g0.toFixed(0)} m up stops at ${floorOf(haven)} m (FLOOR_MIN ${FLOOR_MIN}), and says so (low)`, Math.abs(hs.height(...u0, 0.5) - floorOf(haven)) < 1e-9 && floorOf(haven) === FLOOR_MIN && deep.low === floorOf(haven) && hs.waterDepth === 0, `${hs.height(...u0, 0.5).toFixed(2)} m, low ${deep.low}, water ${hs.waterDepth}`);
  lap('B');
}

// ===== C. water ==============================================================================
const breakFlood = (hs) => { if (BREAK === 'flood') hs.setDeforms(hs.deforms.map((r) => ({ ...r, flood: null }))); };
{
  // a river: cut across it
  const site = [-58.68, 26.80], rings = ringsAt(...site), hs = withRings(plain(), rings), base = withRings(plain(), rings);
  let river = null;
  for (let j = 0; j < 300 && !river; j++) for (let i = 0; i < 300; i++) { const u = dirOf(site[0] + (j - 150) * 0.002, site[1] + (i - 150) * 0.004); base.height(...u, 0.5); if (base.waterDepth > 0.1 && (base.flowE || base.flowN)) { river = u; break; } }
  if (!river) check('C1 a river found to cut', false);
  else {
    const h = base.height(...river, 0.5), bed = h - base.waterDepth, fe = base.flowE, fn = base.flowN, f = frameAt(river), fl = Math.hypot(fe, fn);
    // (across the river: at right angles to its flow)
    const ax = -fn / fl, an = fe / fl, a = off(river, ax * 40, an * 40), b = off(river, -ax * 40, -an * 40);
    const rec = { kind: 'cut', a: pt(a), b: pt(b), width: 20, depth: 15 }; resolveDeform(hs, rec, haven); hs.addDeform(rec);
    const now = hs.height(...river, 0.5), w = hs.waterDepth;
    // (since 2026-12-02 the river runs into the cut and fills it to where it spills: the water there is
    // still and stands at the record's level, under the river's surface; with no stretch, dry)
    const L = Array.isArray(rec.flood) ? Math.max(...rec.flood.map((q) => q[2])) : null;
    const ok = hs.flowE === 0 && hs.flowN === 0 && Math.abs(now - w - (bed - 15)) < 0.5 && (L == null ? w === 0 : Math.abs(now - L) < 0.5 && L <= h + 0.01);
    check('C1 a river cut through: its flow stops, the bed dug, the cut filled to where it spills (or dry)', ok, `water ${w.toFixed(2)}, flow ${hs.flowE},${hs.flowN}, the bed ${(now - w - bed).toFixed(2)} m from the old, its surface ${now.toFixed(2)} m against the level ${L?.toFixed(2)} (the river's ${h.toFixed(2)})`);
    void f;
  }
  lap('C1');
}
{
  // a lake (Longwater): its surface kept, its water deeper
  const site = [-10.999, 249.772], rings = ringsAt(...site), hs = withRings(plain(), rings), base = withRings(plain(), rings);
  const u = dirOf(...site), s0 = base.height(...u, 0.5), w0 = base.waterDepth;
  const rec = { kind: 'crater', at: pt(u, s0), radius: 150, depth: 30, rim: 5 }; resolveDeform(hs, rec, haven); hs.addDeform(rec);
  const s1 = hs.height(...u, 0.5), w1 = hs.waterDepth;
  check('C2 a lake keeps its surface and deepens', w0 > 10 && s1 === s0 && Math.abs(w1 - (w0 + 30)) < 1e-6 && rec.flood === s0, `surface ${s0} -> ${s1}, depth ${w0.toFixed(2)} -> ${w1.toFixed(2)}, flood ${rec.flood}`);
  lap('C2');
}
{
  // the sea, by the east shore: find the shore
  const hs = plain(), base = plain(), lat = 18.501;
  let shore = null;
  for (let lon = 133.30; lon < 133.42; lon += 0.0002) { base.height(...dirOf(lat, lon), 0.5); if (base.waterDepth > 0) { shore = lon; break; } }
  const kLon = 1 / (R * RAD * Math.cos(lat * RAD));
  const sea = dirOf(lat, shore + 300 * kLon), s0 = base.height(...sea, 0.5), w0 = base.waterDepth;
  // in the sea
  { const rec = { kind: 'crater', at: pt(sea), radius: 40, depth: 12, rim: 2 }; resolveDeform(hs, rec, haven); hs.setDeforms([rec]);
    const s1 = hs.height(...sea, 0.5), w1 = hs.waterDepth;
    check('C3 the sea keeps its surface and deepens', s1 === s0 && Math.abs(w1 - (w0 + 12)) < 1e-6, `surface ${s0} -> ${s1}, depth ${w0.toFixed(2)} -> ${w1.toFixed(2)}`); }
  // dug beside the sea, reaching it: floods to its level; the same 500 m inland: a dry pit under the sea's level
  { const land = dirOf(lat, shore - 30 * kLon), g = base.height(...land, 0.5);
    const rec = { kind: 'crater', at: pt(land), radius: 60, depth: 25, rim: 2 }; resolveDeform(hs, rec, haven); hs.setDeforms([rec]); breakFlood(hs);
    let wet = 0, under = 0, level = 0;
    for (let k = -50; k <= 20; k += 2) { const u = dirOf(lat, shore + (k - 30) * kLon); const h = hs.height(...u, 0.5); if (h - hs.waterDepth < -0.5 && base.height(...u, 0.5) > 0 && base.waterDepth === 0) { under++; if (hs.waterDepth > 0.5) { wet++; level = Math.max(level, Math.abs(h)); } } }
    check('C4 a crater dug beside the sea floods to its level where it was dug under it', rec.flood === 0 && under > 5 && wet === under && level < 1e-9, `flood ${rec.flood}, ${wet}/${under} dug places under the sea's level are water at ${level}; the shore ${g.toFixed(1)} m up`);
    const inland = dirOf(lat, shore - 500 * kLon), gi = base.height(...inland, 0.5);
    const rec2 = { kind: 'crater', at: pt(inland), radius: 40, depth: gi + 25, rim: 0 }; resolveDeform(hs, rec2, haven); hs.setDeforms([rec2]);
    const hi = hs.height(...inland, 0.5);
    check('C5 a pit inland stays dry, even under the sea\'s level', rec2.flood === null && hi < -10 && hs.waterDepth === 0, `${hi.toFixed(1)} m, water ${hs.waterDepth}, ground before ${gi.toFixed(1)} m`); }
  // a cut from the sea inland: an inlet where its floor is under the sea's level, dry beyond
  { const a = dirOf(lat, shore + 150 * kLon), b = dirOf(lat, shore - 3000 * kLon);
    const rec = { kind: 'cut', a: pt(a), b: pt(b), width: 40, depth: 40 }; resolveDeform(hs, rec, haven); hs.setDeforms([rec]); breakFlood(hs);
    let inlet = 0, dryUnder = 0, dryAbove = 0, last = null;
    for (let k = 0; k <= 3000; k += 25) { const u = dirOf(lat, shore - k * kLon), g = base.height(...u, 0.5), h = hs.height(...u, 0.5), w = hs.waterDepth;
      if (g - 40 < -1 && w > 0.5 && Math.abs(h) < 1e-9) { inlet++; last = k; } else if (g - 40 < -1 && w === 0) dryUnder++; else if (g - 40 > 1 && w === 0) dryAbove++; }
    check('C6 a cut from the sea: a flooded inlet while its floor lies under the sea\'s level, dry where it rises over it', Array.isArray(rec.flood) && inlet > 3 && dryAbove > 10 && dryUnder <= 2, `${inlet} places of inlet (to ${last} m in), ${dryAbove} dry above the level, ${dryUnder} dry under it; stretches ${JSON.stringify(rec.flood?.map((s) => s.map((v) => Math.round(v))))}`); }
  lap('C3-6');
}

// ===== D. no aliasing: the same cross-section and volume on coarse patches ===================
{
  const base = plain(), hs = plain(), u0 = START, g0 = base.height(...u0, 0.5);
  hs.setDeforms([{ kind: 'cut', a: pt(off(u0, -300, 0)), b: pt(off(u0, 300, 0)), width: 6, depth: 20, flood: null, low: 0 }]);
  if (BREAK === 'widen') for (const it of hs.deformOp.items) it.smax = 1.0001;        // (no widening: a cut too narrow for the patch fades out)
  const across = (mw, step) => { let s = 0; for (let y = -80; y <= 80; y += step) s += (hs.height(...off(u0, 10, y), mw) - base.height(...off(u0, 10, y), mw)) * step; return s; };
  const fine = across(0.5, 0.05), mid = across(10, 0.1), coarse = across(30, 0.25), gone = across(300, 1);
  check('D1 a cut 6 m wide: its cross-section the same on patches of 0.5, 10 and 30 m detail (widened 3.75 times); faded out where it would be widened past 8 times (300 m)', Math.abs(mid / fine - 1) < 0.02 && Math.abs(coarse / fine - 1) < 0.02 && gone === 0, `${fine.toFixed(1)}, ${mid.toFixed(1)}, ${coarse.toFixed(1)}, ${gone.toFixed(1)} m2`);
  // a patch's samples (half the detail apart, at any offset) never step over it
  let missed = 0; for (let k = 0; k < 40; k++) { const o = rnd() * 15, mwc = 30; let low = 0; for (let y = -60 + o; y <= 60; y += mwc / 2) low = Math.min(low, hs.height(...off(u0, 10, y), mwc) - base.height(...off(u0, 10, y), mwc)); if (low > -1) missed++; }
  check('D2 a coarse patch\'s samples (15 m apart) never step over a 6 m cut', missed === 0, `${missed} of 40 rows of samples missed it`);
  // a crater's volume
  hs.setDeforms([{ kind: 'crater', at: pt(u0, g0), radius: 10, depth: 4, rim: 0.6, flood: null, low: 0 }]);
  const vol = (mw, step) => { let s = 0; for (let y = -70; y <= 70; y += step) for (let x = -70; x <= 70; x += step) s += (hs.height(...off(u0, x, y), mw) - base.height(...off(u0, x, y), mw)) * step * step; return s; };
  const v1 = vol(0.5, 0.5), v2 = vol(40, 1);
  check('D3 a crater 10 m across: its volume the same on a patch of 40 m detail as of 0.5 m', Math.abs(v2 / v1 - 1) < 0.05, `${v1.toFixed(0)} against ${v2.toFixed(0)} m3`);
  // a lattice too fine for the patch: its mean
  hs.setDeforms([{ kind: 'lattice', at: pt(u0, g0), radius: 300, spacing: 12, width: 3, depth: 8, angle: 0.4, flood: null, low: 0 }]);
  const mean = (mw, step) => { let s = 0, n = 0; for (let y = -150; y < 150; y += step) for (let x = -150; x < 150; x += step) { s += hs.height(...off(u0, x + step / 2, y + step / 2), mw) - base.height(...off(u0, x + step / 2, y + step / 2), mw); n++; } return s / n; };
  const m1 = mean(0.5, 0.5), m2 = mean(60, 5);
  check('D4 a lattice too fine for a patch is its mean there', Math.abs(m2 / m1 - 1) < 0.1, `${m1.toFixed(3)} against ${m2.toFixed(3)} m`);
  lap('D');
}

// ===== E. the slope stays continuous ===========================================================
{
  const hs = plain(), base = plain(), u0 = START, g0 = base.height(...u0, 0.5);
  hs.setDeforms([{ kind: 'crater', at: pt(u0, g0), radius: 60, depth: 20, rim: 4, flood: null, low: 0 }, { kind: 'cut', a: pt(off(u0, 100, -200)), b: pt(off(u0, 100, 200)), width: 20, depth: 30, flood: null, low: 0 }, { kind: 'bowl', at: pt(off(u0, -300, 0)), radius: 80, depth: 20, rim: 6, flood: null, low: 0 }]);
  // (a step is what stays when the samples close in: at the five largest changes between samples
  // 5 cm apart, sampled again 0.5 mm apart, a continuous slope changes a hundred times less)
  const slopeAt = (x) => (hs.height(...off(u0, x, 3), 0.5), hs.baseSlope);
  const jumps = [];
  let prev = slopeAt(-420);
  for (let x = -419.95; x <= 160; x += 0.05) { const s = slopeAt(x); jumps.push([Math.abs(s - prev), x]); prev = s; }
  jumps.sort((a, b) => b[0] - a[0]);
  let worst = 0, at = 0;
  for (const [j, x] of jumps.slice(0, 5)) { let fine = 0, p = slopeAt(x - 0.05); for (let y = x - 0.05 + 0.0005; y <= x + 1e-9; y += 0.0005) { const s = slopeAt(y); fine = Math.max(fine, Math.abs(s - p)); p = s; } const k = fine / Math.max(1e-9, j); if (k > worst) { worst = k; at = x; } }
  check('E1 the large-scale slope across a bowl, a crater and a cut is continuous: no step stays when the samples close in', worst < 0.1, `the largest change 5 cm apart (${jumps[0][0].toFixed(3)}) shrinks to ${(worst * 100).toFixed(1)} % of itself 0.5 mm apart (at ${at.toFixed(2)} m)`);
}

// ===== F. the spatial hash and the prepared lists ==============================================
{
  const hs = plain(), u0 = START, list = [];
  for (let i = 0; i < 60; i++) {
    const e = (rnd() - 0.5) * 40000, n = (rnd() - 0.5) * 40000, u = off(u0, e, n), k = i % 6, size = Math.exp(Math.log(2) + rnd() * Math.log(1500));
    const dir = rnd() * Math.PI, len = size * (2 + rnd() * 20);
    const a = pt(off(u, -Math.cos(dir) * len / 2, -Math.sin(dir) * len / 2)), b = pt(off(u, Math.cos(dir) * len / 2, Math.sin(dir) * len / 2));
    list.push([{ kind: 'crater', at: pt(u), radius: size, depth: size * 0.3, rim: size * 0.05 }, { kind: 'bowl', at: pt(u), radius: size, depth: size * 0.2, rim: size * 0.04 }, { kind: 'pit', at: pt(u), radius: size, depth: size * 0.5 },
      { kind: 'cut', a, b, width: size * 0.2, depth: size * 0.5 }, { kind: 'plane', a, b, span: size, n: u, d: R + 900, shave: 50 }, { kind: 'lattice', at: pt(u), radius: size * 2, spacing: 20, width: 4, depth: 10, angle: rnd() }][k]);
  }
  for (const r of list) { r.flood = null; r.low = 0; }
  // (the op itself: its compiled items and the cells)
  const { makeDeform } = await import('../src/terrain/height/deform.js');
  const op = makeDeform(haven); op.set(list);
  const core = (it) => (it.len !== undefined ? [it.mx, it.my, it.mz] : [it.qx, it.qy, it.qz]);
  if (BREAK === 'hash') { let k = 0; for (const it of op.items) { if (k++ % 3) continue; const [x, y, z] = core(it), arr = op.listAt(x, y, z, 0), i = arr.indexOf(it); if (i >= 0) arr.splice(i, 1); } }
  // every cell a deformation can reach holds it: at each of the three levels, as far as it reaches at
  // any detail up to that level's (the coarsest: as far as it ever reaches); places every quarter cell over that
  let asked = 0, missing = 0;
  for (const it of op.items) for (const [reach, mw, S] of [[it.reach[0], 0, op.sizes[0]], [it.reach[1], op.levels[0] * 2, op.sizes[1]], [it.reach[2], op.levels[1] * 2, op.sizes[2]]]) {
    const step = S / 4, len = it.len || 0, seg = it.len !== undefined;
    for (let s = -reach; s <= len + reach + 1e-6; s += Math.min(step, Math.max(1, (len + 2 * reach) / 4))) for (let c = -reach; c <= reach + 1e-6; c += Math.min(step, Math.max(1, reach / 2))) {
      let u;
      if (seg) { const t = s / R, cs = Math.cos(t), sn = Math.sin(t); u = [it.ax * cs + it.tx * sn + it.nx * c / R, it.ay * cs + it.ty * sn + it.ny * c / R, it.az * cs + it.tz * sn + it.nz * c / R]; }
      else { const f = frameAt([it.ux, it.uy, it.uz]); u = [it.ux + (f.e[0] * s + f.n[0] * c) / R, it.uy + (f.e[1] * s + f.n[1] * c) / R, it.uz + (f.e[2] * s + f.n[2] * c) / R]; }
      const l = Math.hypot(...u); u = u.map((v) => v / l);
      // (only within its reach of the core: a disc, or a strip with round ends)
      const o2 = seg ? (s < 0 ? -s : s > len ? s - len : 0) : s;
      if (Math.hypot(o2, c) > reach) continue;
      asked++;
      if (!op.listAt(u[0] * R, u[1] * R, u[2] * R, mw).includes(it)) missing++;
    }
  }
  check(`F1 the hashes: every cell within a deformation's reach holds it, at each level of detail (${asked} places round 60 deformations of every kind, 2 m to 3 km)`, missing === 0 && asked > 5000, `${missing} missing; ${op.cellCount} cells`);
  // a patch's prepared list: the same heights as the hash
  const hs2 = plain(); hs.setDeforms(list); hs2.setDeforms(list);
  let differ = 0, n = 0;
  for (let p = 0; p < 30; p++) {
    const c = off(u0, (rnd() - 0.5) * 30000, (rnd() - 0.5) * 30000), rho = [50, 500, 3000][p % 3];
    hs.prepare(...c, rho);
    for (let i = 0; i < 100; i++) { const u = off(c, (rnd() - 0.5) * rho * 1.3, (rnd() - 0.5) * rho * 1.3), m = [0.5, 8, 60][i % 3]; const a = sample(hs, u, m), b = sample(hs2, u, m); n++; if (!Object.is(a.h, b.h) || !Object.is(a.s, b.s) || !Object.is(a.w, b.w)) differ++; }
    hs.release();
  }
  check(`F2 a patch's prepared list gives the same heights as the hash (${n} places)`, differ === 0, `${differ} differ`);
  // cost: a sample among 60 deformations, against none
  const t0 = realPerf.now(); for (let i = 0; i < 40000; i++) { const u = off(u0, (i % 200) * 100 - 10000, Math.floor(i / 200) * 100 - 10000); hs2.height(...u, 0.5); } const tA = realPerf.now() - t0;
  hs2.setDeforms([]); const t1 = realPerf.now(); for (let i = 0; i < 40000; i++) { const u = off(u0, (i % 200) * 100 - 10000, Math.floor(i / 200) * 100 - 10000); hs2.height(...u, 0.5); } const tB = realPerf.now() - t1;
  console.log(`  (a sample: ${(tA * 25).toFixed(0)} ns among 60 deformations, ${(tB * 25).toFixed(0)} ns with none; ${op.cellCount} cells hold them)`);
  lap('F');
}

// ===== G. the page and a worker agree ==========================================================
const initWorker = () => toWorker({ type: 'init', world: haven, rasters: rasters.map((r) => ({ ...r, data: undefined, buffer: r.data.slice().buffer })), cfg });
const SUN = (() => { const f = frameAt(START), e = 12 * RAD; return [START[0] * Math.sin(e) + Math.cos(e) * (f.e[0] * 0.6 + f.n[0] * 0.8), START[1] * Math.sin(e) + Math.cos(e) * (f.e[1] * 0.6 + f.n[1] * 0.8), START[2] * Math.sin(e) + Math.cos(e) * (f.e[2] * 0.6 + f.n[2] * 0.8)]; })();
const SUNHALF = 0.00465;
const nodeAt = (u, level) => { const ab = [0, 0]; for (let f = 0; f < 6; f++) if (dirToFace(f, u[0], u[1], u[2], ab) && Math.abs(ab[0]) <= 1 && Math.abs(ab[1]) <= 1) { const k = 1 << level; return { face: f, level, ix: Math.min(k - 1, Math.floor((ab[0] + 1) / 2 * k)), iy: Math.min(k - 1, Math.floor((ab[1] + 1) / 2 * k)) }; } };
{
  initWorker();
  const page = plain(), baker = new ShadowBaker(page, cfg, haven), builder = new ChunkBuilder(page, cfg, baker);
  const u0 = START, g0 = page.height(...u0, 0.5), recs = [];
  const tell = (m, k) => { if (BREAK === 'worker' && k === 2) return; toWorker(m); };
  const recsAt = [[0, 0, 'crater', 80], [150, 60, 'pit', 25], [-120, -40, 'bowl', 90], [40, -150, 'cut', 0], [-60, 90, 'lattice', 120], [0, 0, 'plane', 0]];
  recsAt.forEach(([e, n, kind, r], k) => {
    const u = off(u0, e, n);
    const rec = kind === 'cut' ? { kind, a: pt(off(u, -200, 0)), b: pt(off(u, 200, 0)), width: 15, depth: 25 } : kind === 'plane' ? { kind, a: pt(off(u, 0, -300)), b: pt(off(u, 0, 300)), span: 80, n: u, d: R + g0 - 5, shave: 15 } : kind === 'lattice' ? { kind, at: pt(u), radius: r, spacing: 15, width: 3, depth: 6, angle: 0.3 } : { kind, at: pt(u), radius: r, depth: r * 0.3, rim: r * 0.04 };
    resolveDeform(page, rec, haven); page.addDeform(rec); recs.push(rec);
    tell({ type: 'deform', rec: plainDeform(rec) }, k);
  });
  const cmp = (label) => {
    let diff = 0, n = 0;
    for (const lv of [9, 11, 12, 13]) { const q = nodeAt(u0, lv); const w = toWorker({ type: 'chunk', ...q, sun: SUN, sunHalf: SUNHALF }), p = builder.build(q.face, q.level, q.ix, q.iy, SUN, SUNHALF); n++; for (let i = 0; i < p.verts.length; i++) if (!Object.is(p.verts[i], w.verts[i])) { diff++; break; } for (let i = 0; i < p.shadow.length; i++) if (p.shadow[i] !== w.shadow[i]) { diff++; break; } }
    return { diff, n };
  };
  let r = cmp();
  check('G1 six deformations told to the worker one by one: the worker builds the ground and shadow the page builds (4 patches, levels 9 to 13)', r.diff === 0, `${r.diff} of ${r.n * 2} differ`);
  // beyond the pool: tiny ones far away, until the oldest go (page and worker alike)
  const far = dirOf(10, 100);
  for (let i = 0; i < POOL.deform - recs.length + 3; i++) { const rec = { kind: 'pit', at: pt(off(far, i * 7, 0)), radius: 1, depth: 0.5, flood: null, low: 0 }; page.addDeform(rec); toWorker({ type: 'deform', rec: plainDeform(rec) }); }
  r = cmp();
  const kept = page.deforms.length, first = page.deforms[0];
  check(`G2 beyond the pool (${POOL.deform}): the oldest three spring back on the page and in the worker alike`, r.diff === 0 && kept === POOL.deform && first === recs[3], `${r.diff} differ, ${kept} kept`);
  // the whole list set at once
  page.setDeforms(recs); toWorker({ type: 'deform', list: recs.map(plainDeform) });
  r = cmp();
  check('G3 the list set at once: the same ground in the worker', r.diff === 0 && page.deforms.length === recs.length, `${r.diff} differ`);
  lap('G');
}

// ===== H. the terrain: what is built again, when it lands, and nothing missed ==================
{
  initWorker();
  const page = plain(), pbaker = new ShadowBaker(page, cfg, haven), pbuilder = new ChunkBuilder(page, cfg, pbaker);
  const LV = 11, q0 = nodeAt(START, LV), N = 8;
  // the stand-in workers: one queue, jobs and messages in the order sent (as a worker takes them)
  const queue = []; let busy = 0;
  const workers = {
    get idle() { return 3 - busy; }, get busy() { return busy; },
    run(m) { if (busy >= 3) return null; busy++; let done; const p = new Promise((r) => { done = r; }); queue.push({ job: structuredClone(m), done }); return p; },
    tell(make) { const [m] = make(); queue.push({ msg: m }); },
  };
  const pump = async () => { while (queue.length) { const q = queue.shift(); if (q.msg) { if (!(BREAK === 'worker')) toWorker(q.msg); } else { const res = toWorker(q.job); busy--; q.done(res); } } for (let k = 0; k < 4; k++) await null; };
  // the patches: 8 x 8 at level 11 (192 m) round the opening place, built before anything happens
  const SL = N * N, pool = { free: [], slots: Array.from({ length: SL }, () => ({ node: null, detail: [0, 0, 0], morphX: 1e15, fade: 0, verts: null, shadow: null })), instances: new Float32Array(SL * 16), setCount() {}, gpuBytes: 0,
    upload(i, res) { this.slots[i].verts = res.verts; this.slots[i].shadow = res.shadow; }, uploadShadow(i, sh) { this.slots[i].shadow = sh; } };
  const t = Object.create(Terrain.prototype);
  Object.assign(t, {
    world: haven, radius: R, maxLevel: 14, hs: page, relief: 6100, epoch: 1, frame: 0, now: 0,
    drawList: [], wanted: [], ready: [], readyShadows: [], readyRefresh: [], regions: [], ringBoxes: [], ringSerial: 0, staleData: 0, lost: 0,
    pool, workers, tiles: { update() {}, busy: false, busyElevation: false, catchingUp: false },
    lodScale: 1, maxChunks: 1000, splitIn: 1, splitOut: 1, frustum: new THREE.Frustum(), wideFrustum: new THREE.Frustum(),
    roots: [{ children: null }], _cam: new THREE.Vector3(), _camDir: [0, 0, 1], _focusDir: [0, 0, 1], _focusAlt: 0, _focus: null, dest: null,
    idleFrames: 0, uploads: 0, buildMs: 0, built: 0, worldAt: -1e9, farDistance: 1e6,
    deformSerial: 0, deformLog: [], deformLost: 0, deepest: haven.terrain.minAltitude, readyDeform: [], deformInFlight: 0, deformPending: 0, deformWaiting: 0, _deformWaitAt: 0,
  });
  const sunV = new THREE.Vector3(...SUN);
  t._setSun(sunV, SUNHALF);
  const nodes = [], first = new Map();
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const n = new Node(q0.face, LV, q0.ix - 3 + i, q0.iy - 3 + j, null, page, 6100), res = toWorker({ type: 'chunk', face: n.face, level: LV, ix: n.ix, iy: n.iy, sun: t._bakeSun, sunHalf: SUNHALF });
    const k = nodes.length; pool.upload(k, res); pool.slots[k].node = n; n.slot = k; n.center.set(...res.center); n.radius = res.radius; n.minH = res.minH; n.maxH = res.maxH; n.shadowSun = t._bakeSun; n.deformBuilt = 0;
    nodes.push(n); first.set(n, { verts: res.verts, shadow: res.shadow });
  }
  t._visit = function () { for (const n of nodes) { n.lastVisit = this.frame; n.dist = n.center.distanceTo(this._cam); this.drawList.push(n); } };
  const landed = [], rebuilt = new Set(), rebaked = new Set();
  const up = Terrain.prototype._uploadDeform; t._uploadDeform = function (r) { landed.push(this.frame); rebuilt.add(r.node); return up.call(this, r); };
  const us = pool.uploadShadow; pool.uploadShadow = function (i, sh) { rebaked.add(this.slots[i].node); return us.call(this, i, sh); };
  if (BREAK === 'touch') { const tt = Terrain.prototype._touches; t._touches = function (it, n) { return tt.call(this, it, n) && distTo(it, n) < reachAt(it, 2 * n.edge / 120) * 0.5; }; }
  if (BREAK === 'corridor') t._downSun = () => false;
  if (BREAK === 'set') { const rd = Terrain.prototype._refreshDeforms; t._refreshDeforms = function () { rd.call(this); this.deformWaiting = 0; this._deformWaitAt = -1e9; }; }
  function distTo(it, n) { const c = n.center, l = c.length(); return (it.mx !== undefined ? 0 : Math.hypot(c.x / l * R - it.qx, c.y / l * R - it.qy, c.z / l * R - it.qz)); }
  // the camera 300 m over the middle, the crater 150 m off it
  const rig = { pos: new THREE.Vector3(...pt(START, page.height(...START, 1) + 300)), camera: { quaternion: new THREE.Quaternion() }, fov: 60, agl: 300 };
  const cu = off(START, 60, 40), cg = page.height(...cu, 0.5);
  frameClock = true;
  const frame = async () => { nowMs += 33; t.update(rig, 2, sunV, SUNHALF); if (process.env.DEFORM_DEBUG) console.log(`frame ${t.frame}: pending ${t.deformPending} waiting ${t.deformWaiting} in flight ${t.deformInFlight} ready ${t.readyDeform.length} busy ${busy} queue ${queue.length} stale shadows ${t.staleShadows}`); await pump(); };
  await frame();
  const serial0 = t.deformSerial;
  const rec = { kind: 'crater', at: pt(cu, cg), radius: 150, depth: 60, rim: 10 };
  t.deform(rec);
  const busyAt = t.deformBusy;
  for (let f = 0; f < 200; f++) { await frame(); if (f > 4 && !t.deformBusy && t.idleFrames > 3) break; }
  frameClock = false;
  // the truth: every patch built afresh on the page with the crater in
  let changed = 0, missed = 0, wrong = 0, shadowWrong = 0, shadowMissed = 0;
  for (const n of nodes) {
    const p = pbuilder.build(n.face, n.level, n.ix, n.iy, t._bakeSun, SUNHALF), was = first.get(n), s = pool.slots[n.slot];
    const moved = p.verts.some((v, i) => v !== was.verts[i]);
    if (moved) { changed++; if (!rebuilt.has(n)) missed++; }
    if (p.verts.some((v, i) => v !== s.verts[i])) wrong++;
    // (its shadow: a patch built again has the build's; one baked again the bake's; one left alone must not have changed)
    if (rebuilt.has(n)) { if (p.shadow.some((v, i) => v !== s.shadow[i])) shadowWrong++; }
    else if (rebaked.has(n)) { const b = pbaker.bakeChunk(n.face, n.level, n.ix, n.iy, t._bakeSun, SUNHALF, null); if (b.some((v, i) => v !== s.shadow[i])) shadowWrong++; }
    else if (p.shadow.some((v, i) => v !== was.shadow[i])) shadowMissed++;
  }
  const frames = new Set(landed);
  check(`H1 the patches the crater changes (${changed} of ${nodes.length}) are all built again`, changed > 3 && missed === 0, `${missed} missed`);
  check('H2 hardly any more than those', rebuilt.size <= changed + 10, `${rebuilt.size} built again`);
  check('H3 they land together, in one frame', frames.size === 1 && landed.length === rebuilt.size, `in ${frames.size} frames: ${[...frames].join(', ')}`);
  check('H4 afterwards every patch\'s ground is what a fresh build gives', wrong === 0, `${wrong} of ${nodes.length} differ`);
  check(`H5 the land's shadow: those built again and those baked again (${rebaked.size - [...rebaked].filter((n) => rebuilt.has(n)).length} down-Sun) as fresh, none left that changed`, shadowWrong === 0 && shadowMissed === 0, `${shadowWrong} wrong, ${shadowMissed} left as they were`);
  check('H6 busy while it waits, idle after', busyAt === true && !t.deformBusy && t.deformPending === 0 && t.readyDeform.length === 0, `busy at once ${busyAt}, after ${t.deformBusy}`);
  const near = pt(cu, cg), farP = pt(off(cu, 5000, 0));
  check('H7 deformedSince: yes at the crater, no 5 km away, no for a serial after it', t.deformedSince(serial0, near, 10) && !t.deformedSince(serial0, farP, 100) && !t.deformedSince(t.deformSerial, near, 10), '');
  check('H8 the deepest floor for the horizon cull', t.deepest <= haven.terrain.minAltitude && t.deepest >= floorOf(haven), `${t.deepest}`);
  lap('H');
}

// ===== I. the rims and the ceiling; the floor rule =============================================
{
  const hs = plain(), u0 = dirOf(15.425, 68.95);               // (the Crown: the highest ground)
  const c0 = hs.ceilingAt(...u0), g = hs.height(...u0, 1);
  hs.setDeforms([{ kind: 'crater', at: pt(u0, g), radius: 3000, depth: 400, rim: 300, flood: null, low: 0 }]);
  const c1 = hs.ceilingAt(...u0), cFar = hs.ceilingAt(...dirOf(-40, 200));
  check('I1 a rim raises the shadow rays\' ceiling near it (to the world\'s top), not far away', c1 === Math.min(haven.terrain.maxAltitude, c0 + 300) && c1 > c0 && cFar === plain().ceilingAt(...dirOf(-40, 200)), `${c0} -> ${c1}`);
  const fl = (lo) => floorOf({ terrain: { minAltitude: lo } }), okF = [-100, -8300, 0, 300, -2500].every((lo) => fl(lo) <= lo - 150 && fl(lo) >= lo - 250);
  check('I2 the floor stays 150 to 250 m under a world\'s lowest ground (the air\'s tables end 300 m under it)', okF && fl(-100) === FLOOR_MIN, [-100, -8300, 0, 300].map(fl).join(', '));
}

// ===== J. builds of one patch that land out of order; shadows a far patch cannot see ============
{
  // J1 (the review of the powers, ground): a deformation's build of patch N waits for its set; the
  // ring moves meanwhile and N is built again for it; both land in one frame, the ring's first.
  // The real Terrain's update over stand-in patches; the workers answer when the test says, and a
  // job sees the ring the workers were told of before it was sent.
  const hs0 = plain();
  const W = { ring: 1, jobs: [], n: 0,
    get idle() { return 3 - this.n; }, get busy() { return this.n; },
    run(m) {
      if (this.n >= 3) return null;
      this.n++; let done; const p = new Promise((r) => { done = r; }), j = { m, ring: this.ring, done: false };
      j.finish = () => { if (j.done) return; j.done = true; this.n--; const q = both.find((b) => b.ix === m.ix); done({ center: q.center.toArray(), radius: 100, minH: 0, maxH: 0, ms: 1, ring: j.ring }); };
      this.jobs.push(j); return p;
    },
    tell() {},
  };
  const mk = (name, k, d) => { const u = off(START, d, 0), n = new Node(0, 11, 10 + k, 10, null, hs0, 6100); n.name = name; n.slot = k; n.center.set(...pt(u, 300)); n.radius = 100; n.deformBuilt = 4; n.deformStale = 5; n.serial = 1; return n; };
  const N = mk('N', 0, 0), P = mk('P', 1, 400), both = [N, P];
  const pool = { free: [], slots: both.map((n) => ({ node: n, detail: [0, 0, 0], morphX: 1e15, fade: 0, ring: 1 })), instances: new Float32Array(2 * 16), setCount() {}, gpuBytes: 0,
    upload(i, res) { this.slots[i].ring = res.ring; }, uploadShadow() {} };
  const t = Object.create(Terrain.prototype);
  Object.assign(t, {
    world: haven, radius: R, maxLevel: 14, hs: hs0, relief: 6100, epoch: 1, frame: 0, now: 0,
    drawList: [], wanted: [], ready: [], readyShadows: [], readyRefresh: [], regions: [], ringBoxes: [], ringSerial: 1, staleData: 0, lost: 0,
    pool, workers: W, tiles: { update() {}, busy: false, busyElevation: false, catchingUp: false },
    lodScale: 1, maxChunks: 1000, splitIn: 1, splitOut: 1, frustum: new THREE.Frustum(), wideFrustum: new THREE.Frustum(),
    roots: [{ children: null }], _cam: new THREE.Vector3(), _camDir: [0, 0, 1], _focusDir: [0, 0, 1], _focusAlt: 0, _focus: null, dest: null,
    idleFrames: 0, uploads: 0, buildMs: 0, built: 0, worldAt: -1e9, farDistance: 1e6,
    deformSerial: 5, deformLog: [], deformLost: 0, deepest: haven.terrain.minAltitude, readyDeform: [], deformInFlight: 0, deformPending: 0, deformWaiting: 0, _deformWaitAt: 0,
  });
  const sunV = new THREE.Vector3(...SUN);
  t._setSun(sunV, SUNHALF);
  for (const n of both) n.shadowSun = t._bakeSun;
  t._visit = function () { for (const n of both) { n.lastVisit = this.frame; n.dist = n.center.distanceTo(this._cam); this.drawList.push(n); } };
  if (BREAK === 'order') t._newest = () => true;
  const rig = { pos: new THREE.Vector3(...pt(START, hs0.height(...START, 1) + 300)), camera: { quaternion: new THREE.Quaternion() }, fov: 60, agl: 300 };
  frameClock = true;
  const frame = async () => { nowMs += 600; t.update(rig, 2, sunV, SUNHALF); for (let k = 0; k < 4; k++) await null; };
  await frame();                                                  // the deformation's builds of N and P asked for (ring 1)
  const asked = W.jobs.length;
  W.jobs[0].finish(); await null; await null;                     // N's is built; it waits for P's
  t.ringSerial = 2; W.ring = 2;                                    // the ring moves (over the whole world)
  t.regions.push({ serial: 2, old: null, now: { lat0: 90, lat1: -90, lon0: -180, lon1: 180, margin: 0 }, slot: 0, waterOnly: false });
  await frame();                                                  // N built again for the ring (ring 2)
  const again = W.jobs.length - asked;
  for (const j of W.jobs) j.finish();                             // P's and N's ring build land together
  for (let f = 0; f < 30; f++) { await frame(); for (const j of W.jobs) j.finish(); }
  frameClock = false;
  check('J1 builds of one patch that land out of order: the one asked for last stays (the moved ring\'s ground, not the older)', asked === 2 && again >= 1 && pool.slots[0].ring === 2 && N.serial === 2 && t.ringSerial === 2, `${asked} asked, ${again} for the ring; N shows ring ${pool.slots[0].ring}, built for ${N.serial}`);

  // J2: a firestorm's small crater (5 m, 2 m deep) at a 2-degree Sun has faded at the detail of a
  // patch 3.5 km across and more, and at the rays' coarser detail beyond: no such patch down-Sun has
  // its shadow baked again. A crater 150 m across still marks those down-Sun of it.
  const R0 = 250000, me = { radius: R0, world: { terrain: { minAltitude: -100, shadowRange: 150000 } }, deepest: -100 };
  const el = 2 * RAD, sun = [Math.cos(el), 0, Math.sin(el)];
  const small = compileDeform({ kind: 'crater', at: [0, 0, R0 + 300], radius: 5, depth: 2 }, R0, -400);
  const big = compileDeform({ kind: 'crater', at: [0, 0, R0 + 300], radius: 150, depth: 60, rim: 10 }, R0, -400);
  let marked = 0, bigMarked = 0, tried = 0;
  for (const edge of [3500, 7000]) for (let d = -10000; d <= 40000; d += 1000) {
    const a = -d / R0, n = { center: new THREE.Vector3(Math.sin(a) * R0, 0, Math.cos(a) * R0), edge, radius: edge * 0.72 + 50 };
    tried++;
    if (Terrain.prototype._downSun.call(me, small, n, sun)) marked++;
    if (Terrain.prototype._downSun.call(me, big, n, sun)) bigMarked++;
  }
  const faded = reachAt(small, 2 * 3500 / CONFIG.NORMAL_RES) === 0;
  check('J2 a crater faded at a far patch\'s detail marks no shadow of it to be baked again; a large one still does', faded && marked === 0 && bigMarked > 10, `${marked} of ${tried} marked for the small one, ${bigMarked} for the large`);
}

console.log(failed ? `deform-test: ${failed} FAILED` : 'deform-test: all passed');
lap('all');
process.exit(failed ? 1 : 0);
