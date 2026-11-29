# Report: the wood from above, from 300 m to 2 km (beside `wood-from-above-3.md`)

Written as the work goes. Pictures in `docs/shots/wood-above/`. Nothing here is a frame rate.

## State

- **Second hand-back (2026-11-29)**: the wood from 400 m and from 1 km in two tones with dark
  between the crowns, in the game, with pairs; see "What was built" and "Pictures" below.
- Still to come when this was written: the floor pictures, the motion strip, `WOOD-ABOVE-DONE`
  (the last section says what is in and what is not).

## What the picture is made of (`shot=wood300`: 400 m over the wood, looking 35 degrees down)

Everything in the wood there is two things: **the far forest's solid crowns** (one tree = a cap
over a six-sided ring over a narrower ring, 18 triangles, opaque: `farForest.js`), out to
1 to 1.5 km, standing on **the ground's raised canopy** (`terrainMaterial.js`, "THE GROUND FROM
AFAR, 1"), which is one leaf green with soft 64 m blobs of tone and, within 3 km, no crowns of
its own (they were taken out there: "bubble wrap").

### 1. Why every crown is a pale pimple on one green

- **A crown has no shade side.** Its light is the rule that makes a cut-out card a soft round
  mass from the side: the Sun's cosine wrapped round (`nl * 0.75 + 0.25` into `paintLit`), on
  a normal that is pushed upward (+0.3 up, and half the round mass's), plus light "through the
  leaves" on the side turned from the Sun (`through`, up to 0.28 of the Sun again), plus the
  sky. With the Sun 40 degrees up, a face turned straight away from it still gets about 0.4 of
  the lit side's sunlight before the sky and the through-light are added: one tone.
- **What it does have is paint**: light at its cap, 0.7 at the ring, dark under the ring
  "whatever the Sun does" (`solidTone`). The same on every crown from every side: a pale dot
  with a dark rim under it, a pimple.
- **Between two crowns is the canopy's lit green**, the same leaf colour through the same
  far-green rule, fully in the Sun (the ground knows nothing of the trees standing on it within
  3 km; the far trees' shadow quads lie on it, but in a closed wood each is made so much
  lighter that all of them together take half the light, `SHADOW_DARK`, and under a Sun 40
  degrees up they lie mostly under the crowns that cast them). So the gaps are as bright as
  the crowns' sides, and the crown tops are the only thing lighter: pale on green.

### 2. Why all one size and evenly spaced

- The sizes are the trees' own (height: the land's tallness x the species' x 0.72 to 1.22;
  width x 0.85 to 1.2), but **the thinning takes no account of size**: a site's rank is a hash
  of the site alone, so the tall trees go as often as the small. And every crown that is kept
  is then **spread by the same factor** to keep the wood's cover (1.3 crown widths at 600 m,
  2 at 1 km, firs capped at 2.4), which makes the spread, not the tree, most of its size.
- Evenly spaced because they are: a closed wood has a tree on every site of the 7 m lattice
  (jittered inside its cell), and the kept ones are a random subset of that. The clumps and
  clearings the land's rule has are larger than the picture's foreground; nothing in the crowns'
  light or the ground's tone shows them.

### 3. What the lift of woods seen from the air did

`farGreen` multiplies a green leaf by up to 3 (`FAR_LIFT`); from the air 45 % of that
(`FAR_ALOFT` x Haven's `aloft.clear` 0.9) comes in already from 80 to 500 m. It is applied to
the leaf's colour, so to everything alike: the crowns' tops, their shade and the canopy
between them (which asks the same rule). It lifted the wood to the meadow's brightness, which
was wanted, and with it the darks: there is no dark left in a wood for a crown to stand
against. (Read from the code; a pair with the lift off from the game is to come.) The lift
belongs to what the Sun lights: the shade side and the gaps should keep the leaf's own depth.

## The first try: a crown in two tones

`farTreeForm.js`, "A far crown in two tones" (JS and GLSL from the same numbers), used by the
solid crowns only (nothing from the ground changes: the solids are not drawn there):

- `crownSide`: a light side and a shade side by the Sun, a short turn between them (cosine
  -0.06 to 0.2), a second soft step toward the face turned full to the Sun (so a crown under a
  high Sun is not one flat tone). No wrapped light and no light through the crown: the shade
  side is the sky's light on the leaf and the green that comes down through the crowns.
- `crownNeighbour`, at the vertices: in a closed wood the Sun reaches a crown down to the line
  where its sunward neighbour's top throws its shadow (the gap between sites x the tangent of
  the Sun's height); below it the crown keeps 0.12 of the Sun. A high Sun lights crowns to
  their skirts, a low one only the tips. A lone tree is lit whole.
- The painted top stays as a hint only.
- `?debug=crowntonesoff` puts the old light back.

Cost: nothing a pixel (two smoothsteps in place of `paintLit`'s; no texture read, no layer);
one smoothstep a vertex of a solid.

**The sheet** (`node scripts/far-crown-sheet.mjs`, seconds, no browser):
`crown_alone_before_after.png`: a closed wood (left) and lone trees (right) 600 m off; columns
the Sun 12, 40 and 70 degrees up, in the west; rows looked down on at 35 degrees as it was and
in two tones, then the same at 65. The crown's shape and the two-tone rule are the game's; the
strengths of Sun and sky and the leaf colour are a sketch. **In the "two tones" rows the ground
between the crowns of the closed wood is also darkened (to 0.45 of the Sun): that is the plan
for the ground's canopy, not yet in the game.**


## What the first game pictures said (and a fourth answer)

The first try changed the solid crowns only, and `wood300` hardly moved. Enlarged, the picture
said why: **at this view most trees are not solids at all.** The eye looks 35 degrees down, so
the trees ahead are looked down on at 15 to 40 degrees: a fir is its two upright pictures until
38 degrees (a solid from 38 to 59), a broad crown its pictures and rosette until 25 to 40. Most
of the wood in `wood300` is cut-out pictures seen from above at a slant, each lit as a soft
round mass with light through it: the same pale tone on both sides, on a canopy as bright as
they are. Solids are only the trees almost underfoot.

## What was built

All of it is light and colour worked out from what is already there: **no new draw, no new
layer of cut-out pixels, no texture read, no new varying** (the pictures' share of the two
tones and their neighbours' shadow ride in a slot the pictures left empty, `vDome`).

1. **Two tones on every make of a far tree** (`farTreeForm.js`: `crownSide`, `crownNeighbour`,
   `crownAir`; `farForest.js`):
   - solids: as the first try;
   - **the upright pictures**: the two tones by the angle the tree is looked down at (from 9
     degrees to 27, blended; none level or looking up, so from the ground nothing changes; none
     at the line where the near trees take over, in over the 200 m beyond it), and their
     neighbours' shadow from the top down, at the vertices: a dark foot;
   - **the rosette as a dome** (the crown's top from 1 to 1.5 km out, where there are no
     solids): the two tones as far as it is a dome.
2. **The dark between crowns** (`terrainMaterial.js`, block 1: `farGapShade`): where the far
   trees stand on the ground's canopy (looked down on from 7 degrees, in by 44, a long even fade; from 250 to
   500 m off; out to 2 to 3.5 km) the canopy
   is what shows between them, and it keeps of the Sun what the crowns' own rule gives a
   crown's skirt (`crownNeighbour` by the canopy's cover and the trees' height, never under
   0.3), the shade a little toward the sky's blue. In the canopy's colour (the block writes
   colour, not light): arithmetic in a branch, nothing read. A low Sun: dark wood, lit tips. A
   Sun over 60 degrees: the gaps are lit, as they are.
3. **Sizes**: where the thinning spreads the kept crowns over their neighbours' ground, each
   solid by a share of its own (0.7 to 1.36 of the spread, the mean kept).
4. **Firs darker as solids** (0.66): the rule that darkened a fir's rosette asked the dome's
   weight, which a solid does not carry, so a solid fir was as light as a beech.
5. `?debug=crowntonesoff` puts all of it back as it was (forest and ground); the cost test has
   the row `crown-tones-off` ("what it adds": the old light); `node scripts/far-tree-form-test.mjs`
   has four checks of the rule (`--break tones` fails three); `scripts/stability.mjs` has the
   case `haven_wood_400`.

One line outside the files named in the brief: the uniform `uCrownTones` in the ground's
uniform list (`terrainMaterial.js`, beside `uGroundOld`) and its declaration above
`farGapShade`; `app.js` and `benchmark.js` for the switch and the row.

## Counts (the picture runs' own read-out, the same frozen view before and after)

| view | draw calls | triangles | far trees standing (handed over) |
|---|---|---|---|
| `wood300` | 79 / 79 | 1 304 607 / 1 304 607 | 29 062 (44 222) both |
| `wood300&alt=1500` | 82 / 82 | 1 027 371 / 1 027 371 | 17 202 (28 529) both |
| `woodDawn` | 145 / 145 | 1 703 114 / 1 703 114 | 30 125 (46 674) both |

The same meshes and the same cut-outs are drawn (nothing in the change adds or widens a
cut-out; the solids are opaque), so the layers of cut-out pixels are what they were. Not
measured apart with `overdraw.mjs`.

## Pictures (`docs/shots/wood-above/`, 880x412 at 1.25)

- `wood300_before.png`, `wood300_after.png`, and the wood enlarged, `wood300_crop_before_after.png`
  (before on top): lit crowns over a dark floor, firs as dark spires among lighter round crowns,
  crowns of several sizes; the canopy pales toward the far distance as before.
- `wood1500_before.png`, `wood1500_after.png` (`shot=wood300&alt=1500`, 1 km over the wood: the
  view holds, the wood fills the left half): before an even pale olive texture, after a darker
  canopy with lit crowns in clumps.
- `woodDawn_before.png`, `woodDawn_after.png`: **next to nothing changes, and should not**: at
  that hour the Sun has not reached the hillside (it lies in the land's shadow), so there is no
  light side to give. What the critic called a smear there is rows of firs seen from the side
  in the mist's blue, all in one shade tone.
- `air1k_before.png`, `air1k_after.png`. **A try that was wrong, kept here so it is not tried
  again**: with the dark between crowns from 6 degrees down and out to 4.5 km, the wood of this
  view (3 km off, seen at 15 degrees from 1 km up) lost its crowns and went to dark teal
  blotches: at a shallow angle one sees the crowns' sides one before another, not the gaps,
  and that far off the trees are too thin on the canopy to carry its light. The dark is now
  by how steeply the wood is looked down on (7 to 44 degrees), within 2 to 3.5 km, and the pictures take half their neighbours' shadow; the "after"
  here is of that.
