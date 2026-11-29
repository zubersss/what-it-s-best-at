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
import { ENC } from '../weather/sky/format.js';
import { CLOUD_RULE as C, SKY_V0, skyLowOfJS, skyLowShareJS, skyToLowJS, skyFormQJS, skyMassLowJS, skyMassOfJS, skyLowNoise2JS, skyCarveJS, skyHeapTopKJS } from './skyGlsl.js';


export const HULL = Object.freeze({
  NEAR: 900,              // m from the eye: nearer than this the cloud is marched (one flies into it)
  STEPS: 48, STEPS_THIN: 30,   // the most steps a line of sight takes to find its hulls; and under the governor's step 'cloud-steps'
  HITS: 3,                // the hulls it may meet (a wisp's rim, then the heap behind it)
  HALVINGS: 5,            // between the last clear step and the first in cloud
  // HOW LONG A STEP MAY BE from a place that is not cloud: as far as the noise would have to change
  // for cloud to stand on the line of sight. A heap is its masses' reading over the cut, under a
  // dome whose height comes from the dome's own reading; the two change by one unit in no less
  // than STEP_N and STEP_NT metres (measured over 40 000 pairs of places: 99 in 100 change slower
  // than one unit in 912 m and in 1 630 m). So: could there be cloud d metres on, with both risen
  // as far as they can in d? Asked at FAR0 metres and doubled FAR_TRIES times: arithmetic, no read.
  STEP_N: 800, STEP_NT: 1400, FAR0: 45, FAR_TRIES: 5,
  STEP_MIN: 30,           // m: the shortest step ...
  STEP_PX: 3,             // ... or this many pixels of the small picture at that distance, if longer: the edge's ramp (a wisp thinner than the ramp is not drawn, so need not be found; a step INTO a heap is put right by the halvings)
  STEP_FAR: 0.0,         // the longest step, as a share of the distance from the eye ...
  STEP_MAX: 700,          // ... plus this (m)
  AWAY: 1400,             // m: the step from a place outside the layer's own slab over it, going AWAY from the slab (above it and climbing, below it and sinking): only the field's change from texel to texel can bring cloud to the line
  CLEAR: 700,             // m: the step where the field holds no low cloud at all (its maps are 1.5 km a pixel)
  // THE EDGE. How far inside the heap's outline a line of sight passes is what the small picture
  // holds as its alpha: a ramp RIM_PX of its pixels wide (between RIM_MIN and RIM_MAX metres),
  // from which the clean edge is cut at the screen's own pixels when the picture is laid (a curve,
  // where a yes or no for each small pixel would be a stair). It is read from the most the cloud
  // is cloud (g) at up to RIM_LOOKS looks behind the hull, a ramp's width apart, RIM_G metres of depth for each unit of g. A wisp
  // thinner than the ramp is not drawn: bold shapes.
  RIM_PX: 3, RIM_MIN: 40, RIM_MAX: 240, RIM_G: 300, RIM_LOOKS: 6,
  LOOK: 220,              // m toward the Sun and away from it: the two looks that say which way the hull faces
  FACE: 0.9,              // how much those two looks count in the tone ...
  HIGH: 0.5,              // ... and how much the height in the heap (tops catch the light, feet stand in shade)
  HIGH_MID: 0.42,         // the height in the heap at which that term is nought
  // THE UNDERSIDE'S LIGHT RIM. A heap's flat base is its darkest tone, and seen from below a
  // field of bases was so many flat plates. Light comes in round a base's rim: where the hull is
  // low in the heap (under RIM_Y1 of its depth, wholly under RIM_Y0) and near the heap's own
  // outline (the masses' reading hardly over the cut: under RIM_IN of the way in), the tone is
  // lifted by RIM: a band of the Sun's tone round the dark middle.
  RIM: 1.5, RIM_IN: 0.45, RIM_Y0: 0.05, RIM_Y1: 0.16,
  INSIDE0: 150, INSIDE1: 400,   // m behind the hull between which a marched ray's tone goes from the hull's to the height's alone
  TURN0: 0.4, TURN1: 0.56,   // the turn from the shade's tone to the Sun's (as the march and the far shell have it)
  // A DECK IS NOT A HEAP. A sheet's outline is the weather field's (its maps are 1.5 km a texel),
  // not the noise's: found as a surface and cut clean it was a plate with ruler edges, and rain
  // has no one depth to be laid at. The surface is the HEAPS' alone; sheets, storm cells and rain
  // are marched as they were. Where a heap stands in a sheet, the part of it under the sheet's
  // top is the sheet's to show: the surface is not laid there (DECK_IN0/1: the heights in the
  // sheet's own depth between which it comes out of the sheet).
  DECK_IN0: 0.82, DECK_IN1: 1.02,
  CUT0: 0.26, CUT1: 0.4, // the clean edge, cut from the small picture's own ramp when it is laid, at the screen's own pixels
});

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const sstep = (a, b, x) => { const f = clamp((x - a) / (b - a), 0, 1); return f * f * (3 - 2 * f); };
const TWO_PI = 2 * Math.PI;
const readMap = (m, d) => m.sample([Math.atan2(d[1], d[0]) / TWO_PI, Math.acos(clamp(d[2], -1, 1)) / Math.PI]);

// The low cloud at p (planet axes, m), with what the hull's search needs besides how solid it is:
//   d how solid (as skyLowDensityJS, unclamped above nought), g by how much the place is cloud
//   (over nought) or falls short of it (under), y its height in the layer, none: the field holds
//   no low cloud over the place, gap: m to the layer's own slab over the place (0 inside it).
// (reach, t: the heap cover fades out over the last three tenths of the reach, as the march's;
// held: the field as found at another place, kept for a look a little way off, as the shader keeps it)
export function hullLowJS(maps, noise, u, p, fine = true, reach = 0, t = 0, held = null, sinE = 0) {
  const r = Math.hypot(p[0], p[1], p[2]), up = [p[0] / r, p[1] / r, p[2] / r], k = u.uSkyLow;
  let a, L;
  a = held ? held.a : readMap(maps.A, up);
  L = skyLowOfJS(a); if (reach > 0) L[0] *= 1 - sstep(0.7 * reach, reach, t);
  const depth = Math.max(L[3] - L[2], 1), h = r - k[1], y = (h - L[2]) / depth;
  const o = { d: 0, g: -4, y, cover: L[0], sheet: L[1], depth, base: L[2], none: L[0] < 0.01, gap: 0, far: 0, inn: 0, heapG: -4, share: 0, reads: held ? 0 : 1, a, L };
  if (o.none) return o;
  if (y <= 0 || y >= 1) { o.gap = y <= 0 ? -y * depth : (y - 1) * depth; return o; }
  const share = skyLowShareJS(a, L);
  const qs = skyToLowJS(u.uCloudSteer, p); qs[0] *= k[0]; qs[1] *= k[0]; qs[2] *= k[0];
  const ql = Math.hypot(qs[0], qs[1], qs[2]) || 1;
  const q = skyFormQJS(qs, [qs[0] / ql, qs[1] / ql, qs[2] / ql], share);
  const lowN = skyMassLowJS(noise, q), n = skyMassOfJS(skyLowNoise2JS(noise, q, r, u.uCloudRise?.[0] ?? 0), lowN);
  o.reads += 2;
  const nTop = n[0] + (lowN - n[0]) * C.TOP_LOW, g = hullHeapJS(n[0], nTop, L[0], y, fine ? n[1] : 0);
  // (the heaps alone: a sheet is not the surface's, HULL's note on the deck)
  o.heapG = g; o.share = share; o.g = g;
  if (o.g <= 0) o.far = hullFarJS(n[0], nTop, L[0], y, depth, sinE);
  // (how far inside its heap's outline the place's column stands: the body's own measure, whatever the height; a deck has no outline of its own)
  const kc = skyCarveJS(L[0]);
  o.inn = Math.max((n[0] - (1 - kc) * C.CUT) / Math.max(kc * C.CUT + C.FLOOR, C.FLOOR_MIN) * C.GAIN, 3 * sstep(C.SHEET_BODY0, C.SHEET_BODY1, L[1]));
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
  const lo = Math.max(HULL.STEP_MIN, Math.min(HULL.STEP_PX * px * t, HULL.RIM_MAX)), hi = HULL.STEP_MAX + HULL.STEP_FAR * t;
  if (a.none) return Math.max(lo, HULL.CLEAR);
  if (a.gap > 0) return (a.y > 1) === (sinE > 0) ? Math.max(lo, HULL.AWAY) : clamp(a.gap / Math.max(Math.abs(sinE), 0.05), lo, hi);
  return clamp(a.far, lo, hi);
}
// How far (m) a line of sight may go from a place that is not cloud before it can meet any: n the
// masses' reading there, nTop the dome's, c the field's heap cover, y the height in the layer
// (0..1), depth metres deep, sinE the sine of the line's climb. (HULL's note on the step.)
export function hullFarJS(n, nTop, c, y, depth, sinE) {
  const k = skyCarveJS(c), cut = (1 - k) * C.CUT, climb = sinE / depth;
  // a heap: could there be cloud d metres on, were both readings to rise as fast as they can?
  // (the height the line of sight has by then counted in). Doubled from FAR0 while there could not.
  const could = (d) => {
    const yd = y + climb * d, top = skyHeapTopKJS(nTop + d / HULL.STEP_NT, k, c);
    return (n + d / HULL.STEP_N) * sstep(0, C.FOOT, yd) * (1 - sstep(top - C.CROWN, top, yd)) >= cut;
  };
  let far = 0;
  for (let d = HULL.FAR0, i = 0; i < HULL.FAR_TRIES; i++, d *= 2) { if (could(d)) break; far = d; }
  return far;
}
// The hull's tone at a place BEFORE ITS TURN (under TURN0 the shade's, over TURN1 the
// Sun's; the turn is made when the small picture is laid, at the screen's own pixels). y: the
// height in the heap; away, toward: how solid the cloud is LOOK metres away from the Sun and
// toward it; inn: how far inside its heap's outline the place's column stands (hullLowJS's).
export const hullSunwardJS = (y, away, toward, inn = 9) => 0.5 + HULL.FACE * (away - toward) + HULL.HIGH * (y - HULL.HIGH_MID) + HULL.RIM * (1 - sstep(0, HULL.RIM_IN, inn)) * (1 - sstep(HULL.RIM_Y0, HULL.RIM_Y1, y));
export const hullTurnJS = (s) => sstep(HULL.TURN0, HULL.TURN1, s);
export const hullSolidJS = (g) => clamp(g * HULL_SOLID, 0, 1);

// One line of sight from o along dir (planet axes, unit) between a and b metres: the hulls it
// meets, as the small picture holds them: [sunward x alpha, height x alpha, distance x alpha,
// alpha], and in `count` (if given) the steps and texture reads it took.
//   c: { maps, noise, u (uSkyLow, uCloudSteer, uCloudRise), sun (unit, toward it), reach }
//   px: a pixel of the small picture (radians)
export function hullSightJS(c, o, dir, a, b, px, count = null, budget = HULL.STEPS) {
  const pa = [o[0] + dir[0] * a, o[1] + dir[1] * a, o[2] + dir[2] * a], ra = Math.hypot(pa[0], pa[1], pa[2]);
  const sinE = (dir[0] * pa[0] + dir[1] * pa[1] + dir[2] * pa[2]) / ra;
  const at = (t) => { const r = hullLowJS(c.maps, c.noise, c.u, [o[0] + dir[0] * t, o[1] + dir[1] * t, o[2] + dir[2] * t], true, c.reach, t, null, sinE); if (count) count.reads += r.reads; return r; };
  const out = [0, 0, 0, 0];
  let t = a, prev = a, steps = 0, through = 1;
  for (let hit = 0; hit < HULL.HITS; hit++) {
    let found = false;
    for (; steps < budget && t < b; steps++) {
      const m = at(t);
      if (m.g > 0) { found = true; break; }
      prev = t; t += hullStepJS(m, t, px, sinE);
    }
    if (!found) break;
    let lo = prev, hi = t;
    for (let k = 0; k < HULL.HALVINGS; k++) { const mid = 0.5 * (lo + hi); if (at(mid).g > 0) hi = mid; else lo = mid; }
    const th = hi, deep = clamp(HULL.RIM_PX * px * th, HULL.RIM_MIN, HULL.RIM_MAX);
    // how far inside the heap's outline the line passes (HULL's note on the edge)
    let most = 0, tin = th;
    for (let k = 0; k < HULL.RIM_LOOKS; k++) { tin += deep; const g = at(tin).g; if (g <= 0) break; if (g > most) most = g; if (most * HULL.RIM_G >= deep) break; }
    const alpha = sstep(0, 1, most * HULL.RIM_G / deep);
    const h = at(th), ps = [o[0] + dir[0] * th, o[1] + dir[1] * th, o[2] + dir[2] * th];
    const look = (k) => { const r = hullLowJS(c.maps, c.noise, c.u, [ps[0] + c.sun[0] * k, ps[1] + c.sun[1] * k, ps[2] + c.sun[2] * k], false, c.reach, th, h); if (count) count.reads += r.reads; return hullSolidJS(r.g); };
    const s = hullSunwardJS(h.y, look(-HULL.LOOK), look(HULL.LOOK), h.inn);
    out[0] += through * alpha * s; out[1] += through * alpha * h.y; out[2] += through * alpha * th;
    if (count?.trace) count.trace.push({ th, alpha, deep, most, steps });
    through *= 1 - alpha;
    if (through < 0.05) break;
    prev = tin; t = prev;
  }
  out[3] = 1 - through;
  if (count) count.steps += steps;
  return out;
}

// How many steps the march takes over a stretch it wants `want` of: a whole number, two at least.
// (With a count that was not whole, the loop took the next whole number of steps of the stretch
// divided by the count: their depths added up to more than the stretch, by up to 29 %, the last
// one landed beyond its end, and where the count passed a whole number the cloud's depth jumped
// along a line that swept with the eye.)
export const marchStepsJS = (want) => Math.max(2, Math.floor(want + 0.5));

// ---- the layer's bounds within reach ---------------------------------------------------------
// The lowest base and the highest top the low cloud can have within `span` metres of a place
// (lat, lon in radians), from EVERY texel of the snapshots the maps are blended from: between
// texels and between snapshots the maps hold nothing higher than their highest. (They only
// shorten a line of sight's search: but a bound taken from a few looks kilometres apart missed
// the tallest heaps between the looks and cut them flat, at a height that moved as one flew.)
//   snaps: [{ A (bytes, four a texel: heap, sheet, base, thickness), width, height }, ...]
// Returns { base, baseHi, top } (m over the sea), sheet (the most sheet cover any texel holds) and
// sheetBase, sheetTop (the sheets' own slab), or null where no texel holds low cloud.
export function hullBoundsJS(snaps, lat, lon, span, R) {
  let lo = 255, hi = 0, heap = 0, thick = 0, any = false, sheet = 0, sLo = 255;
  for (const sn of snaps) {
    if (!sn?.A) continue;
    const W = sn.width, H = sn.height, v = (0.5 - lat / Math.PI) * H, dv = span / R / Math.PI * H + 1.5;
    const j0 = Math.max(0, Math.floor(v - dv)), j1 = Math.min(H - 1, Math.ceil(v + dv));
    const cos = Math.max(Math.cos(Math.min(Math.abs(lat) + span / R, Math.PI / 2)), 1e-3);
    const du = Math.min(W / 2, span / (R * cos) / TWO_PI * W + 1.5), u = lon / TWO_PI * W;
    const i0 = Math.floor(u - du), i1 = Math.ceil(u + du);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const o = (j * W + ((i % W) + W) % W) * 4, h = sn.A[o], sh = sn.A[o + 1];
      // (a texel with no cloud counts if one beside it has some: between the two the maps hold
      // some cloud at a base part-way to this texel's)
      let near = h >= 2 || sh >= 2;
      for (let dj = -1; dj <= 1 && !near; dj++) for (let di = -1; di <= 1 && !near; di++) {
        const jj = Math.min(H - 1, Math.max(0, j + dj)), oo = (jj * W + (((i + di) % W) + W) % W) * 4;
        near = sn.A[oo] >= 2 || sn.A[oo + 1] >= 2;
      }
      if (!near) continue;
      any = true;
      const b = sn.A[o + 2];
      if (b < lo) lo = b;
      if (b > hi) hi = b;
      if (h > heap) heap = h;
      if (sh >= 2 && sn.A[o + 3] > thick) thick = sn.A[o + 3];
      if (sh > sheet) sheet = sh;
      // (the sheets' own slab: the bases and tops of the texels that hold a sheet, or stand beside one)
      let sNear = sh >= 2;
      for (let dj = -1; dj <= 1 && !sNear; dj++) for (let di = -1; di <= 1 && !sNear; di++) { const jj = Math.min(H - 1, Math.max(0, j + dj)); sNear = sn.A[(jj * W + (((i + di) % W) + W) % W) * 4 + 1] >= 2; }
      if (sNear && b < sLo) sLo = b;
    }
  }
  if (!any) return null;
  const depth = Math.max(thick * ENC.THICK_STEP, SKY_V0.HEAP_DEPTH + SKY_V0.HEAP_DEPTH_FULL * heap / 255);
  // (a sheet's top: no higher than the highest base among its texels and the deepest sheet among them)
  return { base: lo * ENC.BASE_STEP, baseHi: hi * ENC.BASE_STEP, top: hi * ENC.BASE_STEP + depth, sheet: sheet / 255, sheetBase: sLo * ENC.BASE_STEP, sheetTop: sheet > 0 ? hi * ENC.BASE_STEP + (C.SHEET_TOP + C.SHEET_LUMP) * thick * ENC.THICK_STEP : 0 };
}

// The stretch of a line of sight (from o along dir, planet axes) between the spheres of the
// layer's lowest base and highest top (rBase, rTop: m from the world's middle), within a..b
// metres of the eye: [t0, t1], or null where it has none. As the march's own main() has it.
export function hullStretchJS(o, dir, rBase, rTop, a, b) {
  const rc = Math.hypot(o[0], o[1], o[2]), bb = o[0] * dir[0] + o[1] * dir[1] + o[2] * dir[2], disc = bb * bb - rc * rc;
  const qt = disc + rTop * rTop, qb = disc + rBase * rBase;
  if (qt <= 0) return null;
  const sT = Math.sqrt(qt);
  let t0, t1;
  if (rc < rBase) { t0 = -bb + Math.sqrt(Math.max(qb, 0)); t1 = -bb + sT; }
  else if (rc < rTop) { t0 = 0; t1 = qb > 0 && bb < 0 ? -bb - Math.sqrt(qb) : -bb + sT; }
  else { t0 = -bb - sT; t1 = qb > 0 ? -bb - Math.sqrt(qb) : -bb + sT; if (t0 < 0) return null; }
  t0 = Math.max(t0, a); t1 = Math.min(t1, b);
  return t1 > t0 ? [t0, t1] : null;
}

// ---- the GLSL (made from the numbers above; the march of sky/cloudVolume.js takes it in) ------
const glf = (x) => { const s = String(x); return /[.eE]/.test(s) ? s : s + '.0'; };
// Needs sky/skyGlsl.js's SKY_FIELD_GLSL before it, and the march's own uCloud (z 1 / the noise's
// scale, w the reach).
export const HULL_GLSL = /* glsl */`
// the march's step count over a stretch: whole, two at least (marchStepsJS)
float marchSteps(float want) { return max(2.0, floor(want + 0.5)); }
// what the field holds over the place last asked (hullAt), for the looks that follow it
float gHullY;
float gHullShare;
float gHullCover;
float gHullSheet;
float gHullDepth;
float gHullGap;
float gHullFar;      // m a line of sight may go from the place before it can meet cloud (hullFar)
float gHullSinE;     // the sine of the line of sight's climb (set by hullSight)
float gHullIn;       // how far inside its heap's outline the place's column stands (the body's measure, whatever the height)
bool gHullNone;
float hullHeap(float n, float nTop, float c, float y, float e) {
  float k = skyCarve(c), top = skyHeapTopK(nTop, k, c);
  float profile = smoothstep(0.0, ${glf(C.FOOT)}, y) * (1.0 - smoothstep(top - ${glf(C.CROWN)}, top, y));
  float du = (n * profile - (1.0 - k) * ${glf(C.CUT)}) / max(k * ${glf(C.CUT)} + ${glf(C.FLOOR)}, ${glf(C.FLOOR_MIN)}) * ${glf(C.GAIN)};
  return du - e * ${glf(C.EAT)} * (1.0 - min(du, 1.0));
}
// how far a line of sight may go from a place that is not cloud before it can meet any (hullFarJS)
float hullFar(float n, float nTop, float c, float y, float depth, float sinE) {
  float k = skyCarve(c), cut = (1.0 - k) * ${glf(C.CUT)}, climb = sinE / depth;
  float far = 0.0, d = ${glf(HULL.FAR0)};
  for (int i = 0; i < ${HULL.FAR_TRIES}; i++) {
    float yd = y + climb * d, top = skyHeapTopK(nTop + d * ${glf(1 / HULL.STEP_NT)}, k, c);
    if ((n + d * ${glf(1 / HULL.STEP_N)}) * smoothstep(0.0, ${glf(C.FOOT)}, yd) * (1.0 - smoothstep(top - ${glf(C.CROWN)}, top, yd)) >= cut) break;
    far = d; d *= 2.0;
  }
  return far;
}
// by how much the pattern point q (radius r, height y in the layer) is cloud, where the field is
// as hullAt last found it
float hullG(vec3 q, float r, float y, bool fine) {
  if (y <= 0.0 || y >= 1.0) return -4.0;
  vec3 qf = skyFormQ(q, normalize(q), gHullShare);
  float low = skyMassLow(tCloudNoise, qf);
  vec2 n = skyMassOf(skyLowNoise2(tCloudNoise, qf, r, uCloudRise.x), low);
  float nTop = mix(n.x, low, ${glf(C.TOP_LOW)});
  float g = hullHeap(n.x, nTop, gHullCover, y, fine ? n.y : 0.0);
  // (the heaps alone: a sheet is not the surface's, HULL's note on the deck)
  gHullFar = g > 0.0 ? 0.0 : hullFar(n.x, nTop, gHullCover, y, gHullDepth, gHullSinE);
  float kc = skyCarve(gHullCover);
  gHullIn = max((n.x - (1.0 - kc) * ${glf(C.CUT)}) / max(kc * ${glf(C.CUT)} + ${glf(C.FLOOR)}, ${glf(C.FLOOR_MIN)}) * ${glf(C.GAIN)}, 3.0 * smoothstep(${glf(C.SHEET_BODY0)}, ${glf(C.SHEET_BODY1)}, gHullSheet));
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
  gHullNone = gHullCover < 0.01; gHullGap = 0.0;
  if (gHullNone) return -4.0;
  if (gHullY <= 0.0 || gHullY >= 1.0) { gHullGap = (gHullY <= 0.0 ? -gHullY : gHullY - 1.0) * gHullDepth; return -4.0; }
  return hullG(q, r, gHullY, fine);
}
// how long the next step may be from a place that is not cloud
float hullStep(float g, float t, float px, float sinE) {
  float lo = max(${glf(HULL.STEP_MIN)}, min(${glf(HULL.STEP_PX)} * px * t, ${glf(HULL.RIM_MAX)})), hi = ${glf(HULL.STEP_MAX)} + ${glf(HULL.STEP_FAR)} * t;
  if (gHullNone) return max(lo, ${glf(HULL.CLEAR)});
  if (gHullGap > 0.0) return (gHullY > 1.0) == (sinE > 0.0) ? max(lo, ${glf(HULL.AWAY)}) : clamp(gHullGap / max(abs(sinE), 0.05), lo, hi);
  return clamp(gHullFar, lo, hi);
}
float hullSolid(float g) { return clamp(g * ${glf(HULL_SOLID)}, 0.0, 1.0); }
float hullSunward(float y, float away, float toward, float inn) {
  return 0.5 + ${glf(HULL.FACE)} * (away - toward) + ${glf(HULL.HIGH)} * (y - ${glf(HULL.HIGH_MID)}) + ${glf(HULL.RIM)} * (1.0 - smoothstep(0.0, ${glf(HULL.RIM_IN)}, inn)) * (1.0 - smoothstep(${glf(HULL.RIM_Y0)}, ${glf(HULL.RIM_Y1)}, y));
}
// One line of sight from o along dir between a and b metres (oQ, dQ, sunQ: the eye, the line and
// the Sun's direction in the low pattern's axes, skyToLow; sun: toward the Sun, planet axes; px: a pixel of
// the small picture, radians; budget: the most steps it may take): the hulls it meets, as the small picture holds them:
// (sunward x alpha, height x alpha, distance x alpha, alpha). gHullSteps: the steps it took.
float gHullSteps = 0.0;
vec4 hullSight(vec3 o, vec3 dir, vec3 oQ, vec3 dQ, vec3 sunQ, vec3 sun, float a, float b, float px, float budget) {
  float sumS = 0.0, sumY = 0.0, sumT = 0.0;
  float t = a, prev = a, through = 1.0;
  float sinE = dot(dir, normalize(o + dir * a));
  gHullSinE = sinE;
  int steps = 0;
  for (int hit = 0; hit < ${HULL.HITS}; hit++) {
    bool found = false;
    for (int i = 0; i < ${HULL.STEPS}; i++) {
      if (float(steps) >= budget || t >= b) break;
      steps++; gHullSteps += 1.0;
      float g = hullAt(o + dir * t, (oQ + dQ * t) * uCloud.z, t, true);
      if (g > 0.0) { found = true; break; }
      prev = t; t += hullStep(g, t, px, sinE);
    }
    if (!found) break;
    float lo = prev, hi = t;
    for (int k = 0; k < ${HULL.HALVINGS}; k++) {
      float mid = 0.5 * (lo + hi);
      if (hullAt(o + dir * mid, (oQ + dQ * mid) * uCloud.z, mid, true) > 0.0) hi = mid; else lo = mid;
    }
    float th = hi, tin = th;
    // how far inside the heap's outline the line of sight passes (HULL's note on the edge)
    float deep = clamp(${glf(HULL.RIM_PX)} * px * th, ${glf(HULL.RIM_MIN)}, ${glf(HULL.RIM_MAX)}), most = 0.0;
    for (int k = 0; k < ${HULL.RIM_LOOKS}; k++) {
      tin += deep;
      float g = hullAt(o + dir * tin, (oQ + dQ * tin) * uCloud.z, tin, true);
      if (g <= 0.0) break;
      most = max(most, g);
      if (most * ${glf(HULL.RIM_G)} >= deep) break;
    }
    float alpha = smoothstep(0.0, 1.0, most * ${glf(HULL.RIM_G)} / deep);
    // the hull's own place, and which way it faces: the cloud a little way from the Sun and toward it
    vec3 p = o + dir * th, q = (oQ + dQ * th) * uCloud.z;
    hullAt(p, q, th, true);
    float inn = gHullIn;
    float r = length(p), mu0 = dot(p, sun) / r, dy = ${glf(HULL.LOOK)} * mu0 / gHullDepth;
    vec3 dq = sunQ * (${glf(HULL.LOOK)} * uCloud.z);
    float yh = gHullY;
    float toward = hullSolid(hullG(q + dq, r + ${glf(HULL.LOOK)} * mu0, yh + dy, false));
    float away = hullSolid(hullG(q - dq, r - ${glf(HULL.LOOK)} * mu0, yh - dy, false));
    float w = through * alpha;
    sumS += w * hullSunward(yh, away, toward, inn); sumY += w * yh; sumT += w * th;
    through *= 1.0 - alpha;
    if (through < 0.05) break;
    prev = tin; t = prev;
  }
  return vec4(sumS, sumY, sumT, 1.0 - through);
}`;
