// Replay: the real Qi (src/powers/abilities/sword.js) built over a level world, its deform and mark
// records captured, and the ground and trees at chosen places judged by the REAL deform op
// (compileDeform + bedAfter) and by the damage map's capsule rule (damageMap.js _place CAPSULE),
// against what the marker (qiOutline of the same surface) shows there.
//   node scripts/review/sword-cut/qi-footprint.mjs
const ROOT = new URL('../../../src', import.meta.url).pathname;
const { SWORD } = await import(ROOT + '/powers/abilities/sword.js');
const { qiSurface, qiOutline, planeRadius } = await import(ROOT + '/powers/swordSurface.js');
const { POWERS, sizeHeld } = await import(ROOT + '/powers/powerDefs.js');
const { compileDeform, bedAfter } = await import(ROOT + '/terrain/height/deform.js');

const R = 250000, G = 100;                      // level ground 100 m over the datum
const POWER = POWERS.find((p) => p.id === 'sword'), DEF = POWER.abilities[0];
const norm = (a) => { const l = Math.hypot(...a); return a.map((x) => x / l); };
const add = (a, b, k = 1) => a.map((x, i) => x + b[i] * k);
const sub = (a, b) => a.map((x, i) => x - b[i]);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
// a place e m east (+y), n m north (+z) of the aim point's foot at (R+G, 0, 0), h m over the datum
const U0 = [1, 0, 0];
const placeAt = (e, n, h = G) => norm([1, e / R, n / R]).map((x) => x * (R + h));
const at = placeAt(0, 0);

function run(cast, s) {
  const deforms = [], marks = [], shapes = [];
  const ctx = {
    R, clock: 0, gravity: 9.81, random: (() => { let a = 1; return () => ((a = (a * 16807) % 2147483647) / 2147483647); })(),
    rig: { pos: { x: cast.eye[0], y: cast.eye[1], z: cast.eye[2] } }, hero: null,
    deform: (o) => deforms.push(o), mark: (o) => marks.push(o), shake() {}, gust() {},
    ground(p) { const u = norm(p); return { at: u.map((c) => c * (R + G)), up: u, h: G, water: false }; },
    trees: { treesIn(shape) { shapes.push(shape); return []; }, remove() {} },
    particles: { burst() {} }, lights: { add: (o) => ({ ...o }) }, fx: { crescent: (o) => ({ alive: true, ...o, end() {}, fadeOut() {} }) },
    sky: { cut() {} }, water: {}, audio: null,
  };
  const a = new SWORD.qi(ctx, s, cast, DEF, POWER);
  for (let f = 0; f < 2000 && a.alive; f++) a.update(0.05);
  return { deforms, marks, shapes };
}
// the ground after every deform record (the real op), at a place on level ground
function groundAfter(deforms, p) {
  const u = norm(p); let bed = G;
  const o = { hit: false, dv: 0, k: 0, tilt: 0, fl: -Infinity, fw: 0 };
  for (const rec of deforms) { const it = compileDeform(rec, R, -250); bed = bedAfter(it, u[0], u[1], u[2], u[0] * R, u[1] * R, u[2] * R, bed, 1, o); }
  return bed;
}
// the damage map's capsule rule (damageMap.js _place, case CAPSULE: round at both ends), and the
// height its cutPlane cuts a tree at there (m over its foot); null: outside every mark
function stumpAt(marks, foot) {
  let best = null;
  for (const m of marks) {
    const ua = norm(m.a), ub = norm(m.b), u = norm(foot);
    let n = cross(ua, ub); const sn = Math.hypot(...n); const len = Math.atan2(sn, dot(ua, ub)); n = n.map((x) => x / (sn || 1));
    const t = cross(n, ua);
    const along = Math.atan2(dot(u, t), dot(u, ua));
    let dist;
    if (along >= 0 && along <= len) dist = R * Math.abs(Math.asin(dot(u, n)));
    else if (along < 0) dist = R * Math.hypot(...sub(u, ua));
    else dist = R * Math.hypot(...sub(u, add(ua.map((x) => x * Math.cos(len)), t, Math.sin(len))));
    if (dist > m.r) continue;
    const nu = dot(m.cutPlane.n, u), h = (m.cutPlane.d - dot(m.cutPlane.n, foot)) / nu;
    if (best === null || h < best) best = h;
  }
  return best;
}
// does the marker's band cover a ground place? (the band's quads, pairs of the outline, seen from above)
function markerCovers(ol, p) {
  const band = ol.filter((q) => q[5]);
  const u = norm(p);
  const flat = (q) => { const v = norm(q.slice(0, 3)); return [v[1] * R, v[2] * R]; };
  const P = [u[1] * R, u[2] * R];
  const inTri = (a, b, c) => { const s = (p1, p2, p3) => (p1[0] - p3[0]) * (p2[1] - p3[1]) - (p2[0] - p3[0]) * (p1[1] - p3[1]); const d1 = s(P, a, b), d2 = s(P, b, c), d3 = s(P, c, a); return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0)); };
  for (let k = 0; k + 1 < band.length; k++) {
    const l0 = flat(band[k]), r0 = flat(band[k][5]), l1 = flat(band[k + 1]), r1 = flat(band[k + 1][5]);
    if (inTri(l0, r0, r1) || inTri(l0, r1, l1)) return true;
  }
  return false;
}

const f1 = (x) => (x == null ? 'not cut' : x.toFixed(1) + ' m');
// ---- case 1: the flier in the air (the sword test's own cast: the hand 200 m up, 300 m back), held 4 s at full charge
{
  const s = sizeHeld(DEF, 1, 4, 0, 0);
  const from = add(placeAt(-300, 0), U0, 200);
  const d = norm(sub(at, from));
  const cast = { from, dir: d, at: at.slice(), hit: true, water: false, up: U0.slice(), heading: [0, 1, 0], eye: add(from, [0, -50, 0]), self: from.slice(), view: d, dist: 360, charge: 1 };
  const surf = qiSurface(cast, s), ol = qiOutline(surf, 250);
  const { deforms, marks } = run(cast, s);
  console.log(`case 1: in the air, hand 200 m up and 300 m back; band ${s.span.toFixed(0)} m wide, blade ${s.cutH} m over the aim point; parts: ${surf.parts.map((p) => (p.dive ? 'dive' : 'sweep') + ' half ' + p.half.toFixed(0)).join(', ')}`);
  for (const [e, n, what] of [[50, 0, 'on the line, 50 m past the aim point'], [150, 0, 'on the line, 150 m past'], [150, 150, '150 m past, 150 m aside'], [-200, 300, '200 m behind the aim point, 300 m aside'], [-300, 0, 'under the flier'], [-600, 200, '600 m behind the aim point (300 m behind the flier), 200 m aside']]) {
    const p = placeAt(e, n), g = groundAfter(deforms, p), st = stumpAt(marks, p);
    console.log(`  ${what.padEnd(62)} marker covers: ${markerCovers(ol, p) ? 'yes' : 'no '}  ground ${G} -> ${g.toFixed(1)} m  a 14 m tree there: ${f1(st)}`);
  }
}
// ---- case 2: on foot, aim on the ground 120 m ahead (level), held 4 s
{
  const s = sizeHeld(DEF, 1, 4, 0, 0);
  const from = add(placeAt(-120, 0), U0, 1.5);
  const d = norm(sub(at, from));
  const cast = { from, dir: d, at: at.slice(), hit: true, water: false, up: U0.slice(), heading: [0, 1, 0], eye: add(from, [0.3, -4, 0]), self: from.slice(), view: d, dist: 120, charge: 1 };
  const surf = qiSurface(cast, s), ol = qiOutline(surf, 250);
  const { deforms, marks } = run(cast, s);
  console.log(`case 2: on foot, aim 120 m ahead; band ${s.span.toFixed(0)} m; parts: ${surf.parts.map((p) => (p.dive ? 'dive' : 'sweep') + ' half ' + p.half.toFixed(0)).join(', ')}`);
  for (const [e, n, what] of [[-120, 0, 'where the player stands'], [-500, 0, '380 m behind the player'], [-300, 400, '180 m behind the player, 400 m aside']]) {
    const p = placeAt(e, n), g = groundAfter(deforms, p), st = stumpAt(marks, p);
    console.log(`  ${what.padEnd(62)} marker covers: ${markerCovers(ol, p) ? 'yes' : 'no '}  ground ${G} -> ${g.toFixed(1)} m  a 14 m tree there: ${f1(st)}`);
  }
}
// ---- case 3: on foot, the reticle on nothing (looking 5 degrees up at the sky), held 2 s
for (const pitch of [5, 20]) {
  const s = sizeHeld(DEF, 1, 2, 0, 0);
  const from = add(placeAt(0, 0), U0, 1.5), pr = pitch * Math.PI / 180;
  const d = norm(add([0, Math.cos(pr), 0], U0, Math.sin(pr)));
  const cast = { from, dir: d, at: add(from, d, 30000), hit: false, water: false, up: norm(add(from, d, 30000)), heading: [0, 1, 0], eye: add(from, [0.3, -4, 0]), self: from.slice(), view: d, dist: 30000, charge: 1 };
  const surf = qiSurface(cast, s), ol = qiOutline(surf, 250);
  const { deforms, marks } = run(cast, s);
  console.log(`case 3: on foot, looking ${pitch} degrees up (the aim meets nothing); band ${s.span.toFixed(0)} m`);
  for (const [e, n, what] of [[-30, 0, '30 m behind the player'], [-150, 0, '150 m behind the player'], [-400, 200, '400 m behind, 200 m aside']]) {
    const p = placeAt(e, n), g = groundAfter(deforms, p), st = stumpAt(marks, p);
    console.log(`  ${what.padEnd(62)} marker covers: ${markerCovers(ol, p) ? 'yes' : 'no '}  ground ${G} -> ${g.toFixed(1)} m  a 14 m tree there: ${f1(st)}`);
  }
}
// ---- case 4: looking straight up: the marker's width against the cut's
{
  const s = sizeHeld(DEF, 1, 3, 0, 0);
  const from = add(placeAt(0, 0), U0, 1.5), d = U0.slice();
  const cast = { from, dir: d, at: add(from, d, 30000), hit: false, water: false, up: U0.slice(), heading: [0, 1, 0], eye: from.slice(), self: from.slice(), view: d, dist: 30000, charge: 1 };
  const surf = qiSurface(cast, s), ol = qiOutline(surf, 250);
  let wide = 0; for (const q of ol) { const v = norm(q.slice(0, 3)); wide = Math.max(wide, Math.hypot(v[1], v[2]) * R); }
  const { deforms, marks } = run(cast, s);
  const st = stumpAt(marks, placeAt(300, 300)), nan = ol.some((q) => q.slice(0, 4).some((x) => Number.isNaN(x)));
  console.log(`case 4: straight up: the marker's outline reaches ${wide.toFixed(2)} m from the player along the ground (NaN: ${nan}); the cut is a ${s.span.toFixed(0)} m disc at the hand's height round the player: a 14 m tree 424 m off: ${f1(st)}`);
}
