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
// moved when the traveller is far from its middle. The reader below and the raster use the same rule.
//
// THIS FILE: the uniforms and the GLSL reader are the interface every reader builds on (fixed);
// the DamageMap class is the builder's (docs/briefs/powers.md, part D): raster, windows, uploads.
import * as THREE from 'three';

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
  uDmgW: { value: new THREE.Vector4(0, 0, 0, 0) },   // xy the wide window's centre (m on the plane); z, w unused
};

export const DAMAGE_GLSL = /* glsl */`
#ifndef POWER_DAMAGE
#define POWER_DAMAGE
uniform sampler2D tDamage;
uniform vec4 uDmgO, uDmgE, uDmgN, uDmgW;
// uv of a camera-relative place in the A layer of the window that holds it; z: 1 fine, 0 wide, -1 none
vec3 dmgUv(vec3 rel) {
  vec3 q = rel - uDmgO.xyz;
  vec2 p = vec2(dot(q, uDmgE.xyz), dot(q, uDmgN.xyz));
  vec2 f = (p - vec2(uDmgE.w, uDmgN.w)) / ${(DAMAGE.WIN * DAMAGE.FINE).toFixed(1)};
  if (max(abs(f.x), abs(f.y)) < 0.495) return vec3((f + 0.5) * 0.5, 1.0);
  vec2 w = (p - uDmgW.xy) / ${(DAMAGE.WIN * DAMAGE.WIDE).toFixed(1)};
  if (max(abs(w.x), abs(w.y)) < 0.495) return vec3((w + 0.5) * 0.5 + vec2(0.0, 0.5), 0.0);
  return vec3(0.0, 0.0, -1.0);
}
// (burn, gone, heat, cut height m; -1 where nothing is cut)
vec4 dmgA(vec3 rel) {
  if (uDmgO.w < 0.5) return vec4(0.0, 0.0, 0.0, -1.0);
  vec3 u = dmgUv(rel);
  if (u.z < -0.5) return vec4(0.0, 0.0, 0.0, -1.0);
  vec4 a = textureLod(tDamage, u.xy, 0.0);
  return vec4(a.rgb, a.a > 0.996 ? -1.0 : a.a * ${DAMAGE.CUT_MAX.toFixed(2)});
}
// (lean east, lean north on the map's plane, trees' lean 0..1, grass pressed 0..1)
vec4 dmgB(vec3 rel) {
  if (uDmgO.w < 0.5) return vec4(0.0);
  vec3 u = dmgUv(rel);
  if (u.z < -0.5) return vec4(0.0);
  vec4 b = textureLod(tDamage, u.xy + vec2(0.5, 0.0), 0.0);
  return vec4(b.rg * 2.0 - 1.0, b.ba);
}
// The lean's direction in planet axes (unit, along the ground near the map's middle).
vec3 dmgLeanDir(vec4 b) {
  vec3 d = b.x * uDmgE.xyz + b.y * uDmgN.xyz;
  float l = length(d);
  return l > 1e-3 ? d / l : vec3(0.0);
}
#endif
`;

// The map itself: built in part D of the brief. Until then a stub that draws nothing.
export class DamageMap {
  constructor(renderer, scars, hs) { this.renderer = renderer; this.scars = scars; this.hs = hs; this.busy = false; this.version = 0; }
  setWorld(world, hs) { this.hs = hs; }
  // Once a frame, before anything is drawn: move windows, draw dirty marks (within a time budget,
  // all at once in screenshot mode), upload the rows changed between frames; set the uniforms.
  update(rig, clock, shotMode) {}
  // The JS twin of dmgA/dmgB at a planet-fixed place (tests, the abilities, debris): out { burn, gone, heat, cut, leanE, leanN, lean, press }
  sample(p, out = {}) { out.burn = 0; out.gone = 0; out.heat = 0; out.cut = -1; out.leanE = 0; out.leanN = 0; out.lean = 0; out.press = 0; return out; }
  partOut(out) {}
}
