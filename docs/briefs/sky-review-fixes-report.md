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

## 2. The mends

(none yet; in the brief's order)
