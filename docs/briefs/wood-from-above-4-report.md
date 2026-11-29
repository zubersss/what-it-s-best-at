# Report: the wood from above, taken further (beside `wood-from-above-4.md`, points 2 to 5)

Written as the work goes, by the session on `ccr-aa39490a-wood-roof`. Pictures in
`docs/shots/wood-roof/`. Nothing here is a frame rate.

## State: second hand-back (2026-11-29, night). The cause is found and cured; points 3 to 5 open.

**"Far crowns small and apart" was not the thinning and not the trees: the far trees were
buried.** Beyond the near trees (240 m) the ground is raised to 0.72 of the trees' height as
the wood's canopy, and the far forest's trees stand on the real ground under it: from above a
20 m spire was its last 5 m, a point a metre wide on a sheet, and a tree shorter than its
neighbours was not there at all. (`farForest.js` said so itself: "the canopy hides the lower
part of a far tree for nothing".) Seen in a probe at the phone's density
(`wood300_zoom_buried_trees_solids_over_pictures.png`: `fov=21&pitch=-52`, some 35 tips in a
patch where the wood has a hundred trees).

**The cure** (`terrainMaterial.js`, the vertex shader's raised canopy, "THE CANOPY STANDS ASIDE
FOR THE TREES THAT ARE DRAWN"): looked down on (the sine of the angle from 0.15 to 0.45, the
angles the far crowns' two tones come in by; from the ground nothing changes), the canopy is
raised only by the share of far trees NOT drawn at that distance: on the ground where the far
forest stands whole (to 450 m), at 0.32 of the trees' height at 600 m, at its old height where
trees are few. Its weight as canopy in the shading sinks with it, so under whole trees the
ground is the wood's floor as it is under the near trees: one answer. What is left of the
canopy carries the roof's crowns (below). No cost: arithmetic at the vertices.

| `shot=wood300`, one page load | lightest fifth | darkest fifth | ratio in green | red / green | blue / green |
|---|---|---|---|---|---|
| as before (`uRoof.w = 0`, `?debug=roofoff`) | 116 / 159 / 103 | 59 / 115 / 82 | 1.38 | 0.73 against 0.51 | 0.65 against 0.72 |
| the canopy sunk under the drawn trees, the roof on what is left | 120 / 160 / 105 | 54 / 95 / 84 | **1.68** | 0.75 against 0.57 | 0.65 against 0.88 |

`wood300_sunk_on.png`, `wood300_sunk_off.png`, and the foreground three times enlarged,
`wood300_sunk_crop_on_over_off.png` (new on top): a wood of whole spires and cones standing
close, their shadows on the floor, against tips on a sheet. The dark fifth is now cooler as
well as darker (the shadows and the spruces' shade sides). 2 to 1 is not reached: point 4.

**Seen and not cured yet**: the floor between the trees is an olive brown, lighter and warmer
than the trees' shade (it wants to be dark and cool: point 4); from 600 m to 1 km the canopy
is partly raised and the kept trees partly buried again (by design: the roof stands for the
others there; whether flat patterned crowns among standing ones hold at the phone's density is
to be looked at with `--dsf 2.2`); behaviour in motion not yet looked at (the canopy's height
now changes with the angle it is looked down at, blended over 9 to 27 degrees).

## Third hand-back (2026-11-30, early): bare stands, glades, the floor

On top of the sunk canopy (pictures `*_3_on.png` against `*_3_off.png`, each pair one page
load; "off" is `uRoof.w = 0`, which puts back the old canopy and the floor's old tone, not the
twigs or the glade's colour):

- **A bare far tree's twigs are in the Sun** (`farForest.js`): wood looked down on was darkened
  as "a trunk under its own crown" (0.08 of the Sun), and a bare tree has no crown: a bare
  stand beyond the near trees was black-violet specks beside the same trees pale inside the
  line. Now the same pale lace either side (`wood160_3_on.png`: no line in the aspens).
- **A glade is the meadow's colour** (block 1): `farGrassColour`'s base without the land's
  colour map, which under a wood is the wood's green (the lime patches). Its rim as the
  crowns' shadow on the near side: NOT done.
- **The floor in the trees' shade is dark and cool** (block 1): the under-storey's tone
  (x 0.55 / 0.74 / 0.72) where the dark between crowns lies and no canopy is raised.

| view | | lightest fifth | darkest fifth | ratio in green |
|---|---|---|---|---|
| `wood300` | before | 122 / 159 / 104 | 58 / 116 / 80 | 1.38 |
| `wood300` | now | 132 / 160 / 111 | 51 / 97 / 76 | 1.66 |
| 160 m over the wood (box 0.05,0.1,0.55,0.6) | before | 116 / 161 / 122 | 58 / 116 / 78 | 1.40 |
| 160 m over the wood | now | 126 / 161 / 127 | 52 / 97 / 76 | 1.67 |

The lightest fifth in `wood300` is now partly the bare aspens' pale lace (warm, a little
pink): it reads close to the cherries' blossom from 500 m. The twig's colour is the near
trees' (`twigC`); if it is too pink far off, it is too pink near by.

**What flattens the two tones (point 4), as far as found**: the lightest fifth has stood at
159 to 161 in green through every change: the lit crowns are where they were. The dark fifth
went from 115 to 97 and stops there: what is left in it is the spruces' shade sides and the
floor in the sky's light, and the sky's light on a leaf lifted by `farGreen` (x 1.9 from the
air at 500 m, on shade as on light: the last helper's answer 3, still true) cannot go under
about 95. To reach 2 to 1 (80 against 160) the lift must come off what the Sun does not
light. Not done: it is in `FAR_GREEN_GLSL`, which the near trees and the canopy share.

**Open, most visible first**: beyond 1 km the trees stand apart on a pale sheet and the roof's
crowns are faint there (`wood300_3_zoom_fov21_pitch30.png`, top left: the dark between crowns
and the roof both fade by the angle from 27 degrees down to 7); the roof's flat crowns
between 600 m and 1 km not judged at the phone's density; no motion strip (case
`haven_wood_160` is in `scripts/stability.mjs`, not run); `ledge` not pictured; points 3
(grain by the leading kind) and 5 (the 240 m line) not begun, though with whole trees either
side of the line the 160 m picture shows no line in the firs; no counts.

The first hand-back's text follows as it was written; its "why it shows so little" is
superseded by the above (its cause 1 was this).

## (first hand-back) NOT done: the first roof hardly shows.

Said plainly: a first version of the roof is in and works by its rule, and **in `shot=wood300`
it changes next to nothing** (the fifths' number 1.38 without it, 1.39 with it). The probe that
was to show the old "bubble wrap" showed something more useful: why. Both below.

## What made the ground's own crowns "bubble wrap" within 3 km

From the code (`terrainMaterial.js`, `crowns()` and `farCrownShade`) and one probe
(`wood300_probe_old_crowns.png`: the old single crowns put back, `?debug=roofbubble`):

1. **Shaded by radius, not by the Sun, and in the colour.** `farCrownShade` is 0.4 at a dome's
   rim and 1.18 in its middle whatever the Sun does: every dome a pale dot in a dark ring, the
   same on all of them. Its tilt toward the Sun was a third of that.
2. **No dome touches another.** One dome a cell, radius 0.3 to 0.66 of a cell, drawn to its own
   rim only: discs with dark ground all round each one. Two thirds of the ground under a dome,
   a third dark, evenly.
3. **A lattice.** One crown a cell of a square 8 m lattice, bent by one long wave.
4. **Flat.** Seen at 25 to 35 degrees a painted dome is a flat oval among trees that stand up.

In the probe picture they are dark ovals packed over the whole near wood. (Honestly: as a
*closed* roof that picture is nearer to a wood than the dark sheet is; what is wrong with it is
1 and 4.)

## The roof's design (as built, first version)

`life/farTreeForm.js`, `ROOF_GLSL` (the shader's text, which Node runs too); used by
`terrainMaterial.js` block 1, inside "THE GROUND UNDER A WOOD, LOOKED DOWN ON".

- **Where**: on the raised canopy, with the weight the dark between crowns already has (how
  steeply it is looked down on, 150 m to 2 to 3.5 km, not in a glade by `gladeAt`).
- **Which crowns**: a pattern at the trees' spacing (9 cells to the 64 m detail tile: sites
  7.1 m apart), a crown a cell, each with a rank of its own; a crown is there when the share
  of far trees NOT drawn at that distance (`1 - (450/d)^2`, with the governor's share: the far
  forest hands its three numbers to the ground each frame, `uRoof`) is over its rank, and
  grows in as that share rises. Nothing where every tree is drawn; four in five by 1 km.
- **Against 2 and 3 above**: radius 0.42 to 0.8 of a cell (most small, a few large), the
  higher of two crowns wins where they meet, so there are cracks between crowns and open
  ground only where a crown is missing (87 % of the ground under a crown when all are there;
  a tenth of the crowns under 3.2 m across as seen, a tenth over 8.7 m); the lattice pushed
  about by the detail tile's 13 m blobs, which the canopy has read already.
- **Against 1**: lit by the drawn crowns' own rule, in the Sun's light, not in the colour:
  `crownSide` on a dome's normal (a light side and a shade side by the Sun) times
  `crownNeighbour` (the Sun reaches down a crown as far as its neighbour lets it). A place
  toward the Sun keeps all of it, a place turned away 0.01.
- **Where a crown is under a pixel** the roof is its own mean (measured: `roofSunMean`,
  `roofCover`; `scripts/roof-test.mjs` holds the shader's two formulas to the pattern).
- **Cost**: no texture read, no new layer, no draw. A pixel of canopy looked down on beyond
  450 m: a 2 x 2 search (12 sines, 4 smoothsteps) and the light of one crown. NOT yet counted
  with `ground-cost --tiers`. `?debug=roofoff` and the cost test's row `roof-off`.

Sketch of it alone, from straight above, in seconds: `node scripts/roof-sketch.mjs`
(`roof_alone_from_above.png`: columns 44, 80 and 100 in a hundred trees not drawn, rows the Sun
12, 40 and 70 degrees up). Check: `node scripts/roof-test.mjs` (six promises; `--break
lattice|side|mean` each fail), in `all-node-checks.sh`.

## The first pair, and why it shows so little

One page load, three pictures (`scripts/sky-probe.mjs`, 880x412 at 1.25, the switch flipped):
`wood300_roof1_on.png`, `wood300_roof1_off.png`, and the wood enlarged three times,
`wood300_roof1_crop_on_over_off.png` (with the roof on top).

| picture | lightest fifth | darkest fifth | ratio in green |
|---|---|---|---|
| roof off | 116 / 159 / 103 | 59 / 115 / 82 | 1.38 |
| roof on | 117 / 159 / 103 | 58 / 114 / 82 | 1.39 |
| old crowns put back (probe) | 118 / 160 / 104 | 47 / 97 / 76 | 1.64 |

(`node scripts/wood-fifths.mjs file.png`: a box of the picture that is all wood, its left
third from 0.35 of the height down; the same box gives 1.38 for the last helper's picture,
which it reported as 1.40.)

One pixel in ten of the wood changes. Three causes, each seen in the enlarged picture or
measured by rows of the pair:

1. **The wood in front is not thinned at all, and is still apart.** The picture's lower third
   is 440 to 600 m off: every tree there, or more than half, is drawn. They cover perhaps a
   fifth of the ground: single cones 15 to 30 m apart on the dark sheet (and thin pale-blue
   things between them, which I take for the bare aspens of the opening spring: to be checked
   with `wood-sketch.mjs`). So "small and apart" is **not** the thinning there, and a roof
   weighted by the share of trees not drawn has nothing to add where the picture is worst.
2. **Where trees are thinned, a painted crown is under a pixel at this picture's size.** At
   1 km a 7 m crown looked down on at 24 degrees is 3.5 pixels wide and 1.4 high; the pattern
   fades to its mean from some 700 m at 880x412 (at a phone's density, three times that far).
3. **Beyond 1 km the dark between crowns is itself gone** (its weight by the angle), and the
   roof rides on that weight: there the canopy is the old lit sheet.

And what does show is poor: flat lit ovals among cones that stand up (cause 4 of the bubble
wrap, uncured). With the Sun behind the eye (it stands 28 degrees up in the north-north-east
at this view's hour, not 40) a patterned crown shows only its lit side.

## What follows from it (the plan from here)

- The roof must stand for **every crown not drawn, whatever the reason**: the thinning, and
  the sites the far forest never fills in a wood the land's cover calls closed. To do: ask
  (`wood-sketch.mjs`, `find-tree.mjs`, the far forest's own density `dens`) what stands in the
  picture's foreground and what the cover map says of it, then weight the roof by the cover
  the canopy claims less the cover the drawn trees give, not by distance alone. Where the
  stand is bare aspen (point 3), the roof there is bare too: pale, not leaf green.
- **Standing up**: a crown painted on a level sheet cannot; what can be done without a new
  layer is to shade the pattern as seen at a slant (the near side of each crown hiding the
  crack behind it: the crack drawn on the far side only, by the view's direction along the
  ground), and to let the far forest's drawn crowns carry the height.
- Pairs at the phone's density (`--dsf 2.2` and more) beside the reference size, since the
  roof is a thing of a few pixels.
- Then the brief's order: stands (3), two tones 2 to 1 (4), the 240 m line (5), the counts.

## Outside the files named in the brief (a line or two each)

`uRoof` in the ground's uniform list and its two `debug=` switches in `app.js`; the row
`roof-off` in `perf/benchmark.js`; `roof-test` in `scripts/all-node-checks.sh`. New scripts:
`roof-sketch.mjs`, `roof-test.mjs`, `wood-fifths.mjs`.

## Not done at this hand-back

- The three pictures are of the build before the last two small edits (a patterned crown's
  sides made steeper, so that its far side is in the shade; the mean measured again). The
  build check and `all-node-checks.sh` pass on the pushed head; `npm run smoke -- --no-bench`
  has NOT been run on it (the shader compiled and drew without an error in the probe run).
- No count (`ground-cost --tiers`, `overdraw.mjs`), no floor picture, no motion strip yet.
