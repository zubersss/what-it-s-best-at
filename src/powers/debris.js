// Things thrown (docs/briefs/powers.md, part G): uprooted trees, cut tops, logs, rocks, clods, the
// disc of ground torn out by the uplift, as rigid bodies in a fixed pool, falling under the
// world's gravity, pushed by the powers' fields, bouncing and coming to rest on the ground as it
// is now (the height function, with the craters in it), then sinking away when the pool needs
// room. Trees are drawn by the trees' own debris make (trees.debris); rocks and clods by a rock
// make of their own; the island by a mesh built from the ground it was.
//
// STUB: the interface the abilities call. Built in part G.
export class Debris {
  constructor() { this.count = 0; }
  setWorld(world, hs) {}
  // A tree from trees.treesIn(): { tree, vel: [x,y,z], spin: [x,y,z] rad/s, burning?, cut?: m (only the part above), pull?: field id }
  tree(o) { return { alive: true, ...o }; }
  // { at, size m, vel, spin, kind: 'rock' | 'clod' | 'chunk', burning? }
  rock(o) { return { alive: true, ...o }; }
  // { at (ground middle), radius }: the disc torn out with its trees; returns a handle with .at, .vel, .hold (true: floats), .throw(vel)
  island(o) { return { alive: true, at: o.at, vel: [0, 0, 0], hold: true, throw() {}, ...o }; }
  // A force on every body near: { kind: 'swirl' | 'pull' | 'push', at, radius, strength, axis? } ; returns a handle (.end())
  field(o) { return { alive: true, end() {}, ...o }; }
  update(dt, rig, clock) {}
  clear() {}
}
