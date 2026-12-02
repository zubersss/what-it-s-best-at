// Things thrown (docs/briefs/powers.md, part G): uprooted trees, cut tops, logs, rocks, clods, the
// disc of ground torn out by the uplift, as rigid bodies in a fixed pool (384), falling under the
// world's gravity, pushed by the powers' fields and gusts, bouncing, rolling and coming to rest on
// the ground as it is now (the height function, with the craters in it; water floats wood and lets
// stone sink), then sinking away when the pool needs room (never vanishing at once while there is a
// body at rest to sink instead).
//
// Trees are drawn by the trees' own debris make when there is one (trees.debris: add(tree, opts) ->
// slot, set(slot, foot [x,y,z] planet m, quat [x,y,z,w] (the turn from where it stood, planet axes,
// about its foot), burnt 0..1), remove(slot)); without it, by a trunk and a crown of our own. Rocks,
// clods and chunks by a rock make of our own (instanced, lit through the shared lighting chunk, a
// caster in the near shadow map); the island by a mesh built from the ground it was, its trees riding
// on it; each drawn again in the eye's slice (drawEye: what is nearer than the terrain's near plane,
// which the near scene's camera cuts away). Burning bodies throw flame, smoke and embers. Bodies at
// rest cost nothing (a deformation wakes only those it reaches, terrain.deformedSince); a body in the
// air asks the height function only when it may be near the ground (a budget a frame).
import * as THREE from 'three';
import { LIGHTING_PARS, lightingUniforms } from '../render/lightingGlsl.js';
import { atmosphereDefines } from '../atmosphere/atmosphere.js';
import { GUST_UNIFORMS, gustAtJS } from './gusts.js';
import { uploadProxy, markUpload, flushUploads } from '../fx/particles.js';

export const DEBRIS_N = 384;          // bodies at once
export const ISLANDS = 4;             // floating islands at once
const HEADROOM = 48;                  // past DEBRIS_N - this, the oldest bodies at rest begin to sink
const SINK_S = 2.5;                   // s a body takes to sink away
// What lies about is kept within bounds (the owner, 2026-12-02: "when I cut a bunch of things down it
// all starts slowing down"): a felled tree is drawn as its near mesh with its shadow wherever it lies.
// Past restKeep bodies at rest the farthest from the traveller sink away first (the oldest of equals);
// one at rest restFar from the traveller along the ground (a flier high over its felled wood keeps it)
// and restFarS old sinks away when its turn to ask about its ground comes. The governor's share halves
// what is thrown, never what already lies about (a trial of its step put back sank half of it for good).
// (in DEBRIS_LIMITS: restKeep, restFar, restFarS)
// ground questions a frame (the rest use what they knew); an object so that a test can change it
export const DEBRIS_LIMITS = { queries: 128, restKeep: 160, restFar: 600, restFarS: 20 };
const FIELDS = 8;
const WAKE_FRAMES = 60;               // a body at rest asks again whether its ground is there once in this many frames
export const BODY = Object.freeze({ rock: 0, clod: 1, chunk: 2, tree: 3 });
export const STATE = Object.freeze({ free: 0, flying: 1, resting: 2, sinking: 3, riding: 4 });
// how each kind is: restitution, friction, how much the wind takes it, how much the powers' fields take it
export const DEBRIS_KINDS = [
  { e: 0.3, mu: 0.6, aero: 0.02, field: 0.35, float: false },   // rock
  { e: 0.12, mu: 0.8, aero: 0.05, field: 0.5, float: false },   // clod
  { e: 0.2, mu: 0.7, aero: 0.03, field: 0.4, float: false },    // chunk
  { e: 0.15, mu: 0.75, aero: 0.3, field: 1.2, float: true },    // tree (its crown is a sail)
];

const BARK = [0.2, 0.13, 0.08], LEAF = [0.14, 0.24, 0.07], CHAR = [0.03, 0.028, 0.025];

// ---- quaternions as [x, y, z, w]
function qmul(a, b, o) {
  const x = a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], y = a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0];
  const z = a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], w = a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2];
  o[0] = x; o[1] = y; o[2] = z; o[3] = w; return o;
}
export function qrot(q, v, o) {
  const [x, y, z, w] = q, tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
  o[0] = v[0] + w * tx + y * tz - z * ty; o[1] = v[1] + w * ty + z * tx - x * tz; o[2] = v[2] + w * tz + x * ty - y * tx; return o;
}
function qnorm(q) { const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1; q[0] /= l; q[1] /= l; q[2] /= l; q[3] /= l; return q; }
// turned by an angular velocity w (rad/s, planet axes) for dt s
const _dq = [0, 0, 0, 1];
function qturn(q, wx, wy, wz, dt) {
  const a = Math.hypot(wx, wy, wz) * dt;
  if (a < 1e-9) return q;
  const s = Math.sin(a / 2) / (a / dt);
  _dq[0] = wx * s; _dq[1] = wy * s; _dq[2] = wz * s; _dq[3] = Math.cos(a / 2);
  return qnorm(qmul(_dq, q, q));
}
function qFromTo(a, b) {
  const d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  if (d < -0.999999) { const ax = Math.abs(a[0]) < 0.9 ? [0, -a[2], a[1]] : [-a[1], a[0], 0]; const l = Math.hypot(...ax); return [ax[0] / l, ax[1] / l, ax[2] / l, 0]; }
  const c = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  return qnorm([c[0], c[1], c[2], 1 + d]);
}
const norm3 = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

// mulberry32
function rngOf(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// ---- the rock make (and the trunk and crown of a tree without the trees' own make)

const ROCK_VERT = /* glsl */`
in vec4 iP;         // its middle from the pool's anchor (m); its size (m; 0: not drawn)
in vec4 iQ;         // its turn (planet axes)
in vec4 iC;         // its colour; how burnt (0 .. 1: char, and embers while above a half)
in vec4 iS;         // its stretch along its own x, y, z; seed
uniform vec3 uDebAnchor;  // the pool's anchor from the camera
out vec3 vRel;
out vec3 vN;
out vec4 vCol;
out vec4 vLoc;
vec3 qrotG(vec3 v, vec4 q) { vec3 t = 2.0 * cross(q.xyz, v); return v + q.w * t + cross(q.xyz, t); }
void main() {
  vRel = vec3(0.0); vN = vec3(0.0, 0.0, 1.0); vCol = vec4(0.0); vLoc = vec4(0.0);
  if (iP.w <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec3 rel = uDebAnchor + iP.xyz + qrotG(position * iS.xyz * iP.w, iQ);
  vRel = rel;
  vN = qrotG(normalize(normal / iS.xyz), iQ);
  vCol = iC;
  vLoc = vec4(position * 2.3, iS.w);
  gl_Position = projectionMatrix * viewMatrix * vec4(rel, 1.0);
}`;

// lit as the rocks are (rocks/rocks.js): by their true faces, the painted look's two tones, the Sun
// through the near shadow map, the sky, the powers' lights, the air; char and glowing cracks when burnt
const DEBRIS_LIGHT = /* glsl */`
uniform float uRoughness;
float debHash(vec3 p) { vec3 q = fract(p * 0.1031); q += dot(q, q.zyx + 31.32); return fract((q.x + q.y) * q.z); }
float debNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = debHash(i), b = debHash(i + vec3(1.0, 0.0, 0.0)), c = debHash(i + vec3(0.0, 1.0, 0.0)), d = debHash(i + vec3(1.0, 1.0, 0.0));
  float e = debHash(i + vec3(0.0, 0.0, 1.0)), g = debHash(i + vec3(1.0, 0.0, 1.0)), h = debHash(i + vec3(0.0, 1.0, 1.0)), k = debHash(i + vec3(1.0, 1.0, 1.0));
  return mix(mix(mix(a, b, f.x), mix(c, d, f.x), f.y), mix(mix(e, g, f.x), mix(h, k, f.x), f.y), f.z);
}
// the light on a debris surface: albedo, normal (smooth), place from the camera; how burnt; a seed for its cracks
vec3 debrisLight(vec3 albedo, vec3 Ns, vec3 rel, float burn, vec3 loc) {
  vec3 planetPos = uCamPlanetPos + rel, up = normalize(planetPos), V = -normalize(rel);
  vec3 F = normalize(cross(dFdx(rel), dFdy(rel)));
  F *= sign(dot(F, V));
  vec3 N = normalize(mix(F, normalize(Ns), 0.3));
  albedo = mix(albedo, vec3(0.03, 0.028, 0.026), smoothstep(0.0, 0.6, burn));
  float diffuse = groundDiffuse(N, uSunDir, V, uRoughness);
  if (uPaint.x > 0.0) { N = normalize(mix(N, F, 0.6 * uPaint.x)); diffuse = mix(diffuse, paintLit(dot(N, uSunDir)), uPaint.x); albedo = paintColour(albedo); }
  vec3 direct = directSun(planetPos) * nearShadow(rel, N) * diffuse;
  vec3 col = albedo * (direct + (skyLight(N, up) + planetShine(N) + powerLight(rel, N)) / PI);
  col = aerialPerspective(col, rel);
  // (embers: the cracks of a body burning glow, the more the hotter, flickering a little)
  if (burn > 0.5) {
    float n = debNoise(loc);
    float k = smoothstep(0.6, 0.68, n) * (1.0 - smoothstep(0.68, 0.76, n));
    col += vec3(1.6, 0.45, 0.08) * k * (burn - 0.5) * 2.0;
  }
  return col;
}
`;
const ROCK_FRAG = /* glsl */`${LIGHTING_PARS}
${DEBRIS_LIGHT}
#ifdef DEB_EYE
uniform float uDebNear;   // the eye's slice: only what is nearer than the terrain's near plane (m along the view)
#endif
in vec3 vRel;
in vec3 vN;
in vec4 vCol;
in vec4 vLoc;
layout(location = 0) out vec4 fragColor;
void main() {
#ifdef DEB_EYE
  if (1.0 / gl_FragCoord.w > uDebNear) discard;
#endif
  vec3 col = debrisLight(vCol.rgb, vN, vRel, vCol.w, vLoc.xyz + vLoc.w * 13.0);
  fragColor = vec4(col * uExposure, 1.0);
}`;
const DEPTH_FRAG = /* glsl */`layout(location = 0) out vec4 fragColor; void main() { fragColor = vec4(1.0); }`;

// a lumpy rock, faceted (its faces are what the painted look lights)
function rockTemplate() {
  const ico = new THREE.IcosahedronGeometry(1, 1);
  const p = ico.attributes.position, seen = new Map();
  const h = (x, y, z) => { const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453; return s - Math.floor(s); };
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), key = `${x.toFixed(4)},${y.toFixed(4)},${z.toFixed(4)}`;
    let r = seen.get(key);
    if (r === undefined) { r = 0.82 + 0.26 * h(x, y, z); seen.set(key, r); }
    p.setXYZ(i, x * r, y * r, z * r);
  }
  ico.computeVertexNormals();
  return ico;
}

// ---- the island's mesh (its own material: a colour at each corner)

const ISLAND_VERT = /* glsl */`
in vec3 aCol;
uniform vec3 uIsRel;      // its middle from the camera
uniform vec4 uIsQ;        // its turn since it was torn out
out vec3 vRel;
out vec3 vN;
out vec4 vCol;
out vec4 vLoc;
vec3 qrotG(vec3 v, vec4 q) { vec3 t = 2.0 * cross(q.xyz, v); return v + q.w * t + cross(q.xyz, t); }
void main() {
  vec3 rel = uIsRel + qrotG(position, uIsQ);
  vRel = rel; vN = qrotG(normal, uIsQ); vCol = vec4(aCol, 0.0); vLoc = vec4(position * 0.6, 0.0);
  gl_Position = projectionMatrix * viewMatrix * vec4(rel, 1.0);
}`;
// Its corners, in a fixed order: the middle of its top, rings of the top (0 the innermost; the last its
// rim), then round the rim a corner of its earthen side and one of its rock under it, and the tip under
// all. The triangles between them are the same for every island: one index, filled once and shared (the
// upload stand-in hands over attributes, not an index, which three sends at the draw itself, inside the
// picture: flagged at each island it went up in the middle of the shadow pass or the picture's).
const IS_RINGS = 7, IS_SEGS = 36;
const isTop = (r, s) => 1 + r * IS_SEGS + s, isSide = (s) => 1 + IS_RINGS * IS_SEGS + 2 * s, isUnder = (s) => isSide(s) + 1;
const IS_TIP = 1 + IS_RINGS * IS_SEGS + 2 * IS_SEGS, IS_VERTS = IS_TIP + 1;
function islandIndex() {
  const I = [], tri = (a, b, c) => I.push(a, b, c);
  for (let s = 0; s < IS_SEGS; s++) tri(0, isTop(0, s), isTop(0, (s + 1) % IS_SEGS));
  for (let r = 0; r < IS_RINGS - 1; r++) for (let s = 0; s < IS_SEGS; s++) { const s2 = (s + 1) % IS_SEGS, a = isTop(r, s), b = isTop(r, s2), c = isTop(r + 1, s), d = isTop(r + 1, s2); tri(a, c, d); tri(a, d, b); }
  for (let s = 0; s < IS_SEGS; s++) {
    const s2 = (s + 1) % IS_SEGS, rim = isTop(IS_RINGS - 1, s), rim2 = isTop(IS_RINGS - 1, s2);
    tri(rim, isSide(s), isSide(s2)); tri(rim, isSide(s2), rim2);
    tri(isSide(s), isUnder(s), isUnder(s2)); tri(isSide(s), isUnder(s2), isSide(s2));
    tri(isUnder(s), IS_TIP, isUnder(s2));
  }
  return new Uint16Array(I);
}

// ---- the pool

export class Debris {
  // app: the App (optional: the trees' make, the scenes and the near shadow map; found on window.__app
  // otherwise); particles: the powers' particles (for flame, smoke, dust and spray)
  constructor(app = null, particles = null) {
    this.app = app; this._particles = particles;
    const N = DEBRIS_N;
    this.pos = new Float64Array(N * 3); this.vel = new Float32Array(N * 3);
    this.q = new Float64Array(N * 4); this.w = new Float32Array(N * 3);
    this.size = new Float32Array(N); this.len = new Float32Array(N); this.cm = new Float32Array(N);
    this.kind = new Uint8Array(N); this.state = new Uint8Array(N);
    this.age = new Float32Array(N); this.still = new Float32Array(N); this.sinkT = new Float32Array(N);
    this.burn = new Float32Array(N); this.burnT = new Float32Array(N);
    this.gH = new Float32Array(N); this.gWater = new Float32Array(N); this.gAt = new Float64Array(N * 3); this.gOk = new Uint8Array(N);
    this.colour = new Float32Array(N * 3); this.stretch = new Float32Array(N * 3);
    this.axis0 = new Float32Array(N * 3);        // a tree's up where it stood
    this.align = new Float64Array(N * 4);        // a tree's turn from the rock make's z to its axis (the make without the trees' own)
    this.meta = new Array(N).fill(null);         // a tree's own: { tree, slot, base, crown, leaf }; a rider's: { island, off, qoff }
    this.handles = new Array(N).fill(null);
    this.born = new Float64Array(N);             // when each was made (the oldest go first)
    this.count = 0; this.cursor = 0; this.clock = 0; this.share = 1; this._shareAcc = 0;
    this.fields = [];
    this.islands = [];
    this.R = 6371000; this.gravity = 9.81; this.hs = null;
    this.rockAlbedo = [0.24, 0.17, 0.12]; this.dustAlbedo = [0.19, 0.17, 0.115]; this.grassAlbedo = [0.13, 0.127, 0.056];
    this.queries = 0; this.queriesLast = 0;
    this.random = rngOf(0xdeb415);
    this.cam = [0, 0, 0];
    this.anchor = [0, 0, 0]; this.anchored = false;
    this._t = [0, 0, 0]; this._t2 = [0, 0, 0]; this._q = [0, 0, 0, 1]; this._g = [0, 0, 0];
    this._rel = [0, 0, 0]; this._up = [0, 0, 0]; this._n = [0, 0, 0]; this._iq = [0, 0, 0, 1];
    this._w = { foot: [0, 0, 0], quat: [0, 0, 0, 1], al: [0, 0, 0, 1], qa: [0, 0, 0, 1], p: [0, 0, 0], s: [0, 0, 0], c: [0, 0, 0] };
    // (the bursts a burning body throws, made once and filled again each time)
    this._bF = { kind: 'flame', at: [0, 0, 0], count: 2, radius: 1, size: [1, 2], spread: 1 };
    this._bS = { kind: 'smoke', at: [0, 0, 0], count: 1, radius: 1, size: [1, 3], life: [3, 6] };
    this._bE = { kind: 'ember', at: [0, 0, 0], count: 3, radius: 1, spread: 3, upward: 3 };
    this._pts = [{ r: [0, 0, 0], h: 0 }, { r: [0, 0, 0], h: 0 }, { r: [0, 0, 0], h: 0 }];
    this.attached = false;
    this._buildMakes();
    this.dirty = [Infinity, -1];
  }

  get _app() { return this.app || (typeof window !== 'undefined' ? window.__app : null) || null; }
  get particles() { return this._particles || this._app?.powers?.particles || null; }
  get treeMake() { return this._app?.trees?.debris || null; }

  _buildMakes() {
    // the rock make: two instances a body (a tree without the trees' own make: its trunk and its crown)
    const tpl = rockTemplate(), n = DEBRIS_N * 2;
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', tpl.attributes.position); geo.setAttribute('normal', tpl.attributes.normal);
    this.inst = {};
    for (const k of ['iP', 'iQ', 'iC', 'iS']) { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); a.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(k, a); this.inst[k] = a; }
    geo.instanceCount = 0;
    this.rockGeo = geo; this.trianglesPerRock = tpl.attributes.position.count / 3;
    // (the make's corners, each once: a rock touches the ground where the drawn one does, _points)
    {
      const p = tpl.attributes.position, seen = new Set(), hull = [];
      for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), key = `${x.toFixed(5)},${y.toFixed(5)},${z.toFixed(5)}`; if (!seen.has(key)) { seen.add(key); hull.push(x, y, z); } }
      this.hull = new Float32Array(hull); this.hullN = hull.length / 3;
      let far = 0; for (let k = 0; k < this.hullN; k++) far = Math.max(far, Math.hypot(hull[k * 3], hull[k * 3 + 1], hull[k * 3 + 2]));
      this.hullR = far;
    }
    const anchorU = { value: new THREE.Vector3() };
    this.uniforms = { ...lightingUniforms(), uDebAnchor: anchorU, uRoughness: { value: 0.6 }, uDebNear: { value: 0 } };
    this.material = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, defines: atmosphereDefines(), uniforms: this.uniforms, vertexShader: ROCK_VERT, fragmentShader: ROCK_FRAG });
    this.depthMaterial = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, defines: { DEB_DEPTH: 1 }, uniforms: { uDebAnchor: anchorU }, vertexShader: ROCK_VERT, fragmentShader: DEPTH_FRAG, colorWrite: false });
    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = -15; this.mesh.name = 'powers-debris';
    // (the same in the eye's slice: what lies beyond the terrain's near plane thrown away; a mesh of
    // its own, in the near scene and never shown there, so that App.precompile makes its program)
    const eye = (g, u, vert, name) => {
      const mat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, defines: { ...atmosphereDefines(), DEB_EYE: 1 }, uniforms: { ...u, uDebNear: this.uniforms.uDebNear }, vertexShader: vert, fragmentShader: ROCK_FRAG });
      const m = new THREE.Mesh(g, mat);
      m.frustumCulled = false; m.visible = false; m.renderOrder = -15; m.name = name;
      return m;
    };
    this.eyeMesh = eye(geo, this.uniforms, ROCK_VERT, 'powers-debris-eye');
    uploadProxy(geo);
    // the islands
    const index = new THREE.BufferAttribute(islandIndex(), 1);
    for (let k = 0; k < ISLANDS; k++) {
      const g = new THREE.BufferGeometry(), V = IS_VERTS;
      const pos = new THREE.BufferAttribute(new Float32Array(V * 3), 3), nrm = new THREE.BufferAttribute(new Float32Array(V * 3), 3), col = new THREE.BufferAttribute(new Float32Array(V * 3), 3);
      g.setAttribute('position', pos); g.setAttribute('normal', nrm); g.setAttribute('aCol', col);
      g.setIndex(index);
      g.setDrawRange(0, 0);
      const u = { ...lightingUniforms(), uIsRel: { value: new THREE.Vector3() }, uIsQ: { value: new THREE.Vector4(0, 0, 0, 1) }, uRoughness: this.uniforms.uRoughness };
      const mat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, defines: atmosphereDefines(), uniforms: u, vertexShader: ISLAND_VERT, fragmentShader: ROCK_FRAG });
      const dmat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: { uIsRel: u.uIsRel, uIsQ: u.uIsQ }, vertexShader: ISLAND_VERT, fragmentShader: DEPTH_FRAG, colorWrite: false });
      const m = new THREE.Mesh(g, mat);
      m.frustumCulled = false; m.visible = false; m.renderOrder = -15; m.name = `powers-island-${k}`;
      uploadProxy(g);
      this.islands.push({ k, mesh: m, eyeMesh: eye(g, u, ISLAND_VERT, `powers-island-eye-${k}`), depthMaterial: dmat, geo: g, u, on: false, handle: null, pos: [0, 0, 0], vel: [0, 0, 0], q: [0, 0, 0, 1], up: [0, 0, 1], radius: 0, bottom: 0, riders: [], spin: 0 });
    }
  }

  // Into the app's near scene and its near shadow map, once (what App.init would do; done here the
  // first time it can be, so that it works whichever way the parts are joined).
  attach(app) {
    if (this.attached || !app?.nearScene) return;
    this.attached = true;
    app.nearScene.add(this.mesh, this.eyeMesh);
    app.nearShadow?.addCaster?.(this.mesh, this.depthMaterial, () => this.mesh.visible);
    for (const isl of this.islands) { app.nearScene.add(isl.mesh, isl.eyeMesh); app.nearShadow?.addCaster?.(isl.mesh, isl.depthMaterial, () => isl.mesh.visible); }
  }

  setWorld(world, hs) {
    this.clear();
    this.R = world?.radius ?? this.R; this.gravity = world?.gravity ?? 9.81; this.hs = hs || null;
    const s = world?.surface || {};
    if (s.rocks?.albedo) this.rockAlbedo = s.rocks.albedo.slice();
    if (s.dust) this.dustAlbedo = s.dust.slice();
    const mean = world?.terrain?.albedoMap?.mean;
    if (mean) this.grassAlbedo = mean.slice();
    this.uniforms.uRoughness.value = s.roughness ?? 0.6;
  }

  // ---- bodies

  // a free slot, or the oldest at rest (sinking first) taken over
  _alloc() {
    const N = DEBRIS_N;
    for (let k = 0; k < N; k++) {
      const i = (this.cursor + k) % N;
      if (this.state[i] === STATE.free) { this.cursor = (i + 1) % N; return i; }
    }
    let best = -1, bestKey = Infinity;
    for (let i = 0; i < N; i++) {
      const st = this.state[i];
      if (st === STATE.riding) continue;
      const key = (st === STATE.sinking ? 0 : st === STATE.resting ? 1e12 : 2e12) + this.born[i];
      if (key < bestKey) { bestKey = key; best = i; }
    }
    if (best >= 0) this._free(best);
    return best;
  }
  _free(i) {
    if (this.state[i] === STATE.free) return;
    const m = this.meta[i];
    if (m?.slot !== undefined && m.slot !== null) this.treeMake?.remove?.(m.slot);
    this.state[i] = STATE.free; this.meta[i] = null;
    const h = this.handles[i]; if (h) { h.alive = false; h.i = -1; } this.handles[i] = null;
    this.count--;
    this._hide(i);
  }
  _hide(i) { const P = this.inst.iP.array; P[i * 8 + 3] = 0; P[i * 8 + 7] = 0; this._dirty(i); }
  _dirty(i) { if (i < this.dirty[0]) this.dirty[0] = i; if (i > this.dirty[1]) this.dirty[1] = i; }
  // the governor's share: a request past it makes no body (its handle is not alive)
  _admit() { this._shareAcc += this.share; if (this._shareAcc >= 1) { this._shareAcc -= 1; return true; } return false; }

  _new(kind, at, vel, spin, size) {
    if (!this._admit()) return -1;
    const i = this._alloc();
    if (i < 0) return -1;
    if (this.count === 0 || !this.anchored) { this.anchor = [at[0], at[1], at[2]]; this.anchored = true; }
    this.count++;
    this.state[i] = STATE.flying; this.kind[i] = kind; this.size[i] = size; this.age[i] = 0; this.still[i] = 0; this.sinkT[i] = 0;
    this.burn[i] = 0; this.burnT[i] = 0; this.gOk[i] = 0; this.born[i] = this.clock + i * 1e-7;
    if (this._splashed) this._splashed[i] = 0;
    for (let k = 0; k < 3; k++) { this.pos[i * 3 + k] = at[k]; this.vel[i * 3 + k] = vel ? vel[k] : 0; this.w[i * 3 + k] = spin ? spin[k] : 0; }
    this.q[i * 4] = 0; this.q[i * 4 + 1] = 0; this.q[i * 4 + 2] = 0; this.q[i * 4 + 3] = 1;
    this.stretch[i * 3] = this.stretch[i * 3 + 1] = this.stretch[i * 3 + 2] = 1;
    return i;
  }
  _handle(i, extra) {
    const h = { alive: true, i, ...extra };
    const d = this;
    Object.defineProperty(h, 'at', { get() { return this.i >= 0 ? [d.pos[this.i * 3], d.pos[this.i * 3 + 1], d.pos[this.i * 3 + 2]] : null; }, enumerable: true });
    h.end = function () { if (this.i >= 0) d._free(this.i); };
    this.handles[i] = h;
    return h;
  }

  // A tree from trees.treesIn(): { tree, vel: [x,y,z], spin: [x,y,z] rad/s, burning?, cut?: m (only the
  // part above), pull?: field id } -> a handle (.alive, .at, .end()). tree: { at (its foot), height, crown,
  // leaf, trunk, burnt, cut, ... } as the trees list them. What the damage map did to it goes with it: as
  // burnt as the map says (never less, and never green again once charred), and a tree the map cut
  // (tree.cut, m up it) is its stump, only what stood below the cut, unless a cut is given.
  tree(o) {
    const t = o.tree || {}, foot = t.at || o.at;
    if (!foot) return { alive: false };
    const stump = o.cut == null && t.cut >= 0;
    const H = stump ? Math.max(0.6, t.cut) : Math.max(1, t.height || 12), base = stump ? 0 : Math.max(0, Math.min(H - 0.5, o.cut || 0)), L = H - base;
    const up = norm3(foot), cmUp = base + 0.42 * L;
    const at = [foot[0] + up[0] * cmUp, foot[1] + up[1] * cmUp, foot[2] + up[2] * cmUp];
    const i = this._new(BODY.tree, at, o.vel, o.spin, L);
    if (i < 0) return { alive: false };
    this.len[i] = L; this.cm[i] = 0.42 * L;
    // (it stood on the ground: that is its ground until it has moved)
    this.gH[i] = Math.hypot(foot[0], foot[1], foot[2]) - this.R; this.gWater[i] = 0; this.gOk[i] = 1;
    this.gAt[i * 3] = at[0]; this.gAt[i * 3 + 1] = at[1]; this.gAt[i * 3 + 2] = at[2];
    this.axis0[i * 3] = up[0]; this.axis0[i * 3 + 1] = up[1]; this.axis0[i * 3 + 2] = up[2];
    const al = qFromTo([0, 0, 1], up); for (let k = 0; k < 4; k++) this.align[i * 4 + k] = al[k];
    this.burn[i] = o.burning ? 1 : 0;
    const crown = t.crown || H * 0.22;
    // (how charred it is: the map's char, or its own fire's, whichever is more; it only grows, _write.
    // Passed as 0 for a tree not thrown burning, the map's char was lost: a burnt wood flew green.)
    const burnt = Math.max(Math.min(1, this.burn[i] * 2), Math.min(1, Math.max(0, t.burnt || 0)));
    // (a whole tree is taken out of the wood by the trees' make itself; a cut top leaves its stump.
    // The make answers -1 when it has no room: then our own trunk and crown draw it.)
    const s0 = this.treeMake?.add?.(t, { cut: base > 0 ? base : undefined, below: stump ? t.cut : undefined, burnt });
    const slot = s0 != null && s0 >= 0 ? s0 : null;
    this.meta[i] = { tree: t, slot, base, stump, burnt, crown: Math.max(0.5, crown), trunk: t.trunk || [0.2, 0.13, 0.08], leaf: t.leaf || [0.14, 0.24, 0.07], pull: o.pull ?? null };
    this._write(i);
    return this._handle(i, { kind: 'tree' });
  }
  // { at, size m, vel, spin, kind: 'rock' | 'clod' | 'chunk', burning?, colour? } -> a handle
  rock(o) {
    if (!o?.at) return { alive: false };
    const kind = o.kind === 'clod' ? BODY.clod : o.kind === 'chunk' ? BODY.chunk : BODY.rock;
    const i = this._new(kind, o.at, o.vel, o.spin, Math.max(0.05, o.size || 0.5));
    if (i < 0) return { alive: false };
    const r = this.random;
    const c = o.colour || (kind === BODY.clod ? this.dustAlbedo : kind === BODY.chunk ? this.dustAlbedo.map((x, k) => 0.5 * (x + this.rockAlbedo[k])) : this.rockAlbedo);
    const tone = 0.8 + 0.4 * r();
    for (let k = 0; k < 3; k++) this.colour[i * 3 + k] = c[k] * tone;
    if (kind === BODY.chunk) { this.stretch[i * 3] = 1.4; this.stretch[i * 3 + 1] = 1.0; this.stretch[i * 3 + 2] = 0.45; }
    else if (kind === BODY.clod) { this.stretch[i * 3 + 2] = 0.8; }
    else { this.stretch[i * 3] = 0.85 + 0.3 * r(); this.stretch[i * 3 + 2] = 0.7 + 0.3 * r(); }
    // (a random turn: no two alike)
    const q = qnorm([r() - 0.5, r() - 0.5, r() - 0.5, r() - 0.5]); for (let k = 0; k < 4; k++) this.q[i * 4 + k] = q[k];
    this.burn[i] = o.burning ? 1 : 0;
    this.meta[i] = null;
    this._write(i);
    return this._handle(i, { kind: o.kind || 'rock' });
  }

  // A force on every body near: { kind: 'swirl' | 'pull' | 'push', at, radius, strength (m/s: the speed
  // it drives bodies toward), axis? (a swirl's, or a pull's spin), core? (m: a pull swallows what reaches
  // it) } -> a handle (.end(), .at, .strength, .swallowed: how many it took)
  field(o) {
    while (this.fields.length >= FIELDS) this.fields.shift().alive = false;
    const h = { alive: true, swallowed: 0, strength: 20, radius: 100, ...o, at: (o.at || [0, 0, 0]).slice(), end() { this.alive = false; } };
    this.fields.push(h);
    return h;
  }

  // ---- the island

  // { at (the ground's middle), radius } and depth (m, its underside: default 0.6 radius), rise (s to
  // lift), onHit({ at, vel, radius }): the disc of ground torn out with its trees and rocks riding on it.
  // The handle: .at (where it floats to while .hold; where it is after the throw), .vel, .hold,
  // .throw(vel) (hurled: it falls, and on the ground it breaks, throws its trees and calls onHit), .landed
  island(o) {
    const isl = this.islands.find((x) => !x.on) || this.islands.reduce((a, b) => (a.born < b.born ? a : b));
    if (isl.on) this._islandEnd(isl, false);
    const at = o.at.slice(), radius = Math.max(2, o.radius || 20), up = norm3(at);
    isl.on = true; isl.radius = radius; isl.up = up; isl.pos = at.slice(); isl.vel = [0, 0, 0]; isl.q = [0, 0, 0, 1]; isl.born = this.clock; isl.spin = 0;
    isl.mesh.visible = true;
    this._islandBuild(isl, at, radius, o.depth ?? 0.6 * radius);
    const d = this;
    const h = {
      alive: true, hold: true, landed: false, radius, onHit: o.onHit || null, vel: [0, 0, 0],
      at: at.slice(), pos: at.slice(),
      throw(vel) { if (!this.alive) return; this.hold = false; this.vel = vel.slice(); isl.vel = vel.slice(); },
      end() { if (isl.handle === this) d._islandEnd(isl, false); this.alive = false; },
    };
    isl.handle = h;
    // its trees and rocks ride on it
    isl.riders = [];
    const ride = (body, foot) => {
      if (!body.alive) return;
      const i = body.i; this.state[i] = STATE.riding;
      const off = [this.pos[i * 3] - at[0], this.pos[i * 3 + 1] - at[1], this.pos[i * 3 + 2] - at[2]];
      this.meta[i] = { ...(this.meta[i] || {}), island: isl.k, off };
      isl.riders.push(i);
    };
    const trees = this._app?.trees?.treesIn?.({ at, r: radius }) || o.trees || [];
    for (const t of trees.slice(0, 48)) ride(this.tree({ tree: t }), t.at);
    const rocks = this._app?.rocks?.rocksIn?.({ at, r: radius }) || o.rocks || [];
    for (const r of rocks.slice(0, 24)) ride(this.rock({ at: r.at, size: r.size || r.radius || 0.6, kind: 'rock' }), r.at);
    return h;
  }

  // its mesh, from the ground's heights in its disc: the top (grass, earth where steep), its sides
  // (earth) and its underside (rock, a rough cone)
  _islandBuild(isl, at, radius, depth) {
    const up = isl.up, e = norm3(cross3([0, 0, 1], up).map((x, k) => x || (k === 0 ? 1e-6 : 0))), n = cross3(up, e);
    const P = isl.geo.attributes.position.array, NR = isl.geo.attributes.normal.array, C = isl.geo.attributes.aCol.array, I = isl.geo.index.array;
    // (corner v at x east, y north, h up from its middle; the order is the one the shared index is made for)
    const put = (v, x, y, h, col) => { P[v * 3] = e[0] * x + n[0] * y + up[0] * h; P[v * 3 + 1] = e[1] * x + n[1] * y + up[1] * h; P[v * 3 + 2] = e[2] * x + n[2] * y + up[2] * h; C[v * 3] = col[0]; C[v * 3 + 1] = col[1]; C[v * 3 + 2] = col[2]; };
    const ground = (x, y) => {
      if (!this.hs) return 0;
      const p = [at[0] + e[0] * x + n[0] * y, at[1] + e[1] * x + n[1] * y, at[2] + e[2] * x + n[2] * y], r = Math.hypot(...p);
      const h = this.hs.height(p[0] / r, p[1] / r, p[2] / r, Math.max(1, radius / 30));
      const g = this.R + h;
      return (p[0] / r * g - at[0]) * up[0] + (p[1] / r * g - at[1]) * up[1] + (p[2] / r * g - at[2]) * up[2];
    };
    const rnd = rngOf((at[0] * 7 + at[1] * 13) | 0);
    const gr = this.grassAlbedo, du = this.dustAlbedo, ro = this.rockAlbedo;
    put(0, 0, 0, ground(0, 0), gr);
    let low = Infinity;
    for (let r = 0; r < IS_RINGS; r++) {
      const rim = r === IS_RINGS - 1;
      for (let s = 0; s < IS_SEGS; s++) {
        const a = 2 * Math.PI * s / IS_SEGS, rr = radius * (r + 1) / IS_RINGS * (rim ? 0.94 + 0.12 * rnd() : 1), x = rr * Math.cos(a), y = rr * Math.sin(a);
        const h = ground(x, y);
        low = Math.min(low, h);
        put(isTop(r, s), x, y, h, rim ? du : gr);
      }
    }
    // the sides: earth, a little in from the rim and down; then the rock underneath, to a point
    const side = du.map((c) => c * 0.75);
    for (let s = 0; s < IS_SEGS; s++) {
      const v = isTop(IS_RINGS - 1, s), p = [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]], x = p[0] * e[0] + p[1] * e[1] + p[2] * e[2], y = p[0] * n[0] + p[1] * n[1] + p[2] * n[2];
      put(isSide(s), x * 0.9, y * 0.9, low - 0.18 * depth * (0.8 + 0.4 * rnd()), side);
      put(isUnder(s), x * 0.55, y * 0.55, low - 0.6 * depth * (0.8 + 0.4 * rnd()), ro);
    }
    put(IS_TIP, radius * 0.08 * (rnd() - 0.5), radius * 0.08 * (rnd() - 0.5), low - depth, ro.map((c) => c * 0.8));
    const v = IS_VERTS, t = I.length;
    // normals by faces, gathered at the corners (the painted look takes the faces from the picture itself)
    NR.fill(0, 0, v * 3);
    for (let k = 0; k < t; k += 3) {
      const a = I[k], b = I[k + 1], c = I[k + 2];
      const u1 = [P[b * 3] - P[a * 3], P[b * 3 + 1] - P[a * 3 + 1], P[b * 3 + 2] - P[a * 3 + 2]], u2 = [P[c * 3] - P[a * 3], P[c * 3 + 1] - P[a * 3 + 1], P[c * 3 + 2] - P[a * 3 + 2]];
      const f = cross3(u1, u2);
      for (const x of [a, b, c]) { NR[x * 3] += f[0]; NR[x * 3 + 1] += f[1]; NR[x * 3 + 2] += f[2]; }
    }
    for (let k = 0; k < v; k++) { const l = Math.hypot(NR[k * 3], NR[k * 3 + 1], NR[k * 3 + 2]) || 1; NR[k * 3] /= l; NR[k * 3 + 1] /= l; NR[k * 3 + 2] /= l; }
    // (the corners only: the index is the shared one, never handed over again)
    isl.geo.setDrawRange(0, t);
    for (const name of ['position', 'normal', 'aCol']) { const a = isl.geo.attributes[name]; a.clearUpdateRanges(); a.addUpdateRange(0, v * 3); a.needsUpdate = true; }
    isl.bottom = -(low - depth);       // m from its middle down to its lowest point
    isl.top = -low;
    markUpload();
  }

  _islandEnd(isl, broke) {
    isl.on = false; isl.mesh.visible = false;
    for (const i of isl.riders) if (this.state[i] === STATE.riding) { if (broke) this.state[i] = STATE.flying; else this._free(i); }
    isl.riders = [];
    if (isl.handle) { isl.handle.alive = false; isl.handle = null; }
  }

  _islandStep(isl, dt) {
    const h = isl.handle;
    if (!h) return;
    const ur = Math.hypot(isl.pos[0], isl.pos[1], isl.pos[2]), up = this._up; up[0] = isl.pos[0] / ur; up[1] = isl.pos[1] / ur; up[2] = isl.pos[2] / ur;
    if (h.hold) {
      // (it floats to where it is asked, bobbing and turning slowly)
      const k = Math.min(1, dt * 2.5), bob = Math.sin(this.clock * 1.3 + isl.k) * 0.015 * isl.radius;
      for (let j = 0; j < 3; j++) { const target = h.at[j] + up[j] * bob; const nv = (target - isl.pos[j]) * k / Math.max(dt, 1e-6); isl.vel[j] = dt > 0 ? nv : 0; isl.pos[j] += (target - isl.pos[j]) * k; }
      isl.spin = 0.06;
    } else {
      for (let j = 0; j < 3; j++) { isl.vel[j] -= up[j] * this.gravity * dt; isl.pos[j] += isl.vel[j] * dt; }
      isl.spin = 0.25;
      for (let j = 0; j < 3; j++) h.at[j] = isl.pos[j];
      // (it strikes when its underside meets the ground)
      const r = Math.hypot(...isl.pos), gh = this._ground(isl.pos), hb = r - this.R - gh - isl.bottom;
      if (hb <= 0) { this._islandBreak(isl, gh); return; }
    }
    if (dt > 0) qturn(isl.q, up[0] * isl.spin, up[1] * isl.spin, up[2] * isl.spin, dt);
    for (let j = 0; j < 3; j++) { h.pos[j] = isl.pos[j]; h.vel[j] = isl.vel[j]; }
    // its riders go with it
    for (const i of isl.riders) {
      const m = this.meta[i]; if (!m) continue;
      const o = qrot(isl.q, m.off, this._t);
      for (let j = 0; j < 3; j++) { this.pos[i * 3 + j] = isl.pos[j] + o[j]; this.vel[i * 3 + j] = isl.vel[j]; }
      for (let j = 0; j < 4; j++) this.q[i * 4 + j] = isl.q[j];
      this._write(i);
    }
  }

  _islandBreak(isl, gh) {
    const h = isl.handle, r = this.random, up = norm3(isl.pos), R = isl.radius;
    const at = up.map((x) => x * (this.R + gh));
    const v = isl.vel.slice(), speed = Math.hypot(...v);
    // its riders thrown out, and its body broken into chunks
    for (const i of isl.riders) {
      if (this.state[i] !== STATE.riding) continue;
      this.state[i] = STATE.flying;
      const d = norm3([this.pos[i * 3] - at[0], this.pos[i * 3 + 1] - at[1], this.pos[i * 3 + 2] - at[2]]);
      const out = 8 + 0.15 * speed;
      for (let j = 0; j < 3; j++) { this.vel[i * 3 + j] = v[j] * 0.25 + d[j] * out + up[j] * (10 + 0.1 * speed); this.w[i * 3 + j] = (r() - 0.5) * 3; }
    }
    isl.riders = [];
    const pieces = Math.min(28, 8 + Math.round(R / 3));
    for (let k = 0; k < pieces; k++) {
      const a = 2 * Math.PI * r(), e = norm3(cross3([0, 0, 1], up)), n = cross3(up, e), rr = R * 0.7 * Math.sqrt(r());
      const p = [0, 1, 2].map((j) => at[j] + (e[j] * Math.cos(a) + n[j] * Math.sin(a)) * rr + up[j] * (1 + r() * 3));
      const dir = norm3(p.map((x, j) => x - at[j]));
      const out = 6 + 0.12 * speed * r();
      this.rock({ at: p, size: Math.max(0.4, R * (0.04 + 0.08 * r())), kind: r() < 0.5 ? 'clod' : 'chunk', vel: dir.map((x, j) => x * out + up[j] * (6 + 14 * r())), spin: [r() - 0.5, r() - 0.5, r() - 0.5].map((x) => x * 4) });
    }
    this.particles?.burst?.({ kind: 'dust', at, count: 60 + Math.round(R), shape: 'ring', radius: R * 0.8, outward: 12 + 0.1 * speed, upward: 4, size: [R * 0.15, R * 0.5], life: [3, 7] });
    if (h) { h.landed = true; h.at = at; try { h.onHit?.({ at, vel: v, radius: R }); } catch (err) { console.warn('debris: an island\'s onHit failed', err); } }
    this._islandEnd(isl, true);
  }

  // ---- the ground

  // the ground's height under p (m over the radius; the water's surface where there is water, its depth in _water)
  _ground(p, wl = 1.5) { return this._groundXYZ(p[0], p[1], p[2], wl); }
  _groundXYZ(x, y, z, wl = 1.5) {
    this.queries++;
    if (!this.hs) { this._water = 0; return 0; }
    const r = Math.hypot(x, y, z);
    const h = this.hs.height(x / r, y / r, z / r, wl);
    this._water = Math.max(0, this.hs.waterDepth || 0);
    return h;
  }
  // body i's ground: asked again when it has moved a fair way since, while the budget lasts
  _groundOf(i, force) {
    const o = i * 3, px = this.pos[o], py = this.pos[o + 1], pz = this.pos[o + 2];
    const r = Math.hypot(px, py, pz);
    const above = r - this.R - this.gH[i];
    const moved = Math.hypot(px - this.gAt[o], py - this.gAt[o + 1], pz - this.gAt[o + 2]);
    const stale = !this.gOk[i] || moved > Math.max(0.5, 0.15 * Math.abs(above));
    if ((stale || force) && this.queriesLeft > 0) {
      this.queriesLeft--;
      this.gH[i] = this._groundXYZ(px, py, pz); this.gWater[i] = this._water;
      this.gAt[o] = px; this.gAt[o + 1] = py; this.gAt[o + 2] = pz; this.gOk[i] = 1;
    }
    return this.gH[i];
  }

  // ---- each frame

  update(dt, rig, clock) {
    dt = Math.max(0, Math.min(0.1, dt || 0));
    this.clock += dt;
    if (rig?.pos) { this.cam[0] = rig.pos.x; this.cam[1] = rig.pos.y; this.cam[2] = rig.pos.z; this.camKnown = true; }
    if (!this.attached && this._app) this.attach(this._app);
    this.queriesLeft = DEBRIS_LIMITS.queries; this.queries = 0; this._thuds = 0;
    // (the ground's shape changed somewhere: the bodies at rest it reached ask again whether their
    // ground is still there. Only those: a crater 100 km off woke every body on the world, each settled
    // again over a dozen frames and a deformation every few frames kept them all stepping)
    const terrain = this._app?.terrain, serial = terrain?.deformSerial;
    if (serial !== undefined && serial !== this._deformSerial) {
      if (this._deformSerial !== undefined) {
        const since = this._deformSerial, local = typeof terrain.deformedSince === 'function', c = this._t;
        for (let i = 0; i < DEBRIS_N; i++) {
          if (this.state[i] !== STATE.resting) continue;
          if (local) {
            c[0] = this.pos[i * 3]; c[1] = this.pos[i * 3 + 1]; c[2] = this.pos[i * 3 + 2];
            if (!terrain.deformedSince(since, c, this._extent(i) + 2)) continue;
          }
          this.state[i] = STATE.flying; this.gOk[i] = 0; this.still[i] = 0;
        }
      }
      this._deformSerial = serial;
    }
    for (let i = this.fields.length - 1; i >= 0; i--) if (!this.fields[i].alive) this.fields.splice(i, 1);
    for (const isl of this.islands) if (isl.on) this._islandStep(isl, dt);
    // (room kept: past the headroom the oldest at rest begin to sink)
    if (this.count > DEBRIS_N - HEADROOM) this._sinkOldest(this.count - (DEBRIS_N - HEADROOM));
    if (dt > 0) {
      let budgetFire = 24;
      // (a body at rest asks again once in WAKE_FRAMES frames, a share of them each frame: for what else
      // may change its ground, water risen or streamed elevation; a deformation wakes it at once, above)
      const tick = this._tick = ((this._tick || 0) + 1) % WAKE_FRAMES;
      // (begun at a different body each frame: the ground's questions are shared out fairly)
      const start = this._start = ((this._start || 0) + 37) % DEBRIS_N;
      let nRest = 0;
      const L = DEBRIS_LIMITS, C = this.cam, P = this.pos;
      for (let n = 0; n < DEBRIS_N; n++) {
        const i = (start + n) % DEBRIS_N, st = this.state[i];
        if (st === STATE.free || st === STATE.riding) continue;
        this.age[i] += dt;
        if (this.burn[i] > 0) budgetFire = this._burning(i, dt, budgetFire);
        if (st === STATE.resting) {
          nRest++;
          if ((i + tick) % WAKE_FRAMES === 0) {
            if (this.camKnown && this.age[i] > L.restFarS && this._groundFrom(i) > L.restFar) { this.state[i] = STATE.sinking; this.sinkT[i] = 0; nRest--; }
            else this._wake(i);
          }
          continue;
        }
        if (st === STATE.sinking) { this._sink(i, dt); continue; }
        this._step(i, dt);
      }
      if (nRest > L.restKeep) this._sinkFarthest(nRest - L.restKeep);
    }
    this.queriesLast = this.queries;
    this._flush();
  }

  // the oldest bodies at rest begin to sink, as many as the room asked for less those sinking already
  _sinkOldest(n) {
    for (let i = 0; i < DEBRIS_N; i++) if (this.state[i] === STATE.sinking) n--;
    while (n-- > 0) {
      let best = -1;
      for (let i = 0; i < DEBRIS_N; i++) if (this.state[i] === STATE.resting && (best < 0 || this.born[i] < this.born[best])) best = i;
      if (best < 0) return;
      this.state[best] = STATE.sinking; this.sinkT[best] = 0;
    }
  }
  // how far body i lies from the traveller along the ground (m): the angle between them times the body's
  // distance from the world's middle (the traveller's height does not count)
  _groundFrom(i) {
    const P = this.pos, C = this.cam, px = P[i * 3], py = P[i * 3 + 1], pz = P[i * 3 + 2];
    const lp = Math.hypot(px, py, pz), lc = Math.hypot(C[0], C[1], C[2]) || 1;
    return Math.hypot(px / lp - C[0] / lc, py / lp - C[1] / lc, pz / lp - C[2] / lc) * lp;
  }
  // n more bodies at rest begin to sink, the farthest from the traveller along the ground first
  _sinkFarthest(n) {
    const L = this._farList || (this._farList = []);
    L.length = 0;
    for (let i = 0; i < DEBRIS_N; i++) if (this.state[i] === STATE.resting) L.push(i);
    if (!L.length || n <= 0) return;
    const d = this._farD || (this._farD = new Float64Array(DEBRIS_N));
    for (const i of L) d[i] = this._groundFrom(i);
    L.sort((a, b) => d[b] - d[a] || this.born[a] - this.born[b]);
    for (let k = 0; k < Math.min(n, L.length); k++) { this.state[L[k]] = STATE.sinking; this.sinkT[L[k]] = 0; }
  }
  _sink(i, dt) {
    this.sinkT[i] += dt;
    const o = i * 3, r = Math.hypot(this.pos[o], this.pos[o + 1], this.pos[o + 2]), depth = (this.kind[i] === BODY.tree ? 0.3 : 1.3) * this.size[i] + 0.5;
    const v = depth / SINK_S * dt / r;
    for (let j = 0; j < 3; j++) this.pos[o + j] -= this.pos[o + j] * v;
    this._write(i);
    if (this.sinkT[i] >= SINK_S) this._free(i);
  }
  // how far body i reaches from its middle (m)
  _extent(i) {
    if (this.kind[i] === BODY.tree) return Math.max(this.cm[i], this.len[i] - this.cm[i]) + 0.5 * (this.meta[i]?.crown || 0);
    const o = i * 3;
    return this.size[i] * this.hullR * Math.max(this.stretch[o], this.stretch[o + 1], this.stretch[o + 2]);
  }
  // a body at rest asks now and then whether its ground is still there (a crater under it)
  _wake(i) {
    if (this.queriesLeft <= 0) return;
    const before = this.gH[i];
    const g = this._groundOf(i, true);
    if (g < before - 0.3) { this.state[i] = STATE.flying; this.still[i] = 0; }
  }

  // one step of a body in the air or on the ground
  _step(i, dt) {
    const o = i * 3, K = DEBRIS_KINDS[this.kind[i]], P = this.pos, V = this.vel, W = this.w;
    const r = Math.hypot(P[o], P[o + 1], P[o + 2]), up = this._up; up[0] = P[o] / r; up[1] = P[o + 1] / r; up[2] = P[o + 2] / r;
    // forces: gravity; the powers' gusts and fields (bodies are driven toward their speed at their kind's rate)
    let ax = -up[0] * this.gravity, ay = -up[1] * this.gravity, az = -up[2] * this.gravity;
    const rel = this._rel; rel[0] = P[o] - this.cam[0]; rel[1] = P[o + 1] - this.cam[1]; rel[2] = P[o + 2] - this.cam[2];
    const g = gustAtJS(GUST_UNIFORMS.uGust.value, rel, this._g);
    if (g[0] || g[1] || g[2]) { ax += (g[0] - V[o]) * K.aero; ay += (g[1] - V[o + 1]) * K.aero; az += (g[2] - V[o + 2]) * K.aero; }
    for (const f of this.fields) {
      if (!f.alive) continue;
      const dx = P[o] - f.at[0], dy = P[o + 1] - f.at[1], dz = P[o + 2] - f.at[2], d = Math.hypot(dx, dy, dz);
      if (d > f.radius) continue;
      const fall = 1 - smooth(0.55 * f.radius, f.radius, d), s = f.strength * fall;
      let tx = 0, ty = 0, tz = 0;
      const ux = dx / (d || 1), uy = dy / (d || 1), uz = dz / (d || 1);
      if (f.kind === 'push') { tx = ux * s; ty = uy * s; tz = uz * s; }
      else if (f.kind === 'pull') {
        tx = -ux * s; ty = -uy * s; tz = -uz * s;
        if (f.axis) {
          const a = f.axis, cx = a[1] * uz - a[2] * uy, cy = a[2] * ux - a[0] * uz, cz = a[0] * uy - a[1] * ux, cl = Math.hypot(cx, cy, cz) || 1;
          tx += cx / cl * s * 0.6; ty += cy / cl * s * 0.6; tz += cz / cl * s * 0.6;
        }
        if (d < (f.core ?? f.radius * 0.03)) { f.swallowed++; this._free(i); return; }
      } else {
        // a swirl: round its axis, a little inward, and up along it (a tornado takes what it whirls up)
        const a = f.axis || up, cx = a[1] * dz - a[2] * dy, cy = a[2] * dx - a[0] * dz, cz = a[0] * dy - a[1] * dx, cl = Math.hypot(cx, cy, cz) || 1;
        tx = cx / cl * s - ux * s * 0.25 + a[0] * s * 0.45; ty = cy / cl * s - uy * s * 0.25 + a[1] * s * 0.45; tz = cz / cl * s - uz * s * 0.25 + a[2] * s * 0.45;
      }
      const k = K.field * fall;
      ax += (tx - V[o]) * k; ay += (ty - V[o + 1]) * k; az += (tz - V[o + 2]) * k;
    }
    // (a fast body takes several steps: it must not pass through the ground in one)
    const sp = Math.hypot(V[o], V[o + 1], V[o + 2]);
    const steps = Math.min(4, Math.max(1, Math.ceil(sp * dt / Math.max(0.3, 0.5 * this.size[i]))));
    const h = dt / steps;
    for (let s = 0; s < steps; s++) {
      V[o] += ax * h; V[o + 1] += ay * h; V[o + 2] += az * h;
      const drag = Math.exp(-0.02 * h);
      V[o] *= drag; V[o + 1] *= drag; V[o + 2] *= drag;
      P[o] += V[o] * h; P[o + 1] += V[o + 1] * h; P[o + 2] += V[o + 2] * h;
      qturn(this._qOf(i), W[o], W[o + 1], W[o + 2], h);
      this._qBack(i);
      this._contact(i, h, K);
      if (this.state[i] !== STATE.flying) break;
    }
    this._write(i);
  }
  _qOf(i) { const q = this._q; q[0] = this.q[i * 4]; q[1] = this.q[i * 4 + 1]; q[2] = this.q[i * 4 + 2]; q[3] = this.q[i * 4 + 3]; return q; }
  _qBack(i) { const q = this._q; this.q[i * 4] = q[0]; this.q[i * 4 + 1] = q[1]; this.q[i * 4 + 2] = q[2]; this.q[i * 4 + 3] = q[3]; }

  // the ground and the water: contact points pushed out, an impulse at each, friction, rest
  _contact(i, dt, K) {
    const o = i * 3, P = this.pos, V = this.vel, W = this.w;
    if (!this.gOk[i] && this.queriesLeft <= 0) return;          // (its ground not known yet: next frame)
    const r = Math.hypot(P[o], P[o + 1], P[o + 2]), n = this._n; n[0] = P[o] / r; n[1] = P[o + 1] / r; n[2] = P[o + 2] / r;
    const tree = this.kind[i] === BODY.tree;
    const gh = this._groundOf(i, false);
    const water = this.gWater[i], surface = gh + (water > 0 ? water : 0);
    // (wood takes the water's surface for its floor; stone the bed)
    const floorK = K.float ? surface : gh;
    const vDown = -(V[o] * n[0] + V[o + 1] * n[1] + V[o + 2] * n[2]);
    const reach = 2 + Math.max(0, vDown) * dt * 3;
    // (far over its floor, with no fall in reach this step, whichever way it is turned: nothing more to ask)
    if (r - this._extent(i) - this.R - floorK > reach) { this.still[i] = 0; return; }
    // where it may touch: a rock the three lowest corners of the drawn one; a tree both ends of its trunk and its middle
    const np = this._points(i, n, tree), pts = this._pts;
    let minH = Infinity;
    for (let k = 0; k < np; k++) minH = Math.min(minH, pts[k].h);
    const above = minH - this.R - floorK;
    if (above > reach) { this.still[i] = 0; return; }
    let touched = false;
    const I = tree ? Math.max(0.5, this.len[i] * this.len[i] / 12) : 0.4 * this.size[i] * this.size[i];
    for (let k = 0; k < np; k++) {
      const p = pts[k];
      // the ground (or, for wood on water, the water) under this point
      let floor = gh;
      if (water > 0) {
        floor = K.float ? surface - (tree ? 0.05 : 0.3 * this.size[i]) : gh;
        // (in the water: slowed, stone more than wood, and wood's turning damped as it settles)
        if (p.h < this.R + surface) {
          const kk = Math.exp(-(K.float ? 1.2 : 2.5) * dt / np); V[o] *= kk; V[o + 1] *= kk; V[o + 2] *= kk;
          if (K.float) { W[o] *= kk; W[o + 1] *= kk; W[o + 2] *= kk; }
        }
        if (p.h < this.R + surface && p.h > this.R + surface - 2 && vDown > 4 && !(this._splashed && this._splashed[i])) this._splash(i, n, surface, vDown);
      }
      const pen = this.R + floor - p.h;
      if (pen <= 0) continue;
      touched = true;
      const rx = p.r[0], ry = p.r[1], rz = p.r[2];
      // the point's velocity: v + w x r
      const vx = V[o] + W[o + 1] * rz - W[o + 2] * ry, vy = V[o + 1] + W[o + 2] * rx - W[o] * rz, vz = V[o + 2] + W[o] * ry - W[o + 1] * rx;
      const vn = vx * n[0] + vy * n[1] + vz * n[2];
      // pushed out (each point its share)
      const push = pen * 0.8 / np;
      P[o] += n[0] * push; P[o + 1] += n[1] * push; P[o + 2] += n[2] * push;
      if (vn < 0) {
        // r x n, and the impulse along n that stops (or bounces) the point
        const ax = ry * n[2] - rz * n[1], ay = rz * n[0] - rx * n[2], az = rx * n[1] - ry * n[0];
        const kk = 1 + (ax * ax + ay * ay + az * az) / I;
        const e = -vn > 1.5 ? K.e : 0;
        const j = -(1 + e) * vn / kk;
        V[o] += n[0] * j; V[o + 1] += n[1] * j; V[o + 2] += n[2] * j;
        W[o] += ax * j / I; W[o + 1] += ay * j / I; W[o + 2] += az * j / I;
        // friction against the sliding along the ground
        let tx = vx - n[0] * vn, ty = vy - n[1] * vn, tz = vz - n[2] * vn;
        const tl = Math.hypot(tx, ty, tz);
        if (tl > 1e-4) {
          tx /= tl; ty /= tl; tz /= tl;
          const bx = ry * tz - rz * ty, by = rz * tx - rx * tz, bz = rx * ty - ry * tx, kt = 1 + (bx * bx + by * by + bz * bz) / I;
          const jt = -Math.min(K.mu * j, tl / kt);
          V[o] += tx * jt; V[o + 1] += ty * jt; V[o + 2] += tz * jt;
          W[o] += bx * jt / I; W[o + 1] += by * jt / I; W[o + 2] += bz * jt / I;
        }
        if (-vn > 6) this._thud(i, p, -vn);
      }
    }
    if (!touched) { this.still[i] = 0; return; }
    // on the ground: rolling slowed, a tree's turning most of all
    const damp = Math.exp(-(tree ? 2.5 : 1.2) * dt);
    W[o] *= damp; W[o + 1] *= damp; W[o + 2] *= damp;
    const sp = Math.hypot(V[o], V[o + 1], V[o + 2]), sw = Math.hypot(W[o], W[o + 1], W[o + 2]);
    if (sp < 0.4 && sw < 0.5) this.still[i] += dt; else this.still[i] = 0;
    if (this.still[i] > 0.4) {
      this.state[i] = STATE.resting;
      V[o] = V[o + 1] = V[o + 2] = 0; W[o] = W[o + 1] = W[o + 2] = 0;
    }
  }
  // the points of body i that may touch the ground, into this._pts: { r (from its middle), h (their
  // distance from the world's middle) }; returns how many
  _points(i, up, tree) {
    const o = i * 3, P = this.pos, out = this._pts;
    if (!tree) {
      // (the three corners of the drawn rock (the make's template times its stretch and size, turned by
      // its turn) lowest along -up: where it touches is where it is drawn. A point straight under the
      // middle at a set depth drew a slab half buried on its edge, or a rock hanging over the ground;
      // and an impulse there could never turn it, so nothing toppled onto a face.)
      const q = this._qOf(i), d = this._t, S0 = this.stretch[o], S1 = this.stretch[o + 1], S2 = this.stretch[o + 2], sz = this.size[i];
      // down in its own axes: the inverse turn of -up
      const iq = this._iq; iq[0] = -q[0]; iq[1] = -q[1]; iq[2] = -q[2]; iq[3] = q[3];
      const m = this._t2; m[0] = -up[0]; m[1] = -up[1]; m[2] = -up[2];
      qrot(iq, m, d);
      const dx = d[0] * S0, dy = d[1] * S1, dz = d[2] * S2, H = this.hull;
      let k0 = 0, k1 = 0, k2 = 0, e0 = -Infinity, e1 = -Infinity, e2 = -Infinity;
      for (let k = 0, j = 0; k < this.hullN; k++, j += 3) {
        const e = H[j] * dx + H[j + 1] * dy + H[j + 2] * dz;
        if (e > e0) { e2 = e1; k2 = k1; e1 = e0; k1 = k0; e0 = e; k0 = k; } else if (e > e1) { e2 = e1; k2 = k1; e1 = e; k1 = k; } else if (e > e2) { e2 = e; k2 = k; }
      }
      for (let c = 0; c < 3; c++) {
        const k = (c === 0 ? k0 : c === 1 ? k1 : k2) * 3, pt = out[c];
        m[0] = H[k] * S0 * sz; m[1] = H[k + 1] * S1 * sz; m[2] = H[k + 2] * S2 * sz;
        qrot(q, m, pt.r);
        pt.h = Math.hypot(P[o] + pt.r[0], P[o + 1] + pt.r[1], P[o + 2] + pt.r[2]);
      }
      return 3;
    }
    const a0 = this._t; a0[0] = this.axis0[o]; a0[1] = this.axis0[o + 1]; a0[2] = this.axis0[o + 2];
    const ax = qrot(this._qOf(i), a0, this._t2), L = this.len[i], cm = this.cm[i];
    for (let k = 0; k < 3; k++) {
      const d = k === 0 ? -cm : k === 1 ? L - cm : 0.5 * L - cm;
      out[k].r[0] = ax[0] * d; out[k].r[1] = ax[1] * d; out[k].r[2] = ax[2] * d;
      out[k].h = Math.hypot(P[o] + out[k].r[0], P[o + 1] + out[k].r[1], P[o + 2] + out[k].r[2]);
    }
    return 3;
  }

  // a hard landing: dust (and chips off stone)
  _thud(i, p, speed) {
    const parts = this.particles;
    if (!parts || (this._thuds = (this._thuds || 0) + 1) > 12) return;
    const o = i * 3, at = [this.pos[o] + p.r[0], this.pos[o + 1] + p.r[1], this.pos[o + 2] + p.r[2]], s = this.size[i];
    parts.burst?.({ kind: 'dust', at, count: Math.min(16, 3 + Math.round(s * 2)), spread: 2 + 0.2 * speed, size: [0.5 * s + 0.3, 2 * s + 1], life: [1.5, 3.5], upward: 1 });
    if (this.kind[i] !== BODY.tree) parts.burst?.({ kind: 'chip', at, count: Math.min(10, 2 + Math.round(s * 3)), spread: 0.4 * speed, upward: 0.3 * speed, colour: this.rockAlbedo, size: [0.06 + 0.05 * s, 0.06 + 0.05 * s] });
  }
  _splash(i, up, surface, speed) {
    (this._splashed || (this._splashed = new Uint8Array(DEBRIS_N)))[i] = 1;
    const parts = this.particles; if (!parts) return;
    const r = this.R + surface, at = up.map((x) => x * r), s = this.size[i];
    parts.burst?.({ kind: 'spray', at, count: Math.min(40, 8 + Math.round(s * 6)), shape: 'ring', radius: 0.5 * s, outward: 0.25 * speed, upward: 0.45 * speed, ground: surface });
  }

  // a burning body throws flame and smoke (a few bursts a frame for them all), and burns out
  _burning(i, dt, budget) {
    this.burn[i] = Math.max(0, this.burn[i] - dt / 14);
    this.burnT[i] -= dt;
    if (this.burnT[i] > 0 || budget <= 0 || this.burn[i] < 0.35) return budget;
    this.burnT[i] = 0.18 + 0.12 * ((i * 0.618) % 1);
    const parts = this.particles; if (!parts) return budget;
    const o = i * 3, s = this.size[i], tree = this.kind[i] === BODY.tree, F = this._bF, S = this._bS, E = this._bE, at = F.at;
    at[0] = this.pos[o]; at[1] = this.pos[o + 1]; at[2] = this.pos[o + 2];
    if (tree) { const a0 = this._t; a0[0] = this.axis0[o]; a0[1] = this.axis0[o + 1]; a0[2] = this.axis0[o + 2]; const ax = qrot(this._qOf(i), a0, this._t2), d = 0.3 * this.len[i]; at[0] += ax[0] * d; at[1] += ax[1] * d; at[2] += ax[2] * d; }
    for (let j = 0; j < 3; j++) { S.at[j] = at[j]; E.at[j] = at[j]; }
    const k = this.burn[i], radius = tree ? 0.25 * this.len[i] : 0.6 * s;
    F.count = 2 + Math.round(3 * k); F.radius = S.radius = E.radius = radius; F.size[0] = 0.4 * radius + 0.3; F.size[1] = radius + 0.5; S.size[0] = radius; S.size[1] = 3 * radius + 2;
    parts.burst?.(F); parts.burst?.(S);
    if ((i + Math.floor(this.clock * 3)) % 4 === 0) parts.burst?.(E);
    return budget - 2;
  }

  // ---- drawing

  // body i into the makes (the trees' own, or ours)
  _write(i) {
    const o = i * 3, st = this.state[i];
    if (st === STATE.free) { this._hide(i); return; }
    const m = this.meta[i], P = this.inst.iP.array, Q = this.inst.iQ.array, C = this.inst.iC.array, S = this.inst.iS.array, an = this.anchor;
    const q = this._qOf(i), W = this._w;
    if (this.kind[i] === BODY.tree) {
      const a0 = this._t; a0[0] = this.axis0[o]; a0[1] = this.axis0[o + 1]; a0[2] = this.axis0[o + 2];
      const ax = qrot(q, a0, this._t2), L = this.len[i], cm = this.cm[i], base = m?.base || 0;
      // the whole tree's foot (the make's origin): its middle less (cut + 0.42 L) along its axis
      const back = base + cm, foot = W.foot;
      foot[0] = this.pos[o] - ax[0] * back; foot[1] = this.pos[o + 1] - ax[1] * back; foot[2] = this.pos[o + 2] - ax[2] * back;
      // (charred: what it was thrown with, or more as its fire burns; never less, so a tree whose fire
      // has died is black, not green again)
      const burnt = m ? (m.burnt = Math.max(m.burnt || 0, Math.min(1, this.burn[i] * 2))) : 0;
      if (m?.slot !== null && m?.slot !== undefined) {
        // (the trees' make reads these at once; it keeps nothing of the arrays)
        W.quat[0] = q[0]; W.quat[1] = q[1]; W.quat[2] = q[2]; W.quat[3] = q[3];
        this.treeMake?.set?.(m.slot, foot, W.quat, burnt);
        P[i * 8 + 3] = 0; P[i * 8 + 7] = 0; this._dirty(i);
        return;
      }
      // (our own: a trunk and a crown)
      const al = W.al; al[0] = this.align[i * 4]; al[1] = this.align[i * 4 + 1]; al[2] = this.align[i * 4 + 2]; al[3] = this.align[i * 4 + 3];
      const qa = qmul(q, al, W.qa);
      const tr = Math.max(0.12, 0.035 * (L + base));
      const mid = base + 0.5 * L, cr = m?.crown || 2, cH = Math.max(base + 0.3 * L, base + L - cr * 0.9), p = W.p, s = W.s;
      p[0] = foot[0] + ax[0] * mid; p[1] = foot[1] + ax[1] * mid; p[2] = foot[2] + ax[2] * mid; s[0] = tr; s[1] = tr; s[2] = 0.5 * L;
      // (char without embers once its own fire is under half: the make's cracks glow only above a half)
      const ch = Math.max(this.burn[i], Math.min(0.5, burnt));
      this._inst(2 * i, p, qa, 1, s, m?.trunk || BARK, ch, 0.3);
      if (!m?.stump && base + L > cH) {
        p[0] = foot[0] + ax[0] * cH; p[1] = foot[1] + ax[1] * cH; p[2] = foot[2] + ax[2] * cH; s[0] = cr; s[1] = cr; s[2] = cr * 0.85;
        this._inst(2 * i + 1, p, qa, 1, s, ch > 0.4 ? CHAR : m?.leaf || LEAF, ch * 0.6, 0.7);
      } else P[(2 * i + 1) * 4 + 3] = 0;
    } else {
      const p = W.p, s = W.s, c = W.c;
      p[0] = this.pos[o]; p[1] = this.pos[o + 1]; p[2] = this.pos[o + 2];
      s[0] = this.stretch[o]; s[1] = this.stretch[o + 1]; s[2] = this.stretch[o + 2];
      c[0] = this.colour[o]; c[1] = this.colour[o + 1]; c[2] = this.colour[o + 2];
      this._inst(2 * i, p, q, this.size[i], s, c, this.burn[i], (i * 0.37) % 1);
      P[(2 * i + 1) * 4 + 3] = 0;
    }
    this._dirty(i);
  }
  _inst(k, at, q, scale, stretch, colour, burn, seed) {
    const P = this.inst.iP.array, Q = this.inst.iQ.array, C = this.inst.iC.array, S = this.inst.iS.array, an = this.anchor, o = k * 4;
    P[o] = at[0] - an[0]; P[o + 1] = at[1] - an[1]; P[o + 2] = at[2] - an[2]; P[o + 3] = scale;
    Q[o] = q[0]; Q[o + 1] = q[1]; Q[o + 2] = q[2]; Q[o + 3] = q[3];
    C[o] = colour[0]; C[o + 1] = colour[1]; C[o + 2] = colour[2]; C[o + 3] = burn;
    S[o] = stretch[0]; S[o + 1] = stretch[1]; S[o + 2] = stretch[2]; S[o + 3] = seed;
  }
  _flush() {
    const [lo, hi] = this.dirty;
    if (hi >= lo) {
      for (const k in this.inst) { const a = this.inst[k]; a.addUpdateRange(lo * 8, (hi - lo + 1) * 8); a.needsUpdate = true; }
      this.dirty[0] = Infinity; this.dirty[1] = -1;
      markUpload();
    }
    let used = 0;
    for (let i = DEBRIS_N - 1; i >= 0; i--) if (this.state[i] !== STATE.free) { used = 2 * i + 2; break; }
    this.rockGeo.instanceCount = used;
    this.mesh.visible = used > 0 && !this.hidden;
    const an = this.anchor, c = this.cam;
    this.uniforms.uDebAnchor.value.set(an[0] - c[0], an[1] - c[1], an[2] - c[2]);
    for (const isl of this.islands) {
      if (!isl.on) continue;
      isl.u.uIsRel.value.set(isl.pos[0] - c[0], isl.pos[1] - c[1], isl.pos[2] - c[2]);
      isl.u.uIsQ.value.set(isl.q[0], isl.q[1], isl.q[2], isl.q[3]);
      isl.mesh.visible = !this.hidden;
    }
    flushUploads();
  }

  // Drawn again in the eye's slice (Powers.drawEye: the camera at 0.2 m, the terrain's depth cleared;
  // c = { renderer, rig, near }): only what is nearer than the terrain's near plane, which the near
  // scene's camera cut away (an island under a flier hovering over it was a hole down to the ground; a
  // tree whirled past a flier was cut in half). Opaque: before the effects of the slice, which blend
  // over it. Nothing is drawn when no body and no island reaches that near.
  drawEye(c) {
    if (this.hidden || !c?.renderer || !(c.near > 0)) return;
    const cam = this._eyeCam || (this._eyeCam = [0, 0, 0]), near = c.near;
    if (c.rig?.pos) { cam[0] = c.rig.pos.x; cam[1] = c.rig.pos.y; cam[2] = c.rig.pos.z; } else { cam[0] = this.cam[0]; cam[1] = this.cam[1]; cam[2] = this.cam[2]; }
    this.uniforms.uDebNear.value = near;
    let rocks = false;
    if (this.mesh.visible) {
      for (let i = 0; i < DEBRIS_N && !rocks; i++) {
        const st = this.state[i];
        if (st === STATE.free) continue;
        const m = this.meta[i];
        if (this.kind[i] === BODY.tree && m?.slot !== null && m?.slot !== undefined) continue;      // (drawn by the trees' make)
        const o = i * 3;
        if (Math.hypot(this.pos[o] - cam[0], this.pos[o + 1] - cam[1], this.pos[o + 2] - cam[2]) - this._extent(i) < near) rocks = true;
      }
    }
    if (rocks) this._drawEyeMesh(c, this.eyeMesh);
    for (const isl of this.islands) {
      if (!isl.on || !isl.mesh.visible) continue;
      const reach = isl.radius * 1.1 + Math.max(isl.bottom, isl.top || 0);
      if (Math.hypot(isl.pos[0] - cam[0], isl.pos[1] - cam[1], isl.pos[2] - cam[2]) - reach < near) this._drawEyeMesh(c, isl.eyeMesh);
    }
  }
  _drawEyeMesh(c, mesh) { mesh.visible = true; c.renderer.render(mesh, c.rig.camera); mesh.visible = false; }

  // The governor: this share of the bodies asked for is made (the rest are not thrown; the trees the
  // ability takes away are gone from the damage map all the same).
  setShare(f) { this.share = Math.max(0.1, Math.min(1, f)); }
  // the benchmark's cost test: everything of the powers out
  partOut(out) { this.hidden = !!out; this.mesh.visible = !out && this.rockGeo.instanceCount > 0; for (const isl of this.islands) isl.mesh.visible = !out && isl.on; }

  clear() {
    for (let i = 0; i < DEBRIS_N; i++) if (this.state[i] !== STATE.free) this._free(i);
    for (const isl of this.islands) if (isl.on) this._islandEnd(isl, false);
    for (const f of this.fields) f.alive = false;
    this.fields.length = 0;
    this.count = 0; this.anchored = false;
    this._splashed?.fill(0);
    this._flush();
  }

  get active() { return this.count > 0 || this.islands.some((x) => x.on); }
  stats() {
    const n = [0, 0, 0, 0, 0];
    for (let i = 0; i < DEBRIS_N; i++) n[this.state[i]]++;
    return { bodies: this.count, flying: n[STATE.flying], resting: n[STATE.resting], sinking: n[STATE.sinking], riding: n[STATE.riding], islands: this.islands.filter((x) => x.on).length, fields: this.fields.length, queries: this.queriesLast };
  }
  get triangles() { return this.rockGeo.instanceCount * this.trianglesPerRock; }
}

function smooth(a, b, x) { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
