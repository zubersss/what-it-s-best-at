// The trees answering the powers (docs/briefs/powers.md, part E; life/treePowers.js), without a
// browser (some seconds). The shaders' own text is run (scripts/lib/glslRun.mjs: the damage map's
// reader, the powers' winds and the trees' part of TREE_VERT, as the GPU would, in 32-bit floats)
// over a damage map painted here as part D's raster lays it out; the CPU's parts are the game's own
// classes (life/trees.js over a made-up wood: scripts/lib/treesInNode.mjs).
//
//   1. the JS twins (tiltTurn, tiltAt, gustBend, treeChar, treeGone) are the shader's rules
//   2. gone: a tree on gone ground is thrown out, tree by tree along a ragged edge, never elsewhere
//   3. burnt: bare (all leaves off, every make by its season's own rule), no flowers, charred, its
//      embers glowing while hot; not a solid from above; its shadow thinned (the depth pass reads it)
//   4. laid over: turned whole about its foot toward the lean, to lying on the ground; nothing
//      stretched; seen from above it is no solid (measured against its own up)
//   5. bent by a power's wind: a turn about the foot growing up the tree (its foot stays), not a shear
//   6. cut: what stands above the cut is thrown away pixel by pixel (both passes); the far
//      forest's pictures end at the cut with their picture cut, not squashed; a tree cut through or
//      laid over has no solid and its pictures draw it, by one rule near and far (treeStands)
//   7. the fine shadow tile's rule while the powers turn trees (Trees.fineCount): every vertex of
//      every near make turned lies within treeReachTurned of its trunk
//   8. treesIn: every tree in a disc, a strip and a sector, from the near blocks and a far tile,
//      each once, nearest first; none taken out; what the map did to each (burnt, cut, laid over)
//   9. remove: flagged where they stand the next frame, in the near lists and the far tiles, and
//      never back in a list or a tile made again, nor in the close and near lists made again as
//      one walks; a world keeps its own record; nor when the ground under them is reshaped (the
//      same sites put back metres lower)
//  10. the debris make: a thrown tree drawn exactly where and as it stood, then as the debris turns
//      it; the same after the place it is measured from is taken again, also when that is done in
//      the frame a tree is thrown; slots kept apart; its buffers handed over between frames, only
//      the moving ones as it moves; as burnt as it was and the stump the map left of it
//  11. the ground reshaped: only the blocks it touched are worked out again, and the lists made
//      again once, when all of them are in
//  12. the far forest reads the map only in the tiles the powers reach
//  13. the fine tile counts by the turned reach only while the powers can turn trees near the
//      traveller (a gust near, a mark that lays trees over near), not for the rest of the game
//  14. the near trees read the damage map and the winds only on a frame something of the powers
//      comes within their reach (never missing a tree a mark or a gust reaches)
//
// Run: node scripts/trees-damage-test.mjs [--break twin|gone|burn|lean|shear|cut|upright|reach|doubles|marks|removed|fine|siteset|debris|anchor|upload|burnt|deform|tiles|turn|read]
//      (exit 1 on a failed check; --break puts one fault in, to see its check fail)
import * as THREE from 'three';
import { readFileSync } from 'node:fs';
import { runGlsl } from './lib/glslRun.mjs';
import { makeTrees, shaderLines, culled, TREE_VERT, RAD } from './lib/treesInNode.mjs';
import { DAMAGE, DAMAGE_UNIFORMS, DAMAGE_GLSL } from '../src/powers/damageMap.js';
import { GUST_UNIFORMS, GUST_GLSL, setGusts } from '../src/powers/gusts.js';
import { Scars } from '../src/powers/scars.js';
import * as P from '../src/life/treePowers.js';
import { qTurnJS } from '../src/life/treeDebris.js';
import { setUploadRenderer, flushUploads } from '../src/fx/particles.js';
import { FarForest } from '../src/life/farForest.js';
import { localFrame } from '../src/core/ephemeris.js';

const BREAK = process.argv.includes('--break') ? process.argv[process.argv.indexOf('--break') + 1] : '';
let failed = 0;
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; return ok; };
const swap = (text, from, to) => { if (!text.includes(from)) throw new Error(`--break ${BREAK}: "${from.slice(0, 60)}" is not in the text any more: teach the test`); return text.split(from).join(to); };
const farSrc = readFileSync(new URL('../src/life/farForest.js', import.meta.url), 'utf8');
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a) => Math.hypot(a[0], a[1], a[2]);
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];

// ---- the shader's text: the damage map's reader, the winds, the trees' part of TREE_VERT ------------
let vert = TREE_VERT;
if (BREAK === 'gone') vert = swap(vert, ' || treeDmg.y > 0.5', '');
if (BREAK === 'burn') vert = swap(vert, 'iB = vec4(b.xyz, max(b.w, ch));', 'iB = b;');
if (BREAK === 'lean') vert = swap(vert, 'return d * (min(1.0,', 'return d * 0.0 * (min(1.0,');
if (BREAK === 'shear') vert = swap(vert, 'return v * c + cross(k, v) * s + k * (dot(k, v) * (1.0 - c));', 'return v + t * dot(v, up);');
if (BREAK === 'cut') vert = swap(vert, 'treeCutD = treeDmg.w < 0.0 ? -1e4 : l.y - treeDmg.w;', 'treeCutD = -1e4;');
if (BREAK === 'twin') vert = swap(vert, 'float gustBend(float v) { return 1.3 * ', 'float gustBend(float v) { return 1.2 * ');
if (BREAK === 'upright') vert = swap(vert, ' * uSolid * (treeWhole ? 1.0 : 0.0) : 0.0;', ' * uSolid : 0.0;');
const at0 = vert.indexOf('uniform vec4 uPowerTrees;'), at1 = vert.indexOf('vec3 treePosition(');
if (at0 < 0 || at1 < at0) throw new Error('TREE_VERT has no powers part this test can find: teach the test');
const POWER_TEXT = vert.slice(at0, at1);
check(TREE_VERT.includes(P.TREE_POWER_GLSL) && farSrc.includes('${TREE_POWER_GLSL}') && farSrc.includes('${DAMAGE_GLSL}') && farSrc.includes('${GUST_GLSL}'),
  '0. the near trees and the far forest take the one text of the powers\' rules (TREE_POWER_GLSL), after the damage map\'s reader and the winds');

// A world of Haven's size, the map's plane through P0 (the camera 1.7 m over it)
const R = 250000, LAT = -48.5, LON = 49;
const UP = [Math.cos(LAT * RAD) * Math.cos(LON * RAD), Math.cos(LAT * RAD) * Math.sin(LON * RAD), Math.sin(LAT * RAD)];
const E = [0, 0, 0], N = [0, 0, 0], U = [0, 0, 0]; localFrame(UP, E, N, U);
const P0 = UP.map((v) => v * R), CAM = add(P0, U, 1.7), camV = new THREE.Vector3(...CAM);
// The damage map, painted by a rule of the place on the plane: paint(x, y) -> { burn, gone, heat, cut (m or -1), leanE, leanN, lean, press }
let paint = () => ({});
const byte = (v) => Math.round(Math.min(1, Math.max(0, v)) * 255) / 255;
const SAMPLER = {
  sample(c) {
    // which window and layer (damageMap.js: A fine at (0,0), B fine at (0.5,0), A wide at (0,0.5), B wide at (0.5,0.5))
    const wide = c[1] >= 0.5, layerB = c[0] >= 0.5, u = (c[0] - (layerB ? 0.5 : 0)) * 2 - 0.5, v = (c[1] - (wide ? 0.5 : 0)) * 2 - 0.5;
    const size = DAMAGE.WIN * (wide ? DAMAGE.WIDE : DAMAGE.FINE), x = u * size + (wide ? 0 : DAMAGE_UNIFORMS.uDmgE.value.w), y = v * size + (wide ? 0 : DAMAGE_UNIFORMS.uDmgN.value.w);
    const d = { burn: 0, gone: 0, heat: 0, cut: -1, leanE: 0, leanN: 0, lean: 0, press: 0, ...paint(x, y) };
    return layerB ? [byte(0.5 + 0.5 * d.leanE), byte(0.5 + 0.5 * d.leanN), byte(d.lean), byte(d.press)] : [byte(d.burn), byte(d.gone), byte(d.heat), d.cut < 0 ? 1 : byte(d.cut / DAMAGE.CUT_MAX)];
  },
};
DAMAGE_UNIFORMS.uDmgO.value.set(P0[0] - CAM[0], P0[1] - CAM[1], P0[2] - CAM[2], 1);
DAMAGE_UNIFORMS.uDmgE.value.set(E[0], E[1], E[2], 0); DAMAGE_UNIFORMS.uDmgN.value.set(N[0], N[1], N[2], 0); DAMAGE_UNIFORMS.uDmgW.value.set(0, 0, 0, 0);
// the shader made runnable (with the gusts of the moment)
const shader = (gusts = [], powerTrees = [1, 1, 1, 1]) => {
  setGusts(gusts, camV);
  const u = DAMAGE_UNIFORMS;
  return runGlsl(`${DAMAGE_GLSL}\n${GUST_GLSL}\n${POWER_TEXT}`, { tDamage: SAMPLER, uDmgO: u.uDmgO.value, uDmgE: u.uDmgE.value, uDmgN: u.uDmgN.value, uDmgW: u.uDmgW.value, uGust: GUST_UNIFORMS.uGust.value, uPowerTrees: powerTrees }).fn;
};
let F = shader();
// a tree's foot e metres east and n north of P0 (on the plane), camera-relative; what treePowers makes of it
const footAt = (e, n) => sub(add(add(P0, E, e), N, n), CAM);
const powers = (foot, own = 0.37, h = 20, e4 = [0, 0, 0, -1], b4 = null, t = 3.1) => {
  F.reset(); F.treePowers(foot, b4 || [0.9, 0.6, own, 0], e4, h, U, t);
  const G = F.globals; return { iB: G.iB.slice(), iE: G.iE.slice(), dmg: G.treeDmg.slice(), lean: G.treeLean.slice(), gust: G.treeGust.slice(), up: G.treeUp.slice() };
};
let seed = 4242; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

// ---- 1. the twins ---------------------------------------------------------------------------------
{
  let worst = 0;
  for (let i = 0; i < 400; i++) {
    const v = [rnd() * 40 - 20, rnd() * 30, rnd() * 40 - 20], t0 = [rnd() - 0.5, 0, rnd() - 0.5].map((x) => x * 3), up = U;
    const t = sub(t0, up.map((x) => x * dot(t0, up))), g = [rnd() - 0.5, 0, rnd() - 0.5], k = rnd() * 1.4 - 0.2, w = rnd() * 90, own = rnd(), b = rnd();
    const a1 = F.tiltTurn(v, t, up), a2 = P.tiltTurnJS(v, t, up);
    const b1 = F.tiltAt(t, g, k), b2 = P.tiltAtJS(t, g, k);
    worst = Math.max(worst, len(sub(a1, a2)) / 30, len(sub(b1, b2)), Math.abs(F.gustBend(w) - P.gustBendJS(w)), Math.abs(F.treeChar(b, own) - P.treeCharJS(b, own)), Math.abs(F.treeGone(b, own) - P.treeGoneJS(b, own)));
    // (laid over by the map's lean at the foot, as treesIn reports it)
    const lb = { leanE: rnd() * 2 - 1, leanN: rnd() * 2 - 1, lean: i % 7 === 0 ? 0.002 : rnd() }, l1 = F.leanTilt([lb.leanE, lb.leanN, lb.lean, 0], up, own), l2 = P.leanTiltJS(lb, E, N, up, own);
    worst = Math.max(worst, len(sub(l1, l2)));
    const cutAt = rnd() < 0.3 ? -1 : rnd() * 25, hh = 5 + rnd() * 20, lt = [rnd() * 0.7, 0, 0];
    if (F.treeStands(cutAt, hh, lt) !== P.treeStandsJS(cutAt, hh, lt)) worst = 1;
  }
  check(worst < 2e-4, `1. the JS twins are the shader's rules (tiltTurn, tiltAt, gustBend, treeChar, treeGone, leanTilt, treeStands): the worst difference ${worst.toExponential(2)}`);
}

// ---- 2. gone ----------------------------------------------------------------------------------------
{
  // ground gone east of x = 0, its edge a ramp over 20 m
  paint = (x) => ({ gone: Math.min(1, Math.max(0, x / 20)) });
  let outside = 0, inside = 0, mono = true; const share = [];
  for (const x of [-30, -10, 2, 6, 10, 14, 18, 25, 40]) {
    let n = 0;
    for (let i = 0; i < 60; i++) { const own = (i + 0.5) / 60, g = powers(footAt(x, i * 0.3), own).dmg[1]; n += g; }
    share.push(n / 60);
  }
  for (let i = 1; i < share.length; i++) if (share[i] < share[i - 1]) mono = false;
  outside = share[0] + share[1]; inside = share.at(-1) + share.at(-2);
  const cullLine = vert.split('\n').map((l) => l.trim()).find((l) => /^treeCull = treeCull \|\| iA\.w <= 0\.0/.test(l)) || '';
  check(outside === 0 && inside === 2 && mono && share[4] > 0.1 && share[4] < 0.9 && cullLine.includes('treeDmg.y > 0.5') && farSrc.includes('if (treeGone(da.y, own0) > 0.5) NONE'),
    `2. gone: across a ragged edge the share of trees gone goes ${share.map((s) => s.toFixed(2)).join(', ')} (none where nothing is gone, all where all is); the near trees (both passes) and the far forest throw them out`);
}

// ---- 3. burnt ---------------------------------------------------------------------------------------
{
  paint = (x) => (x > 0 ? { burn: 1, heat: x > 50 ? 0.8 : 0 } : x > -40 ? { burn: 0.15 } : {});
  const flower = [0.9, 0.7, 0.8, 0.6];
  let bare = true, noFlower = true, glow = true, cool = true, same = true, scorchOnly = true;
  for (let i = 0; i < 40; i++) {
    const own = (i + 0.5) / 40, hot = powers(footAt(80, i), own, 20, flower), cold = powers(footAt(20, i), own, 20, flower), far = powers(footAt(-60, i), own, 20, flower), edge = powers(footAt(-20, i), own, 20, flower);
    if (hot.iB[3] < 0.999) bare = false;
    if (hot.iE[3] !== -1 || cold.iE[3] !== -1) noFlower = false;
    if (!(hot.iE[0] > hot.iE[1] && hot.iE[1] > hot.iE[2] && hot.iE[2] > 0)) glow = false;
    if (cold.iE[0] !== 0 || cold.iE[1] !== 0 || cold.iE[2] !== 0) cool = false;
    if (far.iB[3] !== 0 || far.iE.some((v, k) => Math.abs(v - flower[k]) > 1e-6) || far.dmg[0] !== 0) same = false;
    if (edge.iB[3] !== 0 || edge.iE[3] !== flower[3] || !(edge.dmg[0] > 0.1)) scorchOnly = false;
  }
  // what the shader's other lines make of it: a burnt far-list tree looked down on has no solid, its pictures whole
  const far = shaderLines(vert)({ iF: 1, downT: 0.9, footLen: 150, gone: 1, flower: -1, uSolid: 1 }), green = shaderLines(vert)({ iF: 1, downT: 0.9, footLen: 150, gone: 0, flower: -1, uSolid: 1 });
  const mat = new (await import('./lib/treesInNode.mjs')).Trees({ radius: R, life: { trees: { radius: 240, spacing: 7 } } }, { shared: { uWind: { value: new THREE.Vector4(1, 0, 0, 0) } } });
  const vs = mat.material.vertexShader, ds = mat.depthMaterial.vertexShader, df = mat.depthMaterial.fragmentShader;
  const order = ds.indexOf('vec3 rel = treePosition(foot, leaf);') < ds.indexOf('vBloom = vec2(iE.w, aLeaf < 3.5 ? iB.w : 0.0);') && ds.indexOf('vec3 rel = treePosition(foot, leaf);') > 0;
  check(bare && noFlower && glow && cool && same && scorchOnly && far.bare === 1 && far.solidG === 0 && far.edge === 1 && green.solidG > 0 && order && /else if \(vLeaf > 0\.5 && vBloom\.y > 0\.5\) discard;/.test(df)
    && vs.includes('vLeafC = scorchLeaf(iC, treeDmg.x); vTrunkC = charBark(iD.rgb, treeChar(treeDmg.x, iB.z));') && farSrc.includes('if (tChar > 0.0) iB.w = max(floor(iB0.w), floor(tChar * 255.0)) + own0;') && farSrc.includes('vLeafC = scorchLeaf(vLeafC, tBurn); vTrunkC = charBark(vTrunkC, tChar);'),
    `3. burnt: bare (${bare}), out of flower (${noFlower}), its embers glowing orange while hot (${glow}) and not when cool (${cool}); untouched where nothing burnt (${same}); scorched, not bare, at the fire's edge (${scorchOnly}); no solid from above (${far.solidG}, ${green.solidG.toFixed(2)} for a green one); the shadow pass reads the leaves off after treePosition (${order}); the far forest by the same rules`);
}

// ---- 4. laid over -----------------------------------------------------------------------------------
{
  paint = (x) => (x > 0 ? { lean: Math.min(1, x / 100), leanE: 1, leanN: 0 } : {});
  const h = 20, flat = powers(footAt(150, 0), 0.37, h), half = powers(footAt(50, 0), 0.37, h), none = powers(footAt(-50, 0), 0.37, h);
  const top = (pw) => F.tiltTurn(U.map((v) => v * h), pw.lean, U), angle = (pw) => len(pw.lean);
  const tf = top(flat), th = top(half);
  // lengths kept for any vertex
  let stretch = 0;
  for (let i = 0; i < 200; i++) { const v = [rnd() * 10 - 5, rnd() * 25, rnd() * 10 - 5]; stretch = Math.max(stretch, Math.abs(len(F.tiltTurn(v, flat.lean, U)) - len(v))); }
  // seen from 100 m straight above its foot: against its own up, it is seen from the side (no solid)
  const lines = shaderLines(vert), downOf = (up) => { const foot = U.map((v) => v * -100), cr = add(foot, up, h * 0.7); return -dot(cr, up) / len(cr); };
  const lying = lines({ iF: 1, downT: downOf(flat.up), footLen: 100, gone: 0, flower: -1, uSolid: 1 }), standing = lines({ iF: 1, downT: downOf(none.up), footLen: 100, gone: 0, flower: -1, uSolid: 1 });
  check(dot(tf, U) < 0.25 * h && dot(tf, E) > 0.9 * h && angle(half) > 0.55 && angle(half) < 0.85 && angle(none) === 0 && stretch < 1e-3 && lying.solidG === 0 && standing.solidG > 0.5 && vert.includes('float downT = dot(-normalize(foot + treeUp * (iA.w * 0.7)), treeUp);'),
    `4. laid over: a tree on ground laid flat lies with its top ${dot(tf, U).toFixed(1)} m up and ${dot(tf, E).toFixed(1)} m along the lean (${h} m tall); half the lean turns it ${(angle(half) / RAD).toFixed(0)} degrees; nothing stretched (${stretch.toExponential(1)} m); from above a lying tree is no solid (${lying.solidG.toFixed(2)} where a standing one is ${standing.solidG.toFixed(2)})`);
  check(farSrc.includes('if (dot(tLean, tLean) > 1e-6) { vec3 tUp = tiltTurn(uTileUp, tLean, uTileUp); down = dot(-normalize(foot + tUp * (iA.w * 0.7)), tUp); }') && farSrc.includes('vRel = foot + tiltTurn(vRel - foot, tt, uTileUp); vN = tiltTurn(vN, tt, uTileUp);') && farSrc.includes('ball += uTileDmg * iA.w * 1.5;'),
    '4. the far forest turns its trees by the same rule, measures how steeply they are seen against their own up, and keeps them in its cull while they reach out');
}

// ---- 5. bent by a power's wind -------------------------------------------------------------------
{
  paint = () => ({});
  const h = 20, foot = footAt(30, 0), planet = add(add(foot, CAM), U, 10);
  F = shader([{ at: planet, radius: 120, mode: 'along', axis: E, speed: 50 }]);
  const pw = powers(foot, 0.37, h), still = (() => { F = shader([]); return powers(foot, 0.37, h); })();
  F = shader([{ at: planet, radius: 120, mode: 'along', axis: E, speed: 50 }]); powers(foot, 0.37, h);
  const base = F.treeTurn([0.3, 0, 0.2], 0, U), top = F.treeTurn(U.map((v) => v * h), 1, U), mid = F.treeTurn(U.map((v) => v * h * 0.5), 0.5, U);
  let stretch = 0;
  for (let i = 0; i < 200; i++) { const k = rnd(), v = [rnd() * 6 - 3, k * h, rnd() * 6 - 3]; stretch = Math.max(stretch, Math.abs(len(F.treeTurn(v, k, U)) - len(v))); }
  const bend = Math.atan2(dot(top, E), dot(top, U)), bendMid = Math.atan2(dot(mid, E), dot(mid, U));
  check(len(still.gust) === 0 && len(sub(base, [0.3, 0, 0.2])) < 1e-6 && bend > 0.75 && bend < 1.2 && bendMid > 0.3 * bend && bendMid < 0.7 * bend && stretch < 1e-3 && vert.includes('return foot + treeTurn(uTreeEast * l.x + uTreeUp * l.y + uTreeNorth * l.z + uTreeWind.xyz * bend + flutter, p.y, uTreeUp) * fade;'),
    `5. bent in a wind of 50 m/s: its top turned ${(bend / RAD).toFixed(0)} degrees downwind, half way up ${(bendMid / RAD).toFixed(0)}, its foot where it stands; nothing stretched (${stretch.toExponential(1)} m); still air bends nothing`);
}

// ---- 6. cut ------------------------------------------------------------------------------------------
{
  F = shader([]);
  paint = (x) => (x > 0 ? { cut: 3 } : {});
  const cutLine = vert.split('\n').map((l) => l.trim()).find((l) => /^treeCutD = treeDmg\.w/.test(l)) || 'treeCutD = 0.0;';
  const cutD = (pw, ly) => new Function('treeDmg', 'l', `let treeCutD; ${cutLine.replace(/-1e4/g, '-1e4')} return treeCutD;`)({ w: pw.dmg[3] }, { y: ly });
  const cutT = powers(footAt(30, 0)), whole = powers(footAt(-30, 0));
  const mat = new (await import('./lib/treesInNode.mjs')).Trees({ radius: R, life: { trees: { radius: 240, spacing: 7 } } }, { shared: { uWind: { value: new THREE.Vector4(1, 0, 0, 0) } } });
  const fs = mat.material.fragmentShader, vs = mat.material.vertexShader, ds = mat.depthMaterial.vertexShader, df = mat.depthMaterial.fragmentShader;
  // the far forest's pictures: a vertex's height and its picture's v by pz (the card's rows at the cut are the picture's own)
  const tCut = 0.5, rows = [0, 0.25, 0.5, 1].map((z) => { const pz = 1 - tCut * (1 - z); return { height: 1 - pz, v: pz }; });
  const pictureKept = rows.every((r) => Math.abs(r.v - (1 - r.height)) < 1e-12) && Math.abs(rows[0].height - tCut) < 1e-12;
  check(Math.abs(cutT.dmg[3] - 3) < 0.15 && cutD(cutT, 5) > 0 && cutD(cutT, 1) < 0 && cutD(whole, 30) < 0 && fs.includes('if (vTall.w > 0.0) discard;') && vs.includes('vTall = vec4(iA.w, picThin, aSway.y, treeCutD);')
    && ds.includes('vCutD = treeCutD;') && df.includes('if (vCutD > 0.0) discard;') && pictureKept && farSrc.includes('l = vec3(cos(a) * x, (1.0 - pz) * g.w, sin(a) * x);') && farSrc.includes('mix(rect.y, rect.w, position.x < 1.5 ? pz : position.z)'),
    `6. cut at ${cutT.dmg[3].toFixed(2)} m: a vertex 5 m up is thrown away (${cutD(cutT, 5).toFixed(2)} m over), one 1 m up kept, an uncut tree whole; both passes discard at the edge; the far forest's pictures end at the cut with their picture cut, not squashed`);
}

// ---- 6b. a tree cut through or laid over: no solid, its pictures draw it, by one rule near and far ----
{
  // A far-list tree 60 to 240 m off looked down on from where its solid has taken over (its pictures
  // drawn in): cut low (a stump), cut through its crown, or laid over, it has no solid and its upright
  // pictures draw it out to EDGE1, as with no solids at all, and as the far forest draws it beyond the
  // line. (With its pictures drawn in for a solid the powers' line then threw out, it was nothing.)
  const lines = shaderLines(vert); let ok = true, wholeOk = true; const seen = [];
  for (const iF of [1, 1.25]) for (const downT of [0.66, 0.75, 0.85, 0.9]) {
    const v = { iF, downT, footLen: 150, gone: 0, flower: -1, uSolid: 1, height: 20 };
    const whole = lines(v), none = lines({ ...v, uSolid: 0 }), stump = lines({ ...v, cut: 3 }), crown = lines({ ...v, cut: 17 }), lying = lines({ ...v, lean: 0.8 }), tip = lines({ ...v, cut: 19.9 });
    for (const c of [stump, crown, lying]) if (!(c.solidG === 0 && c.grow === 0 && Math.abs(c.edge - none.edge) < 1e-12 && !c.whole)) ok = false;
    if (!(whole.whole && tip.whole && tip.solidG === whole.solidG)) wholeOk = false;
    if (downT === 0.75) seen.push(`a ${iF === 1 ? 'fir' : 'broadleaf'} ${(Math.asin(downT) / RAD).toFixed(0)} degrees down: its pictures ${whole.edge.toFixed(2)} wide whole, ${stump.edge.toFixed(2)} a stump`);
  }
  const cull = vert.split('\n').map((l) => l.trim()).find((l) => /^treeCull = treeCull \|\| iA\.w <= 0\.0/.test(l)) || '';
  // (the far forest asks the same rule with the same numbers: its cut as metres up the tree, its lean)
  const farRule = farSrc.includes('bool upright = treeStands(tCutM, iA.w, tLean);') && farSrc.includes('tCutM = da.w; }') && farSrc.includes('${TREE_POWER_GLSL}');
  check(ok && wholeOk && cull.includes('(aCrown.z > 2.5 || iF > 1.5) && !treeWhole') && vert.includes('treeWhole = treeStands(treeDmg.w, h, treeLean);') && farRule,
    `6b. a far-list tree cut low, cut through its crown or laid over has no solid and its pictures draw it out to EDGE1, as the far forest's beyond the line (${ok}; ${seen.join('; ')}); a tree whole or cut only at its tip keeps its solid (${wholeOk}); near and far ask one rule, treeStands (${farRule})`);
}

// ---- 7. the fine tile's rule while the powers turn trees ----------------------------------------------
{
  const { trees } = makeTrees({});
  let over = 0, verts = 0, used = 0;
  for (const variants of trees.sets) for (const trio of variants) for (const lod of [0, 1, 2]) {
    const g = trio[lod].geo, Pp = g.attributes.position.array, Sw = g.attributes.aSway.array, b = (() => { let r = 0, lo = 0, hi = 0, sway = 0, fl = 0; for (let i = 0, j = 0; i < Pp.length; i += 3, j += 2) { r = Math.max(r, Math.hypot(Pp[i], Pp[i + 2])); lo = Math.min(lo, Pp[i + 1]); hi = Math.max(hi, Pp[i + 1]); sway = Math.max(sway, Math.abs(Sw[j])); fl = Math.max(fl, Math.abs(Sw[j + 1])); } return { r, lo, hi, sway, flutter: fl }; })();
    const h = 22, crown = 1.1, W = 0;
    const upright = 22 * (b.r * crown) , lim = BREAK === 'reach' ? upright : P.treeReachTurned(b, h, crown, W, upright);
    for (const [lean, gust] of [[[1.4, 0, 0], [0, 0, 0.6]], [[0, 0, 0.7], [-1.2, 0, 0]]]) for (let i = 0; i < Pp.length; i += 3) {
      const k = Pp[i + 1], v = [Pp[i] * crown * h, k * h, Pp[i + 2] * crown * h], w = P.tiltTurnJS(v, P.tiltAtJS(lean, gust, k), [0, 1, 0]);
      const y = Math.min(h * b.hi, Math.max(h * b.lo, w[1])), d = Math.hypot(w[0], w[1] - y, w[2]);
      verts++; used = Math.max(used, d / lim); if (d > lim * (1 + 1e-9) + 1e-9) over++;
    }
  }
  check(verts > 1e5 && over === 0, `7. ${verts} vertices of every make turned by the powers: the farthest from its trunk at ${(100 * used).toFixed(1)} % of treeReachTurned, ${over} beyond it (Trees.fineCount takes that rule while Trees._powersTurn() says so)`);
}

// ---- 8 to 11. the trees' CPU side, over a made-up wood -------------------------------------------------
const W = makeTrees({ lat: LAT, lon: LON, world: { id: 'haven-test', radius: R, life: { trees: { radius: 240, spacing: 7, below: 1500 } } } });
const { trees, rig, place, terrain } = W;
place(0, 0, 1.7); trees.update(rig, 265, 0);
const far = new FarForest(trees, terrain);
const footsOf = (list) => new Set(list.map((t) => t.at.map((v) => Math.round(v * 10)).join(',')));
// every tree of the loaded blocks, planet m
const allTrees = () => { const out = []; for (const b of trees.blocks.values()) for (let k = 0, q = 0; k < b.count; k++, q += 10) out.push([b.origin[0] + b.trees[q], b.origin[1] + b.trees[q + 1], b.origin[2] + b.trees[q + 2]]); return out; };
const gcd = (a, b) => R * Math.acos(Math.min(1, dot(a, b) / (len(a) * len(b))));
// Two far tiles: one holding a copy of the trees of a loaded block (each to be counted once, as the
// near blocks' own), and one 1 km west of the wood, beyond every loaded block (the far forest's own)
{
  const any = [...trees.blocks.values()][0], extraOrigin = add(any.origin, E, -1000);          // (any: the wood's corner block; west of it, nothing is loaded)
  const tileOf = (key, origin, rank0) => {
    const data = any.trees.slice(); if (rank0) for (let k = 0; k < any.count; k++) data[k * 10 + 8] = 0;          // (rank 0: the far forest draws them at any distance)
    far.tiles.set(key, { key, level: 0, state: 1, origin: new THREE.Vector3(...origin), data, have: any.count, side: 889, vis: new Float32Array(any.count).fill(1), lit: null, count: 0, slot: null });
  };
  tileOf('0:0:0', any.origin, false); tileOf('0:0:1', extraOrigin, true);
  far._extra = { origin: any.origin, n: any.count, at: extraOrigin };
}
{
  // 8a. a disc
  const C = add(add(W.up.toArray().map((v) => v * R), E, 20), N, 10), r = 45;
  const got = trees.treesIn({ at: C, r }), want = allTrees().filter((p) => gcd(p, C) <= r);
  const wantSet = footsOf(want.map((p) => ({ at: p }))), gotSet = footsOf(got);
  let sorted = true; for (let i = 1; i < got.length; i++) if (got[i].dist < got[i - 1].dist) sorted = false;
  const missing = [...wantSet].filter((k) => !gotSet.has(k)).length, extra = [...gotSet].filter((k) => !wantSet.has(k)).length;
  check(got.length > 50 && missing === 0 && extra === 0 && sorted && got.every((t) => t.height > 0 && t.crown > 0 && t.leaf.length === 3 && t.trunk.length === 3 && Math.abs(len(t.up) - 1) < 1e-9),
    `8. treesIn, a disc 45 m round: ${got.length} trees, ${missing} of those standing there missing, ${extra} that do not stand there; nearest first (${sorted}); each with its height, crown, colours, up`);
  // 8b. a strip along a great circle (a cut), 300 m long and 6 m each side
  const A = add(add(W.up.toArray().map((v) => v * R), E, -150), N, 3), B = add(add(W.up.toArray().map((v) => v * R), E, 150), N, -4);
  const strip = trees.treesIn({ a: A, b: B, r: 6 });
  // brute force: the distance from the great circle, and inside the arc
  const n = (() => { const c = [A[1] * B[2] - A[2] * B[1], A[2] * B[0] - A[0] * B[2], A[0] * B[1] - A[1] * B[0]], l = len(c); return c.map((v) => v / l); })();
  const inStrip = (p, w) => { const pu = p.map((v) => v / len(p)), across = Math.abs(Math.asin(dot(pu, n))) * R; const tA = gcd(p, A), tB = gcd(p, B), arc = gcd(A, B); return (across <= w && tA <= arc && tB <= arc) || tA <= w || tB <= w; };
  const sIn = allTrees().filter((p) => inStrip(p, 5.9)), sOut = allTrees().filter((p) => !inStrip(p, 6.1)), sSet = footsOf(strip);
  check(strip.length > 10 && sIn.every((p) => sSet.has(p.map((v) => Math.round(v * 10)).join(','))) && sOut.every((p) => !sSet.has(p.map((v) => Math.round(v * 10)).join(','))),
    `8. treesIn, a strip 300 m long and 12 m wide along a great circle: ${strip.length} trees, every one within it and none beyond`);
  // 8c. a sector from a flier 30 m up, 80 m along north, 20 degrees each side
  const from = add(W.up.toArray().map((v) => v * (R + 30)), E, 0), cone = trees.treesIn({ at: from, dir: N, reach: 80, half: 20 * RAD });
  const ok = cone.length > 5 && cone.every((t) => { const d = sub(t.at, from), h = sub(d, U.map((v) => v * dot(d, U))); return len(h) <= 80.01 && dot(h, N) / len(h) >= Math.cos(20 * RAD) - 1e-9; });
  check(ok, `8. treesIn, a sector 80 m long from a flier 30 m up: ${cone.length} trees, all in it`);
  // 8d. the far tile: its trees beyond the near blocks are counted, those of a block that is in are not counted twice
  const ex = far._extra, ask = (c, r) => { const get = trees.blocks.get; if (BREAK === 'doubles') trees.blocks.get = () => undefined; const out = trees.treesIn({ at: c, r }, []); trees.blocks.get = get; return out; };
  const home = ask(ex.origin, 60), away = ask(ex.at, 120);
  const keys = home.map((t) => t.at.map((v) => Math.round(v * 10)).join(',')), unique = new Set(keys).size, homeFar = home.filter((t) => t.far).length, awayFar = away.filter((t) => t.far).length;
  check(home.length > 20 && unique === keys.length && homeFar === 0 && awayFar === ex.n && away.length === ex.n,
    `8. treesIn with a far tile: over a loaded block ${home.length} trees, ${keys.length - unique} counted twice, ${homeFar} taken from the tile; 1 km off, beyond the loaded blocks, the tile's own ${awayFar} of ${ex.n}`);
  // 8e. what the map did to each tree, as the shaders read it: burnt, cut (a stump), laid over
  // (a damage map's JS twin painted by place: west of -25 m burnt and laid over eastward, east of 25 m cut at 3 m)
  const ground = W.up.toArray().map((v) => v * R), plane = (p) => { const d = sub(p, P0); return [dot(d, E), dot(d, N)]; };
  const mapPaint = (x) => (x < -25 ? { burn: 1, lean: 0.8, leanE: 1, leanN: 0 } : x > 25 ? { cut: 3 } : {});
  // (its numbers in the map's bytes, as the real twin reads them and the shader does)
  trees.damage = { E, N, sample(p, out = {}) { const [x, y] = plane(p); Object.assign(out, { burn: 0, gone: 0, heat: 0, cut: -1, leanE: 0, leanN: 0, lean: 0, press: 0 }, mapPaint(x, y)); out.leanE = byte(0.5 + 0.5 * out.leanE) * 2 - 1; out.leanN = byte(0.5 + 0.5 * out.leanN) * 2 - 1; out.lean = byte(out.lean); return out; } };
  const got8 = trees.treesIn({ at: ground, r: 60 }); trees.damage = null;
  if (BREAK === 'marks') for (const t of got8) { t.cut = -1; t.lean = [0, 0, 0]; }
  F = shader([]); paint = mapPaint;
  let burnt8 = 0, cut8 = 0, lean8 = 0, plain8 = 0, bad8 = 0;
  for (const t of got8) {
    const x = plane(t.at)[0], foot = sub(t.at, CAM), pw = powers(foot, t.own, t.height);
    if (x < -25) { if (Math.abs(t.burnt - P.treeCharJS(1, t.own)) < 1e-9 && len(sub(t.lean, pw.lean)) < 2e-3 && len(t.lean) > 0.9 && t.cut === -1) lean8++; else bad8++; burnt8 += t.burnt > 0.99 ? 1 : 0; }
    else if (x > 25) { if (t.cut === 3 && len(t.lean) === 0 && t.burnt === 0) cut8++; else bad8++; }
    else if (t.cut === -1 && len(t.lean) === 0 && t.burnt === 0) plain8++; else bad8++;
  }
  paint = () => ({});
  check(lean8 > 10 && cut8 > 10 && plain8 > 10 && bad8 === 0 && burnt8 > 10,
    `8. treesIn says what the map did to each tree, as the shaders read it: ${lean8} burnt and laid over (the turn of TREE_VERT's leanTilt), ${cut8} cut at 3 m, ${plain8} untouched; ${bad8} wrong`);
}
{
  // 9. remove
  const C = add(W.up.toArray().map((v) => v * R), E, 15), five = trees.treesIn({ at: C, r: 12 }).slice(0, 5).map((t) => ({ ...t, at: t.at.slice() }));
  // (how many makes draw a tree standing at p: a close or near list's as long as it is not taken out, a far list's by the shader's cut)
  const standing = (p) => { let n = 0; const A = trees.anchor; for (const s of trees.sets.flat(2)) for (let i = 0; i < s.count; i++) { const I = s.iA.array; if (Math.hypot(A.x + I[4 * i] - p[0], A.y + I[4 * i + 1] - p[1], A.z + I[4 * i + 2] - p[2]) < 0.3 && (s.lod === 2 ? !culled(trees, s, i) : I[4 * i + 3] > 0)) n++; } return n; };
  const before = five.map((t) => standing(t.at)), listed = (trees._list || []).slice();
  trees.remove(five);
  trees.update(rig, 265, 0.05);
  const after = five.map((t) => standing(t.at));
  // (the close and near lists are made again every few metres from the list the whole was made of:
  // a walk of 6 to 18 m, no whole list made again; they stay out of every list made on the way)
  if (BREAK === 'fine') trees._list = listed;
  const walk = []; let fined = 0;
  for (const m of [6, 12, 18, 24]) { place(m, 0, 1.7); const f0 = trees.fineAt.clone(), b0 = trees.builtAt.clone(); trees.update(rig, 265, 0.05 + m * 1e-3); if (!trees.fineAt.equals(f0) && trees.builtAt.equals(b0)) fined++; walk.push(five.reduce((n, t) => n + standing(t.at), 0)); }
  place(0, 0, 1.7);
  check(fined === 4 && walk.every((n) => n === 0), `9. five trees taken out stay out of the close and near lists made again ${fined} times on a walk of 24 m (standing at each: ${walk.join(' ')})`);
  trees.dirty = true; trees.update(rig, 265, 0.1);
  if (BREAK === 'removed') { trees.removed.clear(); trees.dirty = true; trees.update(rig, 265, 0.15); }
  const rebuilt = five.map((t) => standing(t.at)), again = trees.treesIn({ at: C, r: 12 }), back = again.filter((t) => five.some((f) => len(sub(f.at, t.at)) < 0.3)).length;
  // the far tile: filled into a slot, the removed flagged in place, and left out at the next fill
  const tile = far.tiles.get('0:0:0'); tile.slot = far.pool[0]; far.pool[0].tile = tile;
  const fill = () => far._fill(tile, new THREE.Vector3().subVectors(tile.origin, rig.pos), rig.pos.clone());
  fill();
  const inTile = (p) => { const A = tile.slot.iA.array, o = tile.origin; let n = 0; for (let i = 0; i < tile.count; i++) if (A[4 * i + 3] > 0 && Math.hypot(o.x + A[4 * i] - p[0], o.y + A[4 * i + 1] - p[1], o.z + A[4 * i + 2] - p[2]) < 0.3) n++; return n; };
  const far1 = [tile.data[0], tile.data[1], tile.data[2]].map((v, k) => v + [tile.origin.x, tile.origin.y, tile.origin.z][k]);
  const was = inTile(far1);
  trees.remove([far1]); trees.update(rig, 265, 0.2);
  const flagged = inTile(far1); fill(); const refilled = inTile(far1);
  // a world's own record
  const other = { ...trees.world, id: 'elsewhere' }, home = trees.world;
  trees.setWorld(other); const elsewhere = trees.removed.size; trees.setWorld(home); const kept = trees.removed.size;
  for (const [k, b] of W.blocks) trees.blocks.set(k, b); trees.serial = terrain.coverSerial * 100000 + terrain.ringSerial; trees.atlasReady = true; trees.update(rig, 265, 0.25);
  check(before.every((n) => n >= 1) && after.every((n) => n === 0) && rebuilt.every((n) => n === 0) && back === 0 && was === 1 && flagged === 0 && refilled === 0 && elsewhere === 0 && kept === 6,
    `9. remove: five trees standing (${before.join(' ')}) are gone the next frame (${after.join(' ')}) and stay gone when the lists are made again (${rebuilt.join(' ')}), and from treesIn (${back}); a far tile's tree flagged in place (${was} -> ${flagged}) and left out of the next fill (${refilled}); another world's record is its own (${elsewhere}, back home ${kept})`);
  // 9b. the ground reshaped under trees taken out (a crater dug where they were thrown from): their
  // blocks are worked out again and every site comes back on the new ground, metres lower. The record
  // keeps them out all the same (by direction): from the lists, treesIn and a far tile.
  if (BREAK === 'siteset') trees.removed._k = () => 1;
  const C2 = add(W.up.toArray().map((v) => v * R), N, 40), round = trees.treesIn({ at: C2, r: 10 }).slice(0, 5).map((t) => ({ ...t, at: t.at.slice(), up: t.up.slice() }));
  const four = round.slice(0, 4), fifth = round[4];
  trees.remove(four); trees.update(rig, 265, 0.3);
  const DROP = 3, lower = (o, T, n) => { const T2 = T.slice(); for (let q = 0; q < n * 10; q += 10) { const x = o[0] + T2[q], y = o[1] + T2[q + 1], z = o[2] + T2[q + 2], l = Math.hypot(x, y, z); T2[q] -= DROP * x / l; T2[q + 1] -= DROP * y / l; T2[q + 2] -= DROP * z / l; } return T2; };
  for (const [k, b] of W.blocks) trees.blocks.set(k, { ...b, trees: lower(b.origin, b.trees, b.count) });
  trees.dirty = true; trees.update(rig, 265, 0.35);
  const sunk = four.map((t) => add(t.at, t.up, -DROP)), sunkStanding = sunk.map((p) => standing(p)), control = standing(add(fifth.at, fifth.up, -DROP));
  const sunkIn = trees.treesIn({ at: C2, r: 10 }).filter((t) => sunk.some((p) => len(sub(p, t.at)) < 0.3)).length;
  // (and a site 0.6 m along the ground from one taken out is not taken for it)
  const neighbour = trees.removed.has(...add(sunk[0], E, 0.6));
  // the far tile's tree taken out above, its ground 3 m lower too
  const data0 = tile.data; tile.data = lower([tile.origin.x, tile.origin.y, tile.origin.z], data0, tile.have); fill();
  const farSunk = inTile(add(far1, far1.map((v) => v / len(far1)), -DROP)); tile.data = data0;
  if (BREAK === 'siteset') delete trees.removed._k;
  for (const [k, b] of W.blocks) trees.blocks.set(k, b); trees.dirty = true; trees.update(rig, 265, 0.4);
  check(four.length === 4 && control >= 1 && sunkStanding.every((n) => n === 0) && sunkIn === 0 && farSunk === 0 && !neighbour,
    `9. the ground reshaped ${DROP} m lower under four trees taken out: the same sites put back on it stay out of the lists (${sunkStanding.join(' ')}; a tree not taken out there stands: ${control}), treesIn (${sunkIn}) and a far tile (${farSunk}); a site 0.6 m from one is not taken for it (${neighbour})`);
}
{
  // 10. the debris make
  const D = trees.debris, list = trees.treesIn({ at: add(W.up.toArray().map((v) => v * R), N, -20), r: 15 });
  const t0 = list[0], t1 = list[1], t2 = list[2];
  if (BREAK === 'debris') D._frameOf = function (h) { this.qF[h * 4] = this.qF[h * 4 + 1] = this.qF[h * 4 + 2] = 0; this.qF[h * 4 + 3] = 1; };
  const tris0 = D.triangles, h0 = D.add(t0), h1 = D.add(t1, { cut: 4 }), h2 = D.add(t2, { below: 2 }), counted = D.count === 3 && D.triangles > tris0;
  // where a point l (the tree's own coordinates, metres: x east-ish, y up, z north-ish of its frame) of a thrown tree is drawn, planet m
  const drawnAt = (h, l) => {
    const m = D.sets[D.setOf[h]], i = D.where[h], A = m.iA.array, Q = m.iQ.array, q = [Q[4 * i], Q[4 * i + 1], Q[4 * i + 2], Q[4 * i + 3]];
    const v = add(add(D.Ea.map((x) => x * l[0]), D.Ua, l[1]), D.Na, l[2]), w = qTurnJS(q, v);
    return [D.anchor.x + A[4 * i] + w[0], D.anchor.y + A[4 * i + 1] + w[1], D.anchor.z + A[4 * i + 2] + w[2]];
  };
  const standAt = (t, l) => { const e = [0, 0, 0], n = [0, 0, 0], u = [0, 0, 0]; localFrame(t.at, e, n, u); return add(add(add(t.at, e, l[0]), u, l[1]), n, l[2]); };
  const pts = [[0, 0, 0], [0, 18, 0], [3, 10, -2], [-4, 6, 5]];
  const errStand = Math.max(...pts.map((l) => len(sub(drawnAt(h0, l), standAt(t0, l)))));
  // turned a quarter round the east axis at its foot, and moved 5 m up
  const e0 = [0, 0, 0], n0 = [0, 0, 0], u0 = [0, 0, 0]; localFrame(t0.at, e0, n0, u0);
  const qx = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(...e0), Math.PI / 2), at5 = add(t0.at, u0, 5);
  D.set(h0, at5, [qx.x, qx.y, qx.z, qx.w], 0.5, 0.3);
  const top = drawnAt(h0, [0, 18, 0]), wantTop = add(at5, qTurnJS([qx.x, qx.y, qx.z, qx.w], u0.map((v) => v * 18)), 1);
  const errTurn = len(sub(top, wantTop));
  // the place they are measured from taken again: nothing moves
  const before = [drawnAt(h0, [0, 18, 0]), drawnAt(h1, [2, 7, 1])];
  D.update(D.anchor.clone().add(new THREE.Vector3(...E).multiplyScalar(5000)));
  const after = [drawnAt(h0, [0, 18, 0]), drawnAt(h1, [2, 7, 1])], errAnchor = Math.max(len(sub(before[0], after[0])), len(sub(before[1], after[1])));
  // slots apart: take the first out, the others stay where they were
  const keep1 = drawnAt(h1, [1, 5, 0]); D.remove(h0); const still1 = drawnAt(h1, [1, 5, 0]);
  const m1 = D.sets[D.setOf[h1]], K = m1.iK.array, i1 = D.where[h1];
  const removedStanding = trees.removed.has(...t0.at), cutStays = !trees.removed.has(...t1.at);
  const m2 = D.sets[D.setOf[h2]], i2 = D.where[h2];
  check(counted && D.count === 2 && errStand < 3e-4 && errTurn < 3e-4 && errAnchor < 1e-3 && len(sub(keep1, still1)) < 1e-9 && D.where[h0] === -1 && K[4 * i1] === 4 && K[4 * i1 + 1] === 1 && m2.iK.array[4 * i2 + 1] === -1 && removedStanding && cutStays
    && TREE_VERT.includes('return foot + qTurn(iQ, uTreeEast * l.x + uTreeUp * l.y + uTreeNorth * l.z);') && TREE_VERT.includes("treeCutD = iK.y > 0.5 ? iK.x - l.y : (iK.y < -0.5 ? l.y - iK.x : -1e4);") && D.material.defines.TREE_DEBRIS === 1 && D.depthMaterial.defines.TREE_DEBRIS === 1,
    `10. a thrown tree is drawn where it stood, as it stood (${(errStand * 1000).toFixed(2)} mm), then as the debris turns it (${(errTurn * 1000).toFixed(2)} mm); the same after the place it is measured from moves 5 km (${(errAnchor * 1000).toFixed(2)} mm); slots stay apart; a thrown tree is taken from where it stood, a cut top leaves its stump`);
  // the shader's turn by a quaternion against its twin
  const qLine = TREE_VERT.split('\n').find((l) => l.startsWith('vec3 qTurn(')) || '';
  const qg = runGlsl(qLine, {}).fn; let qw = 0;
  for (let i = 0; i < 50; i++) { const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize(), rnd() * 6), v = [rnd() * 20, rnd() * 20, rnd() * 20]; qw = Math.max(qw, len(sub(qg.qTurn([q.x, q.y, q.z, q.w], v), qTurnJS([q.x, q.y, q.z, q.w], v)))); }
  check(qLine && qw < 1e-4, `10. the shader's quaternion turn is its twin's (${qw.toExponential(1)} m)`);
  D.clear();
}
{
  // 10b. the debris make, frame by frame: the place it is measured from taken again in the frame a
  // tree is thrown (after the trees' update has said where it is from the camera); its buffers
  // handed over between frames, only the moving ones as it moves; what the map did to it kept
  const D = trees.debris, round = trees.treesIn({ at: add(W.up.toArray().map((v) => v * R), N, -30), r: 15 }), ta = round[0], tb = { ...round[1], at: round[1].at.slice() };
  if (BREAK === 'anchor') { const a = D._anchor.bind(D); D._anchor = (p) => { const keep = D.shared.uAnchorRel.value.clone(); a(p); D.shared.uAnchorRel.value.copy(keep); }; }
  if (BREAK === 'upload') D._touch = function (m) { m.geo.instanceCount = m.count; m.mesh.visible = m.count > 0; for (const a of m.all) a.needsUpdate = true; };
  if (BREAK === 'burnt') D.burnt0 = new Proxy({}, { get: () => 0, set: () => true });
  let proxied = false, flushes = 0;
  setUploadRenderer({ render: (scene) => { flushes++; proxied = D.sets.every((m) => scene.children.some((c) => c.geometry === m.geo)); } });
  flushUploads();
  // a tree thrown and let go (the pool empty, its anchor where it was), then a frame 1 km on in which another is thrown
  const cam0 = rig.pos.clone(); D.update(cam0); D.remove(D.add(ta, { keep: true }));
  const cam1 = cam0.clone().addScaledVector(new THREE.Vector3(...E), 1000); D.update(cam1);
  const hb = D.add(tb, { keep: true }), mb = D.sets[D.setOf[hb]], ib = D.where[hb], Ab = mb.iA.array, rel = D.shared.uAnchorRel.value;
  const drawnRel = [rel.x + Ab[4 * ib], rel.y + Ab[4 * ib + 1], rel.z + Ab[4 * ib + 2]], wantRel = sub(tb.at, cam1.toArray()), errRel = len(sub(drawnRel, wantRel));
  const upAdd = flushUploads() && proxied;
  // moved (burnt and heat given): the place, the turn and iK go up, not the other four
  const vers = () => [mb.iA, mb.iB, mb.iC, mb.iD, mb.iE, mb.iQ, mb.iK].map((a) => a.version);
  const v0 = vers(); D.set(hb, add(tb.at, U, 2), [0, 0, 0, 1], 0.2, 0.1); const v1 = vers();
  const movedOnly = v1[0] > v0[0] && v1[5] > v0[5] && v1[6] > v0[6] && v1[1] === v0[1] && v1[2] === v0[2] && v1[3] === v0[3] && v1[4] === v0[4], upSet = flushUploads(), upIdle = flushUploads();
  D.clear();
  // what the map did: a charred tree thrown by a power that does not burn it stays charred as it flies;
  // a tree the map cut is thrown as its stump
  D.update(cam0);
  const charred = { ...ta, at: ta.at.slice(), burnt: 0.9 }, hc = D.add(charred, { burnt: 0, keep: true }), mc = D.sets[D.setOf[hc]], Kc = () => mc.iK.array[4 * D.where[hc] + 2];
  const atAdd = Kc(); D.set(hc, charred.at, null, 0); const atSet0 = Kc(); D.set(hc, charred.at, null, 1); const atSet1 = Kc();
  const stumpT = { ...tb, at: tb.at.slice(), cut: 3 }, hs = D.add(stumpT, { keep: true }), ms = D.sets[D.setOf[hs]], Ks = ms.iK.array, is = D.where[hs];
  const stump = Ks[4 * is] === 3 && Ks[4 * is + 1] === -1;
  D.clear();
  if (BREAK === 'burnt') delete D.burnt0;
  check(errRel < 1e-3, `10. a tree thrown in the frame the place the thrown trees are measured from is taken again 1 km on is drawn where it stands (${errRel.toFixed(4)} m off)`);
  check(upAdd && movedOnly && upSet && !upIdle && flushes >= 2, `10. the thrown trees' buffers are handed over between frames, by the powers' upload (fx/particles.js: ${upAdd}, ${upSet}; nothing when nothing changed: ${!upIdle}); moved, only the place, the turn and iK go up (${movedOnly})`);
  check(Math.abs(atAdd - 0.9) < 1e-6 && Math.abs(atSet0 - 0.9) < 1e-6 && atSet1 === 1 && stump, `10. a charred tree thrown by a power that does not burn stays charred (${atAdd.toFixed(2)} thrown, ${atSet0.toFixed(2)} as it flies, ${atSet1.toFixed(2)} burning); a tree the map cut flies as its stump (${stump})`);
}
{
  // 11. the ground reshaped: only the blocks it touched, the lists made again once
  const D0 = add(W.up.toArray().map((v) => v * R), E, 40), near = (c, r) => gcd(c, D0) < r + 60;
  terrain.deformSerial = 0; terrain.deformedSince = BREAK === 'deform' ? () => true : (s, c, r) => s < terrain.deformSerial && near(c, r);
  let builds = 0; const real = trees._build.bind(trees); trees._build = (...a) => { builds++; return real(...a); };
  // workers that answer at once with the block as it was
  terrain.workers = { idle: 2, run: (m) => { const b = W.blocks.get(m.bi + ':' + m.bj); return Promise.resolve({ origin: b.origin, count: b.count, trees: b.trees.slice(), vis: new Float32Array(b.count).fill(1) }); } };
  terrain.tiles = { busy: false }; terrain.wanted = [];
  trees.update(rig, 265, 1); builds = 0;
  terrain.deformSerial = 1; trees.update(rig, 265, 1.05);
  const touched = [...trees.blocks.values()].filter((b) => b.deformed).length, shouldBe = [...trees.blocks.values()].filter((b) => near(b.origin, 100)).length, all = trees.blocks.size;
  let frames = 0, busyWhile = true;
  for (; frames < 200 && [...trees.blocks.values()].some((b) => b.deformed); frames++) { if (!trees.busy) busyWhile = false; trees.update(rig, 265, 1.1 + frames * 0.05); await new Promise((r) => setTimeout(r, 0)); }
  trees.update(rig, 265, 20); trees.update(rig, 265, 20.05);
  check(touched > 0 && touched === shouldBe && touched < all && builds === 1 && busyWhile,
    `11. a crater touched ${touched} of ${all} blocks (${shouldBe} within its reach): those were worked out again and the lists made again ${builds} time(s), when all ${touched} were in (${frames} frames); the trees waited on meanwhile (${busyWhile})`);
  trees._build = real;
}
{
  // 12. the far forest reads the map only in the tiles the powers reach
  const sc = new Scars(); far.scars = sc;
  const tileNear = { origin: new THREE.Vector3(...add(W.up.toArray().map((v) => v * R), E, 300)), side: 889 }, tileFar = { origin: new THREE.Vector3(...add(W.up.toArray().map((v) => v * R), E, 6000)), side: 889 };
  const rel = (t) => new THREE.Vector3().subVectors(t.origin, rig.pos);
  sc.mark({ shape: 'disc', at: add(W.up.toArray().map((v) => v * R), E, 900), r: 80, burn: 1 });
  DAMAGE_UNIFORMS.uDmgO.value.w = 1; setGusts([], rig.pos);
  if (BREAK === 'tiles') far._powersReach = () => true;
  far._powersPrep(); const a = far._powersReach(tileNear, rel(tileNear)), b = far._powersReach(tileFar, rel(tileFar));
  setGusts([{ at: tileFar.origin.toArray(), radius: 200, mode: 'out', speed: 40 }], rig.pos); far._powersPrep(); const c = far._powersReach(tileFar, rel(tileFar));
  setGusts([], rig.pos); DAMAGE_UNIFORMS.uDmgO.value.w = 0; far._powersPrep(); const d = far._powersReach(tileNear, rel(tileNear));
  check(a && !b && c && !d && farSrc.includes('if (uTileDmg > 0.5) {'), `12. the far forest reads the damage map in a tile a mark reaches (${a}), not in one 6 km off (${b}) unless a gust blows there (${c}), and in none while the map is empty (${d})`);
}
{
  // 13. when the fine tile takes the turned trees' reach (Trees._powersTurn)
  const sc = new Scars(); far.scars = sc; const ground = W.up.toArray().map((v) => v * R);
  if (BREAK === 'turn') trees._powersTurn = () => false;
  const ask = () => { trees.frame++; return trees._powersTurn(); };
  DAMAGE_UNIFORMS.uDmgO.value.w = 0; setGusts([], rig.pos); const none = ask();
  DAMAGE_UNIFORMS.uDmgO.value.w = 1; sc.mark({ shape: 'disc', at: add(ground, E, 4000), r: 300, lean: { mode: 'out', amount: 1 } }); const farLean = ask();
  sc.mark({ shape: 'disc', at: add(ground, E, 900), r: 80, burn: 1 }); const nearBurn = ask();
  sc.mark({ shape: 'ring', at: add(ground, E, 500), r0: 0, r1: 300, lean: { mode: 'out', amount: 1 } }); const nearLean = ask();
  sc.clear(); const cleared = ask();
  setGusts([{ at: add(ground, N, 60), radius: 50, mode: 'swirl', axis: U, speed: 40 }], rig.pos); const gust = ask(); setGusts([], rig.pos);
  far.scars = null; const noRecord = ask(); DAMAGE_UNIFORMS.uDmgO.value.w = 0;
  check(!none && !farLean && !nearBurn && nearLean && !cleared && gust && noRecord,
    `13. the fine tile counts by the turned reach with a ring of wind laying trees over that reaches the traveller (${nearLean}), a gust near (${gust}), or anything in the map when the record is not handed over (${noRecord}); not with nothing (${none}), a lean 4 km off (${farLean}), a burn near (${nearBurn}) or the record cleared (${cleared})`);
}
{
  // 14. the near trees read the damage map (uPowerTrees.w) and the powers' winds (.x) only on a frame
  // something of the powers comes within their reach (Trees._powersRead, at the frame's first draw of
  // one: the materials' onBeforeRender), and never miss a tree that a mark or a gust reaches
  const sc = new Scars(); far.scars = sc; const ground = W.up.toArray().map((v) => v * R), u = trees.shared.uPowerTrees.value, reach = trees.reach;
  if (BREAK === 'read') trees._powersRead = function () { this.shared.uPowerTrees.value.x = 0; this.shared.uPowerTrees.value.w = 0; };
  const ask = () => { trees.frame++; trees.material.onBeforeRender(); return `${u.x}${u.w}`; };
  DAMAGE_UNIFORMS.uDmgO.value.w = 0; setGusts([], rig.pos); const none = ask();
  DAMAGE_UNIFORMS.uDmgO.value.w = 1; sc.mark({ shape: 'disc', at: add(ground, E, 5000), r: 80, burn: 1 }); const far5 = ask();
  sc.mark({ shape: 'disc', at: add(ground, E, reach + 45), r: 10, burn: 1 }); const edge = ask();
  trees.powersOff = true; const off = ask(); trees.powersOff = false;
  sc.clear(); setGusts([{ at: add(ground, N, reach + 30), radius: 50, mode: 'swirl', axis: U, speed: 40 }], rig.pos); const gust = ask();
  setGusts([{ at: add(ground, N, 2500), radius: 50, mode: 'swirl', axis: U, speed: 40 }], rig.pos); const gustFar = ask(); setGusts([], rig.pos);
  far.scars = null; const noRecord = ask(); far.scars = sc;
  // never missing a tree: discs anywhere round the eye; whenever one reaches the foot of a tree drawn
  // (within the reach of the eye; by its whole edge and the wide map's two texels) the map is read
  let missed = 0, read = 0, discs = 0; const feet = allTrees().filter((p) => len(sub(p, rig.pos.toArray())) < reach);
  for (let i = 0; i < 150; i++) {
    sc.clear(); const a = rnd() * 6.283, d = rnd() * (reach + 200), r = 3 + rnd() * 60, at = add(add(ground, E, d * Math.cos(a)), N, d * Math.sin(a));
    sc.mark({ shape: 'disc', at, r, burn: 1 }); const on = ask()[1] === '1'; discs++;
    if (on) read++; else if (feet.some((p) => gcd(p, at) < r + 2 + 32)) missed++;
  }
  sc.clear(); DAMAGE_UNIFORMS.uDmgO.value.w = 0;
  // and the shader: with .w at 0 nothing of the map is read (a burnt place draws its trees green), at 1 it is
  F = shader([], [0, 1, 1, 0]); paint = () => ({ burn: 1, lean: 1, leanE: 1, leanN: 0 }); DAMAGE_UNIFORMS.uDmgO.value.w = 1;
  const skip = powers(footAt(10, 0)); F = shader([], [1, 1, 1, 1]); const readIt = powers(footAt(10, 0)); paint = () => ({}); DAMAGE_UNIFORMS.uDmgO.value.w = 0;
  const shaderOk = skip.dmg[0] === 0 && len(skip.lean) === 0 && readIt.dmg[0] > 0.99 && len(readIt.lean) > 1;
  if (BREAK === 'read') delete trees._powersRead;
  u.set(1, 1, 1, 1);
  check(reach > 100 && none === '00' && far5 === '00' && edge === '01' && off === '00' && gust === '10' && gustFar === '00' && noRecord === '01' && missed === 0 && read > 20 && read < discs && shaderOk && trees.depthMaterial.onBeforeRender === trees.material.onBeforeRender,
    `14. the near trees read the map and the winds (x, w) only when something reaches them: nothing ${none}, a burn 5 km off ${far5}, one just outside the ${reach.toFixed(0)} m reach ${edge}, under the cost test's switch ${off}, a gust near ${gust} and 2.5 km off ${gustFar}, anything when the record is not handed over ${noRecord}; of ${discs} discs round the eye ${read} read and ${missed} missed a tree they reach; the shader reads nothing at 0 (${shaderOk})`);
}
console.log(failed ? `trees-damage-test: ${failed} FAILED` : 'trees-damage-test: all passed');
process.exit(failed ? 1 : 0);
