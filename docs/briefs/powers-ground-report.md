# Powers, part C: the ground's shape — report

Builder C of milestone 13 (docs/briefs/powers.md, section 6.C), branch `powers-ground`, begun from
the skeleton commit e4cbb30. Files changed: `src/terrain/height/deform.js` (new),
`src/terrain/height/heightSource.js`, `src/terrain/chunkWorker.js`, `src/terrain/chunkBuilder.js`,
`src/terrain/terrain.js`, `scripts/deform-test.mjs` (new). Not changed: `quadtree.js` (nothing
needed), `atmosphere.js` (not needed: see "The floor").

## What it does

A power's deformation (a record of `powers/scars.js`, handed to `Terrain.deform` by
`ctx.deform`) is the last term of the height function, after the world's own layers and after the
sea, in the same order on the page and in every worker. So the patches, their normals, their baked
shadows, the walker's and the flier's ground, the aim, the trees, rocks and grass placed by the
workers, the lander: everything that asks `hs.height` agrees on where the ground now is.

### The kinds (`deform.js`; fields as `scars.js` lists them)

Places are planet-fixed metres, `[x, y, z]` or `{x, y, z}` (a THREE.Vector3 is fine; the record is
turned into plain arrays for the workers). Only the direction of a place counts, not its height.

| kind | fields | profile |
| --- | --- | --- |
| `crater` | `at, radius, depth, rim` (rim defaults to 0.06 radius) | the crater layer's paraboloid: `rim - (depth + rim)(1 - t^2)` inside, the rim falling as `1/t^3` outside, nothing past 2.2 radii; an outline a little out of round |
| `bowl` | `at, radius, depth, rim` (0.04 radius) | `-depth (1 - t^2)^2` (smooth, level at its edge); a rim raised in places and broken in others by a noise, nothing past 1.5 radii |
| `pit` | `at, radius, depth` | steep sided (the wall is the outer fifth of the radius), a flat floor a little uneven |
| `cut` | `a, b, width, depth, floor?` | a slot along the great circle from a to b: `width` is the whole width at the top, its walls the outer 15 % of each side; `depth` under the ground it crosses (it follows the land: a canyon of even depth through hills and sea), or with `floor` (m above the datum) the ground above that height taken down to it, never more than `depth`; its ends rise to the ground over `max(width, depth / 2)` |
| `plane` | `a, b, span, n, d, shave` | the ground above the plane `n . p = d` (n a unit vector in the planet's axes, d in metres: a level plane H m over a place u is `n = u, d = R + H`) shaved down to it, at most `shave` deep, within `span` metres of the line a-b (**span is the half-width**, as scars.js says "within span of the line"); a shaved place takes the plane's slope |
| `lattice` | `at, radius, spacing, width, depth, angle` | two families of gashes `spacing` apart crossing at right angles, turned by `angle` radians from east, each line 0.6 to 1 times `depth` deep (by a hash of the line), cross-section as a cut's (`width` at most 0.45 of the spacing); fading over the disc's outer `max(1.5 spacing, 0.08 radius)` |
| any | `pond` (m) | water stands in it at this level (a crater lake made on purpose) |

**On coarse patches** (the rule that every op fades its own detail below `c.minWL`): a crater, bowl
or pit narrower than 0.6 minWL is widened to that and made shallower by the square of the ratio (the
volume is kept); a cut or a gash narrower than 0.75 minWL is widened and made shallower by the ratio
(the cross-section is kept). Widened more than 4 times a feature starts to fade, and by 8 times (or
when the widening would leave it shallower than 5 cm) it is gone: a 6 m cut is kept on patches of
up to 32 m detail (seen from about 1.5 km) and gone by 64 m; the Cleave at full charge (250 m wide)
is kept to 1.3 km detail (seen from 25 to 90 km) and gone by 2.7 km. A lattice too fine for a patch
is its mean depth over the disc there (handed over as the widening brings its gashes together, from
their own width: whole at full detail however wide its gashes).

**Water** (the sea op has already forced `c.h` to a river's, lake's or the sea's surface):
- a river cut through goes dry over the first 2 m of digging (no water, no flow);
- the sea and a lake keep their surface and deepen; a rim raised above the surface is dry ground;
- land stays dry: a pit inland, even under the sea's level, is a dry pit;
- **except** where the deformation reaches still water: then it floods to that water's level where it
  was dug (the water ramps in over the first 2 m of digging, so nothing is a step). `Terrain.deform`
  works this out once, on the page, from the ground as it is then, and writes it into the record
  (`rec.flood`): for a round kind the level of the sea or lake its middle or its rings (35 % to 100 %
  of the radius) reach; for a cut or a plane the stretches along it, `[from m, to m, level]`, that are
  joined to still water and hold it (outward from the water while the dug floor lies under its level
  and the ground beside the line is at or over it: a cut from the sea into a hill is a flooded inlet
  as far as its floor lies under the sea's level, and dry beyond). Workers and a world's record handed
  back later take `rec.flood` as it is: every copy agrees.
- `c.slope` stays continuous (the larger of the land's and the profile's own; a plane's where shaved;
  eased to 0 under water as the sea op has it).

**The floor**: never under `floorOf(world)` = the world's lowest ground (`terrain.minAltitude`) less
150 to 250 m, which is `FLOOR_MIN` (-250) on Haven and Earth. The air's tables end 300 m under the
world's lowest ground (atmosphere.js `rBottom`), so the deepest floor stays inside them and the air
needs no change. Ground that was already lower than the floor (Mars's deep basins on another world's
numbers) is never raised to it. `Terrain.deepest` (the deepest floor a deformation has made, never
under the floor) takes the place of `minAltitude` in the horizon cull, so floor patches of a pit
below -100 m are not culled when the camera is in it.

**Cost a sample**: an empty list returns at once (heights are bit-identical: checked against a
height source without the op). Otherwise a patch's builder prepares the list of what reaches it *at
its own detail* (`hs.prepare(x, y, z, rho, minWL)`: a fifth, optional argument the other regional ops
ignore), and every other call (shadow rays, trees, rocks, the walker) looks up one of three spatial
hashes of 3-D cells on the datum sphere by the detail it asks at (256 m cells up to 16 m detail,
1 km up to 256 m, 16 km beyond; each holds a deformation as far as it reaches at any detail up to
that), with a bounding sphere tried before anything else. Never a scan of the whole list.
Measured in Node (scripts/deform-test.mjs and a profile at the opening place, levels 6 to 14):

| | a patch built (mean, heights + mesh / bake) |
| --- | --- |
| no deformation | 28.4 ms (about 17 / 11) |
| 48 small craters within 250 m (a firestorm) | 29.1 ms |
| + a 400 m crater, a 6 km canyon 500 m deep, a 600 m lattice, a 320 m bowl | 31.5 ms |
| + a 1.5 km crater (Starfall), a 30 km Sword Qi plane | 35.1 ms (only patches where they lie) |

A height sample among 60 deformations spread over 40 km: 2.1 us against 1.5 us with none (most of
the difference is the samples that lie in one). On the page, a cast (resolve + add + message): a
crater 0.3 ms, a lattice 0.6 to 1.2 ms, the Sword Qi plane 2.4 ms, the full Cleave (64 km) 4.1 ms
(Node, warm; the first cast of a kind pays the JIT once, 4 to 25 ms).

### The workers

`hs.setDeforms(list)` / `hs.addDeform(rec)` (returns the record it let go, or null: beyond
`POOL.deform` = 512 the oldest goes and its ground springs back, on the page and in every worker
alike, as `Scars.deform` drops it from the record). The worker takes `{ type: 'deform', rec }` or
`{ type: 'deform', list }` with no reply, before any job sent after it (as 'ring'). A new world's
workers are told its list right after their init (`Terrain.setWorld`), and so are new workers.

### The terrain (`terrain.js`)

- `Terrain.deform(rec)`: resolves the record (`rec.flood`, `rec.low`, a lattice's `rec.mean`: written
  into the record, once), adds it to the page's height function (the walker, the aim, `ctx.ground`,
  everything placed on the ground ask it at once), tells every worker, logs where it changed the
  ground, and marks every loaded patch it touches at that patch's detail (`_touches`: the same reach
  the builder grows its skirts by) to be built again. Returns the record.
- `Terrain.setDeforms(list)`: the whole list (a world's record handed back after a hand-over, or
  cleared). Every patch an old or a new record touches is built again. The same list twice does nothing.
- `_refreshDeforms()` runs first in `update`, before new patches are dispatched (a crater at the
  traveller's feet is the most visible change there is): drawn patches (and the parents they blend
  into) that a deformation touched since they were built are built again, nearest first, one job per
  idle worker, never twice for the same change. The results **land together**: once nothing of the
  set is waiting or on its way, or after 1.5 s, at most `terrain.deformBurst` (48) in one frame,
  nearest first (a patch built again beside one not yet, across a crater wall 100 m high, would be a
  hole). Loaded patches not on screen keep their mark and are built again when drawn; patches not
  loaded are built right when asked for.
- Any build (new, ring refresh, deformation) carries the deformation serial it was asked at; a result
  older than what a patch already has is dropped (a ring refresh dispatched before a crater does not
  put the old ground back), and a patch whose result predates a deformation that touches it is marked
  again (`_deformCheck`).
- **Shadows**: patches not touched but lying down-Sun of the change get their baked shadow re-baked
  (`shadowSun` set to a stale marker; the existing `_rebakeShadows` does it, nearest first). The
  corridor is as wide as the deformation reaches (at the patch's detail near by, at the shadow rays'
  coarser detail far off) and as long as a ray from the lowest ground there can be climbs to the
  changed ground's height at this Sun (capped at the shadow range). Shadow results also carry their
  serial.
- **Skirts**: a patch that a deformation changes (at its own detail) hangs its skirts further by the
  range of its edge heights (a coarser neighbour can have the wall where this one has its foot).
  Patches no deformation reaches are built exactly as before.
- `Terrain.deformSerial` (bumped at each change), `Terrain.deformedSince(serial, centre, radius)`
  (`centre` [x, y, z] or a Vector3, planet metres; true if a change newer than `serial` reached within
  `radius` of it, as far as it changed the ground at any detail up to 64 m; true for anything older
  than the last 256 changes remembered), `Terrain.deformBusy`
  (drawn ground still waiting to be built again, a set waiting to land), `Terrain.deepest`,
  `Terrain.deformBurst`.
- `Terrain.idle` also waits for drawn deformed ground and sets waiting to land (screenshots).
- `ringSerial` and `regions` are never touched: a deformation makes nothing else stale.

## Behaviour changes

None until a power deforms the ground: with an empty list the heights, water, flow, slopes, the
shadow rays' ceiling and every patch are bit-identical (checked), no message goes to the workers, the
horizon cull's floor is the world's `minAltitude` as before, skirts are as before, and `idle` is as
before. Once there are deformations: the ground changes where they are (and only there, at each
patch's detail); patches there land in a burst; skirts there hang lower; the horizon cull's floor
follows the deepest floor dug (at most 150 m lower on Haven).

## Governor steps and benchmark rows wanted

- Step (governor.js), id `deform-land`, label "ground changed by a power lands over more frames":
  `terrain.deformBurst = 12` (from 48). It thins the frame that takes in a deformation's patches
  (48 x 196 KB of uploads at most) at the price of a few frames where a rebuilt patch can sit beside
  one not yet rebuilt (covered by the blast's dust). Late in the ladder: it costs nothing steady.
- No steady cost to put in the cost test: the work is the workers' (0.3 to 2.5 s of builds after a
  big cast, competing with trees and rocks) and one upload burst.
- Benchmark (perf/bigBench.js list, or a stop of `havenair`): a scripted Starfall (gravity.4, full
  charge) cast at the opening view, then 4 s of frames: the worst frame, the frame the set landed in
  (`terrain.uploads` jump), and how long `terrain.deformBusy` stayed true. That is the number that says
  whether 48 a frame is too many for the phone.

## Changes wanted outside this part

1. `src/app.js`, next to the ring hook (`if (this._ringsSeen !== this.terrain.ringSerial ...)`, about
   line 1363): what stands on ground a power changed is stood again, and only there:
   ```js
   // (a power changed the ground's shape: what stands there is stood again, only there)
   if (this._deformSeen !== this.terrain.deformSerial) {
     const since = this._deformSeen ?? this.terrain.deformSerial; this._deformSeen = this.terrain.deformSerial;
     if (this.lander && this.terrain.deformedSince(since, this.lander.position, 40)) this.placeLander(this.world, this.terrain.hs);
     if (this.rocks.anchor && this.terrain.deformedSince(since, this.rocks.anchor, this.rocks.def.radius * 1.5)) this.rocks.cellKey = '';
   }
   ```
   and in `switchWorld` after `this.powers.setWorld(...)`: `this._deformSeen = this.terrain.deformSerial;`.
2. `scripts/all-node-checks.sh`: add `deform-test` to the list of checks (20 s).
3. Part A (`powers.js`): if anything empties the record (`Scars.clear()`), hand the terrain the new
   list: `this.app.terrain?.setDeforms?.(this.scars.deforms)`. Nothing else is needed: `ctx.deform`
   already calls `terrain.deform(r)`, `setWorld` already calls `setDeforms`, `busy` already waits on
   `deformBusy`, and the pools agree (both drop the oldest beyond 512).
4. Part D (`terrainMaterial.js`): a dry pit dug under the sea's level inland gets the beach band (the
   shader's beach rule is by height over the sea, terrainMaterial.js about line 1105): take the beach
   away where the damage map says gone or burnt, or where the normal map's water says land.
   The colour maps (`tRingColour`, `tAlbedo`, `tRelief`) know nothing of the new shape: crater floors
   stay forest green with a canopy shell from afar until the damage map clears them (part D's brief).
   Water dug by a flood (`rec.flood`) is in the normal map's alpha like any water: no change needed.
5. Parts E and F: `terrain.deformedSince(serial, centre, radius)` is as specified; remember
   `terrain.deformSerial` when a block, tile or table is made and ask with its centre and radius.
6. Part I (the abilities), to call `ctx.deform`: use the fields above. Useful sizes: a crater's rim
   about 0.05 to 0.1 of its radius; `pit` for the uplift's hole (depth `r * pitK`); the Cleave as one
   `cut` (full charge: width 250, depth 1000, 64 km: canyon 1 km deep everywhere it crosses, flooded
   from the sea where its floor lies under it); Sword Qi as one `plane` (`n` = the blade plane's normal,
   `d = n . p` for a point p on the blade, `span` = half the crescent's span, `shave` from powerDefs);
   Myriad Swords and the Sword Domain as one `lattice` each (a thousand `cut`s would cost a thousand
   records of a pool of 512). Positions may be in the air: only their direction counts. A deformation
   lands in the drawn ground 0.3 to 2.5 s after the cast (the workers' time): cover the moment with
   dust (part G); the height function (walker, debris landing on `hs.height`) has it at once.

## Tests

- `scripts/deform-test.mjs` (new, 20 s, no browser; exits 1 on a failure): A empty list bit-identical
  (3 600 places at six details, 2 200 of them in water, and the ceiling), and with deformations
  elsewhere, prepared or not; B each kind's profile and the floor; C water (river dry, lake and sea
  keep their surface and deepen, inland pit dry under the sea's level, a crater beside the sea floods
  to its level, a cut from the sea a flooded inlet then dry; B7b a lattice of wide gashes whole at full
  detail); D no aliasing (a 6 m cut's cross-section
  the same at 0.5, 10 and 30 m detail and gone at 300; a coarse patch's samples never step over it; a
  crater's volume; a lattice's mean); E the slope continuous across a bowl, a crater and a cut; F every
  cell of all three hashes holds every deformation within its reach (60 of every kind, 2 m to 3 km),
  and prepared lists give the same heights as the hashes; G the real `chunkWorker.js` told by
  messages builds the same ground and shadows as the page (one by one, beyond the pool, the list at
  once); H the real Terrain code over 64 patches with the worker answering in order: the patches the
  crater changes are all built again and hardly any more, they land in one frame, afterwards every
  patch's ground and shadow is what a fresh build gives (none missed down-Sun), busy then idle,
  `deformedSince`; I the rims raise the shadow rays' ceiling; the floor rule.
- Every check fails under its `--break`: `hash` (F1), `widen` (D1, D2), `flood` (C4, C6), `worker`
  (G1, H4, H5), `touch` (H1, H4), `set` (H3), `corridor` (H5). Seen to fail, then mended. B7b was seen
  to fail with the lattice's first hand-over to its mean (from a fixed 0.35 of the spacing: Myriad
  Swords' 14 m gashes every 30 m were 18 % their mean at full detail), which it was written to catch.
- Found and mended by the test while building: patches grew their skirts for a deformation's widest
  (coarsest) reach, so 64 of 64 patches changed where 22 were marked (H1); a patch whose new build
  waited for its set was dispatched again every frame, so the set never landed (H3, H6); the shadow
  corridor ignored that the land falls away down-Sun (H5).
- Unchanged and passing: `terrain-bake-sun-test` (the real Terrain over a stand-in quadtree),
  `lake-shore-test`, `far-trees-test`, `npm run rocks`, `npm run lakes`, `./scripts/build-check.sh`,
  `./scripts/all-node-checks.sh` on the final commit: every check ok, "failed: none" (it does not run
  deform-test until it is added to its list: change 2 below).

## Not done

- The made world's tiles (`tiles/madeTiles.js`, the tile worker): rivers and lakes are not worked out
  again round a deformation (a river cut through ends at the cut's wall; a lake cut open does not
  drain; water does not run down a new canyon), and the colour and cover pictures are of the land as it
  was. `hs.nearWater` still reports a river that was cut dry (trees stay thick beside it).
- Persistence across a reload (the record would go through `app.save`).
- An instant dent in the drawn ground before the patches land (the map's option B, a vertex uniform
  list in terrainMaterial.js, part D's file): the 0.3 to 2.5 s are for the dust to cover.
- A heightfield holds no overhang: a severed mountain top can only be lowered; what falls is debris
  (part G).
- Noticed, not mine: `scripts/lib/havenWater.mjs` reads the lake picture's size as `width/height` where
  `readPng` gives `w/h`, so its height sources have no lakes (deform-test builds its own rings through
  `madeCover.mjs` instead).
