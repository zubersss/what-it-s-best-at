// HeightSource: the single interface the engine uses to ask "how high is the ground?".
//
//   const hs = createHeightSource(world, rasters);
//   hs.height(x, y, z, minWavelength)   -> metres above the datum sphere
//   hs.baseSlope                         -> large-scale slope at the last query
//   hs.ceilingAt(x, y, z)                -> no ground within shadow range is higher than this
//
// (x, y, z) is a unit direction in the planet-fixed frame. `minWavelength` (m) is the
// smallest feature the caller can represent (2 x its sample spacing); pass 0 for full
// detail. Real data plugs in as rasters; everything else is procedural layers from the
// world definition. This file and its imports run in workers, on the main thread and in
// Node — keep them free of DOM and three.js.
import { DemSet } from './dem.js';
import { OPS } from './layers.js';
import { noise3 } from './noise.js';
import { makeDeform } from './deform.js';

// deforms: the ground's shape as the powers have left it (deform.js), in order; set again or
// added to while the game runs (hs.setDeforms, hs.addDeform). opts.noDeform: the op left out
// (only for the test that it changes nothing while its list is empty: scripts/deform-test.mjs).
export function createHeightSource(world, rasters = [], deforms = null, opts = {}) {
  const radius = world.radius;
  const terrain = world.terrain;
  const env = { dem: rasters.length ? new DemSet(rasters, radius) : null };
  const fns = [], tops = [];           // tops: what a layer can add near a place, where that is far above the headroom (massifs)
  for (const layer of terrain.layers) {
    const make = OPS[layer.op];
    if (!make) throw new Error(`Unknown terrain op "${layer.op}"`);
    if (layer.op === 'dem' && !env.dem) continue;
    const fn = make({ ...layer, planetRadius: radius }, env);
    fns.push(layer.where ? masked(fn, layer.where, radius) : fn);
    if (fn.top) tops.push(fn.top);
  }
  // The powers' deformations: always last, after the sea (deform.js says why), the same ordered
  // list here and in every worker (Terrain.deform tells them). With an empty list it returns at
  // once: heights are bit-identical to a world without it.
  const deform = opts.noDeform ? null : makeDeform(world);
  if (deform) { fns.push(deform); tops.push(deform.top); if (deforms && deforms.length) deform.set(deforms); }
  // Shadow rays stop at the tallest ground within their range: the rasters' maximum
  // nearby plus `shadowHeadroom` for what the procedural layers can add on top.
  const reach = terrain.shadowRange ?? 150000, headroom = terrain.shadowHeadroom ?? 1500;
  if (env.dem) env.dem.buildTops(reach);
  const c = { x: 0, y: 0, z: 1, px: 0, py: 0, pz: 0, h: 0, slope: 0, res: 1e12, minWL: 0, water: 0, flowE: 0, flowN: 0, map: null, dug: 0, dried: 0 };
  const n = fns.length;
  const regional = fns.filter((f) => f.prepare);
  let cover = null;

  const hs = {
    radius,
    life: world.life || null,   // (what grows: the trees' own rules, read where trees are placed)
    baseSlope: 0,
    waterDepth: 0,              // after height(): how deep the water is there (m; 0 on land)
    flowE: 0, flowN: 0,         // after height(): how the water runs there (m/s toward east and north; 0 on land and on still water)
    dug: 0,                     // after height(): how far a power's deformation has lowered the ground there between walls (m; height/deform.js)
    dried: 0,                   // after height(): a river's bed a cut has run dry there (0..1: the 'dry' record's share; height/deform.js): bare, as under water
    riverS: 1e9, riverA: 0,     // after height(): metres from the nearest river's middle line, and its half-width there
    height(x, y, z, minWL) {
      c.x = x; c.y = y; c.z = z;
      c.px = x * radius; c.py = y * radius; c.pz = z * radius;
      c.h = 0; c.slope = 0; c.res = 1e12; c.minWL = minWL > 0.02 ? minWL : 0.02; c.water = 0; c.flowE = 0; c.flowN = 0; c.map = null; c.dug = 0; c.dried = 0;
      for (let i = 0; i < n; i++) fns[i](c);
      hs.baseSlope = c.slope; hs.waterDepth = c.water; hs.flowE = c.flowE; hs.flowN = c.flowN; hs.dug = c.dug; hs.dried = c.dried;
      hs.nearWater = env.dem ? (env.dem.lakeL > -1e8 ? 0 : env.dem.rivS < 1e8 ? Math.max(0, env.dem.rivS - env.dem.rivA) : 1e9) : 1e9;
      hs.riverS = env.dem ? env.dem.rivS : 1e9; hs.riverA = env.dem && env.dem.rivS < 1e8 ? env.dem.rivA : 0;
      return c.h;
    },
    // No ground within the world's shadow range of this place is higher than this (m above datum).
    ceilingAt(x, y, z) {
      if (!env.dem) return terrain.maxAltitude;
      let top = env.dem.topAt(x, y, z) + headroom;
      for (let i = 0; i < tops.length; i++) top += tops[i](x, y, z, reach);
      return Math.min(terrain.maxAltitude, top);
    },
    // The zoom of the ring whose rivers and lakes answer at a place (-1: none; the finer, the smaller
    // the streams it knows): a deformation's water is asked again where a finer one has come
    // (deform.js, refineDeform). No rings on this world: Infinity (nothing finer ever comes).
    waterZoomAt(x, y, z) { return env.dem ? env.dem.waterZoomAt(x, y, z) : Infinity; },
    // A ring of map tiles arrives, moves or goes (terrain/tiles; see DemSet.setRing).
    setRing(slot, raster) { env.dem?.setRing(slot, raster); },
    // What grows where, from the same tiles: { cls: Uint8Array (land-cover class), tall:
    // Uint8Array (canopy height, 0.25 m a step), closed: Uint8Array (how closed, 0..255),
    // width (pixels, square), zoom, tx, ty } or null.
    setCover(c) {
      cover = c ? { ...c, k: 256 * 2 ** c.zoom / (2 * Math.PI), lon0: c.tx / 2 ** c.zoom * 2 * Math.PI - Math.PI, my0: Math.PI * (1 - 2 * c.ty / 2 ** c.zoom) } : null;
    },
    // The class, canopy height and how closed the canopy is at a unit direction:
    // class + 256 * height (0.25 m steps) + 65536 * closed (0..255), or -1 where no map says. (Read a little off the true place, by a noise of its own:
    // the map's pixels are 600 m squares and forests do not end in straight lines.)
    coverAt(x, y, z) {
      if (!cover) return -1;
      const w = 0.6 * noise3(x * radius / 260 + 9.1, y * radius / 260 - 4.2, z * radius / 260), w2 = 0.6 * noise3(x * radius / 260 - 2.3, y * radius / 260 + 7.7, z * radius / 260 + 5.5);
      let l = Math.atan2(y, x) - cover.lon0; l -= 2 * Math.PI * Math.floor(l / (2 * Math.PI));
      const px = l * cover.k + w, py = (cover.my0 - 0.5 * Math.log((1 + z) / (1 - z))) * cover.k + w2;
      if (px < 0 || py < 0 || px >= cover.width || py >= cover.width) return -1;
      const i = Math.floor(py) * cover.width + Math.floor(px);
      return cover.cls[i] + 256 * cover.tall[i] + 65536 * cover.closed[i];
    },
    // After height(): metres from the nearest river's or lake's edge (1e9: none near).
    nearWater: 1e9,
    // Optional speed-up when many nearby points follow: (x,y,z) unit direction of the
    // region's centre and its radius in metres. Call release() before querying elsewhere.
    // minWL (optional): the coarsest detail the region will be asked at (a patch's own), for the
    // ops that can use it (the deformations).
    prepare(x, y, z, rho, minWL) { for (const f of regional) f.prepare(x * radius, y * radius, z * radius, rho, minWL); },
    release() { for (const f of regional) f.release(); },
    // The powers' deformations (deform.js): the whole list (a world's record handed back), or one
    // more (returns the oldest it let go, whose ground springs back, or null). The records are kept
    // as given; the same calls in the same order on the page and in every worker.
    setDeforms(list) { deform?.set(list || []); },
    addDeform(rec) { return deform ? deform.add(rec) : null; },
    get deforms() { return deform ? deform.records : []; },
    get deformCount() { return deform ? deform.count : 0; },
    // How many deformations may reach the region prepared last (0 outside prepare/release).
    get deformsPrepared() { return deform ? deform.prepared : 0; },
    // Does a deformation change the ground within rho m of a unit direction, at detail minWL? A
    // patch it changes grows its skirts (chunkBuilder.js); the terrain builds it again (terrain.js).
    deformedNear(x, y, z, rho, minWL) { return !!deform && deform.count > 0 && deform.reaches(x, y, z, rho, minWL); },
    deformFloor: deform ? deform.floor : -Infinity,
    deformOp: deform,             // (the op itself, for the tests: scripts/deform-test.mjs)
  };
  return hs;
}

// `where` on a layer: the layer acts on part of the world only.
//   cover (0..1) with seed and wavelength (m): patches of about that size covering about
//         that share of the ground (soft: how wide their edges are, in the same units)
//   lat [from, to] (degrees of latitude, absolute value; fade: degrees): a belt or caps
//         (hemisphere: 'north' or 'south': that side of the equator only)
//   alt [from, to] (m; altFade: m): only where the ground so far is between these heights
//   at [[latitude, longitude east, radius m], ...]: also inside these real places (their
//         outlines made irregular), whatever `cover` says
//   invert: everywhere else instead
// The mask is continuous, so a masked layer never makes a cliff of its own.
function masked(fn, w, radius) {
  const f = 1 / (w.wavelength || 100000), sx = (w.seed || 0) * 13.7 + 3.1, soft = w.soft ?? 0.12;
  // noise3 is roughly normal with a spread of 0.28: the level a share `cover` lies above
  const cover = w.cover, q = cover == null ? 0 : Math.min(0.999, Math.max(0.001, 1 - cover));
  const level = cover == null ? -9 : 0.28 * 0.6 * Math.log(q / (1 - q));
  // (degrees; a limit at the equator or at the pole is no limit: nothing fades there)
  const lat = w.lat ? [w.lat[0] <= 0 ? -1e9 : w.lat[0], w.lat[1] >= 90 ? 1e9 : w.lat[1], w.fade ?? 4] : null;
  const alt = w.alt || null, altFade = w.altFade ?? 200, invert = !!w.invert;
  const hemi = w.hemisphere === 'north' ? 1 : w.hemisphere === 'south' ? -1 : 0;
  // (the last number: beyond this angle from its centre a place cannot reach, outline noise included)
  const at = (w.at || []).map(([la, lo, r]) => { const a = la * Math.PI / 180, b = lo * Math.PI / 180; return [Math.cos(a) * Math.cos(b), Math.cos(a) * Math.sin(b), Math.sin(a), r / radius, Math.cos(Math.min(Math.PI, 1.36 * r / radius))]; });
  const out = (c) => {
    let m = 1;
    if (cover != null) m = cover >= 1 ? 1 : (() => { const n = noise3(c.px * f + sx, c.py * f - sx * 0.7, c.pz * f + sx * 0.3); return n <= level - soft ? 0 : n >= level + soft ? 1 : (n - level + soft) / (2 * soft); })();
    else if (at.length) m = 0;
    for (let k = 0; k < at.length && m < 1; k++) {
      const p = at[k], dot = c.x * p[0] + c.y * p[1] + c.z * p[2];
      if (dot < p[4]) continue;
      const d = Math.acos(dot > 1 ? 1 : dot) / p[3] * (1 + 0.25 * noise3(c.px * 6 / (p[3] * radius) + k * 3.7, c.py * 6 / (p[3] * radius), c.pz * 6 / (p[3] * radius) - k));
      if (d < 1) m = Math.max(m, d < 0.85 ? 1 : (1 - d) / 0.15);
    }
    if (m > 0 && lat) { const a = Math.asin(Math.min(1, Math.abs(c.z))) * 57.29577951308232; m *= Math.min(1, Math.max(0, (a - lat[0]) / lat[2] + 0.5)) * Math.min(1, Math.max(0, (lat[1] - a) / lat[2] + 0.5)); }
    if (m > 0 && hemi) m *= Math.min(1, Math.max(0, c.z * hemi / 0.03 + 0.5));
    if (m > 0 && alt) m *= Math.min(1, Math.max(0, (c.h - alt[0]) / altFade + 0.5)) * Math.min(1, Math.max(0, (alt[1] - c.h) / altFade + 0.5));
    m = m * m * (3 - 2 * m);
    if (invert) m = 1 - m;
    if (m <= 0) return;
    const h0 = c.h, s0 = c.slope;
    fn(c);
    if (m < 1) { c.h = h0 + (c.h - h0) * m; c.slope = s0 + (c.slope - s0) * m; }
  };
  if (fn.prepare) { out.prepare = fn.prepare; out.release = fn.release; }
  return out;
}

// Loads the rasters listed in a world definition (browser or worker).
export async function loadRasters(world, baseUrl = '') {
  const defs = world.terrain.dems || [];
  return Promise.all(defs.map(async (d) => {
    const res = await fetch(baseUrl + d.url);
    if (!res.ok) throw new Error(`Failed to load ${d.url}: HTTP ${res.status}`);
    const buf = await res.arrayBuffer();
    if (buf.byteLength !== d.width * d.height * 2) throw new Error(`${d.url}: unexpected size`);
    return { ...d, data: new Int16Array(buf) };
  }));
}
