// Replay: the real Qi with the blade lowered by the wheel (powerDefs.cutHeld), over level ground with a
// row of 14 m trees 20 to 400 m past the aim point. What it does with each tree it throws: a top cut at
// the blade (a stump left: debris.tree with cut) or the whole tree taken out (trees.remove: no stump).
//   node scripts/review/sword-cut/low-blade.mjs
const ROOT = new URL('../../../src', import.meta.url).pathname;
const { SWORD } = await import(ROOT + '/powers/abilities/sword.js');
const { POWERS, sizeHeld, cutHeld } = await import(ROOT + '/powers/powerDefs.js');
const R = 250000, G = 100, SW = POWERS.find((p) => p.id === 'sword'), DEF = SW.abilities[0];
const norm = (a) => { const l = Math.hypot(...a); return a.map((x) => x / l); };
const add = (a, b, k = 1) => a.map((x, i) => x + b[i] * k), sub = (a, b) => a.map((x, i) => x - b[i]);
const placeAt = (e, n, h = G) => norm([1, e / R, n / R]).map((x) => x * (R + h));
const at = placeAt(0, 0), U0 = [1, 0, 0];
const wood = []; for (let e = 20; e <= 400; e += 20) for (let n = -40; n <= 40; n += 20) wood.push({ at: placeAt(e, n), up: norm(placeAt(e, n)), height: 14 });
for (const steps of [0, 4, 6, 9]) {
  const s = sizeHeld(DEF, 1, 1, steps, 0);
  let removed = 0, stumps = 0; const cuts = [];
  const ctx = {
    R, clock: 0, random: (() => { let a = 7; return () => ((a = (a * 16807) % 2147483647) / 2147483647); })(),
    rig: { pos: { x: 0, y: 0, z: 0 } }, hero: null, deform() {}, mark() {}, shake() {}, gust() {},
    ground(p) { const u = norm(p); return { at: u.map((c) => c * (R + G)), up: u, h: G, water: false }; },
    trees: { treesIn: (shape, out, o) => wood.slice(0, o.max), remove: () => { removed++; } },
    debris: { tree: (o) => { if (o.cut > 0) { stumps++; cuts.push(o.cut); } }, rock() {} },
    particles: { burst() {} }, lights: { add: (o) => ({ ...o }) }, fx: { crescent: (o) => ({ alive: true, ...o, end() {}, fadeOut() {} }) }, sky: { cut() {} }, water: {},
  };
  const from = add(placeAt(-120, 0), U0, 1.5), d = norm(sub(at, from));
  const cast = { from, dir: d, at: at.slice(), hit: true, water: false, up: U0.slice(), heading: [0, 1, 0], eye: from, self: from, view: d, dist: 120, charge: 1 };
  const a = new SWORD.qi(ctx, s, cast, DEF, SW);
  for (let f = 0; f < 2000 && a.alive; f++) a.update(0.05);
  console.log(`wheel ${steps} steps down: blade ${cutHeld(DEF.cutAt, steps, 0).toFixed(2)} m (the reticle says so); trees thrown: ${stumps} cut with a stump (at ${cuts.length ? Math.min(...cuts).toFixed(2) + '-' + Math.max(...cuts).toFixed(2) : '-'} m), ${removed} taken out whole (no stump)`);
}
// the wheel's steps past the clamp: s.cut counts on (powers.js 399), cutHeld clamps (powerDefs.js 115-118)
const c = DEF.cutAt;
let line = 'wheel: 15 steps down, then up one at a time:';
for (let up = 0; up <= 8; up++) line += ` ${cutHeld(c, 15 - up, 0).toFixed(2)}`;
console.log(line + '  (m: the first six steps back up change nothing)');
