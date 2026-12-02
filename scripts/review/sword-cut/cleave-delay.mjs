// The cleave's second box during its delay (z.L = 0): what the far readers keep at the joint, 2 s after the strike.
import { PowerSky } from '/home/user/what-it-s-best-at/src/sky/powerSky.js';
import { SKY_UNIFORMS, skyKeepJS } from '/home/user/what-it-s-best-at/src/sky/skyGlsl.js';
import { along } from '/home/user/what-it-s-best-at/src/powers/swordSurface.js';
import haven from '/home/user/what-it-s-best-at/src/worlds/haven.js';
const R = haven.radius, D = Math.PI / 180, lat = -48.55 * D, lon = 49.06 * D, g0 = 2000;
const u = [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)], t = [-Math.sin(lon), Math.cos(lon), 0];
const side = (() => { const c = [u[1] * t[2] - u[2] * t[1], u[2] * t[0] - u[0] * t[2], u[0] * t[1] - u[1] * t[0]]; const l = Math.hypot(...c); return c.map((x) => x / l); })();
const dist = () => ({ uSkyDist: SKY_UNIFORMS.uSkyDist.value, uSkyDistN: SKY_UNIFORMS.uSkyDistN.value });
const ps = new PowerSky(null); ps.setWorld(haven);
const L = 64000, top = 4000, point = (m, h = 0) => along(u, t, m, R, R + g0 + h);
for (let i = 0; i < 2; i++) { const m0 = L * i / 2, m1 = L * (i + 1) / 2, l = m1 - m0, sag = l * l / (8 * R), h = top / 2 + sag / 2; ps.cut({ a: point(m0, h), b: point(m1, h), n: side, halfWidth: 125, span: h, speed: 6000, life: 120, delay: m0 / 6000 }); }
let tt = 0; for (let f = 0; f < 60; f++) ps.update(1 / 30, tt += 1 / 30, { R });
const row = []; for (let dm = -120; dm <= 120; dm += 10) row.push(`${dm}: ${skyKeepJS(dist(), point(L / 2 + dm, 1500)).toFixed(2)}`);
console.log(`2 s after the strike (the cut has run ${(6000 * 2 / 1000).toFixed(0)} km of 64): kept at 1 500 m over the ground, m from the joint -> ${row.join(', ')}`);
