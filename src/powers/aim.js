// Where the reticle points: the line of sight through the middle of the screen, marched along the
// height function until it meets the ground or the water (0.2 to 0.6 ms a pick in Node), or the
// point at the ability's reach in the air. Uses hs.height directly (never rig.heightAt, which
// keeps state the walker reads), after the app's own ground query of the frame.

// out: { at: [x,y,z] planet m, hit: bool (ground or water met), water: bool, dist m, up: [unit] at the point }
export function aimPick(hs, R, from, dir, reach, out = {}) {
  let t = 0, prevT = 0, prevAbove = Infinity, hitT = -1, water = false;
  const px = from[0], py = from[1], pz = from[2];
  const above = (s) => {
    const x = px + dir[0] * s, y = py + dir[1] * s, z = pz + dir[2] * s, r = Math.hypot(x, y, z);
    const h = hs.height(x / r, y / r, z / r, Math.max(1, s * 0.002));
    return { a: r - R - h, w: hs.waterDepth > 0 };
  };
  for (let i = 0; i < 160 && t <= reach; i++) {
    const s = above(t);
    if (s.a <= 0) {
      // (halve between the last point above and this one)
      let lo = prevT, hi = t;
      for (let k = 0; k < 10; k++) { const m = 0.5 * (lo + hi), q = above(m); if (q.a > 0) lo = m; else { hi = m; water = q.w; } }
      hitT = hi; if (!water) water = s.w; break;
    }
    prevT = t; prevAbove = s.a;
    t += Math.max(0.5, Math.min(0.5 * s.a, 0.02 * t + 50), 0.01 * t);
  }
  const d = hitT >= 0 ? hitT : reach;
  out.at = [px + dir[0] * d, py + dir[1] * d, pz + dir[2] * d];
  out.hit = hitT >= 0; out.water = hitT >= 0 && water; out.dist = d;
  const r = Math.hypot(out.at[0], out.at[1], out.at[2]);
  out.up = [out.at[0] / r, out.at[1] / r, out.at[2] / r];
  return out;
}

// A point dropped onto the ground straight below (for things placed at a point in the air).
export function groundUnder(hs, R, p, out = {}) {
  const r = Math.hypot(p[0], p[1], p[2]), u = [p[0] / r, p[1] / r, p[2] / r];
  const h = hs.height(u[0], u[1], u[2], 1);
  out.at = [u[0] * (R + h), u[1] * (R + h), u[2] * (R + h)]; out.up = u; out.h = h; out.water = hs.waterDepth > 0;
  return out;
}
