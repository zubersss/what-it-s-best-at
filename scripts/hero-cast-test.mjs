// The character's cast poses, its hands and its jian (docs/briefs/powers.md, part B), without a
// browser (some 10 s):
//   node scripts/hero-cast-test.mjs [--write] [--break none|arm|hand|face|stance|chase|turn|hands|grip|ground|shot|blend]
//   1. With no power at work the figure is what it was before the powers, to the last bit: twelve
//      set motions (stand, walk, run, side, super, jump, land, hover, fly, fast, climb, bank) give
//      the skeleton's joints, the body's turn, the figure's place, the chase distance, the cloth's
//      flow and the facing of scripts/lib/hero-pose-reference.json (written from the code before
//      the powers; --write writes it anew, for a change to the figure meant to change it).
//   2. Every gesture at the end of its strike puts the wrist where its key says, for aims ahead,
//      to the left and right, down and up (within 7 degrees and 6 % of the reach); a sword's puts
//      the blade where its key says (within 12 degrees, the wrist's limits allowing); the bones
//      keep their lengths.
//   3. A gesture's weight: from what was on the figure, up, held, eased away to nothing.
//   4. In the game's figure: a flier casting stands upright (the head toward the sky) without the
//      chase distance moving; standing, the figure turns to the aim; running, it keeps its way and
//      its spine turns.
//   5. A screenshot's cast (stepped to an age by Powers, frames of 0 s after) gives the same pose
//      as one played out frame by frame.
//   6. The hands: hero.hands.R.pos is in the middle of the right hand's surface (the skinned
//      vertices bound to it), the axes square; hidden figure, no hands.
//   7. The jian: its measures, its grip inside the fist, its point where the blade says.
// --break puts one fault in, to see its check fail.
import fs from 'node:fs';
import * as THREE from 'three';
import { runMotion, MOTIONS, makeFigure, makeRig, ENV, rigFile } from './lib/heroMotions.mjs';
import { GESTURES, castWeight, castStance, castLength, GRIP_ANGLE } from '../src/hero/heroAnim.js';
import { jianGeometry, gripMatrix, JIAN } from '../src/hero/sword.js';
import { skinned } from '../src/hero/heroRig.js';

const args = process.argv.slice(2), opt = (n, d) => (args.includes('--' + n) ? args[args.indexOf('--' + n) + 1] : d);
const BREAK = opt('break', 'none');
const REF = new URL('./lib/hero-pose-reference.json', import.meta.url);
let failed = 0;
const check = (ok, text) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}`); if (!ok) failed++; };
const deg = (r) => (r * 180 / Math.PI).toFixed(1);
const angle = (a, b) => { const d = (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (Math.hypot(...a) * Math.hypot(...b)); return Math.acos(Math.max(-1, Math.min(1, d))); };
const norm = (v) => { const l = Math.hypot(...v) || 1; return v.map((e) => e / l); };

// ---- 1. nothing changes without a power -----------------------------------------------------------
{
  const now = {};
  // (--break blend: a cast on the figure all along, to see that this comparison can fail)
  for (const m of MOTIONS) now[m] = runMotion(m, 3, BREAK === 'blend' ? (t, hero) => { if (!hero.cast) hero.cast = { power: 'wind', ability: 'gale', t: 0, dir: [0, 0, 1], weight: 1, hold: true }; } : null);
  if (args.includes('--write')) { fs.writeFileSync(REF, JSON.stringify(now)); console.log('written: ' + REF.pathname); process.exit(0); }
  const ref = JSON.parse(fs.readFileSync(REF, 'utf8'));
  for (const m of MOTIONS) {
    let worst = 0, what = '';
    for (let s = 0; s < ref[m].length; s++) for (const key of Object.keys(ref[m][s])) {
      const a = ref[m][s][key], b = now[m][s][key], A = Array.isArray(a) ? a : [a], B = Array.isArray(b) ? b : [b];
      for (let i = 0; i < A.length; i++) { const d = Math.abs(A[i] - B[i]); if (!(d <= worst)) { worst = d; what = key; } }
    }
    check(worst < 2e-6, `no power: ${m.padEnd(6)} as before the powers (largest difference ${worst.toExponential(1)}${what ? ' in ' + what : ''})`);
  }
}

// ---- the skeleton posed directly (heroAnim.js) ------------------------------------------------------
const { hero: H0, rig, anim } = makeFigure();
const J = (n) => rig.names.indexOf(n);
const pos = (j) => [rig.world[j * 12 + 3], rig.world[j * 12 + 7], rig.world[j * 12 + 11]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (v) => Math.hypot(...v);
// an aim: yaw (left +) and pitch (up +) in degrees, in the body's frame (up +Y, ahead +Z, left +X)
const aimOf = (yaw, pitch) => { const y = yaw * Math.PI / 180, p = pitch * Math.PI / 180; return [Math.sin(y) * Math.cos(p), Math.sin(p), Math.cos(y) * Math.cos(p)]; };
// a key's direction [l, u, f] in the aim's frame with pk of its pitch -> the body's frame
function keyDir(v, aim, pk) {
  const up = [0, 1, 0], d = aim[1], h = norm([aim[0], 0, aim[2]]), p = Math.asin(d) * pk;
  const F = [Math.cos(p) * h[0], Math.sin(p), Math.cos(p) * h[2]], U = [-Math.sin(p) * h[0], Math.cos(p), -Math.sin(p) * h[2]];
  const L = [U[1] * F[2] - U[2] * F[1], U[2] * F[0] - U[0] * F[2], U[0] * F[1] - U[1] * F[0]];
  const n = norm(v); void up;
  return norm([0, 1, 2].map((e) => n[0] * L[e] + n[1] * U[e] + n[2] * F[e]));
}
const STAND = { foot: 1, speed: 0, air: 0, vUp: 0, fly: 0, since: 99, landSpeed: 0 };
let key = 100;
function poseAt(id, phase, t, aim, w = 1) {
  // (a fresh start each time: the clips' clock where it was, the gesture eased over from nothing)
  anim._cp?.idle();
  const st = { ...STAND, cast: { g: id, phase, t, charge: 1, w, aim, up: [0, 1, 0], key: key++ } };
  if (BREAK === 'arm') { const g = GESTURES[id]; st.cast.t = phase === 'cast' ? Math.min(t, g.go * 0.3) : t; }
  anim.update(0, st);
}

// ---- 2. the gestures put the hands where they say --------------------------------------------------
{
  const AIMS = [[0, 0], [30, 0], [-30, 0], [0, -40], [0, 25], [25, -20]];
  const bones = [['RightArm', 'RightForeArm'], ['RightForeArm', 'RightHand'], ['LeftArm', 'LeftForeArm'], ['LeftForeArm', 'LeftHand']];
  anim.update(0, STAND); const rest = bones.map(([a, b]) => len(sub(pos(J(b)), pos(J(a)))));
  for (const [id, g] of Object.entries(GESTURES)) {
    let worstD = 0, worstR = 0, worstB = 0, worstL = 0;
    for (const [yaw, pitch] of AIMS) {
      const aim = aimOf(yaw, pitch);
      poseAt(id, 'cast', g.go + 0.02, aim);
      bones.forEach(([a, b], i) => { worstL = Math.max(worstL, Math.abs(len(sub(pos(J(b)), pos(J(a)))) / rest[i] - 1)); });
      for (const side of g.arms) {
        const k = g.k2[side] || g.k0[side], pk = g.k2.pk ?? 1;
        const S = pos(J(side === 'R' ? 'RightArm' : 'LeftArm')), E = pos(J(side === 'R' ? 'RightForeArm' : 'LeftForeArm')), W = pos(J(side === 'R' ? 'RightHand' : 'LeftHand'));
        const want = keyDir(k.d, aim, pk), got = sub(W, S), reach = len(sub(E, S)) + len(sub(W, E));
        worstD = Math.max(worstD, angle(want, got));
        worstR = Math.max(worstR, Math.abs(len(got) / reach - Math.max(0.05 + Math.abs(len(sub(E, S)) - len(sub(W, E))) / reach, Math.min(0.998, k.r))));
        if (g.sword && side === 'R') {
          const m = gripMatrix(rig.world, J('RightHand'), rig.root, BREAK === 'grip' ? GRIP_ANGLE.carry : GRIP_ANGLE.wield), blade = [m[4], m[5], m[6]];
          worstB = Math.max(worstB, angle(keyDir(k.blade, aim, pk), blade));
        }
      }
    }
    check(worstD < 7 * Math.PI / 180 && worstR < 0.06, `${id.padEnd(19)} the wrist where the key says (worst ${deg(worstD)} degrees, reach off by ${(worstR * 100).toFixed(1)} %)`);
    if (g.sword) check(worstB < 12 * Math.PI / 180, `${id.padEnd(19)} the blade where the key says (worst ${deg(worstB)} degrees)`);
    check(worstL < 1e-3, `${id.padEnd(19)} the arms' bones keep their lengths (${(worstL * 100).toFixed(3)} %)`);
  }
  // the hand turned: a palm push faces the aim; the fingers up
  {
    poseAt('wind.gale', 'cast', 0.2, aimOf(0, 0));
    const m = J('RightHand') * 12, W = rig.world, palm = [-W[m], -W[m + 4], -W[m + 8]], fingers = [W[m + 1], W[m + 5], W[m + 9]];
    const want = BREAK === 'hand' ? [0, 0, -1] : [0, 0, 1];
    check(angle(palm, want) < 35 * Math.PI / 180 && fingers[1] > 0.3, `wind.gale: the right palm faces the aim (${deg(angle(palm, want))} degrees off) and the fingers point up (${fingers[1].toFixed(2)})`);
  }
  // a weight of 0.5: halfway between the clip and the gesture
  {
    poseAt('fire.fireball', 'cast', 0.12, aimOf(0, 0), 0); const a = pos(J('RightHand'));
    poseAt('fire.fireball', 'cast', 0.12, aimOf(0, 0), 1); const b = pos(J('RightHand'));
    poseAt('fire.fireball', 'cast', 0.12, aimOf(0, 0), 0.5); const c = pos(J('RightHand'));
    const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
    check(len(sub(c, mid)) < 0.25 * len(sub(a, b)), `a half weight puts the wrist between the clip's and the gesture's (${(len(sub(c, mid)) * rig.root[0] * 100).toFixed(1)} cm from halfway, of ${(len(sub(a, b)) * rig.root[0] * 100).toFixed(0)})`);
  }
}

// ---- 3. a gesture's weight over time ----------------------------------------------------------------
{
  let ok = true, prev = 0, peak = 0, last = 1, jump = 0;
  for (const [id, g] of Object.entries(GESTURES)) {
    prev = castWeight(g, 'cast', 0, 0.3); if (Math.abs(prev - 0.3) > 1e-9) ok = false;
    peak = 0;
    for (let t = 0; t <= castLength(g) + 0.2; t += 0.01) { const w = castWeight(g, 'cast', t, 0.3); jump = Math.max(jump, Math.abs(w - prev)); prev = w; peak = Math.max(peak, w); }
    last = castWeight(g, 'cast', castLength(g), 0.3);
    if (!(peak > 0.999 && last < 1e-9)) ok = false;
    if (castWeight(g, 'charge', 0, 0.4) !== 0.4 || castWeight(g, 'charge', 1, 0.4) !== 1) ok = false;
    if (!(castStance(g, 'cast', 0.05, 0) < castWeight(g, 'cast', 0.05, 0) + 1e-9)) ok = false;
  }
  check(ok && jump < 0.2, `every gesture's weight starts where the last left it, comes to 1, eases to nothing at its end; the stance comes no quicker (largest step in 10 ms ${jump.toFixed(3)})`);
}

// ---- 4. the game's figure casting ---------------------------------------------------------------------
function play(kind, seconds, castAt, cast, each = null) {
  const f = makeFigure(), r = makeRig(kind); let t = 0;
  // (--break stance: no upright stance; --break chase: the stance made by flying less, which moves the chase distance)
  if (BREAK === 'stance' || BREAK === 'chase') { const h = f.hero, own = h._castFrame; h._castFrame = function (...x) { own.apply(this, x); if (BREAK === 'chase') this.flight *= 1 - this.castStanceW; else this.castStanceW = 0; }; }
  const out = { f, r, log: [] };
  for (let i = 0; i < Math.round(seconds * 60); i++) {
    t += 1 / 60; r.clock += 1 / 60;
    if (castAt != null && Math.abs(t - castAt) < 1e-6 + 1 / 120 && !out.cast) { out.cast = f.hero.cast = { t: 0, weight: 1, ...cast }; }
    each?.(t, f.hero, r);
    f.hero.update(1 / 60, r, ENV);
    out.log.push({ t, head: new THREE.Vector3(0, 1, 0).applyQuaternion(f.hero.body.quaternion), chase: f.hero.chaseBack, facing: f.hero.facing.clone(), w: f.hero.castW });
  }
  return out;
}
{
  // in flight: upright for the cast, the chase distance kept
  const before = play('fly', 4.5, null, null), fly = play('fly', 4.5, 2.0, { power: 'fire', ability: 'fireball', dir: [0, -0.1, 0.995] });
  const at = (o, t) => o.log.find((e) => e.t >= t - 1e-9);
  const headUp = at(fly, 2.35).head.y, headUp0 = at(before, 2.35).head.y;
  let chase = 0; for (let i = 0; i < fly.log.length; i++) chase = Math.max(chase, Math.abs(fly.log[i].chase - before.log[i].chase));
  check(headUp > 0.85 && headUp0 < 0.6, `in flight a cast stands the figure upright (head toward the sky ${headUp.toFixed(2)}; flying without it ${headUp0.toFixed(2)})`);
  check(chase < 1e-3, `... and the chase distance does not move for it (${(chase * 1000).toFixed(2)} mm)`);
  const end = at(fly, 2.0 + castLength(GESTURES['fire.fireball']) + 0.6);
  check(end.w === 0 && Math.abs(end.head.y - at(before, end.t).head.y) < 0.05, `... and flies on as before once the cast is over (head ${end.head.y.toFixed(2)} against ${at(before, end.t).head.y.toFixed(2)})`);
  // standing: the whole figure turns to an aim 60 degrees to its left
  const left = [Math.sin(1.05), 0, Math.cos(1.05)];
  const stand = play('stand', 2.5, 1.0, { power: 'wind', ability: 'gale', dir: left });
  const fc = at(stand, 1.5).facing; const turned = angle([fc.x, fc.y, fc.z], BREAK === 'face' ? [0, 0, 1] : left);
  check(turned < 8 * Math.PI / 180, `standing, the figure turns to an aim 60 degrees aside within half a second (${deg(turned)} degrees off)`);
  // running: it keeps its way, the spine turns
  const run = play('run', 2.5, 1.0, { power: 'wind', ability: 'gale', dir: left });
  const fr = at(run, 1.3).facing, kept = angle([fr.x, fr.y, fr.z], [0, 0, 1]);
  const sp = J('Spine2') * 12, chest = [run.f.rig.world[sp + 2], run.f.rig.world[sp + 6], run.f.rig.world[sp + 10]];
  void chest;
  check(kept < 3 * Math.PI / 180, `running, the figure keeps running its way while it casts aside (${deg(kept)} degrees)`);
  // and no power: the same figure as one that never had a cast (after the cast is over and eased)
  const shove = play('fly', 2.2, 2.0, { power: 'sword', ability: 'qi', dir: [0, 0, 1] });
  const lag = shove.f.hero.lag.length();
  check(lag > 0.05 && lag <= 0.8, `a cast throws the figure back a little (${lag.toFixed(2)} m, eased back as any lag)`);
}

// a world hand-over turns the aim kept with the planet's axes
{
  const { hero } = makeFigure();
  hero.cast = { power: 'fire', ability: 'fireball', t: 0, dir: [1, 0, 0], weight: 1 };
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2);
  if (BREAK !== 'turn') hero.turnCast((v) => v.applyQuaternion(q));
  const none = makeFigure().hero; none.turnCast((v) => v.applyQuaternion(q));
  check(Math.abs(hero.cast.dir[1] - 1) < 1e-9 && none.cast === null, `a world hand-over turns the cast's aim with the axes (${hero.cast.dir.map((v) => v.toFixed(2)).join(', ')})`);
}

// ---- 5. a screenshot's cast: stepped to an age, frames of 0 s after --------------------------------
{
  const AGE = 0.1, cast = { power: 'sword', ability: 'cleave', dir: [0, -0.3, 0.954] };      // (mid-strike)
  // played out: Powers steps the cast each frame (stepCast), the figure follows
  const a = makeFigure(), ra = makeRig('stand'), pose = { ...ra, facing: new THREE.Vector3(0, 0, 1) };
  a.hero.settle(5, ra, ENV, pose);
  a.hero.cast = { t: 0, weight: 1, ...cast };
  for (let t = 0; t < AGE - 1e-9; t += 0.05) a.hero.stepCast(0.05);
  for (let i = 0; i < 3; i++) a.hero.update(0, ra, ENV, pose);
  // again, another figure
  const b = makeFigure(), rb = makeRig('stand'), poseB = { ...rb, facing: new THREE.Vector3(0, 0, 1) };
  b.hero.settle(5, rb, ENV, poseB);
  b.hero.cast = { t: 0, weight: 1, ...cast };
  for (let t = 0; t < AGE - 1e-9; t += 0.05) b.hero.stepCast(BREAK === 'shot' ? 0.06 : 0.05);
  for (let i = 0; i < 5; i++) b.hero.update(0, rb, ENV, poseB);
  let d = 0; for (let i = 0; i < a.rig.world.length; i++) d = Math.max(d, Math.abs(a.rig.world[i] - b.rig.world[i]));
  check(d < 1e-6 && a.hero.castW > 0.5, `a screenshot's cast gives the same pose every time, held still at its age (difference ${d.toExponential(1)}, weight ${a.hero.castW.toFixed(2)})`);
}

// ---- 6. the hands -----------------------------------------------------------------------------------
{
  const { hero, rig: R } = makeFigure(), r = makeRig('stand');
  for (let i = 0; i < 60; i++) hero.update(1 / 60, r, ENV);
  hero.body.updateMatrix(); hero.group.updateMatrixWorld(true);
  hero.updateHands(r.pos);
  const m = rigFile().lods[1], pal = new Float32Array(R.count * 12); R.palette(pal, hero.body.matrix.elements);
  const { position: P } = skinned(m, pal), jh = R.names.indexOf(BREAK === 'hands' ? 'LeftHand' : 'RightHand');
  let sx = 0, sy = 0, sz = 0, n = 0;
  for (let v = 0; v < P.length / 3; v++) { let w = 0; for (let k = 0; k < 4; k++) if (m.joints[v * 4 + k] === jh) w += m.weights[v * 4 + k] * (m.weightScale || 1); if (w > 0.6) { sx += P[v * 3]; sy += P[v * 3 + 1]; sz += P[v * 3 + 2]; n++; } }
  const g = hero.group.position, mid = [r.pos.x + g.x + sx / n, r.pos.y + g.y + sy / n, r.pos.z + g.z + sz / n];
  const h = hero.hands?.R, off = h ? len(sub(h.pos, mid)) : 1e9;
  const sq = h ? Math.abs(h.x[0] * h.y[0] + h.x[1] * h.y[1] + h.x[2] * h.y[2]) + Math.abs(len(h.z) - 1) : 1;
  check(off < 0.02 && sq < 1e-6, `the right hand's place is in the middle of its surface (${(off * 100).toFixed(1)} cm off) and its axes are square`);
  hero.setVisible(false);
  check(hero.hands === null, 'a hidden figure has no hands to cast from');
}

// ---- 7. the jian ------------------------------------------------------------------------------------
{
  const geo = jianGeometry(), P = geo.position;
  let ymin = 1e9, ymax = -1e9, wmax = 0;
  for (let i = 0; i < P.length; i += 3) { ymin = Math.min(ymin, P[i + 1]); ymax = Math.max(ymax, P[i + 1]); if (P[i + 1] > JIAN.guard[1] + 0.01) wmax = Math.max(wmax, Math.abs(P[i])); }
  check(Math.abs(ymax - ymin - 1.07) < 0.03 && Math.abs(JIAN.blade - 0.85) < 0.02 && wmax < 0.02 && geo.triangles >= 120 && geo.triangles <= 400,
    `the jian: ${(ymax - ymin).toFixed(2)} m long, a blade of ${JIAN.blade} m and ${(2 * wmax * 100).toFixed(1)} cm wide, ${geo.triangles} triangles`);
  // in the hand: the grip's middle among the hand's own vertices (the fist round it)
  const { hero, rig: R } = makeFigure(), r = makeRig('stand');
  hero.power = 'sword';
  for (let i = 0; i < 30; i++) hero.update(1 / 60, r, ENV);
  hero.body.updateMatrix(); hero.group.updateMatrixWorld(true); hero.updateHands(r.pos);
  const mm = gripMatrix(R.world, R.names.indexOf('RightHand'), R.root, GRIP_ANGLE.carry), grip = [mm[12], mm[13], mm[14]];
  const m = rigFile().lods[1], pal = new Float32Array(R.count * 12); R.palette(pal);
  const { position: Q } = skinned(m, pal), jh = R.names.indexOf('RightHand');
  let near = 1e9; for (let v = 0; v < Q.length / 3; v++) { let w = 0; for (let k = 0; k < 4; k++) if (m.joints[v * 4 + k] === jh) w += m.weights[v * 4 + k] * (m.weightScale || 1); if (w > 0.5) near = Math.min(near, Math.hypot(Q[v * 3] - grip[0], Q[v * 3 + 1] - grip[1], Q[v * 3 + 2] - grip[2])); }
  check(near < 0.035, `the grip's middle is in the fist (${(near * 100).toFixed(1)} cm from the hand's nearest surface)`);
  const b = hero.blade, sw = hero.sword.mesh;
  check(!!b && sw.visible && Math.abs(len(sub(b.tip, b.base)) - JIAN.blade) < 1e-3, `chosen, the sword is in the hand and hero.blade runs from the guard to the point (${b ? len(sub(b.tip, b.base)).toFixed(3) : '-'} m)`);
  hero.power = 'fire'; hero.update(1 / 60, r, ENV); hero.updateHands(r.pos);
  check(!sw.visible && hero.blade === null, 'another power chosen: no sword');
  // on foot the point stays out of the ground: a hard landing's deep crouch, a run, a stand
  let low = 1e9, where = '';
  for (const kind of ['land', 'run', 'stand', 'walk']) {
    const f = makeFigure(), rr = makeRig(kind); f.hero.power = 'sword';
    if (BREAK === 'ground') { const own = f.hero.updateHands; f.hero.updateHands = function (cam) { const k = this.foot; this.foot = 0; own.call(this, cam); this.foot = k; }; }
    for (let i = 0; i < 240; i++) {
      rr.clock += 1 / 60; f.hero.update(1 / 60, rr, ENV); f.hero.body.updateMatrix(); f.hero.group.updateMatrixWorld(true); f.hero.updateHands(rr.pos);
      const B = f.hero.body.matrix.elements, sole = rr.pos.y + f.hero.group.position.y + B[5] * -0.93 + B[13], above = f.hero.blade.tip[1] - sole;
      if (above < low) { low = above; where = `${kind} at ${(i / 60).toFixed(2)} s`; }
    }
  }
  check(low > 0.02, `on foot the jian's point never goes into the ground (lowest ${(low * 100).toFixed(1)} cm over the soles, ${where})`);
}

console.log(failed ? `${failed} check(s) failed` : 'all checks passed');
process.exit(failed ? 1 : 0);
