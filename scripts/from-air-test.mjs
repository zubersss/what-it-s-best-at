// The land and the water from the air: the promises of their rules (src/render/fromAir.js), the
// very GLSL text the shaders compile, run in Node (no browser, a second).
//   node scripts/from-air-test.mjs [--break foot|blot|bands|dim|steep]
// 1. On foot nothing changes: the air's light is multiplied by exactly 1 when uAirPale.w is 0,
//    whatever the air; the snow's edge is the map's own when the cut is 0.
// 2. The air's light is never dimmed, is untouched where the air hides nothing, grows with
//    what the air hides, and is the look's colour where it hides two fifths and more.
// 3. ONE shade colour on a far slope: turned from the Sun, in a shadow, or both, the share is
//    the same; the light's share is one number too; in between it only rises.
// 4. Water's colour by depth only darkens with depth, has no jump, and is the deep's own
//    colour and nothing else beyond 20 m.
// --break puts one fault in, to see its check fail.
import { runGlsl } from './lib/glslRun.mjs';
import { FROM_AIR_GLSL, AIR_PALE_GLSL, AIR_SHADE, AIR_LIGHT } from '../src/render/fromAir.js';

const brk = process.argv.includes('--break') ? process.argv[process.argv.indexOf('--break') + 1] : '';
let text = `uniform vec4 uAirPale;\n${FROM_AIR_GLSL}\n${AIR_PALE_GLSL}`;
if (brk === 'foot') text = text.replace('(uAirPale.w * smoothstep', '(max(uAirPale.w, 0.2) * smoothstep');
if (brk === 'blot') text = text.replace('smoothstep(-0.24, -0.16, face) * shadow', 'smoothstep(-0.24, -0.16, face) * (0.5 + 0.5 * shadow) * shadow + 0.1 * shadow');
if (brk === 'steep') text = text.replace('dot(Nh, Lh) / (nh * lh)', 'dot(Nh, Lh) / lh * 2.0');
if (brk === 'bands') text = text.replace('b3 = smoothstep(14.0, 20.0, depth)', 'b3 = 0.8 * smoothstep(14.0, 20.0, depth)');
if (brk === 'dim') text = text.replace('(uAirPale.rgb - 1.0)', '(uAirPale.rgb - 1.3)');
if (brk && text === `uniform vec4 uAirPale;\n${FROM_AIR_GLSL}\n${AIR_PALE_GLSL}`) { console.log(`--break ${brk}: nothing to break (the text has changed)`); process.exit(1); }

const fails = [];
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails.push(what); };
const lum = (c) => 0.3 * c[0] + 0.55 * c[1] + 0.15 * c[2];
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;

// 1 and 2: the air
{
  const pale = [2.0, 1.6, 1.2];
  const foot = runGlsl(text, { uAirPale: [...pale, 0] }), air = runGlsl(text, { uAirPale: [...pale, 1] });
  let same = true, never = true, rises = true, last = [1, 1, 1];
  for (let i = 0; i <= 50; i++) {
    const t = 1 - i / 50, T = [t * 0.9, t, t * t];
    const a = foot.fn.airPale(T), b = air.fn.airPale(T);
    if (!a.every((v) => v === 1)) same = false;
    if (!b.every((v) => v >= 1)) never = false;
    if (!b.every((v, k) => v >= last[k] - 1e-6)) rises = false;
    last = b;
  }
  check(same, 'on foot (uAirPale.w = 0) the air\'s light is multiplied by exactly 1');
  check(never, 'from the air the air\'s light is never dimmed');
  check(rises, '... and only grows with what the air hides');
  check(air.fn.airPale([1, 1, 1]).every((v) => v === 1), '... untouched where the air hides nothing');
  check(air.fn.airPale([0.5, 0.6, 0.4]).every((v, k) => near(v, pale[k], 1e-5)), '... the look\'s colour where it hides two fifths');
  check(near(foot.fn.snowEdge(0.4, 0), 0.4) && near(foot.fn.snowEdge(0.9, 0), 0.9), 'the snow\'s edge is the map\'s own when the cut is 0');
  check(foot.fn.snowEdge(0.3, 1) === 0 && near(foot.fn.snowEdge(0.5, 1), 1), '... and a line when it is 1 (none under 0.34, all from 0.44)');
}
// 3: one shade colour
{
  const g = runGlsl(text, { uAirPale: [1, 1, 1, 0] });
  let one = true, top = true, mono = true;
  for (let i = 0; i <= 20; i++) {
    const x = i / 20;
    if (!near(g.fn.airCut(-1 + 0.76 * x, x), AIR_SHADE) || !near(g.fn.airCut(2 * x - 1, 0), AIR_SHADE)) one = false;      // turned away (any shadow); in shadow (any slope)
    if (!near(g.fn.airCut(-0.16 + 1.16 * x, 1), AIR_LIGHT)) top = false;
    if (i && g.fn.airCut(2 * x - 1, 1) < g.fn.airCut(2 * (i - 1) / 20 - 1, 1) - 1e-6) mono = false;
    if (i && g.fn.airCut(0.8, x) < g.fn.airCut(0.8, (i - 1) / 20) - 1e-6) mono = false;
  }
  check(one, `one shade colour: a slope turned from the Sun and a slope in shadow both get ${AIR_SHADE}`);
  check(top, `one light colour: every slope in the light gets ${AIR_LIGHT}`);
  check(mono, 'between them the share only rises, with the slope\'s turn to the Sun and with the Sun it is left');
  // the face: by direction alone. A flank whose steepness goes up and down (10 to 50 degrees)
  // facing one way gets one answer; and it changes sign across a ridge
  const up = [0, 0, 1], L = [Math.cos(0.61), 0, Math.sin(0.61)];
  const slope = (deg, azDeg) => { const t = deg * Math.PI / 180, a = azDeg * Math.PI / 180; return [Math.sin(t) * Math.cos(a), Math.sin(t) * Math.sin(a), Math.cos(t)]; };
  let flat = true;
  for (const az of [0, 60, 100, 140, 180]) { const f0 = g.fn.airFace(slope(10, az), up, L); for (let d = 10; d <= 50; d += 5) if (!near(g.fn.airFace(slope(d, az), up, L), f0, 1e-4)) flat = false; }
  check(flat, 'a flank facing one way is one face, however its steepness goes up and down (10 to 50 degrees)');
  check(g.fn.airFace(slope(30, 0), up, L) > 0.99 && g.fn.airFace(slope(30, 180), up, L) < -0.99, '... and the two sides of a ridge across the light are opposite faces');
  check(g.fn.airFace(up, up, L) === 1 && g.fn.airFace(slope(30, 180), up, up) === 1, 'level ground, and any slope under a Sun overhead, are in the light');
}
// 4: water's bands
{
  const g = runGlsl(text, { uAirPale: [1, 1, 1, 0] });
  const deep = [0.012, 0.035, 0.07];
  let darker = true, jump = 0, prev = g.fn.waterBands(0, deep);
  for (let d = 0.02; d <= 30; d += 0.02) {
    const c = g.fn.waterBands(d, deep);
    if (lum(c) > lum(prev) + 1e-6) darker = false;
    jump = Math.max(jump, Math.abs(lum(c) - lum(prev)));
    prev = c;
  }
  check(darker, 'water only darkens with depth');
  check(jump < 0.004, `no jump in its colour (the largest step in 2 cm of depth: ${jump.toFixed(5)})`);
  check([20, 25, 400].every((d) => g.fn.waterBands(d, deep).every((v, k) => near(v, deep[k], 1e-6))), 'beyond 20 m it is the deep\'s own colour and nothing else');
}
console.log(fails.length ? `\n${fails.length} FAILED` : '\nall held');
process.exit(fails.length ? 1 : 0);
