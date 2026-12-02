// The dive's pit past the aim point at gentler dives: the real Qi, the real deform op (qi-footprint.mjs's harness).
const ROOT = new URL('../../../src', import.meta.url).pathname;
const { SWORD } = await import(ROOT + '/powers/abilities/sword.js');
const { POWERS, sizeHeld } = await import(ROOT + '/powers/powerDefs.js');
const { compileDeform, bedAfter } = await import(ROOT + '/terrain/height/deform.js');
const R = 250000, G = 100, SW = POWERS.find((p) => p.id === 'sword'), DEF = SW.abilities[0];
const norm = (a) => { const l = Math.hypot(...a); return a.map((x) => x / l); };
const add = (a, b, k = 1) => a.map((x, i) => x + b[i] * k), sub = (a, b) => a.map((x, i) => x - b[i]);
const placeAt = (e, n, h = G) => norm([1, e / R, n / R]).map((x) => x * (R + h));
const at = placeAt(0, 0), U0 = [1, 0, 0];
for (const [up, back, held] of [[60, 300, 1], [100, 280, 1], [30, 200, 0.4], [12, 150, 1]]) {
  const s = sizeHeld(DEF, 1, held, 0, 0), deforms = [];
  const ctx = { R, clock: 0, random: () => 0.5, rig: { pos: { x: 0, y: 0, z: 0 } }, hero: null, deform: (o) => deforms.push(o), mark() {}, shake() {}, gust() {},
    ground(p) { const u = norm(p); return { at: u.map((c) => c * (R + G)), up: u, h: G, water: false }; }, trees: { treesIn: () => [], remove() {} },
    particles: { burst() {} }, lights: { add: (o) => ({ ...o }) }, fx: { crescent: (o) => ({ alive: true, ...o, end() {}, fadeOut() {} }) }, sky: { cut() {} }, water: {} };
  const from = add(placeAt(-back, 0), U0, up), d = norm(sub(at, from));
  const a = new SWORD.qi(ctx, s, { from, dir: d, at: at.slice(), hit: true, water: false, up: U0.slice(), heading: [0, 1, 0], eye: from, self: from, view: d, dist: 300, charge: 1 }, DEF, SW);
  for (let f = 0; f < 3000 && a.alive; f++) a.update(0.05);
  const o = { hit: false, dv: 0, k: 0, tilt: 0, fl: -Infinity, fw: 0 };
  const g = (e) => { const u = norm(placeAt(e, 0)); let bed = G; for (const r of deforms) bed = bedAfter(compileDeform(r, R, -250), u[0], u[1], u[2], u[0] * R, u[1] * R, u[2] * R, bed, 1, o); return bed; };
  console.log(`hand ${up} m up, ${back} m back (a dive of ${(Math.atan2(up, back) * 180 / Math.PI).toFixed(0)} deg), band ${s.span.toFixed(0)} m: the ground on the line past the aim point (marker: blade 2 m over it) at 25/50/100/200 m: ${[25, 50, 100, 200].map((e) => (G - g(e)).toFixed(1)).join(' / ')} m dug`);
}
