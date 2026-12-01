// A few hundred GPU-instanced rocks scattered deterministically around the camera.
// One draw call (plus one in the shadow map). They shrink to nothing at the edge of
// their radius, so they never pop.
import * as THREE from 'three';
import { G } from '../render/globals.js';
import { LIGHTING_PARS, lightingUniforms } from '../render/lightingGlsl.js';
import { SNOW_GLSL, SNOW_UNIFORMS } from '../render/snowGlsl.js';
import { atmosphereDefines } from '../atmosphere/atmosphere.js';
import { noise3, hash3 } from '../terrain/height/noise.js';
import { latLonToDir, dirToLatLon } from '../core/ephemeris.js';
import { tileShare } from '../shadows/nearShadow.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { DAMAGE_GLSL, DAMAGE_UNIFORMS } from '../powers/damageMap.js';
import { boxOf } from '../powers/scars.js';

// --- what the powers have done to the rocks (docs/briefs/powers.md, part F). A rock is gone where
// the damage map says nothing is left standing (`gone` against a number of the rock's own: its
// shape's second number, so that an edge is ragged rock by rock), or where a power has taken it
// up (debris: take()). The shaders read the map and throw a gone rock out at once; the CPU leaves it
// out of what it scatters, fills, casts and stands on, asking the map's own twin (damage.sample)
// where a mark that takes things away lies, once the map has drawn it.
export const ROCK_GONE_GLSL = /* glsl */`
${DAMAGE_GLSL}
#ifndef ROCK_GONE
#define ROCK_GONE
uniform float uPowRead;         // (0: the damage map not read: no mark that takes things away reaches these rocks, or the cost test's switch)
bool rockGone(vec3 centre, float own) { return uPowRead > 0.5 && dmgA(centre).y > 0.02 + 0.96 * own; }
#endif`;
export const rockGoneAt = (gone, own) => gone > 0.02 + 0.96 * own;

// Which places the powers have taken rocks from: the marks that take things away (gone) as
// spheres, those a power has taken up itself (taken), and the ones new since the last look.
export class RockHurt {
  // (changes: counted up whenever the marks that take things away change, for whoever keeps an answer drawn from them)
  constructor() { this.marks = new Map(); this.taken = []; this.waiting = []; this.serial = -1; this.world = null; this._p = [0, 0, 0]; this._s = {}; this.changes = 0; }
  clear() { this.marks.clear(); this.taken.length = 0; this.waiting.length = 0; this.serial = -1; this.world = null; this.changes++; }
  get any() { return this.marks.size > 0 || this.taken.length > 0; }
  // The places that have changed since the last call, once the damage map has drawn them (a list of
  // { at, r }), or null. damage: the DamageMap (its scars and its twin).
  poll(damage) {
    const sc = damage?.scars;
    if (sc?.marks) {
      if (sc.w !== this.world) { this.world = sc.w; this.serial = -1; for (const b of this.marks.values()) this.waiting.push(b); this.marks.clear(); this.changes++; }
      if (sc.markSerial !== this.serial) {
        this.serial = sc.markSerial;
        const seen = this._seen || (this._seen = new Set()); seen.clear();
        for (const m of sc.marks) {
          if (!(m.gone > 0)) continue;
          seen.add(m.id);
          if (!this.marks.has(m.id)) { const b = boxOf(m, Infinity); this.marks.set(m.id, b); this.waiting.push(b); this.changes++; }
        }
        // (a mark healed or pushed out of the record: the rocks are back)
        for (const [id, b] of this.marks) if (!seen.has(id)) { this.marks.delete(id); this.waiting.push(b); this.changes++; }
      }
    }
    if (!this.waiting.length || damage?.busy) return null;
    const w = this.waiting; this.waiting = [];
    return w;
  }
  // Whether a sphere (centre [x,y,z] or a Vector3, radius) meets any of the places (default: every mark and every taken rock).
  touches(c, r, list = null) {
    const cx = c.x ?? c[0], cy = c.y ?? c[1], cz = c.z ?? c[2];
    const near = (b) => { const d = Math.hypot(b.at[0] - cx, b.at[1] - cy, b.at[2] - cz); return d < b.r + r; };
    if (list) { for (const b of list) if (near(b)) return true; return false; }
    for (const b of this.marks.values()) if (near(b)) return true;
    for (const t of this.taken) if (Math.hypot(t[0] - cx, t[1] - cy, t[2] - cz) < t[3] + r) return true;
    return false;
  }
  // Whether a mark that takes things away (its whole extent) reaches a sphere (centre, radius): the
  // shaders read the damage map for the rocks there only then (taken rocks are left out on the CPU).
  marksNear(c, r) {
    if (!this.marks.size) return false;
    const cx = c.x ?? c[0], cy = c.y ?? c[1], cz = c.z ?? c[2];
    for (const b of this.marks.values()) if (Math.hypot(b.at[0] - cx, b.at[1] - cy, b.at[2] - cz) < b.r + r) return true;
    return false;
  }
  // The rocks taken up within r of c (a short list for a tile or a scatter: asked rock by rock, the
  // whole list was a thousand sums a rock).
  takenNear(c, r, out = []) {
    out.length = 0;
    const cx = c.x ?? c[0], cy = c.y ?? c[1], cz = c.z ?? c[2];
    for (const t of this.taken) if (Math.hypot(t[0] - cx, t[1] - cy, t[2] - cz) < t[3] + r) out.push(t);
    return out;
  }
  // Whether the rock at (x, y, z) planet m (own: its own number 0..1) is gone: taken (of `taken`,
  // all of them unless a short list is given), or the map says so.
  gone(damage, x, y, z, own, taken = this.taken) {
    for (const t of taken) { const dx = t[0] - x, dy = t[1] - y, dz = t[2] - z; if (dx * dx + dy * dy + dz * dz < t[3] * t[3]) return true; }
    if (!this.marks.size || typeof damage?.sample !== 'function') return false;
    const p = this._p; p[0] = x; p[1] = y; p[2] = z;
    return rockGoneAt(damage.sample(p, this._s).gone || 0, own);
  }
  // A rock taken up by a power (planet m, its size): gone from here for good (the oldest of 1024 comes back).
  take(x, y, z, size) { if (this.taken.length >= 1024) this.taken.shift(); const t = [x, y, z, Math.max(0.3, 0.45 * size)]; this.taken.push(t); this.waiting.push({ at: t, r: t[3] }); }
}

// Whether a planet place is inside a shape of the powers (powers/scars.js: disc { at, r }, ring
// { at, r0, r1 }, capsule { a, b, r }, cone { at, dir, reach, half }; anything else by at and r).
export function inShape(sh, x, y, z) {
  if (sh.a && sh.b) {
    const ax = sh.a[0], ay = sh.a[1], az = sh.a[2], bx = sh.b[0] - ax, by = sh.b[1] - ay, bz = sh.b[2] - az, px = x - ax, py = y - ay, pz = z - az;
    const L = bx * bx + by * by + bz * bz, t = L > 0 ? Math.min(1, Math.max(0, (px * bx + py * by + pz * bz) / L)) : 0;
    return Math.hypot(px - bx * t, py - by * t, pz - bz * t) < sh.r;
  }
  const at = sh.at, dx = x - at[0], dy = y - at[1], dz = z - at[2], d = Math.hypot(dx, dy, dz);
  if (sh.dir) {
    if (d > sh.reach) return false;
    const l = Math.hypot(at[0], at[1], at[2]), ux = at[0] / l, uy = at[1] / l, uz = at[2] / l, k = dx * ux + dy * uy + dz * uz;
    const hx = dx - ux * k, hy = dy - uy * k, hz = dz - uz * k, hl = Math.hypot(hx, hy, hz);
    return hl < 1e-6 || (hx * sh.dir[0] + hy * sh.dir[1] + hz * sh.dir[2]) / hl >= Math.cos(sh.half);
  }
  if (sh.r1 != null) return d >= (sh.r0 || 0) && d <= sh.r1;
  return d < (sh.r ?? 0);
}
// A sphere round a shape: { at, r }.
export function shapeBound(sh) {
  if (sh.a && sh.b) { const at = [(sh.a[0] + sh.b[0]) / 2, (sh.a[1] + sh.b[1]) / 2, (sh.a[2] + sh.b[2]) / 2]; return { at, r: Math.hypot(sh.a[0] - at[0], sh.a[1] - at[1], sh.a[2] - at[2]) + sh.r }; }
  return { at: sh.at, r: sh.dir ? sh.reach : sh.r1 ?? sh.r ?? 0 };
}

// The block's shape, shared with the far rocks (farRocks.js): one rule, one look. Whoever
// uses it declares the attribute aShape (four numbers of the rock's own, 0..1).
export const ROCK_SHAPE_GLSL = /* glsl */`
vec3 qrot(vec3 v, vec4 q) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
vec3 sphDir(float u, float z) { float s = sqrt(max(0.0, 1.0 - z * z)), a = 6.2831853 * u; return vec3(cos(a) * s, sin(a) * s, z); }
// Every rock is a block: the same lump trimmed by four to six fracture planes round its
// sides and one across its top, placed, tilted and sized differently on each rock
// (aShape), so no two rocks are alike. nrm comes in as the lump's smooth normal and
// leaves as the surface's.
vec3 rockShape(vec3 p, inout vec3 nrm) {
  float r = length(p);
  vec3 d = p / r;
  float az = aShape.x * 6.2831853, sides = 4.0 + floor(aShape.w * 2.999);
  for (int i = 0; i < 7; i++) {
    float fi = float(i);
    if (fi > sides) break;
    vec3 n; float h;
    if (fi < sides) {
      float a = az + fi * 6.2831853 / sides + (fract(aShape.y * 7.13 + fi * 0.618034) - 0.5) * 0.9;
      n = sphDir(a * 0.15915494, (fract(aShape.z * 5.71 + fi * 0.381966) - 0.45) * 0.55);
      h = mix(0.5, 0.82, fract(aShape.y * 3.31 + fi * 0.754878));
    } else {
      n = sphDir(aShape.z, mix(0.6, 0.97, aShape.y));
      h = mix(0.35, 0.7, aShape.x);
    }
    float c = dot(d, n);
    if (c > 1e-3 && r * c > h) { r = h / c; nrm = n; }
  }
  return d * r;
}`;

const INSTANCE_VERT = /* glsl */`
in vec3 aOffset; in vec4 aQuat; in vec3 aScale; in vec2 aMisc; in vec4 aShape;
uniform float uFadeRadius;
${ROCK_SHAPE_GLSL}
${ROCK_GONE_GLSL}
// (gone: where the powers have left nothing standing, thrown out of the picture by whoever calls this)
vec3 rockPosition(out vec3 centre, inout vec3 nrm, out bool gone) {
  centre = (modelMatrix * vec4(aOffset, 1.0)).xyz;
  gone = rockGone(centre, aShape.y);
  float fade = 1.0 - smoothstep(uFadeRadius * 0.72, uFadeRadius, length(centre));
  return centre + qrot(rockShape(position, nrm) * aScale, aQuat) * fade;
}`;

// A rounded lump (80 triangles on 42 shared vertices); the fracture planes that make each
// rock a different block are cut in the vertex shader.
// (detail 0: 20 triangles on 12 vertices, for rocks a few pixels across)
export function rockGeometry(detail = 1) {
  const ico = new THREE.IcosahedronGeometry(1, detail);
  ico.deleteAttribute('normal'); ico.deleteAttribute('uv');
  const geo = mergeVertices(ico, 1e-4);
  const p = geo.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    const r = 0.86 + 0.24 * noise3(v.x * 1.7 + 3.1, v.y * 1.7 - 1.2, v.z * 1.7 + 8.8) + 0.06 * noise3(v.x * 4.1, v.y * 4.1, v.z * 4.1);
    v.multiplyScalar(r);
    if (v.z < -0.35) v.z = -0.35 - (v.z + 0.35) * 0.15;       // flattened base sits in the ground
    p.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

export class Rocks {
  constructor(world, hs) {
    this.world = world; this.hs = hs;
    this.seaLevel = world.surface.sea ? (world.surface.sea.level ?? 0) : null;     // (and in setWorld)
    const def = world.surface.rocks || { count: 0, radius: 100, size: [0.3, 1], albedo: [0.15, 0.1, 0.07] };
    this.def = def; this.capacity = 512;                // fixed instance buffer; a world may use fewer
    this.cell = 7;
    this.prob = Math.min(1, Math.min(this.capacity, def.count | 0) / (Math.PI * def.radius * def.radius / (this.cell * this.cell)) * 0.92);
    const base = rockGeometry();
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', base.attributes.position); geo.setAttribute('normal', base.attributes.normal); geo.setIndex(base.index);
    const n = this.capacity;
    this.aOffset = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
    this.aQuat = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
    this.aScale = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
    this.aMisc = new THREE.InstancedBufferAttribute(new Float32Array(n * 2).fill(1), 2);
    this.aShape = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
    geo.setAttribute('aOffset', this.aOffset); geo.setAttribute('aQuat', this.aQuat); geo.setAttribute('aScale', this.aScale); geo.setAttribute('aMisc', this.aMisc);
    geo.setAttribute('aShape', this.aShape);
    geo.instanceCount = 0;
    this.geometry = geo;
    this.trianglesPerRock = base.index.count / 3;
    // (the lump's largest radius: the fracture planes only cut it back. A rock reaches that times its largest scale.)
    { const p = base.attributes.position; let m = 0; for (let i = 0; i < p.count; i++) m = Math.max(m, Math.hypot(p.getX(i), p.getY(i), p.getZ(i))); this.lumpRadius = m; }
    const fade = { value: def.radius };
    this.powRead = { value: 1 };
    this.material = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, defines: atmosphereDefines(),
      uniforms: {
        ...lightingUniforms(), ...SNOW_UNIFORMS, ...DAMAGE_UNIFORMS, uPowRead: this.powRead, uFadeRadius: fade, uRockAlbedo: { value: new THREE.Vector3(...def.albedo) }, uDustAlbedo: { value: new THREE.Vector3(...world.surface.dust) },
        uRoughness: { value: world.surface.roughness ?? 0.5 },
        uDustCap: { value: def.dustCap ?? 0.55 },
      },
      vertexShader: /* glsl */`${INSTANCE_VERT}
        out vec3 vRel; out vec3 vN; out vec3 vLocal; out vec2 vMisc;
        void main() {
          vec3 c, nrm = normal; bool gone; vec3 rel = rockPosition(c, nrm, gone);
          vRel = rel; vN = qrot(nrm / aScale, aQuat); vLocal = position; vMisc = aMisc;
          gl_Position = gone ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(rel, 1.0);
        }`,
      fragmentShader: /* glsl */`${LIGHTING_PARS}
        uniform vec3 uRockAlbedo, uDustAlbedo; uniform float uRoughness, uDustCap;
        ${SNOW_GLSL}
        in vec3 vRel; in vec3 vN; in vec3 vLocal; in vec2 vMisc;
        layout(location = 0) out vec4 fragColor;
        void main() {
          vec3 planetPos = uCamPlanetPos + vRel, up = normalize(planetPos), V = -normalize(vRel);
          // Shaded by the true faces: the fracture planes are flat, the narrow faces between
          // them read as worn edges (the smooth normal only softens them a little).
          vec3 F = normalize(cross(dFdx(vRel), dFdy(vRel)));
          F *= sign(dot(F, V));
          vec3 N = normalize(mix(F, normalize(vN), 0.3));
          float top = smoothstep(0.45, 0.95, dot(N, up));
          vec3 albedo = mix(uRockAlbedo * vMisc.y, uDustAlbedo, top * uDustCap) * uGroundTint;   // (the map's range is already in uGroundTint: Terrain.tintAt)       // dust settles on top; local rock is the local colour
          // (new snow on it, where the season's line has come down: render/snowGlsl.js)
          if (uSnowLand.z > 0.0) albedo = mix(albedo, vec3(0.80, 0.83, 0.88), snowSeason(length(planetPos) - uPlanetRadius, up, up, 0.0, 0.0).x * smoothstep(0.2, 0.7, dot(N, up)));
          float contact = mix(0.55, 1.0, smoothstep(-0.35, 0.25, vLocal.z));        // darker where it meets the ground
          float diffuse = groundDiffuse(N, uSunDir, V, uRoughness);
          // (the painted look: a rock is its faces, each either lit or in shade)
          if (uPaint.x > 0.0) { N = normalize(mix(N, F, 0.6 * uPaint.x)); diffuse = mix(diffuse, paintLit(dot(N, uSunDir)), uPaint.x); albedo = paintColour(albedo); }
          vec3 direct = directSun(planetPos) * vMisc.x * nearShadow(vRel, N) * diffuse;
          vec3 col = albedo * (direct + (skyLight(N, up) * contact + planetShine(N)) / PI);
          col = aerialPerspective(col, vRel);
          fragColor = vec4(col * uExposure, 1.0);
        }`,
    });
    this.depthMaterial = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, colorWrite: false, uniforms: { uFadeRadius: fade, ...DAMAGE_UNIFORMS, uPowRead: this.powRead },
      vertexShader: /* glsl */`${INSTANCE_VERT}
        void main() { vec3 c, nrm = normal; bool gone; vec3 p = rockPosition(c, nrm, gone); gl_Position = gone ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
      fragmentShader: /* glsl */`layout(location = 0) out vec4 fragColor; void main() { fragColor = vec4(1.0); }`,
    });
    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.frustumCulled = false; this.mesh.visible = (def.count | 0) > 0;
    this.anchor = new THREE.Vector3();
    this.cellKey = '';
    this.points = new Float64Array(n * 3);
    this.count = 0; this.needVis = false; this.visSun = [0, 0, 0];
    this.visByCell = new Map(); this.slotKey = [];       // sun visibility per rock (keyed by its cell)
    this._d = [0, 0, 0];
    // What the app hands over for the powers (docs/briefs/powers.md, part F): the damage map, the
    // terrain (where the ground's shape changed: deformedSince), the far rocks (rocksIn, take).
    this.damage = null; this.terrain = null; this.far = null;
    this.hurt = new RockHurt(); this._defSeen = null; this.scatters = 0;
    this._powOff = false; this._readCh = -1; this._readKey = null; this._readDm = undefined;
  }

  // The cost test's switch: the damage map not read (docs/briefs/powers.md).
  set powersOff(v) { this._powOff = !!v; this._readCh = -1; }
  get powersOff() { return this._powOff; }
  // The shaders read the map only while a mark that takes things away reaches the rocks scattered
  // (within the scatter's radius of its anchor): looked at again when those marks change or the
  // rocks are scattered again. (Without the record handed over: read, as the map may hold anything.)
  _readFlag() {
    const dm = this.damage?.scars?.marks ? this.damage : null;
    if (this._readCh === this.hurt.changes && this._readKey === this.scatters && this._readDm === dm) return;
    this._readCh = this.hurt.changes; this._readKey = this.scatters; this._readDm = dm;
    this.powRead.value = !this._powOff && (!dm || this.hurt.marksNear(this.anchor, this.def.radius + 4)) ? 1 : 0;
  }

  // The rocks standing in a shape of the powers (inShape), for the debris: near ones (and the far
  // ones too, when the app has handed them over), gone ones left out. Each { at: [x, y, z] planet m
  // (its middle), quat: [x, y, z, w], scale: [x, y, z] (m), shape: [4] (0..1: ROCK_SHAPE_GLSL's
  // aShape), size (m), far: false | true, key }. opts: { max } (the first so many).
  rocksIn(shape, opts = {}, out = []) {
    const max = opts.max ?? Infinity, A = this.anchor, drawn = Math.min(this.count, this.geometry.instanceCount);
    for (let i = 0; i < drawn && out.length < max; i++) {
      const x = A.x + this.aOffset.getX(i), y = A.y + this.aOffset.getY(i), z = A.z + this.aOffset.getZ(i);
      if (!inShape(shape, x, y, z) || (this.hurt.any && this.hurt.gone(this.damage, x, y, z, this.aShape.getY(i)))) continue;
      const sx = this.aScale.getX(i), sy = this.aScale.getY(i), sz = this.aScale.getZ(i);
      out.push({ at: [x, y, z], quat: [this.aQuat.getX(i), this.aQuat.getY(i), this.aQuat.getZ(i), this.aQuat.getW(i)], scale: [sx, sy, sz], shape: [this.aShape.getX(i), this.aShape.getY(i), this.aShape.getZ(i), this.aShape.getW(i)], size: 2 * this.lumpRadius * Math.max(sx, sy, sz), far: false, key: this.slotKey[i] });
    }
    if (this.far?.rocksIn && out.length < max) this.far.rocksIn(shape, { ...opts, max }, out);
    return out;
  }

  // Rocks a power has taken up (entries of rocksIn): gone from where they stood, for good. Near
  // ones are scattered again at once; the far ones go to the far rocks.
  take(list) {
    let near = false;
    for (const r of list) {
      if (r.far) continue;
      this.hurt.take(r.at[0], r.at[1], r.at[2], r.size); near = true;
    }
    if (near) this.cellKey = '';
    if (this.far?.take && list.some((r) => r.far)) this.far.take(list);
  }

  // The powers, every frame: where the ground's shape has changed (terrain.deformedSince) or a mark
  // that takes things away has been drawn (or a rock taken), within reach: scattered again.
  _powers(rig) {
    const t = this.terrain, P = rig.pos, reach = this.def.radius + 20;
    const ser = t?.deformSerial;
    if (ser != null && typeof t.deformedSince === 'function') {
      if (this._defSeen == null) this._defSeen = ser;
      else if (ser !== this._defSeen) { const since = this._defSeen; this._defSeen = ser; if (this.count && t.deformedSince(since, [this.anchor.x, this.anchor.y, this.anchor.z], reach + this.anchor.distanceTo(P))) this.cellKey = ''; }
    }
    const fresh = this.hurt.poll(this.damage);
    if (fresh && this.hurt.touches(P, reach + (this.count ? this.anchor.distanceTo(P) : 0), fresh)) this.cellKey = '';
  }

  get triangles() { return this.count * this.trianglesPerRock; }

  // How many of the first instances the near shadow map's fine tile draws: up to the last one
  // whose shadow falls in it, asked by the shadow pass with the tile in place (nearShadow.js:
  // tileShare). The instances come nearest cell first, so with a high Sun that is the
  // nearest few dozen; with a low one the tile reaches far along the Sun, and so do they.
  // (Chosen by straight distance, 30 m, as they were, the stones out to 51 m along a Sun
  // 20 degrees up cast no shadow inside the tile, and popped back at the next scatter.)
  get nearCount() { return tileShare(1, this.geometry.instanceCount, this.aOffset.array, 3, this.mesh.position, this.aScale.array, this.lumpRadius); }

  // Governor step: draw only part of the scattered rocks (they are in a stable order).
  setFraction(f) { this.fraction = f; this.geometry.instanceCount = Math.floor(this.count * f); }

  // Another world: new numbers, same buffers.
  setWorld(world, hs) {
    this.seaLevel = world.surface.sea ? (world.surface.sea.level ?? 0) : null;
    this.world = world; this.hs = hs;
    const def = world.surface.rocks || { count: 0, radius: 100, size: [0.3, 1], albedo: [0.15, 0.1, 0.07] };
    this.def = def;
    this.prob = Math.min(1, Math.min(this.capacity, def.count | 0) / (Math.PI * def.radius * def.radius / (this.cell * this.cell)) * 0.92);
    const u = this.material.uniforms;
    u.uFadeRadius.value = def.radius; u.uRockAlbedo.value.set(...def.albedo); u.uDustAlbedo.value.set(...world.surface.dust);
    u.uRoughness.value = world.surface.roughness ?? 0.5;
    u.uDustCap.value = def.dustCap ?? 0.55;
    this.mesh.visible = (def.count | 0) > 0;
    this.cellKey = ''; this.count = 0; this.geometry.instanceCount = 0; this.needVis = false;
    this.visByCell.clear(); this.slotKey.length = 0;
    this.hurt.clear(); this._defSeen = null;
  }

  // Re-scatter when the camera enters a new grid cell; keep sun visibility up to date.
  update(rig, sun, sunHalf, workers) {
    if (!this.mesh.visible) return;
    if (rig.agl > this.def.radius * 3) {                 // far above the ground: no rocks in reach
      if (this.count) { this.count = 0; this.geometry.instanceCount = 0; this.cellKey = ''; }
      this.needVis = false;
      return;
    }
    const R = this.world.radius, cell = this.cell, ll = rig.latLon;
    const dLat = cell / R * 180 / Math.PI;
    const band = Math.round(ll.lat / 2) * 2;                                    // longitude step fixed per 2-degree band
    const dLon = dLat / Math.max(0.05, Math.cos(band * Math.PI / 180));
    const ci = Math.floor(ll.lat / dLat), cj = Math.floor(ll.lon / dLon);
    this._powers(rig);
    const key = ci + ',' + cj + ',' + band;
    // (no rocks in reach, e.g. a few hundred metres up: nothing to ask the shadow workers about)
    if (key !== this.cellKey) { this.cellKey = key; this._scatter(rig, ci, cj, dLat, dLon); this.needVis = this.count > 0; }
    this._readFlag();
    this.mesh.position.subVectors(this.anchor, rig.pos);
    const s = this.visSun;
    if (!this.needVis && this.count && s[0] * sun[0] + s[1] * sun[1] + s[2] * sun[2] < 0.99995) this.needVis = true;   // > 0.57 degrees
    if (this.needVis && this.count && !this.pendingVis) {
      const want = [sun[0], sun[1], sun[2]], count = this.count, stamp = this.cellKey, keys = this.slotKey.slice(0, count), world = this.world;
      const job = workers.run({ type: 'points', points: this.points.slice(0, count * 3), sun: want, sunHalf, minWL: 0.6 });
      if (job) {
        this.pendingVis = true; this.needVis = false;
        job.then((res) => {
          this.pendingVis = false;
          if (world !== this.world) return;
          // answers for another Sun direction are stale; the table is also kept small
          const v = this.visSun;
          if (v[0] * want[0] + v[1] * want[1] + v[2] * want[2] < 0.99995 || this.visByCell.size > 6000) this.visByCell.clear();
          for (let i = 0; i < count; i++) this.visByCell.set(keys[i], res.vis[i]);
          this.visSun = want;
          // every rock now on screen takes what is known for it; scattered again meanwhile,
          // the ones still unknown are asked about next
          let missing = false;
          for (let i = 0; i < this.count; i++) { const k = this.visByCell.get(this.slotKey[i]); if (k === undefined) missing = true; else this.aMisc.array[i * 2] = k; }
          this.aMisc.needsUpdate = true;
          if (missing || stamp !== this.cellKey) this.needVis = true;
        }).catch(() => { this.pendingVis = false; });
      }
    }
  }

  _scatter(rig, ci, cj, dLat, dLon) {
    const { hs, def } = this, R = this.world.radius, radius = def.radius;
    const span = Math.ceil(radius / this.cell) + 1;
    this.anchor.copy(rig.pos);
    const cam = rig.pos, d = this._d, q = new THREE.Quaternion(), e = new THREE.Euler(), up = new THREE.Vector3(), zAxis = new THREE.Vector3(0, 0, 1), qUp = new THREE.Quaternion();
    let n = 0;
    const maxN = Math.min(this.capacity, def.count | 0), hurt = this.hurt.any, taken = hurt ? this.hurt.takenNear(cam, radius + 2, this._taken || (this._taken = [])) : null;
    this.scatters++;
    // cells nearest the camera first, so the first instances are the nearest rocks (the fine
    // shadow tile draws only the first so-many: see nearCount; and the governor's share, setFraction)
    const order = this._order || (this._order = []);
    if (order.span !== span) {
      order.length = 0;
      for (let a = -span; a <= span; a++) for (let b = -span; b <= span; b++) order.push([a, b, a * a + b * b]);
      order.sort((x, y) => x[2] - y[2]); order.span = span;
    }
    for (let o = 0; o < order.length && n < maxN; o++) {
      const i = ci + order[o][0], j = cj + order[o][1];
      const h0 = hash3(i, j, 17, 911);
      if ((h0 & 0xffff) / 65536 >= this.prob) continue;
      const h1 = hash3(i, j, 29, 911), h2 = hash3(i, j, 43, 911);
      const lat = (i + (h1 & 0xffff) / 65536) * dLat, lon = (j + (h1 >>> 16) / 65536) * dLon;
      latLonToDir(lat, lon, d);
      const ground = hs.height(d[0], d[1], d[2], 0.6);
      if (hs.waterDepth > 0 || (this.seaLevel != null && ground <= this.seaLevel + 0.3)) continue;      // no rocks standing on water
      const r = R + ground;
      const x = d[0] * r, y = d[1] * r, z = d[2] * r;
      const dist = Math.hypot(x - cam.x, y - cam.y, z - cam.z);
      if (dist > radius) continue;
      // (none where the powers have left nothing standing, or have taken it up: by its own number, as the shader has it)
      const h3 = hash3(i, j, 61, 911);
      if (hurt && this.hurt.gone(this.damage, x, y, z, ((h3 >>> 8) & 0xff) / 256, taken)) continue;
      const u = (h2 & 0xffff) / 65536;
      const size = def.size[0] * Math.pow(def.size[1] / def.size[0], u * u);
      up.set(d[0], d[1], d[2]);
      e.set(((h2 >>> 16) / 65536 - 0.5) * 0.9, ((h0 >>> 16) / 65536 - 0.5) * 0.9, (h1 & 0xff) / 256 * Math.PI * 2);
      q.setFromEuler(e); qUp.setFromUnitVectors(zAxis, up); q.premultiply(qUp);
      const sink = size * 0.12;
      this.aOffset.setXYZ(n, x - d[0] * sink - cam.x, y - d[1] * sink - cam.y, z - d[2] * sink - cam.z);
      this.aQuat.setXYZW(n, q.x, q.y, q.z, q.w);
      const sx = 0.8 + 0.5 * ((h0 >>> 8) & 0xff) / 255, sy = 0.7 + 0.5 * ((h1 >>> 8) & 0xff) / 255, sz = 0.5 + 0.4 * ((h2 >>> 8) & 0xff) / 255;
      this.aScale.setXYZ(n, size * sx, size * sy, size * sz);
      // sunlight on it: what is known for this rock (by its cell), not what the slot last held
      // (after a re-scatter each rock wore another rock's light until the next answer)
      const key = i * 8388608 + j;
      this.slotKey[n] = key;
      this.aMisc.setXY(n, this.visByCell.get(key) ?? 1, 0.8 + 0.4 * ((h2 >>> 4) & 0xff) / 255);
      this.aShape.setXYZW(n, (h3 & 0xff) / 256, ((h3 >>> 8) & 0xff) / 256, ((h3 >>> 16) & 0xff) / 256, (h3 >>> 24) / 256);
      this.points[n * 3] = x + d[0] * size * 0.4; this.points[n * 3 + 1] = y + d[1] * size * 0.4; this.points[n * 3 + 2] = z + d[2] * size * 0.4;
      n++;
    }
    this.count = n;
    this.geometry.instanceCount = Math.floor(n * (this.fraction ?? 1));
    this.aOffset.needsUpdate = this.aQuat.needsUpdate = this.aScale.needsUpdate = this.aMisc.needsUpdate = this.aShape.needsUpdate = true;
    void dirToLatLon; void G;
  }
}
