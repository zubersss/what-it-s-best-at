# Haven from further up, part C: the clouds from above and from among them (report)

Branch `ccr-aa39490a-above-clouds`, made from `ccr-aa39490a-qiw63x` at b6dbc50. Pictures in
`docs/shots/above-clouds/` (880 x 412, dsf 1.25; "before" from a frozen build of b6dbc50, each
"after" from a frozen build of this branch). The critic's list: `from-above-3-clouds-critic.md`.

## What was wrong, with numbers

1. **The heaps were flat plates of one height** ("paper cut-outs"). `HULL.TOP_REF` (1 000 m)
   spread every top's rise over the layer's depth in units of 1 km; at the opening place the layer
   is 4.6 km deep (base 1 800, top 6 425 m in the sketch), so the rise took 4.6 times the noise's
   ramp and every top stood at `DOME_LO`: tables, seen in `scripts/heap-sketch.mjs` in two seconds.
2. **The shade came as blotches inside the outline**: the look that says which way the hull faces
   was 220 m, the size of a bulge; the far shell's is 450 m. And the shade tone (0.42 of the Sun,
   plus the sky's light) was hardly darker than the lit one from above at noon.
3. **The surface's search ran out of steps from low down**: from 1 km up (air1k's place, looking
   across the layer) 30 of the 68 lines that go well into a heap were NOT drawn on b6dbc50
   (`heap-sketch --alt 2513 --heading 200 --pitch -8 --t 4.1 --check`), for want of steps (48). At
   128 none is missed; the mean there goes from 14.4 to 16.5 steps a line.
4. **The cloud within 900 m was the march** (the soft grey slab overhead at air1k, "an airbrushed
   ceiling").
5. **The storm tower was spotted with slate patches** that had nothing to do with the Sun: the
   bulges moved the turn between its two tones five times as far as its own facing does.
6. **The mid layer was an even screen of flecks** (`MID_PATCH` 0.28: the patches hardly clumped).
7. **The cost**: the clouds near the traveller were 23 to 42 ms of a phone's frame on the big
   benchmark of 9d85940. The march was paid by its lines of sight: a quarter of the view each way.

## What changed (every one a behaviour change)

| what | before | now | where |
|---|---|---|---|
| the heaps' tops: rise spread only for a layer deeper than | 1 000 m | 4 000 m | `HULL.TOP_REF` |
| which way a hull faces: looks toward and away from the Sun | 220 m | 450 m (the far shell's) | `HULL.LOOK` |
| a heap's shade side, share of the Sun's light (near and far) | 0.42 | 0.34 | `CLOUD_LOOK.SHADE` |
| the heaps as a surface from | 900 m | 300 m | `HULL.NEAR` |
| the surface's search, steps at most (under `cloud-steps`) | 48 (30) | 128 (64) | `HULL.STEPS` |
| the march near the traveller, a pixel of the view each way | a quarter (`cloud-steps`: a sixth) | a sixth (an eighth) | `cloudVolume.js` `SMALL` |
| the surface's step and edge ramp measured in | the small picture's pixel | a quarter view's pixel, whatever its size | `uHull.y` |
| a storm tower: how far its bulges move its turn | 5.0 | 2.0 | `CLOUD_LOOK.STORM_BULGE_TURN` |
| the mid layer's patches: strength, size against a cloudlet | 0.28, 0.21 | 0.62, 0.12 | `UPPER_LOOK.MID_PATCH(_K)` |
| the governor's `cloud-steps`: estimate | 6 ms | 3.5 ms (the step now buys a sixth to an eighth) | `perf/governor.js` |

The small picture's target is still made for a quarter (`SMALL_MOST`), so any size can be tried in
a page: `__app.sky.cloudVolume.small = 4`.

## The cost, by the shader's own count (`scripts/heap-count.mjs`, the real game, 880 x 412 at dsf 1.25)

| view | build | lines of sight | reads a line (mean, most) | steps a line | reads in all | sheets laid over the picture |
|---|---|---|---|---|---|---|
| air3k | b6dbc50 | 35 475 | 99.4, 251 | 32.3 | 3.53 M | 8 |
| air3k | this branch (pre-merge build) | 15 738 | 92.5, 260 | 29.4 | **1.46 M (-59 %)** | 7 |
| air1k | b6dbc50 | 35 475 | 101.3, 379 | 28.3 | 3.59 M | 8 |
| air1k | this branch | 15 738 | 92.1, 494 | 24.0 | **1.45 M (-60 %)** | 7 |

A count of work, true on any device, not a frame rate; the phone's benchmark is the judge (its
cost test's rows for the near clouds, `sky-march`, and `cloud-steps`). One full-screen sheet fewer
(the near slice from 300 to 900 m is the surface's now). What may cost more: the worst line of sight
at air1k reads 494 times (379), the lines that graze the layer and now go on until they find their
heap; neighbouring pixels are alike, so a GPU's groups should be even. `heap-count` asked for 8
sheets where 7 are now laid: its tally follows `HULL.NEAR` now.

## The pictures (`docs/shots/above-clouds/`)

| view | before (b6dbc50) | after |
|---|---|---|
| 3 km up at noon among the heaps (`shot=air3k`) | `haven_air3k_air3k_before.png` | `air3k_after2.png` |
| the same, the march at a quarter in the same page | | `air3k_after1_marchquarter.png` / `air3k_after1.png` |
| 5 km up looking down (`air3k&alt=6500&pitch=-25`) | `haven_air3k_high5k_before.png` | `high5k_after2.png` |
| 1 km up, a heap's base overhead (`shot=air1k`) | `haven_air1k_air1k_before.png` | `air1k_after2.png` |
| the storm side on from 6 km (`shot=stormSide`) | `haven_stormSide_stormSide_before.png` | `stormSide_after2.png` |
| the storm from 30 km (`shot=storm`) | `haven_storm_storm_before.png` | `storm_after2.png` |
| the opening hour from 3 km (`ledge&alt=4513&pitch=-15&heading=60`) | `haven_ledge_dawn3k_before.png` | `dawn3k_final.png` |
| every saving on (`air3k&debug=floor`) | `haven_air3k_air3k_floor_before.png` | `air3k_floor_after.png` |

The last pictures, of the merged build (931df60 and this work): `air3k_final.png`, `storm_final.png`,
`dawn3k_final.png` (the mid layer's patches at 0.45: the dawn's warm patches a little thinner than
before; at 0.62 they were thinned to flecks).

- **The march at a sixth**: the same outlines as at a quarter in one page load (air3k), after the
  surface's step and ramp were kept in a quarter view's pixels (with them in the sixth's own pixels
  thin parts of heaps were stepped over and two heaps came apart: `p1` pictures, not kept).
- **The heaps**: domed tops of different heights where there were tables; the shade lies along the
  side turned from the Sun. From above at noon they are still more cream than form (below).
- **air1k**: the base overhead is cut clean with sky between its lobes, where it was a soft slab.
- **The storm**: the tower has one lit side and one shade side; the mid layer round it comes in
  patches and lanes with open blue between.

## Checks (on the build with 931df60 merged in)

- `npm run stability -- --dist --only haven_heaps_air,haven_heap_into` (three settled frames a step
  apart at each station): level flight among the heaps 0.08, 0.08 and 0.16 % of the pixels change,
  0.002 to 0.003 % flicker; into a heap 0.14, 0.09 and 0 %, flicker 0.005 % at most (last round:
  0.17 to 0.26 % and 0.002 to 0.006 %, into a heap up to 1.29 %). Nothing moves with the eye.
- `npm run smoke -- --no-bench`: passed; 88 shaders, the most textures in one 15 of 16, every
  shader within a phone's limits.
- `./scripts/all-node-checks.sh`: every check passes but `lakes` (heap-hull-test's sheet-slide check
  passes since d8b2cf2, below), which fails reading a corrupt Earth tile in this machine's cache
  (`Z_BUF_ERROR` in `earthTiles.mjs`), nothing of the clouds.
- `scripts/heap-sketch.mjs --check` from 3 km, 1 km and the spires' view: no line that goes well
  into a heap is missed (on b6dbc50, 30 of 68 from 1 km).

## Not done, and what I would do next

- **Gap 5 at dawn**: the cloud at the lower left of the opening hour from 3 km is a DECK (sheets are
  marched, never the surface: last round's report, form (b)), still the march's soft wool with a faint
  banding. Nearer than 300 m every cloud is the march as well.
- **The floor** (every saving on): unchanged, flat puddles: the governor's last cloud step hands the
  layer to the far shell. Last round's proposal stands: keep the surface there, drop only the march.
- **Gap 2, clouds and snow the same cream and lilac**: the snow is the land's (part B). From here:
  the heaps' lit tone could be held warmer than the snow's, but the two must be looked at together.
- **Gap 3, the rest of the storm**: the anvil is a flat slate plate seen from under, its top edge
  sawtoothed in stormSide; no rain veil shows from these two views; the tower's foot is under the
  world's curve from 20 to 30 km (on a world 250 km round, the ground drops 0.8 km at 20 km).
- **The heaps from above at noon** still read as cream shapes: a painter's raking light (the look
  toward the Sun tilted toward the horizon whatever the Sun's height) is the next thing to sketch;
  the Sun at air3k is only some 41 degrees up, so it is form and tone, not the light's angle.
- **The bent sheets' slide: MENDED** (d8b2cf2, asked by the main session). A far line of sight that
  grazed a deck's edge slid its laid distance some 100 m for each metre of flight. Causes: through
  1 - exp(-w) a cover of a tenth hid a look as wholly as a solid deck, and the slab's depth fell to
  nothing over the first tenth of the cover (a cliff); the slab's edges were ramped over a look's
  margin while the field's maps move a deck's top some 5 m a metre. Now a deck's share goes with its
  cover, the slab is its whole depth, its top ramp 0.65 of its depth and its base ramp three margins
  reaching into the deck (`BENT_TOP`, `BENT_BASE_W`). heap-hull-test runs eight seeded samples of its
  own: at most 0.158 of a look a 5 m step (the old rule 0.539; `--break jump` 1.0); laid where its
  cloud begins 5 of 89 two looks too near, 1 a look too far (a fifth and a tenth allowed); the shader
  within 0.29 m of its twin. From 8 km over the front (`shot=front&alt=8000&pitch=-12`) the picture is
  the same: `deck8k_sheet_before.png`, `deck8k_sheet_after.png` (0.005 % of the pixels differ by more than
  8/255, by 12 at most).
