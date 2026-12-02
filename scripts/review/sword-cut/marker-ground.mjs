// Replay: the qi's marker on Haven's real land. The outline is qiOutline(qiSurface(cast, z)) exactly as
// Powers._step builds it; each point is then put on the ground as fx.js _markBuild does (the ground at
// wl = max(1, big / 60), big = max(span, range); lifted 0.4 + 0.004 * dist; flagged "the ground stands
// above the blade" (drawn solid) when R + h + lift > the blade's radius there). Against it: does the
// ground at full detail (wl 1, what the deform op shaves) actually stand above the blade there?
//   node scripts/review/sword-cut/marker-ground.mjs
process.chdir('/home/user/what-it-s-best-at');
const { loadWorld } = await import('/home/user/what-it-s-best-at/scripts/lib/loadWorld.mjs');
const { aimPick } = await import('/home/user/what-it-s-best-at/src/powers/aim.js');
const { qiSurface, qiOutline } = await import('/home/user/what-it-s-best-at/src/powers/swordSurface.js');
const { POWERS, sizeHeld, chargeOf } = await import('/home/user/what-it-s-best-at/src/powers/powerDefs.js');
const { world, hs } = await loadWorld('haven');
const R = world.radius, RAD = Math.PI / 180, SW = POWERS.find((p) => p.id === 'sword'), DEF = SW.abilities[0];
const dirOf = (lat, lon) => { const c = Math.cos(lat * RAD); return [c * Math.cos(lon * RAD), c * Math.sin(lon * RAD), Math.sin(lat * RAD)]; };
const norm = (a) => { const l = Math.hypot(...a); return a.map((x) => x / l); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const ground = (u, wl) => { let h = hs.height(u[0], u[1], u[2], wl); const w = hs.waterDepth; return { h: w > 0 ? h : h, wet: w > 0 }; };

function view(lat, lon, over, heading, pitch, held, cutSteps = 0) {
  const u = dirOf(lat, lon), g = hs.height(u[0], u[1], u[2], 1), eye = u.map((x) => x * (R + Math.max(g, 0) + over));
  const e = norm([-u[1], u[0], 0]), n = cross(u, e), h = heading * RAD, p = pitch * RAD;
  const f = norm([0, 1, 2].map((i) => n[i] * Math.cos(h) * Math.cos(p) + e[i] * Math.sin(h) * Math.cos(p) + u[i] * Math.sin(p)));
  const a = aimPick(hs, R, eye, f, 30000, {});
  const charge = chargeOf(SW, held), z = sizeHeld(DEF, charge, held, cutSteps, 0);
  const hand = eye.map((x, i) => x + f[i] * 4 - u[i] * 0.9);
  const lu = u, fd = f[0] * lu[0] + f[1] * lu[1] + f[2] * lu[2], hd = norm(f.map((x, i) => x - lu[i] * fd));
  const cast = { from: hand, dir: norm(a.at.map((x, i) => x - hand[i])), at: a.at, hit: a.hit, up: a.up, heading: hd, view: f, eye, self: hand };
  const ol = qiOutline(qiSurface(cast, z), 250);
  const wl = Math.max(1, Math.max(z.span, z.range) / 60);
  let pts = 0, drawnSolid = 0, trulyAbove = 0, falseSolid = 0, missed = 0, maxErr = 0, hidden = 0;
  const one = (q) => {
    const r = Math.hypot(q[0], q[1], q[2]), d = [q[0] / r, q[1] / r, q[2] / r];
    const c = ground(d, wl), fn = ground(d, 1);
    if (c.wet || fn.wet || !(q[3] > 0 && q[3] < Infinity)) return;
    const dist = Math.hypot(q[0] - eye[0], q[1] - eye[1], q[2] - eye[2]), lift = 0.4 + 0.004 * dist;
    const solid = R + c.h + lift > q[3], above = R + fn.h > q[3];
    const drawnAt = Math.max(R + c.h + lift, q[3]);
    pts++; if (solid) drawnSolid++; if (above) trulyAbove++;
    if (solid && !above) falseSolid++;
    if (!solid && above) missed++;
    if (drawnAt < R + fn.h - 0.5) hidden++;          // drawn under the real ground (only the faint pass shows it)
    maxErr = Math.max(maxErr, Math.abs(c.h - fn.h));
  };
  for (const q of ol) { one(q); if (q[5]) one(q[5]); }
  console.log(`${String(over).padStart(4)} m up, pitch ${pitch}, held ${held} s: aim ${a.hit ? 'on the ground' : 'on nothing'} ${a.dist.toFixed(0)} m off; band ${z.span.toFixed(0)} m, blade ${z.cutH.toFixed(2)} m, range ${(z.range / 1000).toFixed(1)} km; marker's ground at wl ${wl.toFixed(0)} m`);
  console.log(`     ${pts} points on land: drawn solid ("the ground rises through the blade") ${drawnSolid}, truly above the blade at full detail ${trulyAbove}; solid but not cut ${falseSolid}, cut but not solid ${missed}; drawn under the real ground ${hidden}; worst ground error ${maxErr.toFixed(1)} m`);
}
const s0 = world.scene.start;
view(s0.lat, s0.lon, s0.eye, s0.heading, -4, 1);
view(s0.lat, s0.lon, s0.eye, s0.heading, -4, 1, 5);         // the blade lowered 5 steps (0.45 m)
view(s0.lat, s0.lon, s0.eye, s0.heading + 60, -8, 0.5);
view(s0.lat, s0.lon, 300, s0.heading, -20, 1);
view(s0.lat, s0.lon, 300, s0.heading + 90, -12, 2.5);
