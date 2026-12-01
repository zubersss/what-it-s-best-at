# Powers, part D: the damage map, the ground's colour, the water (report)

Branch `powers-damage`, from the skeleton (e4cbb30). Brief: `docs/briefs/powers.md`, section 6, part D.
Files changed: `src/powers/damageMap.js` (the class; the uniforms and the GLSL reader untouched),
`src/terrain/terrainMaterial.js`, `src/water/powerWater.js`. New: `scripts/damage-map-test.mjs`,
`scripts/lib/glslBudget.mjs`. `src/water/waves.js` is unchanged (see "the water" below).

## What was built

### The damage map (`src/powers/damageMap.js`, `DamageMap`)

- **Raster.** Every texel is worked out on the CPU from the marks of `scars.js`, at the place on the
  ground it stands for: shapes `disc`, `ring`, `capsule` (a strip along the great circle from a to b),
  `cone`, `lattice` (gashes along `angle` and across it), `fire` (its shape at the clock by `fireAt`);
  values `burn`, `gone`, `heat` (cooling over `cool` s after the shape reached the place:
  `heat * (1 - since / cool)^2`), `cut` (m) and `cutPlane` (the plane's height over the ground there),
  `lean` and `press` in the modes `out`, `in`, `along`, `swirl` (press fading over its own `heal`),
  `grow` (the shape reaching its size from its middle; heat starts where it arrives), `heal` (the whole
  mark fading linearly to nothing). Several marks: burn, gone, heat, lean and press take the most;
  the cut takes the lowest (where a mark covers half a texel or more); the way things lie is the
  weighted sum of the marks' ways. A fire burns neither on water nor up rock steeper than about
  45 degrees (both from the height grid below). Edges are soft over one texel (2 m, 16 m) and ragged by
  a value noise fixed to the world, as wide as the mark's `edge`.
- **Where a texel is on the ground.** The plane's coordinates of a place do not depend on its
  height, so away from P0 a texel's place on the ground is not straight under it (40 km out on Haven
  the plane's vertical and the place's are 9 degrees apart). The ground's height is asked on a
  coarse grid (8 texels a cell: 16 m in the fine window, 128 m in the wide one, from `hs.height`,
  kept, asked again where the ground's shape changes: `scars.deformSerial`) and every texel is put on
  the ground. Measured: 30 km from P0 on Haven's hills (1 500 m up), a map whose texels were put on
  the datum was wrong at 52 of 300 places near the edges of two marks; this one at none.
- **Tiles.** 32 x 32 texels. The scars' dirty boxes mark tiles; tiles are drawn nearest the traveller
  first (the wide window's tiles under the fine one last), within `budget` ms a frame (1.5; the
  governor's step: 0.6), all at once in screenshot mode. The order is kept between frames (sorting
  2 000 tiles every frame was a millisecond of the budget). A tile far from every mark asks nothing
  of the ground; a tile deep inside discs and rings that are the same all over it is worked out once,
  and one that differs only in the way things lie gets the rest once and the way texel by texel
  (byte for byte what the texels would each have given; checked). A mark 12 km across (all of both
  windows) is drawn in 50 to 130 ms on this machine (lean 'out' the dearest), 110 frames at the
  budget; a disc of a few hundred metres in a frame or two.
- **Uploads.** Between frames only (`update` runs in `Powers._step`, before any pass): each changed
  tile's own rectangle, runs of tiles side by side in one call, raw `texSubImage2D` with
  `UNPACK_ROW_LENGTH` (set back to 0 after), as `chunkPool.js` does. The texture (RGBA8 2048 x 2048,
  LINEAR, no mips, 16 MB on the GPU and 16 MB of CPU copies) is made at the first mark, not before;
  it is first filled a band of rows a frame (4 MB a frame over four frames, not 16 MB in one; all at
  once in screenshot mode), and the readers are told of the map (`uDmgO.w = 1`) only once all of it
  is up, and only while something is drawn.
- **Windows** follow the traveller in whole tiles when it is a quarter of a window from the middle
  (512 m fine, 4 km wide): what is drawn moves with it in the CPU's copy (only the rows of tiles that
  hold something are shifted), the tiles coming in are drawn, every tile whose picture changed is
  uploaded. **The plane** is chosen again 40 km from P0, at a world switch and on the first mark:
  everything is drawn again (nearest first). Checked: after moves of both windows and a new plane the
  map is byte for byte the map drawn afresh, and the GPU's copy is the CPU's.
- **Screenshot mode.** A cast run to its age in steps (`Powers._shotRun`) is not drawn step by step:
  the map is drawn once the clock stands still, and `busy` holds until then.
- **The JS twins.** `sample(p, out)`: what `dmgA` / `dmgB` read at a planet place (the same window,
  bilinear between texel middles: checked against the GLSL text run in Node at 400 places, within
  1e-4). `truth(p, out)`: the marks' own answer at a place, worked out there (anywhere, also outside
  the windows; not for every frame of many places). Also `version` (bumped at every upload, window
  move and new plane: a cache of what the map says can key on it), `busy`, `drawnAny`, `stats`
  (`drawn`, `ms`, `dirty`, `full`, `uploads`, `uniform`), `plane`, `pixels()` (tests).
- `DAMAGE_GROUND.uDmgGround` (new export): the ground's own switches for the marks, x the governor's
  quality, y the powers' clock (written by `update`), z the glow's strength.

### The ground (`src/terrain/terrainMaterial.js`)

- The map is read in the **vertex** shader at the ground (before the far canopy is raised and before
  the waves): `dmgA`, and `dmgB`'s press. Nothing is read where nothing is drawn (`uDmgO.w`). Burnt,
  gone, heat, the grass pressed, the parted water and the rings' slope go to the pixels in the
  fourth numbers of six varyings widened from vec3 to vec4 (`vHMS`, `vSun`, `vSkyThere`, `vSkyUp`,
  `vHazeTw`, `vHazeLw`, `vHazeGw`; the haze's three were renamed and are unpacked at the top of the
  fragment's main): still 15 rows. The fragment stage reads no new texture.
- **Colour**, after the snow (a fire melts it) and the beach, before the water: bare earth where
  nothing is left standing (not on rock), char where burnt, ash in drifts where it burnt out (more
  where it was also torn), blackened rock on rock; ragged edges from the detail tile and, within
  600 m, a noise of the place.
- **The canopy**: the far canopy shell lowered where burnt or gone in the vertex shader (`tall`) and
  the fragment's `canopyTall` alike, so the forest floor, its litter, the wood's shade and its air go
  with it.
- **Grass pressed** by a power's wind: the ground's grass paint paler (the blades' sides), no wind
  waves over it; it rises as the mark heals.
- **The glow** of what still burns: white-yellow, orange, a dull red left in the cracks as it cools
  (the detail tile's ridges; a slow flicker on the powers' clock, held in screenshot mode), added
  after the light and before the air, at 1.6 x heat^3 (+0.04 heat) in the scene's units (sunlit
  ground is about 0.05: full heat blooms), held under 3e4 / uExposure (the half-float picture at
  night's exposure). Not on water.
- **The powers' lights**: `powerLight(vRel, N) / PI` added to the ground's light.
- **Water**: the rings' slope bends the water's normal and their steep fronts break white; heat on
  water boils it (foam, broken by the lace); a parted stretch bares its bed (wet, dark).
- **The vertex shader's water**: rings lift the surface where the patch's vertices are close enough
  to carry their waves (any patch: a great ring is seen from afar), none at the shore, none where a
  stretch has drawn the water away; a stretch draws the surface down to its bed, waves and tide
  included.
- **Budget on a phone** (counted in Node as `npm run smoke` counts it in the page,
  `scripts/lib/glslBudget.mjs`): fragment 15 textures (the same fifteen), 215 of 224 vectors (was
  210: `uPowerLight[4]` and `uDmgGround`); vertex 14 textures (was 13: `tDamage`), 140 of 256
  vectors; 29 of 32 textures together; 15 of 15 varyings. **Nine fragment vectors are left.**

### The water (`src/water/powerWater.js`)

- `ring({ at, energy, speed })`: a front racing out at `speed`; behind it a train of crests, the
  first the tallest, each `L = 3 + 0.05 r` long when the front is r out, never taller than `0.1 L`,
  falling as `sqrt(12 / (12 + r))` and `exp(-age / 45)`; none ahead of the front, none 6 L behind it,
  none within L of the middle; none where the mesh's vertices are more than L / 6 apart (faded to
  L / 3). A pool of 16; the 4 most worth drawing from where the traveller is go to the shader (the
  tallest where its front passes, nearest first).
- `part({ a, b, halfWidth, life })`: the water along a to b drawn to its bed, in over 0.15 of its life
  (at most 0.6 s), back over the last 0.4 (at most 4 s); two at a time, four kept.
- Uniforms (vertex stage only): `uPowerRing[8]`, `uPowerPart[4]`, `uPowerWater` (x: 1 while any lives;
  the vertices ask nothing otherwise). GLSL `powerRings`, `powerPart`; their CPU twins `atPlace(p,
  spacing, out)` (lift, slope, part; p an array or a Vector3), `heightAt`, `partAt`, and `ringWave`.
  Checked against the GLSL run in Node, within 1e-6.
- `partOut(out)` for the cost test; `clear()`; `active`.
- `waves.js` is unchanged: the powers' rings are not a share of the wind's waves (they lift lakes and
  rivers in full, the waves a fifth there), so the app adds `atPlace` beside `waveHeightAt` (below).

## Behaviour changes

None until a power leaves a mark or makes a ring: the readers skip the map while nothing is drawn
(`uDmgO.w = 0`), the water's vertices ask nothing while no ring or stretch lives, `powerLight` adds
nothing while no power light lives. The ground's shader is otherwise the same picture: six varyings
are vec4 instead of vec3 (the same numbers in their first three), and the fragment's light sum has
`powerLight(vRel, N) / PI` added (zero with no light). With marks: burnt, torn and glowing ground,
flattened pale grass, the far canopy gone where the wood is, water ringed, parted and boiling.

## Wanted from others

### app.js (exact)

1. `heightFn` (the walker and swimmer on the powers' water), in the returned function, replace

   ```js
      const drop = Math.min(mapped, -(this.tide || 0) * (1 - inland)), depth = mapped - drop;
      this.depthAsked = depth;
      let sink = Math.min(depth, SWIM_DEPTH);
      this._under = sink;              // (how far under the still water's surface the walker's ground is: the camera's floor is the surface with its waves, which is that ground plus this)
      if (depth > 0.15) {
        // (the same share of the waves as the vertex shader lifts the water by: none at the
        // shore, a little on lakes and rivers)
        const u = this.terrain.shared.uWind.value, w = this.terrain.shared.uWave.value;
        pos.set(d[0], d[1], d[2]).multiplyScalar(world.radius + h);
        sink -= waveHeightAt(pos, world.radius, w.z, u, u.w) * Math.min(1, (depth - 0.15) / 1.5) * (1 - 0.8 * inland) * w.y;
      }
   ```

   with

   ```js
      pos.set(d[0], d[1], d[2]).multiplyScalar(world.radius + h);
      // (the powers' water, water/powerWater.js: a parted stretch draws it down to its bed and the
      // rings ride on what is left, as the ground's vertex shader has them)
      const pw = this.powers?.water, pwa = pw?.active ? pw.atPlace(pos, 0.6, this._pwAt || (this._pwAt = { lift: 0, slope: [0, 0, 0], part: 0 })) : null;
      const tideDrop = Math.min(mapped, -(this.tide || 0) * (1 - inland)), left = mapped - tideDrop;
      const drop = tideDrop + (pwa ? left * pwa.part : 0), depth = mapped - drop;
      this.depthAsked = depth;
      let sink = Math.min(depth, SWIM_DEPTH);
      this._under = sink;              // (how far under the still water's surface the walker's ground is: the camera's floor is the surface with its waves, which is that ground plus this)
      if (depth > 0.15) {
        // (the same share of the waves as the vertex shader lifts the water by: none at the
        // shore, a little on lakes and rivers)
        const u = this.terrain.shared.uWind.value, w = this.terrain.shared.uWave.value;
        sink -= waveHeightAt(pos, world.radius, w.z, u, u.w) * Math.min(1, (depth - 0.15) / 1.5) * (1 - 0.8 * inland) * w.y;
      }
      if (pwa && left > 0.15) sink -= pwa.lift * Math.min(1, (left - 0.15) / 1.5);
   ```

2. Step 1's water under the figure: `rig.water = Math.max(0, this.terrain.hs.waterDepth + (up < 4 ? this.tide || 0 : 0));`
   becomes `rig.water = Math.max(0, this.terrain.hs.waterDepth + (up < 4 ? this.tide || 0 : 0)) * (1 - (this.powers?.water?.active ? this.powers.water.partAt(f) : 0));`
   (f is `rig.travellerAt`, a Vector3; `partAt` takes one).
3. Optional, for pictures: `?debug=dmgoff` → `app.powers.damage.partOut(true); app.powers.water.partOut(true);`
   (every mark's effect on the ground, trees and grass taken away at once), and `window.__stats.powers = app.powers.damage.stats`.

### src/powers/powers.js (part A)

- `partOut(out)`: add `this.water.partOut?.(out);` beside `this.damage.partOut?.(out)`.
- `get active()`: add `|| this.water.active` (rings live on after the ability that made them).
- `stats()` for the HUD: `damage: this.damage.stats` (tiles still to draw, ms this frame).

### src/perf/governor.js (tail of FEATURE_STEPS)

```js
  // (the powers' marks on the ground: their ragged edges, embers in cracks and flicker drawn
  // plainer, and the map drawn in at 0.6 ms a frame instead of 1.5; every mark stays)
  { id: 'power-ground', buys: 0.3, label: "the powers' marks on the ground drawn plainer", live: (app) => !!app.powers?.damage?.drawnAny, apply: (app, off) => { app.powers?.damage?.thin(off); } },
```

### src/perf/costPlan.js

- `SAVING_GROUPS`: `{ id: 'powers', label: "the powers' (power-ground)", steps: ['power-ground'] }` (the
  other parts' power savings join this family, or `cost-plan-test` fails).
- `GROUPS`: `{ id: 'power-marks', label: "the powers' marks (what the ground, trees and grass read of the damage map) and their rings on water", parts: ['power-marks'] }`.

### src/perf/benchmark.js (PARTS_OUT)

```js
  // (the damage map's readers in every shader that reads it, and the rings and stretches on water: what the marks cost to draw)
  { id: 'power-marks', label: "the powers' marks and their rings on water", has: (app) => !!app.powers?.damage?.drawnAny || !!app.powers?.water?.active, set: (app, out) => { app.powers?.damage?.partOut(out); app.powers?.water?.partOut(out); } },
```

The cost test can only measure this with marks in view: a benchmark route that casts (the brief's
`havenpowers`) or a held screenshot cast at a cost view.

### scripts/all-node-checks.sh

Add `damage-map-test` to the list of tests.

### Part C (the ground's shape)

- The lattice's `angle` is read here as radians from the local east toward the local north at its
  middle (`core/ephemeris.js` `localFrame`): the deform op's lattice must use the same, or the gashes
  in the ground and the bare earth drawn in them do not line up.
- Nothing else: the map asks `hs.height` again where `scars.deformSerial` says the ground changed.

### Part E, F (trees, grass, rocks)

- Read `dmgA` / `dmgB` at the foot. The lean's way is on the map's plane: `dmgLeanDir(b)`; the
  bilinear filter makes a 4 m gash 0.8 to 0.95 `gone` at a texel's middle: take `gone > 0.5` as gone.
- `damage.version` changes at every upload: a CPU cull's cache keyed on it sees every change.

### Part I (the abilities)

- Ragged edges are the mark's `edge` (m); a mark's values stay until healed (`heal`), so transient
  bending is a gust, not a mark. A mark redraws twice a second while it grows, cools or heals: a
  great disc with `heat` and a long `cool` keeps the map busy (bounded by the budget); give heat to
  the part that burns, not to the whole blast.
- Water boils wherever `heat` lies on it (an Inferno over a lake, a fireball into the sea: a heat disc
  with a short `cool`). Rings: `energy` is the first crest's height (a fireball 0.3 to 1 m, a crush or
  a starfall 5 to 30 m), `speed` 6 to 30 m/s.

## Tests

- `node scripts/damage-map-test.mjs` (a minute; `--break shape|fire|heal|ground|shift|fast|reader|budget|upload|limits|rings|part|canopy`,
  each seen to fail its check): shapes and values where they should be; a fire downwind, its front
  hot, char behind, stopping at a lake; healing; travel and a new plane keep the map byte for byte;
  a tile worked out once is byte for byte its texels; the GLSL reader against `sample`; Haven's hills
  30 km from P0; the budget, screenshot mode and a cast's steps; uploads (between frames, the first
  fill a quarter a frame, the GPU's copy the CPU's, nothing when idle, the readers told once it is
  all up); the ground's limits
  on a phone; the map read before the canopy is raised and the canopy lowered in both stages; the
  water's GLSL against its CPU twin, and its rule's promises.
- `./scripts/all-node-checks.sh`: see the result returned with this report.
- `./scripts/build-check.sh`: passes.

## Not done, and risks

- **No GLSL compiler here** (no browser, by the brief; a downloaded validator could not be run). The
  reader and the water's functions are run in Node (`glslRun`), and every new line of the ground's
  shader was read against the declarations it uses, but the ground's whole shader has not been
  compiled. Before anything else after merging: `npm run smoke` (it compiles every program and
  checks the phone's limits in the page) or one screenshot.
- No pictures taken (no browser). The colours (char 0.045, ash 0.30, earth 0.16 / 0.115 / 0.075),
  the glow's brightness and the ring foam are first numbers, to be judged in pictures.
- A large glowing area (an Inferno's heat over hundreds of metres) is a bright lit surface for the
  meter: by day the land round it will darken while it burns (the exposure adapts in about a second).
  The brief's `STORM.flash` covers flashes only.
- What the windows do not reach (beyond about 8 km of the traveller) is not drawn: from high up a
  great burn further off shows the land as it was. The land's colour picture (`tRingColour`, its
  canopy height in alpha) is not stamped, so the far canopy beyond the wide window stands where a
  wood was burnt; and the relief map's ghost of removed relief is untouched (part C's note).
- Fire spreads by its shape (`scars.fireAt`) and stops on water and steep rock in the raster; not yet
  faster in woods than in meadow, nor stopped on sand or snow (the raster has no land cover).
- `docs/ARCHITECTURE.md` still says the ground has 13 varying rows; it has 15 of 15, and six of them
  carry a float of the powers in their fourth number.
