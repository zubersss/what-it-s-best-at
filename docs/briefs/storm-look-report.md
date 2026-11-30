# The storm's look: report (branch `ccr-aa39490a-sky-storm`)

For `docs/briefs/storm-look.md`. Newest note last. Pictures in `docs/shots/storm-look/`
(880x412 at 1.25; every pair is one page load with a switch thrown between its two pictures).

## First hand-back (2026-11-29): what the storm's picture is made of

Asked of the real game with `scripts/sky-probe.mjs`: the bookmark `shot=storm` with a part taken
out each time (`why_storm_now.jpg`, `why_storm_upper_out.jpg`, `why_storm_cells_out.jpg`), and
because the bookmark cannot show two of the five things, the same storm side on from 6 km up
and 20 km off (`lat=-49.25&lon=30.28&alt=6000&heading=208&pitch=-2&fov=50` on `shot=storm`:
`why_side_now.jpg`, `why_side_shade_out.jpg`, `why_side_rain_out.jpg`).

The cell by the model's own list at that hour (the weather's clock 1 905 300 s): 30 km from the
bookmark, radius 4.4 km, base 3 411 m, top 10 314 m, mature (stage 1.76, strength 1), 39.5 mm/h
in a core 2.6 km in radius. One anvil lies over it: 9.6 km in radius at 9 500 m, drawn out 10 km
to the north-east (I first wrote four: the other three of the list stand over other cells).

1. **The anvil's underside is drawn by the high shell (`upperClouds.js`), and it is pale
   because it is given a fifth of the Sun's direct light whatever stands over it.** With the
   upper shells out the whole disc is gone (and with it every "fair cloud" of that view: see 5).
   With the air out of it nothing changes (2 of 255); with the sky's light out of it as well it
   is still 114 / 115 / 128. So it is neither the air nor the sky: the underside's own tone was
   `HIGH_UNDER` 0.2 of the Sun (0.32 toward its rim) plus 0.22 to 0.5 of the sky, and in a
   picture exposed for sunlit land a fifth of white is a middle grey. Nothing in it asked how
   much cloud stands over the place: 2.4 km of anvil over the tower was lit as a thin veil.
2. **The stalk is the model's tower, whole, and the tower is not small: the anvils are big.**
   From the bookmark the tower is 13 degrees wide and stands 11 degrees over the eye's level;
   the picture has it so (170 of 1 100 pixels wide, its top where the numbers put it). Its base
   is 1.9 degrees UNDER the eye's level and behind the near ridge: only the base and what is
   under it are hidden. The disc is its anvil, 10 km in radius and drawn out 10 km toward the traveller, 37
   degrees wide and more: three times the tower, as the model says. What makes it a "stalk" is
   its form and tone, not its size: side on (`why_side_now.jpg`) it is one smooth egg with a
   soft straight turn from light to shade, no bulges in its outline, its lower third dissolved
   into the low air (20 km of it; the tower keeps the air whole within half the reach).
3. **The rain is there and cannot be seen, for two reasons.** From the bookmark the whole of it
   is behind the near ridge (the base is under the eye's level; `rain-shafts` out changes no
   pixel there). Side on, the strip of it that shows between the base and the nearer mountains
   is 161 / 155 / 154 where the land behind is 172 / 163 / 157 without it: lit as bright as
   what stands behind it. It is lit by 0.7 of the open sky's light, and it stands under 7 km of
   storm (CLAUDE.md: lit by something the scene is not; here it must be DARKER than the scene).
4. **The tower's shadow is in the shade atlas; the anvil's is not, anywhere.** `cloudShade.js`
   takes each tower's exact chord toward the Sun (in every window, the world's included), so
   there is a tower's shadow at any distance. The anvils reach the shade only as the field's
   high cover, which leaves 0.7 of the Sun at most (`HIGH_K` 0.35): a disc 40 km wide that is
   the darkest thing in the sky darkens the land under it by less than a third at its
   thickest, with no edge. From the bookmark the land under the storm is behind the ridge
   (what was measured there, "138 against 140", is the ridge 10 km in front of it). Side on,
   with the shade out, only the heaps' own shadows change.
5. **The "wallpaper" at the bookmark is not the heaps: it is the mid layer** (altocumulus, the
   upper shell's cloudlets). With `cloud-upper` out every fleck of that view is gone
   (`why_storm_upper_out.jpg`) and four heaps are left on the skyline. The heaps themselves at
   that hour: carved cloud over 11.5 % of the land in the 60 km round the bookmark
   (`sky-above.mjs --t 8.25`), cover over 0.1 on 44 % of it, full cover (1.0) in the cells'
   own neighbourhood. So "fewer, bigger, of varied size" is asked of the mid layer's rule
   (`UPPER_LOOK.MID_*`: cloudlets of one size cut by one threshold, patches by one coarser
   reading) and "none near the storm" of both layers (the model gives a mature cell full heap
   cover round it; the flecks stand in front of the tower and the anvil).

So the bookmark itself hides the rain and the land under the storm: for points 3 and 4 of the
brief it has to stand higher (the side-on view above shows both; I will propose a second
bookmark rather than move the first).

## The three things left over from the heaps

1. **The cloud within 900 m (the soft march): not quick.** It is a change to the march's steps
   in the two near slices (all the steps inside the cloud behind an entry found by halvings),
   with `air1k`, the flight into a heap and the views that must keep their look to take again:
   half a day. After the storm's tones, unless told otherwise.
2. **The spires: done, it was quick, and it was not the heaps' height.** Found in the sketch
   (`heap-sketch.mjs` from the picture's own place draws them in 2 s:
   `spires_sketch_before.jpg`). A sheet squashes the noise upright (`skyFormQ`), and it
   squashed the DISTANCE FROM THE WORLD'S MIDDLE, sixty periods of the noise: where the sheet's
   share of the layer changed by a hundredth from one place to the next the reading jumped
   four tenths of a period, so beside every deck the heaps were sheared into needles 60 m wide
   and a kilometre tall. The squash is of the height over the sea now (`skyFormQ(.., r0)`, the
   GLSL and its JS twin, all seven callers): `spires_sketch_after.jpg`. It changes nothing
   where there is no sheet (Earth: no field, share 0, the same to the bit); where there is
   one, the deck's lumps are read at another place of the same noise (the same kind of deck,
   other lumps). The picture in the real game is owed (with the storm's).
3. **The heaps from 3 km as flat cut-outs with a lilac patch: not quick** (it is the tone's
   rule on the surface: where the turn falls and how much of a heap is its underside from
   above). After the storm.

## The storm's own tones: the first pair (point 1 of the brief)

`SKY_UNIFORMS.uStormLook` (1 on; `?debug=stormold`, or `__app.sky.stormLook = false`, puts the
tones back as they were). The numbers are `CLOUD_LOOK.STORM_*` (`cloudLook.js`) and
`UPPER_LOOK.STORM_*` (`upperClouds.js`).

- **The anvil's underside** takes 0.03 of the Sun under its deep middle and 0.13 toward its
  thin rim (0.2 and 0.32 before), 0.07 and 0.32 of the sky's light (0.22 and 0.5), and is
  turned all the way to the storm's slate-indigo (`STORM_TINT`). How deep it is where the line
  of sight enters it decides between the two, as before: darkest round the tower.
- **The tower** asks how much of its own cloud stands straight over a place (`cellLight`
  toward the zenith, the same exact chord it asks toward the Sun): under 150 m to 2.2 km of it
  the sky's light goes to 0.07. Its base keeps 0.035 of the Sun (0.11), it is as dark as it
  gets from 1.8 km of chord toward the Sun (2.6), the ground's light under it is a quarter
  (a half), and the side the Sun strikes is 1.3 times a heap's white.
- Cost: one more chord (arithmetic, no read) at a step inside a cell. No new pass, target or
  texture.

Side on, of 255 (`tones_side_before.jpg`, `tones_side_after.jpg`):

| | before | after | the brief's mark |
|---|---|---|---|
| the anvil's underside, its middle | 140 / 130 / 133 | 82 / 90 / 119 | 55-75 / 60-80 / 95-115 |
| the anvil round the tower | 109 / 109 / 120 | 51 / 68 / 104 | darkest there |
| the tower's lit side | 180 / 166 / 156 | 198 / 181 / 164 | the brightest white (a heap from above in the same frame: 206 / 192 / 181) |
| the tower's shade side | 65 / 81 / 114 | 42 / 69 / 112 | deep slate |
| the sky behind | 43 / 77 / 122 | 51 / 86 / 132 | (the meter opens a little: the picture holds less light) |

What is not right in it yet, and is next: the tower's shade side is nearly the sky's own blue
(its outline is lost on that side: the slate wants less blue and a little more light); the
anvil's middle is a shade light; the tower's white is not yet over the heaps'; the tower is
still a smooth egg (point 2: the lumps); no rain, no shadow under the anvil (points 3 and 4).

From the bookmark (`tones_storm_before.jpg`, `tones_storm_after.jpg`): the anvil's underside
134 / 127 / 130 -> 82 / 93 / 118, the tower's lit side 179 / 168 / 160 -> 195 / 179 / 164, its
shade side 92 / 106 / 125 -> 79 / 98 / 118, the sky behind 41 / 74 / 117 -> 46 / 80 / 123. The
mid layer's cloudlets in front of the dark underside show as paler blotches on it now (they are
thinned there, not gone): for the next round with the anvil's tone.

## Second hand-back (2026-11-30): the tower's lumps, the anvil's shadow, the rain's tone

All behind the same switch (`uStormLook`; `?debug=stormold`). Three views of the same storm,
each pair one page load: the bookmark; **side on from the south-west**, 6 km up and 22 km off
(`lat=-56.79&lon=20.5&alt=6000&heading=45&pitch=-4&fov=55` on `shot=storm`: the Sun on the left,
the anvil drawn out behind the tower, its shadow to the right; this is the view I would make the
second bookmark, not the one of the first hand-back, which stood under the anvil's edge); and
**from 12 km over the far end of its shadow**, looking back at it
(`lat=-56.46&lon=32.36&alt=12000&heading=315&pitch=-35&fov=60`).

- **The tower is a mass with lumps** (point 2; `cloudCellDensity` in `cloudVolume.js`, numbers
  `CLOUD_LOOK.STORM_BULGE*`). Why it was an egg: the noise moved its hull in and out by some
  150 m on a radius of 4.4 km. A third, broader reading of the cell's own noise (bulges some
  three kilometres across, travelling and boiling with the cell as the other two do) now says
  how far in from the cell's hull the cloud begins, anywhere in its edge band: turrets out to
  the hull, bays up to a kilometre deep between them. **The cell's hull is as it was**
  (`cellShape.js` untouched: chords, shadow, rain, the model's own use; `sky-cell-test` holds):
  the cloud is never outside it, so a cell is the same cloud from every side and distance and
  keeps its life. Each bulge has its own lit side (less of the bulges' cloud 600 m toward the
  Sun than here is a face turned to it) and the turn between the two tones is cut narrow
  (`STORM_TURN` 0.2 where 0.5). It is still the march (not found as a surface): its edge is as
  soft as the far slices' small picture makes it. One more read of the noise at a step inside
  a cell, and one more for the bulge's side.
- **A new tool: `node scripts/tower-sketch.mjs`** draws a tower alone with these bulges in
  under a second from any side (`--set STORM_BULGE=0.8,..` tries numbers without editing): the
  bulges were chosen on it (four settings on a sheet) before any picture of the game. Its first
  form in the game, tuned blind, was a ragged stalk with holes (`lumps_v1_ragged.jpg`).
- **The tower's shade side is slate with an outline.** Shut out of the sky's light by the cloud
  over it, the side turned from the Sun was black, and through 20 km of air black is the sky's
  own blue: no outline. A place in the tower's outer skin clear of its base has the open sky
  beside it whatever stands over it (`STORM_SIDE_IN`), and keeps 0.17 of the Sun that comes
  round (`STORM_SIDE_LIT`); the base keeps 0.035 and the sky's 0.07. The tower's slate and the
  anvil's are two numbers now (`CLOUD_LOOK.STORM_TINT`, `UPPER_LOOK.STORM_TINT`).
- **The anvil casts its shadow** (point 4; `cloudShade.js` `shadeAnvils`: a reject by the
  anvil's ball, then 4 looks through its slab along the Sun's ray, 2 under the governor's
  `clouds`; 420 m of anvil takes nearly all the Sun). In every window of the atlas, the world's
  included, so at any distance. Replayed in Node at the storm's hour: the Sun is 24 degrees up
  in the north-west, and the anvil's shadow lies 5 to 25 km east and south-east of the cell,
  beside the tower's own (which was there before).
- **The low cloud stands in the storm's shadow** (`stormSunLeft` in `cloudVolume.js`: every
  tower's chord toward the Sun and three looks through every anvil; for a heap of the surface
  at its own place, for the march once a ray; nothing where there is no storm). Seen from
  above, white heaps stood all over the storm's shadow on the land. **Not yet pictured** (built
  after this round's pictures were started; `smoke` compiles it).
- **A storm cell's rain is slate** (point 3, its tone only: `STORM_RAIN` 0.22 of the sky's light
  where 0.7, turned to the tower's slate): from the south-west the strip of it over the
  mountains is 0.81 of the land without it, where it was the land's own tone. This cell stands
  over ground 2.3 km high with its base at 3.4: there is one kilometre of rain under it and
  most of that is behind mountains from every side. The veil's own picture (from the ground at
  its edge, and from the air under a cell over low ground) is next.

Pictures: `lumps_sw_before.jpg` / `lumps_sw_after.jpg`, `lumps_storm_before.jpg` /
`lumps_storm_after.jpg`, `lumps_above_before.jpg` / `lumps_above_after.jpg`.

**For the owner's files** (not mine to change):
- `src/perf/benchmark.js`, a row beside `heaps-march`:
  `{ id: 'storm-old', label: "a storm's tower, anvil and shadow as before the storm's look (what the look costs)", has: (app) => !!app.sky?.hasPart('clouds-all'), set: (app, out) => { if (app.sky) app.sky.stormLook = !out; } },`
- The governor: nothing new to register. The tower's extra reads ride on `cloud-steps` (fewer
  steps), the anvil's looks in the shade on `clouds` (2 for 4), and at the floor the storm keeps
  its tones (they are numbers, not passes).
- `src/worlds/haven.js`: a second bookmark, e.g.
  `stormSide: { label: 'The storm, side on', lat: -56.79, lon: 20.5, alt: 6000, heading: 45, pitch: -4, fov: 55, timeOffsetHours: 8.25 },`

### PAUSED (2026-11-30, about 01:20 UTC, the owner's pause): where this stopped

Work in progress, committed as it stood. **Pictured** (builds that held it): the tones, the
tower's lumps, the anvil's shadow on the land, the rain's tone (`lumps_sw_*`, `lumps_storm_*`,
`lumps_above_after.jpg`; the "before" of the view from above was being taken when the run was
stopped: `shadow_above_v1.jpg` is the same view one build earlier). **Built but not pictured and
NOT smoke-tested** (the shaders have not been compiled by a browser): the low cloud in the
storm's shadow (`stormSunLeft`), and the mid cloudlets hidden wherever an anvil is behind them
(the pale blotches on the underside in `lumps_storm_after.jpg`). The Node checks I ran on them
pass (`cloud-volume-test`, `heap-hull-test`, `sky-system-test`, `sky-review-test`);
`all-node-checks.sh` and `npm run smoke -- --no-bench` were NOT run on this head, and the
owning branch was not merged in again. First things when the pause ends: build, smoke, the
three pairs again on that build, then the rain veil's own views, the fair clouds round a
storm (the mid layer), `debug=flash` and `debug=floor` at the storm, the four views that keep
their look.

### From the owning session (2026-11-30, 09:30 UTC): what the join showed, and one part switched off

Your 895201d is merged into the owning branch (with the first sky helper's cb00cd8: its two
conflicts in `cloudVolume.js` were one line each, both changes kept) and went to the owner's
link at the owner's word, the pause still on. On the joined build:

- `shot=storm` and `shot=stormSide`: the lumps, the slate anvil, the cloudlets hidden in front
  of the anvil all work (`docs/shots/join-2026-11-30/storm_914c31d.png`, `storm_side_914c31d.png`).
- **`shot=front` broke** (`front_fault_914c31d.png`, and the probe's sheet beside it): the whole
  overcast dark slate with a bright hard-edged block in it. One page load with switches: with
  `stormLook` off the warm overcast is back; nothing else changes it. It is `stormSunLeft`: at
  the front's hour two anvils stand far off toward a low Sun, the chord through each is tens of
  kilometres and is looked at three times, and the march asks once a ray at its middle.
  **I switched it off**: `CLOUD_LOOK.STORM_CAST` 0 (both uses in `cloudVolume.js` are emitted
  only when it is 1). Yours to finish when the pause ends: a reach by distance (a storm 60 km
  off does not shade this sky), looks by the chord's length, asked along the ray and not once;
  picture it at `shot=front` (the view that must keep its look) and from above before it goes
  on again.
- The benchmark has your row (`storm-old`). The bookmark `stormSide` stays where it was (the
  dark anvil over the whole tower reads as a storm; from the south-west it is a small hat).
