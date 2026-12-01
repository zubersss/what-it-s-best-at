// The powers' lights: a fire, a blast, the sword's light lighting the land round it (G.uPowerLight,
// read by powerLight() in the lighting chunk: the ground, trees, grass, rocks, debris and the
// figure add it to their light), and a flash of light from everywhere for an instant (added to
// G.uFlash, which lightning also uses) with the meter told so it does not darken the land for it.
// Called by Powers every frame after the weather has written G.uFlash (App.frame step 1).
import { G } from '../render/globals.js';
import { STORM } from '../weather/storm.js';

const LIGHTS = 2;                 // the brightest two at a time (each 2 vec4 in every lit shader)
const POOL = 24;                  // lights alive at once; the two strongest at the camera are drawn
// The most light a power may throw, times the picture's exposure: a fire at night (an exposure of a
// hundred thousand and more, until the meter has caught up) would write past a half float's top
// (65 504) and the bloom would spread the Inf over the picture. Under this a lit surface stays some
// hundreds of times over white, and the meter brings it down within a second.
export const LIGHT_CAP = 2000;

export class PowerLights {
  constructor() { this.list = []; this.flashes = []; this.flashLight = 0; }

  // A light: { at: [x,y,z] planet m, colour: [r,g,b] (irradiance units: 1 is about the Sun's), power,
  // reach (m: where it is down to half), life (s), rise (s to full), flicker (0..1), follow?: () => [x,y,z] }
  // Returns the light; set .power or .at later to move it, .life = 0 to end it.
  add(l) {
    const o = { colour: [1, 0.6, 0.3], power: 1, reach: 50, life: 1, rise: 0.05, flicker: 0, age: 0, ...l };
    if (this.list.length >= POOL) this.list.shift();
    this.list.push(o);
    return o;
  }
  // A flash from the whole sky for an instant: { colour, power (irradiance), life (s), at?, reach? (fades with the camera's distance) }
  flash(f) { this.flashes.push({ colour: [1, 0.9, 0.8], power: 1, life: 0.4, age: 0, ...f }); }

  update(dt, cam, clock, shot) {
    const u = G.uPowerLight.value, cap = LIGHT_CAP / Math.max(1e-9, G.uExposure.value);
    // (each light's brightness at the camera ranks them; the strongest two are drawn)
    const ranked = [];
    for (let i = this.list.length - 1; i >= 0; i--) {
      const l = this.list[i]; l.age += dt;
      if (l.age > l.life) { this.list.splice(i, 1); continue; }
      if (l.follow) l.at = l.follow();
      const k = Math.min(1, l.age / Math.max(1e-3, l.rise)) * Math.min(1, (l.life - l.age) / Math.min(0.5 * l.life, 1.5));
      const fl = l.flicker ? 1 - l.flicker * (0.5 + 0.5 * Math.sin(clock * 23.0 + i * 1.7) * Math.sin(clock * 9.3 + i)) : 1;
      const p = Math.min(cap, l.power * k * (shot ? 1 : fl));
      const d = Math.hypot(l.at[0] - cam.x, l.at[1] - cam.y, l.at[2] - cam.z);
      ranked.push({ l, p, rank: p / (1 + (d / l.reach) ** 2) });
    }
    ranked.sort((a, b) => b.rank - a.rank);
    for (let i = 0; i < LIGHTS; i++) {
      const r = ranked[i], a = u[2 * i], c = u[2 * i + 1];
      if (!r) { a.set(0, 0, 0, 0); c.set(0, 0, 0, 0); continue; }
      a.set(r.l.at[0] - cam.x, r.l.at[1] - cam.y, r.l.at[2] - cam.z, r.l.reach);
      c.set(r.l.colour[0] * r.p, r.l.colour[1] * r.p, r.l.colour[2] * r.p, 0);
    }
    // flashes: into the light from everywhere, and the meter told (post.js meterTarget's flash)
    let fr = 0, fg = 0, fb = 0, most = 0;
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const f = this.flashes[i]; f.age += dt;
      if (f.age > f.life) { this.flashes.splice(i, 1); continue; }
      let k = Math.exp(-4 * f.age / f.life);
      if (f.at) { const d = Math.hypot(f.at[0] - cam.x, f.at[1] - cam.y, f.at[2] - cam.z); k /= 1 + (d / (f.reach || 5000)) ** 2; }
      fr += f.colour[0] * f.power * k; fg += f.colour[1] * f.power * k; fb += f.colour[2] * f.power * k;
      most = Math.max(most, k);
    }
    { const m = Math.max(fr, fg, fb); if (m > cap) { fr *= cap / m; fg *= cap / m; fb *= cap / m; } }
    G.uFlash.value.x += fr; G.uFlash.value.y += fg; G.uFlash.value.z += fb;
    if (most > 0.05) STORM.flash = Math.max(STORM.flash || 0, most);
    this.flashLight = most;
  }

  clear() { this.list.length = 0; this.flashes.length = 0; for (const v of G.uPowerLight.value) v.set(0, 0, 0, 0); }
  get active() { return this.list.length > 0 || this.flashes.length > 0; }
}
