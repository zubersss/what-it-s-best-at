// THE ROOF's promises (life/farTreeForm.js ROOF_GLSL, the shader's own text run in Node; the
// ground's canopy carries the crowns of the far trees that are not drawn):
//  1. nothing where every tree is drawn (gone 0), at any place;
//  2. no crown cut along a lattice line: the 2 x 2 block searched is enough (against a search of 4 x 4);
//  3. a crown has a light side and a shade side by the Sun (a place toward the Sun keeps most of it, a place turned from it next to none);
//  4. crowns of many sizes, and a closed roof where all are patterned (over 3 in 4 of the ground under a crown);
//  5. more crowns the more trees are left out, and a crown never shrinks as trees go;
//  6. the means the ground's shader fades to where a crown is under a pixel (roofSunMean, roofCover in terrain/terrainMaterial.js) are the pattern's own.
//   node scripts/roof-test.mjs [--break lattice|side|mean]
import fs from 'node:fs';
import { runGlsl } from './lib/glslRun.mjs';
import { CROWN_GLSL, ROOF_GLSL, ROOF_R1, ROOF_JIT, ROOF_CELLS, crownNeighbour } from '../src/life/farTreeForm.js';

const brk = process.argv.includes('--break') ? process.argv[process.argv.indexOf('--break') + 1] : '';
let text = CROWN_GLSL + ROOF_GLSL;
if (brk === 'lattice') text = text.replace(/\(h\.xy - 0\.5\) \* [\d.]+/, '(h.xy - 0.5) * 0.95');
if (brk === 'side') text = text.replace('crownSide(dot(nC, sun))', 'crownSide(0.6)');
const ground = fs.readFileSync(new URL('../src/terrain/terrainMaterial.js', import.meta.url), 'utf8');
let means = ground.match(/float roofSunMean\(float su\)[^\n]*\n\s*float roofCover\(float gone\)[^\n]*/)?.[0] || '';
if (brk === 'mean') means = means.replace('1.1 * su', '0.6 * su');
const g = runGlsl(text + means, {}, { f32: false });
// (the same pattern with a block of 4 x 4 searched: what 2 x 2 must agree with)
const wide = runGlsl(CROWN_GLSL + text.slice(text.indexOf('vec4 roofCrowns')).replace('floor(p - 0.5)', 'floor(p - 0.5) - 1.0').replace('j < 2', 'j < 4').replace('i < 2', 'i < 4').replace('roofCrowns', 'roofWide').split('float roofSun')[0], {}, { f32: false });
let fails = 0; const check = (name, ok, note = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${note ? ': ' + note : ''}`); if (!ok) fails++; };
let seed = 5; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const warpAt = (u, v) => [0.5 * Math.sin(u * 31.4 + 2 * Math.sin(v * 19)), 0.5 * Math.sin(v * 27 + 2 * Math.sin(u * 23 + 1))];

{ let worst = 0; for (let i = 0; i < 4000; i++) { const u = rnd() * 16, v = rnd() * 16; worst = Math.max(worst, g.fn.roofCrowns([u, v], warpAt(u, v), 0, 16)[2]); }
  check('nothing where every tree is drawn', worst === 0, `highest ${worst}`); }
{ let bad = 0, n = 6000; for (let i = 0; i < n; i++) { const u = rnd() * 16, v = rnd() * 16, gone = rnd(), a = g.fn.roofCrowns([u, v], [0, 0], gone, 16), b = wide.fn.roofWide([u, v], [0, 0], gone, 16); if (Math.abs(a[2] - b[2]) > 1e-9) bad++; }
  check('no crown cut along a lattice line (2 x 2 cells against 4 x 4)', bad === 0 && ROOF_R1 <= 1 - ROOF_JIT / 2 + 1e-9, `${bad} of ${n} places differ`); }
{ const sun = [-Math.cos(0.7), 0, Math.sin(0.7)], toward = g.fn.roofSun([-0.7, 0, 0.51, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1], sun, 6, 1), away = g.fn.roofSun([0.7, 0, 0.51, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1], sun, 6, 1);
  check('a light side and a shade side by the Sun', toward > 0.75 && away < 0.08, `toward ${toward.toFixed(2)}, turned away ${away.toFixed(2)}`); }
const stats = (gone, su) => {
  const sun = [-Math.sqrt(1 - su * su), 0, su], gap = Math.min(crownNeighbour(9, 1, su), 0.85); let cover = 0, onCrown = 0, n = 0;
  for (let y = 0; y < 150; y++) for (let x = 0; x < 150; x++) { const u = x * 0.0113 + 3, v = y * 0.0113 + 5, rc = g.fn.roofCrowns([u, v], warpAt(u, v), gone, 16); n++; if (rc[2] > 0) { cover++; onCrown += g.fn.roofSun(rc, [1, 0, 0], [0, 1, 0], [0, 0, 1], sun, 6, 1); } }
  return { cover: cover / n, sun: onCrown / Math.max(cover, 1), gap };
};
{ const sizes = new Map(); for (let y = 0; y < 400; y++) for (let x = 0; x < 400; x++) { const u = x * 0.004 + 2, v = y * 0.004 + 7, rc = g.fn.roofCrowns([u, v], [0, 0], 1, 16); if (rc[2] > 0) { const k = rc[3].toFixed(5); sizes.set(k, (sizes.get(k) || 0) + 1); } }
  const a = [...sizes.values()].map((c) => 2 * Math.sqrt(c * (0.004 * 64) ** 2 / Math.PI)).sort((p, q) => p - q), lo = a[Math.floor(a.length * 0.1)], hi = a[Math.floor(a.length * 0.9)], full = stats(1, 0.64);
  check('crowns of many sizes, a closed roof', hi / lo > 1.6 && hi < 12 && full.cover > 0.75, `a tenth under ${lo.toFixed(1)} m across, a tenth over ${hi.toFixed(1)} m (${a.length} crowns, sites ${(64 / ROOF_CELLS).toFixed(1)} m); ${(100 * full.cover).toFixed(0)} % of the ground under a crown`); }
{ let shrink = 0, last = -1, rising = true; for (const gone of [0.1, 0.3, 0.5, 0.7, 0.9, 1]) { const c = stats(gone, 0.64).cover; if (c < last) rising = false; last = c; }
  for (let i = 0; i < 3000; i++) { const u = rnd() * 16, v = rnd() * 16, a = rnd(), b = a + (1 - a) * rnd(); if (g.fn.roofCrowns([u, v], [0, 0], b, 16)[2] < g.fn.roofCrowns([u, v], [0, 0], a, 16)[2] - 1e-9) shrink++; }
  check('more crowns the more trees are left out, none shrinking', rising && shrink === 0, `${shrink} places lower with more trees gone`); }
{ let worst = 0, note = ''; for (const su of [0.21, 0.42, 0.64, 0.8]) for (const gone of [0.44, 0.8, 1]) { const s = stats(gone, su), is = s.gap + (s.sun - s.gap) * s.cover, c = g.fn.roofCover(gone), says = s.gap + (g.fn.roofSunMean(su) - s.gap) * c, e = Math.abs(is - says); if (e > worst) { worst = e; note = `Sun's sine ${su}, ${gone} gone: the pattern keeps ${is.toFixed(3)}, the shader's mean says ${says.toFixed(3)}`; } }
  check('the means the shader fades to are the pattern\'s own (within 0.06 of the Sun)', means !== '' && worst < 0.06, note); }
console.log(fails ? `${fails} FAILED` : 'roof: all ok');
process.exit(fails ? 1 : 0);
