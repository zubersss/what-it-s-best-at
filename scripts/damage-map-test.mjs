// The damage map and the powers' water (docs/briefs/powers.md, part D), without a browser (a minute):
//   node scripts/damage-map-test.mjs [--break shape|fire|heal|ground|shift|reader|budget|upload|fill|stage|fast|limits|rings|part|canopy|spare|slice]
// 1. Every shape and value of scars.js is drawn where it should be: disc, ring, a strip along a
//    great circle, a cone, a lattice, a fire; burn, gone, heat (cooling), cut (a height and a
//    plane), the lean and the press each way; nothing outside.
// 2. A fire grows downwind, burns at its front and is char behind it, and does not burn on water.
// 3. A healing mark fades and is gone, its texels blank.
// 4. Windows moving (the fine one, the wide one) and the plane chosen again keep what is drawn:
//    the map after any travel is byte for byte the map drawn afresh at the end. And a tile worked
//    out once (deep inside marks the same all over it, or the same but for the way things lie)
//    is byte for byte what its texels would each have given.
// 5. The GLSL reader (DAMAGE_GLSL, dmgA and dmgB, the very text the shaders compile, run in Node
//    on the map's bytes) answers what the JS twin `sample` answers, everywhere in both windows.
// 6. On Haven's hills, far from the plane's point: the drawn map agrees with the marks' own
//    answer (`truth`) at the ground, where a texel put on the datum would be tens of metres off.
// 7. A frame's drawing stays within its budget; screenshot mode draws all at once, and only the
//    moment a cast is held at (not each of the steps it is run to its age in).
// 8. Uploads: only in update (between frames), the texture's first fill a quarter a frame (4 MB,
//    not 16), every changed tile and nothing else; the GPU's copy equals the CPU's after any
//    travel; the readers are told of the map (uDmgO.w) only once it is all up.
// 9. The ground's shader on a phone: no new texture in its fragment stage (the same fifteen),
//    at most 16 in its vertex stage and 32 together, 15 varyings, 224 fragment vectors less a
//    margin of 8 for those who come next, 256 vertex vectors; the map read at the vertices only,
//    before the far canopy is raised, and the canopy lowered where burnt or gone in both stages.
// 10. The powers' water: its GLSL (powerRings, powerPart) gives the CPU's answer (atPlace); a
//    ring's front travels at its speed with nothing ahead of it, no wave taller than its length
//    carries, none where the mesh cannot carry it; a parted stretch comes, holds and goes.
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runGlsl, GLSL_RESERVED } from './lib/glslRun.mjs';
import { sampler2D } from './lib/glslSamplers.mjs';
import { shaderBudget } from './lib/glslBudget.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const imp = (f) => import(pathToFileURL(path.join(root, f)).href);
const brk = process.argv.includes('--break') ? process.argv[process.argv.indexOf('--break') + 1] : '';
const { Scars } = await imp('src/powers/scars.js');
const DM = await imp('src/powers/damageMap.js');
const { DamageMap, DAMAGE, DAMAGE_GLSL, DAMAGE_UNIFORMS, DAMAGE_DRAW } = DM;
const PW = await imp('src/water/powerWater.js');
const { latLonToDir } = await imp('src/core/ephemeris.js');

const fails = [];
const check = (ok, what, note = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${note ? ` (${note})` : ''}`); if (!ok) fails.push(what); };

// ---- the breaks: one fault put in, to see its check fail ----------------------------------------
const P = DamageMap.prototype;
if (brk === 'shape') { const f = P._place; P._place = function (...a) { const acc = f.apply(this, a); if (acc[0] > 0) acc[0] = Math.max(0, acc[0] - 0.5); return acc; }; }
if (brk === 'fire') { const f = P._prep1; P._prep1 = function (q, m, c) { const ok = f.call(this, q, m, c); if (ok && m.shape === 'fire') { const l = Math.hypot(...m.at), v = this._pa(m.at, [0, 0, 0], 1 / l); q.ux = v[0]; q.uy = v[1]; q.uz = v[2]; } return ok; }; }
if (brk === 'heal') { const f = P._prep1; P._prep1 = function (q, m, c) { const h = m.heal; m.heal = 0; const ok = f.call(this, q, m, c); m.heal = h; return ok; }; }
if (brk === 'ground') { const f = P._node; P._node = function (w, gx, gy) { const hs = this.hs; this.hs = null; const i = f.call(this, w, gx, gy); this.hs = hs; return i; }; }
if (brk === 'shift') { const f = P._shift; P._shift = function (w, dx, dy) { return f.call(this, w, dx, -dy); }; }
if (brk === 'budget') { const f = P.update; P.update = function (r, c, s) { this.budget = 50; return f.call(this, r, c, s); }; }
if (brk === 'fast') { const f = P._drawTile; P._drawTile = function (w, t) { this.fastMargin = -40; return f.call(this, w, t); }; }
// (a tile of the fine window filled from the wide one not sent to the GPU)
if (brk === 'upload') { const f = P._fillFromWide; P._fillFromWide = function (s) { const up = this.wins[0].up[s]; f.call(this, s); this.wins[0].up[s] = up; }; }
// (the fine window's tiles that come in blank, as they were: not filled from the wide one)
if (brk === 'fill') { P._fillFromWide = function (s) { const f = this.wins[0]; if (f.full[s]) { f.full[s] = 0; f.nFull--; f.up[s] = 1; const sx = s % 32, sy = (s / 32) | 0; for (let j = 0; j < 32; j++) for (let i = 0; i < 32; i++) { const o = ((sy * 32 + j) * 1024 + sx * 32 + i) * 4; f.A.set([0, 0, 0, 255], o); f.B.set([128, 128, 0, 0], o); } } }; }
// (the new plane put in force at once, the spare window not made)
if (brk === 'stage') { const f = P._stageBegin; P._stageBegin = function (cam) { f.call(this, cam); this.spare.fill.fill(0); this.spare.nFill = 0; for (let s = 0; s < 1024; s++) if (this.spare.full[s]) this._stageTile(s); }; }

// ---- a world of our own: level ground at 200 m, a lake east of x = 3 km ---------------------------
const R = 250000;
const world = { id: 'test', radius: R, terrain: { maxAltitude: 6000, minAltitude: -100 } };
let frame0 = null;
function frameAt(lat, lon) {
  const u = latLonToDir(lat, lon);
  let ex = -u[1], ey = u[0]; const el = Math.hypot(ex, ey); ex /= el; ey /= el;
  const e = [ex, ey, 0], n = [-u[2] * ey, u[2] * ex, u[0] * ey - u[1] * ex];
  return { u, e, n };
}
frame0 = frameAt(-30, 40);
const toEN = (p) => { const f = frame0, l = Math.hypot(p[0], p[1], p[2]); return [(p[0] * f.e[0] + p[1] * f.e[1] + p[2] * f.e[2]) / l * R, (p[0] * f.n[0] + p[1] * f.n[1] + p[2] * f.n[2]) / l * R]; };
const flatHs = {
  waterDepth: 0,
  height(x, y, z) { const l = Math.hypot(x, y, z), d = [x / l, y / l, z / l], [e] = toEN(d); this.waterDepth = e > 3000 && e < 9000 ? 4 : 0; return 200; },
};
// a planet point on the ground of a height source, e metres east and n north of the frame's middle
function ground(hs, f, e, n) {
  const p = [f.u[0] * R + f.e[0] * e + f.n[0] * n, f.u[1] * R + f.e[1] * e + f.n[1] * n, f.u[2] * R + f.e[2] * e + f.n[2] * n];
  const l = Math.hypot(...p), d = p.map((x) => x / l), h = hs ? hs.height(d[0], d[1], d[2], 1) : 0;
  return d.map((x) => x * (R + h));
}
const G = (e, n) => ground(flatHs, frame0, e, n);
const rigAt = (e, n, up = 100, f = frame0, hs = flatHs) => { const p = ground(hs, f, e, n), l = Math.hypot(...p); return { pos: { x: p[0] / l * (l + up), y: p[1] / l * (l + up), z: p[2] / l * (l + up) } }; };
// (screenshot mode draws a moment once the clock stands still: the first call at a new moment only notes it)
const shotAt = (dm, rig, clock) => { dm.update(rig, clock, true); dm.update(rig, clock, true); };
const settle = (dm, rig, clock) => { for (let i = 0; i < 20000; i++) { dm.update(rig, clock, false); if (!dm.busy) return i + 1; } return -1; };
const near = (a, b, e) => Math.abs(a - b) <= e;

// ---- 1. every shape and value where it should be ------------------------------------------------
{
  const sc = new Scars(); sc.setWorld('test');
  const dm = new DamageMap(null, sc, flatHs); dm.setWorld(world, flatHs);
  const rig = rigAt(0, 0);
  const up = G(0, 0).map((x) => x / Math.hypot(...G(0, 0)));
  const east = frame0.e;
  sc.mark({ shape: 'disc', at: G(-300, 300), r: 40, burn: 1, heat: 1, cool: 100, edge: 0 });
  sc.mark({ shape: 'ring', at: G(300, 300), r0: 30, r1: 60, gone: 1, edge: 0 });
  sc.mark({ shape: 'capsule', a: G(-600, -300), b: G(-200, -300), r: 10, cut: 3.5, edge: 0 });
  sc.mark({ shape: 'cone', at: G(300, -300), dir: east, reach: 100, half: 0.3, press: { mode: 'out', amount: 1 }, edge: 0 });
  sc.mark({ shape: 'lattice', at: G(0, -700), r: 100, spacing: 20, width: 4, angle: 0, gone: 1, edge: 0 });
  sc.mark({ shape: 'disc', at: G(-300, -700), r: 60, lean: { mode: 'in', amount: 0.8 }, edge: 0 });
  sc.mark({ shape: 'disc', at: G(300, -700), r: 60, lean: { mode: 'along', dir: frame0.n, amount: 1 }, edge: 0 });
  sc.mark({ shape: 'disc', at: G(600, -700), r: 60, lean: { mode: 'swirl', amount: 1 }, edge: 0 });
  // (a cut plane 6 m over this level ground: everything above it off)
  const pc = G(600, 300), lc = Math.hypot(...pc), nrm = pc.map((x) => x / lc);
  sc.mark({ shape: 'disc', at: pc, r: 50, cutPlane: { n: nrm, d: lc + 6 }, edge: 0 });
  sc.clock = 10; shotAt(dm, rig, 10);
  const s = (e, n) => dm.sample(G(e, n), {});
  const bad = [];
  const want = (what, ok) => { if (!ok) bad.push(what); };
  let o = s(-300, 300); want('disc burns inside', o.burn > 0.98 && near(o.heat, 0.81, 0.01));
  o = s(-300, 350); want('disc: nothing outside', o.burn === 0 && o.heat === 0);
  o = s(345, 300); want('ring: gone in the band', o.gone > 0.98); o = s(300, 300); want('ring: not in its middle', o.gone === 0); o = s(300, 375); want('ring: not outside', o.gone === 0);
  o = s(-400, -300); want('strip: cut at 3.5 m along it', o.cut > 3.3 && o.cut < 3.7); o = s(-400, -320); want('strip: not beside it', o.cut === -1); o = s(-150, -300); want('strip: not past its end', o.cut === -1);
  o = s(360, -310); want('cone: pressed outward along it', o.press > 0.98 && o.leanE > 0.95); o = s(360, -360); want('cone: not outside its angle', o.press === 0); o = s(240, -300); want('cone: not behind', o.press === 0);
  // (a gash 4 m wide is two texels: read between texels it is most of the way gone)
  o = s(0, -700); want('lattice: gone on a crossing', o.gone > 0.98); o = s(10, -690); want('lattice: not between its gashes', o.gone === 0); o = s(10, -700); want('lattice: gone along a gash', o.gone > 0.75);
  o = s(-260, -700); want('lean in: toward the middle', o.lean > 0.78 && o.leanE < -0.95);
  o = s(330, -690); want('lean along: northward', o.lean > 0.98 && o.leanN > 0.95);
  o = s(640, -700); want('lean swirl: round the middle', o.lean > 0.98 && o.leanN > 0.9);
  o = s(600, 300); want('cut plane: 6 m over the ground', near(o.cut, 6, 0.3));
  o = s(0, 0); want('blank between the marks', o.burn === 0 && o.gone === 0 && o.cut === -1 && o.lean === 0 && o.press === 0);
  // (and the twin of the raster: sample against truth away from the edges)
  let worst = 0;
  for (const [e, n] of [[-300, 300], [-290, 310], [345, 300], [-400, -300], [360, -310], [0, -700], [-260, -700], [330, -690], [640, -700], [600, 300]]) {
    const a = s(e, n), b = dm.truth(G(e, n), {});
    for (const k of ['burn', 'gone', 'heat', 'lean', 'press']) worst = Math.max(worst, Math.abs(a[k] - b[k]));
    if (a.cut >= 0 || b.cut >= 0) worst = Math.max(worst, Math.abs(a.cut - b.cut) / 10);
  }
  want('the map is the marks\' own answer', worst < 0.02);
  check(!bad.length, '1. every shape and value is drawn where it should be, nothing outside', bad.join('; ') || `sample against truth within ${worst.toFixed(3)}`);
}

// ---- 2. a fire grows downwind, burns at its front, char behind, none on water ----------------------
{
  const sc = new Scars(); sc.setWorld('test');
  const dm = new DamageMap(null, sc, flatHs); dm.setWorld(world, flatHs);
  const X0 = 2600, rig = rigAt(X0, 0);
  sc.clock = 0;
  sc.ignite({ at: G(X0, 0), r0: 3, speed: 2, max: 300, wind: frame0.e, burnFor: 20 });     // wind to the east: toward the lake from 3 km
  const run = (t) => { sc.update(t); shotAt(dm, rig, t); };
  run(30);
  const reach = (dir) => { let r = 0; for (let x = 0; x < 600; x += 2) { const o = dm.sample(G(X0 + dir[0] * x, dir[1] * x), {}); if (o.burn > 0.5) r = x; } return r; };
  const down = reach([1, 0]), upw = reach([-1, 0]), side = reach([0, 1]);
  const front = dm.sample(G(X0 + down - 3, 0), {}), mid = dm.sample(G(X0, 0), {});
  run(140);
  const downL = reach([1, 0]), upL = reach([-1, 0]);
  const lake = dm.sample(G(3100, 0), {}), shore = dm.sample(G(2950, 0), {});
  const ok = down > upw + 10 && down > side && front.heat > 0.6 && mid.heat < 0.05 && mid.burn > 0.98 && downL > down && upL > upw && lake.burn === 0 && lake.heat === 0 && shore.burn > 0.9;
  check(ok, '2. a fire grows downwind, burns at its front, is char behind and stops at the water', `at 30 s downwind ${down} m, upwind ${upw} m, across ${side} m; the front's heat ${front.heat.toFixed(2)}, the middle's ${mid.heat.toFixed(2)}; at 140 s ${downL} / ${upL} m, on the lake ${lake.burn.toFixed(2)}, on its shore ${shore.burn.toFixed(2)}`);
}

// ---- 3. a healing mark fades and is gone ------------------------------------------------------------
{
  const sc = new Scars(); sc.setWorld('test');
  const dm = new DamageMap(null, sc, flatHs); dm.setWorld(world, flatHs);
  const rig = rigAt(0, 0);
  sc.clock = 0;
  sc.mark({ shape: 'disc', at: G(50, 50), r: 30, press: { mode: 'out', amount: 1 }, heal: 20, edge: 1 });
  const at = (t) => { sc.update(t); settle(dm, rig, t); return dm.sample(G(60, 50), {}).press; };
  const a = at(1), b = at(10), c = at(19), d = at(21);
  check(a > 0.9 && near(b, 0.5, 0.06) && c < 0.1 && d === 0 && !dm.drawnAny, '3. a healing mark fades over its time and is gone, its texels blank', `pressed ${a.toFixed(2)}, ${b.toFixed(2)}, ${c.toFixed(2)}, ${d.toFixed(2)} at 1, 10, 19, 21 s`);
  // (and a press that rises again over its own time, the mark itself kept: drawn again as it does,
  // also when a frame steps past its end)
  const sc2 = new Scars(); sc2.setWorld('test');
  const dm2 = new DamageMap(null, sc2, flatHs); dm2.setWorld(world, flatHs);
  sc2.clock = 0;
  sc2.mark({ shape: 'cone', at: G(0, 0), dir: frame0.e, reach: 120, half: 0.5, press: { mode: 'along', dir: frame0.e, amount: 0.9, heal: 20 }, edge: 1 });
  const at2 = (t) => { sc2.update(t); settle(dm2, rig, t); return [dm2.sample(G(60, 0), {}).press, dm2.truth(G(60, 0), {}).press]; };
  const got = [1, 5, 10, 25].map(at2), apart = Math.max(...got.map(([m, tr]) => Math.abs(m - tr)));
  check(apart < 0.05 && got[3][0] === 0 && !dm2.drawnAny, '3b. a press that rises again over its own time (press.heal, the mark kept) is drawn again as it rises, and is gone',
    `the map against the marks' own answer at 1, 5, 10, 25 s: ${got.map(([m, tr]) => `${m.toFixed(2)}/${tr.toFixed(2)}`).join(', ')}`);
}

// ---- 4 and 8. travel keeps what is drawn; the uploads ---------------------------------------------------
function fakeRenderer() {
  const S = DAMAGE.SIZE, gpu = new Uint8Array(S * S * 4), log = { calls: 0, outside: 0, rowLeft: false, inUpdate: false, bad: 0, bytes: 0, clears: 0 };
  let rowLength = 0, fb = null, scissorOn = false, box = [0, 0, S, S];
  const gl = { TEXTURE_2D: 1, RGBA8: 2, RGBA: 3, UNSIGNED_BYTE: 4, LINEAR: 5, CLAMP_TO_EDGE: 6, TEXTURE_MIN_FILTER: 7, TEXTURE_MAG_FILTER: 8, TEXTURE_WRAP_S: 9, TEXTURE_WRAP_T: 10, UNPACK_FLIP_Y_WEBGL: 11, UNPACK_PREMULTIPLY_ALPHA_WEBGL: 12, UNPACK_ALIGNMENT: 13, UNPACK_ROW_LENGTH: 14,
    FRAMEBUFFER: 15, COLOR_ATTACHMENT0: 16, COLOR: 17,
    createTexture: () => ({ gl: true }), texStorage2D() {}, texParameteri() {},
    createFramebuffer: () => ({ fb: true }), framebufferTexture2D() {}, deleteFramebuffer() {},
    texSubImage2D(t, l, x, y, w, h, f, ty, data, off) {
      log.calls++; log.bytes += w * h * 4; if (!log.inUpdate) log.outside++;
      if (x < 0 || y < 0 || x + w > S || y + h > S) { log.bad++; return; }
      const rl = rowLength || w;
      for (let r = 0; r < h; r++) gpu.set(data.subarray(off + r * rl * 4, off + r * rl * 4 + w * 4), ((y + r) * S + x) * 4);
    },
    // (a clear of the texture through a framebuffer of its own, within the scissor's box)
    clearBufferfv(buf, i, v) {
      log.clears++; if (!log.inUpdate) log.outside++;
      if (!fb || buf !== gl.COLOR || i !== 0) { log.bad++; return; }
      const [x0, y0, w, h] = scissorOn ? box : [0, 0, S, S], b = v.map((c) => Math.round(c * 255));
      for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) { const o = (y * S + x) * 4; gpu[o] = b[0]; gpu[o + 1] = b[1]; gpu[o + 2] = b[2]; gpu[o + 3] = b[3]; }
    } };
  const state = { bindTexture() {}, unbindTexture() {}, pixelStorei(n, v) { if (n === gl.UNPACK_ROW_LENGTH) rowLength = v; },
    bindFramebuffer(t, f) { fb = f; }, setScissorTest(on) { scissorOn = on; }, scissor(v) { box = [v.x, v.y, v.z, v.w]; }, buffers: { color: { setMask() {} } } };
  return { gpu, log, renderer: { getContext: () => gl, state, getRenderTarget: () => null, setRenderTarget() { fb = null; scissorOn = false; } }, rowLength: () => rowLength };
}
{
  const sc = new Scars(); sc.setWorld('test');
  const fr = fakeRenderer();
  const dm = new DamageMap(fr.renderer, sc, flatHs); dm.setWorld(world, flatHs);
  const upd = (rig, t) => { fr.log.inUpdate = true; fr.log.bytes = 0; dm.update(rig, t, false); fr.log.inUpdate = false; return fr.log.bytes; };
  // (the CPU's copy is made with the map, at start-up: not in the frame of the first mark)
  const allocated = !!(dm.wins[0].A && dm.wins[0].B && dm.wins[1].A && dm.wins[1].B);
  let rig = rigAt(0, 0);
  upd(rig, 0);
  const blankAt = () => { const S = DAMAGE.SIZE, g = fr.gpu; for (const [x, y] of [[1000, 1000], [2000, 30], [10, 2040], [1500, 1500], [3, 3], [2046, 2046]]) { const o = (y * S + x) * 4; if (x < 1024 ? g[o + 3] !== 255 || g[o] !== 0 : g[o] !== 128 || g[o + 1] !== 128 || g[o + 3] !== 0) return false; } return true; };
  const blankFirst = blankAt();
  sc.clock = 0;
  sc.mark({ shape: 'disc', at: G(200, 100), r: 120, burn: 1, lean: { mode: 'out', amount: 1 }, edge: 6 });
  sc.mark({ shape: 'capsule', a: G(-3000, -2000), b: G(2500, 1500), r: 40, gone: 1, cut: 1, edge: 8 });
  sc.mark({ shape: 'disc', at: G(-4000, 3000), r: 900, press: { mode: 'swirl', amount: 0.7 }, edge: 30 });
  // the first mark's frames: no fill of the whole texture, only the tiles drawn go up; the readers
  // are told in the first frame anything is drawn (the GPU's copy is whole: blank but for what is
  // drawn, and the same as the CPU's)
  const same = () => { const a = dm.pixels(); for (let i = 0; i < a.length; i++) if (a[i] !== fr.gpu[i]) return false; return true; };
  let firstBytes = 0, firstTold = -1, firstSame = false;
  for (let i = 0; i < 5000; i++) {
    firstBytes = Math.max(firstBytes, upd(rig, 1));
    if (firstTold < 0 && dm.drawnAny) { firstTold = DAMAGE_UNIFORMS.uDmgO.value.w; firstSame = same(); }
    if (!dm.busy) break;
  }
  const told = DAMAGE_UNIFORMS.uDmgO.value.w;
  // travel: a step of the fine window, of the wide one, back, then far enough for a new plane, and back
  const route = [[700, 0], [700, 900], [-300, 1600], [5200, 1600], [5200, -4400], [0, 0], [48000, 0], [3000, 2000], [0, 0]];
  let sameAll = true, gpuSame = true, where = '';
  for (const [e, n] of route) {
    rig = rigAt(e, n);
    upd(rig, 1); for (let i = 0; i < 20000 && dm.busy; i++) upd(rig, 1);
    // the same map drawn afresh here
    const sc2 = new Scars(); sc2.setWorld('test'); for (const m of sc.marks) sc2.mark({ ...m });
    const dm2 = new DamageMap(null, sc2, flatHs); dm2.setWorld(world, flatHs);
    dm2.planeSet = true; dm2.U = dm.U.slice(); dm2.E = dm.E.slice(); dm2.N = dm.N.slice();
    // (the same windows, and the same wrap of their storage)
    for (let k = 0; k < 2; k++) { dm2.wins[k].cx = dm.wins[k].cx; dm2.wins[k].cy = dm.wins[k].cy; dm2.wins[k].rx = dm.wins[k].rx; dm2.wins[k].ry = dm.wins[k].ry; }
    dm2._alloc(); dm2._allDirty(); sc2.takeDirty(); shotAt(dm2, rig, 1);
    const a = dm.pixels(), b = dm2.pixels();
    let diff = 0; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) diff++;
    if (diff) { sameAll = false; where += ` ${e},${n}: ${diff} bytes`; }
    let gd = 0; for (let i = 0; i < a.length; i++) if (a[i] !== fr.gpu[i]) gd++;
    if (gd) { gpuSame = false; where += ` gpu ${e},${n}: ${gd} bytes`; }
  }
  check(sameAll, '4. travel keeps what is drawn: after every move of the windows and a new plane the map is the map drawn afresh', where.trim() || `${route.length} stops, the fine and the wide window moved, the plane chosen again`);
  // and a frame with no change uploads nothing
  const c0 = fr.log.calls; upd(rig, 1); const idle = fr.log.calls - c0;
  check(allocated && blankFirst && fr.log.outside === 0 && fr.log.bad === 0 && fr.rowLength() === 0 && gpuSame && firstTold === 1 && firstSame && told === 1 && idle === 0 && firstBytes <= 1.5e6,
    '8. uploads only between frames, the texture blanked on the GPU before anything is read, nothing sent whole at the first mark (the readers told as soon as anything is drawn), the GPU\'s copy the CPU\'s after any travel, nothing when nothing changed',
    `the CPU's copy made at start ${allocated}, the GPU's blank first ${blankFirst} (${fr.log.clears} clears), outside update ${fr.log.outside}, wrong calls ${fr.log.bad}, row length left ${fr.rowLength()}, GPU = CPU ${gpuSame}; the most a frame of the first drawing sent ${(firstBytes / 1e6).toFixed(2)} MB; in the first frame anything was drawn the readers told ${firstTold}, GPU = CPU ${firstSame}; an idle frame's uploads ${idle}`);
}

// ---- 4c. the windows moving over a great mark, and the plane chosen again over it: nothing that was ---
// read goes from the picture, not for a frame (the fine window's tiles that come in read what the
// wide one held there; the wide window is carried over to a new plane), while play's budget draws
{
  const sc = new Scars(); sc.setWorld('test');
  const dm = new DamageMap(null, sc, flatHs); dm.setWorld(world, flatHs);
  // (every texel worked out by itself, and a fifth of the budget: as slow as a phone is, where
  // what comes in is drawn over several frames)
  dm.fast = false; dm.budget = DAMAGE_DRAW.BUDGET_MS / 5;
  sc.clock = 0;
  sc.mark({ shape: 'disc', at: G(1000, 0), r: 3000, burn: 1, gone: 0.6, edge: 20 });
  let rig = rigAt(0, 0, 1500);
  settle(dm, rig, 1);
  // flying east 20 m a frame for 1.5 km, the map drawn in play's budget: places 0.3 to 1.6 km ahead
  // (those 0.96 to 1 km ahead in the tiles that have just come into the fine window)
  const ahead = [[700, 150], [900, -200], [960, 0], [990, 300], [1005, -400], [1300, 150], [1550, 0], [1550, 400], [300, -900]];
  let worst = 1, where = '', moves = 0, fine0 = dm.plane.fine[0];
  for (let e = 0; e <= 1500; e += 20) {
    rig = rigAt(e, 0, 1500); dm.update(rig, 1, false);
    if (dm.plane.fine[0] !== fine0) { moves++; fine0 = dm.plane.fine[0]; }
    for (const [pe, pn] of ahead) { const b = dm.sample(G(e + pe, pn), {}).burn; if (b < worst) { worst = b; where = `${e + pe}, ${pn} with the traveller at ${e}`; } }
  }
  check(worst > 0.95 && moves >= 2, '4c. the fine window moving over a great mark: the tiles that come in read what was there, never blank', `${moves} moves, the least burnt read ${worst.toFixed(2)}${where ? ` at ${where}` : ''}`);
  // the plane chosen again with the mark under the traveller: the first frame after it
  const sc2 = new Scars(); sc2.setWorld('test');
  const dm2 = new DamageMap(null, sc2, flatHs); dm2.setWorld(world, flatHs); dm2.fast = false;
  // (the plane chosen 40 km back, where a small mark was made)
  sc2.mark({ shape: 'disc', at: G(-40500, 0), r: 5, burn: 1 });
  settle(dm2, rigAt(-40500, 0, 300), 1);
  const P0 = dm2.plane.U.slice();
  sc2.clock = 1;
  sc2.mark({ shape: 'disc', at: G(500, 0), r: 2500, burn: 1, lean: { mode: 'out', amount: 1 }, edge: 20 });
  settle(dm2, rigAt(-300, 0, 300), 1);
  // (the traveller goes on east over the mark, 15 m a frame: the new plane is made over some frames
  // and put in force; every frame until 30 after that, the mark must be all there)
  const probes = [[300, 0], [500, 300], [1800, 0], [-1400, 600], [500, -2200], [2400, 0]];
  let frames = 0, inForce = -1, lost = 0, lostAt = '', told = true, e = 300;
  for (; frames < 2000 && (inForce < 0 || frames < inForce + 30); frames++, e += 15) {
    dm2.update(rigAt(e, 0, 300), 1, false);
    if (inForce < 0 && Math.hypot(dm2.plane.U[0] - P0[0], dm2.plane.U[1] - P0[1], dm2.plane.U[2] - P0[2]) > 1e-3) inForce = frames;
    told = told && DAMAGE_UNIFORMS.uDmgO.value.w === 1;
    for (const [pe, pn] of probes) { const o = dm2.sample(G(pe, pn), {}); if (o.burn < 0.95 || o.lean < 0.95) { lost++; if (!lostAt) lostAt = `${pe}, ${pn} at frame ${frames} (${inForce < 0 ? 'before' : 'after'} the new plane: burn ${o.burn.toFixed(2)})`; } }
  }
  check(inForce >= 0 && lost === 0 && told, '4c. the plane chosen again over a mark: made over some frames while the old one is read, and the mark all there in every frame', `the new plane in force after ${inForce} frames; ${lost} places read without the mark${lostAt ? ` (first ${lostAt})` : ''}; uDmgO.w 1 throughout ${told}`);
  // and settled, it is the map drawn afresh (the carried picture only stood in)
  const at3 = rigAt(e, 0, 300);
  settle(dm2, at3, 1);
  const sc3 = new Scars(); sc3.setWorld('test'); for (const m of sc2.marks) sc3.mark({ ...m });
  const dm3 = new DamageMap(null, sc3, flatHs); dm3.setWorld(world, flatHs);
  dm3.planeSet = true; dm3.U = dm2.U.slice(); dm3.E = dm2.E.slice(); dm3.N = dm2.N.slice();
  for (let k = 0; k < 2; k++) Object.assign(dm3.wins[k], { cx: dm2.wins[k].cx, cy: dm2.wins[k].cy, rx: dm2.wins[k].rx, ry: dm2.wins[k].ry });
  dm3._alloc(); dm3._allDirty(); sc3.takeDirty(); shotAt(dm3, at3, 1);
  const a = dm2.pixels(), b = dm3.pixels(); let diff = 0; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) diff++;
  check(diff === 0, '4c. ... and once drawn, the map after the new plane is the map drawn afresh', `${diff} bytes apart`);
  // a strip under the traveller all the way: the new plane is put in force at REPLANE_HARD however
  // much the fine window holds, and the strip is there in every frame (read from the wide window
  // while the fine one is filled again)
  const sc4 = new Scars(); sc4.setWorld('test');
  const dm4 = new DamageMap(null, sc4, flatHs); dm4.setWorld(world, flatHs);
  sc4.mark({ shape: 'disc', at: G(-40500, 0), r: 5, burn: 1 });
  settle(dm4, rigAt(-40500, 0, 300), 1);
  const Q0 = dm4.plane.U.slice();
  sc4.mark({ shape: 'capsule', a: G(-2000, 0), b: G(26000, 0), r: 30, gone: 1, edge: 3 });
  settle(dm4, rigAt(-300, 0, 300), 1);
  let hard = -1, lost4 = 0, lost4At = '';
  for (let f = 0, x = -300; f < 600 && (hard < 0 || f < hard + 40); f++, x += 60) {
    dm4.update(rigAt(x, 0, 300), 1, false);
    if (hard < 0 && Math.hypot(dm4.plane.U[0] - Q0[0], dm4.plane.U[1] - Q0[1], dm4.plane.U[2] - Q0[2]) > 1e-3) hard = f;
    for (const d of [-600, -150, 0, 200, 900]) { const o = dm4.sample(G(x + d, 0), {}); if (o.gone < 0.9) { lost4++; if (!lost4At) lost4At = `${d} m from the traveller at frame ${f}: gone ${o.gone.toFixed(2)}`; } }
  }
  const away = hard >= 0 ? (40500 - 300 + hard * 60) / 1000 : 0;
  check(hard >= 0 && away < DAMAGE_DRAW.REPLANE_HARD / 1000 + 4 && lost4 === 0, '4c. a strip under the traveller all the way: the new plane in force by REPLANE_HARD, the strip there in every frame',
    `in force after ${hard} frames, some ${away.toFixed(1)} km from the old plane's point; ${lost4} places on the strip read without it${lost4At ? ` (first ${lost4At})` : ''}`);
}

// ---- 4d. the wide window ahead: it keeps up with the traveller, its rim fades, and no band of ----------
// kilometres changes at once (a forest laid flat 6 km round, flown toward from 14 km)
{
  const sc = new Scars(); sc.setWorld('test');
  const dm = new DamageMap(null, sc, flatHs); dm.setWorld(world, flatHs);
  sc.clock = 0;
  sc.mark({ shape: 'disc', at: G(0, 0), r: 6000, lean: { mode: 'out', amount: 1 }, edge: 40 });
  let prev = null, flips = 0, flipAt = '', reach = Infinity;
  for (let e = -14000; e <= -2000; e += 100) {
    const rig = rigAt(e, 0, 2000);
    settle(dm, rig, 1);
    // the lean read every 100 m along the way, at places fixed to the ground
    const now = new Map();
    for (let x = Math.ceil(e / 100) * 100; x <= e + 9000; x += 100) now.set(x, dm.sample(G(x, 0), {}).lean);
    if (prev) for (const [x, v] of now) if (prev.has(x) && Math.abs(v - prev.get(x)) > 0.5) { flips++; if (!flipAt) flipAt = `${x} m with the traveller at ${e} m`; }
    // how far ahead the forest is seen laid flat, where it is (the disc from -5.9 km)
    let first = Infinity; for (const [x, v] of now) if (x > -5900 && x < 5900 && v < 0.9) { first = x - e; break; }
    if (e + 6500 < 5900) reach = Math.min(reach, first);
    prev = now;
  }
  check(flips === 0 && reach >= 6400, '4d. the wide window ahead: the marks seen 6.4 km ahead and more, its rim fading, no place changing at once as it moves',
    `places that changed by more than half from one 100 m step to the next: ${flips}${flipAt ? ` (first ${flipAt})` : ''}; laid flat seen to ${Number.isFinite(reach) ? (reach / 1000).toFixed(1) : 'the end'} km ahead at the least`);
}

// ---- 8b. a window moving uploads only what comes in (its storage wraps round: nothing kept is sent again) ---
{
  const sc = new Scars(); sc.setWorld('test');
  const fr = fakeRenderer();
  const dm = new DamageMap(fr.renderer, sc, flatHs); dm.setWorld(world, flatHs);
  const upd = (rig, t) => { fr.log.inUpdate = true; fr.log.bytes = 0; dm.update(rig, t, false); fr.log.inUpdate = false; return fr.log.bytes; };
  sc.clock = 0;
  // (the plane chosen 40 km back, where a small mark was made: the flight below crosses the place
  // where it is chosen again)
  sc.mark({ shape: 'disc', at: G(-40500, 0), r: 5, burn: 1 });
  upd(rigAt(-40500, 0, 300), 1); for (let i = 0; i < 20000 && dm.busy; i++) upd(rigAt(-40500, 0, 300), 1);
  const P0 = dm.plane.U.slice();
  // (laid over outward: the way things lie differs texel by texel, so what comes in differs from what went)
  sc.mark({ shape: 'disc', at: G(500, 500), r: 6000, burn: 0.8, lean: { mode: 'out', amount: 1 }, edge: 40 });
  let rig = rigAt(-1000, 0, 1500);
  upd(rig, 1); for (let i = 0; i < 20000 && dm.busy; i++) upd(rig, 1);
  let most = 0, moves = 0, fine0 = dm.plane.fine[0], wide0 = dm.plane.wide[0], wideMoves = 0, commit = -1, frame = 0;
  for (let e = -1000; e <= 9000; e += 50, frame++) {
    rig = rigAt(e, e * 0.3, 1500);
    const bytes = upd(rig, 1);
    if (commit < 0 && Math.hypot(dm.plane.U[0] - P0[0], dm.plane.U[1] - P0[1], dm.plane.U[2] - P0[2]) > 1e-3) { commit = bytes; fine0 = dm.plane.fine[0]; wide0 = dm.plane.wide[0]; continue; }
    most = Math.max(most, bytes);
    if (dm.plane.fine[0] !== fine0) { moves++; fine0 = dm.plane.fine[0]; }
    if (dm.plane.wide[0] !== wide0) { wideMoves++; wide0 = dm.plane.wide[0]; }
  }
  for (let i = 0; i < 20000 && dm.busy; i++) upd(rig, 1);
  const a = dm.pixels(); let gd = 0; for (let i = 0; i < a.length; i++) if (a[i] !== fr.gpu[i]) gd++;
  check(moves > 3 && wideMoves > 0 && most <= 1.5e6 && gd === 0 && commit >= 0, '8b. flying over a great mark, a frame uploads at most 1.5 MB: the windows move without sending what they keep (the frame a new plane is put in force aside)',
    `${moves} moves of the fine window, ${wideMoves} of the wide one; the most a frame sent ${(most / 1e6).toFixed(2)} MB; the new plane put in force with ${(commit / 1e6).toFixed(2)} MB (the wide window where anything is drawn); GPU = CPU after: ${gd === 0}`);
}

// ---- 4b. a tile worked out once is what its texels would each have given ---------------------------------
{
  const draw = (fast) => {
    const sc = new Scars(); sc.setWorld('test');
    const dm = new DamageMap(null, sc, flatHs); dm.setWorld(world, flatHs); dm.fast = fast;
    sc.clock = 0;
    sc.mark({ shape: 'disc', at: G(300, 200), r: 2500, burn: 0.7, heat: 0.8, cool: 40, cut: 9, edge: 25 });
    sc.mark({ shape: 'disc', at: G(-1500, 900), r: 3000, lean: { mode: 'out', amount: 1 }, press: { mode: 'swirl', amount: 0.6 }, edge: 30 });
    sc.mark({ shape: 'ring', at: G(2000, -2500), r0: 400, r1: 1800, gone: 1, lean: { mode: 'in', amount: 0.7 }, edge: 15 });
    sc.mark({ shape: 'disc', at: G(-500, -500), r: 900, press: { mode: 'along', dir: frame0.n, amount: 1 }, gone: 0.3, edge: 10 });
    sc.mark({ shape: 'capsule', a: G(-3000, 0), b: G(3000, 400), r: 30, cut: 2, edge: 4 });
    shotAt(dm, rigAt(0, 0), 3);
    return { px: dm.pixels(), uni: dm.stats.uniform };
  };
  const a = draw(true), b = draw(false);
  let diff = 0; for (let i = 0; i < a.px.length; i++) if (a.px[i] !== b.px[i]) diff++;
  check(diff === 0 && a.uni > 100, '4b. a tile worked out once is byte for byte what its texels would each have given', `${a.uni} tiles worked out once, ${diff} bytes apart`);
}

// ---- 5. the GLSL reader against the JS twin --------------------------------------------------------
{
  const sc = new Scars(); sc.setWorld('test');
  const dm = new DamageMap(null, sc, flatHs); dm.setWorld(world, flatHs);
  const rig = rigAt(300, -200);
  sc.clock = 0;
  sc.mark({ shape: 'disc', at: G(100, 0), r: 300, burn: 0.7, heat: 0.5, cool: 50, lean: { mode: 'out', amount: 0.9 }, edge: 20 });
  sc.mark({ shape: 'disc', at: G(-2500, 3000), r: 2500, gone: 0.6, press: { mode: 'swirl', amount: 1 }, cut: 12, edge: 60 });
  sc.mark({ shape: 'capsule', a: G(-200, -500), b: G(800, 400), r: 15, cut: 2, edge: 3 });
  // (the plane chosen 1.1 km away: both windows have moved since, their storage wrapped round)
  shotAt(dm, rigAt(-450, 700), 2);
  shotAt(dm, rig, 2);
  // (and a mark across each window's seam, laid over outward: what it holds changes texel by texel there)
  for (const w of dm.wins) {
    const span = DAMAGE.WIN * w.step, ex = (DAMAGE.WIN - w.rx * DAMAGE_DRAW.TILE) % DAMAGE.WIN, ey = (DAMAGE.WIN - w.ry * DAMAGE_DRAW.TILE) % DAMAGE.WIN;
    const pl = dm.plane, x = w.cx - span / 2 + ex * w.step, y = w.cy - span / 2 + ey * w.step;
    const at = [0, 1, 2].map((k) => pl.P0[k] + x * pl.E[k] + y * pl.N[k]), l = Math.hypot(...at);
    sc.mark({ shape: 'disc', at: at.map((v) => v / l * (R + 200)), r: 30 * w.step, burn: 0.5, lean: { mode: 'out', amount: 1 }, press: { mode: 'swirl', amount: 0.8 }, edge: 4 * w.step });
  }
  shotAt(dm, rig, 3);
  let text = DAMAGE_GLSL;
  if (brk === 'reader') text = text.replace('vec2 i0 = base + mod(i, 1024.0) + 0.5', 'vec2 i0 = base + mod(i + 1.0, 1024.0) + 0.5');
  if (text === DAMAGE_GLSL && brk === 'reader') throw new Error('--break reader: the reader has changed, teach the test');
  const u = DAMAGE_UNIFORMS, v4 = (v) => [v.x, v.y, v.z, v.w];
  const g = runGlsl(text, { tDamage: sampler2D(dm.pixels(), DAMAGE.SIZE, DAMAGE.SIZE, 4, { wrapS: 'clamp', wrapT: 'clamp' }), uDmgO: v4(u.uDmgO.value), uDmgE: v4(u.uDmgE.value), uDmgN: v4(u.uDmgN.value), uDmgW: v4(u.uDmgW.value) });
  let worst = 0, cutWorst = 0, n = 0, outside = true;
  const cam = [rig.pos.x, rig.pos.y, rig.pos.z];
  for (let i = 0; i < 400; i++) {
    const r = (i % 2 ? 900 : 7000) * Math.sqrt(((i * 0.618034) % 1)), a = i * 2.39996;
    const p = G(300 + r * Math.cos(a), -200 + r * Math.sin(a)), rel = [p[0] - cam[0], p[1] - cam[1], p[2] - cam[2]];
    const A = g.fn.dmgA(rel), B = g.fn.dmgB(rel), o = dm.sample(p, {});
    worst = Math.max(worst, Math.abs(A[0] - o.burn), Math.abs(A[1] - o.gone), Math.abs(A[2] - o.heat), Math.abs(B[0] - o.leanE), Math.abs(B[1] - o.leanN), Math.abs(B[2] - o.lean), Math.abs(B[3] - o.press));
    if (A[3] >= 0 || o.cut >= 0) cutWorst = Math.max(cutWorst, Math.abs(A[3] - o.cut));
    n++;
  }
  // (and across the seams where each window's storage wraps round: places a texel either side, both ways)
  let seams = 0;
  for (const w of dm.wins) {
    const ex = (DAMAGE.WIN - w.rx * DAMAGE_DRAW.TILE) % DAMAGE.WIN, ey = (DAMAGE.WIN - w.ry * DAMAGE_DRAW.TILE) % DAMAGE.WIN;
    if (!ex && !ey) continue;
    const span = DAMAGE.WIN * w.step, x0 = w.cx - span / 2, y0 = w.cy - span / 2;
    for (const d of [-1.5, -1, -0.6, -0.5, -0.2, 0, 0.3, 0.5, 0.9, 1.4]) for (const q of [0.3, 0.45, 0.62]) {
      for (const [px, py] of [[x0 + (ex + d) * w.step, y0 + q * span], [x0 + q * span, y0 + (ey + d) * w.step]]) {
        // (the place at those coordinates of the map's plane itself)
        const pl = dm.plane, p = [0, 1, 2].map((k) => pl.P0[k] + px * pl.E[k] + py * pl.N[k]), rel = [p[0] - cam[0], p[1] - cam[1], p[2] - cam[2]];
        const A = g.fn.dmgA(rel), B = g.fn.dmgB(rel), o = dm.sample(p, {});
        worst = Math.max(worst, Math.abs(A[0] - o.burn), Math.abs(A[1] - o.gone), Math.abs(A[2] - o.heat), Math.abs(B[0] - o.leanE), Math.abs(B[1] - o.leanN), Math.abs(B[2] - o.lean), Math.abs(B[3] - o.press));
        if (A[3] >= 0 || o.cut >= 0) cutWorst = Math.max(cutWorst, Math.abs(A[3] - o.cut));
        seams++;
      }
    }
  }
  // (and outside both windows: nothing)
  { const p = G(300, 12000), rel = [p[0] - cam[0], p[1] - cam[1], p[2] - cam[2]], A = g.fn.dmgA(rel); outside = A[0] === 0 && A[3] === -1 && dm.sample(p, {}).cut === -1; }
  check(worst < 0.01 && cutWorst < 0.5 && outside && seams > 0, '5. the GLSL reader (dmgA, dmgB) answers what the JS twin answers, in both windows, across their storage\'s seams and outside them', `${n} places and ${seams} across the seams: values within ${worst.toFixed(4)}, cut heights within ${cutWorst.toFixed(3)} m`);
}

// ---- 6. on Haven's hills, far from the plane's point ---------------------------------------------------
let haven = null;
try { haven = await (await imp('scripts/lib/loadWorld.mjs')).loadWorld('haven'); } catch (e) { check(false, '6. Haven loads', e.message); }
if (haven) {
  const { world: hw, hs } = haven, s = hw.scene.start, f = frameAt(s.lat, s.lon);
  const sc = new Scars(); sc.setWorld('haven');
  const dm = new DamageMap(null, sc, hs); dm.setWorld(hw, hs);
  const Gh = (e, n) => ground(hs, f, e, n);
  sc.clock = 0;
  sc.mark({ shape: 'disc', at: Gh(0, 0), r: 150, burn: 1, edge: 0 });
  sc.mark({ shape: 'disc', at: Gh(-2500, 1500), r: 1200, gone: 1, edge: 0 });
  // (the plane chosen 30 km away, then the traveller comes to the marks: 7 degrees between the plane's vertical and the place's)
  shotAt(dm, rigAt(-30000, 0, 200, f, hs), 1);
  const P0 = dm.plane.U;
  const rig = rigAt(0, 0, 200, f, hs);
  shotAt(dm, rig, 1);
  const away = Math.hypot(P0[0] - f.u[0], P0[1] - f.u[1], P0[2] - f.u[2]) * hw.radius;
  let wrong = 0, n = 0, h0 = hs.height(f.u[0], f.u[1], f.u[2], 1);
  for (let i = 0; i < 300; i++) {
    const a = i * 2.39996, r = i % 2 ? 150 + 12 * Math.sin(i * 1.7) : 1200 + 40 * Math.sin(i * 1.3);
    const e = i % 2 ? r * Math.cos(a) : -2500 + r * Math.cos(a), nn = i % 2 ? r * Math.sin(a) : 1500 + r * Math.sin(a);
    const p = Gh(e, nn), A = dm.sample(p, {}), B = dm.truth(p, {});
    const k = i % 2 ? 'burn' : 'gone';
    // (beyond a texel or two of the edge the map must say what the marks say)
    if (Math.abs(r - (i % 2 ? 150 : 1200)) > (i % 2 ? 6 : 40) && Math.abs(A[k] - B[k]) > 0.5) wrong++;
    n++;
  }
  check(wrong === 0 && away > 29000, '6. on Haven\'s hills, 30 km from the plane\'s point, the map is the marks\' own answer at the ground', `${wrong} of ${n} places near the edges of a burn and a torn disc wrong; the ground ${h0.toFixed(0)} m over the datum, the plane's point ${(away / 1000).toFixed(1)} km away`);
}

// ---- 6b. a deformation under a mark: the map drawn again there on the new ground, and the ground asked
// again only near it (cleared whole at every cut, every tile drawn after it asked the ground again)
{
  let dug = null, asked = 0;
  const hs2 = { waterDepth: 0, height(x, y, z) { asked++; if (dug) { const l = Math.hypot(x, y, z), d = Math.hypot(x / l * R - dug[0] / Math.hypot(...dug) * R, y / l * R - dug[1] / Math.hypot(...dug) * R, z / l * R - dug[2] / Math.hypot(...dug) * R); if (d < 300) return 150; } return 200; } };
  const sc = new Scars(); sc.setWorld('test'); sc.clock = 0;
  const dm = new DamageMap(null, sc, hs2); dm.setWorld(world, hs2);
  const rig = rigAt(0, 0), X = G(400, 0), Y = G(-1500, 900), up = X.map((c) => c / Math.hypot(...X));
  // (a band whose blade is a plane 230 m over the datum: the cut's height there is the plane over the ground)
  sc.mark({ shape: 'disc', at: G(0, 0), r: 2400, cutPlane: { n: up, d: R + 230 }, edge: 4 });
  shotAt(dm, rig, 0.1);
  const before = { x: dm.sample(X).cut, y: dm.sample(Y).cut };
  dug = X; sc.deform({ kind: 'crater', at: X, radius: 300, depth: 50 });
  // (and every tile drawn again with it, as the traveller's travel or another mark's change will)
  asked = 0; dm.update(rig, 0.2, true); dm._allDirty(); dm.update(rig, 0.2, true);
  const after = { x: dm.sample(X).cut, y: dm.sample(Y).cut }, askedAgain = asked;
  // (and the same done as before this change would: every height asked again)
  asked = 0; for (const w of dm.wins) { w.gmap.clear(); w.gn = 0; } dm._allDirty(); shotAt(dm, rig, 0.3); const askedAll = asked;
  check(after.x > before.x + 30 && Math.abs(after.y - before.y) < 1 && askedAgain < 0.35 * askedAll && askedAgain > 0, '6b. a deformation under a mark: the map there on the new ground, the ground asked again only near it',
    `the cut over the crater ${before.x.toFixed(1)} -> ${after.x.toFixed(1)} m, 1.7 km off ${before.y.toFixed(1)} -> ${after.y.toFixed(1)} m; heights asked again ${askedAgain} of ${askedAll}`);
}

// ---- 7. the budget ------------------------------------------------------------------------------------
{
  const sc = new Scars(); sc.setWorld('test');
  const dm = new DamageMap(null, sc, flatHs); dm.setWorld(world, flatHs);
  const rig = rigAt(0, 0);
  sc.clock = 0;
  sc.mark({ shape: 'disc', at: G(500, 500), r: 6000, burn: 0.6, lean: { mode: 'out', amount: 1 }, edge: 40 });
  dm.update(rig, 0.1, false);
  // (the machine is shared: the frame that is late by a tile or by another program's turn is
  // not the rule; the middle frame is)
  const times = [];
  let frames = 0;
  for (; frames < 20000 && dm.busy; frames++) { const t = performance.now(); dm.update(rig, 0.1, false); times.push(performance.now() - t); }
  times.sort((a, b) => a - b);
  const worst = times[Math.floor(0.5 * (times.length - 1))] || 0;
  const sc2 = new Scars(); sc2.setWorld('test');
  const dm2 = new DamageMap(null, sc2, flatHs); dm2.setWorld(world, flatHs);
  sc2.mark({ shape: 'disc', at: G(500, 500), r: 6000, burn: 0.6, lean: { mode: 'out', amount: 1 }, edge: 40 });
  shotAt(dm2, rig, 0.1);
  // (a screenshot cast run to its age in steps: nothing drawn until the clock stands, then all of it)
  const sc3 = new Scars(); sc3.setWorld('test');
  const dm3 = new DamageMap(null, sc3, flatHs); dm3.setWorld(world, flatHs);
  sc3.mark({ shape: 'disc', at: G(0, 0), r: 300, burn: 1, heat: 1, cool: 5, edge: 10 });
  let stepsDrawn = 0, busySteps = true;
  for (let t = 0.05; t < 3; t += 0.05) { sc3.update(t); dm3.update(rig, t, true); stepsDrawn += dm3.stats.drawn; busySteps = busySteps && dm3.busy; }
  dm3.update(rig, sc3.clock, true);
  const heldOk = stepsDrawn === 0 && busySteps && !dm3.busy && dm3.drawnAny;
  check(worst < DAMAGE_DRAW.BUDGET_MS + 1 && frames > 20 && !dm2.busy && heldOk, '7. a frame\'s drawing stays within its budget; screenshot mode draws all at once', `${frames} frames to draw a mark 12 km wide, the middle one ${worst.toFixed(2)} ms (budget ${DAMAGE_DRAW.BUDGET_MS} ms); at once: busy after ${dm2.busy}; a cast's steps drew ${stepsDrawn} tiles, busy through them ${busySteps}, drawn once held ${!dm3.busy && dm3.drawnAny}`);
}
// 7c. a tile under many marks is drawn over several frames, never past the budget by more than a row
// of texels, and ends the same, byte for byte, as the map drawn at once (a clock of our own that moves
// 1 us for every texel and mark worked out: the same on any machine; a row of 32 texels under 24 marks
// is then 0.77 ms)
{
  const marks = (sc) => {
    let sd = 5; const r = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
    for (let k = 0; k < 24; k++) {
      const x = (r() - 0.5) * 1200, y = (r() - 0.5) * 1200, a = r() * Math.PI;
      if (k % 3 === 0) sc.mark({ shape: 'capsule', square: true, a: G(x, y), b: G(x + Math.cos(a) * 2500, y + Math.sin(a) * 2500), r: 150 + r() * 400, cut: 1, edge: 6 });
      else if (k % 3 === 1) sc.mark({ shape: 'lattice', at: G(x, y), r: 120 + r() * 200, spacing: 18, width: 3, angle: a, gone: 1, edge: 3 });
      else sc.mark({ shape: 'disc', at: G(x, y), r: 80 + r() * 250, gone: 1, burn: 0.3, edge: 8 });
    }
  };
  const rig = rigAt(0, 0);
  const sc1 = new Scars(); sc1.setWorld('test'); sc1.clock = 0; marks(sc1);
  const whole = new DamageMap(null, sc1, flatHs); whole.setWorld(world, flatHs); shotAt(whole, rig, 0.1);
  const sc2 = new Scars(); sc2.setWorld('test'); sc2.clock = 0; marks(sc2);
  const dm = new DamageMap(null, sc2, flatHs); dm.setWorld(world, flatHs);
  const now0 = performance.now.bind(performance); let fake = 0;
  const place = dm._place;
  dm._place = function (...a) { fake += 0.001 * Math.max(1, a[7]); return place.apply(this, a); };
  if (brk === 'slice') { const rows = dm._rows; dm._rows = function (jb, t0, b) { return rows.call(this, jb, t0, Infinity); }; }
  performance.now = () => fake;
  let worst = 0, frames = 0, sliced = 0;
  dm.update(rig, 0.1, false);
  for (; frames < 50000 && dm.busy; frames++) { const f0 = fake; dm.update(rig, 0.1, false); worst = Math.max(worst, fake - f0); if (dm._job) sliced++; }
  performance.now = now0;
  const a = whole.pixels(), b = dm.pixels(); let diff = 0; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) diff++;
  check(worst < DAMAGE_DRAW.BUDGET_MS + 32 * 24 * 0.001 + 0.05 && sliced > 0 && diff === 0, '7c. a tile under many marks is drawn over frames, never past the budget by more than a row, and ends the same as drawn at once',
    `${frames} frames, ${sliced} of them ending in a tile begun; the most a frame ${worst.toFixed(2)} ms of the clock's (budget ${DAMAGE_DRAW.BUDGET_MS}); ${diff} bytes differ from the map drawn at once`);
}

// 7b. with the frame's own time to spare (app.js spareMs) the same mark is drawn in fewer frames, each
// within the budget and the spare taken (at most SPARE_MAX); none taken under the governor's step
{
  const run = (spare, thin) => {
    const sc = new Scars(); sc.setWorld('test');
    const dm = new DamageMap(null, sc, flatHs); dm.setWorld(world, flatHs); if (thin) dm.thin(true);
    const rig = rigAt(0, 0);
    sc.clock = 0;
    sc.mark({ shape: 'disc', at: G(500, 500), r: 6000, burn: 0.6, lean: { mode: 'out', amount: 1 }, edge: 40 });
    dm.spareMs = brk === 'spare' ? 1e9 : spare; dm.update(rig, 0.1, false); const markFrame = dm.stats.budget;
    const times = []; let frames = 0;
    for (; frames < 20000 && dm.busy; frames++) { dm.spareMs = brk === 'spare' ? 1e9 : spare; const t = performance.now(); dm.update(rig, 0.1, false); times.push(performance.now() - t); }
    times.sort((a, b) => a - b);
    return { frames, mid: times[Math.floor(0.5 * (times.length - 1))] || 0, markFrame };
  };
  const plain = run(0), spare = run(4), thin = run(4, true);
  check(spare.frames < 0.6 * plain.frames && spare.mid < DAMAGE_DRAW.BUDGET_MS + 4 + 1 && thin.mid < DAMAGE_DRAW.THIN_MS + 1 && spare.markFrame === DAMAGE_DRAW.BUDGET_MS, '7b. time to spare draws a cut sooner, within the budget and the spare; none under the governor\'s step, none on the frame that made the mark',
    `${plain.frames} frames alone, ${spare.frames} with 4 ms to spare (the middle frame ${spare.mid.toFixed(2)} ms); under the step with it the middle frame ${thin.mid.toFixed(2)} ms (its budget ${DAMAGE_DRAW.THIN_MS}); the mark's own frame's budget ${spare.markFrame} ms`);
}

// ---- 9. the ground's shader on a phone ----------------------------------------------------------------
{
  const TM = await imp('src/terrain/terrainMaterial.js');
  const m = TM.makeTerrainMaterial({}, { VW: 42 });
  if (brk === 'limits') m.fragmentShader = m.fragmentShader.replace('void main() {\n  if (uPlain', 'uniform sampler2D tDamage;\nvoid main() {\n  if (tDamage == tDamage && uPlain');
  if (brk === 'canopy') m.vertexShader = m.vertexShader.replace(' * (1.0 - max(dmg.x, dmg.y));', ';');
  const b = shaderBudget(m);
  const FRAG15 = ['tTransmittance', 'tMultiScat', 'tIrradiance', 'tFroxelA', 'tFroxelB', 'tFroxelC', 'tNearShadow', 'tNormal', 'tShadow', 'tStrata', 'tDetail', 'tCloudShade', 'tAlbedo', 'tRingColour', 'tRelief'];
  const sameFrag = b.frag.textures === 15 && FRAG15.every((t) => b.frag.textureNames.includes(t)) && !/tDamage|dmgA\(|dmgB\(/.test(m.fragmentShader.replace(/\/\/.*$/gm, ''));
  check(sameFrag && b.vert.textures <= 16 && b.textures <= 32 && b.varyings <= 15 && b.frag.vectors <= 224 - 8 && b.vert.vectors <= 256,
    '9. the ground on a phone: its fragment stage reads the same fifteen textures (none new), the vertex stage <= 16, together <= 32, 15 varyings, fragment vectors with 8 to spare, vertex vectors <= 256',
    `fragment ${b.frag.textures} textures, ${b.frag.vectors} vectors; vertex ${b.vert.textures} textures, ${b.vert.vectors} vectors; together ${b.textures}; varyings ${b.varyings}`);
  // the map at the vertices, before the canopy is raised; the canopy lowered alike in both stages; no reserved word as a name
  const vs = m.vertexShader, fs = m.fragmentShader;
  const readAt = vs.indexOf('vec4 dmg = dmgA(rel);'), raise = vs.indexOf('rel += up * (tall * crowns * k);');
  const lowered = /float tall = [^;]*\* \(1\.0 - max\(dmg\.x, dmg\.y\)\);/.test(vs) && /canopyTall \*= 1\.0 - max\(dBurn, dGone\);/.test(fs);
  const words = new Set(); for (const t of [DAMAGE_GLSL, PW.POWER_WATER_GLSL, vs, fs]) for (const w of t.replace(/\/\/.*$/gm, '').match(/\b(?:float|vec[234]|int|bool)\s+([A-Za-z_]\w*)/g) || []) words.add(w.split(/\s+/)[1]);
  const reserved = [...words].filter((w) => GLSL_RESERVED.has(w));
  check(readAt > 0 && raise > readAt && lowered && !reserved.length, '9b. the map is read at the vertices before the far canopy is raised, the canopy lowered where burnt or gone in both stages, no GLSL reserved word as a name', reserved.length ? `reserved: ${reserved.join(' ')}` : '');
}

// ---- 10. the powers' water ------------------------------------------------------------------------------
{
  const w = new PW.PowerWater();
  const cam = { x: 0, y: 0, z: 0 };
  const c = G(4000, 0), lc = Math.hypot(...c); cam.x = c[0] / lc * (lc + 30); cam.y = c[1] / lc * (lc + 30); cam.z = c[2] / lc * (lc + 30);
  w.update(0, cam, 0);
  w.ring({ at: G(4000, 50), energy: 2, speed: 10 });
  w.ring({ at: G(4600, -300), energy: 0.4, speed: 6 });
  w.part({ a: G(3500, -600), b: G(4500, 600), halfWidth: 40, life: 8 });
  let text = PW.POWER_WATER_GLSL;
  if (brk === 'rings') text = text.replace('float dd = length(d), L = 3.0 + 0.05 * c.w', 'float dd = length(d), L = 3.0 + 0.06 * c.w');
  if (brk === 'part') text = text.replace('smoothstep(0.7 * a.w, a.w, length(d))', 'smoothstep(0.7 * a.w, 1.2 * a.w, length(d))');
  let worst = 0, worstP = 0, nonzero = 0;
  const camA = [cam.x, cam.y, cam.z];
  for (const t of [2, 9, 30, 4.5]) {
    w.update(t, cam, t);
    const U = PW.POWER_WATER_UNIFORMS, flat = (a) => a.flatMap((v) => [v.x, v.y, v.z, v.w]);
    const g = runGlsl(text, { uPowerRing: flat(U.uPowerRing.value), uPowerPart: flat(U.uPowerPart.value), uPowerWater: [U.uPowerWater.value.x, 0, 0, 0] });
    for (let i = 0; i < 160; i++) {
      const r = 400 * Math.sqrt((i * 0.618034) % 1), a = i * 2.39996, p = G(4000 + r * Math.cos(a), 50 + r * Math.sin(a));
      const rel = [p[0] - camA[0], p[1] - camA[1], p[2] - camA[2]], l = Math.hypot(...p), up = p.map((x) => x / l);
      const sp = [0.6, 2.4, 9.6][i % 3];
      // (the vertex shader lifts by the rings times what the stretch leaves: 1 - powerPart)
      const G4 = g.fn.powerRings(rel, up, sp), Gp = g.fn.powerPart(rel, up), J = w.atPlace(p, sp), k = 1 - Gp;
      worst = Math.max(worst, Math.abs(G4[0] * k - J.lift), Math.abs(G4[1] * k - J.slope[0]), Math.abs(G4[2] * k - J.slope[1]), Math.abs(G4[3] * k - J.slope[2]));
      worstP = Math.max(worstP, Math.abs(Gp - J.part));
      if (Math.abs(J.lift) > 0.01) nonzero++;
    }
  }
  check(worst < 2e-3 && worstP < 2e-3 && nonzero > 20, '10. the powers\' water: the GLSL (powerRings, powerPart) gives the CPU\'s answer', `lift and slope within ${worst.toExponential(1)}, the part within ${worstP.toExponential(1)}; ${nonzero} places lifted`);
  // the rule's promises
  const bad = [];
  for (const front of [20, 200, 2000]) for (const H of [0.3, 3, 30]) {
    const L = 3 + 0.05 * front;
    let top = 0;
    for (let d = 0; d < front + 50; d += 0.25) { const [h] = PW.ringWave(d, front, H, 0.2); if (d > front && h !== 0) bad.push(`a wave ahead of the front (${front} m)`); top = Math.max(top, Math.abs(h)); }
    if (top > 0.1 * L + 1e-9) bad.push(`taller than its length carries (front ${front} m, ${top.toFixed(2)} m)`);
    if (PW.ringWave(front - 0.25 * L, front, H, L / 3 + 0.01)[0] !== 0) bad.push('drawn where the mesh cannot carry it');
  }
  const w2 = new PW.PowerWater(); w2.update(0, cam, 0);
  const pr = w2.part({ a: G(0, 0), b: G(100, 0), halfWidth: 20, life: 6 });
  const shareAt = (t) => { w2.update(0, cam, t); return w2._share(pr); };
  if (!(shareAt(0.05) < 0.5 && shareAt(2) === 1 && shareAt(5.5) < 0.5 && shareAt(5.5) > 0 && shareAt(6.5) === 0 && w2.parts.length === 0)) bad.push('the stretch does not come, hold and go');
  const rr = w2.ring({ at: G(0, 0), energy: 1, speed: 12 }); w2.update(0, cam, rr.t0 + 10);
  if (!near(rr.front, 120, 1e-6)) bad.push('the front does not travel at its speed');
  check(!bad.length, '10b. a ring\'s front travels at its speed, nothing ahead of it, no wave taller than its length carries, none where the mesh cannot carry it; a stretch comes, holds and goes', bad.slice(0, 4).join('; '));
}

console.log(fails.length ? `damage-map-test: ${fails.length} FAILED` : 'damage-map-test: all passed');
process.exit(fails.length ? 1 : 0);
