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

(filled in below)

## Cost

(filled in below)

## What is left

(filled in below)
