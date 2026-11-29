# Report: the wood from above, from 300 m to 2 km (beside `wood-from-above-3.md`)

Written as the work goes. Pictures in `docs/shots/wood-above/`. Nothing here is a frame rate.

## State

- **First hand-back (2026-11-29)**: the three answers below, read from the code and from a sheet
  of a far crown alone; a first try at two tones in the far forest's solid crowns
  (`farForest.js`, `farTreeForm.js`), which builds and **has not yet been seen in the game**
  (the first browser pictures are the next step); the sheet `crown_alone_before_after.png`.
- Not done yet: the dark between crowns in the ground's canopy, the hand-over beyond 1.5 km,
  sizes and variety, every picture from the game, counts, the motion strip.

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
