# From above 3, part B: the land and the water from above — report

Branch `ccr-aa39490a-above-land` (from `ccr-aa39490a-qiw63x`, merged again at 931df60). Pictures
in `docs/shots/from-above-3-land/`: `*_before.png` (frozen build of b6dbc50), `*_after.png` (the
work before the merge), `*_a3.png` (the work on the merge with 931df60, haze and mist added),
`pair_*.jpg` (before over after). All 660 x 309 at a density of 1; views in the table at the end.

## What was wrong (the critic's five gaps, `from-above-3-land-critic.md`)

1. Mountains a camouflage blotch: the land's colour map, normalised to its mean, carries hue
   patches a few hundred metres wide (pink, salmon, mauve, yellow). From 1 to 3 km they were the
   whole picture of a massif; the two-tone cut from the air (`kc`) was the same multiplier over
   all of them, so lit and shaded faces had the same patches and no ridge read.
2. No snow line: the land's own snow was its colour map's paleness, cut at a level (`snowEdge`):
   white smears at no height, nothing on steep faces.
3. Specks and coins: the gold coins are the wood's glades (their ground is the grass's gold at
   0.85, `terrainMaterial` near the glade block), found by taking parts out one at a time;
   the pink dots and dark pepper are far-forest cards. Both are part A's (the trees), told to the
   main session; the far rocks seen from above were thinned here.
4. Flat water: the glitter path existed but no earlier view had the Sun mirrored on water; the
   wind patches were soft (a ramp 0.40 to 0.62) and ended 420 m down the wind; nothing showed a
   wave from height.
5. Distance not in steps: `hazeAloft` took the haze away from 4 degrees under the horizon on,
   so the plain stayed saturated to a sudden band.
   Mist: a plate with a hard edge (`FOG_LOOK.RAG` 0.55, `WISP` 16).

## What changed

- **Rock from the air** (`render/fromAir.js` `airRock`, in `terrainMaterial.js` as `kRock`): from
  the air (uAloft), beyond 300 to 900 m and on steep ground only (not the wood's canopy), the
  colour map's chroma is kept at 0.3 and its brightness pulled two thirds of the way to the mean,
  with a warm tint: one rock colour with a trace of the map's variety. (First at 0.3 and two
  thirds; the morning mountain came out a dull mauve-tan, so 0.4 and 0.6, warmer.)
- **Three tones** (`airTone`, 0.8 / 1.2 by the face's turn toward the Sun against the level
  ground's): on top of the light and shade cut, a face turned to the Sun is lighter than level
  ground and one turned away darker, so a ridge reads as two planes.
- **Snow by height from the air** (`airSnow`): beyond 700 to 2 200 m from the eye, from the air,
  the land's own snow lies above its line (the world's `uSnowLand`, by latitude), broken by the
  snow-edge noise (governor step `snow-edge` makes it plain) and by the side facing the Sun
  (higher there), shed by steep faces only past a slope of 1.1 to 1.7; and taken off by the
  season as the near snow is. The noise and the season are worked out once a pixel and shared
  with the season's block.
- **Water**: wind patches sharper (0.49 to 0.55) and drawn out to 700 m; painted wave crests at
  two lengths (20 and 55 m, long thin lines warped a little by a noise, each fading in where its
  length is 3.5 to 7 pixels), lit by the horizon's colour (inside the governor's `water` step:
  `uWaterQ`). The glitter path is unchanged; the lake view toward the Sun shows it. (The crests'
  first form, warped by 5 radians of noise, were C-shaped squiggles: now 2.5, and thinner.)
- **Far rocks from above** (`rocks/farRocks.js` `aboveReach`): looked down on, the rocks' reach
  is cut to 0.3 (was 0.45) and from a shallower angle (from 0.09, was 0.35): fewer specks.
- **Distance in steps** (`render/lightingGlsl.js` `hazeAloft`): the haze is taken away from the
  air only from 6 degrees under the horizon (was 2), fully at 33 degrees (was 30): the far plain
  keeps its layers of air.
- **Mist banks** (`sky/fogSheet.js`): RAG 0.75 (was 0.55), WISP 22 (was 16), the wisps gnawing
  only where a lump is thin, and the lumps from two readings of the noise at scales with no
  common period (one more texture read in the mist's pixel shader). At RAG 0.85 with one reading
  the bank was rows of holes to the horizon (`pair_mist_rows.jpg`): the noise's repeat.

## Pictures

Before over after, `docs/shots/from-above-3-land/`:

| pair | what it shows |
|---|---|
| `pair_mountain_3km_noon.jpg`, `pair_o3kNoonClear.jpg` | the massif from 3 km at noon: blotches to rock in facets, a snow cap by height |
| `pair_mtn2k.jpg` | from 2 km toward the mountains: rock, snow on the ridge, the plain fading bluer |
| `pair_o1k.jpg`, `pair_o1kSun.jpg`, `pair_o1kPhone.jpg` | the opening place from 1 km, away from and toward the Sun, and at the phone's lens |
| `pair_o3kClear.jpg` | 3 km, no cloud: the plain in layers of air, the sea lighter toward the shore |
| `pair_o3kFloor.jpg` | 3 km with every saving on (`debug=floor`): the phone's worst case gets the same rock |
| `pair_lakeSun.jpg` | a lake toward the Sun from 900 m: glitter path, wind patches, crests |
| `pair_mist.jpg` | the mist from above: banks with the water between (and `pair_mist_rows.jpg`, the step that failed) |

Suffixes: `_before` (b6dbc50), `_after` (a2: before the merge), `_a3` (on 931df60), `_a5`..`_a7`
(the later corrections: crests, warmer rock, mist). Views (all `world=haven&shot=ledge`, 660 x 309):
o1k `alt=2513&pitch=-20`; o1kSun `+heading=64`; o1kNoon `+t=4.1`; o1kNoonDown `pitch=-60&t=4.1&heading=250`;
o1kPhone `fov=21.4`; o300 `alt=1813&pitch=-20`; o3kClear `alt=4513&pitch=-20&debug=noclouds`;
o3kNoonClear `alt=4513&pitch=-25&t=4.1&debug=noclouds&heading=250`; o3kFloor the same with `debug=floor`
and clouds; mtn2k `alt=3500&heading=250&pitch=-6&t=4`; lakeSun `lat=-58.68&lon=26.99&alt=900&pitch=-22&t=4&heading=22&east=-1500`;
lake400 `shot=wood300`; mist `shot=mist`.

The second critic (pictures and the game's aim only), on the pairs: better at o1k, mtn2k,
o3kNoonClear, o3kFloor, lakeSun; a little better at o3kClear; mixed at o1kPhone (calmer, but the
slope one milky tone with no light and shade side); the mist better (no sheet) but still a
crackled pattern to its eye.

## Checks

- `npm run stability -- --dist --only haven_land_mtn,haven_land_lake,haven_mist_shore --stations 2`
  (two new moves in `scripts/stability.mjs`): the mountain from 2 km at noon 0.04 % changed,
  0.001-0.002 % flicker; the lake toward the Sun 0.75 / 1.03 % changed, 0.03 / 0.04 % flicker; the
  mist's shore 6.6 / 4.6 % changed, 0.65 / 0.53 % flicker, as before the change (6.7 / 3.2,
  0.64 / 0.31: the trees' outlines 90 m below, `sky-faults-report.md`).
- `./scripts/all-node-checks.sh`: failed none (with `from-air-test`, `season-test`, `sky-review-test`).
- `npm run smoke -- --no-bench`: every shader fits a phone's limits; the most textures in one is
  still 15 of 16 (the ground's); none failed to compile.

## Cost

Nothing new is read by the ground's pixels: airRock, airTone and airSnow are arithmetic; the snow
line's noise and season are now worked out once a pixel where the near snow had already done so
(they were twice). The crests are two value noises on water only, only where a crest is 3.5 px
or more, inside the governor's `water` step; the far rocks are fewer from above. The mist's pixel
shader reads one more texel of the cloud noise (it reads three now).

`scripts/ground-cost-run.sh --only air300,air3k,lake400,meadow1k --tiers --before` the shader of
931df60 (`docs/shots/from-above-3-land/ground-cost.txt`): the shading 154 ms over the four views,
162 before (software WebGL: a count of work, not a frame rate). Only lake400 measured ground the
tool could see (55 against 82 ms; reads a pixel 14.4); at the three views from the air the tool
saw "ground on 0 % of the picture" and no difference between the shaders, so their +20 % are its
noise, not the change. Nothing measured on the phone: the big benchmark's rows are as they were
(no new pass, no new texture, no new governor step needed).

## What is left (the second critic's five, ranked, against the new pictures)

1. Rock without clean planes at 1 km and in the phone's lens (o1kPhone: one milky tone, no light
   and shade side). The faces are cut by direction (airFace) with the Sun lifted to 35 degrees;
   in the morning toward the lit side most faces fall in the light. A face-size term, or the shade
   asked against the view's side as well as the Sun's, is the next thing to try.
2. Specks and coins on the ground at 300 m to 1 km (o1kNoonDown, o300): the wood's glades (gold),
   far-forest cards (pink, dark pepper). Part A's: told to the main session.
3. Distance in layers: better at 2 to 3 km (the plain fades bluer), still a band at the horizon to
   the critic's eye. The haze's own numbers by height (`uHaze`) are the place, not the land's.
4. The mist from above: banks now, not a sheet, but still a fine crackle to the critic; big lobes
   lit on the Sun's side would need the sheet to carry a shape of its own (a height), not only holes.
5. Water rows and a surf line from height, and snow with a blue-violet shade side: the crests show
   near (under 1 km); from 3 km the sea is still blotches. The snow is lit as the land, with the
   land's shade colour, which on white reads as grey-white more than blue.
