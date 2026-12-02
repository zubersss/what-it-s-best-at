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
import { CLOUD_RULE as C, SKY_V0, skyLowOfJS, skyLowShareJS, skyToLowJS, skyFormQJS, skyMassLowJS, skyMassOfJS, skyLowNoise2JS, skyCarveJS, skyHeapTopKJS, skyHeapYKJS, skyDistOf, skyDistOnJS, skyGapSDJS, skySwirlJS, skyKeepJS } from './skyGlsl.js';


export const HULL = Object.freeze({
  NEAR: 300,              // m from the eye: nearer than this the cloud is marched (one flies into it). 900 until 2026-12-02: the base of a heap overhead from 1 km up was the soft grey slab of the march ("an airbrushed ceiling", the critic)
  // (48 and 30 until 2026-12-02: from 1 km up, looking across the layer, a third of the lines that go
  // well into a heap ran out of steps before reaching it, scripts/heap-sketch.mjs --alt 2513 --heading 200
  // --pitch -8 --t 4.1 --check: 30 of 68 lines missed; at 128 none. The mean is 16.5 steps a line there.)
  STEPS: 128, STEPS_THIN: 64,   // the most steps a line of sight takes to find its hulls; and under the governor's step 'cloud-steps'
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
  // SPIRES. The rule takes the height of a heap's top from the noise through a short ramp
  // (DOME_EDGE of the noise for the whole of the dome's rise): right for a heap a kilometre deep,
  // and at full cover, 3 km deep, a tenth of the noise is 600 m of height. The fine reading
  // changes by that in a hundred metres across: needles as tall as the heap, a castle's
  // pinnacles (the march drew the same as a soft fuzz nobody saw; a surface draws it solid).
  // For the surface the top's height is taken from the COARSE reading alone, its rise spread
  // over more of the noise the deeper the heap (a top climbs no faster across the country than
  // a heap TOP_REF m deep does), and toward the top the body is cut TOP_SMOOTH of the way from
  // the coarse reading too. scripts/heap-sketch.mjs --alt 3500 --heading 250 --pitch -6 is the view.
  // (TOP_REF was 1 000 m: the layer at the opening place is 4.6 km deep, so every top's rise was spread
  // over 4.6 times the noise and stood at DOME_LO everywhere: flat plates of one height, "paper
  // cut-outs" to the critic of 2026-12-02. The coarse reading alone already took the spires away;
  // spread only for a layer deeper than 4 km: domes, sketch --sun 70,10 and --alt 3500 --heading 250.)
  TOP_REF: 4000, TOP_SMOOTH: 0.6,
  // (the height that the tone and the underside go by: the height in the heap against the heap's
  // own top there, TOP_TONE at the top. By the height in the depth the cover allows, a heap whose
  // top stands low in it was shade all over: a lilac blot.)
  TOP_TONE: 0.9, TOP_MIN: 0.3,
  LOOK: 450,              // m toward the Sun and away from it: the two looks that say which way the hull faces (220 until 2026-12-02: the shade came as lilac blotches inside the outline, bulge by bulge; at 450, the far shell's own length, it lies along the side of the heap turned from the Sun)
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
  // A HEAP BEHIND A DECK. The slices of the sheets are laid as sheets where they begin, and the
  // part of the surface that lies in a slice's distances after it: so of the deck in a heap's own
  // slice, all is behind the heap, also what stands in front of it. The search knows better: on
  // its way to the hull it reads the field at every step, and adds up the sheet it passes through
  // since the slice began (how solid: the sheet's body times VEIL_D, inside its slab; veilK a
  // metre). What that leaves of the line of sight is what the heap keeps (hullUncutJS puts it
  // into the small picture so that the clean cut gives it back).
  VEIL_D: 0.6, VEIL_IN: 0.15,   // (VEIL_IN: the veil over which the small picture's number goes from the edge's own ramp to the cut's undoing: with no deck in the way a heap's edge is as it was)
  CUT0: 0.26, CUT1: 0.4, // the clean edge, cut from the small picture's own ramp when it is laid, at the screen's own pixels
});

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const RISE_MEAN = 0.339;      // (skyGlsl.js RISE_RULE.NOISE_MEAN)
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
  // (y and depth are the HEAP's: a heap is as deep as its cover makes it, however deep a sheet makes
  // the layer, skyGlsl.js skyHeapYK; yL is the height in the layer, which a sheet goes by)
  const depthL = Math.max(L[3] - L[2], 1), h = r - k[1], yL = (h - L[2]) / depthL, yk = skyHeapYKJS(depthL, a[0]);
  const depth = depthL / yk, y = yL * yk;
  const o = { d: 0, g: -4, y, yT: y, yL, cover: L[0], sheet: L[1], depth, base: L[2], none: L[0] < 0.01, gap: 0, far: 0, inn: 0, heapG: -4, share: 0, reads: held ? 0 : 1, a, L };
  if (o.none) return o;
  if (y <= 0 || y >= 1) { o.gap = y <= 0 ? -y * depth : (y - 1) * depth; return o; }
  const share = skyLowShareJS(a, L);
  const pl = skyToLowJS(u.uCloudSteer, p);
  let qs = [pl[0] * k[0], pl[1] * k[0], pl[2] * k[0]];
  // (the powers' marks: hullMarkJS below; a swirl turns the pattern first)
  const dist = skyDistOf(u), marks = skyDistOnJS(dist), sw = {};
  if (marks) { qs = skySwirlJS(dist, qs, k[0], undefined, sw); o.sheet *= skyKeepJS(dist, pl); }      // (and a deck's veil in front of a heap is not there in a gap)
  const ql = Math.hypot(qs[0], qs[1], qs[2]) || 1;
  const q = skyFormQJS(qs, [qs[0] / ql, qs[1] / ql, qs[2] / ql], share, k[1] * k[0]);
  const lowN = skyMassLowJS(noise, q), n = skyMassOfJS(skyLowNoise2JS(noise, q, r, u.uCloudRise?.[0] ?? 0), lowN);
  o.reads += 2;
  // (THE TOP'S HEIGHT FROM THE COARSE READING ALONE: HULL's note on spires)
  const nc = hullCoarseJS(lowN), nTop = nc + (lowN - nc) * C.TOP_LOW;
  const g = hullHeapJS(n[0], nTop, L[0], y, fine ? n[1] : 0, depth, nc);
  o.yT = y / Math.max(hullTopKJS(nTop, skyCarveJS(L[0]), L[0], depth), HULL.TOP_MIN) * HULL.TOP_TONE;
  // (the heaps alone: a sheet is not the surface's, HULL's note on the deck)
  o.heapG = g; o.share = share; o.g = g;
  if (o.g <= 0) o.far = hullFarJS(Math.max(n[0], nc), nTop, L[0], y, depth, sinE);
  if (marks) { const m = hullMarkJS(o.g, o.far, skyGapSDJS(dist, pl), sw.stretch, sw.near, sw.cap); o.g = m[0]; o.far = m[1]; o.heapG = o.g; }
  // (how far inside its heap's outline the place's column stands: the body's own measure, whatever the height; a deck has no outline of its own)
  const kc = skyCarveJS(L[0]);
  o.inn = Math.max((n[0] - (1 - kc) * C.CUT) / Math.max(kc * C.CUT + C.FLOOR, C.FLOOR_MIN) * C.GAIN, 3 * sstep(C.SHEET_BODY0, C.SHEET_BODY1, o.sheet));
  o.d = Math.max(o.g, 0) > 0 ? clamp(o.g * HULL_SOLID, 0, 1) : 0;
  return o;
}
// THE POWERS' MARKS (sky/skyGlsl.js SKY_DIST). A gap is a signed distance sd (m, under nought
// inside it): the cloud is g = min(g, sd / RIM_G), so the surface is found exactly on a cut's face
// and the edge's ramp there is the one a heap's outline has. Inside a gap no cloud can stand nearer
// than its wall (-sd away), so a step may go that far; where a swirl turns the pattern it changes
// faster, by its stretch, and the step is that much shorter (and never runs into a swirl's edge).
// [g, far] from the heap's g and far there, the gap's sd, the swirl's stretch and how far off it is.
export function hullMarkJS(g, far, sd, stretch = 1, near = 1e9, cap = 1e9) {
  far = Math.min(far / stretch, cap);
  if (near < far) far = Math.max(near, HULL.STEP_MIN);
  if (sd < 1e8 && sd / HULL.RIM_G < g) { const gs = sd / HULL.RIM_G; far = g > 0 ? -sd : Math.max(far, -sd); g = gs; }
  return [g, far];
}
// how solid the cloud is a little way inside its hull, for each unit of g
const HULL_SOLID = 1.6;
// the hull of an eaten heap stands where its body is e EAT / (1 + e EAT)
const hullEatAt = (e) => e * C.EAT / (1 + e * C.EAT);
// A heap's g where the noise reads n (its dome's height from nTop), the cover is c, at the height
// y in the layer, the lobes e eating at its edge: skyHeapAtT before its clamp, less the lobes' bite.
// the heap's mass by the coarse reading alone (the fine one at its mean): skyMassOf of it
export const hullCoarseJS = (low) => RISE_MEAN + (low - RISE_MEAN) * C.MASS_W / Math.hypot(C.MASS_W, 1 - C.MASS_W);
// The height of a heap's top for the surface (HULL's note on spires): the rule's dome, its rise
// spread over more of the noise the deeper the heap is, so that a top climbs no faster across
// the country than a heap TOP_REF m deep does.
export const hullTopKJS = (n, k, c, depth) => (C.DOME_LO + (1 - C.DOME_LO) * sstep(0, C.DOME_EDGE * Math.max(1, depth / HULL.TOP_REF), n - (1 - k) * C.CUT)) * (1 - C.DOME_COVER + C.DOME_COVER * c);
export function hullHeapJS(n, nTop, c, y, e, depth = 0, nc = n) {
  const k = skyCarveJS(c), top = hullTopKJS(nTop, k, c, depth);
  // (toward its top a heap is cut from the coarse reading: the fine one, cut where the top thins the cloud to nothing, is needles)
  n += (nc - n) * HULL.TOP_SMOOTH * sstep(top - 2 * C.CROWN, top - 0.5 * C.CROWN, y);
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
    const yd = y + climb * d, top = hullTopKJS(nTop + d / HULL.STEP_NT, k, c, depth);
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
//   veil: null, or { k: how fast a sheet's cloud takes light out (1/m), z: [the distances at which the sheets' slices begin] }
export function hullSightJS(c, o, dir, a, b, px, count = null, budget = HULL.STEPS, veil = null) {
  const pa = [o[0] + dir[0] * a, o[1] + dir[1] * a, o[2] + dir[2] * a], ra = Math.hypot(pa[0], pa[1], pa[2]);
  const sinE = (dir[0] * pa[0] + dir[1] * pa[1] + dir[2] * pa[2]) / ra;
  const at = (t) => { const r = hullLowJS(c.maps, c.noise, c.u, [o[0] + dir[0] * t, o[1] + dir[1] * t, o[2] + dir[2] * t], true, c.reach, t, null, sinE); if (count) count.reads += r.reads; return r; };
  const out = [0, 0, 0, 0];
  let t = a, prev = a, steps = 0, through = 1, cutThrough = 1, veilMost = 0;
  // (the sheet passed through since the slice the place stands in began: tau; and before the last step: tauPrev, dPrev)
  let tau = 0, tauPrev = 0, dPrev = 0;
  const sheetD = (m) => (veil && m.yL > 0 && m.yL < m.share * (C.SHEET_TOP + 0.5 * C.SHEET_LUMP) ? HULL.VEIL_D * sstep(C.SHEET_BODY0, C.SHEET_BODY1, m.sheet) : 0);
  const pass = (m, from, to) => {            // a step from `from` to `to` through the sheet as it is at `from`
    const d = sheetD(m);
    tauPrev = tau; dPrev = d;
    let t0 = from;
    if (veil) for (const z of veil.z) if (from < z && to >= z) { tau = 0; tauPrev = 0; t0 = z; }
    tau += veil ? veil.k * d * (to - t0) : 0;
  };
  for (let hit = 0; hit < HULL.HITS; hit++) {
    let found = false;
    for (; steps < budget && t < b; steps++) {
      const m = at(t);
      if (m.g > 0) { found = true; break; }
      const dt = hullStepJS(m, t, px, sinE);
      pass(m, t, t + dt);
      prev = t; t += dt;
    }
    if (!found) break;
    let lo = prev, hi = t;
    for (let k = 0; k < HULL.HALVINGS; k++) { const mid = 0.5 * (lo + hi); if (at(mid).g > 0) hi = mid; else lo = mid; }
    const th = hi, deep = clamp(HULL.RIM_PX * px * th, HULL.RIM_MIN, HULL.RIM_MAX);
    // (the last step went past the hull: of the sheet in it, only what stands before the hull)
    let zLast = prev;
    if (veil) for (const z of veil.z) if (prev < z && th >= z) zLast = z;
    const V = veil ? 1 - Math.exp(-((zLast > prev ? 0 : tauPrev) + veil.k * dPrev * (th - zLast))) : 0;
    // how far inside the heap's outline the line passes (HULL's note on the edge)
    let most = 0, tin = th;
    for (let k = 0; k < HULL.RIM_LOOKS; k++) { tin += deep; const g = at(tin).g; if (g <= 0) break; if (g > most) most = g; if (most * HULL.RIM_G >= deep) break; }
    const alpha = sstep(0, 1, most * HULL.RIM_G / deep);
    const h = at(th), ps = [o[0] + dir[0] * th, o[1] + dir[1] * th, o[2] + dir[2] * th];
    const look = (k) => { const r = hullLowJS(c.maps, c.noise, c.u, [ps[0] + c.sun[0] * k, ps[1] + c.sun[1] * k, ps[2] + c.sun[2] * k], false, c.reach, th, h); if (count) count.reads += r.reads; return hullSolidJS(r.g); };
    const s = hullSunwardJS(h.yT, look(-HULL.LOOK), look(HULL.LOOK), h.inn);
    out[0] += through * alpha * s; out[1] += through * alpha * h.yT; out[2] += through * alpha * th;
    if (count?.trace) count.trace.push({ th, alpha, deep, most, steps, veil: V });
    through *= 1 - alpha; cutThrough *= 1 - sstep(HULL.CUT0, HULL.CUT1, alpha) * (1 - V);
    if (V > veilMost) veilMost = V;
    if (through < 0.05) break;
    // (on behind the hull: the sheet goes on being added up from there)
    tau = -Math.log(Math.max(1 - V, 1e-6)); tauPrev = tau; dPrev = 0;
    prev = tin; t = prev;
  }
  // (with a deck's veil in front of a hull: the number the clean cut turns back into what is left of it)
  // (and where no hull was found at all, nothing: a line of sight with nought for its place must hold nought for its ramp,
  // or read between it and a neighbour with a hull the place comes out nearer than either)
  const raw = 1 - through, al = raw > 1e-4 ? raw + (hullUncutJS(1 - cutThrough) - raw) * sstep(0, HULL.VEIL_IN, veilMost) : 0;
  if (raw > 1e-6) { const k = al / raw; out[0] *= k; out[1] *= k; out[2] *= k; }
  through = 1 - al;
  out[3] = 1 - through;
  if (count) count.steps += steps;
  return out;
}

// What the small picture must hold for the clean cut (smoothstep CUT0..CUT1) to give back x.
export const hullUncutJS = (x) => HULL.CUT0 + (HULL.CUT1 - HULL.CUT0) * (0.5 - Math.sin(Math.asin(1 - 2 * clamp(x, 0, 1)) / 3));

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
// Returns { base, baseHi, top } (m over the sea) and sheet (the most sheet cover any texel holds),
// or null where no texel holds low cloud.
// rings (optional): { alt: the eye's height over the sea (m), z: the distances from the eye at
// which the sheets' slices begin and end, go: how far the eye may go before this is asked again
// (m), wet: [] } — wet[j] is set where a texel's sheet can stand between z[j] and z[j + 1] from
// the eye: its slab's nearest and farthest points, with a texel's diagonal to spare across (read
// between four texels, a place has a sheet only if one of the four has) and `go` across and up
// and down. A slice no sheet can stand in is neither marched nor laid. rings.rain ([]; optional):
// the same for the rain falling from a base to the ground, where the snapshot's B map says it rains.
export const RING_SHEET = 3, RING_RAIN = 4;
export function hullBoundsJS(snaps, lat, lon, span, R, rings = null) {
  let lo = 255, hi = 0, heap = 0, thick = 0, any = false, sheet = 0;
  const sl = Math.sin(lat), cl = Math.cos(lat);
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
      // (RING_RAIN: the byte of 0.05 mm/h, under which the volume draws no deck's rain at all: cloudVolume.js, rainNear)
      const wetB = rings && rings.rain && sn.B ? sn.B[o + 2] >= RING_RAIN : false;
      if (rings && (sh >= RING_SHEET || wetB)) {
        const la = (0.5 - (j + 0.5) / H) * Math.PI, lo2 = (i + 0.5) / W * TWO_PI;
        const d = R * Math.acos(clamp(sl * Math.sin(la) + cl * Math.cos(la) * Math.cos(lo2 - lon), -1, 1));
        const bs = b * ENC.BASE_STEP, tp = bs + sn.A[o + 3] * ENC.THICK_STEP * (C.SHEET_TOP + C.SHEET_LUMP), al = rings.alt;
        const ringD = Math.hypot(Math.PI * R / H, TWO_PI * R * cl / W) + rings.go, ringH = rings.go + 50;
        if (sh >= RING_SHEET) {
          const hmin = Math.max(0, (al < bs ? bs - al : al > tp ? al - tp : 0) - ringH), hmax = Math.max(Math.abs(al - bs), Math.abs(al - tp)) + ringH;
          const smin = Math.hypot(Math.max(0, d - ringD), hmin), smax = Math.hypot(d + ringD, hmax);
          for (let k = 0; k + 1 < rings.z.length; k++) if (smax > rings.z[k] && smin < rings.z[k + 1]) rings.wet[k] = true;
        }
        // (the rain of a deck: from its base down to the ground)
        if (wetB) {
          const hmin = Math.max(0, al - bs - ringH), hmax = Math.max(al, Math.abs(al - bs)) + ringH;
          const smin = Math.hypot(Math.max(0, d - ringD), hmin), smax = Math.hypot(d + ringD, hmax);
          for (let k = 0; k + 1 < rings.z.length; k++) if (smax > rings.z[k] && smin < rings.z[k + 1]) rings.rain[k] = true;
        }
      }
    }
  }
  if (!any) return null;
  const depth = Math.max(thick * ENC.THICK_STEP, SKY_V0.HEAP_DEPTH + SKY_V0.HEAP_DEPTH_FULL * heap / 255);
  return { base: lo * ENC.BASE_STEP, baseHi: hi * ENC.BASE_STEP, top: hi * ENC.BASE_STEP + depth, sheet: sheet / 255 };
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
float gHullY;                  // the height in the HEAP's own depth (skyGlsl.js, skyHeapYK)
float gHullYL;                 // the height in the layer (a sheet goes by it)
float gHullShare;
float gHullCover;
float gHullSheet;
float gHullDepth;
float gHullGap;
float gHullFar;      // m a line of sight may go from the place before it can meet cloud (hullFar)
float gHullSinE;     // the sine of the line of sight's climb (set by hullSight)
float gHullTop;      // the height of the heap's top over the place hullHeap last asked about (0..1 of the heap's depth)
float gHullIn;       // how far inside its heap's outline the place's column stands (the body's measure, whatever the height)
bool gHullNone;
// (HULL's note on spires: hullTopKJS, hullCoarseJS)
float hullTopK(float n, float k, float c, float depth) {
  return mix(${glf(C.DOME_LO)}, 1.0, smoothstep(0.0, ${glf(C.DOME_EDGE)} * max(1.0, depth * ${glf(1 / HULL.TOP_REF)}), n - (1.0 - k) * ${glf(C.CUT)})) * (1.0 - ${glf(C.DOME_COVER)} + ${glf(C.DOME_COVER)} * c);
}
float hullCoarse(float low) { return ${glf(RISE_MEAN)} + (low - ${glf(RISE_MEAN)}) * ${glf(C.MASS_W / Math.hypot(C.MASS_W, 1 - C.MASS_W))}; }
float hullHeap(float n, float nTop, float c, float y, float e, float depth, float nc) {
  float k = skyCarve(c), top = hullTopK(nTop, k, c, depth);
  gHullTop = top;
  n += (nc - n) * ${glf(HULL.TOP_SMOOTH)} * smoothstep(top - ${glf(2 * C.CROWN)}, top - ${glf(0.5 * C.CROWN)}, y);
  float profile = smoothstep(0.0, ${glf(C.FOOT)}, y) * (1.0 - smoothstep(top - ${glf(C.CROWN)}, top, y));
  float du = (n * profile - (1.0 - k) * ${glf(C.CUT)}) / max(k * ${glf(C.CUT)} + ${glf(C.FLOOR)}, ${glf(C.FLOOR_MIN)}) * ${glf(C.GAIN)};
  return du - e * ${glf(C.EAT)} * (1.0 - min(du, 1.0));
}
// how far a line of sight may go from a place that is not cloud before it can meet any (hullFarJS)
float hullFar(float n, float nTop, float c, float y, float depth, float sinE) {
  float k = skyCarve(c), cut = (1.0 - k) * ${glf(C.CUT)}, climb = sinE / depth;
  float far = 0.0, d = ${glf(HULL.FAR0)};
  for (int i = 0; i < ${HULL.FAR_TRIES}; i++) {
    float yd = y + climb * d, top = hullTopK(nTop + d * ${glf(1 / HULL.STEP_NT)}, k, c, depth);
    if ((n + d * ${glf(1 / HULL.STEP_N)}) * smoothstep(0.0, ${glf(C.FOOT)}, yd) * (1.0 - smoothstep(top - ${glf(C.CROWN)}, top, yd)) >= cut) break;
    far = d; d *= 2.0;
  }
  return far;
}
// by how much the pattern point q (radius r, height y in the layer) is cloud, where the field is
// as hullAt last found it
float hullG(vec3 q, float r, float y, bool fine) {
  if (y <= 0.0 || y >= 1.0) return -4.0;
  // (the powers' marks, those this line of sight passes near: hullMarkJS)
  bool marks = gSkyMask > 0.0 && skyDistOn();
  float sd = 1e9;
  if (marks) { sd = skyGapSD(q / uCloud.z); q = skySwirl(q, uCloud.z); }
  vec3 qf = skyFormQ(q, normalize(q), gHullShare, uSkyLow.y * uCloud.z);
  float low = skyMassLow(tCloudNoise, qf);
  vec2 n = skyMassOf(skyLowNoise2(tCloudNoise, qf, r, uCloudRise.x), low);
  float nc = hullCoarse(low), nTop = mix(nc, low, ${glf(C.TOP_LOW)});
  float g = hullHeap(n.x, nTop, gHullCover, y, fine ? n.y : 0.0, gHullDepth, nc);
  // (the heaps alone: a sheet is not the surface's, HULL's note on the deck)
  gHullFar = g > 0.0 ? 0.0 : hullFar(max(n.x, nc), nTop, gHullCover, y, gHullDepth, gHullSinE);
  if (marks) {
    gHullFar = min(gHullFar / gSkyStretch, gSkyCap);
    if (gSkyNear < gHullFar) gHullFar = max(gSkyNear, ${glf(HULL.STEP_MIN)});
    if (sd < 1e8 && sd * ${glf(1 / HULL.RIM_G)} < g) { gHullFar = g > 0.0 ? -sd : max(gHullFar, -sd); g = sd * ${glf(1 / HULL.RIM_G)}; }
  }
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
  gHullYL = (r - uSkyLow.y - Lf.z) / gHullDepth;
  float yk = skyHeapYK(gHullDepth, Lf.x);
  gHullY = gHullYL * yk; gHullDepth /= yk;
  gHullNone = gHullCover < 0.01; gHullGap = 0.0;
  if (gHullNone) return -4.0;
  if (gHullY <= 0.0 || gHullY >= 1.0) { gHullGap = (gHullY <= 0.0 ? -gHullY : gHullY - 1.0) * gHullDepth; return -4.0; }
  // (a deck's veil in front of a heap is not there in one of the powers' gaps: hullSheetD)
  if (gSkyMask > 0.0 && skyKeepN() > 0) gHullSheet *= skyKeepL(q / uCloud.z);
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
float hullUncut(float x) { return ${glf(HULL.CUT0)} + ${glf(HULL.CUT1 - HULL.CUT0)} * (0.5 - sin(asin(1.0 - 2.0 * clamp(x, 0.0, 1.0)) / 3.0)); }
// how solid the sheet is at the place hullAt last asked about, for the veil it lays over a heap behind it (HULL's note)
float hullSheetD() {
  return gHullYL > 0.0 && gHullYL < gHullShare * ${glf(C.SHEET_TOP + 0.5 * C.SHEET_LUMP)} ? ${glf(HULL.VEIL_D)} * smoothstep(${glf(C.SHEET_BODY0)}, ${glf(C.SHEET_BODY1)}, gHullSheet) : 0.0;
}
// veil: x how fast a sheet's cloud takes light out (1/m; 0: no sheet within reach, none is added up), y and z the distances at which the sheets' second and third slices begin
vec4 hullSight(vec3 o, vec3 dir, vec3 oQ, vec3 dQ, vec3 sunQ, vec3 sun, float a, float b, float px, float budget, vec3 veil) {
  float sumS = 0.0, sumY = 0.0, sumT = 0.0;
  float t = a, prev = a, through = 1.0, cutThrough = 1.0, veilMost = 0.0;
  float tau = 0.0, tauPrev = 0.0, dPrev = 0.0;
  float sinE = dot(dir, normalize(o + dir * a));
  gHullSinE = sinE;
  int steps = 0;
  for (int hit = 0; hit < ${HULL.HITS}; hit++) {
    bool found = false;
    for (int i = 0; i < ${2 * HULL.STEPS}; i++) {
      if (float(steps) >= budget || t >= b) break;
      steps++; gHullSteps += 1.0;
      float g = hullAt(o + dir * t, (oQ + dQ * t) * uCloud.z, t, true);
      if (g > 0.0) { found = true; break; }
      float dt = hullStep(g, t, px, sinE), to = t + dt, from = t;
      // (the sheet passed through, since the slice the place stands in began)
      float d = veil.x > 0.0 ? hullSheetD() : 0.0;
      tauPrev = tau; dPrev = d;
      if (from < veil.y && to >= veil.y) { tau = 0.0; tauPrev = 0.0; from = veil.y; }
      if (t < veil.z && to >= veil.z) { tau = 0.0; tauPrev = 0.0; from = veil.z; }
      tau += veil.x * d * (to - from);
      prev = t; t = to;
    }
    if (!found) break;
    float lo = prev, hi = t;
    for (int k = 0; k < ${HULL.HALVINGS}; k++) {
      float mid = 0.5 * (lo + hi);
      if (hullAt(o + dir * mid, (oQ + dQ * mid) * uCloud.z, mid, true) > 0.0) hi = mid; else lo = mid;
    }
    float th = hi, tin = th;
    // (the last step went past the hull: of the sheet in it, only what stands before the hull)
    float zLast = prev;
    if (prev < veil.y && th >= veil.y) zLast = veil.y;
    if (prev < veil.z && th >= veil.z) zLast = veil.z;
    float V = veil.x > 0.0 ? 1.0 - exp(-((zLast > prev ? 0.0 : tauPrev) + veil.x * dPrev * (th - zLast))) : 0.0;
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
    float yh = gHullY, yT = yh / max(gHullTop, ${glf(HULL.TOP_MIN)}) * ${glf(HULL.TOP_TONE)};
    float toward = hullSolid(hullG(q + dq, r + ${glf(HULL.LOOK)} * mu0, yh + dy, false));
    float away = hullSolid(hullG(q - dq, r - ${glf(HULL.LOOK)} * mu0, yh - dy, false));
    float w = through * alpha;
    sumS += w * hullSunward(yT, away, toward, inn); sumY += w * yT; sumT += w * th;
    through *= 1.0 - alpha;
    cutThrough *= 1.0 - smoothstep(${glf(HULL.CUT0)}, ${glf(HULL.CUT1)}, alpha) * (1.0 - V);
    veilMost = max(veilMost, V);
    if (through < 0.05) break;
    tau = -log(max(1.0 - V, 1e-6)); tauPrev = tau; dPrev = 0.0;
    prev = tin; t = prev;
  }
  // (with a deck's veil in front of a hull: the number the clean cut turns back into what is left of it)
  float raw = 1.0 - through, al = raw > 1e-4 ? mix(raw, hullUncut(1.0 - cutThrough), smoothstep(0.0, ${glf(HULL.VEIL_IN)}, veilMost)) : 0.0;
  float k = raw > 1e-6 ? al / raw : 0.0;
  return vec4(sumS * k, sumY * k, sumT * k, al);
}`;

// WHERE A SLICE OF THE SHEETS STANDS on a line of sight (cloudVolume.js lays each of the three
// slices behind the surface's tile as a sheet bent to this distance, corner by corner of a grid
// over the view: SHEET_BENT_VERT there says why). BENT_LOOKS looks through the slice, a to b
// metres from the eye. Each look that stands in a deck's slab takes the deck's body there over
// the look's length (BENT_K a metre), and the rain under a base takes a little (BENT_KR): what a
// look hides of what is behind it. The distance is the MEAN PLACE OF WHAT IS SEEN: each look's
// place by the share of the line of sight it takes, after the looks in front of it (a solid deck
// is seen where it begins, the near edge of its first look; a veil at its middle). So a faint
// veil 3 km off does not bring a solid deck 6 km off forward over the ridge between them, and
// nothing in the rule switches: the distance moves smoothly as the eye and the weather do (its
// first form took the first look whose sum passed a mark, and jumped three looks' lengths in
// five metres of flight where a near veil thinned: a sheet that did that would pop over a
// ridge). With nothing met, the slice's beginning, as the sheet was always laid.
// THE SLAB'S EDGES ARE EASED BY THE DECK, NOT BY THE LOOK ALONE (2026-12-02). The laid distance is the
// mean place of what the looks see; where a look stands on the slab's edge its share changes as fast as
// the edge moves under the eye, and the mean swings toward it by the whole distance to the other looks.
// The field's maps are 1.5 km a texel: a deck's thickness rose 5 m and its base 0.2 m for each metre of
// flight, and a grazing look's share swung the laid distance by 100 m a metre (heap-hull-test, seeded
// 1..8: four of eight over 0.2 of a look in 5 m). So the top's ramp is as wide as 0.65 of the deck is
// deep (BENT_TOP), and the base's three margins wide, reaching two margins up INTO the deck and one
// under it as before (BENT_BASE_W): wider below, the stand was laid where only rain was. And a deck's
// share goes WITH its cover: through 1 - exp(-w) a cover of a tenth hid a look as wholly as a solid deck,
// and the slab's depth fell from all of it to nothing over the first tenth of the cover (a cliff 5 m high
// for each metre of flight); now the share is the deck's body times the look's own, and the slab is the
// deck's whole depth wherever there is any (the body decides how much of it counts).
export const BENT_LOOKS = 8, BENT_MARGIN = 25, BENT_RAIN = 0.2, BENT_K = 0.02, BENT_KR = 1 / 6000, BENT_EASE = 0.12;
export const BENT_TOP = 0.65, BENT_BASE_W = 3;
// (seen: if given, seen.a is set to how much of the line of sight the slice's sheets and rain take)
export function sheetStandJS(maps, R, o, dir, a, b, rainOn, seen = null) {
  const len = b - a, half = 0.5 * len / BENT_LOOKS;
  let through = 1, sum = 0, sumT = 0;
  for (let i = 0; i < BENT_LOOKS; i++) {
    const tt = a + len * (i + 0.5) / BENT_LOOKS, p = [o[0] + dir[0] * tt, o[1] + dir[1] * tt, o[2] + dir[2] * tt];
    const rr = Math.hypot(p[0], p[1], p[2]), up = [p[0] / rr, p[1] / rr, p[2] / rr], hh = rr - R;
    const A = readMap(maps.A, up), sheet = A[1], bs = A[2] * 255 * ENC.BASE_STEP;
    const margin = half * (Math.abs(dir[0] * up[0] + dir[1] * up[1] + dir[2] * up[2]) + BENT_EASE) + BENT_MARGIN;
    const deep = A[3] * 255 * ENC.THICK_STEP * (C.SHEET_TOP + C.SHEET_LUMP);
    // (in the slab, its edges eased over the margin)
    const mt = margin + BENT_TOP * deep, inSlab = clamp((hh - (bs - margin)) / (BENT_BASE_W * margin), 0, 1) * clamp((bs + deep + mt - hh) / mt, 0, 1);
    const body = sstep(C.SHEET_BODY0, C.SHEET_BODY1, sheet), w = 2 * half * BENT_K;
    const wr = rainOn ? clamp((Math.pow(2, readMap(maps.B, up)[2] * 255 / ENC.RAIN_K) - 1) / BENT_RAIN, 0, 1) * clamp((bs - hh) / 100, 0, 1) * 2 * half * BENT_KR : 0;
    // (what the deck hides goes by how far into its slab the look stands, not by the deck's own
    // thickness times that: a deck is so solid that the least touch of its slab hid everything, and
    // the distance slid a look's length for a metre of the base's)
    const solid = body * (1 - Math.exp(-w)) * inSlab, keep = (1 - solid) * Math.exp(-wr), c = through * (1 - keep);
    // (a look that only just touches a deck's slab meets it at the look's far end, one well inside at its near end)
    sum += c; sumT += c * (tt + half * (1 - 2 * inSlab) * solid);
    through *= keep;
  }
  if (seen) seen.a = sum;
  return clamp(a + (sumT / Math.max(sum, 1e-6) - a) * sstep(0, 0.01, sum), a, b);
}
// (needs the field's decoders, weather/sky/format.js FIELD_GLSL, and its maps tWxA and tWxB)
export const SHEET_STAND_GLSL = /* glsl */`
float sheetStand(vec3 o, vec3 dir, float a, float b, float R, bool rainOn) {
  float len = b - a, hf = 0.5 * len / ${glf(BENT_LOOKS)}, through = 1.0, sum = 0.0, sumT = 0.0;
  for (int i = 0; i < ${BENT_LOOKS}; i++) {
    float tt = a + len * (float(i) + 0.5) / ${glf(BENT_LOOKS)};
    vec3 pp = o + dir * tt;
    float rr = length(pp), hh = rr - R;
    vec3 up = pp / rr;
    vec4 A = wxRead(tWxA, up);
    float bs = wxBase(A), margin = hf * (abs(dot(dir, up)) + ${glf(BENT_EASE)}) + ${glf(BENT_MARGIN)};
    float deep = wxThick(A) * ${glf(C.SHEET_TOP + C.SHEET_LUMP)};
    float mt = margin + ${glf(BENT_TOP)} * deep;
    float inSlab = clamp((hh - (bs - margin)) / (${glf(BENT_BASE_W)} * margin), 0.0, 1.0) * clamp((bs + deep + mt - hh) / mt, 0.0, 1.0);
    float body = smoothstep(${glf(C.SHEET_BODY0)}, ${glf(C.SHEET_BODY1)}, wxSheet(A)), w = 2.0 * hf * ${glf(BENT_K)};
    float wr = rainOn ? clamp(wxRain(wxRead(tWxB, up)) / ${glf(BENT_RAIN)}, 0.0, 1.0) * clamp((bs - hh) / 100.0, 0.0, 1.0) * 2.0 * hf * ${glf(BENT_KR)} : 0.0;
    float solid = body * (1.0 - exp(-w)) * inSlab, keep = (1.0 - solid) * exp(-wr), c = through * (1.0 - keep);
    sum += c; sumT += c * (tt + hf * (1.0 - 2.0 * inSlab) * solid);
    through *= keep;
  }
  return clamp(a + (sumT / max(sum, 1e-6) - a) * smoothstep(0.0, 0.01, sum), a, b);
}`;
