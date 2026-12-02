// The damage map: what the powers have done to what stands and grows, as a picture of the world
// round the traveller, drawn on the CPU from the marks (powers/scars.js) and read by the ground,
// trees, far trees, grass, flowers and rocks in their VERTEX shaders (docs/briefs/powers.md, 3 and 5).
//
// One RGBA8 texture, 2048 x 2048, four windows of 1024 x 1024:
//   (0, 0)       FINE A    2 m a texel (2 km square), round the traveller
//   (1024, 0)    FINE B
//   (0, 1024)    WIDE A    16 m a texel (16 km square)
//   (1024, 1024) WIDE B
// A: r burn (0..1), g gone (0..1), b heat (0..1), a cut height (a x 63.75 m over the ground; 1 = no cut)
// B: r, g the lean's direction on the map's plane (0.5 + 0.5 x east, north), b trees' lean (1: lying
//    flat), a grass pressed (1: flat)
// Cleared: A (0, 0, 0, 1), B (0.5, 0.5, 0, 0).
//
// Places are measured on ONE plane per stretch of travel: through a point P0 on the ground with
// its east and north axes E, N (chosen again only when the traveller is 40 km from it), plane
// coordinates x = (p - P0).E, y = (p - P0).N. A window is a square of that plane centred on (cx, cy),
// moved by whole tiles as the traveller goes. Its storage wraps round (a ring buffer in both
// directions): a place keeps its texel while the window moves, the texel of the window's corner
// is (ox, oy) of its layers, and a move writes only the strip that comes in. The wide window's
// values fade to nothing from 6.55 to 7.55 km from the traveller (never as far as its rim, and with
// no step as it moves). The reader below and the raster use the same rule.
//
// THIS FILE: the uniforms and the GLSL reader are the interface every reader builds on (fixed);
// the DamageMap class (below) draws the map from the marks: raster, windows, uploads, and its JS
// twins (sample: as the readers read it; truth: the marks' own answer at a place). Tested by
// scripts/damage-map-test.mjs (no browser).
import * as THREE from 'three';
import { fireAt } from './scars.js';

export const DAMAGE = Object.freeze({ SIZE: 2048, WIN: 1024, FINE: 2, WIDE: 16, CUT_MAX: 63.75 });

function blank() {
  const t = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.needsUpdate = true; return t;
}

// Shared by reference: spread into a material's uniforms, mutate .value only.
export const DAMAGE_UNIFORMS = {
  tDamage: { value: blank() },
  uDmgO: { value: new THREE.Vector4(0, 0, 0, 0) },   // xyz P0 - camera (planet axes, m, worked out in doubles); w 1 when anything is drawn (0: readers skip)
  uDmgE: { value: new THREE.Vector4(1, 0, 0, 0) },   // xyz the plane's east axis; w the fine window's centre x (m on the plane)
  uDmgN: { value: new THREE.Vector4(0, 1, 0, 0) },   // xyz the plane's north axis; w the fine window's centre y
  uDmgW: { value: new THREE.Vector4(0, 0, 0, 0) },   // xy the wide window's centre (m on the plane); z, w where the fine and the wide window's corner is kept in their layers (texels: x + 1024 y)
};

// The wide window's fade (m on the plane from the traveller): whole to FADE_FROM, nothing from FADE_TO.
// (FADE_TO plus the most a window's middle lags the traveller, one wide tile, stays inside 0.495 of it.)
export const DAMAGE_FADE = Object.freeze([6550, 7550]);
const GL_WIN = DAMAGE.WIN.toFixed(1), GL_SIZE = DAMAGE.SIZE.toFixed(1);

export const DAMAGE_GLSL = /* glsl */`
#ifndef POWER_DAMAGE
#define POWER_DAMAGE
uniform sampler2D tDamage;
uniform vec4 uDmgO, uDmgE, uDmgN, uDmgW;
// Where a camera-relative place is in the map: xy its texel in its window's layers (the window's
// wrap applied: 0 .. ${DAMAGE.WIN}), z the window (1 fine, 0 wide, -1 none), w the share of its values
// kept there (the wide window's fade with the distance from the traveller; 1 in the fine one).
vec4 dmgUv(vec3 rel) {
  vec3 q = rel - uDmgO.xyz;
  vec2 p = vec2(dot(q, uDmgE.xyz), dot(q, uDmgN.xyz));
  vec2 f = (p - vec2(uDmgE.w, uDmgN.w)) / ${(DAMAGE.WIN * DAMAGE.FINE).toFixed(1)};
  float org = uDmgW.z, z = 1.0, k = 1.0;
  if (max(abs(f.x), abs(f.y)) >= 0.495) {
    f = (p - uDmgW.xy) / ${(DAMAGE.WIN * DAMAGE.WIDE).toFixed(1)};
    k = 1.0 - smoothstep(${DAMAGE_FADE[0].toFixed(1)}, ${DAMAGE_FADE[1].toFixed(1)}, length(vec2(dot(rel, uDmgE.xyz), dot(rel, uDmgN.xyz))));
    if (k <= 0.0 || max(abs(f.x), abs(f.y)) >= 0.495) return vec4(0.0, 0.0, -1.0, 0.0);
    org = uDmgW.w; z = 0.0;
  }
  float oy = floor(org / ${GL_WIN});
  return vec4(mod((f + 0.5) * ${GL_WIN} + vec2(org - oy * ${GL_WIN}, oy), ${GL_WIN}), z, k);
}
// One layer (0 A, 1 B) at a place dmgUv found, between texel middles as the GPU filters; across
// the seam where the window's storage wraps round, from its four texels.
vec4 dmgRead(vec4 u, float layer) {
  vec2 base = vec2(layer, 1.0 - u.z) * ${GL_WIN};
  if (min(u.x, u.y) >= 0.5 && max(u.x, u.y) < ${(DAMAGE.WIN - 0.5).toFixed(1)}) return textureLod(tDamage, (base + u.xy) / ${GL_SIZE}, 0.0);
  vec2 a = u.xy - 0.5, i = floor(a), w = a - i;
  vec2 i0 = base + mod(i, ${GL_WIN}) + 0.5, i1 = base + mod(i + 1.0, ${GL_WIN}) + 0.5;
  vec4 t00 = textureLod(tDamage, i0 / ${GL_SIZE}, 0.0), t10 = textureLod(tDamage, vec2(i1.x, i0.y) / ${GL_SIZE}, 0.0);
  vec4 t01 = textureLod(tDamage, vec2(i0.x, i1.y) / ${GL_SIZE}, 0.0), t11 = textureLod(tDamage, i1 / ${GL_SIZE}, 0.0);
  return mix(mix(t00, t10, w.x), mix(t01, t11, w.x), w.y);
}
// (burn, gone, heat, cut height m; -1 where nothing is cut. In the wide window's fade the values
// go to nothing and a cut rises out of reach.)
vec4 dmgA(vec3 rel) {
  if (uDmgO.w < 0.5) return vec4(0.0, 0.0, 0.0, -1.0);
  vec4 u = dmgUv(rel);
  if (u.z < -0.5) return vec4(0.0, 0.0, 0.0, -1.0);
  vec4 a = dmgRead(u, 0.0);
  return vec4(a.rgb * u.w, a.a > 0.996 ? -1.0 : a.a * ${DAMAGE.CUT_MAX.toFixed(2)} + (1.0 - u.w) * ${(4 * DAMAGE.CUT_MAX).toFixed(1)});
}
// (lean east, lean north on the map's plane, trees' lean 0..1, grass pressed 0..1)
vec4 dmgB(vec3 rel) {
  if (uDmgO.w < 0.5) return vec4(0.0);
  vec4 u = dmgUv(rel);
  if (u.z < -0.5) return vec4(0.0);
  vec4 b = dmgRead(u, 1.0);
  return vec4(b.rg * 2.0 - 1.0, b.ba * u.w);
}
// The lean's direction in planet axes (unit, along the ground near the map's middle).
vec3 dmgLeanDir(vec4 b) {
  vec3 d = b.x * uDmgE.xyz + b.y * uDmgN.xyz;
  float l = length(d);
  return l > 1e-3 ? d / l : vec3(0.0);
}
#endif
`;


// The ground's own switches for the marks (terrain/terrainMaterial.js reads them; the readers of
// the map above do not): x the governor's step power-ground (1: ragged edges, embers glowing in
// cracks and flickering; 0: the same marks drawn plainly), y the powers' clock (s, held still in
// screenshot mode), z how strongly what is hot glows (1), w unused.
export const DAMAGE_GROUND = { uDmgGround: { value: new THREE.Vector4(1, 0, 1, 0) } };

// ---------------------------------------------------------------------------------------------
// THE MAP (docs/briefs/powers.md, part D). Every texel is worked out on the CPU from the marks of
// scars.js at the place on the ground it stands for, in tiles of TILE x TILE texels: only tiles
// the scars say changed are drawn, the nearest to the traveller first, within a time budget a
// frame (all at once in screenshot mode), and a tile drawn is uploaded between frames by a raw
// texSubImage2D of its own rectangle, as terrain/chunkPool.js does (three would upload a changed
// texture at the draw call that first uses it, in the middle of the picture).
//
// WHERE A TEXEL IS ON THE GROUND. The plane's coordinates of a place p are (p - P0).E and
// (p - P0).N whatever its height: a texel stands for the place on the ground along the plane's
// own vertical U0 through it, which away from P0 is not the place's own vertical (40 km out on
// Haven they are 9 degrees apart, and a hill 100 m high would carry a mark 16 m sideways). So the
// ground's height is asked on a coarse grid (GRIDC texels a cell, from the height function the
// walker and the patches use, kept) and every texel is put on the ground: a mark is measured
// along the ground from its own middle, and a cut plane's height is the height over the ground.
// The readers (the ground's vertices, a tree's foot, a blade's root) stand on the ground and ask
// at their own place, so they find the texel that was worked out for them.
//
// A window moves by whole tiles when the traveller is more than MOVE tiles from its middle. Its
// storage wraps round, so what is drawn stays where it is (in the CPU's copy and the GPU's) and only
// the tiles that come in are written: in the fine window, at once from what the wide window holds
// there (exactly what was read there the frame before), then drawn again as dirty tiles; in the wide
// one, blank (they come in at its rim, past its fade). Every tile whose picture changed is uploaded.
// The plane is chosen again REPLANE from its point: the wide window is carried over to it at once
// (resampled from the old plane's copy), the fine one is put out of use until it is filled from that
// (a few frames: the readers read the wide window meanwhile), and everything is drawn again.
// The CPU's copy is made with the map; the GPU's is blanked by two clears when it is made.

const WIN = DAMAGE.WIN, TILE = 32, TW = WIN / TILE, NT = TW * TW, GRIDC = 8, GN = TILE / GRIDC + 1, TM = TW - 1, WM = WIN - 1;
const MOVE = 1;                 // tiles: a window moves when the traveller is more than this from its middle
const REPLANE = 40000;          // m: the plane is chosen again this far from its point
const REPLANE_HARD = 60000;     // m: ... and put in force by this far at the latest, the fine window holding something or not (_commit)
// (1.0 and 0.4 for an evening, 2026-12-01: the window's new plane then came in late under a
// traveller crossing to it (damage-map-test 4c failed one run in four). What the map drew all the
// time with the marks of big casts alive was cooling heat, redrawn twice a second: once now, scars.js.)
const BUDGET_MS = 1.5;          // ms a frame for drawing (the governor's step power-ground: THIN_MS)
const THIN_MS = 0.6;
const SPARE_MAX = 6;            // ms a frame at most taken of the frame's time to spare (DamageMap.spareMs)
const GRID_CAP = 1 << 16;       // heights kept a window (cleared whole when full)
const STAGE_MS = 0.5;           // ms a frame at the least for making a new plane's wide window (_stageSome)
const UP_OFF = 64;              // tiles of the fine window uploaded a frame while it is out of use (512 kB)
const MANY_IN = 3 * TW;         // more tiles than this coming into the fine window at once: it is filled over frames, out of use
const OFF = 1e7;                // m: the fine window's middle as the readers are told it while it is out of use (none of it read)
const RELIEF = 300;             // m: the ground's rise and fall a dirty box is widened for, far from P0 (see _dirtyBox)
// the cleared texels as four bytes read as one number (A: 0, 0, 0, 255; B: 128, 128, 0, 0)
const BLANK_A = new Uint32Array(new Uint8Array([0, 0, 0, 255]).buffer)[0], BLANK_B = new Uint32Array(new Uint8Array([128, 128, 0, 0]).buffer)[0];
// shapes and the ways things are laid over
const DISC = 0, RING = 1, CAPSULE = 2, CONE = 3, LATTICE = 4, FIRE = 5;
const L_NONE = 0, L_OUT = 1, L_IN = 2, L_ALONG = 3, L_SWIRL = 4;
const MODES = { out: L_OUT, in: L_IN, along: L_ALONG, swirl: L_SWIRL };
const SHAPES = { disc: DISC, ring: RING, capsule: CAPSULE, cone: CONE, lattice: LATTICE, fire: FIRE };
// a place's values while the marks are added up
const A_BURN = 0, A_GONE = 1, A_HEAT = 2, A_CUT = 3, A_LEAN = 4, A_PRESS = 5, A_DE = 6, A_DN = 7;
export const DAMAGE_DRAW = Object.freeze({ TILE, GRIDC, MOVE, REPLANE, REPLANE_HARD, BUDGET_MS, THIN_MS, FADE: DAMAGE_FADE });

// A world-fixed value noise (planet metres in, about 0..1 out): the ragged edges of the marks.
function hash3(x, y, z) {
  let h = (Math.imul(x, 0x8da6b343) ^ Math.imul(y, 0xd8163841) ^ Math.imul(z, 0xcb1ab31f)) | 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}
function vnoise(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  let fx = x - ix, fy = y - iy, fz = z - iz;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz);
  const a = hash3(ix, iy, iz), b = hash3(ix + 1, iy, iz), c = hash3(ix, iy + 1, iz), d = hash3(ix + 1, iy + 1, iz);
  const e = hash3(ix, iy, iz + 1), f = hash3(ix + 1, iy, iz + 1), g = hash3(ix, iy + 1, iz + 1), h = hash3(ix + 1, iy + 1, iz + 1);
  const x0 = a + (b - a) * fx, x1 = c + (d - c) * fx, x2 = e + (f - e) * fx, x3 = g + (h - g) * fx;
  const y0 = x0 + (x1 - x0) * fy, y1 = x2 + (x3 - x2) * fy;
  return y0 + (y1 - y0) * fz;
}
// -1..1 (mostly within 0.6): a wiggle of the edge `cell` metres across, and four times that
export function edgeNoise(px, py, pz, cell) {
  const k = 1 / cell, k2 = k / 3.7;
  return (0.65 * vnoise(px * k, py * k, pz * k) + 0.35 * vnoise(px * k2 + 17.3, py * k2 + 5.1, pz * k2 + 11.7)) * 2 - 1;
}

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const _fire = {};
const CORNERS = [0, GN - 1, GN * (GN - 1), GN * GN - 1];

// A window: its layers (made once, blank), and per tile of its STORAGE (index sy * TW + sx) whether
// it is to be drawn again (dirty), holds anything (full: its bytes are not all blank), is to go to
// the GPU (up: the GPU's bytes may differ from the CPU's) and, in the fine window, is to be filled
// from the wide one before the window is read again (fill). Tile (tx, ty) of the window, counted
// from its corner, is kept in storage tile ((tx + rx) % TW, (ty + ry) % TW).
class Window {
  constructor(step, ox, oy) {
    this.step = step; this.ox = ox; this.oy = oy;      // texel size (m); the A layer's corner in the texture
    this.cx = 0; this.cy = 0;                          // middle (m on the plane), a whole number of tiles
    this.rx = 0; this.ry = 0;                          // the storage's wrap (tiles)
    this.A = new Uint8Array(WIN * WIN * 4); this.B = new Uint8Array(WIN * WIN * 4);
    this.A32 = new Uint32Array(this.A.buffer); this.B32 = new Uint32Array(this.B.buffer);
    this.A32.fill(BLANK_A); this.B32.fill(BLANK_B);
    this.dirty = new Uint8Array(NT); this.full = new Uint8Array(NT); this.up = new Uint8Array(NT); this.fill = new Uint8Array(NT);
    this.nDirty = 0; this.nFull = 0; this.nFill = 0;
    this.off = false;                                   // (the fine window out of use: the readers read the wide one)
    this.cell = step * GRIDC;                           // the ground's height grid
    this.gmap = new Map(); this.gz = new Float64Array(GRID_CAP); this.gh = new Float32Array(GRID_CAP); this.gw = new Uint8Array(GRID_CAP); this.gn = 0;
    this._full = new Uint8Array(NT); this._dirty = new Uint8Array(NT); this._up = new Uint8Array(NT);
  }
  get span() { return WIN * this.step; }
  get tsz() { return TILE * this.step; }
  // storage tile of the window's tile (tx, ty), and the window's tile (from its corner) of storage tile s
  at(tx, ty) { return ((ty + this.ry) & TM) * TW + ((tx + this.rx) & TM); }
  tx(s) { return ((s % TW) - this.rx) & TM; }
  ty(s) { return (((s / TW) | 0) - this.ry) & TM; }
}

// A mark made ready to be drawn on this plane at this moment (one object a mark, kept and reused).
function prepRecord() {
  return { kind: 0, sq: false, ux: 0, uy: 0, uz: 0, Rm: 0, r: 0, rFull: 1, r0: 0, r1: 0, edge: 2, cell: 4, grow: 0, age: 0, kHeal: 1,
    // capsule: the great circle's normal, the way along it at a, its length (rad) now and whole; cone: its way; lattice: its two ways; fire: the wind's way
    nx: 0, ny: 0, nz: 0, tx: 0, ty: 0, tz: 0, len: 0, lenFull: 0, bx: 0, by: 0, bz: 0,
    dx: 0, dy: 0, dz: 0, half: 0, ex: 0, ey: 0, ez: 0, qx: 0, qy: 0, qz: 0, spacing: 1, width: 0,
    fa: 1, fb: 1, fr0: 0, fspeed: 1, fr: 0,
    burn: 0, gone: 0, heat: 0, cool: 20, cut: Infinity, cp: false, cpx: 0, cpy: 0, cpz: 0, cpd: 0,
    lean: L_NONE, leanAmt: 0, leanE: 0, leanN: 0, press: L_NONE, pressAmt: 0, pressE: 0, pressN: 0,
    boxR: 0, px: 0, py: 0, pm: 0 };
}

export class DamageMap {
  constructor(renderer, scars, hs) {
    this.renderer = renderer || null; this.scars = scars; this.hs = hs || null;
    this.busy = false; this.version = 0;
    this.R = 1; this.hMax = 10000;
    this.E = [1, 0, 0]; this.N = [0, 1, 0]; this.U = [0, 0, 1]; this.planeSet = false;
    // (the CPU's copy, 16 MB, made now with the map, not in the frame of the first mark)
    this.wins = [new Window(DAMAGE.FINE, 0, 0), new Window(DAMAGE.WIDE, 0, WIN)];
    // (and a third, kept the wide window's twin: where the wide window is made for a new plane, _stageBegin)
    this.spare = new Window(DAMAGE.WIDE, 0, WIN); this.stage = null;
    this.budget = BUDGET_MS;
    this.spareMs = 0;                // ms of the frame's own time to spare, as the app finds it (Powers hands it over)
    this._asked = 0;                 // heights asked of the ground so far (_node), counted
    this.out = false;
    this.tex = null; this.glTex = null;
    this.cam = [0, 0, 0];             // (the traveller as last told: the wide window's fade in sample)
    this.prep = []; this.nPrep = 0; this.cand = []; this.acc = new Float64Array(8);
    this._ord = []; this._dist = new Float64Array(2 * NT); this._v = [0, 0, 0];
    this._byDist = (a, b) => this._dist[a] - this._dist[b];
    this._marked = 0; this._ordKey = -1; this._ordX = Infinity; this._ordY = Infinity; this._ordAt = 0;     // (tiles marked dirty, counted: the order nearest first is made again when it changes)
    this._gz = new Float64Array(GN * GN); this._gh = new Float64Array(GN * GN); this._gw = new Float64Array(GN * GN);
    this._rs = new Float64Array(GN * GN * 2);
    this._defSeen = 0; this._defId = 0; this.clock = 0;
    this.stats = { drawn: 0, ms: 0, dirty: 0, full: 0, uploads: 0, uniform: 0, filled: 0, staged: 0 };
    this._one = new Uint8Array(8);
    this.fast = true;                // (tiles deep inside uniform marks worked out once: off only to test that it changes nothing)
    this.fastMargin = 2;             // (texels clear of a mark's ragged edge a tile must be for that; a test's knob)
  }

  setWorld(world, hs) {
    this.hs = hs || null; this.R = world?.radius || 1;
    // (how far the ground's height can carry a place sideways on a plane chosen again, when the old
    // window's grid has asked nothing of the ground: _stageBegin)
    const t = world?.terrain || {};
    this.hMax = Math.max(Math.abs(t.maxAltitude ?? 10000), Math.abs(t.minAltitude ?? 0), 1000);
    this.planeSet = false;          // (the next update chooses a plane on this world and draws its record)
    this._defSeen = this.scars?.deformSerial ?? 0; this._defId = 0;
    for (const d of this.scars?.deforms || []) this._defId = Math.max(this._defId, d.id || 0);
  }

  // The governor's step power-ground: less time a frame for drawing, the ground's marks plainer.
  thin(on) { this.budget = on ? THIN_MS : BUDGET_MS; DAMAGE_GROUND.uDmgGround.value.x = on ? 0 : 1; }
  // The benchmark's cost test: the readers see no map while out.
  partOut(out) { this.out = !!out; }

  // Once a frame, before anything is drawn: move the windows, draw dirty tiles (within the time
  // budget, all at once in screenshot mode), upload the tiles changed; set the uniforms.
  update(rig, clock, shotMode) {
    const cam = rig.pos, fine = this.wins[0];
    // (in screenshot mode a cast is run to its age in fixed steps inside one frame, Powers._shotRun:
    // only the moment it is held at is drawn, once the clock stands still)
    const running = shotMode && clock !== this.clock;
    this.clock = clock;
    DAMAGE_GROUND.uDmgGround.value.y = clock % 3600;
    this._alloc();
    if (this.scars.deformSerial !== this._defSeen) this._deformed();
    const dirt = this.scars.takeDirty();
    if (!this.scars.marks.length && !fine.nFull && !this.wins[1].nFull && !fine.off && !this.stage) { this._uniforms(cam); this.busy = false; return; }
    // (the plane chosen again: at once with nothing drawn, else made beside the old one over frames)
    if (!this.planeSet) this._replane(cam);
    else if (!this.stage && this._farFromPlane(cam)) { if (this.wins[1].nFull > 0) this._stageBegin(cam); else this._replane(cam); }
    // (the wide window first: the fine one's tiles that come in are filled from it)
    this._follow(this.wins[1], cam); this._follow(fine, cam);
    for (const d of dirt) { if (d.all) { this._allDirty(); if (this.stage) { this.spare.fill.fill(1); this.spare.nFill = NT; } } else this._dirtyBox(d.at, d.r); }
    const t0 = performance.now();
    let drawn = 0;
    const st = this.stats;
    st.filled = 0; st.staged = 0; st.msSetup = 0; st.msOrder = 0; st.msFill = 0; st.msPrep = 0; st.msRows = 0; st.rowsMax = 0; st.msStage = 0; st.msWhole = 0;
    if (!running) {
      // (and the frame's own time to spare on top, app.js spareMs: after a cut a few thousand tiles are
      // dirty, and at the budget alone the trees cut stood for seconds; none under the governor's step,
      // and none on a frame that marked something: the spare is of the frames before, and the cast's own
      // work is in this one)
      const budget = shotMode ? Infinity : this.budget + (this.budget === THIN_MS || dirt.length ? 0 : Math.min(SPARE_MAX, this.spareMs || 0));
      this.stats.budget = budget;
      if (fine.nFill) { this._fillPending(budget, t0); st.msFill = performance.now() - t0; }
      if (fine.nDirty + this.wins[1].nDirty > 0) { const tp = performance.now(); this._prepare(clock); st.msPrep = performance.now() - tp; drawn = this._draw(cam, budget, t0); }
      if (this.stage) {
        // (its own slice of the frame, however much the drawing took: it must end)
        const t1 = performance.now();
        this._stageFollow(cam);
        this.stats.staged = this._stageSome(shotMode ? Infinity : Math.max(STAGE_MS, budget - (t1 - t0)), t1);
        if (!this.spare.nFill && (!fine.nFull || this._farFromPlane(cam, REPLANE_HARD))) { this._commit(cam); this._follow(this.wins[1], cam); this._follow(fine, cam); }
        st.msStage = performance.now() - t1;
      }
    }
    const wide = this.wins[1], tu = performance.now();
    this.stats.msDraw = tu - t0;
    this.stats.uploads = this._upload(shotMode);
    this.stats.msUp = performance.now() - tu;
    // (the fine window back in use once it is all filled and the GPU has it)
    if (fine.off && !fine.nFill && !fine.up.includes(1)) fine.off = false;
    this.stats.drawn = drawn; this.stats.ms = performance.now() - t0;
    this.stats.dirty = fine.nDirty + wide.nDirty; this.stats.full = fine.nFull + wide.nFull;
    this._uniforms(cam);
    this.busy = this.stats.dirty > 0 || running || fine.off || !!this.stage;
  }

  // ---- the plane and the windows ----------------------------------------------------------

  // The GPU's copy, made once (between frames, before anything reads it).
  _alloc() { if (this.renderer && !this.glTex) this._makeTexture(); }

  _makeTexture() {
    const r = this.renderer, gl = r.getContext(), st = r.state;
    this.gl = gl;
    const tex = gl.createTexture();
    st.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, DAMAGE.SIZE, DAMAGE.SIZE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    st.unbindTexture();
    this.glTex = tex;
    // (a texture's storage starts as zeros, which reads "cut at the ground" everywhere: blanked at
    // once on the GPU, the A layers and the B layers each by one clear through a framebuffer of
    // its own, as the CPU's copy is; nothing goes up whole)
    const prev = r.getRenderTarget(), face = r.getActiveCubeFace?.() ?? 0, level = r.getActiveMipmapLevel?.() ?? 0, fb = gl.createFramebuffer(), box = new THREE.Vector4();
    st.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    st.buffers.color.setMask(true);
    st.setScissorTest(true);
    st.scissor(box.set(0, 0, WIN, DAMAGE.SIZE)); gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 1]);
    st.scissor(box.set(WIN, 0, WIN, DAMAGE.SIZE)); gl.clearBufferfv(gl.COLOR, 0, [128 / 255, 128 / 255, 0, 0]);
    st.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(fb);
    r.setRenderTarget(prev, face, level);       // (three's own framebuffer, viewport and scissor as they were)
    this.tex = new THREE.ExternalTexture(tex);
    DAMAGE_UNIFORMS.tDamage.value = this.tex;
  }

  _farFromPlane(cam, d = REPLANE) {
    const l = Math.hypot(cam.x, cam.y, cam.z) || 1, U = this.U;
    return Math.hypot(cam.x / l - U[0], cam.y / l - U[1], cam.z / l - U[2]) * this.R > d;
  }

  // The plane through P0 under the traveller (on the datum sphere): its east and north
  // (core/ephemeris.js localFrame).
  _planeAt(cam) {
    const l = Math.hypot(cam.x, cam.y, cam.z) || 1, U = [cam.x / l, cam.y / l, cam.z / l];
    let ex = -U[1], ey = U[0];
    const el = Math.hypot(ex, ey);
    if (el < 1e-12) { ex = 1; ey = 0; } else { ex /= el; ey /= el; }
    return { U, E: [ex, ey, 0], N: [-U[2] * ey, U[2] * ex, U[0] * ey - U[1] * ex] };
  }

  // The plane chosen at once, nothing carried over (no plane yet, or nothing drawn in the windows).
  _replane(cam) {
    const fine = this.wins[0], P = this._planeAt(cam);
    this.U = P.U; this.E = P.E; this.N = P.N;
    this.planeSet = true; this.stage = null;
    for (const w of this.wins) { w.cx = 0; w.cy = 0; this._blankAll(w); }
    // (all blank now: nothing is left to fill the fine window with)
    fine.fill.fill(0); fine.nFill = 0;
    for (const w of this.wins) { w.gmap.clear(); w.gn = 0; }
    this._allDirty();
    this.version++;
  }

  // Every tile that holds anything blanked (and sent).
  _blankAll(w) {
    for (let s = 0; s < NT; s++) if (w.full[s]) { blankTile(w, s); w.full[s] = 0; w.up[s] = 1; }
    w.nFull = 0;
  }

  // The plane to be chosen again with something drawn: the new plane's wide window is made beside
  // the old one (the spare window, following the traveller on the new plane), a few tiles a frame
  // from the old picture, while the readers go on reading the old plane; then it takes the old one's
  // place in one frame (_commit), at a moment the fine window holds nothing (or REPLANE_HARD from
  // the old plane's point). Nothing goes from the picture while all is drawn again on the new plane.
  _stageBegin(cam) {
    const P = this._planeAt(cam), sp = this.spare, w = this.wins[1];
    // (how far the ground's height can carry a place sideways from one plane to the other: the
    // highest and lowest the old window's grid has asked of the ground)
    let h = 0; for (let i = 0; i < w.gn; i++) h = Math.max(h, Math.abs(w.gh[i]));
    this.stage = { E: P.E, N: P.N, U: P.U, h: w.gn ? h + 50 : this.hMax };
    sp.cx = 0; sp.cy = 0; sp.rx = 0; sp.ry = 0;
    sp.fill.fill(1); sp.nFill = NT;            // (the spare's `fill`: still to be made)
  }

  // The spare window follows the traveller on the new plane, as the others do on theirs; the tiles
  // that come in are to be made.
  _stageFollow(cam) {
    const st = this.stage, sp = this.spare;
    const x = cam.x * st.E[0] + cam.y * st.E[1] + cam.z * st.E[2], y = cam.x * st.N[0] + cam.y * st.N[1] + cam.z * st.N[2], tsz = sp.tsz;
    if (Math.abs(x - sp.cx) <= MOVE * tsz && Math.abs(y - sp.cy) <= MOVE * tsz) return;
    const nx = Math.round(x / tsz) * tsz, ny = Math.round(y / tsz) * tsz, dtx = Math.round((nx - sp.cx) / tsz), dty = Math.round((ny - sp.cy) / tsz);
    sp.cx = nx; sp.cy = ny; sp.rx = (sp.rx + dtx) & TM; sp.ry = (sp.ry + dty) & TM;
    const all = Math.abs(dtx) >= TW || Math.abs(dty) >= TW;
    for (let ty = 0; ty < TW; ty++) for (let tx = 0; tx < TW; tx++) {
      if (!all && tx + dtx >= 0 && tx + dtx < TW && ty + dty >= 0 && ty + dty < TW) continue;
      const t = sp.at(tx, ty);
      if (!sp.fill[t]) { sp.fill[t] = 1; sp.nFill++; }
    }
  }

  // Tiles of the spare window made within the budget.
  _stageSome(budget, t0) {
    const sp = this.spare;
    let n = 0;
    for (let s = 0; s < NT && sp.nFill > 0; s++) {
      if (!sp.fill[s]) continue;
      this._stageTile(s); sp.fill[s] = 0; sp.nFill--; n++;
      if (performance.now() - t0 > budget) break;
    }
    return n;
  }

  // Tile s (storage) of the spare window (the new plane's wide window) from the old
  // plane's wide window as it is now: each texel's place on the ground (along the new plane's
  // vertical, at the height the old window's grid knew there) read from the old picture between its
  // texel middles. Worked out on the tile's grid (GRIDC texels a cell) and blended between, as the
  // tiles' ground is.
  _stageTile(s) {
    const st = this.stage, sp = this.spare, old = this.wins[1], R = this.R, E = st.E, N = st.N, U = st.U, E0 = this.E, N0 = this.N;
    const SA = old.A, SB = old.B, A = sp.A, B = sp.B, step = sp.step, tsz = sp.tsz, half = sp.span / 2, cell = old.cell;
    const gmap = old.gmap, gh = old.gh, rs = this._rs, inv = 1 / GRIDC, oox = old.rx * TILE, ooy = old.ry * TILE;
    const ox0 = old.cx - half, oy0 = old.cy - half;
    const sx = s % TW, sy = (s / TW) | 0, x0 = sp.cx - half + sp.tx(s) * tsz, y0 = sp.cy - half + sp.ty(s) * tsz;
    // (anything of the old picture near enough? the tile's middle on the old plane, on the datum,
    // widened by how far the ground's height can carry it: the angle between the planes)
    let hit = false;
    {
      const sinT = Math.hypot(U[0] * E0[0] + U[1] * E0[1] + U[2] * E0[2], U[0] * N0[0] + U[1] * N0[1] + U[2] * N0[2]);
      const reach = 0.75 * tsz + st.h * sinT + 2 * step;
      const x = x0 + tsz / 2, y = y0 + tsz / 2, zz = Math.sqrt(Math.max(0, R * R - x * x - y * y));
      const px = x * E[0] + y * N[0] + zz * U[0], py = x * E[1] + y * N[1] + zz * U[1], pz = x * E[2] + y * N[2] + zz * U[2];
      const xo = px * E0[0] + py * E0[1] + pz * E0[2], yo = px * N0[0] + py * N0[1] + pz * N0[2];
      const a0 = Math.max(0, Math.floor((xo - reach - ox0) / tsz)), a1 = Math.min(TM, Math.floor((xo + reach - ox0) / tsz));
      const b0 = Math.max(0, Math.floor((yo - reach - oy0) / tsz)), b1 = Math.min(TM, Math.floor((yo + reach - oy0) / tsz));
      for (let b = b0; b <= b1 && !hit; b++) for (let a = a0; a <= a1 && !hit; a++) hit = old.full[old.at(a, b)] === 1;
    }
    let any = false;
    if (hit) {
      // the tile's grid on the old plane (the ground's height from the old window's grid; asked of
      // the ground where that does not know it)
      for (let j = 0; j < GN; j++) for (let i = 0; i < GN; i++) {
        const x = x0 + i * cell, y = y0 + j * cell;
        let h = 0, xo = 0, yo = 0;
        for (let it = 0; it < 3; it++) {
          const zz = Math.sqrt(Math.max(0, (R + h) * (R + h) - x * x - y * y));
          const px = x * E[0] + y * N[0] + zz * U[0], py = x * E[1] + y * N[1] + zz * U[1], pz = x * E[2] + y * N[2] + zz * U[2];
          xo = px * E0[0] + py * E0[1] + pz * E0[2]; yo = px * N0[0] + py * N0[1] + pz * N0[2];
          if (it === 2) break;
          const gx = xo / cell, gy = yo / cell, gi = Math.floor(gx), gj = Math.floor(gy), fx = gx - gi, fy = gy - gj, key = (gi + 32768) * 65536 + (gj + 32768);
          const a = gmap.get(key), b = gmap.get(key + 65536), c = gmap.get(key + 1), d = gmap.get(key + 65537);
          if (a !== undefined && b !== undefined && c !== undefined && d !== undefined) h = (gh[a] * (1 - fx) + gh[b] * fx) * (1 - fy) + (gh[c] * (1 - fx) + gh[d] * fx) * fy;
          else { const pl = Math.hypot(px, py, pz) || 1; h = this.hs ? this.hs.height(px / pl, py / pl, pz / pl, cell * 0.5) : 0; }
        }
        rs[2 * (j * GN + i)] = xo; rs[2 * (j * GN + i) + 1] = yo;
      }
      for (let j = 0; j < TILE; j++) {
        const fyc = (j + 0.5) * inv, gj = Math.min(GN - 2, Math.floor(fyc)), fy = fyc - gj;
        let o = ((sy * TILE + j) * WIN + sx * TILE) * 4;
        for (let i = 0; i < TILE; i++, o += 4) {
          const fxc = (i + 0.5) * inv, gi = Math.min(GN - 2, Math.floor(fxc)), fx = fxc - gi;
          const k00 = 2 * (gj * GN + gi), k10 = k00 + 2, k01 = k00 + 2 * GN, k11 = k01 + 2;
          const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
          const xo = rs[k00] * w00 + rs[k10] * w10 + rs[k01] * w01 + rs[k11] * w11, yo = rs[k00 + 1] * w00 + rs[k10 + 1] * w10 + rs[k01 + 1] * w01 + rs[k11 + 1] * w11;
          // (the old window's texel coordinates, from its corner: between its texel middles, nothing past its rim)
          const X = (xo - ox0) / step - 0.5, Y = (yo - oy0) / step - 0.5;
          if (X >= 0 && Y >= 0 && X < WM && Y < WM) {
            const i0 = Math.floor(X), j0 = Math.floor(Y), ax = X - i0, ay = Y - j0;
            const c0 = (i0 + oox) & WM, c1 = (i0 + 1 + oox) & WM, r0 = ((j0 + ooy) & WM) * WIN, r1 = ((j0 + 1 + ooy) & WM) * WIN;
            const o00 = (r0 + c0) * 4, o10 = (r0 + c1) * 4, o01 = (r1 + c0) * 4, o11 = (r1 + c1) * 4;
            const v00 = (1 - ax) * (1 - ay), v10 = ax * (1 - ay), v01 = (1 - ax) * ay, v11 = ax * ay;
            for (let c = 0; c < 4; c++) {
              A[o + c] = Math.round(SA[o00 + c] * v00 + SA[o10 + c] * v10 + SA[o01 + c] * v01 + SA[o11 + c] * v11);
              B[o + c] = Math.round(SB[o00 + c] * v00 + SB[o10 + c] * v10 + SB[o01 + c] * v01 + SB[o11 + c] * v11);
            }
          } else { A[o] = 0; A[o + 1] = 0; A[o + 2] = 0; A[o + 3] = 255; B[o] = 128; B[o + 1] = 128; B[o + 2] = 0; B[o + 3] = 0; }
          if (!any && (A[o] | A[o + 1] | A[o + 2] | B[o + 2] | B[o + 3] || A[o + 3] !== 255)) any = true;
        }
      }
      // (texels laid but nothing in them: the tile is blank)
      if (!any) blankTile(sp, s);
    } else if (sp.full[s]) blankTile(sp, s);
    sp.full[s] = any ? 1 : 0;
  }

  // The new plane in force: the spare window takes the wide one's place (the GPU's copy of it sent
  // where either holds anything: one frame's upload, of what is drawn). The fine window, holding
  // nothing, is blank on the new plane as on the old and stays in use; holding something (put in
  // force at REPLANE_HARD), it is out of use until filled from the new wide one. Everything is drawn
  // again.
  _commit(cam) {
    const st = this.stage, fine = this.wins[0], old = this.wins[1], nw = this.spare;
    this.E = st.E; this.N = st.N; this.U = st.U; this.stage = null;
    let full = 0;
    for (let s = 0; s < NT; s++) { nw.up[s] = nw.full[s] | old.full[s] | old.up[s]; full += nw.full[s]; }
    nw.nFull = full; nw.fill.fill(0); nw.nFill = 0;
    this.wins[1] = nw; this.spare = old;
    old.up.fill(0);
    // (the fine window where the traveller is, on the new plane: nothing of it comes in)
    const E = this.E, N = this.N, ft = fine.tsz;
    fine.cx = Math.round((cam.x * E[0] + cam.y * E[1] + cam.z * E[2]) / ft) * ft; fine.cy = Math.round((cam.x * N[0] + cam.y * N[1] + cam.z * N[2]) / ft) * ft;
    if (fine.nFull > 0) { fine.off = true; fine.fill.fill(1); fine.nFill = NT; }
    for (const w of [fine, old, nw]) { w.gmap.clear(); w.gn = 0; }
    this._allDirty();
    this.version++;
  }

  // The window follows the traveller in whole tiles; what it holds stays where it is.
  _follow(w, cam) {
    const E = this.E, N = this.N;
    const x = cam.x * E[0] + cam.y * E[1] + cam.z * E[2], y = cam.x * N[0] + cam.y * N[1] + cam.z * N[2];
    const lim = MOVE * w.tsz;
    if (Math.abs(x - w.cx) <= lim && Math.abs(y - w.cy) <= lim) return;
    const tsz = w.tsz, nx = Math.round(x / tsz) * tsz, ny = Math.round(y / tsz) * tsz;
    const dtx = Math.round((nx - w.cx) / tsz), dty = Math.round((ny - w.cy) / tsz);
    w.cx = nx; w.cy = ny;
    this._shift(w, dtx, dty);
    this.version++;
  }

  // The window moved by (dtx, dty) tiles: its window tile (tx, ty) is the place its tile
  // (tx + dtx, ty + dty) was. The storage's wrap moves with it, so every place kept keeps its texel;
  // the storage tiles of the places that went now stand for the places that come in.
  _shift(w, dtx, dty) {
    this._marked++;
    w.rx = (w.rx + dtx) & TM; w.ry = (w.ry + dty) & TM;
    const fine = w === this.wins[0];
    const all = Math.abs(dtx) >= TW || Math.abs(dty) >= TW;
    const nIn = all ? NT : NT - (TW - Math.abs(dtx)) * (TW - Math.abs(dty));
    // (many at once, in the fine window: out of use, and filled over the frames that come)
    if (fine && nIn > MANY_IN) w.off = true;
    for (let ty = 0; ty < TW; ty++) for (let tx = 0; tx < TW; tx++) {
      const ox = tx + dtx, oy = ty + dty;
      if (!all && ox >= 0 && ox < TW && oy >= 0 && oy < TW) continue;
      const s = w.at(tx, ty);
      if (!w.dirty[s]) { w.dirty[s] = 1; w.nDirty++; }
      if (!fine) { if (w.full[s]) { blankTile(w, s); w.full[s] = 0; w.nFull--; w.up[s] = 1; } }
      else if (w.off) { if (!w.fill[s]) { w.fill[s] = 1; w.nFill++; } }
      else { this._fillFromWide(s); if (w.fill[s]) { w.fill[s] = 0; w.nFill--; } }
    }
  }

  // A tile of the fine window (storage s) written from what the wide window holds there, between
  // its texel middles: what the readers read there the frame before (left dirty, to be drawn again).
  _fillFromWide(s) {
    const f = this.wins[0], w = this.wins[1], fs = f.step, ws = w.step, k = fs / ws;
    const sx = s % TW, sy = (s / TW) | 0, x0 = f.cx - f.span / 2 + f.tx(s) * f.tsz, y0 = f.cy - f.span / 2 + f.ty(s) * f.tsz;
    // (the wide window's texel coordinates, from its corner, of the tile's first texel middle)
    const X0 = (x0 + 0.5 * fs - (w.cx - w.span / 2)) / ws - 0.5, Y0 = (y0 + 0.5 * fs - (w.cy - w.span / 2)) / ws - 0.5;
    const X1 = X0 + (TILE - 1) * k + 1, Y1 = Y0 + (TILE - 1) * k + 1;
    let hit = false;
    if (X0 >= 0 && Y0 >= 0 && X1 <= WM && Y1 <= WM) {
      const a0 = Math.floor(X0 / TILE), a1 = Math.floor(X1 / TILE), b0 = Math.floor(Y0 / TILE), b1 = Math.floor(Y1 / TILE);
      for (let b = b0; b <= b1 && !hit; b++) for (let a = a0; a <= a1 && !hit; a++) hit = w.full[w.at(a, b)] === 1;
    }
    this.stats.filled++;
    if (!hit) { if (f.full[s]) { blankTile(f, s); f.full[s] = 0; f.nFull--; f.up[s] = 1; } return; }
    const A = f.A, B = f.B, WA = w.A, WB = w.B, wox = w.rx * TILE, woy = w.ry * TILE;
    let any = false, changed = false;
    for (let j = 0; j < TILE; j++) {
      const Y = Y0 + j * k, j0 = Math.floor(Y), ay = Y - j0, r0 = ((j0 + woy) & WM) * WIN, r1 = ((j0 + 1 + woy) & WM) * WIN;
      let o = ((sy * TILE + j) * WIN + sx * TILE) * 4;
      for (let i = 0; i < TILE; i++, o += 4) {
        const X = X0 + i * k, i0 = Math.floor(X), ax = X - i0, c0 = (i0 + wox) & WM, c1 = (i0 + 1 + wox) & WM;
        const o00 = (r0 + c0) * 4, o10 = (r0 + c1) * 4, o01 = (r1 + c0) * 4, o11 = (r1 + c1) * 4;
        const v00 = (1 - ax) * (1 - ay), v10 = ax * (1 - ay), v01 = (1 - ax) * ay, v11 = ax * ay;
        for (let c = 0; c < 4; c++) {
          const a = Math.round(WA[o00 + c] * v00 + WA[o10 + c] * v10 + WA[o01 + c] * v01 + WA[o11 + c] * v11);
          const b = Math.round(WB[o00 + c] * v00 + WB[o10 + c] * v10 + WB[o01 + c] * v01 + WB[o11 + c] * v11);
          if (A[o + c] !== a) { A[o + c] = a; changed = true; }
          if (B[o + c] !== b) { B[o + c] = b; changed = true; }
        }
        if (!any && (A[o] | A[o + 1] | A[o + 2] | B[o + 2] | B[o + 3] || A[o + 3] !== 255)) any = true;
      }
    }
    if (any !== (f.full[s] === 1)) { f.nFull += any ? 1 : -1; f.full[s] = any ? 1 : 0; }
    if (changed) f.up[s] = 1;
  }

  // The fine window's tiles still to be filled from the wide one (while it is out of use), within the budget.
  _fillPending(budget, t0) {
    const f = this.wins[0];
    for (let s = 0; s < NT && f.nFill > 0; s++) {
      if (!f.fill[s]) continue;
      this._fillFromWide(s); f.fill[s] = 0; f.nFill--;
      if (performance.now() - t0 > budget) break;
    }
  }

  _allDirty() { for (const w of this.wins) { w.dirty.fill(1); w.nDirty = NT; } this._marked++; }

  // The tiles a sphere round a mark can touch, in both windows. (Widened by how far the ground's
  // rise and fall can carry a place sideways on the plane away from P0: RELIEF times the sine of
  // the angle from P0. The tiles drawn then ask the true ground, see _drawTile.)
  _dirtyBox(at, r) {
    const E = this.E, N = this.N;
    const x = at[0] * E[0] + at[1] * E[1] + at[2] * E[2], y = at[0] * N[0] + at[1] * N[1] + at[2] * N[2];
    const l = Math.hypot(at[0], at[1], at[2]) || 1, sinT = Math.min(1, Math.hypot(x, y) / l);
    for (const w of this.wins) {
      const m = r + 2 * w.step + 0.05 * r + RELIEF * sinT, half = w.span / 2, tsz = w.tsz;
      const tx0 = Math.max(0, Math.floor((x - m - (w.cx - half)) / tsz)), tx1 = Math.min(TW - 1, Math.floor((x + m - (w.cx - half)) / tsz));
      const ty0 = Math.max(0, Math.floor((y - m - (w.cy - half)) / tsz)), ty1 = Math.min(TW - 1, Math.floor((y + m - (w.cy - half)) / tsz));
      for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
        const t = w.at(tx, ty);
        if (!w.dirty[t]) { w.dirty[t] = 1; w.nDirty++; this._marked++; }
      }
    }
    // (and while a new plane's wide window is being made: its tiles there made again, from the old
    // window as it will be drawn)
    const st = this.stage;
    if (st) {
      const sp = this.spare, sx = at[0] * st.E[0] + at[1] * st.E[1] + at[2] * st.E[2], sy = at[0] * st.N[0] + at[1] * st.N[1] + at[2] * st.N[2];
      const m = r + 2 * sp.step + 0.05 * r + RELIEF, half = sp.span / 2, tsz = sp.tsz;
      const tx0 = Math.max(0, Math.floor((sx - m - (sp.cx - half)) / tsz)), tx1 = Math.min(TM, Math.floor((sx + m - (sp.cx - half)) / tsz));
      const ty0 = Math.max(0, Math.floor((sy - m - (sp.cy - half)) / tsz)), ty1 = Math.min(TM, Math.floor((sy + m - (sp.cy - half)) / tsz));
      for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) { const t = sp.at(tx, ty); if (!sp.fill[t]) { sp.fill[t] = 1; sp.nFill++; } }
    }
  }

  // The ground changed shape (the deformations of scars.js, as the terrain was told): its heights
  // are asked again, and the marks over it drawn again (a cut plane's height over the ground).
  _deformed() {
    this._defSeen = this.scars.deformSerial;
    // (the ground's heights kept under the new deformations are asked again, and only those: cleared
    // whole at every cut, every tile drawn after it asked the ground again, a height at some 0.05 to
    // 0.4 ms on Haven, 25 a tile, outside the drawing's budget. A deformation gone (the pool's oldest
    // springing back, the land mended) clears them all.)
    const list = this.scars.deforms, fresh = this._fresh || (this._fresh = []);
    fresh.length = 0;
    let added = 0;
    for (const d of list) {
      if ((d.id || 0) <= this._defId) continue;
      this._defId = Math.max(this._defId, d.id || 0); added++;
      if (!this.planeSet || !this.wins[0].A) continue;
      let at, r;
      if (d.a && d.b) { at = [(d.a[0] + d.b[0]) / 2, (d.a[1] + d.b[1]) / 2, (d.a[2] + d.b[2]) / 2]; r = Math.hypot(d.a[0] - at[0], d.a[1] - at[1], d.a[2] - at[2]) + (d.width || d.span || 0) + 50; }
      else if (d.at) { at = d.at; r = (d.radius || 0) * 1.3 + 50; }
      else continue;
      this._dirtyBox(at, r);
      fresh.push(at[0] * this.E[0] + at[1] * this.E[1] + at[2] * this.E[2], at[0] * this.N[0] + at[1] * this.N[1] + at[2] * this.N[2], r + 100);
    }
    const gone = list.length < (this._defCount ?? 0) + added || list.length === 0;
    this._defCount = list.length;
    for (const w of this.wins) {
      if (gone || !this.planeSet) { w.gmap.clear(); w.gn = 0; continue; }
      if (!fresh.length) continue;
      for (const [key, i] of w.gmap) {
        const x = (Math.floor(key / 65536) - 32768) * w.cell, y = (key % 65536 - 32768) * w.cell;
        for (let k = 0; k < fresh.length; k += 3) { const dx = x - fresh[k], dy = y - fresh[k + 1], rr = fresh[k + 2] + 2 * w.cell; if (dx * dx + dy * dy < rr * rr) { w.gmap.delete(key); break; } }
        void i;
      }
    }
  }

  // ---- the ground under a texel --------------------------------------------------------------

  // Index of the grid node (gx, gy) of a window (heights asked once, kept).
  _node(w, gx, gy) {
    const key = (gx + 32768) * 65536 + (gy + 32768);
    let i = w.gmap.get(key);
    if (i !== undefined) return i;
    if (w.gn >= GRID_CAP) { w.gmap.clear(); w.gn = 0; }
    i = w.gn++; w.gmap.set(key, i); this._asked++;
    const x = gx * w.cell, y = gy * w.cell, R = this.R;
    let h = 0, wet = 0;
    if (this.hs) {
      const z0 = Math.sqrt(Math.max(0, R * R - x * x - y * y)) - R, zz = R + z0, l = Math.hypot(x, y, zz);
      const E = this.E, N = this.N, U = this.U;
      const px = (x * E[0] + y * N[0] + zz * U[0]) / l, py = (x * E[1] + y * N[1] + zz * U[1]) / l, pz = (x * E[2] + y * N[2] + zz * U[2]) / l;
      h = this.hs.height(px, py, pz, w.cell * 0.5);
      wet = this.hs.waterDepth > 0 ? 1 : 0;
    }
    w.gh[i] = h; w.gw[i] = wet;
    w.gz[i] = Math.sqrt(Math.max(0, (R + h) * (R + h) - x * x - y * y)) - R;
    return i;
  }

  // ---- the marks, made ready -------------------------------------------------------------------

  _prepare(clock) {
    let n = 0;
    for (const m of this.scars.marks) {
      const q = this.prep[n] || (this.prep[n] = prepRecord());
      if (this._prep1(q, m, clock)) n++;
    }
    this.nPrep = n;
  }

  // plane axes of a planet vector (times k)
  _pa(v, out, k = 1) {
    const E = this.E, N = this.N, U = this.U;
    out[0] = (v[0] * E[0] + v[1] * E[1] + v[2] * E[2]) * k; out[1] = (v[0] * N[0] + v[1] * N[1] + v[2] * N[2]) * k; out[2] = (v[0] * U[0] + v[1] * U[1] + v[2] * U[2]) * k;
    return out;
  }

  _prep1(q, m, clock) {
    const age = clock - m.t0;
    if (age < 0) return false;
    const kind = SHAPES[m.shape];
    if (kind === undefined) return false;
    const kHeal = m.heal > 0 ? 1 - age / m.heal : 1;
    if (kHeal <= 0) return false;
    q.kind = kind; q.age = age; q.kHeal = kHeal; q.grow = m.grow > 0 ? m.grow : 0; q.sq = kind === CAPSULE && !!m.square;
    const g = q.grow > 0 ? Math.min(1, age / q.grow) : 1;
    q.edge = Math.max(0, m.edge ?? 2); q.cell = Math.max(2.5, 2 * q.edge);
    q.burn = clamp01(m.burn || 0); q.gone = clamp01(m.gone || 0); q.heat = clamp01(m.heat || 0); q.cool = Math.max(0.1, m.cool ?? 20);
    q.cut = Number.isFinite(m.cut) ? Math.max(0, m.cut) : Infinity;
    q.cp = false;
    const v = this._v;
    if (m.cutPlane && m.cutPlane.n) { this._pa(m.cutPlane.n, v); q.cpx = v[0]; q.cpy = v[1]; q.cpz = v[2]; q.cpd = m.cutPlane.d; q.cp = true; }
    const lean = m.lean, press = m.press;
    q.lean = lean ? (MODES[lean.mode] ?? L_OUT) : L_NONE; q.leanAmt = lean ? clamp01(lean.amount ?? 1) : 0;
    if (q.lean === L_ALONG) { this._pa(lean.dir || [0, 0, 0], v); const l = Math.hypot(v[0], v[1]) || 1; q.leanE = v[0] / l; q.leanN = v[1] / l; }
    q.press = press ? (MODES[press.mode] ?? L_OUT) : L_NONE;
    q.pressAmt = press ? clamp01(press.amount ?? 1) * (press.heal > 0 ? Math.max(0, 1 - age / press.heal) : 1) : 0;
    if (q.press === L_ALONG) { this._pa(press.dir || [0, 0, 0], v); const l = Math.hypot(v[0], v[1]) || 1; q.pressE = v[0] / l; q.pressN = v[1] / l; }
    if (!(q.burn || q.gone || q.heat || q.cut < Infinity || q.cp || q.leanAmt || q.pressAmt)) return false;
    let at = m.at;
    if (kind === FIRE) {
      const f = fireAt(m, clock, _fire);
      at = f.at; q.fa = Math.max(1e-3, f.a); q.fb = Math.max(1e-3, f.b);
      q.fr0 = m.r0 ?? 3; q.fspeed = Math.max(1e-3, m.speed ?? 0.6); q.fr = Math.min(m.max ?? 80, q.fr0 + q.fspeed * age);
      this._pa(f.along, v); q.dx = v[0]; q.dy = v[1]; q.dz = v[2];
    } else if (kind === CAPSULE) at = m.a;
    if (!at) return false;
    const l = Math.hypot(at[0], at[1], at[2]);
    if (!(l > 0)) return false;
    q.Rm = l;
    this._pa(at, v, 1 / l); q.ux = v[0]; q.uy = v[1]; q.uz = v[2];
    let boxR = 0;
    switch (kind) {
      case DISC: q.rFull = Math.max(1e-3, m.r || 0); q.r = q.rFull * g; boxR = q.r; break;
      case RING: q.rFull = Math.max(1e-3, m.r1 || 0); q.r0 = (m.r0 || 0) * g; q.r1 = q.rFull * g; boxR = q.r1; break;
      case CONE: {
        q.rFull = Math.max(1e-3, m.reach || 0); q.r = q.rFull * g; q.half = m.half ?? 0.4; boxR = q.r;
        this._pa(m.dir || [0, 0, 0], v);
        const du = v[0] * q.ux + v[1] * q.uy + v[2] * q.uz;
        const dx = v[0] - q.ux * du, dy = v[1] - q.uy * du, dz = v[2] - q.uz * du, dl = Math.hypot(dx, dy, dz) || 1;
        q.dx = dx / dl; q.dy = dy / dl; q.dz = dz / dl;
        break;
      }
      case LATTICE: {
        q.rFull = Math.max(1e-3, m.r || 0); q.r = q.rFull * g; q.spacing = Math.max(1, m.spacing || 20); q.width = Math.max(0, m.width || 2); boxR = q.r;
        // (its gashes run along `angle` from the local east toward the local north at its middle,
        // and across it: core/ephemeris.js localFrame, as the deform op's lattice has it)
        const ux = at[0] / l, uy = at[1] / l, uz = at[2] / l;
        let ex = -uy, ey = ux; const el = Math.hypot(ex, ey); if (el < 1e-12) { ex = 1; ey = 0; } else { ex /= el; ey /= el; }
        const nx = -uz * ey, ny = uz * ex, nz = ux * ey - uy * ex;
        const c = Math.cos(m.angle || 0), s = Math.sin(m.angle || 0);
        this._pa([c * ex + s * nx, c * ey + s * ny, s * nz], v); q.ex = v[0]; q.ey = v[1]; q.ez = v[2];
        this._pa([-s * ex + c * nx, -s * ey + c * ny, c * nz], v); q.qx = v[0]; q.qy = v[1]; q.qz = v[2];
        break;
      }
      case CAPSULE: {
        q.r = Math.max(0, m.r || 0);
        const b = m.b || m.a, lb = Math.hypot(b[0], b[1], b[2]) || 1;
        this._pa(b, v, 1 / lb); q.bx = v[0]; q.by = v[1]; q.bz = v[2];
        let nx = q.uy * q.bz - q.uz * q.by, ny = q.uz * q.bx - q.ux * q.bz, nz = q.ux * q.by - q.uy * q.bx;
        const s = Math.hypot(nx, ny, nz), c = q.ux * q.bx + q.uy * q.by + q.uz * q.bz;
        if (s < 1e-12) { q.lenFull = 0; nx = 0; ny = 0; nz = 0; } else { q.lenFull = Math.atan2(s, c); nx /= s; ny /= s; nz /= s; }
        q.nx = nx; q.ny = ny; q.nz = nz;
        // (the way along the great circle at a, toward b)
        q.tx = ny * q.uz - nz * q.uy; q.ty = nz * q.ux - nx * q.uz; q.tz = nx * q.uy - ny * q.ux;
        q.len = q.lenFull * g;
        boxR = q.len * l + q.r;
        break;
      }
      case FIRE: boxR = q.fa; break;
    }
    q.boxR = boxR + q.edge * 1.6 + 1;
    // (and on the plane: its middle and a reach widened as _dirtyBox widens it, for a first test
    // of a tile that asks nothing of the ground)
    q.px = at[0] * this.E[0] + at[1] * this.E[1] + at[2] * this.E[2]; q.py = at[0] * this.N[0] + at[1] * this.N[1] + at[2] * this.N[2];
    q.pm = q.boxR * 1.05 + RELIEF * Math.min(1, Math.hypot(q.px, q.py) / l) + 2 * DAMAGE.WIDE;
    return true;
  }

  // ---- one place --------------------------------------------------------------------------------

  // What the marks make of one place on the ground: (ux, uy, uz) its direction in plane axes, rG
  // its distance from the world's middle, wet 0..1 (water there), rock 0..1 (too steep to burn),
  // step the texel's size (the edge's soft width). Reads the marks of this.cand[0 .. nc).
  _place(ux, uy, uz, rG, wet, rock, step, nc, acc) {
    acc[A_BURN] = 0; acc[A_GONE] = 0; acc[A_HEAT] = 0; acc[A_CUT] = Infinity; acc[A_LEAN] = 0; acc[A_PRESS] = 0; acc[A_DE] = 0; acc[A_DN] = 0;
    let planet = false, Px = 0, Py = 0, Pz = 0;
    for (let k = 0; k < nc; k++) {
      const q = this.cand[k];
      let dx = ux - q.ux, dy = uy - q.uy, dz = uz - q.uz;
      let s, tr = 0, oE = dx, oN = dy, cap = Infinity;
      const Rm = q.Rm;
      switch (q.kind) {
        case DISC: {
          const d = Rm * Math.sqrt(dx * dx + dy * dy + dz * dz);
          s = q.r - d; if (q.grow > 0) tr = q.grow * d / q.rFull;
          break;
        }
        case RING: {
          const d = Rm * Math.sqrt(dx * dx + dy * dy + dz * dz);
          s = Math.min(d - q.r0, q.r1 - d); if (q.grow > 0) tr = q.grow * d / q.rFull;
          break;
        }
        case CONE: {
          const c = Math.sqrt(dx * dx + dy * dy + dz * dz), d = Rm * c;
          const cosF = c > 1e-12 ? (dx * q.dx + dy * q.dy + dz * q.dz) / c : 1;
          const phi = Math.acos(cosF < -1 ? -1 : cosF > 1 ? 1 : cosF);
          s = Math.min(q.r - d, (q.half - phi) * Math.max(d, 1)); if (q.grow > 0) tr = q.grow * d / q.rFull;
          break;
        }
        case LATTICE: {
          const d = Rm * Math.sqrt(dx * dx + dy * dy + dz * dz);
          const u = Rm * (dx * q.ex + dy * q.ey + dz * q.ez), v = Rm * (dx * q.qx + dy * q.qy + dz * q.qz), sp = q.spacing;
          const du = Math.abs(u - sp * Math.round(u / sp)), dv = Math.abs(v - sp * Math.round(v / sp));
          s = Math.min(q.r - d, q.width * 0.5 - Math.min(du, dv)); if (q.grow > 0) tr = q.grow * d / q.rFull;
          break;
        }
        case CAPSULE: {
          const pn = ux * q.nx + uy * q.ny + uz * q.nz;
          const along = Math.atan2(ux * q.tx + uy * q.ty + uz * q.tz, ux * q.ux + uy * q.uy + uz * q.uz);
          let dist;
          if (q.sq) {
            // (square ends, the sword's strips: across the line its edge; along it, its two ends, square
            // and not wiggled; one of no length marks nothing)
            if (q.lenFull <= 0) { s = -1e9; break; }
            dist = Rm * Math.abs(Math.asin(pn < -1 ? -1 : pn > 1 ? 1 : pn));
            const sg = pn < 0 ? -1 : 1; oE = sg * q.nx; oN = sg * q.ny;
            cap = Rm * (along < q.len - along ? along : q.len - along);
            s = q.r - dist; if (q.grow > 0) tr = q.grow * clamp01(along / q.lenFull);
            break;
          }
          if (q.lenFull > 0 && along >= 0 && along <= q.len) {
            dist = Rm * Math.abs(Math.asin(pn < -1 ? -1 : pn > 1 ? 1 : pn));
            const sg = pn < 0 ? -1 : 1; oE = sg * q.nx; oN = sg * q.ny;
          } else if (q.lenFull <= 0 || along < 0) dist = Rm * Math.sqrt(dx * dx + dy * dy + dz * dz);
          else {
            const ca = Math.cos(q.len), sa = Math.sin(q.len);
            dx = ux - (q.ux * ca + q.tx * sa); dy = uy - (q.uy * ca + q.ty * sa); dz = uz - (q.uz * ca + q.tz * sa);
            dist = Rm * Math.sqrt(dx * dx + dy * dy + dz * dz); oE = dx; oN = dy;
          }
          s = q.r - dist; if (q.grow > 0 && q.lenFull > 0) tr = q.grow * clamp01(along / q.lenFull);
          break;
        }
        case FIRE: {
          const ax = q.dx, ay = q.dy, az = q.dz;
          const sa = Rm * (dx * ax + dy * ay + dz * az);
          // (across the wind: the up there crossed with the wind's way)
          const cx = q.uy * az - q.uz * ay, cy = q.uz * ax - q.ux * az, cz = q.ux * ay - q.uy * ax;
          const sc = Rm * (dx * cx + dy * cy + dz * cz);
          const qq = Math.sqrt((sa / q.fa) * (sa / q.fa) + (sc / q.fb) * (sc / q.fb)), dist = Math.sqrt(sa * sa + sc * sc);
          s = qq > 1e-9 ? dist * (1 - qq) / qq : q.fb;
          // (the edge reached this place when the fire was qq of its size now)
          tr = Math.max(0, qq * q.fr - q.fr0) / q.fspeed;
          break;
        }
        default: s = -1e9;
      }
      if (s < -(q.edge * 1.6 + step) || cap < -step) continue;
      // the ragged edge: a wiggle fixed to the world, as wide as the mark's edge (none deep inside or far out)
      if (q.edge > 0 && s < q.edge * 1.6 + step) {
        if (!planet) {
          planet = true;
          const E = this.E, N = this.N, U = this.U;
          Px = (ux * E[0] + uy * N[0] + uz * U[0]) * rG; Py = (ux * E[1] + uy * N[1] + uz * U[1]) * rG; Pz = (ux * E[2] + uy * N[2] + uz * U[2]) * rG;
        }
        s += q.edge * 1.5 * edgeNoise(Px, Py, Pz, Math.max(q.cell, step));
      }
      if (cap < s) s = cap;
      let w = s / step + 0.5;
      if (w <= 0) continue;
      if (w > 1) w = 1;
      // (a fire does not burn on water nor up a rock face)
      if (q.kind === FIRE) { w *= (1 - wet) * (1 - rock); if (w <= 0) continue; }
      const wk = w * q.kHeal;
      if (q.burn * wk > acc[A_BURN]) acc[A_BURN] = q.burn * wk;
      if (q.gone * wk > acc[A_GONE]) acc[A_GONE] = q.gone * wk;
      if (q.heat > 0) {
        const since = q.age - tr, f = since <= 0 ? 1 : since >= q.cool ? 0 : 1 - since / q.cool, hv = q.heat * f * f * wk;
        if (hv > acc[A_HEAT]) acc[A_HEAT] = hv;
      }
      if (w >= 0.5) {
        if (q.cut < acc[A_CUT]) acc[A_CUT] = q.cut;
        if (q.cp) {
          // (the plane's height over the ground here, along the up here)
          const nu = ux * q.cpx + uy * q.cpy + uz * q.cpz;
          if (nu > 0.05) { const t = (q.cpd - rG * nu) / nu, c = t > 0 ? t : 0; if (c < acc[A_CUT]) acc[A_CUT] = c; }
        }
      }
      if (q.leanAmt > 0 || q.pressAmt > 0) {
        const la = q.leanAmt * wk, pa = q.pressAmt * wk;
        if (la > acc[A_LEAN]) acc[A_LEAN] = la;
        if (pa > acc[A_PRESS]) acc[A_PRESS] = pa;
        if (q.lean !== L_NONE && la > 0) this._dir(q.lean, q.leanE, q.leanN, oE, oN, la, acc);
        if (q.press !== L_NONE && pa > 0) this._dir(q.press, q.pressE, q.pressN, oE, oN, pa * 0.5, acc);
      }
    }
    return acc;
  }

  // adds a mark's way of laying things over (weighted) to the place's
  _dir(mode, aE, aN, oE, oN, wgt, acc) {
    let e, n;
    if (mode === L_ALONG) { e = aE; n = aN; }
    else {
      const l = Math.sqrt(oE * oE + oN * oN);         // (sqrt, not Math.hypot: three times as fast, and this runs a million times a map)
      if (l < 1e-12) return;
      e = oE / l; n = oN / l;
      if (mode === L_IN) { e = -e; n = -n; }
      // (round the middle, counter-clockwise seen from above, a little inward: as the gusts' swirl)
      else if (mode === L_SWIRL) { const t = e; e = -n - 0.2 * e; n = t - 0.2 * n; const k = Math.sqrt(e * e + n * n); e /= k; n /= k; }
    }
    acc[A_DE] += e * wgt; acc[A_DN] += n * wgt;
  }

  // ---- tiles ------------------------------------------------------------------------------------

  _draw(cam, budget, t0) {
    const ord = this._ord, E = this.E, N = this.N;
    const x = cam.x * E[0] + cam.y * E[1] + cam.z * E[2], y = cam.x * N[0] + cam.y * N[1] + cam.z * N[2];
    // (the order nearest first is kept from frame to frame while no tile has been marked since and
    // the traveller has not moved half a fine tile: sorting two thousand tiles every frame was a
    // millisecond of the budget)
    const key = this._marked, moved = Math.hypot(x - this._ordX, y - this._ordY) > 0.5 * this.wins[0].tsz;
    if (key !== this._ordKey || moved) { const to = performance.now(); this._order(x, y); this._ordKey = key; this._ordX = x; this._ordY = y; this._ordAt = 0; this.stats.msOrder = performance.now() - to; }
    let n = 0;
    this._t0 = t0; this._budget = budget;
    // (a tile begun in an earlier frame goes on first, unless a mark, the window or the plane changed
    // under it: then it is drawn afresh in its turn)
    const jb = this._job;
    if (jb) {
      this._job = null;
      // (the window may have moved by whole tiles: its storage tile still stands for the same place unless
      // it was one of those that came in)
      const W = jb.w, x0 = W.cx - W.span / 2 + W.tx(jb.t) * TILE * W.step, y0 = W.cy - W.span / 2 + W.ty(jb.t) * TILE * W.step;
      if (jb.serial === this.scars.markSerial && x0 === jb.x0 && y0 === jb.y0 && jb.E === this.E && W.dirty[jb.t]) {
        if (!this._timedRows(jb, t0, budget)) { this._job = jb; return 0; }
        jb.w.dirty[jb.t] = 0; jb.w.nDirty--; n++;
        if (performance.now() - t0 > budget) return n;
      }
    }
    for (; this._ordAt < ord.length; this._ordAt++) {
      const k = ord[this._ordAt], w = this.wins[k >= NT ? 1 : 0], t = k % NT;
      if (!w.dirty[t]) continue;
      if (!this._drawTile(w, t)) break;                 // (begun, not finished: it goes on next frame)
      w.dirty[t] = 0; w.nDirty--; n++;
      if (performance.now() - t0 > budget) { this._ordAt++; break; }
    }
    // (should a tile be dirty that the order does not hold, the order is made again next frame)
    if (this._ordAt >= ord.length && this.wins[0].nDirty + this.wins[1].nDirty > 0) this._ordKey = -1;
    return n;
  }

  _order(x, y) {
    const ord = this._ord, dist = this._dist;
    ord.length = 0;
    const fine = this.wins[0], fh = 0.495 * fine.span;
    for (let wi = 0; wi < 2; wi++) {
      const w = this.wins[wi];
      if (!w.nDirty) continue;
      const half = w.span / 2, tsz = w.tsz;
      for (let t = 0; t < NT; t++) {
        if (!w.dirty[t]) continue;
        const cx = w.cx - half + (w.tx(t) + 0.5) * tsz, cy = w.cy - half + (w.ty(t) + 0.5) * tsz;
        let d = Math.hypot(cx - x, cy - y);
        // (the wide window's tiles under the fine one are read only at its rim: later; not while the
        // fine one is out of use, when they are what is read)
        if (wi === 1 && !fine.off && Math.abs(cx - fine.cx) < fh - tsz && Math.abs(cy - fine.cy) < fh - tsz) d += 4000;
        const k = wi * NT + t; dist[k] = d; ord.push(k);
      }
    }
    ord.sort(this._byDist);
  }

  // Storage tile t of window w drawn from the marks (and no longer to be filled from the wide window).
  _drawTile(w, t) {
    // (a tile of the fine window still to be filled from the wide one is filled now: its drawing may be
    // left for the next frame (its ground's heights, its rows), and until then it is read as the wide
    // window had it, never blank)
    if (w.fill[t]) { if (w === this.wins[0]) this._fillFromWide(t); w.fill[t] = 0; w.nFill--; }
    // (sx, sy: where its bytes are kept; the place it stands for is its window tile's)
    const sx = t % TW, sy = (t / TW) | 0, step = w.step, R = this.R;
    const x0 = w.cx - w.span / 2 + w.tx(t) * TILE * step, y0 = w.cy - w.span / 2 + w.ty(t) * TILE * step;
    // (first on the plane, asking nothing of the ground: most tiles drawn again are far from every mark)
    const hx = TILE * step / 2, mxP = x0 + hx, myP = y0 + hx;
    let near = false;
    for (let k = 0; k < this.nPrep && !near; k++) { const q = this.prep[k]; near = Math.abs(q.px - mxP) < q.pm + hx && Math.abs(q.py - myP) < q.pm + hx; }
    if (!near) {
      if (w.full[t]) { blankTile(w, t); w.full[t] = 0; w.nFull--; w.up[t] = 1; }
      return true;
    }
    // the tile's ground: its grid's nodes (GRIDC texels a cell)
    const g0x = Math.round(x0 / w.cell), g0y = Math.round(y0 / w.cell);
    const gz = this._gz, gh = this._gh, gw = this._gw, ts = performance.now();
    for (let j = 0; j < GN; j++) for (let i = 0; i < GN; i++) {
      const asked = this._asked;
      const ni = this._node(w, g0x + i, g0y + j), k = j * GN + i;
      gz[k] = w.gz[ni]; gh[k] = w.gh[ni]; gw[k] = w.gw[ni];
      // (a height newly asked of the ground and the frame's budget spent: the tile is begun again next
      // frame, the heights asked so far kept (_node), so none is asked twice)
      if (this._asked !== asked && this._t0 != null && performance.now() - this._t0 > this._budget && j * GN + i < GN * GN - 1) { this.stats.msSetup += performance.now() - ts; return false; }
    }
    this.stats.msSetup += performance.now() - ts;
    // the tile's ground as a cap round its middle; the marks that reach it
    const c = GN >> 1, cx = x0 + TILE * step / 2, cy = y0 + TILE * step / 2, cz = R + gz[c * GN + c];
    const cl = Math.hypot(cx, cy, cz), mx = cx / cl, my = cy / cl, mz = cz / cl;
    let rho = 0;
    for (const k of CORNERS) {
      const px = x0 + (k % GN) * w.cell, py = y0 + Math.floor(k / GN) * w.cell, pz = R + gz[k], pl = Math.hypot(px, py, pz);
      rho = Math.max(rho, Math.hypot(px / pl - mx, py / pl - my, pz / pl - mz));
    }
    rho = rho * R + step;
    let nc = 0;
    for (let k = 0; k < this.nPrep; k++) {
      const q = this.prep[k];
      if (Math.hypot(mx - q.ux, my - q.uy, mz - q.uz) * q.Rm > q.boxR + rho + step) continue;
      this.cand[nc++] = q;
    }
    // (a disc or a ring that misses the whole tile is left out; a tile deep inside marks that are
    // the same all over it, and clear of the rest, is worked out once: most of a great blast's
    // tiles. Byte for byte what the texels would each have given.)
    // (and one whose only change over the tile is which way things lie, 'out', 'in' or 'swirl',
    // gets the rest once and the way texel by texel: a great blast laying a forest flat)
    let nk = 0, uniform = true, dirOnly = true;
    for (let k = 0; k < nc; k++) {
      const q = this.cand[k];
      if (q.kind === CAPSULE && q.lenFull > 0) {
        // (a strip: its distance from the tile's middle across its great circle, or to its ends)
        const pn = mx * q.nx + my * q.ny + mz * q.nz, along = Math.atan2(mx * q.tx + my * q.ty + mz * q.tz, mx * q.ux + my * q.uy + mz * q.uz);
        const across = q.Rm * Math.abs(Math.asin(pn < -1 ? -1 : pn > 1 ? 1 : pn)), past = along < 0 ? -along : along > q.len ? along - q.len : 0;
        const dist = Math.max(across, past * q.Rm * 0.99);
        if (dist - rho * 1.02 - step > q.r + q.edge * 1.6 + 2 * step) continue;
        uniform = false; dirOnly = false;
      } else if (q.kind === DISC || q.kind === RING) {
        const dc = Math.hypot(mx - q.ux, my - q.uy, mz - q.uz) * q.Rm, rr = rho * 1.02 + step, band = q.edge * 1.6 + this.fastMargin * step;
        const dMin = Math.max(0, dc - rr), dMax = dc + rr;
        const sMin = q.kind === DISC ? q.r - dMax : Math.min(dMin - q.r0, q.r1 - dMax);
        const sMax = q.kind === DISC ? q.r - dMin : Math.min(dMax - q.r0, q.r1 - dMin);
        if (sMax < -band) continue;
        if (!(sMin > band && !q.cp && !(q.heat > 0 && q.grow > 0))) { uniform = false; dirOnly = false; }
        else if (!((q.lean === L_NONE || q.lean === L_ALONG) && (q.press === L_NONE || q.press === L_ALONG))) uniform = false;
      } else { uniform = false; dirOnly = false; }
      this.cand[nk++] = q;
    }
    nc = nk;
    if (!this.fast) { uniform = false; dirOnly = false; }
    if (!nc) {
      if (w.full[t]) { blankTile(w, t); w.full[t] = 0; w.nFull--; w.up[t] = 1; }
      return true;
    }
    const A = w.A, B = w.B, acc = this.acc, inv = 1 / GRIDC;
    let any = false, changed = false;
    const tw = performance.now();
    if (uniform) {
      this._place(mx, my, mz, R + gh[c * GN + c], 0, 0, step, nc, acc);
      const one = texelBytes(acc, this._one), a0 = one[0], a1 = one[1], a2 = one[2], a3 = one[3], b0 = one[4], b1 = one[5], b2 = one[6], b3 = one[7];
      for (let j = 0; j < TILE; j++) {
        let o = ((sy * TILE + j) * WIN + sx * TILE) * 4;
        for (let i = 0; i < TILE; i++, o += 4) {
          if (A[o] !== a0 || A[o + 1] !== a1 || A[o + 2] !== a2 || A[o + 3] !== a3 || B[o] !== b0 || B[o + 1] !== b1 || B[o + 2] !== b2 || B[o + 3] !== b3) {
            A[o] = a0; A[o + 1] = a1; A[o + 2] = a2; A[o + 3] = a3; B[o] = b0; B[o + 1] = b1; B[o + 2] = b2; B[o + 3] = b3; changed = true;
          }
        }
      }
      any = !!(a0 | a1 | a2 | b2 | b3) || a3 !== 255;
      if (any !== (w.full[t] === 1)) { w.nFull += any ? 1 : -1; w.full[t] = any ? 1 : 0; }
      if (changed) w.up[t] = 1;
      this.stats.uniform++; this.stats.msWhole += performance.now() - tw;
      return true;
    }
    if (dirOnly) {
      this._place(mx, my, mz, R + gh[c * GN + c], 0, 0, step, nc, acc);
      const one = texelBytes(acc, this._one), a0 = one[0], a1 = one[1], a2 = one[2], a3 = one[3], b2 = one[6], b3 = one[7];
      // (the way, worked out as _place works it out: the same places, the same sums in the same order)
      for (let j = 0; j < TILE; j++) {
        const fyc = (j + 0.5) * inv, gj = Math.min(GN - 2, Math.floor(fyc)), fy = fyc - gj, y = y0 + (j + 0.5) * step;
        let o = ((sy * TILE + j) * WIN + sx * TILE) * 4;
        for (let i = 0; i < TILE; i++, o += 4) {
          const fxc = (i + 0.5) * inv, gi = Math.min(GN - 2, Math.floor(fxc)), fx = fxc - gi, x = x0 + (i + 0.5) * step;
          const k00 = gj * GN + gi, k10 = k00 + 1, k01 = k00 + GN, k11 = k01 + 1;
          const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
          const z = gz[k00] * w00 + gz[k10] * w10 + gz[k01] * w01 + gz[k11] * w11;
          const pz = R + z, pl = Math.sqrt(x * x + y * y + pz * pz), ux = x / pl, uy = y / pl;
          acc[A_DE] = 0; acc[A_DN] = 0;
          for (let k = 0; k < nc; k++) {
            const q = this.cand[k], oE = ux - q.ux, oN = uy - q.uy, wk = 1 * q.kHeal, la = q.leanAmt * wk, pa = q.pressAmt * wk;
            if (q.lean !== L_NONE && la > 0) this._dir(q.lean, q.leanE, q.leanN, oE, oN, la, acc);
            if (q.press !== L_NONE && pa > 0) this._dir(q.press, q.pressE, q.pressN, oE, oN, pa * 0.5, acc);
          }
          const dl = Math.sqrt(acc[A_DE] * acc[A_DE] + acc[A_DN] * acc[A_DN]);
          const b0 = dl > 1e-9 ? Math.round(127.5 + 127.5 * acc[A_DE] / dl) : 128, b1 = dl > 1e-9 ? Math.round(127.5 + 127.5 * acc[A_DN] / dl) : 128;
          if (A[o] !== a0 || A[o + 1] !== a1 || A[o + 2] !== a2 || A[o + 3] !== a3 || B[o] !== b0 || B[o + 1] !== b1 || B[o + 2] !== b2 || B[o + 3] !== b3) {
            A[o] = a0; A[o + 1] = a1; A[o + 2] = a2; A[o + 3] = a3; B[o] = b0; B[o + 1] = b1; B[o + 2] = b2; B[o + 3] = b3; changed = true;
          }
        }
      }
      any = !!(a0 | a1 | a2 | b2 | b3) || a3 !== 255;
      if (any !== (w.full[t] === 1)) { w.nFull += any ? 1 : -1; w.full[t] = any ? 1 : 0; }
      if (changed) w.up[t] = 1;
      this.stats.uniform++; this.stats.msWhole += performance.now() - tw;
      return true;
    }
    // (texel by texel: rows at a time, the frame's budget asked after each row; a tile not finished
    // goes on in the next frame, _draw. Begun whole, one tile under many marks was 6 to 12 ms in one
    // frame, past a budget of 1.5: the hitch after every cut)
    const jb = { w, t, nc, cand: this.cand.slice(0, nc), gz: gz.slice(0, GN * GN), gh: gh.slice(0, GN * GN), gw: gw.slice(0, GN * GN), x0, y0, step, tsx: sx, tsy: sy, j: 0, any: false, serial: this.scars.markSerial, cx: w.cx, cy: w.cy, E: this.E };
    if (this._timedRows(jb, this._t0, this._budget)) return true;
    this._job = jb;
    return false;
  }
  // (_rows with its time kept in the statistics: Powers.msLast 'damage: rows', and the longest call)
  _timedRows(jb, t0, budget) {
    const tr = performance.now(), done = this._rows(jb, t0, budget), ms = performance.now() - tr, st = this.stats;
    st.msRows = (st.msRows || 0) + ms; if (ms > (st.rowsMax || 0)) st.rowsMax = ms;
    return done;
  }

  // Rows of a tile's texels from jb.j on, until the tile is whole (true) or the frame's budget is spent
  // (false: the rest in a later frame). The tile's ground and its marks are its own, kept when it was begun.
  _rows(jb, t0, budget) {
    const { w, t, nc, gz, gh, gw, x0, y0, step } = jb, sx = jb.tsx, sy = jb.tsy, R = this.R, acc = this.acc, inv = 1 / GRIDC;
    // (drawn into a tile of its own and copied into the window's layers when whole: between frames the
    // CPU's copy is always the GPU's, a tile half drawn showing in neither)
    const A = this._ta || (this._ta = new Uint8Array(TILE * TILE * 4)), B = this._tb || (this._tb = new Uint8Array(TILE * TILE * 4));
    const keep = this.cand; this.cand = jb.cand;
    let any = jb.any, j = jb.j;
    for (; j < TILE; j++) {
      const fyc = (j + 0.5) * inv, gj = Math.min(GN - 2, Math.floor(fyc)), fy = fyc - gj, y = y0 + (j + 0.5) * step;
      let o = j * TILE * 4;
      for (let i = 0; i < TILE; i++, o += 4) {
        const fxc = (i + 0.5) * inv, gi = Math.min(GN - 2, Math.floor(fxc)), fx = fxc - gi, x = x0 + (i + 0.5) * step;
        const k00 = gj * GN + gi, k10 = k00 + 1, k01 = k00 + GN, k11 = k01 + 1;
        const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
        const z = gz[k00] * w00 + gz[k10] * w10 + gz[k01] * w01 + gz[k11] * w11;
        const h = gh[k00] * w00 + gh[k10] * w10 + gh[k01] * w01 + gh[k11] * w11;
        const wet = gw[k00] * w00 + gw[k10] * w10 + gw[k01] * w01 + gw[k11] * w11;
        // (too steep to burn: the cell's slope)
        const sx = ((gh[k10] - gh[k00]) * (1 - fy) + (gh[k11] - gh[k01]) * fy) / w.cell, sy = ((gh[k01] - gh[k00]) * (1 - fx) + (gh[k11] - gh[k10]) * fx) / w.cell;
        const sl = Math.sqrt(sx * sx + sy * sy), rock = sl <= 0.85 ? 0 : sl >= 1.25 ? 1 : (sl - 0.85) / 0.4;
        const pz = R + z, pl = Math.sqrt(x * x + y * y + pz * pz);
        this._place(x / pl, y / pl, pz / pl, R + h, wet, rock, step, nc, acc);
        writeTexel(A, B, o, acc);
        if (!any && (A[o] | A[o + 1] | A[o + 2] | B[o + 2] | B[o + 3] || A[o + 3] !== 255)) any = true;
      }
      if (j + 1 < TILE && performance.now() - t0 > budget) { j++; break; }
    }
    this.cand = keep;
    jb.any = any; jb.j = j;
    if (j < TILE) return false;
    // (whole: into the window's layers, row by row, and to the GPU if any byte changed)
    const WA = w.A, WB = w.B;
    let changed = false;
    for (let r = 0; r < TILE; r++) {
      const o0 = ((sy * TILE + r) * WIN + sx * TILE) * 4, s0 = r * TILE * 4;
      if (!changed) for (let k = 0; k < TILE * 4; k++) if (WA[o0 + k] !== A[s0 + k] || WB[o0 + k] !== B[s0 + k]) { changed = true; break; }
      WA.set(A.subarray(s0, s0 + TILE * 4), o0); WB.set(B.subarray(s0, s0 + TILE * 4), o0);
    }
    if (any !== (w.full[t] === 1)) { w.nFull += any ? 1 : -1; w.full[t] = any ? 1 : 0; }
    if (changed) w.up[t] = 1;
    return true;
  }

  // ---- the GPU's copy ------------------------------------------------------------------------------

  // Every tile changed since the last upload, its own rectangle (runs of tiles side by side in one
  // call), both layers: between frames, never in the middle of a pass. (The fine window out of use:
  // at most UP_OFF of its tiles a frame, all at once in screenshot mode.)
  _upload(shot) {
    let n = 0;
    if (!this.glTex) { for (const w of this.wins) w.up.fill(0); return 0; }
    const gl = this.gl, st = this.renderer.state;
    let bound = false;
    const bind = () => {
      bound = true; st.bindTexture(gl.TEXTURE_2D, this.glTex);
      st.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); st.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); st.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      st.pixelStorei(gl.UNPACK_ROW_LENGTH, WIN);
    };
    for (const w of this.wins) {
      let left = w.off && !shot ? UP_OFF : Infinity;
      for (let ty = 0; ty < TW && left > 0; ty++) {
        for (let tx = 0; tx < TW && left > 0; tx++) {
          if (!w.up[ty * TW + tx]) continue;
          let e = tx;
          while (e + 1 < TW && e - tx + 1 < left && w.up[ty * TW + e + 1]) e++;
          if (!bound) bind();
          const at = (ty * TILE * WIN + tx * TILE) * 4, wd = (e - tx + 1) * TILE;
          gl.texSubImage2D(gl.TEXTURE_2D, 0, w.ox + tx * TILE, w.oy + ty * TILE, wd, TILE, gl.RGBA, gl.UNSIGNED_BYTE, w.A, at);
          gl.texSubImage2D(gl.TEXTURE_2D, 0, w.ox + WIN + tx * TILE, w.oy + ty * TILE, wd, TILE, gl.RGBA, gl.UNSIGNED_BYTE, w.B, at);
          for (let k = tx; k <= e; k++) w.up[ty * TW + k] = 0;
          n += e - tx + 1; left -= e - tx + 1; tx = e;
        }
      }
    }
    if (bound) { st.pixelStorei(gl.UNPACK_ROW_LENGTH, 0); st.unbindTexture(); this.version++; }
    return n;
  }

  _uniforms(cam) {
    const u = DAMAGE_UNIFORMS, E = this.E, N = this.N, U = this.U, R = this.R, fine = this.wins[0], wide = this.wins[1];
    const ready = this.renderer ? !!this.glTex : true;
    const any = ready && !this.out && this.planeSet && fine.nFull + wide.nFull > 0;
    this.cam[0] = cam.x; this.cam[1] = cam.y; this.cam[2] = cam.z;
    u.uDmgO.value.set(U[0] * R - cam.x, U[1] * R - cam.y, U[2] * R - cam.z, any ? 1 : 0);
    // (the fine window out of use: told of a middle so far away that none of it is read)
    u.uDmgE.value.set(E[0], E[1], E[2], fine.off ? OFF : fine.cx);
    u.uDmgN.value.set(N[0], N[1], N[2], fine.off ? OFF : fine.cy);
    u.uDmgW.value.set(wide.cx, wide.cy, (fine.rx + fine.ry * WIN) * TILE, (wide.rx + wide.ry * WIN) * TILE);
  }

  // ---- asked from the CPU -------------------------------------------------------------------------

  // The JS twin of dmgA / dmgB at a planet-fixed place (tests, the abilities, debris), read from the
  // CPU's copy of the map as the GPU reads it (the same window, bilinear between texel middles, the
  // wide window's fade from the traveller as last told).
  // out { burn, gone, heat, cut (m, -1 none), leanE, leanN (the way on the map's plane), lean, press }
  sample(p, out = {}) {
    out.burn = 0; out.gone = 0; out.heat = 0; out.cut = -1; out.leanE = 0; out.leanN = 0; out.lean = 0; out.press = 0;
    if (!this.planeSet || this.out) return out;
    const E = this.E, N = this.N, fine = this.wins[0], wide = this.wins[1];
    const x = p[0] * E[0] + p[1] * E[1] + p[2] * E[2], y = p[0] * N[0] + p[1] * N[1] + p[2] * N[2];
    let w = null, fx = 0, fy = 0, k = 1;
    if (!fine.off) { fx = (x - fine.cx) / fine.span; fy = (y - fine.cy) / fine.span; if (Math.max(Math.abs(fx), Math.abs(fy)) < 0.495) w = fine; }
    if (!w) {
      const c = this.cam, dx = p[0] - c[0], dy = p[1] - c[1], dz = p[2] - c[2];
      const d = Math.hypot(dx * E[0] + dy * E[1] + dz * E[2], dx * N[0] + dy * N[1] + dz * N[2]);
      const t = Math.min(1, Math.max(0, (d - DAMAGE_FADE[0]) / (DAMAGE_FADE[1] - DAMAGE_FADE[0])));
      k = 1 - t * t * (3 - 2 * t);
      fx = (x - wide.cx) / wide.span; fy = (y - wide.cy) / wide.span;
      if (k > 0 && Math.max(Math.abs(fx), Math.abs(fy)) < 0.495) w = wide;
    }
    if (!w || !(w.nFull > 0)) return out;
    const X = (fx + 0.5) * WIN - 0.5 + w.rx * TILE, Y = (fy + 0.5) * WIN - 0.5 + w.ry * TILE, i0 = Math.floor(X), j0 = Math.floor(Y), ax = X - i0, ay = Y - j0;
    const c0 = i0 & WM, c1 = (i0 + 1) & WM, r0 = (j0 & WM) * WIN, r1 = ((j0 + 1) & WM) * WIN;
    const o00 = (r0 + c0) * 4, o10 = (r0 + c1) * 4, o01 = (r1 + c0) * 4, o11 = (r1 + c1) * 4;
    const rd = (L, c) => ((L[o00 + c] * (1 - ax) + L[o10 + c] * ax) * (1 - ay) + (L[o01 + c] * (1 - ax) + L[o11 + c] * ax) * ay) / 255;
    out.burn = rd(w.A, 0) * k; out.gone = rd(w.A, 1) * k; out.heat = rd(w.A, 2) * k;
    const a = rd(w.A, 3); out.cut = a > 0.996 ? -1 : a * DAMAGE.CUT_MAX + (1 - k) * 4 * DAMAGE.CUT_MAX;
    out.leanE = rd(w.B, 0) * 2 - 1; out.leanN = rd(w.B, 1) * 2 - 1; out.lean = rd(w.B, 2) * k; out.press = rd(w.B, 3) * k;
    return out;
  }

  // What the marks make of a place on the ground now, worked out there and not read from the map
  // (anywhere, also outside the windows): the rule every texel is drawn by. p: planet m, on the
  // ground. out as sample(), but cut is the exact height (m, -1 none) and the lean's way not rounded.
  truth(p, out = {}) {
    const l = Math.hypot(p[0], p[1], p[2]) || 1, v = [0, 0, 0];
    if (!this.planeSet) this._replane({ x: p[0], y: p[1], z: p[2] });
    this._pa(p, v, 1 / l);
    let wet = 0, rock = 0;
    if (this.hs) {
      const h = this.hs.height(p[0] / l, p[1] / l, p[2] / l, 1); wet = this.hs.waterDepth > 0 ? 1 : 0;
      // (the slope over a fine grid's cell, as the tiles have it)
      const e = 16 / this.R, E = this.E, N = this.N;
      const at = (a, b) => { const x = p[0] / l + a * E[0] + b * N[0], y = p[1] / l + a * E[1] + b * N[1], z = p[2] / l + a * E[2] + b * N[2], k = Math.hypot(x, y, z); return this.hs.height(x / k, y / k, z / k, 8); };
      const sl = Math.hypot(at(e, 0) - h, at(0, e) - h) / 16; rock = sl <= 0.85 ? 0 : sl >= 1.25 ? 1 : (sl - 0.85) / 0.4;
    }
    this._prepare(this.clock);
    let nc = 0;
    for (let k = 0; k < this.nPrep; k++) { const q = this.prep[k]; if (Math.hypot(v[0] - q.ux, v[1] - q.uy, v[2] - q.uz) * q.Rm <= q.boxR + 4) this.cand[nc++] = q; }
    const acc = this._place(v[0], v[1], v[2], l, wet, rock, 0.25, nc, this.acc);
    out.burn = acc[A_BURN]; out.gone = acc[A_GONE]; out.heat = acc[A_HEAT]; out.cut = acc[A_CUT] === Infinity ? -1 : acc[A_CUT];
    const dl = Math.hypot(acc[A_DE], acc[A_DN]);
    out.leanE = dl > 1e-9 ? acc[A_DE] / dl : 0; out.leanN = dl > 1e-9 ? acc[A_DN] / dl : 0; out.lean = acc[A_LEAN]; out.press = acc[A_PRESS];
    return out;
  }

  // the plane and the windows (tests, the read-out)
  get plane() { return { P0: this.U.map((x) => x * this.R), E: this.E, N: this.N, U: this.U, fine: [this.wins[0].cx, this.wins[0].cy], wide: [this.wins[1].cx, this.wins[1].cy] }; }
  get drawnAny() { return this.wins[0].nFull + this.wins[1].nFull > 0; }
  // the four windows as the one texture's bytes (tests: the GLSL reader run on them)
  pixels() {
    const S = DAMAGE.SIZE, out = new Uint8Array(S * S * 4);
    for (const w of this.wins) for (const [L, ox] of [[w.A, w.ox], [w.B, w.ox + WIN]]) {
      if (!L) continue;
      for (let j = 0; j < WIN; j++) out.set(L.subarray(j * WIN * 4, (j + 1) * WIN * 4), ((w.oy + j) * S + ox) * 4);
    }
    return out;
  }
}

// the cleared values: A (0, 0, 0, 255), B (128, 128, 0, 0)
function blankTile(w, t) {
  const sx = t % TW, sy = (t / TW) | 0;
  for (let j = 0; j < TILE; j++) { const o = (sy * TILE + j) * WIN + sx * TILE; w.A32.fill(BLANK_A, o, o + TILE); w.B32.fill(BLANK_B, o, o + TILE); }
}
// a place's values as one texel's eight bytes (A's four, B's four)
function texelBytes(acc, out) {
  out[0] = Math.round(clamp01(acc[A_BURN]) * 255); out[1] = Math.round(clamp01(acc[A_GONE]) * 255); out[2] = Math.round(clamp01(acc[A_HEAT]) * 255);
  const cut = acc[A_CUT];
  out[3] = cut === Infinity ? 255 : Math.min(253, Math.round(Math.max(0, cut) / DAMAGE.CUT_MAX * 255));
  const dl = Math.sqrt(acc[A_DE] * acc[A_DE] + acc[A_DN] * acc[A_DN]);
  out[4] = dl > 1e-9 ? Math.round(127.5 + 127.5 * acc[A_DE] / dl) : 128; out[5] = dl > 1e-9 ? Math.round(127.5 + 127.5 * acc[A_DN] / dl) : 128;
  out[6] = Math.round(clamp01(acc[A_LEAN]) * 255); out[7] = Math.round(clamp01(acc[A_PRESS]) * 255);
  return out;
}
const _tb = new Uint8Array(8);
// one texel's bytes from a place's values; true when they changed
function writeTexel(A, B, o, acc) {
  const v = texelBytes(acc, _tb);
  const ch = A[o] !== v[0] || A[o + 1] !== v[1] || A[o + 2] !== v[2] || A[o + 3] !== v[3] || B[o] !== v[4] || B[o + 1] !== v[5] || B[o + 2] !== v[6] || B[o + 3] !== v[7];
  if (ch) { A[o] = v[0]; A[o + 1] = v[1]; A[o + 2] = v[2]; A[o + 3] = v[3]; B[o] = v[4]; B[o + 1] = v[5]; B[o + 2] = v[6]; B[o + 3] = v[7]; }
  return ch;
}
