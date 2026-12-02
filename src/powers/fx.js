// The powers' own shapes (docs/briefs/powers.md, part G): the crescents of wind and of sword light,
// the fireball, the stream of flame, the tornado's funnel, the black sphere with its disc and the bend
// of light round it, the spectral swords and the colossal sword, the dome, shock rings on the ground,
// the falling star, the line of light across the sky, the aim marker on the ground; and the flash
// and the heat shimmer of the last pass. Our own shapes, made in code.
//
// Each call returns a handle the ability moves (its fields: .at, .radius, .alpha ...) and ends
// (.end(), or a .life in seconds; .fadeOut(s) ends it softly). Every family is one draw call: a
// template mesh drawn once per live handle (gl_InstanceID) from small uniform lists filled each
// frame, camera-relative, in double precision on the CPU; the swords, up to a thousand, from
// instance attributes handed over between frames. Drawn by Powers in its scene after the weather,
// with the terrain's depth, and again in the eye's slice for what is nearer than the terrain's near
// plane; the line of light in the sky's own slot for strokes (sky/skySystem.js boltScene), so that
// cloud in front of it covers it. Glowing shapes are added with the picture's alpha left alone, times
// uExposure, through the air (its transmittance from the froxels at each vertex), clamped by their
// largest channel; the tornado and the dust rings are lit through the shared lighting chunk and blended
// over; the black core is drawn over everything behind it and writes depth.
import * as THREE from 'three';
import { LIGHTING_PARS, lightingUniforms } from '../render/lightingGlsl.js';
import { atmosphereDefines } from '../atmosphere/atmosphere.js';
import { G } from '../render/globals.js';
import { POST_FX } from '../post/post.js';
import { uploadProxy, markUpload, flushUploads, setUploadRenderer } from '../fx/particles.js';

// How many of each can live at once (a new one past that ends the oldest of its kind).
export const FX_MAX = Object.freeze({ crescent: 16, fireball: 24, flame: 4, tornado: 4, blackHole: 2, swords: 1024, giant: 2, dome: 2, ring: 8, meteor: 2, skyLine: 4 });
const RING_SAMPLES = 48;          // the ground's height round a ring (a ring hugs hills and valleys)
const MARK_POINTS = 256;          // the marker's outline (and a sword's band), at most
const TAU = Math.PI * 2;

// ---- GLSL shared by every shape (the functions here are run in Node by scripts/fx-test.mjs)

export const FX_GLSL = /* glsl */`
uniform float uFxDetail;          // the governor: 1 all the noise, under 0.5 one layer of it
float fxHash(vec2 p) {
  vec3 p3 = fract(vec3(p.x, p.y, p.x) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float fxHash3(vec3 p) {
  vec3 q = fract(p * 0.1031);
  q += dot(q, q.zyx + 31.32);
  return fract((q.x + q.y) * q.z);
}
float fxNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = fxHash(i), b = fxHash(i + vec2(1.0, 0.0)), c = fxHash(i + vec2(0.0, 1.0)), d = fxHash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float fxNoise3(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = fxHash3(i), b = fxHash3(i + vec3(1.0, 0.0, 0.0)), c = fxHash3(i + vec3(0.0, 1.0, 0.0)), d = fxHash3(i + vec3(1.0, 1.0, 0.0));
  float e = fxHash3(i + vec3(0.0, 0.0, 1.0)), g = fxHash3(i + vec3(1.0, 0.0, 1.0)), h = fxHash3(i + vec3(0.0, 1.0, 1.0)), k = fxHash3(i + vec3(1.0, 1.0, 1.0));
  return mix(mix(mix(a, b, f.x), mix(c, d, f.x), f.y), mix(mix(e, g, f.x), mix(h, k, f.x), f.y), f.z);
}
// three layers of noise (one under the governor's step: its mean kept)
float fxFbm(vec2 p) {
  float a = 0.55 * fxNoise(p);
  if (uFxDetail > 0.5) a += 0.3 * fxNoise(p * 2.03 + vec2(7.1, 1.3)) + 0.15 * fxNoise(p * 4.11 - vec2(3.7, 9.2));
  else a += 0.225;
  return a;
}
// fire by its heat (0..1): black, deep red, orange, yellow, white; radiance (1: a white wall in the Sun x pi)
vec3 fxFire(float h) {
  h = clamp(h, 0.0, 1.0);
  if (h < 0.25) return mix(vec3(0.0), vec3(0.45, 0.03, 0.0), h * 4.0);
  if (h < 0.5) return mix(vec3(0.45, 0.03, 0.0), vec3(1.5, 0.42, 0.04), h * 4.0 - 1.0);
  if (h < 0.75) return mix(vec3(1.5, 0.42, 0.04), vec3(2.6, 1.5, 0.3), h * 4.0 - 2.0);
  return mix(vec3(2.6, 1.5, 0.3), vec3(4.0, 3.5, 2.6), h * 4.0 - 3.0);
}
// a glow's colour, clamped by its largest channel (its hue kept): layers of it add up far under a half float's top
vec3 fxClamp(vec3 c) {
  float m = max(c.r, max(c.g, c.b));
  return m > 256.0 ? c * (256.0 / m) : c;
}
float fxPick4(vec4 r, float c) { return c < 0.5 ? r.x : c < 1.5 ? r.y : c < 2.5 ? r.z : r.w; }
// some unit vector across n
vec3 fxOther(vec3 n) { return normalize(cross(n, abs(n.z) < 0.9 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0))); }
// an anti-aliased line every whole number of x (w: how much x changes across a pixel)
float fxGrid(float x, float w) {
  float d = abs(fract(x + 0.5) - 0.5);
  return 1.0 - smoothstep(0.5 * w, 1.5 * w, d);
}
`;

// in every shape's vertex shader (after the lighting chunk)
const FX_VERT = /* glsl */`
#define HAZE_UV 1
${LIGHTING_PARS}
${FX_GLSL}
uniform float uFxClock;           // the effects' clock (s)
uniform float uFxFar;             // how far the picture reaches: beyond it, things are pulled in along their line of sight
uniform float uFxPix;             // one pixel as an angle (rad)
// (pulled in past the far limit, as big as it looks)
vec3 fxPull(vec3 rel) { float d = length(rel); return d > uFxFar ? rel * (uFxFar / d) : rel; }
// what the air lets through of a light at rel (from the froxels, as the trees take it at their vertices)
vec3 fxAir(vec3 rel, vec4 clip) {
  vec3 T = vec3(1.0), L0 = vec3(0.0), Lg = vec3(0.0);
  if (length(uCamPlanetPos) * 0.001 <= uRTop) hazeAffine(rel, clip.xy / max(abs(clip.w), 1e-6) * 0.5 + 0.5, T, L0, Lg);
  return T;
}
// across a line of direction t at p, facing the eye (a ribbon)
vec3 fxAcross(vec3 p, vec3 t) {
  vec3 a = cross(t, p);
  float l = length(a);
  return l > 1e-9 ? a / l : vec3(0.0, 0.0, 1.0);
}
vec3 fxCamX() { return vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]); }
vec3 fxCamY() { return vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]); }
#define FX_OUT { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
`;

// in every shape's fragment shader
const FX_FRAG = /* glsl */`
${FX_GLSL}
uniform vec4 uEyeCut;             // x 1: drawing the eye's slice (only what is nearer than y m is drawn)
uniform float uFxClock;
layout(location = 0) out vec4 fragColor;
bool fxCut() { return uEyeCut.x > 0.5 && 1.0 / gl_FragCoord.w > uEyeCut.y; }
`;

// ---- the shapes' shaders

const CRESCENT = {
  vert: /* glsl */`
uniform vec4 uCrA[${FX_MAX.crescent}];   // its middle from the camera; its span (m)
uniform vec4 uCrB[${FX_MAX.crescent}];   // the way it flies; its thickness (m, the most across)
uniform vec4 uCrC[${FX_MAX.crescent}];   // its plane's up; alpha
uniform vec4 uCrD[${FX_MAX.crescent}];   // its colour (radiance); how far its trail reaches back (m)
uniform vec4 uCrE[${FX_MAX.crescent}];   // its edge's colour; how far its middle bows ahead of its tips (a share of the half span)
uniform vec4 uCrF[${FX_MAX.crescent}];   // x how streaky (wind 1, sword light 0)
out vec4 vC;        // x across (-1..1), y along the trail (0 the leading edge .. 1), z along the span (-1..1), w alpha
out vec3 vCol;
out vec3 vEdge;
out float vStreak;
void main() {
  int i = gl_InstanceID;
  vec4 A = uCrA[i], B = uCrB[i], Cu = uCrC[i], D = uCrD[i], E = uCrE[i];
  vC = vec4(0.0); vCol = vec3(0.0); vEdge = vec3(0.0); vStreak = 0.0;
  if (Cu.w <= 0.0) FX_OUT
  float s = position.x, tr = position.y, sd = position.z;
  vec3 dir = B.xyz, side = cross(dir, Cu.xyz);
  side = length(side) > 1e-4 ? normalize(side) : fxOther(dir);
  float hs = 0.5 * A.w, bow = E.w * hs, body = max(1.0 - s * s, 0.0);
  vec3 p = A.xyz + side * (s * hs) + dir * (bow * body - tr * D.w * (0.3 + 0.7 * body));
  vec3 tng = normalize(side * hs - dir * (2.0 * bow * s));
  float w = B.w * pow(body, 0.7) * (1.0 - 0.55 * tr);
  w = max(w, 0.75 * uFxPix * length(p) * smoothstep(0.0, 0.25, body));
  p += fxAcross(p, tng) * (sd * w);
  vec4 clip = projectionMatrix * viewMatrix * vec4(fxPull(p), 1.0);
  gl_Position = clip;
  vec3 T = fxAir(p, clip);
  vC = vec4(sd, tr, s, Cu.w);
  vCol = D.rgb * T * uExposure; vEdge = E.rgb * T * uExposure; vStreak = uCrF[i].x;
}`,
  frag: /* glsl */`
in vec4 vC;
in vec3 vCol;
in vec3 vEdge;
in float vStreak;
void main() {
  if (fxCut()) discard;
  float across = abs(vC.x), tr = vC.y;
  float core = 1.0 - smoothstep(0.05, 0.5, across);
  float glow = (1.0 - across) * (1.0 - across);
  float st = mix(1.0, 0.3 + 1.2 * fxNoise(vec2(vC.z * 16.0, tr * 2.5 - uFxClock * 5.0)), vStreak);
  float k = pow(max(1.0 - tr, 0.0), 1.5) * vC.w * st;
  vec3 c = (vCol * (core + 0.3 * glow) + vEdge * glow * (1.0 - core)) * k;
  fragColor = vec4(fxClamp(c), 0.0);
}`,
};

const FIREBALL = {
  vert: /* glsl */`
uniform vec4 uFbA[${FX_MAX.fireball}];   // its middle from the camera; radius (m)
uniform vec4 uFbB[${FX_MAX.fireball}];   // its tint (x glow); seed
uniform vec4 uFbC[${FX_MAX.fireball}];   // x heat (1 white-hot .. 0 dull red), y unused, z the glow round it (radii), w alpha
out vec2 vQ;
out vec3 vCol;
out vec4 vF;        // heat, seed, the glow round it, alpha
void main() {
  int i = gl_InstanceID;
  vec4 A = uFbA[i], B = uFbB[i], C = uFbC[i];
  vQ = vec2(0.0); vCol = vec3(0.0); vF = vec4(0.0);
  if (C.w <= 0.0 || A.w <= 0.0) FX_OUT
  float ext = 1.0 + C.z;
  vec3 p = A.xyz + (fxCamX() * position.x + fxCamY() * position.y) * (A.w * ext);
  // (brought toward the eye by most of its radius: the ground it sinks into does not cut it straight across)
  p -= normalize(A.xyz) * min(0.8 * A.w, 0.5 * length(A.xyz));
  vec4 clip = projectionMatrix * viewMatrix * vec4(fxPull(p), 1.0);
  gl_Position = clip;
  vQ = position.xy * ext;
  vCol = B.rgb * fxAir(A.xyz, clip) * uExposure;
  vF = vec4(C.x, B.w, C.z, C.w);
}`,
  frag: /* glsl */`
in vec2 vQ;
in vec3 vCol;
in vec4 vF;
void main() {
  if (fxCut()) discard;
  float r2 = dot(vQ, vQ), r = sqrt(r2);
  if (r >= 1.0 + vF.z) discard;
  float inside = 1.0 - smoothstep(0.9, 1.0, r);
  vec3 n = vec3(vQ, sqrt(max(1.0 - r2, 0.0)));
  float f = fxFbm(n.xy / (0.55 + n.z) * 2.4 + vec2(vF.y * 17.0, -uFxClock * 1.1));
  float heat = clamp(vF.x * (0.45 + 0.55 * n.z) + (f - 0.5) * 0.7, 0.0, 1.0);
  vec3 c = fxFire(heat) * inside * (0.55 + 0.6 * f);
  float o = clamp((r - 1.0) / max(vF.z, 0.001), 0.0, 1.0);
  c += fxFire(0.55) * (1.0 - inside) * (1.0 - o) * (1.0 - o) * 0.35 * step(0.001, vF.z);
  fragColor = vec4(fxClamp(c * vCol * vF.w), 0.0);
}`,
};

const FLAME = {
  vert: /* glsl */`
uniform vec4 uFlA[${FX_MAX.flame}];   // the hand from the camera; reach (m)
uniform vec4 uFlB[${FX_MAX.flame}];   // the way it is aimed; its half angle (rad)
uniform vec4 uFlC[${FX_MAX.flame}];   // its tint (x glow); alpha
uniform vec4 uFlD[${FX_MAX.flame}];   // x seed, y how much it sways
out vec4 vFl;       // x along (0 the hand .. 1 its end), y round (0..1), z |N.V|, w alpha
out vec3 vCol;
void main() {
  int i = gl_InstanceID;
  vec4 A = uFlA[i], B = uFlB[i], C = uFlC[i], D = uFlD[i];
  vFl = vec4(0.0); vCol = vec3(0.0);
  if (C.w <= 0.0 || A.w <= 0.0) FX_OUT
  float u = position.x, a = position.y * 6.2831853, t = uFxClock;
  vec3 dir = B.xyz, up = normalize(uCamPlanetPos + A.xyz);
  vec3 e1 = cross(dir, up);
  e1 = length(e1) > 1e-4 ? normalize(e1) : fxOther(dir);
  vec3 e2 = cross(e1, dir);
  float reach = A.w, rad = reach * tan(B.w) * (0.1 + 0.9 * pow(u, 0.7));
  vec3 sway = (e1 * sin(u * 5.0 - t * 7.0 + D.x * 9.0) + e2 * cos(u * 4.0 - t * 6.0 + D.x * 5.0)) * (u * u * reach * 0.04 * D.y);
  vec3 nrm = e1 * cos(a) + e2 * sin(a);
  vec3 p = A.xyz + dir * (u * reach) + nrm * rad + sway + up * (u * u * reach * 0.06);
  vec4 clip = projectionMatrix * viewMatrix * vec4(fxPull(p), 1.0);
  gl_Position = clip;
  vFl = vec4(u, position.y, abs(dot(nrm, normalize(p))), C.w);
  vCol = C.rgb * fxAir(p, clip) * uExposure;
}`,
  frag: /* glsl */`
in vec4 vFl;
in vec3 vCol;
void main() {
  if (fxCut()) discard;
  float u = vFl.x, a = vFl.y * 6.2831853;
  float n = fxNoise3(vec3(cos(a) * 1.6, sin(a) * 1.6, u * 7.0 - uFxClock * 6.0));
  float n2 = uFxDetail > 0.5 ? fxNoise3(vec3(cos(a) * 3.1 + 5.0, sin(a) * 3.1, u * 13.0 - uFxClock * 9.0)) : 0.5;
  float dens = pow(max(vFl.z, 0.0), 0.6) * smoothstep(0.0, 0.06, u) * (1.0 - smoothstep(0.7, 1.0, u)) * (0.35 + 0.8 * n + 0.3 * n2);
  float heat = clamp(1.0 - u * 0.85 + (n - 0.5) * 0.5, 0.0, 1.0);
  fragColor = vec4(fxClamp(fxFire(heat) * dens * vCol * vFl.w), 0.0);
}`,
};

const TORNADO = {
  vert: /* glsl */`
uniform vec4 uToA[${FX_MAX.tornado}];   // its foot from the camera; the funnel's radius at the ground (m)
uniform vec4 uToB[${FX_MAX.tornado}];   // up there; its height (m)
uniform vec4 uToC[${FX_MAX.tornado}];   // the dust's colour (albedo); alpha
uniform vec4 uToD[${FX_MAX.tornado}];   // x its spin (rad/s), y seed
out vec4 vTo;       // x up it (0..1), y round (0..1), z how much the wall is seen edge-on, w alpha
out vec4 vTw;       // x how far it has turned (rad), y seed, z the Sun on this side
out vec3 vSun;
out vec3 vSky;
out vec3 vL0;
void main() {
  int i = gl_InstanceID;
  vec4 A = uToA[i], B = uToB[i], C = uToC[i], D = uToD[i];
  vTo = vec4(0.0); vTw = vec4(0.0); vSun = vec3(0.0); vSky = vec3(0.0); vL0 = vec3(0.0);
  if (C.w <= 0.0 || A.w <= 0.0) FX_OUT
  float h = position.x, a = position.y * 6.2831853, t = uFxClock;
  vec3 up = B.xyz, e1 = fxOther(up), e2 = cross(up, e1);
  float R = A.w, H = B.w;
  // (narrow at the ground, opening into the cloud above; a skirt of dust and debris where it touches)
  float rad = R * (1.0 + 4.0 * pow(h, 1.6)) + R * 1.6 * exp(-h * 18.0);
  vec3 axis = (e1 * sin(h * 2.7 + t * 0.6 + D.y * 7.0) + e2 * cos(h * 2.1 + t * 0.45 + D.y * 3.0)) * (R * 2.5 * h);
  vec3 nrm = e1 * cos(a) + e2 * sin(a);
  vec3 p = A.xyz + up * (h * H) + axis + nrm * rad;
  vec4 clip = projectionMatrix * viewMatrix * vec4(fxPull(p), 1.0);
  gl_Position = clip;
  vec3 planetPos = uCamPlanetPos + p, upp = normalize(planetPos);
  vec3 T = vec3(1.0), L0 = vec3(0.0), Lg = vec3(0.0);
  if (length(uCamPlanetPos) * 0.001 <= uRTop) hazeAffine(p, clip.xy / max(abs(clip.w), 1e-6) * 0.5 + 0.5, T, L0, Lg);
  vSun = C.rgb * directSun(planetPos) * T * (uExposure / PI);
  vSky = C.rgb * (skyLight(upp, upp) + powerLight(p, nrm)) * T * (uExposure / PI);
  vL0 = L0 * uExposure;
  vTo = vec4(h, position.y, 1.0 - abs(dot(nrm, normalize(p))), C.w);
  vTw = vec4(D.x * t, D.y, 0.35 + 0.65 * max(dot(nrm, uSunDir), 0.0), 0.0);
}`,
  frag: /* glsl */`
in vec4 vTo;
in vec4 vTw;
in vec3 vSun;
in vec3 vSky;
in vec3 vL0;
void main() {
  if (fxCut()) discard;
  float h = vTo.x, a = vTo.y * 6.2831853 + vTw.x * (1.4 - h);
  float bands = 0.5 + 0.5 * sin(a * 3.0 + h * 22.0 + vTw.y * 10.0);
  float n = fxNoise3(vec3(cos(a) * 2.0, sin(a) * 2.0, h * 9.0 - uFxClock * 0.7 + vTw.y * 4.0));
  float dens = (0.3 + 0.7 * vTo.z) * (0.35 + 0.65 * mix(n, bands, 0.45));
  dens *= smoothstep(0.0, 0.04, h) * (1.0 - smoothstep(0.75, 1.0, h));
  float alpha = clamp(dens * vTo.w, 0.0, 1.0);
  if (alpha < 0.004) discard;
  fragColor = vec4(vSun * vTw.z * (0.7 + 0.5 * n) + vSky + vL0, alpha);
}`,
};

// the black hole: its core (black, writes depth), the ring of light round it, its disc
const HOLE_U = /* glsl */`
uniform vec4 uBhA[${FX_MAX.blackHole}];   // its middle from the camera; the black core's radius (m)
uniform vec4 uBhB[${FX_MAX.blackHole}];   // its disc's axis; the disc's outer radius (m)
uniform vec4 uBhC[${FX_MAX.blackHole}];   // the disc's colour (radiance); alpha
uniform vec4 uBhD[${FX_MAX.blackHole}];   // x its spin (rad/s), y seed, z how bright its ring
`;
const HOLE_CORE = {
  vert: /* glsl */`${HOLE_U}
out vec3 vQ;        // xy on the quad (core radii), z alpha
void main() {
  int i = gl_InstanceID;
  vec4 A = uBhA[i];
  vQ = vec3(0.0);
  if (uBhC[i].w <= 0.0 || A.w <= 0.0) FX_OUT
  vec3 p = A.xyz + (fxCamX() * position.x + fxCamY() * position.y) * (A.w * 1.05);
  gl_Position = projectionMatrix * viewMatrix * vec4(fxPull(p), 1.0);
  vQ = vec3(position.xy * 1.05, uBhC[i].w);
}`,
  frag: /* glsl */`
in vec3 vQ;
void main() {
  if (fxCut()) discard;
  float r = length(vQ.xy);
  if (r >= 1.0) discard;
  fragColor = vec4(0.0, 0.0, 0.0, (1.0 - smoothstep(0.95, 1.0, r)) * vQ.z);
}`,
};
const HOLE_RING = {
  vert: /* glsl */`${HOLE_U}
out vec4 vQ;        // xy on the quad (core radii), zw the disc's axis on screen
out vec3 vCol;
void main() {
  int i = gl_InstanceID;
  vec4 A = uBhA[i], B = uBhB[i], C = uBhC[i];
  vQ = vec4(0.0); vCol = vec3(0.0);
  if (C.w <= 0.0 || A.w <= 0.0) FX_OUT
  vec3 cx = fxCamX(), cy = fxCamY();
  vec3 p = A.xyz + (cx * position.x + cy * position.y) * (A.w * 1.6);
  vec4 clip = projectionMatrix * viewMatrix * vec4(fxPull(p), 1.0);
  gl_Position = clip;
  vec2 ax = vec2(dot(B.xyz, cx), dot(B.xyz, cy));
  vQ = vec4(position.xy * 1.6, length(ax) > 1e-4 ? normalize(ax) : vec2(0.0, 1.0));
  vCol = C.rgb * uBhD[i].z * C.w * fxAir(A.xyz, clip) * uExposure;
}`,
  frag: /* glsl */`
in vec4 vQ;
in vec3 vCol;
void main() {
  if (fxCut()) discard;
  float r = length(vQ.xy);
  if (r >= 1.6 || r < 0.9) discard;
  // (the disc's far side, bent over the top and under the bottom of the core: brightest across the disc's line)
  float across = abs(dot(vQ.xy / r, vQ.zw));
  float d1 = (r - 1.06) / 0.04, d2 = (r - 1.22) / 0.14;
  float ring = exp(-d1 * d1) + 0.35 * exp(-d2 * d2) * (0.3 + 0.7 * across);
  fragColor = vec4(fxClamp(vCol * ring * (0.45 + 0.55 * across)), 0.0);
}`,
};
const HOLE_DISC = {
  vert: /* glsl */`${HOLE_U}
out vec4 vDisc;     // x out across the disc (0..1), y round (0..1), z the light of the side coming at the eye, w alpha
out vec2 vSpin;     // how far it has turned (rad), seed
out vec3 vCol;
void main() {
  int i = gl_InstanceID;
  vec4 A = uBhA[i], B = uBhB[i], C = uBhC[i], D = uBhD[i];
  vDisc = vec4(0.0); vSpin = vec2(0.0); vCol = vec3(0.0);
  if (C.w <= 0.0 || B.w <= A.w) FX_OUT
  vec3 N = normalize(B.xyz), e1 = fxOther(N), e2 = cross(N, e1);
  float a = position.y * 6.2831853, rr = mix(A.w * 1.5, B.w, pow(position.x, 1.3));
  vec3 rd = e1 * cos(a) + e2 * sin(a);
  vec3 p = A.xyz + rd * rr;
  vec4 clip = projectionMatrix * viewMatrix * vec4(fxPull(p), 1.0);
  gl_Position = clip;
  float beam = 1.0 + 0.7 * dot(cross(N, rd), -normalize(p));
  vDisc = vec4(position.x, position.y, beam, C.w);
  vSpin = vec2(D.x * uFxClock, D.y);
  vCol = C.rgb * fxAir(p, clip) * uExposure;
}`,
  frag: /* glsl */`
in vec4 vDisc;
in vec2 vSpin;
in vec3 vCol;
void main() {
  if (fxCut()) discard;
  float x = vDisc.x;
  // (the inner disc turns faster)
  float aa = vDisc.y * 6.2831853 - vSpin.x / pow(0.3 + x, 1.5);
  float n = fxNoise3(vec3(cos(aa) * 3.0, sin(aa) * 3.0, x * 9.0 + vSpin.y * 5.0));
  float streaks = 0.5 + 0.5 * sin(aa * 2.0 + x * 40.0 + n * 3.0);
  float hot = pow(max(1.0 - x, 0.0), 2.2);
  vec3 ramp = mix(vec3(0.55, 0.25, 1.0), vec3(1.6, 1.4, 2.2), hot);
  float edge = smoothstep(0.0, 0.08, x) * (1.0 - smoothstep(0.75, 1.0, x));
  vec3 c = vCol * ramp * (0.25 + 0.75 * mix(n, streaks, 0.5)) * edge * (0.3 + 1.7 * hot) * vDisc.z * vDisc.w;
  fragColor = vec4(fxClamp(c), 0.0);
}`,
};

// the spectral swords (instanced; the colossal sword is one of them, with an aura of its own)
const SWORDS = {
  vert: /* glsl */`
in vec4 iS0;        // the guard (where the blade meets the hilt) from the pool's anchor; the sword's length (m)
in vec4 iS1;        // the way the blade points; alpha
in vec4 iS2;        // the blade's face (its normal); its width, times the drawn sword's (1: a sword's own)
in vec4 iS3;        // its colour (radiance); seed
in vec2 aSw;        // the template: x which part (0 blade, 1 guard, 2 grip, 3 pommel), y how much of an edge
uniform vec3 uSwAnchor;   // the pool's anchor from the camera
out vec4 vSw;       // x along the sword (0 the guard, 0.8 the tip), y edge, z |N.V|, w alpha
out vec4 vSc;       // its colour, and which part
void main() {
  float L = iS0.w, al = iS1.w;
  vSw = vec4(0.0); vSc = vec4(0.0);
  if (L <= 0.0 || al <= 0.0) FX_OUT
  vec3 X = length(iS1.xyz) > 1e-6 ? normalize(iS1.xyz) : vec3(0.0, 0.0, 1.0), Z = iS2.xyz - X * dot(iS2.xyz, X);
  Z = length(Z) > 1e-4 ? normalize(Z) : fxOther(X);
  vec3 Y = cross(Z, X);
  float W = L * max(iS2.w, 0.01);
  vec3 p = uSwAnchor + iS0.xyz + X * (position.x * L) + Y * (position.y * W) + Z * (position.z * W);
  vec3 n = normalize(X * (normal.x / L) + Y * (normal.y / W) + Z * (normal.z / W));
  vec4 clip = projectionMatrix * viewMatrix * vec4(fxPull(p), 1.0);
  gl_Position = clip;
  vSw = vec4(position.x + iS3.w, aSw.y, abs(dot(n, normalize(p))), al);
  vSc = vec4(iS3.rgb * fxAir(p, clip) * uExposure, aSw.x);
}`,
  frag: /* glsl */`
uniform vec3 uSwEdge;     // the edge's tint (cyan on white gold)
in vec4 vSw;
in vec4 vSc;
void main() {
  if (fxCut()) discard;
  float rim = (1.0 - vSw.z) * (1.0 - vSw.z);
  float sw = (fract(vSw.x * 0.9 - uFxClock * 0.8) - 0.5) * 9.0;
  float sweep = exp(-sw * sw);
  float blade = 1.0 - step(0.5, vSc.w);
  vec3 c = vSc.rgb * (blade * (0.3 + 0.6 * sweep) + (1.0 - blade) * 0.3) + vSc.rgb * uSwEdge * (blade * (1.2 * vSw.y + 0.9 * rim) + (1.0 - blade) * 0.4 * rim);
  fragColor = vec4(fxClamp(c * vSw.w), 0.0);
}`,
};

// a ribbon of glow along a line (the colossal sword's aura, the falling star's trail)
const RIBBON_U = (n) => /* glsl */`
uniform vec4 uRbA[${n}];   // its start from the camera; its length (m)
uniform vec4 uRbB[${n}];   // its direction; its half width at the start (m)
uniform vec4 uRbC[${n}];   // its colour (radiance); alpha
uniform vec4 uRbD[${n}];   // x its half width at the end (share of the start's), y kind (0 aura, 1 fire trail), z heat, w seed
`;
const RIBBON = {
  vert: (n) => /* glsl */`${RIBBON_U(n)}
out vec4 vRb;       // x along (0 .. 1), y across (-1..1), z kind, w alpha
out vec4 vRc;       // its colour, heat
void main() {
  int i = gl_InstanceID;
  vec4 A = uRbA[i], B = uRbB[i], C = uRbC[i], D = uRbD[i];
  vRb = vec4(0.0); vRc = vec4(0.0);
  if (C.w <= 0.0 || A.w <= 0.0) FX_OUT
  float s = position.x, sd = position.y;
  vec3 p = A.xyz + B.xyz * (s * A.w);
  float w = B.w * mix(1.0, D.x, pow(s, 0.6));
  w = max(w, 0.75 * uFxPix * length(p));
  p += fxAcross(p, B.xyz) * (sd * w);
  vec4 clip = projectionMatrix * viewMatrix * vec4(fxPull(p), 1.0);
  gl_Position = clip;
  vRb = vec4(s, sd, D.y, C.w);
  vRc = vec4(C.rgb * fxAir(p, clip) * uExposure, D.z);
}`,
  frag: /* glsl */`
in vec4 vRb;
in vec4 vRc;
void main() {
  if (fxCut()) discard;
  float s = vRb.x, across = abs(vRb.y);
  vec3 c;
  if (vRb.z < 0.5) {
    // an aura: soft across, faint at both ends, slowly breathing
    float k = exp(-3.5 * across * across) * smoothstep(0.0, 0.08, s) * (1.0 - smoothstep(0.85, 1.0, s));
    c = vRc.rgb * k * (0.75 + 0.25 * sin(uFxClock * 2.3 + s * 9.0));
  } else {
    // a trail of fire: white at the head, through orange to red, torn as it goes
    float core = exp(-4.0 * across * across);
    float n = fxNoise(vec2(s * 30.0 - uFxClock * 20.0, vRb.y * 2.0));
    c = vRc.rgb * fxFire(vRc.w * (1.0 - s) * 0.9 + 0.1) * pow(max(1.0 - s, 0.0), 1.3) * core * (0.7 + 0.5 * n);
  }
  fragColor = vec4(fxClamp(c * vRb.w), 0.0);
}`,
};

const DOME = {
  vert: /* glsl */`
uniform vec4 uDmA[${FX_MAX.dome}];   // its middle from the camera; radius (m)
uniform vec4 uDmB[${FX_MAX.dome}];   // its colour (radiance); alpha
uniform vec4 uDmC[${FX_MAX.dome}];   // up at its middle; seed
out vec3 vP;        // the place on the unit sphere
out vec3 vRel;
out vec3 vCol;
out vec3 vUp;
out vec2 vDm;       // alpha, seed
void main() {
  int i = gl_InstanceID;
  vec4 A = uDmA[i], B = uDmB[i], C = uDmC[i];
  vP = vec3(0.0); vRel = vec3(0.0); vCol = vec3(0.0); vUp = vec3(0.0, 0.0, 1.0); vDm = vec2(0.0);
  if (B.w <= 0.0 || A.w <= 0.0) FX_OUT
  vec3 p = A.xyz + position * A.w;
  vec4 clip = projectionMatrix * viewMatrix * vec4(fxPull(p), 1.0);
  gl_Position = clip;
  vP = position; vRel = p; vUp = C.xyz;
  vCol = B.rgb * fxAir(p, clip) * uExposure;
  vDm = vec2(B.w, C.w);
}`,
  frag: /* glsl */`
in vec3 vP;
in vec3 vRel;
in vec3 vCol;
in vec3 vUp;
in vec2 vDm;
void main() {
  if (fxCut()) discard;
  vec3 N = normalize(vP), V = normalize(vRel);
  float rim = pow(max(1.0 - abs(dot(N, V)), 0.0), 3.0);
  vec3 e = fxOther(vUp), nn = cross(vUp, e);
  float lat = asin(clamp(dot(N, vUp), -1.0, 1.0)) * 5.7296, lon = atan(dot(N, nn), dot(N, e)) * 3.8197;
  // (a lattice of sword light: meridians, parallels and two families of spirals crossing them)
  float wl = min(fwidth(lon), 0.3), wa = min(fwidth(lat), 0.3);
  float g = max(fxGrid(lon, wl), fxGrid(lat, wa));
  float d1 = lon * 0.5 + lat, d2 = lon * 0.5 - lat;
  g = max(g, 0.6 * max(fxGrid(d1, min(fwidth(d1), 0.3)), fxGrid(d2, min(fwidth(d2), 0.3))));
  float shimmer = 0.6 + 0.4 * sin(uFxClock * 3.0 + lat * 2.0 + vDm.y * 10.0);
  // (the lattice is the dome seen from inside it; its rim, the dome seen from without)
  vec3 c = vCol * (0.05 + 0.9 * rim + g * (0.3 + 0.45 * shimmer)) * vDm.x;
  fragColor = vec4(fxClamp(c), 0.0);
}`,
};

const RING = {
  vert: /* glsl */`
uniform vec4 uRgA[${FX_MAX.ring}];   // its middle (on the ground) from the camera; radius (m)
uniform vec4 uRgB[${FX_MAX.ring}];   // up there; the band's height (m)
uniform vec4 uRgC[${FX_MAX.ring}];   // its colour (radiance, or the dust's albedo); alpha
uniform vec4 uRgD[${FX_MAX.ring}];   // east there; w 0 a ring of light, 1 a wall of dust
uniform vec4 uRgH[${FX_MAX.ring * RING_SAMPLES / 4}];   // the ground's height round each ring, over the plane through its middle (m), ${RING_SAMPLES} a ring
out vec4 vRg;       // x round (0..1), y up the band (-1 under the ground .. 1), z alpha, w seed
out vec3 vCol;
out vec3 vSky;
out vec3 vL0;
void main() {
  int i = gl_InstanceID;
  vec4 A = uRgA[i], B = uRgB[i], C = uRgC[i], D = uRgD[i];
  vRg = vec4(0.0); vCol = vec3(0.0); vSky = vec3(0.0); vL0 = vec3(0.0);
#ifdef RING_DUST
  if (D.w < 0.5) FX_OUT
#else
  if (D.w > 0.5) FX_OUT
#endif
  if (C.w <= 0.0 || A.w <= 0.0) FX_OUT
  float a01 = position.x, v = position.y, a = a01 * 6.2831853;
  vec3 up = B.xyz, e = D.xyz, nth = cross(up, e);
  vec3 hd = e * cos(a) + nth * sin(a);
  // (the ground round it, between its two nearest samples; in floats: no int division)
  float f = a01 * ${RING_SAMPLES}.0, f0 = floor(f), fr = f - f0;
  f0 = mod(f0, ${RING_SAMPLES}.0);
  float f1 = mod(f0 + 1.0, ${RING_SAMPLES}.0), base = float(i) * ${RING_SAMPLES / 4}.0;
  float q0 = floor(f0 / 4.0 + 0.01), q1 = floor(f1 / 4.0 + 0.01);
  float hg = mix(fxPick4(uRgH[int(base + q0)], f0 - 4.0 * q0), fxPick4(uRgH[int(base + q1)], f1 - 4.0 * q1), fr);
  float y = v < 0.0 ? hg - 0.6 * B.w - 4.0 : hg + v * B.w;
  vec3 p = A.xyz + hd * A.w + up * y;
  vec4 clip = projectionMatrix * viewMatrix * vec4(fxPull(p), 1.0);
  gl_Position = clip;
  vRg = vec4(a01, v, C.w, float(i) * 0.37);
#ifdef RING_DUST
  vec3 planetPos = uCamPlanetPos + p, upp = normalize(planetPos);
  vec3 T = vec3(1.0), L0 = vec3(0.0), Lg = vec3(0.0);
  if (length(uCamPlanetPos) * 0.001 <= uRTop) hazeAffine(p, clip.xy / max(abs(clip.w), 1e-6) * 0.5 + 0.5, T, L0, Lg);
  vCol = C.rgb * directSun(planetPos) * T * (uExposure / PI) * (0.4 + 0.6 * max(dot(hd, uSunDir), 0.0));
  vSky = C.rgb * (skyLight(upp, upp) + powerLight(p, upp)) * T * (uExposure / PI);
  vL0 = L0 * uExposure;
#else
  vCol = C.rgb * fxAir(p, clip) * uExposure;
#endif
}`,
  frag: /* glsl */`
in vec4 vRg;
in vec3 vCol;
in vec3 vSky;
in vec3 vL0;
void main() {
  if (fxCut()) discard;
  float v = vRg.y;
  float n = fxNoise(vec2(vRg.x * 120.0, v * 1.5 - uFxClock * 2.0 + vRg.w * 7.0));
  float prof = v < 0.0 ? 1.0 : exp(-2.6 * v) * (1.0 - smoothstep(0.7, 1.0, v));
#ifdef RING_DUST
  float alpha = clamp(prof * (0.25 + 0.75 * n) * vRg.z * 0.85, 0.0, 1.0);
  if (alpha < 0.004) discard;
  fragColor = vec4(vCol * (0.6 + 0.5 * n) + vSky + vL0, alpha);
#else
  fragColor = vec4(fxClamp(vCol * prof * (0.45 + 0.8 * n) * vRg.z), 0.0);
#endif
}`,
};

const METEOR = {
  vert: /* glsl */`
uniform vec4 uMtA[${FX_MAX.meteor}];   // its middle from the camera; radius (m)
uniform vec4 uMtB[${FX_MAX.meteor}];   // the way it falls; heat (0..1)
uniform vec4 uMtC[${FX_MAX.meteor}];   // x how far it has turned (rad), y seed, w alpha
out vec3 vN;
out vec3 vLoc;
out vec4 vMt;       // the way it falls (for which face burns), heat
out vec3 vSun;
out vec3 vSky;
void main() {
  int i = gl_InstanceID;
  vec4 A = uMtA[i], B = uMtB[i], C = uMtC[i];
  vN = vec3(0.0, 0.0, 1.0); vLoc = vec3(0.0); vMt = vec4(0.0); vSun = vec3(0.0); vSky = vec3(0.0);
  if (C.w <= 0.0 || A.w <= 0.0) FX_OUT
  // (it tumbles about an axis across its fall)
  vec3 k = fxOther(B.xyz);
  float ca = cos(C.x), sa = sin(C.x);
  vec3 q = position * ca + cross(k, position) * sa + k * dot(k, position) * (1.0 - ca);
  vec3 nq = normal * ca + cross(k, normal) * sa + k * dot(k, normal) * (1.0 - ca);
  vec3 p = A.xyz + q * A.w;
  vec4 clip = projectionMatrix * viewMatrix * vec4(fxPull(p), 1.0);
  gl_Position = clip;
  vec3 planetPos = uCamPlanetPos + p, upp = normalize(planetPos);
  vec3 T = fxAir(p, clip);
  vN = nq; vLoc = position * (3.0 + C.y);
  vMt = vec4(B.xyz, B.w);
  vSun = directSun(planetPos) * T * (uExposure / PI);
  vSky = (skyLight(upp, upp) + powerLight(p, upp)) * T * (uExposure / PI);
}`,
  frag: /* glsl */`
uniform vec3 uSunDir;
uniform float uExposure;
in vec3 vN;
in vec3 vLoc;
in vec4 vMt;
in vec3 vSun;
in vec3 vSky;
void main() {
  if (fxCut()) discard;
  vec3 N = normalize(vN);
  // (dark rock, glowing in its cracks, white-hot on the face it falls on)
  float cracks = smoothstep(0.52, 0.6, fxNoise3(vLoc)) + 0.5 * smoothstep(0.6, 0.7, fxNoise3(vLoc * 2.3 + 4.0));
  float front = max(dot(N, vMt.xyz), 0.0);
  vec3 glow = fxFire(vMt.w * (0.35 + 0.65 * front) + 0.15 * cracks) * (cracks + front * front * 2.0) * vMt.w;
  vec3 col = vec3(0.08, 0.07, 0.065) * (vSun * max(dot(N, uSunDir), 0.0) * 3.14159 + vSky) + glow * uExposure;
  fragColor = vec4(fxClamp(col), 1.0);
}`,
};

const SKYLINE = {
  vert: /* glsl */`
uniform vec4 uSlA[${FX_MAX.skyLine}];   // one end from the camera; its distance from the world's middle (m)
uniform vec4 uSlB[${FX_MAX.skyLine}];   // the other end; its distance
uniform vec4 uSlC[${FX_MAX.skyLine}];   // its colour (radiance); half width (m)
out vec2 vSl;       // along (0..1), across (-1..1)
out vec3 vCol;
void main() {
  int i = gl_InstanceID;
  vec4 A = uSlA[i], B = uSlB[i], C = uSlC[i];
  vSl = vec2(0.0); vCol = vec3(0.0);
  if (C.w <= 0.0 || dot(C.rgb, vec3(1.0)) <= 0.0) FX_OUT
  float s = position.x;
  // (along the great circle at the ends' heights, not along the chord: 64 km of it is 2 km of curve on a small world)
  vec3 p = mix(A.xyz, B.xyz, s);
  vec3 pp = uCamPlanetPos + p;
  p += normalize(pp) * (mix(A.w, B.w, s) - length(pp));
  float w = max(C.w, 1.25 * uFxPix * length(p));
  p += fxAcross(p, normalize(B.xyz - A.xyz)) * (position.y * w);
  vec4 clip = projectionMatrix * viewMatrix * vec4(fxPull(p), 1.0);
  gl_Position = clip;
  vSl = position.xy;
  vCol = C.rgb * fxAir(p, clip) * uExposure;
}`,
  frag: /* glsl */`
in vec2 vSl;
in vec3 vCol;
void main() {
  if (fxCut()) discard;
  float a = abs(vSl.y);
  float k = ((1.0 - smoothstep(0.1, 0.25, a)) + 0.3 * (1.0 - a) * (1.0 - a)) * smoothstep(0.0, 0.03, vSl.x) * (1.0 - smoothstep(0.97, 1.0, vSl.x));
  fragColor = vec4(fxClamp(vCol * k), 0.0);
}`,
};

const MARKER = {
  vert: /* glsl */`
in vec3 aMk;        // x across (-1..1), y along (0..1), z which outline
uniform vec3 uMkRel;      // the marker's anchor from the camera
uniform vec4 uMkCol;      // its colour (radiance); w the pulse
out vec3 vMk;
out vec3 vCol;
void main() {
  vec3 p = uMkRel + position;
  vec4 clip = projectionMatrix * viewMatrix * vec4(fxPull(p), 1.0);
  gl_Position = clip;
  vMk = aMk;
  vCol = uMkCol.rgb * fxAir(p, clip) * uExposure;
}`,
  frag: /* glsl */`
uniform vec4 uMkCol;
in vec3 vMk;
in vec3 vCol;
void main() {
  // (z: 0 an outline, pulsing along; 1 an outline where the ground stands above the surface it shows:
  // solid and bright, the line the blade meets the hill; 2 + f the surface itself, a faint band, brighter
  // near its start (f 0) than its end)
  float k;
  if (vMk.z > 1.5) k = 0.011 * (1.0 - 0.7 * fract(vMk.z)) * (0.85 + 0.15 * uMkCol.w);
  else if (vMk.z > 0.5) k = 1.8 * (1.0 - smoothstep(0.4, 1.0, abs(vMk.x)));
  else {
    k = 1.0 - smoothstep(0.3, 1.0, abs(vMk.x));
    k *= 0.65 + 0.35 * sin(vMk.y * 60.0 - uFxClock * 4.0);
    k *= 0.75 + 0.25 * uMkCol.w;
  }
#ifdef MARK_FAINT
  // (seen through what hides it: an outline faintly; a band as it is, a blade under the canopy must still be read)
  k *= vMk.z > 1.5 ? 1.0 : 0.22;
#endif
  fragColor = vec4(fxClamp(vCol * k), 0.0);
}`,
};

// ---- template meshes

// a grid of (x, y, z) over [0,1] x [0,1] (or the given values), with its index
function grid(xs, ys, z = 0, closeY = false) {
  const pos = [], idx = [];
  for (const y of ys) for (const x of xs) pos.push(x, y, z);
  const nx = xs.length;
  for (let j = 0; j < ys.length - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
    idx.push(a, b, d, a, d, c);
  }
  return { pos, idx };
}
const range = (n, a = 0, b = 1) => Array.from({ length: n }, (_, i) => a + (b - a) * i / (n - 1));
function templateGeo(pos, idx, extra = {}) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  for (const k in extra) g.setAttribute(k, extra[k]);
  if (idx) g.setIndex(idx);
  g.instanceCount = 0;
  return g;
}
const quadGeo = () => templateGeo([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], [0, 1, 2, 0, 2, 3]);

function crescentGeo() {
  // 33 places across the span, 6 rows back along the trail, two sides
  const S = range(33, -1, 1), Rw = range(6, 0, 1), pos = [], idx = [];
  for (let r = 0; r < Rw.length; r++) for (let k = 0; k < S.length; k++) for (const sd of [-1, 1]) pos.push(S[k], Rw[r], sd);
  const row = S.length * 2;
  for (let r = 0; r < Rw.length; r++) for (let k = 0; k < S.length - 1; k++) {
    const a = r * row + k * 2, b = a + 2;
    idx.push(a, b, b + 1, a, b + 1, a + 1);
  }
  // (and between the rows, so that the trail is a surface)
  for (let r = 0; r < Rw.length - 1; r++) for (let k = 0; k < S.length; k++) {
    const a = r * row + k * 2 + 1, b = (r + 1) * row + k * 2 + 1;
    if (k < S.length - 1) idx.push(a, a + 2, b + 2, a, b + 2, b);
  }
  return templateGeo(pos, idx);
}
function ribbonGeo(n) {
  const pos = [], idx = [];
  for (const s of range(n, 0, 1)) pos.push(s, -1, 0, s, 1, 0);
  for (let k = 0; k < n - 1; k++) { const a = 2 * k; idx.push(a, a + 2, a + 3, a, a + 3, a + 1); }
  return templateGeo(pos, idx);
}
function sphereGeo() {
  const s = new THREE.SphereGeometry(1, 48, 24);
  const g = templateGeo(Array.from(s.attributes.position.array), Array.from(s.index.array));
  return g;
}
// The sword (made in code: our own): along +x from the pommel (x -0.2) through the guard (x 0) to
// the tip (x 0.8), the width along y, the thickness along z, in a sword's own proportions; faceted.
export function swordTemplate() {
  const tris = [];          // [x,y,z] x 3, part, edge-ness per corner
  const tri = (a, b, c, part, ea = 0, eb = 0, ec = 0) => tris.push({ v: [a, b, c], part, e: [ea, eb, ec] });
  const quad = (a, b, c, d, part, e) => { tri(a, b, c, part, ...(e ? [e[0], e[1], e[2]] : [])); tri(a, c, d, part, ...(e ? [e[0], e[2], e[3]] : [])); };
  // blade: a flattened diamond, edges at +-y, ridge at +-z, tapering to the tip
  const sec = [[0.0, 0.034, 0.008], [0.36, 0.032, 0.0075], [0.70, 0.028, 0.007]];
  const ring = (x, w, t) => [[x, w, 0], [x, 0, t], [x, -w, 0], [x, 0, -t]];
  const edge = [1, 0, 1, 0];
  for (let k = 0; k < sec.length - 1; k++) {
    const a = ring(...sec[k]), b = ring(...sec[k + 1]);
    for (let j = 0; j < 4; j++) { const j2 = (j + 1) % 4; quad(a[j], b[j], b[j2], a[j2], 0, [edge[j], edge[j], edge[j2], edge[j2]]); }
  }
  { const a = ring(...sec[sec.length - 1]), tip = [0.8, 0, 0]; for (let j = 0; j < 4; j++) { const j2 = (j + 1) % 4; tri(a[j], tip, a[j2], 0, edge[j], 1, edge[j2]); } }
  // a box from lo to hi
  const box = (lo, hi, part) => {
    const [x0, y0, z0] = lo, [x1, y1, z1] = hi, P = (i) => [i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? z1 : z0];
    for (const f of [[0, 2, 6, 4], [1, 5, 7, 3], [0, 4, 5, 1], [2, 3, 7, 6], [0, 1, 3, 2], [4, 6, 7, 5]]) quad(P(f[0]), P(f[1]), P(f[2]), P(f[3]), part);
  };
  box([-0.012, -0.11, -0.018], [0.012, 0.11, 0.018], 1);       // the guard
  box([-0.17, -0.014, -0.012], [-0.012, 0.014, 0.012], 2);     // the grip
  // the pommel: an octahedron
  { const c = [-0.185, 0, 0], r = 0.022, P = [[c[0] + r, 0, 0], [c[0] - r, 0, 0], [c[0], r, 0], [c[0], -r, 0], [c[0], 0, r], [c[0], 0, -r]];
    for (const [a, b, d] of [[0, 2, 4], [2, 1, 4], [1, 3, 4], [3, 0, 4], [2, 0, 5], [1, 2, 5], [3, 1, 5], [0, 3, 5]]) tri(P[a], P[b], P[d], 3); }
  const pos = [], nrm = [], sw = [];
  for (const t of tris) {
    const [a, b, c] = t.v, u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const l = Math.hypot(...n) || 1; n = n.map((x) => x / l);
    for (let k = 0; k < 3; k++) { pos.push(...t.v[k]); nrm.push(...n); sw.push(t.part, t.e[k]); }
  }
  return { pos, nrm, sw, triangles: tris.length };
}
function meteorRockGeo() {
  const ico = new THREE.IcosahedronGeometry(1, 2);
  const p = ico.attributes.position;
  // (a lumpy rock: the same lumps every time)
  const h = (x, y, z) => { const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453; return s - Math.floor(s); };
  const seen = new Map();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), key = `${x.toFixed(4)},${y.toFixed(4)},${z.toFixed(4)}`;
    let r = seen.get(key);
    if (r === undefined) { r = 0.8 + 0.3 * h(x, y, z) + 0.1 * Math.sin(3 * x + 2 * z); seen.set(key, r); }
    p.setXYZ(i, x * r, y * r, z * r);
  }
  ico.computeVertexNormals();
  const g = templateGeo(Array.from(p.array), null, { normal: new THREE.BufferAttribute(new Float32Array(ico.attributes.normal.array), 3) });
  return g;
}

// ---- the families

const SHARED = {
  uEyeCut: { value: new THREE.Vector4(0, 0, 0, 0) },
  uFxClock: { value: 0 }, uFxFar: { value: 1e7 }, uFxPix: { value: 0.001 }, uFxDetail: { value: 1 },
};
const vec4s = (n) => Array.from({ length: n }, () => new THREE.Vector4());

function material(spec, uniforms, { add = true, defines = {}, side = THREE.FrontSide, depthWrite = false, depthTest = true, opaque = false } = {}) {
  const m = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, defines: { ...atmosphereDefines(), ...defines },
    uniforms: { ...lightingUniforms(), ...SHARED, ...uniforms },
    vertexShader: `${FX_VERT}\n${spec.vert}`, fragmentShader: `${FX_FRAG}\n${spec.frag}`,
    transparent: !opaque, depthWrite: opaque || depthWrite, depthTest, side,
  });
  if (!opaque) {
    m.blending = THREE.CustomBlending;
    m.blendSrc = add ? THREE.OneFactor : THREE.SrcAlphaFactor; m.blendDst = add ? THREE.OneFactor : THREE.OneMinusSrcAlphaFactor;
    m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor;        // (the picture's alpha, the meter's mask, left alone)
  }
  return m;
}
function mesh(geo, mat, order, name) {
  const m = new THREE.Mesh(geo, mat);
  m.frustumCulled = false; m.visible = false; m.renderOrder = order; m.name = `powers-${name}`;
  return m;
}

// A handle: the ability's fields, plus age, alpha, end() and fadeOut(s).
function handle(o, defaults = {}) {
  return {
    alive: true, age: 0, alpha: 1, ...defaults, ...o,
    end() { this.alive = false; },
    fadeOut(s = 0.5) { this.fade = Math.max(1e-3, s); this.fadeAt = this.age; },
  };
}
// how much of a handle is left by its life and its fading
function lifeAlpha(h) {
  let k = h.alpha ?? 1;
  if (h.life) { const left = h.life - h.age; k *= Math.min(1, Math.max(0, left / Math.min(0.5 * h.life, h.fadeEnd ?? 0.6))); }
  if (h.fade) k *= Math.max(0, 1 - (h.age - h.fadeAt) / h.fade);
  if (h.rise) k *= Math.min(1, h.age / h.rise);
  return k;
}
const v3 = (a) => [a[0], a[1], a[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const upAt = (p) => norm(p);
const rgb = (c, k = 1) => [c[0] * k, c[1] * k, c[2] * k];
// a fire's tint: the colour asked for, halfway to white by its brightest channel (the fire's own colours
// already run from white to red; a full orange tint would take its white-hot heart away)
const tintOf = (c) => { if (!c) return [1, 1, 1]; const m = Math.max(c[0], c[1], c[2], 1e-6); return [0.5 + 0.5 * c[0] / m, 0.5 + 0.5 * c[1] / m, 0.5 + 0.5 * c[2] / m]; };

// The top of what lies under a direction d (unit) for the marker, m over the datum: the ground, or the
// water's surface where there is water (the height function already answers the surface there: its
// depth is not added again; it once was, and over the sea the marker floated 600 m up).
export function markerGround(hs, d, wl) { return hs ? hs.height(d[0], d[1], d[2], wl) : 0; }
// A marker's point p ([x, y, z, rSurf]: rSurf the surface's radius there, or none) put where it is
// drawn, dist m from the eye: { d (unit), r (radius drawn at), solid (the ground or the water stands
// above the surface here, at full detail: what the cut takes), surf }. Drawn on the ground as the
// patches there show it (the detail of a few pixels at that distance, at most wlMax), lifted by a few
// pixels; whether the ground rises through the blade is asked at full detail, without the lift.
export function markerPlace(hs, R, p, dist, wlMax) {
  const r = Math.hypot(p[0], p[1], p[2]), d = [p[0] / r, p[1] / r, p[2] / r];
  const surf = p[3] > 0 && p[3] < Infinity, wl = Math.max(1, Math.min(wlMax, 0.002 * dist));
  const h = hs ? markerGround(hs, d, wl) : r - R, lift = 0.4 + 0.004 * dist;
  const hTrue = !surf ? h : !hs ? h : wl > 1.5 ? markerGround(hs, d, 1) : h;
  return { d, r: Math.max(R + h + lift, surf ? p[3] : 0), solid: surf && R + hTrue > p[3], surf };
}

export class PowerFx {
  // app: the App (optional: the sky's slot for strokes, the height function; found on window.__app otherwise)
  constructor(app = null) {
    this.app = app;
    this.clock = 0; this.detail = 1;
    this.hs = null; this.R = 6371000;
    this.cam = [0, 0, 0];
    this.lists = { crescent: [], fireball: [], flame: [], tornado: [], blackHole: [], giant: [], dome: [], ring: [], meteor: [], skyLine: [], swords: [] };
    this.flashes = []; this.shimmers = [];
    this.markerOn = null;
    this.scene = null; this.skySlot = null;
    this.U = {};
    const U = (name, n) => (this.U[name] = { value: vec4s(n) });
    // crescents
    this.crescentMesh = mesh(crescentGeo(), material(CRESCENT, { uCrA: U('uCrA', FX_MAX.crescent), uCrB: U('uCrB', FX_MAX.crescent), uCrC: U('uCrC', FX_MAX.crescent), uCrD: U('uCrD', FX_MAX.crescent), uCrE: U('uCrE', FX_MAX.crescent), uCrF: U('uCrF', FX_MAX.crescent) }, { side: THREE.DoubleSide }), 17, 'crescents');
    // fireballs
    this.fireballMesh = mesh(quadGeo(), material(FIREBALL, { uFbA: U('uFbA', FX_MAX.fireball), uFbB: U('uFbB', FX_MAX.fireball), uFbC: U('uFbC', FX_MAX.fireball) }), 18, 'fireballs');
    // flame streams
    { const gr = grid(range(25), range(21)); this.flameMesh = mesh(templateGeo(gr.pos, gr.idx), material(FLAME, { uFlA: U('uFlA', FX_MAX.flame), uFlB: U('uFlB', FX_MAX.flame), uFlC: U('uFlC', FX_MAX.flame), uFlD: U('uFlD', FX_MAX.flame) }, { side: THREE.DoubleSide }), 16, 'flames'); }
    // tornadoes (lit dust, blended over)
    { const gr = grid(range(29), range(25)); this.tornadoMesh = mesh(templateGeo(gr.pos, gr.idx), material(TORNADO, { uToA: U('uToA', FX_MAX.tornado), uToB: U('uToB', FX_MAX.tornado), uToC: U('uToC', FX_MAX.tornado), uToD: U('uToD', FX_MAX.tornado) }, { add: false, side: THREE.DoubleSide }), 8, 'tornadoes'); }
    // the black hole: core (black, writes depth), its ring, its disc
    {
      const hu = { uBhA: U('uBhA', FX_MAX.blackHole), uBhB: U('uBhB', FX_MAX.blackHole), uBhC: U('uBhC', FX_MAX.blackHole), uBhD: U('uBhD', FX_MAX.blackHole) };
      this.holeCore = mesh(quadGeo(), material(HOLE_CORE, hu, { add: false, depthWrite: true }), 2, 'hole-core');
      this.holeRing = mesh(quadGeo(), material(HOLE_RING, hu), 19, 'hole-ring');
      const gr = grid(range(9), range(65));
      this.holeDisc = mesh(templateGeo(gr.pos, gr.idx), material(HOLE_DISC, hu, { side: THREE.DoubleSide }), 18, 'hole-disc');
    }
    // swords: a pool of instances
    {
      const t = swordTemplate(), n = FX_MAX.swords;
      const geo = new THREE.InstancedBufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(t.pos), 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(t.nrm), 3));
      geo.setAttribute('aSw', new THREE.BufferAttribute(new Float32Array(t.sw), 2));
      this.swordAttrs = {};
      for (const k of ['iS0', 'iS1', 'iS2', 'iS3']) { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); a.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(k, a); this.swordAttrs[k] = a; }
      geo.instanceCount = 0;
      this.swordGeo = geo; this.swordTris = t.triangles;
      this.swordMesh = mesh(geo, material(SWORDS, { uSwAnchor: { value: new THREE.Vector3() }, uSwEdge: { value: new THREE.Vector3(0.55, 1.15, 1.35) } }, { side: THREE.DoubleSide }), 19, 'swords');
      uploadProxy(geo);
      this.swordAnchor = [0, 0, 0]; this.swordAnchored = false;
      this.swordFree = [[0, n]];         // free stretches [start, end)
      this.swordDirty = [Infinity, -1];
      this.swordUsed = 0;
    }
    // ribbons: the colossal sword's aura and the falling star's trail
    { const n = FX_MAX.giant + FX_MAX.meteor; this.ribbonN = n; this.ribbonMesh = mesh(ribbonGeo(25), material({ vert: RIBBON.vert(n), frag: RIBBON.frag }, { uRbA: U('uRbA', n), uRbB: U('uRbB', n), uRbC: U('uRbC', n), uRbD: U('uRbD', n) }, { side: THREE.DoubleSide }), 18, 'ribbons'); }
    // domes
    this.domeMesh = mesh(sphereGeo(), material(DOME, { uDmA: U('uDmA', FX_MAX.dome), uDmB: U('uDmB', FX_MAX.dome), uDmC: U('uDmC', FX_MAX.dome) }, { side: THREE.DoubleSide }), 5, 'domes');
    // rings: of light, and of dust
    {
      const gr = grid(range(97), [-1, 0, 1]);
      const ru = { uRgA: U('uRgA', FX_MAX.ring), uRgB: U('uRgB', FX_MAX.ring), uRgC: U('uRgC', FX_MAX.ring), uRgD: U('uRgD', FX_MAX.ring), uRgH: U('uRgH', FX_MAX.ring * RING_SAMPLES / 4) };
      this.ringMesh = mesh(templateGeo(gr.pos, gr.idx), material(RING, ru, { side: THREE.DoubleSide }), 15, 'rings');
      this.dustRingMesh = mesh(templateGeo(gr.pos, gr.idx), material(RING, ru, { add: false, side: THREE.DoubleSide, defines: { RING_DUST: 1 } }), 9, 'dust-rings');
    }
    // falling stars
    this.meteorMesh = mesh(meteorRockGeo(), material(METEOR, { uMtA: U('uMtA', FX_MAX.meteor), uMtB: U('uMtB', FX_MAX.meteor), uMtC: U('uMtC', FX_MAX.meteor) }, { opaque: true }), 3, 'meteors');
    // lines of light across the sky (the sky's slot for strokes)
    this.skyLineMesh = mesh(ribbonGeo(49), material(SKYLINE, { uSlA: U('uSlA', FX_MAX.skyLine), uSlB: U('uSlB', FX_MAX.skyLine), uSlC: U('uSlC', FX_MAX.skyLine) }, { side: THREE.DoubleSide }), 0, 'sky-lines');
    // (a twin never drawn, in the powers' scene: App.precompile makes the scene's shaders at frame 3,
    // and the sky's slot may not be made then; the twin has the same material, so the same program)
    this.skyLineTwin = new THREE.Mesh(this.skyLineMesh.geometry, this.skyLineMesh.material);
    this.skyLineTwin.visible = false; this.skyLineTwin.frustumCulled = false;
    // the marker on the ground: its outline drawn over the ground, and faintly through what hides it
    {
      const geo = new THREE.BufferGeometry(), n = MARK_POINTS * 2;
      this.markPos = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
      this.markAttr = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('position', this.markPos); geo.setAttribute('aMk', this.markAttr);
      // (the strips between the outline's points: the same for every outline, filled once. The upload
      // stand-in hands over a geometry's attributes and not its index, which three sends at the draw
      // itself, inside the picture: flagged at each new outline, it went up almost every frame of a
      // charge. A shorter outline draws fewer of them, by the draw range.)
      const idx = new Uint16Array((MARK_POINTS - 1) * 6);
      for (let k = 0; k < MARK_POINTS - 1; k++) { const a = 2 * k, o = k * 6; idx[o] = a; idx[o + 1] = a + 2; idx[o + 2] = a + 3; idx[o + 3] = a; idx[o + 4] = a + 3; idx[o + 5] = a + 1; }
      geo.setIndex(new THREE.BufferAttribute(idx, 1));
      geo.setDrawRange(0, 0);
      this.markGeo = geo;
      const mu = { uMkRel: { value: new THREE.Vector3() }, uMkCol: { value: new THREE.Vector4() } };
      // (both faces: a band seen from under it, or wound the other way, is still drawn)
      this.markMesh = mesh(geo, material(MARKER, mu, { side: THREE.DoubleSide }), 21, 'marker');
      this.markFaint = mesh(geo, material(MARKER, mu, { depthTest: false, side: THREE.DoubleSide, defines: { MARK_FAINT: 1 } }), 22, 'marker-faint');
      this.markU = mu;
      uploadProxy(geo);
      this.markKey = ''; this.markAnchor = [0, 0, 0];
    }
    this.meshes = [this.holeCore, this.meteorMesh, this.domeMesh, this.tornadoMesh, this.dustRingMesh, this.ringMesh, this.flameMesh, this.crescentMesh, this.fireballMesh, this.holeDisc, this.ribbonMesh, this.holeRing, this.swordMesh, this.markMesh, this.markFaint];
    this._lensTmp = { u: 0, v: 0, r: 0, d: 0 };
    this._best = { u: 0, v: 0, r: 0, d: 0, k: 0, s: 0 }; this._heat = { u: 0, v: 0, r: 0, d: 0, k: 0, s: 0 }; this._mid = [0, 0, 0]; this._col = [0, 0, 0];
  }

  get _app() { return this.app || (typeof window !== 'undefined' ? window.__app : null) || null; }

  setWorld(world, hs) { this.hs = hs || null; this.R = world?.radius ?? this.R; this.clear(); }

  // ---- the shapes (each returns a handle; see the file's head)

  _add(list, h, max) {
    const L = this.lists[list];
    while (L.length >= max) this._drop(list, L.shift());
    L.push(h);
    return h;
  }
  // a handle let go, with what it holds (its swords' slots, a falling star's fireball)
  _drop(list, h) {
    h.alive = false;
    if (h._dropped) return;
    h._dropped = true;
    if (list === 'swords') this._swordGive(h.start, h.count);
    if (list === 'giant') this._swordGive(h.slot, 1);
    if (list === 'meteor' && h.head) h.head.end();
  }

  // { from, dir (unit), up (unit: the crescent's plane is dir x up), span m, colour, glow, thickness m }
  // and: speed (m/s: it flies along dir by itself), range (m: then it ends), life (s), trail (m: how far
  // its smear reaches back; default a third of its span), bow (how far its middle leads its tips, a share
  // of the half span; 0.35), edge: [r,g,b] (its edge's colour; default its own), streak (0 smooth .. 1 the
  // wind's streaks; default 1 when it is pale jade, else 0). Move it with .at; .alpha, .span, .thickness.
  crescent(o) {
    const h = handle(o, { glow: 3, thickness: Math.max(0.5, (o.span || 10) * 0.04), bow: 0.35, travelled: 0 });
    h.at = v3(o.at || o.from); h.dir = norm(o.dir || [1, 0, 0]); h.up = norm(o.up || upAt(h.at));
    h.colour = o.colour || [0.62, 0.95, 0.82];
    if (h.trail === undefined) h.trail = (h.span || 10) / 3;
    if (h.streak === undefined) h.streak = h.colour[0] < h.colour[1] ? 1 : 0;
    return this._add('crescent', h, FX_MAX.crescent);
  }
  // { at, radius, colour (tint; default the fire's own), glow } and heat (1 white-hot .. 0), corona (radii of glow round it), life: .at, .radius
  fireball(o) {
    const h = handle(o, { radius: 2, glow: 1, heat: 0.85, corona: 0.6 });
    h.at = v3(o.at); h.colour = tintOf(o.colour); h.seed = this._seed();
    return this._add('fireball', h, FX_MAX.fireball);
  }
  // { from, dir, reach, half (rad), colour }: a held stream of flame; .from, .dir, .reach
  flame(o) {
    const h = handle(o, { reach: 20, half: 0.15, glow: 1, sway: 1 });
    h.from = v3(o.from); h.dir = norm(o.dir); h.colour = tintOf(o.colour); h.seed = this._seed();
    return this._add('flame', h, FX_MAX.flame);
  }
  // { at (ground), radius, height, spin (rad/s), colour (the dust's albedo) }: .at, .radius, .height
  tornado(o) {
    const h = handle(o, { radius: 10, height: 1200, spin: 2.5, rise: 1.2 });
    h.at = v3(o.at); h.colour = o.colour || [0.34, 0.31, 0.27]; h.seed = this._seed();
    return this._add('tornado', h, FX_MAX.tornado);
  }
  // { at, radius (the black core), disc (m: the bright disc's reach) } and colour, glow, spin, tilt
  // ([x,y,z]: the disc's axis; default the local up leant by a fifth); also asks the last pass to bend
  // the light round it: .at, .radius, .disc
  blackHole(o) {
    const h = handle(o, { radius: 10, glow: 2.2, spin: 1.6, ring: 1 });
    h.at = v3(o.at); h.disc = o.disc ?? h.radius * 6; h.colour = o.colour || [0.75, 0.45, 1.0]; h.seed = this._seed();
    if (!o.tilt) { const u = upAt(h.at), e = norm(cross(u, Math.abs(u[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])); h.tilt = norm([u[0] + 0.45 * e[0], u[1] + 0.45 * e[1], u[2] + 0.45 * e[2]]); }
    return this._add('blackHole', h, FX_MAX.blackHole);
  }
  // { count, colour, glow, width? }: n spectral swords; set each with .set(i, pos [x,y,z] (the guard),
  // dir (unit, the tip's way), up (the blade's face), length m, alpha). .count: how many it was given
  // (fewer when the pool of 1024 is short).
  swords(o) {
    if (!this.lists.swords.length && !this.lists.giant.length) this.swordAnchored = false;
    const want = Math.max(0, Math.min(FX_MAX.swords, o.count | 0));
    const start = this._swordTake(want), count = start < 0 ? 0 : want;
    const fx = this, A = this.swordAttrs;
    const h = handle(o, { glow: 2.5, width: 1 });
    h.count = count; h.start = start; h.colour = o.colour || [1, 0.92, 0.7];
    h.set = function (i, pos, dir, up, length, alpha = 1) {
      if (!this.alive || i < 0 || i >= this.count) return;
      const c = fx._col; c[0] = this.colour[0] * this.glow; c[1] = this.colour[1] * this.glow; c[2] = this.colour[2] * this.glow;
      fx._swordWrite(this.start + i, pos, dir, up, length, alpha * (this.alpha ?? 1), this.width, c, (this.start + i) * 0.137);
    };
    if (count) this._add('swords', h, 64);
    else h.alive = false;
    return h;
  }
  // { at (the guard), dir (blade's tip), up (its face), length m, width m, colour, glow } and aura (0..1):
  // the colossal sword, with a glow round it; .at, .dir, .alpha, .length, .width
  giantSword(o) {
    const h = handle(o, { length: 2000, width: 60, glow: 3, aura: 1 });
    h.at = v3(o.at); h.dir = norm(o.dir); h.up = norm(o.up || cross(h.dir, upAt(h.at)).map((x) => x || 0.001));
    h.colour = o.colour || [1, 0.92, 0.7];
    if (!this.lists.swords.length && !this.lists.giant.length) this.swordAnchored = false;
    h.slot = this._swordTake(1);
    if (h.slot < 0) { h.alive = false; return h; }
    return this._add('giant', h, FX_MAX.giant);
  }
  // { at, radius, colour, glow } and up: a dome of light; .radius, .alpha
  dome(o) {
    const h = handle(o, { radius: 300, glow: 1.6 });
    h.at = v3(o.at); h.up = norm(o.up || upAt(h.at)); h.colour = o.colour || [1, 0.92, 0.7]; h.seed = this._seed();
    return this._add('dome', h, FX_MAX.dome);
  }
  // { at (ground), up, radius, width, colour, glow, speed (m/s) } and life (s), maxRadius (m: then it
  // fades out), dust (true: a lit wall of dust in place of light; colour is then its albedo), drape
  // (false: a flat ring, over water or in the air): a ring racing out; .radius
  ring(o) {
    const h = handle(o, { radius: 1, width: 10, glow: 2, speed: 0, drape: true });
    h.at = v3(o.at); h.up = norm(o.up || upAt(h.at)); h.colour = o.colour || (o.dust ? [0.3, 0.27, 0.22] : [1, 1, 1]);
    h.heights = new Float32Array(RING_SAMPLES); h.drapeR = -1; h.drapeT = -1;
    const e = cross([0, 0, 1], h.up); h.east = Math.hypot(...e) < 1e-6 ? [1, 0, 0] : norm(e);
    return this._add('ring', h, FX_MAX.ring);
  }
  // { from, to, radius, colour }: a falling burning rock, with its trail and a fireball round its head.
  // Move it with .at, or give speed (m/s) or duration (s) and it falls by itself (.arrived when it is at
  // `to`, and onArrive() is called once).
  meteor(o) {
    const h = handle(o, { radius: 20, glow: 1, heat: 1, trail: null });
    h.from = v3(o.from); h.to = v3(o.to); h.at = v3(o.at || o.from); h.colour = o.colour || [1, 1, 1]; h.seed = this._seed();
    h.dir = norm(sub(h.to, h.from)); h.arrived = false; h.spin = 0;
    h.head = this.fireball({ at: h.at, radius: h.radius * 2.2, heat: 1, corona: 1.4, colour: h.colour, glow: h.glow });
    return this._add('meteor', h, FX_MAX.meteor);
  }
  // { a, b, width, colour, glow, life }: a line of light across the sky, fading over its life
  skyLine(o) {
    const h = handle(o, { width: 30, glow: 4, life: 6, fadeEnd: 1e9 });
    h.a = v3(o.a); h.b = v3(o.b); h.colour = o.colour || [1, 0.95, 0.85];
    return this._add('skyLine', h, FX_MAX.skyLine);
  }
  // A blinding flash over the whole picture (the last pass): { colour, power (1: a bright grey over
  // everything), life (s), at?, reach? (m: fainter with the camera's distance) }
  flash(o) { this.flashes.push({ colour: [1, 0.97, 0.9], power: 1, life: 0.35, age: 0, ...o }); if (this.flashes.length > 8) this.flashes.shift(); }
  // Heat shaking the air (the last pass): { at, radius (m), strength (0.002: a fire's), life (s) }
  shimmer(o) { this.shimmers.push({ strength: 0.002, life: 1, age: 0, ...o, at: v3(o.at) }); if (this.shimmers.length > 8) this.shimmers.shift(); }

  // The ground marker while charging: { kind: 'ring'|'cone'|'strip'|'line'|'dome', at, up, dir, size, colour } or null.
  // size is the ability's numbers at the charge reached (powerDefs.size): r, reach, halfAngle (deg) or
  // half (rad), width or span, length, range, burn, crater.
  marker(m) { this.markerOn = m || null; }

  // ---- the sword pool

  _swordTake(n) {
    if (n <= 0) return -1;
    for (let k = 0; k < this.swordFree.length; k++) {
      const [s, e] = this.swordFree[k];
      if (e - s >= n) { this.swordFree[k][0] = s + n; if (s + n === e) this.swordFree.splice(k, 1); this.swordUsed = Math.max(this.swordUsed, s + n); this.swordGeo.instanceCount = this.swordUsed; return s; }
    }
    return -1;
  }
  _swordGive(s, n) {
    if (s < 0 || n <= 0) return;
    const A = this.swordAttrs.iS0.array, B = this.swordAttrs.iS1.array;
    for (let i = s; i < s + n; i++) { A[i * 4 + 3] = 0; B[i * 4 + 3] = 0; }
    this._swordMark(s); this._swordMark(s + n - 1);
    this.swordFree.push([s, s + n]);
    this.swordFree.sort((a, b) => a[0] - b[0]);
    for (let k = this.swordFree.length - 1; k > 0; k--) if (this.swordFree[k - 1][1] === this.swordFree[k][0]) { this.swordFree[k - 1][1] = this.swordFree[k][1]; this.swordFree.splice(k, 1); }
  }
  _swordMark(i) { if (i < this.swordDirty[0]) this.swordDirty[0] = i; if (i > this.swordDirty[1]) this.swordDirty[1] = i; }
  _swordWrite(i, pos, dir, up, length, alpha, width, colour, seed) {
    if (!this.swordAnchored) { this.swordAnchor[0] = pos[0]; this.swordAnchor[1] = pos[1]; this.swordAnchor[2] = pos[2]; this.swordAnchored = true; }
    const A = this.swordAttrs, o = i * 4, an = this.swordAnchor;
    A.iS0.array[o] = pos[0] - an[0]; A.iS0.array[o + 1] = pos[1] - an[1]; A.iS0.array[o + 2] = pos[2] - an[2]; A.iS0.array[o + 3] = length;
    A.iS1.array[o] = dir[0]; A.iS1.array[o + 1] = dir[1]; A.iS1.array[o + 2] = dir[2]; A.iS1.array[o + 3] = alpha;
    A.iS2.array[o] = up[0]; A.iS2.array[o + 1] = up[1]; A.iS2.array[o + 2] = up[2]; A.iS2.array[o + 3] = width;
    A.iS3.array[o] = colour[0]; A.iS3.array[o + 1] = colour[1]; A.iS3.array[o + 2] = colour[2]; A.iS3.array[o + 3] = seed % 1;
    this._swordMark(i);
  }
  _swordFlush() {
    const [lo, hi] = this.swordDirty;
    if (hi < lo) return;
    for (const k in this.swordAttrs) { const a = this.swordAttrs[k]; a.addUpdateRange(lo * 4, (hi - lo + 1) * 4); a.needsUpdate = true; }
    this.swordDirty[0] = Infinity; this.swordDirty[1] = -1;
    markUpload();
  }

  _seed() { this._s = ((this._s || 0) + 0.618034) % 1; return this._s; }

  // ---- each frame

  update(dt, rig, clock) {
    dt = Math.max(0, dt || 0);
    this.clock += dt;
    if (rig?.pos) { this.cam[0] = rig.pos.x; this.cam[1] = rig.pos.y; this.cam[2] = rig.pos.z; }
    const L = this.lists;
    // what moves by itself, what ends
    for (const name in L) {
      const list = L[name];
      for (let i = list.length - 1; i >= 0; i--) {
        const h = list[i];
        if (h.alive) h.age += dt;
        if (h.alive && h.life && h.age >= h.life) h.alive = false;
        if (h.alive && h.fade && h.age - h.fadeAt >= h.fade) h.alive = false;
        if (h.alive && name === 'crescent' && h.speed) {
          const s = h.speed * dt; h.at[0] += h.dir[0] * s; h.at[1] += h.dir[1] * s; h.at[2] += h.dir[2] * s; h.travelled += s;
          if (h.range && h.travelled >= h.range) h.alive = false;
        }
        if (h.alive && name === 'ring') {
          h.radius += (h.speed || 0) * dt;
          if (h.maxRadius && h.radius >= h.maxRadius && !h.fade) h.fadeOut(0.6);
        }
        if (h.alive && name === 'meteor') this._fall(h, dt);
        if (!h.alive) { this._drop(name, h); list.splice(i, 1); }
      }
    }
    if (!L.swords.length && !L.giant.length && this.swordUsed) { this.swordUsed = 0; this.swordGeo.instanceCount = 0; }
    for (const h of L.giant) { const c = this._col; c[0] = h.colour[0] * h.glow; c[1] = h.colour[1] * h.glow; c[2] = h.colour[2] * h.glow; this._swordWrite(h.slot, h.at, h.dir, h.up, h.length, lifeAlpha(h), h.width / Math.max(1, 0.068 * h.length), c, 0.31); }
    this._swordFlush();
    this._fill();
    this._mark(rig);
    this._ageFlashes(dt);
    this._postFx();
    this._skySlot();
    flushUploads();
  }

  _fall(h, dt) {
    const total = Math.hypot(...sub(h.to, h.from));
    if (h.speed || h.duration) {
      const v = h.speed || total / h.duration;
      h.travelled = Math.min(total, (h.travelled || 0) + v * dt);
      const f = total > 0 ? h.travelled / total : 1;
      for (let k = 0; k < 3; k++) h.at[k] = h.from[k] + (h.to[k] - h.from[k]) * f;
      if (f >= 1 && !h.arrived) { h.arrived = true; h.onArrive?.(h); }
    }
    h.spin += dt * 2.3;
    if (h.head) { h.head.at = h.at; h.head.alpha = h.alpha; }
  }

  // the uniform lists from the handles, from the camera (in doubles)
  _fill() {
    const L = this.lists, c = this.cam, U = this.U;
    const rel = (v, p, w) => v.set(p[0] - c[0], p[1] - c[1], p[2] - c[2], w);
    let n = 0;
    for (const h of L.crescent) {
      rel(U.uCrA.value[n], h.at, h.span || 10); U.uCrB.value[n].set(h.dir[0], h.dir[1], h.dir[2], h.thickness);
      U.uCrC.value[n].set(h.up[0], h.up[1], h.up[2], lifeAlpha(h));
      const g = h.glow, col = h.colour, edge = h.edge || col;
      U.uCrD.value[n].set(col[0] * g, col[1] * g, col[2] * g, h.trail); U.uCrE.value[n].set(edge[0] * g, edge[1] * g, edge[2] * g, h.bow); U.uCrF.value[n].set(h.streak, 0, 0, 0);
      n++;
    }
    this._count(this.crescentMesh, n);
    n = 0;
    for (const h of L.fireball) {
      rel(U.uFbA.value[n], h.at, h.radius); const g = h.glow, col = h.colour;
      U.uFbB.value[n].set(col[0] * g, col[1] * g, col[2] * g, h.seed); U.uFbC.value[n].set(h.heat, 0, h.corona, lifeAlpha(h));
      n++;
    }
    this._count(this.fireballMesh, n);
    n = 0;
    for (const h of L.flame) {
      rel(U.uFlA.value[n], h.from, h.reach); U.uFlB.value[n].set(h.dir[0], h.dir[1], h.dir[2], h.half);
      const g = h.glow, col = h.colour; U.uFlC.value[n].set(col[0] * g, col[1] * g, col[2] * g, lifeAlpha(h)); U.uFlD.value[n].set(h.seed * 10, h.sway, 0, 0);
      n++;
    }
    this._count(this.flameMesh, n);
    n = 0;
    for (const h of L.tornado) {
      rel(U.uToA.value[n], h.at, h.radius); const ur = Math.hypot(h.at[0], h.at[1], h.at[2]) || 1;
      U.uToB.value[n].set(h.at[0] / ur, h.at[1] / ur, h.at[2] / ur, h.height); U.uToC.value[n].set(h.colour[0], h.colour[1], h.colour[2], lifeAlpha(h)); U.uToD.value[n].set(h.spin, h.seed, 0, 0);
      n++;
    }
    this._count(this.tornadoMesh, n);
    n = 0;
    for (const h of L.blackHole) {
      rel(U.uBhA.value[n], h.at, h.radius); U.uBhB.value[n].set(h.tilt[0], h.tilt[1], h.tilt[2], h.disc);
      const g = h.glow, col = h.colour; U.uBhC.value[n].set(col[0] * g, col[1] * g, col[2] * g, lifeAlpha(h)); U.uBhD.value[n].set(h.spin, h.seed, h.ring, 0);
      n++;
    }
    this._count(this.holeCore, n); this._count(this.holeRing, n); this._count(this.holeDisc, n);
    n = 0;
    // ribbons: the colossal swords' auras, then the falling stars' trails
    for (const h of L.giant) {
      if (!(h.aura > 0)) continue;
      const blade = h.length * 0.8, g = h.glow * 0.35 * h.aura, col = h.colour;
      rel(U.uRbA.value[n], h.at, blade); U.uRbB.value[n].set(h.dir[0], h.dir[1], h.dir[2], h.width * 2.5);
      U.uRbC.value[n].set(col[0] * g, col[1] * g, col[2] * g, lifeAlpha(h)); U.uRbD.value[n].set(0.35, 0, 0, 0);
      n++;
    }
    for (const h of L.meteor) {
      const back = Math.min(Math.hypot(h.at[0] - h.from[0], h.at[1] - h.from[1], h.at[2] - h.from[2]), h.trail ?? Math.max(60 * h.radius, 400));
      if (back < 1) continue;
      const d = h.dir, g = h.glow, col = h.colour;
      rel(U.uRbA.value[n], h.at, back); U.uRbB.value[n].set(-d[0], -d[1], -d[2], h.radius * 2.5);
      U.uRbC.value[n].set(col[0] * g, col[1] * g, col[2] * g, lifeAlpha(h)); U.uRbD.value[n].set(0.12, 1, h.heat, h.seed);
      n++;
    }
    this._count(this.ribbonMesh, n);
    n = 0;
    for (const h of L.dome) {
      rel(U.uDmA.value[n], h.at, h.radius); const g = h.glow, col = h.colour;
      U.uDmB.value[n].set(col[0] * g, col[1] * g, col[2] * g, lifeAlpha(h)); U.uDmC.value[n].set(h.up[0], h.up[1], h.up[2], h.seed);
      n++;
    }
    this._count(this.domeMesh, n);
    n = 0;
    let dust = 0, light = 0;
    for (const h of L.ring) {
      this._drape(h, n);
      rel(U.uRgA.value[n], h.at, h.radius); U.uRgB.value[n].set(h.up[0], h.up[1], h.up[2], h.width);
      const g = h.dust ? 1 : h.glow, col = h.colour;
      U.uRgC.value[n].set(col[0] * g, col[1] * g, col[2] * g, lifeAlpha(h)); U.uRgD.value[n].set(h.east[0], h.east[1], h.east[2], h.dust ? 1 : 0);
      if (h.dust) dust++; else light++;
      n++;
    }
    this._count(this.ringMesh, light ? n : 0); this._count(this.dustRingMesh, dust ? n : 0);
    n = 0;
    for (const h of L.meteor) {
      rel(U.uMtA.value[n], h.at, h.radius); U.uMtB.value[n].set(-h.dir[0], -h.dir[1], -h.dir[2], h.heat);
      U.uMtC.value[n].set(h.spin, h.seed, 0, lifeAlpha(h));
      n++;
    }
    this._count(this.meteorMesh, n);
    n = 0;
    for (const h of L.skyLine) {
      const g = h.glow * Math.pow(Math.max(0, 1 - h.age / h.life), 1.5) * (h.alpha ?? 1), col = h.colour;
      rel(U.uSlA.value[n], h.a, Math.hypot(h.a[0], h.a[1], h.a[2])); rel(U.uSlB.value[n], h.b, Math.hypot(h.b[0], h.b[1], h.b[2]));
      U.uSlC.value[n].set(col[0] * g, col[1] * g, col[2] * g, h.width);
      n++;
    }
    this._count(this.skyLineMesh, n);
    // the sword pool's anchor
    const an = this.swordAnchor;
    this.swordMesh.material.uniforms.uSwAnchor.value.set(an[0] - c[0], an[1] - c[1], an[2] - c[2]);
    this.swordMesh.visible = this.lists.swords.length + this.lists.giant.length > 0 && this.swordGeo.instanceCount > 0 && !this.hidden;
    SHARED.uFxClock.value = this.clock % 3600;
  }
  _count(m, n) { m.geometry.instanceCount = n; m.visible = n > 0 && !this.hidden; }

  // A ring's ground, asked of the height function at RING_SAMPLES places round it: again when it has
  // grown by a twelfth (at most ten times a second), and every half second (at most some 16 a frame a ring).
  _drape(h, slot) {
    const H = this.U.uRgH.value, base = slot * RING_SAMPLES / 4, since = this.clock - h.drapeT;
    const stale = h.drapeR < 0 || Math.abs(h.radius - h.drapeR) > 0.08 * Math.max(5, h.drapeR) && since >= 0.1 || since > 0.5;
    if (h.drape !== false && this.hs && stale) {
      const up = h.up, e = h.east, n = cross(up, e), R = this.R, at = h.at;
      const wl = Math.max(1, h.radius / 40);
      for (let k = 0; k < RING_SAMPLES; k++) {
        const a = TAU * k / RING_SAMPLES, ca = Math.cos(a), sa = Math.sin(a);
        const p = [at[0] + (e[0] * ca + n[0] * sa) * h.radius, at[1] + (e[1] * ca + n[1] * sa) * h.radius, at[2] + (e[2] * ca + n[2] * sa) * h.radius];
        const r = Math.hypot(p[0], p[1], p[2]), d = [p[0] / r, p[1] / r, p[2] / r];
        const g = markerGround(this.hs, d, wl);
        const G = [d[0] * (R + g), d[1] * (R + g), d[2] * (R + g)];
        h.heights[k] = dot(sub(G, at), up);
      }
      h.drapeR = h.radius; h.drapeT = this.clock;
    } else if (h.drape === false && h.drapeR < 0) { h.heights.fill(0); h.drapeR = h.radius; }
    for (let k = 0; k < RING_SAMPLES / 4; k++) H[base + k].set(h.heights[4 * k], h.heights[4 * k + 1], h.heights[4 * k + 2], h.heights[4 * k + 3]);
  }

  // The marker's outline: built again when what it shows has changed by a fiftieth.
  _mark(rig) {
    const m = this.markerOn;
    if (!m || !m.at) { this.markMesh.visible = this.markFaint.visible = false; this.markKey = ''; return; }
    const s = m.size || {};
    const r = s.r ?? s.burn ?? s.crater ?? s.size ?? 10;
    const reach = s.reach ?? s.range ?? s.length ?? r;
    const half = s.half ?? (s.halfAngle !== undefined ? s.halfAngle * Math.PI / 180 : 0.3);
    const width = s.width ?? s.span ?? Math.max(4, reach * 0.04);
    const length = s.length ?? s.range ?? reach;
    const kind = m.kind || 'ring';
    const at = m.at, up = norm(m.up || upAt(at));
    let dir = m.dir ? norm(m.dir) : norm(cross(up, [0, 0, 1]));
    dir = norm(sub(dir, up.map((x) => x * dot(dir, up))));
    const self = rig?.pos ? [rig.pos.x + (rig.heroRel?.x || 0), rig.pos.y + (rig.heroRel?.y || 0), rig.pos.z + (rig.heroRel?.z || 0)] : at;
    const big = Math.max(r, reach, width, length);
    const q = (x) => Math.round(x / Math.max(1e-3, big * 0.02));
    const ol = m.outline && m.outline.length > 1 ? m.outline : null;
    // (a surface's outline: built again when its start under the reticle has moved 0.3 m (or 0.2 % of the
    // way there), or its width or its height has changed: Powers steps them by a hundredth (Powers._shown),
    // and casts the numbers last shown: steady while the aim holds still, never a step)
    const qa = (x) => Math.round(x / Math.max(0.3, 0.002 * Math.hypot(at[0] - this.cam[0], at[1] - this.cam[1], at[2] - this.cam[2])));
    const key = ol ? `ol${ol.length}:${qa(at[0])}:${qa(at[1])}:${qa(at[2])}:${width}:${s.cutH || 1}:${Math.round(dir[0] * 500)}:${Math.round(dir[1] * 500)}:${Math.round(dir[2] * 500)}` : `${kind}:${q(at[0])}:${q(at[1])}:${q(at[2])}:${q(r)}:${q(reach)}:${q(width)}:${q(length)}:${Math.round(half * 50)}:${Math.round(dir[0] * 50)}:${Math.round(dir[1] * 50)}:${Math.round(dir[2] * 50)}`;
    const col = m.colour || [1, 1, 1];
    this.markU.uMkCol.value.set(col[0] * 2.2, col[1] * 2.2, col[2] * 2.2, 0.5 + 0.5 * Math.sin(this.clock * 6));
    if (key !== this.markKey) {
      this.markKey = key;
      const side = norm(cross(dir, up));
      const pts = [];
      const add = (p) => pts.push(p);
      const along = (o, d, x) => [o[0] + d[0] * x, o[1] + d[1] * x, o[2] + d[2] * x];
      const circle = (c, rad, n) => { for (let k = 0; k <= n; k++) { const a = TAU * k / n; add(along(along(c, side, rad * Math.cos(a)), dir, rad * Math.sin(a))); } };
      if (ol) { for (const p of ol) add(p); }      // (the sword's own surface: swordSurface.js)
      else if (kind === 'ring') circle(at, r, 96);
      else if (kind === 'dome') circle(this._groundPoint(self), r, 96);      // (the Domain's dome stands on the ground under the flier: swordSurface.js)
      else if (kind === 'cone') {
        const apex = this._groundPoint(self), n = 40;
        add(apex);
        for (let k = 0; k <= n; k++) { const a = -half + 2 * half * k / n; add(along(along(apex, dir, reach * Math.cos(a)), side, reach * Math.sin(a))); }
        add(apex);
      } else {
        // strip: from under the flier along its way; line: from the aim point along its way
        const o = kind === 'strip' ? this._groundPoint(self) : at, w = width / 2, n = 24;
        const corner = (x, y) => along(along(o, dir, x), side, y);
        for (let k = 0; k <= n; k++) add(corner(length * k / n, -w));
        for (let k = 1; k <= 4; k++) add(corner(length, -w + 2 * w * k / 4));
        for (let k = n - 1; k >= 0; k--) add(corner(length * k / n, w));
        for (let k = 1; k <= 4; k++) add(corner(0, w - 2 * w * k / 4));
      }
      this._markBuild(pts.slice(0, MARK_POINTS), at, Math.max(1, big / 60));
    }
    this.markU.uMkRel.value.set(this.markAnchor[0] - this.cam[0], this.markAnchor[1] - this.cam[1], this.markAnchor[2] - this.cam[2]);
    this.markMesh.visible = this.markFaint.visible = this.markGeo.drawRange.count > 0 && !this.hidden;
  }
  _groundPoint(p) {
    if (!this.hs) return v3(p);
    const r = Math.hypot(p[0], p[1], p[2]), d = [p[0] / r, p[1] / r, p[2] / r];
    const g = markerGround(this.hs, d, 2);
    return [d[0] * (this.R + g), d[1] * (this.R + g), d[2] * (this.R + g)];
  }
  // the outline draped on the ground, as a band in the ground's plane a few pixels wide
  _markBuild(pts, anchor, wl) {
    const n = pts.length, P = this.markPos.array, M = this.markAttr.array;
    this.markAnchor = v3(anchor);
    const g = [], cam = this.cam;
    for (let k = 0; k < n; k++) {
      const p = pts[k], dist = Math.hypot(p[0] - cam[0], p[1] - cam[1], p[2] - cam[2]);
      const lift = 0.4 + 0.004 * dist;
      // (a point of a surface in the air, p[3] its radius there: drawn on the surface where it stands
      // over the ground, on the ground where the ground stands above it; markerPlace)
      const m = markerPlace(this.hs, this.R, p, dist, wl), rr = m.r;
      const q = [m.d[0] * rr, m.d[1] * rr, m.d[2] * rr, dist, p[4] ? 1 : 0, m.solid ? 1 : 0, m.surf];
      // (a point of a band: its partner across the band, p[5], put on the surface or the ground the same way)
      if (p[5]) {
        const m5 = markerPlace(this.hs, this.R, p[5], dist, wl);
        q.pair = [m5.d[0] * m5.r, m5.d[1] * m5.r, m5.d[2] * m5.r]; q.f = p[6] || 0; q.zero = !!p[7];
      }
      g.push(q);
    }
    for (let k = 0; k < n; k++) {
      const a = g[Math.max(0, k - 1)], b = g[Math.min(n - 1, k + 1)], p = g[k];
      const up = upAt(p), t = norm(sub(b, a)), across = norm(cross(up, t));
      if (p.pair) {
        // (the band: this point and its partner are the strip's two sides; a zero pair begins it)
        // (its partner on the first side: the outline's own winding, a band the other way round is culled)
        const e = p.zero ? p : p.pair;
        for (let s = 0; s < 2; s++) {
          const v = s ? p : e, o = (2 * k + s) * 3;
          P[o] = v[0] - anchor[0]; P[o + 1] = v[1] - anchor[1]; P[o + 2] = v[2] - anchor[2];
          M[o] = s ? 1 : -1; M[o + 1] = k / Math.max(1, n - 1); M[o + 2] = 2 + Math.min(0.99, p.f);
        }
        continue;
      }
      // (none at a break: two such points in a row draw nothing between them; a surface's outline wider)
      const w = p[4] ? 0 : Math.max(0.35, (p[6] ? 0.0045 : 0.0025) * p[3]);
      for (let s = 0; s < 2; s++) {
        const sd = s ? 1 : -1, o = (2 * k + s) * 3;
        P[o] = p[0] + across[0] * w * sd - anchor[0]; P[o + 1] = p[1] + across[1] * w * sd - anchor[1]; P[o + 2] = p[2] + across[2] * w * sd - anchor[2];
        M[o] = sd; M[o + 1] = k / Math.max(1, n - 1); M[o + 2] = p[5] ? 1 : 0;
      }
    }
    // (the strips between the points are the index filled once: only the draw range changes)
    this.markGeo.setDrawRange(0, Math.max(0, n - 1) * 6);
    for (const a of [this.markPos, this.markAttr]) { a.clearUpdateRanges(); a.addUpdateRange(0, Math.max(1, n) * 6); a.needsUpdate = true; }
    markUpload();
  }

  // the flash and the shimmer of the last pass (POST_FX: read by post.render this frame, then let go)
  _postFx() {
    const c = this.cam, F = POST_FX.flash;
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const f = this.flashes[i];
      if (f.age > f.life) { this.flashes.splice(i, 1); continue; }
      let k = Math.exp(-4 * f.age / f.life) * f.power;
      if (f.at) { const d = Math.hypot(f.at[0] - c[0], f.at[1] - c[1], f.at[2] - c[2]); k /= 1 + (d / (f.reach || 5000)) ** 2; }
      F[0] += f.colour[0] * k; F[1] += f.colour[1] * k; F[2] += f.colour[2] * k;
    }
  }
  _ageFlashes(dt) {
    for (const f of this.flashes) f.age += dt;
    for (let i = this.shimmers.length - 1; i >= 0; i--) if ((this.shimmers[i].age += dt) > this.shimmers[i].life) this.shimmers.splice(i, 1);
  }

  // the line of light goes into the sky's slot for strokes (cloud in front of it covers it)
  _skySlot() {
    if (this.skySlot) return;
    const slot = this._app?.sky?.boltScene;
    if (slot?.isObject3D) { slot.add(this.skyLineMesh); this.skySlot = slot; }
  }

  // Drawn by Powers in its scene, with the terrain's depth: c = { renderer, rig, aspect, near, far }.
  drawWorld(c, scene) {
    setUploadRenderer(c.renderer);
    if (scene && scene !== this.scene) { for (const m of this.meshes) scene.add(m); scene.add(this.skyLineTwin); this.scene = scene; }
    if (!this.skySlot && scene && this.skyLineMesh.parent !== scene) scene.add(this.skyLineMesh);
    SHARED.uFxFar.value = 0.97 * (c.far || 1e7);
    const viewH = G.uViewport.value.y || 1000, fov = (c.rig.fov ?? 60) * Math.PI / 180;
    SHARED.uFxPix.value = 2 * Math.tan(fov / 2) / viewH;
    SHARED.uEyeCut.value.set(0, 0, 0, 0);
    this._lens(c);
  }
  // ... and again in the eye's slice: only what is nearer than the terrain's near plane.
  drawEye(c) {
    let set = false;
    const near = c.near || 0;
    if (!this._eyeLists) this._eyeLists = new Map([[this.holeCore, ['blackHole']], [this.holeDisc, ['blackHole']], [this.holeRing, ['blackHole']], [this.meteorMesh, ['meteor']],
      [this.ribbonMesh, ['giant', 'meteor']], [this.domeMesh, ['dome']], [this.tornadoMesh, ['tornado']], [this.dustRingMesh, ['ring']], [this.ringMesh, ['ring']],
      [this.flameMesh, ['flame']], [this.crescentMesh, ['crescent']], [this.fireballMesh, ['fireball']]]);
    for (const m of this.meshes) {
      if (!m.visible || m === this.markMesh || m === this.markFaint) continue;
      // (only a shape that reaches nearer than the terrain's near plane: drawn again here, every pixel
      // of one farther off was shaded to be thrown away, and a ring or a dome round a cast covers much
      // of the picture. The swords are about the figure: always.)
      const lists = this._eyeLists.get(m);
      if (lists && !lists.some((n) => this._reachesNear(n, near))) continue;
      if (!set) { SHARED.uEyeCut.value.set(1, c.near, 0, 0); set = true; }
      c.renderer.render(m, c.rig.camera);
    }
    if (set) SHARED.uEyeCut.value.set(0, 0, 0, 0);
  }

  // Whether any shape of a list may reach nearer than `near` m to the eye (generous: a shape's whole
  // reach, its trail and glow taken large; a shape with no place is taken as near).
  _reachesNear(name, near) {
    const c = this.cam;
    for (const h of this.lists[name]) {
      const p = h.at || h.from;
      if (!p) return true;
      const r = h.radius || 0;
      let ext;
      switch (name) {
        case 'crescent': ext = 3 * (h.span || 10) + (h.range || 0) + 200; break;
        case 'fireball': ext = 4 * r + 20; break;
        case 'flame': ext = 1.5 * (h.reach || 50) + 20; break;
        case 'tornado': ext = 2 * r + (h.height || 0) + 50; break;
        case 'blackHole': ext = 8 * r + 50; break;
        case 'giant': ext = 1.5 * (h.length || 100) + 50; break;
        case 'dome': ext = 1.3 * r + 20; break;
        case 'ring': ext = 1.2 * r + 3 * (h.width || 0) + 50; break;
        case 'meteor': ext = Math.max(60 * r, 400, h.trail || 0) + 4 * r + (h.from ? Math.hypot(h.from[0] - p[0], h.from[1] - p[1], h.from[2] - p[2]) : 0); break;
        default: return true;
      }
      if (Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]) - ext < near) return true;
    }
    return false;
  }

  // Where on the screen a place is (u, v from the bottom left), how far along the view, and how big a
  // radius there looks (a share of the picture's height). Null when it is behind the eye.
  _onScreen(p, radius, c, out) {
    const r = c.rig, f = r.forward, rt = r.right, u = r.up, cam = this.cam;
    const d = [p[0] - cam[0], p[1] - cam[1], p[2] - cam[2]], z = d[0] * f.x + d[1] * f.y + d[2] * f.z;
    if (z <= 0.1) return null;
    const th = Math.tan((r.fov ?? 60) * Math.PI / 360), aspect = c.aspect || 2;
    out.u = 0.5 + 0.5 * (d[0] * rt.x + d[1] * rt.y + d[2] * rt.z) / (z * th * aspect);
    out.v = 0.5 + 0.5 * (d[0] * u.x + d[1] * u.y + d[2] * u.z) / (z * th);
    out.r = radius / (z * 2 * th); out.d = z;
    return out;
  }
  // the bend of light round the strongest singularity in view, and the air shaking over the nearest fire
  _lens(c) {
    const o = this._lensTmp, best = this._best;
    best.r = -1;
    for (const h of this.lists.blackHole) {
      if (!this._onScreen(h.at, h.radius, c, o)) continue;
      if (o.u < -0.5 || o.u > 1.5 || o.v < -0.5 || o.v > 1.5) continue;
      if (o.r > best.r) { best.u = o.u; best.v = o.v; best.r = o.r; best.k = lifeAlpha(h); }
    }
    if (best.r > 0) { const L = POST_FX.lens; L.u = best.u; L.v = best.v; L.radius = best.r; L.strength = 0.5 * best.k; }
    if (this.detail < 1) return;
    const heat = this._heat;
    heat.s = 0;
    for (const h of this.lists.fireball) this._heatOf(h.at, h.radius * 2.5, 0.0025 * lifeAlpha(h), c);
    for (const h of this.lists.flame) {
      const m = this._mid, k = h.reach * 0.5;
      m[0] = h.from[0] + h.dir[0] * k; m[1] = h.from[1] + h.dir[1] * k; m[2] = h.from[2] + h.dir[2] * k;
      this._heatOf(m, h.reach * 0.6, 0.002 * lifeAlpha(h), c);
    }
    for (const s of this.shimmers) if (s.age < s.life) this._heatOf(s.at, s.radius, s.strength * (1 - s.age / s.life), c);
    if (heat.s > 0) { const S = POST_FX.shimmer; S.u = heat.u; S.v = heat.v; S.radius = heat.r; S.strength = heat.s; }
  }
  // (the strongest heat on screen so far, in this._heat)
  _heatOf(at, radius, strength, c) {
    const o = this._lensTmp;
    if (!this._onScreen(at, radius, c, o) || o.r < 0.01) return;
    if (o.u < -0.2 || o.u > 1.2 || o.v < -0.2 || o.v > 1.2) return;
    const s = strength * Math.min(1, o.r * 4), heat = this._heat;
    if (s > heat.s) { heat.u = o.u; heat.v = o.v; heat.r = o.r; heat.s = s; }
  }

  // The benchmark's cost test: everything of the powers out (the line in the sky's slot too).
  partOut(out) { this.hidden = !!out; if (out) for (const m of [...this.meshes, this.skyLineMesh]) m.visible = false; }

  // The governor: under 1, one layer of noise in the shapes and no heat shimmer (the singularity's bend stays).
  setDetail(f) { this.detail = f; SHARED.uFxDetail.value = f >= 1 ? 1 : 0; }

  clear() {
    for (const name in this.lists) {
      for (const h of this.lists[name]) this._drop(name, h);
      this.lists[name].length = 0;
    }
    this._swordFlush();
    this.flashes.length = 0; this.shimmers.length = 0; this.markerOn = null; this.markKey = '';
    for (const m of [...this.meshes, this.skyLineMesh]) { m.visible = false; if (m.geometry.isInstancedBufferGeometry && m !== this.swordMesh) m.geometry.instanceCount = 0; }
    this.swordAnchored = false;
  }

  get active() { return Object.values(this.lists).some((l) => l.length > 0) || this.flashes.length > 0 || !!this.markerOn; }
  stats() {
    const out = {};
    for (const k in this.lists) if (this.lists[k].length) out[k] = this.lists[k].length;
    return out;
  }
}
