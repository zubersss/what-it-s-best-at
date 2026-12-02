// Where the sword cuts: each of its four cuts as ONE swept surface, worked out here once and handed to
// both the ability that cuts (abilities/sword.js) and the marker that shows it while charging
// (Powers -> fx.marker). The owner, 2026-12-02: "give me better control of where im cutting and where I
// cut should be what gets cut". What the surface meets is cut there, and nothing else:
//
//   qi      a ribbon of two planes, both level across the throw: the DIVE, from the hand straight down
//           the line of the throw to the aim point; then the SWEEP, level at the aim point (QI_CUT_H
//           over the ground there), on along the aim's way over the ground to the range. A trunk is cut
//           where the ribbon crosses it, the ground above the ribbon is shaved down to it (at most
//           `shave`), the clouds are sliced only where the ribbon passes through them. Met nothing: one
//           plane from the hand along the throw.
//   cleave  a vertical sheet standing on the line from the aim point along the view's heading, `length`
//           long, `width` wide at the ground, as tall as the sword (swordHeight): the canyon along the
//           ground, the clouds cut only where the sheet stands in them (under its top, over its line).
//   myriad  the disc round the aim point (r): the lattice of gashes inside it.
//   domain  the dome on the ground under the flier (r): everything inside cut, the clouds diced only
//           where the dome reaches into them.
//
// The marker's outline for each (marker()): a list of points with the radius of the surface there (the
// band is drawn on the surface where it stands over the ground, on the ground where the ground stands
// above it: the shaved hill shows as the outline climbing onto it), breaks between separate lines.
// Pure JavaScript (the page and the Node tests).

export const QI_CUT_H = 2;          // m over the aim point: the qi's sweep (trunks cut, stumps of this height on level ground)
export const QI_DIVE_MIN = 6;       // m: a hand less than this over the sweep's plane has no dive
export const QI_GROW = 1.4;         // m of the crescent's span a metre flown (it leaves the blade 8 m wide)
export const QI_SPAN0 = 8;

const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
function level(v, up, fallback) {
  const d = dot(v, up), h = [v[0] - up[0] * d, v[1] - up[1] * d, v[2] - up[2] * d];
  return len(h) < 1e-4 ? norm(fallback) : norm(h);
}
// a point s m along the great circle from p (unit u) toward the unit tangent t, at radius r
export function along(u, t, s, R, r) {
  const a = s / R, c = Math.cos(a), si = Math.sin(a);
  return [(u[0] * c + t[0] * si) * r, (u[1] * c + t[1] * si) * r, (u[2] * c + t[2] * si) * r];
}
// The radius at which the line from the world's middle through p meets the plane n . x = d (Infinity: never, or behind)
export function planeRadius(p, n, d) {
  const l = len(p), nu = (p[0] * n[0] + p[1] * n[1] + p[2] * n[2]) / l;
  return nu > 0.05 ? d / nu : Infinity;
}

// The qi's ribbon. cast: { from (the hand), at, hit, up, dir, heading }; s: its sizes.
// -> { parts: [{ a, b, n, d, half (m: half its span), dive? }], P0, f (the sweep's way), across, n (the sweep's normal), d, from }
export function qiSurface(cast, s) {
  const from = cast.from.slice();
  const parts = [];
  if (cast.hit) {
    // (the band's middle line runs from the aim point along the view's own way over the ground: on the
    // screen straight up from the reticle; its height the one set while charging, s.cutH)
    const up = cast.up.slice(), P0 = add(cast.at, up, s.cutH ?? QI_CUT_H);
    const f = level(cast.view || cast.dir, up, cast.heading), n = up, d = dot(n, P0), across = norm(cross(f, n));
    const over = dot(n, from) - d, lead = len(sub(P0, from));
    if (over > QI_DIVE_MIN && lead > 20) {
      // the dive: the plane through the hand and P0, level across the throw (its normal on the upper side)
      const w = norm(sub(P0, from));
      let nA = norm(cross(across, w));
      if (dot(nA, up) < 0) nA = [-nA[0], -nA[1], -nA[2]];
      parts.push({ a: from, b: P0, n: nA, d: dot(nA, P0), half: Math.min(s.span, QI_SPAN0 + QI_GROW * lead) / 2, dive: true });
    }
    parts.push({ a: P0, b: add(P0, f, s.range), n, d, half: s.span / 2 });
    return { parts, P0, f, across, n, d, from, lead };
  }
  // met nothing: the blade's own plane, through the hand along the throw
  const f = cast.dir.slice(), u = norm(from), ac = cross(f, u);
  const n = len(ac) < 1e-4 ? u : norm(cross(norm(ac), f)), d = dot(n, from);
  parts.push({ a: from, b: add(from, f, s.range), n, d, half: s.span / 2 });
  return { parts, P0: from, f, across: norm(cross(f, n)), n, d, from, lead: 0 };
}

// The cleave's sheet: { a (on the ground at the aim point), u, t (its way), side, L, b, width, top (m over the ground) }
export function cleaveSurface(cast, s, R, ground) {
  const g = cast.hit ? { at: cast.at, up: cast.up } : ground(cast.at);
  const a = g.at.slice(), u = norm(a), t = level(cast.heading, u, cast.dir), side = norm(cross(u, t));
  const b = along(u, t, s.length, R, len(a));
  return { a, u, t, side, L: s.length, b, width: s.width, top: s.swordHeight };
}

// The marker's outline of a surface: points [x, y, z, rMin, break?] (rMin: the surface's radius there,
// the band is drawn at the higher of it and the ground; break: no band from this point to the next).
// At most max points.
export function qiOutline(surf, max = 250) {
  const pts = [];
  const per = Math.max(6, Math.floor((max - 2 * (BAND + 3) - 8) / (2 * surf.parts.length) / 1.2));
  // (each part's two edges: the left from the start to the end, the right back; then the centre line)
  const edge = (p, side, back) => {
    const ac = norm(cross(norm(sub(p.b, p.a)), p.n)), L = len(sub(p.b, p.a));
    for (let k = 0; k <= per; k++) {
      const x = back ? 1 - k / per : k / per, c = add(p.a, sub(p.b, p.a), x);
      // (the dive's span grows from the blade's to the sweep's)
      const half = p.dive ? Math.min(p.half, (QI_SPAN0 + QI_GROW * L * x) / 2) : p.half;
      const q = add(c, ac, side * half);
      pts.push([q[0], q[1], q[2], planeRadius(q, p.n, p.d)]);
    }
  };
  for (const p of surf.parts) edge(p, -1, false);
  for (const p of [...surf.parts].reverse()) edge(p, 1, true);
  // closed back to its start
  if (pts.length) pts.push(pts[0].slice());
  // the centre line (the line the blade flies), after a break (two points of no width: nothing drawn between them)
  if (pts.length) {
    pts.push([...pts[pts.length - 1].slice(0, 4), 1]);
    const c0 = surf.parts[0].a;
    pts.push([c0[0], c0[1], c0[2], planeRadius(c0, surf.parts[0].n, surf.parts[0].d), 1]);
  }
  for (const p of surf.parts) {
    const n0 = Math.max(4, Math.floor(per / 2));
    for (let k = 0; k <= n0 && pts.length < max; k++) { const c = add(p.a, sub(p.b, p.a), k / n0); pts.push([c[0], c[1], c[2], planeRadius(c, p.n, p.d)]); }
  }
  // the band itself, after a break: pairs across each part (left edge with its partner on the right,
  // p[5]; p[6] how far along the whole ribbon, for its fading), begun by a pair of no width
  const out = pts.slice(0, max - 2 - 2 * (BAND + 1));
  if (out.length) out.push([...out[out.length - 1].slice(0, 4), 1]);
  let total = 0; for (const p of surf.parts) total += len(sub(p.b, p.a));
  let done = 0, first = true;
  for (const p of surf.parts) {
    const L = len(sub(p.b, p.a)), ac = norm(cross(norm(sub(p.b, p.a)), p.n)), nb = Math.max(2, Math.round(BAND * L / total));
    for (let k = 0; k <= nb; k++) {
      const x = k / nb, c = add(p.a, sub(p.b, p.a), x), half = p.dive ? Math.min(p.half, (QI_SPAN0 + QI_GROW * L * x) / 2) : p.half;
      const l = add(c, ac, -half), r = add(c, ac, half), f = (done + L * x) / total;
      const pt = [l[0], l[1], l[2], planeRadius(l, p.n, p.d), 0, [r[0], r[1], r[2], planeRadius(r, p.n, p.d)], f];
      if (first) { out.push([...pt.slice(0, 6), f, 1]); first = false; }
      out.push(pt);
    }
    done += L;
  }
  return out;
}
const BAND = 40;          // pairs across the band, the whole ribbon
