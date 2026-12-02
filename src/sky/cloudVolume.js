// Clouds with depth: the cloud near the traveller, drawn as a volume that can be flown into,
// through and out of, and the storm cells wherever they stand, near or far.
//
// WHERE THE CLOUD IS. From the sky's field (src/sky/skyField.js, made by the weather model):
// one read of its map A at every step gives the heap cover, the sheet cover, the base and the
// sheet's thickness AT THAT PLACE, so the base stands over the country by rule and nothing of
// the cloud depends on where the traveller is or looks. (It once stood a fixed height over the
// ground smoothed round the traveller: the whole sky's base shifted by up to 51 m per 100 m
// flown, and its shadows slid over the land as one moved.) The 3-D noise carves the cover into
// heaps and decks by the shared forms of sky/skyGlsl.js, read where the low layer's pattern
// stands still (the steering, weather/sky/steer.js), so the clouds go with that day's wind and
// the masses rise and fade in place, drawn or not, on the game clock.
// A world whose weather has no field (none yet made) keeps the rule as it was: the day's cloud
// map and fair-weather fields, over the country under the traveller. That path goes when every
// world has a field.
//
// WHAT IS DRAWN, each frame:
//   1. Before the main picture is begun, a small picture is marched: eight of them side by side
//      (a quarter of the view each way), one for each slice of DISTANCE FROM THE EYE (0 to
//      300 m, to 900 m, to 2.4 km, to 5 km, to 9 km, to the reach of 16 km; then 16 to 40 km
//      and 40 to 200 km, which hold storm cells alone and are marched only while a cell stands
//      out there). Every pixel's ray is followed through the cloud that lies in its slice, the
//      light and what it lets through added up along it; a second small pass takes the grain
//      out of it, and a third gathers all the cloud along each line of sight (the clean edge is
//      cut by that, so a cloud cannot change its outline as a slice boundary passes through it).
//   2. In the main picture: the two far slices first, laid with each pixel's own distance as its
//      depth (so a ridge in front hides a storm behind it, and a near-solid core writes depth,
//      so the shells and the far heaps behind it are hidden); then, after the ground and the
//      shells, the six near slices from the farthest to the nearest, each a curved sheet at the
//      distance where its slice begins.
//
// THE HEAPS AS A SURFACE (sky/heapHull.js; a world with a field). Beyond 900 m a heap is not
// marched: a march adds up haze, and its steps land inside the mass, where the question "is this
// the side turned to the Sun" has no answer (one tone), at a depth that differs from pixel to
// pixel (grain, and three smoothings to hide it). The third slice's picture holds, from 900 m to
// the reach, where each line of sight ENTERS the cloud: which way the hull faces there, how high
// in the heap, how far off, and how far inside the heap's outline the line passes. It is laid
// once, before the two nearest slices: the edge and the turn between the two tones cut at the
// screen's own pixels, the place lit by the tones the march uses, each pixel at its own depth.
// The three slices behind it hold the sheets, the storm cells and the rain of that stretch,
// marched as they were and laid as sheets by distance, the surface laid between them by its own
// distance (a deck is the field's shape, not the noise's, and rain has no one depth; with none of
// the three within reach they are empty). The two nearest slices are marched still (one flies into
// the cloud) and take the hull's tone where a ray enters. ?debug=heapsmarch: all of it as it was.
//
// Nothing reads the main picture's depth and nothing leaves the picture in the middle of it.
// (The first form did both: on the test phone every world then ran at a quarter of its frame
// rate, at any resolution.)
//
// A STORM CELL is an exact shape from the cell list (weather/sky/cellShape.js: one rule for the
// march, the shade pass, the rain and the model), marched by the same function in the near
// slices and in the two far ones, so the hand-over at 16 km cannot pop. Its noise boils in the
// cell's own moving frame, its sunlight is the exact chord toward the Sun through the tower, its
// base is slate-indigo, and up to two flashes light it from inside (setBolts, package D's).
//
// RAIN comes out of the cloud above: below a raining base each ray crosses the shafts once (the
// cells' exact chords, and the field's rain under decks), grey-blue with a silver glow toward a
// low Sun, fading out within 600 m of the eye where package D's streaks take over.
//
// Light: the Sun through the air to the cloud, then through the cloud itself (a short look
// toward the Sun at every step, an exact chord in a cell), brightest at the edges facing it; the
// sky from all round; the mid and high layers' shade read once a ray; the air between the cloud
// and the eye.
import * as THREE from 'three';
import { LIGHTING_PARS, lightingUniforms } from '../render/lightingGlsl.js';
import { atmosphereDefines } from '../atmosphere/atmosphere.js';
import { G } from '../render/globals.js';
import { FAIR_GLSL, SKY_FIELD_GLSL, SKY_FIELD_UNIFORMS_GLSL, SKY_UNIFORMS, CLOUD_RULE, SKY_POWER_GLSL, SKY_DIST } from './skyGlsl.js';
import { CELL_GLSL, ANVIL_GLSL, CELL_MAX, ANVIL_MAX } from '../weather/sky/cellShape.js';
import { makeSkyAt, FIELD_GLSL } from '../weather/sky/format.js';
import { CLOUD_LOOK, CLOUD_TONE_GLSL, SHAFT_STREAK_GLSL } from './cloudLook.js';
import { HULL, HULL_GLSL, hullBoundsJS, SHEET_STAND_GLSL } from './heapHull.js';

// (the numbers of the look: sky/cloudLook.js, shared with the far shell)
export { CLOUD_LOOK } from './cloudLook.js';
const K = CLOUD_LOOK;
const glf = (x) => { const s = String(x); return /[.eE]/.test(s) ? s : s + '.0'; };
const CELL_WIDE = 6000;     // m: no part of a storm cell, its anvil's foot or its rain is farther than this from its centre
const PLACE_GO = 300;       // m the traveller goes before place() asks the field about the cloud within reach again
const SHEET_LOOK = 1500;    // m between the looks that ask the field where the sheets are on a ray, before those slices march them

const VERT = /* glsl */`
out vec2 vUv;
void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

// What the march, the far lay and the near lay all need to know about the slices: which tile of
// the small picture a slice is drawn in (down a column first, so that the six near slices fill
// the first three columns and the two far ones the fourth: with no storm out there the fourth
// column is neither marched nor read, and the target is used in part as it was).
const SLICE_GLSL = /* glsl */`
vec2 cloudTile(float s) { return vec2(floor(s / float(ROWS)), mod(s, float(ROWS))); }
int cloudSliceAt(vec2 cellf) { return min(int(cellf.y), ROWS - 1) + ROWS * min(int(cellf.x), COLS - 1); }`;

// THE LOW CLOUD IN A STORM'S SHADOW (the storm's look). A heap under an anvil, or behind a tower
// from the Sun, was lit as a heap in the open: seen from above, white heaps stood all over the
// storm's shadow on the land. The share of the Sun a place of the LAYER'S cloud keeps: every
// tower's exact chord toward the Sun and a few looks through every anvil's slab (the shade
// atlas's own two rules, sky/cloudShade.js shadeCells and shadeAnvils; never asked for a
// tower's own cloud, which has its own depth).
const STORM_SHADOW_GLSL = /* glsl */`
${CELL_GLSL}
${ANVIL_GLSL}
float stormSunLeft(vec3 P, vec3 toSun) {
  float tau = 0.0;
  for (int k = 0; k < CELL_MAX; k++) {
    if (k >= uCellCount) break;
    tau += cellLight(k, P, toSun) / ${glf(K.STORM_CAST_CELL)};
  }
  for (int k = 0; k < ${ANVIL_MAX}; k++) {
    if (k >= uAnvilCount) break;
    vec2 ch = anvilChord(k, P, toSun);
    if (ch.y <= ch.x) continue;
    float ds = (ch.y - ch.x) / 3.0;
    for (int i = 0; i < 3; i++) tau += anvilDensity(k, P + toSun * (ch.x + (float(i) + 0.5) * ds)) * ds / ${glf(K.STORM_CAST_ANVIL)};
  }
  return exp(-tau);
}`;

const MARCH = /* glsl */`
${LIGHTING_PARS}
precision highp sampler3D;
${SKY_FIELD_UNIFORMS_GLSL}
uniform sampler2D tCloudMap;   // (no field: the day's cloud map, the rule as it was)
uniform vec4 uCloud;           // x cover, y longitude shift of the map (turns), z 1 / noise scale (1/m), w the reach (m)
uniform vec4 uLayer;           // x the lowest base in reach (m, radius), y the depth to the highest top (m), z steps in a near slice, w steps in a far one
uniform vec3 uCamRight, uCamUp, uCamFwd;
uniform vec4 uProj;            // x tan(half the vertical view angle), y aspect, z near, w far
uniform float uSliceZ[SLICES + 1];   // where each slice of the distance from the eye begins and ends (m)
uniform int uSliceCount;       // how many slices are marched (6, or 8 with a storm beyond the reach)
uniform float uDense;          // how solid the cloud is, against the plain measure
uniform float uStorm;          // (no field: how much of a storm this is, from the world's weather)
uniform float uFieldK;         // (no field: the world's radius in units of the fair-weather field's noise)
uniform vec2 uFair;            // (no field: x the fair-weather cover, y how far round the eye the cloud is thinned (m))
uniform float uLayerOn;        // 0 at the governor's last step: the field's own heaps and decks go to the far shell and only the storm cells are marched
uniform vec4 uBolt[BOLTS];     // flashes inside the cloud: xyz where (from the camera, m), w how bright
uniform vec4 uShaft;           // x 0 no rain shafts, 1 the cells' alone, 2 the field's rain as well; y 1 while they are thinned (the governor), z the streaks' phase (0..1), w the highest base in reach (m)
uniform float uShaftTop;       // m over the sea: the highest raining base in reach (nothing above it rains)
uniform float uStormLook;      // 1: the storm's own tones (cloudLook.js STORM_*), 0: as before
uniform float uCellZ[CELL_SLICES + 1];   // (the surface on) where the slices of the sheets, the storm cells and the rain between HULL.NEAR and the reach begin and end (m)
uniform vec4 uHull;            // x 1: beyond HULL.NEAR the layer's cloud is drawn as a surface (sky/heapHull.js), 0: marched as before; y a pixel of a slice's picture (radians); z the most steps a line of sight may take to find it; w 1 while a sheet stands within reach (the three slices behind the surface's then march the sheets)
in vec2 vUv;
layout(location = 0) out vec4 fragColor;
${SKY_FIELD_GLSL}
${SKY_POWER_GLSL}
${FAIR_GLSL}
${CELL_GLSL}
${STORM_SHADOW_GLSL}
${SLICE_GLSL}
${HULL_GLSL}
${CLOUD_TONE_GLSL}
${SHAFT_STREAK_GLSL}

// (no field: the cover at a place from the day's map, as the game drew it before)
float mapCover(vec3 up) {
  vec2 uv = vec2(atan(up.y, up.x) * 0.15915494 + uCloud.y, acos(clamp(up.z, -1.0, 1.0)) * 0.31830989);
  float m = skyTex2(tCloudMap, uv).r, lo = 1.0 - uCloud.x;
  float c = smoothstep(lo - 0.08, lo + 0.34, m);
  if (uFair.x > 0.0) c = max(c, fairCover(tCloudNoise, up, uFieldK, uFair.x, m));
  return c;
}
// Where the low layer's pattern stands still, in noise units, at the distance t along a ray
// whose camera and direction are camQ and dirQ in that pattern's axes (skyToLow of
// uCamPlanetPos and of the ray's direction: a turning is linear, so it is done once a ray).
// Read there, the cloud goes with the low wind at the day's speed (weather/sky/steer.js).
vec3 marchPattern(vec3 camQ, vec3 dirQ, float t) { return (camQ + dirQ * t) * uCloud.z; }
// How much cloud is at a place, where the cover is c and the height in the layer y (0..1): the
// shared forms of sky/skyGlsl.js (one rule with the far shell and the shade atlas). q is the
// place in the low pattern (noise units, marchPattern), r its distance from the world's centre.
// The masses rise through the layer as they go (skyLowNoise2: the lobes that eat at their edges
// come from the same read and rise with them), so a heap grows and fades in place.
// How much cloud of the LAYER is at the place q (the low pattern, noise units) whose radius is
// r: the heaps and the sheet cut from one read of the noise by the shared forms. cover and sheet
// are the field's two covers there, share the part of the layer's depth the sheet fills, y the
// height in the layer (0 base .. 1 top).
// (the rule itself is the shared one, sky/skyGlsl.js's skyLowAt: the far shell and the shade
// atlas cut the same cloud by it)
// (low: the great masses' own reading at the place, skyMassLow: read once a step and handed to
// the look toward the Sun as well, which is 280 m off and inside the same mass)
// (yk: skyHeapYK of the place, by which the height in the layer becomes the height in the heap)
float layerAt(vec3 q, float r, float cover, float sheet, float share, float y, float yk, bool fine, float low) {
  return skyLowAtLH(tCloudNoise, q, r, uCloudRise.x, cover, sheet, share, y, y * yk, fine, low);
}
// the heaps alone (no sheet), which is what the march read before the field: one call of it
float density(vec3 q, float r, float c, float y, bool fine) { return skyPlainAt(tCloudNoise, q, r, uCloudRise.x, c, y, fine); }

// ---- what a ray gathers (one pixel's running total, so the stretches can be marched in order)
float gT;                      // what the ray still lets through
vec3 gC;                       // the light it has gathered (premultiplied)
float gTMean, gWSum;           // its cloud's mean distance, weighted by what each step added
vec3 gSunC, gSkyC, gSkyDown;   // the Sun and the sky at the middle of the stretch
float gPhase, gMu0, gCs;       // the forward lobe, the Sun's height, the angle to the Sun
float gWisp;                   // the great soft patches seen inside a cloud
vec3 gCamQ, gDirQ, gSunQ;      // the ray in the low layer's own axes
vec3 gDir;                     // the ray
float gSigma;                  // how fast full cloud takes light out, per metre
float gSteps;                  // how many steps this ray took (the read count is against it)
float gStormSun;               // the share of the Sun the storm's towers and anvils leave the layer's cloud on this ray (stormSunLeft at its middle)

// The light of one step: lit (the share of the Sun that reaches it), skyK (the share of the
// sky's light, which a deep cloud shuts out as well), y (its height in its cloud), tint (its own
// colour), groundK (the light from the ground below, halved under a storm), sunTint (what the
// cloud has made of the Sun's own colour on the way to this place: a heap's shade side is lilac),
// glow (how much of the bright rim round the Sun this place takes: all of it where the Sun
// strikes, none in a heap's shade — with it, the shade side of a heap looked at toward the Sun
// was as bright as its lit side, and the heap one tone).
void cloudAdd(float d, float dt, float lit, vec3 sunTint, float glow, float skyK, float y, vec3 tint, float groundK, vec3 p, float t) {
  vec3 light = cloudLightOf(gSunC, gSkyC, gSkyDown, gPhase, lit, sunTint, glow, skyK, y, groundK);
  light *= tint;
  for (int b = 0; b < BOLTS; b++) {
    if (uBolt[b].w <= 0.0) continue;
    vec3 fb = gDir * t - uBolt[b].xyz;
    light += vec3(0.8, 0.88, 1.0) * (uBolt[b].w / (1.0 + dot(fb, fb) / (900.0 * 900.0)));
  }
  // (the powers' glows: a fire's light on the cloud over it, sky/powerSky.js)
  if (uSkyGlow[0].w > 0.0 || uSkyGlow[2].w > 0.0) light += skyGlowAt(gDir * t);
  float a = 1.0 - exp(-gSigma * d * dt);
  gC += gT * a * light;
  gTMean += t * gT * a; gWSum += gT * a;
  gT *= 1.0 - a;
}

// ---- the storm cells on this ray ---------------------------------------------------------------
// the two nearest cells whose hull this ray crosses inside [t0, t1]: their stretches
int gCellK[2];
vec2 gCellT[2];
int gCells;
// the cells whose RAIN this ray crosses: not the same two (a ray aimed at the rain passes under
// the cloud and meets no body), and found with the shaft's own chord where the stretch is worked out
int gShaftK[2];
int gShafts;
void cloudFindCells(vec3 o, vec3 dir, float t0, float t1) {
  gCells = 0;
  gCellK[0] = -1; gCellK[1] = -1; gCellT[0] = vec2(0.0); gCellT[1] = vec2(0.0);
  for (int k = 0; k < CELL_MAX; k++) {
    if (k >= uCellCount) break;
    vec2 c = cellChord(k, o, dir);
    c = vec2(max(c.x, t0), min(c.y, t1));
    if (c.y <= c.x) continue;
    // (nearest first: at most two, so a ray through a line of storms pays for two)
    if (gCells == 0) { gCellK[0] = k; gCellT[0] = c; gCells = 1; }
    else if (c.x < gCellT[0].x) { gCellK[1] = gCellK[0]; gCellT[1] = gCellT[0]; gCellK[0] = k; gCellT[0] = c; gCells = 2; }
    else if (gCells == 1 || c.x < gCellT[1].x) { gCellK[1] = k; gCellT[1] = c; gCells = 2; }
  }
}
vec3 gCellQ; float gCellB;      // (the storm's look) where the cell's noise was last read, and its broad reading there (the bulges)
// a cell a power made (sky/powerSky.js: the first slots): its own tint, and no gap of the powers cuts it
bool cloudPowerCell(int k) { return k < 4 && uSkyTint[k].w > 0.5; }
float gCellN;       // the cell's own noise where it was last asked (cloudCellDensity): the light takes its bulges from it
// how solid the cell k is at p, its hull eroded by its own noise, boiling in its own moving frame
float cloudCellDensity(int k, vec3 p) {
  float e = cellDensity(k, p);
  if (e <= 0.0) return 0.0;
  vec4 d = uCells[k * 5 + 4];                 // (core, age, seed, base)
  vec3 l = cellLocal(k, p);
  l.z -= ${glf(K.CELL_BOIL)} * d.y;           // (it boils upward through the tower as it lives)
  vec3 q = (l + vec3(d.z * 977.0)) * uCloud.z;
  vec2 n = skyTex3(tCloudNoise, q * 2.2).rg;
  // (and a broader reading of the same noise: with the fine one alone the hull moved in and out
  // by 300 m, and from 30 km the tower was a smooth pale dome with a clean outline. The two
  // together move it by up to a kilometre: bulges, as the heaps have.)
  float m = skyTex3(tCloudNoise, q * ${glf(K.CELL_LUMP_K)} + vec3(0.37, 0.11, 0.73)).r;
  gCellN = 0.55 * n.x + 0.45 * m;
  float eat = clamp(${glf(K.CELL_NOISE)} * (1.0 - n.x) + ${glf(K.CELL_LUMP)} * (1.0 - 2.0 * m) + 0.12 * (1.0 - n.y), 0.02, 0.93);
  float was = clamp((e - eat * (1.0 - e)) / max(1.0 - eat, 0.2), 0.0, 1.0);
  if (uStormLook <= 0.0) return was;
  // THE TOWER AS A MASS WITH LUMPS (the storm's look). Eaten as above, its hull moved in and out
  // by some 150 m on a radius of four kilometres: a smooth egg from any distance. A third,
  // broader reading of the noise (bulges half the tower's radius across) says how far in from
  // the cell's own hull the cloud begins, anywhere in its edge band: turrets standing out to the
  // hull, bays between them a kilometre deep, over the column and the dome alike. The cell's
  // hull (its chords, its shadow, its rain) is as it was: the cloud is never outside it.
  gCellQ = q;
  gCellB = skyTex3(tCloudNoise, q * ${glf(K.STORM_BULGE_K)} + vec3(0.61, 0.29, 0.47)).r;
  float thr = clamp(${glf(K.STORM_BULGE0)} + ${glf(K.STORM_BULGE)} * (0.5 - gCellB) + ${glf(K.STORM_BULGE_FINE)} * (0.5 - m) + 0.1 * (0.5 - n.x), 0.03, 0.9);
  return mix(was, smoothstep(thr, thr + ${glf(K.STORM_BULGE_SOFT)}, e), uStormLook);
}
// Which way the tower's own surface faces at p, against the Sun (1: turned to it, -1: away):
// the outward direction of its hull there (the column's, its dome's; its flat base faces down).
float cloudCellFacing(int k, vec3 p) {
  vec4 d = uCells[k * 5 + 3];
  vec3 l = cellLocal(k, p), ld = cellLocalDir(k, uSunDir);
  float r = uCells[k * 5 + 1].w, hd = cellDomeHeight(r, d.x), zd = d.x - hd;
  vec3 n = vec3(l.xy / (r * r), l.z > zd ? (l.z - zd) / (hd * hd) : 0.0);
  n.z -= (1.0 - smoothstep(0.0, 400.0, l.z)) * 2.0 / r;
  return dot(normalize(n + vec3(0.0, 0.0, 1e-12)), normalize(ld));
}
// the light of a cell's cloud at p: the exact chord toward the Sun through the tower
void cloudCellAdd(int k, vec3 p, float d, float dt, float t, float y) {
  float chord = cellLight(k, p, uSunDir);
  // On the side turned to the Sun that chord is the depth of the SAMPLE under the surface, not
  // of the surface one sees: a few hundred metres under the hull it is already a kilometre or
  // two (the square root of the tower's width times the depth), so a tower lit from the side had
  // one thin lit edge on a column of shade. Where the hull faces the Sun the chord counts for a
  // tenth: the whole sunward half is the Sun's tone, the half turned away the tower's slate.
  // (the turn from the lit side to the shade is soft and follows the bulges: on the smooth hull
  // alone it was a straight line down the middle of the tower)
  float facing = cloudCellFacing(k, p) + 0.1 + ${glf(K.CELL_TURN_LUMP)} * (gCellN - 0.5), turn = ${glf(K.CELL_TURN)};
  if (uStormLook > 0.0) {
    // (each bulge has its own lit side: less of the bulges' cloud a little way toward the Sun
    // than here is a face turned to it. And the line between the two tones is cut clean.)
    float b2 = skyTex3(tCloudNoise, (gCellQ + normalize(cellLocalDir(k, uSunDir)) * (${glf(K.STORM_BULGE_LOOK)} * uCloud.z)) * ${glf(K.STORM_BULGE_K)} + vec3(0.61, 0.29, 0.47)).r;
    facing += uStormLook * ${glf(K.STORM_BULGE_TURN)} * (gCellB - b2);
    turn = mix(turn, ${glf(K.STORM_TURN)}, uStormLook);
  }
  chord *= 1.0 - 0.9 * smoothstep(-turn, turn, facing);
  // the painter's two tones for the tower's own cauliflower (a short chord toward the Sun is a
  // face turned to it), and under them the slate that comes with the depth of the whole tower
  float face = 1.0 - smoothstep(${glf(K.CELL_FACE0)}, ${glf(K.CELL_FACE1)}, chord);
  float lit = mix(mix(${glf(K.CELL_SHADE)}, ${glf(K.STORM_SHADE)}, uStormLook), 1.0, face);
  lit *= mix(1.0, mix(${glf(K.CELL_FLOOR)} / ${glf(K.CELL_SHADE)}, ${glf(K.STORM_FLOOR)} / ${glf(K.STORM_SHADE)}, uStormLook), smoothstep(${glf(K.CELL_LIT)}, mix(${glf(K.CELL_DEEP)}, ${glf(K.STORM_DEEP)}, uStormLook), chord));
  float dark = 1.0 - lit;
  vec3 tint = mix(vec3(1.0), mix(vec3(${glf(K.CELL_TINT[0])}, ${glf(K.CELL_TINT[1])}, ${glf(K.CELL_TINT[2])}), vec3(${glf(K.STORM_TINT[0])}, ${glf(K.STORM_TINT[1])}, ${glf(K.STORM_TINT[2])}), uStormLook), dark * mix(0.9, 1.0, uStormLook));
  // (the sky's light is shut out of a tower as the Sun's is: a storm's base is slate, not a grey
  // that the sky keeps lighting)
  float skyK = mix(1.0, ${glf(K.CELL_SKY)}, dark), groundK = ${glf(K.GROUND_HALF)};
  // (a cloud a power made: smoke, dust, a funnel: its own colour, darker on its shade side, no storm's slate)
  bool made = cloudPowerCell(k);
  if (made) tint = uSkyTint[k].rgb * (1.0 - 0.45 * dark);
  if (uStormLook > 0.0 && !made) {
    // THE STORM'S OWN TONES. Dark by how much of the cell stands straight OVER this place: under
    // kilometres of its own cloud the sky's light is gone whatever the height in the tower, and
    // what comes up from the ground under it is the light of land in its shadow. And the side
    // the Sun strikes is whiter than a heap's: the brightest thing in the frame.
    float over = cellLight(k, p, normalize(p));
    float roof = smoothstep(${glf(K.STORM_OVER0)}, ${glf(K.STORM_OVER1)}, over);
    // (but not on its SIDES: a place in the tower's outer skin, clear of its base, has the open sky
    // beside it whatever stands over it. Shut out there too, the side turned from the Sun was
    // black, and through 20 km of air black is the sky's own blue: the tower had no outline.)
    float side = (1.0 - smoothstep(0.05, ${glf(K.STORM_SIDE_IN)}, cellDensity(k, p))) * smoothstep(100.0, 800.0, cellLocal(k, p).z);
    skyK = mix(skyK, mix(1.0, ${glf(K.STORM_SKY)}, roof * (1.0 - side)), uStormLook);
    groundK = mix(groundK, ${glf(K.STORM_GROUND)}, uStormLook);
    lit *= mix(1.0, ${glf(K.STORM_LIT)}, uStormLook * face);
    // (and the Sun's light goes round into a side as it does into a heap's: the tower's shade side is slate, its base nearly black)
    lit = max(lit, ${glf(K.STORM_SIDE_LIT)} * side * uStormLook);
  }
  cloudAdd(d * ${glf(K.CELL_DENSE)}, dt, lit, vec3(1.0), 1.0, skyK, y, tint, groundK, p, t);
}

// ---- the rain below the base --------------------------------------------------------------------
// The rain on this ray between t0 and t1 (the stretch under the lowest raining base): the cells'
// exact chords and, under a deck, the field's own rain. Crossed once, in six steps (three while
// the governor thins it), with two looks into field B and one into the noise for the streaks.
void cloudShafts(float t0, float t1, float country) {
  if (uShaft.x <= 0.0 || t1 <= t0 || gT < 0.02) return;
  bool thin = uShaft.y > 0.0;
  float n = thin ? 3.0 : 6.0, L = t1 - t0;
  // The field's rain and the base it falls from, at a quarter and three quarters of the stretch
  // (one place while the governor thins it): rain belongs to the cloud above, so none is drawn
  // over its own base.
  vec3 na = normalize(uCamPlanetPos + gDir * (t0 + L * 0.25)), nb = normalize(uCamPlanetPos + gDir * (t0 + L * 0.75));
  float ra = 0.0, rb = 0.0, ba = 0.0, bb = 0.0;
  if (uSkyLow.w > 0.5) {
    ra = wxRain(skyTex2(tWxB, wxUV(na))); ba = wxBase(skyTex2(tWxA, wxUV(na)));
    if (thin) { rb = ra; bb = ba; } else { rb = wxRain(skyTex2(tWxB, wxUV(nb))); bb = wxBase(skyTex2(tWxA, wxUV(nb))); }
  }
  float streak = 1.0;
  if (!thin) {
    // (read where the line of sight crosses a set height under the base: a place of the world,
    // not of the eye; and stretched down the place's own vertical: cloudLook.js, shaftStreakQ)
    float rS = uSkyLow.y + 0.5 * uShaft.w, bS = dot(uCamPlanetPos, gDir), dS = bS * bS - dot(uCamPlanetPos, uCamPlanetPos) + rS * rS;
    float tS = clamp(-bS, t0, t1);
    if (dS > 0.0) { float sS = sqrt(dS); tS = (-bS - sS >= t0 && -bS - sS <= t1) ? -bS - sS : clamp(-bS + sS, t0, t1); }
    float hM = length(uCamPlanetPos + gDir * (0.5 * (t0 + t1))) - uSkyLow.y;
    vec3 sq = shaftStreakQ(normalize(gCamQ + gDirQ * tS), uSkyLow.y * uCloud.z, hM * uCloud.z, uShaft.z);
    streak = 0.55 + 0.9 * skyTex3(tCloudNoise, sq).g;
  }
  // grey-blue sky light, and a silver glow where a low Sun stands behind the shaft
  vec3 grey = (gSkyC * ${glf(K.SHAFT_GREY)} + gSunC * (${glf(K.SHAFT_GLOW)} * pow(max(gCs, 0.0), 6.0) * (1.0 - smoothstep(0.0, 0.25, gMu0)))) / PI;
  for (float i = 0.0; i < 6.0; i += 1.0) {
    if (i >= n || gT < 0.02) break;
    float f = (i + 0.5) / n, t = t0 + L * f, dt = L / n;
    vec3 p = uCamPlanetPos + gDir * t;
    float h = length(p) - uSkyLow.y;
    float base = mix(ba, bb, f), fieldRain = mix(ra, rb, f);
    // the field's rain, under its own base; virga where that base stands high over the land
    float rate = 0.0, ofCell = 0.0;
    if (h < base) rate = fieldRain * (1.0 - smoothstep(0.35, 1.0, (base - country) / ${glf(K.VIRGA)}) * (1.0 - smoothstep(2.0, 6.0, fieldRain)));
    // (no rain falls in a power's hole: there is no cloud over it, sky/skyGlsl.js SKY_DIST)
    if (gSkyMask > 0.0 && rate > 0.0) rate *= skyKeepL(gCamQ + gDirQ * t);
    for (int c = 0; c < 2; c++) {
      if (c >= gShafts) break;
      float cr = cellRain(gShaftK[c], p);
      if (cr > rate) { rate = cr; ofCell = 1.0; }
    }
    if (rate <= 0.02) continue;
    // (a misty foot over the country, and nothing within 600 m of the eye: there D's streaks are)
    float foot = smoothstep(0.0, ${glf(K.SHAFT_MIST)}, h - country);
    float tau = ${glf(K.SHAFT_K)} * pow(rate, ${glf(K.SHAFT_P)}) * dt * mix(0.45, 1.0, foot) * streak;
    float a = (1.0 - exp(-tau)) * smoothstep(${glf(K.SHAFT_NEAR)} * 0.3, ${glf(K.SHAFT_NEAR)}, t);
    // (a storm cell's rain falls in the storm's own shadow: slate, darker than the land behind it.
    // Lit as rain under an open sky it was the tone of what stood behind it, and not seen.)
    gC += gT * a * grey * mix(vec3(1.0), vec3(${glf(K.STORM_TINT[0])}, ${glf(K.STORM_TINT[1])}, ${glf(K.STORM_TINT[2])}) * ${glf(K.STORM_RAIN / K.SHAFT_GREY)}, ofCell * uStormLook);
    gTMean += t * gT * a; gWSum += gT * a;
    gT *= 1.0 - a;
  }
}

// The light of a place in the layer's own cloud, as a painter has it, and the place added to the
// ray: d how solid, inSun 1 where the Sun strikes it and 0 in its own shade (the march's steps
// and the surface, sky/heapHull.js, each say which by their own look toward the Sun).
// WHERE A RAY ENTERED THE DECK IT IS IN. A deck is lit by the height at which the line of sight
// enters it (through its top: the Sun's tone; from the side or below: its greys), and the march's
// steps land at a different depth in every pixel: where a ray first steps into a sheet, the
// place it entered is found (halvings back toward its last clear step, by the march's own
// measure of the cloud) and its height kept for the steps behind it. A ray that leaves the
// cloud and enters another asks again.
float gEntryY = -1.0, gLayY = 0.0;
bool gSheetsOnly = false;      // this slice marches the layer's sheets alone (the heaps beyond HULL.NEAR are the surface's)
float gClearT = 0.0;           // this ray's last clear step
float cloudLayerD(float t) {
  vec3 p = uCamPlanetPos + gDir * t;
  float r = length(p);
  vec4 A = skyTex2(tWxA, wxUV(p / r));
  vec4 Lf = skyLowOf(A);
  float cover = gSheetsOnly ? 0.0 : Lf.x * (1.0 - smoothstep(0.7 * uCloud.w, uCloud.w, t));
  float share = skyLowShare(A, Lf);
  gLayY = (r - uSkyLow.y - Lf.z) / max(Lf.w - Lf.z, 1.0);
  if (!((cover > 0.01 || Lf.y > 0.01) && gLayY > 0.0 && gLayY < 1.0)) return 0.0;
  vec3 qr = marchPattern(gCamQ, gDirQ, t);
  // (the powers' marks this line of sight passes near)
  float keep = 1.0;
  if (gSkyMask > 0.0) { keep = skyKeepL(qr / uCloud.z); qr = skySwirl(qr, uCloud.z); }
  vec3 qf = skyFormQ(qr, normalize(qr), share, uSkyLow.y * uCloud.z);
  return layerAt(qf, r, cover, Lf.y, share, gLayY, skyHeapYK(max(Lf.w - Lf.z, 1.0), Lf.x), true, skyMassLow(tCloudNoise, qf)) * keep;
}
void cloudEntry(float t) {
  float lo = gClearT, hi = t;
  for (int k = 0; k < 4; k++) {
    float mid = 0.5 * (lo + hi);
    if (cloudLayerD(mid) > 0.001) hi = mid; else lo = mid;
  }
  cloudLayerD(hi);
  gEntryY = gLayY;
}
// (how solid the layer's own cloud is in a step, against its measure: twice, which is what two
// marches of every ray made it for as long as it has been looked at)
const float LAYER_TWICE = 2.0;
void cloudPaint(float d, float dt, float inSun, float wisp, float y, float depth, float share, float cover, vec3 p, float t) {
  float lit, glow, skyK;
  vec3 sunTint;
  cloudTones(d, inSun, y, gEntryY >= 0.0 ? gEntryY : y, depth, share, cover, gMu0, gSigma, uSkyLow.w > 0.5, lit, sunTint, glow, skyK);
  lit *= gStormSun; glow *= gStormSun; skyK *= mix(${glf(K.STORM_CAST_SKY)}, 1.0, gStormSun);
  // (no field: the storm patches the world's weather gave, as before)
  vec3 tint = vec3(1.0);
  if (uSkyLow.w < 0.5 && uStorm > 0.02 && y < 0.6) {
    float sm = skyTex3(tCloudNoise, marchPattern(gCamQ, gDirQ, t) * 1.9 + 0.23).g;
    tint *= mix(1.0, 0.36 + 1.25 * sm, uStorm * (1.0 - y / 0.6));
  }
  cloudAdd(d * LAYER_TWICE, dt, lit * wisp, sunTint, glow, skyK, y, tint, 1.0, p, t);
}

// THE HULL'S TONE IN THE MARCH. Within HULL.NEAR of the eye the cloud is still marched (one flies
// into it), but a heap must not change its two tones as one comes near: where a ray first steps
// into cloud, the place it ENTERED is found (halvings back toward the last clear step) and the
// tone asked there, as the surface asks it (sky/heapHull.js); the steps behind it take that tone,
// going over to the height's alone some hundreds of metres inside. A ray that leaves the cloud
// and enters another asks again.
float gFace = -1e3, gFaceT = 0.0;   // the tone before its turn where this ray entered, where that was, and its last clear step
float cloudFace(float t, float y) {
  if (gFace < -100.0) {
    float lo = gClearT, hi = t;
    for (int k = 0; k < ${HULL.HALVINGS}; k++) {
      float mid = 0.5 * (lo + hi);
      if (hullAt(uCamPlanetPos + gDir * mid, marchPattern(gCamQ, gDirQ, mid), mid, true) > 0.0) hi = mid; else lo = mid;
    }
    vec3 p = uCamPlanetPos + gDir * hi, q = marchPattern(gCamQ, gDirQ, hi);
    hullAt(p, q, hi, true);
    float inn = gHullIn;
    float r = length(p), dy = ${glf(HULL.LOOK)} * gMu0 / gHullDepth, yT = gHullY / max(gHullTop, ${glf(HULL.TOP_MIN)}) * ${glf(HULL.TOP_TONE)};
    vec3 dq = gSunQ * (${glf(HULL.LOOK)} * uCloud.z);
    gFace = hullSunward(yT, hullSolid(hullG(q - dq, r - ${glf(HULL.LOOK)} * gMu0, gHullY - dy, false)), hullSolid(hullG(q + dq, r + ${glf(HULL.LOOK)} * gMu0, gHullY + dy, false)), inn);
    gFaceT = hi;
  }
  return mix(gFace, hullSunward(y, 0.0, 0.0, 9.0), smoothstep(${glf(HULL.INSIDE0)}, ${glf(HULL.INSIDE1)}, t - gFaceT));
}

// One step of the march at the distance t along the ray, dt long: the cell on this ray if there
// is one, else the layer's own cloud from the field, lit as a painter has it.
void cloudStep(float t, float dt, bool far) {
  gSteps += 1.0;
  vec3 p = uCamPlanetPos + gDir * t;
  float r = length(p); vec3 up = p / r;
  // THE POWERS' MARKS on this step (sky/skyGlsl.js SKY_DIST; only on a line of sight that passes near
  // one): the share of the step that lies outside every hole and cut, worked out exactly from where
  // the line enters and leaves each (a gap narrower than a step is a gap all the same), and the
  // lattices at the step's own place
  float kGap = 1.0;
  if (gSkyMask > 0.0) kGap = (1.0 - skyGapShare(gCamQ, gDirQ, t - 0.5 * dt, t + 0.5 * dt)) * skyLatticeKeep(gCamQ + gDirQ * t);
  // the cell on this ray at this step, if any (arithmetic, but for its own noise)
  float cd = 0.0; int ck = -1;
  for (int c = 0; c < 2; c++) {
    if (c >= gCells) break;
    if (t < gCellT[c].x || t > gCellT[c].y) continue;
    float d = cloudCellDensity(gCellK[c], p);
    if (!cloudPowerCell(gCellK[c])) d *= kGap;
    if (d > cd) { cd = d; ck = gCellK[c]; }
  }
  // the layer's own cloud at this place, from the field (one read) or from the day's map
  float ld = 0.0, y = 0.0, base = 0.0, depth = 1.0, share = 0.0, cover = 0.0, sheet = 0.0, low = 0.0, yk = 1.0;
  if (!far && uLayerOn > 0.5 && cd < 0.75) {
    if (uSkyLow.w > 0.5) {
      vec4 A = skyTex2(tWxA, wxUV(up));
      vec4 Lf = skyLowOf(A);
      cover = Lf.x; sheet = Lf.y; base = Lf.z; depth = max(Lf.w - Lf.z, 1.0);
      share = skyLowShare(A, Lf);
    } else {
      cover = mapCover(up); sheet = 0.0; base = uLayer.x - uSkyLow.y; depth = uLayer.y;
    }
    yk = uSkyLow.w > 0.5 ? skyHeapYK(depth, cover) : 1.0;
    cover *= 1.0 - smoothstep(0.7 * uCloud.w, uCloud.w, t);
    if (gSheetsOnly) cover = 0.0;
    y = (r - uSkyLow.y - base) / depth;
    if ((cover > 0.01 || sheet > 0.01) && y > 0.0 && y < 1.0 && kGap > 0.0) {
      vec3 qr = marchPattern(gCamQ, gDirQ, t);
      if (gSkyMask > 0.0) qr = skySwirl(qr, uCloud.z);
      vec3 qf = skyFormQ(qr, normalize(qr), share, uSkyLow.y * uCloud.z);
      // (a world without a field keeps its own rule: Earth's heaps as they were)
      if (uSkyLow.w > 0.5) { low = skyMassLow(tCloudNoise, qf); ld = layerAt(qf, r, cover, sheet, share, y, yk, true, low); }
      else ld = density(qf, r, cover, y, true);
      ld *= kGap;
    }
  }
  if (cd > 0.0 && cd >= ld) {
    float yc = clamp((r - uCells[ck * 5].w) / max(uCells[ck * 5 + 3].x, 1.0), 0.0, 1.0);
    cloudCellAdd(ck, p, cd, dt, t, yc);
    return;
  }
  if (ld <= 0.001) { gFace = -1e3; gEntryY = -1.0; gClearT = t; return; }
  // (a sheet: the height this ray entered it at, once)
  if (uSkyLow.w > 0.5 && share > 0.05 && gEntryY < 0.0) cloudEntry(t);
  float wisp = 1.0;
  float d = ld;
  if (t < 1000.0) {
    // close by: wisps a few hundred metres across torn out of the cloud, and the cloud round the
    // eye itself thin, so that flying through one is shapes going by and not a blank wall
    float e2 = skyTex3(tCloudNoise, marchPattern(gCamQ, gDirQ, t) * 19.0 + 0.71).g;
    float nearK = 1.0 - smoothstep(300.0, 1000.0, t);
    d *= mix(1.0, smoothstep(0.25, 0.75, e2 + 0.5 * d), 0.7 * nearK);
    d *= mix(0.35, 1.0, smoothstep(0.0, uFair.y, t));
    wisp = mix(1.0, gWisp, 1.0 - smoothstep(400.0, 1000.0, t));
  }
  // The Sun on the cloud, as a painter has it: full on the tops and on the sides turned to it
  // (less cloud a little way toward the Sun than here), little in the hearts and under the
  // masses; and under a deep deck hardly any reaches the base.
  vec3 q2 = marchPattern(gCamQ, gDirQ, t) + gSunQ * (${glf(K.SUN_LOOK)} * uCloud.z);
  // (a gap toward the Sun lets the Sun onto the cloud beside it: a cut's face is lit)
  float keep2 = 1.0;
  if (gSkyMask > 0.0) { keep2 = skyKeepL(q2 / uCloud.z); q2 = skySwirl(q2, uCloud.z); }
  float y2 = y + ${glf(K.SUN_LOOK)} * gMu0 / depth;
  vec3 q2f = skyFormQ(q2, normalize(q2), share, uSkyLow.y * uCloud.z);
  float dl = (uSkyLow.w > 0.5 ? layerAt(q2f, r + ${glf(K.SUN_LOOK)} * gMu0, cover, sheet, share, y2, yk, false, low) : density(q2f, r + ${glf(K.SUN_LOOK)} * gMu0, cover, y2, false)) * keep2;
  float sunward = clamp(0.5 + (d - dl) * 2.2 + (y - 0.42) * 1.1, 0.0, 1.0);
  float inSun = smoothstep(0.4, 0.56, sunward);
  // (a heap takes its hull's tone; a sheet's own greys are as they were)
  if (uHull.x > 0.5 && !gSheetsOnly) inSun = mix(smoothstep(${glf(HULL.TURN0)}, ${glf(HULL.TURN1)}, cloudFace(t, y)), inSun, share);
  cloudPaint(d, dt, inSun, wisp, y, depth, share, cover, p, t);
}

void main() {
  // which slice of the distance from the eye this pixel belongs to, and its ray
  vec2 cellf = vUv * vec2(float(COLS), float(ROWS));
  int slice = cloudSliceAt(cellf);
  if (slice >= uSliceCount) { fragColor = vec4(0.0); return; }
  vec2 uv = fract(cellf), ndc = uv * 2.0 - 1.0;
  gHazeUv = uv;
  vec3 dir = normalize(uCamFwd + uCamRight * (ndc.x * uProj.x * uProj.y) + uCamUp * (ndc.y * uProj.x));
  gDir = dir;
  bool far = slice >= NEAR_SLICES;      // (the two far slices hold the storm cells alone)
  // (slices by distance from the eye, not by depth along the view: a cloud must not pass from
  // one slice to another because the view was turned)
  // (the layer as a surface: one slice from HULL.NEAR to the reach holds it, sky/heapHull.js,
  // and the three after it the sheets, the storm cells and the rain of that same stretch, marched
  // as they were, in three slices of distance: a deck is the field's shape, not the noise's, and
  // rain has no one depth to be laid at: sky/heapHull.js, HULL's note on the deck)
  bool hull = uHull.x > 0.5 && slice == HULL_SLICE, cellTile = uHull.x > 0.5 && slice > HULL_SLICE && !far;
  if (cellTile && slice > HULL_SLICE + CELL_SLICES) { fragColor = vec4(0.0); return; }
  float tA = uSliceZ[slice], tB = uSliceZ[slice + 1];
  if (hull) tB = uSliceZ[NEAR_SLICES];
  if (cellTile) { tA = uCellZ[slice - HULL_SLICE - 1]; tB = uCellZ[slice - HULL_SLICE]; }
  gSheetsOnly = cellTile;                // (of the layer, these three slices march the sheets alone: the heaps are the surface's)
  // (uHull.w: 1, 2 and 4 for the three slices a sheet can stand in)
  bool cellsOnly = far || (cellTile && mod(floor(uHull.w / exp2(float(slice - HULL_SLICE - 1))), 2.0) < 0.5);      // (no layer in this picture: the cells and their rain alone; with no sheet within reach, those three too)
  // the stretch of the ray inside the layer (between two spheres round the world: the lowest
  // base and the highest top within reach, which can only shorten the march)
  float rc = length(uCamPlanetPos), rb = uLayer.x, rt = uLayer.x + uLayer.y;
  float b = dot(uCamPlanetPos, dir), disc = b * b - rc * rc;
  float qt = disc + rt * rt, qb = disc + rb * rb;
  float t0 = 1.0, t1 = -1.0;
  if (qt > 0.0 && uLayerOn > 0.5) {
    float sT = sqrt(qt);
    if (rc < rb) { t0 = -b + sqrt(max(qb, 0.0)); t1 = -b + sT; }                               // below: up through the base to the top
    else if (rc < rt) { t0 = 0.0; t1 = (qb > 0.0 && b < 0.0) ? -b - sqrt(qb) : -b + sT; }      // inside: to the top, or down to the base
    else { t0 = -b - sT; t1 = (qb > 0.0) ? -b - sqrt(qb) : -b + sT; if (t0 < 0.0) { t0 = 1.0; t1 = -1.0; } }   // above: in through the top
  }
  t0 = max(t0, tA); t1 = min(t1, tB);
  if (cellsOnly) { t0 = 1.0; t1 = -1.0; }
  // THE POWERS' MARKS this line of sight passes near in its slice (sky/skyGlsl.js SKY_DIST): its
  // steps and its search for the surface ask those alone, and a line that passes near none pays
  // nothing more than this
  gSkyMask = 0.0;
  if (skyDistOn()) skySelect(skyToLow(uCloudSteer, uCamPlanetPos), skyToLow(uCloudSteer, dir), tA, tB, ${glf(SKY_DIST.MARGIN)});
  // WHERE THE SHEETS ARE ON THIS RAY (the slices that march the sheets alone). Most rays cross
  // the sheets' slab and meet no sheet: marched whole, each of their steps read the field and
  // found nothing. The field is asked first, a look every SHEET_LOOK metres of the stretch (its
  // texels are 1.5 km, and a sheet one texel wide shows over three): a ray on which no look finds
  // a sheet is not marched.
  if (cellTile && !cellsOnly && t1 > t0) {
    float len = t1 - t0, cnt = clamp(ceil(len / ${glf(SHEET_LOOK)}), 2.0, 8.0), ta = 1e30, tb = -1e30;
    for (float i = 0.0; i < 8.0; i += 1.0) {
      if (i >= cnt) break;
      float tt = t0 + len * (i + 0.5) / cnt;
      vec3 pp = uCamPlanetPos + dir * tt;
      float rr = length(pp);
      vec4 A = skyTex2(tWxA, wxUV(pp / rr));
      if (wxSheet(A) <= 0.01) continue;
      // (inside the slab over that place, or near it: its base and its own top, a look's width to spare)
      float hh = rr - uSkyLow.y, bs = wxBase(A), margin = 0.5 * len / cnt * abs(dot(dir, pp / rr)) + 150.0;
      if (hh < bs - margin || hh > bs + ${glf(CLOUD_RULE.SHEET_TOP + CLOUD_RULE.SHEET_LUMP)} * skyLowSheetDepth(A) + margin) continue;
      ta = min(ta, tt - len / cnt); tb = max(tb, tt + len / cnt);
    }
    // (found: the stretch is marched WHOLE, as it always was. Marched from the first look that
    // found a sheet to the last, with all the steps in it, a thin sheet was as solid as its rule
    // says, and a front's low decks, which the march's long steps have always half stepped over,
    // hid the mountains of the front's own view.)
    if (tb <= ta) { t0 = 1.0; t1 = -1.0; }
  }
  if (hull) {
    // The layer's cloud as a surface: where this line of sight enters it, which way the hull
    // faces there, how high in the heap, how far off. Its colour is made when the picture is
    // laid, at the screen's own pixels (HULL_LAY below).
    if (t1 <= t0) { fragColor = vec4(0.0); return; }
    gSkyReads = 0.0;
    // (a line of sight through a power's swirl takes twice the steps: its pattern changes faster there, sky/skyGlsl.js SKY_DIST)
    vec4 res = hullSight(uCamPlanetPos, dir, skyToLow(uCloudSteer, uCamPlanetPos), skyToLow(uCloudSteer, dir), skyToLow(uCloudSteer, uSunDir), uSunDir, t0, t1, uHull.y, uHull.z * (1.0 + gSkySwirls), vec3(uHull.w > 0.5 ? 0.012 * uDense * LAYER_TWICE : 0.0, uCellZ[1], uCellZ[2]));
#ifdef CLOUD_READS
    fragColor = vec4(gSkyReads, gHullSteps, res.a, gSkyReads);
    return;
#endif
    fragColor = res;
    return;
  }
  // the cells this ray crosses in this slice, and the stretch they ask for
  cloudFindCells(uCamPlanetPos, dir, tA, tB);
  float cA = 1e30, cB = -1e30;
  for (int c = 0; c < 2; c++) {
    if (c >= gCells) break;
    cA = min(cA, gCellT[c].x); cB = max(cB, gCellT[c].y);
  }
  // (the stretch to march: the layer's, the cells', or the hull of both. The layer's is empty
  // when the ray misses it, and 'empty' is t0 > t1: taking its smaller end then would start the
  // march at a metre from the eye and spread its steps over everything in between.)
  float sA = 1.0, sB = -1.0;
  // Is there room for rain in this slice at all? The rain hangs below the highest raining base
  // anywhere in reach (uShaftTop), so a stretch of the ray that stays above it holds none. The
  // march must ask for the shafts BEFORE it can give a slice up (see below), and without this
  // test the whole sky over the cloud paid for every cell's shaft chord in every slice.
  float tm = clamp(-b, tA, tB), rTop = uSkyLow.y + uShaftTop;
  bool rainRoom = rc * rc + 2.0 * b * tm + tm * tm < rTop * rTop;
  if (uShaft.x > 0.0 && rainRoom) {
    // Where the rain is on this ray: each raining cell's own shaft (an exact chord, no read),
    // and, where a deck is raining within reach, the stretch under the highest base there.
    // (Every cell, not the two the march found: a ray that passes UNDER a storm — which is
    // every ray aimed at the rain itself, seen from the side — never meets the cell's own body,
    // and the shafts were then drawn nowhere but under a cell one was looking into.)
    gShafts = 0; gShaftK[0] = -1; gShaftK[1] = -1;
    float s0 = 1e30, s1 = 1e30;
    for (int k = 0; k < CELL_MAX; k++) {
      if (k >= uCellCount) break;
      vec2 q = cellShaftChord(k, uCamPlanetPos, dir);
      if (q.y <= q.x) continue;
      sA = min(sA > sB ? q.x : sA, q.x); sB = max(sB, q.y);
      // (the two nearest, as the body's chords are kept: the stepping under the rain then pays
      // for two cells however many stand in the line of sight)
      if (gShafts == 0) { gShaftK[0] = k; s0 = q.x; gShafts = 1; }
      else if (q.x < s0) { gShaftK[1] = gShaftK[0]; s1 = s0; gShaftK[0] = k; s0 = q.x; gShafts = 2; }
      else if (gShafts == 1 || q.x < s1) { gShaftK[1] = k; s1 = q.x; gShafts = 2; }
    }
    if (uShaft.x > 1.5) {
      float rr = uSkyLow.y + uShaft.w, qr = disc + rr * rr;
      if (qr > 0.0) {
        float sq = sqrt(qr), lo = max(-b - sq, 0.0), hi = -b + sq;
        if (hi > lo) { sA = min(sA > sB ? lo : sA, lo); sB = max(sB, hi); }
      }
    }
    sA = max(sA, tA); sB = min(sB, tB);
  }
  bool haveLayer = t1 > t0;
  float mA = haveLayer ? (gCells > 0 ? min(t0, cA) : t0) : cA;
  float mB = haveLayer ? (gCells > 0 ? max(t1, cB) : t1) : cB;
  // Nothing of the cloud itself in this slice — but its RAIN may cross it all the same, and then
  // the slice is the rain's. (Worked out before this, and the stretch taken over: with the test
  // on the cloud's own stretch alone, the rain showed only in the slices where the ray also
  // crossed the cloud's body, so a shaft ended at a slice's boundary in mid-air.)
  bool noCloud = mB <= mA;
  if (noCloud) {
#ifdef CLOUD_READS
    // (the count: a ray that looked for sheets and found none has still read the field)
    if (sB <= sA) { fragColor = vec4(0.0, 0.0, 0.0, gSkyReads); return; }
#endif
    if (sB <= sA) { fragColor = vec4(0.0); return; }
    mA = sA; mB = sB;
  }

  // steps: short near the eye, longer farther off; started at a different place in every pixel
  // so the layers of the march do not show
  float n = far ? uLayer.w : uLayer.z;
  if (gCells > 0 && !far) n = min(n * 1.7, 16.0);
  // (three slices where the march had four: a third again the steps in each)
  if (cellTile) n = min(n * 1.3, 16.0);
  float L = mB - mA;
  float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  // (the far slices are cut to clean shapes when they are laid: less grain there, a little banding instead)
  float jw = slice >= 2 ? 0.4 : 1.0;
  vec3 mid = uCamPlanetPos + dir * (mA + 0.4 * L);
  vec3 upM = normalize(mid);
  gSunC = directSun(mid); gSkyC = skyLight(upM, upM); gSkyDown = skyLight(-upM, upM);
  gCs = dot(dir, uSunDir);
  // (forward: the bright rim round the Sun; back: a soft glow away from it)
  gPhase = cloudPhase(gCs);
  gMu0 = max(dot(upM, uSunDir), 0.0);
  gSigma = 0.012 * uDense;
  vec3 camQ = skyToLow(uCloudSteer, uCamPlanetPos), dirQ = skyToLow(uCloudSteer, dir), sunQ = skyToLow(uCloudSteer, uSunDir);
  gCamQ = camQ; gDirQ = dirQ; gSunQ = sunQ;
  // The Sun the mid and high layers leave for the cloud below them: one read a ray (a storm's
  // anvil and a front's veil put the heaps under them in shade).
  if (uSkyLow.w > 0.5) {
    vec4 B = skyTex2(tWxB, wxUV(upM));
    gSunC *= exp(-${glf(K.MID_K)} * wxMid(B) - ${glf(K.HIGH_K)} * wxHigh(B));
  }
  // Inside a deep cloud no shape can be seen: every way one looks is the same grey. What is seen
  // in a real one is the cloud lighter and darker in great soft patches going by: taken from the
  // noise a few hundred metres off along the ray (one look a pixel, in the low layer's pattern).
  gWisp = 1.0;
  if (!far && mA < 1000.0) {
    vec3 wq = marchPattern(gCamQ, gDirQ, 450.0);
    gWisp = 0.55 + 0.6 * skyTex3(tCloudNoise, wq * 6.0).g + 0.3 * skyTex3(tCloudNoise, wq * 15.0 + 0.4).g;
  }
  gStormSun = ${K.STORM_CAST ? 'uStormLook > 0.0 && uCellCount + uAnvilCount > 0 ? mix(1.0, stormSunLeft(mid, uSunDir), uStormLook) : 1.0' : '1.0'};          // (CLOUD_LOOK.STORM_CAST: off until pictured at a low Sun)
  gT = 1.0; gC = vec3(0.0); gTMean = 0.0; gWSum = 0.0;
  gFace = -1e3; gEntryY = -1.0; gClearT = mA;
  // the country the rain falls onto (one read a ray; its foot turns to mist over it)
  float country = 0.0;
  if (uShaft.x > 0.0 && uSkyLow.w > 0.5) country = wxCountry(skyTex2(tWxC, wxUV(upM)));

  // ---- the cloud, and the rain under it, in the order the ray meets them ----
  // The ray is marched in up to three stretches, in order: the layer up to the first cell, the
  // cell itself (with its own steps: a tower is five kilometres of cloud, and the layer's steps
  // would cross it in two), then the layer again. A second cell is still seen in the layer's
  // stretches, more coarsely.
  bool shaftFirst = sB > sA && (noCloud || sA < mA);
  if (shaftFirst) cloudShafts(sA, noCloud ? sB : min(sB, mA), country);
  // (the reads a step are counted over the stepping alone: what a ray reads once — the Sun left
  // by the layers above, the country under the rain, the wisps — is counted by the frame's own
  // run of scripts/cloud-cost.mjs, not shared out among the steps)
  gSteps = 0.0;
  gSkyReads = 0.0;
  float layerLen = max(t1 - t0, 1.0);
  // (WITH NO CELL ON THE RAY THERE IS ONE STRETCH, the first. The cell's end once stood at minus
  // infinity then, so the third stretch, "the layer after the cell", was the whole ray again: every
  // ray that crossed no storm, which is nearly every ray there is, marched its cloud TWICE, at
  // twice the cost, and the layer's cloud was twice as solid as on a ray that did cross one.
  // scripts/heap-count.mjs counted 14 steps in a slice of 7. The cloud keeps the solidity it has
  // been seen with: LAYER_TWICE in cloudPaint.)
  float c0 = gCells > 0 ? gCellT[0].x : 1e30, c1 = gCells > 0 ? gCellT[0].y : 1e30;
  for (int seg = 0; seg < 3 && !noCloud; seg++) {
    if (gT < 0.02) break;
    float a, b, ns;
    if (seg == 0) { a = mA; b = min(mB, c0); ns = n * clamp((b - a) / layerLen, 0.0, 1.0); }
    // (a tower beyond the reach: half again the far slices' steps through it. A step of a kilometre
    // put the first one anywhere in the tower's outer kilometre, and the side turned to the Sun,
    // a skin a few hundred metres deep, came out a mottled middle tone. Few pixels pay for it.)
    else if (seg == 1) { a = max(mA, c0); b = min(mB, c1); ns = far ? max(n * 1.5, 6.0) : clamp(n * 1.2, 6.0, 14.0); }
    else { a = max(mA, c1); b = mB; ns = n * clamp((b - a) / layerLen, 0.0, 1.0); }
    if (b <= a) continue;
    // (a whole number of steps: sky/heapHull.js, marchSteps)
    ns = marchSteps(ns);
    float Ls = b - a;
    for (float i = 0.0; i < 16.0; i += 1.0) {
      if (i >= ns || gT < 0.02) break;
      float t = a + Ls * (i + 0.5 + (jit - 0.5) * jw) / ns, dt = Ls / ns;
      cloudStep(t, dt, cellsOnly);
    }
  }
  float stepReads = gSkyReads;
  if (!shaftFirst) cloudShafts(max(sA, mB), sB, country);

  // (cut off at a fiftieth, the march has let that much through: stretched so the thickest cloud
  // lets nothing through. The Sun's disc is tens of thousands of times white.)
  float alpha = clamp((1.0 - gT) / 0.98, 0.0, 1.0);
#ifdef CLOUD_READS
  // (the march compiled to count: the reads its stepping made, the steps it took, what it
  // gathered, and every read on the ray)
  fragColor = vec4(stepReads, gSteps, alpha, gSkyReads);
  return;
#endif
  if (alpha < 0.003) { fragColor = vec4(0.0); return; }
  float tMean = gTMean / max(gWSum, 1e-5);
  // the cloud's own brightness, seen through the air between it and the eye
  vec3 own = gC / alpha / PI;
  vec3 col = aerialPerspective(own, dir * tMean);
  // A storm tower far off stands in thinner air than the land under it and is the sky's landmark:
  // it keeps CELL_HAZE of the air's veil far off (all of it to half the reach, CELL_HAZE from 40 km). (With all of it, 60 km of a small
  // world's air left a tower 10 km high a quarter of its green and a fifteenth of its blue: a
  // slate tower was the horizon's own colour, "a pale ghost". The layer's own cloud, and a cell
  // within the reach, take the air whole, as the land beside them does.)
  if (gCells > 0) col = mix(own, col, mix(1.0, ${glf(K.CELL_HAZE)}, smoothstep(0.5 * uSliceZ[NEAR_SLICES], uSliceZ[NEAR_SLICES + 1], tMean)));
  fragColor = vec4(col * uExposure * alpha, alpha);
}`;

// The march's grain taken out: every pixel of every slice's picture becomes the mean of four
// looks round it (the march starts at a different depth in every pixel).
const SMOOTH = /* glsl */`
uniform sampler2D tCloudPass;
uniform vec2 uPixel;           // a pixel of the part in use
uniform vec2 uUsed;            // the part of the target that is in use
uniform float uHullTile;       // the slice that holds the heaps as a surface (under nought: none)
in vec2 vUv;
layout(location = 0) out vec4 fragColor;
void main() {
  // (kept inside this slice's own picture: its neighbours are other slices)
  vec2 cells = vec2(float(COLS), float(ROWS)), cell = min(floor(vUv * cells), cells - 1.0), lo = cell / cells + 0.5 * uPixel, hi = (cell + 1.0) / cells - 0.5 * uPixel;
  // (the tile that holds the heaps as a surface has no grain to take out: its four looks stand half
  // as far apart, enough to make a ramp of an edge that is narrower than a pixel — a flat top seen
  // edge on was cut as a stair — and not so far that a streak of mist one pixel deep is lost)
  float k = uHullTile >= 0.0 && cell.y + float(ROWS) * cell.x == uHullTile ? 0.5 : 1.0;
  #define TAP(o) texture(tCloudPass, clamp(vUv + uPixel * (o) * k, lo, hi) * uUsed)
  fragColor = 0.25 * (TAP(vec2(1.2, 0.45)) + TAP(vec2(-0.45, 1.2)) + TAP(vec2(-1.2, -0.45)) + TAP(vec2(0.45, -1.2)));
}`;

// All the cloud along each line of sight, whatever slices it lies in: one small picture (a
// slice's size), made once a frame from the eight. The passes that lay the slices cut the
// cloud's clean edge by it. (Each of them used to work it out for itself at every pixel it drew
// cloud on: forty-two texture reads on a pixel with cloud in every slice. On the test phone the
// volume cost 9.4 ms a frame from the air.)
const ALL = /* glsl */`
uniform sampler2D tCloudPass;
uniform vec2 uPixel;           // a pixel of the part in use
uniform vec2 uUsed;            // the part of the target that is in use
uniform int uSliceCount;
uniform int uHullTile;         // the slice that holds the heaps as a surface (under nought: none)
in vec2 vUv;
layout(location = 0) out vec4 fragColor;
${SLICE_GLSL}
void main() {
  vec2 cells = vec2(float(COLS), float(ROWS));
  // Five looks, the place itself and a pixel of this small picture to each side: the clean edge
  // is cut where this number passes a threshold, and taken at one place it crossed it small
  // pixel by small pixel (the march's grain is in it): a heap's outline in blocks four pixels
  // of the main picture wide. Smoothed here, where a pixel is sixteen of the main picture's.
  float sum = 0.0;
  for (int k = 0; k < 5; k++) {
    vec2 o = k == 0 ? vec2(0.0) : k == 1 ? vec2(1.0, 0.0) : k == 2 ? vec2(-1.0, 0.0) : k == 3 ? vec2(0.0, 1.0) : vec2(0.0, -1.0);
    vec2 uv = clamp(vUv + o * uPixel * cells, 0.5 * uPixel * cells, 1.0 - 0.5 * uPixel * cells);
    float through = 1.0;
    for (int j = 0; j < SLICES; j++) {
      if (j >= uSliceCount) break;
      float a = texture(tCloudPass, (cloudTile(float(j)) + uv) / cells * uUsed).a;
      // (THE SURFACE'S TILE holds the ramp its own clean cut is made from, not what is drawn of it:
      // taken as it stands, a heap that a deck in front of it hides counted as a whole cloud on the
      // line of sight, and the thin deck in front, which this cut takes away on every other line,
      // was left standing over a front's mountains. What it will draw: HULL_LAY's cut.)
      if (j == uHullTile) a = smoothstep(${glf(HULL.CUT0)}, ${glf(HULL.CUT1)}, a);
      through *= 1.0 - a;
    }
    sum += (1.0 - through) * (k == 0 ? 0.4 : 0.15);
  }
  fragColor = vec4(sum);
}`;

const LAY = /* glsl */`
uniform sampler2D tCloudPass;
uniform sampler2D tCloudAll;   // all the cloud along the line of sight (the ALL pass)
uniform float uSlice;          // which slice this pass lays
uniform vec2 uPixel;           // a pixel of the part in use
uniform vec2 uUsed;            // the part of the target that is in use
uniform float uCrisp;          // how clean the cloud's edge is cut (0: as marched, soft; 1: a clean shape)
in vec2 vUv;
layout(location = 0) out vec4 fragColor;
${SLICE_GLSL}
void main() {
  vec2 cells = vec2(float(COLS), float(ROWS)), cell = cloudTile(uSlice);
  vec2 uv = clamp(vUv, 0.5 * uPixel * cells, 1.0 - 0.5 * uPixel * cells);
  vec4 c = texture(tCloudPass, (cell + uv) / cells * uUsed);
  if (c.a < 0.003) discard;
  // The painted look: a cloud is a shape with a clean edge, cut out of the soft mass the march
  // gives. The cut goes by all the cloud along the line of sight, in whatever slices it lies:
  // cut slice by slice, a cloud thinned and changed its outline as the boundary between two
  // slices passed through it, which is to say whenever the traveller moved.
  if (uCrisp > 0.0) {
    float all = texture(tCloudAll, uv * uUsed).r;
    c *= mix(1.0, smoothstep(0.18, 0.5, all) / max(all, 0.003), uCrisp);
  }
  fragColor = c;
}`;

// The two far slices, laid over the whole view with each pixel's own depth: the distance at
// which its ray enters the nearest cell it crosses. So a ridge in front of a storm hides it (and
// its shaft's foot), while a tower nearer than a ridge beyond it is drawn over that ridge. The
// depth pass writes the same depth where the cloud is nearly solid, so the shells and the far
// heaps behind a tower are hidden by it.
const LAY_FAR = /* glsl */`
precision highp float;
uniform sampler2D tCloudPass;
uniform sampler2D tCloudAll;
uniform float uSlice;
uniform vec2 uPixel, uUsed;
uniform float uCrisp;
uniform vec4 uProj;            // x tan(half the view angle), y aspect, z near, w far
uniform vec3 uCamRight, uCamUp, uCamFwd;
uniform vec3 uCamPlanetPos;
uniform float uDepthOnly;      // 1: write depth alone, where the core is nearly solid
in vec2 vUv;
layout(location = 0) out vec4 fragColor;
${CELL_GLSL}
${SLICE_GLSL}
void main() {
  vec2 cells = vec2(float(COLS), float(ROWS)), cell = cloudTile(uSlice);
  vec2 uv = clamp(vUv, 0.5 * uPixel * cells, 1.0 - 0.5 * uPixel * cells);
  vec4 c = texture(tCloudPass, (cell + uv) / cells * uUsed);
  if (c.a < (uDepthOnly > 0.5 ? 0.6 : 0.003)) discard;
  vec2 ndc = vUv * 2.0 - 1.0;
  vec3 tang = uCamRight * (ndc.x * uProj.x * uProj.y) + uCamUp * (ndc.y * uProj.x);
  vec3 dir = normalize(uCamFwd + tang);
  // Where this ray meets the nearest cell (the same rule the march used) OR the nearest rain
  // shaft: a ray aimed at a far storm's rain passes under the cloud and meets no body, and by
  // the body's chord alone every such pixel was thrown away — the march had drawn the rain of
  // storms beyond the reach and nothing laid it.
  float t = 1e30;
  for (int k = 0; k < CELL_MAX; k++) {
    if (k >= uCellCount) break;
    vec2 ch = cellChord(k, uCamPlanetPos, dir);
    if (ch.y > ch.x && ch.y > 0.0) t = min(t, max(ch.x, 0.0));
    vec2 sh = cellShaftChord(k, uCamPlanetPos, dir);
    if (sh.y > sh.x && sh.y > 0.0) t = min(t, max(sh.x, 0.0));
  }
  if (t > 1e29) discard;
  // the depth that distance has along this ray, as the near slices' sheets are laid
  float z = t * dot(dir, uCamFwd), n = uProj.z, f = uProj.w;
  if (z <= n) discard;
  gl_FragDepth = 0.5 * clamp((f + n) / (f - n) - 2.0 * f * n / ((f - n) * z), -1.0, 1.0) + 0.5;
  if (uDepthOnly > 0.5) { fragColor = vec4(0.0); return; }
  if (uCrisp > 0.0) {
    float all = texture(tCloudAll, uv * uUsed).r;
    c *= mix(1.0, smoothstep(0.18, 0.5, all) / max(all, 0.003), uCrisp);
  }
  fragColor = c;
}`;

// A SLICE OF THE SHEETS, LAID WHERE ITS CLOUD STANDS (the three slices behind the surface's tile:
// decks, storm cells, rain). A slice is one picture, and was laid flat at the distance where the
// slice begins: all the cloud of the slice over all the ground beyond that distance. With four
// slices of 1.5 to 7 km that was seldom seen; with three of 2 to 8.5 km a front's deck and its
// rain 12 km off were drawn over mountains 8 km off, as a flat-topped dark mass and a veil with a
// ruler's edge (the front's own view, docs/shots/heaps-air/why_front_*). So the sheet is bent:
// at each corner of a grid over the view the field is asked along the line of sight (eight looks
// through the slice: sky/heapHull.js, sheetStand) where a deck's slab is first met, or a cell, or failing both where the
// middle of its rain is, and the corner is put at that distance. A ridge in front of a deck hides
// it, a deck in front of a ridge is over it; of a veil of rain a ridge hides what is mostly behind it.
const SHEET_BENT_VERT = /* glsl */`
precision highp float;
uniform sampler2D tWxA, tWxB;
uniform vec4 uSkyLow;          // y the world's radius (m), w 1: a field is there
uniform vec4 uProj;            // x tan(half the view angle), y aspect, z near, w far
uniform vec3 uCamRight, uCamUp, uCamFwd;
uniform vec3 uCamPlanetPos;
uniform vec4 uShaft;           // x over nought: rain is drawn
uniform vec2 uBent;            // the distances from the eye between which this slice lies (m)
out vec2 vUv;
${FIELD_GLSL}
${SHEET_STAND_GLSL}
${CELL_GLSL}
void main() {
  vUv = position.xy * 0.5 + 0.5;
  vec3 dir = normalize(uCamFwd + uCamRight * (position.x * uProj.x * uProj.y) + uCamUp * (position.y * uProj.x));
  // (sky/heapHull.js, sheetStand: the deck's slab first met, or the middle of the rain; then the cells)
  float t = uSkyLow.w > 0.5 ? sheetStand(uCamPlanetPos, dir, uBent.x, uBent.y, uSkyLow.y, uShaft.x > 0.0) : uBent.x;
  for (int k = 0; k < CELL_MAX; k++) {
    if (k >= uCellCount) break;
    vec2 ch = cellChord(k, uCamPlanetPos, dir);
    if (ch.y > ch.x && ch.y > uBent.x && ch.x < uBent.y) t = min(t, ch.x);
    vec2 sh = cellShaftChord(k, uCamPlanetPos, dir);
    if (sh.y > sh.x && sh.y > uBent.x && sh.x < uBent.y) t = min(t, sh.x);
  }
  t = clamp(t, uBent.x, uBent.y);
  float z = t * dot(dir, uCamFwd), n = uProj.z, f = uProj.w;
  gl_Position = vec4(position.xy, z <= n ? -1.0 : min(1.0, (f + n) / (f - n) - 2.0 * f * n / ((f - n) * z)), 1.0);
}`;

// THE SURFACE LAID (sky/heapHull.js). The slice that holds the layer's cloud as a surface holds no
// colour: for each line of sight how far inside a heap's outline it passes (alpha), and where it
// entered the cloud: which way the hull faces there against the Sun (before the turn between the
// two tones), how high in the heap, how far from the eye. Here, at the screen's own pixels, the
// edge is cut from the first and the turn made in the second (read between the small picture's
// pixels, each is a ramp: its cut is a clean curve, as a letter's is cut from a small picture of
// distances), the place is lit by the shared tones and seen through the air to it, and it is
// laid at its own depth: a ridge in front of a heap hides it, a heap in front of a ridge is over it.
// The Sun's and the sky's light are worked out at the corners of a grid over the view (they
// change by next to nothing across a heap); the air stays with the pixel.
const HULL_LAY_VERT = /* glsl */`
#define HAZE_UV 1
${LIGHTING_PARS}
${SKY_FIELD_UNIFORMS_GLSL}
uniform vec3 uCamRight, uCamUp, uCamFwd;
uniform vec4 uProj;            // x tan(half the vertical view angle), y aspect, z near, w far
uniform vec4 uLayer;           // x the lowest base in reach (m, radius), y the depth to the highest top (m)
uniform vec4 uCloud;           // w the reach (m)
out vec2 vUv;
out vec3 vSun, vSky, vSkyDown;
const float WX_INV_2PI_V = 0.15915494, WX_INV_PI_V = 0.31830989;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  vec3 dir = normalize(uCamFwd + uCamRight * (position.x * uProj.x * uProj.y) + uCamUp * (position.y * uProj.x));
  // a place on this line of sight inside the layer: where it meets the layer's lower middle
  float rc = length(uCamPlanetPos), rm = uLayer.x + 0.4 * uLayer.y, b = dot(uCamPlanetPos, dir), disc = b * b - rc * rc + rm * rm;
  float t = 5000.0;
  if (disc > 0.0) { float sq = sqrt(disc); t = -b - sq > 0.0 ? -b - sq : -b + sq; }
  t = clamp(t, ${glf(HULL.NEAR)}, uCloud.w);
  vec3 mid = uCamPlanetPos + dir * t, upM = normalize(mid);
  vSun = directSun(mid); vSky = skyLight(upM, upM); vSkyDown = skyLight(-upM, upM);
  // (the Sun the mid and high layers leave for the cloud below them, as the march reads it once a ray)
  vec4 B = textureLod(tWxB, vec2(atan(upM.y, upM.x) * WX_INV_2PI_V, acos(clamp(upM.z, -1.0, 1.0)) * WX_INV_PI_V), 0.0);
  vSun *= exp(-${glf(K.MID_K)} * B.r - ${glf(K.HIGH_K)} * B.g);
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;
const HULL_LAY = /* glsl */`
${LIGHTING_PARS}
precision highp sampler3D;
${SKY_FIELD_GLSL}
${SKY_POWER_GLSL}
uniform sampler2D tCloudPass;
uniform float uSlice;
uniform vec2 uPixel, uUsed;
uniform vec3 uCamRight, uCamUp, uCamFwd;
uniform vec4 uProj;
uniform vec4 uCloud;
uniform float uDense;
uniform vec4 uHull;             // y a pixel of the small picture (radians)
uniform vec2 uWin;              // the distances from the eye between which this pass lays the surface (it is laid in three, between the slices of the sheets, the storm cells and the rain, while there are any)
uniform vec4 uBolt[BOLTS];
uniform float uStormLook;
in vec2 vUv;
in vec3 vSun, vSky, vSkyDown;
layout(location = 0) out vec4 fragColor;
${SLICE_GLSL}
${CLOUD_TONE_GLSL}
${STORM_SHADOW_GLSL}
void main() {
  vec2 cells = vec2(float(COLS), float(ROWS)), cell = cloudTile(uSlice);
  vec2 uv = clamp(vUv, 0.5 * uPixel * cells, 1.0 - 0.5 * uPixel * cells);
  vec4 c = texture(tCloudPass, (cell + uv) / cells * uUsed);
  if (c.a < 0.02) discard;
  float s = c.x / c.a, y = clamp(c.y / c.a, 0.0, 1.0), t = c.z / c.a;
  if (t < uWin.x || t >= uWin.y) discard;
  // The clean edge, cut here from the small picture's ramp. Far off the ramp is narrower than
  // three of its pixels (it is never wider than RIM_MAX metres: a far heap must not lose its thin
  // parts), and a clean cut of it would be a stair: there the cut is softened instead.
  float soft = smoothstep(1.0, 2.2, ${glf(HULL.RIM_PX)} * uHull.y * t / ${glf(HULL.RIM_MAX)});
  float a = smoothstep(${glf(HULL.CUT0)} - 0.2 * soft, ${glf(HULL.CUT1)} + 0.5 * soft, c.a);
  if (a <= 0.0) discard;
  vec2 ndc = vUv * 2.0 - 1.0;
  vec3 dir = normalize(uCamFwd + uCamRight * (ndc.x * uProj.x * uProj.y) + uCamUp * (ndc.y * uProj.x));
  float z = t * dot(dir, uCamFwd), n = uProj.z, f = uProj.w;
  if (z <= n) discard;
  gl_FragDepth = 0.5 * clamp((f + n) / (f - n) - 2.0 * f * n / ((f - n) * z), -1.0, 1.0) + 0.5;
  // the place, and what the field holds over it (one read: is it a heap or a deck, how deep)
  vec3 p = uCamPlanetPos + dir * t;
  float r = length(p);
  vec3 up = p / r;
  vec4 A = textureLod(tWxA, wxUV(up), 0.0);
  vec4 Lf = skyLowOf(A);
  float share = skyLowShare(A, Lf), depth = max(Lf.w - Lf.z, 1.0);
  float cover = Lf.x * (1.0 - smoothstep(0.7 * uCloud.w, uCloud.w, t));
  // (the part of a heap that stands in a sheet is the sheet's to show: HULL's note on the deck)
  // (y is the height in the heap's own depth; a sheet goes by the height in the layer)
  a *= mix(1.0, smoothstep(${glf(HULL.DECK_IN0)} * share, ${glf(HULL.DECK_IN1)} * share, y / skyHeapYK(depth, Lf.x)), smoothstep(${glf(CLOUD_RULE.SHEET_BODY0)}, ${glf(CLOUD_RULE.SHEET_BODY1)}, Lf.y));
  if (a <= 0.0) discard;
  // the turn between the two tones, made here
  float inSun = smoothstep(${glf(HULL.TURN0)}, ${glf(HULL.TURN1)}, s);
  float lit, glow, skyK;
  vec3 sunTint;
  cloudTones(1.0, inSun, y, y, depth, share, cover, max(dot(up, uSunDir), 0.0), 0.012 * uDense, true, lit, sunTint, glow, skyK);
  // (a heap in a storm's shadow: at its own place, so the shadow's edge lies on the heaps where it lies on the land)
  ${K.STORM_CAST ? `if (uStormLook > 0.0 && uCellCount + uAnvilCount > 0) { float left = mix(1.0, stormSunLeft(p, uSunDir), uStormLook); lit *= left; glow *= left; skyK *= mix(${glf(K.STORM_CAST_SKY)}, 1.0, left); }` : ''}
  vec3 light = cloudLightOf(vSun, vSky, vSkyDown, cloudPhase(dot(dir, uSunDir)), lit, sunTint, glow, skyK, y, 1.0);
  for (int b = 0; b < BOLTS; b++) {
    if (uBolt[b].w <= 0.0) continue;
    vec3 fb = dir * t - uBolt[b].xyz;
    light += vec3(0.8, 0.88, 1.0) * (uBolt[b].w / (1.0 + dot(fb, fb) / (900.0 * 900.0)));
  }
  if (uSkyGlow[0].w > 0.0 || uSkyGlow[2].w > 0.0) light += skyGlowAt(dir * t);
  vec3 col = aerialPerspective(light / PI, dir * t);
  fragColor = vec4(col * uExposure * a, a);
}`;

// The slices of the distance from the eye (m): six near ones to the volume's reach, then the two
// that hold the storm cells alone, out to CELL_FAR. They are laid out in the small target down a
// column first, so the near six fill the first three columns and the far two the fourth: with no
// storm beyond the reach the fourth column is neither marched nor read.
const SLICE_Z = [0, 300, 900, 2400, 5000, 9000], NEAR_SLICES = 6, FAR_MID = 40000, CELL_FAR = 200000;
const COLS = 4, ROWS = 2, SLICES = COLS * ROWS;
// The small picture's tiles: a sixth of the view each way; under the governor's step
// 'cloud-steps' an eighth (the march near the traveller was 23 to 42 ms of a phone's frame at
// Haven's ground-level views on the big benchmark of build 9d85940, paid by its pixels). It was
// a quarter until 2026-12-02: the heaps beyond 900 m are cut at the screen's own pixels from a
// ramp, so a sixth draws the same outlines from 2.25 times fewer lines of sight (the pairs in
// docs/briefs/from-above-3-clouds-report.md). The target is made for a quarter (SMALL_MOST), so
// any of the three can be tried in a page (__app.sky.cloudVolume.small).
export const SMALL = 6, SMALL_THIN = 8, SMALL_MOST = 4;
// the slice that holds the layer's cloud as a surface, from its own beginning to the reach (sky/heapHull.js)
const HULL_SLICE = SLICE_Z.indexOf(HULL.NEAR);
// ... and, with the surface on, where the three slices behind it begin: the sheets, the storm cells and the rain between HULL.NEAR and
// the reach (m). Three, not two: a slice is laid as a sheet where it BEGINS, so what of it lies behind a ridge inside it is laid
// over the ridge; with one slice from 4 km to the reach a front's rain veiled every mountain 5 to 12 km off.
const CELL_Z = [HULL.NEAR, 3000, 7500];
// flashes that light the cloud from inside at once (the plan's two, in the near and far slices)
export const BOLTS = 2;

export class CloudVolume {
  constructor(renderer) {
    this.renderer = renderer;
    this._enabled = true; this.cellsOnly = false; this.steps = 36; this.small = SMALL; this.def = null; this.noise = null; this.active = false;
    this.target = null; this.tw = 0; this.th = 0; this.farOn = false; this.shafts = true; this.shaftThin = false;
    this.out = new Set();
    this.hull = true;          // beyond HULL.NEAR the layer's cloud is a surface (false: marched as before; ?debug=heapsmarch)
    this.bounds = { base: 0, baseHi: 0, top: 0 };
    this.uniforms = {
      ...lightingUniforms(), tCloudNoise: SKY_UNIFORMS.tCloudNoise, tCloudMap: { value: null }, uSliceZ: { value: new Float32Array(SLICES + 1) },
      uSliceCount: { value: NEAR_SLICES }, uDense: { value: 1 }, uStorm: { value: 0 }, uFair: { value: new THREE.Vector2(0, 300) }, uFieldK: { value: 1 },
      uCloud: { value: new THREE.Vector4(0.5, 0, 1 / 5200, 16000) }, uLayer: { value: new THREE.Vector4(1, 1, 26, 0) },
      uCamRight: { value: new THREE.Vector3() }, uCamUp: { value: new THREE.Vector3() }, uCamFwd: { value: new THREE.Vector3() },
      uProj: { value: new THREE.Vector4() }, uCloudSteer: SKY_UNIFORMS.uCloudSteer, uCloudRise: SKY_UNIFORMS.uCloudRise,
      uSkyLow: SKY_UNIFORMS.uSkyLow, tWxA: SKY_UNIFORMS.tWxA, tWxB: SKY_UNIFORMS.tWxB, tWxC: SKY_UNIFORMS.tWxC,
      uCells: SKY_UNIFORMS.uCells, uCellCount: SKY_UNIFORMS.uCellCount, uAnvils: SKY_UNIFORMS.uAnvils, uAnvilCount: SKY_UNIFORMS.uAnvilCount, uStormLook: SKY_UNIFORMS.uStormLook,
      uBolt: { value: [new THREE.Vector4(), new THREE.Vector4()] }, uShaft: { value: new THREE.Vector4(1, 0, 0, 0) }, uShaftTop: { value: 0 }, uLayerOn: { value: 1 }, uHull: { value: new THREE.Vector4(0, 0.01, HULL.STEPS, 0) }, uCellZ: { value: new Float32Array(CELL_Z.length + 1) },
      // (the powers' marks, glows and made cells' tints: sky/powerSky.js fills them)
      uSkyDist: SKY_UNIFORMS.uSkyDist, uSkyDistN: SKY_UNIFORMS.uSkyDistN, uSkyGlow: SKY_UNIFORMS.uSkyGlow, uSkyTint: SKY_UNIFORMS.uSkyTint,
    };
    const defs = { ...atmosphereDefines(), SPACE_HAZE: 1, OWN_CLOUD_SHADOW: 1, HAZE_UV: 1, SLICES, COLS, ROWS, NEAR_SLICES, BOLTS, CELL_MAX, HULL_SLICE, CELL_SLICES: CELL_Z.length };
    this.march = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, defines: defs, uniforms: this.uniforms, vertexShader: VERT, fragmentShader: MARCH, depthTest: false, depthWrite: false });
    this.allMat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, defines: { COLS, ROWS, SLICES }, uniforms: { tCloudPass: { value: null }, uPixel: { value: new THREE.Vector2() }, uUsed: { value: new THREE.Vector2(1, 1) }, uHullTile: { value: -1 }, uSliceCount: this.uniforms.uSliceCount }, vertexShader: VERT, fragmentShader: ALL, depthTest: false, depthWrite: false });
    this.smoothMat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, defines: { COLS, ROWS }, uniforms: { tCloudPass: { value: null }, uPixel: { value: new THREE.Vector2() }, uUsed: { value: new THREE.Vector2(1, 1) }, uHullTile: { value: -1 } }, vertexShader: VERT, fragmentShader: SMOOTH, depthTest: false, depthWrite: false });
    // A slice is laid as a sheet at the distance where it begins: a grid over the view, each
    // corner at the depth that distance has along its own ray.
    this.layMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, defines: { COLS, ROWS, SLICES },
      uniforms: { tCloudPass: { value: null }, tCloudAll: { value: null }, uSlice: { value: 0 }, uPixel: { value: new THREE.Vector2() }, uUsed: { value: new THREE.Vector2(1, 1) }, uCrisp: { value: 0 }, uY: { value: new THREE.Vector2(-1, 1) }, uSheet: { value: new THREE.Vector4() }, uDist: { value: 0 } }, vertexShader: /* glsl */`
        uniform vec2 uY;         // the part of the view's height this slice can show cloud in (-1 bottom .. 1 top)
        uniform vec4 uSheet;     // x: tan(half the view angle) across, y: up and down, z: near, w: far
        uniform float uDist;     // how far from the eye the slice begins (m)
        out vec2 vUv;
        void main() {
          float y = mix(uY.x, uY.y, position.y * 0.5 + 0.5);
          vUv = vec2(position.x, y) * 0.5 + 0.5;
          vec2 q = vec2(position.x * uSheet.x, y * uSheet.y);
          float z = uDist / sqrt(1.0 + dot(q, q)), n = uSheet.z, f = uSheet.w;
          gl_Position = vec4(position.x, y, z <= n ? -1.0 : min(1.0, (f + n) / (f - n) - 2.0 * f * n / ((f - n) * z)), 1.0);
        }`,
      fragmentShader: LAY, depthTest: true, depthFunc: THREE.LessEqualDepth, depthWrite: false, transparent: true,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    });
    this.sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2, 24, 12), this.layMat); this.sheet.frustumCulled = false;
    this.sheetScene = new THREE.Scene(); this.sheetScene.add(this.sheet);
    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.quad = new THREE.Mesh(tri, this.march); this.quad.frustumCulled = false;
    this.scene = new THREE.Scene(); this.scene.add(this.quad);
    this.camera = new THREE.Camera();
    // the far slices: one full-screen pass each, with every pixel's own depth
    this.farMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, defines: { COLS, ROWS, SLICES, CELL_MAX },
      uniforms: {
        tCloudPass: { value: null }, tCloudAll: { value: null }, uSlice: { value: NEAR_SLICES }, uPixel: { value: new THREE.Vector2() }, uUsed: { value: new THREE.Vector2(1, 1) },
        uCrisp: { value: 0 }, uProj: this.uniforms.uProj, uCamRight: this.uniforms.uCamRight, uCamUp: this.uniforms.uCamUp, uCamFwd: this.uniforms.uCamFwd,
        uCamPlanetPos: this.uniforms.uCamPlanetPos, uDepthOnly: { value: 0 }, uCells: SKY_UNIFORMS.uCells, uCellCount: SKY_UNIFORMS.uCellCount,
      },
      vertexShader: VERT, fragmentShader: LAY_FAR, depthTest: true, depthFunc: THREE.LessEqualDepth, depthWrite: false, transparent: true,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    });
    // the surface, laid: a grid over the view (the light at its corners), each pixel at its own depth
    this.hullMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, defines: { ...atmosphereDefines(), SPACE_HAZE: 1, OWN_CLOUD_SHADOW: 1, COLS, ROWS, SLICES, BOLTS, NEAR_SLICES, HULL_SLICE, CELL_MAX },
      uniforms: { ...this.uniforms, tCloudPass: { value: null }, uSlice: { value: HULL_SLICE }, uPixel: { value: new THREE.Vector2() }, uUsed: { value: new THREE.Vector2(1, 1) }, uWin: { value: new THREE.Vector2(0, 1e9) } },
      vertexShader: HULL_LAY_VERT, fragmentShader: HULL_LAY, depthTest: true, depthFunc: THREE.LessEqualDepth, depthWrite: false, transparent: true,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    });
    // the sheets' slices behind the surface, each bent to where its cloud stands (SHEET_BENT_VERT)
    this.bentMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, defines: { COLS, ROWS, SLICES, CELL_MAX },
      uniforms: {
        tCloudPass: this.layMat.uniforms.tCloudPass, tCloudAll: this.layMat.uniforms.tCloudAll, uSlice: this.layMat.uniforms.uSlice, uPixel: this.layMat.uniforms.uPixel, uUsed: this.layMat.uniforms.uUsed, uCrisp: this.layMat.uniforms.uCrisp,
        tWxA: this.uniforms.tWxA, tWxB: this.uniforms.tWxB, uSkyLow: this.uniforms.uSkyLow, uProj: this.uniforms.uProj, uCamRight: this.uniforms.uCamRight, uCamUp: this.uniforms.uCamUp, uCamFwd: this.uniforms.uCamFwd,
        uCamPlanetPos: this.uniforms.uCamPlanetPos, uShaft: this.uniforms.uShaft, uCells: SKY_UNIFORMS.uCells, uCellCount: SKY_UNIFORMS.uCellCount, uBent: { value: new THREE.Vector2(0, 1) },
      },
      vertexShader: SHEET_BENT_VERT, fragmentShader: LAY, depthTest: true, depthFunc: THREE.LessEqualDepth, depthWrite: false, transparent: true,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    });
    this.bentSheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2, 64, 32), this.bentMat); this.bentSheet.frustumCulled = false;
    this.bentScene = new THREE.Scene(); this.bentScene.add(this.bentSheet);
    this.bent = true;        // (false: the sheets' slices laid flat where each begins, as they were: for before and after)
    this.hullSheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2, 24, 12), this.hullMat); this.hullSheet.frustumCulled = false;
    this.hullScene = new THREE.Scene(); this.hullScene.add(this.hullSheet);
    this.farQuad = new THREE.Mesh(tri, this.farMat); this.farQuad.frustumCulled = false;
    this.farScene = new THREE.Scene(); this.farScene.add(this.farQuad);
    this.bolts = [];
  }

  setWorld(world) {
    this.def = world.clouds?.volume ? world.clouds : null;
    this.radius = world.radius;
    this.world = world;
    this._placeAt = null;
    this.bounds.base = 0; this.bounds.baseHi = 0; this.bounds.top = 0; this.looks = null; this.shellBase = null; this.shellTop = null; this.sheetNear = false;
    if (this.def && !this.noise && !this.asked && typeof Worker !== 'undefined') {
      this.asked = true;
      const w = new Worker(new URL('./cloudNoiseWorker.js', import.meta.url), { type: 'module' });
      w.onmessage = (ev) => {
        const N = ev.data.n, tex = new THREE.Data3DTexture(new Uint8Array(ev.data.buffer), N, N, N);
        tex.format = THREE.RGFormat; tex.type = THREE.UnsignedByteType; tex.minFilter = tex.magFilter = THREE.LinearFilter;
        tex.wrapS = tex.wrapT = tex.wrapR = THREE.RepeatWrapping; tex.unpackAlignment = 1; tex.generateMipmaps = false; tex.needsUpdate = true;
        this.renderer.initTexture(tex);
        this.noise = tex; SKY_UNIFORMS.tCloudNoise.value = tex; w.terminate();
      };
      w.postMessage({ n: 64 });
    }
  }

  // The shaders of the passes that lay the small picture, made ahead (App.precompile): they are in
  // no scene of the app's, and the surface's is first drawn when the first heap comes within reach.
  precompile(r) { for (const sc of [this.scene, this.sheetScene, this.farScene, this.hullScene, this.bentScene]) r.compile(sc, this.camera); }

  // True while the noise is still being made (screenshots wait for it).
  get busy() { return !!this.def && !this.noise; }

  // The governor's last cloud step ('cloud-volume') puts the field's own heaps and decks on the
  // far shell. It does NOT take the storm cells away: they keep their towers, their darkness,
  // their rain and their strokes, marched at five steps a slice. (A step thins; it does not
  // remove what a place is about.)
  get enabled() { return this._enabled; }
  set enabled(v) { this._enabled = !!v; }
  get farSteps() { return this.steps <= 22 ? 5 : 8; }

  // Is the volume to be drawn this frame? cam: the camera's place (planet-fixed, m);
  // layer: the cloud shell (clouds.js: its map and whether it is on).
  ready(cam, layer) {
    const v = this.def?.volume;
    // (wanted: it would be drawn here if the governor's saving were not on: the governor asks)
    // ABOVE THE VOLUME'S CEILING the layer's own cloud is the far shell's, but a storm tower is
    // nobody's but the march's: while a cell is packed for the shaders the cells alone are still
    // marched from up there, as at the governor's last step. (Dropped whole at the ceiling, every
    // tower went in one frame on the way to space, and the shells kept the holes cut for them.)
    const high = cam.length() - this.radius >= (v?.above ?? 30000), cellsPacked = SKY_UNIFORMS.uCellCount.value > 0;
    this.wanted = !!(v && this.noise && layer.mesh.visible && (!high || cellsPacked));
    // (with a field: nothing to march under a clear sky with no storm cell anywhere in the shaders)
    if (this.wanted && this._sky?.field?.on && !(this.coverNear > 0.03) && !(SKY_UNIFORMS.uCellCount.value > 0)) this.wanted = false;
    // (with the layer off, the cells are still marched while one stands within reach: by the
    // cells the sky system has already packed for the shaders this frame, which is what the
    // march will read. By the frame's own list this could never start: the frame reaches the
    // volume in render(), which does not run while the volume is off.)
    this.cellsOnly = this.wanted && (!this._enabled || high) && cellsPacked;
    this.active = this.wanted && ((this._enabled && !high) || this.cellsOnly);
    return this.active;
  }
  get reach() { return this.def?.volume?.reach ?? 16000; }

  // Where the clouds' base stands: the lowest base and the highest top of the field within
  // reach, snapped to 250 m and only ever widened by a step that has lasted (they shorten the
  // march and nothing else: no value of a cloud comes from them). With no field, the world's own
  // base over the sea.
  place(cam, sky = this._sky || null) {
    // (the frame is kept here as well as in render(): `ready()` is asked before the frame
    // reaches the volume, and it needs the cells to say whether the storms alone are to be
    // marched. With it kept only in render(), a traveller who began with the volume switched
    // off — the governor's floor — had no frame, so no cells, so the volume never ran, so no
    // frame: the storms were never drawn, and the shells kept the hole cut for a tower that
    // was not there.)
    if (sky) this._sky = sky;
    const v = this.def?.volume;
    if (!v) { this.base = null; return; }
    const field = sky?.field, R = this.radius;
    // (a world whose weather has no field yet: the base stands the world file's height over the
    // country smoothed round the traveller, as it did before the field — the whole sky's base
    // then shifts a little as one flies, which is the very fault the field puts right. This path
    // goes when every world has a field; until then it keeps Earth as it was.)
    if (!field?.on) {
      this.lift = this.groundAt ? this.groundAt(cam) : 0;
      this.base = (v.base ?? 1500) + this.lift; this.top = this.base + (v.thick ?? 3000);
      this.bounds.base = this.base; this.bounds.baseHi = this.base; this.bounds.top = this.top; this.rainNear = false; this.coverNear = 1;
      return;
    }
    // (a square of 25 places over the reach, which is as far as the layer is marched: the lowest
    // base and the highest top among them bound the march. A ring of eight at the reach looked
    // past everything between them. Asked again only when the traveller has gone a good way or
    // the clock has moved on: the field is smooth over kilometres and the bounds are snapped to
    // 250 m, so this is 0.2 ms every 300 m, not page work in every frame.)
    const a0 = this._placeAt;
    // (... and at once when the 'now' maps go over to another pair of snapshots: which slices a
    // sheet can stand in is read from the pair's own texels)
    const pairNow = field.pair ? field.pair[1] : null;
    if (a0 && pairNow === this._placePair && Math.abs(sky.t - this._placeT) < 20 && (cam.x - a0[0]) ** 2 + (cam.y - a0[1]) ** 2 + (cam.z - a0[2]) ** 2 < PLACE_GO * PLACE_GO) return;
    this._placeAt = [cam.x, cam.y, cam.z]; this._placeT = sky.t; this._placePair = pairNow;
    const reach = this.reach, out = this._at || (this._at = makeSkyAt());
    let lo = Infinity, loHi = 0, hi = -Infinity, rain = 0, cov = 0, sheetMost = 0;
    const look = (p) => {
      const a = field.at(p, sky.t, out);
      if (a.field.heap > cov) cov = a.field.heap;
      if (a.field.sheet > cov) cov = a.field.sheet;
      if (a.field.sheet > sheetMost) sheetMost = a.field.sheet;
      if (a.base < lo) lo = a.base;
      if (a.base > loHi) loHi = a.base;
      if (a.top > hi) hi = a.top;
      if (a.field.rain > rain) rain = a.field.rain;
    };
    const r = cam.length(), east = [-cam.y, cam.x, 0], el = Math.hypot(east[0], east[1]) || 1;
    east[0] /= el; east[1] /= el;
    const up = [cam.x / r, cam.y / r, cam.z / r];
    const north = [up[1] * east[2] - up[2] * east[1], up[2] * east[0] - up[0] * east[2], up[0] * east[1] - up[1] * east[0]];
    const p = [0, 0, 0];
    // (49 places, 5.3 km apart to a little beyond the reach)
    for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) {
      const ce = i * reach / 3 * 1.1, cn = j * reach / 3 * 1.1;
      for (let k = 0; k < 3; k++) p[k] = cam.getComponent(k) + east[k] * ce + north[k] * cn;
      look(p);
    }
    // Is there any low cloud within reach at all? Under a clear sky the march, its two small
    // passes and the six layers laid from it were all made every frame and drew nothing: now
    // they are not made (ready()). A cover the places miss (a cap a kilometre wide between
    // two of them) is drawn by the far shell, which then reaches to the traveller, until a
    // place finds it.
    this.coverNear = cov;
    if (!(lo < Infinity)) { lo = v.base ?? 1500; loHi = lo; hi = lo + (v.thick ?? 3000); }
    // (snapped to 250 m with a margin either way, and only changed when the step has lasted: a
    // bound that followed every frame's reading would shorten the march by a different amount
    // every frame, and a cloud at its edge would flicker)
    // (what the far shell takes for its mean height, how far the layer reaches and the like: the
    // looks' own lowest base and highest top, snapped, as they always were)
    const snap = (b, lo, hi, loHi) => {
      const step = 250, baseWant = Math.floor((lo - step) / step) * step, topWant = Math.ceil((hi + step) / step) * step;
      if (!b.top || baseWant < b.base - 1 || baseWant > b.base + step + 1) b.base = baseWant;
      if (!b.top || topWant > b.top + 1 || topWant < b.top - step - 1) b.top = topWant;
      const hiWant = Math.ceil((loHi + step) / step) * step;
      if (!b.baseHi || hiWant > b.baseHi + 1 || hiWant < b.baseHi - step - 1) b.baseHi = hiWant;
    };
    const lk = this.looks || (this.looks = { base: 0, baseHi: 0, top: 0 });
    snap(lk, lo, hi, loHi);
    this.shellBase = lk.base; this.shellTop = Math.max(lk.top, lk.base + 500);
    // THE MARCH'S BOUNDS FROM EVERY TEXEL. The looks above are 5 km apart and the field's maps
    // 1.5 km a texel: the tallest heap between two looks stood over the highest top found, and the
    // march cut it flat at a height that changed as one flew (the review's finding). Where the
    // snapshots the maps are blended from are at hand, the bounds are theirs: nothing the maps
    // hold within reach is lower than the lowest texel's base or higher than the highest's top.
    const snaps = field.snaps, pair = field.pair;
    const held = snaps && pair ? [snaps.get(pair[0]), snaps.get(pair[1])].filter((x) => x && x.A) : [];
    if (held.length) {
      // (and which of the sheets' three slices a sheet can stand in: the others are neither marched nor laid)
      const rings = { alt: r - R, z: [...CELL_Z, reach], go: PLACE_GO, wet: CELL_Z.map(() => false), rain: CELL_Z.map(() => false) };
      const bb = hullBoundsJS(held, Math.asin(cam.z / r), Math.atan2(cam.y, cam.x), reach * 1.1 + PLACE_GO, R, rings);
      this.sheetIn = bb ? rings.wet : null; this.rainIn = bb && held.every((x) => x.B) ? rings.rain : null;
      if (bb) { lo = bb.base; loHi = bb.baseHi; hi = bb.top; sheetMost = Math.max(sheetMost, bb.sheet); }
    }
    const b = this.bounds;
    snap(b, lo, hi, loHi);
    this.base = b.base; this.top = Math.max(b.top, b.base + 500);
    // (is any rain falling within reach? Where none is, the shafts' looks into the field are not
    // made at all: a fair day pays nothing for them)
    this.rainNear = rain > 0.05;
    // (is any sheet within reach? Only then do the three slices behind the surface's march the layer)
    this.sheetNear = sheetMost > 0.012;
    // (no snapshots at hand yet: every slice may hold a sheet, and the place is asked again next
    // frame. Asked once at the start and never again while the traveller stood still, the bounds
    // stayed the looks' and every slice was marched and laid for good: scripts/heap-count.mjs
    // counted 8 passes over the noon view where 5 were due.)
    if (!held.length) { this.sheetIn = null; this.rainIn = null; this._placeAt = null; }
  }

  // The world's coarse elevation (its first bundled raster: whole-world, Int16 metres), for
  // the height the cloud base stands over. null: none.
  setGround(raster) {
    if (!raster || !raster.wrap) { this.groundAt = null; return; }
    const { data, width: W, height: H } = raster, lon0 = raster.lon0 ?? 0, lat0 = raster.lat0 ?? 90, lat1 = raster.lat1 ?? -90;
    const at = (lat, lon) => {
      const fx = (((lon - lon0) / 360) % 1 + 1) % 1 * W - 0.5, fy = Math.min(H - 1.001, Math.max(0, (lat0 - lat) / (lat0 - lat1) * H - 0.5));
      const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0, xa = ((x0 % W) + W) % W, xb = (xa + 1) % W;
      const sc = raster.scale ?? 1, h = (x, y) => Math.max(0, data[y * W + x] * sc);
      return (h(xa, y0) * (1 - tx) + h(xb, y0) * tx) * (1 - ty) + (h(xa, y0 + 1) * (1 - tx) + h(xb, y0 + 1) * tx) * ty;
    };
    this.groundAt = (p) => {
      const len = p.length(), lat = Math.asin(p.z / len) * 57.29578, lon = Math.atan2(p.y, p.x) * 57.29578, k = 1 / Math.max(0.2, Math.cos(lat / 57.29578));
      let sum = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) sum += at(Math.max(-89.9, Math.min(89.9, lat + j * 0.4)), lon + i * 0.4 * k);
      return sum / 9;
    };
  }

  // Lightning inside the cloud: the uBolt setter (sky/skySystem.js calls it each frame with the
  // flashes package D hands it). list: up to BOLTS of { pos: [x, y, z] planet axes (m), power }.
  setBolts(list) {
    this.bolts.length = 0;
    if (list) for (const b of list) { if (this.bolts.length >= BOLTS) break; if (b && b.power > 0) this.bolts.push(b); }
  }

  // The governor's savings and the benchmark's parts (sky/skySystem.js calls these).
  saving(id, off) {
    if (id === 'rain-shafts') this.shaftThin = !!off;
    else if (id === 'cloud-steps') { this.steps = off ? 22 : 36; this.small = off ? SMALL_THIN : SMALL; }
  }
  live(id) { return id === 'rain-shafts' ? !!this.wanted && this.shafts > 0 : !!this.wanted; }
  has(id) { return id === 'rain-shafts' || id === 'cells-far'; }
  partOut(id, out) { if (out) this.out.add(id); else this.out.delete(id); }

  // the bound target's old picture is not wanted (WebGL 2: invalidateFramebuffer)
  _drop(r) { const gl = r.getContext?.(); if (gl?.invalidateFramebuffer) gl.invalidateFramebuffer(gl.FRAMEBUFFER, [gl.COLOR_ATTACHMENT0]); }

  // Step 1: the small picture, before the main one is begun. post: the Post (for the view's
  // size); rig: the camera rig; time (s, the wall clock); layer: the cloud shell; wind: the
  // terrain's wind uniform (not read: the clouds' motion is the steering's); weather:
  // weather.js (a world without a field: its storminess); sky: the sky system's frame.
  render(post, rig, time, layer, wind, weather, sky = null) {
    const r = this.renderer, v = this.def.volume, u = this.uniforms;
    const field = sky?.field, hasField = !!field?.on;
    this._sky = sky;
    this.place(rig.pos, sky);
    const base = this.base, thick = Math.max(500, this.top - this.base);
    // (a world with no field: the storm the world's weather gives, eased in as before)
    const storm = hasField ? 0 : (weather?.storminess || 0), squall = hasField ? 0 : (weather?.squall || 0);
    this.stormNow = this.stormNow == null || this.lastTime == null || time < this.lastTime ? storm : this.stormNow + (storm - this.stormNow) * Math.min(1, 1.2 * Math.min(0.2, time - this.lastTime));
    const sN = this.stormNow;
    // (lightning inside the cloud: what the sky system handed over, setBolts; camera-relative here)
    for (let b = 0; b < BOLTS; b++) {
      const bolt = this.bolts[b];
      if (bolt && bolt.power > 0) u.uBolt.value[b].set(bolt.pos[0] - rig.pos.x, bolt.pos[1] - rig.pos.y, bolt.pos[2] - rig.pos.z, bolt.power);
      else u.uBolt.value[b].set(0, 0, 0, 0);
    }
    // Is a cell standing beyond the reach? Only then are the two far slices marched and laid.
    const cells = sky?.cells || [];
    this.farOn = !this.out.has('cells-far') && cells.some((c) => c.dist > this.reach && c.dist < CELL_FAR);
    // (with the layer off the far shell shows it everywhere: it must not fade out near the
    // traveller, who would then fly through a hole in the sky)
    u.uLayerOn.value = this.cellsOnly ? 0 : 1;
    this.hullNow = this.hull && hasField && HULL_SLICE > 0;
    if (this.cellsOnly) layer.uniforms.uNearFade.value = 0;
    const slices = this.farOn ? SLICES : NEAR_SLICES;
    u.uSliceCount.value = slices;
    this.hasCellsNear = cells.some((c) => c.dist < this.reach + CELL_WIDE);
    // (how far each is and how far it reaches from its centre: its tower, its lean and its rain's drift)
    this.cellSpans = cells.map((c) => [c.dist, (c.radius || 5000) + 3500]);
    // (rain falls out of the cloud above: only a world whose weather says where it rains has it)
    // (0: none; 1: the cells' shafts alone; 2: a deck is raining within reach as well)
    const cellRain = cells.some((c) => c.dist < CELL_FAR && c.rain > 0);
    this.shafts = hasField && !this.out.has('rain-shafts') && (this.rainNear || cellRain) ? (this.rainNear ? 2 : 1) : 0;
    const phase = ((sky?.noiseT ?? 0) * K.SHAFT_FALL / (v.scale ?? 5200) * 1.7) % 1;
    u.uShaft.value.set(this.shafts, this.shaftThin ? 1 : 0, phase < 0 ? phase + 1 : phase, this.bounds.baseHi || base);
    // the highest base anything rains from, the deck's and the cells' (the gate above; a cell
    // 100 km off can have its base over everything the field holds within the reach)
    let shaftTop = this.shafts > 1.5 ? (this.bounds.baseHi || base) : 0;
    for (const c of cells) if (c.rain > 0 && c.dist < CELL_FAR && c.base > shaftTop) shaftTop = c.base;
    u.uShaftTop.value = shaftTop;
    // The target is as large as the view can ever be (eight pictures of a quarter of the canvas
    // each way) and only the part the governor's resolution asks for is used, as with the main
    // picture: made anew at every resolution step it cost an allocation in the middle of the
    // very frames that were late already.
    const fw = Math.max(8, Math.ceil(post.width / SMALL_MOST)) * COLS, fh = Math.max(4, Math.ceil(post.height / SMALL_MOST)) * ROWS;
    if (!this.target || this.fw !== fw || this.fh !== fh) {
      this.target?.dispose(); this.smooth?.dispose(); this.all?.dispose();
      // (all the cloud along each line of sight: one slice's size, one number a pixel, 16 bits:
      // the clean edge is cut where it passes 0.18 to 0.5, and steps of a 255th would show in it)
      this.all = new THREE.WebGLRenderTarget(fw / COLS, fh / ROWS, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false });
      this.all.texture.wrapS = this.all.texture.wrapT = THREE.ClampToEdgeWrapping; this.all.scissorTest = true;
      const make = () => { const t = new THREE.WebGLRenderTarget(fw, fh, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false }); t.texture.wrapS = t.texture.wrapT = THREE.ClampToEdgeWrapping; t.scissorTest = true; return t; };
      this.target = make(); this.smooth = make();          // (as marched; and with the grain taken out)
      this.fw = fw; this.fh = fh;
    }
    const tileW = Math.max(8, Math.round(post.viewW / this.small)), tileH = Math.max(4, Math.round(post.viewH / this.small));
    // (the governor's step 'cloud-steps' thins the surface's search as it thins the march)
    // (the surface's search and its edge's ramp go by a pixel of a QUARTER of the view, whatever
    // the small picture's size: by its own pixel at a sixth the steps grew half as long again and
    // stepped over the thin parts of heaps, and the ramp widened, both of which changed outlines)
    u.uHull.value.set(this.hullNow ? 1 : 0, 2 * Math.tan(rig.fov * Math.PI / 360) / Math.max(4, Math.round(post.viewH / SMALL_MOST)), this.steps <= 22 ? HULL.STEPS_THIN : HULL.STEPS, this._wetMask());
    // The whole of the view that the slices are laid out in (every tile at its own place), and
    // the part of it that is drawn: the slices go down a column first, so the six near ones are
    // the first three columns and with no storm beyond the reach the fourth is neither drawn nor
    // read, and the target is used in part exactly as it was before the far slices.
    const tw = tileW * COLS, th = tileH * ROWS, twUsed = tileW * (this.farOn ? COLS : Math.ceil(slices / ROWS));
    this.tw = tw; this.th = th; this.tileW = tileW; this.tileH = tileH;
    for (const t of [this.target, this.smooth]) { t.viewport.set(0, 0, tw, th); t.scissor.set(0, 0, twUsed, th); }
    u.uCamRight.value.copy(rig.right); u.uCamUp.value.copy(rig.up); u.uCamFwd.value.copy(rig.forward);
    u.uProj.value.set(Math.tan(rig.fov * Math.PI / 360), post.viewW / post.viewH, 0, 0); this.aspect = post.viewW / post.viewH;
    const z = u.uSliceZ.value;
    for (let k = 0; k < NEAR_SLICES; k++) z[k] = SLICE_Z[k];
    z[NEAR_SLICES] = this.reach; z[NEAR_SLICES + 1] = FAR_MID; z[SLICES] = CELL_FAR;
    for (let k = 0; k < CELL_Z.length; k++) u.uCellZ.value[k] = CELL_Z[k];
    u.uCellZ.value[CELL_Z.length] = this.reach;
    // (no ray meets the layer nearer than the traveller's distance below its base or above its top)
    const altNow = rig.pos.length() - this.radius;
    this.below = altNow < base; this.minDist = this.hasCellsNear ? 0 : altNow < base ? base - altNow : altNow > base + thick ? altNow - base - thick : 0;
    u.uStorm.value = Math.min(1, sN + 0.4 * squall);
    u.uDense.value = (v.dense ?? 1) * (1 + 0.45 * sN + 0.35 * squall); u.uFair.value.set(hasField ? 0 : (v.fair ?? 0), v.clear ?? 120); u.uFieldK.value = this.radius / (v.scale ?? 5200) * 0.11;
    u.tCloudMap.value = layer.texture;
    u.uCloud.value.set(this.def.cover ?? 0.8, this.def.lon0 === -180 ? 0.5 : 0, 1 / (v.scale ?? 5200), this.reach);
    // (the governor's step count is for the whole ray: shared out among the near slices)
    u.uLayer.value.set(this.radius + base, thick, this.cellsOnly ? 5 : Math.max(3, Math.round(this.steps / NEAR_SLICES) + 1), this.farSteps);
    this.lastTime = time;
    this.quad.material = this.march;
    r.setRenderTarget(this.target);
    // (nothing of this target is kept from the last frame, and only part of it is cleared: say so,
    // or a phone's tile-based GPU reads the whole old target back in before drawing)
    this._drop(r);
    r.setClearColor(0x000000, 0); r.clear(true, false, false);
    r.render(this.scene, this.camera);
    const su = this.smoothMat.uniforms;
    su.tCloudPass.value = this.target.texture; su.uPixel.value.set(1 / tw, 1 / th); su.uUsed.value.set(tw / fw, th / fh);
    su.uHullTile.value = this.hullNow ? HULL_SLICE : -1;
    this.quad.material = this.smoothMat;
    r.setRenderTarget(this.smooth);
    this._drop(r);
    r.clear(true, false, false);
    r.render(this.scene, this.camera);
    // (only where the cloud is cut to clean shapes: the painted look)
    if (G.uPaint.value.x > 0) {
      const au = this.allMat.uniforms;
      au.uHullTile.value = this.hullNow ? HULL_SLICE : -1;
      au.tCloudPass.value = this.smooth.texture; au.uPixel.value.set(1 / tw, 1 / th); au.uUsed.value.set(tw / fw, th / fh);
      this.all.viewport.set(0, 0, tileW, tileH); this.all.scissor.set(0, 0, tileW, tileH);
      this.quad.material = this.allMat;
      r.setRenderTarget(this.all);
    this._drop(r);
      r.clear(true, false, false);
      r.render(this.scene, this.camera);
    }
    this._fresh = true;        // (this frame's small picture is this frame's: see layFar)
  }

  // The far cell sheets, first in the picture: colour with each pixel's own depth, then a
  // depth-only pass where a core is nearly solid. c: { renderer, rig, near, far }.
  // (This one is called every frame, drawn or not: a frame in which the march did not run —
  // debug=noclouds, the benchmark with the clouds left out — must lay nothing, or the picture
  // would show the last frame that did.)
  layFar(c) {
    const fresh = this._fresh;
    this._fresh = false;
    if (!fresh || !this.active || !this.farOn) return;
    const u = this.farMat.uniforms;
    u.tCloudPass.value = this.smooth.texture; u.tCloudAll.value = this.all.texture;
    u.uPixel.value.set(1 / this.tw, 1 / this.th); u.uUsed.value.set(this.tw / this.fw, this.th / this.fh);
    u.uCrisp.value = G.uPaint.value.x;
    this.uniforms.uProj.value.z = c.near; this.uniforms.uProj.value.w = c.far;
    for (let k = NEAR_SLICES; k < SLICES; k++) {
      u.uSlice.value = k;
      for (const depthOnly of [0, 1]) {
        u.uDepthOnly.value = depthOnly;
        this.farMat.depthWrite = depthOnly > 0;
        this.farMat.uniformsNeedUpdate = true;
        c.renderer.render(this.farScene, c.rig.camera);
      }
    }
    this.farMat.depthWrite = false;
  }

  // The stretch from HULL.NEAR to the reach, laid before the two nearest slices. With no sheet,
  // no storm cell and no rain within reach: the surface, once. With any: their three slices from
  // the farthest to the nearest, each a sheet at the distance where it begins (as every slice
  // was laid) and depth written where a tower in it is nearly solid, and after each the part of
  // the surface that lies in that slice's own distances: so a heap is behind the rain and the
  // decks that are nearer than its slice, and a heap behind a tower is hidden.
  // Which of the three slices behind the surface's tile hold anything: those a deck's rain can
  // fall in, those a storm cell or its rain reaches into (its centre
  // within its own reach of the slice's distances) and those a sheet can stand in (place()). As a
  // number for the march (1, 2 and 4 for the three), and slice by slice for the lay.
  // (A raining cell anywhere within 200 km once counted for all three: the noon view, a cell far
  // off behind the traveller, laid 8 passes over the picture where the march had 6.)
  _wetIn(j) {
    if (this.shafts === 2 && (!this.rainIn || this.rainIn[j])) return true;
    const cz = this.uniforms.uCellZ.value, a = cz[j], b = cz[j + 1];
    if (this.cellSpans && this.cellSpans.some((c) => c[0] - c[1] < b && c[0] + c[1] > a)) return true;
    return this.sheetNear && (!this.sheetIn || this.sheetIn[j]);
  }
  _wetMask() { let m = 0; for (let j = 0; j < CELL_Z.length; j++) if (this._wetIn(j)) m += 1 << j; return m; }

  _layHull(near, far, rig) {
    const r = this.renderer, cz = this.uniforms.uCellZ.value, wet = this._wetMask() > 0;
    this.uniforms.uProj.value.z = near; this.uniforms.uProj.value.w = far;
    const h = this.hullMat.uniforms, m = this.layMat, u = m.uniforms;
    h.tCloudPass.value = this.smooth.texture;           // (through the pass that smooths the marched slices: see SMOOTH)
    h.uPixel.value.set(1 / this.tw, 1 / this.th); h.uUsed.value.set(this.tw / this.fw, this.th / this.fh);
    const surface = (a, b) => { if (this.cellsOnly) return; h.uWin.value.set(a, b); this.hullMat.uniformsNeedUpdate = true; r.render(this.hullScene, this.camera); };
    if (!wet) { surface(0, 1e9); return; }
    const f = this.farMat.uniforms;
    f.tCloudPass.value = this.smooth.texture; f.tCloudAll.value = this.all.texture;
    f.uPixel.value.set(1 / this.tw, 1 / this.th); f.uUsed.value.set(this.tw / this.fw, this.th / this.fh); f.uCrisp.value = 0;
    // From the farthest slice to the nearest: a slice's sheet, then the part of the surface that
    // lies from where that slice begins to where the last sheet laid began. A slice that holds
    // nothing lays no sheet, and its part of the surface goes with the next one's.
    let hi = 1e9;
    for (let j = cz.length - 2; j >= 0; j--) {
      if (!(cz[j] < far && this._wetIn(j))) continue;
      u.uY.value.set(-1, 1); u.uSlice.value = HULL_SLICE + 1 + j; u.uDist.value = cz[j];
      m.uniformsNeedUpdate = true;
      if (this.bent) { this.bentMat.uniforms.uBent.value.set(cz[j], cz[j + 1]); this.bentMat.uniformsNeedUpdate = true; r.render(this.bentScene, this.camera); }
      else r.render(this.sheetScene, this.camera);
      if (this.hasCellsNear) {
        f.uSlice.value = HULL_SLICE + 1 + j; f.uDepthOnly.value = 1; this.farMat.depthWrite = true; this.farMat.uniformsNeedUpdate = true;
        r.render(this.farScene, this.camera);
        this.farMat.depthWrite = false; f.uDepthOnly.value = 0;
      }
      const lo = j === 0 ? 0 : cz[j];
      surface(lo, hi); hi = lo;
    }
    if (hi > 0) surface(0, hi);
  }

  // Step 2: over the main picture, once the ground is drawn. near, far: the planes it was drawn
  // with. From the farthest near slice to the nearest, each at the depth where it begins.
  lay(near, far, rig) {
    const r = this.renderer, m = this.layMat, u = m.uniforms;
    // From under the layer a slice that ends at a distance shows cloud only above some height in
    // the sky (a ray must climb to the base within that distance), from over it only below some
    // depth: each pass covers that part of the view and no more.
    const U = rig.localUp, dot = (v) => v.x * U[0] + v.y * U[1] + v.z * U[2];
    const sp = dot(rig.forward), cp = dot(rig.up), level = Math.abs(dot(rig.right)) < 0.03 && cp > 0.2 && this.minDist > 0 && !this.hasCellsNear;
    const pitch = Math.atan2(sp, cp), ty = Math.tan(rig.fov * Math.PI / 360);
    u.tCloudPass.value = this.smooth.texture; u.tCloudAll.value = this.all.texture;
    u.uPixel.value.set(1 / this.tw, 1 / this.th); u.uUsed.value.set(this.tw / this.fw, this.th / this.fh);
    u.uSheet.value.set(ty * this.aspect, ty, near, far); u.uCrisp.value = G.uPaint.value.x;
    if (this.hullNow) this._layHull(near, far, rig);
    for (let k = NEAR_SLICES - 1; k >= 0; k--) {
      if (this.hullNow && k >= HULL_SLICE) continue;
      const z = SLICE_Z[k], end = k + 1 < NEAR_SLICES ? SLICE_Z[k + 1] : this.reach;
      if (z >= far || end < this.minDist) continue;
      let y0 = -1, y1 = 1;
      if (level) {
        const el = Math.asin(Math.min(1, this.minDist / end)) - 0.03;
        if (this.below) { const a = el - pitch; y0 = a > 1.4 ? 2 : a < -1.4 ? -1 : Math.max(-1, Math.tan(a) / ty); }
        else { const a = -el - pitch; y1 = a < -1.4 ? -2 : a > 1.4 ? 1 : Math.min(1, Math.tan(a) / ty); }
        if (y0 >= 1 || y1 <= -1) continue;
      }
      u.uY.value.set(y0, y1);
      u.uSlice.value = k; u.uDist.value = z;
      m.uniformsNeedUpdate = true;
      r.render(this.sheetScene, this.camera);
    }
  }
}
