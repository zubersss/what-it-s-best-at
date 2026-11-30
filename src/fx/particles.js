// Particles for the powers (docs/briefs/powers.md, part F): fire, smoke, embers, sparks, dust, steam,
// spray, chips, ash, wind streaks, sword glints. Each burst is written ONCE (its particles' start,
// velocity, seed and kind into a ring of instance attributes, the written range only) and every
// particle then moves in closed form in the vertex shader from its age (ballistic with drag,
// buoyant rise, the wind's carry): no work a particle on the CPU, no uploads while it flies.
// Drawn as camera-facing instanced quads: lit ones (smoke, dust, steam, chips) through the
// lighting chunk with destination alpha kept; glowing ones (flame, ember, spark, glint) added,
// alpha left alone, times uExposure. Fixed pool; the governor thins (setShare).
//
// STUB: the interface the abilities call. Built in part F.
export const KINDS = ['flame', 'smoke', 'ember', 'spark', 'dust', 'steam', 'spray', 'chip', 'ash', 'streak', 'glint', 'leaf'];

export class Particles {
  constructor() { this.share = 1; this.alive = 0; }
  setWorld(world) {}
  // One burst: { kind, at: [x,y,z] planet m, vel: [x,y,z] m/s (the burst's mean), spread (m/s, random
  // velocity), count, size: [start m, end m], life: [min s, max s], colour: [r,g,b] (albedo for lit
  // kinds, radiance for glowing ones), lift (m/s^2 up: smoke rises), drag (1/s), radius (m: start
  // places spread over a ball), up?: [x,y,z] (default the local up), seed }
  burst(b) {}
  // A source that keeps emitting until stopped: the same fields plus rate (per s); move it by
  // setting handle.at / handle.vel; handle.stop() ends it.
  emitter(e) { return { at: e.at, vel: e.vel, rate: e.rate || 0, stop() {}, alive: true }; }
  update(dt, rig, clock) {}
  // drawn by Powers: the scene with the terrain's depth, and again in the eye's slice
  get scene() { return null; }
  setShare(f) { this.share = f; }
  clear() {}
}
