// Replay 5: who draws a tree's shadow on the ground, by the tree's place and the eye's height (level ground, a tree 20 m tall).
//  - the near trees (trees.js) cast into the near shadow map; a ground point takes it only within uShadowParams.x of the eye,
//    fading from 0.8 of it (shadows/nearShadow.js nearShadow(): `d > uShadowParams.x -> 1`, `mix(s, 1, smoothstep(0.8 R, R, d))`; R = CONFIG.NEAR_SHADOW_RADIUS)
//  - the far forest draws a shadow quad only for a tree whose FOOT is farther than trees.reach from the eye
//    (farForest.js vertex shader: `if (grow <= 0.0 || d < uFar.z) NONE` stands before the shadow quad), times wShadow(down) x the tile's air (tileShadow)
// Copied by hand from those lines; the constants are imported.
import { ss, FORM, ROOT } from './harness.mjs';
const { CONFIG } = await import(ROOT + '/src/config.js');
const { tileShadow } = await import(ROOT + '/src/life/farForest.js');
const RS = CONFIG.NEAR_SHADOW_RADIUS, REACH = 240, TALL = 20;
console.log(`near shadow map: taken by the ground within ${RS} m of the eye (fading from ${0.8 * RS} m); near trees to ${REACH} m; far forest's shadows from ${REACH} m`);
console.log('eye over the ground | near trees\' shadows: full to, gone at (m along the ground) | near trees reach to | far forest\'s shadow at the line (0..1) | trees with no shadow: ring, and how many in a parkland of one tree to 20 x 20 m');
for (const H of [1.7, 25, 60, 100, 120, 150, 200, 230]) {
  const full = Math.sqrt(Math.max(0, (0.8 * RS) ** 2 - H * H)), end = Math.sqrt(Math.max(0, RS * RS - H * H)), line = Math.sqrt(Math.max(0, REACH * REACH - H * H));
  const down = (H - 0.7 * TALL) / Math.hypot(line, H - 0.7 * TALL), far = ss(FORM.SHADOW0, FORM.SHADOW1, down) * tileShadow(250000 + H, 250000, line).air;
  const ring = Math.PI * (line * line - end * end) / 400;
  console.log(`  ${String(H).padStart(5)} m | ${full.toFixed(0).padStart(4)} m, ${end.toFixed(0).padStart(4)} m | ${line.toFixed(0).padStart(4)} m | ${far.toFixed(2)} | ${end.toFixed(0)}..${line.toFixed(0)} m: ${ring.toFixed(0)} trees${far > 0.3 ? '   <- shadows inside, none in the ring, shadows again beyond it' : ''}`);
}
