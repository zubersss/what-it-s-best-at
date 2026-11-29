// Replay 7: the crown top's (rosette's) width in the SHADOW pass, by where the eye is. TREE_VERT with TREE_DEPTH defined (trees.js line 186), by hand:
//   if (aCrown.z > 2.5) p.xz *= mix(mix(0.55, 1.0, smoothstep(TOP0, TOP1, downT)), 1.0, smoothstep(180.0, 240.0, length(foot)));
// downT and foot are from the EYE (uAnchorRel = anchor - rig.pos is the main camera's, shared by the depth material).
// And replay 10: the far forest's side of the 240 m line with the governor's 'far-trees' step on (fraction 0.45).
import { ss, FORM, ROOT } from './harness.mjs';
const { makeTreeGeometries } = await import(ROOT + '/src/life/treeGeometry.js');
const { GROW } = await import(ROOT + '/src/life/farTiles.js');
const geos = makeTreeGeometries(), NAMES = ['conifer', 'pine', 'broadleaf', 'tropical', 'umbrella', 'bush', 'palm', 'slender', 'blossom'];
const roseR = (a) => { const g = geos[a][0][2], P = g.attributes.position.array, C = g.attributes.aCrown.array; let r = 0, y = 0; for (let i = 0; i < C.length / 3; i++) if (C[i * 3 + 2] > 2.5) { r = Math.max(r, Math.abs(P[i * 3])); y = P[i * 3 + 1]; } return [r, y]; };
const k = (H, dist, tall) => { const dn = (H - 0.7 * tall) / Math.hypot(dist, H - 0.7 * tall), foot = Math.hypot(dist, H), k0 = 0.55 + 0.45 * ss(FORM.TOP0, FORM.TOP1, dn), w = ss(180, 240, foot); return k0 + (1 - k0) * w; };
const TALL = 20;
console.log('the rosette whose shadow is cast, 20 m trees of crown width 1 (radius at full size, height in the tree):');
console.log('  ' + [0, 1, 2, 5, 7, 8].map((a) => { const [r, y] = roseR(a); return `${NAMES[a]} ${(r * TALL).toFixed(1)} m at ${(y * TALL).toFixed(0)} m`; }).join('; '));
console.log('its width in the shadow pass (x of full) for one tree standing 80 m off along the ground, as the eye rises:');
console.log('  ' + [1.7, 20, 40, 60, 80, 110].map((H) => `${H} m: x${k(H, 80, TALL).toFixed(2)}`).join(', '));
console.log('... and for a walker (eye 1.7 m) by the tree\'s distance:');
console.log('  ' + [60, 120, 180, 200, 220, 240].map((d) => `${d} m: x${k(1.7, d, TALL).toFixed(2)}`).join(', '));
const [rb] = roseR(2); console.log(`a broadleaf's crown shadow: its rosette's disc ${(rb * TALL * 0.55).toFixed(1)} m in radius under a walker's eye, ${(rb * TALL).toFixed(1)} m from 46 degrees up: ${(1 / 0.55 ** 2).toFixed(1)} times the ground`);
// ---- the 240 m line with the far forest thinned (governor 'far-trees': farForest.setFraction(0.45))
console.log('\nthe far forest just beyond the 240 m line (full 450 m), by the governor\'s share (farForest.js: keep = min(1, full^2 / d^2) x share; grow = smoothstep(rank x GROW, rank, keep); wSide = keep^-0.25):');
for (const share of [1, 0.45]) { const keep = Math.min(1, 450 * 450 / (240 * 240)) * share; let drawn = 0, full = 0; const N = 100000; for (let i = 0; i < N; i++) { const rank = (i + 0.5) / N, g = ss(rank * GROW, rank + 1e-5, keep); if (g > 0) drawn++; if (g >= 1) full++; } console.log(`  share ${share}: trees drawn ${(100 * drawn / N).toFixed(0)} % (full size ${(100 * full / N).toFixed(0)} %), each x${Math.min(1.5, Math.max(1, keep ** -0.25)).toFixed(2)} as wide; inside the line the near trees draw 100 % at x1.00`); }
