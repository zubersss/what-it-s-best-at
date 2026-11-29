// A heap seen from outside is a SURFACE: the rule by which the volume (sky/cloudVolume.js) finds
// where a line of sight ENTERS the low cloud beyond the march's own reach round the traveller,
// and gives that one place its tone. Numbers, the JS twins (scripts/heap-sketch.mjs draws with
// them without a browser; scripts/heap-hull-test.mjs holds the shader to them) and the GLSL.
// No three, no DOM.
//
// WHY. A march adds up steps of haze; started at a different depth in every pixel, each of its
// steps lands somewhere INSIDE the mass, where the cloud toward the Sun is as solid as the cloud
// at the place: the split into the Sun's tone and the shade's is then nought everywhere and only
// the height in the heap is left of it (tops light, feet dark): from above, one tone. And the
// depth it lands at, different in every pixel, is the grain; the passes that take the grain out
// are the blur. At the HULL the cloud toward the Sun is either there or not: two tones, a line.
//
// HOW FAR THE CLOUD IS. The cloud's own rule (sky/skyGlsl.js: the noise cut at the cover) says
// by how much a place falls short of being cloud: `g`, under nought outside a heap, over nought
// inside. A step is as long as that shortfall allows (STEP metres for each unit of it), never
// shorter than half a pixel of the small picture at that distance, and no longer than FAR_STEP
// of the distance: many short steps where a line of sight grazes a heap (its outline is found to
// the pixel, with no grain to hide the steps), few long ones through clear air.
import { CLOUD_RULE as C, skyLowOfJS, skyLowShareJS, skyToLowJS, skyFormQJS, skyMassLowJS, skyMassOfJS, skyLowNoise2JS, skyCarveJS, skyHeapTopKJS, skySheetAtJS } from './skyGlsl.js';


export const HULL = Object.freeze({
  NEAR: 900,              // m from the eye: nearer than this the cloud is marched (one flies into it)
  STEPS: 40,              // the most steps a line of sight takes to find its hulls
  HITS: 2,                // the hulls it may meet (a wisp's rim, then the heap behind it)
  HALVINGS: 5,            // between the last clear step and the first in cloud
  STEP: 260,              // m a step may be long for each unit the place falls short of cloud
  STEP_MIN: 30,           // m: the shortest step ...
  STEP_PX: 0.5,           // ... or this many pixels of the small picture at that distance, if longer
  STEP_FAR: 0.07,         // the longest step, as a share of the distance from the eye ...
  STEP_MAX: 150,          // ... plus this (m)
  CLEAR: 700,             // m: the step where the field holds no low cloud at all (its maps are 1.5 km a pixel)
  RIM: 90,                // m into the cloud behind the hull over which a line of sight goes from a wisp to solid ...
  RIM_PX: 1.5,            // ... or this many pixels of the small picture, if more
  RIM_DENSE: 1.0,         // how solid the rim counts, against the march's own measure
  LOOK: 220,              // m toward the Sun and away from it: the two looks that say which way the hull faces
  FACE: 0.9,              // how much those two looks count in the tone ...
  HIGH: 0.5,              // ... and how much the height in the heap (tops catch the light, feet stand in shade)
  HIGH_MID: 0.42,         // the height in the heap at which that term is nought
  TURN0: 0.4, TURN1: 0.56,   // the turn from the shade's tone to the Sun's (as the march and the far shell have it)
  CUT0: 0.3, CUT1: 0.62,  // the clean edge, cut from the small picture's own alpha when it is laid
});

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const sstep = (a, b, x) => { const f = clamp((x - a) / (b - a), 0, 1); return f * f * (3 - 2 * f); };
const TWO_PI = 2 * Math.PI;
const readMap = (m, d) => m.sample([Math.atan2(d[1], d[0]) / TWO_PI, Math.acos(clamp(d[2], -1, 1)) / Math.PI]);

// The low cloud at p (planet axes, m), with what the hull's search needs besides how solid it is:
//   d how solid (as skyLowDensityJS, unclamped above nought), g by how much the place is cloud
//   (over nought) or falls short of it (under), y its height in the layer, none: the field holds
//   no low cloud over the place, gap: m to the layer's own slab over the place (0 inside it).
export function hullLowJS(maps, noise, u, p, fine = true) {
  const r = Math.hypot(p[0], p[1], p[2]), up = [p[0] / r, p[1] / r, p[2] / r], k = u.uSkyLow;
  const a = readMap(maps.A, up), L = skyLowOfJS(a);
  const depth = Math.max(L[3] - L[2], 1), h = r - k[1], y = (h - L[2]) / depth;
  const o = { d: 0, g: -4, y, cover: L[0], sheet: L[1], depth, base: L[2], none: Math.max(L[0], L[1]) < 0.01, gap: 0, reads: 1 };
  if (o.none) return o;
  if (y <= 0 || y >= 1) { o.gap = y <= 0 ? -y * depth : (y - 1) * depth; return o; }
  const share = skyLowShareJS(a, L);
  const qs = skyToLowJS(u.uCloudSteer, p); qs[0] *= k[0]; qs[1] *= k[0]; qs[2] *= k[0];
  const ql = Math.hypot(qs[0], qs[1], qs[2]) || 1;
  const q = skyFormQJS(qs, [qs[0] / ql, qs[1] / ql, qs[2] / ql], share);
  const lowN = skyMassLowJS(noise, q), n = skyMassOfJS(skyLowNoise2JS(noise, q, r, u.uCloudRise?.[0] ?? 0), lowN);
  o.reads += 2;
  const g = hullHeapJS(n[0], n[0] + (lowN - n[0]) * C.TOP_LOW, L[0], y, fine ? n[1] : 0);
  const sh = skySheetAtJS(n[0], L[1], y, share);
  o.g = sh > 0 ? Math.max(g, sh - (fine ? hullEatAt(n[1]) : 0)) : g;
  o.d = Math.max(o.g, 0) > 0 ? clamp(o.g * HULL_SOLID, 0, 1) : 0;
  return o;
}
// how solid the cloud is a little way inside its hull, for each unit of g
const HULL_SOLID = 1.6;
// the hull of an eaten heap stands where its body is e EAT / (1 + e EAT)
const hullEatAt = (e) => e * C.EAT / (1 + e * C.EAT);
// A heap's g where the noise reads n (its dome's height from nTop), the cover is c, at the height
// y in the layer, the lobes e eating at its edge: skyHeapAtT before its clamp, less the lobes' bite.
export function hullHeapJS(n, nTop, c, y, e) {
  const k = skyCarveJS(c), top = skyHeapTopKJS(nTop, k, c);
  const profile = sstep(0, C.FOOT, y) * (1 - sstep(top - C.CROWN, top, y));
  const du = (n * profile - (1 - k) * C.CUT) / Math.max(k * C.CUT + C.FLOOR, C.FLOOR_MIN) * C.GAIN;
  return du - e * C.EAT * (1 - Math.min(du, 1));
}
// How long the next step may be from a place that is not cloud (a: hullLowJS's), t m from the
// eye, px the small picture's pixel (radians), sinE the sine of the line of sight's climb.
export function hullStepJS(a, t, px, sinE) {
  const lo = Math.max(HULL.STEP_MIN, HULL.STEP_PX * px * t), hi = HULL.STEP_MAX + HULL.STEP_FAR * t;
  if (a.none) return Math.max(lo, HULL.CLEAR);
  if (a.gap > 0) return clamp(a.gap / Math.max(Math.abs(sinE), 0.05), lo, hi);
  return clamp(-a.g * HULL.STEP, lo, hi);
}
// The hull's tone at a place (a: hullLowJS's there): 0 the shade's, 1 the Sun's. away, toward: how
// solid the cloud is LOOK metres away from the Sun and toward it; mu0: the Sun's height (sine).
export function hullToneJS(a, away, toward, mu0) {
  const sunward = 0.5 + HULL.FACE * (away - toward) + HULL.HIGH * (a.y - HULL.HIGH_MID);
  return sstep(HULL.TURN0, HULL.TURN1, sunward);
}


// ---- the GLSL (made from the numbers above; the march of sky/cloudVolume.js takes it in) ------
const glf = (x) => { const s = String(x); return /[.eE]/.test(s) ? s : s + '.0'; };
// Needs sky/skyGlsl.js's SKY_FIELD_GLSL before it, and the march's own uCloud (z 1 / the noise's
// scale, w the reach).
export const HULL_GLSL = /* glsl */`
// what the field holds over the place last asked (hullAt), for the looks that follow it
float gHullY, gHullShare, gHullCover, gHullSheet, gHullDepth, gHullGap;
bool gHullNone;
float hullHeap(float n, float nTop, float c, float y, float e) {
  float k = skyCarve(c), top = skyHeapTopK(nTop, k, c);
  float profile = smoothstep(0.0, ${glf(C.FOOT)}, y) * (1.0 - smoothstep(top - ${glf(C.CROWN)}, top, y));
  float du = (n * profile - (1.0 - k) * ${glf(C.CUT)}) / max(k * ${glf(C.CUT)} + ${glf(C.FLOOR)}, ${glf(C.FLOOR_MIN)}) * ${glf(C.GAIN)};
  return du - e * ${glf(C.EAT)} * (1.0 - min(du, 1.0));
}
// by how much the pattern point q (radius r, height y in the layer) is cloud, where the field is
// as hullAt last found it
float hullG(vec3 q, float r, float y, bool fine) {
  if (y <= 0.0 || y >= 1.0) return -4.0;
  vec3 qf = skyFormQ(q, normalize(q), gHullShare);
  float low = skyMassLow(tCloudNoise, qf);
  vec2 n = skyMassOf(skyLowNoise2(tCloudNoise, qf, r, uCloudRise.x), low);
  float g = hullHeap(n.x, mix(n.x, low, ${glf(C.TOP_LOW)}), gHullCover, y, fine ? n.y : 0.0);
  float sh = skySheetAt(n.x, gHullSheet, y, gHullShare);
  if (sh > 0.0) g = max(g, sh - (fine ? n.y * ${glf(C.EAT)} / (1.0 + n.y * ${glf(C.EAT)}) : 0.0));
  return g;
}
// ... at the place p (planet axes), whose pattern point is q, t metres from the eye
float hullAt(vec3 p, vec3 q, float t, bool fine) {
  float r = length(p);
  vec4 A = skyTex2(tWxA, wxUV(p / r));
  vec4 Lf = skyLowOf(A);
  gHullCover = Lf.x * (1.0 - smoothstep(0.7 * uCloud.w, uCloud.w, t));
  gHullSheet = Lf.y; gHullDepth = max(Lf.w - Lf.z, 1.0);
  gHullShare = skyLowShare(A, Lf);
  gHullY = (r - uSkyLow.y - Lf.z) / gHullDepth;
  gHullNone = max(gHullCover, gHullSheet) < 0.01; gHullGap = 0.0;
  if (gHullNone) return -4.0;
  if (gHullY <= 0.0 || gHullY >= 1.0) { gHullGap = (gHullY <= 0.0 ? -gHullY : gHullY - 1.0) * gHullDepth; return -4.0; }
  return hullG(q, r, gHullY, fine);
}
// how long the next step may be from a place that is not cloud
float hullStep(float g, float t, float px, float sinE) {
  float lo = max(${glf(HULL.STEP_MIN)}, ${glf(HULL.STEP_PX)} * px * t), hi = ${glf(HULL.STEP_MAX)} + ${glf(HULL.STEP_FAR)} * t;
  if (gHullNone) return max(lo, ${glf(HULL.CLEAR)});
  if (gHullGap > 0.0) return clamp(gHullGap / max(abs(sinE), 0.05), lo, hi);
  return clamp(-g * ${glf(HULL.STEP)}, lo, hi);
}
float hullSolid(float g) { return clamp(g * ${glf(HULL_SOLID)}, 0.0, 1.0); }
float hullTone(float y, float away, float toward) {
  return smoothstep(${glf(HULL.TURN0)}, ${glf(HULL.TURN1)}, 0.5 + ${glf(HULL.FACE)} * (away - toward) + ${glf(HULL.HIGH)} * (y - ${glf(HULL.HIGH_MID)}));
}`;
