# Powers, part H: the sky (report)

Branch `powers-sky`, begun from the skeleton (e4cbb30). The brief is `docs/briefs/powers.md`,
section 6, part H. No picture was taken (no browser here): everything below is checked in Node
against the shaders' own text, and the look of it waits for the owning session's pictures.

## What was built

### 1. The powers' marks in the clouds' one rule (`src/sky/skyGlsl.js`, `SKY_DIST`)

A short list, `SKY_UNIFORMS.uSkyDist` (6 marks of 3 vec4: 18 vectors) and `uSkyDistN` (how many of
each kind, packed in order: holes, cuts, lattices, swirls), kept in **the low layer's own axes**
(`skyToLow` of the steering), so a mark rides away with the clouds at the day's wind and any rate
of the clock. Four kinds:

| kind | what it is | its three vec4 |
| --- | --- | --- |
| hole | a column round an axis through the world's middle, through every layer: a disc, or a ring between two radii | (axis, outer r), (inner r, soft edge, 0, 0) |
| cut | a box: long along a line, thin across it, as deep as asked (by default through every layer). An upright cut along a great circle is a plane through the world's middle; a level one (its thin axis up) is a slab along a plane | (middle, half length), (thin axis, half width), (long axis, half depth) |
| lattice | gaps on a square lattice inside a column: the clouds diced into blocks | (axis, radius), (lattice axis, period), (gap half width, edge, 0, 0) |
| swirl | the clouds' pattern turned round an axis, most at the axis, none at its radius (a vortex's arms) | (axis, radius), (turn, 0, 0, 0) |

The GLSL (`SKY_DISTURB_GLSL`, guarded, inside `SKY_FIELD_GLSL`) and its JS twins: `skyGap` (a mark's
signed distance, under nought inside its gap), `skyKeepL/P` (how much of the cloud a place keeps,
the gaps' soft edges), `skyGapSD` (the nearest gap's signed distance), `skySwirl` (the pattern point
turned, and how much that stretches it there), `skySelect` (the marks a line of sight passes within
320 m of: a mask), `skyGapShare` (the share of a stretch of a line inside the gaps, exact, from where
it enters and leaves each), `skyLatticeKeep`. `SKY_POWER_GLSL`: two glows (`uSkyGlow`) and the first
four storm-cell slots' tints (`uSkyTint`). `SKY_DIST_STATE.version`: changes when the marks have
moved a shadow (the atlas reads it).

### 2. Every reader of the rule takes them

- **The march** (`cloudVolume.js`): each line of sight first takes the marks it passes near
  (`skySelect`, one per pixel; a line near none pays nothing more). Each step is weighted by **the
  share of the step that lies outside every hole and cut**, worked out exactly from where the line
  enters and leaves each, so a gap narrower than a step is still a gap; lattices at the step's own
  place. The step's look toward the Sun sees the gaps (a cut's face is lit); the pattern is turned by
  the swirls; the storm cells are cut (not the ones a power made); the sheets' entry and the rain
  under a deck too (no rain falls in a hole). The fire's glows light the cloud (`cloudAdd`), and the
  clouds a power made take their own tint (no storm slate).
- **The surface beyond 900 m** (`heapHull.js` `hullG`/`hullAt`, twin `hullLowJS`/`hullMarkJS`): the
  heap's g is `min(g, sd / RIM_G)`, so the hull is found exactly on a gap's wall and its edge has the
  ramp a heap's outline has; inside a gap a step may go to the wall (`-sd`); a swirl shortens the
  steps by its stretch where it is (`SKY_DIST.SWIRL_WIN`), and a line that passes a swirl may take
  twice the steps (`uHull.z * (1 + gSkySwirls)`: the loop's bound is now 96, the budget unchanged
  for every other line); a deck's veil in front of a heap is not there in a gap. The surface's lay
  takes the glows.
- **The far shell** (`clouds.js`): each of its three heights by its own place's keep and swirl, its
  look toward the Sun, the veil from far off by the gap over the place, the glows; a world without
  a field by the place's keep.
- **The mid and high shells and the anvils** (`upperClouds.js`): the place's keep (a hole goes through
  every layer), each anvil step's keep, the glows.
- **The fog** (`fogSheet.js`): its mist's keep at every pixel.
- **The shade atlas** (`cloudShade.js`, and `skyShadeOf` with its twin): the heaps' shade where the
  Sun's ray crosses their widest height, the mid and high layers where it crosses them, the sky's
  light by the column over the place, a storm tower's chord thinned by the gap at its middle (not a
  made cloud's), the anvils' looks, a world without a field; **both windows drawn again when the
  marks have moved a shadow** (at most every other frame; the world window takes it in its strips).
  The ground, the trees, the grass, the far rocks and the figure (its probe reads the atlas) follow.
- **The weather at the traveller** (`PowerSky.twinHere`, called by the sky system right after the
  field is asked, before the weather reads it): under a hole no rain, no snow, no overcast, no storm
  darkness (so no meter hold or grade), no fog at the eye; the field's covers there taken; the fog
  sheet's veil at the eye too.

### 3. `src/sky/powerSky.js` (the stub's interface, and more)

```js
sky.hole({ at, radius, inner?, edge?, life? = 90, grow? = 2.5 })            // a column, through every layer
sky.cut({ a, b, n?, halfWidth, span? = through every layer, speed?, life? = 60, grow? = 0.6 })
sky.lattice({ at, radius, period? = 600, halfWidth?, heading?, edge?, life? = 45, grow? })   // new
sky.swirl({ at, radius, spin (rad/s), life? = 12, grow? = 2 })                // new
sky.cell({ at, radius, base, top, spin?, tint?, life? = 120, grow? = 6, drift? = true, follow?, seed? })
sky.glow({ at, radius (reach), strength (1: the Sun's light), colour?, life? = 4, rise?, follow? })
handle.end(s)  /  sky.end(handle, s)      // closes over s seconds; handle.alive goes false when it is gone
sky.update(dt, clock, frame)   sky.clear()   sky.setWorld(world)   sky.partOut(out)   sky.saving(off)
```

- Every place is in planet axes (m); the marks are turned into the low layer's axes once.
- A mark **opens** over `grow` (ease-out), **stays whole** for `HOLD` (0.3) of its life, then
  **closes** over the rest (a hole narrows and its edge softens: the clouds fill it in; a cut first
  widens by 80 % by half its life as the clouds part, then closes). A cut with `speed` runs from `a`
  toward `b` at that speed (the Sword Qi at 1.5 km/s). A cut is never narrower than 60 m either side
  (narrower is less than one step of the march). A swirl turns at `spin` up to **3 rad** (the
  surface's search needs shorter steps in a swirl: that is its price) and unwinds over 10 s after its
  life.
- The list holds six; when it is nearly full the oldest closes over 6 s, and a new mark that finds it
  full takes the place of the most closed one.
- **Clouds a power makes** are storm cells of the shared shape (`weather/sky/cellShape.js`) with no
  rain: the sky system puts them among the cells in reach (nearest first) and packs them **before**
  the field's storms (at most 4, in the first slots, each with its tint in `uSkyTint`; the rest of
  the 8 slots are the storms'). The march draws them near and far (it is turned on by them even
  under a clear sky), the atlas casts their exact shadows, the shells are cut round them. A cloud
  rises and widens over `grow` (a mushroom's cap climbs on its stem), turns its noise by `spin` (the
  singularity's disc), drifts with the low wind or stands over what `follow` returns (or `moveTo`),
  and fades in the last quarter of its life (ended early with `end(s)`, it fades from its present
  strength over s). Four at most: a fifth takes the place of the one nearest its end, never one just
  made (a mushroom's two halves are made together). No gap of the powers cuts a cloud a power made.
- **Glows**: the two brightest at the eye go to the shaders each frame, from the camera.
- **The governor's step 'power-sky'** (`SKY_SAVINGS` in `skySystem.js`): the three nearest holes and
  cuts alone, no lattice, no swirl, one glow. `live` while a mark or a second glow is alive;
  `hasSaving` always (the list is the shared rule's).
- **The benchmark's part**: `partOut(true)` hands nothing to the shaders or the weather and forgets
  nothing; `partOut(false)` gives it all back.

### Recipes for the abilities (phase B)

(Sizes from `powerDefs.js` at the charge cast; `up` = the unit up at the place.)

| ability | the sky |
| --- | --- |
| W3 Tornado | `cell({ at: above the funnel, base: cloud base - 600, top: cloud base + 900, radius: 6 R, spin: 2, tint: [0.62, 0.64, 0.68], follow: () => the funnel's foot })` (the wall cloud pulled down); a waterspout is fx's |
| W4 Cyclone | `hole({ at, radius: 1.5 R, grow: 2, life: 120 })` (the clear eye, 3 R wide) |
| F1 Fireball | `glow({ at, radius: 1500, strength: 0.4, colour: [1, 0.45, 0.15], life: 3 })` |
| F3 Firestorm | a glow over the area, `strength 0.3`, life the storm's; a pyrocumulus `cell({ radius: R, base: 1200, top: 4500, tint: [0.55, 0.52, 0.5] })` |
| F4 Inferno | `hole({ at, radius: R })` (2 R wide), the mushroom as two cells: a stem `cell({ radius: 0.15 R + 200, base: ground, top: 2000, tint: [0.3, 0.27, 0.24] })` and a cap `cell({ radius: 0.6 R + 600, base: 1800, top: 2800, tint: [0.35, 0.31, 0.28], grow: 8 })`, and `glow({ radius: 2500, strength: 1.5, colour: [1, 0.55, 0.2], life: 6 })` |
| G1 Crush | `hole({ at, inner: 1.2 R, radius: 1.8 R })` (a ring opened) |
| G3 Singularity | `swirl({ at, radius: 4 R, spin: 0.5, life })` and a disc `cell({ radius: 3 R, base: h - 150, top: h + 150, spin: 0.8, tint: [0.25, 0.22, 0.3] })`; at the collapse `hole({ radius: 1.5 R })` and a glow |
| G4 Starfall | the tunnel: `cut({ a: where it enters the clouds, b: the impact, n: square to the path, halfWidth: 0.3 R, span: 0.3 R, grow: 0.3 })`; the strike: `hole({ radius: 3 R, grow: 8, life: 180 })` (6 R wide, spreading); a dust cell and a glow |
| S1 Sword Qi | `cut({ a: hand, b: hand + aim x range, n: up at the hand, halfWidth: 80, span: span / 2, speed: 1500 })` (a level slice) |
| S3 Cleave | `cut({ a, b, n: unit(cross(a, b)), halfWidth: max(120, width), speed: 6000 })` with a and b carried 30 km past the canyon's ends ("across the whole sky"); the line of light is fx's |
| S4 Domain | `lattice({ at: the flier, radius: R, period: R / 4, halfWidth: R / 40 })` |

## Behaviour changes

- **With no mark alive, nothing draws differently.** Every shader tests the counts first (uniform
  branches): the march's pixel asks `skyDistOn()` once; the shells and the fog ask `skyKeepN()`
  once a pixel; the atlas redraws as before; the weather's twin does nothing.
- The surface search's loop bound is 96 (it was 48); the budget each line is given is unchanged (48,
  30 thinned), so every line takes the same steps as before. Only a line that passes a power's swirl
  is given twice the budget.
- `upperClouds.js` takes its layers' heights from `skyGlsl.js` (`SKY_MID_H`, `SKY_HIGH_H`: the same
  5 000 and 9 000 m).
- The sky system packs the clouds a power makes before the field's storms, so while four power
  clouds stand, only four storm cells (the nearest) are drawn; `sky.cells` holds the made clouds too
  (nearest first, `power: true`, rain 0).
- Under a hole the weather at the traveller has no rain or storm darkness (the meter, the grade, the
  rain's streaks and veil, the rain's sound follow), and the fog's veil at the eye goes.
- `window.__stats.sky` (`sky.stats`) names the powers' marks, clouds and glows while there are any.

## The phone

Uniform vectors and textures of each sky program, an upper bound read from their text by
`scripts/power-sky-test.mjs` (the page's `glLimits.mjs` counts the linked program), fragment stage:

| program | before | after (limit 224 / 16) |
| --- | --- | --- |
| the march | 178 / 12 | 205 / 12 |
| the surface laid | 161 / 11 | 184 / 11 (the marks' uniforms are only in dead code there) |
| far shell | 87 / 11 | 110 / 11 |
| upper shells | 168 / 10 | 191 / 10 |
| fog | 83 / 10 | 102 / 10 |
| atlas (window / world) | 86, 84 / 5 | 109, 107 / 5 |

No texture was added anywhere; nothing in the ground's shaders changed (they read the atlas). The
list was cut from 8 marks to 6 to keep the march 19 vectors under the limit (other parts may add to
the shared lighting chunk, which every one of these programs takes).

What costs: a line of sight near a mark loops over the marks it passes near (2 to 4 at most in
practice) at each step, twice (the step and its look toward the Sun); the surface's search adds a
signed distance a step; a swirl costs the surface's search about 2.4 times the steps on the lines
that cross it (27 against 11 on the test's, under the budget of 48); a cloud a power makes turns the
march on under a clear sky (up to the volume's whole cost, 9.4 ms on the phone from the air); the
atlas redraws both windows every other frame while a mark grows. All of it only while a power's mark
is alive. **A benchmark with powers cast is wanted** (see below).

## Governor steps and benchmark rows wanted

- `src/perf/governor.js` FEATURE_STEPS, right after `bolt-glow`:
  `skyStep('power-sky', 0.3, "the powers' marks on the clouds thinned (the nearest three holes and cuts, no lattice, no swirl)"),`
- `src/perf/costPlan.js` SAVING_GROUPS, the 'sky' family: add `'power-sky'` to its steps (and its label:
  "the thirteen cloud, fog, rain, lightning and powers' savings").
- `scripts/sky-system-test.mjs` check 9 already expects it after `bolt-glow` once the governor has it;
  `scripts/sky-review-test.mjs` check 9 then tests it as every other step (its `AWAITING` set can be
  emptied).
- The big benchmark (`src/perf/bigBench.js`): a run with the powers cast in view (a Starfall's hole,
  an Inferno's mushroom, a Cleave across the sky, a Singularity's swirl) to read the march's cost
  with power clouds under a clear sky and the atlas's redraws; and the cost test's 'power-sky' row.

## Changes wanted outside part H's files

1. `src/powers/powers.js` (part A), `partOut(out)`: add `this.sky.partOut?.(out);` (the benchmark's
   "everything of the powers out" then takes the marks, clouds and glows out of the sky as well).
2. `scripts/all-node-checks.sh`: add `power-sky-test` to the list of tests.
3. `src/perf/governor.js`, `src/perf/costPlan.js`: as above.
4. The abilities (phase B): call the sky through `ctx.sky` as in the recipes; `swirl` and `lattice`
   are additions to the stub's interface (`ctx.sky.swirl?.(...)`, `ctx.sky.lattice?.(...)`).
5. Nothing in `app.js`: Powers already makes the PowerSky with the sky system (which it joins itself:
   `sky.powerSky`), updates it after the weather step and before the picture, and clears it.

## Tests

- **New: `scripts/power-sky-test.mjs`** (4 s; `--break disc|select|share|hole|swirl|twin|pack|version|budget|march`,
  each seen to fail its check): the marks' GLSL against the JS twins (every kind's signed distance,
  keep, swirl, a line's choice, the share of a stretch; the field's cloud and shade with every kind
  in); a line takes every mark it passes within the margin of; the share is what a 1 m march finds;
  **a hole takes the cloud out of the field's cloud, the surface's search (no hull inside the hole's
  column; the heap behind found on the hole's wall within 25 m) and the shade on the land, GLSL and
  JS alike**; the march, shells, anvils, fog and atlas take the marks (their text); a cut through every
  layer from 300 m to 12 km and a level cut in its own slab; the swirl turns, keeps distances, does
  nothing outside, and the surface's search finds the turned heaps (none missed); the weather under a
  hole; the pool (opening, holding, closing, the full list, end, the governor's step, the atlas's
  version, the made clouds packed first with their tints, glows, the benchmark's part); every sky
  program within a phone's limits.
- Taught: `sky-system-test` (the new uniforms in its field helper, the new texts and names in check
  13, the ladder with 'power-sky' once the governor has it), `heap-hull-test` (the new uniforms),
  `sky-review-test` (the step awaiting the governor).
- Pass unchanged: `cloud-shade-test`, `cloud-volume-test`, `fog-sheet-test`, `sky-turns-test`,
  `sky-cell-test`, `sky-slots-test`, `sky-list-test`, `weather-test`; `./scripts/all-node-checks.sh`
  all ok (see the hand-back).

## Not done

- **No picture.** The look of a hole, a cut across the sky, a lattice, a swirl, a made cloud and a
  glow is unseen; the march's and the shells' new GLSL was compiled by no GPU (Node runs the shared
  texts, the surface's search and the shade's rule, not the march's `main` or the shells). The first
  run with a browser must compile them (`npm run smoke` counts the programs too).
- From space the home world's globe (`sky/bodies.js`, the field's 'now' maps) shows no mark; the far
  shell does, out to where it is drawn.
- The lens clouds (`sky/lenticulars.js`), the sheets' bent placement (`SHEET_BENT_VERT`) and the
  storms' shadow on the layer's own cloud (`stormSunLeft`) know nothing of the marks (small).
- A lattice is read at a step's own place in the march: on the long steps of the sheets' slices
  behind 900 m it is grainy (the surface beyond 900 m finds it exactly).
- A cell's tint is a colour only; a cloud a power made has no light of its own but the glows.
- The marks are not stamped into the field's 'now' maps, so the rain shafts' and the wet ground's
  maps keep their own values under a hole (the march's shafts are cut).
