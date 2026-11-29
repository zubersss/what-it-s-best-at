# The sky's review put right: report (brief: `sky-review-fixes.md`)

Branch `ccr-aa39490a-sky-fixes`. Kept as the work goes; the newest state is at the top of each part.

## 1. What still holds (read at f75255b, 2026-11-29)

Each of the review's findings in Parts 1, 3, 4 and 5 (`sky-review.md`, made at dfbf8c1) read
against the code of f75255b. "Replayed": the arithmetic run in Node on the game's own modules
(Haven's model with its land file, the storm bookmark's hour through the two clocks'
conversion). 30 findings: **21 hold, 3 hold in part, 6 are gone**.

### Part 1: the model and the field

| # | Finding | Today | How it was read |
|---|---|---|---|
| 1.1 | high: snapshots moved to other textures after upload | **gone** | `skyField.js` `_take`/`_freeSlot`: a snapshot keeps its texture; `sky-slots-test` guards it |
| 1.2 | high: Haven's field is the stub's 'fair' pattern | **gone** | `skySystem.js:277`: the default is `'model'` |
| 1.3 | high: after a backward jump the cache evicts half the pair | **gone** | `_take` lets go the snapshot farthest in time from the newcomer; `sky-slots-test` runs backwards and after jumps |
| 1.4 | high: the jump test cannot fire; fast clocks never keep up | **holds** | `skyField.js:332-337`: the rate takes this frame's step before the test, so the threshold is 1.8 r dt + 1.2 x the step itself. Replayed: jumps of 10 min, 2 h, 10 h, a day fire 0 times of 4. The step at x600 flips between 240 and 360 s on 2 % of frame-time jitter. Nothing is asked ahead. (Whether x600 and x3600 keep up: to be replayed with the mend.) |
| 1.5 | medium: storm cells pop in mature / vanish by the window asked | **holds** | `cells.js:69-124` unchanged. Replayed over six days: of 864 windows `records(t, t)`, 102 hold other cells than a wide window has for the same slots |
| 1.6 | medium: `at()` takes the cells at the snapshot's time | **holds** | `model.js:909-916` (`timeOf(tk)`). Replayed under the storm bookmark's cell (39 mm/h, moving 633 m in 118 s): the rain 1.5 km ahead of its centre goes 9.2 -> 26.6 mm/h in 0.2 s across the snapshot boundary, and 0.001 mm/h a second within a step |
| 1.7 | medium: garbage and spikes every frame; Earth's `at()` copies the snapshot | **holds in part** | cells and anvils go through `listClock.js` (a moment every 2 s) since the review; `strikes(tPrev, t)` still builds `timeOf(t)` every frame, the `times` cache is still 24 entries in insertion order, and `fromMaps.js:199` still calls `snapshot(0)` (three slices) in every `at()` |
| 1.8 | low: sea fog's seam at longitude 0, its switch at the day's end | **holds** | `model.js:847-848` unchanged |

### Part 3: the clouds' shade

| # | Finding | Today | How it was read |
|---|---|---|---|
| 3.1 | high: trees and the far forest take the cloud shade twice | **holds** | `trees.js:293` and `farForest.js` `this.defines` have no `OWN_CLOUD_SHADOW`; both take `directSun` (x `uWeather.x`, the probe's shade at the traveller) at the vertex and multiply by their own shade of the atlas (`vCloud`, `vShade`) |
| 3.2 | high: the atlas never traces down to cloud below its 2 500 m sphere | **holds** | `skyGlsl.js` `skyShade`: `s = max(widest - h, 0.0) / mu`, with h = 2 500 at every texel; the fog's depth still read at the texel's own column (`cloudShade.js:464-466`) |
| 3.3 | medium: on Earth the probe forces the sky's light to 1 | **holds** | `cloudShade.js:681` writes `uWeather.y = pv.sky`; with no field the writer's sky channel is the constant 1.0 (`:475`) |
| 3.4 | medium: `cloud-shade-rate`: a stale middle window read with this frame's texel | **holds** | `cloudShade.js:606-632`: the readers' uniforms are written every frame; with the saving on and an odd frame the middle window is not drawn although its key (`kM`) changed |
| 3.5 | medium: the governor's `clouds` step removes every cloud shadow | **holds** | `governor.js`: still on the ladder (buys 1.0 since the thirteenth results); `skySystem.js:442` -> `clouds.shadow.x = 0` -> `cloudShade.js:601` returns with strength 0 |
| 3.6 | medium: nothing of the shade reset on a world switch | **holds** | `cloudShade.js:601` returns before the wet uniforms are written (`:613`); `CloudShade` has no `setWorld`; `whole` and the probe's eased values carry over |
| 3.7 | low: `cloud-shade-test` asserts a stand-in | **holds** | check 4 still compares `shadeProbeJS` with the read it is made of; the game's writer (`shadeChannels`) is not run |

### Part 4: the weather at the traveller

| # | Finding | Today | How it was read |
|---|---|---|---|
| 4.1 | high: rain, wind, storm dark from cells at the snapshot's time, leaning; drawn cells upright at t | **holds** | as 1.6; and `skySystem.js` `_cellUniforms` draws `cellGeometry(cells[k])` with no tilt and no shaft, where `model.js` `geomsOf` gives both |
| 4.2 | high: the storm's hold on the picture at any height | **holds** | `weather.js` `_fromField`: `alt` is not used for `setStorm`, `sunShade`, `skyShade`; Earth's `under` reaches `st` only, not the overcast handed to `_asAt` |
| 4.3 | high: Earth's strokes have no foot | **holds** | `weather.js` `_mapStrokes`: both flashes carry `x: 0, y: 0, z: 0`; `bolt.js` `_walk` makes its frame from that direction (0/0) |
| 4.4 | medium: Haven's field is the stub in normal play | **gone** | as 1.2 |
| 4.5 | medium: thunder's delay measured to the cloud base | **holds** | `weather.js` `_posOf`: a stroke to the ground is put at `R + h1` (the base) |
| 4.6 | low: strokes end on the weather's 1.5 km land, not the drawn ground | **holds** | `model.js:1005`: `h0` from `land.atLatLon('g')` |
| 4.7 | medium: per-frame reads allocate for nothing | **holds in part** | as 1.7: the cells' and anvils' part is gone; `strikes` builds a moment a frame, `partialSnap` makes a whole snapshot (4.9 MB) for every new snapshot time, the rainbow asks four places a frame |
| 4.8 | low: `bolt-glow` not wired | **holds** | not in `SKY_SAVINGS`, no step in `governor.js`; `bolt.js` `live` answers `this.saved` |

### Part 5: the wiring

| # | Finding | Today | How it was read |
|---|---|---|---|
| 5.1 | high: Haven's field defaults to the stub | **gone** | as 1.2 |
| 5.2 | high: the `clouds` step still on the ladder | **holds** | as 3.5 |
| 5.3 | medium: the wet map survives a world switch | **holds** | as 3.6 |
| 5.4 | medium: `sky-system-test` checks stand-ins; the probe slot is dead in the game | **holds** | `skySystem.js:206`: the slot is still `stubPart('probe')` (the real probe is drawn from inside `CloudShade.render` and writes `uWeather` itself); every `SkySystem` of the test is built with `fakeParts()` |
| 5.5 | low: the benchmark's rows leave sky drawn | **holds in part** | 'everything' now takes every pass out (`sky-all`); 'all the clouds' (`clouds-all`) still leaves the mid and high shells, the fog sheet and the lenses drawn |
| 5.6 | low: the whole sea's waves and every blade follow the wind at the traveller | **holds** | `skySystem.js:303-305` unchanged |
| 5.7 | low: cells, anvils, lenses, strikes rebuilt every frame | **gone for cells and anvils** (`listClock.js`); the lenses are Part 2's file; the strikes are 1.7's |

Sky C's 519e906 (the probe in the frame order, the lander's texel, shade without the cloud map,
no `clouds` step): none of its code is in the tree; to be re-applied by hand (the brief's item 9).

## 2. The mends (in the brief's order)

The checks are in `scripts/sky-review-test.mjs` unless another file is named; `--break <fault>`
puts the fault back and the check fails (each seen to fail once).

| Brief | Finding | Commit | What changed | Check (`--break`) |
|---|---|---|---|---|
| 1 | 3.1 trees shaded twice | 574e190 | `treeDefines`, `farForestDefines`: `OWN_CLOUD_SHADOW`, as the ground's | 1 (`twice`): a tree's Sun 0.850 with the probe at 1 and at 0.28; it was 0.238 |
| 2 | 4.1, 1.6 the traveller's weather from cells at the snapshot's time | 9b98f38 | `model.js` `at()` takes the cells of t from the list the towers are drawn from (`skyField.js` hands it: `_cellsOf(t)`), through the very call they are drawn by (`cellGeometry(cell, R)`). The gusts' frame and the air's storminess are of t too | 2 (`snap`): rain across a snapshot's time 0.05 mm/h in 0.2 s (it was 29); storm dark 0.001 (0.48); wind 0.04 m/s (9.4); the rain at 123 wet places is the drawn shaft's to 0.000 mm/h |
| 3 | 4.2 the storm's hold at any height | 9b98f38 | `storm.js` `cloudOverhead(alt, base, top)`; `weather.js` applies it to the storm, the overcast and the figure's fallback shade (Haven), and to Earth's overcast and storm for the picture | 3 (`height`): light 0.12 under the storm, 1.00 two km above its top and from orbit; no step climbing through; Earth the same |
| 4 | 4.3 Earth's strokes without a foot | 9b98f38 | `weather.js` `_footOf`: the direction of the place struck, the ground under the traveller, at least 200 m of channel (as the stroke before the ribbons was drawn); the light on the land flickers by the ribbon's own rule (`boltFlicker`); no strokes under `debug=noclouds` | 4 (`nofoot`): 13 strokes in a minute of a cloudburst, 0 vertices not a number (9 012 before) |
| 5 | 3.2 the atlas not tracing down | 9b98f38 | `skyGlsl.js` `skyShade`: the step along the Sun's ray is signed; `cloudShade.js`: the fog read where the ray crosses its top (one more read of map C a texel) | 5 (`uponly`): 175 places under a deck at 800 m, 0 wrong (68 before: the shadow lay from -7 600 to -3 400 m, due at -1 941) |
| 6 | 1.4 fast and backwards clocks, the jump | 977d3e9 | `skyField.js` `update(t, rate)`: the jump test against the rate before the frame; the step held until the rate changes by a third; the next snapshot asked ahead (`AHEAD_S`); four strips a frame from x30; `RATE_LEAD` 1.5; the fade's clock from the first blend after the jump. The sky system hands over the clock's rate | `sky-slots-test.mjs` (`slow`, `nojump`): with a worker of 0.5 s a snapshot the maps are of the clock's moment in 100 % of frames at x60, x600, x3600, x-600, x-3600 (before: 10 %, 0 %, 0 %); a 2 h jump fades in over 1.9 s and asks 2 snapshots |
| 7 | 1.5 cells popping by window | b4b717c | `cells.js` `candidates`: listed two reaches each way, so `blocked` is whole wherever `capped` reads it | 6 (`narrow`): 576 moments over four days, 0 differ from a day-wide window (84 before); 19 cells of the storm afternoon, none first seen grown, none gone early |
| 8 | 3.6, 5.3 nothing reset on a world switch | b4b717c | `CloudShade.setWorld()` from `SkySystem.setWorld`; the wet flag nought whenever no cloud casts | 7 (`switch`), on the real sky system |
| 8 | 3.4 `cloud-shade-rate` a texel aside | b4b717c | the saving halves the middle window's refresh for drift, and never holds it back after a lattice step | 8 (`ratehold`): 0 frames of 400 behind (200 before); still drawn half as often standing |
| 8 | 3.3 Earth's sky light forced to 1 | b4b717c | the probe's sky channel is taken only where the atlas has one (`_probeSky`: a live field) | 10 (`earthsky`): Earth 0.40 (the weather's), Haven the probe's |
| 9 | sky C's 519e906 | b4b717c | by hand: the probe is the sky system's part, drawn after the atlas, with the lander's place (`app.js`); `shadeStrength` (the field's own strength where there is one); `partOut` reaches the atlas | 9 (`noprobe`) |
| 10 | 3.5, 5.2 the `clouds` step | b4b717c | it leaves out the heaps' own shadows (and their noise in the atlas) and keeps the sheets', the storm towers' and the fog's: `skyShadeOf(p, toSun, heaps)`, `uShadeLayer.y`. `buys` 0.5, a guess until the phone's cost test reads it | 11 (`cloudsoff`); `sky-system-test` (the ladder), `npm run govsim` |
| 11 | 4.8 `bolt-glow` | b4b717c | in `SKY_SAVINGS`, on the ladder after `rain`, live while a stroke is drawn | 9 |
| 11 | 5.5 'all the clouds' leaving sky drawn | b4b717c | `partOut('clouds-all')` takes the shells, the fog, the lenses and the shade | 9 |
| 11 | 5.4 tests on stand-ins | b4b717c | checks 7 to 11 run on the game's own `SkySystem` built in Node (only the cloud shell stood in); `sky-system-test`'s two checks that asserted the stand-ins' state reworded | 9 |
| 11 | 4.5 thunder to the base | a4a6086 | `storm.js` `channelNearest`; `weather.js` `_nearOf` for the thunder, the land's light and the choice of a picture's stroke | 12 (`base`): 1.45 s for a stroke 500 m off (5.04 before, with a base 1 500 m up) |
| 11 | 4.6 strokes ending in the air | a4a6086 | `weather.js` `_groundOf`: the game's own height at the strike (the sky system hands `terrain.hs`), once a stroke | 12 (`landfoot`) |

| 11 | 1.7, 4.7, 5.7 the model's work a frame | 6c7da0d | `model.js`: the moment cache keeps what was used last; `strikes` takes its bases from the snapshot's moment; the partial snapshots' buffers used again; `fromMaps.js` `at()` reads its one snapshot | 13 (`moments`): 10 moments worked out in 600 frames of play (663 before) |
| 11 | 1.8 the sea fog's seam | 6c7da0d | `model.js` `fogTopAt`: the banks a pattern on the globe in the low wind's frame, the day's chance a smooth knot | 14 (`seafog`): across longitude 0 the fog's top steps as between any neighbours (4.6 against 3.5 bytes; 9.6 against 0.4 before) |
| 11 | 5.6 every blade and wave by the wind at the traveller | 6c7da0d | `skySystem.js` `weatherStep`: the wind handed to the shaders follows the traveller's over 4 s (at once in a picture). **In part**: it is still one wind for the whole view | 15 (`gust`): a front of 4 -> 17 m/s moves the shaders' wind 0.17 m/s a frame at most (13 before) |

### What a player sees differently (every behaviour change)

- **Haven, trees**: woods no longer go dark, all of them at once, when the traveller walks
  into a cloud's shadow; a tree in the same shadow as the traveller is as dark as the ground
  under it (it was 3.6 times darker).
- **Haven, storms**: the rain, the wind and the dark at the traveller follow the drawn storm
  smoothly (they stepped every two minutes) and the rain is where the drawn shaft is. *The
  lean and the drifting shaft that only `at()` had are gone* (the towers were always drawn
  upright): to lean the storms, give the cells a `tilt` and a `shaft` in `model.js` `cellsOf`;
  the drawing, the shade and `at()` then all take it.
- **Haven and Earth, above the weather**: no dark, grey, graded picture from above a storm or
  from orbit over one; flying up through a storm the picture clears through the cloud.
- **Earth**: strokes of lightning are drawn again; under overcast and storms the land's sky
  light is the weather's again (0.28 to 0.4, it had been 1).
- **Haven, cloud shadows**: the shadow of low cloud (bases under 2 500 m) and of fog lies
  under its cloud along the Sun's ray (it lay up to 3.9 km toward the Sun).
- **Clock run fast or backwards, bookmarks**: the cloud maps follow the clock at every rate
  (they froze at x600 and x3600); a jump of the clock fades the new sky in over two seconds.
  At x600 the maps are blended between snapshots 16 minutes apart, at x3600 an hour and a half.
- **Storm cells**: which cells exist is now the same from every window. *Some cells of the old
  game are gone and some new ones are there* (one window in eight differed); the storm of the
  storm bookmark is unchanged (`sky-model-test` passes, its scene days too).
- **World to world**: no wet patches of Haven on the Moon, no old cloud shadows on the next globe.
- **The governor**: with `clouds` taken (and at `debug=floor`) the land under a storm, a deck
  or fog stays in shade; only the fair-weather heaps' own shadows go. `cloud-shade-rate` no
  longer flicks far shadows sideways. The strokes have a step.
- **Sea fog**: its banks drift with the low wind and thicken and thin over a day; *which days
  have sea fog has changed* (the same share of days). No straight edge along longitude 0.
- **Wind**: the grass, the trees and the waves take a gust front over a few seconds, not in a frame.
- **Thunder**: a near stroke cracks at once (delay by the channel's distance), and strokes end
  on the ground that is drawn.

### Left for the owning session or another helper

- `haven_clouds_4096.jpg` is no longer needed for the shadows (the atlas's strength is the
  field's); whether the shell still needs it loaded is `clouds.js`, Part 2's file.
- The towers' shade in the atlas starts at the atlas's sphere (2 500 m): the slab of a tower
  between its base and 2 500 m is not counted for places on low ground (bases at the storm
  hour stand at 3 300 m, so nothing shows today).
- Not done: 3.7 (`cloud-shade-test` check 4 still compares the probe's JS with the read it is
  made of; what it was meant to guard is now checked on the real parts, checks 7 to 11 of
  `sky-review-test`). 1.4's last line: `at()` still blends snapshots `SNAP_STEP` apart while
  the GPU's maps use a wider step on a fast clock, so at x600 the rain at the traveller and the
  drawn field can differ by minutes of weather. 5.6 in full: a wind per place for the far sea
  and grass (the shaders take one uniform). The rainbow still asks `at()` at four places a
  frame while the Sun is low (cheap now: no moment is worked out for it).
- Lessons worth lifting into `CLAUDE.md` (the owning session's file to edit):
  - A threshold worked out from a number that already holds the thing it tests can never fire
    (the jump test took the rate with the jump in it): test against the value from before.
  - A rule that asks its neighbours needs THEIR neighbours whole: a list one reach wide judged
    its end members on half their evidence, and storm cells were there or not by the window.
  - The game's own sky system builds in Node with one part stood in (the cloud shell: its map
    is an image). Checks of wiring belong on it, not on a set of stand-ins.
  - `?t=` 8.25 at the storm bookmark: its hardest cell stands at lat -53.215, lon 26.712
    (base 3 411 m, top 10 314 m, ground 1 877 m): a view of the land under it is
    `lat=-50.465&lon=26.712&alt=3200&heading=180&pitch=-8&fov=60&t=8.25`.

## 3. Pictures and browser runs (from frozen builds of this branch, no `sky:` switch)

In `docs/shots/sky-fixes/` (880 x 412 at 1.25, the reference shape, unless said):

| Picture | View | What it shows |
|---|---|---|
| `haven_storm.png` | `?world=haven&shot=storm` | the afternoon's storm, tower and anvil, the heaps' shadows on the ranges |
| `haven_ledge_noon.png` | `?world=haven&shot=ledge&alt=2500&heading=200&pitch=2&fov=60&t=4` | noon, heaps over the ranges |
| `earth_ledge.png` | `?world=earth&shot=ledge` | Earth's opening view: the pine, the grass, the canyon under cloud shadows (the first try ran out of its 600 s while this machine fetched Earth's tiles for the first time; the second settled in 200 frames) |
| `under_storm_full.png`, `under_storm_floor.png` (528 x 247) | `lat=-50.465&lon=26.712&alt=3200&heading=180&pitch=-8&fov=60&t=8.25`, the second with `debug=floor` | the land under the storm's tower with everything on and with every saving of the governor taken: the tower's shadow lies on the snow in both (the `clouds` step thins, it does not take the shade away) |

- `npm run smoke -- --no-bench` (frozen build of b4b717c): passed, every shader within a
  phone's limits (16 textures), none failed to compile.
- Every picture above ran the shader checks of `scripts/lib/glLimits.mjs` too (the Haven ones
  compile the trees' new define, the atlas's writer and the thinned shade).
- `./scripts/all-node-checks.sh`: 40 of 40 at f71a623, and again on the final merged head (with the owning branch's f1adfe2 in).
- `npm run worlds -- --only earth,moon` (frozen build of 6c7da0d): **the Moon passes all four
  checks** (opens and settles in 518 s, ground drawn, no errors, 55 shaders within a phone's
  limits). **Earth passes three of four**: ground drawn (139 patches), no errors in the page,
  67 shaders within a phone's limits; its "opens and settles" check **failed at the script's
  fixed 900 s limit** (912 s). It is the limit, not a fault that was found: the same view from
  the same build settled in the picture run after 1 090 s (`earth_ledge.png`, frame 200,
  nothing waited for), which is this machine's pace for a wooded ground-level view. Not
  compared against a build without these mends (no baseline time was taken), so "no slower
  than before" is not shown; nothing of the mends runs on Earth every frame that did not
  before, bar the probe's one sky test.

## 4. What Earth and the airless worlds draw after the mends

- **Earth**: strokes of lightning drawn again (with a foot on the ground under the traveller);
  the sky's light under overcast and storms the weather's own again; no storm hold from above
  the cloud tops or from orbit; trees take the cloud's shade at their own place only. Its
  field is not on without `debug=sky:model`, so nothing of the model, the cells or the field's
  clock changes there. The governor's `clouds` step now keeps Earth's map shade and drops only
  the heaps' pattern in it.
- **Airless worlds**: nothing draws differently. After a switch from Haven they no longer
  read Haven's wet ground or its shade (they read none).
