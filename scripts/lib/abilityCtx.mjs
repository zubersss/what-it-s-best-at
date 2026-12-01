// A stand-in for the services an ability acts through (Powers._services, docs/briefs/powers.md part I),
// on Haven's own height function, that records every call: the tests of the abilities build each
// ability against it and step it through its life (scripts/powers-wind-test.mjs, powers-fire-test.mjs).
//
//   const S = await standIn();            // Haven loaded once
//   const ctx = S.ctx(seed)               // a fresh recorder (calls in ctx.log, per frame in ctx.frames)
//   S.castAt(lat, lon, { over, toward, ... }) -> a cast as Powers makes it
//   S.run(Make, def, charge, cast, { hold }) -> { ctx, ability, frames, age }
import { loadWorld } from './loadWorld.mjs';
import { groundUnder } from '../../src/powers/aim.js';
import { size } from '../../src/powers/powerDefs.js';
import { shapeOf } from '../../src/life/treePowers.js';

const RAD = Math.PI / 180;
export const STEP = 0.05;                // the screenshot casts' step (s)

export async function standIn() {
  const { world, hs } = await loadWorld('haven');
  const R = world.radius;
  const dirOf = (lat, lon) => { const c = Math.cos(lat * RAD); return [c * Math.cos(lon * RAD), c * Math.sin(lon * RAD), Math.sin(lat * RAD)]; };
  const groundOf = (d) => { const h = hs.height(d[0], d[1], d[2], 1); return { at: d.map((x) => x * (R + h)), water: hs.waterDepth > 0, h }; };

  // a made-up wood: a tree every 9 m on a lattice of the sphere (by angle), jittered by a hash, on the
  // ground (none in water); 6 to 26 m tall
  const SP = 9 / R;
  const hash = (i, j, k) => { let h = (i * 374761393 + j * 668265263 + k * 2147483647) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const removed = new Set();
  function treesIn(shape, out = [], o = {}) {
    const S = shapeOf(shape), max = o.max ?? 4096;
    const c = S.at, l = Math.hypot(...c), lat = Math.asin(c[2] / l), lon = Math.atan2(c[1], c[0]);
    const span = (S.r + 20) / R, nLat = Math.ceil(span / SP), list = [];
    const i0 = Math.round(lat / SP), j0 = Math.round(lon / SP);
    for (let i = i0 - nLat; i <= i0 + nLat; i++) {
      const la = i * SP, cl = Math.max(0.05, Math.cos(la)), nLon = Math.ceil(span / (SP * cl)) + 1;
      for (let j = j0 - nLon; j <= j0 + nLon; j++) {
        const key = i + ':' + j; if (removed.has(key)) continue;
        const la2 = la + (hash(i, j, 1) - 0.5) * SP * 0.6, lo2 = j * SP + (hash(i, j, 2) - 0.5) * SP * 0.6;
        const d = [Math.cos(la2) * Math.cos(lo2), Math.cos(la2) * Math.sin(lo2), Math.sin(la2)];
        const pr = d.map((x) => x * R), dd = S.test(pr[0], pr[1], pr[2]);
        if (dd < 0) continue;
        const g = groundOf(d);
        if (g.water) continue;
        list.push({ at: g.at, up: d, height: 6 + 20 * hash(i, j, 3), crown: 3, leaf: [0.2, 0.3, 0.1], trunk: [0.2, 0.13, 0.08], species: 0, arch: 0, variant: 0, own: hash(i, j, 4), dist: dd, key });
      }
    }
    list.sort((a, b) => a.dist - b.dist);
    if (list.length > max) list.length = max;
    out.length = 0; out.push(...list);
    return out;
  }

  function ctx(seed = 1234567) {
    let st = seed >>> 0;
    const random = () => { st = (st + 0x6D2B79F5) >>> 0; let t = st; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const log = [], frames = [];
    let cur = { treesIn: 0, ground: 0, particles: 0, marks: 0, deforms: 0, debris: 0, gusts: 0 };
    const rec = (k, o) => { log.push([k, o]); return o; };
    const handle = (k, o) => rec(k, { alive: true, age: 0, ...o, end() { this.alive = false; }, fadeOut(s) { this.fade = s; }, stop() { this.alive = false; }, set() {} });
    const c = {
      log, frames, R, hs, clock: 0, shot: true, app: null, rig: null, hero: null,
      random,
      get cur() { return cur; },
      endFrame() { frames.push(cur); cur = { treesIn: 0, ground: 0, particles: 0, marks: 0, deforms: 0, debris: 0, gusts: 0 }; },
      ground(p, out = {}) { cur.ground++; return groundUnder(hs, R, p, out); },
      up: (p) => { const l = Math.hypot(...p); return p.map((x) => x / l); },
      mark(m) { cur.marks++; return rec('mark', m); },
      deform(d) { cur.deforms++; return rec('deform', d); },
      ignite(f) { cur.marks++; return rec('ignite', f); },
      gust(g) { cur.gusts++; rec('gust', g); },
      shake(a) { rec('shake', a); },
      lights: { add: (l) => handle('light', l), flash: (f) => rec('flash', f) },
      particles: {
        burst: (b) => { cur.particles += b.count || 0; rec('burst', b); return b.count || 0; },
        emitter: (e) => handle('emitter', e),
      },
      fx: new Proxy({}, { get: (t, k) => (o) => handle('fx.' + String(k), o) }),
      debris: { tree: (o) => { cur.debris++; return handle('debris.tree', o); }, rock: (o) => { cur.debris++; return handle('debris.rock', o); }, field: (o) => handle('debris.field', o) },
      sky: { hole: (o) => handle('sky.hole', o), cut: (o) => handle('sky.cut', o), cell: (o) => handle('sky.cell', o), glow: (o) => handle('sky.glow', o) },
      water: { ring: (o) => rec('water.ring', o), part: (o) => rec('water.part', o) },
      trees: { treesIn: (s, out, o) => { cur.treesIn++; const r = treesIn(s, out, o); rec('treesIn', { shape: s, n: r.length }); return r; } },
      leaves: { burst: (o) => rec('leaves.burst', o) },
      audio: { power: (k, o) => { rec('sound', { kind: k, ...o }); return { set() {}, stop() {} }; } },
    };
    return c;
  }

  // A cast as Powers makes it (powers.js _castInto): the hand 1.5 m over the ground at a place (or `over`
  // m up), looking `toward` (degrees from north) and `down` degrees under the horizon to the aim point.
  function castAt(lat, lon, o = {}) {
    const d = dirOf(lat, lon), g = groundOf(d), over = o.over ?? 1.5;
    const from = d.map((x, k) => g.at[k] + x * over);
    const north = [-Math.sin(lat * RAD) * Math.cos(lon * RAD), -Math.sin(lat * RAD) * Math.sin(lon * RAD), Math.cos(lat * RAD)];
    const east = [-Math.sin(lon * RAD), Math.cos(lon * RAD), 0], h = (o.toward ?? 0) * RAD;
    const heading = north.map((x, k) => x * Math.cos(h) + east[k] * Math.sin(h));
    const dn = (o.down ?? 10) * RAD, view = heading.map((x, k) => x * Math.cos(dn) - d[k] * Math.sin(dn));
    // the aim point: a march along the view to the ground, or the reach in the air
    let at = null, hit = false, water = false;
    const reach = o.reach ?? 2000;
    for (let t = 1; t <= reach; t += 1) {
      const p = from.map((x, k) => x + view[k] * t), l = Math.hypot(...p), u = p.map((x) => x / l), gh = hs.height(u[0], u[1], u[2], 1);
      if (l - R - gh <= 0) { at = u.map((x) => x * (R + gh)); hit = true; water = hs.waterDepth > 0; break; }
    }
    if (!at) at = from.map((x, k) => x + view[k] * reach);
    const dl = Math.hypot(...at.map((x, k) => x - from[k])), dir = at.map((x, k) => (x - from[k]) / dl);
    return { from, dir, at, hit, water, up: d, heading, eye: from.slice(), self: from.slice(), view, dist: dl, reach, charge: o.charge ?? 1 };
  }

  // Build an ability and step it to its end in STEP s steps (a held one held for `hold` s).
  function run(Make, def, charge, cast, o = {}) {
    const x = ctx(o.seed);
    cast = { ...cast, charge };
    const a = new Make(x, size(def, charge), cast, def, { id: 'p' });
    x.endFrame();
    let age = 0, alive = true;
    const limit = o.limit ?? 120;
    while (alive && age < limit) {
      if (def.hold) {
        if (age < (o.hold ?? 2)) a.hold(STEP, { ...cast, charge: Math.min(1, charge + age) });
        else if (!a._released) { a.release(cast); a._released = true; }
      }
      alive = a.update(STEP) && a.alive;
      age += STEP; x.clock = age; x.endFrame();
    }
    return { ctx: x, ability: a, frames: x.frames, age, ended: !alive };
  }

  // a place on dry open ground and one on water near the opening view
  function findWater(lat0, lon0) {
    for (let k = 1; k < 400; k++) for (let a = 0; a < 360; a += 10) {
      const la = lat0 + k * 0.003 * Math.cos(a * RAD), lo = lon0 + k * 0.002 * Math.sin(a * RAD) / Math.cos(lat0 * RAD), d = dirOf(la, lo);
      hs.height(d[0], d[1], d[2], 1); if (hs.waterDepth > 1.5) return [la, lo];
    }
    return null;
  }
  return { world, hs, R, ctx, castAt, run, dirOf, groundOf, findWater, removed };
}

// The calls of a run as one comparable text (numbers rounded: two runs must give the same).
export function fingerprint(log) {
  const r = (v) => typeof v === 'number' ? Math.round(v * 1000) / 1000 : Array.isArray(v) ? v.map(r) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([k, x]) => typeof x !== 'function').map(([k, x]) => [k, r(x)])) : v;
  return JSON.stringify(log.map(([k, o]) => [k, r(o)]));
}
// The calls of a kind.
export const calls = (log, kind) => log.filter(([k]) => k === kind).map(([, o]) => o);
