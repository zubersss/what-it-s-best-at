// The powers' own shapes (docs/briefs/powers.md, part G): the crescents of wind and of sword
// light, the fireball, the stream of flame, the tornado's funnel, the black sphere and its disc,
// the spectral swords, the colossal sword, the dome, shock rings on the ground and in the air,
// the falling star, the aim marker on the ground. Each call returns a handle the ability moves
// and ends; everything is drawn by Powers in its scenes (with the terrain's depth, and again in
// the eye's slice). Emissive shapes are added (alpha left alone, times uExposure); lit ones go
// through the lighting chunk.
//
// STUB: the interface the abilities call. Built in part G.
const handle = (o) => ({ alive: true, end() { this.alive = false; }, ...o });

export class PowerFx {
  constructor() {}
  setWorld(world) {}
  // { from, dir (unit), up (unit: the crescent's plane is dir x up), span m, colour, glow, thickness m }: move with .at
  crescent(o) { return handle({ at: o.from, ...o }); }
  // { at, radius, colour, glow } : a burning sphere; .at, .radius
  fireball(o) { return handle(o); }
  // { from, dir, reach, half (rad), colour }: a held stream of flame; .from, .dir, .reach
  flame(o) { return handle(o); }
  // { at (ground), radius, height, spin (rad/s), colour }: .at, .radius, .height
  tornado(o) { return handle(o); }
  // { at, radius (the black core), disc (m: the bright disc's reach) }: .at, .radius
  blackHole(o) { return handle(o); }
  // { count, colour, glow }: n spectral swords; set each with .set(i, pos [x,y,z], dir (unit, tip), up, length, alpha)
  swords(o) { return handle({ set() {}, ...o }); }
  // { at, dir (blade's tip), up, length m, width m, colour, glow }: the colossal sword; .at, .dir, .alpha
  giantSword(o) { return handle(o); }
  // { at, radius, colour, glow }: a dome of light; .radius, .alpha
  dome(o) { return handle(o); }
  // { at (ground), up, radius, width, colour, glow, speed (m/s) }: a ring racing out; .radius
  ring(o) { return handle(o); }
  // { from, to, radius, colour }: a falling burning rock; .at
  meteor(o) { return handle(o); }
  // { a, b, width, colour, glow, life }: a line of light across the sky (the sky's own slot)
  skyLine(o) { return handle(o); }
  // the ground marker while charging: { kind: 'ring'|'cone'|'strip'|'line'|'dome', at, up, dir, size: {r, reach, half, width, length}, colour } or null
  marker(m) {}
  update(dt, rig, clock) {}
  clear() {}
}
