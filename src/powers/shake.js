// The view shaken by a power's blow (docs/briefs/powers.md, part B): a small turn of the camera,
// shaking and dying away, put in once the rig has placed the camera for the frame and taken out
// again after the picture. It turns the rig's view axes (forward, right, up) and the camera's
// quaternion together: the sky, the air and the cloud march build their rays from the axes
// (G.uCamRight/Up/Fwd), the rest of the picture from the quaternion, and turned apart the sky
// would slide off the ground. Never through heading or pitch: flight goes where it is aimed, and
// the next frame's rig rebuilds its axes from those; what is shaken is the picture alone.
//
//   const s = new Shaker();
//   s.apply(rig, amount, clock)   in Powers.update, after the aim is taken (amount: radians at
//                                 most, eased away by Powers; clock: the powers' own, seconds)
//   ... the frame is drawn ...
//   s.restore(rig)                in Powers.endFrame, after post
//
// The shake is a sum of a few waves at frequencies that share no period (a tremor, not a
// wobble), the slow ones larger: a big blow rolls the view, a small one judders it. The roll
// about the line of sight is half the others (a horizon that tips reads as falling over).
import * as THREE from 'three';

export const SHAKE_MAX = 0.06;                   // radians: the most a blow may turn the view
// [frequency (Hz), share] of each axis's waves
const WAVES = [[3.1, 0.55], [7.3, 0.3], [13.7, 0.15]];

export class Shaker {
  constructor() {
    this.on = false;                             // the view is shaken now (restore takes it out)
    this._f = new THREE.Vector3(); this._r = new THREE.Vector3(); this._u = new THREE.Vector3(); this._q = new THREE.Quaternion();
    this._t = new THREE.Quaternion(); this._qp = new THREE.Quaternion(); this._qr = new THREE.Quaternion(); this._o = [0, 0, 0];
    this.angle = 0;                              // the turn put in this frame (radians: tests, the HUD)
  }

  // The turn at a moment: yaw, pitch, roll (radians) for an amount; pure, so a test can ask it.
  static offsets(amount, clock, out = [0, 0, 0]) {
    const a = Math.min(SHAKE_MAX, Math.max(0, amount));
    for (let k = 0; k < 3; k++) {
      let s = 0;
      for (let i = 0; i < WAVES.length; i++) { const f = WAVES[i][0], w = WAVES[i][1]; s += w * Math.sin(2 * Math.PI * f * (1 + 0.137 * k) * clock + 1.9 * k + 2.3 * i); }
      out[k] = a * s * (k === 2 ? 0.5 : 1);
    }
    return out;
  }

  // Puts the shake in (after the rig's update of the frame). An amount of nothing does nothing.
  // (A shake not taken out last frame is forgotten, not undone: the rig has built its axes anew
  // from heading and pitch since, and what was kept is last frame's.)
  apply(rig, amount, clock) {
    this.on = false;
    if (!(amount > 1e-5)) { this.angle = 0; return; }
    const o = Shaker.offsets(amount, clock, this._o);
    // (kept to give back exactly what the rig had)
    this._f.copy(rig.forward); this._r.copy(rig.right); this._u.copy(rig.up); this._q.copy(rig.camera.quaternion);
    // the turn about the view's own up (yaw), right (pitch) and line of sight (roll), as one
    const q = this._t.setFromAxisAngle(rig.up, o[0]);
    q.multiply(this._qp.setFromAxisAngle(rig.right, o[1])).multiply(this._qr.setFromAxisAngle(rig.forward, o[2]));
    rig.forward.applyQuaternion(q); rig.right.applyQuaternion(q); rig.up.applyQuaternion(q);
    rig.camera.quaternion.premultiply(q);
    rig.camera.updateMatrixWorld(true);
    this.angle = 2 * Math.acos(Math.min(1, Math.abs(q.w)));
    this.on = true;
  }

  // Takes it out again (after the picture): the rig's axes and the camera as they were.
  restore(rig) {
    if (!this.on) return;
    rig.forward.copy(this._f); rig.right.copy(this._r); rig.up.copy(this._u); rig.camera.quaternion.copy(this._q);
    rig.camera.updateMatrixWorld(true);
    this.on = false;
  }
}
