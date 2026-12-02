// A cut told to close early (Handle.end, as PowerSky._add does when the list is nearly full): its half-width
// the frame before and the frame after, and how long it then takes to shut.
import { PowerSky } from '/home/user/what-it-s-best-at/src/sky/powerSky.js';
import { SKY_UNIFORMS } from '/home/user/what-it-s-best-at/src/sky/skyGlsl.js';
import haven from '/home/user/what-it-s-best-at/src/worlds/haven.js';
const R = haven.radius, D = Math.PI / 180, lat = -48.55 * D, lon = 49.06 * D;
const up = [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)], east = [-Math.sin(lon), Math.cos(lon), 0];
const at = (m, h) => { const a = m / R, c = Math.cos(a), s = Math.sin(a); return [(up[0] * c + east[0] * s) * (R + h), (up[1] * c + east[1] * s) * (R + h), (up[2] * c + east[2] * s) * (R + h)]; };
const ps = new PowerSky(null); ps.setWorld(haven);
const h = ps.cut({ a: at(-5000, 2000), b: at(5000, 2000), halfWidth: 125, span: 3000, life: 120 });
let t = 0; for (let f = 0; f < 7 * 30; f++) ps.update(1 / 30, t += 1 / 30, { R });
const hw0 = SKY_UNIFORMS.uSkyDist.value[7];
h.end(6);
ps.update(1 / 30, t += 1 / 30, { R });
const hw1 = SKY_UNIFORMS.uSkyDist.value[7];
let f = 0; while (h.alive && f < 3000) { ps.update(1 / 30, t += 1 / 30, { R }); f++; }
console.log(`a cut 7 s old, half-width ${hw0.toFixed(0)} m; told to close (end(6), as the full list does): the next frame ${hw1.toFixed(0)} m; gone ${(f / 30).toFixed(1)} s later (asked to live 120 s)`);
