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
in a core 2.6 km in radius. Four anvils of 9.4 to 10 km radius at 9 500 m lie over it.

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
   under it are hidden. The disc is four anvils of 10 km radius spread toward the traveller, 37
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
