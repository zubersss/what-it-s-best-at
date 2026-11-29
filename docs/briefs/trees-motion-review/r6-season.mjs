// Replay 6: the season's answer (life/cover.js treeLook) as each make uses it, on Haven's opening day and round the year.
//  near trees (trees.js _put): iB.w = gone, iE.w = open.   solid gate: 1 - smoothstep(0.35, 0.5, iB.w)            (TREE_VERT, copied by hand)
//  far forest (farForest.js _fill): floor(iB.w) = round(thin * 255), thin = gone * (1 - open).   gate: 1 - smoothstep(0.35, 0.5, thin)
//  rosette: near discards a 12-texel cell when hash < gone * 1.05 (trees.js fragment, vLeaf = 3 takes the leaf-by-leaf branch);
//           far discards a clump when hash < thin * ROSETTE_THIN * 1.05 (farForest.js vOwn.y, TREE_THIN)
import { COVER, ss, ROOT } from './harness.mjs';
const { ROSETTE_THIN } = await import(ROOT + '/src/life/trees.js');
const { makeTreeGeometries } = await import(ROOT + '/src/life/treeGeometry.js');
const { SPECIES, treeLook } = COVER, R = 250000, RAD = Math.PI / 180;
const at = (lat, alt) => { const r = R + alt; return [r * Math.cos(lat * RAD), 0, r * Math.sin(lat * RAD)]; };
const lat = -48.55, alt = 1513, [x, y, z] = at(lat, alt);
const row = (spi, day, own = 0.5) => { const tl = treeLook(SPECIES[spi], day, x, y, z, R, own, {}); const nearG = 1 - ss(0.35, 0.5, tl.gone), farG = 1 - ss(0.35, 0.5, Math.round(tl.thin * 255) / 255); return { ...tl, nearG, farG }; };
console.log('Haven, the opening place (lat -48.55, 1513 m), life day 265 (the scene\'s morning):');
for (const spi of [64, 65, 5, 6]) { const r = row(spi, 265); console.log(`  ${SPECIES[spi].name.padEnd(20)} gone ${r.gone.toFixed(2)} open ${r.open.toFixed(2)} thin ${r.thin.toFixed(2)} | solid looked straight down on: near trees x${r.nearG.toFixed(2)}, far forest x${r.farG.toFixed(2)}`); }
// the days of the year on which the two gates differ by more than a half, for a tree in flower
for (const spi of [64, 65]) { let days = 0, first = null, last = null; for (let d = 0; d < 365; d++) { let dif = 0; for (const own of [0.1, 0.5, 0.9]) { const r = row(spi, d, own); dif = Math.max(dif, Math.abs(r.nearG - r.farG)); } if (dif > 0.5) { days++; first ??= d; last = d; } } console.log(`  ${SPECIES[spi].name}: the near trees and the far forest disagree about its solid on ${days} life days of 365 (${first}..${last}): ${(days * 48 / 365.25).toFixed(1)} of Haven's 48 days`); }
// the rosette's leaves: how much of it each side of the 240 m line throws away, for a tree part bare
console.log('a tree part bare (not in flower): share of its crown top (rosette) thrown away, and its solid\'s size');
for (const gone of [0.1, 0.2, 0.3, 0.4, 0.45, 0.6, 0.8, 1]) console.log(`  gone ${gone.toFixed(2)}: rosette near trees ${(100 * Math.min(1, gone * 1.05)).toFixed(0)} %, far forest ${(100 * Math.min(1, gone * ROSETTE_THIN * 1.05)).toFixed(0)} %; solid x${(1 - ss(0.35, 0.5, gone)).toFixed(2)} on both sides`);
// is ROSETTE_THIN reachable in trees.js? its branch needs aLeaf >= 3.5 and aCrown.z > 2.5 on one vertex of a far mesh
let hit = 0, roseV = 0, n = 0; const geos = makeTreeGeometries();
for (const variants of geos) for (const trio of variants) { const g = trio[2], L = g.attributes.aLeaf.array, C = g.attributes.aCrown.array; for (let i = 0; i < L.length; i++) { n++; if (C[i * 3 + 2] > 2.5) { roseV++; if (L[i] >= 3.5) hit++; } } }
console.log(`far meshes: ${n} vertices, ${roseV} of the rosette (aCrown.z 3); of those with aLeaf >= 3.5, where trees.js multiplies by ROSETTE_THIN: ${hit}`);
