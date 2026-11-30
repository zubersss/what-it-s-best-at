// The powers on water (docs/briefs/powers.md, part D): rings racing out from every strike, the sea
// parted along a cut for a few seconds, water boiling under fire. Read by the ground's shader
// (water is the ground's own surface) and, the same rule, by the CPU (waveHeightAt, the walker).
//
// STUB: the interface the abilities call. Built in part D.
export class PowerWater {
  constructor() {}
  // { at: [x,y,z] planet m (on the water), energy (m: the first crest's height), speed m/s }
  ring(o) { return { alive: true, ...o }; }
  // { a, b, halfWidth m, life s }: the water drawn away along a line to its bed
  part(o) { return { alive: true, ...o }; }
  update(dt, cam, clock) {}
  // the CPU's twin: extra water height (m) at a planet place
  heightAt(p) { return 0; }
  clear() {}
}
