// The flying character: how it moves. A robed figure (heroModel.js) posed between
// "hover" (upright, relaxed) and "flight" (horizontal, arms forward), with elbows and
// knees that bend, and simulated cloth (robe.js: the robe's skirt, the wide sleeves, the
// hair) that is kept off the body, head, arms and legs. In
// flight it is drawn a few metres in front of the camera, so the engine's camera, floating
// origin and controls stay exactly as they are: the hero is the thing you fly behind.
//
// Local frame of the figure: +Y = toward the head, +Z = chest, +X = its left. Metres.
import * as THREE from 'three';
import { lightingUniforms } from '../render/lightingGlsl.js';
import { torsoGeometry, upperArmGeometry, forearmGeometry, thighGeometry, shinGeometry, ELBOW, HAND, KNEE, ANKLE, SHOULDER, HIP, SCULPT_ARM, SCULPT_LEG, HERO_VERT, HERO_FRAG } from './heroModel.js';
import { atmosphereDefines } from '../atmosphere/atmosphere.js';
import { Robe } from './robe.js';
import { Sword, JIAN, clearGrip } from './sword.js';
import { GESTURES, castWeight, castStance, castLength, GRIP_ANGLE, PALM_SIDE } from './heroAnim.js';
import { GUST_UNIFORMS, gustAtJS } from '../powers/gusts.js';

const X_AXIS = new THREE.Vector3(1, 0, 0);

// metres in front of / below the camera axis in flight (0.9 below keeps the trailing legs in
// the frame; 1.2 cut them off at the bottom edge)
export const HERO_DISTANCE = 4.1, HERO_DROP = 0.9;
const HOVER_BACK = 1.4;                          // the upright figure is drawn this much farther ahead
const KNEEL_LEAN = 1.05, KNEEL_DROP = 0.45;      // the three-point landing: torso forward (rad), hips lowered (m)
// A cast's push on the figure (m it is thrown back from the aim, eased back as any lag is) and on
// its cloth (m of trail away from the aim at the strike), by power: the greater the power, the
// harder (docs/briefs/powers.md section 2).
const SHOVE = { wind: 0.06, fire: 0.1, gravity: 0.25, sword: 0.32 };
const BLAST = { wind: 0.10, fire: 0.08, gravity: 0.14, sword: 0.16 };
// The middle of each hand's surface in the hand joint's own axes (m): what a cast leaves from.
// (Measured on the owner's model: the mean of the vertices bound to the hand; the hand has no
// finger bones, so it is the same in every pose.)
const HAND_MID = { R: [-0.013, 0.133, 0.009], L: [0.015, 0.112, -0.001] };
const SOLE_Y = -0.93;                            // the soles under the figure's origin (m, its own frame)

export class Hero {
  constructor() {
    this.uniforms = { ...lightingUniforms(), uSunVis: { value: 1 } };
    this.material = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, defines: atmosphereDefines(), uniforms: this.uniforms, vertexShader: HERO_VERT, fragmentShader: HERO_FRAG, side: THREE.DoubleSide });
    this.depthMaterial = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, side: THREE.DoubleSide, colorWrite: false,
      vertexShader: `void main() { gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0); }`,
      fragmentShader: `layout(location = 0) out vec4 fragColor; void main() { fragColor = vec4(1.0); }`,
    });
    this.group = new THREE.Group();          // positioned camera-relative, world axes
    this.body = new THREE.Group();           // carries the figure's orientation
    this.group.add(this.body);
    const mk = (geo) => { const m = new THREE.Mesh(geo, this.material); m.frustumCulled = false; return m; };
    this.torso = mk(torsoGeometry());
    // Limbs: upper and lower piece are both children of the body (the lower one is
    // placed at the joint every frame), so each can be drawn into the shadow map alone.
    this.arms = [mk(upperArmGeometry()), mk(upperArmGeometry())];
    this.forearms = [mk(forearmGeometry()), mk(forearmGeometry())];
    this.legs = [mk(thighGeometry()), mk(thighGeometry())];
    this.shins = [mk(shinGeometry()), mk(shinGeometry())];
    this.arms[0].position.set(...SHOULDER); this.arms[1].position.set(-SHOULDER[0], SHOULDER[1], SHOULDER[2]);
    this.legs[0].position.set(...HIP); this.legs[1].position.set(-HIP[0], HIP[1], HIP[2]);
    this.body.add(this.torso, ...this.arms, ...this.forearms, ...this.legs, ...this.shins);
    // What the cloak must stay out of, in the body's own frame: 8 capsules (two per limb),
    // each ax, ay, az, bx, by, bz, radius. Filled in by the pose every frame.
    this.colliders = new Float32Array(8 * 7);
    this._bend = new THREE.Quaternion(); this._joint = new THREE.Vector3(); this._end = new THREE.Vector3();
    this.legSwing = 0;
    this.robe = new Robe();
    this.cape = mk(this.robe.geometry);      // cloth vertices are already in world axes, anchor-relative
    this.group.add(this.cape);
    this._pins = new Float32Array(8 * 3); this._pv = new THREE.Vector3(); this._bz = new THREE.Vector3();
    // The near shadow map gives the figure's parts a tile of their own that follows it
    // (its "focus"), fine enough (7 mm) for the hard-edged shadow of a suited figure under
    // an airless sky.
    for (const m of this.casters) m.userData.shadowFocus = this.group;
    this.group.visible = false; this.sculpt = null; this.rigMesh = null; this.shown = true;
    const tris = (m) => m.geometry.attributes.position.count / 3;
    this.triangles = this.robe.triangles + tris(this.torso) + 2 * (tris(this.arms[0]) + tris(this.forearms[0]) + tris(this.legs[0]) + tris(this.shins[0]));

    this.flight = 0;                          // 0 hover .. 1 flying
    this.foot = 0;                            // 0 in the air .. 1 on foot (walking pose)
    this.gait = 0; this.air = 0; this.lean = 0;
    this.facing = new THREE.Vector3();        // where the figure faces on foot (horizontal, planet-fixed)
    this._f = new THREE.Vector3(); this._hv = new THREE.Vector3();
    this.bank = 0; this.time = 0;
    this.boost = 0;                           // 0 cruising .. 1 boosting (the streamlined pose)
    this.flare = 0;                           // 0 .. 1 swinging upright to land
    this.kneel = 0; this.launch = 0;          // the hard-landing kneel, the fist-up launch while taking off
    this.turnLead = new THREE.Vector2();      // where the chase camera leaves the figure while the view turns (m, right / up)
    this.vel = new THREE.Vector3(); this.prevVel = new THREE.Vector3(); this.accel = new THREE.Vector3();
    this.lag = new THREE.Vector3();           // the figure trails slightly behind sudden moves
    this._x = new THREE.Vector3(); this._y = new THREE.Vector3(); this._z = new THREE.Vector3();
    this._m4 = new THREE.Matrix4(); this._m3 = new THREE.Matrix3(); this._q = new THREE.Quaternion();
    this._g = new THREE.Vector3(); this._wind = new THREE.Vector3(); this._t = new THREE.Vector3();
    this.chaseBack = HERO_DISTANCE;
    this.started = false;

    // ---- the powers (docs/briefs/powers.md, part B) ----
    // cast: set by Powers at each cast, { power, ability, t (s since it, stepped by Powers: stepCast),
    //   dir ([x,y,z] planet axes, unit: from the hand to the aim point), weight (0..1), hold? (true:
    //   an ability that goes on acting keeps the strike's pose until it sets false) }.
    // charging: set by Powers every frame an ability's button is held, { power, ability, charge
    //   (0..1), dir? } or null: the wind-up pose.
    // power: the power chosen ('wind', 'fire', 'gravity', 'sword'): the jian is in the hand for the sword.
    // swordGlow: 0..1, the qi on the blade, set by the sword's abilities (it fades by itself).
    this.cast = null; this.charging = null; this.power = null; this.swordGlow = 0;
    // What the powers read back (updateHands, each frame): the hands' places and axes, the blade.
    this.hands = null; this.blade = null;
    const hand = () => ({ pos: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1], palm: [0, 0, 1] });
    this._hands = { R: hand(), L: hand() }; this._blade = { base: [0, 0, 0], tip: [0, 0, 0], dir: [0, 1, 0] };
    // (the state handed to the skeleton's cast pose, heroAnim.js; filled in place)
    this._cs = { g: '', phase: '', t: 0, charge: 0, w: 0, aim: [0, 0, 1], up: [0, 1, 0], key: 0 };
    this.castW = 0; this.castStanceW = 0; this._castG = null; this._castId = ''; this._castPhase = ''; this._castT = 0; this._chargeT = 0;
    this._castSeen = null; this._chargeId = ''; this._from = 0; this._sFrom = 0; this._stepped = false;
    this._aimP = new THREE.Vector3(0, 0, 1); this._aimB = new THREE.Vector3(); this._upB = new THREE.Vector3(); this._qInv = new THREE.Quaternion();
    this._faceV = new THREE.Vector3(); this._gp = [0, 0, 0]; this._gust = [0, 0, 0]; this._tv = new THREE.Vector3();
    this._handIx = null; this._wield = false; this._swordAlpha = GRIP_ANGLE.carry;
    this.sword = new Sword(this);
    this.group.add(this.sword.mesh);
  }

  // Powers steps a cast on its own clock (page time, and in fixed steps to a screenshot's age):
  // the figure then takes that time rather than its own frame's.
  stepCast(dt) { if (this.cast) { this.cast.t = (this.cast.t || 0) + dt; this._stepped = true; } }
  // A push on the figure from a power (m: thrown back along -dir, planet axes; eased back as the
  // figure's lag is, never more than 0.8 m). Each cast gives one by its power; an ability may add.
  shove(dir, m) { this.lag.x -= dir[0] * m; this.lag.y -= dir[1] * m; this.lag.z -= dir[2] * m; }
  // A world hand-over turns the planet axes (App.turnAxes; also every frame while carried along
  // with another body): the aims kept are turned with them. (A new array for a cast's aim, which
  // its ability may share: an ability turns its own.)
  turnCast(turn) {
    for (let i = 0; i < 2; i++) { const o = i ? this.charging : this.cast; if (o?.dir) { const v = turn(this._tv.set(o.dir[0], o.dir[1], o.dir[2])); o.dir = [v.x, v.y, v.z]; } }
    turn(this._aimP);
  }

  // The cast on the figure this frame: which gesture, where in it, how much of it (castW) and how
  // far a flier stands upright for it (castStanceW). Nought with no power at work: then nothing
  // of the figure changes from what it did before the powers.
  _castFrame(dt, rig) {
    const c = this.cast, ch = this.charging;
    if (c && !this._stepped) c.t = (c.t || 0) + dt;          // (Powers did not step it: the figure's own clock)
    this._stepped = false;
    const idC = c ? this._idOf(c, 0) : '', idH = ch ? this._idOf(ch, 1) : '';
    const gc = GESTURES[idC] || null, gh = GESTURES[idH] || null;
    // the button of a gesture that acts while held is still held (the flame stream), or the ability holds it
    const held = !!(gc && ((gc.held && idH === idC) || c.hold));
    let g = null, id = '', phase = '', t = 0;
    if (gh && !held) { g = gh; id = idH; phase = 'charge'; }
    else if (gc && (held || c.t < castLength(gc))) { g = gc; id = idC; phase = 'cast'; if (held) c.t = Math.min(c.t, gc.go + 0.5 * gc.hold); t = c.t; }
    const cs = this._cs;
    if (!g) { this.castW = this.castStanceW = 0; this._castG = null; this._castId = this._castPhase = ''; this._castSeen = c; this._chargeId = ''; return; }
    // a new wind-up, a new cast: it starts from what the last left on the figure; only a charge
    // flowing into its own cast is one movement (else the pose is eased over from the last frame's)
    if (phase === 'charge' && (this._castPhase !== 'charge' || this._chargeId !== id)) {
      this._from = this.castW; this._sFrom = this.castStanceW; this._chargeT = 0; this._chargeId = id;
      if (this.castW > 0.01) cs.key++;
    } else if (phase === 'charge') this._chargeT += dt;
    if (phase === 'cast' && c !== this._castSeen) {
      const flows = this._castPhase === 'charge' && this._castId === id;
      this._from = this.castW; this._sFrom = this.castStanceW;
      if (!flows && this.castW > 0.01) cs.key++;
      // (thrown back by the cast; not in a screenshot, where a frame is 0 s and it would never ease)
      if (dt > 0 && c.dir) this.shove(c.dir, (SHOVE[c.power] || 0.08) * (c.weight ?? 1));
      this._chargeId = '';
    }
    if (phase === 'cast') this._castSeen = c;
    const tt = phase === 'charge' ? this._chargeT : t;
    this.castW = castWeight(g, phase, tt, this._from) * (phase === 'cast' ? Math.min(1, c.weight ?? 1) : 1);
    this.castStanceW = castStance(g, phase, tt, this._sFrom);
    this._castG = g; this._castId = id; this._castPhase = phase; this._castT = tt;
    // where it is aimed (planet axes): the cast's, the charge's, or the view's
    const d = phase === 'cast' ? c.dir : ch.dir;
    if (d) this._aimP.set(d[0], d[1], d[2]).normalize(); else this._aimP.copy(rig.forward);
    cs.g = id; cs.phase = phase; cs.t = tt; cs.charge = phase === 'charge' ? (ch.charge ?? 1) : 1; cs.w = this.castW;
  }
  // A cast's or a charge's gesture id ('fire.fireball'), made again only when it changes (k: which).
  _idOf(o, k) {
    const m = this._ids || (this._ids = [{ p: null, a: null, id: '' }, { p: null, a: null, id: '' }]), e = m[k];
    if (e.p !== o.power || e.a !== o.ability) { e.p = o.power; e.a = o.ability; e.id = `${o.power}.${o.ability}`; }
    return e.id;
  }
  // The aim along the ground, while a cast on foot turns the whole figure to it (slow, or
  // standing), or null.
  _faceAim(up, hspeed) {
    if (THREE.MathUtils.smoothstep(hspeed, 0.6, 1.8) > 0.5) return null;
    const v = this._faceV.copy(this._aimP).addScaledVector(up, -this._aimP.dot(up));
    return v.lengthSq() > 1e-4 ? v.normalize() : null;
  }
  // The figure built in code (no skeleton: a device that cannot draw the owner's): the arms
  // raised toward the aim, as far as its simple limbs go.
  _castLimbs(P) {
    const a = this._aimB, w = this.castW, pitch = Math.asin(Math.max(-1, Math.min(1, a.y))), yaw = Math.atan2(a.x, a.z);
    const x = Math.max(-2.6, Math.min(0.2, -(Math.PI / 2 + 0.9 * pitch))), both = this._castG?.arms.length > 1;
    const T = this._castTarget || (this._castTarget = new Float32Array(6));
    T[0] = x; T[1] = 0.12 + 0.5 * yaw; T[2] = -0.1; T[3] = x; T[4] = -0.12 + 0.5 * yaw; T[5] = -0.1;
    for (let i = both ? 0 : 3; i < 6; i++) P[i] += (T[i] - P[i]) * w;
  }
  // The jian: chosen with the sword's power; how it lies in the hand (carried along the arm,
  // turned to cut while a sword's gesture is on), how its qi glows.
  _swordFrame(dt) {
    this._wield = (this.power ?? this.charging?.power ?? this.cast?.power) === 'sword';
    const sw = this._castG?.sword ? this.castW : 0;
    this._swordAlpha = GRIP_ANGLE.carry + (GRIP_ANGLE.wield - GRIP_ANGLE.carry) * sw;
    this.swordGlow = Math.max(0, this.swordGlow - dt * 0.8);
    const own = this._castG?.sword ? (this._castPhase === 'charge' ? 0.2 + 0.7 * (this.charging?.charge ?? 1) : 0.9 * this.castW) : 0;
    this.sword.glow = Math.max(0.06, this.swordGlow, own);
  }

  // The hands' places in the world (planet metres) and their own axes, for the powers (a cast
  // leaves from the right palm), the jian put into the right hand, and its blade: hero.hands =
  // { R: { pos, x, y, z, palm }, L: ... } (x, y, z the hand's axes in planet axes: y along the
  // fingers), hero.blade = { base, tip, dir } or null. cam: the camera's place (rig.pos). After
  // the skeleton's matrices (App.updateHero, after rigMesh.update()).
  updateHands(cam) {
    if (!this.group.visible) { this.hands = null; this.blade = null; return; }
    const rm = this.rigMesh, B = this.body.matrix.elements, g = this.group.position, H = this._hands;
    for (let i = 0; i < 2; i++) {
      const side = i ? 'L' : 'R', h = H[side], ps = PALM_SIDE[side];
      let px, py, pz, xx, xy, xz, yx, yy, yz;
      if (rm?.rig) {
        const rig = rm.rig, ix = this._handIx || (this._handIx = { R: rig.names.indexOf('RightHand'), L: rig.names.indexOf('LeftHand') });
        const W = rig.world, m = ix[side] * 12, R = rig.root, s = R[0];
        xx = W[m]; xy = W[m + 4]; xz = W[m + 8]; yx = W[m + 1]; yy = W[m + 5]; yz = W[m + 9];
        // (the middle of the hand: HAND_MID along its own axes from the wrist)
        const zx = W[m + 2], zy = W[m + 6], zz = W[m + 10], o = HAND_MID[side];
        px = s * W[m + 3] + R[12] + o[0] * xx + o[1] * yx + o[2] * zx; py = s * W[m + 7] + R[13] + o[0] * xy + o[1] * yy + o[2] * zy; pz = s * W[m + 11] + R[14] + o[0] * xz + o[1] * yz + o[2] * zz;
      } else {
        // (the figure built in code: its forearm's capsule, elbow to wrist, in the body's frame)
        const c = this.colliders, o = i ? 7 : 21;
        let dx = c[o + 3] - c[o], dy = c[o + 4] - c[o + 1], dz = c[o + 5] - c[o + 2]; const l = Math.hypot(dx, dy, dz) || 1; yx = dx / l; yy = dy / l; yz = dz / l;
        const k = yx; xx = 1 - yx * k; xy = -yy * k; xz = -yz * k; const lx = Math.hypot(xx, xy, xz) || 1; xx /= lx; xy /= lx; xz /= lx;
        px = c[o + 3] + 0.08 * yx; py = c[o + 4] + 0.08 * yy; pz = c[o + 5] + 0.08 * yz;
      }
      // the figure's frame -> the group's (the body's turn) -> the planet's
      h.pos[0] = cam.x + g.x + B[0] * px + B[4] * py + B[8] * pz + B[12]; h.pos[1] = cam.y + g.y + B[1] * px + B[5] * py + B[9] * pz + B[13]; h.pos[2] = cam.z + g.z + B[2] * px + B[6] * py + B[10] * pz + B[14];
      h.x[0] = B[0] * xx + B[4] * xy + B[8] * xz; h.x[1] = B[1] * xx + B[5] * xy + B[9] * xz; h.x[2] = B[2] * xx + B[6] * xy + B[10] * xz;
      h.y[0] = B[0] * yx + B[4] * yy + B[8] * yz; h.y[1] = B[1] * yx + B[5] * yy + B[9] * yz; h.y[2] = B[2] * yx + B[6] * yy + B[10] * yz;
      h.z[0] = h.x[1] * h.y[2] - h.x[2] * h.y[1]; h.z[1] = h.x[2] * h.y[0] - h.x[0] * h.y[2]; h.z[2] = h.x[0] * h.y[1] - h.x[1] * h.y[0];
      h.palm[0] = ps * h.x[0]; h.palm[1] = ps * h.x[1]; h.palm[2] = ps * h.x[2];
    }
    this.hands = H;
    // the jian in the right hand (the owner's skeleton only: the figures before it have no hand to hold it)
    const sw = this.sword, on = this._wield && this.shown && !!rm?.rig;
    sw.mesh.visible = on;
    if (!on) { this.blade = null; return; }
    // (on foot the point never goes into the ground: a deep landing crouch put half the blade in it)
    const alpha = this.foot > 0.5 ? clearGrip(rm.rig.world, this._handIx.R, rm.rig.root, this._swordAlpha, SOLE_Y + 0.06, this._gm || (this._gm = new Float64Array(16))) : this._swordAlpha;
    sw.place(B, rm.rig.world, this._handIx.R, rm.rig.root, alpha, this.group.matrixWorld);
    const e = sw.mesh.matrix.elements, bl = this._blade;
    for (let k = 0; k < 3; k++) {
      const o = cam.getComponent(k) + g.getComponent(k) + e[12 + k], d = e[4 + k];
      bl.dir[k] = d; bl.base[k] = o + d * JIAN.guard[1]; bl.tip[k] = o + d * JIAN.tip;
    }
    this.blade = bl;
  }

  // The owner's sculpt (heroSculpt.js) takes the place of the figure built in code: the
  // parts and the cloth go on moving, and are no longer drawn themselves.
  useSculpt(sculpt) {
    this.sculpt = sculpt; this.group.add(sculpt.mesh);
    this.robe.drawn = false;
    this.show(this.shown);
  }
  // The owner's rigged character (heroRigMesh.js) takes the place of both: its own skeleton
  // and clips pose it (heroAnim.js); this class still places it, faces it and lays it along
  // its flight, and no longer leans, twists, bobs or crouches the body itself (the clips do),
  // nor works out the cloth.
  useRig(rigMesh) {
    this.rigMesh = rigMesh; this.group.add(rigMesh.mesh);
    this.robe.drawn = false;
    this.show(this.shown);
  }
  dropRig() {
    if (!this.rigMesh) return null;
    const r = this.rigMesh; this.group.remove(r.mesh); this.rigMesh = null;
    this.robe.drawn = !this.sculpt;
    this.show(this.shown);
    return r;
  }
  // ... and gives it back (a device that cannot make the sculpt's shaders).
  dropSculpt() {
    if (!this.sculpt) return null;
    const sculpt = this.sculpt; this.group.remove(sculpt.mesh); this.sculpt = null;
    this.robe.drawn = true;
    this.show(this.shown);
    return sculpt;
  }
  // The figure in the picture or out of it (its shadow stays either way).
  show(on) {
    this.shown = on;
    this.body.visible = this.cape.visible = on && !this.sculpt && !this.rigMesh;
    if (this.sculpt) this.sculpt.mesh.visible = on && !this.rigMesh;
    if (this.rigMesh) this.rigMesh.mesh.visible = on;
    if (!on) this.sword.mesh.visible = false;          // (shown again by updateHands while the sword is chosen)
  }

  // Meshes that should cast into the near shadow map.
  get casters() { return [this.torso, ...this.arms, ...this.forearms, ...this.legs, ...this.shins, this.cape]; }

  // Places a limb: the upper piece turns at its pivot (Euler x, z), the lower piece sits at
  // the joint and bends by `bend` about the limb's own x axis. Also writes the limb's two
  // collision capsules for the cloak at index k.
  _limb(upper, lower, rx, rz, bend, jointLen, endLen, r0, r1, k) {
    upper.rotation.set(rx, 0, rz);
    const j = this._joint.set(0, -jointLen, 0).applyQuaternion(upper.quaternion).add(upper.position);
    lower.position.copy(j);
    lower.quaternion.copy(upper.quaternion).multiply(this._bend.setFromAxisAngle(X_AXIS, bend));
    const e = this._end.set(0, -endLen, 0).applyQuaternion(lower.quaternion).add(j);
    const c = this.colliders, o = k * 7, p = upper.position;
    c[o] = p.x; c[o + 1] = p.y; c[o + 2] = p.z; c[o + 3] = j.x; c[o + 4] = j.y; c[o + 5] = j.z; c[o + 6] = r0;
    c[o + 7] = j.x; c[o + 8] = j.y; c[o + 9] = j.z; c[o + 10] = e.x; c[o + 11] = e.y; c[o + 12] = e.z; c[o + 13] = r1;
  }

  // The figure standing as the owner's sculpt stands (arms out and down, legs a little apart,
  // nothing bent, the body upright at the origin): the pose the sculpt is bound in
  // (scripts/hero/heroBind.mjs) and the one its parts' rest places are taken from (heroSculpt.js).
  sculptPose() {
    this.body.position.set(0, 0, 0); this.body.quaternion.identity();
    this._limb(this.arms[0], this.forearms[0], 0, SCULPT_ARM, 0, ELBOW, HAND, 0.065, 0.06, 0);
    this._limb(this.arms[1], this.forearms[1], 0, -SCULPT_ARM, 0, ELBOW, HAND, 0.065, 0.06, 2);
    this._limb(this.legs[0], this.shins[0], 0, SCULPT_LEG, 0, KNEE, ANKLE, 0.085, 0.078, 4);
    this._limb(this.legs[1], this.shins[1], 0, -SCULPT_LEG, 0, KNEE, ANKLE, 0.085, 0.078, 6);
    this._sleevePins(0, 'sleeveL'); this._sleevePins(1, 'sleeveR');
    for (const m of this.parts) m.updateMatrix();
  }
  // The nine rigid parts, in the order the sculpt's binding names them.
  get parts() { return [this.torso, this.arms[0], this.forearms[0], this.arms[1], this.forearms[1], this.legs[0], this.shins[0], this.legs[1], this.shins[1]]; }

  // The wide sleeve of arm i lies over the arm from the upper arm to the wrist: the line it
  // is fixed along, in the body's frame, on the outer side of the limb as posed this frame.
  _sleevePins(i, name) {
    const up = this.arms[i], lo = this.forearms[i], pts = this._pins, v = this._pv, n = 6, sx = i ? -0.05 : 0.05;
    for (let k = 0; k < n; k++) {
      const along = 0.08 + (k / (n - 1)) * 0.47;
      if (along <= ELBOW) v.set(sx, -along, 0).applyQuaternion(up.quaternion).add(up.position);
      else v.set(sx, -(along - ELBOW), 0).applyQuaternion(lo.quaternion).add(lo.position);
      pts[k * 3] = v.x; pts[k * 3 + 1] = v.y; pts[k * 3 + 2] = v.z;
    }
    this.robe.setPins(name, pts);
  }

  setVisible(v) { if (v && !this.group.visible) this.started = false; this.group.visible = v; if (!v) { this.hands = null; this.blade = null; } }

  // rig: camera rig (pos, forward, right, up, localUp, velocity in m/s, throttle 0..1, yawRate deg/s).
  // env: { gravity (m/s^2), air (0..1 how dense the air is here), groundClearance(dirVec3)->m or null }.
  // motion (optional): { velocity, throttle, yawRate } to pose the figure with something
  // other than the rig's real motion (deterministic screenshots).
  update(dt, rig, env, motion = rig) {
    if (!this.group.visible) return;
    this.time += dt;
    const up = this._t.set(rig.localUp[0], rig.localUp[1], rig.localUp[2]);
    this._castFrame(dt, rig);
    // On foot (motion.onFoot): standing, walking, running and jumping; the rig places the
    // figure (motion.heroRel). In the air: flight amount follows the stick, the velocity
    // direction steers the body.
    const onFoot = !!motion.onFoot;
    this.foot += ((onFoot ? 1 : 0) - this.foot) * (1 - Math.exp(-dt * 8));
    if (!this.started) this.foot = onFoot ? 1 : 0;
    const speed = motion.velocity.length();
    const hv = this._hv.copy(motion.velocity).addScaledVector(up, -motion.velocity.dot(up)), hspeed = hv.length();
    // (going nearly straight down without the boost, it descends feet first, upright; a dive
    // forward, or with the boost, stays head first)
    const sinking = speed > 0.5 && !motion.boost ? THREE.MathUtils.smoothstep(-motion.velocity.dot(up) / speed, 0.6, 0.92) : 0;
    const target = onFoot ? 0 : Math.min(1, motion.throttle * 1.2) * (speed > 0.5 ? 1 : 0) * (1 - sinking);
    this.flight += (target - this.flight) * (1 - Math.exp(-dt * 3.2));
    const boostTarget = !onFoot && motion.boost && motion.throttle > 0.5 ? 1 : 0;
    this.boost += (boostTarget - this.boost) * (1 - Math.exp(-dt * (boostTarget ? 2.5 : 1.8)));
    // Banking: into a turn of the view, and into sideways flight (the stick pushed to a side).
    const side = speed > 0.5 ? THREE.MathUtils.clamp(motion.velocity.dot(rig.right) / speed, -1, 1) : 0;
    // (yawRate > 0: turning right; bank > 0 rolls the right side down, into the turn)
    const bankTarget = THREE.MathUtils.clamp(motion.yawRate / 60 + side * 0.9, -1, 1) * 0.75;
    this.bank += (bankTarget - this.bank) * (1 - Math.exp(-dt * 4));
    // Coming in to land (flying, not hovering): in the last second or so before the feet
    // would touch, the body swings upright and the legs reach down.
    const vDown = -motion.velocity.dot(up), feetClear = (motion.agl ?? rig.agl ?? 99) - HERO_DROP - 0.9;
    const flareTarget = onFoot ? 0 : (1 - THREE.MathUtils.smoothstep(feetClear, 2, 3 + 1.2 * Math.max(0, vDown))) * THREE.MathUtils.smoothstep(vDown, 0.6, 2.0);
    this.flare += (flareTarget - this.flare) * (1 - Math.exp(-dt * 7));
    // (nothing of the flight tilt on foot: after a flared landing the standing figure tipped
    // forward 22 degrees while the flight amount faded)
    // (casting, a flier stands upright to face the aim: the cast's stance)
    const f0 = this.flight * (1 - this.flare) * (1 - this.foot), f = this.castStanceW > 0 ? f0 * (1 - this.castStanceW) : f0;
    const fs = f * f * (3 - 2 * f), b = this.boost * this.boost * (3 - 2 * this.boost);
    // The chase distance: upright (hovering, landing) the figure stands 1.8 m tall and at
    // 4.1 m its boots fell on the frame's edge; it is drawn farther ahead then. The rig reads
    // it (App.updateHero), so landing puts the feet where the figure is drawn. (Not for a
    // cast's stance: the figure would lurch away and back for every cast.)
    const fs0 = f0 * f0 * (3 - 2 * f0), backTarget = HERO_DISTANCE + HOVER_BACK * (1 - fs0);
    this.chaseBack = this.started ? this.chaseBack + (backTarget - this.chaseBack) * (1 - Math.exp(-dt * 2.5)) : backTarget;

    // Body axes: head direction goes from "up" to the direction of travel; the chest turns
    // from facing forward to facing the ground.
    const dir = speed > 0.5 ? this._z.copy(motion.velocity).divideScalar(speed) : this._z.copy(rig.forward);
    // On foot the figure faces where it runs (or, standing, where it last faced), turning smoothly.
    // (standing, it keeps facing where it last faced: the view can be turned round it to
    // see its face; it followed the view before, whatever the comment said)
    const moving = hspeed > 0.4, keep = onFoot && !moving && this.started && this.facing.lengthSq() > 0.5;
    // (casting on foot and slow, the whole figure turns to the aim, quickly; moving, its spine
    // twists instead: heroAnim.js. Turned against its gait, a runner moonwalks.)
    const aimFace = onFoot && this.castW > 0.05 ? this._faceAim(up, hspeed) : null;
    const src = aimFace || (moving ? hv : keep ? this.facing : rig.forward);
    const want = this._f.copy(src).addScaledVector(up, -src.dot(up));
    if (want.lengthSq() > 1e-8) want.normalize();
    if (!this.started || this.facing.lengthSq() < 0.5) this.facing.copy(want);
    if (motion.facing) this.facing.copy(motion.facing);          // (screenshot poses)
    // (turning straight round: a lerp between opposite directions never leaves their line,
    // so nudge it sideways and let it swing round at the usual rate)
    if (this.facing.dot(want) < -0.98) this.facing.addScaledVector(this._g.crossVectors(up, this.facing), 0.05);
    this.facing.addScaledVector(up, -this.facing.dot(up)).lerp(want, 1 - Math.exp(-dt * (aimFace ? 20 : 9))).normalize();
    // Cruising, the body is tipped a little short of the direction of travel (head up);
    // boosting, it lies along it.
    const head = this._y.copy(up).lerp(dir, fs * (0.82 + 0.18 * b)).normalize();
    // The chest faces the ground in flight (down from the view), and away from the camera
    // when the body is upright: climbing straight up, "down from the view" lies along the
    // body, and on its own it left the chest to a rounding error that turned the figure to
    // face the camera. The small share of the view's forward settles that case.
    const flyChest = this._g.copy(rig.up).negate().addScaledVector(rig.forward, 0.35);
    const chest = this._x.copy(rig.forward).lerp(this.facing, this.foot).lerp(flyChest, fs);
    chest.addScaledVector(head, -chest.dot(head));
    if (chest.lengthSq() < 1e-6) chest.copy(rig.forward).addScaledVector(head, -rig.forward.dot(head));
    chest.normalize();
    const left = this._g.crossVectors(head, chest).normalize();
    this._m4.makeBasis(left, head, chest);
    this.body.quaternion.setFromRotationMatrix(this._m4);
    this.body.rotateY(this.bank * (0.4 + 0.6 * fs) * (1 - 0.5 * b) * (1 - this.foot));     // lean into turns (about the head axis)
    // Running leans forward (a sprinter's lean, more at super speed); braking leans back.
    const run = THREE.MathUtils.smoothstep(hspeed, 2.5, 6.5), sup = THREE.MathUtils.smoothstep(hspeed, 8, 40);
    const leanTarget = onFoot && !motion.airborne ? 0.15 * run + 0.40 * sup : 0;
    this.lean += (leanTarget - this.lean) * (1 - Math.exp(-dt * 6));
    const own = this.rigMesh ? 0 : 1;            // (the rigged character's clips lean, twist, bob and crouch by themselves)
    this.body.rotateX((this.lean + KNEEL_LEAN * this.kneel) * this.foot * own);
    // A step turns and tips the body: the shoulders against the legs, the weight over the
    // foot on the ground (from the gait as the last frame left it).
    const going = this.foot * (1 - this.air) * Math.min(1, hspeed / 1.6) * (1 - this.kneel), gs = Math.sin(this.gait);
    this.body.rotateY(-(0.05 + 0.07 * run) * gs * going * (1 - 0.6 * sup) * own);
    this.body.rotateZ((0.025 + 0.02 * run) * Math.cos(this.gait) * going * (1 - 0.6 * sup) * own);
    this.body.updateMatrix();
    this._m3.setFromMatrix4(this.body.matrix);
    if (this.castW > 0) {
      // (the aim and the sky in the body's own frame, for the cast pose)
      this._qInv.copy(this.body.quaternion).invert();
      const a = this._aimB.copy(this._aimP).applyQuaternion(this._qInv), u = this._upB.copy(up).applyQuaternion(this._qInv), cs = this._cs;
      cs.aim[0] = a.x; cs.aim[1] = a.y; cs.aim[2] = a.z; cs.up[0] = u.x; cs.up[1] = u.y; cs.up[2] = u.z;
    }

    // Acceleration felt by the figure (for the trailing lag, the legs and the cloak's inertia).
    if (!this.started) { this.prevVel.copy(motion.velocity); this.lag.set(0, 0, 0); this.turnLead.set(0, 0); this._pitch0 = rig.pitch ?? 0; this.legSwing = 0; }
    this.accel.copy(motion.velocity).sub(this.prevVel).divideScalar(Math.max(dt, 1e-3));
    this.prevVel.copy(motion.velocity);
    const aLen = this.accel.length();
    if (aLen > 30) this.accel.multiplyScalar(30 / aLen);     // interplanetary thrust would shred any cloth
    // (a rate: the same trail at 30, 60 and 120 fps; on foot the figure stands where its feet
    // are, so there it only fades)
    if (!onFoot) this.lag.addScaledVector(this.accel, -0.24 * dt);
    this.lag.multiplyScalar(Math.exp(-dt * 5));
    if (this.lag.length() > 0.8) this.lag.setLength(0.8);

    // Limbs, as [shoulder or hip x, z, elbow or knee] for left arm, right arm, left leg,
    // right leg (x < 0 swings a limb toward the chest side, z > 0 away from the body on
    // the left). Three poses blended by how much it flies and how much it boosts:
    // hovering: arms a little out from the sides with relaxed elbows, knees slightly bent,
    //   one more than the other, everything swaying a little; speeding up or braking
    //   swings the legs;
    // cruising: both arms swept back and a little out from the sides, so the wide sleeves
    //   stream behind them, the legs trailing with one knee a little bent, all of it alive
    //   (the arms ride the air, the legs trade places slowly); a turn lifts the outside arm
    //   and tucks the inside one. (It was one arm reaching ahead, "the classic flying pose":
    //   right for a caped suit, wrong for a robe: the sleeve hid the hand and hung forward of
    //   the head.)
    // boosting: streamlined, the arms tight back along the body, legs straight and together.
    const hov = 1 - fs, sway = Math.sin(this.time * 1.7) * 0.04 * hov, breathe = Math.sin(this.time * 1.1 + 0.6) * 0.03 * hov;
    const swingTarget = THREE.MathUtils.clamp(this.lag.dot(chest) * 1.4, -0.45, 0.45) * hov;
    this.legSwing += (swingTarget - this.legSwing) * (1 - Math.exp(-dt * 6));
    const P = this._pose || (this._pose = new Float32Array(12)), F = this._footPose || (this._footPose = new Float32Array(12));
    const H = this._hovPose || (this._hovPose = new Float32Array(12)), C = this._cruisePose || (this._cruisePose = new Float32Array(12));
    const B = this._boostPose || (this._boostPose = new Float32Array(12));
    const lean = this.bank * 0.35, flutter = Math.sin(this.time * 2.3) * 0.03;
    // (the arms hang a little out from the sides: OUT. The sculpt holds them much further
    // out, 0.585; a figure that stood, ran and flew like that was "doing a constant T pose",
    // the owner said. What lets them come in is the binding: a sleeve gives way to the skirt
    // where they join, scripts/hero/heroBind.mjs)
    const OUT = 0.24;
    H.set([-0.06 + sway, OUT + 0.5 * breathe + Math.max(0, lean), -0.20 - breathe,
      -0.06 - sway, -OUT + 0.5 * breathe + Math.min(0, lean), -0.16 + breathe,
      -0.12 + sway - this.legSwing, 0.04, 0.50 + this.legSwing * 0.5,
      -0.05 - sway - this.legSwing, -0.04, 0.16 + Math.max(0, this.legSwing)]);
    const ride = Math.sin(this.time * 1.3) * 0.05, ride2 = Math.sin(this.time * 0.9 + 1.7) * 0.04, kick = Math.sin(this.time * 0.75) * 0.10;
    C.set([0.42 + ride, Math.max(0.08, OUT + ride2 + lean * 1.4), -0.22 - ride2,     // (x > 0: back from the shoulder; z: out from the side)
      0.42 - ride * 0.7, Math.min(-0.08, -OUT + ride2 * 0.6 + lean * 1.4), -0.22 + ride2,
      0.05 + kick, 0.05, 0.42 + flutter - kick * 1.2,
      0.02 - kick, -0.04, 0.22 - flutter + kick * 1.2]);
    B.set([0.34, 0.10, -0.05,
      0.34, -0.10, -0.05,
      0.02, -0.012, 0.05,
      0.02, 0.012, 0.05]);
    for (let i = 0; i < 12; i++) P[i] = H[i] + (C[i] + (B[i] - C[i]) * b - H[i]) * fs;
    let crouch = 0;
    if (this.foot > 0.001) {
      // Gait: one stride (two steps) per cycle; longer strides the faster it goes, and at
      // super speed the cadence stops rising (the legs are a blur anyway).
      const stride = Math.min(2.8, 0.9 + 0.32 * hspeed);
      const g0 = this.gait;
      this.gait += Math.min(Math.PI * hspeed / stride, 2 * Math.PI * 4.2) * dt;
      // a footfall every half cycle, alternating feet (the app kicks up dust at each)
      if (onFoot && !motion.airborne && hspeed > 1.2 && Math.floor(this.gait / Math.PI - 0.5) !== Math.floor(g0 / Math.PI - 0.5)) {
        this.steps = (this.steps || 0) + 1; this.stepSide = this.stepSide ? 0 : 1; this.stepSpeed = hspeed;
      }
      // (the arms work with the legs: a walker's easy swing, a runner's bent arms driving
      // forward and back; at super speed they trail, swept back)
      const amp = Math.min(1, hspeed / 1.6), legA = 0.36 + 0.44 * run, armB = (0.30 + 0.50 * run) * (1 - 0.7 * sup);
      const kneeK = 0.34 + 1.10 * run, elbow = 0.10 + 0.14 * amp + 1.05 * run * (1 - 0.75 * sup);
      // In the air: legs tucked while rising, reaching down for the ground while falling.
      this.air += ((motion.airborne ? 1 : 0) - this.air) * (1 - Math.exp(-dt * 10));
      const rising = THREE.MathUtils.clamp((motion.vUp || 0) / 2, 0, 1);
      // Landing: a crouch that absorbs the impact, deeper for harder landings.
      const since = (motion.clock ?? 0) - (motion.landedAt ?? -99);
      crouch = onFoot && since >= 0 && since < 1.5 ? Math.exp(-since * 5) * THREE.MathUtils.clamp((motion.landSpeed || 0) / 7, 0, 1) : 0;
      // A hard landing (a fall of some 20 m on Mars) ends in a three-point landing: one knee
      // down, a hand on the ground, held for a moment before standing.
      // (all or nothing: the pose reaches the ground only at full weight)
      // The rig's own threshold and hold (it brakes the skid and locks the stick for
      // exactly that long: held longer, the figure slid a metre on one knee), and the pose
      // lets go as soon as the figure really moves.
      const hard = (motion.landSpeed || 0) > (rig.hardSpeed ?? 9) ? 1 : 0, hold = rig.hardHold ?? 0.45;
      // (a jump or take-off straight out of it lets go of the kneel at once)
      this.kneel = motion.airborne || !onFoot ? this.kneel * Math.exp(-dt * 10)
        : since >= 0 && since < 2.2 ? hard * (since < hold ? 1 : Math.exp(-(since - hold) * 6)) * (1 - THREE.MathUtils.smoothstep(hspeed, 0.5, 2.0)) : 0;
      crouch *= 1 - hard;
      // Up still held after a jump: the launch into flight, arms pressed down, legs together.
      this.launch += ((motion.airborne ? THREE.MathUtils.smoothstep(motion.upHeld || 0, 0.06, 0.3) : 0) - this.launch) * (1 - Math.exp(-dt * 12));
      const ga = (1 - this.air) * amp;
      for (let i = 0; i < 2; i++) {
        const ph = this.gait + i * Math.PI, sn = Math.sin(ph), cs = Math.cos(ph), sd = i ? -1 : 1;
        // legs (index 2 + i): forward swing is a negative hip angle; the knee bends most mid-swing
        // (the thigh swings further forward than back, and quicker forward: a stride, not a
        // pendulum; the knee folds as the leg comes through, and gives a little as the foot
        // takes the weight just after it lands)
        const swing = sn + 0.22 * Math.sin(2 * ph) * run, off = (((ph - 2.2 + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) - Math.PI, give = Math.exp(-off * off / 0.5);
        const hip = -(legA * swing + 0.10 * run) * ga - this.lean * 0.55 - crouch * 0.7 - this.air * (0.35 + 0.45 * rising);
        const fold = Math.max(0, cs), knee = 0.06 + ga * (kneeK * fold * fold * (3 - 2 * fold) + 0.10 * run + 0.22 * run * give) + crouch * 1.4 + this.air * (0.35 + 0.95 * rising);
        F[6 + i * 3] = hip; F[7 + i * 3] = sd * (0.04 + 0.05 * this.air); F[8 + i * 3] = knee;
        // arms (index i) swing against the leg on the same side
        F[i * 3] = armB * sn * ga + 0.04 + 0.50 * sup * ga - this.air * 0.45 + crouch * 0.3;
        F[1 + i * 3] = sd * (OUT - 0.06 + 0.22 * this.air + 0.04 * run + 0.10 * sup);
        F[2 + i * 3] = -(elbow * (0.6 + 0.4 * ga) + 0.15 * this.air);
      }
      // (angles are relative to the torso, which leans KNEEL_LEAN forward with the hips
      // KNEEL_DROP lower: in the world the left thigh is near level and its shin upright,
      // the right thigh hangs to a knee on the ground with the shin along it, the right arm
      // reaches straight down to a fist on the ground)
      const K = this._kneelPose || (this._kneelPose = new Float32Array([
        -0.15, 0.60, -0.40,       // left arm out behind, for balance
        -1.12, -0.14, -0.05,      // right arm straight down to the ground
        -2.70, 0.10, 1.55,        // left leg: foot planted ahead
        -0.95, -0.06, 1.40]));    // right leg: knee on the ground, shin along it
      // (rising: the arms pressed down and out a little, as if pushing off the air; it was a fist up)
      const L = this._launchPose || (this._launchPose = new Float32Array([
        0.14, 0.32, -0.18,  0.14, -0.32, -0.18,  0.05, 0.02, 0.10,  0.02, -0.02, 0.22]));
      for (let i = 0; i < 12; i++) F[i] += (K[i] - F[i]) * this.kneel + (L[i] - F[i]) * this.launch * (1 - this.kneel);
      const k = this.foot;
      for (let i = 0; i < 12; i++) P[i] += (F[i] - P[i]) * k;
    }
    if (this.castW > 0 && !this.rigMesh) this._castLimbs(P);
    this._limb(this.arms[0], this.forearms[0], P[0], P[1], P[2], ELBOW, HAND, 0.065, 0.06, 0);
    this._limb(this.arms[1], this.forearms[1], P[3], P[4], P[5], ELBOW, HAND, 0.065, 0.06, 2);
    this._limb(this.legs[0], this.shins[0], P[6], P[7], P[8], KNEE, ANKLE, 0.085, 0.078, 4);
    this._limb(this.legs[1], this.shins[1], P[9], P[10], P[11], KNEE, ANKLE, 0.085, 0.078, 6);
    this._sleevePins(0, 'sleeveL'); this._sleevePins(1, 'sleeveR');

    // Place the figure: on foot where the rig puts it (standing on the ground, lowered in a
    // landing crouch and by the bent knees of a run); flying, in front of and a little
    // below the camera (camera-relative metres).
    const p = this.group.position;
    if (onFoot || (rig._relBlend > 0.01 && motion === rig)) {
      p.copy(motion.heroRel || rig.heroRel);
      // (and the body rides the stride: lowest as a foot takes the weight, highest between steps)
      const bob = (0.012 + 0.030 * run) * Math.cos(2 * this.gait - 1.4) * Math.min(1, hspeed / 1.6) * (1 - this.air) * (1 - this.kneel);
      p.addScaledVector(up, -(crouch * 0.30 + 0.05 * run * (1 - this.air) + KNEEL_DROP * this.kneel + bob) * this.foot * own);
      // The chase offsets of flight fade out on foot instead of dropping (the figure jumped
      // up to 0.7 m on landing while the view turned, and again after the next take-off),
      // and the pitch is tracked so it is never stale when flight resumes.
      const kd = Math.exp(-dt * 8);
      this.lag.multiplyScalar(kd); this.turnLead.multiplyScalar(kd);
      this._pitch0 = rig.pitch ?? 0;
      const o = this._x.copy(this.lag).addScaledVector(rig.right, this.turnLead.x).addScaledVector(rig.up, this.turnLead.y);
      // (on foot the soles never go under the ground; an offset upward fades with the rest)
      if (onFoot) { const vu = o.dot(up); o.addScaledVector(up, -(vu > 0 ? vu * this.foot : vu)); }
      p.add(o);
    } else {
      // A chase camera: turning the view swings the camera round the figure, so the figure
      // drifts against the turn for a moment (up to ~0.7 m) and settles back to the centre.
      const pr = rig.pitch ?? 0, pitchRate = dt > 0 ? (pr - (this._pitch0 ?? pr)) / dt : 0;
      this._pitch0 = pr;
      const lx = THREE.MathUtils.clamp(-(motion.yawRate || 0) * 0.011, -0.7, 0.7), ly = THREE.MathUtils.clamp(-pitchRate * 0.008, -0.45, 0.45);
      const kl = 1 - Math.exp(-dt * 5);
      this.turnLead.x += (lx - this.turnLead.x) * kl; this.turnLead.y += (ly - this.turnLead.y) * kl;
      p.copy(rig.forward).multiplyScalar(this.chaseBack).addScaledVector(rig.up, -HERO_DROP).add(this.lag);
      p.addScaledVector(rig.right, this.turnLead.x).addScaledVector(rig.up, this.turnLead.y);
      p.addScaledVector(up, Math.sin(this.time * 0.9) * 0.05 * (1 - fs));      // gentle hover bob
      if (env.groundClearance) {
        const c = env.groundClearance(p);                     // metres of air under the figure's centre
        if (c < 1.0) p.addScaledVector(up, 1.0 - c);          // never sink into the ground
      }
    }

    if (this.rigMesh) {
      // (the rigged character: its clips by this state; no cloth is worked out)
      this.rigMesh.pose(dt, { foot: this.foot, speed: hspeed, air: this.air, vUp: motion.vUp || 0, fly: fs, since: (motion.clock ?? 0) - (motion.landedAt ?? -99), landSpeed: motion.landSpeed || 0, cast: this.castW > 0 ? this._cs : null });
      // What hangs loose of its bones (the skirt, the sleeves, the hair) trails down the air
      // going past and flutters (heroRig.js, flowed): this far for free cloth (m, the group's
      // frame), eased so that a turn or a stop swings it round instead of snapping it. Standing
      // still a breeze from ahead and a little to one side keeps it alive (as the old cloth's did).
      const F = this.flow || (this.flow = new Float32Array(4)), sp = THREE.MathUtils.smoothstep;
      const amt = speed > 0.3 ? (onFoot ? 0.03 + 0.11 * sp(hspeed, 1, 6) + 0.08 * sp(hspeed, 8, 40) : 0.05 + 0.17 * sp(speed, 2, 30)) : 0;
      const bz = this._bz.set(0.45 + 0.2 * Math.sin(this.time * 0.21), 0.05, -0.65).applyMatrix3(this._m3).multiplyScalar((0.022 + 0.012 * Math.sin(this.time * 0.53)) * (1 - fs));
      const ke = 1 - Math.exp(-dt * 4);
      let wx = (speed > 0.3 ? -motion.velocity.x / speed * amt : 0) + bz.x, wy = (speed > 0.3 ? -motion.velocity.y / speed * amt : 0) + bz.y, wz = (speed > 0.3 ? -motion.velocity.z / speed * amt : 0) + bz.z;
      // (the powers' winds blow it downwind, as the air of flight does; a cast throws it back
      // from the aim at the strike)
      const gp = this._gp; gp[0] = p.x; gp[1] = p.y; gp[2] = p.z;
      const gw = gustAtJS(GUST_UNIFORMS.uGust.value, gp, this._gust), gl = Math.hypot(gw[0], gw[1], gw[2]);
      if (gl > 0.5) { const k = (0.05 + 0.17 * sp(gl, 2, 30)) / gl; wx += gw[0] * k; wy += gw[1] * k; wz += gw[2] * k; }
      if (this._castPhase === 'cast' && this.castW > 0) {
        const g = this._castG, k = (BLAST[this.cast.power] || 0.1) * this.castW * (1 - sp(this._castT, g.go, g.go + g.hold + g.back)), a = this._aimP;
        wx -= a.x * k; wy -= a.y * k; wz -= a.z * k;
      }
      if (!this.started) { F[0] = wx; F[1] = wy; F[2] = wz; } else { F[0] += (wx - F[0]) * ke; F[1] += (wy - F[1]) * ke; F[2] += (wz - F[2]) * ke; }
      F[3] = this.time;
      this._swordFrame(dt);
      this.started = true;
      return;
    }
    // The cloth: gravity, inertia, and the air streaming past. In vacuum there is no air, but
    // it is still made to trail the direction of flight a little (owner's request).
    const g = this._g.copy(up).multiplyScalar(-env.gravity);
    // (the cloth is tuned for thin air: under a dense sky its forces would tear it, so the
    // air it feels stops at 0.2)
    const air = Math.min(env.air, 0.2);
    const flow = Math.min(speed, 42) * (0.3 + 0.7 * air);
    const wind = this._wind.copy(dir).multiplyScalar(-flow * (speed > 0.05 ? 1 : 0));
    // Across the body (upright while moving: coming in to land, drifting in a hover) the
    // stream may lean the cloth back but not lift it: its push there stops at 1.1 times the
    // cloth's weight. Along the body (streamlined flight) it is free. A full stream on an
    // upright figure flipped the robe up round the waist and the hair over the head.
    {
      const al = wind.dot(head), cx = wind.x - head.x * al, cy = wind.y - head.y * al, cz = wind.z - head.z * al;
      const cl = Math.hypot(cx, cy, cz), lim = (1.1 - 0.5 * this.foot + 0.9 * this.foot * sup) * env.gravity / (0.9 + 5.5 * air);     // (on foot the robe trails behind a runner at some thirty degrees, it does not fly: 0.6 of its weight; it was three times, right for a short cloak and a flag on this gown; at super speed 1.5)
      if (cl > lim) { const k = lim / cl - 1; wind.x += cx * k; wind.y += cy * k; wind.z += cz * k; }
    }
    // A breeze is always blowing through the robe and the hair (gently, from ahead and a
    // little to one side, its strength drifting), even standing still and in vacuum: the
    // owner wants the robe flowing. Like the cloak trailing in vacuum before it, a
    // deliberate departure from physics.
    // (its push is a share of this world's gravity, so the cloth leans and ripples instead
    // of standing straight out)
    // (a fifth of its weight, gusting to a third: at a third to a half, a wide sleeve of the
    // sculpt stood out sideways like a flag on a figure standing still)
    const bt = this.time, push = env.gravity * (0.20 + 0.09 * Math.sin(bt * 0.53) + 0.05 * Math.sin(bt * 1.37 + 1.0));
    const bs = push / (0.9 + 5.5 * air);                  // (cloth follows the air at this rate: robe.js)
    // ("From ahead" is toward the back of an upright figure and toward the feet of a flying
    // one: left blowing at its back in flight, it blew upward, and stood a sleeve on end
    // over the back like a fin.)
    const bx = (0.45 + 0.2 * Math.sin(bt * 0.21)) * (1 - 0.8 * fs);
    const bl = this._bz.set(bx * bs, (0.1 - 0.8 * fs) * bs, -0.65 * (1 - fs) * bs).applyMatrix3(this._m3);
    wind.add(bl);
    if (!this.started) { this.robe.reset(this._m3); this.started = true; }
    // the ground under the figure, as a plane for the cloth (kneeling put half a metre of the
    // skirt under it)
    const clear = env.groundClearance ? env.groundClearance(p) : null;
    this.robe.update(dt, this._m3, g, this.accel, wind, air, this.colliders, up, clear != null && clear < 4 ? -clear : null);
  }

  // Runs the cloak for a while with steady conditions (deterministic screenshots).
  settle(seconds, rig, env, motion = rig) {
    for (let t = 0; t < seconds; t += 1 / 60) this.update(1 / 60, rig, env, motion);
  }
}
