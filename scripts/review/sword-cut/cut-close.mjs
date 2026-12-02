// A sword's cut in the clouds as it closes (src/sky/powerSky.js, the SKY_DIST cut in src/sky/skyGlsl.js),
// with the real modules, the low layer's axes the planet's (no steering):
//  1. the cut "shut" (U near CUT_UMAX) just before it is dropped: what the far readers (skyKeepJS: the far
//     shell, the shade atlas, the sheets) keep on its middle plane, against the march's share; the frame after
//  2. the cloud pushed aside (keep > 1) as each reader takes it at one place beside the gap
//  3. many casts: the list's overflow closes cuts in 6 s and drops one that is still open
import { PowerSky, POWER_SKY } from '/home/user/what-it-s-best-at/src/sky/powerSky.js';
import { SKY_UNIFORMS, SKY_DIST, skyKeepJS, skyGapJS, skyGapShareJS, skyGapSDJS, skyLatticeKeepJS, skySelectJS } from '/home/user/what-it-s-best-at/src/sky/skyGlsl.js';
import haven from '/home/user/what-it-s-best-at/src/worlds/haven.js';

const R = haven.radius, D = Math.PI / 180;
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const norm = (a) => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; };
const lat = -48.55 * D, lon = 49.06 * D;
const F = { up: [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)], east: [-Math.sin(lon), Math.cos(lon), 0], north: [-Math.sin(lat) * Math.cos(lon), -Math.sin(lat) * Math.sin(lon), Math.cos(lat)] };
const place = (e, n, h) => { const d = norm(add(add(F.up, F.east, e / R), F.north, n / R)); return [d[0] * (R + h), d[1] * (R + h), d[2] * (R + h)]; };
const dist = () => ({ uSkyDist: SKY_UNIFORMS.uSkyDist.value, uSkyDistN: SKY_UNIFORMS.uSkyDistN.value });
const DT = 1 / 30;

// ---- 1. a cleave's cut (width 250: halfWidth 125), the clouds at 2 000 m; 10 km long east-west
{
  const ps = new PowerSky(null); ps.setWorld(haven);
  const h = ps.cut({ a: place(-5000, 0, 2000), b: place(5000, 0, 2000), n: F.north, halfWidth: 125, span: 3000, life: 120 });
  let t = 0, last = null;
  const probe = () => {
    let minKeep = 1, wide = 0, open = 0, xs = 0;
    for (let x = -4000; x <= 4000; x += 50) {
      xs++;
      const k0 = skyKeepJS(dist(), place(x, 0, 2000));
      minKeep = Math.min(minKeep, k0);
      let w = 0; for (let y = 0; y < 600; y += 5) if (skyKeepJS(dist(), place(x, y, 2000)) < 0.95) w = y;
      wide = Math.max(wide, w);
      if (skyGapJS(dist(), 0, place(x, 0, 2000))[0] < 0) open++;
    }
    // the near march: the share of a 40 m step across the middle plane (a ray going north through it at 2 000 m)
    let share = 0;
    for (let x = -4000; x <= 4000; x += 50) { const o = place(x, -1000, 2000), d = norm(add(place(x, 1000, 2000), o, -1)); share = Math.max(share, skyGapShareJS(dist(), o, d, 980, 1020)); }
    return { minKeep, wide, open: open / xs, share };
  };
  const rows = [];
  for (let f = 0; f < 121 * 30; f++) {
    ps.update(DT, t += DT, { R });
    if (!h.alive) { const p = probe(); rows.push(`  t ${t.toFixed(2)} s: dropped; far readers keep at least ${p.minKeep.toFixed(2)} on the middle plane`); break; }
    if (f % (10 * 30) === 0 || h.age > 119.8) { const p = probe(); last = `  t ${t.toFixed(2)} s, k ${h.k.toFixed(3)}, U ${(SKY_DIST.CUT_UMAX * Math.pow(1 - h.k, 2.3)).toFixed(2)}: line open (sd < 0) ${(100 * p.open).toFixed(0)} %; far readers keep at least ${p.minKeep.toFixed(2)} on the middle plane, thinned (keep < 0.95) out to ${p.wide} m either side; the march's share of a 40 m step across it ${p.share.toFixed(3)}`; if (f % (10 * 30) === 0) rows.push(last); }
  }
  console.log('1. a cut closing (cleave, halfWidth 125, life 120):');
  console.log(rows.slice(0, -1).join('\n')); console.log(last); console.log(rows[rows.length - 1]);
}

// ---- 2. the cloud pushed aside, as each reader takes it, 60 m outside a fresh cut's gap
{
  const ps = new PowerSky(null); ps.setWorld(haven);
  ps.cut({ a: place(-5000, 0, 2000), b: place(5000, 0, 2000), n: F.north, halfWidth: 125, span: 3000, life: 120 });
  for (let k = 0; k < 30 * 10; k++) ps.update(DT, k * DT, { R });
  const hw = SKY_UNIFORMS.uSkyDist.value[7];
  console.log(`2. a cut 10 s old (half-width now ${hw.toFixed(0)} m): the cloud beside it, at y m north of its middle plane`);
  for (const y of [hw + 20, hw + 60, hw + 150, hw + 250]) {
    const p = place(0, y, 2000), far = skyKeepJS(dist(), p), sd = skyGapSDJS(dist(), p);
    // the march's step there (a ray going east along it at that place, a 40 m step): (1 - share) x lattices
    const o = place(-1000, y, 2000), d = norm(add(place(1000, y, 2000), o, -1));
    const march = (1 - skyGapShareJS(dist(), o, d, 980, 1020)) * skyLatticeKeepJS(dist(), p);
    console.log(`  y ${y.toFixed(0)} m: far shell / shade / sheets / the march's look toward the Sun keep ${far.toFixed(3)}; the march's own density keeps ${march.toFixed(3)}; the surface's signed distance ${sd.toFixed(1)} m (no lip: the heap there is as before)`);
  }
}

// ---- 3. a player casting the cleave at its cool-down (3.5 s): two marks a cast (64 km)
{
  const ps = new PowerSky(null); ps.setWorld(haven);
  const marks = [];
  let t = 0;
  const cast = (k) => { for (let i = 0; i < 2; i++) marks.push({ cast: k, i, h: ps.cut({ a: place(-30000 + 30000 * i, 2000 * k, 2000), b: place(30000 * i, 2000 * k, 2000), n: F.north, halfWidth: 125, span: 3000, speed: 6000, delay: 30000 * i / 6000, life: 120 }) }); };
  const log = [];
  let dropped = null;
  for (let f = 0; f < 30 * 30; f++) {
    if (f % Math.round(3.5 * 30) === 0 && f / Math.round(3.5 * 30) < 5) {
      const before = marks.map((m) => ({ m, alive: m.h.alive, k: m.h.k, U: SKY_DIST.CUT_UMAX * Math.pow(1 - m.h.k, 2.3) }));
      cast(f / Math.round(3.5 * 30));
      for (const b of before) if (b.alive && !b.m.h.alive) dropped = dropped || `cast ${b.m.cast} piece ${b.m.i} dropped in one frame at t ${t.toFixed(1)} s with k ${b.k.toFixed(2)} (U ${b.U.toFixed(2)}: still open where the waves are below ${(-(1 - 1 / Math.max(b.U, 1e-6)) / SKY_DIST.CUT_A).toFixed(2)})`;
    }
    ps.update(DT, t += DT, { R });
  }
  for (const m of marks) log.push(`  cast ${m.cast} piece ${m.i}: ${m.h.alive ? 'alive' : 'gone'}, life set to ${m.h.life.toFixed(1)} s (asked 120)`);
  console.log('3. the cleave cast five times, 3.5 s apart (two marks a cast):');
  console.log(log.join('\n'));
  console.log('  ' + (dropped || 'none dropped while open'));
}
