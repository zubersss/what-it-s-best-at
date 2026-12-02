// Where a closed wood has its glades: one rule, in JavaScript for the trees and the grass
// (life/treeBlock.js, life/grass.js) and as GLSL made from the same table for whatever draws
// the wood from afar (the ground's raised canopy), so that an opening the trees leave is an
// opening in the roof seen from the air too.
//
// A sum of plain waves through the world (no lattice, no table of hashes: a shader works it
// out from a place alone, to the same answer as the page): eight some 150 to 320 m long say
// where an opening is, three some 2 km long say where the glade country is (few glades in
// most of a wood, many in some stretches of it). The place is taken on the datum's sphere
// (direction x radius) whatever its height: a height of 600 m would shift it 600 m on a
// world 250 km in radius.
//
// Plain arithmetic: runs in the workers, on the main thread and in Node.

// [kx, ky, kz (radians a metre), phase]
const WAVES = [[0.020279, 0, 0.036652, 0.000344], [-0.013325, 0.012206, 0.014468, 5.785334], [0.002564, -0.029221, 0.011866, 1.817331], [0.011853, 0.01546, 0.002454, 1.32293],
  [-0.024838, -0.004394, -0.003178, 4.582771], [0.028198, -0.017938, -0.013519, 3.347143], [-0.004306, 0.016018, -0.01328, 2.06913], [-0.006291, -0.012113, -0.02467, 4.725288]];
const COUNTRY = [[0.0015868, 0.0031177, 0.0023038, 4.7442751], [-0.0028948, -0.0004624, -0.0005984, 3.4108288], [0.0010908, -0.001086, -0.0017453, 4.3009317]];
// (2026-12-02) The eight waves' peaks alone were the glades: every one an ellipse of one size, a
// wave's length from the next, "polka dots" over every wood from a kilometre up
// (docs/briefs/from-above-3-wood-critic.md, 1). So the place is pushed about first by three
// waves some 500 m long, by up to WARP_M metres (the peaks bent into blots and strung out);
// the level a glade opens at is moved by two waves some 1 km long (SIZE_AMP: here several
// large ones, there none at all); and the rim is broken by three short waves, 44 to 71 m
// (RAG_AMP: a ragged edge of crowns, not a clean oval).
const WARP = [[-0.003878, 0.010812, 0.003749, 3.974011], [-0.000566, -0.001192, 0.010215, 4.229359], [0.007504, -0.00677, -0.008751, 4.443933]];
const SIZE = [[-0.000358, -0.005383, 0.004677, 2.122094], [0.001598, 0.004205, 0.003268, 3.64344]];
const RAG = [[0.030833, 0.116873, -0.076037, 4.94847], [0.041106, -0.061321, 0.081859, 0.699561], [-0.010337, -0.087733, -0.005241, 2.29973]];
export const GLADE_SHAPE = { warpM: 110, sizeAmp: 0.9, ragAmp: 1.1 };

// few, many: the level of the eight waves' sum over which a glade opens, in most of a wood and
// in its glade country (the sum runs -8 .. 8, about 2 at one deviation); edge: how wide the
// thinning at a glade's rim, in the same measure; deep: how far in its rim's dark fringe reaches; country0, country1: the three long waves'
// sum between which the glade country comes in.
export const GLADE = { few: 4.0, many: 2.7, edge: 0.45, deep: 2.4, country0: -0.2, country1: 1.0 };

const ss01 = (x) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };

// How much of a glade a place in forest proper is: 0 in the wood, 1 where no tree stands (the
// rim between thins). dx, dy, dz: the place's direction from the world's centre (a unit
// vector); R: the world's radius.
const wv = (w, x, y, z) => Math.sin(x * w[0] + y * w[1] + z * w[2] + w[3]);
export function gladeAt(dx, dy, dz, R) {
  let x = dx * R, y = dy * R, z = dz * R;
  let g = 0, c = 0, size = 0;
  for (const w of COUNTRY) c += wv(w, x, y, z);
  for (const w of SIZE) size += wv(w, x, y, z);
  const M = GLADE_SHAPE.warpM, ox = M * wv(WARP[0], x, y, z), oy = M * wv(WARP[1], x, y, z), oz = M * wv(WARP[2], x, y, z);
  x += ox; y += oy; z += oz;
  for (const w of WAVES) g += wv(w, x, y, z);
  for (const w of RAG) g += GLADE_SHAPE.ragAmp / RAG.length * wv(w, x, y, z);
  const level = GLADE.few - (GLADE.few - GLADE.many) * ss01((c - GLADE.country0) / (GLADE.country1 - GLADE.country0)) + GLADE_SHAPE.sizeAmp * 0.5 * size;
  return ss01((g - level) / GLADE.edge);
}

// The same in GLSL: float gladeAt(vec3 p), p: the place on the datum's sphere, metres from the
// world's centre (normalize(place) * the world's radius). Made from the table above;
// scripts/wood-stands-test.mjs runs this text against gladeAt.
const f = (v) => { const s = String(v); return /[.e]/.test(s) ? s : s + '.0'; };
const sum = (W) => W.map((w) => `sin(dot(p, vec3(${f(w[0])}, ${f(w[1])}, ${f(w[2])})) + ${f(w[3])})`).join(' + ');
export const gladeGlsl = () => /* glsl */`
// x: gladeAt; y: how far inside the glade, nought at its rim and 1 some 15 to 25 m in (the
// floor near the wall of crowns sees less of the sky: the glade's rim drawn as a dark fringe)
vec2 gladeBoth(vec3 p) {
  float c = ${sum(COUNTRY)};
  float size = ${sum(SIZE)};
  p += ${f(GLADE_SHAPE.warpM)} * vec3(${WARP.map((w) => sum([w])).join(', ')});
  float g = ${sum(WAVES)} + ${f(GLADE_SHAPE.ragAmp / RAG.length)} * (${sum(RAG)});
  float level = ${f(GLADE.few)} - ${f(GLADE.few - GLADE.many)} * smoothstep(${f(GLADE.country0)}, ${f(GLADE.country1)}, c) + ${f(GLADE_SHAPE.sizeAmp * 0.5)} * size;
  return vec2(smoothstep(level, level + ${f(GLADE.edge)}, g), smoothstep(level, level + ${f(GLADE.deep)}, g));
}
float gladeAt(vec3 p) { return gladeBoth(p).x; }
`;
