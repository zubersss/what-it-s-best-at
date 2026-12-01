// Where the reticle points: the line of sight through the middle of the screen, marched along the
// height function until it meets the ground or the water (0.2 to 0.6 ms a pick in Node), or the
// point at the ability's reach in the air. Uses hs.height directly (never rig.heightAt, which
// keeps state the walker reads), after the app's own ground query of the frame. The height
// function's ground is the water's surface where there is water (hs.waterDepth > 0 after a call),
// so a line of sight over a lake stops on the lake.
//
// Pure JavaScript (no three, no DOM): the page and the Node tests (scripts/powers-controls-test.mjs)
// run the same pick. No allocation a call once `out` has its arrays.

const BISECT = 12;              // halvings between the last point above the ground and the first under it (12: under 1 m from 4 km)
const STEPS = 200;              // the march's longest walk (each step at most 2 % of the way + 50 m: 30 km in under 200)

let _a = 0, _w = false;          // (the last sample: height over the ground, water there)
let _calls = 0;                 // height calls of the last pick (tests, the HUD)
export const aimCalls = () => _calls;

function sample(hs, R, px, py, pz, dx, dy, dz, s) {
  const x = px + dx * s, y = py + dy * s, z = pz + dz * s, r = Math.hypot(x, y, z);
  // (finer ground near the eye; at 10 km a 20 m wavelength, as the drawn ground there)
  const h = hs.height(x / r, y / r, z / r, s * 0.002 > 1 ? s * 0.002 : 1);
  _calls++;
  _a = r - R - h; _w = hs.waterDepth > 0;
}

// from: [x,y,z] planet m (the eye); dir: unit; reach: m.
// out: { at: [x,y,z] planet m, hit: bool (ground or water met), water: bool, dist m, up: [unit] at the point }
export function aimPick(hs, R, from, dir, reach, out = {}) {
  _calls = 0;
  const px = from[0], py = from[1], pz = from[2], dx = dir[0], dy = dir[1], dz = dir[2];
  let t = 0, prevT = 0, hitT = -1, water = false;
  for (let i = 0; i < STEPS && t <= reach; i++) {
    sample(hs, R, px, py, pz, dx, dy, dz, t);
    if (_a <= 0) {
      if (i === 0) { hitT = 0; water = _w; break; }        // (the eye under the ground: the eye itself)
      // (halve between the last point above and this one)
      let lo = prevT, hi = t; water = _w;
      for (let k = 0; k < BISECT; k++) {
        const m = 0.5 * (lo + hi);
        sample(hs, R, px, py, pz, dx, dy, dz, m);
        if (_a > 0) lo = m; else { hi = m; water = _w; }
      }
      hitT = hi; break;
    }
    prevT = t;
    // (half the height over the ground: a slope under 2 is never stepped through; never more than
    // 2 % of the way plus 50 m, never less than 1 % of it)
    let step = 0.5 * _a; const far = 0.02 * t + 50, least = 0.01 * t;
    if (step > far) step = far;
    if (step < least) step = least;
    if (step < 0.5) step = 0.5;
    if (t < reach && t + step > reach) step = reach - t;     // (the last step lands on the reach itself)
    t += step;
  }
  const d = hitT >= 0 ? hitT : reach;
  const at = out.at || (out.at = [0, 0, 0]), up = out.up || (out.up = [0, 0, 1]);
  at[0] = px + dx * d; at[1] = py + dy * d; at[2] = pz + dz * d;
  out.hit = hitT >= 0; out.water = hitT >= 0 && water; out.dist = d;
  const r = Math.hypot(at[0], at[1], at[2]) || 1;
  up[0] = at[0] / r; up[1] = at[1] / r; up[2] = at[2] / r;
  out.calls = _calls;
  return out;
}

// How far the reticle looks for an ability (m), from its numbers at full charge (powerDefs.size(def, 1)):
// the same at every charge, so a target does not drop out of reach while the ring fills.
//   'dir'   (thrown from the hand along the line of sight): as far as the thing goes: its range
//           or reach; a ball in flight as far as it flies in 20 s
//   'point', 'path' (struck where the reticle meets the ground): ten times the area's radius,
//           at least 3 km, at most 25 km
//   'line'  (a cut begun at the aim point): an eighth of its length, at least 3 km
//   'self'  (round the flier): nothing to look for
export const REACH = { least: 3000, most: 25000, areaK: 10, flight: 20, lineK: 1 / 8 };
export function aimReach(def, full) {
  switch (def.aim) {
    case 'dir': return full.range || full.reach || (full.speed ? full.speed * REACH.flight : REACH.least);
    case 'line': return Math.max(REACH.least, (full.length || 0) * REACH.lineK);
    case 'self': return 0;
    default: {
      const r = (full.r || full.crater || 0) * (full.reachK || 1);
      return Math.min(REACH.most, Math.max(REACH.least, REACH.areaK * r));
    }
  }
}

// A point dropped onto the ground straight below (for things placed at a point in the air).
// (fresh arrays each call: an ability may keep out.at)
export function groundUnder(hs, R, p, out = {}) {
  const r = Math.hypot(p[0], p[1], p[2]), u = [p[0] / r, p[1] / r, p[2] / r];
  const h = hs.height(u[0], u[1], u[2], 1);
  out.at = [u[0] * (R + h), u[1] * (R + h), u[2] * (R + h)]; out.up = u; out.h = h; out.water = hs.waterDepth > 0;
  return out;
}
