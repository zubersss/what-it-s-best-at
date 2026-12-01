// Trees thrown by the powers (docs/briefs/powers.md, part E): an uprooted tree whirled up a funnel,
// the top of a tree a blade cut through sliding off, a log, the trees riding on a disc of ground torn
// out. The bodies are moved by the powers' debris (powers/debris.js: gravity, the fields, the ground);
// this draws each as the very tree it was (its near mesh, its colours, its season), turned and placed
// as the debris says, cut where it was cut, with its shadow. One instanced mesh for each shape and
// variant, made with the trees' own shaders (life/trees.js, TREE_VERT with TREE_DEBRIS): nothing of
// a thrown tree is worked out per vertex that a standing tree does not do as well.
//
//   const slot = trees.debris.add(tree, { cut, below, burnt, heat, keep })   (tree: an entry of trees.treesIn)
//   trees.debris.set(slot, at, quat, burnt, heat)                           (each frame it moves)
//   trees.debris.remove(slot)
//
// `at` is where the tree's FOOT is now (the point it stood on: for a cut top too, its foot is the
// stump's foot, below the cut), `quat` ([x, y, z, w] or a THREE.Quaternion, planet axes) the turn from
// how it stood. A body turning about its middle m (planet m) has its foot at m + quat (foot0 - m0).
import * as THREE from 'three';
import { localFrame } from '../core/ephemeris.js';
import { SPECIES } from './cover.js';
import { VARIANTS } from './treeGeometry.js';
import { uploadProxy, markUpload } from '../fx/particles.js';

export const DEBRIS_CAP = 128;       // thrown trees of one shape and variant at once (the powers' pool holds 384 bodies)
const REANCHOR = 3000;               // m: the place the thrown trees are measured from is taken again this far from the camera

export class TreeDebris {
  constructor(trees) {
    this.trees = trees;
    const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
    // (the trees' own uniforms, with a place and axes of its own, no radius, no sway, no solid make)
    this.shared = {
      ...trees.shared,
      uAnchorRel: { value: V3(0, 0, 0) }, uTreeEast: { value: V3(1, 0, 0) }, uTreeNorth: { value: V3(0, 1, 0) }, uTreeUp: { value: V3(0, 0, 1) },
      uTreeRadius: { value: 1e9 }, uLodCut: { value: new THREE.Vector4(0, 0, 0, 0) }, uTreeWind: { value: new THREE.Vector4(1, 0, 0, 0) }, uGustPhase: { value: 0 }, uSolid: { value: 0 },
    };
    this.material = new THREE.ShaderMaterial({
      name: 'TreeDebris', glslVersion: THREE.GLSL3, defines: { ...trees.material.defines, TREE_DEBRIS: 1 }, uniforms: this.shared, side: THREE.DoubleSide,
      vertexShader: trees.material.vertexShader, fragmentShader: trees.material.fragmentShader,
    });
    this.depthMaterial = new THREE.ShaderMaterial({
      name: 'TreeDebrisDepth', glslVersion: THREE.GLSL3, colorWrite: false, uniforms: this.shared, side: THREE.DoubleSide, defines: { TREE_DEPTH: 1, TREE_DEBRIS: 1 },
      vertexShader: trees.depthMaterial.vertexShader, fragmentShader: trees.depthMaterial.fragmentShader,
    });
    // one mesh for each shape and variant, with the near make's triangles (life/treeLod.js: 160 to 744 a tree)
    this.sets = [];
    trees.sets.forEach((variants, a) => variants.forEach((trio, v) => {
      const src = trio[1].geo, geo = new THREE.InstancedBufferGeometry();
      for (const name of ['position', 'normal', 'aLeaf', 'aSway', 'aUv', 'aCrown']) geo.setAttribute(name, src.attributes[name]);
      geo.setIndex(src.index);
      const at = (n) => { const b = new THREE.InstancedBufferAttribute(new Float32Array(DEBRIS_CAP * n), n); b.setUsage(THREE.DynamicDrawUsage); return b; };
      const m = { id: this.sets.length, arch: a, variant: v, geo, count: 0, slots: new Int32Array(DEBRIS_CAP), tris: trio[1].tris,
        iA: at(4), iB: at(4), iC: at(3), iD: at(4), iE: at(4), iQ: at(4), iK: at(4) };
      geo.setAttribute('iA', m.iA); geo.setAttribute('iB0', m.iB); geo.setAttribute('iC', m.iC); geo.setAttribute('iD', m.iD); geo.setAttribute('iE0', m.iE);
      geo.setAttribute('iQ', m.iQ); geo.setAttribute('iK', m.iK);
      geo.setAttribute('iF', new THREE.InstancedBufferAttribute(new Float32Array(DEBRIS_CAP), 1));          // (0: a near make)
      geo.instanceCount = 0;
      m.all = [m.iA, m.iB, m.iC, m.iD, m.iE, m.iQ, m.iK]; m.moving = [m.iA, m.iQ, m.iK];          // (what goes up when it is made, and when it moves)
      m.mesh = new THREE.Mesh(geo, this.material);
      m.mesh.frustumCulled = false; m.mesh.visible = false; m.mesh.renderOrder = -1; m.mesh.name = 'TreeDebris';
      // (its buffers handed to the GPU between frames, with the powers' own: fx/particles.js, uploadProxy.
      // At its first draw instead, that was inside the shadow atlas's pass or the picture's)
      uploadProxy(geo);
      this.sets.push(m);
    }));
    this.meshes = this.sets.map((m) => m.mesh);
    // What the shadow pass is handed (app.js, nearShadow.addCaster): each mesh drawn with the depth make.
    // (not under the governor's saving 'power-trees': Trees.setPowerSaving)
    this.casters = this.sets.map((m) => ({ mesh: m.mesh, depthMaterial: this.depthMaterial, on: () => !this.trees.powerSaving, fineCount: null }));
    // slots: a number for each thrown tree, whichever mesh and place in it it has
    const N = this.sets.length * DEBRIS_CAP;
    this.where = new Int32Array(N).fill(-1); this.setOf = new Int32Array(N); this.free = [];
    for (let h = N - 1; h >= 0; h--) this.free.push(h);
    this.foot0 = new Float64Array(N * 3); this.at = new Float64Array(N * 3); this.q = new Float64Array(N * 4); this.qF = new Float64Array(N * 4);
    this.burnt0 = new Float32Array(N);          // (how burnt each was when thrown: it never comes back green)
    this.anchor = new THREE.Vector3(); this.anchored = false; this.cam = new THREE.Vector3(); this.camKnown = false;
    this.Ea = [1, 0, 0]; this.Na = [0, 1, 0]; this.Ua = [0, 0, 1];
    this._m4 = new THREE.Matrix4(); this._q = new THREE.Quaternion();
    this.count = 0; this.triangles = 0;
  }

  // A tree of trees.treesIn thrown: drawn where it stood until set() moves it. o: { cut (m up the
  // tree: only what was above it, a top), below (m: only what was below it), burnt (0..1), heat
  // (0..1: its wood glowing), keep (true: the standing tree stays; a top's always does) }.
  // What the damage map had done to it goes with it: as burnt as treesIn says it was, or more (it
  // never comes back green: the debris' own burn is only ever added), and a tree the map had cut is
  // its stump (only what was below its cut) unless o says which part.
  // The standing tree is taken out (Trees.remove) unless it is a top or kept. -1 when every slot of
  // its shape is taken.
  add(tree, o = {}) {
    const sp = SPECIES[tree.species], arch = tree.arch ?? sp.arch, v0 = tree.variant ?? 0;
    let m = null;
    for (let k = 0; k < VARIANTS && !m; k++) { const c = this.sets[arch * VARIANTS + (v0 + k) % VARIANTS]; if (c && c.count < DEBRIS_CAP) m = c; }
    if (!m || !this.free.length) return -1;
    const h = this.free.pop(), i = m.count++;
    m.slots[i] = h; this.where[h] = i; this.setOf[h] = m.id;
    // (the place they are measured from: the camera's, taken again when nothing is thrown: the
    // camera may be far from where the last was)
    if (!this.anchored || (this.count === 0 && this.camKnown)) this._anchor(this.camKnown ? this.cam : new THREE.Vector3(tree.at[0], tree.at[1], tree.at[2]));
    this.count++; this.triangles += m.tris;
    for (let k = 0; k < 3; k++) { this.foot0[h * 3 + k] = tree.at[k]; this.at[h * 3 + k] = tree.at[k]; }
    this.q[h * 4] = this.q[h * 4 + 1] = this.q[h * 4 + 2] = 0; this.q[h * 4 + 3] = 1;
    this._frameOf(h);
    const B = m.iB.array, C = m.iC.array, D = m.iD.array, E = m.iE.array, K = m.iK.array;
    m.iA.array[i * 4 + 3] = tree.height;
    B[i * 4] = tree.wide; B[i * 4 + 1] = tree.turn ?? 0; B[i * 4 + 2] = tree.own; B[i * 4 + 3] = tree.gone ?? 0;
    const leaf = tree.leaf || sp.leaf, trunk = tree.trunk || sp.trunk;
    C[i * 3] = leaf[0]; C[i * 3 + 1] = leaf[1]; C[i * 3 + 2] = leaf[2];
    D[i * 4] = trunk[0]; D[i * 4 + 1] = trunk[1]; D[i * 4 + 2] = trunk[2]; D[i * 4 + 3] = 1;
    if (tree.bloom) { E[i * 4] = tree.bloom[0]; E[i * 4 + 1] = tree.bloom[1]; E[i * 4 + 2] = tree.bloom[2]; E[i * 4 + 3] = tree.bloom[3]; }
    else { E[i * 4] = E[i * 4 + 1] = E[i * 4 + 2] = 0; E[i * 4 + 3] = -1; }
    const below = o.cut == null && o.below == null && tree.cut >= 0 ? tree.cut : o.below;
    this.burnt0[h] = Math.max(0, tree.burnt || 0);
    K[i * 4] = o.cut ?? below ?? 0; K[i * 4 + 1] = o.cut != null ? 1 : below != null ? -1 : 0; K[i * 4 + 2] = Math.max(o.burnt ?? 0, this.burnt0[h]); K[i * 4 + 3] = o.heat ?? 0;
    this._place(m, i, h);
    this._touch(m, true);
    if (o.cut == null && !o.keep) this.trees.remove(tree);
    return h;
  }

  // Where a thrown tree is now: its foot at `at` (planet m), turned by `quat` from how it stood;
  // burnt and heat (0..1) when they change (burnt: never less than it was when thrown).
  set(h, at, quat, burnt, heat) {
    const i = this.where[h];
    if (i < 0) return;
    const m = this.sets[this.setOf[h]];
    for (let k = 0; k < 3; k++) this.at[h * 3 + k] = at[k];
    if (quat) {
      const x = quat.x ?? quat[0], y = quat.y ?? quat[1], z = quat.z ?? quat[2], w = quat.w ?? quat[3], l = Math.hypot(x, y, z, w) || 1;
      this.q[h * 4] = x / l; this.q[h * 4 + 1] = y / l; this.q[h * 4 + 2] = z / l; this.q[h * 4 + 3] = w / l;
    }
    if (burnt !== undefined) m.iK.array[i * 4 + 2] = Math.max(burnt, this.burnt0[h]);
    if (heat !== undefined) m.iK.array[i * 4 + 3] = heat;
    this._place(m, i, h);
    // (burnt and heat are in iK, which goes up with the place and the turn: the other four buffers
    // only when a tree is added or taken away)
    this._touch(m, false);
  }

  remove(h) {
    const i = this.where[h];
    if (i < 0) return;
    const m = this.sets[this.setOf[h]], last = m.count - 1;
    if (i !== last) {
      for (const a of m.all) a.array.copyWithin(i * a.itemSize, last * a.itemSize, last * a.itemSize + a.itemSize);
      const moved = m.slots[last]; m.slots[i] = moved; this.where[moved] = i;
    }
    m.count--; this.where[h] = -1; this.free.push(h); this.count--; this.triangles -= m.tris;
    this._touch(m, true);
  }

  // Every thrown tree gone at once (a world switch, a bookmark).
  clear() {
    for (const m of this.sets) { for (let i = 0; i < m.count; i++) { this.where[m.slots[i]] = -1; this.free.push(m.slots[i]); } m.count = 0; this._touch(m, true); }
    this.anchored = false; this.count = 0; this.triangles = 0;
  }

  // Each frame (Trees.update), with the camera's place: the place they are measured from, taken
  // again when the camera is far from it (every thrown tree written again from its doubles).
  update(cam) {
    this.cam.copy(cam); this.camKnown = true;
    if (this.anchored && this.count > 0 && this.anchor.distanceTo(cam) > REANCHOR) {
      this._anchor(cam);
      for (const m of this.sets) { for (let i = 0; i < m.count; i++) { const h = m.slots[i]; this._frameOf(h); this._place(m, i, h); } if (m.count) this._touch(m, false); }
    }
    this.shared.uAnchorRel.value.subVectors(this.anchor, cam);
    const show = this.trees.atlasReady && !this.trees.hidden;
    for (const m of this.sets) m.mesh.visible = show && m.count > 0;
  }

  // ---- inside ----
  _anchor(p) {
    this.anchor.copy(p); this.anchored = true;
    localFrame([p.x, p.y, p.z], this.Ea, this.Na, this.Ua);
    this.shared.uTreeEast.value.set(...this.Ea); this.shared.uTreeNorth.value.set(...this.Na); this.shared.uTreeUp.value.set(...this.Ua);
    // (and where it is from this frame's camera: taken again in add(), after update() has set it from
    // the old anchor, every tree thrown in that frame was drawn as far off as the old anchor was)
    if (this.camKnown) this.shared.uAnchorRel.value.subVectors(this.anchor, this.cam);
  }
  // The turn that takes the anchor's axes to the tree's own where it stood (both are the trees'
  // east, up, north: TREE_VERT places a tree in them), so that the shader can place every thrown
  // tree from the anchor's axes: F Fa^T (a turn: both have the same handedness).
  _frameOf(h) {
    const E = [0, 0, 0], N = [0, 0, 0], U = [0, 0, 0], Ea = this.Ea, Na = this.Na, Ua = this.Ua;
    localFrame([this.foot0[h * 3], this.foot0[h * 3 + 1], this.foot0[h * 3 + 2]], E, N, U);
    const r = (i, j) => E[i] * Ea[j] + U[i] * Ua[j] + N[i] * Na[j];
    this._m4.set(r(0, 0), r(0, 1), r(0, 2), 0, r(1, 0), r(1, 1), r(1, 2), 0, r(2, 0), r(2, 1), r(2, 2), 0, 0, 0, 0, 1);
    this._q.setFromRotationMatrix(this._m4);
    this.qF[h * 4] = this._q.x; this.qF[h * 4 + 1] = this._q.y; this.qF[h * 4 + 2] = this._q.z; this.qF[h * 4 + 3] = this._q.w;
  }
  // its place from the anchor and its whole turn (the debris' turn after the frame's) into the buffers
  _place(m, i, h) {
    const A = m.iA.array, Q = m.iQ.array;
    A[i * 4] = this.at[h * 3] - this.anchor.x; A[i * 4 + 1] = this.at[h * 3 + 1] - this.anchor.y; A[i * 4 + 2] = this.at[h * 3 + 2] - this.anchor.z;
    const ax = this.q[h * 4], ay = this.q[h * 4 + 1], az = this.q[h * 4 + 2], aw = this.q[h * 4 + 3];
    const bx = this.qF[h * 4], by = this.qF[h * 4 + 1], bz = this.qF[h * 4 + 2], bw = this.qF[h * 4 + 3];
    Q[i * 4] = aw * bx + ax * bw + ay * bz - az * by;
    Q[i * 4 + 1] = aw * by - ax * bz + ay * bw + az * bx;
    Q[i * 4 + 2] = aw * bz + ax * by - ay * bx + az * bw;
    Q[i * 4 + 3] = aw * bw - ax * bx - ay * by - az * bz;
  }
  // The used part of a mesh's buffers to the GPU, between frames (the powers' upload, fx/particles.js
  // flushUploads, after their update: they move the bodies after the trees' update), and its count;
  // all: every buffer, not only the place, the turn, the cut, burnt and heat.
  _touch(m, all) {
    m.geo.instanceCount = m.count;
    m.mesh.visible = m.count > 0 && this.trees.atlasReady && !this.trees.hidden;
    for (const a of all ? m.all : m.moving) { a.clearUpdateRanges?.(); a.addUpdateRange?.(0, Math.max(1, m.count) * a.itemSize); a.needsUpdate = true; }
    markUpload();
  }
}

// The JS twin of the shader's turn by a quaternion (TREE_VERT qTurn): tests.
export function qTurnJS(q, v) {
  const [x, y, z, w] = q, cx = y * v[2] - z * v[1] + w * v[0], cy = z * v[0] - x * v[2] + w * v[1], cz = x * v[1] - y * v[0] + w * v[2];
  return [v[0] + 2 * (y * cz - z * cy), v[1] + 2 * (z * cx - x * cz), v[2] + 2 * (x * cy - y * cx)];
}
