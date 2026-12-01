// The powers' effects (src/powers/fx.js, src/fx/particles.js, src/powers/debris.js, the last pass in
// src/post/post.js), without a browser:
//  1. every shader against a phone's limits (varyings, uniform vectors and textures by stage), no
//     gl_FragColor, no word GLSL ES 3 reserves as a name, no bare integer where a float belongs;
//  2. every shader's own text parsed and run in Node (scripts/lib/glslRun.mjs, the lighting chunk
//     stood in for): the names it uses are declared, and a vertex of every shape run through its
//     vertex shader and then its fragment shader lands where the shape is, with a finite colour
//     (added light with alpha 0, lit surfaces blended or with alpha 1);
//  3. the last pass's bend of light and shimmer (their own text): nothing moves inside the core or
//     outside the shimmer, light is bent toward the middle, and the bend fades far out;
//  4. the shapes' handles: lives and fades, crescents flying their range, rings growing and hugging
//     the ground, the sword pool handed out and given back whole, the marker of every kind, flashes
//     fading, the sky's slot found.
//   node scripts/fx-test.mjs [--break limits|typo|pow|link|bend|pool|fade]
import * as THREE from 'three';
import { runGlsl, GLSL_RESERVED } from './lib/glslRun.mjs';
import { countVaryings, PHONE } from './lib/glLimits.mjs';
import { LIGHTING_PARS } from '../src/render/lightingGlsl.js';
import { Particles } from '../src/fx/particles.js';
import { PowerFx, FX_GLSL, FX_MAX } from '../src/powers/fx.js';
import { Debris } from '../src/powers/debris.js';
import { PostPipeline, POST_FX, POST_FX_GLSL } from '../src/post/post.js';
import { G } from '../src/render/globals.js';
import { PowerLights, LIGHT_CAP } from '../src/powers/lights.js';
import { STORM } from '../src/weather/storm.js';

const brk = process.argv.includes('--break') ? process.argv[process.argv.indexOf('--break') + 1] : '';
let failed = 0;
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'}  ${what}`); if (!ok) failed++; };

// ---- a place: a world 250 km in radius, the camera 1000 m up, looking east along the ground
const R = 250000, eye = new THREE.Vector3(0, 0, R + 1000);
const camera = new THREE.PerspectiveCamera(60, 2.14, 0.5, 40000);
G.uViewport.value.set(1980, 924);             // (the picture's size: a pixel's angle is worked out from it)
camera.up.set(0, 0, 1); camera.position.set(0, 0, 0); camera.lookAt(1, 0, 0); camera.updateMatrixWorld(); camera.updateProjectionMatrix();
const rig = { pos: eye, fov: 60, forward: new THREE.Vector3(1, 0, 0), right: new THREE.Vector3(0, -1, 0), up: new THREE.Vector3(0, 0, 1), heroRel: new THREE.Vector3(0, 0, 0), camera, localUp: [0, 0, 1] };
const at = (east, north, up) => [east, north, R + 1000 + up];          // (planet axes: east is +x here, near enough)
const hs = { waterDepth: 0, calls: 0, height(x, y, z) { this.calls++; return 950 + 10 * Math.sin(y * 4000); } };
const world = { radius: R, gravity: 9.81, surface: { dust: [0.2, 0.18, 0.12] } };

// ---- the shapes made, one of each, in front of the camera
const fx = new PowerFx(null); fx.setWorld(world, hs);
const parts = new Particles(null); parts.setWorld(world, hs);
const deb = new Debris(null, parts); deb.setWorld(world, hs);
const shapes = {
  crescent: fx.crescent({ from: at(300, 0, 0), dir: [1, 0, 0], up: [0, 0, 1], span: 60, colour: [0.62, 0.95, 0.82], thickness: 3 }),
  fireball: fx.fireball({ at: at(250, 20, 10), radius: 6, colour: [1, 0.45, 0.12] }),
  flame: fx.flame({ from: at(30, -5, 0), dir: [1, 0, -0.1], reach: 60, half: 0.18, colour: [1, 0.45, 0.12] }),
  tornado: fx.tornado({ at: at(800, 100, -50), radius: 20, height: 900, rise: 0 }),
  hole: fx.blackHole({ at: at(900, 0, 100), radius: 40, disc: 250 }),
  giant: fx.giantSword({ at: at(1500, 0, 200), dir: [0, 0, -1], up: [0, 1, 0], length: 2000, width: 90 }),
  dome: fx.dome({ at: at(0, 0, -50), radius: 600 }),
  ring: fx.ring({ at: at(500, 0, -50), radius: 120, width: 15, speed: 200 }),
  dust: fx.ring({ at: at(520, 0, -50), radius: 90, width: 25, dust: true, colour: [0.3, 0.27, 0.22] }),
  meteor: fx.meteor({ from: at(3000, 0, 20000), to: at(1200, 0, -50), at: at(2000, 0, 8000), radius: 30 }),
  sky: fx.skyLine({ a: at(2000, -20000, 4000), b: at(2000, 20000, 4000), width: 40 }),
};
const swords = fx.swords({ count: 50, colour: [1, 0.92, 0.7] });
for (let k = 0; k < 50; k++) swords.set(k, at(400 + k, (k - 25) * 4, 20), [0, 0, -1], [0, 1, 0], 6, 1);
fx.marker({ kind: 'ring', at: at(450, 0, -50), up: [0, 0, 1], dir: [1, 0, 0], size: { r: 80 }, colour: [1, 0.45, 0.12] });
fx.update(0.016, rig, 0);
fx.drawWorld({ renderer: null, rig, aspect: 2.14, near: 0.5, far: 40000 }, new THREE.Scene());
parts.update(0, rig, 0);
parts.burst({ kind: 'smoke', at: at(200, 0, 0), count: 4, seed: 1 });
parts.burst({ kind: 'flame', at: at(200, 0, 0), count: 4, seed: 2 });
parts.update(0.3, rig, 0);
parts.drawWorld({ renderer: null, rig, aspect: 2.14, near: 0.5, far: 40000 }, new THREE.Scene());
deb.rock({ at: at(150, 5, -40), size: 2, kind: 'rock' });
deb.island({ at: at(170, -30, -50), radius: 15 });
deb.update(0.016, rig, 0);

// (a name misspelt in a shader: its run in Node must fail)
// (a square taken by pow() of a base that may be under nought: the lint must find it)
if (brk === 'pow') fx.holeRing.material.fragmentShader = fx.holeRing.material.fragmentShader.replace('exp(-d1 * d1)', 'exp(-pow(r - 1.06, 2.0))');
// (an input of a fragment stage of another type than its vertex stage's output: the link fails on a device)
if (brk === 'link') fx.domeMesh.material.fragmentShader = fx.domeMesh.material.fragmentShader.replace('in vec2 vDm;', 'in vec3 vDm;');
if (brk === 'typo') fx.crescentMesh.material.fragmentShader = fx.crescentMesh.material.fragmentShader.replace('fxNoise(vec2(vC.z', 'fxNoize(vec2(vC.z');

// ---- 1. the limits
const MATERIALS = {
  'particles (lit)': parts.lit.mesh, 'particles (glowing)': parts.glow.mesh,
  crescents: fx.crescentMesh, fireballs: fx.fireballMesh, flames: fx.flameMesh, tornadoes: fx.tornadoMesh,
  'hole core': fx.holeCore, 'hole ring': fx.holeRing, 'hole disc': fx.holeDisc, swords: fx.swordMesh, ribbons: fx.ribbonMesh,
  domes: fx.domeMesh, rings: fx.ringMesh, 'dust rings': fx.dustRingMesh, meteors: fx.meteorMesh, 'sky lines': fx.skyLineMesh,
  marker: fx.markMesh, 'marker (faint)': fx.markFaint,
  'debris rocks': deb.mesh, 'debris island': deb.islands[0].mesh,
  'debris rocks (eye)': deb.eyeMesh, 'debris island (eye)': deb.islands[0].eyeMesh,
};
const DEPTHS = { 'debris rocks (depth)': [deb.mesh, deb.depthMaterial], 'debris island (depth)': [deb.islands[0].mesh, deb.islands[0].depthMaterial] };
const texts = (m) => {
  const defs = Object.entries(m.defines || {}).map(([k, v]) => `#define ${k} ${v}`).join('\n');
  return { vs: `${defs}\n${m.vertexShader}`, fs: `${defs}\n${m.fragmentShader}` };
};
const ROWS = { float: 1, int: 1, uint: 1, bool: 1, vec2: 1, vec3: 1, vec4: 1, ivec2: 1, ivec3: 1, ivec4: 1, mat2: 2, mat3: 3, mat4: 4 };
const SAMPLER = /^(u|i)?sampler/;
// (an upper bound: every uniform the text names besides declaring it; three's own matrices when named)
function uniformUse(text) {
  const code = text.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/.*$/gm, ' ');
  const defs = {}; for (const m of code.matchAll(/^[ \t]*#[ \t]*define[ \t]+(\w+)[ \t]+(\d+)/gm)) defs[m[1]] = +m[2];
  let vectors = 0, samplers = 0;
  const seen = new Set();
  for (const m of code.matchAll(/\buniform\s+(?:highp\s+|mediump\s+|lowp\s+)?(\w+)\s+(\w+)\s*(?:\[\s*(\w+)\s*\])?\s*;/g)) {
    const [, type, name, size] = m;
    if (seen.has(name)) continue; seen.add(name);
    const uses = (code.match(new RegExp(`\\b${name}\\b`, 'g')) || []).length;
    if (uses < 2) continue;
    const n = size === undefined ? 1 : /^\d+$/.test(size) ? +size : (defs[size] || 1);
    if (SAMPLER.test(type)) samplers += n; else vectors += (ROWS[type] || 4) * n;
  }
  for (const [name, rows] of [['projectionMatrix', 4], ['viewMatrix', 4], ['modelMatrix', 4], ['modelViewMatrix', 4], ['normalMatrix', 3], ['cameraPosition', 1]]) if (new RegExp(`\\b${name}\\b`).test(code)) vectors += rows;
  return { vectors, samplers };
}
// our own part of a text (the lighting chunk is the game's, checked where it was written)
const own = (t) => t.split(LIGHTING_PARS).join('\n');
function lint(t) {
  const out = [];
  const lines = own(t).replace(/\/\*[\s\S]*?\*\//g, ' ').split('\n');
  for (const raw of lines) {
    const line = raw.replace(/\/\/.*$/, '');
    if (/^\s*#/.test(line)) continue;
    // a word GLSL ES 3 reserves, declared as a name
    for (const m of line.matchAll(/\b(?:float|int|bool|vec[234]|mat[234]|ivec[234])\s+(\w+)/g)) if (GLSL_RESERVED.has(m[1])) out.push(`reserved name ${m[1]}: ${line.trim()}`);
    // a bare integer where a float belongs (GLSL ES 3 has no implicit conversion): outside [] and the int-typed lines
    // pow() of a number under nought is undefined (NaN on some phones): a base with a minus in it must be held at nought
    for (let k = line.indexOf('pow('); k >= 0; k = line.indexOf('pow(', k + 4)) {
      if (k > 0 && /[\w.]/.test(line[k - 1])) continue;
      let d = 0, j = k + 4;
      for (; j < line.length; j++) { const ch = line[j]; if (ch === '(') d++; else if (ch === ')') { if (d === 0) break; d--; } else if (ch === ',' && d === 0) break; }
      const base = line.slice(k + 4, j).trim();
      if (base.includes('-') && !/^(max|abs|clamp|exp|sqrt)\(/.test(base)) out.push(`pow of a base that may be under nought (${base}): ${line.trim()}`);
    }
    if (/\bint\s+\w+\s*=|\bfor\s*\(/.test(line)) continue;
    const bare = line.replace(/\[[^\]]*\]/g, '[]').replace(/layout\s*\([^)]*\)/g, '').replace(/\bint\s*\([^()]*\)/g, 'int()');
    for (const m of bare.matchAll(/(?<![\w.])(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?(?![\w.])/g)) if (!/[.eE]/.test(m[0])) out.push(`bare integer ${m[0]}: ${line.trim()}`);
  }
  return out;
}
// a stage's in or out declarations (our own part of it), name -> type
function varyingDecls(t, q) {
  const re = new RegExp('^\\s*' + q + '\\s+(?:highp\\s+|mediump\\s+|lowp\\s+|flat\\s+)?(\\w+)\\s+(\\w+)\\s*;', 'gm');
  return new Map([...own(t).replace(/\/\/.*$/gm, '').matchAll(re)].map((m) => [m[2], m[1]]));
}
const limits = brk === 'limits' ? { ...PHONE, vertVectors: 60 } : PHONE;
const rows = [];
for (const [name, mesh] of Object.entries(MATERIALS)) {
  const { vs, fs } = texts(mesh.material), v = uniformUse(vs), f = uniformUse(fs), vary = countVaryings(vs, fs);
  const bad = [];
  if (vary > limits.varyings) bad.push(`${vary} varyings`);
  if (v.vectors > limits.vertVectors) bad.push(`${v.vectors} vertex vectors`);
  if (f.vectors > limits.fragVectors) bad.push(`${f.vectors} fragment vectors`);
  if (v.samplers > limits.vertTextures || f.samplers > limits.fragTextures || v.samplers + f.samplers > limits.textures) bad.push(`${v.samplers}+${f.samplers} textures`);
  if (/gl_FragColor/.test(fs)) bad.push('gl_FragColor');
  if (!/layout\s*\(\s*location\s*=\s*0\s*\)\s*out\s+vec4\s+fragColor/.test(fs)) bad.push('no fragColor');
  if ((vs + fs).includes('`')) bad.push('a backtick');
  // (the link: every input of the fragment stage is an output of the vertex stage, of the same type)
  const outs = varyingDecls(vs, 'out'), ins = varyingDecls(fs, 'in');
  for (const [nm, ty] of ins) if (outs.get(nm) !== ty) bad.push(`the fragment's input ${ty} ${nm} is ${outs.has(nm) ? 'the vertex stage\'s output as a ' + outs.get(nm) : 'no output of the vertex stage'}`);
  const l = [...lint(vs), ...lint(fs)];
  if (l.length) bad.push(...l.slice(0, 3));
  rows.push(`${name}: ${vary} varyings, ${v.vectors}/${f.vectors} vectors, ${v.samplers}/${f.samplers} textures`);
  if (bad.length) check(false, `${name}: ${bad.join('; ')}`);
}
check(rows.length === Object.keys(MATERIALS).length, `every shader within a phone's limits (${rows.length} materials)`);
for (const r of rows) console.log(`        ${r}`);

// ---- 2. the shaders' own text, run
const STUB = /* glsl */`
#define PI 3.14159265359
uniform float uExposure;
uniform vec3 uSunDir;
uniform vec3 uCamPlanetPos;
uniform float uRTop;
uniform vec4 uPaint;
vec3 directSun(vec3 p) { return vec3(1.0, 0.98, 0.95); }
vec3 skyLight(vec3 n, vec3 u) { return vec3(0.15, 0.2, 0.3); }
vec3 planetShine(vec3 n) { return vec3(0.0); }
vec3 powerLight(vec3 r, vec3 n) { return vec3(0.0); }
float nearShadow(vec3 r, vec3 n) { return 1.0; }
float groundDiffuse(vec3 n, vec3 l, vec3 v, float s) { return max(dot(n, l), 0.0) / PI; }
float paintLit(float x) { return max(x, 0.0); }
vec3 paintColour(vec3 c) { return c; }
vec3 aerialPerspective(vec3 c, vec3 r) { return c; }
vec3 haT(vec3 r, vec2 uv) { return vec3(0.9); }
`;
const VERT_PRE = 'uniform mat4 viewMatrix;\nuniform mat4 projectionMatrix;\nvec3 position;\nvec3 normal;\nvec2 uv;\nvec4 gl_Position;\nint gl_InstanceID;\n';
const FRAG_PRE = 'vec4 gl_FragCoord;\nvec3 dFdx(vec3 x) { return vec3(0.01, 0.0, 0.0); }\nvec3 dFdy(vec3 x) { return vec3(0.0, 0.01, 0.0); }\nfloat fwidth(float x) { return 0.01; }\n';
// a call hazeAffine(a, b, T, L0, Lg); -> { T = haT(a, b); L0 = vec3(0.0); Lg = vec3(0.0); }
function unHaze(t) {
  let k;
  while ((k = t.indexOf('hazeAffine(')) >= 0) {
    let d = 0, i = k + 'hazeAffine('.length, start = i, args = [];
    for (; i < t.length; i++) {
      const c = t[i];
      if (c === '(') d++;
      else if (c === ')') { if (d === 0) break; d--; } else if (c === ',' && d === 0) { args.push(t.slice(start, i).trim()); start = i + 1; }
    }
    args.push(t.slice(start, i).trim());
    const end = t.indexOf(';', i);
    t = `${t.slice(0, k)}{ ${args[2]} = haT(${args[0]}, ${args[1]}); ${args[3]} = vec3(0.0); ${args[4]} = vec3(0.0); }${t.slice(end + 1)}`;
  }
  return t;
}
function runnable(text, stage) {
  let t = text.split(LIGHTING_PARS).join(STUB);
  t = unHaze(t);
  t = t.replace(/layout\s*\(\s*location\s*=\s*0\s*\)\s*out\s+/g, '');
  t = t.replace(/^(\s*)(?:in|out)\s+(vec[234]|float|int|mat[34])\s+/gm, '$1$2 ');
  t = t.replace(/\bdiscard\s*;/g, 'return;');
  if (!t.includes('uniform vec4 uPaint') && /uPaint/.test(t)) t = 'uniform vec4 uPaint;\n' + t;
  return (stage === 'v' ? VERT_PRE : FRAG_PRE) + t;
}
// a uniform map as the page would hand it, plus the stand-ins' own
function values(material) {
  const u = { uExposure: 1, uSunDir: [0.3, 0, 0.95], uCamPlanetPos: [eye.x, eye.y, eye.z], uRTop: 1e9, uPaint: [0, 1, 1, 0], viewMatrix: camera.matrixWorldInverse, projectionMatrix: camera.projectionMatrix };
  for (const [k, v] of Object.entries(material.uniforms)) if (!(k in u) && v && v.value !== undefined && v.value !== null) u[k] = v.value;
  return u;
}
const finite = (a) => a.every((x) => Number.isFinite(x));
const ndc = (p) => [p[0] / p[3], p[1] / p[3], p[2] / p[3]];
// runs a vertex (attributes as globals) and then the fragment with its outputs; returns both stages' results
// over: varyings to set for the fragment (the middle of a billboard, of a ribbon: a vertex is at its edge)
function pipe(name, mesh, material, vertexOf, inst = 0, over = null) {
  const { vs, fs } = texts(material);
  let V, F;
  try { V = runGlsl(runnable(vs, 'v'), values(material)).fn; } catch (e) { check(false, `${name}: the vertex shader does not run in Node: ${e.message}`); return null; }
  try { F = runGlsl(runnable(fs, 'f'), values(material)).fn; } catch (e) { check(false, `${name}: the fragment shader does not run in Node: ${e.message}`); return null; }
  V.reset?.();
  const g = V.globals;
  const geo = mesh.geometry;
  for (const k in geo.attributes) {
    const a = geo.attributes[k], idx = a.isInstancedBufferAttribute ? inst : vertexOf;
    const v = Array.from(a.array.slice(idx * a.itemSize, idx * a.itemSize + a.itemSize));
    if (k in g || k === 'position' || k === 'normal') g[k] = a.itemSize === 1 ? v[0] : v;
  }
  if ('gl_InstanceID' in g) g.gl_InstanceID = inst;
  V.main();
  const clip = g.gl_Position;
  F.reset?.();
  const h = F.globals;
  for (const k in h) if (k in g && k !== 'gl_Position') h[k] = Array.isArray(g[k]) ? g[k].slice() : g[k];
  for (const k in over || {}) { const v = over[k]; if (Array.isArray(v)) for (let j = 0; j < v.length; j++) h[k][j] = v[j]; else h[k] = v; }
  h.gl_FragCoord = [0, 0, 0.5, 1 / clip[3]];
  F.main();
  return { clip, colour: h.fragColor, v: g };
}
const where = {
  crescents: [fx.crescentMesh, 33 * 2 * 0 + 32], fireballs: [fx.fireballMesh, 0], flames: [fx.flameMesh, 25 * 10 + 12], tornadoes: [fx.tornadoMesh, 29 * 12 + 8],
  'hole core': [fx.holeCore, 0], 'hole ring': [fx.holeRing, 2], 'hole disc': [fx.holeDisc, 9 * 20 + 4], ribbons: [fx.ribbonMesh, 10],
  domes: [fx.domeMesh, 49 * 12 + 20], rings: [fx.ringMesh, 97 * 1 + 40], 'dust rings': [fx.dustRingMesh, 97 * 1 + 40], meteors: [fx.meteorMesh, 5], 'sky lines': [fx.skyLineMesh, 48],
  marker: [fx.markMesh, 10], 'marker (faint)': [fx.markFaint, 10], swords: [fx.swordMesh, 3],
};
// (where in each shape the fragment is asked: its middle across)
const MIDDLE = {
  crescents: { vC: [0, 0.1] }, fireballs: { vQ: [0.2, 0.1] }, 'hole core': { vQ: [0.2, 0.1] }, 'hole ring': { vQ: [1.06, 0] },
  ribbons: { vRb: [0.3, 0] }, 'sky lines': { vSl: [0.5, 0] }, marker: { vMk: [0] }, 'marker (faint)': { vMk: [0] },
  rings: { vRg: [0.3, 0.2] }, 'dust rings': { vRg: [0.3, 0.2] }, 'particles (lit)': { vA: [0.05, 0.02] }, 'particles (glowing)': { vA: [0.05, 0.02] },
};
const ADDED = new Set(['crescents', 'fireballs', 'flames', 'hole ring', 'hole disc', 'ribbons', 'domes', 'rings', 'sky lines', 'marker', 'marker (faint)', 'swords', 'particles (glowing)']);
let ran = 0;
const runRows = [];
for (const [name, [mesh, vtx]] of Object.entries(where)) {
  const inst = name === 'dust rings' ? 1 : 0;
  const r = pipe(name, mesh, mesh.material, vtx, inst, MIDDLE[name]);
  if (!r) continue;
  ran++;
  const p = ndc(r.clip), c = r.colour;
  const inFront = r.clip[3] > 0 && finite(r.clip);
  // (light added with alpha 0, and some of it; the black core all alpha; lit dust some colour and some alpha)
  const shows = name === 'hole core' ? c[3] > 0.5 && c[0] === 0 : ADDED.has(name) ? c[0] + c[1] + c[2] > 1e-3 : c[3] > 0.01 && c[0] + c[1] + c[2] > 1e-4;
  const ok = inFront && finite(c) && c.every((x) => x >= 0) && shows && (ADDED.has(name) ? c[3] === 0 : c[3] >= 0 && c[3] <= 1);
  runRows.push(`${name}: at (${p[0].toFixed(2)}, ${p[1].toFixed(2)}) on screen, colour ${c.map((x) => x.toPrecision(2)).join(' ')}`);
  if (!ok) check(false, `${name}: run through both stages, clip ${r.clip.map((x) => x.toPrecision(3))} colour ${c}`);
}
// particles: a live one, and one not yet born (thrown out of the picture)
{
  const s = parts.lit.next - 1;
  const r = pipe('particles (lit)', parts.lit.mesh, parts.lit.material, 2, (s + parts.lit.n) % parts.lit.n, MIDDLE['particles (lit)']);
  const g = pipe('particles (glowing)', parts.glow.mesh, parts.glow.material, 2, 0, MIDDLE['particles (glowing)']);
  if (r && g) {
    ran += 2;
    const okL = r.clip[3] > 0 && finite(r.colour) && r.colour[3] > 0.01 && r.colour[3] <= 1, okG = g.clip[3] > 0 && finite(g.colour) && g.colour[3] === 0 && g.colour[0] > 1e-3;
    if (!okL || !okG) check(false, `particles: lit ${r.colour} glowing ${g.colour}`);
    runRows.push(`particles: lit at (${ndc(r.clip).map((x) => x.toFixed(2)).slice(0, 2)}), glowing colour ${g.colour.map((x) => x.toPrecision(2))}`);
    const dead = pipe('particles (dead)', parts.lit.mesh, parts.lit.material, 0, parts.lit.n - 1);
    if (dead && dead.clip.join() !== '2,2,2,1') check(false, `a dead particle is not thrown out of the picture (${dead.clip})`);
  }
}
deb.uniforms.uDebNear.value = 1e6;          // (the eye's slice reaching past everything: its pixels drawn)
for (const [name, [mesh, mat]] of Object.entries({ ...Object.fromEntries(['debris rocks', 'debris island', 'debris rocks (eye)', 'debris island (eye)'].map((n) => [n, [MATERIALS[n], MATERIALS[n].material]])), ...DEPTHS })) {
  const r = pipe(name, mesh, mat, 3, 0);
  if (!r) continue;
  ran++;
  const ok = r.clip[3] > 0 && finite(r.colour) && r.colour[3] === 1;
  if (!ok) check(false, `${name}: clip ${r.clip} colour ${r.colour}`);
  runRows.push(`${name}: at (${ndc(r.clip).map((x) => x.toFixed(2)).slice(0, 2)}), colour ${r.colour.map((x) => x.toPrecision(2))}`);
}
check(ran === Object.keys(where).length + 2 + 6, `every shader's own text runs in Node, a vertex of each through both stages (${ran})`);
// the eye's slice of the debris throws away what lies beyond the terrain's near plane (drawn by the near scene)
{
  const r0 = pipe('debris rocks (eye)', deb.eyeMesh, deb.eyeMesh.material, 3, 0);
  deb.uniforms.uDebNear.value = 0.5 * r0.clip[3];
  const r1 = pipe('debris rocks (eye)', deb.eyeMesh, deb.eyeMesh.material, 3, 0);
  deb.uniforms.uDebNear.value = 0;
  check(r0.colour[3] === 1 && !(r1.colour?.[3] > 0), `the debris' eye slice draws what is nearer than the near plane and nothing beyond it (${r0.clip[3].toFixed(1)} m away: alpha ${r0.colour[3]}, then with the plane at half that: ${r1.colour?.[3] ?? 'nothing'})`);
}
for (const r of runRows) console.log(`        ${r}`);
// the fireball is where it was put: the middle of its billboard projects where its middle does
{
  const r = pipe('fireballs', fx.fireballMesh, fx.fireballMesh.material, 0, 0), c = new THREE.Vector3(250, 20, 10).applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix);
  const p = ndc(r.clip);
  check(Math.abs(p[0] - c.x) < 0.25 && Math.abs(p[1] - c.y) < 0.25, `a fireball's billboard is drawn round its middle (${p[0].toFixed(2)}, ${p[1].toFixed(2)} by (${c.x.toFixed(2)}, ${c.y.toFixed(2)}))`);
}

// ---- 3. the last pass's bend and shimmer
let postText = POST_FX_GLSL;
if (brk === 'bend') postText = postText.replace('float rs = r - lens.w * R * R / r * fade;', 'float rs = r + lens.w * R * R / r * fade;');
const P = runGlsl(postText).fn;
const lens = [0.5, 0.5, 0.05, 0.5], aspect = 2;
const inside = P.lensUv([0.51, 0.52], lens, aspect), near = P.lensUv([0.5 + 0.06 / aspect, 0.5], lens, aspect), far = P.lensUv([0.5 + 0.6 / aspect, 0.5], lens, aspect);
check(Math.abs(inside[0] - 0.51) < 1e-6 && Math.abs(inside[1] - 0.52) < 1e-6, 'inside the core nothing is moved');
check(near[0] < 0.5 + 0.06 / aspect - 0.005, `just outside the core the light comes from nearer its middle (${(((0.5 + 0.06 / aspect) - near[0]) * aspect).toFixed(3)} of the picture's height)`);
check(Math.abs(far[0] - (0.5 + 0.6 / aspect)) < 1e-6, 'far out the picture is not bent');
let jumps = 0, last = null;
for (let x = 0.051; x < 0.6; x += 0.002) { const u = P.lensUv([0.5 + x / aspect, 0.5], lens, aspect)[0]; if (last !== null && Math.abs(u - last) > 0.02) jumps++; last = u; }
check(jumps === 0, 'the bend has no seam from the core out');
const sh = [0.3, 0.6, 0.1, 0.003];
const out = P.shimmerUv([0.9, 0.1], sh, aspect, 1.5), inn = P.shimmerUv([0.31, 0.6], sh, aspect, 1.5);
check(out[0] === 0.9 && out[1] === 0.1 && Math.hypot(inn[0] - 0.31, inn[1] - 0.6) <= 0.0031 * Math.SQRT2, 'the shimmer moves the picture only near the heat, and by no more than its strength');
// the last pass itself, run: nothing changes while the powers ask nothing of it; the flash brightens,
// the bend moves what is seen near the core
{
  const post = new PostPipeline(null, {});
  const cm = post.compositeMat, u = {};
  for (const [k, v] of Object.entries(cm.uniforms)) u[k] = v.value;
  const pic = { sample: (c) => [0.05 + 0.4 * c[0], 0.05 + 0.3 * c[1], 0.1, 1] };
  Object.assign(u, { tScene: pic, tBloom: pic, tShaft: pic, tBlueNoise: { sample: () => [0.5, 0, 0, 1] } });
  const text = cm.fragmentShader.replace(/^\s*precision\s+\w+\s+\w+\s*;/gm, '');
  let C;
  try { C = runGlsl(runnable(text, 'f'), u).fn; } catch (e) { check(false, `the last pass does not run in Node: ${e.message}`); }
  if (C) {
    const at = (uv, set = {}) => { C.reset(); for (const k in set) C.globals[k] = set[k]; C.globals.vUv = uv.slice(); C.globals.gl_FragCoord = [10, 10, 0.5, 1]; C.main(); return C.globals.outColor.slice(0, 3); };
    const base = at([0.55, 0.5]);
    const runWith = (name, value) => { const was = u[name]; u[name] = value; const F = runGlsl(runnable(text, 'f'), u).fn; u[name] = was; F.reset(); F.globals.vUv = [0.55, 0.5]; F.globals.gl_FragCoord = [10, 10, 0.5, 1]; F.main(); return F.globals.outColor.slice(0, 3); };
    const offMoved = runWith('uLens', [0.2, 0.9, 0.05, 0]), lensOn = runWith('uLens', [0.5, 0.5, 0.04, 0.5]), flashOn = runWith('uFlashFx', [2, 2, 2, 0]);
    const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    check(d(base, offMoved) === 0 && d(base, lensOn) > 0.002 && flashOn[0] > base[0] + 0.05, `the last pass runs: unchanged with the powers' parts off (${d(base, offMoved)}), the bend moves what is seen (${d(base, lensOn).toFixed(3)}), the flash brightens (${base[0].toFixed(2)} -> ${flashOn[0].toFixed(2)})`);
  }
}
// POST_FX is let go once used: a value nobody writes again is gone the next frame
{
  const post = Object.create(PostPipeline.prototype);
  post.instant = false; post.fxTime = 0;
  const cm = { uLens: { value: new THREE.Vector4() }, uShimmer: { value: new THREE.Vector4() }, uFlashFx: { value: new THREE.Vector4() } };
  post.lens({ uv: [0.4, 0.5], radius: 0.05, strength: 0.5 });
  post.flash({ amount: 2 });
  post._powerFx(cm, 0.016);
  const first = [cm.uLens.value.w, cm.uFlashFx.value.x];
  post._powerFx(cm, 0.016);
  check(first[0] === 0.5 && first[1] === 2 && cm.uLens.value.w === 0 && cm.uFlashFx.value.x === 0, 'the last pass takes the lens and the flash for one picture, then lets them go');
  POST_FX.on = false; post.lens({ uv: [0.4, 0.5], radius: 0.05, strength: 0.5 }); post.shimmer({ uv: [0.4, 0.5], radius: 0.1 }); post._powerFx(cm, 0.016); POST_FX.on = true;
  check(cm.uShimmer.value.w === 0 && cm.uLens.value.w === 0.5, 'the governor\'s step takes the shimmer away and leaves the singularity\'s bend');
}

// ---- 4. the handles
{
  const f = new PowerFx(null); f.setWorld(world, hs);
  const c = f.crescent({ from: at(0, 0, 0), dir: [1, 0, 0], up: [0, 0, 1], span: 40, speed: 140, range: 300 });
  const short = f.fireball({ at: at(10, 0, 0), radius: 2, life: 0.5 });
  let crescentGone = -1, t = 0, alphaAtEnd = 1;
  for (; t < 4; t += 1 / 30) {
    f.update(1 / 30, rig, 0);
    if (short.alive && t > 0.4) alphaAtEnd = f.U.uFbC.value[0].w;
    if (!c.alive && crescentGone < 0) crescentGone = t;
  }
  check(Math.abs(crescentGone - 300 / 140) < 0.1 && Math.abs(c.travelled - 300) < 6, `a crescent flies its range and ends (${c.travelled.toFixed(0)} m in ${crescentGone.toFixed(2)} s)`);
  check(!short.alive && alphaAtEnd < 0.6, `a shape with a life fades out at its end and is let go (alpha ${alphaAtEnd.toFixed(2)} at the last tenth)`);
  // rings: grow, hug the ground, fade at their reach
  hs.calls = 0;
  const ring = f.ring({ at: at(0, 0, -50), up: [0, 0, 1], radius: 10, width: 8, speed: 100, maxRadius: 300 });
  for (let k = 0; k < 120; k++) f.update(1 / 30, rig, 0);
  check(!ring.alive && hs.calls > 48 && hs.calls <= 48 * 10 * 4, `a ring races out to its reach and fades (it asked the ground ${hs.calls} times in 4 s: at most ten times ${48} a second)`);
  const r2 = f.ring({ at: at(0, 0, -50), up: [0, 0, 1], radius: 100, width: 8 });
  f.update(1 / 30, rig, 0);
  const H = f.U.uRgH.value, hk = r2.heights;
  // (the made-up ground is 950 + 10 sin(4000 y) m: at a quarter turn round, y = 100 m, it is 10 sin(1.6) over its middle)
  const want = 10 * Math.sin(4000 * 100 / (R + 950)) - 100 * 100 / (2 * (R + 950));
  check(Math.abs(hk[0]) < 0.1 && Math.abs(hk[12] - want) < 0.3 && H[0].x === hk[0], `a ring's ground is the height function's round it (${hk[0].toFixed(2)} and ${hk[12].toFixed(2)} m over the plane through its middle; ${want.toFixed(2)} wanted)`);
  r2.end();
  // the sword pool: handed out and given back whole
  if (brk === 'pool') f._swordGive = () => {};
  const a1 = f.swords({ count: 600 }), a2 = f.swords({ count: 400 }), a3 = f.swords({ count: 100 });
  check(a1.count === 600 && a2.count === 400 && a3.count === 0 && !a3.alive, `the sword pool hands out 1024 (600 and 400 given, 100 more refused: ${a3.count})`);
  a1.end(); f.update(1 / 30, rig, 0);
  const a4 = f.swords({ count: 500 });
  a2.end(); a4.end(); f.update(1 / 30, rig, 0);
  const a5 = f.swords({ count: 1024 });
  check(a4.count === 500 && a5.count === 1024, `swords given back are handed out again, the pool whole once all are back (${a5.count})`);
  a5.end(); f.update(1 / 30, rig, 0);
  check(f.swordGeo.instanceCount === 0 && !f.swordMesh.visible, 'with no swords none are drawn');
  // flashes fade; the post state is written
  if (brk === 'fade') f._ageFlashes = () => {};
  f.flash({ power: 3, life: 0.4 });
  POST_FX.flash[0] = 0; f.update(1 / 30, rig, 0);
  const f0 = POST_FX.flash[0];
  for (let k = 0; k < 20; k++) { POST_FX.flash[0] = 0; f.update(1 / 30, rig, 0); }
  check(f0 > 2 && POST_FX.flash[0] === 0 && f.flashes.length === 0, `a flash is bright at once and gone after its life (${f0.toFixed(2)}, then ${POST_FX.flash[0]})`);
  // the marker of every kind
  const kinds = { ring: { r: 80 }, cone: { reach: 160, halfAngle: 22 }, strip: { width: 24, range: 550 }, line: { length: 4000, width: 250 }, dome: { r: 600 } };
  const idx0 = f.markGeo.index.version;
  for (const [kind, size] of Object.entries(kinds)) {
    f.marker({ kind, at: at(300, 0, -50), up: [0, 0, 1], dir: [1, 0, 0], size, colour: [1, 1, 1] });
    f.update(1 / 30, rig, 0);
    const n = f.markGeo.drawRange.count, P2 = f.markPos.array.slice(0, (n / 6 + 1) * 6);
    if (!(n > 30) || !finite(Array.from(P2)) || !f.markMesh.visible) check(false, `the ${kind} marker: ${n} indices`);
    // (every strip drawn joins two points of this outline, both sides: corners it has written)
    const I = f.markGeo.index.array, top = (n / 6 + 1) * 2;
    let off = 0; for (let k = 0; k < n; k++) if (I[k] >= top) off++;
    if (off || n > I.length) check(false, `the ${kind} marker draws ${off} corners past its outline (${n} indices of ${I.length})`);
  }
  check(true, 'the marker of every kind is built, draped on the ground, finite');
  // (the strips are the index filled once: three sends an index at the draw itself, inside the picture)
  check(f.markGeo.index.version === idx0, `the marker's index is never handed over again (version ${idx0} -> ${f.markGeo.index.version})`);
  f.marker(null); f.update(1 / 30, rig, 0);
  check(!f.markMesh.visible && !f.markFaint.visible, 'no marker when nothing is being charged');
  // the sky's slot for strokes
  const slot = new THREE.Scene();
  f.app = { sky: { boltScene: slot } };
  f.skyLine({ a: at(0, -1000, 3000), b: at(0, 1000, 3000) });
  f.update(1 / 30, rig, 0);
  check(f.skyLineMesh.parent === slot, 'the line of light goes into the sky\'s slot for strokes');
  f.clear();
  check(!f.active && f.meshes.every((m) => !m.visible), 'clear(): nothing left');
}

// ---- 5. the powers' lights never so bright, times the exposure, that the picture's half floats overflow
{
  const L = new PowerLights(), was = G.uExposure.value;
  L.add({ at: [eye.x + 30, eye.y, eye.z], colour: [1, 0.6, 0.3], power: 40, reach: 100, life: 5, rise: 0 });
  L.flash({ colour: [1, 1, 1], power: 30, life: 1 });
  const run = (exposure) => { G.uExposure.value = exposure; G.uFlash.value.set(0, 0, 0); L.update(0.02, eye, 0, true); const c = G.uPowerLight.value[1]; return [Math.max(c.x, c.y, c.z), G.uFlash.value.x]; };
  const night = run(2e5), day = run(1);
  check(night[0] * 2e5 <= (LIGHT_CAP ?? 0) * 1.0001 && night[1] * 2e5 <= (LIGHT_CAP ?? 0) * 1.0001 && day[0] > 30 && day[1] > 20,
    `the powers' lights at night's exposure stay under ${LIGHT_CAP} times it (a light ${(night[0] * 2e5).toFixed(0)}, a flash ${(night[1] * 2e5).toFixed(0)}); by day they are as asked (${day[0].toFixed(1)}, ${day[1].toFixed(1)})`);
  G.uExposure.value = was; G.uFlash.value.set(0, 0, 0); L.clear(); STORM.flash = 0;
}

console.log(failed ? `\n${failed} FAILED` : '\neffects: within the limits, their shaders run, the bend and the handles hold');
process.exit(failed ? 1 : 0);
