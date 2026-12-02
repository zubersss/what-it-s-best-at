// Replay: trees thrown twice by one qi. The real Qi over level ground with a sparse wood (a tree every
// 60 m), the trees asked for with the game's own shape rule (life/treePowers.js shapeOf, as Trees.treesIn:
// inside the capsule, sorted by its distance from the shape's middle, the first `max`). Each queue entry
// thrown is counted by the tree it throws.
//   node scripts/review/sword-cut/twice.mjs
const ROOT = new URL('../../../src', import.meta.url).pathname;
const { SWORD } = await import(ROOT + '/powers/abilities/sword.js');
const { POWERS, sizeHeld } = await import(ROOT + '/powers/powerDefs.js');
const { shapeOf } = await import(ROOT + '/life/treePowers.js');
const R = 250000, G = 100, SW = POWERS.find((p) => p.id === 'sword'), DEF = SW.abilities[0];
const norm = (a) => { const l = Math.hypot(...a); return a.map((x) => x / l); };
const add = (a, b, k = 1) => a.map((x, i) => x + b[i] * k), sub = (a, b) => a.map((x, i) => x - b[i]);
const placeAt = (e, n, h = G) => norm([1, e / R, n / R]).map((x) => x * (R + h));
const at = placeAt(0, 0), U0 = [1, 0, 0];
for (const [spacing, held, back, up] of [[60, 1, 300, 200], [60, 3, 300, 200], [120, 3, 600, 150]]) {
  const wood = []; for (let e = -1200; e <= 2000; e += spacing) for (let n = -1200; n <= 1200; n += spacing) wood.push({ id: wood.length, at: placeAt(e, n), up: norm(placeAt(e, n)), height: 16 });
  const s = sizeHeld(DEF, 1, held, 0, 0), thrown = new Map(), heights = new Map();
  const ctx = {
    R, clock: 0, random: (() => { let a = 7; return () => ((a = (a * 16807) % 2147483647) / 2147483647); })(),
    rig: { pos: { x: 0, y: 0, z: 0 } }, hero: null, deform() {}, mark() {}, shake() {}, gust() {},
    ground(p) { const u = norm(p); return { at: u.map((c) => c * (R + G)), up: u, h: G, water: false }; },
    trees: {
      treesIn(shape, out, o) { const S = shapeOf(shape); const hit = []; for (const t of wood) { const d = S.test(...t.at); if (d >= 0) hit.push([d, t]); } hit.sort((p, q) => p[0] - q[0]); return hit.slice(0, o.max).map((h) => h[1]); },
      remove() {},
    },
    debris: { tree: (o) => { thrown.set(o.tree.id, (thrown.get(o.tree.id) || 0) + 1); (heights.get(o.tree.id) || heights.set(o.tree.id, []).get(o.tree.id)).push(o.cut ?? 0); }, rock() {} },
    leaves: null, particles: { burst() {} }, lights: { add: (o) => ({ ...o }) }, fx: { crescent: (o) => ({ alive: true, ...o, end() {}, fadeOut() {} }) }, sky: { cut() {} }, water: {},
  };
  const from = add(placeAt(-back, 0), U0, up), d = norm(sub(at, from));
  const cast = { from, dir: d, at: at.slice(), hit: true, water: false, up: U0.slice(), heading: [0, 1, 0], eye: from, self: from, view: d, dist: Math.hypot(back, up), charge: 1 };
  const a = new SWORD.qi(ctx, s, cast, DEF, SW);
  for (let f = 0; f < 3000 && a.alive; f++) a.update(0.05);
  const twice = [...thrown].filter(([, n]) => n > 1);
  const ex = twice.slice(0, 3).map(([id]) => `${heights.get(id).map((h) => h.toFixed(1)).join(' and ')} m`).join('; ');
  console.log(`wood every ${spacing} m, band ${s.span.toFixed(0)} m, hand ${up} m up ${back} m back: ${thrown.size} trees thrown, ${twice.length} of them twice (two tops flying: cut at ${ex || '-'})`);
}
