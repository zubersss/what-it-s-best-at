// The rigged character drawn without a browser, in a second: frames of a clip side by side,
// coloured from its texture (a colour a vertex), posed by the game's own skeleton code
// (src/hero/heroRig.js). For looking at what each clip is before the game plays it.
//
//   node scripts/hero-rig-preview.mjs --clip Run [--frames 6] [--yaw 90] [--h 420] [--lod 0|1]
//                                     [--box -1,-1,1,1] [--out file.png] [--times 0,0.5,1.2]
//   node scripts/hero-rig-preview.mjs --state "foot=1,speed=5.5" ...   the game's own choice of clips (hero/heroAnim.js)
//   node scripts/hero-rig-preview.mjs --pose stand|walk|run|super|jump|land|fly|fast|climb ...   the game's own figure (hero/hero.js) for a while: clips, facing and the lie of the body together
//
// The powers' cast poses (docs/briefs/powers.md, part B):
//   --state "foot=1,speed=0,cast=fire.fireball,aimyaw=20,aimpitch=-10" --times 0,0.1,0.3,0.8
//       the gesture of an ability laid over the clips (heroAnim.js), at those times since the cast
//       (castt=-1: the wind-up while it is charged, charge=0.6; castw=0.5: at half weight; else the
//       gesture's own weight at that time); aimyaw (left +) and aimpitch (up +): degrees from ahead
//   --pose run --cast sword.qi [--aim 30,-10] --times 0,0.15,0.5   the game's figure casting 2 s
//       into the motion (facing the aim, upright in flight, the spine turned while it runs)
//   --sword   the jian in the right hand (with a sword's gesture, turned to cut); --power sword
//       with --pose: the sword chosen
import fs from 'node:fs';
import { png } from './lib/png.mjs';
import { parseHero } from '../src/hero/heroFile.js';
import { HeroRig, skinned } from '../src/hero/heroRig.js';

const a = process.argv.slice(2), opt = (n, d) => { const i = a.indexOf('--' + n); return i >= 0 ? a[i + 1] : d; };
const b = fs.readFileSync(opt('file', 'public/data/hero_rig.bin')), file = parseHero(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)), m = file.lods[+opt('lod', 1)], rig = new HeroRig(file);
const LOOSE = a.includes('--loose');   // --loose: painted by how loose each vertex hangs (white: free)
const clip = opt('clip', 'Idle'), H = +opt('h', 420), box = opt('box', '-1.1,-1.0,1.1,1.05').split(',').map(Number), yaw = +opt('yaw', 90) * Math.PI / 180;
const castOpt = opt('cast', null), stateText = opt('state', null), game = opt('pose', null);
const state = stateText ? Object.fromEntries(stateText.split(',').map((kv) => kv.split('=')).map(([k, v]) => [k, v !== '' && Number.isFinite(+v) ? +v : v])) : null;
const casting = !!(castOpt || state?.cast);
const frames = +opt('frames', 6), times = opt('times', null)?.split(',').map(Number) || (casting ? [0, 0.1, 0.2, 0.4, 0.8, 1.2] : Array.from({ length: frames }, (_, i) => i * rig.clips[clip].duration / frames));
const sc = H / (box[3] - box[1]), W = Math.round((box[2] - box[0]) * sc), TW = W * times.length, img = Buffer.alloc(TW * H * 3);
for (let y = 0; y < H; y++) for (let x = 0; x < TW; x++) { const q = (y * TW + x) * 3, t = y / H; img[q] = 118 - 40 * t; img[q + 1] = 150 - 40 * t; img[q + 2] = 190 - 40 * t; }
let anim = null, cp = null;
if (state || game) { const { HeroAnim } = await import('../src/hero/heroAnim.js'); anim = new HeroAnim(rig); }
if (casting || a.includes('--sword')) cp = await import('../src/hero/heroAnim.js');
const sw = a.includes('--sword') || castOpt?.startsWith('sword') || opt('power', null) === 'sword' ? await import('../src/hero/sword.js') : null;
const aimOf = (yd, pd) => { const y = yd * Math.PI / 180, p = pd * Math.PI / 180; return [Math.sin(y) * Math.cos(p), Math.sin(p), Math.cos(y) * Math.cos(p)]; };
// --pose: the game's own figure (hero/hero.js) flown or walked for a while, as the game does it
let hero = null, grig = null, genv = null, THREE = null;
if (game) {
  THREE = await import('three'); const { Hero } = await import('../src/hero/hero.js');
  hero = new Hero(); hero.group.visible = true;
  hero.useRig({ mesh: new THREE.Object3D(), rig, anim, pose: (dt, st) => anim.update(dt, st), update() {} });
  grig = { localUp: [0, 1, 0], forward: new THREE.Vector3(0, 0, 1), right: new THREE.Vector3(-1, 0, 0), up: new THREE.Vector3(0, 1, 0), pos: new THREE.Vector3(0, 0, 0), pitch: 0, agl: 50, heroRel: new THREE.Vector3(0, 0, 4), velocity: new THREE.Vector3(0, 0, 0), throttle: 0, boost: false, onFoot: false, airborne: false, yawRate: 0, vUp: 0, clock: 0, facing: new THREE.Vector3(0, 0, 1) };
  if (game === 'fly') { grig.velocity.set(0, 0, 25); grig.throttle = 1; }
  if (game === 'fast') { grig.velocity.set(0, 0, 80); grig.throttle = 1; grig.boost = true; }
  if (game === 'climb') { grig.velocity.set(0, 25, 0); grig.throttle = 1; }
  if (game === 'stand') { grig.onFoot = true; grig.agl = 0; }
  if (game === 'walk') { grig.onFoot = true; grig.velocity.set(0, 0, 1.6); grig.agl = 0; }
  if (game === 'run') { grig.onFoot = true; grig.velocity.set(0, 0, 5.5); grig.agl = 0; }
  if (game === 'super') { grig.onFoot = true; grig.velocity.set(0, 0, 45); grig.throttle = 1; grig.agl = 0; }
  if (game === 'jump') { grig.onFoot = true; grig.airborne = true; grig.vUp = 2.5; grig.agl = 1.6; }
  if (game === 'land') { grig.onFoot = true; grig.agl = 0; grig.landedAt = 2.0; grig.landSpeed = 12; }
  genv = { gravity: 9.8, air: 1, groundClearance: null };
  if (opt('power', null)) hero.power = opt('power', null);
}
let played = 0, castObj = null;
const pal = new Float32Array(rig.count * 12), c = Math.cos(yaw), s = Math.sin(yaw), Ld = [-0.42, 0.62, 0.66], enc = (v) => Math.min(255, 255 * Math.pow(Math.max(0, v), 1 / 2.2));
const jian = sw ? sw.jianGeometry() : null;
times.forEach((time, ti) => {
  let swordM = null;
  if (hero) {
    // (with --cast: 2 s of the motion, then the cast, and the frames at these times after it)
    const until = casting ? 2 + time : 2 + time;
    while (played < until - 1e-9) {
      if (casting && !castObj && played >= 2 - 1e-9) { const [p, ab] = castOpt.split('.'); const [ay, ap] = (opt('aim', '0,0')).split(',').map(Number); castObj = hero.cast = { power: p, ability: ab, t: 0, dir: aimOf(ay, ap), weight: 1 }; }
      grig.clock += 1 / 60; played += 1 / 60; hero.update(1 / 60, grig, genv);
    }
    if (casting && !castObj) { const [p, ab] = castOpt.split('.'); const [ay, ap] = (opt('aim', '0,0')).split(',').map(Number); castObj = hero.cast = { power: p, ability: ab, t: 0, dir: aimOf(ay, ap), weight: 1 }; hero.update(0, grig, genv); }
    hero.body.updateMatrix(); hero.group.updateMatrixWorld(true); rig.palette(pal, hero.body.matrix.elements);
    if (sw) { hero.updateHands(grig.pos); if (hero.sword.mesh.visible) swordM = hero.sword.mesh.matrix.elements; }
  } else {
    if (anim) {
      const st = { ...state };
      let alpha = cp?.GRIP_ANGLE.carry;
      if (state.cast) {
        const g = cp.GESTURES[state.cast]; if (!g) throw new Error(`no gesture ${state.cast}: ${Object.keys(cp.GESTURES).join(', ')}`);
        const phase = time < 0 || state.castt < 0 ? 'charge' : 'cast', t = phase === 'charge' ? 1 : time;
        const w = state.castw ?? cp.castWeight(g, phase, t, 0);
        st.cast = { g: state.cast, phase, t, charge: state.charge ?? 1, w, aim: aimOf(state.aimyaw || 0, state.aimpitch || 0), up: [0, 1, 0], key: 1 };
        if (g.sword) alpha = cp.GRIP_ANGLE.carry + (cp.GRIP_ANGLE.wield - cp.GRIP_ANGLE.carry) * w;
      }
      const n = casting ? 120 : Math.round((2 + time) * 60);
      for (let i = 0; i < n; i++) anim.update(1 / 60, st);
      if (sw) swordM = sw.gripMatrix(rig.world, rig.names.indexOf('RightHand'), rig.root, alpha);
    } else { rig.sample(clip, time, rig.pose, true); rig.solve(); if (sw) swordM = sw.gripMatrix(rig.world, rig.names.indexOf('RightHand'), rig.root, cp.GRIP_ANGLE.carry); }
    rig.palette(pal);
  }
  const flowOpt = opt('flow', null), flow = hero && hero.flow ? [hero.flow[0], hero.flow[1], hero.flow[2], hero.flow[3]] : flowOpt ? [...flowOpt.split(',').map(Number), time] : null;
  const { position: P, normal: N } = skinned(m, pal, flow), zb = new Float32Array(W * H).fill(-1e9);
  // (a triangle list into the picture: positions, normals and colours (linear) a vertex)
  const draw = (P, N, colourAt, I, nv, loose) => {
    const X = new Float32Array(nv), Y = new Float32Array(nv), Z = new Float32Array(nv), Sh = new Float32Array(nv);
    for (let v = 0; v < nv; v++) { const px = P[v * 3], py = P[v * 3 + 1], pz = P[v * 3 + 2], nx = N[v * 3] * c + N[v * 3 + 2] * s, ny = N[v * 3 + 1], nz = -N[v * 3] * s + N[v * 3 + 2] * c; X[v] = ((px * c + pz * s) - box[0]) * sc; Y[v] = (box[3] - py) * sc; Z[v] = -px * s + pz * c; Sh[v] = 0.75 * Math.max(0, nx * Ld[0] + ny * Ld[1] + nz * Ld[2]) + 0.42 + 0.16 * ny; }
    const nt = I ? I.length : nv;
    for (let t = 0; t < nt; t += 3) {
      const i0 = I ? I[t] : t, i1 = I ? I[t + 1] : t + 1, i2 = I ? I[t + 2] : t + 2, x0 = X[i0], y0 = Y[i0], x1 = X[i1], y1 = Y[i1], x2 = X[i2], y2 = Y[i2], den = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2); if (Math.abs(den) < 1e-12) continue;
      const xa = Math.max(0, Math.floor(Math.min(x0, x1, x2))), xb = Math.min(W - 1, Math.ceil(Math.max(x0, x1, x2))), ya = Math.max(0, Math.floor(Math.min(y0, y1, y2))), yb = Math.min(H - 1, Math.ceil(Math.max(y0, y1, y2)));
      for (let py = ya; py <= yb; py++) for (let px = xa; px <= xb; px++) {
        const qx = px + 0.5, qy = py + 0.5, u = ((y1 - y2) * (qx - x2) + (x2 - x1) * (qy - y2)) / den, v = ((y2 - y0) * (qx - x2) + (x0 - x2) * (qy - y2)) / den, w = 1 - u - v; if (u < -1e-4 || v < -1e-4 || w < -1e-4) continue;
        const z = u * Z[i0] + v * Z[i1] + w * Z[i2], o = py * W + px; if (z <= zb[o]) continue; zb[o] = z;
        const sh = u * Sh[i0] + v * Sh[i1] + w * Sh[i2], q = (py * TW + ti * W + px) * 3;
        for (let k = 0; k < 3; k++) img[q + k] = loose ? 255 * (u * m.loose[i0] + v * m.loose[i1] + w * m.loose[i2]) / 255 : enc((u * colourAt(i0, k) + v * colourAt(i1, k) + w * colourAt(i2, k)) * sh);
      }
    }
  };
  draw(P, N, (i, k) => Math.pow(m.colour[i * 4 + k] / 255, 2.2), m.index, P.length / 3, LOOSE);
  if (swordM && jian) {
    // the jian: its own frame -> the figure's (or the group's) by the grip
    const nv = jian.position.length / 3, SP = new Float32Array(nv * 3), SN = new Float32Array(nv * 3), e = swordM;
    for (let v = 0; v < nv; v++) for (let k = 0; k < 3; k++) {
      const x = jian.position[v * 3], y = jian.position[v * 3 + 1], z = jian.position[v * 3 + 2], nx = jian.normal[v * 3], ny = jian.normal[v * 3 + 1], nz = jian.normal[v * 3 + 2];
      SP[v * 3 + k] = e[k] * x + e[4 + k] * y + e[8 + k] * z + e[12 + k]; SN[v * 3 + k] = e[k] * nx + e[4 + k] * ny + e[8 + k] * nz;
    }
    draw(SP, SN, (i, k) => jian.colour[i * 3 + k] * (1 + 1.2 * jian.mat[i * 2]), null, nv, false);
  }
});
const out = opt('out', `hero_rig_${clip}.png`); fs.writeFileSync(out, png(TW, H, img)); console.log(`${out}: ${TW} x ${H}, ${game ? 'pose ' + game : state ? 'state ' + stateText : clip}${castOpt ? ', cast ' + castOpt : ''} at ${times.map((t) => t.toFixed(2)).join(', ')} s`);
