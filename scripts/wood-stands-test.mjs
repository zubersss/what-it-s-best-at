// A closed wood's glades, stands and groves of blossom (life/treeBlock.js: GLADE, STAND; the
// flora of worlds/haven.js), on Haven's own land round the wood of the views from the air,
// without a browser (10 s):   node scripts/wood-stands-test.mjs [--break park|noglade|mixed|noblossom|canopy|groves]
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
import { SPECIES, standKindsYear } from '../src/life/cover.js';
import { standGlsl, standLeans, fallShare, standDrift } from '../src/life/stand.js';
import { runGlsl } from './lib/glslRun.mjs';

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
        out.set(`${bi}:${bj}:${r.trees[q + 8].toFixed(7)}:${r.trees[q + 7].toFixed(7)}`, { x: (to - lon) * mLon + pi * 1e5, y: (tl - lat) * mLat, sp: r.trees[q + 6], tall: r.trees[q + 3], wide: r.trees[q + 4], forest: cls >= 1 && cls <= 5, d: [X / l, Y / l, Z / l], h: l - R, lat: tl });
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
// (canopy: the ground's canopy asks its stands one cell off the trees')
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
  const gg = runGlsl(gladeGlsl()), glsl = (p) => gg.fn.gladeAt(p);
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
// 5. the canopy's stands are the trees' (life/stand.js): the ground beyond the trees drawn one by
// one colours a wood by the share of its trees that drop their leaves in the stand there, worked
// out by the shader's own text from the kinds the page hands it (life/cover.js standKindsYear).
{
  const g = runGlsl(standGlsl());
  const kinds = new Float32Array(32); let worst = 0, n = 0;
  const shift = BREAK === 'canopy' ? 230 : 0;
  const sq = new Map();
  for (const a of now.values()) {
    if (!a.forest || SPECIES[a.sp].blossom) continue;
    standKindsYear(world, a.lat, kinds);
    const ld = world.life.trees.line, line = Math.max(200, ld.base - ld.perDeg * Math.max(0, Math.abs(a.lat) - (ld.from ?? 0)));
    const x = Math.min(6.999, Math.max(0, a.h / (line / 7))), i = Math.floor(x);
    const p = a.d.map((v) => Math.fround(v * R + shift)), sl = g.fn.standLeans(p);
    const kv = (j) => [...kinds.slice(j * 4, j * 4 + 4)];
    const fa = g.fn.standFall(kv(i), sl), fb = g.fn.standFall(kv(i + 1), sl), got = fa < 0 || fb < 0 ? Math.max(fa, fb) : fa + (fb - fa) * (x - i);
    if (n++ % 5 === 0) {
      const js = standLeans(a.d[0] * R, a.d[1] * R, a.d[2] * R), list = kv(i).filter((e) => e).map((e, j) => [j, Math.abs(e), e < 0]);
      const want = fallShare(list, (j) => list[j][2], js[0], js[1]), gj = g.fn.standFall(kv(i), g.fn.standLeans(a.d.map((v) => Math.fround(v * R))));
      worst = Math.max(worst, Math.abs(gj - want), Math.abs(g.fn.standLeans(a.d.map((v) => Math.fround(v * R)))[0] - js[0]));
    }
    const c = `${Math.floor(a.x / 60)}:${Math.floor(a.y / 60)}`, m = sq.get(c) || sq.set(c, { k: 0, fall: 0, pred: 0 }).get(c);
    m.k++; m.fall += SPECIES[a.sp].fall ? 1 : 0; m.pred += got;
  }
  let err = 0, cells = 0, lo = 0, hi = 0;
  for (const m of sq.values()) { if (m.k < 20) continue; cells++; const act = m.fall / m.k, pr = m.pred / m.k; err += Math.abs(act - pr); if (act < 0.05) lo++; if (act > 0.25) hi++; }
  err /= Math.max(1, cells);
  check(worst < 0.01, `the stands as the shader works them out (its own text, the place rounded to a float) are the trees': the largest difference ${worst.toFixed(4)} (under 0.01)`);
  check(cells > 200 && err < 0.12 && lo > 0.05 * cells && hi > 0.05 * cells,
    `the canopy's share of trees that drop their leaves is the trees' own: in ${cells} squares of 60 m it is off by ${err.toFixed(3)} on average (under 0.12), ${lo} squares nearly all evergreen and ${hi} a quarter and more leaf-dropping (each over 5 in a hundred)`);
}
// 6. ... and so are its groves of blossom: the share of a wood's trees in flower as the vertex
// shader works it out (the flowering kinds' weight by height times standDrift, against the rest)
{
  const g = runGlsl(standGlsl()), kinds = new Float32Array(32), bl = new Float32Array(8);
  let worst = 0, n = 0; const sq = new Map(), shift = BREAK === 'groves' ? 400 : 0;
  for (const a of now.values()) {
    if (!a.forest) continue;
    standKindsYear(world, a.lat, kinds, null, bl);
    const ld = world.life.trees.line, line = Math.max(200, ld.base - ld.perDeg * Math.max(0, Math.abs(a.lat) - (ld.from ?? 0)));
    const i = Math.min(6, Math.floor(Math.min(6.999, Math.max(0, a.h / (line / 7))))), x = Math.min(6.999, Math.max(0, a.h / (line / 7))) - i;
    const p = a.d.map((v) => Math.fround(v * R + shift)), sl = g.fn.standLeans(p);
    const kv = (j) => [...kinds.slice(j * 4, j * 4 + 4)], wa = g.fn.standSum(kv(i), sl), wb = g.fn.standSum(kv(i + 1), sl);
    const wAll = wa[0] + (wb[0] - wa[0]) * x, bw = (bl[i] + (bl[i + 1] - bl[i]) * x) * g.fn.standDrift(p), share = bw / Math.max(1e-6, wAll + bw);
    if (n++ % 9 === 0) worst = Math.max(worst, Math.abs(g.fn.standDrift(a.d.map((v) => Math.fround(v * R))) - standDrift(a.d[0] * R, a.d[1] * R, a.d[2] * R)));
    const c = `${Math.floor(a.x / 60)}:${Math.floor(a.y / 60)}`, m = sq.get(c) || sq.set(c, { k: 0, fl: 0, pred: 0 }).get(c);
    m.k++; m.fl += SPECIES[a.sp].blossom ? 1 : 0; m.pred += share;
  }
  let inP = 0, inN = 0, outP = 0, outN = 0;
  for (const m of sq.values()) { if (m.k < 20) continue; const pr = m.pred / m.k; if (pr > 0.04) { inP += m.fl; inN += m.k; } else if (pr < 0.01) { outP += m.fl; outN += m.k; } }
  const inS = inP / Math.max(1, inN), outS = outP / Math.max(1, outN);
  check(worst < 0.02, `the groves as the shader works them out are the trees': the largest difference in the drift ${worst.toFixed(4)} (under 0.02)`);
  check(inN > 200 && inS > 4 * outS && inS > 0.03, `the canopy's groves of blossom are where the trees flower: ${(100 * inS).toFixed(1)} in a hundred of the trees flower in the squares the canopy calls groves, ${(100 * outS).toFixed(2)} in those it calls none (four times and more)`);
}
console.log(failed ? `wood-stands-test: ${failed} FAILED` : 'wood-stands-test: all passed');
process.exit(failed ? 1 : 0);
