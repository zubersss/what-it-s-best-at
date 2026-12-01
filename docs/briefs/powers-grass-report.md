# Powers, part F: grass, flowers, leaves, pollen and rocks (report)

Branch `powers-grass`, begun from the skeleton (e4cbb30). The brief: `docs/briefs/powers.md`,
section 6, part F. Files changed: `src/life/grass.js`, `src/life/pollen.js`, `src/life/leaves.js`,
`src/rocks/rocks.js`, `src/rocks/farRocks.js`; `src/life/grassBlocks.js` is unchanged (below, "The
CPU cull"). New test `scripts/grass-damage-test.mjs`; `scripts/grass-flowers-pixels-test.mjs`
taught one stand-in.

## What it does

One record, many readers: nothing here works destruction out. The damage map (part D,
`powers/damageMap.js`: `dmgA`/`dmgB` in GLSL, `sample()` on the CPU) says what is burnt, gone,
burning, cut and pressed flat; the powers' gusts (`powers/gusts.js`: `gustAt`, `gustAtJS`) say
where a power's wind blows now; the scars (`powers/scars.js`) say which marks are new; the
terrain (part C: `deformSerial`, `deformBusy`, `deformedSince`) says where the ground's shape
changed. Everything new is guarded with `?.`, so the branch runs, and looks exactly as before,
with the stubs of D and C.

### Grass and flowers (`grass.js`)
The powers' functions are one text, `GRASS_POWERS_GLSL`, in `GRASS_PRELUDE` (so blades, flowers
and pollen share it) after `DAMAGE_GLSL` and `GUST_GLSL`:
- **gone**: read at the foot right after the picture's own test (`outside`) and before the four
  reads of the ground's table: `powersGone(gone, own)` is `gone > 0.02 + 0.96 * own` with a number
  of the blade's own, so as many blades go as the map says, the edge ragged blade by blade (out of
  the picture, never a blade of no size). A blade where nothing stands any more costs the
  lattice, the hashes, one table read, the projection and one damage read: about a quarter of a
  standing blade. Flowers the same, and a flower whose burn passes its own number is burnt away.
- **burnt**: stubble (a fifth to a third of the blade, never nothing), char (near black, about a
  fifth of the tips ashen grey), straw where the heat is and it has not burnt yet; seed heads
  and the far blades' flowers gone. Flowers that stay are singed black.
- **heat**: an ember's own light on the blade, at the tip more than the foot, flickering on the
  grass's own clock (held still in pictures), times `uExposure`, clamped at 30 000 (`EMBER` 0.2: a
  sunlit blade is some 0.03, so a glow by day and a red field at night). Written with the lit
  colour into alpha 1 (a blade is a lit surface).
- **cut**: the height capped at the cut's height (each blade 0.9 to 1.1 of it); seed heads and
  the far blades' flowers off where a blade was shortened; a single flower cut below its head
  loses its head and its stem ends at the cut (its leaves stay).
- **pressed flat** (B layer, `press` and the lean's way) and **bowed by a gust** (`gustAt`): one
  bend, `powerBend(rel, wave)`: a way on the grass's plane and an angle (pressed flat 1.4 rad;
  a gust `1.3 (1 - exp(-v / 14))`, fluttering with the wind's wave); `bentStem` turns the
  blade's spine about its foot toward it, its length kept, never under the ground. Nothing
  bent when nothing presses or blows: the old blade to the last bit (a branch, not a blend).
  The flowers' stems likewise, their heads tilted with them. The B layer is read only while the
  record holds a mark that presses grass (`uGrassPow.w`, from the scars when they change): after a
  fire or a sword the map holds much for a long time and nothing pressed, and every blade would
  otherwise read it for nothing.
- **the light**: the light table's sky part adds `powerLight(rel, up)`: blades, flowers and pollen
  have the powers' lights at no cost of their own (2 lights, one loop in a 96 x 96 table a ring).
- **the ground's shape changed** (`_deformWatch`, `_restale`): when `terrain.deformSerial` moves, the
  tables' entries that a deformation reaches (`terrain.deformedSince(serial, centre, r)`, asked of the
  whole table, then of each 4 x 4 block's sphere) are marked and worked out again from `hs.height`
  by `fill()` at its own pace (300 a frame, all at once in pictures), nearest first; asked once the
  ground's patches are rebuilt (`deformBusy`, 1.5 s at most), so the grass goes down into a crater
  with the ground. Never through the global serials. Also while the grass is hidden. `busy` while it
  waits (pictures wait).

### Pollen (`pollen.js`)
- None over burnt or bare ground (the damage map at the mote's ground).
- **Sparks** over hot ground: where the map's heat is, motes become sparks: rising four or eight
  times as fast (whole numbers of the air's rise, so they wrap as the air does), cooling red as
  they rise, their own light times the exposure, flickering, 1.5 to 6 px. By day and night, in rain
  too. Switched on by the map's twin: `damage.sample` at nine places round the traveller twice a
  second (`_heatNear`). The pollen's own amount is unchanged.
- **Carried by a power's gust**: `gustAtJS` at the traveller's ground is added to the air's drift
  frame by frame (no jump when a gust begins), lifts the air, and shakes more pollen loose.

### Leaves and petals (`leaves.js`)
- **Lying** leaves and petals: none where the map says burnt or gone (vertex shader, each by its
  own number).
- **Falling** petals and leaves: none from a tree whose foot the map says burnt, gone, or cut
  below 0.6 of its height.
- A power's gale near the traveller tears green leaves off every tree (`Leaves`' amount, as a gale
  of the day's wind does); petals and leaves in the air take a share of the gust into their
  eased wind (eased over 3 s as the day's: nothing jumps).
- **`kicked.burst({ at, vel, strength, colour, crownH, crownR, outward, count, life, glow, size })`**:
  leaves or petals torn off. A pool of its own (24 bursts of 48, a fixed `Points`, the bursts taken
  in turn): each leaf one closed-form sum in the vertex shader from its own seed (seeded: pictures
  repeat): from somewhere in a crown `crownH` up, thrown with a share of `vel` and `outward` from
  the crown's middle, slowed by the air to its own slow fall down the day's wind, landing on the
  plane of the burst's foot (its landing time found in three turns), lying, gone at `life` (up to
  14 s). `glow` 0..1: burning leaves, their own light fading as they char. On the powers' clock
  (`kicked.clock`, set by the app: a picture of a cast is the same at the same age; without it the
  page's own time). Lit through the lighting chunk with `powerLight`. Default colour: the season's.
  Returns the slot.
- **`kicked.blowLying({ at, r, vel, keep, lift })`**: what lies within r is taken off the ground for
  good (`Shed.blowAway`; `put` stays set, so it is not laid again while the slot keeps its tree) and
  thrown up as one burst per tree it lay under, in its colour. And automatically: every new mark
  that presses grass or lays trees (`press`/`lean`), once it has grown and the damage map has drawn
  it (not `busy`), blows away the lying leaves and petals where the map's press or lean passes
  each one's own number, thrown the way the map says things lie (`Kicked._watch`). `shed.blown[s]`
  says the share blown from under each tree (for the ground's carpet: app change 2).
- Nothing is kicked up by a runner from ground the map says burnt, gone or blown bare (`lyingAt`).
- **Fixed on the way** (a fault found while reading the code, in this file): when the trees'
  anchor moved, the lying leaves were measured from it and the whole buffer marked for the GPU,
  but if leaves were laid in the same frame only the laid stretch was handed over, and the rest
  stayed where the old anchor had them until the next whole upload. Now the frame's changes are
  gathered (`_lieWhole`, `_pend`) and handed over once at the end of `Shed.update`, whole when
  anything was measured afresh. `leaf-rest-test` still passes (no upload at rest, small
  stretches while laying).

### Rocks (`rocks.js`, `farRocks.js`)
- `ROCK_GONE_GLSL` (`rockGone(centre, own)`, own the rock's `aShape.y`): the near rocks (colour and
  shadow passes), the far rocks' blocks, their shadow discs (they now take `aShape`, sharing the
  buffer) and their casters are thrown out of the picture at once where the map says gone.
- On the CPU (`RockHurt`): the marks that take things away (`gone > 0`, from the scars, as spheres)
  and the rocks a power has taken up. When one is new (or gone again), once the map has drawn it,
  the near rocks are scattered again and the far tiles it touches filled again, leaving out the
  gone rocks by the map's twin (`damage.sample`) against the same own number as the shader: none
  scattered, filled, cast into the shadow map or stood on (`riseAt`) there. A tile's taken rocks
  are a short list of its own.
- **`rocks.rocksIn(shape, { max })`**: the rocks standing in a shape of the powers (disc, ring,
  capsule, cone; `inShape`), near and (once the app links `rocks.far`) far, gone ones left out, the
  near ones only those drawn: `{ at, quat, scale, shape, size, far, key }` (shape: the four numbers
  of `ROCK_SHAPE_GLSL`, so the debris's rock is the same block). **`rocks.take(list)`**: those rocks
  are gone for good (near: scattered again at once; far: their tiles filled again at once).
- Placed again where the ground's shape changed: near rocks scattered again when
  `deformedSince` reaches the scatter; far tiles marked stale and asked of the workers again
  (whose ground has the deformation, part C).

### The CPU cull (`grassBlocks.js`, `Grass.cull`)
Unchanged, and still exact. It hands over every block the shader could keep anything of; the
shader now throws out more (gone, burnt away), never less, and nothing the powers do moves a
blade's foot (bending moves the tip, within the reach the cull already allows: a blade is shorter
than its ring's `REACH`). So the cull drops only what the shader surely drops, and its cache
needs no version of the map (its choice does not read the map). The tables do change where the
ground's shape changes, and their versions are already in the cache's key. Dropping blocks that
are wholly gone was weighed and left out: it would need a conservative "everything gone in this
box" from part D's raster (a minimum over texels, not a sample), and a gone blade already costs a
quarter of a standing one.

## Behaviour changes
- None without the powers: every new term is exactly zero or a branch not taken when the map
  holds nothing (`uDmgO.w` 0), no gust blows and no power's light shines (the picture to the last
  bit, the tests pinned on it pass).
- Lying leaves after the trees' anchor moves are handed to the GPU whole when some are laid in the
  same frame (fix, above): no leaves left at the old anchor's places for a while.
- `kicked.mesh` is now a group of two `Points` (the kicks, `kicked.points`, and the bursts,
  `kicked.bursts`); the app, the benchmark's `small-things` and `overdraw.js` take it as before.
- The pollen's mesh is drawn while sparks are wanted (night or day): the light table's row 2 is
  then drawn too (96 x 96 x 3 pixels).

## Governor steps and benchmark rows wanted
- Governor step (after `grass`, section 3 of the ladder): `{ id: 'grass-powers', buys: 0.3, label:
  'far grass not bent by the powers', live: (app) => !!app.grass?.mesh?.visible &&
  !!app.grass.powersLive, apply: (app, off) => { if (app.grass) app.grass.powersThin = off; } }`.
  It thins: the far rings (from 30 m out) are not pressed or bowed (they skip the B read and the
  gust loop); gone, burnt and cut stay everywhere, the near rings keep all of it. Add it to
  `SAVING_GROUPS` 'grass' in `src/perf/costPlan.js` (`steps: ['grass-mid', 'grass', 'pollen',
  'grass-powers']`, label 'the grass (grass-mid, grass, pollen, grass-powers)'):
  `cost-plan-test` holds every saving to one family.
- The bursts and the sparks need no step of their own: the `leaves` step thins a burst to a third
  (`kicked.enabled`), the `pollen` step thins the sparks with the motes (`setShare`).
- Benchmark `PARTS_OUT` row: `{ id: 'powers-read', label: 'what the powers have done, read by the
  grass, flowers, pollen, leaves and rocks', set: (app, out) => { for (const o of [app.grass,
  app.rocks, app.farRocks, app.treeLeaves, app.petals]) if (o) o.powersOff = out; } }` (each
  `powersOff` is a uniform: nothing of the map read). Meaningful only with something on the map;
  measure it after a cast.

## Changes wanted outside these files
1. `src/app.js`, right after `this.powers = new Powers(this);`:
   ```js
   // (what the powers have done, read by the grass, the leaves and the rocks: docs/briefs/powers-grass-report.md)
   for (const o of [this.grass, this.rocks, this.farRocks, this.kicked]) o.damage = this.powers.damage;
   this.rocks.terrain = this.terrain; this.rocks.far = this.farRocks;
   this.kicked.petals = this.petals; this.kicked.clock = () => this.powers.clock;
   ```
2. `src/app.js`, the leaf carpet for the ground (frame, after `this.kicked.update`): in
   `C[s].set(c.lieColour[0], c.lieColour[1], c.lieColour[2], c.lie * thin);` use
   `c.lie * thin * (1 - (from.blown?.[s] || 0))` (the carpet under a tree thinned by what a power's
   wind blew away).
3. `src/perf/governor.js`, `src/perf/costPlan.js`, `src/perf/benchmark.js`: the step, its family and
   the row above.
4. `scripts/all-node-checks.sh`: add `grass-damage-test` to the list of checks.
5. Part D (`damageMap.js`): keep `this.scars` (the Scars), `busy` (anything left to draw) and
   `sample(p, out)` returning `{ burn, gone, heat, cut, leanE, leanN, lean, press }` as the stub
   does: the rocks, the leaves and the pollen ask exactly these. `sample` is asked per rock when a
   tile near a gone mark is filled (up to a few thousand a tile, two tiles a frame): it must be a
   texel read, not a walk over the marks.
6. Part C (`terrain.js`): `deformSerial` (a count that moves with every deformation),
   `deformBusy`, and `deformedSince(serial, centre [x, y, z] planet m, radius m)` true when a
   deformation made after `serial` may change the ground within `radius` of `centre`. The grass
   asks it some 2 000 times a deformation (its tables' blocks), the far rocks once a tile: it must
   be cheap (a loop over the deformations since `serial`).
7. Parts G and I: debris takes rocks with `ctx.rocks.rocksIn(shape, { max })` and
   `ctx.rocks.take(list)`; abilities tear leaves off with `ctx.leaves.burst({...})` (crownH and
   crownR from `trees.treesIn`'s height and crown; colour from the tree's leaves, or none for the
   season's; `glow` for fire) and may blow what lies with `ctx.leaves.blowLying({ at, r, vel })`
   (a mark with `press` or `lean` does it by itself). A strip "mown to stubble" (the Wind Blade) is
   a mark with a low `cut` (0.1 to 0.15 m) over the strip; a `cut` at a trunk's height leaves grass
   lower than it as it was.

## Tests
- `node scripts/grass-damage-test.mjs`: 70-odd promises (listed at its head): the shaders' own
  text (order of the reads, no reserved word, textures a vertex shader), the powers' functions cut
  out of the blade shader's text and run as GLSL in Node over a made-up damage map with the real
  reader (`DAMAGE_GLSL`) and gusts (`GUST_GLSL`), the real Grass (a crater: the tables there and
  only there, after the patches), the real Rocks and FarRocks (gone, rocksIn, take, casters,
  riseAt), the real TreeLeaves/Petals/Kicked (a burst, a power's wind over lying leaves, one upload),
  the real Pollen (carried by a gust frame by frame). Every `--break` (early, stubble, length,
  ragged, glow, press, still, restale, rockgone, fargone, blow, gust) was run and fails.
- `grass-blocks-test`, `grass-place-test`, `grass-flowers-pixels-test` (taught `headKept = 1`),
  `grass-light-test`, `leaf-rest-test`, `shadow-fine-rocks-test`, `rig-over-rock`, `npm run rocks`
  pass; `./scripts/build-check.sh` passes; `./scripts/all-node-checks.sh`: see the result returned
  with this report.
- Not tested here (no browser): that the shaders compile on a GPU. The functions are checked by
  the GLSL runner and every changed line was read against GLSL ES 3.00; the first picture run
  (`npm run smoke` or a `?cast=` shot) is where a compile error would show, and `glLimits` counts
  the programs there (blade vertex shaders: 3 textures; rock vertex shaders: one more each).

## Not done
- Pictures: none (no browser on this branch, as the brief says). Views to take once D, C, G and the
  abilities are in: `?cast=fire.1` on the opening meadow at 2 and 20 s (embers, stubble, sparks),
  `?cast=wind.4` from 30 m (grass flat outward, lying leaves blown), `?cast=gravity.1` from 120 m
  (blades down in the bowl), `?cast=sword.3` along the cut (rocks gone in the canyon).
- The ground's own grass paint and leaf carpet under and beyond the blades (char, bare, flattened)
  are part D's (`terrainMaterial.js`); from 90 m up only that shows.
- Ash flakes over cold burnt ground (an additive pollen cannot darken): not built.
- A CPU drop of wholly-gone grass blocks (above): not built; would need a conservative query of D.
- The cut-plane form of `cut` (`cutPlane`) reaches the grass only as part D turns it into a height
  in the map's A layer.
