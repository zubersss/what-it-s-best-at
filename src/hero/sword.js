// The jian in the character's right hand while the sword dao is the power chosen (docs/briefs/
// powers.md, part B): a straight double-edged sword made here in code, about two hundred
// triangles, faceted (each face its own normal, as rock and trees are drawn in the painted look).
// The owner's model holds nothing (its hands are empty and have no finger bones), so the sword is
// placed at the right hand's joint every frame, its grip across the palm.
//
// Its own axes (metres): +Y along the blade from the middle of the grip to the point, +X the way
// its "true" edge faces, +Z the blade's flat. Lit by the game's one light through the shared
// lighting chunk, with the powers' lights; the qi on its edges glows (hero.swordGlow), added over
// the light, and a pixel that glows is not counted as a lit surface by the exposure meter (a
// small bright thing must not darken the land).
import * as THREE from 'three';
import { LIGHTING_PARS } from '../render/lightingGlsl.js';
import { GRIP_ANGLE } from './heroAnim.js';

// The sword's measures (metres).
export const JIAN = {
  grip: 0.085,          // half the grip's length, from its middle
  guard: [0.085, 0.112],// the guard, along the sword
  blade: 0.84,          // the blade's length, from the guard to the point
  pommel: 0.118,        // how far the pommel reaches below the grip's middle
};
JIAN.tip = JIAN.guard[1] + JIAN.blade;
// Where the grip's middle sits in the right hand (the hand joint's own axes, metres): along the
// fingers to the middle of the palm, and in toward the palm (the relaxed fingers curl round it).
export const GRIP_AT = [-0.026, 0.108, 0.004];

// The colours: steel, the edges' brighter steel, the guard and pommel's old brass, the grip's dark
// red cord. (mat: how metal it is, and how much of the qi's glow it carries)
const STEEL = [0.60, 0.63, 0.68], EDGE = [0.80, 0.83, 0.88], BRASS = [0.66, 0.48, 0.20], CORD = [0.24, 0.06, 0.05];

// The sword's surface as plain arrays (no three): the game and the tools in Node draw the same.
// { position, normal, colour (rgb), mat (metal, glow), along (0 at the guard .. 1 at the point;
//   -1 off the blade), triangles }
export function jianGeometry() {
  const P = [], N = [], C = [], M = [], A = [];
  const tri = (a, b, c, col, metal, ga, gb, gc, la, lb, lc) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    for (const [p, g, al] of [[a, ga, la], [b, gb, lb], [c, gc, lc]]) { P.push(p[0], p[1], p[2]); N.push(nx, ny, nz); C.push(col[0], col[1], col[2]); M.push(metal, g); A.push(al); }
  };
  // a ring of 8 points round the sword's axis at height y: half-widths hx (along X) and hz (along Z)
  const ring = (y, hx, hz, lift = 0) => Array.from({ length: 8 }, (_, i) => { const a = (i + 0.5) / 8 * 2 * Math.PI, x = Math.cos(a) * hx, z = Math.sin(a) * hz; return [x, y + lift * Math.abs(x) / Math.max(hx, 1e-6), z]; });
  // the side between two rings (outward faces)
  const band = (r0, r1, col, metal) => { for (let i = 0; i < 8; i++) { const j = (i + 1) % 8; tri(r0[i], r1[i], r1[j], col, metal, 0, 0, 0, -1, -1, -1); tri(r0[i], r1[j], r0[j], col, metal, 0, 0, 0, -1, -1, -1); } };
  const cap = (r, tip, col, metal, down) => { for (let i = 0; i < 8; i++) { const j = (i + 1) % 8; if (down) tri(r[i], r[j], tip, col, metal, 0, 0, 0, -1, -1, -1); else tri(r[j], r[i], tip, col, metal, 0, 0, 0, -1, -1, -1); } };
  // the pommel: a flattened bulb under the grip
  const g = JIAN.grip, p0 = ring(-g, 0.0155, 0.0135), p1 = ring(-g - 0.012, 0.022, 0.016), p2 = ring(-g - 0.026, 0.019, 0.014);
  band(p1, p0, BRASS, 0.7); band(p2, p1, BRASS, 0.7); cap(p2, [0, -JIAN.pommel, 0], BRASS, 0.7, true);
  // the grip: wrapped cord, a little fuller in the middle
  const g0 = ring(-g, 0.0145, 0.0125), g1 = ring(0, 0.0158, 0.0135), g2 = ring(g, 0.0145, 0.0125);
  band(g0, g1, CORD, 0); band(g1, g2, CORD, 0);
  // the guard: wide along the edges, its wings swept up toward the blade
  const [gb, gt] = JIAN.guard, q0 = ring(gb, 0.03, 0.016), q1 = ring(gb + 0.009, 0.056, 0.02, 0.006), q2 = ring(gt - 0.007, 0.05, 0.018, 0.01), q3 = ring(gt, 0.02, 0.011);
  cap(q0, [0, gb - 0.002, 0], BRASS, 0.7, true); band(q0, q1, BRASS, 0.7); band(q1, q2, BRASS, 0.7); band(q2, q3, BRASS, 0.7);
  // the blade: a flattened diamond (the edges at +-X, the ridge down the middle of each flat),
  // narrowing to the point; the edges carry the qi, the ridge a little of it
  const L = JIAN.blade, base = gt, Y = [0, 0.18, 0.4, 0.62, 0.84, 0.93].map((f) => base + f * L);
  const half = (y) => { const f = (y - base) / L; return [0.0175 - 0.004 * Math.min(1, f / 0.9), 0.0034 - 0.0013 * f]; };
  const sec = Y.map((y) => { const [w, t] = half(y); return [[w, y, 0], [0, y, t], [-w, y, 0], [0, y, -t]]; });
  const al = (y) => (y - base) / L, glowAt = [1, 0.3, 1, 0.3];
  for (let s = 0; s + 1 < sec.length; s++) {
    const a = sec[s], b = sec[s + 1], ya = Y[s], yb = Y[s + 1];
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4, col = STEEL;
      tri(a[i], b[i], b[j], col, 1, glowAt[i], glowAt[i], glowAt[j], al(ya), al(yb), al(yb));
      tri(a[i], b[j], a[j], col, 1, glowAt[i], glowAt[j], glowAt[j], al(ya), al(yb), al(ya));
    }
  }
  // the point
  const tip = [0, base + L, 0], last = sec[sec.length - 1], yl = Y[Y.length - 1];
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; tri(last[j], last[i], tip, EDGE, 1, glowAt[j], glowAt[i], 1, al(yl), al(yl), 1); }
  // (the blade's base closed under the guard's top is hidden in it)
  return { position: new Float32Array(P), normal: new Float32Array(N), colour: new Float32Array(C), mat: new Float32Array(M), along: new Float32Array(A), triangles: P.length / 9 };
}

// The sword's place: a 4 x 4 (column-major, metres) taking the sword's own axes to the figure's
// frame (the frame the skeleton's root puts the figure in, before the body's turn), from the right
// hand's joint (rows of rig.world at joint j) and the skeleton's root (a uniform scale and a
// place). alpha: how far the blade is turned from the thumb's side toward the fingers (GRIP_ANGLE).
export function gripMatrix(W, j, root, alpha, out = new Float64Array(16)) {
  const m = j * 12, s = root[0], ca = Math.cos(alpha), sa = Math.sin(alpha);
  for (let e = 0; e < 3; e++) {
    const X = W[m + 4 * e], Y = W[m + 4 * e + 1], Z = W[m + 4 * e + 2];      // (row e of the hand's turn: its axes' e-th parts)
    out[e] = ca * Y - sa * Z;          // the edge
    out[4 + e] = sa * Y + ca * Z;      // the blade
    out[8 + e] = X;                    // the flat
    out[12 + e] = s * W[m + 3 + 4 * e] + root[12 + e] + GRIP_AT[0] * X + GRIP_AT[1] * Y + GRIP_AT[2] * Z;
  }
  out[3] = out[7] = out[11] = 0; out[15] = 1;
  return out;
}
// The grip's angle that keeps the point clear of the ground (on foot): the angle wanted if its
// point is above `floor` (m, the figure's frame: the soles are at -0.93), else turned toward the
// thumb's side (the blade forward of a hanging hand) just as far as clears it.
export function clearGrip(W, j, root, alpha, floor, tmp = new Float64Array(16)) {
  const tipY = (a) => { const m = gripMatrix(W, j, root, a, tmp); return m[13] + m[5] * JIAN.tip; };
  if (tipY(alpha) >= floor) return alpha;
  let lo = -0.9, hi = alpha;
  if (tipY(lo) < floor) return tipY(lo) > tipY(hi) ? lo : hi;
  for (let i = 0; i < 10; i++) { const mid = (lo + hi) / 2; if (tipY(mid) >= floor) lo = mid; else hi = mid; }
  return lo;
}

const VERT = /* glsl */`
in vec3 aCol; in vec2 aMat; in float aAlong;
out vec3 vRel; out vec3 vN; out vec3 vCol; out vec2 vMat; out float vAlong;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vRel = w.xyz; vN = normalize(mat3(modelMatrix) * normal); vCol = aCol; vMat = aMat; vAlong = aAlong;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const FRAG = /* glsl */`
${LIGHTING_PARS}
uniform float uSunVis;
uniform float uTime;                // seconds (globals.js: still in screenshots)
uniform vec4 uQi;                   // the qi: its colour (rgb) and how much of it shows (a)
in vec3 vRel; in vec3 vN; in vec3 vCol; in vec2 vMat; in float vAlong;
layout(location = 0) out vec4 fragColor;
void main() {
  vec3 N = normalize(vN);
  if (!gl_FrontFacing) N = -N;
  vec3 planetPos = uCamPlanetPos + vRel, up = normalize(planetPos), V = -normalize(vRel), L = uSunDir;
  float NL = max(dot(N, L), 0.0), NV = max(dot(N, V), 1e-3), metal = vMat.x;
  vec3 Esun = directSun(planetPos) * uSunVis * nearShadow(vRel, N);
  vec3 sky = skyLight(N, up) + planetShine(N) + homeShine(N, up);
  vec3 E = Esun * NL + sky + powerLight(vRel, N);
  // steel: little of its own colour, a hard glint of the Sun and the sky in its flats; brass
  // between; the cord as cloth
  vec3 col = vCol * E / PI * (1.0 - 0.6 * metal);
  vec3 H = normalize(L + V);
  col += vCol * Esun * NL * pow(max(dot(N, H), 0.0), 48.0) * (0.15 + 1.6 * metal);
  col += vCol * sky * (0.2 + 0.6 * pow(1.0 - NV, 3.0)) * metal / PI;
  col = aerialPerspective(col, vRel);
  // the qi on the edges, running up the blade (light of its own: after the air, not lit)
  float q = uQi.a * vMat.y;
  if (vAlong >= 0.0) q *= 0.72 + 0.28 * sin(vAlong * 31.0 - uTime * 9.0) * sin(vAlong * 13.0 + uTime * 3.7);
  vec3 glow = min(uQi.rgb * (q * 2.4) * uExposure, vec3(12.0));
  // (a pixel that glows is no lit surface to the meter)
  fragColor = vec4(min(col * uExposure + glow, vec3(60000.0)), q > 0.3 ? 0.0 : 1.0);
}`;

// The qi's colour: white gold at the blade, cyan at the edge (the power's colour, powerDefs.js).
const QI = [0.78, 0.95, 1.0];

export class Sword {
  // hero: the Hero, whose figure holds it (its lighting uniforms are shared).
  constructor(hero) {
    const geo = jianGeometry(), g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(geo.position, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(geo.normal, 3));
    g.setAttribute('aCol', new THREE.BufferAttribute(geo.colour, 3));
    g.setAttribute('aMat', new THREE.BufferAttribute(geo.mat, 2));
    g.setAttribute('aAlong', new THREE.BufferAttribute(geo.along, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.4, 0), 0.65);
    this.triangles = geo.triangles;
    this.qi = new THREE.Vector4(QI[0], QI[1], QI[2], 0);
    this.uniforms = { ...hero.uniforms, uQi: { value: this.qi } };
    this.material = new THREE.ShaderMaterial({ name: 'Jian', glslVersion: THREE.GLSL3, defines: { ...hero.material.defines }, uniforms: this.uniforms, vertexShader: VERT, fragmentShader: FRAG });
    this.mesh = new THREE.Mesh(g, this.material);
    this.mesh.matrixAutoUpdate = false; this.mesh.frustumCulled = false; this.mesh.visible = false;
    this.mesh.userData.shadowFocus = hero.group;          // (its shadow in the figure's own tile)
    this.mesh.renderOrder = 1;
    this.light = false;                                   // governor ('figure'): no shadow of it
    this._m = new Float64Array(16);
  }

  // Each frame once the skeleton is posed (Hero.updateHands): the sword into the right hand.
  // body: the body's matrix (column-major 16, the figure's frame to the group's); W, j, root: the
  // skeleton's joints, the hand's index, its root; alpha: the grip's angle; group: the group's
  // world matrix (a Matrix4: the mesh's own is set here, as its matrix is not updated by three).
  place(body, W, j, root, alpha, group) {
    const m = gripMatrix(W, j, root, alpha, this._m), e = this.mesh.matrix.elements, b = body;
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) e[c * 4 + r] = b[r] * m[c * 4] + b[4 + r] * m[c * 4 + 1] + b[8 + r] * m[c * 4 + 2] + b[12 + r] * m[c * 4 + 3];
    this.mesh.matrixWorld.multiplyMatrices(group, this.mesh.matrix);
  }
  // The qi's glow (0..1).
  set glow(v) { this.qi.w = Math.max(0, Math.min(1, v)); }
  get glow() { return this.qi.w; }
}
