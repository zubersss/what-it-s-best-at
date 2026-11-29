// A tree one flies past (60 to 240 m: its pictures, its crown's top, its solid make), by the
// vertex shader's own lines and the game's own lists, without a browser (20 s):
//   node scripts/trees-motion-test.mjs [--break pinch|blossom|bare|shadow|thin|handed]
//
// From the cold review of 2026-11-29 (docs/briefs/trees-motion-review.md), whose findings no
// picture from a standing camera could show. The promises, each asked of TREE_VERT's text made
// into JavaScript (scripts/lib/treesInNode.mjs) or of the real Trees flown over a made-up wood:
//   1. NO PINCH. Through the band of angles in which a tree's solid takes over from its pictures,
//      the larger of the two is never under 95 in a hundred of its size (crossed by g and 1 - g
//      both were half size in the middle: every tree pinched as one flew past it).
//   2. A TREE IN FLOWER IS NOT BARE. A cherry in full flower with no leaf, looked down on, is its
//      solid, as it is beyond the 240 m line (it was pictures and a plate inside the line).
//   3. A BARE TREE IS DRAWN FROM EVERY ANGLE. At every angle, for every bareness and flowering,
//      a far-made tree's pictures or its solid stand at half their size at least (a bare tree
//      looked down on from steeper than 68 degrees was drawn by nothing).
//   4. A SHADOW IS NEVER FROM THE EYE. In the shadow pass nothing that shapes the tree reads
//      where the eye is (the crown top's shadow swelled to 1.8 times its width as one climbed).
//   5. THE CROWN'S TOP THINS AS THE FAR FOREST'S. A part-bare tree's crown top is thinned clump
//      by clump, ROSETTE_THIN times as much as its upright pictures, and not while it flowers.
//   6. ONLY THE SOLIDS THAT CAN SHOW ARE HANDED OVER, and every one that can: walking and 25 m
//      over a wood's floor none; higher, every tree whose solid the shader would draw is inside
//      its list's count, on the first frame after empty lists too.
// Fails (exit 1) on a broken promise; --break puts a fault in to see its check fail.
import { makeTrees, shaderLines, shadowShapeLines, culled, instance, TREE_VERT, FORM, ss } from './lib/treesInNode.mjs';
import { ROSETTE_THIN } from '../src/life/trees.js';

const BREAK = (() => { const i = process.argv.indexOf('--break'); return i > 0 ? process.argv[i + 1] : null; })();
let failed = 0;
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };
// (a fault is put into a copy of the shader's text: the game's own is never changed)
const swap = (text, from, to) => { if (!text.includes(from)) throw new Error(`--break ${BREAK}: the line it changes is not in TREE_VERT any more: teach the test`); return text.split(from).join(to); };
let text = TREE_VERT;
if (BREAK === 'pinch') text = swap(swap(text, 'cardKeep(solidG)', '(1.0 - solidG)'), 'solidGrow(solidG)', 'solidG');
if (BREAK === 'blossom') text = swap(text, 'iB.w * (1.0 - max(iE.w, 0.0))', 'iB.w');
if (BREAK === 'bare') text = swap(text, ' * cardKeep(solidG), bare)', ' * cardKeep(solidG), 0.0)');
if (BREAK === 'shadow') text = swap(text, '#ifdef TREE_DEPTH\n#else\n  if (aCrown.z > 2.5 && !solidMake)', '#ifdef TREE_DEPTH\n  if (aCrown.z > 2.5) p.xz *= mix(0.55, 1.0, smoothstep(0.3, 0.72, dot(-normalize(foot + uTreeUp * (iA.w * 0.7)), uTreeUp)));\n#else\n  if (aCrown.z > 2.5 && !solidMake)');
const far = shaderLines(text);
const DEG = 180 / Math.PI, v0 = { iF: 1, downT: 0, footLen: 120, gone: 0, flower: -1, uSolid: 1 };

// the JS twins of the cross-over against the shader's (farTreeForm.js)
{
  let worst = 0;
  for (let k = 0; k <= 100; k++) { const g = k / 100; worst = Math.max(worst, Math.abs(FORM.solidGrow(g) - ss(0, 0.5, g)), Math.abs(FORM.cardKeep(g) - (1 - ss(0.5, 1, g)))); }
  check(worst < 1e-12, `the cross-over's rule in JavaScript is the one written down (largest difference ${worst.toExponential(1)})`);
}
// 1. no pinch
for (const [name, iF, a, b] of [['a broad crown, a pine, a bush', 1.25, FORM.SOLID_B0, FORM.SOLID_B1], ['a fir, a palm', 1, FORM.SOLID0, FORM.SOLID1]]) {
  let least = 1, at = 0;
  for (let k = 0; k <= 200; k++) {
    const downT = a + (b - a) * k / 200, on = far({ ...v0, iF, downT }), off = far({ ...v0, iF, downT, uSolid: 0 });
    const pictures = off.rose > 0 ? on.rose / off.rose : 1, larger = Math.max(on.grow, pictures);          // (the crown top's width against what it is with no solid: the pictures' share kept)
    if (larger < least) { least = larger; at = downT; }
  }
  check(least >= 0.95, `no pinch, ${name}: through the band the larger of the solid and the pictures is ${(100 * least).toFixed(0)} in a hundred of its size at least${least < 1 ? ` (least at ${(Math.asin(at) * DEG).toFixed(0)} degrees down)` : ''}`);
}
// 2. a tree in flower is not bare
{
  const cherry = far({ ...v0, iF: 2.25, downT: 0.8, gone: 1, flower: 1 }), leafless = far({ ...v0, iF: 2.25, downT: 0.8, gone: 1, flower: -1 });
  check(cherry.solidG > 0.99 && leafless.solidG === 0, `a cherry in full flower with no leaf, looked down on at 53 degrees, is its solid (share ${cherry.solidG.toFixed(2)}); a tree simply bare is not (${leafless.solidG.toFixed(2)})`);
}
// 3. drawn from every angle
{
  let least = 1, where = '';
  for (const iF of [1, 1.25]) for (const flower of [-1, 0, 0.5, 1]) for (let g = 0; g <= 10; g++) for (let k = 0; k <= 100; k++) {
    const downT = k / 100, r = far({ ...v0, iF, downT, gone: g / 10, flower }), drawn = Math.max(r.edge, r.grow * (r.solidG > 0 ? 1 : 0));
    if (drawn < least) { least = drawn; where = `${iF === 1 ? 'a fir' : 'a broad crown'}, ${g * 10} in a hundred of its leaves gone, ${flower < 0 ? 'no flowers' : 'in flower ' + flower}, ${(Math.asin(downT) * DEG).toFixed(0)} degrees down`; }
  }
  check(least >= 0.5, `drawn from every angle: a far-made tree's pictures or its solid stand at ${(100 * least).toFixed(0)} in a hundred of their size at least (least: ${where})`);
}
// 4. a shadow is never from the eye
{
  const lines = shadowShapeLines(text), bad = lines.filter((l) => /foot|downT|uAnchorRel|cameraPosition|viewMatrix/.test(l));
  check(lines.length > 0 && bad.length === 0, `the shadow pass shapes a tree by ${lines.length} line(s), none of which reads where the eye is${bad.length ? ': ' + bad[0].slice(0, 90) : ''}`);
}

// ---- the real Trees over a made-up wood ---------------------------------------------------------
const MIX = [[61, 2], [4, 2], [27, 1], [5, 1], [64, 0.8], [65, 0.4]], TOT = MIX.reduce((a, m) => a + m[1], 0);
const W = makeTrees({ treeOf: (rnd) => { let r = rnd() * TOT, sp = MIX[0][0]; for (const [s, w] of MIX) { if (r < w) { sp = s; break; } r -= w; } return { tall: 8 + 30 * rnd(), wide: 0.9, species: sp, own: rnd() }; } });
const { trees, rig, place } = W;
// 5. the crown's top thins as the far forest's
{
  const vs = trees.material.vertexShader.split('\n').map((l) => l.trim()), fs = trees.material.fragmentShader;
  let rosetteLine = vs.find((l) => /^bool rosette = /.test(l)), thinLine = vs.find((l) => /^float picThin = /.test(l));
  if (!rosetteLine || !thinLine) throw new Error('the trees\' vertex shader has no "bool rosette" / "float picThin" line any more: teach the test');
  if (BREAK === 'thin') thinLine = swap(thinLine, 'aLeaf > 3.5 || rosette ?', 'aLeaf > 3.5 ?');
  const thin = new Function('v', `const max = Math.max, { iF, aLeaf } = v, aCrown = { z: v.crownZ }, iB = { w: v.gone }, iE = { w: v.flower }; ${rosetteLine.replace(/^bool /, 'const ')} ${thinLine.replace(/^float /, 'const ')} return picThin;`);
  const top = thin({ iF: 1, aLeaf: 3, crownZ: 3, gone: 0.3, flower: -1 }), card = thin({ iF: 1, aLeaf: 4, crownZ: 1, gone: 0.3, flower: -1 }), spray = thin({ iF: 0, aLeaf: 3, crownZ: 0, gone: 0.3, flower: -1 }), dome = thin({ iF: 2, aLeaf: 3, crownZ: 3.2, gone: 0.3, flower: -1 }), inFlower = thin({ iF: 1, aLeaf: 3, crownZ: 3, gone: 1, flower: 1 });
  // (and the far mesh's crown top really is a card of aLeaf 3: the reason the rule names it)
  let tops = 0, asCards = 0;
  for (const trio of trees.sets.flat()) { const g = trio[2].geo, C = g.attributes.aCrown.array, L = g.attributes.aLeaf.array; for (let i = 0; i < L.length; i++) if (C[i * 3 + 2] > 2.5) { tops++; if (L[i] > 3.5) asCards++; } }
  check(Math.abs(top - 0.3 * ROSETTE_THIN) < 1e-6 && Math.abs(card - 0.3) < 1e-6 && Math.abs(spray - 0.3) < 1e-6 && Math.abs(dome - 0.3) < 1e-6 && inFlower === 0 && /vLeaf > 3\.5 \|\| vCrown\.z > 2\.5 \? treeThinned\(/.test(fs) && tops > 0 && asCards === 0,
    `a part-bare tree's crown top is thinned ${(top / 0.3).toFixed(1)} times as much as its upright pictures (${ROSETTE_THIN}), clump by clump, and not in flower (${inFlower}); a spray and a solid's dome by the leaves gone (${spray}, ${dome}); ${tops} crown-top vertices in the far meshes, ${asCards} of them marked as upright pictures`);
}
// 6. only the solids that can show are handed over, and every one that can
{
  const lines = shaderLines(TREE_VERT);          // (the game's own text here, whatever the fault)
  const count = () => {
    let handed = 0, wanted = 0, missed = 0, far = 0;
    for (const trio of trees.sets.flat()) {
      const s = trio[2], sol = trio.solid, n = sol.mesh.visible ? sol.geo.instanceCount : 0; handed += n; far += s.count;
      for (let i = 0; i < s.count; i++) { if (culled(trees, s, i)) continue; if (lines({ ...instance(trees, s, i), iF: sol.geo.attributes.iF.array[0] }).solidG > 0) { wanted++; if (i >= n) missed++; } }
    }
    return { handed, wanted, missed, far };
  };
  const fly = (h) => { place(0, 3, h); rig.velocity.set(0, 0, 0); trees.dirty = true; trees.update(rig, 265, 0); if (BREAK === 'handed') for (const s of trees.solids) { s.geo.instanceCount = s.far.count; s.mesh.visible = s.far.mesh.visible; } const a = count(); trees.update(rig, 265, 0.03); return a; };
  const rows = [1.7, 25, 45, 60, 100, 160].map((h) => [h, fly(h)]);
  const none = rows.filter(([h]) => h <= 25).every(([, r]) => r.handed === 0), all = rows.every(([, r]) => r.missed === 0), some = rows.find(([h]) => h === 100)[1].wanted > 100, r45 = rows.find(([h]) => h === 45)[1];
  check(none && all && some && r45.handed < 0.25 * r45.far,
    `solids handed over (wanted by the shader; wanted and not handed over), by the eye's height over the wood's floor: ${rows.map(([h, r]) => `${h} m: ${r.handed} (${r.wanted}; ${r.missed})`).join(', ')}; of ${r45.far} trees in the far lists`);
  // the first frame after empty lists
  trees.setWorld(W.world); for (const [k, b] of W.blocks) trees.blocks.set(k, b);
  trees.serial = W.terrain.coverSerial * 100000 + W.terrain.ringSerial; trees.atlasReady = true;
  place(0, 3, 120); trees.dirty = true; trees.update(rig, 265, 0);
  const first = count(), shown = trees.sets.flat(2).filter((s) => s.count > 0 && !s.mesh.visible).length;
  check(first.wanted > 100 && first.missed === 0 && shown === 0, `the first frame after empty lists, 120 m over the wood: ${first.wanted} solids wanted, ${first.missed} not handed over, ${shown} lists made and not shown`);
}
console.log(failed ? `trees-motion-test: ${failed} FAILED` : 'trees-motion-test: all passed');
process.exit(failed ? 1 : 0);
