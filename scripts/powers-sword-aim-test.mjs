// Where the sword cuts, against where its marker says it cuts, and the controls that set it
// (docs/briefs/sword-cut-review.md, part A: eight faults a cold review found, each a check here that
// failed on the code it was found in). No browser, some twenty seconds:
//   1. A Sword Qi cast from the air digs nothing past the aim point (its dive was carried on past it by
//      the plane record's round end: 31 m dug 50 m past, 97 m 150 m past), at full and at coarse detail.
//   3. Square ends, in all three rules (the deform op's plane, the damage map's strip, the trees' strip):
//      nothing behind the aim point, round the player or under the flier; the Cleave's marks and trees
//      nothing behind its start.
//   4. With the aim on nothing the ground behind the hand is left whole; straight up, nothing on the
//      ground at all (a record whose ends fall together is refused); the reticle says no "m up".
//   6. A blade lowered under half a metre leaves stumps that low (it took the trees out whole).
//   8. The trees asked for by the qi lie within QI_TREES_REACH of its line, however wide the band.
//   2. On the phone: the blade's height set by the drag is the one cast (it was dropped at the let-go),
//      and the drag does not swing the view's pitch while it sets the height.
//   7. The wheel while the blade charges leaves the telephoto be; steps past the limits are not dead;
//      a cast queued for the cool-down keeps the band and the height.
//   5. The cast is the marker's last numbers (no frame more of growth); the marker over water lies on
//      the water (it floated at the water's depth); whether the ground rises through the blade is
//      judged at full detail, without the marker's lift.
//   node scripts/powers-sword-aim-test.mjs [--verbose]
import * as THREE from 'three';
import { installDom } from './lib/miniDom.mjs';
import { loadWorld } from './lib/loadWorld.mjs';

const dom = installDom();
const verbose = process.argv.includes('--verbose');
let failed = 0;
const check = (ok, what, info = '') => { if (!ok) failed++; if (!ok || verbose) console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${info ? `  (${info})` : ''}`); };

const { SWORD, QI_TREES_REACH } = await import('../src/powers/abilities/sword.js');
const { qiSurface, qiOutline } = await import('../src/powers/swordSurface.js');
const { POWERS, sizeHeld, size, cutHeld } = await import('../src/powers/powerDefs.js');
const { compileDeform, bedAfter } = await import('../src/terrain/height/deform.js');
const { DamageMap } = await import('../src/powers/damageMap.js');
const { Scars } = await import('../src/powers/scars.js');
const { shapeOf } = await import('../src/life/treePowers.js');
const { markerPlace } = await import('../src/powers/fx.js');

// ================================================================== a level world: what each cast cuts
const R = 250000, G = 100, FLOOR = -250;
const SW = POWERS.find((p) => p.id === 'sword'), QI = SW.abilities[0], CLEAVE = SW.abilities.find((a) => a.id === 'cleave');
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; };
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const U0 = [1, 0, 0];
// a place e m east (+y), n m north (+z) of the aim point's foot at (R + G, 0, 0), h m over the datum
const placeAt = (e, n, h = G) => norm([1, e / R, n / R]).map((x) => x * (R + h));
const AT = placeAt(0, 0);
const flatHs = { waterDepth: 0, height: () => G };

// a wood every 20 m round the aim point (14 m trees), for the trees' queries replayed by the real rule
const WOOD = []; for (let e = -1200; e <= 1600; e += 20) for (let n = -900; n <= 900; n += 20) WOOD.push({ at: placeAt(e, n), up: norm(placeAt(e, n)), height: 14 });

function run(Kind, def, cast, s, wood = null) {
  const deforms = [], marks = [], shapes = [], thrown = [];
  let removed = 0;
  const ctx = {
    R, clock: 0, gravity: 9.81, random: (() => { let a = 1; return () => ((a = (a * 16807) % 2147483647) / 2147483647); })(),
    rig: { pos: { x: cast.eye[0], y: cast.eye[1], z: cast.eye[2] } }, hero: null,
    deform: (o) => { deforms.push(o); return o; }, resolve: (o) => o, mark: (o) => marks.push(o), shake() {}, gust() {},
    ground(p) { const u = norm(p); return { at: u.map((c) => c * (R + G)), up: u, h: G, water: false }; },
    trees: {
      treesIn(shape, out, o = {}) {
        shapes.push(shape);
        if (!wood) return [];
        const S = shapeOf(shape), hits = [];
        for (const t of wood) { const d = S.test(t.at[0], t.at[1], t.at[2]); if (d >= 0) hits.push([d, t]); }
        hits.sort((a, b) => a[0] - b[0]);
        return hits.slice(0, o.max ?? 4096).map((h) => h[1]);
      },
      remove() { removed++; },
    },
    debris: { tree: (o) => thrown.push(o), rock() {} }, leaves: { burst() {} },
    particles: { burst() {} }, lights: { add: (o) => ({ ...o }), flash() {} },
    fx: { crescent: (o) => ({ alive: true, ...o, end() {}, fadeOut() {} }), giantSword: (o) => ({ alive: true, ...o, end() {}, fadeOut() { this.alive = false; } }), flash() {} },
    sky: { cut() {} }, water: { ring() {}, part() {} }, audio: null,
  };
  const a = new Kind(ctx, s, cast, def, SW);
  for (let f = 0; f < 4000 && a.alive; f++) a.update(0.05);
  return { deforms, marks, shapes, thrown, removed };
}
// the ground after every deform record (the real op) at a place on level ground, patches of detail mw
function groundAfter(deforms, p, mw = 1) {
  const u = norm(p); let bed = G;
  const o = { hit: false, dv: 0, k: 0, tilt: 0, fl: -Infinity, fw: 0 };
  for (const rec of deforms) { const it = compileDeform(rec, R, FLOOR); if (it) bed = bedAfter(it, u[0], u[1], u[2], u[0] * R, u[1] * R, u[2] * R, bed, mw, o); }
  return bed;
}
// what the damage map makes of a place (its exact rule, DamageMap.truth): the height a tree is cut at, -1 none
function damageOf(marks, p) {
  const sc = new Scars(); sc.setWorld('aim-test');
  for (const m of marks) sc.mark(m);
  const dm = new DamageMap(null, sc, flatHs); dm.setWorld({ id: 'aim-test', radius: R, terrain: { maxAltitude: 6000, minAltitude: -100 } }, flatHs);
  return dm.truth(p, {});
}
const uncut = (d) => (d.cut < 0 || d.cut >= 14) && d.gone === 0;
const castFrom = (from, at, hit = true) => { const d = norm(sub(at, from)); return { from, dir: d, at: at.slice(), hit, water: false, up: hit ? U0.slice() : norm(at), heading: [0, 1, 0], eye: from.slice(), self: from.slice(), view: d, dist: Math.hypot(...sub(at, from)), charge: 1 }; };

// ---- 1 and 3: from the air, the hand 200 m up and 300 m back, held 4 s (a band 1.7 km wide)
{
  const s = sizeHeld(QI, 1, 4, 0, 0), cast = castFrom(add(placeAt(-300, 0), U0, 200), AT);
  const r = run(SWORD.qi, QI, cast, s, WOOD);
  const past = [[50, 0], [150, 0], [150, 150]];
  let dug = 0, dugCoarse = 0;
  // (and in the fade past the dive's end that a coarse patch has: 32 m on a patch of 64 m)
  for (const [e, n] of [...past, [5, 0], [15, 0], [25, 0], [15, 100]]) { dug = Math.max(dug, G - groundAfter(r.deforms, placeAt(e, n), 1)); dugCoarse = Math.max(dugCoarse, G - groundAfter(r.deforms, placeAt(e, n), 64)); }
  check(dug < 0.01 && dugCoarse < 0.01, '1. a qi from the air digs nothing past the aim point (the marker: the blade 2 m over level ground)', `${dug.toFixed(2)} m at full detail, ${dugCoarse.toFixed(2)} m on a patch of 64 m`);
  const st = past.map(([e, n]) => damageOf(r.marks, placeAt(e, n)).cut);
  check(st.every((c) => Math.abs(c - s.cutH) < 0.15), '1. ... and the trees there are cut at the blade, 2 m (not to nothing)', st.map((c) => c.toFixed(2)).join(', '));
  const behind = [[-200, 300], [-300, 0], [-600, 200], [-20, 0]];
  const dB = behind.map(([e, n]) => damageOf(r.marks, placeAt(e, n)));
  check(dB.every(uncut) && behind.every(([e, n]) => groundAfter(r.deforms, placeAt(e, n), 1) === G), '3. ... and nothing behind the aim point or under the flier is cut or dug', dB.map((d) => d.cut.toFixed(1)).join(', '));
  check(r.deforms.every((d) => d.square) && r.marks.every((m) => m.square) && r.shapes.every((q) => q.square), '3. ... every record of the qi square ended: the plane, the mark, the trees asked for');
  // (each strip of trees asked for, by the trees' own rule: nothing a few metres behind its start or past its end, on its line)
  const leaky = r.shapes.filter((q) => { const S = shapeOf(q), a = norm(q.a), b = norm(q.b), ab = norm(sub(b, a)), L = Math.acos(Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])) * R;
    const at = (m) => norm(add(a, ab, m / R)).map((x) => x * (R + G)); return S.test(...at(-5)) >= 0 || S.test(...at(L + 5)) >= 0 || !(S.test(...at(L / 2)) >= 0); });
  check(r.shapes.length > 0 && !leaky.length, '3. ... the trees asked for lie between the strip\'s two ends, none round them', `${leaky.length} of ${r.shapes.length} reach round an end`);
  const tooFar = r.shapes.filter((q) => !(q.r <= QI_TREES_REACH + 1e-9));
  check(!tooFar.length, `8. the trees asked for lie within ${QI_TREES_REACH} m of the line (the band ${s.span.toFixed(0)} m wide)`, tooFar.map((q) => q.r.toFixed(0)).join(', '));
  const wrongTree = r.thrown.filter((t) => { const u = norm(t.tree.at), e = u[1] * R; return e < -1; });
  check(r.thrown.length > 0 && !wrongTree.length, '3. ... no tree thrown from behind the aim point', `${r.thrown.length} thrown, ${wrongTree.length} behind`);
}
// ---- 3: on foot, the aim 120 m ahead, held 4 s: the band's half-width 870 m does not reach round behind
{
  const s = sizeHeld(QI, 1, 4, 0, 0), cast = castFrom(add(placeAt(-120, 0), U0, 1.5), AT);
  const r = run(SWORD.qi, QI, cast, s, WOOD);
  const where = [[-120, 0], [-500, 0], [-300, 400], [-2, 0]], d = where.map(([e, n]) => damageOf(r.marks, placeAt(e, n)));
  check(d.every(uncut), '3. on foot: nothing cut where the player stands, nor 380 m behind, nor aside behind', d.map((x) => x.cut.toFixed(1)).join(', '));
  const ahead = damageOf(r.marks, placeAt(2, 0));
  check(Math.abs(ahead.cut - s.cutH) < 0.15, '3. ... and the band begins at the aim point (2 m past it, cut at the blade)', ahead.cut.toFixed(2));
}
// ---- 4: on foot, the aim on nothing (5 and 20 degrees up): nothing behind the hand
for (const pitch of [5, 20]) {
  const s = sizeHeld(QI, 1, 2, 0, 0), from = add(placeAt(0, 0), U0, 1.5), pr = pitch * Math.PI / 180;
  const dir = norm(add([0, Math.cos(pr), 0], U0, Math.sin(pr))), cast = { ...castFrom(from, add(from, dir, 30000), false) };
  const r = run(SWORD.qi, QI, cast, s, WOOD);
  const where = [[-30, 0], [-150, 0], [-400, 200]];
  const g = where.map(([e, n]) => groundAfter(r.deforms, placeAt(e, n), 1)), d = where.map(([e, n]) => damageOf(r.marks, placeAt(e, n)));
  check(g.every((x) => x === G) && d.every(uncut), `4. the aim on nothing, ${pitch} degrees up: the ground behind the hand left whole, nothing cut there`, `${g.map((x) => x.toFixed(1)).join(', ')}; ${d.map((x) => x.cut.toFixed(1)).join(', ')}`);
}
// ---- 4: straight up: nothing on the ground
{
  const s = sizeHeld(QI, 1, 3, 0, 0), from = add(placeAt(0, 0), U0, 1.5), cast = castFrom(from, add(from, U0, 30000), false);
  const r = run(SWORD.qi, QI, cast, s, WOOD);
  const its = r.deforms.map((d) => compileDeform(d, R, FLOOR)).filter(Boolean);
  const d = [[300, 300], [0, 400], [-424, 0]].map(([e, n]) => damageOf(r.marks, placeAt(e, n)));
  check(its.length === 0 && d.every(uncut) && r.thrown.length === 0, '4. thrown straight up: no record on the ground, nothing cut round the player', `${its.length} records, ${r.thrown.length} trees thrown`);
  check(compileDeform({ kind: 'plane', a: placeAt(0, 0), b: placeAt(0, 0, 900), n: [0, 1, 0], d: 0, span: 500, square: true }, R, FLOOR) === null, '4. ... a square-ended plane whose ends fall together is refused');
}
// ---- 3: the Cleave's marks and its trees: nothing behind its start
{
  const s = size(CLEAVE, 1), cast = castFrom(add(placeAt(-300, 0), U0, 200), AT);
  const r = run(SWORD.cleave, CLEAVE, cast, s, WOOD);
  const behind = [[-60, 0], [-100, 60], [-10, 0]].map(([e, n]) => damageOf(r.marks, placeAt(e, n)));
  const ahead = damageOf(r.marks, placeAt(60, 0));
  check(behind.every(uncut) && ahead.gone > 0.9, "3. the Cleave's marks: nothing behind its start, gone inside it", `${behind.map((x) => `${x.cut.toFixed(1)}/${x.gone.toFixed(2)}`).join(', ')}; ahead gone ${ahead.gone.toFixed(2)}`);
  const back = r.thrown.filter((t) => norm(t.tree.at)[1] * R < -1);
  check(r.marks.every((m) => m.square) && r.shapes.every((q) => q.square) && !back.length && r.thrown.length > 0, "3. ... its trees asked for square ended: none thrown from behind its start", `${r.thrown.length} thrown, ${back.length} behind`);
}
// ---- 6: the blade lowered under half a metre: stumps that low, nothing taken out whole
{
  const row = []; for (let e = 20; e <= 400; e += 20) for (let n = -40; n <= 40; n += 20) row.push({ at: placeAt(e, n), up: norm(placeAt(e, n)), height: 14 });
  for (const steps of [6, 9]) {
    const s = sizeHeld(QI, 1, 1, steps, 0), cast = castFrom(add(placeAt(-120, 0), U0, 1.5), AT);
    const r = run(SWORD.qi, QI, cast, s, row), cuts = r.thrown.map((t) => t.cut);
    check(r.removed === 0 && cuts.length > 0 && cuts.every((c) => c > s.cutH - 0.01 && c < s.cutH + 0.4), `6. the blade at ${s.cutH.toFixed(2)} m: every tree thrown leaves a stump that high (the curve of the world adds up to 0.3 m at 400 m)`, `${cuts.length} stumps, ${r.removed} taken out whole`);
  }
}
// ---- 8: the trees' query at a band 10 km wide: the ball it scans is the line's, not the band's
{
  const s = { ...sizeHeld(QI, 1, 30, 0, 0) }, cast = castFrom(add(placeAt(-120, 0), U0, 1.5), AT);
  const r = run(SWORD.qi, QI, cast, s);
  const balls = r.shapes.map((q) => shapeOf(q).r);
  check(s.span > 9000 && balls.length > 0 && balls.every((b) => b < 1500 / 2 + QI_TREES_REACH + 100), `8. a band ${(s.span / 1000).toFixed(1)} km wide: the trees' query scans a ball of ${Math.max(...balls).toFixed(0)} m at most`);
}

// ================================================================== the controls (Haven, the game's own Input, touch buttons, manager and rig)
const { world, hs } = await loadWorld('haven');
const RH = world.radius, RAD = Math.PI / 180, s0 = world.scene.start;
const canvas = dom.document.createElement('canvas'); canvas.requestPointerLock = () => Promise.resolve();
const { Input } = await import('../src/controls/input.js');
const { Powers } = await import('../src/powers/powers.js');
const { Ability } = await import('../src/powers/abilities/base.js');
const { TouchControls } = await import('../src/controls/touch.js');
const { PowerBar } = await import('../src/ui/powerBar.js');
const { CameraRig } = await import('../src/controls/cameraRig.js');
const dirOf = (lat, lon) => { const c = Math.cos(lat * RAD); return [c * Math.cos(lon * RAD), c * Math.sin(lon * RAD), Math.sin(lat * RAD)]; };
function aimRig(lat, lon, over, heading, pitch) {
  const d = dirOf(lat, lon), g = hs.height(d[0], d[1], d[2], 1), r = RH + Math.max(g, 0) + over;
  const rig = { mode: 'hero', pos: new THREE.Vector3(d[0] * r, d[1] * r, d[2] * r), forward: new THREE.Vector3(), right: new THREE.Vector3(), up: new THREE.Vector3(), heroRel: new THREE.Vector3(), localUp: [0, 0, 1] };
  const u = rig.pos.clone().normalize(), e = new THREE.Vector3(-u.y, u.x, 0).normalize(), n = new THREE.Vector3().crossVectors(u, e);
  rig.forward.copy(n).multiplyScalar(Math.cos(heading * RAD) * Math.cos(pitch * RAD)).addScaledVector(e, Math.sin(heading * RAD) * Math.cos(pitch * RAD)).addScaledVector(u, Math.sin(pitch * RAD)).normalize();
  rig.right.crossVectors(rig.forward, u).normalize(); rig.up.crossVectors(rig.right, rig.forward).normalize(); rig.localUp = [u.x, u.y, u.z];
  return rig;
}
const casts = [];
class Recorder extends Ability { constructor(ctx, s, cast) { super(ctx, s, cast); casts.push(this); } update(dt) { this.age += dt; return this.age < 0.5; } }
const nop = () => {};
class TestPowers extends Powers {
  _makeParts() {
    this.scars = new Scars(); this.markers = [];
    this.damage = { update: nop, setWorld: nop }; this.lights = { update: nop, clear: nop }; this.particles = { update: nop, clear: nop, setWorld: nop };
    this.fx = { update: nop, clear: nop, setWorld: nop, marker: (m) => this.markers.push(m ? { ...m, size: { ...m.size } } : null) };
    this.debris = { update: nop, clear: nop, setWorld: nop }; this.sky = { update: nop, clear: nop, setWorld: nop }; this.water = { update: nop, clear: nop };
  }
}
const input = new Input(canvas);
const touch = new TouchControls(canvas, input, { view: nop, target: nop, go: nop, map: nop, menu: nop });
touch.enable();
const app = { world, hs, params: {}, renderer: null, shotMode: false, frameCount: 10, hero: {}, terrain: null, sky: null, toast: { show: nop }, transfer: false, touch, input };
const rig = app.rig = aimRig(s0.lat, s0.lon, 30, s0.heading, -15);
const powers = new TestPowers(app);
const abilities = {}; for (const p of POWERS) for (const d of p.abilities) abilities[`${p.id}.${d.id}`] = Recorder;
powers.abilities = abilities;
const bar = powers.bar = new PowerBar(app, powers);
// the camera rig as the app runs it (before the powers, each frame), looking where the stand-in rig does
const cam = new CameraRig(world, (d) => hs.height(d[0], d[1], d[2], 1));
const DT = 1 / 30;
const frame = (n = 1) => { for (let i = 0; i < n; i++) { cam.update(DT, input, false); powers.update(DT, input, rig); input.endFrame(); } };
const button = touch.abButtons[0];
const finger = (type, x, y) => dom.fire(button, type, { pointerId: 5, clientX: x, clientY: y });
const waitCool = () => frame(Math.ceil((QI.cooldown + 1) / DT));

// ---- 2: the phone: the finger dragged up on the held button, then lifted
{
  casts.length = 0; powers.markers.length = 0;
  finger('pointerdown', 700, 300); frame(1);
  const pitch0 = cam.pitch;
  for (let k = 1; k <= 10; k++) { finger('pointermove', 700, 300 - 8 * k); frame(1); }
  frame(Math.round(1.5 / DT));
  const m = powers.markers.at(-1);
  check(Math.abs(cam.pitch - pitch0) < 1e-9, "2. the drag up on the qi's button sets the blade's height and leaves the view's pitch be", `pitch moved ${(cam.pitch - pitch0).toFixed(2)} degrees`);
  finger('pointerup', 700, 220); frame(1);
  const c = casts.at(-1);
  check(!!c && m.size.cutH > 30 && c.s.cutH === m.size.cutH, '2. lifted: the cast is at the height the marker showed', c ? `${c.s.cutH.toFixed(2)} m cast, ${m.size.cutH.toFixed(2)} m shown` : 'no cast');
  check(!!c && c.s.span === m.size.width, '5. ... and exactly the band the marker last showed (no frame more of growth)', c ? `${c.s.span.toFixed(1)} m cast, ${m.size.width.toFixed(1)} m shown` : 'no cast');
  check(!input.bladeHeld, '2. ... the drag and the wheel are the view\'s again once it is let go');
  waitCool();
}
// ---- 7: the wheel while the qi charges: the blade, not the telephoto; no dead steps; a queued cast keeps both
{
  casts.length = 0; powers.markers.length = 0;
  const tele0 = cam.teleFov;
  finger('pointerdown', 700, 300); frame(2);
  input.wheel = 15; frame(1);
  check(cam.teleFov === tele0, '7. the wheel while the blade charges leaves the telephoto be', `${tele0} -> ${cam.teleFov}`);
  const lo = powers.markers.at(-1).size.cutH;
  input.wheel = -1; frame(1);
  const up1 = powers.markers.at(-1).size.cutH;
  check(Math.abs(lo - QI.cutAt.least) < 1e-9 && up1 > lo * 1.05, '7. 15 steps down, then one back up moves the blade (it lay dead for six steps)', `${lo.toFixed(3)} -> ${up1.toFixed(3)} m`);
  finger('pointerup', 700, 300); frame(1);
  // let go again within the next cool-down's last moments: the cast waits for it, as held
  const coolLeft = () => powers.coolOf(0);
  while (coolLeft() > 0.25) frame(1);
  finger('pointerdown', 700, 300); frame(1);
  input.wheel = 3; frame(1); frame(2);
  const m = powers.markers.at(-1);
  finger('pointerup', 700, 300); frame(1);
  const before = casts.length;
  frame(Math.ceil(0.4 / DT));
  const q = casts.at(-1);
  check(casts.length === before + 1 && near(q.s.cutH, m.size.cutH) && near(q.s.span, m.size.width), '7. a cast that waits for the cool-down keeps the band and the height shown', q ? `${q.s.cutH?.toFixed(3)} / ${m.size.cutH?.toFixed(3)} m, ${q.s.span.toFixed(0)} / ${m.size.width.toFixed(0)} m` : 'none');
  waitCool();
  input.wheel = 2; frame(1);
  check(cam.teleFov !== tele0, '7. ... and with nothing charging the wheel is the telephoto\'s again');
}
function near(a, b) { return Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b)); }
// ---- 4: the reticle: "m up" only when the aim meets something
{
  const txt = (pitch) => {
    const r2 = aimRig(s0.lat, s0.lon, 30, s0.heading, pitch);
    rig.forward.copy(r2.forward); rig.right.copy(r2.right); rig.up.copy(r2.up);
    finger('pointerdown', 700, 300); frame(10);
    const t = bar.aimTxt.textContent;
    finger('pointerup', 700, 300); frame(1); waitCool();
    return t;
  };
  const down = txt(-15), sky = txt(40);
  check(/m up/.test(down) && !/m up/.test(sky) && /m wide/.test(sky), '4. the reticle says how high the blade is only when the aim meets the ground', `"${down}" / "${sky}"`);
}

// ================================================================== 5: the marker's ground
{
  // over the sea: on the water, not at its depth
  const d = dirOf(-64, 20), h = hs.height(d[0], d[1], d[2], 1), depth = hs.waterDepth;
  const p = d.map((x) => x * (RH + h + 2)), pt = [...p, RH + h + 2];
  const m = markerPlace(hs, RH, pt, 800, 300);
  check(depth > 100 && m.r - RH < h + 2 + 5 && !m.solid, '5. the marker over the sea lies on the water, 2 m blade over it not taken for ground rising through it', `water ${depth.toFixed(0)} m deep, drawn ${(m.r - RH).toFixed(1)} m over the datum`);
  // on land: drawn solid exactly where the ground at full detail stands above the blade, and drawn near the ground
  const { aimPick } = await import('../src/powers/aim.js');
  let bad = 0, n = 0, err = 0;
  for (const [over, head, pitch, held] of [[1.7, 0, -4, 1], [300, 0, -20, 1], [300, 90, -12, 2.5]]) {
    const r2 = aimRig(s0.lat, s0.lon, over, s0.heading + head, pitch), eye = [r2.pos.x, r2.pos.y, r2.pos.z], f = [r2.forward.x, r2.forward.y, r2.forward.z];
    const a = aimPick(hs, RH, eye, f, 30000, {}), z = sizeHeld(QI, 1, held, 0, 0), u = norm(eye);
    const fd = f[0] * u[0] + f[1] * u[1] + f[2] * u[2], hd = norm(f.map((x, i) => x - u[i] * fd)), hand = eye.map((x, i) => x + f[i] * 4 - u[i] * 0.9);
    const ol = qiOutline(qiSurface({ from: hand, dir: norm(sub(a.at, hand)), at: a.at, hit: a.hit, up: a.up, heading: hd, view: f, eye, self: hand }, z), 250);
    const wl = Math.max(1, Math.max(z.span, z.range) / 60);
    for (const q of ol) for (const p2 of q[5] ? [q, q[5]] : [q]) {
      if (!(p2[3] > 0 && p2[3] < Infinity)) continue;
      const dd = norm(p2), g = hs.height(dd[0], dd[1], dd[2], 1);
      if (hs.waterDepth > 0) continue;
      const dist = Math.hypot(p2[0] - eye[0], p2[1] - eye[1], p2[2] - eye[2]), mp = markerPlace(hs, RH, p2, dist, wl);
      n++; if (mp.solid !== (RH + g > p2[3])) bad++;
      err = Math.max(err, Math.abs(Math.max(mp.r, 0) - Math.max(RH + g + 0.4 + 0.004 * dist, p2[3])));
    }
  }
  check(n > 300 && bad === 0, '5. drawn solid exactly where the ground at full detail rises through the blade', `${bad} of ${n} points judged otherwise`);
  check(err < 8, '5. ... and drawn within a few metres of the ground at full detail', `worst ${err.toFixed(1)} m`);
}

console.log(failed ? `powers-sword-aim-test: ${failed} failed` : 'powers-sword-aim-test: all passed');
process.exit(failed ? 1 : 0);
