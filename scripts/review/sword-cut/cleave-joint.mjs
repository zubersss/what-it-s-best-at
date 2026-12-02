// The cleave's cut in the clouds where its two boxes meet (src/powers/abilities/sword.js Cleave.skyCut, as
// written there, into the real PowerSky): what the far readers keep on the cut's middle plane round the joint,
// at heights over the ground; and how wide the gap is either side of the joint while it closes.
import { PowerSky } from '/home/user/what-it-s-best-at/src/sky/powerSky.js';
import { SKY_UNIFORMS, SKY_DIST, skyKeepJS, skyGapJS, skyCutHWJS } from '/home/user/what-it-s-best-at/src/sky/skyGlsl.js';
import { along } from '/home/user/what-it-s-best-at/src/powers/swordSurface.js';
import haven from '/home/user/what-it-s-best-at/src/worlds/haven.js';

const R = haven.radius, D = Math.PI / 180;
const norm = (a) => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const lat = -48.55 * D, lon = 49.06 * D, g0 = 2000;     // the ground 2 000 m over the sea, level (the worst case is the same on any ground)
const u = [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)], t = [-Math.sin(lon), Math.cos(lon), 0];
const side = norm(cross(u, t));
const dist = () => ({ uSkyDist: SKY_UNIFORMS.uSkyDist.value, uSkyDistN: SKY_UNIFORMS.uSkyDistN.value });
const CL_SKY_PIECE = 20000, SKY_CUT_LIFE = 120;
for (const [L, top, width] of [[64000, 1500, 250], [64000, 9000, 250], [40000, 4000, 120]]) {
  const ps = new PowerSky(null); ps.setWorld(haven);
  const point = (m, h = 0) => along(u, t, m, R, R + g0 + h);
  // Cleave.skyCut, as written
  const pieces = L > CL_SKY_PIECE ? 2 : 1;
  for (let i = 0; i < pieces; i++) {
    const m0 = L * i / pieces, m1 = L * (i + 1) / pieces, l = m1 - m0;
    const sag = l * l / (8 * R), h = top / 2 + sag / 2;
    ps.cut({ a: point(m0, h), b: point(m1, h), n: side, halfWidth: Math.max(60, width / 2), span: top / 2 + sag / 2, speed: 6000, life: SKY_CUT_LIFE, delay: m0 / 6000 });
  }
  let tt = 0; for (let f = 0; f < 30 * 20; f++) ps.update(1 / 30, tt += 1 / 30, { R });     // 20 s old: both whole, not closing yet
  const J = L / 2;
  const out = [];
  for (const hg of [300, 800, 1500, 2500, 4000, 6000, 8500]) {
    if (hg > top) continue;
    // along the middle plane, from 400 m before the joint to 400 m after: the most cloud kept
    let worst = 0, at = 0;
    for (let m = J - 400; m <= J + 400; m += 5) { const k = skyKeepJS(dist(), point(m, hg)); if (k > worst) { worst = k; at = m - J; } }
    out.push(`${hg} m: ${worst.toFixed(2)}${worst > 0.05 ? ` (at ${at.toFixed(0)} m from the joint)` : ''}`);
  }
  console.log(`cleave ${L / 1000} km, sword ${top} m, ${pieces} boxes, 20 s old: the most cloud kept on its middle plane within 400 m of the joint, by height over the ground:\n   ${out.join('; ')}`);
  // closing: the gap's half-width just before and just after the joint (the waves of each box from its own middle)
  for (let f = 0; f < 30 * 70; f++) ps.update(1 / 30, tt += 1 / 30, { R });
  const D2 = SKY_UNIFORMS.uSkyDist.value, b0 = Array.from(D2.slice(4, 8)), b1 = Array.from(D2.slice(16, 20));
  if (pieces === 2) {
    const hwA = skyCutHWJS(b0, D2[3], 0), hwB = skyCutHWJS(b1, -D2[15], 0);
    console.log(`   at 90 s (closing, U ${(Math.hypot(b0[0], b0[1], b0[2]) - 1).toFixed(2)}): the gap's half-width at the joint's middle height is ${hwA.toFixed(0)} m on the first box's side and ${hwB.toFixed(0)} m on the second's (a step there)`);
  }
}
