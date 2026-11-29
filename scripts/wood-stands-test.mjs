// A closed wood's glades, stands and groves of blossom (life/treeBlock.js: GLADE, STAND; the
// flora of worlds/haven.js), on Haven's own land round the wood of the views from the air,
// without a browser (10 s):   node scripts/wood-stands-test.mjs [--break park|noglade|mixed|noblossom]
//
// From the air an unbroken wood with its kinds mixed tree by tree was "an even lawn-green rug"
// (the critic of 2026-11-29). The promises:
//   1. OPEN COUNTRY AS IT WAS. A tree that stands where the land is not forest proper (parkland,
//      wood edges, meadows, dry country: every class but 1..5) is the same tree, to the last
//      number, as with the rule off. The opening place stands in such country.
//   2. GLADES. In forest proper 2 to 9 in a hundred of the trees stand back, and they stand back
//      together: nine in ten of the places left empty have three more within 12 m (an opening,
//      not a tree missing here and there). Nothing is added: the trees are a subset.
//   3. STANDS. In squares of 60 m with 20 trees and more, the leading kind has a clearly larger
//      share than when the kinds are mixed tree by tree (by 0.12 and more), and at least three
//      kinds lead somewhere.
//   4. BLOSSOM INSIDE THE WOOD. 1 to 5 in a hundred of the forest's trees flower, and three in
//      four of those have another within 20 m (groves, not polka dots).
// Fails (exit 1) on any broken promise; --break puts a fault in to see its check fail.
import { loadWorld } from './lib/loadWorld.mjs';
import { setMadeCover } from './lib/madeCover.mjs';
import { treeBlock, blockDeg, blockLon, TREE_FLOATS, GLADE, STAND, gladeAt } from '../src/life/treeBlock.js';
import { gladeGlsl } from '../src/life/glade.js';
import { SPECIES } from '../src/life/cover.js';

const BREAK = (() => { const i = process.argv.indexOf('--break'); return i > 0 ? process.argv[i + 1] : null; })();
// (two squares: the wood of the views from the air, all forest proper; and the opening place,
// parkland with a wood's edge in it)
const PLACES = [{ lat: -58.68, lon: 26.99, span: 1800 }, { lat: -48.54992, lon: 49.05567, span: 900 }];
const { world, hs } = await loadWorld('haven');
const R = world.radius, rad = Math.PI / 180, DEG = blockDeg(R), mLat = rad * R;
if (BREAK === 'noblossom') hs.life.flora = hs.life.flora.map((f) => ({ ...f, mix: f.mix.filter((e) => !SPECIES[e[0]].blossom || f.near || f.classes) }));

let failed = 0;
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };

// every tree of the square: { key, x (m east), y (m north), sp, tall, wide, forest }
function wood() {
  const out = new Map();
  for (const [pi, { lat, lon, span }] of PLACES.entries()) {
  setMadeCover(hs, world, lat, lon, { tiles: 5 });
  const mLon = rad * R * Math.cos(lat * rad), half = span / 2, bi0 = Math.floor((lat - half / mLat) / DEG), bi1 = Math.floor((lat + half / mLat) / DEG);
  for (let bi = bi0; bi <= bi1; bi++) {
    const dLon = blockLon(bi, DEG), bj0 = Math.floor((lon - half / mLon) / dLon), bj1 = Math.floor((lon + half / mLon) / dLon);
    for (let bj = bj0; bj <= bj1; bj++) {
      const r = treeBlock(hs, bi, bj, world.life.trees.spacing ?? 7);
      for (let k = 0, q = 0; k < r.count; k++, q += TREE_FLOATS) {
        const X = r.origin[0] + r.trees[q], Y = r.origin[1] + r.trees[q + 1], Z = r.origin[2] + r.trees[q + 2], l = Math.hypot(X, Y, Z);
        const cls = hs.coverAt(X / l, Y / l, Z / l) & 255, tl = Math.asin(Z / l) / rad, to = ((Math.atan2(Y, X) / rad) + 360) % 360;
        out.set(`${bi}:${bj}:${r.trees[q + 8].toFixed(7)}:${r.trees[q + 7].toFixed(7)}`, { x: (to - lon) * mLon + pi * 1e5, y: (tl - lat) * mLat, sp: r.trees[q + 6], tall: r.trees[q + 3], wide: r.trees[q + 4], forest: cls >= 1 && cls <= 5, d: [X / l, Y / l, Z / l] });
      }
    }
  }
  }
  return out;
}
const keep = { few: GLADE.few, many: GLADE.many, lean: STAND.lean, age: STAND.age };
const set = (on) => { GLADE.few = on ? keep.few : 9; GLADE.many = on ? keep.many : 9; STAND.lean = on ? keep.lean : 0; STAND.age = on ? keep.age : 0; };
set(false); const plain = wood();
set(true);
if (BREAK === 'park') { GLADE.everywhere = true; STAND.everywhere = true; }
if (BREAK === 'noglade') { GLADE.few = 9; GLADE.many = 9; }
if (BREAK === 'mixed') STAND.lean = 0;
const now = wood();

// 1. open country as it was
{
  let open = 0, changed = 0, gone = 0, added = 0;
  for (const [k, a] of plain) { if (a.forest) continue; open++; const b = now.get(k); if (!b) gone++; else if (b.sp !== a.sp || b.tall !== a.tall || b.wide !== a.wide) changed++; }
  for (const k of now.keys()) if (!plain.has(k)) added++;
  check(open > 200 && changed === 0 && gone === 0, `open country as it was: ${open} trees outside forest proper, ${changed} changed, ${gone} gone`);
  check(added === 0, `nothing is added: every tree stood there before (${added} new)`);
}
// 2. glades
{
  const forest = [...plain].filter(([, a]) => a.forest), goneList = forest.filter(([k]) => !now.has(k)).map(([, a]) => a);
  const share = goneList.length / Math.max(1, forest.length);
  // (a grid of the empty places, 12 m to a cell: neighbours in the nine cells about)
  const grid = new Map(), cell = (a) => `${Math.floor(a.x / 12)}:${Math.floor(a.y / 12)}`;
  for (const a of goneList) { const c = cell(a); (grid.get(c) || grid.set(c, []).get(c)).push(a); }
  let together = 0;
  for (const a of goneList) {
    let n = 0; const cx = Math.floor(a.x / 12), cy = Math.floor(a.y / 12);
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) for (const b of grid.get(`${cx + i}:${cy + j}`) || []) if (b !== a && Math.hypot(b.x - a.x, b.y - a.y) < 12) n++;
    if (n >= 3) together++;
  }
  // (and the rule others ask, gladeAt by a place's direction and the world's radius, is the
  // trees' own: the grass makes a glade a meadow by it. No tree stands where it says 1; where
  // it says 0 no tree stood back.)
  let inGlade = 0, lost = 0;
  for (const [k, a] of forest) { const g = gladeAt(a.d[0], a.d[1], a.d[2], R); if (now.has(k) && g >= 1) inGlade++; if (!now.has(k) && g <= 0) lost++; }
  check(BREAK === 'noglade' || (inGlade === 0 && lost === 0), `the glades others are told of are the trees' own: ${inGlade} trees stand where gladeAt says a glade, ${lost} stood back where it says wood`);
  check(share > 0.02 && share < 0.09 && together / Math.max(1, goneList.length) > 0.9,
    `glades: ${(100 * share).toFixed(1)} in a hundred of the forest's ${forest.length} trees stand back (2 to 9), ${(100 * together / Math.max(1, goneList.length)).toFixed(0)} in a hundred of them together (three more within 12 m)`);
}
// (and the rule as a shader works it out, made into JavaScript from its own text: the ground's
// raised canopy opens where the trees stand back)
{
  const text = gladeGlsl(), m = text.match(/float gladeAt\(vec3 p\) \{([\s\S]*?)\n\}/);
  if (!m) throw new Error('gladeGlsl() has no gladeAt this test can read: teach the test');
  const body = m[1].replace(/dot\(p, vec3\(([^)]+)\)\)/g, (x, v) => { const [a, b, c] = v.split(',').map((t) => t.trim()); return `(p[0] * ${a} + p[1] * ${b} + p[2] * ${c})`; }).replace(/\bfloat /g, 'const ').replace(/\bsin\(/g, 'Math.sin(');
  const glsl = new Function('p', `const smoothstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }; ${body}`);
  let worst = 0, n = 0, open = 0; const f32 = Math.fround;
  for (const [, a] of plain) { if (!a.forest || (n++ % 7)) continue; const p = a.d.map((v) => f32(v * R)), want = gladeAt(a.d[0], a.d[1], a.d[2], R), got = glsl(p); worst = Math.max(worst, Math.abs(got - want)); if (want > 0.5) open++; }
  check(BREAK === 'noglade' || (open > 20 && worst < 0.02), `the rule as a shader works it out (its own text, the place rounded to a float) is the trees' rule: ${open} places in a glade among those asked, the largest difference ${worst.toFixed(4)} (under 0.02)`);
}
// 3. stands
const leading = (trees) => {
  const cells = new Map();
  for (const a of trees.values()) { if (!a.forest || SPECIES[a.sp].blossom) continue; const c = `${Math.floor(a.x / 60)}:${Math.floor(a.y / 60)}`; const m = cells.get(c) || cells.set(c, new Map()).get(c); m.set(a.sp, (m.get(a.sp) || 0) + 1); }
  let sum = 0, n = 0; const leaders = new Map();
  for (const m of cells.values()) { let tot = 0, best = 0, who = -1; for (const [sp, k] of m) { tot += k; if (k > best) { best = k; who = sp; } } if (tot < 20) continue; sum += best / tot; n++; leaders.set(who, (leaders.get(who) || 0) + 1); }
  return { share: sum / Math.max(1, n), cells: n, kinds: [...leaders].filter(([, k]) => k >= 0.03 * n).length };
};
{
  const a = leading(plain), b = leading(now);
  check(b.cells > 200 && b.share - a.share > 0.12 && b.kinds >= 3,
    `stands: in ${b.cells} squares of 60 m the leading kind is ${(100 * b.share).toFixed(0)} in a hundred of the trees (mixed tree by tree: ${(100 * a.share).toFixed(0)}), and ${b.kinds} kinds lead somewhere (3 and more)`);
}
// 4. blossom inside the wood
{
  const forest = [...now.values()].filter((a) => a.forest), fl = forest.filter((a) => SPECIES[a.sp].blossom), share = fl.length / Math.max(1, forest.length);
  let grove = 0; for (const a of fl) if (fl.some((b) => b !== a && Math.hypot(b.x - a.x, b.y - a.y) < 20)) grove++;
  check(share > 0.01 && share < 0.05 && grove / Math.max(1, fl.length) > 0.75,
    `blossom inside the wood: ${(100 * share).toFixed(1)} in a hundred of the forest's trees flower (1 to 5), ${(100 * grove / Math.max(1, fl.length)).toFixed(0)} in a hundred of them with another within 20 m`);
}
console.log(failed ? `wood-stands-test: ${failed} FAILED` : 'wood-stands-test: all passed');
process.exit(failed ? 1 : 0);
