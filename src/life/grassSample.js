// What the ground is like at one place of a grass table (life/grass.js): its height, how much grass
// stands there, how dry it is, its flowers. ONE rule, asked on the page (a table's first fill, maps
// arriving) and in the terrain workers (the places a power's deformation reached: terrain/chunkWorker.js,
// job 'grass'), so that the two never differ. Pure JavaScript: no three, no DOM.
//
//   frame: { A: [x, y, z] the anchor on the ground's sphere, e, n: its plane's axes, ox, oy: the
//            origin (m on the plane), sea: the sea's level or null, flowers: flowerTable(...) }
//   sampleGrass(hs, frame, i, j, cell, turf, D, o)   writes D[o .. o + 3]; returns the entry's flora
import { AMOUNT, DRY, GRASS_GROUND, floraAt, flowersAt } from './grassRules.js';
import { gladeAt } from './glade.js';

const smoothstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const d = [0, 0, 0];

export function sampleGrass(hs, frame, i, j, cell, turf, D, o) {
  const A = frame.A, e = frame.e, n = frame.n;
  const x = i * cell - frame.ox, y = j * cell - frame.oy;
  d[0] = A[0] + e[0] * x + n[0] * y; d[1] = A[1] + e[1] * x + n[1] * y; d[2] = A[2] + e[2] * x + n[2] * y;
  const l = Math.hypot(d[0], d[1], d[2]); d[0] /= l; d[1] /= l; d[2] /= l;
  // (wet: in water, or no higher than the sea's level, as the rocks ask: radar elevation has
  // the sea at exactly zero near land, with no depth to tell it by, and tufts and flowers
  // stood on the water off every low shore)
  const h = hs.height(d[0], d[1], d[2], Math.max(2.5, cell * 0.5)), wet = hs.waterDepth > 0 || hs.dried > 0.5 || (frame.sea != null && h <= frame.sea + 0.3), slope = hs.baseSlope, cover = hs.coverAt ? hs.coverAt(d[0], d[1], d[2]) : -1;
  let cls = cover < 0 ? 0 : cover & 255, closed = cover < 0 ? 0 : (cover >> 16) / 255;
  // (a glade in a closed wood is a small meadow: the grass and the flowers of the wood's edge
  // country, under the open sky. The trees' own rule says where the glades are, treeBlock.js.)
  if (cls >= 1 && cls <= 5) { const glade = gladeAt(d[0], d[1], d[2], hs.radius); if (glade > 0.5) cls = 8; closed *= 1 - glade; }
  // (none in water; on slopes by the one rule the ground's grass colour goes by too
  // (GRASS_GROUND.slope in grassRules.js; terrainMaterial.js reads the same numbers): by
  // two rules, clumps stood on unpainted ground on every steeper hillside; thin under a
  // closed canopy)
  const amount = wet ? 0 : (AMOUNT[cls] || 0) * (1 - smoothstep(GRASS_GROUND.slope[0], GRASS_GROUND.slope[1], slope)) * (1 - 0.4 * closed);
  D[o] = h; D[o + 1] = amount; D[o + 2] = DRY[cls] ?? 0.5;
  // the flowers: the kinds of this land, in drifts (grassRules.js: the far ground has the same)
  // (the low kinds of the turf only where single flowers are drawn: the near table)
  const R = hs.radius + h, flora = floraAt(cls, Math.abs(Math.asin(d[2])) * 57.29578, h, amount, frame.flowers);
  D[o + 3] = flora ? flowersAt(d[0] * R, d[1] * R, d[2] * R, flora, slope, turf) : 0;
  return flora;
}

// A terrain worker's job 'grass' (terrain/chunkWorker.js; asked by Grass._askWorkers): m.ij the places
// (absolute cells, pairs), m.cell, m.turf, the anchor's plane (m.A, m.e, m.n, m.ox, m.oy) and m.sea;
// flowers: the world's flowerTable. Four numbers a place and its flora.
export function grassJob(hs, flowers, m) {
  const n = m.ij.length >> 1, data = new Float32Array(n * 4), flora = new Uint8Array(n);
  const frame = { A: m.A, e: m.e, n: m.n, ox: m.ox, oy: m.oy, sea: m.sea, flowers };
  for (let k = 0; k < n; k++) flora[k] = sampleGrass(hs, frame, m.ij[2 * k], m.ij[2 * k + 1], m.cell, m.turf, data, 4 * k);
  return { data: data.buffer, flora: flora.buffer };
}
