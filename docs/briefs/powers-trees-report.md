# Report: the trees answering the powers (part E of docs/briefs/powers.md)

Branch `powers-trees`, begun from the skeleton (e4cbb30). Files: `src/life/trees.js`,
`src/life/farForest.js`, two new ones in the trees' own folder, `src/life/treePowers.js` (the
rules, as GLSL and their JS twins) and `src/life/treeDebris.js` (the thrown trees), and the tests
`scripts/lib/treesInNode.mjs`, `scripts/tree-shadow-test.mjs`, `scripts/trees-damage-test.mjs`
(new). No browser was used (the brief's rule): nothing here has been compiled by a GPU yet. The
first browser run of the merged build must confirm the shaders (the smoke run's
`scripts/lib/glLimits.mjs` counts every program's samplers and uniforms; an offline GLSL
validator could not be installed here).

## 1. What a tree does now, in every make

One rule for every make of a tree (near meshes and their shadow pass, the solids, the far
forest's pictures, rosettes, solids and ground shadows, the thrown trees): the functions of
`TREE_POWER_GLSL` (`life/treePowers.js`), which both vertex shaders take. The damage map
(part D, `dmgA`/`dmgB`) is read once at a tree's FOOT, so every vertex of a tree reads the same
texel and a tree is whole or gone, burnt or not, as one thing.

| the map says | a tree | how |
| --- | --- | --- |
| gone | thrown out of the picture (both passes; far forest `NONE`) | each tree at a threshold of its own (`treeGone`): a ragged edge goes tree by tree, never as a ruler line |
| burn | scorched brown at a fire's edge (burn 0.04 to 0.3); further in bare, bark and twigs charred, no flowers; its shadow thinned as a bare tree's | `treeChar` (each tree its own point between 0.2 and 0.7 of burn): the tree's "leaves off" become `max(season's, char)`, so every make thins by its own existing rule for leaves off (sprays leaf by leaf, whole-tree pictures clump by clump, the far forest's `thinQ`); a burnt tree is bare, so it has no solid make and keeps its upright pictures at every angle, as a winter tree |
| heat | the wood of a burnt tree glows (orange, cracks brightest, flickering) | ember radiance carried in `vBloom.rgb` (free when a tree has no flowers: a burnt one never has) near, `vTone.z` far (vec2 widened to vec3: no new varying row); clamped under 2e4 / uExposure |
| lean | the whole tree turned about its foot toward the lean, to lying on the ground (81 degrees: the crown props it), each tree a little its own way (10 degrees and a tenth of the amount) | `leanTilt`, `tiltTurn` (a rotation: nothing stretches); how steeply a tree is looked down at is measured against its own (laid over) up, so a lying tree seen from above is its pictures, not a solid; its crown top, solid and ground shadow (far) are not drawn |
| cut | everything above the cut height over the foot thrown away at a clean edge; just under the cut the wood is its pale fresh face | near: the signed height over the cut in `vTall.w` (vec3 widened to vec4: no new row), discarded per pixel in both passes; far: the pictures end at the cut, with their picture cut with them (not squashed: `pz`), its crown top and solid dropped when the cut is through the crown |

The powers' winds (`gustAt`, part `powers/gusts.js`) bend trees: a turn about the foot that grows
with the height up the tree (`tiltAt`: the top turned by `gustBend(v)`, 6 degrees at 10 m/s, 47 at
35, 70 at 60 and over, shuddering by a seventh), never a shear, so nothing stretches. Near trees,
their shadows and the far forest alike (the far forest had no sway at all before).

`powerLight(rel, N)` is added to the light of the near trees and of the far forest (per pixel, in
the fragment shaders: two lights, a uniform early out).

### The far forest reads the map only where the powers have been

The damage read costs two texture reads a vertex (and the gusts a loop of four): the far forest
hands some two million vertices a frame. Each tile has `uTileDmg` (1 or 0): set when a mark of the
record (`powers/scars.js`, its full extent) reaches the tile or a gust blows near it
(`FarForest._powersReach`). Without the record handed over every tile reads while anything is in
the map. The near trees read it whenever anything is in the map (the uniform early out of `dmgA`).
The cull test of a far tree (the "ball") grows by 1.5 tree heights in a reached tile (a laid-over
tree reaches out from its foot).

## 2. Trees one at a time

- `trees.treesIn(shape, out?, { max, drawn })`: the trees standing in a disc `{ at, r }`, a ring
  `{ at, r0, r1 }`, a strip along a great circle `{ a, b, r }` (the cuts) or a sector
  `{ at, dir, reach, half }`, from the near blocks and the far forest's tiles, each tree once (a far
  tile's tree of a block that is in is the block's), nearest the shape's middle first; of the far
  tiles only what the far forest draws from where the traveller is (`drawn`, its own rule for how
  many stand at a distance). Each entry: `{ at, up, height, wide, crown (m), turn, arch, variant,
  species, own, rank, leaf, gone, trunk, bloom, burnt, dist, far }`. Gone trees (map) and removed
  ones are left out. Entries of `out` are used again.
- `trees.remove(trees | feet)`: taken out for good (uprooted, swallowed, thrown). A world's record
  by the foot (`SiteSet`, a spatial hash; one per world, kept across switches): flagged in place
  the next frame (`iA.w = -1`, which both shaders throw out) in the near lists, solids, shadows and
  far tiles, and left out of every list and tile made again (a tree is worked out again from the
  rule each time it is asked for, and would come back standing).
- `trees.debris` (`life/treeDebris.js`): the thrown trees, drawn as the very tree they were (its
  near mesh, its colours, its season) with the trees' own shaders (`TREE_DEBRIS`): one instanced
  mesh per shape and variant (27, 128 each), `add(tree, { cut, below, burnt, heat, keep }) -> slot`
  (a top: only what was above `cut`; a log: only what was below `below`; the standing tree is taken
  out unless it is a top or kept), `set(slot, at, quat, burnt, heat)` (`at`: where its FOOT is now,
  `quat` the turn from how it stood, planet axes), `remove(slot)`, `clear()`. The turn is carried
  as one quaternion with the tree's own axes folded in (exact: a thrown tree set where it stood
  draws where it stood, to the millimetre); positions from an anchor taken again 3 km on. Its
  shadow: a depth make, handed to the near shadow as casters. Buffers touched when set (the powers
  move the bodies after the trees' update; three uploads them at the next draw).

## 3. The ground reshaped (part C's API, guarded)

`terrain.deformSerial` / `terrain.deformedSince(serial, centre, r)`: the near blocks and the far
tiles a deformation touched are marked stale and asked for again (and only those); their trees
stand as they were until the new ones come; the near lists are made again ONCE, when every block
it touched is in (not at each reply: a list is 16 ms on the phone). Screenshots wait for them
(`busy`). Without part C nothing happens.

## 4. Behaviour changes

None while no power is used: with the map empty and no gust, every rule above returns the tree as
it was (the tests show the same numbers as before: trees-motion, tree-shadow, season, tree-solid,
far-forest-cull and the rest unchanged). In the code:
- the instance buffers iB and iE of the near trees are handed to the shader as `iB0` and `iE0`
  (the shader makes its own `iB`, `iE` with the powers' changes); the far forest's iB and iC as
  `iB0`, `iC0`. The JS names (`set.iB`, `slot.iB`) are unchanged.
- how steeply a near tree is looked down at is measured against `treeUp` (the place's up unless the
  tree is laid over): `scripts/lib/treesInNode.mjs` taught.
- the trees' depth pass calls `treePosition` before it reads the leaves off (it sets them).
- the fine shadow tile's count takes `treeReachTurned` (the sphere round the foot) while the powers
  can turn trees near the traveller (Trees._powersTurn: a gust within 150 m, or a mark that lays
  trees over whose whole extent comes within 250 m; anything in the map if the record is not handed
  over): more instances in the fine tile then, and only then.
- the burnt or gone trees among the nearest are dropped from the lists that shed leaves and petals
  (when the app hands the damage map over).
- `Trees.triangles` counts the thrown trees.

## 5. Governor step and benchmark rows wanted

- Step **`power-trees`** (cheap, late in the ladder, `hold: true` as it changes shadows): label
  "the far trees bending in the powers' winds, and the thrown trees' shadows";
  `live: (app) => (app.trees?.debris?.count ?? 0) > 0 || powersOnTrees()` (import
  `powersOnTrees` from `src/life/treePowers.js`); `apply: (app, off) => app.trees?.setPowerSaving(off)`.
  What it thins: the far forest stops bending in the powers' winds (its gust loop is skipped) and
  the thrown trees cast no shadow. What the powers did (gone, burnt, laid over, cut) stays.
- Benchmark cost-test row `power-trees` (that saving alone). The existing PARTS_OUT 'trees'
  (`app.trees.hidden`) takes the thrown trees out with the near trees. A row for the far
  forest's damage read is not needed (it is only read in tiles the powers reached), but the big
  benchmark should get one stop after a cast in a wood (a fire and a cyclone over the far forest)
  so that the read is measured where it is paid: that belongs to phase B's casts.

## 6. app.js and other parts' changes wanted

app.js, after `this.powers = new Powers(this);`:

```js
// (the trees answer the powers: the damage map's JS twin, the record for the far forest's tiles,
// the thrown trees drawn and casting with the near trees: life/treePowers.js, life/treeDebris.js)
this.trees.damage = this.powers.damage;
this.farForest.scars = this.powers.scars;
for (const m of this.trees.debris.meshes) this.nearScene.add(m);
for (const c of this.trees.debris.casters) this.nearShadow.addCaster(c.mesh, c.depthMaterial, c.on, c.fineCount);
```

In the screenshot read-out (`__stats.trees`): `... ${this.trees.debris.count ? `, ${this.trees.debris.count} thrown` : ''}`.

`scripts/all-node-checks.sh`: add `trees-damage-test` to the list of checks (after `trees-near-test`).

Part G (`powers/debris.js`): `tree(o)` -> `const slot = ctx.trees.debris.add(o.tree, { cut: o.cut, burnt: o.burning ? 1 : 0 })`
(-1: no room: do not make the body), each frame `trees.debris.set(slot, foot, quat, burnt, heat)`
with the foot `centre + quat (foot0 - centre0)`, `remove(slot)` when the body is gone, `clear()`
with its own clear. A cut top's foot is the stump's foot (the top is drawn above the cut height).

Part C: `Terrain.deformSerial` and `Terrain.deformedSince(serial, [x, y, z], radius)` as the brief
has them (true when a deformation newer than `serial` comes within `radius` m of the place).

Part D: `DamageMap.sample(p, out)` returning `burn` and `gone` (as the stub does).

Phase B: `ctx.trees.treesIn(shape)`, `ctx.trees.remove(list)` (a tree uprooted by a gale, pulled
into the singularity), `ctx.trees.debris` through part G. Area effects go through the map's marks
(gone, burn, lean, cut), single trees through `remove` and the debris.

## 7. Tests

- `scripts/trees-damage-test.mjs` (new, 15 s): the shaders' own text run in Node
  (`scripts/lib/glslRun.mjs`) over a damage map painted as part D lays it out, and the game's own
  classes over a made-up wood: the JS twins, gone, burnt, laid over, bent, cut, the fine tile's
  rule with turned trees, treesIn (disc, strip, sector, a far tile, no doubles), remove (near
  lists, far tiles, lists made again, a world's own record), the debris make (placed exactly,
  turned, the anchor moved, slots apart), the ground reshaped (only the blocks touched, one list
  made when all are in), the far tiles reached, when the fine shadow tile takes the turned reach.
  Each check has a `--break` that puts its fault in (twin, gone, burn, lean, shear, cut, reach,
  doubles, removed, debris, deform, tiles, turn): every one was run and fails its check.
- `scripts/tree-shadow-test.mjs` taught the new lines of `treePosition` (the powers' turn by its JS
  twin) and checks every vertex of every casting mesh turned by the powers against
  `treeReachTurned`.
- `scripts/lib/treesInNode.mjs`: the angle against `treeUp`; `culled()` knows a tree taken out.
- `./scripts/all-node-checks.sh`: every check passes (run twice: after the main commit and on the
  last one).
- `node scripts/tree-build-cost.mjs` (the near lists' making, Node): the whole list 14.0 ms here
  against 17.0 ms for the skeleton's trees.js in the same minutes (the machine busy with the checks:
  only the comparison counts): the record of trees taken out costs nothing while it is empty.
- A rough lint of the assembled shaders in Node (every function the new code calls is defined
  after the #ifdef blocks of each material, varyings match between stages, braces balance, no
  reserved word as a name): nothing found. Not a compiler.

## 8. Not done

- Nothing compiled on a GPU (no browser): the first browser run must look at the trees, the far
  forest and the debris with the map in use, and the smoke run's limit count must pass. Counted
  from the assembled shader text in Node (every declared uniform as if active, three's matrices
  added: an upper bound): the far forest's vertex shader 235 of 256 vectors and 8 samplers, its
  fragment shader 97 and 7; the near trees' vertex shader 127 and 8, fragment 95 and 7, depth
  vertex 39 and 1. Varyings unchanged in rows (trees 14: vTall widened from vec3 to vec4; far forest 13: vTone from vec2 to vec3).
- Burnt trees do not yet shed ash or embers into the air (part F's leaves or G's particles can read
  `treesIn(...).burnt`).
- A thrown tree's shadow updates at the wide tile's turns (every fourth frame): a fast body's
  shadow steps.
- The far forest's lying trees are its upright pictures laid down (a low shape from the side, the
  tree's picture from above), not a make of their own.
