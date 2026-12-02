// The one shared shader rule for cloud cover and cloud shade (docs/briefs/clouds-weather-plan.md,
// step 0: version 0). Every shader that draws a cloud or is shaded by one takes its rule from
// here, and so does the JS that must agree with it (the parity test: scripts/sky-system-test.mjs).
// Package B owns this file after step 0; C builds its shade atlas on skyShade() and
// skyShadeLight(), whose signatures are fixed.
//
// Two parts:
//
// 1. The rule the game draws with today (moved here from sky/clouds.js), on the steering: the
//    day's cloud map, fair-weather fields, and heaps carved from the 3-D noise. The noise is
//    read where the low layer's pattern stands still, M_low(t)^-1 p (weather/sky/steer.js), so
//    the heaps go WITH the low wind at the day's speed, on the game clock, whether or not the
//    volume is drawn. (Before, p / scale + drift: the pattern went against the wind, and a
//    'change' term slid it along the planet's axis at six times the wind; the drift was added
//    up only while the volume was drawn, on the wall clock.) Readers: the volume
//    (cloudVolume.js), the far shell (clouds.js), the ground (terrainMaterial.js), the trees'
//    shade map (life/treeShade.js) and the far rocks (rocks/farRocks.js), all through the one
//    uniform SKY_UNIFORMS.uCloudSteer, filled once a frame by sky/skySystem.js.
//
// 2. The field's rule (the clouds, their shade and the ground read it): the low cloud from the
//    snapshot's maps (weather/sky/format.js, decoded by its FIELD_GLSL), carved by the same
//    noise in the same steering frame; and the cloud-shade atlas's four channels (skyShade) with
//    the reader that turns a texel into sunlight and skylight (skyShadeLight).
//
// The rise: the low pattern also rises through its layer at steer.js's `rise` (0.5 m/s), so a
// heap grows and fades in place as it goes (in the place of the old 'change' term, which slid
// the clouds along the planet's axis): skyLowNoise() reads the masses' noise where the pattern
// stood the rise's phase lower, blended with a second phase near the first's wrap (steer.js
// RISE, riseWeight). One number a frame, SKY_UNIFORMS.uCloudRise.x (m); the shared heap rule
// takes it as the fourth of its `vol` (uCloudVol.w on the ground, uVol.w on the shell), so no
// shader's uniform count grows. The smaller lobes and the wisps are read unrisen: they go with
// the wind and only the masses grow and fade.
//
// Every text here is guarded (format.js glslOnce): a shader may take two of them (the shared
// rule and the field's) and gets their common parts once. The uniforms they read are declared
// by guarded texts too (SKY_STEER_UNIFORM_GLSL, SKY_NOISE_UNIFORM_GLSL, SKY_RISE_UNIFORM_GLSL,
// SKY_FIELD_UNIFORMS_GLSL): a reader declares them through these, never by a line of its own.
//
// The steering in a shader: one unit quaternion of M_low(t)^-1 (four numbers: a uniform vec4
// takes the place the old vec3 drift had, so no shader's uniform count grows; the ground's
// vertex and fragment shaders are near a phone's limits). steerQuat() makes it from steer.js's
// matrix; skyToLow() turns a point with it; the test checks both against steer.inverse().
// (STEER_GLSL in steer.js has every layer as mat3 arrays, for shaders that want them all.)
//
// Pure: no three, no DOM, no Math.random (it is imported by Node tests).
import { FIELD_GLSL, ENC, glslOnce } from '../weather/sky/format.js';
import { RISE, riseWeight, makeSteerUniforms } from '../weather/sky/steer.js';
import { makeCellUniforms } from '../weather/sky/cellShape.js';

// a JS number as a GLSL float literal
const glf = (x) => { const s = String(x); return /[.eE]/.test(s) ? s : s + '.0'; };
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

// ---- the steering -------------------------------------------------------------------------

// The quaternion (x, y, z, w; w >= 0) of the turning M^-1 = M^T, M row-major (steer.js's motion()).
export function steerQuat(M, out = new Float32Array(4)) {
  const n = (r, c) => M[c * 3 + r];           // N = M^T
  const tr = n(0, 0) + n(1, 1) + n(2, 2);
  let x, y, z, w;
  if (tr > 0) { const S = Math.sqrt(tr + 1) * 2; w = 0.25 * S; x = (n(2, 1) - n(1, 2)) / S; y = (n(0, 2) - n(2, 0)) / S; z = (n(1, 0) - n(0, 1)) / S; }
  else if (n(0, 0) > n(1, 1) && n(0, 0) > n(2, 2)) { const S = Math.sqrt(1 + n(0, 0) - n(1, 1) - n(2, 2)) * 2; w = (n(2, 1) - n(1, 2)) / S; x = 0.25 * S; y = (n(0, 1) + n(1, 0)) / S; z = (n(0, 2) + n(2, 0)) / S; }
  else if (n(1, 1) > n(2, 2)) { const S = Math.sqrt(1 + n(1, 1) - n(0, 0) - n(2, 2)) * 2; w = (n(0, 2) - n(2, 0)) / S; x = (n(0, 1) + n(1, 0)) / S; y = 0.25 * S; z = (n(1, 2) + n(2, 1)) / S; }
  else { const S = Math.sqrt(1 + n(2, 2) - n(0, 0) - n(1, 1)) * 2; w = (n(1, 0) - n(0, 1)) / S; x = (n(0, 2) + n(2, 0)) / S; y = (n(1, 2) + n(2, 1)) / S; z = 0.25 * S; }
  const l = Math.hypot(x, y, z, w) * (w < 0 ? -1 : 1);
  out[0] = x / l; out[1] = y / l; out[2] = z / l; out[3] = w / l;
  return out;
}

// p turned by the quaternion q: the JS twin of skyToLow()
export function skyToLowJS(q, p, out = [0, 0, 0]) {
  const qx = q[0], qy = q[1], qz = q[2], qw = q[3], px = p[0], py = p[1], pz = p[2];
  const tx = 2 * (qy * pz - qz * py), ty = 2 * (qz * px - qx * pz), tz = 2 * (qx * py - qy * px);
  out[0] = px + qw * tx + (qy * tz - qz * ty); out[1] = py + qw * ty + (qz * tx - qx * tz); out[2] = pz + qw * tz + (qx * ty - qy * tx);
  return out;
}

export const SKY_STEER_GLSL = glslOnce('SKY_TO_LOW', /* glsl */`
// Where the low layer's pattern stands still: p (planet axes, m, or a direction) turned back by
// the low layer's motion; q is SKY_UNIFORMS.uCloudSteer (src/sky/skyGlsl.js)
vec3 skyToLow(vec4 q, vec3 p) { vec3 t = 2.0 * cross(q.xyz, p); return p + q.w * t + cross(q.xyz, t); }`);

// ... and back: a point of the low pattern (low axes) turned out to the planet's axes (the conjugate)
export function skyFromLowJS(q, p, out = [0, 0, 0]) { return skyToLowJS([-q[0], -q[1], -q[2], q[3]], p, out); }

// The uniforms the shared texts read, each declared once however many texts a shader takes.
export const SKY_STEER_UNIFORM_GLSL = glslOnce('SKY_U_STEER', "uniform vec4 uCloudSteer;      // the low layer's motion as a quaternion of M_low(t)^-1 (src/sky/skyGlsl.js)");
export const SKY_NOISE_UNIFORM_GLSL = glslOnce('SKY_U_NOISE', "uniform highp sampler3D tCloudNoise;  // the clouds' noise (src/sky/cloudNoiseData.js)");
export const SKY_RISE_UNIFORM_GLSL = glslOnce('SKY_U_RISE', "uniform vec4 uCloudRise;       // the low pattern's rise: x its phase (m), y its weight, z its speed (m/s) (src/sky/skyGlsl.js)");

// ---- the uniforms every reader shares (one object each, never replaced; three takes the flat arrays)

export function makeSkyUniforms() {
  const st = makeSteerUniforms();
  return {
    // the clouds' noise, made once by the volume's worker and read by every shader that draws or
    // is shaded by cloud (sky/cloudNoiseData.js)
    tCloudNoise: { value: null },
    uCloudSteer: { value: new Float32Array([0, 0, 0, 1]) },     // the low layer's M^-1 as a quaternion (identity: no motion)
    uCloudRise: { value: new Float32Array([0, 1, 0, 0]) },       // the low pattern's rise (skyRiseOf): x its phase (m), y its weight, z its speed
    // the field's rule (part 2): x 1 / the noise's scale (1/m), y the world's radius (m), z how dark a
    // full cloud's shadow is (0..1), w 1 when there is a field (0: no cloud from it at all)
    uSkyLow: { value: new Float32Array([1 / 4200, 250000, 0.85, 0]) },
    tWxA: { value: null }, tWxB: { value: null }, tWxC: { value: null },      // the field's 'now' maps (sky/skyField.js)
    // every layer's steering, as steer.js's STEER_GLSL declares it (Steer.uniforms fills them each frame)
    uSteerInv: { value: st.uSteerInv }, uSteerSpin: { value: st.uSteerSpin }, uSteerRise: { value: st.uSteerRise },
    // the storm cells and anvils in reach, as cellShape.js's CELL_GLSL and ANVIL_GLSL declare them
    // (sky/skySystem.js fills them each frame from the field's cells, nearest first)
    ...makeCellUniforms(),
    // 1: the storm's own tones (sky/cloudLook.js STORM_*), 0: a cell and its anvil toned as before (?debug=stormold)
    uStormLook: { value: 1 },
    // the powers' marks on the clouds (sky/powerSky.js fills them each frame: SKY_DISTURB below),
    // their glows on the clouds' undersides and the tints of the cells they made
    ...skyDistUniforms(),
  };
}

// ---- the powers' marks on the clouds -------------------------------------------------------
// (docs/briefs/powers.md, part H; sky/powerSky.js writes them) A short list of gaps put into the
// clouds' one rule: a HOLE (a column round an axis through the world's middle: a disc, or a ring
// between two radii), a CUT (a box: long along a line, thin across it, and as deep as asked: a
// sword's cut through every layer), a LATTICE (gaps on a square lattice inside a column: the clouds
// diced into blocks) and a SWIRL (the pattern turned round an axis, most at the axis and none at its
// radius: a vortex). All of them are kept in the low layer's own axes (skyToLow), so they ride away
// with the clouds as the clouds go, at any rate of the clock. Every reader of the rule takes them:
// the march (its steps, its look toward the Sun, the storm cells), the surface (the hull's g as a
// signed distance, so a cut's face is found exactly), the far shell, the shade atlas, the mid and
// high shells and the anvils, the fog; and on the CPU the weather at the traveller (powerSky.js).
export const SKY_DIST = Object.freeze({
  MAX: 8,                  // entries in the list (holes, then cuts, then lattices, then swirls: 24 vec4; the march is near a phone's 224)
  VEC4: 3,                 // vec4 an entry
  CUT_EDGE: 0.5, CUT_EDGE_MIN: 20, CUT_EDGE_MAX: 200,   // a cut's soft edge: this share of its half-width, within these (m)
  // A CUT CLOSES UNEVENLY (the owner, 2026-12-02: "it should just displace the clouds but they should
  // fill back up better"): U (packed as the length of its thin axis, |n| = 1 + U) is how far it has
  // closed, 0 open to CUT_UMAX shut; at x along it and z through its depth its half-width is
  // hw clamp(1 - U (1 + CUT_A w), 0, 1), w a wave of three sines (-1..1): the cloud flows back in from
  // its edges in pockets, some stretches shut while others are still open. Beside it the cloud pushed
  // aside lies denser, by up to LIP x (1 - U) in a band LIP_W of its soft edge (at most LIP_MAX m) outside
  // the gap. The signed distance is divided by 1 + U hw CUT_A CUT_SLOPE so that it never overshoots.
  CUT_P1: 1800, CUT_P2: 800, CUT_P3: 900, CUT_W1: 1.0, CUT_W2: 0.7, CUT_W3: 0.4, CUT_A: 0.8, CUT_UMAX: 5,
  CUT_SLOPE: (1.0 / 1800 + 0.7 / 800 + 0.4 / 900) / 2.1,
  // (the cloud pushed aside, denser beside a fresh cut: LIP. Off: the march and the heaps' surface cannot
  // take a density over the cloud's own, so it showed from afar and not near, a thing that moved with the
  // eye; one rule everywhere is no lip. The code stays for a reader that can take it in every part.)
  LIP: 0, LIP_W: 2.5, LIP_MAX: 300,
  CUT_SHUT0: 0.75,         // a cut's gap fades out from this share of CUT_UMAX to all of it (keep 1 when it is shut)
  MARGIN: 320,             // m: a line of sight takes an entry it passes within this of (the march's look toward the Sun is 280 m off it)
  // A SWIRL STRETCHES ITS PATTERN: turned by th (1 - smoothstep(0, r, d)) at d from its axis, a place
  // moved across it is moved round it by th 6 x x (1 - x) for each metre (x = d / r; at most 0.89 th,
  // at two thirds of the radius). The surface's search steps by how fast the cloud can change, so a
  // step inside a swirl is shortened by 1 + that, taken as the most it reaches within SWIRL_WIN of
  // the radius either way, and is never longer than SWIRL_WIN of the radius.
  SWIRL_WIN: 0.15,
  ALL: 63,                 // the mask with every entry in it
});
// Each entry, 3 vec4 (low axes, m):
//   hole     (axis u, outer radius), (inner radius: 0 a disc, soft edge m, 0, 0), (0)
//   cut      (middle, half length), (thin axis n, half width), (long axis l, half depth along n x l)
//   lattice  (axis u, radius), (lattice axis e, period m), (half width of a gap, soft edge, 0, 0)
//   swirl    (axis u, radius), (turn at the axis, radians; 0, 0, 0), (0)
// uSkyDistN: how many of each, in that order. uSkyGlow: two glows lighting the clouds (place -
// camera, reach m), (colour x power, irradiance like uSunIrradiance; 0). uSkyTint: the first four
// storm-cell slots: (rgb, 1) where a power made the cell (it is tinted and no gap cuts it), else 0.
export function skyDistUniforms() {
  return {
    uSkyDist: { value: new Float32Array(SKY_DIST.MAX * SKY_DIST.VEC4 * 4) },
    uSkyDistN: { value: new Float32Array(4) },
    uSkyGlow: { value: new Float32Array(16) },
    uSkyTint: { value: new Float32Array(16) },
  };
}
// What the readers on the CPU need to know of the list: `version` changes when the marks have
// changed enough to move a shadow (sky/powerSky.js sets it; sky/cloudShade.js draws its near and
// middle windows again then).
export const SKY_DIST_STATE = { version: 0 };
// (the values alone, for a test's runGlsl)
export function skyDistValues(u = null) {
  const s = u || skyDistUniforms();
  return { uSkyDist: s.uSkyDist.value ?? s.uSkyDist, uSkyDistN: s.uSkyDistN.value ?? s.uSkyDistN, uSkyGlow: s.uSkyGlow.value ?? s.uSkyGlow, uSkyTint: s.uSkyTint.value ?? s.uSkyTint };
}
export const SKY_DISTURB_UNIFORM_GLSL = glslOnce('SKY_U_DISTURB', /* glsl */`
uniform vec4 uSkyDist[${SKY_DIST.MAX * SKY_DIST.VEC4}];   // the powers' marks on the clouds (src/sky/skyGlsl.js SKY_DIST, src/sky/powerSky.js), low axes (m)
uniform vec4 uSkyDistN;        // how many: x holes, y cuts, z lattices, w swirls (packed in that order)`);
export const SKY_POWER_UNIFORM_GLSL = glslOnce('SKY_U_POWER', /* glsl */`
uniform vec4 uSkyGlow[4];      // two glows on the clouds (place - camera, reach m), (colour x power, 0) (src/sky/powerSky.js)
uniform vec4 uSkyTint[4];      // the first four storm-cell slots: (tint, 1) where a power made the cell`);

// The GLSL: needs SKY_STEER_GLSL and the uniforms above (SKY_FIELD_GLSL takes it in).
//   skyGap(k, pl)      entry k at pl (low axes, m): x the signed distance to its gap (m, under 0 inside), y its soft edge (m)
//   skyKeepL(pl)       how much of the cloud at pl the marks leave (0..1): every selected hole, cut and lattice
//   skyKeepP(p)        ... at p in the planet's axes
//   skyGapSD(pl)       the signed distance to the nearest gap (m; 1e9 with none): the surface's search
//   skySwirl(q, s)     the pattern point q (noise units, low axes; s noise units a metre) turned by every selected swirl;
//                      gSkyStretch how much it stretched the pattern there, gSkyNear how far (m) the nearest swirl is from outside it
//   skySelect(o, d, t0, t1, margin)  the entries a line of sight passes near: gSkyMask (one bit each; all of them unless a ray chose)
//   skyGapShare(o, d, a, b)  the share of the stretch [a, b] of the line inside the gaps of the selected holes and cuts
// (The march keeps a line of sight's own mask; every other reader takes all of them.)
export const SKY_DISTURB_GLSL = glslOnce('SKY_DISTURB', /* glsl */`
float gSkyMask = ${glf(SKY_DIST.ALL)};   // the marks this line of sight passes near (skySelect), one bit each
float gSkyStretch = 1.0;       // how much the last skySwirl stretched the pattern near where it was asked (SKY_DIST.SWIRL_WIN)
float gSkyNear = 1e9;          // ... how far (m) the nearest swirl it was outside of stands from that place
float gSkyCap = 1e9;           // ... and the longest step (m) the swirls it was inside allow
float gSkySwirls = 0.0;        // 1 when a line of sight's choice (skySelect) took a swirl
bool skyDistOn() { return uSkyDistN.x + uSkyDistN.y + uSkyDistN.z + uSkyDistN.w > 0.5; }
bool skySel(int k) { return mod(floor(gSkyMask / exp2(float(k))), 2.0) > 0.5; }
// a cut's half-width at x along it and z through its depth (its thin axis's length is 1 + U)
float skyCutHW(vec4 b, float x, float z) {
  float U = length(b.xyz) - 1.0;
  float w = (${glf(SKY_DIST.CUT_W1)} * sin(x * ${glf(1 / SKY_DIST.CUT_P1)} + 1.3) + ${glf(SKY_DIST.CUT_W2)} * sin(x * ${glf(1 / SKY_DIST.CUT_P2)} + 0.7) + ${glf(SKY_DIST.CUT_W3)} * sin(z * ${glf(1 / SKY_DIST.CUT_P3)} + 2.1)) * ${glf(1 / (SKY_DIST.CUT_W1 + SKY_DIST.CUT_W2 + SKY_DIST.CUT_W3))};
  return b.w * clamp(1.0 - U * (1.0 + ${glf(SKY_DIST.CUT_A)} * w), 0.0, 1.0);
}
float gSkyLip = 0.0;           // how much the last skyGap's cut pushed cloud aside there (0..LIP)
vec2 skyGap(int k, vec3 pl) {
  vec4 a = uSkyDist[k * ${SKY_DIST.VEC4}], b = uSkyDist[k * ${SKY_DIST.VEC4} + 1], c = uSkyDist[k * ${SKY_DIST.VEC4} + 2];
  float fk = float(k), nh = uSkyDistN.x, nc = nh + uSkyDistN.y;
  gSkyLip = 0.0;
  if (fk >= nh && fk < nc) {
    // a cut: a box round a.xyz, its half-width waved as it closes
    vec3 d = pl - a.xyz, n = normalize(b.xyz), w = cross(n, c.xyz);
    float U = length(b.xyz) - 1.0, x = dot(d, c.xyz), z = dot(d, w);
    float sx = (abs(dot(d, n)) - skyCutHW(b, x, z)) / (1.0 + U * b.w * ${glf(SKY_DIST.CUT_A * SKY_DIST.CUT_SLOPE)});
    float e = clamp(${glf(SKY_DIST.CUT_EDGE)} * b.w, ${glf(SKY_DIST.CUT_EDGE_MIN)}, ${glf(SKY_DIST.CUT_EDGE_MAX)}) * (1.0 + min(U, 1.0));
    // (as it shuts the gap's soft edge goes too: a shut cut keeps all the cloud, before it is dropped)
    float sd = max(max(sx, abs(x) - a.w), abs(z) - c.w) + e * smoothstep(${glf(SKY_DIST.CUT_SHUT0 * SKY_DIST.CUT_UMAX)}, ${glf(SKY_DIST.CUT_UMAX)}, U);
    float lw = min(${glf(SKY_DIST.LIP_W)} * e, ${glf(SKY_DIST.LIP_MAX)});
    gSkyLip = ${glf(SKY_DIST.LIP)} * max(0.0, 1.0 - U) * smoothstep(-0.5 * e, 0.5 * e, sd) * (1.0 - smoothstep(0.5 * e, 0.5 * e + lw, sd));
    return vec2(sd, e);
  }
  float along = dot(pl, a.xyz);
  if (along <= 0.0) return vec2(1e9, 1.0);
  float dA = length(pl - a.xyz * along);
  // a hole: a disc, or a ring from b.x out to a.w
  if (fk < nh) return vec2(b.x > 0.0 ? max(b.x - dA, dA - a.w) : dA - a.w, b.y);
  // a lattice: gaps c.x wide either side of the lines a period b.w apart along e = b.xyz and along u x e
  float x = dot(pl, b.xyz) / b.w, y = dot(pl, cross(a.xyz, b.xyz)) / b.w;
  float g = min(abs(fract(x + 0.5) - 0.5), abs(fract(y + 0.5) - 0.5)) * b.w - c.x;
  return vec2(max(g, dA - a.w), c.y);
}
int skyKeepN() { return int(uSkyDistN.x + uSkyDistN.y + uSkyDistN.z + 0.5); }
float skyKeepIn(vec3 pl, int k0, int k1) {
  float keep = 1.0, lip = 0.0;
  for (int i = 0; i < ${SKY_DIST.MAX}; i++) {
    int k = k0 + i;
    if (k >= k1) break;
    if (!skySel(k)) continue;
    vec2 g = skyGap(k, pl);
    keep = min(keep, smoothstep(-0.5 * g.y, 0.5 * g.y, g.x));
    lip = max(lip, gSkyLip);
  }
  // (the cloud a cut pushed aside lies denser beside it: the low layer's readers take it; skyKeepP not)
  return keep * (1.0 + lip);
}
float skyKeepL(vec3 pl) { return skyKeepIn(pl, 0, skyKeepN()); }
float skyKeepP(vec3 p) { return skyKeepN() > 0 ? min(1.0, skyKeepL(skyToLow(uCloudSteer, p))) : 1.0; }
float skyGapSD(vec3 pl) {
  float sd = 1e9;
  int n = skyKeepN();
  for (int k = 0; k < ${SKY_DIST.MAX}; k++) {
    if (k >= n) break;
    if (!skySel(k)) continue;
    sd = min(sd, skyGap(k, pl).x);
  }
  return sd;
}
vec3 skySwirl(vec3 q, float s) {
  gSkyStretch = 1.0; gSkyNear = 1e9; gSkyCap = 1e9;
  int k0 = skyKeepN(), k1 = k0 + int(uSkyDistN.w + 0.5);
  for (int i = 0; i < ${SKY_DIST.MAX}; i++) {
    int k = k0 + i;
    if (k >= k1) break;
    if (!skySel(k)) continue;
    vec4 a = uSkyDist[k * ${SKY_DIST.VEC4}];
    float along = dot(q, a.xyz);
    if (along <= 0.0) continue;
    float dA = length(q - a.xyz * along) / s;
    if (dA >= a.w) { gSkyNear = min(gSkyNear, dA - a.w); continue; }
    float th = uSkyDist[k * ${SKY_DIST.VEC4} + 1].x, ang = th * (1.0 - smoothstep(0.0, a.w, dA));
    float co = cos(ang), si = sin(ang);
    q = q * co + cross(a.xyz, q) * si + a.xyz * (along * (1.0 - co));
    float x = dA / a.w, lo = max(x - ${glf(SKY_DIST.SWIRL_WIN)}, 0.0), hi = min(x + ${glf(SKY_DIST.SWIRL_WIN)}, 1.0);
    gSkyStretch += abs(th) * (lo <= 0.6666667 && hi >= 0.6666667 ? 0.8888889 : max(6.0 * lo * lo * (1.0 - lo), 6.0 * hi * hi * (1.0 - hi)));
    gSkyCap = min(gSkyCap, ${glf(SKY_DIST.SWIRL_WIN)} * a.w);
  }
  return q;
}
// where a line (o, d: d a unit vector) is within r of the axis u through the world's middle: [in, out] (in > out: never)
vec2 skyTubeSpan(vec3 o, vec3 d, vec3 u, float r) {
  vec3 op = o - u * dot(o, u), dp = d - u * dot(d, u);
  float A = dot(dp, dp);
  if (A < 1e-9) return dot(op, op) <= r * r ? vec2(-1e30, 1e30) : vec2(1e30, -1e30);
  float tc = -dot(op, dp) / A;
  vec3 pc = op + dp * tc;
  float h = r * r - dot(pc, pc);
  if (h <= 0.0) return vec2(1e30, -1e30);
  h = sqrt(h / A);
  return vec2(tc - h, tc + h);
}
// ... within h of the plane through the box's middle across the axis ax (o: from the box's middle)
vec2 skySlab(vec3 o, vec3 d, vec3 ax, float h) {
  float oo = dot(o, ax), dd = dot(d, ax);
  if (abs(dd) < 1e-7) return abs(oo) <= h ? vec2(-1e30, 1e30) : vec2(1e30, -1e30);
  float ta = (-h - oo) / dd, tb = (h - oo) / dd;
  return vec2(min(ta, tb), max(ta, tb));
}
// ... inside cut k's box, grown by m every way
// (hw: the half-width across; under 0 the widest its waves reach)
vec2 skyBoxSpanW(int k, vec3 o, vec3 d, float m, float hw) {
  vec4 a = uSkyDist[k * ${SKY_DIST.VEC4}], b = uSkyDist[k * ${SKY_DIST.VEC4} + 1], c = uSkyDist[k * ${SKY_DIST.VEC4} + 2];
  vec3 oc = o - a.xyz, n = normalize(b.xyz);
  if (hw < 0.0) hw = b.w;
  vec2 s1 = skySlab(oc, d, n, hw + m), s2 = skySlab(oc, d, c.xyz, a.w + m), s3 = skySlab(oc, d, cross(n, c.xyz), c.w + m);
  return vec2(max(max(s1.x, s2.x), s3.x), min(min(s1.y, s2.y), s3.y));
}
vec2 skyBoxSpan(int k, vec3 o, vec3 d, float m) { return skyBoxSpanW(k, o, d, m, -1.0); }
// ... the half-width of cut k where the stretch [a, b] of the line meets its widest box (its middle)
float skyCutHWOn(int k, vec3 o, vec3 d, float a, float b) {
  vec2 s = skyBoxSpan(k, o, d, 0.0);
  float t = 0.5 * (max(s.x, a) + min(s.y, b));
  vec4 e0 = uSkyDist[k * ${SKY_DIST.VEC4}], e1 = uSkyDist[k * ${SKY_DIST.VEC4} + 1], e2 = uSkyDist[k * ${SKY_DIST.VEC4} + 2];
  vec3 p = o + d * t - e0.xyz;
  return skyCutHW(e1, dot(p, e2.xyz), dot(p, cross(normalize(e1.xyz), e2.xyz)));
}
void skySelect(vec3 o, vec3 d, float t0, float t1, float m) {
  gSkyMask = 0.0; gSkySwirls = 0.0;
  float nh = uSkyDistN.x, nc = nh + uSkyDistN.y;
  int n = skyKeepN() + int(uSkyDistN.w + 0.5);
  for (int k = 0; k < ${SKY_DIST.MAX}; k++) {
    if (k >= n) break;
    float fk = float(k);
    vec4 a = uSkyDist[k * ${SKY_DIST.VEC4}];
    vec2 s = fk >= nh && fk < nc ? skyBoxSpan(k, o, d, m) : skyTubeSpan(o, d, a.xyz, a.w + m + (fk < nh ? 0.5 * uSkyDist[k * ${SKY_DIST.VEC4} + 1].y : 0.0));
    if (max(s.x, t0) < min(s.y, t1)) { gSkyMask += exp2(fk); if (k >= skyKeepN()) gSkySwirls = 1.0; }
  }
}
float skyGapShare(vec3 o, vec3 d, float a, float b) {
  float share = 0.0, L = max(b - a, 1e-3), nh = uSkyDistN.x;
  int n = int(uSkyDistN.x + uSkyDistN.y + 0.5);
  for (int k = 0; k < ${SKY_DIST.MAX}; k++) {
    if (k >= n) break;
    if (!skySel(k)) continue;
    vec2 s;
    float inner = 0.0;
    if (float(k) < nh) {
      vec4 e0 = uSkyDist[k * ${SKY_DIST.VEC4}], e1 = uSkyDist[k * ${SKY_DIST.VEC4} + 1];
      s = skyTubeSpan(o, d, e0.xyz, e0.w);
      if (e1.x > 0.0) { vec2 si = skyTubeSpan(o, d, e0.xyz, e1.x); inner = max(0.0, min(si.y, b) - max(si.x, a)); }
    } else s = skyBoxSpanW(k, o, d, 0.0, skyCutHWOn(k, o, d, a, b));
    share = max(share, (max(0.0, min(s.y, b) - max(s.x, a)) - inner) / L);
  }
  return clamp(share, 0.0, 1.0);
}
// the lattices alone, at a point (the march's steps take holes and cuts by their share of the step)
float skyLatticeKeep(vec3 pl) { int n = skyKeepN(); return skyKeepIn(pl, n - int(uSkyDistN.z + 0.5), n); }`);
// The glows and the made cells' tints (the march, the surface, the far shell and the upper shells).
export const SKY_POWER_GLSL = SKY_POWER_UNIFORM_GLSL + glslOnce('SKY_POWER', /* glsl */`
// the powers' glows on cloud at rel (from the camera, m): irradiance to add to the Sun's and the sky's
vec3 skyGlowAt(vec3 rel) {
  vec3 E = vec3(0.0);
  for (int i = 0; i < 2; i++) {
    vec4 a = uSkyGlow[2 * i];
    if (a.w <= 0.0) continue;
    vec3 d = rel - a.xyz;
    E += uSkyGlow[2 * i + 1].rgb / (1.0 + dot(d, d) / (a.w * a.w));
  }
  return E;
}`);

// ---- the JS twins of the marks (the parity test runs the GLSL above against these) -----------
// dist: { uSkyDist, uSkyDistN } (flat arrays as the uniforms hold them); pl: low axes (m)
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const vec4At = (D, i) => [D[4 * i], D[4 * i + 1], D[4 * i + 2], D[4 * i + 3]];
const sel = (mask, k) => Math.floor(mask / 2 ** k) % 2 >= 0.5;
const nKeep = (N) => Math.trunc(N[0] + N[1] + N[2] + 0.5);
export const skyDistOnJS = (dist) => !!dist && dist.uSkyDistN[0] + dist.uSkyDistN[1] + dist.uSkyDistN[2] + dist.uSkyDistN[3] > 0.5;
// a cut's half-width at x along it and z through its depth (as skyCutHW)
export function skyCutHWJS(b, x, z) {
  const U = Math.hypot(b[0], b[1], b[2]) - 1;
  const w = (SKY_DIST.CUT_W1 * Math.sin(x / SKY_DIST.CUT_P1 + 1.3) + SKY_DIST.CUT_W2 * Math.sin(x / SKY_DIST.CUT_P2 + 0.7) + SKY_DIST.CUT_W3 * Math.sin(z / SKY_DIST.CUT_P3 + 2.1)) / (SKY_DIST.CUT_W1 + SKY_DIST.CUT_W2 + SKY_DIST.CUT_W3);
  return b[3] * Math.min(1, Math.max(0, 1 - U * (1 + SKY_DIST.CUT_A * w)));
}
let _lip = 0;
export function skyGapJS(dist, k, pl) {
  const D = dist.uSkyDist, N = dist.uSkyDistN, V = SKY_DIST.VEC4;
  const a = vec4At(D, k * V), b = vec4At(D, k * V + 1), c = vec4At(D, k * V + 2), nh = N[0], nc = nh + N[1];
  _lip = 0;
  if (k >= nh && k < nc) {
    const d = [pl[0] - a[0], pl[1] - a[1], pl[2] - a[2]], bl = Math.hypot(b[0], b[1], b[2]), U = bl - 1, n = [b[0] / bl, b[1] / bl, b[2] / bl], w = cross3(n, c);
    const x = dot3(d, c), z = dot3(d, w);
    const sx = (Math.abs(dot3(d, n)) - skyCutHWJS(b, x, z)) / (1 + U * b[3] * SKY_DIST.CUT_A * SKY_DIST.CUT_SLOPE);
    const e = clamp(SKY_DIST.CUT_EDGE * b[3], SKY_DIST.CUT_EDGE_MIN, SKY_DIST.CUT_EDGE_MAX) * (1 + Math.min(U, 1)), lw = Math.min(SKY_DIST.LIP_W * e, SKY_DIST.LIP_MAX);
    const sd = Math.max(sx, Math.abs(x) - a[3], Math.abs(z) - c[3]) + e * sstep(SKY_DIST.CUT_SHUT0 * SKY_DIST.CUT_UMAX, SKY_DIST.CUT_UMAX, U);
    _lip = SKY_DIST.LIP * Math.max(0, 1 - U) * sstep(-0.5 * e, 0.5 * e, sd) * (1 - sstep(0.5 * e, 0.5 * e + lw, sd));
    return [sd, e];
  }
  const along = dot3(pl, a);
  if (along <= 0) return [1e9, 1];
  const dA = Math.hypot(pl[0] - a[0] * along, pl[1] - a[1] * along, pl[2] - a[2] * along);
  if (k < nh) return [b[0] > 0 ? Math.max(b[0] - dA, dA - a[3]) : dA - a[3], b[1]];
  const x = dot3(pl, b) / b[3], y = dot3(pl, cross3(a, b)) / b[3], fr = (v) => v - Math.floor(v);
  const g = Math.min(Math.abs(fr(x + 0.5) - 0.5), Math.abs(fr(y + 0.5) - 0.5)) * b[3] - c[0];
  return [Math.max(g, dA - a[3]), c[1]];
}
function skyKeepInJS(dist, pl, k0, k1, mask) {
  let keep = 1, lip = 0;
  for (let k = k0; k < k1; k++) { if (!sel(mask, k)) continue; const g = skyGapJS(dist, k, pl); keep = Math.min(keep, sstep(-0.5 * g[1], 0.5 * g[1], g[0])); lip = Math.max(lip, _lip); }
  return keep * (1 + lip);
}
export const skyKeepJS = (dist, pl, mask = SKY_DIST.ALL) => (dist ? skyKeepInJS(dist, pl, 0, nKeep(dist.uSkyDistN), mask) : 1);
export const skyLatticeKeepJS = (dist, pl, mask = SKY_DIST.ALL) => { const n = nKeep(dist.uSkyDistN); return skyKeepInJS(dist, pl, n - Math.trunc(dist.uSkyDistN[2] + 0.5), n, mask); };
export const skyKeepPJS = (dist, steerQ, p) => (dist && nKeep(dist.uSkyDistN) > 0 ? Math.min(1, skyKeepJS(dist, skyToLowJS(steerQ, p))) : 1);
export function skyGapSDJS(dist, pl, mask = SKY_DIST.ALL) {
  if (!dist) return 1e9;
  let sd = 1e9;
  for (let k = 0, n = nKeep(dist.uSkyDistN); k < n; k++) if (sel(mask, k)) sd = Math.min(sd, skyGapJS(dist, k, pl)[0]);
  return sd;
}
// q turned by the swirls (returns a new array); out.stretch, out.near, out.cap as the GLSL's gSkyStretch, gSkyNear, gSkyCap
export function skySwirlJS(dist, q, s, mask = SKY_DIST.ALL, out = {}) {
  out.stretch = 1; out.near = 1e9; out.cap = 1e9;
  if (!dist) return q;
  const D = dist.uSkyDist, N = dist.uSkyDistN, V = SKY_DIST.VEC4, k0 = nKeep(N), k1 = k0 + Math.trunc(N[3] + 0.5);
  let x = q[0], y = q[1], z = q[2];
  for (let k = k0; k < k1; k++) {
    if (!sel(mask, k)) continue;
    const a = vec4At(D, k * V), along = a[0] * x + a[1] * y + a[2] * z;
    if (along <= 0) continue;
    const dA = Math.hypot(x - a[0] * along, y - a[1] * along, z - a[2] * along) / s;
    if (dA >= a[3]) { out.near = Math.min(out.near, dA - a[3]); continue; }
    const th = D[4 * (k * V + 1)], ang = th * (1 - sstep(0, a[3], dA)), co = Math.cos(ang), si = Math.sin(ang);
    const cx = a[1] * z - a[2] * y, cy = a[2] * x - a[0] * z, cz = a[0] * y - a[1] * x;
    x = x * co + cx * si + a[0] * along * (1 - co); y = y * co + cy * si + a[1] * along * (1 - co); z = z * co + cz * si + a[2] * along * (1 - co);
    const xr = dA / a[3], lo = Math.max(xr - SKY_DIST.SWIRL_WIN, 0), hi = Math.min(xr + SKY_DIST.SWIRL_WIN, 1);
    out.stretch += Math.abs(th) * (lo <= 2 / 3 && hi >= 2 / 3 ? 8 / 9 : Math.max(6 * lo * lo * (1 - lo), 6 * hi * hi * (1 - hi)));
    out.cap = Math.min(out.cap, SKY_DIST.SWIRL_WIN * a[3]);
  }
  return [x, y, z];
}
export function skyTubeSpanJS(o, d, u, r) {
  const ou = dot3(o, u), du = dot3(d, u), op = [o[0] - u[0] * ou, o[1] - u[1] * ou, o[2] - u[2] * ou], dp = [d[0] - u[0] * du, d[1] - u[1] * du, d[2] - u[2] * du];
  const A = dot3(dp, dp);
  if (A < 1e-9) return dot3(op, op) <= r * r ? [-1e30, 1e30] : [1e30, -1e30];
  const tc = -dot3(op, dp) / A, pc = [op[0] + dp[0] * tc, op[1] + dp[1] * tc, op[2] + dp[2] * tc];
  let h = r * r - dot3(pc, pc);
  if (h <= 0) return [1e30, -1e30];
  h = Math.sqrt(h / A);
  return [tc - h, tc + h];
}
const slabJS = (o, d, ax, h) => {
  const oo = dot3(o, ax), dd = dot3(d, ax);
  if (Math.abs(dd) < 1e-7) return Math.abs(oo) <= h ? [-1e30, 1e30] : [1e30, -1e30];
  const ta = (-h - oo) / dd, tb = (h - oo) / dd;
  return [Math.min(ta, tb), Math.max(ta, tb)];
};
export function skyBoxSpanJS(dist, k, o, d, m, hw = -1) {
  const D = dist.uSkyDist, V = SKY_DIST.VEC4, a = vec4At(D, k * V), b = vec4At(D, k * V + 1), c = vec4At(D, k * V + 2);
  const oc = [o[0] - a[0], o[1] - a[1], o[2] - a[2]], bl = Math.hypot(b[0], b[1], b[2]), n = [b[0] / bl, b[1] / bl, b[2] / bl];
  if (hw < 0) hw = b[3];
  const s1 = slabJS(oc, d, n, hw + m), s2 = slabJS(oc, d, c, a[3] + m), s3 = slabJS(oc, d, cross3(n, c), c[3] + m);
  return [Math.max(s1[0], s2[0], s3[0]), Math.min(s1[1], s2[1], s3[1])];
}
function skyCutHWOnJS(dist, k, o, d, a, b) {
  const s = skyBoxSpanJS(dist, k, o, d, 0), t = 0.5 * (Math.max(s[0], a) + Math.min(s[1], b));
  const D = dist.uSkyDist, V = SKY_DIST.VEC4, e0 = vec4At(D, k * V), e1 = vec4At(D, k * V + 1), e2 = vec4At(D, k * V + 2);
  const p = [o[0] + d[0] * t - e0[0], o[1] + d[1] * t - e0[1], o[2] + d[2] * t - e0[2]], bl = Math.hypot(e1[0], e1[1], e1[2]);
  return skyCutHWJS(e1, dot3(p, e2), dot3(p, cross3([e1[0] / bl, e1[1] / bl, e1[2] / bl], e2)));
}
export function skySelectJS(dist, o, d, t0, t1, m) {
  const D = dist.uSkyDist, N = dist.uSkyDistN, V = SKY_DIST.VEC4, nh = N[0], nc = nh + N[1], n = nKeep(N) + Math.trunc(N[3] + 0.5);
  let mask = 0;
  for (let k = 0; k < n; k++) {
    const a = vec4At(D, k * V);
    const s = k >= nh && k < nc ? skyBoxSpanJS(dist, k, o, d, m) : skyTubeSpanJS(o, d, a, a[3] + m + (k < nh ? 0.5 * D[4 * (k * V + 1) + 1] : 0));
    if (Math.max(s[0], t0) < Math.min(s[1], t1)) mask += 2 ** k;
  }
  return mask;
}
export function skyGapShareJS(dist, o, d, a, b, mask = SKY_DIST.ALL) {
  const D = dist.uSkyDist, N = dist.uSkyDistN, V = SKY_DIST.VEC4, nh = N[0], n = Math.trunc(N[0] + N[1] + 0.5), L = Math.max(b - a, 1e-3);
  let share = 0;
  for (let k = 0; k < n; k++) {
    if (!sel(mask, k)) continue;
    let s, inner = 0;
    if (k < nh) {
      const e0 = vec4At(D, k * V), e1 = vec4At(D, k * V + 1);
      s = skyTubeSpanJS(o, d, e0, e0[3]);
      if (e1[0] > 0) { const si = skyTubeSpanJS(o, d, e0, e1[0]); inner = Math.max(0, Math.min(si[1], b) - Math.max(si[0], a)); }
    } else s = skyBoxSpanJS(dist, k, o, d, 0, skyCutHWOnJS(dist, k, o, d, a, b));
    share = Math.max(share, (Math.max(0, Math.min(s[1], b) - Math.max(s[0], a)) - inner) / L);
  }
  return clamp(share, 0, 1);
}

export const SKY_UNIFORMS = makeSkyUniforms();

// ---- the numbers the low cloud's shapes are cut by -------------------------------------------

// (its GLSL and its JS twins are made from these; change them here. The first group is the rule
// as the game has drawn it; the second the forms the field's cover is cut into, which the volume,
// the far shell and the shade atlas all take from here.)
// a heap's depth: m at no cover, and how much more at full cover (SKY_V0.HEAP_DEPTH, HEAP_DEPTH_FULL below are these)
const SKY_V0_HEAP = [600, 2400];
export const CLOUD_RULE = Object.freeze({
  FIELD_OFFSET: 0.31, CLUSTER_K: 0.2, CLUSTER_OFFSET: 0.83,     // where the fair-weather field and its clusters are read
  FAIR_MAX: 0.5, FAIR_M0: 0.55, FAIR_M1: 0.45, FAIR_M_EDGE: 0.5, // never a whole cover; more where the day's map has some
  FIELD0: 0.12, FIELD1: 0.34, CLUSTER0: 0.40, CLUSTER1: 0.56, FAIR_GAIN: 1.3 / 0.55,
  EDGE0: 0.08, EDGE1: 0.34,                                     // the map's cover: smoothstep(lo - EDGE0, lo + EDGE1, m)
  LOBE_K: 5.3, LOBE_OFFSET: 0.37, LOBE_AMP: 0.26,               // the smaller lobes that push a heap's outline in and out
  CUT: 0.85, FLOOR: 0.15, FLOOR_MIN: 0.2, GAIN: 2.2,            // the heap from the noise: clamp((n - (1 - c) CUT) / max(c CUT + FLOOR, FLOOR_MIN) GAIN)
  // HEAPS STAY HEAPS: the field's heap cover c is how much heap cloud the air holds (1: as much as
  // fair weather can), and the masses are cut from the noise at k = (CARVE0 + CARVE1 c), eased in
  // from nothing over the first CARVE_IN of cover. At c = 1 half the sky is cloud seen from
  // straight above, at 0.6 a quarter, at 0.3 an eighth: separate heaps with gaps as wide as
  // themselves, never a lid (a lid is a SHEET, the field's other cover). Cut at k = c, a
  // cover of 0.6 was three quarters of the sky from above and 0.8 all of it: the union of every
  // level of a noise as deep as the layer (node scripts/sky-above.mjs prints the share).
  CARVE0: 0.35, CARVE1: 0.29, CARVE_IN: 0.12,
  // THE GREAT MASSES: the field's cloud is cut from two readings of the noise, its own (lumps a
  // kilometre across, repeating every `scale`: 4.2 km on Haven) and one MASS_K times as coarse
  // (masses three kilometres across, repeating every 13.5 km and never in step with the first),
  // MASS_W of the coarse one, stretched back to one reading's spread. Cut from the fine reading
  // alone, a field of heaps was crumbs a kilometre wide standing in rows 4.2 km apart: the
  // noise's own lattice, "rows of dashes" from the air. The coarse one does not rise: the masses
  // stand while their lumps boil up through them.
  MASS_K: 0.31, MASS_W: 0.55, MASS_OFFSET: [0.37, 0.11, 0.73],
  TOP_LOW: 0.6,          // the share of the coarse reading in what a dome's HEIGHT is taken from (no spikes)
  // the heap's dome (as the volume has drawn it): its top from the noise, and the rounded foot
  DOME_LO: 0.36, DOME_EDGE: 0.32, DOME_COVER: 0.4, FOOT: 0.1, CROWN: 0.14,
  // the lobes eat at the edges of the masses, not their hearts
  EAT: 0.4,
  // a sheet (stratus, stratocumulus, a rain deck): a flat base, a lumpy rolled top, even
  // through its depth; `SHEET_SQUASH` is how much the noise is squashed upright for it (its
  // lumps lie flat), `SHEET_BODY0/1` where a cover becomes a solid deck
  SHEET_TOP: 0.82, SHEET_LUMP: 0.3, SHEET_BASE: 0.04, SHEET_CROWN: 0.12, SHEET_SQUASH: 0.667,
  SHEET_BODY0: 0.02, SHEET_BODY1: 0.3,
});
const C = CLOUD_RULE;

// The forms: cover and noise in, how solid out. No texture read and nothing of the traveller:
// the volume reads the noise along its ray, the far shell and the shade atlas once at the
// height where the masses are widest, and all of them cut it by these.
export const SKY_FORM_GLSL = glslOnce('SKY_FORM', /* glsl */`
// the cover the masses are cut at, from the field's heap cover c (CLOUD_RULE: heaps stay heaps)
float skyCarve(float c) { return (${glf(C.CARVE0)} + ${glf(C.CARVE1)} * c) * smoothstep(0.0, ${glf(C.CARVE_IN)}, c); }
// (the forms take the cut k and the cover c apart: the field's cloud is cut at skyCarve(c), the
// rule of a world without a field at its cover itself, as it always was)
// the top of a heap cut at k from the noise n where the cover is c, as a share of the layer's depth
float skyHeapTopK(float n, float k, float c) {
  float over = n - (1.0 - k) * ${glf(C.CUT)};
  return mix(${glf(C.DOME_LO)}, 1.0, smoothstep(0.0, ${glf(C.DOME_EDGE)}, over)) * (1.0 - ${glf(C.DOME_COVER)} + ${glf(C.DOME_COVER)} * c);
}
// how solid a heap's body is where the noise reads n, cut at k (no profile: the height at which
// the masses are widest, as the far shell and the shade atlas read them)
float skyHeapBodyK(float n, float k) {
  return clamp((n - (1.0 - k) * ${glf(C.CUT)}) / max(k * ${glf(C.CUT)} + ${glf(C.FLOOR)}, ${glf(C.FLOOR_MIN)}) * ${glf(C.GAIN)}, 0.0, 1.0);
}
// A heap at the height y in its layer (0 base .. 1 top): rounded below, a dome over its middle
// (with one height for all, a sky full of them was a flat-topped deck).
float skyHeapAtK(float n, float k, float c, float y) {
  float top = skyHeapTopK(n, k, c);
  float profile = smoothstep(0.0, ${glf(C.FOOT)}, y) * (1.0 - smoothstep(top - ${glf(C.CROWN)}, top, y));
  return skyHeapBodyK(n * profile, k);
}
// ... and with the dome's height taken from a reading of its own, nTop (the field's heaps: the
// great masses' coarse reading counts for more in it than the lumps do. From the lumps' reading,
// wherever that was locally high a dome stood a kilometre or two tall on a foot a few hundred
// metres wide: a white spike on a heap.)
float skyHeapAtT(float n, float nTop, float k, float c, float y) {
  float top = skyHeapTopK(nTop, k, c);
  float profile = smoothstep(0.0, ${glf(C.FOOT)}, y) * (1.0 - smoothstep(top - ${glf(C.CROWN)}, top, y));
  return skyHeapBodyK(n * profile, k);
}
// the field's heaps: cut at skyCarve(c)
float skyHeapTop(float n, float c) { return skyHeapTopK(n, skyCarve(c), c); }
float skyHeapBody(float n, float c) { return skyHeapBodyK(n, skyCarve(c)); }
float skyHeapAt(float n, float c, float y) { return skyHeapAtK(n, skyCarve(c), c, y); }
// the smaller lobes (e: the noise's second channel) eating at a mass's edge, not its heart
float skyEdgeEat(float d, float e) {
  if (d <= 0.0) return d;
  return clamp((d - e * ${glf(C.EAT)} * (1.0 - d)) / (1.0 - ${glf(C.EAT)} * (1.0 - d) * e + 1e-3), 0.0, 1.0);
}
// A sheet of cover "sheet" whose own top is "share" of the layer's depth, at the height y:
// a flat base, a lumpy rolled top, the same through its depth.
float skySheetAt(float n, float sheet, float y, float share) {
  // (nothing where there is no sheet: a smoothstep whose two edges meet is not defined, and a
  // share of nothing met them)
  float body = smoothstep(${glf(C.SHEET_BODY0)}, ${glf(C.SHEET_BODY1)}, sheet);
  if (body <= 0.0 || share <= 0.001) return 0.0;
  float top = share * (${glf(C.SHEET_TOP)} + ${glf(C.SHEET_LUMP)} * n);
  return smoothstep(0.0, max(${glf(C.SHEET_BASE)} * share, 1e-3), y) * (1.0 - smoothstep(top - max(${glf(C.SHEET_CROWN)} * share, 1e-3), top, y)) * body;
}
// Where the noise is read for a place that is part heap and part sheet: the sheet squashes the
// pattern upright, so its lumps lie flat (one read serves both). r0: the world's radius in the
// pattern's units. THE SQUASH IS OF THE HEIGHT OVER THE SEA, not of the distance from the
// world's middle: that is some sixty periods of the noise, so where the sheet's share changed by
// a hundredth from one place to the next the reading jumped four tenths of a period, and beside
// every deck the heaps were sheared into needles 60 m wide and a kilometre tall (the spires).
vec3 skyFormQ(vec3 q, vec3 up, float sheetShare, float r0) {
  return q - up * ((dot(q, up) - r0) * ${glf(C.SHEET_SQUASH)} * sheetShare);
}`) + glslOnce('SKY_LOW_AT', /* glsl */`
// The whole of the low layer at one place, from ONE read of the noise (two while the rise crosses
// its wrap): the heaps and the sheet, with the smaller lobes eating at their edges. q is the place
// in the low pattern (noise units, skyFormQ of it where a sheet is there), r its distance from
// the world's centre (m), a the rise's phase, cover and sheet the field's two covers there, share
// the part of the layer's depth the sheet fills, y the height in the layer (0 base .. 1 top).
// The volume marches it, the far shell reads it where the masses are widest, and the shade atlas
// follows it toward the Sun: one rule.
// (yh: the height in the HEAP's own depth, skyHeapYK: a heap is as deep as its cover makes it,
// however deep a sheet makes the layer. Read by the layer's height, a faint sheet 4.6 km thick
// drew the heaps under it out to 4.6 km: needles on every top, a castle's pinnacles.)
float skyLowAtLH(highp sampler3D noise, vec3 q, float r, float a, float cover, float sheet, float share, float y, float yh, bool fine, float low) {
  vec2 n = skyMassOf(skyLowNoise2(noise, q, r, a), low);
  float d = max(skyHeapAtT(n.x, mix(n.x, low, ${glf(C.TOP_LOW)}), skyCarve(cover), cover, yh), skySheetAt(n.x, sheet, y, share));
  return fine ? skyEdgeEat(d, n.y) : d;
}
float skyLowAtL(highp sampler3D noise, vec3 q, float r, float a, float cover, float sheet, float share, float y, bool fine, float low) {
  return skyLowAtLH(noise, q, r, a, cover, sheet, share, y, y, fine, low);
}
// by how much a height in the layer (0 base .. 1 top) is to be multiplied to be the height in the heap: depth the layer's (m), cover the heaps'
float skyHeapYK(float depth, float cover) { return depth / min(depth, ${glf(SKY_V0_HEAP[0])} + ${glf(SKY_V0_HEAP[1])} * cover); }
float skyLowAt(highp sampler3D noise, vec3 q, float r, float a, float cover, float sheet, float share, float y, bool fine) {
  return skyLowAtL(noise, q, r, a, cover, sheet, share, y, fine, skyMassLow(noise, q));
}
// The heaps of a world WITHOUT a field (the day's map and fair-weather fields: Earth), as the
// volume has always marched them: the fine reading alone, cut at the cover itself.
float skyPlainAt(highp sampler3D noise, vec3 q, float r, float a, float cover, float y, bool fine) {
  vec2 n = skyLowNoise2(noise, q, r, a);
  float d = skyHeapAtK(n.x, cover, cover, y);
  return fine ? skyEdgeEat(d, n.y) : d;
}`);

// The JS twins of the forms (the parity test runs the GLSL above against these).
export const skyCarveJS = (c) => (C.CARVE0 + C.CARVE1 * c) * sstep(0, C.CARVE_IN, c);
export const skyHeapTopKJS = (n, k, c) => (C.DOME_LO + (1 - C.DOME_LO) * sstep(0, C.DOME_EDGE, n - (1 - k) * C.CUT)) * (1 - C.DOME_COVER + C.DOME_COVER * c);
export const skyHeapBodyKJS = (n, k) => clamp((n - (1 - k) * C.CUT) / Math.max(k * C.CUT + C.FLOOR, C.FLOOR_MIN) * C.GAIN, 0, 1);
export function skyHeapAtKJS(n, k, c, y) {
  const top = skyHeapTopKJS(n, k, c), profile = sstep(0, C.FOOT, y) * (1 - sstep(top - C.CROWN, top, y));
  return skyHeapBodyKJS(n * profile, k);
}
export function skyHeapAtTJS(n, nTop, k, c, y) {
  const top = skyHeapTopKJS(nTop, k, c), profile = sstep(0, C.FOOT, y) * (1 - sstep(top - C.CROWN, top, y));
  return skyHeapBodyKJS(n * profile, k);
}
export const skyHeapTopJS = (n, c) => skyHeapTopKJS(n, skyCarveJS(c), c);
export const skyHeapBodyJS = (n, c) => skyHeapBodyKJS(n, skyCarveJS(c));
export const skyHeapAtJS = (n, c, y) => skyHeapAtKJS(n, skyCarveJS(c), c, y);
// (a world without a field: the fine reading alone, cut at the cover itself)
export function skyPlainAtJS(noise, q, r, a, cover, y, fine) {
  const n = skyLowNoise2JS(noise, q, r, a), d = skyHeapAtKJS(n[0], cover, cover, y);
  return fine ? skyEdgeEatJS(d, n[1]) : d;
}
export const skyEdgeEatJS = (d, e) => (d <= 0 ? d : clamp((d - e * C.EAT * (1 - d)) / (1 - C.EAT * (1 - d) * e + 1e-3), 0, 1));
export function skySheetAtJS(n, sheet, y, share) {
  const body = sstep(C.SHEET_BODY0, C.SHEET_BODY1, sheet);
  if (body <= 0 || share <= 0.001) return 0;
  const top = share * (C.SHEET_TOP + C.SHEET_LUMP * n);
  return sstep(0, Math.max(C.SHEET_BASE * share, 1e-3), y) * (1 - sstep(top - Math.max(C.SHEET_CROWN * share, 1e-3), top, y)) * body;
}
export function skyLowAtJS(noise, q, r, a, cover, sheet, share, y, fine) {
  const low = skyMassLowJS(noise, q), n = skyMassOfJS(skyLowNoise2JS(noise, q, r, a), low);
  const d = Math.max(skyHeapAtTJS(n[0], n[0] + (low - n[0]) * C.TOP_LOW, skyCarveJS(cover), cover, y), skySheetAtJS(n[0], sheet, y, share));
  return fine ? skyEdgeEatJS(d, n[1]) : d;
}
export function skyFormQJS(q, up, share, r0) {
  if (!Number.isFinite(r0)) throw new Error('skyFormQJS: the world radius in the pattern\'s units is needed');
  const k = (q[0] * up[0] + q[1] * up[1] + q[2] * up[2] - r0) * C.SHEET_SQUASH * share;
  return [q[0] - up[0] * k, q[1] - up[1] * k, q[2] - up[2] * k];
}

// ---- the rise ------------------------------------------------------------------------------

// Its numbers (the GLSL below is made from them): the noise's mean, about which a blend of two
// phases is stretched back to the spread of one (a blend of two reads is flatter than either,
// and the heaps cut from it would thin while the phases blend).
export const RISE_RULE = Object.freeze({ PERIOD: RISE.PERIOD, FADE: RISE.FADE, NOISE_MEAN: 0.339, NOISE_MEAN_G: 0.49 });
// What a frame hands the shaders: [phase (m), its weight, the rise's speed (m/s), 0] at the
// clock t (the clouds' noise clock) from the world's steering (steer.js); no steering: none.
export function skyRiseOf(steer, t, out = new Float32Array(4)) {
  if (!steer) { out[0] = 0; out[1] = 1; out[2] = 0; out[3] = 0; return out; }
  const ph = steer.risePhases(t);
  out[0] = ph.a; out[1] = ph.wa; out[2] = steer.cfg.rise; out[3] = 0;
  return out;
}
// Every read of the clouds' noise and of the field's maps along a ray goes through these two,
// so that a shader can be compiled to COUNT them: with SKY_COUNT_READS defined, each adds one to
// gSkyReads, and the march hands that number back (its reads a step, on real rays:
// scripts/cloud-cost.mjs). Without it they are the texture read itself.
// Every read of the clouds' noise and of the field's maps along a ray goes through these two, and
// each adds one to gSkyReads: a shader that hands that number back says how many reads a step it
// made, on real rays (the march under ?cloudreads=1; scripts/cloud-cost.mjs). A shader that never
// reads it is unchanged: the sum is dead code.
export const SKY_TEX_GLSL = glslOnce('SKY_TEX', /* glsl */`
// every read of the clouds' noise and of the field's maps along a ray, counted into gSkyReads
// (a shader that never reads that number is left exactly as it was: the sum is dead code).
float gSkyReads = 0.0;
vec4 skyTex3(highp sampler3D s, vec3 q) { gSkyReads += 1.0; return texture(s, q); }
vec4 skyTex2(sampler2D s, vec2 uv) { gSkyReads += 1.0; return textureLod(s, uv, 0.0); }`);
export const SKY_RISE_GLSL = SKY_TEX_GLSL + glslOnce('SKY_RISE', /* glsl */`
const float SKY_RISE_W = ${glf(RISE_RULE.PERIOD)};
const float SKY_RISE_FADE = ${glf(RISE_RULE.FADE)};
const float SKY_NOISE_MEAN = ${glf(RISE_RULE.NOISE_MEAN)};
// the weight of the rise's first phase a (m into its period): 1 but near its wrap (steer.js riseWeight)
float skyRiseWeight(float a) { float f = a / SKY_RISE_W; return smoothstep(0.0, SKY_RISE_FADE, f) * smoothstep(0.0, SKY_RISE_FADE, 1.0 - f); }
// The low pattern's masses (the noise's red) at the pattern point q (noise units) whose radius is
// r (m), risen by the phase a (m): read where q stood a metres lower; near a's wrap blended with
// the second phase, half a period on, and the blend stretched back to one read's spread.
// Both channels of one read: x the masses, y the smaller lobes that eat at their edges (one
// read, two in a fade; the lobes rise with the masses, so a heap's edge keeps its shape as
// it grows). The two are stretched back about their own means.
const vec2 SKY_NOISE_MEAN2 = vec2(SKY_NOISE_MEAN, ${glf(RISE_RULE.NOISE_MEAN_G)});
vec2 skyLowNoise2(highp sampler3D noise, vec3 q, float r, float a) {
  float wa = skyRiseWeight(a);
  vec2 n = vec2(0.0);
  if (wa > 0.0) n = wa * skyTex3(noise, q * (1.0 - a / r)).rg;
  if (wa < 1.0) {
    float b = mod(a + 0.5 * SKY_RISE_W, SKY_RISE_W);
    n += (1.0 - wa) * skyTex3(noise, q * (1.0 - b / r)).rg;
    n = SKY_NOISE_MEAN2 + (n - SKY_NOISE_MEAN2) * inversesqrt(wa * wa + (1.0 - wa) * (1.0 - wa));
  }
  return n;
}
float skyLowNoise(highp sampler3D noise, vec3 q, float r, float a) { return skyLowNoise2(noise, q, r, a).x; }
// The great masses (CLOUD_RULE.MASS_*): the coarse reading at the pattern point q, and the two
// readings put together (n: skyLowNoise2's; its second channel, the lobes, is left as it is).
// What the FIELD's cloud is cut from; the rule of a world without a field reads the fine one alone.
float skyMassLow(highp sampler3D noise, vec3 q) { return skyTex3(noise, q * ${glf(C.MASS_K)} + vec3(${C.MASS_OFFSET.map(glf).join(', ')})).r; }
vec2 skyMassOf(vec2 n, float low) { return vec2(SKY_NOISE_MEAN + (mix(n.x, low, ${glf(C.MASS_W)}) - SKY_NOISE_MEAN) * ${glf(1 / Math.hypot(C.MASS_W, 1 - C.MASS_W))}, n.y); }
vec2 skyMass2(highp sampler3D noise, vec3 q, float r, float a) { return skyMassOf(skyLowNoise2(noise, q, r, a), skyMassLow(noise, q)); }
float skyMass(highp sampler3D noise, vec3 q, float r, float a) { return skyMass2(noise, q, r, a).x; }`) + SKY_FORM_GLSL;
// its JS twin (noise: anything with sample([x, y, z]) -> [r, g, b, a], filtered as the GPU does)
export function skyLowNoise2JS(noise, q, r, a) {
  const wa = riseWeight(a), mean = [RISE_RULE.NOISE_MEAN, RISE_RULE.NOISE_MEAN_G];
  const n = [0, 0];
  if (wa > 0) { const k = 1 - a / r, v = noise.sample([q[0] * k, q[1] * k, q[2] * k]); n[0] = wa * v[0]; n[1] = wa * v[1]; }
  if (wa < 1) {
    const W = RISE_RULE.PERIOD, b = ((a + 0.5 * W) % W + W) % W, k = 1 - b / r, v = noise.sample([q[0] * k, q[1] * k, q[2] * k]);
    const g = 1 / Math.sqrt(wa * wa + (1 - wa) * (1 - wa));
    for (let i = 0; i < 2; i++) n[i] = mean[i] + (n[i] + (1 - wa) * v[i] - mean[i]) * g;
  }
  return n;
}
export const skyLowNoiseJS = (noise, q, r, a) => skyLowNoise2JS(noise, q, r, a)[0];
export const skyMassLowJS = (noise, q) => noise.sample([q[0] * C.MASS_K + C.MASS_OFFSET[0], q[1] * C.MASS_K + C.MASS_OFFSET[1], q[2] * C.MASS_K + C.MASS_OFFSET[2]])[0];
export const skyMassOfJS = (n, low) => [RISE_RULE.NOISE_MEAN + (n[0] + (low - n[0]) * C.MASS_W - RISE_RULE.NOISE_MEAN) / Math.hypot(C.MASS_W, 1 - C.MASS_W), n[1]];
export const skyMass2JS = (noise, q, r, a) => skyMassOfJS(skyLowNoise2JS(noise, q, r, a), skyMassLowJS(noise, q));
export const skyMassJS = (noise, q, r, a) => skyMass2JS(noise, q, r, a)[0];

// ---- 1. the rule as drawn today -------------------------------------------------------------

// (its numbers: CLOUD_RULE, at the top of this file)

// Fair-weather cloud, where the day's map shows none (its pixels are 10 km: it never saw them):
// fields of small heaps with clear stretches between, and the fields themselves in clusters
// some tens of kilometres across with clear country between them. (Without the clusters, seen
// from high up one even field lay over the whole land: the same few heaps in rows to the
// horizon, since the noise they are cut from repeats every few kilometres.) Fixed to the
// ground, as before: the field model (package A) takes its place.
//   noise: the cloud volume's noise; up: the direction from the world's centre; k: the
//   world's radius in units of the field; fair: its cover; m: the day's map there.
//   Never a whole cover: fair weather has sky between its heaps.
export const FAIR_GLSL = glslOnce('SKY_FAIR', /* glsl */`
float fairCover(highp sampler3D noise, vec3 up, float k, float fair, float m) {
  float field = texture(noise, up * k + ${glf(C.FIELD_OFFSET)}).r, cluster = texture(noise, up * (k * ${glf(C.CLUSTER_K)}) + ${glf(C.CLUSTER_OFFSET)}).g;
  return min(${glf(C.FAIR_MAX)}, fair * (${glf(C.FAIR_M0)} + ${glf(C.FAIR_M1)} * smoothstep(0.0, ${glf(C.FAIR_M_EDGE)}, m)) * smoothstep(${glf(C.FIELD0)}, ${glf(C.FIELD1)}, field) * smoothstep(${glf(C.CLUSTER0)}, ${glf(C.CLUSTER1)}, cluster) * ${glf(C.FAIR_GAIN)});
}`);

// A heap of the cloud layer over a place, as the far shell draws it and as the ground, the
// trees and the far rocks are shaded by it: one rule.
//   noise: the cloud volume's noise; up: the direction from the world's centre; m: the day's
//   map there; lo: 1 - the layer's cover; fair: the fair-weather cover; vol: x 1 / the noise's
//   scale, y the fair-weather field's scale, z the radius at which the volume's masses are
//   widest, w the rise's phase (m, SKY_UNIFORMS.uCloudRise.x); steer: SKY_UNIFORMS.uCloudSteer;
//   fine: how much of the smaller lobes (0..1).
//   Returns x the heap (0..1), y the cover there (0..1).
export const HEAP_GLSL = SKY_STEER_GLSL + FAIR_GLSL + SKY_RISE_GLSL + glslOnce('SKY_HEAP', /* glsl */`
vec2 cloudHeap(highp sampler3D noise, vec3 up, float m, float lo, float fair, vec4 vol, vec4 steer, float fine) {
  float c = smoothstep(lo - ${glf(C.EDGE0)}, lo + ${glf(C.EDGE1)}, m);
  if (fair > 0.0) c = max(c, fairCover(noise, up, vol.y, fair, m));
  vec3 qv = skyToLow(steer, up) * (vol.z * vol.x);
  float n = skyLowNoise(noise, qv, vol.z, vol.w);
  if (fine > 0.0) n += (skyTex3(noise, qv * ${glf(C.LOBE_K)} + ${glf(C.LOBE_OFFSET)}).g - 0.5) * ${glf(C.LOBE_AMP)} * fine;
  return vec2(skyHeapBody(n, c), c);
}`);

// The JS twins (noise: anything with sample([x, y, z]) -> [r, g, b, a], filtered as the GPU does)
export function fairCoverJS(noise, up, k, fair, m) {
  const o = C.FIELD_OFFSET, field = noise.sample([up[0] * k + o, up[1] * k + o, up[2] * k + o])[0];
  const kc = k * C.CLUSTER_K, oc = C.CLUSTER_OFFSET, cluster = noise.sample([up[0] * kc + oc, up[1] * kc + oc, up[2] * kc + oc])[1];
  return Math.min(C.FAIR_MAX, fair * (C.FAIR_M0 + C.FAIR_M1 * sstep(0, C.FAIR_M_EDGE, m)) * sstep(C.FIELD0, C.FIELD1, field) * sstep(C.CLUSTER0, C.CLUSTER1, cluster) * C.FAIR_GAIN);
}
export function cloudHeapJS(noise, up, m, lo, fair, vol, steer, fine) {
  let c = sstep(lo - C.EDGE0, lo + C.EDGE1, m);
  if (fair > 0) c = Math.max(c, fairCoverJS(noise, up, vol[1], fair, m));
  const q = skyToLowJS(steer, up), s = vol[2] * vol[0];
  q[0] *= s; q[1] *= s; q[2] *= s;
  let n = skyLowNoiseJS(noise, q, vol[2], vol[3] ?? 0);
  if (fine > 0) { const k = C.LOBE_K, o = C.LOBE_OFFSET; n += (noise.sample([q[0] * k + o, q[1] * k + o, q[2] * k + o])[1] - 0.5) * C.LOBE_AMP * fine; }
  return [skyHeapBodyJS(n, c), c];
}

// ---- 2. the field's rule, version 0 -----------------------------------------------------------

// Its numbers (the GLSL below is made from them; change them here).
export const SKY_V0 = Object.freeze({
  HEAP_DEPTH: SKY_V0_HEAP[0],        // m: a heap's depth at no cover ...
  HEAP_DEPTH_FULL: SKY_V0_HEAP[1],  // ... and how much more at full cover
  WIDEST: 0.35,           // the share of the low cloud's depth where the heaps are widest (the far shell stands there)
  SHADOW: 0.85,           // a full heap's shade before the world's strength (today's 0.85 smoothstep(0.06, 0.42, heap))
  CRISP0: 0.06, CRISP1: 0.42,
  MID_K: 1.2, HIGH_K: 0.35,   // the Sun through the mid and high layers: exp(-MID_K mid - HIGH_K high)
  SKY_K: 0.6,             // the sky's light under a whole low cover keeps 1 - SKY_K of it
  TOP_M: 16000,           // m above the sea that the atlas's fourth channel holds at 1 (a byte is 63 m)
  TOP_SOFT: 60,           // m: a lit thing this near the low cloud's top is half in its shade
  MU_MIN: 0.08,           // the Sun's height (sine) below which a ray is taken as this low
});

export const SKY_FIELD_UNIFORMS_GLSL = glslOnce('SKY_U_FIELD', /* glsl */`
uniform sampler2D tWxA, tWxB, tWxC;   // the field's 'now' maps (src/weather/sky/format.js; src/sky/skyField.js)
uniform vec4 uSkyLow;                 // x 1 / the noise's scale (1/m), y the world's radius (m), z the shadow's strength, w 1: a field is there`)
  + SKY_STEER_UNIFORM_GLSL + SKY_NOISE_UNIFORM_GLSL + SKY_RISE_UNIFORM_GLSL + SKY_DISTURB_UNIFORM_GLSL;

const V = SKY_V0;
// the heights of the mid and high layers (m above the sea: sky/upperClouds.js UPPER_LOOK MID_H, HIGH_H;
// the atlas's channel of the Sun they leave takes a gap where the Sun's ray crosses them)
export const SKY_MID_H = 5000, SKY_HIGH_H = 9000;
// (the JS twins take the marks from the uniforms' values they are handed, where there are any)
const distOf = (u) => (u && u.uSkyDist && u.uSkyDistN ? { uSkyDist: u.uSkyDist, uSkyDistN: u.uSkyDistN } : null);
export { distOf as skyDistOf };
// (its uniforms, FIELD_GLSL's decoders, the steering and the rise, then:)
export const SKY_FIELD_GLSL = SKY_FIELD_UNIFORMS_GLSL + FIELD_GLSL + SKY_STEER_GLSL + SKY_RISE_GLSL + SKY_DISTURB_GLSL + glslOnce('SKY_FIELD_RULE', /* glsl */`
// The low cloud over a place (dir: a unit direction, planet axes), from field A:
// x heap cover, y sheet cover, z its base, w its top (m above the sea).
// (from a read of A already in hand; skyLow(dir) reads it. The sheet's own depth and the share
// of the layer it fills come from the same read: skyLowSheetDepth, skyLowShare.)
float skyLowSheetDepth(vec4 a) { return wxThick(a) * smoothstep(0.0, 0.1, wxSheet(a)); }
vec4 skyLowOf(vec4 a) {
  float heap = wxHeap(a), base = wxBase(a);
  float depth = max(skyLowSheetDepth(a), (${glf(V.HEAP_DEPTH)} + ${glf(V.HEAP_DEPTH_FULL)} * heap) * smoothstep(0.0, 0.1, heap));
  return vec4(heap, wxSheet(a), base, base + depth);
}
float skyLowShare(vec4 a, vec4 L) { return clamp(skyLowSheetDepth(a) / max(L.w - L.z, 1.0), 0.0, 1.0); }
vec4 skyLow(vec3 dir) { return skyLowOf(wxRead(tWxA, dir)); }
// How much low cloud there is at p (planet axes, m; 0..1): the heaps carved from the noise in the
// low layer's own pattern, rounded below and domed above; a sheet even through its depth.
float skyLowDensity(vec3 p) {
  float r = length(p);
  vec3 up = p / r;
  vec4 a = wxRead(tWxA, up);
  vec4 L = skyLowOf(a);
  float depth = max(L.w - L.z, 1.0), y = (r - uSkyLow.y - L.z) / depth;
  if (y <= 0.0 || y >= 1.0) return 0.0;
  float share = skyLowShare(a, L);
  vec3 pl = skyToLow(uCloudSteer, p), qr = pl * uSkyLow.x;
  // (the powers' marks: a gap's keep, and the pattern turned by a swirl)
  float keep = 1.0;
  if (skyDistOn()) { keep = skyKeepL(pl); qr = skySwirl(qr, uSkyLow.x); }
  return skyLowAt(tCloudNoise, skyFormQ(qr, normalize(qr), share, uSkyLow.y * uSkyLow.x), r, uCloudRise.x, L.x, L.y, share, y, true) * uSkyLow.w * keep;
}
// The cloud-shade atlas at a point p (planet axes, m) for the Sun's direction toSun (unit):
//   x the raw shade of the low cloud along the ray toward the Sun (0 none .. 1 full: readers
//     apply the crisp curve, skyShadeLight), the heaps where the ray crosses the height at which
//     they are widest, and the sheets;
//   y the Sun left after the mid and high layers along the ray (0..1);
//   z the sky's light left under the cover over p (0..1);
//   w the top of the low cloud along the ray, m above the sea / ${glf(V.TOP_M)} (0..1).
// (heaps: 0 leaves the heaps' own shadows out and keeps the sheets' - the atlas's saving 'clouds',
// sky/cloudShade.js - and with them the heaps' noise is not read)
vec4 skyShadeOf(vec3 p, vec3 toSun, float heaps) {
  float r = length(p);
  vec3 up = p / r;
  vec4 L0 = skyLow(up);
  float h = r - uSkyLow.y, widest = mix(L0.z, L0.w, ${glf(V.WIDEST)});
  // (along the Sun's ray to the height the heaps are widest at, UP OR DOWN it: the atlas stands
  // its texels 2 500 m up, and most low cloud is under that. Taken upward only, a texel above
  // the cloud read the cloud in its own column: every shadow of a deck with its base at 800 m lay
  // 3.6 km toward the Sun from its cloud with the Sun 25 degrees up, as if the deck stood at
  // 2 500 m.)
  float s = (widest - h) / max(dot(up, toSun), ${glf(V.MU_MIN)});
  vec3 uq = normalize(p + toSun * s);
  vec4 L = skyLow(uq);
  float raw = L.y;
  // THE POWERS' MARKS: the cloud that casts the shadow is where the Sun's ray crosses the height the
  // heaps are widest at: a gap there is a gap in the shadow (and a swirl turns the heaps it casts)
  bool marks = skyDistOn();
  vec3 ul = skyToLow(uCloudSteer, uq), qw = ul * ((uSkyLow.y + widest) * uSkyLow.x);
  if (marks) qw = skySwirl(qw, uSkyLow.x);
  if (heaps > 0.5) {
    float n = skyMass(tCloudNoise, qw, uSkyLow.y + widest, uCloudRise.x);
    raw = max(skyHeapBody(n, L.x), L.y);
  }
  vec4 b = wxRead(tWxB, uq);
  float mid = wxMid(b), high = wxHigh(b), over = max(L0.y, 0.6 * L0.x);
  if (marks) {
    raw *= skyKeepL(ul * (uSkyLow.y + widest));
    // (the mid and high layers where the Sun's ray crosses them; the sky over p by the column over it)
    float mu = max(dot(up, toSun), ${glf(V.MU_MIN)});
    mid *= skyKeepP(normalize(p + toSun * ((${glf(SKY_MID_H)} - h) / mu)) * (uSkyLow.y + ${glf(SKY_MID_H)}));
    high *= skyKeepP(normalize(p + toSun * ((${glf(SKY_HIGH_H)} - h) / mu)) * (uSkyLow.y + ${glf(SKY_HIGH_H)}));
    over *= skyKeepL(skyToLow(uCloudSteer, up) * (uSkyLow.y + mix(L0.z, L0.w, ${glf(V.WIDEST)})));
  }
  float upper = exp(-${glf(V.MID_K)} * mid - ${glf(V.HIGH_K)} * high);
  float sky = 1.0 - ${glf(V.SKY_K)} * over;
  return vec4(raw * uSkyLow.w, mix(1.0, upper, uSkyLow.w), mix(1.0, sky, uSkyLow.w), clamp(L.w / ${glf(V.TOP_M)}, 0.0, 1.0) * uSkyLow.w);
}
vec4 skyShade(vec3 p, vec3 toSun) { return skyShadeOf(p, toSun, 1.0); }
// The crisp edge of a cloud's shadow: what share of the Sun a raw shade x takes, before the
// world's strength (as today's ground: 0.85 smoothstep(0.06, 0.42, heap)).
float skyShadeCrisp(float x) { return ${glf(V.SHADOW)} * smoothstep(${glf(V.CRISP0)}, ${glf(V.CRISP1)}, x); }
// What a lit thing at height h (m above the sea) takes from a texel s of the atlas:
// x the share of the Sun's light, y of the sky's. Above the low cloud's top only the mid and
// high layers stand in the way.
vec2 skyShadeLight(vec4 s, float h) {
  float below = 1.0 - smoothstep(s.w * ${glf(V.TOP_M)} - ${glf(V.TOP_SOFT)}, s.w * ${glf(V.TOP_M)} + ${glf(V.TOP_SOFT)}, h);
  return vec2((1.0 - uSkyLow.z * skyShadeCrisp(s.x) * below) * s.y, s.z);
}`);

// The JS twins of part 2. maps: { A, B } samplers (sample([u, v]) -> [r, g, b, a], filtered as the
// GPU does), noise: as above, u: { uCloudSteer, uSkyLow, uCloudRise } (arrays; without uCloudRise,
// no rise). Decoders as format.js's.
const TWO_PI = 2 * Math.PI;
const readMap = (m, d) => m.sample([Math.atan2(d[1], d[0]) / TWO_PI, Math.acos(clamp(d[2], -1, 1)) / Math.PI]);
export const skyLowSheetDepthJS = (a) => a[3] * 255 * ENC.THICK_STEP * sstep(0, 0.1, a[1]);
export function skyLowOfJS(a) {
  const heap = a[0], base = a[2] * 255 * ENC.BASE_STEP;
  const depth = Math.max(skyLowSheetDepthJS(a), (V.HEAP_DEPTH + V.HEAP_DEPTH_FULL * heap) * sstep(0, 0.1, heap));
  return [heap, a[1], base, base + depth];
}
export const skyLowShareJS = (a, L) => clamp(skyLowSheetDepthJS(a) / Math.max(L[3] - L[2], 1), 0, 1);
export const skyLowJS = (maps, d) => skyLowOfJS(readMap(maps.A, d));
export function skyLowDensityJS(maps, noise, u, p) {
  const r = Math.hypot(p[0], p[1], p[2]), up = [p[0] / r, p[1] / r, p[2] / r], k = u.uSkyLow;
  const a = readMap(maps.A, up), L = skyLowOfJS(a);
  const depth = Math.max(L[3] - L[2], 1), y = (r - k[1] - L[2]) / depth;
  if (y <= 0 || y >= 1) return 0;
  const share = skyLowShareJS(a, L);
  const pl = skyToLowJS(u.uCloudSteer, p);
  let qs = [pl[0] * k[0], pl[1] * k[0], pl[2] * k[0]], keep = 1;
  const dist = distOf(u);
  if (skyDistOnJS(dist)) { keep = skyKeepJS(dist, pl); qs = skySwirlJS(dist, qs, k[0]); }
  const ql = Math.hypot(qs[0], qs[1], qs[2]) || 1;
  const q = skyFormQJS(qs, [qs[0] / ql, qs[1] / ql, qs[2] / ql], share, k[1] * k[0]);
  return skyLowAtJS(noise, q, r, u.uCloudRise?.[0] ?? 0, L[0], L[1], share, y, true) * k[3] * keep;
}
// (opts.upOnly: a test's fault put back - the ray followed upward only, scripts/sky-review-test.mjs;
// opts.heaps false: skyShadeOf's heaps 0)
export function skyShadeJS(maps, noise, u, p, toSun, opts = {}) {
  const upOnly = !!opts.upOnly, heaps = opts.heaps !== false;
  const k = u.uSkyLow, r = Math.hypot(p[0], p[1], p[2]), up = [p[0] / r, p[1] / r, p[2] / r], L0 = skyLowJS(maps, up);
  const h = r - k[1], widest = L0[2] + (L0[3] - L0[2]) * V.WIDEST;
  const s = (upOnly ? Math.max(widest - h, 0) : widest - h) / Math.max(up[0] * toSun[0] + up[1] * toSun[1] + up[2] * toSun[2], V.MU_MIN);
  const qp = [p[0] + toSun[0] * s, p[1] + toSun[1] * s, p[2] + toSun[2] * s], ql = Math.hypot(qp[0], qp[1], qp[2]), uq = [qp[0] / ql, qp[1] / ql, qp[2] / ql];
  const L = skyLowJS(maps, uq), ul = skyToLowJS(u.uCloudSteer, uq), sc = (k[1] + widest) * k[0];
  const dist = distOf(u), marks = skyDistOnJS(dist);
  let q = [ul[0] * sc, ul[1] * sc, ul[2] * sc];
  if (marks) q = skySwirlJS(dist, q, k[0]);
  let raw = heaps ? Math.max(skyHeapBodyJS(skyMassJS(noise, q, k[1] + widest, u.uCloudRise?.[0] ?? 0), L[0]), L[1]) : L[1];
  const b = readMap(maps.B, uq);
  let mid = b[0], high = b[1], over = Math.max(L0[1], 0.6 * L0[0]);
  if (marks) {
    const rw = k[1] + widest;
    raw *= skyKeepJS(dist, [ul[0] * rw, ul[1] * rw, ul[2] * rw]);
    const mu = Math.max(up[0] * toSun[0] + up[1] * toSun[1] + up[2] * toSun[2], V.MU_MIN);
    const at = (H) => { const s2 = (H - h) / mu, v = [p[0] + toSun[0] * s2, p[1] + toSun[1] * s2, p[2] + toSun[2] * s2], l = Math.hypot(v[0], v[1], v[2]), R = k[1] + H; return [v[0] / l * R, v[1] / l * R, v[2] / l * R]; };
    mid *= skyKeepPJS(dist, u.uCloudSteer, at(SKY_MID_H));
    high *= skyKeepPJS(dist, u.uCloudSteer, at(SKY_HIGH_H));
    const u0 = skyToLowJS(u.uCloudSteer, up), r0 = k[1] + L0[2] + (L0[3] - L0[2]) * V.WIDEST;
    over *= skyKeepJS(dist, [u0[0] * r0, u0[1] * r0, u0[2] * r0]);
  }
  const upper = Math.exp(-V.MID_K * mid - V.HIGH_K * high), sky = 1 - V.SKY_K * over;
  return [raw * k[3], 1 + (upper - 1) * k[3], 1 + (sky - 1) * k[3], clamp(L[3] / V.TOP_M, 0, 1) * k[3]];
}
export const skyShadeCrispJS = (x) => V.SHADOW * sstep(V.CRISP0, V.CRISP1, x);
export function skyShadeLightJS(u, s, h) {
  const top = s[3] * V.TOP_M, below = 1 - sstep(top - V.TOP_SOFT, top + V.TOP_SOFT, h);
  return [(1 - u.uSkyLow[2] * skyShadeCrispJS(s[0]) * below) * s[1], s[2]];
}
// (the JS twin of skyHeapYK)
export const skyHeapYKJS = (depth, cover) => depth / Math.min(depth, SKY_V0_HEAP[0] + SKY_V0_HEAP[1] * cover);
