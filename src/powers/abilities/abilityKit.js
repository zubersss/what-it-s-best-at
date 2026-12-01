// Small helpers the abilities share (planet-fixed metres, [x, y, z] arrays). Pure JavaScript: the
// page and the Node tests alike. Nothing here keeps state.

export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export function norm(a) { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
// a + d * t
export const along = (a, d, t) => [a[0] + d[0] * t, a[1] + d[1] * t, a[2] + d[2] * t];
export const lerp3 = (a, b, f) => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
export const upOf = (p) => norm(p);
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const smooth = (x) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };

// The part of d along the ground at a place (unit), or null when d is (nearly) straight up or down.
export function flat(d, up) {
  const k = dot(d, up), h = [d[0] - up[0] * k, d[1] - up[1] * k, d[2] - up[2] * k], l = len(h);
  return l < 1e-3 ? null : [h[0] / l, h[1] / l, h[2] / l];
}
// A unit vector along the ground across `fwd` (to its right seen from above).
export const across = (fwd, up) => norm(cross(fwd, up));
// Some direction along the ground at a place (when nothing gives one).
export function anyFlat(up) { return norm(cross(up, Math.abs(up[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])); }
// Turn v about the unit axis k by a (radians).
export function turn(v, k, a) {
  const c = Math.cos(a), s = Math.sin(a), d = dot(k, v), x = cross(k, v);
  return [v[0] * c + x[0] * s + k[0] * d * (1 - c), v[1] * c + x[1] * s + k[1] * d * (1 - c), v[2] * c + x[2] * s + k[2] * d * (1 - c)];
}

// The ground under p (ctx.ground: { at, up, h, water }) as a fresh object.
export function groundAt(ctx, p) { return ctx.ground(p, {}); }
// Height of p over the ground (m) and the ground's record (out).
export function overGround(ctx, p, out = {}) { ctx.ground(p, out); return len(p) - len(out.at); }

// Metres from the listener (the camera) to a place; 0 when there is no camera (tests).
export function heard(ctx, at) {
  const c = ctx.rig?.pos;
  return c ? Math.hypot(at[0] - c.x, at[1] - c.y, at[2] - c.z) : 0;
}
// How strongly a thing at `at` of reach `reach` shakes the view: 1 at its middle, fading out to 6 reaches.
export function nearness(ctx, at, reach) {
  const d = heard(ctx, at);
  return 1 / (1 + (d / Math.max(1, reach)) ** 2);
}
// A sound, if there is sound (a loop returns its handle, or null).
export function sound(ctx, kind, power, at) { return ctx.audio?.power?.(kind, { power, dist: heard(ctx, at) }) || null; }

// A random point of a disc of radius r round `at` (uniform over its area), on the ground.
export function inDisc(ctx, at, r, up = upOf(at)) {
  const e = anyFlat(up), n = cross(up, e), a = ctx.random() * Math.PI * 2, d = r * Math.sqrt(ctx.random());
  return [at[0] + (e[0] * Math.cos(a) + n[0] * Math.sin(a)) * d, at[1] + (e[1] * Math.cos(a) + n[1] * Math.sin(a)) * d, at[2] + (e[2] * Math.cos(a) + n[2] * Math.sin(a)) * d];
}
// A random spin (rad/s about a random axis) of up to `w`.
export function spinOf(ctx, w) { return [(ctx.random() - 0.5) * 2 * w, (ctx.random() - 0.5) * 2 * w, (ctx.random() - 0.5) * 2 * w]; }

// Trees thrown, bounded: at most `max` bodies in the air at once for an ability (the brief: 40 for
// wind and fire, 120 for gravity and the sword), counted as those thrown within the last `flight` s.
export class ThrowBudget {
  constructor(max, flight = 6) { this.max = max; this.flight = flight; this.times = []; }
  left(age) { while (this.times.length && age - this.times[0] > this.flight) this.times.shift(); return Math.max(0, this.max - this.times.length); }
  took(age, n = 1) { for (let i = 0; i < n; i++) this.times.push(age); }
}
