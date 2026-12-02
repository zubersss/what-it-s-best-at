// Grass round the traveller, with no end to it that one can see.
//
// Near by, tufts of bold blades; farther out, clumps (cards, each the cut-out picture of
// many blades) on coarser lattices, taller and wider the farther the lattice, out to some
// 500 m; beyond, the ground's own grass (terrain/terrainMaterial.js: its colour, the
// wind's waves on it, drifts of flowers) as far as the ground is drawn. Each field comes
// in over a stretch where the one inside it goes out, clump by clump growing from nothing
// and shrinking to nothing, never at one line: there is no ring.
//
// Every lattice is fixed to the ground and wraps round the camera, so moving brings no new
// geometry, only the places that leave behind coming in again ahead. Nothing is kept per
// tuft or clump: a place is its number on the lattice (gl_InstanceID) and a hash. What the
// ground is like there is read from tables kept on the CPU and sent as textures of four
// numbers a place (height above the world's datum, how much grass 0..1, how dry 0 green ..
// 1 gold, and the flowers: whole part which kind, fraction how many): 64 x 64 places
// 1.25 m apart for the blades, 128 x 128 4 m apart and 128 x 128 10 m apart for the
// clumps. They wrap too: only the rows that come in ahead are worked out, a few a frame,
// nearest first.
//
// All of it is measured on a plane through an anchor near the traveller (east, north, up).
// The anchor moves in whole steps of SNAP metres, which every lattice spacing and table
// cell divides, and its axes are carried over rather than worked out afresh, so a move of
// the anchor changes nothing that is drawn (places, hashes, which instance draws a place,
// the tussocks and the tables are counted from an origin carried along with it:
// scripts/grass-place-test.mjs). Heights are put where the round world has them: the plane
// falls away from the ground as d^2 / 2R (0.7 m at 600 m on Haven).
//
// A world has grass if it lists `life.grass` ({ below: metres above the ground under which
// the blades are drawn, mid: under which the clumps are }) and its tiles give a land-cover
// picture.
import * as THREE from 'three';
import { uploadProxy, markUpload } from '../render/uploads.js';
import { LIGHTING_PARS, lightingUniforms } from '../render/lightingGlsl.js';
import { atmosphereDefines } from '../atmosphere/atmosphere.js';
import { localFrame } from '../core/ephemeris.js';
import { TREE_SHADE_VERT, TREE_SHADE_UNIFORMS } from './treeShade.js';
import { fullscreenGeometry } from '../render/fullscreen.js';
import { NB, NBLOCKS, blockWide, TableSummary, latticePhase, visibleBlocks, flowerCells } from './grassBlocks.js';
import { KINDS, flowerTable, FLOWERS_GLSL, GRASS_GLSL, WAVE_K } from './grassRules.js';
import { sampleGrass } from './grassSample.js';
import { DAMAGE_GLSL, DAMAGE_UNIFORMS } from '../powers/damageMap.js';
import { GUST_GLSL, GUST_UNIFORMS } from '../powers/gusts.js';
import { boxOf } from '../powers/scars.js';

const SHADE_N = 36, SHADE_CELL = 40, SHADE_MOVE = 120;   // the land's shadow for the far grass: places a side, metres between them, how far the traveller goes before it is asked again
const SNAP = 40;                 // the anchor moves in steps of this (m)
const RENEW = 60;                // ... when the traveller is this far from it
const PERIOD = 2560;             // the stretches of taller and drier grass repeat after this (m; a multiple of SNAP)
// The ground tables: places a side, metres between them.
const TABLES = { near: { n: 64, cell: 1.25 }, mid: { n: 128, cell: 4 }, far: { n: 128, cell: 10 } };
// The grass, ring by ring outward. All of it is blades: opaque triangles, no cut-out
// anywhere (on the phone the cut-out cards of the middle distance, lying twenty deep over
// each other toward the horizon, cost five times what all the blades did). A ring: cells a
// side, metres between them, blades a cell, a blade's half width at the eye (m) and how
// much wider it is for every metre of distance (far blades are broad teeth: fewer pixels
// across, the same mass), how tall against the nearest, which ground table, where it
// comes in and goes out (m from the eye), how far its blades are turned from facing the
// eye (radians, the whole spread), how far they lean back toward an eye above them, and
// how far a blade can stand from where its cell's middle is taken to be (m: for throwing
// out what is not in the picture).
// (every spacing divides SNAP, so nothing changes when the anchor steps)
export const RINGS = [
  { id: 'feet', grid: 96, spacing: 0.125, blades: 14, wide: 0.013, grow: 0.06, tall: 1, table: 'near', out: [4, 6], yaw: 2.6, back: 0, reach: 1.5, seed: 0 },
  { id: 'near', grid: 125, spacing: 0.32, blades: 12, wide: 0.015, grow: 0.05, tall: 1, table: 'near', in: [4, 6], out: [14, 20], yaw: 2.0, back: 0.5, reach: 1.8, seed: 37 },
  { id: 'nearer', grid: 160, spacing: 0.5, blades: 10, wide: 0.016, grow: 0.05, tall: 1.05, table: 'near', in: [14, 20], out: [30, 39], yaw: 1.6, back: 0.8, reach: 2, seed: 59 },
  { id: 'mid', grid: 150, spacing: 1.0, blades: 9, wide: 0.02, grow: 0.05, tall: 1.12, table: 'mid', in: [30, 39], out: [55, 74], yaw: 1.3, back: 1.2, reach: 3.5, seed: 11, far: true },
  { id: 'far', grid: 160, spacing: 2.5, blades: 6, wide: 0.04, grow: 0.03, tall: 1.3, table: 'mid', in: [55, 74], out: [140, 195], yaw: 1.3, back: 1.2, reach: 5, seed: 23, far: true },
  { id: 'farthest', grid: 220, spacing: 5.0, blades: 4, wide: 0.18, grow: 0.012, tall: 1.7, table: 'far', in: [140, 195], out: [320, 545], yaw: 1.3, back: 1.2, reach: 9, seed: 47, far: true },
];
// The flowers, as single plants: near the eye with leaves and fourteen petals; farther out six
// petals and no leaves, larger, as far as a flower can be told from the grass. Beyond, some
// blades of the far grass are stalks in flower (BLADE_VERT), and the ground has its dusting.
// light: which ring's stretch of the light table they read.
const FLOWERS = [
  { grid: 100, spacing: 0.32, seed: 91, table: 'near', out: [12, 15.5], petals: 14, leaves: 2, grow: 0.018, light: 1 },
  { grid: 128, spacing: 0.8, seed: 131, table: 'mid', in: [12, 15.5], out: [38, 50], petals: 6, leaves: 0, grow: 0.018, light: 3 },
];
// The far blades in flower take over from the last single flowers wherever those are not
// kept: over the stretch where they go out (its `out`), and as they go with the traveller's
// height. By the rule they go by (keepOf, a number of each one's own against the share kept
// there), so as many blades come into flower as single flowers go, each over a metre and
// more of the eye's travel. (By distance alone, behind a test of "more than half", they all
// came in at one line 45 m from the eye, where the single flowers had already thinned to a
// third: a ring where the colour jumped, and from the air a disc without flowers under one.)
// FLOWER_EDGE: how soft the edge is between the blades in flower and those not (their own
// numbers against the drift's share): the share moves a little as the eye does, with how
// squarely it sees the ground, and a blade at the edge turned whole in one step.
const HANDOVER = FLOWERS[FLOWERS.length - 1].out, FLOWER_EDGE = 0.03;
// How many blades may lie over each other along a line of sight before the rest are left
// out, blade by blade (looked along at eye height a full field is twenty deep, and all but
// the front few are hidden), and the share of a field that is kept whatever the angle.
const LAYERS = 5, LAYERS_FLOOR = 0.12;
// How far from the traveller the grass draws anything (its outermost ring, and the reach a blade's
// foot may have past it, m): its shaders read the damage map and the powers' gusts only while one
// of theirs comes within this (Grass._powersNear). POW_SLACK: m the traveller may go before the
// marks are looked at again.
const POW_REACH = Math.max(...RINGS.map((r) => r.out[1] + r.reach)) + 20, POW_SLACK = 60;
const FLOWER_REACH = 2.2;        // how far a flower's foot may be outside the picture before the plant is thrown out (m; a ring's is its `reach`)
// The light on the ground round the traveller (GrassLight below): places a side for each ring.
const LIGHT_N = 96;
// The light an ember gives (the Sun's irradiance is 1, so sunlit grass is some 0.03 and an ember
// on burnt ground five or six times that: a glow by day, a red field at night).
const EMBER = 0.2;

// --- what the powers have done (docs/briefs/powers.md, part F). One record, many readers: the
// damage map (powers/damageMap.js, drawn from the scars) says at every place what is burnt, gone,
// burning, cut and pressed flat, and the powers' gusts (powers/gusts.js) where they blow now; the
// blades, the flowers and the pollen read their own answer from those, in their vertex shaders.
// Nothing here works destruction out on its own. (These functions are run in Node from the
// shader's own text: scripts/grass-damage-test.mjs.)
export const GRASS_POWERS_GLSL = /* glsl */`
  // -- the powers
  uniform vec4 uGrassPow;            // x 1: the damage map and the gusts are read (0: none of the powers' within the grass's reach, or the cost test's switch), y 1: the far rings are bent by the powers too (0: the governor's step), z the embers' clock (s, wrapped at 2 pi; 0 in pictures), w 1: a mark still pressing grass is within its reach (its B layer is read)
  // What the powers have done at a place (camera-relative, planet axes): (burn, gone, heat, cut height m or -1)
  vec4 powersAt(vec3 rel) { return uGrassPow.x > 0.5 ? dmgA(rel) : vec4(0.0, 0.0, 0.0, -1.0); }
  // Gone, for a thing whose own number is own (0..1): an edge where some are gone is ragged by them
  bool powersGone(float gone, float own) { return gone > 0.02 + 0.96 * own; }
  // A blade's height after the powers: burnt to stubble (a fifth of it or so, never nothing), cut at the cut's height
  float powersTall(vec4 d, float tall, float own) {
    float t = tall * (1.0 - d.x * (0.8 - 0.12 * own));
    return d.w >= 0.0 ? min(t, max(d.w, 0.02) * (0.9 + 0.2 * own)) : t;
  }
  // Which way and how far a thing standing at rel is bent by the powers: xy the way on the grass's
  // plane (unit), z how far (radians; 1.45 is lying flat). Pressed flat by a mark (the damage map's
  // B layer: how flat, and the way it lies) and bowed by a gust blowing now, fluttering with the
  // wind's wave (0..1).
  vec3 powerBend(vec3 rel, float wave) {
    if (uGrassPow.x < 0.5) return vec3(0.0);
    #ifdef FAR
    if (uGrassPow.y < 0.5) return vec3(0.0);
    #endif
    vec2 v = vec2(0.0);
    // (the B layer only while some mark presses grass: after a fire or a sword the map holds
    // much and nothing pressed, and every blade would read it for nothing)
    vec4 b = uGrassPow.w > 0.5 ? dmgB(rel) : vec4(0.0);
    if (b.w > 0.0) {
      vec3 d = dmgLeanDir(b);
      vec2 d2 = vec2(dot(d, uGrassEast), dot(d, uGrassNorth));
      float l = length(d2);
      if (l > 0.001) v += d2 * (1.4 * b.w / l);
    }
    vec3 g = gustAt(rel);
    vec2 g2 = vec2(dot(g, uGrassEast), dot(g, uGrassNorth));
    float gs = length(g2);
    if (gs > 0.3) v += g2 * ((1.3 - 1.3 * exp(-gs / 14.0)) * (0.8 + 0.4 * wave) / gs);
    float a = length(v);
    return a > 0.0001 ? vec3(v / a, min(a, 1.45)) : vec3(0.0);
  }
  // A stem bent so: s its tip's way along the ground from the foot (m), v its height over the foot;
  // turned about the foot toward the bend, its length kept and never into the ground: (s, v) again
  vec3 bentStem(vec3 bend, vec2 s, float v) {
    float a = dot(s, bend.xy), c = cos(bend.z), sn = sin(bend.z);
    float a2 = a * c + v * sn, v2 = v * c - a * sn;
    return vec3(s + bend.xy * (a2 - a), max(v2, 0.04 * v));
  }
  // Burnt: char, here and there a tip ashen (y: how far up the blade, 0 foot .. 1 tip); scorched
  // toward straw where the fire's heat is and it has not burnt yet
  vec3 burntColour(vec3 alb, vec4 d, float own, float y) {
    vec3 c = mix(vec3(0.028, 0.025, 0.022), vec3(0.19, 0.18, 0.17), step(0.78, own) * y);
    alb = mix(alb, vec3(0.30, 0.22, 0.09), clamp(d.z * 1.5, 0.0, 1.0) * (1.0 - d.x));
    return mix(alb, c, smoothstep(0.0, 0.55, d.x));
  }
  // An ember's light where the ground is still hot: at the tip more than the foot, flickering, its
  // own (added to the lit colour, times the exposure, held well under a half float's top)
  vec3 emberGlow(float heat, float own, float y) {
    if (heat <= 0.0) return vec3(0.0);
    float fl = 0.7 + 0.3 * sin(uGrassPow.z * 13.0 + own * 40.0) * sin(uGrassPow.z * 7.0 + own * 23.0);
    return min(vec3(1.0, 0.30, 0.06) * (${EMBER.toFixed(3)} * heat * heat * (0.3 + 0.7 * y) * fl * uExposure), vec3(30000.0));
  }
  // -- end of the powers`;

// --- shaders
// A ground table at a place of the plane (at, m from the anchor): the four entries round
// it, blended, and the ground's lie there (metres up per metre east and north).
const TABLE_GLSL = /* glsl */`
  vec4 tableAt(sampler2D t, vec4 info, vec2 at, out vec2 grad) {
    vec2 f = (at + info.xy) / info.z, i = floor(f), w = f - i;
    ivec2 a = ivec2(mod(i, info.w)), b = ivec2(mod(i + 1.0, info.w));
    vec4 t00 = texelFetch(t, a, 0), t10 = texelFetch(t, ivec2(b.x, a.y), 0), t01 = texelFetch(t, ivec2(a.x, b.y), 0), t11 = texelFetch(t, b, 0);
    vec4 g = mix(mix(t00, t10, w.x), mix(t01, t11, w.x), w.y);
    // (the height from the entries that have grass: one without may hold another place's
    // height until it is worked out, and pulled the tufts beside it into the air)
    vec4 has = step(0.001, vec4(t00.g, t10.g, t01.g, t11.g));
    vec4 k = vec4((1.0 - w.x) * (1.0 - w.y), w.x * (1.0 - w.y), (1.0 - w.x) * w.y, w.x * w.y) * (has + 0.001);
    g.r = dot(k, vec4(t00.r, t10.r, t01.r, t11.r)) / (k.x + k.y + k.z + k.w);
    // (the lie from entries that all have grass; level otherwise)
    grad = has.x * has.y * has.z * has.w > 0.5 ? vec2(mix(t10.r - t00.r, t11.r - t01.r, w.y), mix(t01.r - t00.r, t11.r - t10.r, w.x)) / info.z : vec2(0.0);
    return g;
  }
  vec4 tableNearest(sampler2D t, vec4 info, vec2 at) { return texelFetch(t, ivec2(mod(floor((at + info.xy) / info.z + 0.5), info.w)), 0); }`;

export const GRASS_PRELUDE = /* glsl */`
  uniform vec3 uGrassCam, uGrassEast, uGrassNorth, uGrassUp;       // the camera on the anchor's plane: east, north, up (m)
  uniform vec2 uGrassCurve;          // x: the datum's radius less the anchor's, y: 1 / (2 x the world's radius)
  uniform vec4 uGrassWind;           // the wind: xyz where it blows (planet axes), w its speed (m/s)
  uniform vec2 uGrassLie;            // the anchor on the plane counted from the grass's origin, modulo PERIOD (m)
  uniform vec4 uLatOrigin;           // ... and in this lattice's cells: xy modulo 4096 (the cells' numbers), zw modulo GRID (which instance draws which cell)
  uniform float uGrassView;          // the picture's height (pixels), halved
  uniform vec4 uGrassKeep;           // how much is kept by the height of the traveller: x near grass, y far grass; z the governor's share of the far grass, w how much wider it is for it
  uniform vec2 uGrassGov;            // the governor's share of the near grass (x) and of the far grass (y) that is handed over at all
  uniform vec4 uGrassTone;           // x: how dry the grass round the traveller is in the mean (the ground under it is painted with this)
  uniform vec3 uSunDir;
  uniform sampler2D tLight; uniform vec4 uLight;      // the light on the ground (GrassLight): this field's part of it: xy its middle from the anchor (m), z 1 / its span, w its row
  ${GRASS_GLSL}
  ${TABLE_GLSL}
  // how dry a tuft is: mostly what the ground under it is painted as, a little its own place's
  // (by its own place's alone, a green stretch of blades stood on golden ground: a dark smear)
  float dryHere(float own) { return mix(own, uGrassTone.x, 0.7); }
  out vec3 vCol;                     // the colour, lit and seen through the air: all of it worked out here
  vec2 hash2(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
  // the ground's height at a place, measured up from the camera (g: its table entry)
  float groundUp(vec4 g, vec2 at) { return g.r + uGrassCurve.x - dot(at, at) * uGrassCurve.y - uGrassCam.z; }
  // stretches of taller and shorter, greener and drier grass, some metres across (in the
  // ground's own coordinates: a whole number of waves in PERIOD)
  float lieAt(vec2 at) {
    // (two bent waves that cross at a slant: a product of an east wave and a north wave
    // was a chequerboard, woven across the whole field seen from 100 m up)
    vec2 p = (at + uGrassLie) * ${(2 * Math.PI / PERIOD).toFixed(8)};
    return 0.55 * sin(47.0 * p.x + 23.0 * p.y + 2.2 * sin(11.0 * p.y - 7.0 * p.x)) + 0.45 * sin(53.0 * p.y - 19.0 * p.x + 1.7 + 1.9 * sin(9.0 * p.x + 5.0 * p.y + 2.0 * sin(3.0 * p.y - 2.0 * p.x)));
  }  // broad swaths some 90 m across, fresher green and drier gold, that the far field shows too
  // (a whole number of waves in PERIOD, like lieAt)
  float swathAt(vec2 at) {
    vec2 p = (at + uGrassLie) * ${(2 * Math.PI / PERIOD).toFixed(8)};
    return 0.6 * sin(29.0 * p.x - 11.0 * p.y + 1.3 * sin(7.0 * p.y + 3.0 * p.x)) + 0.4 * sin(23.0 * p.y + 13.0 * p.x + 2.1 + 1.1 * sin(5.0 * p.x - 4.0 * p.y));
  }

  // the wind over the field: which way and how hard it bends grass (east, north), and where the wave is (0..1)
  vec3 windAt(vec3 rel, float own) {
    vec2 w2 = vec2(dot(uGrassWind.xyz, uGrassEast), dot(uGrassWind.xyz, uGrassNorth));
    float wave = sin(dot(rel, uGrassWave.xyz) + uGrassWave.w + own * 2.0) * 0.5 + 0.5;
    return vec3(w2 * (0.05 + 0.03 * uGrassWind.w * (0.4 + 0.6 * wave)), wave);
  }
  // kept (1), going (0..1) or gone (0): a share 'k' of a field, this one's own number 'own' (0..1)
  float keepOf(float k, float own) { return clamp((k - own * 0.85) / 0.15, 0.0, 1.0); }
  // The light at a place of the plane: the Sun's on the ground there (its shadows, the
  // clouds', the land's and the slope's own in it), the sky's, and the air's own light
  // between there and the eye; the first two already dimmed by that air. A thing of colour
  // c that takes a share s of the sky is c * (sun + sky * s) + air.
  void lightAt(vec2 at, out vec3 sun, out vec3 sky, out vec3 air) {
    vec2 uv = clamp((at - uLight.xy) * uLight.z + 0.5, ${(0.5 / LIGHT_N).toFixed(6)}, ${(1 - 0.5 / LIGHT_N).toFixed(6)});
    float v = (uv.y + uLight.w) * ${(1 / RINGS.length).toFixed(6)};
    sun = textureLod(tLight, vec2(uv.x / 3.0, v), 0.0).rgb;
    sky = textureLod(tLight, vec2((uv.x + 1.0) / 3.0, v), 0.0).rgb;
    air = textureLod(tLight, vec2((uv.x + 2.0) / 3.0, v), 0.0).rgb;
  }
  #define OUT_OF_PICTURE { vCol = vec3(0.0); gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  // (behind the eye or off the side of the picture, by more than m metres)
  bool outside(vec4 cc, float m) { return cc.w < -m || abs(cc.x) > cc.w + m * (1.0 + projectionMatrix[0][0]) || abs(cc.y) > cc.w + m * (1.0 + abs(projectionMatrix[1][1])); }
  uniform float uExposure;
  ${DAMAGE_GLSL}
  ${GUST_GLSL}
  ${GRASS_POWERS_GLSL}`;

// This instance's cell: its middle from the camera (m), and its number on the ground.
// The field is a window of GRID x GRID cells round the eye, cut into NB x NB blocks of BW
// cells a side; only the blocks the shader could keep anything of are handed over
// (life/grassBlocks.js: uBlocks, uBlockN of them), the instances dealt to them in turn. The
// window's cell w stands (w + uLatPhase) * SPACING - HALF from the eye: the middle of the
// ground's own cell there, whatever the anchor (HALF a whole number of cells: with half a
// cell, every middle fell on an edge between two cells, and rounding chose the cell's number
// afresh as the eye moved). Its number is counted from where the grass began.
// A thinned field (the governor's savings) keeps the cells whose own numbers say so
// (keptCell): the ground's cells, not the window's, or half the field was dealt afresh at
// every step of the eye.
const LATTICE_GLSL = /* glsl */`
  uniform vec4 uBlocks[${NBLOCKS / 4}]; uniform int uBlockN; uniform vec2 uLatPhase;
  vec2 latticeCell(out vec2 own) {
    int k = gl_InstanceID % uBlockN, lid = gl_InstanceID / uBlockN;
    float code = uBlocks[k >> 2][k & 3];
    vec2 w = vec2(mod(code, ${NB}.0), floor(code / ${NB}.0)) * float(BW) + vec2(float(lid % BW), float(lid / BW));
    // (the last row and column of blocks reach past the field: no cell there)
    if (max(w.x, w.y) >= float(GRID)) { own = vec2(0.0); return vec2(1.0e6); }
    // (the ground's cell under the window's, counted from the anchor, and its middle from the
    // eye: from the cell's whole number, so that a place is the same to the last bit whatever
    // the eye's own rounding)
    vec2 n = floor(((w + uLatPhase) * SPACING - HALF + uGrassCam.xy) / SPACING);
    vec2 rc = (n + 0.5) * SPACING - uGrassCam.xy;
    own = mod(n + uLatOrigin.xy, 4096.0) + SEED;
    return rc;
  }
  // (evenly over the ground: a lattice rule of the cell's own number, not a hash)
  bool keptCell(vec2 own, float share) { return fract(dot(own - SEED, vec2(0.7548776662, 0.5698402910))) < share; }`;
// The same for a field whose cells are handed over as a list (the single flowers: only the
// cells that can carry one, grassBlocks.js flowerCells): the window's cell is the instance's own.
const LATTICE_LIST_GLSL = /* glsl */`
  uniform vec2 uLatPhase;
  in vec2 aCell;
  vec2 latticeCell(out vec2 own) {
    vec2 w = aCell;
    vec2 n = floor(((w + uLatPhase) * SPACING - HALF + uGrassCam.xy) / SPACING);
    vec2 rc = (n + 0.5) * SPACING - uGrassCam.xy;
    own = mod(n + uLatOrigin.xy, 4096.0) + SEED;
    return rc;
  }
  bool keptCell(vec2 own, float share) { return fract(dot(own - SEED, vec2(0.7548776662, 0.5698402910))) < share; }`;

// A blade: one triangle standing on the ground. Near the eye a thin leaf among hundreds
// to the square metre; far off a broad tooth, a few to a cell some metres wide.
const BLADE_VERT = /* glsl */`
  in float aBlade;
  uniform sampler2D tTable; uniform vec4 uTab;
  ${GRASS_PRELUDE}
  ${LATTICE_GLSL}
  #ifdef FAR
  ${FLOWERS_GLSL}
  #endif
  void main() {
    vec2 cell, rc = latticeCell(cell);
    if (!keptCell(cell, GOVSHARE)) OUT_OF_PICTURE
    vec2 h = hash2(cell), hb = hash2(cell + 71.3 + aBlade * 7.7), hc = hash2(cell * 1.7 + 5.3 + aBlade * 13.1);
    // (each blade anywhere in its cell and a little beyond: an even field, no rows)
    vec2 foot2 = rc + (hc - 0.5) * (1.15 * SPACING), at = foot2 + uGrassCam.xy;
    float dist = length(foot2);
    // (this ring: in over IN0..IN1 where the one inside it goes out, out over OUT0..OUT1; the traveller's height)
    float ring = (1.0 - smoothstep(OUT0, OUT1, dist)) * KEEP;
    #ifdef IN0
    ring *= smoothstep(IN0, IN1, dist);
    #endif
    if (ring <= 0.0) OUT_OF_PICTURE
    // (not in the picture: thrown out before anything dear is worked out. Two blades in
    // three of a field round the eye are behind it or off to the side.)
    float up0 = groundUp(tableNearest(tTable, uTab, at), at);
    vec4 cc = projectionMatrix * viewMatrix * vec4(uGrassEast * foot2.x + uGrassNorth * foot2.y + uGrassUp * up0, 1.0);
    if (outside(cc, REACH)) OUT_OF_PICTURE
    // (what the powers have done here, read at the foot before anything dear is worked out: where
    // nothing stands any more a blade costs next to nothing, and the edge is ragged blade by blade)
    vec4 dmg = powersAt(uGrassEast * foot2.x + uGrassNorth * foot2.y + uGrassUp * up0);
    if (powersGone(dmg.y, fract(hb.y * 5.71 + hc.y * 3.17))) OUT_OF_PICTURE
    vec2 grad; vec4 g = tableAt(tTable, uTab, at, grad);
    // How thick the grass stands here. Where the land has grass it is all there; only thin
    // land (scrub, scree, the edge of a wood) is thin, and thin in tussocks half a metre
    // across with bare ground between (the same tussocks in every ring), not as an even
    // sprinkle of single blades.
    float dens = clamp(g.g * 2.4 - 0.1, 0.0, 1.0);
    #ifdef FAR
    float own = hb.y;
    #else
    // (which tussock: half-metre squares counted from where the grass began, modulo twice
    // PERIOD; uGrassLie is a whole number of metres. Counted from the anchor's place modulo
    // PERIOD and no further, every tussock was dealt afresh when the anchor crossed a line of
    // PERIOD. The foot's own small number is floored before the whole metres are added: less
    // rounding to carry a foot over an edge.)
    float own = hash2(mod(floor(at * 2.0) + uGrassLie * 2.0, ${2 * PERIOD}.0) + 3.3).x;
    #endif
    // (under new snow the blades go, one by one as it deepens: beaten flat alone, their tips stood
    // out of the snow as a sprinkle of sunlit specks)
    if (own >= dens * (1.0 - clamp(uGrassYear.w - 1.0, 0.0, 1.0))) OUT_OF_PICTURE
    vec3 nrm = normalize(uGrassUp - uGrassEast * grad.x - uGrassNorth * grad.y);
    float base = groundUp(g, at);
    vec3 foot = uGrassEast * foot2.x + uGrassNorth * foot2.y + uGrassUp * base, toCam = normalize(-foot);
    // How squarely the ground is looked at here: from above, or a hillside that faces the eye.
    float rise = clamp(max(dot(toCam, uGrassUp), dot(toCam, nrm)), 0.0, 1.0);
    #ifdef FAR
    // (looked at squarely from farther than some 60 m a blade adds nothing: the ground wears
    // the grass there, and it was a scratch on it. They go one by one, by chance.)
    float square = smoothstep(0.22, 0.5, rise);
    if (hash2(cell + 3.7 + aBlade).y < square * smoothstep(40.0, 90.0, dist) * 1.02) OUT_OF_PICTURE
    #endif
    // (asked before anything the blade is drawn with is worked out: at eye height three blades
    // in four of those in the picture are left out here, and each had its stretch's lie and
    // swath, nine sines, its clump and its seed head worked out first, three times over)
    // How many blades lie over each other along the line of sight: the field's blade area
    // over a square metre of ground, seen at this angle. Beyond LAYERS deep the rest are
    // behind those in front: left out, blade by blade, each by its own number. (This is
    // what bounds the layers the GPU fills: at eye height a full field is twenty deep.)
    // (the governor's share of the ring counts: with half its blades handed over, a field
    // looked along loses none that the eye could see)
    float area = float(BLADES) * GOV * WIDE * 1.25 * (1.0 + GROW * dist) * TALL * 0.41 * (0.6 + 0.6 * g.g) / (SPACING * SPACING);
    float share = clamp(${LAYERS.toFixed(1)} * rise / area, ${LAYERS_FLOOR.toFixed(2)}, 1.0);
    // (by a number of its own, not the one its height and width come from: the blades kept
    // where few are kept would have been the short thin ones, and the field low and flat)
    float keep = keepOf(ring * share, fract(hb.x * 7.13 + hb.y * 3.71)) * clamp((dens - own) / 0.12, 0.0, 1.0);
    if (keep <= 0.0) OUT_OF_PICTURE
    float lie = lieAt(at), swath = swathAt(at);
    // (clumps a metre across of taller and shorter blades, the ground's own: counted from where
    // the grass began, as the tussocks are; and here and there a seed head, taller, its tip pale)
    float clump = hash2(mod(floor(at) + uGrassLie, ${2 * PERIOD}.0) + 9.1).x;
    float seedHead = step(0.9, fract(hb.x * 5.3 + hb.y * 2.9)) * smoothstep(0.25, 0.5, dryHere(g.b) + 0.2 * swath);
    float wide = WIDE * (0.8 + 0.9 * hb.x) * (1.0 + GROW * dist);
    #ifdef FAR
    wide *= uGrassKeep.w;          // (the governor's step: half of them, each wider)
    #endif
    float tall = TALL * (0.24 + 0.34 * hb.x) * (0.6 + 0.6 * g.g) * (1.0 + 0.3 * g.b) * (0.85 + 0.3 * lie) * (0.6 + 0.8 * clump) * (1.0 + 0.5 * seedHead)
      * (1.0 - 0.45 * min(uGrassYear.w, 1.0) - 0.5 * clamp(uGrassYear.w - 1.0, 0.0, 1.0));          // (the season: beaten down in autumn, and under the snow)
    tall *= keep;
    // (the powers: burnt to stubble, cut; a seed head and a flower are the first things to go)
    float headKept = 1.0;
    if (dmg.x > 0.0 || dmg.w >= 0.0) { float t0 = tall; tall = powersTall(dmg, tall, hb.x); headKept = (1.0 - dmg.x) * step(t0 * 0.999, tall); seedHead *= headKept; }
    // (never narrower than about a pixel at its foot: a blade thinner than that lands on a
    // pixel's middle in one frame and misses it in the next, and a field of them crawled as
    // one flew over it)
    wide = max(wide, 0.6 * cc.w / (uGrassView * abs(projectionMatrix[1][1])));
    #ifdef FAR
    // (under a pixel tall: not drawn, where it was a dash; lower where the ground is looked at squarely)
    if (tall * abs(projectionMatrix[1][1]) * uGrassView < cc.w) OUT_OF_PICTURE
    tall *= 1.0 - 0.45 * smoothstep(0.15, 0.6, rise);
    #endif
    // the blade: facing the eye give or take a turn of its own, leaning its own way, bowed by the wind
    vec2 flat2 = dist > 1e-3 ? -foot2 / dist : vec2(0.0, 1.0);
    float yaw = (hb.y - 0.5) * YAW, turn = hc.x * 6.2831853;
    vec2 across = (vec2(-flat2.y, flat2.x) * cos(yaw) + flat2 * sin(yaw)) * wide * position.x;
    vec2 lean = vec2(cos(turn), sin(turn)) * (0.10 + 0.22 * hb.y) * tall + flat2 * (BACK * rise * tall);
    vec3 w = windAt(foot, h.x);
    vec2 blow = w.xy * tall;
    float y = position.y;
    vec2 p2 = foot2 + across * (1.0 - y) + (lean + blow) * y * y;
    float up = base + tall * y * (1.0 - 0.25 * length(lean + blow) / max(tall, 0.01));
    // (the powers: pressed flat, or bowed by a gust: the blade turned about its foot, its length kept)
    vec3 bend = powerBend(foot, w.z);
    if (bend.z > 0.0001) { vec3 b3 = bentStem(bend, (lean + blow) * y * y, up - base); p2 = foot2 + across * (1.0 - y) + b3.xy; up = base + b3.z; }
    vec3 rel = uGrassEast * p2.x + uGrassNorth * p2.y + uGrassUp * up;
    // green grass and dry grass, each darker at the foot (the blades shade each other
    // there); paler where the wind's wave bows them
    // (the wind's waves as bands of lighter and darker grass rolling across the field; the
    // swaths fresher and drier by place)
    float tone = y, shade = (0.85 + 0.3 * h.x) * (0.92 + 0.12 * lie) * (0.86 + 0.28 * w.z), dry = dryHere(g.b) + (h.x - 0.5) * 0.16 + 0.4 * swath + 0.1 * (clump - 0.5);
    shade *= 1.0 + 0.14 * swath;          // (the lush swaths deeper, the dry ones brighter)
    #ifdef FAR
    // (looked down on, or far off, a blade is the ground's own grass colour: its dark foot
    // showing from above was a field of dark specks that ended in an arc)
    tone = mix(y, 0.62, 0.9 * max(smoothstep(0.05, 0.35, rise), smoothstep(120.0, 420.0, dist)));
    shade = mix(shade, 1.0, 0.8 * smoothstep(0.05, 0.35, rise));
    dry -= mix(0.10, 0.2, smoothstep(30.0, 120.0, dist)) * lie;
    #else
    dry -= 0.10 * lie;
    #endif
    vec3 alb = grassColour(dry, tone) * shade;
    // (a seed head's tip pale straw, catching the light)
    alb = mix(alb, vec3(0.42, 0.36, 0.22), seedHead * smoothstep(0.65, 1.0, y) * 0.8);
    float skyShare = 0.55 + 0.45 * tone;
    #ifdef FAR
    // (flowers: in a drift some blades are stalks in flower, their upper part the flower's colour:
    // fewer far off: grass with a dusting, and no band of colour along the skyline. Looked down
    // on, none: a far blade seen from above is a speck on the ground, and a meadow of them a
    // cloud of single-pixel dots; the ground's own tint carries the flowers' colour there.)
    float fk = tableNearest(tTable, uTab, at).a, kind = floor(fk + 0.001);
    vec2 hf = hash2(cell + 5.1 + aBlade);
    // (pale kinds on fewer blades: a white meadow seen from the air was frost)
    float bloom = step(0.5, kind) * fract(fk + 0.001) * (KIND_PALE[clamp(int(kind + 0.5), 0, KIND_N - 1)] > 0.5 ? 0.35 : 0.7) * (1.0 - 0.5 * rise) * (1.0 - 0.7 * smoothstep(60.0, 400.0, dist)) * kindOpen(int(kind + 0.5));          // (and by how far its kind is out on this day)
    // (in flower: its own number under that share, over a soft edge that keeps the share as it
    // was, and none where there is none; and only where the single flowers are not kept, by
    // their own rule: HANDOVER and FLOWER_EDGE above)
    float flowered = clamp((bloom - hf.x) * ${(1 / FLOWER_EDGE).toFixed(3)} + 0.5, 0.0, 1.0) * min(1.0, bloom * ${(2 / FLOWER_EDGE).toFixed(3)}) * (1.0 - keepOf((1.0 - smoothstep(${HANDOVER[0].toFixed(2)}, ${HANDOVER[1].toFixed(2)}, dist)) * uGrassKeep.x, hf.y));
    // (looked down on, its colour goes, blade by blade alike: no blade turns at once)
    flowered *= 1.0 - smoothstep(0.1, 0.5, rise);
    flowered *= headKept;          // (none on a blade burnt or cut below its flower)
    if (flowered > 0.0) { alb = mix(alb, petalColour(kind, h.y), (0.3 + 0.7 * y) * flowered); skyShare = mix(skyShare, 1.0, flowered); }
    #endif
    if (dmg.x + dmg.z > 0.0) alb = burntColour(alb, dmg, hb.y, y);
    vec3 sun, sky, air; lightAt(at, sun, sky, air);
    // (looked at toward the Sun a blade glows: the light comes through it)
    float through = pow(max(dot(normalize(rel), uSunDir), 0.0), 3.0);
    vCol = alb * (sun * (1.0 + 0.7 * through * y) + sky * skyShare) + air;
    if (dmg.z > 0.0) vCol += emberGlow(dmg.z, hb.x, y);
    gl_Position = projectionMatrix * viewMatrix * vec4(rel, 1.0);
  }`;

// A flower: a stem (part 0), LEAVES leaves at its foot, NPET petals, a middle; each part two
// triangles (the stem a ribbon, the rest a kite: x across -0.5..0.5 at y 0.55, y out 0..1).
// What the petals are depends on the kind's habit (grassRules.js): a cup's petals round its
// middle as a shallow bowl, a spike's florets up the stem, an umbel's on a flat-topped spray,
// a globe's round a ball, a turf flower's tiny heads scattered among the blades, a cushion's
// mound on the ground. Nothing but the turf's tiny heads is turned to the eye: a head faces
// up, tilted its own way and a little toward the Sun, and is seen from the side as a side
// view (a bowl, its back, its stem); spikes and balls are set round their stems in the
// ground's own axes. Near the eye fourteen petals and two leaves; farther out six and none.
const FLOWER_VERT = /* glsl */`
  in float aPart;
  uniform sampler2D tTable; uniform vec4 uTab;
  ${GRASS_PRELUDE}
  ${LATTICE_LIST_GLSL}
  ${FLOWERS_GLSL}
  void main() {
    vec2 cell, rc = latticeCell(cell);
    if (!keptCell(cell, uGrassGov.x)) OUT_OF_PICTURE
    vec2 h = hash2(cell), h2 = hash2(cell + 23.9), h3 = hash2(cell + 57.1);
    vec2 rel2 = rc + (h - 0.5) * 0.9 * SPACING, at = rel2 + uGrassCam.xy;
    float dist = length(rel2);
    float ring = (1.0 - smoothstep(OUT0, OUT1, dist)) * uGrassKeep.x;
    #ifdef IN0
    ring *= smoothstep(IN0, IN1, dist);
    #endif
    if (ring <= 0.0) OUT_OF_PICTURE
    // (which kind grows here is not something to blend: the nearest entry says, asked a little
    // off the plant's own place, so that a clump's edge is ragged, not the table's square)
    vec4 gn = tableNearest(tTable, uTab, at + (h3 - 0.5) * uTab.z);
    float kind = floor(gn.a + 0.001);
    // (big heads stand wider apart: a lattice full of heads a hand across was a carpet that
    // hid the grass. As many of a kind's heads to the square metre as cover the same ground.)
    float headSize = KIND_SHAPE[clamp(int(kind + 0.5), 0, KIND_N - 1)].y;
    // (the season: a kind's flowers come out one by one, each by its own number, and go the same way)
    if (h3.y * 0.999 >= kindOpen(int(kind + 0.5))) OUT_OF_PICTURE
    if (kind < 0.5 || h2.x >= fract(gn.a + 0.001) * 1.1 * min(1.0, pow(0.036 / headSize, 2.0))) OUT_OF_PICTURE
    if (outside(projectionMatrix * viewMatrix * vec4(uGrassEast * rel2.x + uGrassNorth * rel2.y + uGrassUp * groundUp(gn, at), 1.0), ${FLOWER_REACH.toFixed(1)})) OUT_OF_PICTURE
    // (what the powers have done here: gone with the grass, or burnt away, each plant by a number of its own)
    vec4 dmg = powersAt(uGrassEast * rel2.x + uGrassNorth * rel2.y + uGrassUp * groundUp(gn, at));
    if (powersGone(max(dmg.y, dmg.x), fract(h2.x * 7.31 + h3.y * 3.17))) OUT_OF_PICTURE
    vec2 grad; vec4 g = tableAt(tTable, uTab, at, grad);
    float keep = step(0.1, g.g) * keepOf(ring, h.x);
    if (keep <= 0.0) OUT_OF_PICTURE
    int ki = clamp(int(kind + 0.5), 0, KIND_N - 1);
    vec4 shp = KIND_SHAPE[ki];
    float habit = shp.x;
    // (a dandelion gone to seed: a white clock)
    bool clock = ki == 17 && h2.y > 0.62;
    if (clock) habit = 4.0;
    // as tall as its kind in grass of middling height, taller in tall grass: the heads stand clear;
    // each plant a size of its own (young and old, small and large)
    float stem = shp.z * (0.75 + 0.5 * h2.y) * mix(1.0, (0.6 + 0.6 * g.g) * (1.0 + 0.3 * g.b) / 1.2, 0.7) * keep;
    float size = shp.y * (0.7 + 0.6 * h.y) * (1.0 + dist * FGROW) * keep;
    // (cut below its head: the head is gone and the stem ends at the cut; the leaves at its foot stay)
    if (dmg.w >= 0.0 && dmg.w < stem) { if (aPart > float(LEAVES) + 0.5) OUT_OF_PICTURE stem = max(dmg.w, 0.01); }
    float base = groundUp(g, at);
    vec3 foot = uGrassEast * rel2.x + uGrassNorth * rel2.y + uGrassUp * base;
    vec3 w = windAt(foot, h.x);
    vec2 top2 = rel2 + ((h - 0.5) * 0.24 + w.xy * 1.3) * stem;
    vec3 top = uGrassEast * top2.x + uGrassNorth * top2.y + uGrassUp * (base + stem);
    // (the powers: pressed flat or bowed by a gust, the stem turned about its foot, its length kept)
    vec3 bend = powerBend(foot, w.z);
    if (bend.z > 0.0001) { vec3 b3 = bentStem(bend, top2 - rel2, stem); top2 = rel2 + b3.xy; top = uGrassEast * top2.x + uGrassNorth * top2.y + uGrassUp * (base + b3.z); }
    vec3 toCam = normalize(-top), side = normalize(cross(uGrassUp, toCam) + uGrassEast * 1e-4);
    // the plant's own axes on the ground (turned its own way: the same from wherever it is seen)
    float turn = h3.x * 6.2831853;
    vec3 ax = uGrassEast * cos(turn) + uGrassNorth * sin(turn), ay = cross(uGrassUp, ax);
    // which way the head faces: up, tilted its own way, and a little toward the Sun
    vec3 sunFlat = uSunDir - uGrassUp * dot(uSunDir, uGrassUp);
    vec3 face = normalize(uGrassUp + ax * (0.3 + 0.65 * h3.y) + sunFlat * 0.3);
    if (bend.z > 0.0001) face = normalize(face + (uGrassEast * bend.x + uGrassNorth * bend.y) * (2.0 * sin(bend.z)));
    vec3 col, rel, pn = face; float skyShare = 1.0;
    float petal = aPart - 1.0 - float(LEAVES);          // which petal (0 .. NPET - 1); NPET: the middle
    vec3 petalCol = clock ? vec3(0.80, 0.80, 0.76) : petalColour(kind, fract(h2.y + (habit > 1.5 || habit < 0.5 ? petal * 0.37 : 0.0)));
    // (a pixel at the head: stems and the like are never thinner than about one)
    float px = length(top) / (uGrassView * abs(projectionMatrix[1][1]));
    if (aPart < 0.5) {
      // the stem: a ribbon from the foot to the head, never thinner than about a pixel
      if (habit < 0.5 || habit > 4.5) OUT_OF_PICTURE
      float sw = max(0.0045 * (1.0 + 0.4 * shp.z), 0.5 * px);
      rel = mix(foot, top, position.y) + side * position.x * sw * (1.0 - 0.4 * position.y);
      col = grassColour(0.1, 0.25 + 0.4 * position.y); skyShare = 0.5 + 0.3 * position.y; pn = uGrassUp;
    } else if (petal < 0.0) {
      // a leaf at the foot, out to one side and the other
      if (habit < 0.5 || habit > 4.5) OUT_OF_PICTURE
      float a = turn + aPart * 3.3, len = (0.10 + 0.5 * shp.y) * (1.0 + dist * 0.05) * keep;
      vec3 o = uGrassEast * cos(a) + uGrassNorth * sin(a), across = cross(o, uGrassUp);
      rel = foot + (o * position.y + across * position.x * 0.4) * len + uGrassUp * (0.02 + 0.7 * len * position.y * (1.0 - 0.4 * position.y));
      col = grassColour(0.05, 0.3 + 0.4 * position.y); skyShare = 0.6 + 0.3 * position.y; pn = normalize(uGrassUp - o * 0.6);
    } else if (habit < 0.5) {
      // turf: each petal a tiny head of its own, low among the blades, anywhere in the cell
      // (a centimetre across: only these are turned partly toward the eye, or they would be nothing)
      if (petal > float(NPET) - 0.5) OUT_OF_PICTURE
      vec2 hp = hash2(cell + petal * 3.17 + 1.3), off = (hp - 0.5) * (1.7 * SPACING);
      vec3 c = uGrassEast * (rel2.x + off.x) + uGrassNorth * (rel2.y + off.y) + uGrassUp * (base + dot(grad, off) + stem * (0.6 + 0.8 * hp.x));
      vec3 n = normalize(uGrassUp + toCam * 0.4), a = normalize(cross(n, uGrassEast + uGrassUp * 0.3)), b = cross(n, a);
      float ang = hp.y * 6.2831853, s = size * 2.2;
      vec2 q0 = vec2(position.x, position.y - 0.5), q = vec2(q0.x * cos(ang) - q0.y * sin(ang), q0.x * sin(ang) + q0.y * cos(ang));
      rel = c + (a * q.x + b * q.y) * s;
      col = petalCol * (0.85 + 0.2 * position.y);
    } else if (habit < 1.5) {
      // a cup: its petals round the middle as a shallow bowl on the head's own axes
      float n = min(shp.w, float(NPET));
      bool mid = petal > float(NPET) - 0.5;
      if (!mid && petal > n - 0.5) OUT_OF_PICTURE
      vec3 a = normalize(cross(face, ay)), b = cross(face, a);
      float ang = petal * 6.2831853 / n + h.x * 6.2831853, c = cos(ang), s = sin(ang);
      // (few petals: broad ones that overlap, a poppy's deep bowl; many: narrow rays, a daisy's, nearly flat)
      float wx = (n < 4.5 ? 2.0 : n < 6.5 ? 1.45 : 6.6 / n), deep = n < 4.5 ? 0.62 : n < 6.5 ? 0.42 : 0.18, big = shp.y > 0.08 ? 1.15 : 1.0;
      vec2 q0 = mid ? vec2(position.x * 1.1 * big, position.y * 0.34 * big - 0.17 * big) : vec2(position.x * wx, position.y), q = vec2(q0.x * c - q0.y * s, q0.x * s + q0.y * c);
      float lift = mid ? 0.08 + 0.22 * position.y : deep * position.y * position.y;
      rel = top + (a * q.x + b * q.y + face * lift) * size;
      // (a petal's own lie: rising toward its tip, the bowl's inside facing in and up)
      pn = mid ? face : normalize(face - (a * c + b * s) * (2.0 * deep * position.y));
      col = mid ? KIND_MID[ki] : petalCol * (0.80 + 0.28 * position.y);
    } else if (habit < 2.5) {
      // a spike: florets one above another up the top of the stem, round it in turn, smaller toward the tip
      // (full enough to read as one tall coloured spire among the grass, not a few specks)
      float n = min(shp.w, float(NPET));
      if (petal > n - 0.5) OUT_OF_PICTURE
      float t = petal / max(n - 1.0, 1.0), a = petal * 2.39996 + turn, s = size * (1.35 - 0.75 * t) * (24.0 / (8.0 + float(NPET)));
      vec3 c = mix(foot, top, 0.56 + 0.44 * t), o = ax * cos(a) + ay * sin(a);
      // (a foxglove's bells hang; a lupin's florets stand out and up)
      float droop = ki == 12 || ki == 22 ? -0.75 : 0.35;
      rel = c + cross(o, uGrassUp) * (position.x * 1.0 * s) + (o * 0.95 + uGrassUp * droop) * (position.y * s);
      pn = normalize(o + uGrassUp * 0.5);
      col = petalCol * (0.75 + 0.35 * position.y);
    } else if (habit < 3.5) {
      // an umbel: tiny florets on a flat-topped spray, tilted a little its own way
      if (petal > float(NPET) - 0.5) OUT_OF_PICTURE
      vec3 n = normalize(uGrassUp + ax * 0.2 * h3.y), a = normalize(cross(n, ay)), b = cross(n, a);
      float r = sqrt((petal + 0.5) / float(NPET)), ang = petal * 2.39996 + turn, s = 0.52 * sqrt(14.0 / float(NPET));
      vec2 q0 = vec2(position.x * 2.0, position.y - 0.5) * s, q = vec2(r * cos(ang), r * sin(ang)) + vec2(q0.x * cos(ang) - q0.y * sin(ang), q0.x * sin(ang) + q0.y * cos(ang));
      rel = top + (a * q.x + b * q.y + n * (0.3 * (1.0 - r * r))) * size;
      pn = n;
      col = petalCol * (0.82 + 0.2 * position.y);
    } else if (habit < 4.5) {
      // a globe: florets standing out all round a ball
      if (petal > float(NPET) - 0.5) OUT_OF_PICTURE
      float z = 1.0 - 2.0 * (petal + 0.5) / float(NPET), rr = sqrt(max(0.0, 1.0 - z * z)), ang = petal * 2.39996 + turn;
      vec3 d = ax * (rr * cos(ang)) + ay * (rr * sin(ang)) + uGrassUp * z, e = normalize(cross(d, uGrassUp + ax * 0.3));
      rel = top + (d * (0.15 + 0.85 * position.y) + e * (position.x * 1.3)) * size * (clock ? 1.25 : 1.0);
      pn = d;
      col = petalCol * (0.7 + 0.4 * position.y);
    } else {
      // a cushion: a low mound on the ground, green shards and flowered ones in turn
      if (petal > float(NPET) - 0.5) OUT_OF_PICTURE
      float z = (petal + 0.5) / float(NPET), rr = sqrt(1.0 - z * z), ang = petal * 2.39996 + turn, R = size * (1.0 + 0.5 * h2.y);
      vec3 d = uGrassEast * (rr * cos(ang)) + uGrassNorth * (rr * sin(ang)) + uGrassUp * z, e = normalize(cross(d, uGrassUp + uGrassEast * 0.3)), f = cross(d, e);
      vec2 q = vec2(position.x * 2.0, position.y - 0.4) * 0.95;
      rel = foot + (d + e * q.x + f * q.y) * R - uGrassUp * (0.55 * R * dot(d, uGrassUp));
      bool green = mod(petal, 2.0) < 0.5;
      col = green ? KIND_MID[ki] * (0.8 + 0.5 * z) : petalCol * (0.8 + 0.25 * position.y);
      skyShare = 0.6 + 0.4 * z; pn = d;
    }
    // (singed: what the fire has left of it, black)
    if (dmg.x + dmg.z > 0.0) col = burntColour(col, dmg, h.y, 1.0);
    vec3 sun, sky, air; lightAt(at, sun, sky, air);
    // (a head in light and shade: the side of a bowl or a spike turned to the Sun in the light,
    // the far side in its coloured shade, as the painted look has every mass; a petal's back,
    // seen from behind, a little darker. A petal toward the Sun glows as a blade does.)
    float facing = dot(pn, uSunDir), lit = 0.55 + 0.6 * clamp(facing * 0.5 + 0.5, 0.0, 1.0);
    float back = dot(pn, toCam) < 0.0 && aPart > float(LEAVES) + 0.5 ? 0.82 : 1.0;
    vCol = col * back * (sun * lit * (1.0 + 0.5 * pow(max(dot(normalize(rel), uSunDir), 0.0), 3.0)) + sky * skyShare) + air;
    gl_Position = projectionMatrix * viewMatrix * vec4(rel, 1.0);
  }`;

// Nothing is worked out per pixel: a blade's three corners carry its colour.
const FRAG = /* glsl */`
  in vec3 vCol;
  layout(location = 0) out vec4 fragColor;
  void main() { fragColor = vec4(vCol, 1.0); }`;

// --- the light on the ground round the traveller. Every blade once worked its own light
// out pixel by pixel: the Sun through the air, three shadows, the sky's light, the haze
// between it and the eye, some twenty looks into textures for each of the layers of grass
// over a pixel. Here it is worked out once for a small table of places on the ground,
// before the main picture is begun: for each ring LIGHT_N x LIGHT_N places over its
// stretch (the nearest 14 cm apart, the farthest 12 m), three numbers each (see lightAt).
// A blade reads it at its foot. The places are fixed to the ground (their middle moves in
// whole places), so a shadow's edge does not crawl as the traveller walks.
// The three numbers are the picture's three parts across (LIGHT_PARTS, in the order lightAt
// reads them), and each part is drawn by a program of its own over its own third: a pixel
// works out only the number it keeps. (One program for all three worked the whole light out
// in every pixel, the shadows, the sky's light and the air twice over, and kept a third of it.)
const LIGHT_PARTS = ['sun', 'sky', 'air'];
const LIGHT_KEEP = [
  // the Sun's light there, through the air
  /* glsl */`
    float dist = length(rel2);
    // (a field is lit as the ground it stands on: by the Sun's height over it close by, where
    // the blades are seen one by one; farther off by the lie of its slope, as the ground
    // between the blades is. Lit as level ground, a far hillside turned from the Sun was
    // bright scales on a dark slope.)
    float nl = dot(up, uSunDir), lit = uPaint.x > 0.0 ? paintLit(nl * 0.7 + 0.3) * PI : max(nl, 0.0);
    float ns = dot(normalize(uGrassUp - uGrassEast * grad.x - uGrassNorth * grad.y), uSunDir);
    lit = mix(lit, uPaint.x > 0.0 ? paintLit(ns) * PI : max(ns, 0.0), smoothstep(12.0, 45.0, dist));
    // (the clouds' shadow where the grass stands, by the ground's own rule, and the land's:
    // a ridge between it and the Sun. Close by, the shade at the traveller.)
    float far = smoothstep(30.0, 120.0, dist);
    float cloud = mix(uWeather.x, cloudShade(rel), far) * mix(1.0, texture(tLandShade, (at - uLandShade.xy) * uLandShade.z + 0.5).r, uLandShade.w * far);
    vec3 sun = directSun(planetPos) * (cloud * nearShadow(rel, up) * lit / PI);
    fragColor = vec4(sun * through * uExposure, 1.0);`,
  // the sky's, through the air; and the powers' lights (a fire, a blast: powers/lights.js), which
  // light the grass from no one way as the sky does: blades, flowers and pollen have it with it
  /* glsl */`
    vec3 sky = (skyLight(up, up) + powerLight(rel, up)) / PI;
    fragColor = vec4(sky * through * uExposure, 1.0);`,
  // the air's own light
  /* glsl */`
    fragColor = vec4(air * uExposure, 1.0);`,
];
const lightFrag = (part) => /* glsl */`
  ${LIGHTING_PARS}
  ${TREE_SHADE_VERT}
  ${TABLE_GLSL}
  uniform sampler2D tNear, tMid, tFar; uniform vec4 uTabNear, uTabMid, uTabFar;
  uniform vec4 uCasc[${RINGS.length}];     // each ring's stretch: xy its middle from the anchor (m), z its span (m), w which table
  uniform vec3 uGrassCam, uGrassEast, uGrassNorth, uGrassUp; uniform vec2 uGrassCurve;
  uniform sampler2D tLandShade; uniform vec4 uLandShade;   // the land's own shadow round the traveller: xy its middle from the anchor (m), z 1 / its span, w 1 when there is one
  uniform mat4 uViewProj;
  layout(location = 0) out vec4 fragColor;
  void main() {
    // (drawn over x ${part * LIGHT_N} to ${(part + 1) * LIGHT_N} of the picture only: the ${LIGHT_PARTS[part]}'s third)
    float third = ${part}.0, row = floor(gl_FragCoord.y / ${LIGHT_N}.0);
    vec4 c = uCasc[int(row)];
    vec2 at = c.xy + ((gl_FragCoord.xy - vec2(third, row) * ${LIGHT_N}.0) / ${LIGHT_N}.0 - 0.5) * c.z, rel2 = at - uGrassCam.xy, grad;
    vec4 g = c.w < 0.5 ? tableAt(tNear, uTabNear, at, grad) : c.w < 1.5 ? tableAt(tMid, uTabMid, at, grad) : tableAt(tFar, uTabFar, at, grad);
    vec3 rel = uGrassEast * rel2.x + uGrassNorth * rel2.y + uGrassUp * (g.r + uGrassCurve.x - dot(at, at) * uGrassCurve.y - uGrassCam.z + 0.15);
    vec3 planetPos = uCamPlanetPos + rel, up = normalize(planetPos);
    // (the air between: how much of the place's own light it lets through, and what it adds,
    // from one look at the froxels, as the ground's vertices take them: hazeAffine, for an eye
    // inside the air, and the table is drawn only within 3 km of the ground. The same numbers
    // as aerialPerspective of white less that of black, and of black, which looked twice:
    // scripts/grass-light-test.mjs replays both.)
    vec4 clip = uViewProj * vec4(rel, 1.0);
    gHazeUv = clip.w > 0.0 ? clamp(clip.xy / clip.w * 0.5 + 0.5, 0.0, 1.0) : vec2(0.5);
    vec3 through, air, airOverGround; hazeAffine(rel, gHazeUv, through, air, airOverGround);
    ${LIGHT_KEEP[part]}
  }`;

// The share of a flower field's cells that carry a flower where the ground table's entry has
// flower number a (whole part: which kind; fraction: how many): FLOWER_VERT's own rule
// (h2.x >= fract(gn.a + 0.001) * 1.1 * min(1.0, pow(0.036 / headSize, 2.0)) is no flower).
const HEAD_SHARE = KINDS.map((k) => (k ? 1.1 * Math.min(1, (0.036 / k.size) ** 2) : 0));
function flowerShare(a) { const x = a + 0.001, kind = Math.floor(x); return kind < 1 ? 0 : (x - kind) * (HEAD_SHARE[Math.min(kind, HEAD_SHARE.length - 1)] || 0); }

// --- the ground tables
// An entry's maps number while a terrain worker works it out again after a power's deformation
// (Grass._askWorkers): fill() leaves it as it is until the answer comes.
const ASKED = -2;
const ASK_JOB = 2048;            // entries a job at most (a worker answers in some tens of ms; patches are built between jobs)
class Table {
  constructor(n, cell) {
    this.n = n; this.cell = cell;
    this.data = new Float32Array(n * n * 4);
    this.held = new Int32Array(n * n * 2).fill(0x7fffffff);       // which place (absolute cells) each entry holds
    this.gen = new Int32Array(n * n).fill(-1);                    // ... from which maps
    this.tex = new THREE.DataTexture(this.data, n, n, THREE.RGBAFormat, THREE.FloatType);
    this.tex.minFilter = this.tex.magFilter = THREE.NearestFilter; this.tex.needsUpdate = true;
    this.info = { value: new THREE.Vector4(0, 0, cell, n) };      // the shader's: the origin modulo the table's span, cell, places a side
    this.pending = n * n; this.key = ''; this.changed = false;
    this.version = 0;                                             // counts the frames that changed it
    this.sum = new TableSummary(n, 4, flowerShare); this.sum.build(this.data);      // (for leaving out the blocks of a field with nothing in them: grassBlocks.js)
    this.flora = new Uint8Array(n * n);                           // each entry's flora (the far ground's flowers are the table's majority)
    // (rows and columns from the camera's outward: the nearest are worked out first)
    const half = n >> 1; this.order = [0]; for (let k = 1; k < half; k++) this.order.push(k, -k); this.order.push(-half);
    this.ask = [];                                                // entries (ASKED) still to be sent to a worker, nearest first
  }
  reset() { this.held.fill(0x7fffffff); this.gen.fill(-1); this.pending = this.n * this.n; this.key = ''; this.ask.length = 0; }
  // ci, cj: the camera's place (absolute cells); gen: the maps' number; sample(i, j, o): fill entry o
  fill(ci, cj, gen, budget, sample) {
    const key = `${ci},${cj},${gen}`;
    if (this.pending === 0 && key === this.key) return budget;
    this.key = key;
    const N = this.n, H = this.held, G = this.gen, D = this.data, ord = this.order;
    let pending = 0;
    for (const dj of ord) {
      const j = cj + dj, b = ((j % N) + N) % N;
      for (const di of ord) {
        const i = ci + di, a = ((i % N) + N) % N, q = b * N + a;
        const here = H[q * 2] === i && H[q * 2 + 1] === j;
        if (here && (G[q] === gen || G[q] === ASKED)) continue;
        if (budget <= 0) {
          // (an entry that still holds another place says "no grass" until it is worked
          // out: nothing stands on ground a table's width away)
          if (!here && D[q * 4 + 1] !== 0) { D[q * 4 + 1] = 0; D[q * 4 + 3] = 0; this.changed = true; this.sum.touch(a, b); }
          pending++; continue;
        }
        sample(i, j, q * 4, this.cell); H[q * 2] = i; H[q * 2 + 1] = j; G[q] = gen; budget--; this.changed = true; this.sum.touch(a, b);
      }
    }
    this.pending = pending;
    return budget;
  }
}

export class Grass {
  constructor(terrain, wind) {
    this.terrain = terrain;
    this.tables = { near: new Table(TABLES.near.n, TABLES.near.cell), mid: new Table(TABLES.mid.n, TABLES.mid.cell), far: new Table(TABLES.far.n, TABLES.far.cell) };
    this.waveU = terrain.shared.uGrassWave;           // (the ground's too: the waves run on from the grass onto it)
    this.shared = {
      ...lightingUniforms(),
      uGrassCam: { value: new THREE.Vector3() }, uGrassCurve: { value: new THREE.Vector2() }, uGrassLie: { value: new THREE.Vector2() },
      uGrassEast: { value: new THREE.Vector3(1, 0, 0) }, uGrassNorth: { value: new THREE.Vector3(0, 1, 0) }, uGrassUp: { value: new THREE.Vector3(0, 0, 1) },
      uGrassWind: wind, uGrassWave: this.waveU, uGrassKeep: { value: new THREE.Vector4(1, 1, 1, 1) }, uGrassGov: { value: new THREE.Vector2(1, 1) }, uGrassView: { value: 500 }, uGrassTone: terrain.shared.uGrassTone, uGrassYear: terrain.shared.uGrassYear, uKindShut: terrain.shared.uKindShut,
      // (what the powers have done and where their gusts blow: shared by reference, written by the powers)
      ...DAMAGE_UNIFORMS, ...GUST_UNIFORMS, uGrassPow: { value: new THREE.Vector4(1, 1, 0, 0) },
    };
    // The powers (docs/briefs/powers.md, part F): the damage map (powers/damageMap.js; the app hands
    // it over: its twin `sample` is asked by the pollen), the cost test's switch (powersOff: nothing
    // of it read) and the governor's step (powersThin: the far rings not bent by the powers).
    this.damage = null; this.powersOff = false; this.powersThin = false; this._fireClock = 0;
    this._powBox = []; this._powSer = -1; this._powW = null; this._powAt = new THREE.Vector3(Infinity, 0, 0); this._powA = 0; this._powB = 0; this._powUntil = Infinity;
    this._defSeen = null; this._defWait = 0; this._defPending = false; this._defAt = [0, 0, 0]; this.restaled = 0; this.asking = 0; this.answered = 0;
    // The land's own shadow on the ground round the traveller (a mountain between a place
    // and the Sun), for the far grass: SHADE_N x SHADE_N places SHADE_CELL apart, asked of the
    // shadow baker in one worker job when the traveller has gone SHADE_MOVE from its middle,
    // the Sun has turned a degree and a half or maps have arrived. Sunlit until the first answer.
    this.shade = new Uint8Array(SHADE_N * SHADE_N).fill(255);
    this.shadeTex = new THREE.DataTexture(this.shade, SHADE_N, SHADE_N, THREE.RedFormat, THREE.UnsignedByteType);
    this.shadeTex.minFilter = this.shadeTex.magFilter = THREE.LinearFilter; this.shadeTex.needsUpdate = true;
    this.shadeU = { value: new THREE.Vector4(0, 0, 1 / (SHADE_N * SHADE_CELL), 0) };
    this._shade = null; this._shadeAsking = false; this._shadeNew = null;
    this._seen = new Float64Array(32);
    // The light on the ground (see lightFrag): one picture, a row for each ring, three parts across.
    this.light = new THREE.WebGLRenderTarget(LIGHT_N * 3, LIGHT_N * RINGS.length, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, stencilBuffer: false, generateMipmaps: false });
    this.light.texture.wrapS = this.light.texture.wrapT = THREE.ClampToEdgeWrapping;
    this.casc = RINGS.map(() => new THREE.Vector4());
    this.lightU = RINGS.map((r, k) => ({ value: new THREE.Vector4(0, 0, 1, k) }));
    const T = this.tables;
    this._viewProj = new THREE.Matrix4();
    const lightUniforms = { ...this.shared, ...TREE_SHADE_UNIFORMS, tNear: { value: T.near.tex }, tMid: { value: T.mid.tex }, tFar: { value: T.far.tex }, uTabNear: T.near.info, uTabMid: T.mid.info, uTabFar: T.far.info,
      uCasc: { value: this.casc }, tLandShade: { value: this.shadeTex }, uLandShade: this.shadeU, uViewProj: { value: this._viewProj } };
    // (a program for each third of the picture, and a triangle over the whole view to draw each with, one third at a time)
    this.lightMats = LIGHT_PARTS.map((_, part) => new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: lightFrag(part),
      defines: { ...atmosphereDefines(), OWN_CLOUD_SHADOW: 1, HAZE_UV: 1 }, uniforms: { ...lightUniforms },
    }));
    this._lightQuad = new THREE.Mesh(fullscreenGeometry, this.lightMats[0]); this._lightQuad.frustumCulled = false;
    this._lightCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    // Who else reads the table (pollen.js): { row, drawn() }, asked each frame before it is drawn.
    this.lightReaders = [];
    // a field: one cell's triangles, drawn once for every place of its lattice
    const field = (f, geo, vertexShader, defines, tris, light) => {
      // (a field is handed over block by block: all of them until cull() has said which, grassBlocks.js)
      const bw = blockWide(f.grid), half = (Math.floor(f.grid / 2) * f.spacing).toFixed(4);
      geo.instanceCount = NBLOCKS * bw * bw;
      const blocks = { value: Float32Array.from({ length: NBLOCKS }, (_, i) => i) }, blockN = { value: NBLOCKS }, phase = { value: new THREE.Vector2() };
      const lat = { value: new THREE.Vector4() }, t = this.tables[f.table];
      const material = new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3, side: THREE.DoubleSide, vertexShader, fragmentShader: FRAG,
        uniforms: { ...this.shared, uLatOrigin: lat, uBlocks: blocks, uBlockN: blockN, uLatPhase: phase, tTable: { value: t.tex }, uTab: t.info, tLight: { value: this.light.texture }, uLight: this.lightU[light] },
        defines: { GRID: f.grid, SPACING: f.spacing.toFixed(4), BOX: (f.grid * f.spacing).toFixed(3), HALF: half, BW: bw, SEED: f.seed.toFixed(1), OUT0: f.out[0].toFixed(2), OUT1: f.out[1].toFixed(2), ...defines },
      });
      const mesh = new THREE.Mesh(geo, material); mesh.frustumCulled = false;
      // (what cull() asks of a block: the shader's own numbers. A foot stands up to `jitter` from its cell's middle.)
      const blades = defines.BLADES != null;
      const cullBy = { grid: f.grid, spacing: f.spacing, half: Number(half), jitter: (blades ? 0.575 : 0.45) * f.spacing, reach: blades ? f.reach : FLOWER_REACH, in0: f.in ? f.in[0] : null, out1: f.out[1], flowers: !blades };
      return { f, geo, mesh, lat, blocks, blockN, phase, bw, cullBy, table: t, want: false, all: f.grid * f.grid, tris, row: light };
    };
    const plain = (pos, attr, values) => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); g.setAttribute(attr, new THREE.BufferAttribute(new Float32Array(values), 1)); return g; };
    // a ring of grass: each blade a triangle; x: across the blade (-1, 1, 0 at the tip), y: up it, and which blade it is
    const ring = (f, k) => {
      const p = [], b = []; for (let i = 0; i < f.blades; i++) { p.push(-1, 0, 0, 1, 0, 0, 0, 1, 0); b.push(i, i, i); }
      const d = { BLADES: f.blades, WIDE: f.wide.toFixed(4), GROW: f.grow.toFixed(4), TALL: f.tall.toFixed(3), YAW: f.yaw.toFixed(2), BACK: f.back.toFixed(2), REACH: f.reach.toFixed(1), KEEP: f.far ? 'uGrassKeep.y' : 'uGrassKeep.x', GOV: f.far ? '(uGrassGov.y * uGrassKeep.w)' : 'uGrassGov.x', GOVSHARE: f.far ? 'uGrassGov.y' : 'uGrassGov.x' };
      if (f.in) { d.IN0 = f.in[0].toFixed(2); d.IN1 = f.in[1].toFixed(2); }
      if (f.far) d.FAR = 1;
      return field(f, plain(p, 'aBlade', b), BLADE_VERT, d, f.blades, k);
    };
    // a flower: the stem, leaves, petals (each from the middle outward: x across, y out), the middle
    const flower = (f) => {
      // (the stem a ribbon of two triangles; every other part a kite of two: x across, y out)
      // (four corners a part, shared by its two triangles: handed over corner by corner, a part
      // was six runs of the vertex shader for four places)
      const p = [-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], b = [0, 0, 0, 0], ix = [0, 1, 2, 0, 2, 3], n = f.leaves + f.petals + 1;
      for (let i = 1; i <= n; i++) { p.push(0, 0, 0, -0.5, 0.55, 0, 0, 1, 0, 0.5, 0.55, 0); b.push(i, i, i, i); ix.push(4 * i, 4 * i + 1, 4 * i + 2, 4 * i, 4 * i + 2, 4 * i + 3); }
      const d = { NPET: f.petals, LEAVES: f.leaves, FGROW: f.grow.toFixed(4) };
      if (f.in) { d.IN0 = f.in[0].toFixed(2); d.IN1 = f.in[1].toFixed(2); }
      const geo = plain(p, 'aPart', b); geo.setIndex(ix);
      // Its cells are handed over as a list: every cell of the window (`geo`, until cull() has
      // chosen), or the cells that can carry a flower (`list`: grassBlocks.js flowerCells).
      const all = new Float32Array(f.grid * f.grid * 2); for (let i = 0; i < f.grid * f.grid; i++) { all[i * 2] = i % f.grid; all[i * 2 + 1] = Math.floor(i / f.grid); }
      geo.setAttribute('aCell', new THREE.InstancedBufferAttribute(all, 2));
      const list = new THREE.InstancedBufferGeometry(); list.setAttribute('position', geo.attributes.position); list.setAttribute('aPart', geo.attributes.aPart); list.setIndex(geo.index);
      const cells = new THREE.InstancedBufferAttribute(new Float32Array(f.grid * f.grid * 2), 2); cells.setUsage(THREE.DynamicDrawUsage); list.setAttribute('aCell', cells); list.instanceCount = 0;
      uploadProxy(list);          // (its cells handed over before the picture is begun: App.frame culls the grass first, render/uploads.js)
      const fl = field(f, geo, FLOWER_VERT, d, 2 * (n + 1), f.light);
      geo.instanceCount = f.grid * f.grid;
      return Object.assign(fl, { list, cells, listKey: [NaN, NaN, NaN, NaN, NaN, NaN, NaN], numbers: { h: new Float32Array(f.grid * f.grid), own: new Int32Array(f.grid * f.grid).fill(-1) }, cullBy: { ...fl.cullBy, seed: f.seed } });
    };
    // (fields: what goes with the traveller's height first, the grass near by and the flowers;
    // clumps: the far grass, which stays to a greater height and has the governor's step of its own.
    // Nearest first: what is in front is drawn first, and hides what is behind before it is filled.)
    this.rings = RINGS.map(ring);
    this.flowers = FLOWERS.map(flower);
    this.fields = [...this.rings.filter((r) => !r.f.far), ...this.flowers];
    this.clumps = this.rings.filter((r) => r.f.far);
    this.mesh = new THREE.Group(); for (const f of [...this.fields, ...this.clumps]) this.mesh.add(f.mesh);
    this.mesh.visible = false;
    this.anchor = new THREE.Vector3(); this.anchorR = 0; this.has = false; this.def = null; this.serial = -1; this.gen = 0;
    this.origin = [0, 0];                // the anchor on the plane, counted from where the grass began (m, multiples of SNAP)
    this._e = [0, 0, 0]; this._n = [0, 0, 0]; this._u = [0, 0, 0]; this._d = [0, 0, 0];
    this.fraction = 1; this.midShare = 1; this.phase = 0; this.eager = false;
    this.keepBlades = 0; this.keepClumps = 0;
  }

  setWorld(world) { this.def = world.life?.grass || null; this.flowerTable = flowerTable(world.life?.flowers, world.life?.trees?.line || null); this.has = false; this.mesh.visible = false; this.seaLevel = world.surface.sea ? (world.surface.sea.level ?? 0) : null; }

  // The governor: draw this share of the tufts and flowers ...
  // (the share goes to the shader, uGrassGov: the cells kept are the ground's own, keptCell)
  setFraction(f) { this.fraction = f; }
  // ... and of the clumps (those left are wider: the ground stays covered).
  setMidShare(f) { this.midShare = f; }

  // Every frame, once the picture's size is set for it (after post.setScale): the height of
  // the picture the grass and the pollen are drawn into (post.viewH), in which they measure a
  // pixel. (Not the canvas's: the canvas follows the picture in coarse steps and is held three
  // seconds on the way down, and blades and motes were judged by pixels up to half again too large.)
  setView(viewH) { this.shared.uGrassView.value = 0.5 * viewH; }

  get triangles() { return this.mesh.visible ? [...this.fields, ...this.clumps].reduce((a, f) => a + (f.mesh.visible ? f.mesh.geometry.instanceCount * f.tris : 0), 0) : 0; }
  get instances() { return this.mesh.visible ? [...this.fields, ...this.clumps].reduce((a, f) => a + (f.mesh.visible ? f.mesh.geometry.instanceCount : 0), 0) : 0; }
  // True while the ground tables round the traveller are still being filled in (pictures wait for them).
  get busy() {
    if (!this.mesh.visible) return false;
    const T = this.tables; return this._defPending || this.asking > 0 || T.near.ask.length > 0 || T.mid.ask.length > 0 || T.far.ask.length > 0 || (this.keepBlades > 0 && T.near.pending > 0) || ((this.keepClumps > 0 || !this._tone) && T.mid.pending > 0) || (this.keepClumps > 0 && (T.far.pending > 0 || !this._shade));
  }
  // True while anything the powers have done can be read here (the governor's step is live then).
  get powersLive() {
    if (DAMAGE_UNIFORMS.uDmgO.value.w > 0.5) return true;
    const g = GUST_UNIFORMS.uGust.value; for (let i = 1; i < g.length; i += 2) if (g[i].w !== 0) return true;
    return false;
  }

  // What of the powers can reach what the grass draws, round the traveller's place p (agl m over the
  // ground): _powA a mark of what the grass shows (burnt, gone, burning, cut), _powB a mark that
  // presses it and is still pressing (powers/scars.js `press`, rising again over press.heal: the
  // blades read the map's B layer only then). The marks' whole extents (scars.js boxOf) are taken
  // again when the record changes; the answer when the traveller has gone POW_SLACK, or the first
  // press near has risen again. (Without the record: both, as the map may hold anything.)
  _powersNear(p, agl) {
    const sc = this.damage?.scars;
    if (!sc?.marks) { this._powA = 1; this._powB = 1; return; }
    const clock = sc.clock ?? 0, B = this._powBox;
    let again = false;
    if (sc.markSerial !== this._powSer || sc.w !== this._powW) {
      this._powSer = sc.markSerial; this._powW = sc.w; B.length = 0; again = true;
      for (const m of sc.marks) {
        const shows = (m.burn || 0) > 0 || (m.gone || 0) > 0 || (m.heat || 0) > 0 || Number.isFinite(m.cut) || !!m.cutPlane;
        // (a press's amount is 1 unless said: damageMap.js _prep1)
        const until = m.press && (m.press.amount ?? 1) > 0 ? (m.press.heal > 0 ? m.t0 + m.press.heal : Infinity) : -Infinity;
        if (!shows && !(until > clock)) continue;
        const b = boxOf(m);
        B.push(b.at[0], b.at[1], b.at[2], b.r, shows ? 1 : 0, until);
      }
    }
    if (!again && clock < this._powUntil && p.distanceToSquared(this._powAt) < POW_SLACK * POW_SLACK) return;
    this._powAt.copy(p);
    // (widened by the slack twice: the answer holds wherever the traveller goes within it)
    const lim = POW_REACH + Math.max(0, agl || 0) + 2 * POW_SLACK;
    let a = 0, b = 0, until = Infinity;
    for (let i = 0; i < B.length; i += 6) {
      const pressing = B[i + 5] > clock;
      if (!B[i + 4] && !pressing) continue;
      if (Math.hypot(B[i] - p.x, B[i + 1] - p.y, B[i + 2] - p.z) >= B[i + 3] + lim) continue;
      if (B[i + 4]) a = 1;
      if (pressing) { b = 1; until = Math.min(until, B[i + 5]); }
    }
    this._powA = a; this._powB = b; this._powUntil = until;
  }
  // Whether a gust of the powers blows within the grass's reach (its middle from the camera, as last
  // written: a frame late at most, which the slack covers).
  _gustNear(agl) {
    const g = GUST_UNIFORMS.uGust.value, lim = POW_REACH + Math.max(0, agl || 0) + 2 * POW_SLACK;
    for (let i = 0; i < g.length; i += 2) if (g[i + 1].w !== 0 && Math.hypot(g[i].x, g[i].y, g[i].z) < g[i].w + lim) return true;
    return false;
  }

  // The ground's shape changed by a power (terrain.deformSerial, docs/briefs/powers.md part C): the
  // tables' entries where it changed are worked out again, from hs.height, which has the new shape,
  // nearest first at the tables' own pace. Asked once the ground's patches are rebuilt
  // (deformBusy; a second and a half at most), so that the grass goes down into a crater with the
  // ground and not before it. Only where it changed (terrain.deformedSince): never by the global
  // serials, which would work every entry of every table out again.
  _deformWatch(dt) {
    const t = this.terrain, ser = t.deformSerial;
    if (ser == null || typeof t.deformedSince !== 'function') { this._defPending = false; return; }
    if (this._defSeen == null || !this.has) { this._defSeen = ser; this._defPending = false; return; }      // (tables made afresh have the shape as it is)
    if (ser === this._defSeen) { this._defPending = false; return; }
    this._defPending = true; this._defWait += dt;
    if (t.deformBusy && this._defWait < 1.5 && !this.eager) return;
    const since = this._defSeen;
    this._defSeen = ser; this._defWait = 0; this._defPending = false;
    this._near = this._newOnPlane(since);
    for (const k in this.tables) this.restaled += this._restale(this.tables[k], since);
  }
  // The deformations made since `since`, flat on the anchor's plane: [x1, y1, x2, y2, reach] each (a
  // segment and how far round it the ground changed), for a first test of a table's blocks that asks
  // nothing of the deformation log (the log's own test, asked of every block of the three tables, was
  // some 3 000 asks with their trigonometry in one frame after a cut). Null: no such list (a log that
  // has lost the records, or one record for everything): every block is asked.
  _newOnPlane(since) {
    const t = this.terrain, log = t.deformLog;
    if (!Array.isArray(log) || !(since >= (t.deformLost || 0))) return null;
    const A = this.anchor, e = this._e, n = this._n, out = [];
    const flat = (p, o) => { const dx = p[0] - A.x, dy = p[1] - A.y, dz = p[2] - A.z; o.push(dx * e[0] + dy * e[1] + dz * e[2], dx * n[0] + dy * n[1] + dz * n[2]); };
    for (const en of log) {
      if (!(en.serial > since)) continue;
      const rec = en.it?.rec;
      if (en.all || !rec) return null;
      const a = rec.a || rec.at || (Array.isArray(rec.pts) ? rec.pts[0] : null), b = rec.b || (Array.isArray(rec.pts) ? rec.pts[rec.pts.length - 1] : null) || a;
      if (!a) return null;
      flat(a, out); flat(b, out);
      // (a 'dry' record's line may bend: its reach covers the whole of it from its ends' middle)
      const bend = Array.isArray(rec.pts) && rec.pts.length > 2 ? Math.hypot(out[out.length - 4] - out[out.length - 2], out[out.length - 3] - out[out.length - 1]) : 0;
      out.push((en.reach || 0) + (en.it.rmax || 0) + bend + 50);
    }
    return out;
  }
  // Marks the entries of table T whose ground a deformation made since `since` reaches, so that
  // fill() works them out again. Asked of the whole table first, then block by block of the
  // table's summary (4 x 4 entries: a sphere round the places they hold). Returns how many.
  _restale(T, since) {
    const t = this.terrain, N = T.n, H = T.held, G = T.gen, D = T.data, q = T.sum.q, m = N / q, cell = T.cell;
    const A = this.anchor, e = this._e, n = this._n, R = t.hs.radius, at = this._defAt;
    const put = (x, y, h) => { const dx = A.x + e[0] * x + n[0] * y, dy = A.y + e[1] * x + n[1] * y, dz = A.z + e[2] * x + n[2] * y, k = (R + h) / Math.hypot(dx, dy, dz); at[0] = dx * k; at[1] = dy * k; at[2] = dz * k; return at; };
    // (the whole table: a sphere round the traveller's ground as wide as the table's corners, and the ground's rise in it)
    const span = N * cell, h0 = this.anchorR - R, cam = this.shared.uGrassCam.value;
    if (!t.deformedSince(since, put(cam.x, cam.y, h0), 0.75 * span + 600)) return 0;
    const toWorker = !this.eager && !this.debugKinds && !!t.workers, near = this._near || null;
    // (the blocks reached, with their distance from the traveller: handed to the workers nearest first,
    // block by block. Every entry sorted by its own distance was 12 ms in one frame after a Domain)
    const blocks = toWorker ? (this._askBlocks || (this._askBlocks = [])) : null;
    if (blocks) blocks.length = 0;
    let marked = 0;
    for (let bj = 0; bj < m; bj++) for (let bi = 0; bi < m; bi++) {
      let i0 = Infinity, i1 = -Infinity, j0 = Infinity, j1 = -Infinity, lo = Infinity, hi = -Infinity;
      for (let b = bj * q; b < bj * q + q; b++) for (let a = bi * q; a < bi * q + q; a++) {
        const s = b * N + a, i = H[s * 2], j = H[s * 2 + 1];
        if (i === 0x7fffffff) continue;
        if (i < i0) i0 = i; if (i > i1) i1 = i; if (j < j0) j0 = j; if (j > j1) j1 = j;
        const h = D[s * 4]; if (h < lo) lo = h; if (h > hi) hi = h;
      }
      if (i0 > i1) continue;
      // (a block that holds places on two sides of the table's seam is a sphere round both: more is worked out again, never less)
      const cx = (i0 + i1) * 0.5 * cell - this.origin[0], cy = (j0 + j1) * 0.5 * cell - this.origin[1];
      const r = 0.5 * Math.hypot(i1 - i0 + 1, j1 - j0 + 1) * cell + 0.5 * (hi - lo) + cell + 2;
      // (first on the plane: a block far from every new deformation asks the log nothing)
      if (near) {
        let hit = false;
        for (let k = 0; k < near.length && !hit; k += 5) {
          const x1 = near[k], y1 = near[k + 1], dx = near[k + 2] - x1, dy = near[k + 3] - y1, l2 = dx * dx + dy * dy;
          const f = l2 > 0 ? Math.max(0, Math.min(1, ((cx - x1) * dx + (cy - y1) * dy) / l2)) : 0, px = cx - x1 - f * dx, py = cy - y1 - f * dy, rr = near[k + 4] + r;
          hit = px * px + py * py < rr * rr;
        }
        if (!hit) continue;
      }
      if (!t.deformedSince(since, put(cx, cy, 0.5 * (lo + hi)), r)) continue;
      // (a terrain worker works it out, off the page's frame: _askWorkers; on the page only for a
      // picture, or where there are no workers)
      if (blocks) { blocks.push((cx - cam.x) ** 2 + (cy - cam.y) ** 2, bj * m + bi); continue; }
      for (let b = bj * q; b < bj * q + q; b++) for (let a = bi * q; a < bi * q + q; a++) {
        const s = b * N + a;
        if (H[s * 2] === 0x7fffffff || G[s] === -1 || G[s] === ASKED) continue;
        G[s] = -1; marked++;
      }
    }
    if (blocks) {
      // (nearest the traveller first, as the page's own fill goes)
      const order = this._askOrder || (this._askOrder = []);
      order.length = 0;
      for (let k = 0; k < blocks.length; k += 2) order.push(k);
      order.sort((x, y) => blocks[x] - blocks[y]);
      for (const k of order) {
        const c = blocks[k + 1], bj = Math.floor(c / m), bi = c - bj * m;
        for (let b = bj * q; b < bj * q + q; b++) for (let a = bi * q; a < bi * q + q; a++) {
          const s = b * N + a;
          if (H[s * 2] === 0x7fffffff || G[s] === -1 || G[s] === ASKED) continue;
          G[s] = ASKED; T.ask.push(s); marked++;
        }
      }
    } else if (marked) T.key = '';          // (fill() looks at every entry again)
    return marked;
  }

  // The entries a deformation reached (ASKED), worked out again in the terrain workers by the one rule
  // (life/grassSample.js; terrain/chunkWorker.js, job 'grass'): after a cut the page sampled them
  // itself, 300 a frame, and the grass was a third of the frame's own work for seconds (cast-cpu.mjs).
  // A job of the nearest ASK_JOB of one table whenever a worker is idle (the ground's patches take
  // the workers first: their jobs are asked before this in the frame). An answer is written only
  // where its entry still holds that place and waits for it; one asked of other maps is left to fill().
  _askWorkers() {
    const t = this.terrain, W = t.workers;
    if (!W || !(W.idle > 0)) return;
    for (const k of ['near', 'mid', 'far']) {
      const T = this.tables[k];
      if (!T.ask.length) continue;
      const take = T.ask.splice(0, Math.min(ASK_JOB, T.ask.length)), N = T.n, H = T.held, G = T.gen;
      const idx = [], ij = [];
      for (const s of take) if (G[s] === ASKED) { idx.push(s); ij.push(H[s * 2], H[s * 2 + 1]); }
      if (!idx.length) continue;
      const f = this._frameNow(), places = new Int32Array(ij), key = this._anchorKey, gen = this.gen, epoch = t.epoch, ser = t.deformSerial;
      const job = W.run({ type: 'grass', ij: places, cell: T.cell, turf: T === this.tables.near, A: f.A.slice(), e: f.e.slice(), n: f.n.slice(), ox: f.ox, oy: f.oy, sea: f.sea }, [places.buffer]);
      if (!job) { T.ask.unshift(...take); return; }
      this.asking++;
      const giveBack = () => { for (const s of idx) if (G[s] === ASKED) { G[s] = -1; T.key = ''; } };
      job.then((r) => {
        this.asking--;
        // (another world, or the anchor made afresh: the tables were reset, nothing of this is theirs)
        if (key !== this._anchorKey || epoch !== t.epoch || !r.data) { if (key === this._anchorKey) giveBack(); return; }
        const D = T.data, R = new Float32Array(r.data), F = new Uint8Array(r.flora);
        // (a deformation made since the job was sent passed over these entries while they were asked
        // (_restale leaves ASKED ones be): those it reaches are asked again, not written with the ground
        // of before it. The cold review of 2026-12-02: grass floating over a second cut's floor)
        const newer = t.deformSerial !== ser && typeof t.deformedSince === 'function';
        for (let m = 0; m < idx.length; m++) {
          const s = idx[m];
          if (G[s] !== ASKED || H[s * 2] !== ij[2 * m] || H[s * 2 + 1] !== ij[2 * m + 1]) continue;
          if (gen !== this.gen) { G[s] = -1; T.key = ''; continue; }
          if (newer && t.deformedSince(ser, this._placeOf(ij[2 * m], ij[2 * m + 1], R[m * 4], T.cell), T.cell + 2)) { T.ask.push(s); continue; }
          D[s * 4] = R[m * 4]; D[s * 4 + 1] = R[m * 4 + 1]; D[s * 4 + 2] = R[m * 4 + 2]; D[s * 4 + 3] = R[m * 4 + 3];
          T.flora[s] = F[m]; G[s] = gen; T.sum.touch(s % N, (s / N) | 0); T.changed = true;
        }
        this.answered += idx.length;
      }, () => { this.asking--; giveBack(); });
      if (!(W.idle > 0)) return;
    }
  }

  // Place (i, j) of a table of `cell` metres, h over the datum, in planet metres (a kept array).
  _placeOf(i, j, h, cell) {
    const A = this.anchor, e = this._e, n = this._n, at = this._defAt, x = i * cell - this.origin[0], y = j * cell - this.origin[1];
    const dx = A.x + e[0] * x + n[0] * y, dy = A.y + e[1] * x + n[1] * y, dz = A.z + e[2] * x + n[2] * y, k = (this.terrain.hs.radius + h) / Math.hypot(dx, dy, dz);
    at[0] = dx * k; at[1] = dy * k; at[2] = dz * k; return at;
  }

  // What the ground is like at place (i, j) (absolute cells of `cell` metres) into entry o of a table:
  // the one rule the workers ask too (life/grassSample.js).
  _sample(T, i, j, o, cell) {
    const D = T.data;
    T.flora[o >> 2] = sampleGrass(this.terrain.hs, this._frameNow(), i, j, cell, T === this.tables.near, D, o);
    // (?debug=flowers: every kind there is, each in its own slice of the compass round where the
    // grass began, thick: scripts/flower-preview.mjs takes pictures of them side by side)
    if (this.debugKinds && D[o + 1] > 0.1) D[o + 3] = 1 + Math.min(KINDS.length - 2, Math.floor(((Math.atan2(i * cell, j * cell) / (2 * Math.PI) + 1) % 1) * (KINDS.length - 1))) + 0.9;
  }
  // The anchor's plane as the rule asks it (the page's and a worker's job: plain numbers).
  _frameNow() {
    const f = this._frame || (this._frame = { A: [0, 0, 0], e: null, n: null, ox: 0, oy: 0, sea: null, flowers: null });
    const A = this.anchor;
    f.A[0] = A.x; f.A[1] = A.y; f.A[2] = A.z; f.e = this._e; f.n = this._n; f.ox = this.origin[0]; f.oy = this.origin[1];
    f.sea = this.seaLevel; f.flowers = this.flowerTable;
    return f;
  }

  // The land's shadow for the clumps (see the constructor). ce, cn: the traveller on the plane.
  _landShadow(ce, cn, kc, renderer) {
    const t = this.terrain, sun = this.shared.uSunDir.value, sh = this._shade;
    if (this._shadeNew) {
      // (an answer: to the GPU between frames)
      const r = this._shadeNew; this._shadeNew = null;
      this.shade.set(r.vis); this.shadeTex.needsUpdate = true; renderer.initTexture(this.shadeTex);
      this._shade = r;
    }
    if (this._shade) this.shadeU.value.set(this._shade.x - this.origin[0], this._shade.y - this.origin[1], 1 / (SHADE_N * SHADE_CELL), 1);
    if (kc <= 0 || this._shadeAsking) return;
    const ax = ce + this.origin[0], ay = cn + this.origin[1];
    if (sh && sh.gen === this.gen && Math.hypot(ax - sh.x, ay - sh.y) < SHADE_MOVE && sh.sun[0] * sun.x + sh.sun[1] * sun.y + sh.sun[2] * sun.z > 0.99966) return;
    if (t.workers.idle < 1) return;
    const x0 = Math.round(ax / SHADE_CELL) * SHADE_CELL, y0 = Math.round(ay / SHADE_CELL) * SHADE_CELL;
    const hs = t.hs, A = this.anchor, e = this._e, n = this._n, pts = new Float64Array(SHADE_N * SHADE_N * 3);
    for (let j = 0, q = 0; j < SHADE_N; j++) for (let i = 0; i < SHADE_N; i++, q += 3) {
      const x = x0 - this.origin[0] + (i + 0.5 - SHADE_N / 2) * SHADE_CELL, y = y0 - this.origin[1] + (j + 0.5 - SHADE_N / 2) * SHADE_CELL;
      let dx = A.x + e[0] * x + n[0] * y, dy = A.y + e[1] * x + n[1] * y, dz = A.z + e[2] * x + n[2] * y;
      const l = Math.hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l;
      const r = hs.radius + hs.height(dx, dy, dz, SHADE_CELL * 0.5) + 2;
      pts[q] = dx * r; pts[q + 1] = dy * r; pts[q + 2] = dz * r;
    }
    const want = [sun.x, sun.y, sun.z], epoch = t.epoch, gen = this.gen, anchorKey = this._anchorKey;
    const job = t.workers.run({ type: 'points', points: pts, sun: want, sunHalf: 0.0047, minWL: 20 }, [pts.buffer]);
    if (!job) return;
    this._shadeAsking = true;
    job.then((res) => {
      this._shadeAsking = false;
      // (another world, or an anchor made afresh, since it was asked: not this ground's)
      if (epoch !== t.epoch || anchorKey !== this._anchorKey) return;
      const v = new Float32Array(res.vis), vis = new Uint8Array(v.length);
      for (let k = 0; k < v.length; k++) vis[k] = Math.round(255 * Math.min(1, Math.max(0, v[k])));
      this._shadeNew = { vis, x: x0, y: y0, sun: want, gen };
    }, () => { this._shadeAsking = false; });
  }

  // A new anchor where the traveller is: start afresh (far from the old one, or the first time) ...
  // The anchor lies on the ground's own sphere under the traveller, never at the traveller's
  // height: places are worked out along lines from the world's centre through the plane and
  // drawn at plain metres on it, and with the plane D metres over the ground a tuft x metres
  // out stood on ground x.D/R from where its height was taken (on a world 250 km in radius
  // and from 1 km up: 2 m at the far clumps, and the whole field 0.8 m aside at every step).
  _anchorAfresh(p, agl) {
    this.has = true; this._anchorKey = (this._anchorKey || 0) + 1; this.anchorR = p.length() - agl; this.anchor.copy(p).multiplyScalar(this.anchorR / p.length()); this.origin = [0, 0];
    localFrame([p.x, p.y, p.z], this._e, this._n, this._u);
    for (const k in this.tables) this.tables[k].reset();
    this._tone = null; this._shade = null; this._shadeNew = null; this.shadeU.value.w = 0;
  }
  // ... or move it by whole steps along its own plane, its axes carried over: nothing drawn changes.
  _anchorStep(se, sn, groundR) {
    const A = this.anchor, e = this._e, n = this._n, u = this._u;
    A.set(A.x + e[0] * se + n[0] * sn, A.y + e[1] * se + n[1] * sn, A.z + e[2] * se + n[2] * sn);
    // (the plane's axes turned to the new place by the least turn)
    const l = A.length(); u[0] = A.x / l; u[1] = A.y / l; u[2] = A.z / l;
    let k = e[0] * u[0] + e[1] * u[1] + e[2] * u[2]; e[0] -= u[0] * k; e[1] -= u[1] * k; e[2] -= u[2] * k;
    k = Math.hypot(e[0], e[1], e[2]); e[0] /= k; e[1] /= k; e[2] /= k;
    n[0] = u[1] * e[2] - u[2] * e[1]; n[1] = u[2] * e[0] - u[0] * e[2]; n[2] = u[0] * e[1] - u[1] * e[0];
    // (and the anchor onto the sphere of the ground under the traveller now)
    this.anchorR = groundR; A.multiplyScalar(this.anchorR / l);
    this.origin[0] += se; this.origin[1] += sn;
  }

  // The rows of the light table that something drawn this frame reads, [lowest, highest], or
  // null for none: asked after this frame's update of the grass and of the pollen (they say
  // what is drawn) and before the table is drawn, so that in the frame anything comes back
  // (a dive, a jump to a bookmark, the governor's clumps given back) its rows are lit afresh.
  lightRows() {
    if (!this.mesh.visible) return null;
    // (no closure and no new array a frame: the answer is kept in one pair)
    let lo = RINGS.length, hi = -1;
    for (const f of this.fields) if (f.mesh.visible) { if (f.row < lo) lo = f.row; if (f.row > hi) hi = f.row; }
    for (const f of this.clumps) if (f.mesh.visible) { if (f.row < lo) lo = f.row; if (f.row > hi) hi = f.row; }
    for (const r of this.lightReaders) if (r.drawn()) { if (r.row < lo) lo = r.row; if (r.row > hi) hi = r.row; }
    if (hi < 0) return null;
    const rows = this._rows || (this._rows = [0, 0]);
    rows[0] = lo; rows[1] = hi;
    return rows;
  }

  // The light on the ground round the traveller, for this frame: before the main picture is
  // begun (after the shadow maps and the clouds' shade are made). Only the rows something
  // drawn reads: none from some 220 m up to 3 km, where the grass is only the ground's own
  // colour, and the clumps' alone from 90 m (each third by its own program, see LIGHT_PARTS).
  // Every frame, when the camera is as the picture will be drawn with (after update()): hands
  // the GPU only the blocks of each field that the shader could keep anything of
  // (grassBlocks.js). Whoever draws the grass without calling this draws every block.
  cull(camera) {
    const v = this._view;
    if (!this.mesh.visible || !v || this.cullOff) return;
    camera.updateMatrixWorld();
    const P = camera.projectionMatrix.elements, V = camera.matrixWorldInverse.elements, pv = v.pv;
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) pv[c * 4 + r] = P[r] * V[c * 4] + P[4 + r] * V[c * 4 + 1] + P[8 + r] * V[c * 4 + 2] + P[12 + r] * V[c * 4 + 3];
    v.p00 = P[0]; v.p11 = P[5];
    // (nothing has moved since the last frame's choosing, neither the eye nor the picture nor the
    // tables: the same blocks. A traveller who stands and looks pays nothing for it.)
    const last = this._culled || (this._culled = new Float64Array(26));
    let same = this._culledOk === true, i = 0;
    const was = (x) => { if (last[i] !== x) { same = false; last[i] = x; } i++; };
    for (let k = 0; k < 16; k++) was(pv[k]);
    was(v.ce); was(v.cn); was(v.cu); was(v.ox); was(v.oy); was(this.tables.near.version); was(this.tables.mid.version); was(this.tables.far.version); was(this.gen);
    { let w = 0, bit = 1; for (const f of this.fields) { if (f.want) w += bit; bit *= 2; } for (const f of this.clumps) { if (f.want) w += bit; bit *= 2; } was(w); }
    this._culledOk = true;
    for (const f of [...this.fields, ...this.clumps]) {
      if (!f.want) continue;
      if (same && f.culledN != null) {
        // (update() has put every block back: the last choosing is put on again)
        if (f.list) { f.mesh.geometry = f.list; f.mesh.visible = f.list.instanceCount > 0; }
        else { const n = f.culledN; for (let i = 0; i < n; i++) f.blocks.value[i] = f.culled[i]; f.whole = false; f.blockN.value = Math.max(1, n); f.geo.instanceCount = n * f.bw * f.bw; f.mesh.visible = n > 0; }
        continue;
      }
      const n = visibleBlocks(f.cullBy, v, f.table, f.blocks.value);
      if (!f.list) { if (!f.culled) f.culled = new Float32Array(NBLOCKS); f.culled.set(f.blocks.value); }
      f.culledN = n;
      if (f.list) {
        // (single flowers: of those blocks, the cells that can carry one. Chosen again only when
        // the window has moved by a cell, the table has changed or other blocks are in view.)
        const S = f.f.spacing, key = f.listKey, codes = f.blocks.value;
        let hash = n; for (let i = 0; i < n; i++) hash = (Math.imul(hash, 31) + codes[i]) | 0;
        const k0 = Math.floor((latticePhase(v.ce, S) * S - f.cullBy.half + v.ce) / S), k1 = Math.floor((latticePhase(v.cn, S) * S - f.cullBy.half + v.cn) / S);
        if (key[0] !== k0 || key[1] !== k1 || key[2] !== f.table.version || key[3] !== hash || key[4] !== f.lat.value.x || key[5] !== f.lat.value.y || key[6] !== this.gen) {
          key[0] = k0; key[1] = k1; key[2] = f.table.version; key[3] = hash; key[4] = f.lat.value.x; key[5] = f.lat.value.y; key[6] = this.gen;
          const m = flowerCells(f.cullBy, v, f.table, codes, n, f.lat.value, f.cells.array, f.margin, f.numbers);
          f.list.instanceCount = m;
          f.cells.clearUpdateRanges(); f.cells.addUpdateRange(0, m * 2); f.cells.needsUpdate = true; markUpload();
        }
        f.mesh.geometry = f.list; f.mesh.visible = f.list.instanceCount > 0;
        continue;
      }
      f.whole = false; f.blockN.value = Math.max(1, n); f.geo.instanceCount = n * f.bw * f.bw; f.mesh.visible = n > 0;
    }
  }

  renderLight(renderer, camera) {
    const rows = this.lightRows();
    if (!rows) return;
    camera.updateMatrixWorld();
    this._viewProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const L = this.light, y = rows[0] * LIGHT_N, h = (rows[1] - rows[0] + 1) * LIGHT_N;
    // (the whole picture cleared, so that a tile-based GPU need not read it back: no row left
    // out is read this frame)
    L.viewport.set(0, 0, L.width, L.height); L.scissor.copy(L.viewport); L.scissorTest = false;
    renderer.setRenderTarget(L);
    renderer.clear(true, false, false);
    L.scissorTest = true;
    for (let part = 0; part < LIGHT_PARTS.length; part++) {
      // (three puts a target's viewport and scissor in force when the target is set)
      L.viewport.set(part * LIGHT_N, y, LIGHT_N, h); L.scissor.copy(L.viewport);
      renderer.setRenderTarget(L);
      this._lightQuad.material = this.lightMats[part];
      renderer.render(this._lightQuad, this._lightCam);
    }
    // (and the target left as a plain pass leaves it: the whole of it, no scissor)
    L.viewport.set(0, 0, L.width, L.height); L.scissor.copy(L.viewport); L.scissorTest = false;
    renderer.setRenderTarget(L);
  }

  // Every frame. rig: the camera rig; dt (s); renderer (the tables go to the GPU between frames).
  update(rig, dt, renderer) {
    const def = this.def, t = this.terrain, tone = t.shared.uGrassTone.value;
    const agl = rig.agl, below = def?.below ?? 80, midBelow = def?.mid ?? 220;
    // (by the traveller's height: the blades go between half their height and it, the clumps likewise)
    const kb = def ? 1 - smoothstep(below * 0.5, below, agl) : 0, kc = def ? 1 - smoothstep(midBelow * 0.55, midBelow, agl) : 0;
    // (the ground's own grass colour stays far higher: from 220 m up the ground went from gold to the map's beige as the clumps left)
    const kg = def ? 1 - smoothstep(1500, 3000, agl) : 0;
    const show = !!def && !!t.coverSerial && kg > 0 && this.fraction > 0;
    this.keepBlades = kb; this.keepClumps = kc; this.agl = agl;
    // (the powers: the switches and the embers' clock; and the tables told where the ground's shape
    // has changed, also while the grass is not drawn: they are kept for when it is again)
    // (the map and the gusts read only while one of theirs can reach what the grass draws)
    this._powersNear(rig.pos, agl);
    const read = !this.powersOff && (this._powA || this._powB || this._gustNear(agl));
    this.shared.uGrassPow.value.set(read ? 1 : 0, this.powersThin ? 0 : 1, this.eager ? 0 : (this._fireClock = (this._fireClock + (dt || 0)) % (2 * Math.PI)), read && this._powB ? 1 : 0);
    this._deformWatch(dt || 0);
    this._askWorkers();
    if (!show) { this.mesh.visible = false; tone.w = 0; this._toneK = 0; return; }
    const p = rig.pos, w = t.shared.uWind.value;
    // The anchor: afresh the first time, or far from the old one; else moved by whole steps.
    // (far: measured along the ground, the traveller's height does not count)
    if (this.has) { const A = this.anchor, pl = p.length(), c = (p.x * A.x + p.y * A.y + p.z * A.z) / (pl * A.length()); if (c < Math.cos(2000 / pl)) this.has = false; }
    if (!this.has) this._anchorAfresh(p, agl);
    {
      const A = this.anchor, e = this._e, n = this._n, dx = p.x - A.x, dy = p.y - A.y, dz = p.z - A.z;
      const ce = dx * e[0] + dy * e[1] + dz * e[2], cn = dx * n[0] + dy * n[1] + dz * n[2];
      if (Math.hypot(ce, cn) > RENEW) {
        const se = Math.round(ce / SNAP) * SNAP, sn = Math.round(cn / SNAP) * SNAP;
        // (the wind's waves pivot on the anchor: carried over so that they do not move)
        const kx = w.x * e[0] + w.y * e[1] + w.z * e[2], ky = w.x * n[0] + w.y * n[1] + w.z * n[2];
        // (the wave at a place is K.(place - anchor) + phase: the anchor moved by S, the phase grows by K.S)
        this.phase += WAVE_K / (Math.hypot(w.x, w.y, w.z) || 1) * (kx * se + ky * sn);
        this._anchorStep(se, sn, p.length() - agl);
      }
    }
    const A = this.anchor, e = this._e, n = this._n, u = this._u;
    const dx = p.x - A.x, dy = p.y - A.y, dz = p.z - A.z;
    const ce = dx * e[0] + dy * e[1] + dz * e[2], cn = dx * n[0] + dy * n[1] + dz * n[2], cu = dx * u[0] + dy * u[1] + dz * u[2];
    const S = this.shared;
    S.uGrassEast.value.set(...e); S.uGrassNorth.value.set(...n); S.uGrassUp.value.set(...u);
    S.uGrassCam.value.set(ce, cn, cu);
    S.uGrassCurve.value.set(t.hs.radius - this.anchorR, 0.5 / t.hs.radius);
    const mod = (a, m) => ((a % m) + m) % m;
    S.uGrassLie.value.set(mod(this.origin[0], PERIOD), mod(this.origin[1], PERIOD));
    for (const f of [...this.fields, ...this.clumps]) {
      const x = Math.round(this.origin[0] / f.f.spacing), y = Math.round(this.origin[1] / f.f.spacing);
      f.lat.value.set(mod(x, 4096), mod(y, 4096), mod(x, f.f.grid), mod(y, f.f.grid));
    }
    for (const k in this.tables) { const T = this.tables[k], span = T.n * T.cell; T.info.value.set(mod(this.origin[0], span), mod(this.origin[1], span), T.cell, T.n); }
    // The wind's waves: where they are is added up frame by frame (their speed changes with the wind's).
    this.phase = mod(this.phase - dt * (1.2 + 0.12 * w.w), Math.PI * 2);
    {
      const ws = Math.hypot(w.x, w.y, w.z) || 1, k = WAVE_K / ws, wu = w.x * u[0] + w.y * u[1] + w.z * u[2];
      // (along the ground only; measured from the anchor, at the camera)
      const wx = (w.x - u[0] * wu) * k, wy = (w.y - u[1] * wu) * k, wz = (w.z - u[2] * wu) * k;
      this.waveU.value.set(wx, wy, wz, mod(wx * dx + wy * dy + wz * dz + this.phase, Math.PI * 2));
    }
    S.uGrassKeep.value.set(kb, kc, this.midShare, 1 / Math.sqrt(Math.max(0.25, this.midShare)));
    S.uGrassGov.value.set(Math.min(1, this.fraction), Math.min(1, this.midShare));
    for (const f of this.fields) f.want = kb > 0;
    for (const f of this.clumps) f.want = kc > 0 && this.midShare > 0;
    // (every block of every field, until cull() has said which are in this frame's picture)
    for (const f of [...this.fields, ...this.clumps]) {
      f.mesh.visible = f.want;
      f.phase.value.set(latticePhase(ce, f.f.spacing), latticePhase(cn, f.f.spacing));
      if (f.list) { if (f.mesh.geometry !== f.geo) f.mesh.geometry = f.geo; }          // (a field of flowers: every cell of its window)
      else if (f.blockN.value !== NBLOCKS || !f.whole) { for (let i = 0; i < NBLOCKS; i++) f.blocks.value[i] = i; f.blockN.value = NBLOCKS; f.geo.instanceCount = NBLOCKS * f.bw * f.bw; f.whole = true; }
    }
    this._view = this._view || { E: e, N: n, U: u, pv: new Float64Array(16) };
    Object.assign(this._view, { E: e, N: n, U: u, ce, cn, cu, ox: this.origin[0], oy: this.origin[1], curveX: S.uGrassCurve.value.x, curveY: S.uGrassCurve.value.y });
    // The tables: every entry should hold the place nearest the camera among those it
    // stands for, from the maps there are now. Those that do not are worked out, nearest
    // first, a few hundred a frame (all at once for a picture).
    const serial = t.coverSerial * 100000 + t.ringSerial;
    // (while maps are still arriving, what is there is kept a moment longer)
    if (serial !== this.serial && (!t.tiles.busy || this.gen === 0)) { this.serial = serial; this.gen++; }
    let budget = this.eager ? 1e9 : 300;
    for (const k of ['near', 'mid', 'far']) {
      const T = this.tables[k];
      // (above the clumps' height the middle table only feeds the ground's mean colour: the
      // last one is held, and the table filled only if there is none yet)
      if (k === 'near' ? kb <= 0 : k === 'far' ? kc <= 0 : kc <= 0 && !!this._tone) continue;
      const ci = Math.round((ce + this.origin[0]) / T.cell), cj = Math.round((cn + this.origin[1]) / T.cell);
      budget = T.fill(ci, cj, this.gen, Math.max(budget, k === 'near' && T.pending > 0 ? 200 : 0), (i, j, o, cell) => this._sample(T, i, j, o, cell));
      if (T.changed) { T.changed = false; T.version++; T.sum.refresh(T.data); T.tex.needsUpdate = true; renderer.initTexture(T.tex); if (k === 'mid') this._toneDirty = true; }
    }
    this._landShadow(ce, cn, kc, renderer);
    // The light table's stretches: each ring's, its middle on a place of its own grid nearest the traveller.
    RINGS.forEach((r, k) => {
      const span = 2 * r.out[1] + 6 * r.spacing + 2, cell = span / LIGHT_N;
      const x = Math.round((ce + this.origin[0]) / cell) * cell - this.origin[0], y = Math.round((cn + this.origin[1]) / cell) * cell - this.origin[1];
      this.casc[k].set(x, y, span, r.table === 'near' ? 0 : r.table === 'mid' ? 1 : 2);
      this.lightU[k].value.set(x, y, 1 / span, k);
    });
    // What the ground under and beyond the grass should wear: the grass of the middle field
    // (its mean dryness and how much of it there is), and the flowers that grow most here.
    if (this._toneDirty) {
      this._toneDirty = false;
      let am = 0, dry = 0; const D = this.tables.mid.data, F = this.tables.mid.flora, seen = this._seen.fill(0);
      for (let o = 0; o < D.length; o += 4) { am += D[o + 1]; dry += D[o + 1] * D[o + 2]; seen[F[o >> 2]] += D[o + 1]; }
      // (the flowers the far ground wears: the whole table's majority, and changed only when
      // another flora clearly leads. Tallied from the rows that had just come in, they hung
      // on which way the traveller last walked.)
      let fl = 0, best = 0; for (let f = 1; f < seen.length; f++) if (seen[f] > best) { best = seen[f]; fl = f; }
      if (best > 0 && fl !== this._flora && best > 1.25 * (seen[this._flora || 0] || 0)) this._flora = fl;
      if (!this._flora && best > 0) this._flora = fl;
      this._tone = [am / (D.length / 4), am > 0 ? dry / am : 0.5];
    }
    const [am, dry] = this._tone || [0, 0.5], on = this.tables.mid.pending > this.tables.mid.n * this.tables.mid.n * 0.5 && !(kc <= 0 && this._tone) ? 0 : 1;
    this._toneK = this.eager ? on : (this._toneK ?? 0) + (on - (this._toneK ?? 0)) * Math.min(1, dt * 1.5);
    // (x: how dry, y: how much of the ground is grass, z: the flowers, w: how strongly)
    // (the ground's flower dusting needs places to centimetres in the shader's 32-bit numbers:
    // on a world so large that their step at the surface is coarser than 0.1 m it is blocks that
    // crawl, and the ground gets none; and none while the governor has the middle grass thinned)
    const groundFlora = t.hs.radius * 1.2e-7 > 0.1 || this.midShare < 1 ? 0 : this._flora || 0;
    tone.set(dry, Math.min(1, am * 1.25), groundFlora, this._toneK * kg * Math.min(1, this.fraction * 2));
    this.mesh.visible = true;
  }
}

function smoothstep(a, b, x) { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
