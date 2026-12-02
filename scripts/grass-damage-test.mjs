// What the powers have done, as the grass, the flowers, the pollen, the leaves and the rocks read
// it (docs/briefs/powers.md, part F), without a browser (some seconds):
//   node scripts/grass-damage-test.mjs [--break early|stubble|length|ragged|glow|press|still|restale|worker|nolog|rockgone|fargone|blow|gust]
// 1. The shaders' own text, as the game builds its materials: in every ring of blades, in the
//    flowers and in the pollen the damage map is read at the foot after the picture's own test and
//    before the four reads of the ground's table (a blade where nothing stands any more costs next
//    to nothing); the light table's sky part has the powers' lights; the lying leaves, the falling
//    petals, the near rocks (colour and shadow) and the far rocks (blocks, shadow discs, casters)
//    read it; no word GLSL ES 3 reserves.
// 2. The powers' functions of the grass's shaders (GRASS_POWERS_GLSL), cut out of the blade shader's
//    own text and run in Node with the damage map's own reader (scripts/lib/glslRun.mjs) over a
//    made-up damage map: nothing done changes nothing (to the last bit); gone takes blades away
//    by their own numbers (a ragged edge, as many as the map says); burnt is stubble, never
//    nothing; cut caps the height; pressed flat and bowed by a gust a stem keeps its length, goes
//    the way it is pushed and never into the ground; char is dark; an ember's light is its own,
//    times the exposure, held under a half float's top.
// 3. The real Grass over a made-up land: a crater made by a power (terrain.deformSerial,
//    deformedSince, deformBusy as the ground's builder will hand them) has the tables' entries
//    there worked out again from the new ground, after the ground's patches are rebuilt, and only
//    there.
// 4. The real near and far rocks: none scattered, filled, cast or stood on where the map says
//    gone; rocksIn finds the rocks in a shape and take() takes them for good.
// 5. The real leaves: a burst is laid in a slot of its own on the powers' clock; a power's wind
//    that presses the grass flat blows the lying leaves there away for good, once the map has
//    drawn it, and throws them up; the buffer goes to the GPU once for it. The pollen is carried
//    by a power's gust frame by frame (no jump when it begins).
// --break <what> puts one fault in, to see its check fail.
import * as THREE from 'three';
import { runGlsl, GLSL_RESERVED } from './lib/glslRun.mjs';
import { sampler2D } from './lib/glslSamplers.mjs';
import { DAMAGE_GLSL, DAMAGE_UNIFORMS } from '../src/powers/damageMap.js';
import { GUST_GLSL, GUST_UNIFORMS, setGusts, GUSTS } from '../src/powers/gusts.js';
import { Grass, RINGS } from '../src/life/grass.js';
import { Pollen } from '../src/life/pollen.js';
import { TreeLeaves, Petals, Kicked, SLOTS, BURSTS } from '../src/life/leaves.js';
import { Rocks, RockHurt } from '../src/rocks/rocks.js';
import { FarRocks } from '../src/rocks/farRocks.js';
import { NearShadow } from '../src/shadows/nearShadow.js';

const brk = process.argv.includes('--break') ? process.argv[process.argv.indexOf('--break') + 1] : '';
const fails = [];
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails.push(what); };

// ---- a made-up land (as scripts/grass-blocks-test.mjs): hills on a world of Haven's size, grass everywhere
const R = 250000, lat0 = 0.35, lon0 = 1.1;
const en = (d) => { const la = Math.asin(d[2] / Math.hypot(d[0], d[1], d[2])), lo = Math.atan2(d[1], d[0]); return [(lo - lon0) * R * Math.cos(lat0), (la - lat0) * R]; };
const land = (e, n) => 20 * Math.sin(e / 70) * Math.cos(n / 55) + 0.4 * Math.sin(e / 3.1 + n / 2.3);
const pointAt = (e, n, h) => { const la = lat0 + n / R, lo = lon0 + e / (R * Math.cos(la)); return [Math.cos(la) * Math.cos(lo) * (R + h), Math.cos(la) * Math.sin(lo) * (R + h), Math.sin(la) * (R + h)]; };
// the ground's shape changed by the powers: craters (as the ground's builder will hand them, part C)
const craters = [];
let heightCalls = 0;
const hs = {
  radius: R, waterDepth: 0, baseSlope: 0.05,
  height(x, y, z) {
    heightCalls++;
    const [e, n] = en([x, y, z]); let h = land(e, n);
    for (const c of craters) { const d = Math.hypot(e - c.e, n - c.n); if (d < c.r) h -= c.depth * (1 - (d / c.r) ** 2); }
    return h;
  },
  coverAt() { return 10; },
};
const shared = { uGrassWave: { value: new THREE.Vector4() }, uGrassTone: { value: new THREE.Vector4() }, uWind: { value: new THREE.Vector4(0.6, 0.8, 0, 4) } };
const terrain = {
  shared, hs, coverSerial: 1, ringSerial: 1, tiles: { busy: false }, workers: { idle: 0, run: () => null }, epoch: 1, radius: R,
  deformSerial: 0, deformBusy: false, deformLost: 0, asks: 0,
  // (a deformation made after `serial` that reaches within r of c)
  deformedSince(serial, c, r) { this.asks++; for (let k = serial; k < craters.length; k++) { const p = craters[k].at; if (Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]) < craters[k].r + r) return true; } return false; },
  // (the log as Terrain keeps it: what the grass tests on its plane first)
  get deformLog() { return brk === 'nolog' ? undefined : craters.map((c, k) => ({ serial: k + 1, it: { rec: { at: c.at }, rmax: c.r }, reach: 2 })); },
};

import { grassJob } from '../src/life/grassSample.js';

// =================================================================================================
// 1. the shaders' text
const grass = new Grass(terrain, shared.uWind);
grass.setWorld({ life: { grass: { below: 80, mid: 220 } }, surface: {} });
grass.eager = true;
const pollen = new Pollen(grass, shared);
const before = (text, a, b) => { const i = text.indexOf(a), j = text.indexOf(b, i < 0 ? 0 : i); return i >= 0 && j > i; };
const mainOf = (vs) => vs.slice(vs.lastIndexOf('void main()'));
for (const fl of [...grass.rings, ...grass.flowers]) {
  let vs = mainOf(fl.mesh.material.vertexShader);
  const name = fl.f.id || `flowers ${fl.f.spacing} m`, blades = fl.mesh.material.defines.BLADES != null;
  if (brk === 'early') vs = vs.replace(/(\n\s*vec4 dmg = powersAt[^\n]*\n\s*if \(powersGone[^\n]*\n)([\s\S]*?vec2 grad; vec4 g = tableAt\(tTable, uTab, at, grad\);)/, '\n$2$1');
  const outsideLine = blades ? 'if (outside(cc, REACH)) OUT_OF_PICTURE' : `${'1.0)'}, `;
  check(before(vs, outsideLine, 'vec4 dmg = powersAt(') && before(vs, 'vec4 dmg = powersAt(', 'if (powersGone(') && before(vs, 'if (powersGone(', 'tableAt(tTable, uTab, at, grad)'),
    `${name}: the damage map read at the foot after the picture's test and before the ground's table, the gone thrown out there`);
  if (blades) {
    check(/tall = powersTall\(dmg, tall, hb\.x\)/.test(vs) && before(vs, 'tall = powersTall(', 'wide = max(wide'), `${name}: burnt and cut before the blade's width and its "under a pixel" test`);
    check(/vec3 bend = powerBend\(foot, w\.z\);/.test(vs) && /bentStem\(bend, \(lean \+ blow\) \* y \* y, up - base\)/.test(vs), `${name}: pressed and bowed by the powers about its foot`);
    check(/emberGlow\(dmg\.z/.test(vs) && /burntColour\(alb, dmg/.test(vs), `${name}: char and the embers' glow`);
  } else {
    check(/if \(dmg\.w >= 0\.0 && dmg\.w < stem\) \{ if \(aPart > float\(LEAVES\) \+ 0\.5\) OUT_OF_PICTURE/.test(vs), `${name}: cut below its head, the head goes`);
    check(/bentStem\(bend, top2 - rel2, stem\)/.test(vs) && /col = burntColour\(col, dmg/.test(vs), `${name}: bent by the powers, singed`);
  }
  const words = [...vs.replace(/\/\/.*$/gm, '').matchAll(/\b[A-Za-z_]\w*\b/g)].map((m) => m[0]).filter((w) => GLSL_RESERVED.has(w));
  check(words.length === 0, `${name}: no word GLSL ES 3 reserves${words.length ? ` (${[...new Set(words)].join(', ')})` : ''}`);
  // (the vertex shader's textures: a phone allows 16)
  const samplers = new Set([...fl.mesh.material.vertexShader.matchAll(/uniform\s+sampler2D\s+(\w+)/g)].map((m) => m[1]).filter((n) => new RegExp(`\\b${n}\\b`).test(mainOf(fl.mesh.material.vertexShader)) || /dmgA|dmgB/.test(fl.mesh.material.vertexShader)));
  check(samplers.size <= 4, `${name}: ${samplers.size} textures read in the vertex shader (${[...samplers].join(', ')})`);
}
{
  const vs = mainOf(pollen.material.vertexShader);
  check(/keep \*= 1\.0 - max\(dmg\.x, dmg\.y\);/.test(vs) && before(vs, 'vec4 dmg = powersAt(', 'if (keep <= 0.0) OUT_OF_PICTURE'), 'the pollen: none over burnt or bare ground, read before the motes are thrown out');
  check(/if \(spark\)/.test(vs) && /uExposure/.test(vs), 'the pollen: sparks over hot ground, their own light times the exposure');
  const sky = grass.lightMats[1].fragmentShader, sun = grass.lightMats[0].fragmentShader, air = grass.lightMats[2].fragmentShader;
  check(/skyLight\(up, up\) \+ powerLight\(rel, up\)/.test(mainOf(sky)) && !/powerLight\(/.test(mainOf(sun)) && !/powerLight\(/.test(mainOf(air)), "the light table: the powers' lights in the sky's part (blades, flowers and pollen have them with it), once");
}
// (the grass's uniforms: the damage map, the gusts and the switches shared by reference)
check(grass.shared.tDamage === DAMAGE_UNIFORMS.tDamage && grass.shared.uDmgO === DAMAGE_UNIFORMS.uDmgO && grass.shared.uGust === GUST_UNIFORMS.uGust && pollen.uniforms.uGrassPow === grass.shared.uGrassPow, 'the grass and the pollen hold the damage map\'s and the gusts\' uniforms by reference');

// =================================================================================================
// 2. the powers' functions of the grass's shaders, run from the blade shader's own text
const BLADE = grass.rings.find((r) => r.f.id === 'near').mesh.material.vertexShader;
const a0 = BLADE.indexOf('// -- the powers'), a1 = BLADE.indexOf('// -- end of the powers');
let block = a0 >= 0 && a1 > a0 ? BLADE.slice(a0, a1) : '';
check(!!block, 'the powers\' functions are in the blade shader between their markers');
if (brk === 'stubble') block = block.replace('(0.8 - 0.12 * own)', '(1.0 - 0.0 * own)');
if (brk === 'length') block = block.replace('a2 = a * c + v * sn', 'a2 = a + v * sn');
if (brk === 'ragged') block = block.replace('gone > 0.02 + 0.96 * own', 'gone > 0.5');
if (brk === 'glow') block = block.replace('* fl * uExposure)', '* fl)');
if (brk === 'press') block = block.replace('uGrassPow.w > 0.5 ? dmgB(rel) : vec4(0.0)', 'dmgB(rel)');
if (brk === 'still') block = block.replace('return a > 0.0001 ? vec3(v / a, min(a, 1.45)) : vec3(0.0);', 'return vec3(v.x + 1.0, v.y, min(length(v) + 0.01, 1.45));');
// a damage map of 256 x 256 texels laid out as the game's (four windows), each window filled with one value
const N = 256, H = N / 2;
function mapOf(A, B = [128, 128, 0, 0]) {
  const bytes = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const v = x < H ? A : B, o = (y * N + x) * 4; for (let c = 0; c < 4; c++) bytes[o + c] = v[c]; }
  return sampler2D(bytes, N, N, 4, { wrapS: 'clamp', wrapT: 'clamp' });
}
const gustsOf = (list) => { const save = GUST_UNIFORMS.uGust.value.map((v) => v.clone()); setGusts(list, new THREE.Vector3()); const flat = GUST_UNIFORMS.uGust.value.map((v) => [v.x, v.y, v.z, v.w]).flat(); GUST_UNIFORMS.uGust.value.forEach((v, i) => v.copy(save[i])); return flat; };
const NOGUST = gustsOf([]);
function run({ A = [0, 0, 0, 255], B = [128, 128, 0, 0], drawn = 1, pow = [1, 1, 0, 1], gust = NOGUST, exposure = 1, far = false } = {}) {
  const src = `${far ? '#define FAR 1\n' : ''}uniform vec3 uGrassEast, uGrassNorth, uGrassUp;\nuniform float uExposure;\n${DAMAGE_GLSL}\n${GUST_GLSL}\n${block}`;
  return runGlsl(src, {
    uGrassEast: [1, 0, 0], uGrassNorth: [0, 1, 0], uGrassUp: [0, 0, 1], uExposure: exposure,
    tDamage: mapOf(A, B), uDmgO: [0, 0, 0, drawn], uDmgE: [1, 0, 0, 0], uDmgN: [0, 1, 0, 0], uDmgW: [0, 0, 0, 0],
    uGust: gust, uGrassPow: pow,
  }).fn;
}
const rel = [12, -7, -1.6], f32 = Math.fround;
let g;
try { g = run(); } catch (e) { check(false, `the powers' functions run as GLSL: ${e.message}`); }
if (g) {
  // -- nothing done: nothing changes
  const a = g.powersAt(rel);
  check(a[0] === 0 && a[1] === 0 && a[2] === 0 && a[3] === -1, 'nothing drawn in the map: burn, gone, heat 0, no cut');
  check(g.powersTall([0, 0, 0, -1], f32(0.73), 0.4) === f32(0.73), 'nothing done: a blade\'s height to the last bit');
  const b0 = g.powerBend(rel, 0.5);
  check(b0[0] === 0 && b0[1] === 0 && b0[2] === 0, 'nothing pressed, no gust: no bend at all (the blade as it was)');
  const off = run({ A: [255, 255, 255, 0], pow: [0, 1, 0, 0] }).fn ?? null;
  { const o = run({ A: [255, 255, 255, 0], pow: [0, 1, 0, 0] }), q = o.powersAt(rel); check(q[1] === 0 && q[3] === -1, 'the cost test\'s switch (uGrassPow.x 0): nothing read'); void off; }
  // -- gone, by each one's own number: as many as the map says, a ragged edge
  for (const gone of [0, 64, 128, 191, 255]) {
    const v = run({ A: [0, gone, 0, 255] }), d = v.powersAt(rel);
    let out = 0; const n = 1000; for (let i = 0; i < n; i++) if (v.powersGone(d[1], (i + 0.5) / n)) out++;
    const want = gone / 255;
    check(Math.abs(out / n - want) < 0.05 + (gone === 0 || gone === 255 ? 0 : 0.03) && (gone !== 0 || out === 0) && (gone !== 255 || out === n), `gone ${want.toFixed(2)}: ${(100 * out / n).toFixed(1)} % of the blades thrown out, each by its own number`);
  }
  // -- burnt: stubble, never nothing; cut: capped
  {
    const v = run({ A: [255, 0, 0, 255] }), d = v.powersAt(rel);
    let lo = Infinity, hi = 0; for (let i = 0; i < 100; i++) { const t = v.powersTall(d, 1, i / 99); lo = Math.min(lo, t); hi = Math.max(hi, t); }
    check(lo >= 0.15 && hi <= 0.35, `burnt: stubble between ${lo.toFixed(2)} and ${hi.toFixed(2)} of the blade (never nothing, never more than a third)`);
    const c = run({ A: [0, 0, 0, 5] }), dc = c.powersAt(rel);
    let most = 0; for (let i = 0; i < 100; i++) most = Math.max(most, c.powersTall(dc, 1.2, i / 99));
    check(Math.abs(dc[3] - 5 / 255 * 63.75) < 0.01 && most <= dc[3] * 1.1 + 1e-6, `cut at ${dc[3].toFixed(2)} m: no blade taller than ${(dc[3] * 1.1).toFixed(2)} m (the tallest ${most.toFixed(3)})`);
    check(c.powersTall(dc, 0.5, 0.5) === f32(0.5) || Math.abs(c.powersTall(dc, 0.5, 0.5) - 0.5) < 1e-6 || dc[3] < 0.5, 'cut above a short blade: the blade as it was');
    const high = run({ A: [0, 0, 0, 200] }), dh = high.powersAt(rel);
    check(Math.abs(high.powersTall(dh, 0.8, 0.3) - 0.8) < 1e-6, `cut at ${dh[3].toFixed(1)} m over a 0.8 m blade: the blade as it was`);
  }
  // -- pressed flat and bowed by a gust: the way, the length, never into the ground
  {
    // (pressed: the map's lean east, the grass's plane the map's)
    const v = run({ B: [255, 128, 0, 255] }), b = v.powerBend(rel, 0.5);
    check(b[0] > 0.99 && Math.abs(b[1]) < 0.02 && Math.abs(b[2] - 1.4) < 0.01, `pressed flat to the east: bent ${b[2].toFixed(2)} rad toward (${b[0].toFixed(2)}, ${b[1].toFixed(2)})`);
    const half = run({ B: [128, 255, 0, 128] }), bh = half.powerBend(rel, 0.5);
    check(bh[1] > 0.99 && bh[2] > 0.6 && bh[2] < 0.8, `pressed half flat to the north: ${bh[2].toFixed(2)} rad`);
    // (the B layer read only while some mark presses grass: uGrassPow.w, set from the record)
    const unread = run({ B: [255, 128, 0, 255], pow: [1, 1, 0, 0] }).powerBend(rel, 0.5);
    check(unread[2] === 0, 'no mark presses grass (uGrassPow.w 0): the B layer is not read');
    {
      const at0 = pointAt(0, 0, 0), here = new THREE.Vector3(...pointAt(0, 0, 1.7));
      const gp = new Grass(terrain, shared.uWind), rec = { w: {}, marks: [{ id: 1, shape: 'disc', at: at0, r: 20, burn: 1, t0: 0 }], markSerial: 1, clock: 0 };
      gp.damage = { scars: rec };
      const pressed = () => { gp._powersNear(here, 1.7); return gp._powB; };
      const a = pressed(); rec.marks.push({ id: 2, shape: 'disc', at: at0, r: 20, press: { amount: 0.8 }, t0: 0 }); rec.markSerial++;
      const b = pressed(); rec.marks.length = 1; rec.markSerial++;
      const c = pressed(); gp.damage = null;
      check(a === 0 && b === 1 && c === 0 && pressed() === 1, `the grass reads the B layer while the record has a mark that presses grass (${a}, ${b}, ${c}), and without a record (${pressed()})`);
    }
    // (a gust along the north at 30 m/s, round the place)
    const gu = gustsOf([{ at: [rel[0], rel[1], rel[2]], radius: 200, axis: [0, 1, 0], mode: 'along', speed: 30 }]);
    const w = run({ gust: gu });
    const bw = w.powerBend(rel, 0.5);
    check(bw[1] > 0.99 && bw[2] > 0.9 && bw[2] <= 1.45, `a gust of 30 m/s to the north: bowed ${bw[2].toFixed(2)} rad to the north`);
    const bw0 = w.powerBend(rel, 0), bw1 = w.powerBend(rel, 1);
    check(bw1[2] > bw0[2], `the gust's bow flutters with the wind's wave (${bw0[2].toFixed(2)} .. ${bw1[2].toFixed(2)} rad)`);
    // (the far rings under the governor's step: not bent; the near rings still are)
    const thin = run({ gust: gu, far: true, pow: [1, 0, 0, 0] }), thinNear = run({ gust: gu, pow: [1, 0, 0, 0] });
    check(thin.powerBend(rel, 0.5)[2] === 0 && thinNear.powerBend(rel, 0.5)[2] > 0.9, "the governor's step: the far rings not bent by the powers, the near ones still");
    // (a stem turned: its length kept, the way it is pushed, never into the ground; nothing at its foot moves)
    let worstLen = 0, wrongWay = 0, under = 0, stems = 0;
    for (const ang of [0.2, 0.5, 0.9, 1.2, 1.45]) for (const dx of [-1, 0, 1]) for (const dy of [-1, 0.5, 1]) {
      const d = Math.hypot(dx, dy) || 1, bend = [dx / d, dy / d, ang];
      for (const [sx, sy, sv] of [[0.05, 0.02, 0.4], [-0.1, 0.03, 0.6], [0.2, -0.1, 0.25], [0, 0, 0.8]]) {
        const r = g.bentStem(bend, [sx, sy], sv), L0 = Math.hypot(sx, sy, sv), L1 = Math.hypot(r[0], r[1], r[2]);
        stems++;
        if (r[2] < 0.04 * sv - 1e-6) under++;
        // (the clamp at the ground may shorten one pressed hard against its own lean; else the length is kept)
        if (r[2] > 0.04 * sv + 1e-4) worstLen = Math.max(worstLen, Math.abs(L1 - L0) / L0);
        if ((r[0] - sx) * bend[0] + (r[1] - sy) * bend[1] < -1e-6) wrongWay++;
      }
    }
    check(worstLen < 1e-4, `a stem turned keeps its length (at worst ${(worstLen * 100).toFixed(4)} % apart, ${stems} stems)`);
    check(wrongWay === 0 && under === 0, `a stem goes the way it is pushed (${wrongWay} the other way) and never into the ground (${under})`);
    const foot = g.bentStem([1, 0, 1.4], [0, 0], 0);
    check(foot[0] === 0 && foot[1] === 0 && foot[2] === 0, 'the foot of a blade stays where it stands');
  }
  // -- char and embers
  {
    const lum = (c) => 0.3 * c[0] + 0.55 * c[1] + 0.15 * c[2];
    const alb = [0.12, 0.2, 0.05], v = run({ A: [255, 0, 0, 255] }), d = v.powersAt(rel);
    const charred = v.burntColour(alb, d, 0.3, 1), ash = v.burntColour(alb, d, 0.9, 1);
    check(lum(charred) < 0.04 && lum(ash) > lum(charred), `burnt: char (${lum(charred).toFixed(3)}), a few tips ashen (${lum(ash).toFixed(3)})`);
    const same = g.burntColour(alb, [0, 0, 0, -1], 0.3, 1);
    check(same.every((x, i) => x === f32(alb[i])), 'nothing burnt: the blade\'s colour to the last bit');
    const hot = run({ A: [255, 0, 255, 255], exposure: 1 }), hot7 = run({ A: [255, 0, 255, 255], exposure: 7 }), dh = hot.powersAt(rel);
    const e1 = hot.emberGlow(dh[2], 0.4, 1), e7 = hot7.emberGlow(dh[2], 0.4, 1), e0 = g.emberGlow(0, 0.4, 1);
    check(e0.every((x) => x === 0), 'no heat: no glow');
    check(e1[0] > e1[1] && e1[1] > e1[2] && e1[0] > 0.05 && Math.abs(e7[0] / e1[0] - 7) < 1e-3, `an ember: its own light, red-orange (${e1.map((x) => x.toFixed(3)).join(', ')}), times the exposure`);
    const night = run({ A: [255, 0, 255, 255], exposure: 1e6 }).emberGlow(1, 0.4, 1);
    check(night.every((x) => x <= 30000), 'at night\'s exposure the glow is held under a half float\'s top');
  }
}

// =================================================================================================
// 3. the real Grass: a crater made by a power, the tables worked out again there and only there
{
  const rig = { agl: 1.7, pos: new THREE.Vector3(), localUp: [0, 0, 1] };
  const place = (e, n, agl) => { rig.agl = agl; const p = pointAt(e, n, land(e, n) + agl); rig.pos.set(p[0], p[1], p[2]); };
  const renderer = { getDrawingBufferSize: (v) => v.set(1100, 515), initTexture() {} };
  const gr = new Grass(terrain, shared.uWind);
  gr.setWorld({ life: { grass: { below: 80, mid: 220 } }, surface: {} });
  gr.eager = true;
  if (brk === 'restale') gr._restale = () => 0;
  place(0, 0, 1.7); gr.update(rig, 1 / 30, renderer); gr.update(rig, 1 / 30, renderer);
  const T = gr.tables.near, snap = T.data.slice(), pos = (s) => {
    const i = T.held[s * 2], j = T.held[s * 2 + 1], x = i * T.cell - gr.origin[0], y = j * T.cell - gr.origin[1], A = gr.anchor, e = gr._e, n = gr._n;
    const d = [A.x + e[0] * x + n[0] * y, A.y + e[1] * x + n[1] * y, A.z + e[2] * x + n[2] * y], l = Math.hypot(...d); return [d[0] / l, d[1] / l, d[2] / l];
  };
  // a crater 20 m east of the eye, 9 m across, 4 m deep; the ground's patches rebuilt in 10 frames
  const c = { e: 20, n: 4, r: 9, depth: 4 }; c.at = pointAt(c.e, c.n, land(c.e, c.n));
  craters.push(c); terrain.deformSerial = 1; terrain.deformBusy = true;
  gr.eager = false;
  let busyWhile = true, changedEarly = 0;
  for (let f = 0; f < 10; f++) { gr.update(rig, 1 / 30, renderer); busyWhile = busyWhile && gr.busy; for (let s = 0; s < T.n * T.n; s++) if (T.data[s * 4] !== snap[s * 4]) changedEarly++; }
  check(busyWhile && changedEarly === 0, `while the ground's patches are rebuilt the grass waits (busy all along, ${changedEarly} entries changed)`);
  terrain.deformBusy = false; heightCalls = 0; terrain.asks = 0;
  // (the entries reached are worked out by a terrain worker: here a stand-in pool that runs the
  // worker's own job, life/grassSample.js grassJob, one job at a time, answered a frame later (the land's shadow's job is never answered here);
  // the page's own sample is counted: it must ask none of them)
  const jobs = [];
  terrain.workers = { get idle() { return jobs.length ? 0 : 1; }, run(m) { if (m.type !== 'grass') return new Promise(() => {}); if (jobs.length) return null; return new Promise((res) => jobs.push(() => res(brk === 'worker' ? { data: null } : grassJob(hs, gr.flowerTable, m)))); } };
  let pageSamples = 0; const own = gr._sample.bind(gr); gr._sample = (...a) => { pageSamples++; return own(...a); };
  let busyAsked = true;
  for (let f = 0; f < 60; f++) { gr.update(rig, 1 / 30, renderer); if (f === 0) busyAsked = gr.busy; while (jobs.length) { jobs.shift()(); await Promise.resolve(); await Promise.resolve(); } }
  for (let f = 0; f < 4; f++) gr.update(rig, 1 / 30, renderer);
  terrain.workers = { idle: 0, run: () => null };
  const blocks = Object.values(gr.tables).reduce((x, T) => x + (T.n / T.sum.q) ** 2, 0);
  check(terrain.asks > 0 && terrain.asks < 0.2 * blocks, `the deformation log asked only of the blocks near the crater on the plane (${terrain.asks} asks of ${blocks} blocks)`);
  check(busyAsked && pageSamples === 0 && gr.answered > 0, `the entries it reached are worked out off the page, in a worker (${gr.answered} answered, ${pageSamples} sampled by the page itself; busy while asked: ${busyAsked})`);
  const calls = heightCalls;
  let inside = 0, wrong = 0, moved = 0, outsideMoved = 0;
  for (let s = 0; s < T.n * T.n; s++) {
    if (T.held[s * 2] === 0x7fffffff) continue;
    const d = pos(s), [e, n] = en(d), dist = Math.hypot(e - c.e, n - c.n), want = hs.height(...d);
    if (dist < c.r - 0.5) { inside++; if (Math.abs(T.data[s * 4] - want) > 1e-3) wrong++; }
    if (T.data[s * 4] !== snap[s * 4]) { moved++; if (dist > c.r + 12) outsideMoved++; }
  }
  heightCalls = 0;
  check(inside > 20 && wrong === 0, `after the ground is rebuilt, every entry of the near table in the crater (${inside}) has the new ground's height (${wrong} not)`);
  check(outsideMoved === 0, `nothing changes away from the crater (${outsideMoved} entries more than 12 m off changed)`);
  check(calls < 0.25 * (T.n * T.n + gr.tables.mid.n ** 2 + gr.tables.far.n ** 2) && calls > 0, `only the entries near it are worked out again: ${calls} heights asked of ${T.n * T.n + gr.tables.mid.n ** 2 + gr.tables.far.n ** 2} entries in the three tables`);
  check(!gr._defPending && T.pending === 0 && gr.restaled > 0, `nothing is left waiting once it has (${gr.restaled} entries worked out again)`);
}

// =================================================================================================
// 3b. the grass reads the damage map only while a mark or a gust can reach what it draws, and its
// B layer only while a press there is still pressing (press.heal)
{
  const rig = { agl: 1.7, pos: new THREE.Vector3(), localUp: [0, 0, 1] };
  const p0 = pointAt(0, 0, land(0, 0) + 1.7); rig.pos.set(p0[0], p0[1], p0[2]);
  const renderer = { getDrawingBufferSize: (v) => v.set(1100, 515), initTexture() {} };
  const gr = new Grass(terrain, shared.uWind);
  gr.setWorld({ life: { grass: { below: 80, mid: 220 } }, surface: {} });
  gr.eager = true;
  const marks = [], sc = { w: {}, marks, markSerial: 1, clock: 100 };
  gr.damage = { scars: sc, sample: (p, o = {}) => o };
  const drawnWas = DAMAGE_UNIFORMS.uDmgO.value.w; DAMAGE_UNIFORMS.uDmgO.value.w = 1;     // (the map holds something, somewhere)
  setGusts([], rig.pos);         // (no gust, as the powers write it every frame: the uniforms start as Vector4())
  const pow = () => { gr.update(rig, 1 / 30, renderer); const v = gr.shared.uGrassPow.value; return [v.x, v.w]; };
  const add = (m) => { marks.push({ id: marks.length + 1, edge: 2, grow: 0, heal: 0, t0: 90, ...m }); sc.markSerial++; };
  const r0 = pow();
  add({ shape: 'disc', at: pointAt(5000, 0, 0), r: 300, burn: 1 });
  const r1 = pow();
  add({ shape: 'disc', at: pointAt(250, 100, 0), r: 120, burn: 1 });
  const r2 = pow();
  add({ shape: 'cone', at: pointAt(-60, 0, 0), dir: [1, 0, 0], reach: 80, half: 0.5, press: { mode: 'out', amount: 0.9, heal: 20 } });
  const r3 = pow();
  sc.clock = 115; const r4 = pow();
  sc.clock = 100; marks.length = 0; sc.markSerial++;
  setGusts([{ at: [rig.pos.x + 300, rig.pos.y, rig.pos.z], radius: 200, axis: null, mode: 'out', speed: 20 }], rig.pos);
  const r5 = pow();
  setGusts([], rig.pos);
  const r6 = pow();
  add({ shape: 'disc', at: pointAt(20, 0, 0), r: 50, gone: 1 }); gr.powersOff = true;
  const r7 = pow(); gr.powersOff = false;
  DAMAGE_UNIFORMS.uDmgO.value.w = drawnWas;
  const s = (r) => r.join('/');
  check(r0[0] === 0 && r1[0] === 0 && r2[0] === 1 && r2[1] === 0 && r3[0] === 1 && r3[1] === 1 && r4[1] === 0 && r5[0] === 1 && r6[0] === 0 && r7[0] === 0,
    `the grass reads the map only with a mark or a gust in its reach (read/pressed: nothing ${s(r0)}, a burn 5 km off ${s(r1)}, a burn 250 m off ${s(r2)}, a press there ${s(r3)}, the press risen again ${s(r4)}, a gust ${s(r5)}, gone by ${s(r6)}, the cost test's switch ${s(r7)})`);
}

// =================================================================================================
// 4. the rocks: none where the map says gone; rocksIn and take
// A damage map's stand-in: a disc of `gone` round a place, and its record of marks (the scars' shape)
function damageOf(marks) {
  const sc = { w: {}, marks, markSerial: 1, clock: 100 };
  return {
    scars: sc, busy: false,
    sample(p, out = {}) {
      out.burn = 0; out.gone = 0; out.heat = 0; out.cut = -1; out.leanE = 0; out.leanN = 0; out.lean = 0; out.press = 0;
      for (const m of marks) {
        const d = Math.hypot(p[0] - m.at[0], p[1] - m.at[1], p[2] - m.at[2]);
        if (d >= m.r) continue;
        if (m.gone) out.gone = Math.max(out.gone, m.gone);
        if (m.press) { out.press = Math.max(out.press, m.press.amount); out.leanE = 1; out.lean = m.press.amount; }
      }
      return out;
    },
  };
}
{
  const world = { radius: R, surface: { rocks: { count: 300, radius: 110, size: [0.3, 0.7], albedo: [0.2, 0.2, 0.2] }, dust: [0.2, 0.2, 0.2] } };
  const rocks = new Rocks(world, hs);
  const at = pointAt(0, 0, land(0, 0) + 1.7), latLon = { lat: Math.asin(at[2] / Math.hypot(...at)) * 180 / Math.PI, lon: Math.atan2(at[1], at[0]) * 180 / Math.PI };
  const rig = { pos: new THREE.Vector3(...at), agl: 1.7, latLon, localUp: [0, 0, 1] };
  const workers = { run: () => null };
  rocks.update(rig, [0, 0, 1], 0.0046, workers);
  const all = rocks.count;
  const hole = pointAt(25, 10, land(25, 10));
  const inHole = (x, y, z) => Math.hypot(x - hole[0], y - hole[1], z - hole[2]) < 30;
  let before0 = 0; for (let i = 0; i < rocks.count; i++) if (inHole(rocks.anchor.x + rocks.aOffset.getX(i), rocks.anchor.y + rocks.aOffset.getY(i), rocks.anchor.z + rocks.aOffset.getZ(i))) before0++;
  // a mark that takes everything away, 30 m round the place; the map drawn
  const dm = damageOf([{ id: 1, shape: 'disc', at: hole, r: 30, gone: 1, edge: 0 }]);
  rocks.damage = dm;
  if (brk === 'rockgone') rocks.hurt.gone = () => false;
  rocks.update(rig, [0, 0, 1], 0.0046, workers);
  let after = 0; for (let i = 0; i < rocks.count; i++) if (inHole(rocks.anchor.x + rocks.aOffset.getX(i), rocks.anchor.y + rocks.aOffset.getY(i), rocks.anchor.z + rocks.aOffset.getZ(i))) after++;
  check(before0 > 3 && after === 0, `near rocks: ${before0} stood where the map then says gone; scattered again at once, ${after} there (of ${rocks.count}, ${all} before)`);
  const found = rocks.rocksIn({ at: pointAt(0, 0, land(0, 0)), r: 60 });
  check(found.length > 3 && found.every((r) => !inHole(...r.at) && r.quat.length === 4 && r.scale.length === 3 && r.shape.length === 4 && r.size > 0 && r.far === false), `rocksIn finds ${found.length} rocks in a disc of 60 m, none where the map says gone, each with its turn, scale, shape and size`);
  const took = found.slice(0, 3);
  rocks.take(took);
  rocks.update(rig, [0, 0, 1], 0.0046, workers);
  let back = 0; for (let i = 0; i < rocks.count; i++) for (const t of took) if (Math.hypot(rocks.anchor.x + rocks.aOffset.getX(i) - t.at[0], rocks.anchor.y + rocks.aOffset.getY(i) - t.at[1], rocks.anchor.z + rocks.aOffset.getZ(i) - t.at[2]) < 0.05) back++;
  check(back === 0, `take(): the rocks a power has taken up are not scattered again (${back} back)`);
  check(new RockHurt().gone(null, 0, 0, 0, 0.5) === false, 'no damage map: no rock is gone');
  // the shaders read the map only while a mark that takes things away reaches the rocks
  {
    const readNear = rocks.powRead.value;
    const r2 = new Rocks(world, hs); r2.damage = damageOf([{ id: 1, shape: 'disc', at: pointAt(4000, 0, land(4000, 0)), r: 60, gone: 1, edge: 0 }]);
    r2.update(rig, [0, 0, 1], 0.0046, workers);
    const readFar = r2.powRead.value;
    r2.damage = dm; r2.update(rig, [0, 0, 1], 0.0046, workers); const readNow = r2.powRead.value;
    r2.powersOff = true; r2.update(rig, [0, 0, 1], 0.0046, workers); const readOff = r2.powRead.value;
    r2.powersOff = false;
    check(readNear === 1 && readFar === 0 && readNow === 1 && readOff === 0 && !r2.powersOff, `near rocks read the map only with a mark that takes things away in their reach (a mark 30 m off: ${readNear}, 4 km off: ${readFar}, then near: ${readNow}, the cost test's switch: ${readOff})`);
  }

  // -- the far rocks: a field of blocks as tiles that have arrived (scripts/shadow-fine-rocks-test.mjs), a mark that takes them away
  const fterrain = { shared: new Proxy({}, { get: () => ({ value: null }) }), workers: { idle: 0, run: () => null }, wanted: [], coverSerial: 1, ringSerial: 1, tint: null, epoch: 1, deformSerial: 0, deformedSince: () => false };
  const fworld = { id: 'test', radius: R, surface: { rock: [0.2, 0.2, 0.2], dust: [0.2, 0.2, 0.2], rocks: { far: {} } }, terrain: {} };
  new NearShadow({ setRenderTarget() {}, clear() {}, render() {}, getContext: () => ({ invalidateFramebuffer() {}, invalidateSubFramebuffer() {}, FRAMEBUFFER: 0, COLOR_ATTACHMENT0: 0 }) });          // (the shadow map's axes, which the far rocks' casters are put in order by)
  const far = new FarRocks(fworld, fterrain);
  const up = new THREE.Vector3(...at).normalize(), east = new THREE.Vector3(-up.y, up.x, 0).normalize(), north = new THREE.Vector3().crossVectors(up, east);
  const slot = far.slots.find((s) => s.li === 0), rocksF = [];
  if (!slot) check(false, 'the far rocks have a pool');
  else {
    let s = 7; const rnd = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
    for (let i = -120; i <= 120; i += 12) for (let j = -120; j <= 120; j += 12) { const e = i + rnd() * 12, n = j + rnd() * 12; const p = pointAt(e, n, land(e, n) + 0.6); rocksF.push({ p: new THREE.Vector3(...p), size: 3.6, a: [rnd(), rnd(), rnd(), rnd()] }); }
    const n = rocksF.length, origin = rocksF[0].p.clone(), off = new Float32Array(n * 4), quat = new Float32Array(n * 4), scale = new Float32Array(n * 3), shape = new Uint8Array(n * 4), misc = new Uint8Array(n * 4).fill(255), tint = new Uint8Array(n * 4).fill(255), sizes = new Float32Array(n);
    const cen = new THREE.Vector3();
    rocksF.forEach((r, i) => { off[i * 4] = r.p.x - origin.x; off[i * 4 + 1] = r.p.y - origin.y; off[i * 4 + 2] = r.p.z - origin.z; off[i * 4 + 3] = r.size; quat[i * 4 + 3] = 1; scale.fill(1.5, i * 3, i * 3 + 3); for (let m = 0; m < 4; m++) shape[i * 4 + m] = Math.floor(r.a[m] * 255); sizes[i] = r.size; cen.add(r.p); });
    cen.divideScalar(n); let rad = 0; for (const r of rocksF) rad = Math.max(rad, r.p.distanceTo(cen) + 2 * r.size);
    const b = { state: 1, li: 0, count: n, origin, bound: [cen.x - origin.x, cen.y - origin.y, cen.z - origin.z, rad], center: cen.clone(), radius: rad, used: 1e9, tinted: true, filled: 0, sizes: new Float32Array(n), full: { off, quat, scale, shape, misc, tint, sizes }, solid: null, slot, key: '0:1:2' };
    b.solid = b.full; slot.tile = b; far.tiles.set(b.key, b);
    const camera = new THREE.PerspectiveCamera(60, 2, 0.1, 1e6);
    const frig = { pos: new THREE.Vector3(...at), agl: 1.7, camera, localUp: [up.x, up.y, up.z] };
    far.update(frig, [up.x, up.y, up.z], 0.0046); far.update(frig, [up.x, up.y, up.z], 0.0046);
    const fhole = pointAt(-30, 20, land(-30, 20)), inF = (x, y, z) => Math.hypot(x - fhole[0], y - fhole[1], z - fhole[2]) < 40;
    const filledIn = () => { let k = 0; const a = slot.at.aOff.array; for (let i = 0; i < b.filled; i++) if (inF(origin.x + a[i * 4], origin.y + a[i * 4 + 1], origin.z + a[i * 4 + 2])) k++; return k; };
    const castIn = () => { let k = 0; const a = far.casterAt.aOff.array, cp = far.casterAnchor; for (let i = 0; i < far.caster.geometry.instanceCount; i++) if (inF(cp.x + a[i * 4], cp.y + a[i * 4 + 1], cp.z + a[i * 4 + 2])) k++; return k; };
    const was = filledIn();
    far.damage = damageOf([{ id: 1, shape: 'disc', at: fhole, r: 40, gone: 1, edge: 0 }]);
    if (brk === 'fargone') far._gone = () => false;
    for (let f = 0; f < 12; f++) { far.frame += 10; far.update(frig, [up.x, up.y, up.z], 0.0046); }
    const stand = rocksF.find((r) => inF(r.p.x, r.p.y, r.p.z));
    const dn = stand ? stand.p.clone().normalize() : up, rise = stand ? far.riseAt([dn.x, dn.y, dn.z], stand.p.length() - 0.6) : -1;
    check(was > 3 && filledIn() === 0, `far rocks: ${was} were handed to the GPU where the map then says gone; filled again, ${filledIn()} there`);
    check(castIn() === 0 && rise === 0, `far rocks: none of them cast into the near shadow map (${castIn()}) or carry a walker (rise ${rise})`);
    check(!far.busy || far.asked > 0 || far.missing > 0, 'far rocks: not busy once filled again');
    const ff = far.rocksIn({ at: pointAt(-30, 20, land(-30, 20)), r: 90 });
    check(ff.length > 3 && ff.every((r) => r.far && !inF(...r.at)), `far rocks: rocksIn finds ${ff.length} in a disc, none where the map says gone`);
    // their shaders read the map tile by tile: only a tile a mark that takes things away reaches
    // (set as the tile's meshes are drawn), not one with the marks kilometres off, not under the cost test's switch
    const readOf = (m) => { far.powRead.value = -1; m.onBeforeRender(null, null, camera, m.geometry, m.material, null); return far.powRead.value; };
    const nearRead = [readOf(slot.mesh), readOf(slot.shade)];
    far.damage = damageOf([{ id: 2, shape: 'disc', at: pointAt(5000, 0, land(5000, 0)), r: 40, gone: 1, edge: 0 }]);
    for (let f = 0; f < 3; f++) { far.frame += 10; far.update(frig, [up.x, up.y, up.z], 0.0046); }
    const farRead = [readOf(slot.mesh), readOf(slot.shade)];
    far.damage = damageOf([{ id: 3, shape: 'disc', at: fhole, r: 40, gone: 1, edge: 0 }]); far.update(frig, [up.x, up.y, up.z], 0.0046);
    far.powersOff = true; const offRead = readOf(slot.mesh); far.powersOff = false;
    check(nearRead.join() === '1,1' && farRead.join() === '0,0' && offRead === 0 && !far.powersOff, `far rocks read the map only in a tile a mark that takes things away reaches (a mark in the tile: ${nearRead.join('/')}, 5 km off: ${farRead.join('/')}, the cost test's switch: ${offRead})`);
  }
}

// =================================================================================================
// 5. the leaves and the pollen
{
  const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
  const anchor = V(R + 1400, 0, 0);
  const list = () => Array.from({ length: 12 }, (_, k) => ({ x: 0, y: 10 + 9 * k, z: 6 * (k % 3), tall: 14, wide: 0.9, fall: 0.4, down: 0.6, colour: [0.4, 0.2, 0.03], litter: [0.3, 0.16, 0.03] }));
  const trees = {
    def: {}, reach: 240, anchor, world: { radius: R },
    shared: { uTreeEast: { value: V(0, 1, 0) }, uTreeNorth: { value: V(0, 0, 1) }, uTreeUp: { value: V(1, 0, 0) }, uSeason: { value: V(0, 0, 0) }, uAnchorRel: { value: V() }, uTreeWind: { value: new THREE.Vector4(0, 1, 0, 3) } },
    terrain: { radius: R, hs: null, drawnHeight: () => 1400, shared: {} },
    shedding: list(), blooming: list(),
  };
  const rig = { pos: V(R + 1401.7, 0, 0), agl: 1.7, fov: 60, localUp: [1, 0, 0], velocity: V(), footVel: V() };
  const leaves = new TreeLeaves(trees), petals = new Petals(trees), kicked = new Kicked(trees, leaves);
  kicked.petals = petals;
  let clock = 50; kicked.clock = () => clock;
  for (let f = 0; f < 3; f++) { leaves.update(rig, 720, 1 / 30, true); petals.update(rig, 720, 1 / 30, true); kicked.update(rig, 720, 1 / 30); }
  // -- a burst: a slot of its own, on the powers' clock
  const s = kicked.burst({ at: [R + 1400, 30, 0], vel: [0, 12, 0], count: 24, crownH: 12, life: 6 });
  const u = kicked.burstU;
  check(s === 0 && u.uBurst.value[0].w === 50 && Math.abs(u.uBurstVel.value[0].w - 0.5) < 1e-9 && u.uBurstForm.value[0].z === 6 && kicked.bursts.visible, 'a burst: its slot, its moment on the powers\' clock, its share of leaves, its life');
  clock = 53; kicked.update(rig, 720, 1 / 30);
  check(u.uBurstNow.value === 53 && kicked.bursts.visible && Math.abs(u.uBurst.value[0].y - 30) < 1e-6, 'a burst lives on the powers\' clock, placed from the eye');
  clock = 57; kicked.update(rig, 720, 1 / 30);
  check(!kicked.bursts.visible, 'past its life a burst is not drawn');
  for (let k = 0; k < BURSTS + 3; k++) kicked.burst({ at: [R + 1400, k, 0] });
  check(kicked.bnext === 3 + 1, 'bursts are taken in turn (a fixed pool: the oldest goes first)');
  // -- a power's wind passes over the lying leaves: the map's press; blown away once it is drawn
  const lie = leaves.lieGeo.attributes.aLie, lying = () => { let k = 0; for (let i = 0; i < leaves.o.lying; i++) if (lie.array[i * 4 + 3] > 0) k++; return k; };
  const before = lying();
  const t0 = leaves.cur.findIndex(Boolean), foot = leaves.cur[t0].abs;
  // (the map is handed over with the world's record as it is; the wind's mark comes after)
  const dm = damageOf([]);
  dm.scars.clock = 99; kicked.damage = dm;
  kicked.update(rig, 720, 1 / 30);
  dm.scars.marks.push({ id: 7, shape: 'disc', at: foot, r: 6, press: { amount: 1 }, t0: 99, grow: 0, edge: 0 }); dm.scars.markSerial++;
  dm.busy = true; dm.scars.clock = 100;
  if (brk === 'blow') leaves.blowAway = () => 0;
  kicked.update(rig, 720, 1 / 30);
  const whileBusy = lying();
  dm.busy = false; const burstsBefore = kicked.burstCount;
  kicked.update(rig, 720, 1 / 30);
  const after = lying(); let near = 0;
  for (let i = 0; i < leaves.o.lying; i++) if (lie.array[i * 4 + 3] > 0) { const a = leaves.abs; if (Math.hypot(a[i * 3] - foot[0], a[i * 3 + 1] - foot[1], a[i * 3 + 2] - foot[2]) < 5.5) near++; }
  check(before > 100 && whileBusy === before && after < before && near === 0, `a power's wind blows the lying leaves away once the map has drawn it (${before} lying, ${whileBusy} while it is drawn, ${after} after, ${near} left under it)`);
  check(kicked.burstCount > burstsBefore, `and throws them up (${kicked.burstCount - burstsBefore} bursts)`);
  let v0 = lie.version; leaves.update(rig, 720, 1 / 30); const sent = lie.version !== v0, floats = leaves.sentFloats;
  v0 = lie.version; for (let f = 0; f < 20; f++) leaves.update(rig, 720, 1 / 30);
  check(sent && floats > 0 && floats <= leaves.o.lying * 4 && lie.version === v0, `the buffer goes to the GPU once for it (${floats} numbers), then not again`);
  check(leaves.blown[t0] > 0, `the ground's carpet under that tree is told (${(leaves.blown[t0] * 100).toFixed(0)} % blown away)`);
  // (laid again only when the slot is given another tree)
  for (let f = 0; f < 30; f++) leaves.update(rig, 720, 1 / 30, true);
  check(lying() === after, 'blown away for good while the tree keeps its slot');

  // -- the pollen carried by a power's gust frame by frame
  const gr = new Grass(terrain, shared.uWind); gr.setWorld({ life: { grass: { below: 80, mid: 220 } }, surface: {} }); gr.eager = true;
  const po = new Pollen(gr, shared);
  // (--break gust: the pollen deaf to the powers' gusts: none blowing while it is asked)
  if (brk === 'gust') { const up = po.update.bind(po); po.update = (...a) => { const keep = GUST_UNIFORMS.uGust.value.map((v) => v.clone()); setGusts([], new THREE.Vector3()); up(...a); GUST_UNIFORMS.uGust.value.forEach((v, i) => v.copy(keep[i])); }; }
  const prig = { agl: 1.7, pos: new THREE.Vector3(...pointAt(0, 0, land(0, 0) + 1.7)) };
  const renderer = { getDrawingBufferSize: (v) => v.set(1100, 515), initTexture() {} };
  gr.update(prig, 1 / 30, renderer); gr.eager = false;
  const air = () => [...po.air];
  let worst = 0, moved = 0, prev = null;
  for (let f = 0; f < 120; f++) {
    // (a gust of 30 m/s along the east begins at frame 40 at the traveller's place)
    if (f === 40) setGusts([{ at: [prig.pos.x, prig.pos.y, prig.pos.z], radius: 300, axis: gr._e.slice(), mode: 'along', speed: 30 }], prig.pos);
    gr.update(prig, 1 / 30, renderer); po.update(1 / 30, 0.5);
    const a = air();
    if (prev && po.mesh.visible) { let dx = a[0] - prev[0]; if (dx < -20) dx += 40; if (dx > 20) dx -= 40; worst = Math.max(worst, Math.abs(dx)); if (f > 40) moved += dx; }
    prev = a;
  }
  setGusts([], prig.pos);
  check(moved > 30 * 0.7 * (79 / 30) * 0.9 && worst <= (30 * 0.7 + 4) / 30 + 1e-6, `the pollen goes with a power's gust (${moved.toFixed(1)} m east in 79 frames of a 30 m/s gust), frame by frame (at most ${(worst * 100).toFixed(1)} cm a frame)`);
}

console.log(fails.length ? `\ngrass damage: ${fails.length} promise(s) broken` : '\ngrass damage: every promise kept');
process.exit(fails.length ? 1 : 0);
