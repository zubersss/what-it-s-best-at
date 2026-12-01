// The powers' winds where they blow now (a gale's cone, a tornado's swirl, a blast's ring): a short
// list every swaying thing reads (trees, far trees, grass, flowers, pollen, leaves, the robe), so
// one gust bends them all alike. Transient: what stays bent is a mark (scars.js `lean`/`press`).
// Shared by reference (spread GUST_UNIFORMS into a material's uniforms); written once a frame by
// Powers before anything is drawn. GLSL: GUST_GLSL (gustAt), with its JS twin gustAtJS.
import * as THREE from 'three';

export const GUSTS = 4;           // at most this many at once (2 vec4 each)

// uGust[2i]   = (centre - camera, planet axes m; radius m: the gust fades from 0.6 radius to radius)
// uGust[2i+1] = (axis xyz; speed m/s): axis zero: radial (speed > 0 outward, < 0 inward);
//               axis of length 1: along it; axis of length 2: a swirl round it (counter-clockwise
//               seen from where it points), with a fifth of the speed inward
export const GUST_UNIFORMS = {
  uGust: { value: Array.from({ length: 2 * GUSTS }, () => new THREE.Vector4()) },
};

export const GUST_GLSL = /* glsl */`
#ifndef POWER_GUSTS
#define POWER_GUSTS
uniform vec4 uGust[${2 * GUSTS}];
// The powers' wind at a place (camera-relative, planet axes): a velocity in m/s.
vec3 gustAt(vec3 rel) {
  vec3 s = vec3(0.0);
  for (int i = 0; i < ${GUSTS}; i++) {
    vec4 a = uGust[2 * i], b = uGust[2 * i + 1];
    if (b.w == 0.0) continue;
    vec3 d = rel - a.xyz;
    float r = length(d), k = 1.0 - smoothstep(0.6 * a.w, a.w, r);
    if (k <= 0.0) continue;
    float L = length(b.xyz);
    vec3 out1 = d / max(r, 1e-3);
    vec3 v = L < 0.5 ? out1 * sign(b.w) : L > 1.5 ? normalize(cross(b.xyz, d) + 1e-4 * out1) - 0.2 * out1 : b.xyz;
    s += v * abs(b.w) * k;
  }
  return s;
}
#endif
`;

const _v = new THREE.Vector3();
// The same in JavaScript (tests, the robe, leaves on the CPU): rel [x,y,z], out [x,y,z].
export function gustAtJS(u, rel, out = [0, 0, 0]) {
  out[0] = out[1] = out[2] = 0;
  for (let i = 0; i < GUSTS; i++) {
    const a = u[2 * i], b = u[2 * i + 1];
    if (b.w === 0) continue;
    const dx = rel[0] - a.x, dy = rel[1] - a.y, dz = rel[2] - a.z, r = Math.hypot(dx, dy, dz);
    const t = Math.min(1, Math.max(0, (r - 0.6 * a.w) / (0.4 * a.w))), k = 1 - t * t * (3 - 2 * t);
    if (k <= 0) continue;
    const L = Math.hypot(b.x, b.y, b.z), rr = Math.max(r, 1e-3), ox = dx / rr, oy = dy / rr, oz = dz / rr;
    let vx, vy, vz;
    if (L < 0.5) { const s = Math.sign(b.w); vx = ox * s; vy = oy * s; vz = oz * s; }
    else if (L > 1.5) {
      _v.set(b.y * dz - b.z * dy + 1e-4 * ox, b.z * dx - b.x * dz + 1e-4 * oy, b.x * dy - b.y * dx + 1e-4 * oz).normalize();
      vx = _v.x - 0.2 * ox; vy = _v.y - 0.2 * oy; vz = _v.z - 0.2 * oz;
    } else { vx = b.x; vy = b.y; vz = b.z; }
    const s = Math.abs(b.w) * k;
    out[0] += vx * s; out[1] += vy * s; out[2] += vz * s;
  }
  return out;
}

// Powers writes the frame's gusts: list of { at: [x,y,z] planet m, radius, axis: [x,y,z] | null, mode: 'out'|'in'|'along'|'swirl', speed }.
export function setGusts(list, cam) {
  const u = GUST_UNIFORMS.uGust.value;
  for (let i = 0; i < GUSTS; i++) {
    const g = list[i], a = u[2 * i], b = u[2 * i + 1];
    if (!g) { a.set(0, 0, 0, 1); b.set(0, 0, 0, 0); continue; }
    a.set(g.at[0] - cam.x, g.at[1] - cam.y, g.at[2] - cam.z, g.radius);
    const ax = g.axis || [0, 0, 0], L = Math.hypot(ax[0], ax[1], ax[2]) || 1;
    if (g.mode === 'along') b.set(ax[0] / L, ax[1] / L, ax[2] / L, g.speed);
    else if (g.mode === 'swirl') b.set(2 * ax[0] / L, 2 * ax[1] / L, 2 * ax[2] / L, g.speed);
    else b.set(0, 0, 0, g.mode === 'in' ? -Math.abs(g.speed) : Math.abs(g.speed));
  }
}
