# Report: the wood from above, third round (part A of `from-above-3.md`)

Written as the work goes, by the session on `ccr-aa39490a-above-wood`. Pictures in
`docs/shots/from-above/` (`*_w0`: build b6dbc50 as it was; `_a1`, `_a2`, `_a3`: after each step).
Nothing here is a frame rate.

## What was wrong (the critic, `from-above-3-wood-critic.md`, and the numbers)

Twelve views of the north wood (100 m to 3 km, toward the Sun and away, a low Sun, the phone's
density, the floor) and the south wood at dawn. The critic's five gaps, worst first: (1) from
1 km up a green felt with yellow coins; (2) firs as radial streaks and a bristle-brush of spikes;
(3) no dark between crowns, no shadows; (4) one flat tone a kind; (5) no stands or groves, blossom
a pepper of dots.

Found behind them:

- **The glades were the peaks of eight plane waves cut at one level**: every glade an ellipse of
  one size, a wave's length from the next. Their colour was the grass's own (161 / 161 / 49 in
  the 1 km phone picture) beside an open meadow of 207 / 179 / 125.
- **The canopy beyond the drawn trees knew nothing of the stands.** The trees stand in stands
  (a sketch from above, `wood-sketch.mjs`, shows fir stands, aspen stands and cherry groves), but
  from 1 km up only (450 / d)^2 of them are drawn and the rest is the ground's raised canopy,
  whose broadleaf patches came from the 64 m detail tile: a fine even grain, the felt. The stands'
  noise was Perlin's with a permutation table, which no shader could ask.
- **The far olive made firs and aspens one colour.** `farGreen` moves every leaf 70 % of the way
  to one olive of its brightness from 300 m out: a fir's painted teal and an aspen's lime came out
  the same from 1 km. And the canopy's evergreen was the generic pine leaf (0.045, 0.085, 0.03),
  lighter and warmer than the firs and spruces that lead its stands (0.03, 0.06 to 0.065, 0.03 to 0.04).
- **Firs kept their upright pictures until 38 degrees** (`SOLID0`): from 300 m looking 30 degrees
  down every fir in the picture was a finely cut spire on edge, the bristle-brush.
- **Near the eye from the air the floor between the crowns was lit**: the dark between crowns
  (`farGapShade`) began at 120 to 150 m, where the near shadow map ends; inside, only the map's
  own tree shadows darkened it, and from 100 m up with the Sun 59 degrees high it had few.
- **Blossom**: the trees in flower stand in groves, but beyond 450 m a thinning share is drawn and
  the canopy under them had no flowers: pink dots.

## What changed

- `life/stand.js` (new): the stands' noise as gradient noise with Perlin's gradients and fade,
  its lattice hashed by `(34 x + 1) x mod 289` (whole numbers under 2^24: exact in a shader's
  floats as in JavaScript), the same spread as before (sd 0.285 against 0.287); the groves'
  and drifts' noises by it; the GLSL text of all of it. `life/treeBlock.js` asks it **in forest
  proper only** for the stands and groves: which kind leads where inside a closed wood, and where
  its groves of blossom are, have moved; open country (and so the opening place, parkland) is as
  it was to the last tree (`wood-stands-test`: "open country as it was: 0 changed, 0 gone").
- The ground's canopy (`terrain/terrainMaterial.js`): at the vertices, the share of the wood's
  trees that drop their leaves by its stand, and the share in flower by its groves (the fourth
  slot of `vFlowerFields`: a vec4 where a vec3 already took a whole row, so no new varying row);
  the kinds by height (`uStandKinds`), the flowering kinds' weight (`uStandBlossom`), the evergreen
  leaf by height and the petals of the day (`uStandLook`, below), from `life/cover.js`
  `standKindsYear`. The canopy's patches are then the trees' own kinds by the trees' own stands,
  its evergreen the wood's firs and spruces, its groves pink in flower.
- `life/glade.js`: the place warped by three waves some 500 m long (110 m), the level moved by two
  waves some 1 km long (some stretches several large glades, some none), the rim broken by three
  waves 44 to 71 m long. 5.3 in a hundred of a forest's trees stand back (was 3.6; the test's range
  2 to 9). The glade's colour paler and warmer (the meadow's), its rim away from the Sun in the
  crowns' shadow (the rule asked again a shadow's length toward the Sun; glade pixels only).
- `life/farTreeForm.js`: `farGreen` keeps each leaf's hue against the standard leaf's (`FAR_OWN`):
  the standard green goes to the olive exactly as before, a fir's teal stays cooler, an aspen's
  lime warmer. Shared by the far forest and the canopy. Firs and palms become their solid make
  from 24 to 41 degrees (`SOLID0`, `SOLID1`; were 38 and 59).
- The dark between crowns reaches the floor near the eye too, from the air only (`uAloft`; on foot
  nothing changes): the darker of it and the near shadow map, never both.
- The phone's limit on a fragment shader's uniforms (224 vectors, the ground keeping 8 spare): the
  evergreen leaf by height and the petals of the day are packed into one vec4 (`uStandLook`: each
  channel the leaf at the wood's foot and at its line in thousandths, and the petal in the fraction;
  `life/cover.js` `standLook`). The ground stands at 216 as before this work (damage-map-test 9).
- After the second critic (`_a4`, `_a5`): a glade's rim deepens its colour some 15 to 25 m inside it
  all round (`gladeBoth`: the same sum of waves read at a second, wider level; no extra work but a
  smoothstep). It hardly shows in the pictures: see "What is left".

## Pictures and numbers

Light against dark (the lightest fifth of the picture's green over the darkest), and the dark
fifth's blue over its green (the shade's colour: cooler is higher), `scripts/wood-fifths.mjs`:

| view | before `_w0` | after `_a3` |
|---|---|---|
| 300 m, 30 degrees down, phone | 1.84; 0.73 | 1.97; 0.88 |
| 300 m, 30 degrees down | 1.74; 0.71 | 2.02; 1.01 |
| 300 m, low Sun (21 degrees) | 2.05; 0.90 | 2.19; 1.03 |
| 1 km, 40 degrees down | 1.40; 0.56 | 1.49; 0.74 |
| 1 km, 40 degrees down, phone | 1.33; 0.61 | 1.40; 0.76 |
| 3 km, 60 degrees down | 1.60; 0.57 | 1.66; 0.65 |
| 100 m, 60 degrees down | 1.76; 0.87 | 1.56; 0.87 |

What the pictures show: from 300 m the firs are cones with a lit and a shaded side (were upright
cut-outs on edge, the bristle-brush), a dark fir core and lighter broadleaf stands; from 1 km the
coins are irregular clearings of several sizes, aspen stands lighter and warmer patches, the fir
stands cooler; the south wood at dawn has its blossom in groves along the shore (was the same
pepper of dots); the floor picture is close to the full one. 100 m is the one view worse by the
number: the stands have moved (the broadleaf stand that stood under the eye is elsewhere, the
place is now firs and their floor), not a loss of contrast by the light.

## Checks

- `wood-stands-test` (all pass; each new check fails under its `--break`): the glades as the
  shader's own text (now run by `glslRun`, the warp line being past the old hand translation)
  against the trees' rule; the stands as the shader works them out against the JS (largest
  difference 0.0002); the canopy's leaf-dropping share against the trees' own in 60 m squares
  (off by 0.024 on average; `--break canopy` 0.156); the groves (7.2 in a hundred of the trees
  flower where the canopy calls a grove, 0.14 where it calls none; `--break groves` 1.6 against 1.0).
- `tree-solid-test`, `trees-motion-test`, `far-tree-form-test`, `season-test`, `from-air-test`,
  `far-ground-test`, `far-trees-test`, `grass-place-test`, `roof-test`: pass.
- `npm run smoke -- --no-bench`: passes (every shader within a phone's limits; the ground 15 of 16
  textures as before).

## Cost

Counted, never timed (`scripts/gl-count.mjs` at the `wood300` stop, the south wood from 400 m, a
frame at rest; build b6dbc50 against this branch, which also holds the main session's merged work,
the character's mesh among it):

| at rest | before | after |
|---|---|---|
| draw calls | 103 | 110 |
| triangles | 1.25 M | 1.30 M (the character 119 k to 153 k, not this work) |
| near trees | 2.6 k, 51.1 k triangles | 2.5 k, 59.8 k triangles |
| far trees | 13.6 k, 136.8 k triangles | 13.3 k, 133.6 k triangles |
| shadow map draw calls | 13.2 | 16.5 (the trees' 10.5 to 13.5) |
| uploads at rest, inside a pass | 7 KB, 1 KB | 7 KB, 1 KB |

What this work adds: some 9 k triangles and three shadow draw calls a frame from the near trees'
solid makes taken from 24 degrees down (firs and palms; they replace cut-out cards, whose layered
pixels cost more than the solid's opaque ones); in the ground's vertex shader the stands' noise
(two gradient noises, two more for the groves where a kind flowers, only on raised-canopy vertices
under 19 km); in its fragment shader a few lines of arithmetic (the canopy's level by the stand's
share, the far olive by kind, the glade's rim), no texture read added (15 of 16 as before), no new
varying row, the uniforms at 216 as before; no buffer written during the frame. Nothing here is a
new kind of cost: the solids belong to the trees' governor steps; the glade's rim and colour and the
dark between crowns stand under `uCrownTones`, which the cost test's `crown-tones-off` row already
switches (what it adds is measured there on the phone); the stands' noise is vertex work on the
canopy's vertices alone. No new governor step and no new cost-test row; the next big benchmark's
`crown-tones-off` row is the place to read whether the wood from the air costs more.

## Motion

`node scripts/stability.mjs --dist --only haven_wood_160` (the south wood from 190 m, three settled
frames a camera step apart at three stations), this branch against build b6dbc50 on the same machine:
flicker 0.52 / 1.18 / 1.98 % against 0.56 / 1.24 / 1.92 %, largest change 149 / 129 / 121 against
145 / 128 / 124. The same; what changes between the frames is the trees' parallax, no pop.

## What is left (the second critic's gaps, worst first)

1. **The glades' rim.** The fringe was added (in the sky's light first, then in the colour) and the
   1 km phone picture hardly changed (`_a3`, `_a4`, `_a5`: the clearings still flat tan shapes,
   a few of odd outline). Before a third try, find which branch draws those clearings from 1 km:
   a `sky-probe` with the glade branch painted a flat colour. If it is not the `glade` branch
   (it needs `open` and lies beyond 250 to 500 m), the fringe is in the wrong place. The odd
   outlines (points, "birds") are the warp of 110 m on waves some 150 to 320 m long: a smaller
   warp, or a warp of the level only, would round them.
2. **The hour does not show in the wood**: at a low Sun and at dawn the same cool green as at noon,
   no warm tops, no long shadows. A question for the look's light pair, not the wood's alone.
3. **The crowns do not clump**: an even grain of trees of one size inside a stand. That is where
   the trees stand (`life/treeBlock.js`), inside forest proper only, as the stands now are.
4. **Groves from 1 km** are flat yellow-olive patches; blossom shows as groves only at the south
   wood.
5. Few layers of air; from 3 km the clearings are a rash of small brown specks (a size floor on
   the glades for far ground, or fading them out by distance, would do).

Also: from 100 m the firs are radial streaks (tall spires seen at a wide lens are that), and the
floor between them at a high Sun is ochre where the dark between crowns leaves light.

ABOVE-DONE wood

