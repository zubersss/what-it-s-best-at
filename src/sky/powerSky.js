// The powers in the sky (docs/briefs/powers.md, part H): holes punched in the clouds, cuts across
// them, clouds swirled, reddened by fire, and clouds added (a mushroom over a blast, a pyrocumulus
// over a burning wood, a funnel over a tornado, the disc round the singularity) as made-up storm
// cells, so the near march, the far shells, the clouds' shadow on the land and the light on the
// figure all agree. Holes and cuts are placed in the low layer's drifting pattern, so they ride
// away with the clouds; they close over `life` seconds.
//
// STUB: the interface the abilities call. Built in part H.
export class PowerSky {
  constructor(sky) { this.sky = sky; }
  setWorld(world) {}
  // { at: [x,y,z] planet m (any height: its column is cut), radius m, life s, grow s }
  hole(o) { return { alive: true, ...o }; }
  // { a, b (planet m: the cut's line), n (unit normal of the cut's plane), halfWidth m, life s }: a straight gap through every layer it crosses
  cut(o) { return { alive: true, ...o }; }
  // { at, radius, base m, top m, spin (rad/s), tint: [r,g,b] (smoke 0.25: dark), life s, grow s }: a cloud added (a made-up cell)
  cell(o) { return { alive: true, ...o }; }
  // { at, radius, strength, colour: [r,g,b] }: clouds lit from below near a fire
  glow(o) { return { alive: true, ...o }; }
  update(dt, clock, frame) {}
  clear() {}
}
