// Particles for the powers (docs/briefs/powers.md, part G): fire, smoke, embers, sparks, dust, steam,
// spray, chips, ash, wind streaks, sword glints and leaves. Each burst is written ONCE (its particles'
// start, velocity, the velocity they relax toward, drag, colour, sizes, kind and the ground under
// them, into a ring of instance attributes: the written stretch only, handed to the GPU between
// frames) and every particle then moves in closed form in the vertex shader from its age: no work a
// particle on the CPU, no uploads while it flies.
//
// The motion: a particle thrown at v0 from x0 relaxes at its drag k (1/s) toward u, the wind it is
// carried by plus what gravity and buoyancy give it at that drag (u = w * windShare + up * (lift -
// g * fall) / k). So v(t) = u + (v0 - u) e^(-kt) and x(t) = x0 + u t + (v0 - u)(1 - e^(-kt)) / k,
// which is exactly the motion under dv/dt = a + k (w' - v): smoke rises and leans downwind, sparks
// arc and fall, ash drifts. The wind is the one at the particle's birth, held for its life: a change
// of the day's wind does not move what already flies (the clouds' lesson: what moves with the wind
// is added up, never wind x clock).
//
// Drawn as instanced quads in two pools, one draw call each: the lit ones (smoke, dust, steam, spray,
// chips, ash, leaves) lit at their middle through the shared lighting chunk (Sun, sky, the powers'
// lights, the air between), shaded as a round puff with a lit side and a coloured shade side, and
// blended with the picture's alpha kept (a puff cannot own the meter); the glowing ones (flame,
// embers, sparks, streaks, glints) added with alpha left alone, times uExposure, clamped well under
// a half float's top. A particle never covers less than a pixel and a half: thinner ones fade
// instead (a sliver that lands on a pixel now and then sparkles). The part of a puff under the
// ground under its burst fades out (a hard line where a flat card cuts into the ground otherwise).
// Fixed pools; the governor thins what new bursts throw (setShare).
import * as THREE from 'three';
import { LIGHTING_PARS, lightingUniforms } from '../render/lightingGlsl.js';
import { atmosphereDefines } from '../atmosphere/atmosphere.js';
import { G } from '../render/globals.js';
import { GUST_UNIFORMS, gustAtJS } from '../powers/gusts.js';

export const KINDS = ['flame', 'smoke', 'ember', 'spark', 'dust', 'steam', 'spray', 'chip', 'ash', 'streak', 'glint', 'leaf'];
export const KIND = Object.freeze(Object.fromEntries(KINDS.map((k, i) => [k, i])));
export const GLOWING = new Set(['flame', 'ember', 'spark', 'streak', 'glint']);

// The pools: 16 384 particles in all (lit 10 240, glowing 6 144). One burst takes at most a
// quarter of its pool, so that a burst never wipes out everything else in flight.
export const POOL = Object.freeze({ lit: 10240, glow: 6144 });
const FLOATS = 4;                 // each of the five attributes is a vec4
const NO_GROUND = -1e6;           // (no ground under a burst: nothing fades)
const MIN_DRAG = 0.05;            // 1/s: the closed form needs a drag (the terminal velocity is finite)
export const MAX_EMITTERS = 64;
// The largest a particle may look, its radius as an angle (rad): past it it fades, at 1.6 times it is
// not drawn. 0.32: a puff up to some 60 % of the picture's height across is drawn whole (a 60-degree
// lens), none wider than the picture's height. Under the governor's step 0.2.
export const LARGEST = 0.32, LARGEST_SAVING = 0.2;

// What each kind is, by default (a burst names only what differs). size: [at birth, at death] radius
// in metres; life: [min, max] s; colour: albedo for lit kinds, radiance for glowing ones (1 is about a
// white wall in full sunlight x pi: a flame at 2.5 is ten times that wall); drag 1/s; fall: the share
// of gravity it feels; lift m/s^2 up (buoyancy); wind: the share of the wind it is carried by;
// spread m/s of random speed; stretch: seconds of motion its streak shows; spin rad/s.
export const RULES = Object.freeze({
  flame: { size: [1.0, 2.6], life: [0.45, 1.0], colour: [2.6, 1.05, 0.3], drag: 1.8, fall: 0, lift: 7, wind: 0.6, spread: 2, opacity: 1, stretch: 0.05, spin: 0.6 },
  smoke: { size: [2.0, 9.0], life: [3.0, 7.0], colour: [0.085, 0.08, 0.075], drag: 0.9, fall: 0, lift: 2.2, wind: 1, spread: 2, opacity: 0.8, stretch: 0, spin: 0.15 },
  ember: { size: [0.09, 0.05], life: [1.5, 3.5], colour: [3.2, 1.0, 0.22], drag: 0.6, fall: 0.25, lift: 0, wind: 0.8, spread: 6, opacity: 1, stretch: 0.04, spin: 0 },
  spark: { size: [0.07, 0.03], life: [0.35, 0.9], colour: [6.0, 4.0, 1.5], drag: 0.35, fall: 1, lift: 0, wind: 0.2, spread: 25, opacity: 1, stretch: 0.05, spin: 0 },
  dust: { size: [1.5, 6.0], life: [2.0, 5.0], colour: [0.19, 0.17, 0.115], drag: 1.2, fall: 0.03, lift: 0, wind: 1, spread: 8, opacity: 0.6, stretch: 0, spin: 0.2 },
  steam: { size: [1.0, 6.0], life: [1.5, 3.5], colour: [0.75, 0.77, 0.8], drag: 1.0, fall: 0, lift: 4, wind: 1, spread: 2, opacity: 0.5, stretch: 0, spin: 0.25 },
  spray: { size: [0.15, 0.5], life: [0.8, 1.8], colour: [0.62, 0.68, 0.72], drag: 0.5, fall: 1, lift: 0, wind: 0.5, spread: 8, opacity: 0.7, stretch: 0.03, spin: 0 },
  chip: { size: [0.12, 0.12], life: [1.5, 3.0], colour: [0.25, 0.17, 0.1], drag: 0.25, fall: 1, lift: 0, wind: 0.1, spread: 12, opacity: 1, stretch: 0, spin: 9 },
  ash: { size: [0.06, 0.08], life: [4.0, 9.0], colour: [0.12, 0.115, 0.11], drag: 1.5, fall: 0.08, lift: 0, wind: 1, spread: 3, opacity: 0.9, stretch: 0, spin: 3 },
  streak: { size: [0.25, 0.12], life: [0.4, 0.9], colour: [0.35, 0.7, 0.55], drag: 0.2, fall: 0, lift: 0, wind: 0, spread: 3, opacity: 0.6, stretch: 0.14, spin: 0 },
  glint: { size: [0.35, 0.1], life: [0.3, 0.8], colour: [6.0, 5.5, 4.0], drag: 0.8, fall: 0, lift: 0, wind: 0, spread: 2, opacity: 1, stretch: 0, spin: 1.5 },
  leaf: { size: [0.12, 0.12], life: [3.0, 7.0], colour: [0.2, 0.3, 0.08], drag: 1.6, fall: 0.15, lift: 0, wind: 1, spread: 6, opacity: 1, stretch: 0, spin: 5 },
});

// ---- the motion, as GLSL (the vertex shader's) and as JavaScript (tests, the CPU's own questions)

export const PARTICLE_MOTION_GLSL = /* glsl */`
// (1 - e^(-k t)) / k, with its series where k t is small (no loss of digits)
float pDecay(float k, float t) {
  float kt = k * t;
  return kt < 0.001 ? t * (1.0 - 0.5 * kt + kt * kt / 6.0) : (1.0 - exp(-kt)) / k;
}
// where a particle is t s after its birth: thrown at v0 from x0, relaxing at k toward u
vec3 pMotion(vec3 x0, vec3 v0, vec3 u, float k, float t) { return x0 + u * t + (v0 - u) * pDecay(k, t); }
vec3 pVelocity(vec3 v0, vec3 u, float k, float t) { return u + (v0 - u) * exp(-k * t); }
// How high a place p (m from the anchor) stands over the ground under its burst. a: the anchor from the
// world's middle (xyz) and its distance from it (w); g: the ground's distance from the middle less the
// anchor's (m, small: worked out in doubles on the CPU). The radius changes from the anchor's to the
// place's by (|a + p|^2 - |a|^2) / (|a + p| + |a|), worked out as (2 a.p + p.p) / (|a + p| + |a|): no two
// numbers of a planet's size are taken from each other. (In 32 bits a radius of 6 371 km is a multiple
// of half a metre, and the ground's fade under a puff is a quarter of a metre to half a metre wide: on
// Earth and Mars every spark and chip near the ground blinked as it moved.)
float pHeight(vec4 a, vec3 p, float g) {
  return (2.0 * dot(a.xyz, p) + dot(p, p)) / max(length(a.xyz + p) + a.w, 1.0) - g;
}
// How a particle's radius goes from its birth size to its death size (puffs swell fast, then slowly).
float pSizeCurve(float kind, float age) {
  if (kind > 0.5 && kind < 1.5 || kind > 3.5 && kind < 5.5) return 1.0 - (1.0 - age) * (1.0 - age);
  return age;
}
`;

export function pDecayJS(k, t) {
  const kt = k * t;
  return kt < 0.001 ? t * (1 - 0.5 * kt + kt * kt / 6) : (1 - Math.exp(-kt)) / k;
}
export function particleAtJS(x0, v0, u, k, t, out = [0, 0, 0]) {
  const f = pDecayJS(k, t);
  for (let i = 0; i < 3; i++) out[i] = x0[i] + u[i] * t + (v0[i] - u[i]) * f;
  return out;
}
// The velocity a particle relaxes toward: what the burst's wind, gravity and buoyancy give it.
export function terminalVelocity(wind, windShare, up, lift, fall, gravity, k, out = [0, 0, 0]) {
  const a = (lift - gravity * fall) / k;
  for (let i = 0; i < 3; i++) out[i] = wind[i] * windShare + up[i] * a;
  return out;
}

// ---- the look, as GLSL functions of the quad's own coordinates (testable in Node, scripts/particles-test.mjs)

export const PARTICLE_LOOK_GLSL = /* glsl */`
float pHash(vec2 p) {
  vec3 p3 = fract(vec3(p.x, p.y, p.x) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float pNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = pHash(i), b = pHash(i + vec2(1.0, 0.0)), c = pHash(i + vec2(0.0, 1.0)), d = pHash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
// A lit particle at q (the quad's corner coordinates, -1..1): x how much of the pixel it covers
// (0..1), y how much of the Sun its face takes (a round puff lit from L, the Sun in the quad's frame:
// x along the quad's x, y along its y, z toward the eye), z how much of the sky's light.
vec4 pLitLook(vec2 q, float kind, float age, float seed, vec3 L) {
  float r2 = dot(q, q);
  if (r2 >= 1.0) return vec4(0.0);
  vec3 n = vec3(q, sqrt(1.0 - r2));
  float fade = smoothstep(0.0, 0.08, age) * pow(max(1.0 - age, 0.0), 1.3);
  float cover = 0.0, sun = 0.0, sky = 1.0;
  if (kind > 6.5 && kind < 7.5 || kind > 10.5) {
    // a chip or a leaf: a small flat card turning over (its face catches the Sun now and then)
    float e = kind > 10.5 ? q.x * q.x + q.y * q.y * 3.2 : max(abs(q.x + 0.3 * q.y * (seed - 0.5)), abs(q.y));
    cover = 1.0 - smoothstep(0.82, 1.0, e);
    sun = 0.25 + 0.75 * abs(sin(seed * 40.0 + age * 23.0));
    sky = 0.8;
    fade = 1.0 - smoothstep(0.85, 1.0, age);
  } else if (kind > 7.5 && kind < 8.5) {
    // ash: a flake, fluttering
    cover = (1.0 - smoothstep(0.55, 1.0, max(abs(q.x), abs(q.y)))) * (0.6 + 0.4 * sin(seed * 30.0 + age * 17.0));
    sun = 0.6; sky = 0.9;
    fade = smoothstep(0.0, 0.05, age) * (1.0 - smoothstep(0.7, 1.0, age));
  } else if (kind > 5.5 && kind < 6.5) {
    // spray: a drop drawn out along its motion, bright with the sky it shows
    cover = (1.0 - smoothstep(0.3, 1.0, r2)) * 0.9;
    sun = 0.3 + 0.7 * max(dot(n, L), 0.0); sky = 1.4;
    fade = 1.0 - smoothstep(0.6, 1.0, age);
  } else {
    // smoke, dust, steam: a puff carved by noise, lumpy, eaten away as it ages
    float nn = 0.65 * pNoise(q * 1.7 + vec2(seed * 17.0, seed * 5.0 - age * 0.8)) + 0.35 * pNoise(q * 3.9 - vec2(seed * 9.0, age * 1.3));
    float body = (1.0 - r2);
    cover = body * smoothstep(0.18 + 0.42 * age, 0.78, nn + 0.32 * body);
    // (the lit side of the puff and its shade side: shade that is coloured by the sky, never black)
    float lam = max(dot(n, L), 0.0);
    sun = 0.18 + 0.82 * lam * (0.75 + 0.5 * nn);
    sky = 0.72 + 0.28 * n.z;
    if (kind > 4.5) fade *= 1.0 - smoothstep(0.5, 1.0, age);            // (steam is gone soon)
  }
  return vec4(cover * fade, sun, sky, 0.0);
}
// A glowing particle at q: what its colour is multiplied by there (0 outside it).
vec3 pGlowLook(vec2 q, float kind, float age, float seed, float time) {
  float r2 = dot(q, q);
  if (r2 >= 1.0) return vec3(0.0);
  float life = sin(3.14159 * min(age * 4.0, 1.0) * 0.5) * (1.0 - smoothstep(0.55, 1.0, age));
  if (kind < 0.5) {
    // a tongue of flame: a hot white-yellow heart while it is young, deep red as it dies, torn by noise
    float nn = pNoise(q * 2.3 + vec2(seed * 13.0, -time * 3.0 - seed * 7.0));
    float body = pow(max(1.0 - r2, 0.0), 1.5) * (0.6 + 0.8 * nn);
    float hot = (1.0 - age) * (1.0 - age) * (1.0 - r2) * (1.0 - r2);
    vec3 tint = mix(vec3(1.0), vec3(0.75, 0.32, 0.16), age);
    return tint * body * (vec3(1.0) + hot * vec3(0.35, 1.5, 2.8)) * (1.0 - smoothstep(0.7, 1.0, age));
  }
  if (kind < 2.5) {
    // an ember: a dot, flickering, cooling toward red
    float k = (1.0 - r2) * (1.0 - r2) * (0.65 + 0.35 * sin(time * 21.0 + seed * 50.0));
    return mix(vec3(1.0), vec3(0.7, 0.3, 0.15), age) * k * (1.0 - smoothstep(0.75, 1.0, age));
  }
  if (kind < 3.5) {
    // a spark: a bright streak along its motion (q.x), white-hot fading to yellow
    float k = exp(-7.0 * q.y * q.y) * (1.0 - q.x * q.x);
    return mix(vec3(1.0), vec3(0.9, 0.6, 0.3), age) * k * (1.0 - smoothstep(0.6, 1.0, age));
  }
  if (kind < 8.5) return vec3(0.0);
  if (kind < 9.5) {
    // a streak of wind: a long faint line, in and out
    float k = exp(-9.0 * q.y * q.y) * (1.0 - abs(q.x)) * sin(3.14159 * age);
    return vec3(k);
  }
  // a glint of a sword: a four-pointed star, twinkling
  float star = max(exp(-45.0 * q.y * q.y) * (1.0 - abs(q.x)), exp(-45.0 * q.x * q.x) * (1.0 - abs(q.y)));
  float core = exp(-12.0 * r2);
  return vec3(star + core) * sin(3.14159 * age) * (0.7 + 0.3 * sin(time * 30.0 + seed * 60.0)) * life * 1.4;
}
`;

// ---- the shaders

const PARTICLE_VERT = (glow) => /* glsl */`
#define HAZE_UV 1
${glow ? '#define PART_GLOW 1' : ''}
${LIGHTING_PARS}
${PARTICLE_MOTION_GLSL}
in vec4 iA;      // xyz where it was born (from the pool's anchor, m), w when (the pool's clock, s)
in vec4 iB;      // xyz its velocity at birth (m/s), w how long it lives (s; 0: dead)
in vec4 iC;      // xyz the velocity it relaxes toward (m/s), w its drag (1/s)
in vec4 iD;      // rgb its colour (albedo, or radiance for a glowing one), w its opacity
in vec4 iE;      // x its radius at birth, y at death (m), z kind + seed (whole part: KINDS index), w the ground under its burst (m from the world's middle, less the anchor's distance)
uniform vec3 uAnchorRel;        // the pool's anchor from the camera (planet axes, m)
uniform vec4 uAnchorPos;        // xyz the anchor from the world's middle (m, float32: for heights only), w its distance from the middle
uniform float uClock;           // the pool's clock (s)
uniform vec4 uPartView;         // x one pixel as an angle (rad), y how far things are drawn (beyond: pulled in), z the largest a particle may look (its radius as an angle, rad: past it it fades, and at 1.6 times it is not drawn), w time (s, for flicker)
uniform vec4 uEyeCut;           // x 1: drawing the eye's slice (only what is nearer than y m is drawn)
uniform vec4 uKindSpin[3];      // each kind's spin (rad/s), four a vector
uniform vec4 uKindStretch[3];   // each kind's streak (s of motion shown), four a vector
out vec4 vA;     // xy the quad's corner (-1..1), z how much it covers (thin ones fade), w its seed
out vec4 vB;     // lit: rgb the Sun's light on it x its albedo (through the air, x exposure), w its kind; glowing: rgb its radiance (x exposure), w its kind
out vec4 vC;     // lit: rgb the sky's light (and the powers') x albedo, w its age (0..1); glowing: w its age
out vec4 vD;     // lit: xyz the Sun in the quad's frame, w how much light the puff scatters toward the eye
out vec4 vE;     // lit: rgb the air's own light between (x exposure), w its radius (m)
out vec3 vH;     // its middle's height over the ground under its burst, and how that changes along the quad's x and y (m a unit)
// (a kind's row of four, and its place in the row, in floats: no int division)
float pick4(vec4 r, float c) { return c < 0.5 ? r.x : c < 1.5 ? r.y : c < 2.5 ? r.z : r.w; }
float kindSpin(float kind) { float row = floor(kind / 4.0 + 0.01); return pick4(uKindSpin[int(row)], kind - 4.0 * row); }
float kindStretch(float kind) { float row = floor(kind / 4.0 + 0.01); return pick4(uKindStretch[int(row)], kind - 4.0 * row); }
float hgRel(float c, float g) { float d = 1.0 + g * g - 2.0 * g * c; return (1.0 - g * g) / (d * sqrt(d)); }
void main() {
  vA = vec4(0.0); vB = vec4(0.0); vC = vec4(0.0); vD = vec4(0.0); vE = vec4(0.0); vH = vec3(1e6, 0.0, 0.0);
  float t = uClock - iA.w, life = iB.w;
  // (dead, or not born yet: out of the picture, not drawn with no size)
  if (life <= 0.0 || t < 0.0 || t >= life) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float age = t / life, kind = floor(iE.z), seed = fract(iE.z);
  vec3 p = pMotion(iA.xyz, iB.xyz, iC.xyz, iC.w, t);
  vec3 rel = uAnchorRel + p;
  float d = max(length(rel), 0.05);
  vec3 vd = rel / d;
  float size = mix(iE.x, iE.y, pSizeCurve(kind, age));
  // the quad's axes: drawn out along the motion on screen (sparks, spray, streaks), or turned by its spin
  vec3 cx = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 cy = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  float stretch = kindStretch(kind), lenX = size, lenY = size;
  vec3 ax = cx, ay = cy;
  bool drawn = false;
  if (stretch > 0.0) {
    vec3 v = pVelocity(iB.xyz, iC.xyz, iC.w, t);
    vec3 vs = v - vd * dot(v, vd);
    float vl = length(vs);
    if (vl > 0.01) { ax = vs / vl; ay = normalize(cross(vd, ax)); lenX = size + 0.5 * vl * stretch; drawn = true; }
  }
  if (!drawn) {
    float a = seed * 6.2831853 + t * kindSpin(kind) * (seed > 0.5 ? 1.0 : -1.0);
    float ca = cos(a), sa = sin(a);
    ax = cx * ca + cy * sa; ay = cy * ca - cx * sa;
  }
  // (in the eye's slice only what reaches nearer than its far end is drawn: the rest was drawn with
  // the terrain's depth, and drawn again here every pixel of it was shaded to be thrown away)
  if (uEyeCut.x > 0.5 && d - max(lenX, lenY) > uEyeCut.y) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  // (a puff, a flame or a cloud of dust right before the eye would cover the picture, and a column of
  // them seen from close by covered it ten times over, every layer a pixel shaded and blended: the
  // phone's frame rate went with them. Past uPartView.z as an angle a particle fades, and at 1.6 times
  // that it is not drawn.)
  float big = 1.0 - smoothstep(uPartView.z, 1.6 * uPartView.z, max(lenX, lenY) / d);
  if (big <= 0.003) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  // never under a pixel and a half across: a thinner one is drawn that wide and fainter
  float minR = 0.75 * uPartView.x * d;
  float cover = min(1.0, lenX / max(lenX, minR)) * min(1.0, lenY / max(lenY, minR));
  lenX = max(lenX, minR); lenY = max(lenY, minR);
  vec3 at = rel + ax * (position.x * lenX) + ay * (position.y * lenY);
  // (beyond the picture's far limit: pulled in along its line of sight, as big as it looks)
  if (d > uPartView.y) at *= uPartView.y / d;
  gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
  vA = vec4(position.xy, cover * big * iD.w, seed);
  // the ground under its burst: how high its middle is over it, and how that goes across the quad
  vec3 upP = normalize(uAnchorPos.xyz + p);
  vH = vec3(pHeight(uAnchorPos, p, iE.w), dot(ax, upP) * lenX, dot(ay, upP) * lenY);
  vec3 T = vec3(1.0), L0 = vec3(0.0), Lg = vec3(0.0);
  vec2 suv = gl_Position.xy / max(abs(gl_Position.w), 1e-6) * 0.5 + 0.5;
  bool inAir = length(uCamPlanetPos) * 0.001 <= uRTop;
#ifdef PART_GLOW
  if (inAir) hazeAffine(rel, suv, T, L0, Lg);
  vB = vec4(iD.rgb * T * uExposure, kind);
  vC = vec4(0.0, 0.0, 0.0, age);
#else
  vec3 planetPos = uCamPlanetPos + rel, up = normalize(planetPos);
  vec3 sunE = directSun(planetPos);
  vec3 skyE = skyLight(up, up) + planetShine(up) + powerLight(rel, -vd);
  if (inAir) hazeAffine(rel, suv, T, L0, Lg);
  vB = vec4(iD.rgb * sunE * T * (uExposure / PI), kind);
  vC = vec4(iD.rgb * skyE * T * (uExposure / PI), age);
  // (a cloud of grains or droplets sends more of the Sun's light on forward than back)
  float c = dot(vd, uSunDir);
  float ph = kind > 4.5 && kind < 5.5 ? 0.7 * hgRel(c, 0.55) + 0.3 : 0.85 * hgRel(c, 0.35) + 0.15 * hgRel(c, -0.3);
  vD = vec4(dot(uSunDir, ax), dot(uSunDir, ay), -dot(uSunDir, vd), ph);
  vE = vec4(L0 * uExposure, size);
#endif
}`;

const PARTICLE_FRAG = (glow) => /* glsl */`
${PARTICLE_LOOK_GLSL}
uniform vec4 uEyeCut;           // x 1: drawing the eye's slice (only what is nearer than y m is drawn)
uniform vec4 uPartView;
in vec4 vA;
in vec4 vB;
in vec4 vC;
in vec4 vD;
in vec4 vE;
in vec3 vH;
layout(location = 0) out vec4 fragColor;
void main() {
  if (uEyeCut.x > 0.5 && 1.0 / gl_FragCoord.w > uEyeCut.y) discard;
  vec2 q = vA.xy;
  if (dot(q, q) >= 1.0) discard;
  float kind = vB.w, age = vC.w, seed = vA.w;
  // (the part under the ground under its burst fades out)
  float h = vH.x + q.x * vH.y + q.y * vH.z;
${glow ? /* glsl */`
  vec3 g = pGlowLook(q, kind, age, seed, uPartView.w) * smoothstep(-0.3, 0.2, h);
  vec3 c = vB.rgb * g * vA.z;
  // (clamped by its largest channel, keeping its hue: many layers of fire add up far under a half float's top)
  float m = max(c.r, max(c.g, c.b));
  if (m > 256.0) c *= 256.0 / m;
  if (m <= 0.0) discard;
  fragColor = vec4(c, 0.0);` : /* glsl */`
  vec4 look = pLitLook(q, kind, age, seed, vD.xyz);
  float a = look.x * vA.z * smoothstep(0.0, max(0.25, 0.3 * vE.w), h);
  if (a < 0.004) discard;
  vec3 col = vB.rgb * (look.y * vD.w) + vC.rgb * look.z + vE.rgb;
  fragColor = vec4(col, min(a, 1.0));`}
}`;

// ---- the pools

const quad = () => {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
};

class Pool {
  constructor(n, glow, uniforms) {
    this.n = n; this.glow = glow;
    this.next = 0;            // the next slot written
    this.used = 0;            // slots [0, used) have been written at least once (drawn: instances)
    this.lastDeath = -Infinity;
    this.geo = quad();
    this.attrs = {};
    for (const name of ['iA', 'iB', 'iC', 'iD', 'iE']) {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(n * FLOATS), FLOATS);
      a.setUsage(THREE.DynamicDrawUsage);
      this.attrs[name] = a; this.geo.setAttribute(name, a);
    }
    this.geo.instanceCount = 0;
    this.material = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, defines: atmosphereDefines(), uniforms,
      vertexShader: PARTICLE_VERT(glow), fragmentShader: PARTICLE_FRAG(glow),
      transparent: true, depthWrite: false, depthTest: true,
      // (lit: blended over the picture; glowing: added. Either way the picture's alpha, the meter's
      // "lit surface" mask, is left as it is)
      blending: THREE.CustomBlending,
      blendSrc: glow ? THREE.OneFactor : THREE.SrcAlphaFactor, blendDst: glow ? THREE.OneFactor : THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    });
    this.mesh = new THREE.Mesh(this.geo, this.material);
    this.mesh.frustumCulled = false; this.mesh.visible = false;
    this.mesh.renderOrder = glow ? 20 : 10;
    this.mesh.name = glow ? 'powers-particles-glow' : 'powers-particles-lit';
  }
  // n slots from the ring: returns the first (the stretch may wrap round the end)
  take(n) {
    const s = this.next;
    this.next = (s + n) % this.n;
    this.used = Math.min(this.n, Math.max(this.used, s + n));
    if (s + n > this.n) this.used = this.n;
    return s;
  }
  // the stretch [s, s + n) of the ring (wrapping) to be handed over between frames
  touch(s, n) {
    const end = s + n;
    for (const name in this.attrs) {
      const a = this.attrs[name];
      if (end <= this.n) a.addUpdateRange(s * FLOATS, n * FLOATS);
      else { a.addUpdateRange(s * FLOATS, (this.n - s) * FLOATS); a.addUpdateRange(0, (end - this.n) * FLOATS); }
      a.needsUpdate = true;
    }
    this.geo.instanceCount = this.used;
  }
  // every slot dead (one upload of the lives: the slots ever written, [0, used), as one stretch, so that
  // a burst before the next upload adds its own to it; with the list left empty for "the whole
  // buffer", that burst's stretch alone went up and the old lives stayed on the GPU)
  kill() {
    const B = this.attrs.iB;
    for (let i = 0; i < this.used; i++) B.array[i * FLOATS + 3] = 0;
    if (this.used > 0) { B.clearUpdateRanges(); B.addUpdateRange(0, this.used * FLOATS); B.needsUpdate = true; }
    this.lastDeath = -Infinity;
  }
}

// ---- handing buffers to the GPU between frames
// three hands a changed buffer over at the first draw that uses it, which is inside the picture's
// pass. Rendering a scene of stand-ins (the same geometries, a material that is never drawn) before
// the pass makes three hand them over then: nothing is drawn, and at the real draw the buffers are
// up to date. (powers/fx.js and powers/debris.js hand theirs over the same way.)
const UPLOAD_SCENE = new THREE.Scene();
const UPLOAD_CAMERA = new THREE.PerspectiveCamera();
const NEVER_DRAWN = new THREE.MeshBasicMaterial({ visible: false });
const UPLOAD = { renderer: null, dirty: false, flushes: 0 };
export function uploadProxy(geometry) {
  const m = new THREE.Mesh(geometry, NEVER_DRAWN);
  m.frustumCulled = false; m.matrixAutoUpdate = false;
  UPLOAD_SCENE.add(m);
  return m;
}
export function setUploadRenderer(r) { if (r && !UPLOAD.renderer) UPLOAD.renderer = r; }
export function markUpload() { UPLOAD.dirty = true; }
// Hands over every changed buffer now (call between frames: Powers' update). False when no renderer is known yet.
export function flushUploads() {
  if (!UPLOAD.dirty || !UPLOAD.renderer) return false;
  UPLOAD.dirty = false; UPLOAD.flushes++;
  UPLOAD.renderer.render(UPLOAD_SCENE, UPLOAD_CAMERA);
  return true;
}
export const uploadStats = () => ({ flushes: UPLOAD.flushes, proxies: UPLOAD_SCENE.children.length });

// mulberry32
function rngOf(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const ZERO3 = Object.freeze([0, 0, 0]);
const ROWS = (key) => Array.from({ length: 3 }, (_, r) => new THREE.Vector4(...[0, 1, 2, 3].map((c) => RULES[KINDS[r * 4 + c]]?.[key] ?? 0)));

export class Particles {
  // app: the App (optional: its terrain's wind and renderer; found on window.__app otherwise)
  constructor(app = null) {
    this.app = app;
    this.share = 1; this.alive = 0;
    this.largest = LARGEST;   // the largest a particle may look (rad, its radius): the governor's step lowers it
    this.clock = 0;
    this.anchor = [0, 0, 0]; this.anchorR = 0; this.anchored = false;
    this.cam = new THREE.Vector3();
    this.R = 6371000; this.gravity = 9.81; this.hs = null;
    this.dustColour = RULES.dust.colour.slice();
    this.random = rngOf(0x5eed);
    this.emitters = [];
    this.groundCache = new Map();
    this.uniforms = {
      ...lightingUniforms(),
      uAnchorRel: { value: new THREE.Vector3() }, uAnchorPos: { value: new THREE.Vector4() },
      uClock: { value: 0 }, uPartView: { value: new THREE.Vector4(0.001, 1e7, 1, 0) },
      uEyeCut: { value: new THREE.Vector4(0, 0, 0, 0) },
      uKindSpin: { value: ROWS('spin') }, uKindStretch: { value: ROWS('stretch') },
    };
    this.lit = new Pool(POOL.lit, false, this.uniforms);
    this.glow = new Pool(POOL.glow, true, this.uniforms);
    this.pools = [this.lit, this.glow];
    for (const p of this.pools) uploadProxy(p.geo);
    this.written = 0;          // particles written in all (tests, the read-out)
    this._v = [0, 0, 0]; this._w = [0, 0, 0]; this._g = [0, 0, 0]; this._u = [0, 0, 0];
    this._e = [0, 0, 0]; this._n = [0, 0, 0]; this._upv = [0, 0, 0]; this._tx = [0, 0, 0]; this._at = [0, 0, 0]; this._rel = [0, 0, 0];
  }

  get _app() { return this.app || (typeof window !== 'undefined' ? window.__app : null) || null; }
  get meshes() { return [this.lit.mesh, this.glow.mesh]; }

  setWorld(world, hs) {
    this.R = world?.radius ?? this.R; this.gravity = world?.gravity ?? 9.81; this.hs = hs || null;
    if (world?.surface?.dust) this.dustColour = world.surface.dust.slice();
    this.clear();
  }

  // ---- emitting

  // The ground's height (m over the world's radius; the water's surface where there is water) under
  // a place, from a small cache of 4 m cells (a fire's bursts ask the same few places again and again).
  _ground(at) {
    if (!this.hs) return null;
    const r = Math.hypot(at[0], at[1], at[2]);
    const key = `${Math.round(at[0] / 4)}:${Math.round(at[1] / 4)}:${Math.round(at[2] / 4)}`;
    let h = this.groundCache.get(key);
    if (h === undefined) {
      h = this.hs.height(at[0] / r, at[1] / r, at[2] / r, 1);
      if (this.hs.waterDepth > 0) h += this.hs.waterDepth;
      if (this.groundCache.size > 256) this.groundCache.clear();
      this.groundCache.set(key, h);
    }
    return h;
  }

  // The wind a burst is born into (m/s, planet axes): the day's ground wind and the powers' gusts there.
  _windAt(at, out) {
    out[0] = out[1] = out[2] = 0;
    const w = this._app?.terrain?.shared?.uWind?.value;
    if (w) { out[0] = w.x * w.w; out[1] = w.y * w.w; out[2] = w.z * w.w; }
    const rel = this._rel; rel[0] = at[0] - this.cam.x; rel[1] = at[1] - this.cam.y; rel[2] = at[2] - this.cam.z;
    const g = gustAtJS(GUST_UNIFORMS.uGust.value, rel, this._g);
    out[0] += g[0]; out[1] += g[1]; out[2] += g[2];
    return out;
  }

  _anchorFor(at) {
    const live = this.clock < Math.max(this.lit.lastDeath, this.glow.lastDeath);
    if (!this.anchored || !live) { this._setAnchor(at, false); return; }
    // (a burst 100 km from the anchor: the anchor moves there and what flies is moved with it)
    const dx = at[0] - this.anchor[0], dy = at[1] - this.anchor[1], dz = at[2] - this.anchor[2];
    if (dx * dx + dy * dy + dz * dz > 1e10) this._setAnchor(at, true);
  }
  _setAnchor(at, shift) {
    const ox = this.anchor[0], oy = this.anchor[1], oz = this.anchor[2], oR = this.anchorR;
    this.anchor[0] = at[0]; this.anchor[1] = at[1]; this.anchor[2] = at[2];
    this.anchorR = Math.hypot(at[0], at[1], at[2]); this.anchored = true;
    if (!shift) return;
    const sx = at[0] - ox, sy = at[1] - oy, sz = at[2] - oz, sR = this.anchorR - oR;
    for (const p of this.pools) {
      // (a pool with nothing alive keeps its dead as they are: they are never drawn again, and the
      // clock's new start kills them)
      if (!(this.clock < p.lastDeath) || p.used <= 0) continue;
      const A = p.attrs.iA.array, E = p.attrs.iE.array;
      for (let i = 0; i < p.used; i++) { const o = i * FLOATS; A[o] -= sx; A[o + 1] -= sy; A[o + 2] -= sz; if (E[o + 3] > NO_GROUND / 2) E[o + 3] -= sR; }
      // (what was written, as one stretch: the burst that moved the anchor adds its own stretch after
      // this, and three merges it in. With the list cleared for "the whole buffer", three took the
      // burst's stretch for the whole of it, and every older particle of the pool was drawn where the
      // old anchor would put it, 100 km off.)
      for (const name of ['iA', 'iE']) { const a = p.attrs[name]; a.clearUpdateRanges(); a.addUpdateRange(0, p.used * FLOATS); a.needsUpdate = true; }
    }
    markUpload();
  }

  // One burst: { kind, at: [x,y,z] planet m, vel: [x,y,z] m/s (the burst's mean), spread (m/s, random
  // velocity), count, size: [start m, end m], life: [min s, max s], colour: [r,g,b] (albedo for lit
  // kinds, radiance for glowing ones), lift (m/s^2 up: smoke rises), drag (1/s), radius (m: start
  // places spread over a ball), up?: [x,y,z] (default the local up), seed }
  // and, beyond the stub's fields: opacity (0..1), fall (share of gravity), wind (share of the wind
  // carried), carry?: [x,y,z] (the wind, m/s, instead of the day's and the gusts' there),
  // shape: 'ball' | 'disc' | 'ring' | 'line' (start places: a ball of radius; a disc or a ring of
  // radius in the ground's plane; a line from at to `to`), to?: [x,y,z], outward (m/s away from the
  // middle, along the start place's offset), upward (m/s along up), cone?: { dir, half (rad) } (the
  // random velocity inside a cone), ground?: m (the ground's height under it; default asked of the
  // height function), birth?: s (spread over this many seconds: a burst that keeps coming).
  // Returns how many particles were written.
  burst(b) {
    let count = Math.round((b.count ?? 16) * this.share);
    if ((b.count ?? 16) > 0) count = Math.max(1, count);
    return this._burst(b, b.at, count, b.birth ?? 0, b.seed !== undefined ? rngOf(b.seed * 2654435761) : this.random);
  }
  // b's fields, written at `at` (count particles, born over the last `birth` s); no arrays made
  _burst(b, at, count, birth, rnd) {
    const name = KIND[b.kind] === undefined ? 'smoke' : b.kind;
    const rule = RULES[name], kind = KIND[name], pool = GLOWING.has(name) ? this.glow : this.lit;
    count = Math.min(count, pool.n >> 2);
    if (count <= 0 || !at) return 0;
    this._anchorFor(at);
    const r0 = Math.hypot(at[0], at[1], at[2]) || 1;
    let up = b.up;
    if (!up) { up = this._upv; up[0] = at[0] / r0; up[1] = at[1] / r0; up[2] = at[2] / r0; }
    // (the ground's plane: east and north there)
    const e = this._e, n = this._n;
    { let ex = -up[1], ey = up[0], ez = 0; const l = Math.hypot(ex, ey) || 1; if (l < 1e-9) { ex = 1; ey = 0; } else { ex /= l; ey /= l; }
      e[0] = ex; e[1] = ey; e[2] = ez; n[0] = up[1] * ez - up[2] * ey; n[1] = up[2] * ex - up[0] * ez; n[2] = up[0] * ey - up[1] * ex; }
    const size = b.size || rule.size, life = b.life || rule.life;
    const colour = b.colour || (name === 'dust' ? this.dustColour : rule.colour);
    const opacity = (b.opacity ?? rule.opacity) * (pool.glow ? 1 : Math.min(1.6, 1 / Math.sqrt(Math.max(0.1, this.share))));
    const k = Math.max(MIN_DRAG, b.drag ?? rule.drag);
    const lift = b.lift ?? rule.lift, fall = b.fall ?? rule.fall, windShare = b.wind ?? rule.wind;
    const spread = b.spread ?? rule.spread, radius = b.radius ?? 0, outward = b.outward ?? 0, upward = b.upward ?? 0;
    const vel = b.vel || ZERO3;
    const wind = b.carry || this._windAt(at, this._w);
    const u = terminalVelocity(wind, windShare, up, lift, fall, this.gravity, k, this._u);
    // (the ground under the burst: its height from the world's middle, less the anchor's distance)
    let gh = b.ground !== undefined ? b.ground : this._ground(at);
    const groundRel = gh === null || gh === undefined ? NO_GROUND : this.R + gh - this.anchorR;
    const shape = b.shape || 'ball', to = b.to, cone = b.cone;
    birth = Math.max(0, birth || 0);
    const s0 = pool.take(count);
    const A = pool.attrs.iA.array, B = pool.attrs.iB.array, C = pool.attrs.iC.array, D = pool.attrs.iD.array, E = pool.attrs.iE.array;
    let latest = -Infinity;
    for (let j = 0; j < count; j++) {
      const i = (s0 + j) % pool.n, o = i * FLOATS;
      // where it starts
      let ox = 0, oy = 0, oz = 0;
      if (shape === 'line' && to) {
        const f = rnd(); ox = (to[0] - at[0]) * f; oy = (to[1] - at[1]) * f; oz = (to[2] - at[2]) * f;
        if (radius > 0) { const a = rnd() * 6.2831853, rr = radius * Math.sqrt(rnd()); ox += (e[0] * Math.cos(a) + n[0] * Math.sin(a)) * rr; oy += (e[1] * Math.cos(a) + n[1] * Math.sin(a)) * rr; oz += (e[2] * Math.cos(a) + n[2] * Math.sin(a)) * rr; }
      } else if (shape === 'disc' || shape === 'ring') {
        const a = rnd() * 6.2831853, rr = shape === 'ring' ? radius * (0.92 + 0.08 * rnd()) : radius * Math.sqrt(rnd());
        const ca = Math.cos(a), sa = Math.sin(a);
        ox = (e[0] * ca + n[0] * sa) * rr; oy = (e[1] * ca + n[1] * sa) * rr; oz = (e[2] * ca + n[2] * sa) * rr;
      } else if (radius > 0) {
        // (inside a ball: a direction and a radius by the cube root)
        let x, y, z, l2;
        do { x = 2 * rnd() - 1; y = 2 * rnd() - 1; z = 2 * rnd() - 1; l2 = x * x + y * y + z * z; } while (l2 > 1 || l2 < 1e-6);
        ox = x * radius; oy = y * radius; oz = z * radius;
      }
      // its velocity: the burst's, a random part (in a cone when asked), outward from the middle, up
      let rx, ry, rz;
      if (cone && cone.dir) {
        const ca = Math.cos(cone.half ?? 0.3), z = ca + (1 - ca) * rnd(), s = Math.sqrt(Math.max(0, 1 - z * z)), a = rnd() * 6.2831853;
        const d = cone.dir, tx = this._tx;
        if (Math.abs(d[2]) < 0.9) { tx[0] = -d[1]; tx[1] = d[0]; tx[2] = 0; } else { tx[0] = 0; tx[1] = -d[2]; tx[2] = d[1]; }
        const tl = Math.hypot(tx[0], tx[1], tx[2]);
        tx[0] /= tl; tx[1] /= tl; tx[2] /= tl;
        const bx = d[1] * tx[2] - d[2] * tx[1], by = d[2] * tx[0] - d[0] * tx[2], bz = d[0] * tx[1] - d[1] * tx[0];
        rx = d[0] * z + (tx[0] * Math.cos(a) + bx * Math.sin(a)) * s; ry = d[1] * z + (tx[1] * Math.cos(a) + by * Math.sin(a)) * s; rz = d[2] * z + (tx[2] * Math.cos(a) + bz * Math.sin(a)) * s;
      } else {
        let l2;
        do { rx = 2 * rnd() - 1; ry = 2 * rnd() - 1; rz = 2 * rnd() - 1; l2 = rx * rx + ry * ry + rz * rz; } while (l2 > 1 || l2 < 1e-6);
        const l = Math.sqrt(l2); rx /= l; ry /= l; rz /= l;
      }
      const sp = spread * (0.25 + 0.75 * rnd());
      let vx = vel[0] + rx * sp + up[0] * upward, vy = vel[1] + ry * sp + up[1] * upward, vz = vel[2] + rz * sp + up[2] * upward;
      if (outward) { const ol = Math.hypot(ox, oy, oz); if (ol > 1e-6) { vx += ox / ol * outward; vy += oy / ol * outward; vz += oz / ol * outward; } }
      const lf = life[0] + (life[1] - life[0]) * rnd();
      const t0 = this.clock - birth * rnd();
      A[o] = at[0] - this.anchor[0] + ox; A[o + 1] = at[1] - this.anchor[1] + oy; A[o + 2] = at[2] - this.anchor[2] + oz; A[o + 3] = t0;
      B[o] = vx; B[o + 1] = vy; B[o + 2] = vz; B[o + 3] = lf;
      C[o] = u[0]; C[o + 1] = u[1]; C[o + 2] = u[2]; C[o + 3] = k;
      const tone = 0.85 + 0.3 * rnd();
      D[o] = colour[0] * tone; D[o + 1] = colour[1] * tone; D[o + 2] = colour[2] * tone; D[o + 3] = opacity;
      const sz = 0.8 + 0.4 * rnd();
      E[o] = size[0] * sz; E[o + 1] = size[1] * sz; E[o + 2] = kind + Math.min(0.999, rnd()); E[o + 3] = groundRel;
      latest = Math.max(latest, t0 + lf);
    }
    pool.lastDeath = Math.max(pool.lastDeath, latest);
    pool.touch(s0, count);
    this.written += count;
    markUpload();
    return count;
  }

  // A source that keeps emitting until stopped: the burst's fields plus rate (particles a second);
  // move it by setting handle.at / handle.vel (and any other field); handle.stop() ends it.
  emitter(e) {
    while (this.emitters.length >= MAX_EMITTERS) this.emitters.shift().alive = false;
    const h = {
      ...e, at: e.at ? e.at.slice() : [0, 0, 0], vel: e.vel ? e.vel.slice() : [0, 0, 0], rate: e.rate || 0, alive: true,
      _acc: 0, _prev: e.at ? e.at.slice() : [0, 0, 0],
      stop() { this.alive = false; },
    };
    this.emitters.push(h);
    return h;
  }

  _emit(h, dt) {
    if (!h.at) return;
    const want = h.rate * dt * this.share + h._acc;
    let n = Math.floor(want);
    h._acc = want - n;
    if (n <= 0) { h._prev[0] = h.at[0]; h._prev[1] = h.at[1]; h._prev[2] = h.at[2]; return; }
    n = Math.min(n, 256);
    // (spread along the way the source moved this frame, and over the frame's time: a moving fire
    // leaves a trail, not clumps a frame apart)
    const prev = h._prev, at = this._at;
    const groups = Math.min(n, 4), per = Math.ceil(n / groups);
    for (let g = 0; g < groups; g++) {
      const f = (g + 0.5) / groups;
      at[0] = prev[0] + (h.at[0] - prev[0]) * f; at[1] = prev[1] + (h.at[1] - prev[1]) * f; at[2] = prev[2] + (h.at[2] - prev[2]) * f;
      this._burst(h, at, Math.min(per, n - g * per), dt * (1 - f) + (h.birth || 0), this.random);
    }
    prev[0] = h.at[0]; prev[1] = h.at[1]; prev[2] = h.at[2];
  }

  // ---- each frame

  update(dt, rig, clock) {
    if (rig?.pos) this.cam.copy(rig.pos);
    this.clock += Math.max(0, dt || 0);
    for (let i = this.emitters.length - 1; i >= 0; i--) {
      const h = this.emitters[i];
      if (!h.alive) { this.emitters.splice(i, 1); continue; }
      if (dt > 0) this._emit(h, dt);
    }
    // (once nothing flies, the clock starts again from nought: no loss of digits after hours of play)
    const lastDeath = Math.max(this.lit.lastDeath, this.glow.lastDeath);
    if (this.clock > 3600 && this.clock > lastDeath && !this.emitters.length) { this.clock = 0; for (const p of this.pools) p.kill(); markUpload(); }
    let alive = 0;
    for (const p of this.pools) {
      const on = this.clock < p.lastDeath;
      p.mesh.visible = on && p.geo.instanceCount > 0 && !this.hidden;
      if (on) alive += p.used;
    }
    this.alive = alive;
    flushUploads();
  }

  _view(c) {
    const u = this.uniforms, cam = c.rig.pos;
    u.uAnchorRel.value.set(this.anchor[0] - cam.x, this.anchor[1] - cam.y, this.anchor[2] - cam.z);
    u.uAnchorPos.value.set(this.anchor[0], this.anchor[1], this.anchor[2], this.anchorR);
    u.uClock.value = this.clock;
    const viewH = G.uViewport.value.y || 1000, fov = (c.rig.fov ?? 60) * Math.PI / 180;
    u.uPartView.value.set(2 * Math.tan(fov / 2) / viewH, 0.97 * (c.far || 1e7), this.largest, this.clock % 1000);
  }

  // Drawn by Powers in its scene, with the terrain's depth: c = { renderer, rig, aspect, near, far }.
  drawWorld(c, scene) {
    setUploadRenderer(c.renderer);
    for (const m of this.meshes) if (scene && m.parent !== scene) scene.add(m);
    this._view(c);
    this.uniforms.uEyeCut.value.set(0, 0, 0, 0);
  }
  // ... and again in the eye's slice (the camera at 0.2 m to 400 m, the character's depth): only what
  // is nearer than the terrain's near plane, which the first draw could not show.
  drawEye(c) {
    if (!this.lit.mesh.visible && !this.glow.mesh.visible) return;
    this._view(c);
    this.uniforms.uEyeCut.value.set(1, c.near, 0, 0);
    for (const m of this.meshes) if (m.visible) c.renderer.render(m, c.rig.camera);
    this.uniforms.uEyeCut.value.set(0, 0, 0, 0);
  }

  get scene() { return null; }
  // The benchmark's cost test: everything of the powers out.
  partOut(out) { this.hidden = !!out; if (out) for (const m of this.meshes) m.visible = false; }
  // The governor: new bursts throw this share of their particles (the lit ones a little more opaque),
  // and what is drawn may look only so large (under 1: the largest a particle may look is lowered too).
  setShare(f) { this.share = Math.max(0.1, Math.min(1, f)); this.largest = f < 1 ? LARGEST_SAVING : LARGEST; }
  clear() {
    const live = this.clock < Math.max(this.lit.lastDeath, this.glow.lastDeath);
    for (const p of this.pools) p.mesh.visible = false;
    for (const h of this.emitters) h.alive = false;
    this.emitters.length = 0;
    this.groundCache.clear();
    this.anchored = false;
    // (nothing alive: nothing to kill and nothing to hand over again; a clear asked every frame costs nothing)
    if (!live) return;
    for (const p of this.pools) { p.kill(); p.next = 0; }
    markUpload();
  }
  stats() { return { alive: this.alive, emitters: this.emitters.length, written: this.written, share: this.share }; }
}
