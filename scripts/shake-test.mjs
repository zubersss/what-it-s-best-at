// The view's shake (src/powers/shake.js) against its promises, without a browser (a second):
//   node scripts/shake-test.mjs [--break quat|restore|axes|nothing]
//   1. Shaken, the rig's axes and the camera turn together (the camera looks along the shaken
//      forward, its right and up are the shaken right and up): the sky, built from the axes, and
//      the ground, from the quaternion, stay one picture.
//   2. The axes stay square and of unit length; the turn is never more than SHAKE_MAX (and some).
//   3. Taken out, the rig is exactly what it was, to the last bit (flight reads rig.forward).
//   4. An amount of nothing changes nothing; a shake that dies away dies away.
//   5. A shake not taken out (a frame that ended early) is not undone over the next frame's view.
// --break puts one fault in, to see its check fail.
import * as THREE from 'three';
import { Shaker, SHAKE_MAX } from '../src/powers/shake.js';

const BREAK = process.argv.includes('--break') ? process.argv[process.argv.indexOf('--break') + 1] : 'none';
let failed = 0;
const check = (ok, text) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}`); if (!ok) failed++; };

// a rig as cameraRig.js builds it: axes from heading and pitch about a tilted local up, the camera's quaternion from them
function makeRig(h, p) {
  const up0 = new THREE.Vector3(0.3, 0.9, 0.2).normalize(), east = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 0, 1), up0).normalize(), north = new THREE.Vector3().crossVectors(up0, east);
  const forward = new THREE.Vector3().addScaledVector(east, Math.cos(p) * Math.sin(h)).addScaledVector(north, Math.cos(p) * Math.cos(h)).addScaledVector(up0, Math.sin(p));
  const right = new THREE.Vector3().addScaledVector(east, Math.cos(h)).addScaledVector(north, -Math.sin(h));
  const up = new THREE.Vector3().crossVectors(right, forward);
  const camera = new THREE.PerspectiveCamera(60, 2, 0.1, 1000);
  camera.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, forward.clone().negate()));
  return { forward, right, up, camera };
}
const snap = (r) => [...r.forward.toArray(), ...r.right.toArray(), ...r.up.toArray(), ...r.camera.quaternion.toArray()];

let worstAgree = 0, worstSquare = 0, worstAngle = 0, worstBack = 0, moved = 0;
for (let i = 0; i < 400; i++) {
  const rig = makeRig(i * 0.7, Math.sin(i) * 1.2), s = new Shaker(), before = snap(rig), amount = 0.003 + (i % 20) * 0.004;
  s.apply(rig, amount, i * 0.031);
  if (BREAK === 'quat') rig.camera.quaternion.copy(new THREE.Quaternion().fromArray(before.slice(9)));
  if (BREAK === 'axes') rig.right.applyAxisAngle(rig.forward, 0.01);
  // the camera's own axes
  const m = new THREE.Matrix4().makeRotationFromQuaternion(rig.camera.quaternion), cx = new THREE.Vector3(), cy = new THREE.Vector3(), cz = new THREE.Vector3();
  m.extractBasis(cx, cy, cz);
  worstAgree = Math.max(worstAgree, cx.distanceTo(rig.right), cy.distanceTo(rig.up), cz.distanceTo(rig.forward.clone().negate()));
  worstSquare = Math.max(worstSquare, Math.abs(rig.forward.dot(rig.right)), Math.abs(rig.forward.dot(rig.up)), Math.abs(rig.right.dot(rig.up)), Math.abs(rig.forward.length() - 1), Math.abs(rig.right.length() - 1));
  const turned = rig.forward.angleTo(new THREE.Vector3().fromArray(before.slice(0, 3)));
  worstAngle = Math.max(worstAngle, turned / Math.max(amount, 1e-9) * (amount > SHAKE_MAX ? amount / SHAKE_MAX : 1));
  moved = Math.max(moved, turned);
  if (BREAK !== 'restore') s.restore(rig);
  const after = snap(rig);
  for (let k = 0; k < after.length; k++) worstBack = Math.max(worstBack, Math.abs(after[k] - before[k]));
}
check(worstAgree < 1e-6, `shaken, the camera looks along the shaken axes (largest difference ${worstAgree.toExponential(1)})`);
check(worstSquare < 1e-6, `the shaken axes stay square and of unit length (${worstSquare.toExponential(1)})`);
check(worstAngle < 1.8 && moved > 1e-3, `the turn is of the size asked for (at most ${worstAngle.toFixed(2)} times the amount; the largest ${(moved * 180 / Math.PI).toFixed(2)} degrees)`);
check(worstBack === 0, `taken out, the rig is what it was to the last bit (${worstBack})`);

// nothing asked: nothing changes; the clamp
{
  const rig = makeRig(1, 0.3), before = snap(rig), s = new Shaker();
  s.apply(rig, BREAK === 'nothing' ? 1e-3 : 0, 3.3); const a = snap(rig); s.restore(rig);
  check(a.every((v, k) => v === before[k]) && !s.on, 'an amount of nothing changes nothing');
  const o = Shaker.offsets(10, 0.37), cap = Math.max(...o.map(Math.abs));
  check(cap <= SHAKE_MAX + 1e-12, `a huge blow turns the view no more than ${SHAKE_MAX} rad (${cap.toFixed(4)})`);
}
// a shake not taken out is forgotten, not undone over a fresh view
{
  const rig = makeRig(0.5, 0.1), s = new Shaker();
  s.apply(rig, 0.03, 1.1);
  const fresh = makeRig(2.0, -0.4); rig.forward.copy(fresh.forward); rig.right.copy(fresh.right); rig.up.copy(fresh.up); rig.camera.quaternion.copy(fresh.camera.quaternion);    // (the rig built its axes anew)
  const before = snap(rig);
  s.apply(rig, 0, 1.2); s.restore(rig);
  check(snap(rig).every((v, k) => v === before[k]), 'a shake left in by a frame that ended early is not put back over the next frame\'s view');
}
console.log(failed ? `${failed} check(s) failed` : 'all checks passed');
process.exit(failed ? 1 : 0);
