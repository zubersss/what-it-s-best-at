# Report: the wood from above, from 300 m to 2 km (beside `wood-from-above-3.md`)

Written as the work goes. Pictures in `docs/shots/wood-above/`. Nothing here is a frame rate.

## State: WOOD-ABOVE-DONE (2026-11-29)

Everything the brief asked to be handed back is in, with two things short of it, said plainly:
**the dawn view shows no change** (no Sun reaches its hillside: "Last"), and **the counts are
the picture runs' own read-out** (draw calls, triangles, trees: identical before and after),
not a run of `overdraw.mjs` or `gl-count.mjs`. The phone has not seen any of it: the cost
test's row `crown-tones-off` is there for the next big benchmark.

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

All of it is light worked out from what is already there: **no new draw, no new layer of
cut-out pixels, no texture read, no new varying** (the pictures' share of the two tones and
their neighbours' shadow ride in a slot the pictures left empty, `vDome`).

1. **Two tones on every make of a far tree** (`farTreeForm.js`: `crownSide`, `crownNeighbour`,
   `crownAir`, `CROWN_CARD`; `farForest.js`):
   - **solids**: a light side and a shade side by the Sun (the shade the sky's light on the
     leaf and the green come down through the crowns; no light wrapped round, none through to
     the shade side; the glow of foliage seen toward the Sun stays), and their neighbours'
     shadow down the crown, at the vertices. A crown the thinning has spread over its
     neighbours' ground keeps the Sun at its skirt (it stands for the wood's lit top). Its
     painted tones are now the near trees' domes' (1.1 at the top to 0.48 under the skirt:
     `trees.js`, the owning session's commit bcbafbe), so the two agree at the 240 m line;
   - **the upright pictures**: the two tones by the angle the tree is looked down at (from 9
     degrees to 27, blended; none level or looking up, so from the ground nothing changes; none
     at the line where the near trees take over, in over the 200 m beyond it), and half of
     their neighbours' shadow from the top down: a darker foot;
   - **the rosette as a dome** (the crown's top where there are no solids): the two tones as
     far as it is a dome.
2. **The dark between crowns** (`terrainMaterial.js`, block 1: `farGapShade`): where the far
   trees stand on the ground's canopy, the canopy is what shows between them, and it keeps of
   the Sun what the crowns' own rule gives a crown's skirt (`crownNeighbour` by the canopy's
   cover, the trees' height and the Sun's height), and a little less of the sky. **Taken from
   the Sun's light on the canopy** (block 1 multiplies the land's shadow value it is handed,
   and `ao`), so the shade is the sky's colour by the game's own light and nothing is darkened
   twice under a cloud. By how steeply the wood is looked down on (7 to 44 degrees, a long even
   fade), from 250 to 500 m off, out to 2 to 3.5 km. Arithmetic in a branch, nothing read. A low
   Sun: dark wood, lit tips. A Sun over 60 degrees: the gaps are lit, as they are.
3. **Sizes**: where the thinning spreads the kept crowns over their neighbours' ground, each
   solid by a share of its own (0.7 to 1.36 of the spread, the mean kept).
4. **Firs darker as solids** (0.66): the rule that darkened a fir's rosette asked the dome's
   weight, which a solid does not carry, so a solid fir was as light as a beech.
5. `?debug=crowntonesoff` puts all of it back as it was (forest and ground); the cost test has
   the row `crown-tones-off` ("what it adds": the old light); `node scripts/far-tree-form-test.mjs`
   has four checks of the rule (`--break tones` fails three); `scripts/stability.mjs` has the
   case `haven_wood_400`; `node scripts/far-crown-sheet.mjs` draws a crown alone.

Outside the files named in the brief, each a line or two: the uniform `uCrownTones` in the
ground's uniform list (beside `uGroundOld`); block 1 now also writes `shadow` (it wrote `N`,
`albedo` and `ao`); `app.js` and `benchmark.js` for the switch and the row.

**Behaviour changes for the checkpoint message**: woods seen from the air (from some 10 degrees
down, 250 m to 3.5 km off) have crowns with a light and a shade side and darker ground between
them; far firs seen from above are darker than broadleaves; crowns of a thinned wood differ in
size. From the ground nothing changes (the opening view's pair differs only in its grass, which
moves, and by a hair along the far wood's upper rim).

## Counts (the picture runs' own read-out, the same view before and after)

| view | draw calls | triangles | far trees standing (handed over) |
|---|---|---|---|
| `wood300` | 79 / 79 | 1 304 607 / 1 304 607 | 29 062 (44 222) both |
| `wood300&alt=1500` | 82 / 82 | 1 027 371 / 1 027 371 | 17 202 (28 529) both |
| `woodDawn` | 145 / 145 | 1 703 114 / 1 703 114 | 30 125 (46 674) both |

The same meshes and the same cut-outs are drawn (nothing in the change adds or widens a
cut-out; the solids are opaque), so the layers of cut-out pixels are what they were. Not
measured apart with `overdraw.mjs` or `gl-count.mjs`. No shader gained a texture (the ground
stays at 15 of 16); no "OVER" line in any picture run.

## Pictures (`docs/shots/wood-above/`, 880x412 at 1.25, frozen builds)

- `crown_alone_before_after.png`: the first sketch of a crown alone (its "after" rows are the
  first try's rule: solids only, and a ground darkened by hand).
- `wood300_before.png`, `wood300_after.png`, and the wood enlarged, `wood300_crop_before_after.png`
  (before on top): lit crowns over a dark floor, firs as darker spires among lighter round
  crowns, crowns of several sizes. In numbers, the darkest tenth of the wood's pixels against
  the lightest tenth: 107 to 133 before (of 255), 80 to 126 after in the near third; the far
  third is as it was (114 to 144), the wood paling into the air.
- `wood1500_before.png`, `wood1500_after.png` (`shot=wood300&alt=1500`: 1 km over the wood; the
  view holds, the wood fills the left half). Before an even pale olive texture; after a
  darker canopy with lit crowns in clumps. **Its nearest part (the picture's foot, 1.2 km off,
  looked down on at 60 degrees) is on the dark side**: the crowns there are thinned to a fifth
  and their rosettes are cut-outs the dark canopy shows through, so lit crowns are sparse on
  it. A judgement call; `?debug=crowntonesoff` shows the other.
- `wood300_floor.png` (`debug=floor`): still a wood, fewer crowns, the same light.
- `air1k_before.png`, `air1k_after.png`: close to before, a little deeper, the crowns kept.
  `air1k_probe_parts.png` is the probe that found what had dulled it (below).
- `woodDawn_before.png`, `woodDawn_after.png`: **next to nothing changes, and should not**: at
  that hour the Sun has not reached the hillside (it lies in the land's shadow), so there is no
  light side to give. What the critic called a smear there is rows of firs seen from the side
  in the mist's blue, all in one shade tone. (Taken on the third try's build.)
- `ledge_before.png`, `ledge_after.png` (the opening view; third try's build): 2 % of the pixels
  differ by more than 8 of 255, nearly all of them grass blades.

## Tried and wrong (so that it is not tried again)

1. **Two tones on the solids alone**: `wood300` hardly moved; most trees there are pictures.
2. **The dark between crowns in the canopy's COLOUR** (a share of the Sun guessed from its
   height): right in clear Sun, wrong under a cloud: the wood of `air1k` lost its crowns and
   went to dark teal blotches. Two guesses at the cause changed nothing (the toward-the-Sun
   glow; the neighbours' shadow on spread crowns: both kept, each is right in itself). One run
   of `scripts/sky-probe.mjs` with the forest's part and the ground's part switched off in turn
   (`air1k_probe_parts.png`: all on, forest off, ground off, both off) named the ground in
   fifteen minutes; the far crowns there are cut-out pictures the canopy shows through, so a
   darker canopy is a duller crown. In the light it is right in both.
3. **A short fade of the dark by angle** (17 to 37 degrees): a line across the wood from 400 m.
4. **All of the neighbours' shadow on the pictures**: a wood seen at 15 degrees was dull masses
   with lit tips too small to see. Half.

## Not done, and known problems (most visible first)

- **Far crowns are still small and apart** where the wood's own sites are open (the wood of
  `wood300` is not a closed canopy: its crowns stand in the dark, they do not touch). Rounded
  masses that touch would need the crowns' sizes or the land's cover changed, neither of which
  is the far forest's to decide (one rule near and far).
- **The thinning still takes no account of a tree's size** (answer 2): a site's rank is in
  `treeBlock.js`, not this job's file. A rank weighted by height would keep the tall trees.
- **The hand-over beyond 3.5 km** is as it was: the ground's own crowns (from 3 km) were not
  given the Sun's side. From 2 to 3.5 km the dark between crowns fades out and the wood pales,
  by distance, with no line; from 400 m that reads as the wood going into the air.
- **Dawn: not answered.** The brief's "long light and shade over a hillside of trees" needs a
  hillside the low Sun reaches, and `woodDawn`'s does not, at its hour or an hour later (see
  "Last"). The rule for it is in (a low Sun lights only the crowns' tops, `crownNeighbour`, and
  the check holds it to 0.12 of the Sun 6 m down a crown at 10 degrees), but **no picture of
  this job shows it in the game**. A view of a wooded slope facing a low Sun is wanted.
- The far trees' shadow quads on the canopy of a closed wood now lie on ground that is already
  in the crowns' shade (they take half of what light is left there); not retuned.
- The crown sheet (`far-crown-sheet.mjs`) draws solids only, not pictures or rosettes.

## Last

- **Floor pictures** (`debug=floor`): `wood300_floor.png`, `wood1500_floor.png`, `air1k_floor.png`:
  each is still a wood, with fewer crowns and the same light; the 1 km view at the floor reads
  well (lit crowns on a dark canopy).
- **The motion strip** (`node scripts/stability.mjs --only haven_wood_400`, on the merged
  build 746141d: level flight 400 m over the wood, heading 150 so that the wood fills the
  picture, 0.25 m a frame, three stations 50 m apart, three settled frames each):

  | station | pixels changed | flicker | largest change |
  |---|---|---|---|
  | 0 | 1.96 % | 0.064 % | 123 / 255 |
  | 1 | 2.29 % | 0.080 % | 126 / 255 |
  | 2 | 2.64 % | 0.079 % | 126 / 255 |

  `motion_haven_wood_400_station1.png` (three frames and their difference): what changes is
  the edges of trees as the eye moves over them; no crown changes tone, the dark between
  crowns lies still, nothing pops. **What it cannot show**: three frames a quarter of a metre
  apart say nothing of a tree crossing an angle or a distance over tens of metres (the two
  tones come in by angle from 9 to 27 degrees and over the 200 m beyond the near trees' line:
  blends by rule, not seen in motion here), nor of the Sun moving with the clock.
- The view at heading 150 is a closed fir wood and shows the look at its best: dark spires
  with a lit side, standing close, dark between.
- **Dawn** (`woodDawn_floor.png`; `woodDawn_later_before.png`, `woodDawn_later_after.png`:
  the same view at `t=1.6`, an hour later): the pair is the same picture to the last pixel. The
  shore's trees are in the Sun by then (the near trees, not this job's), the hillside behind is
  still in the land's shadow, and in shade the two tones and the dark between crowns have
  nothing to act on (they scale the Sun's light). The far firs there are pale blue silhouettes
  in the mist, one tone.

## After DONE: the owning session's list of five (2026-11-29, evening)

Eleven notes from the owning session reached this session in one batch after `WOOD-ABOVE-DONE`
(the queue was not read between pictures, as the first message asked: this helper's fault). Its
list, in its order: (1) one answer for the ground under a wood looked down on, near and far,
with `gladeAt`; (2) the roof closed where far trees are left out; (3) a stand shows as a
stand; (4) the wood's lightest fifth against its darkest 2 to 1, warm against cool; (5) the
crowns at the 240 m line. **Only (1) is done here**; (2) to (5) are open, for a fresh session
(this one's context is nearly used up).

### 1. The ground under a wood, looked down on: one answer (done)

`terrainMaterial.js`, block 1, "THE GROUND UNDER A WOOD, LOOKED DOWN ON" (it replaces "A
clearing in a wood ... is a glade" and takes the dark between crowns out of the raised
canopy's branch):

- how closed the wood is: the raised canopy's share, or by the trees' height where none is
  raised (inside the near trees' reach);
- **a glade is where the trees' own rule says glade** (`gladeAt`, `life/glade.js`, its GLSL
  text; 11 sines a pixel, asked only on wooded ground looked down on, 120 m to 6 km off): the
  meadow's colour in the Sun, as before; and, as before, where the cover map leaves the canopy
  open;
- **everywhere else in a closed wood the dark between crowns** (`farGapShade`, from the Sun's
  light), from where the near shadow map's own tree shadows end (120 to 150 m) out to 2 to
  3.5 km, by how steeply it is looked down on. From the ground nothing changes by rule (the
  weights are those of before; not pictured again from `ledge`).
- `?debug=crowntonesoff` puts the old two answers back.

Pictures (the owning session's view: `shot=ledge&lat=-58.68&lon=26.99&alt=690&heading=150&pitch=-45&t=5`,
160 m over the wood): `wood160_ground_before.png` (the switch off: a bright lawn under the
near crowns), `wood160_ground_after.png` (one dark ground under near and far trees, a glade
lighter at the left edge); `wood300_ground_after.png`.

The number asked for (lightest fifth of the wood's pixels against the darkest, green, of 255;
a box of the picture's wood):

| picture | lightest fifth | darkest fifth | ratio |
|---|---|---|---|
| 160 m, before | 128 / 160 / 132 | 65 / 119 / 76 | 1.35 |
| 160 m, after | 133 / 165 / 139 | 54 / 110 / 77 | 1.50 |
| `wood300`, hand-back 3 (older placing) | 106 / 155 / 100 | 49 / 102 / 72 | 1.53 |
| `wood300`, this head | 116 / 159 / 103 | 58 / 114 / 83 | 1.40 |

So 2 to 1 is not reached: item 4 stands. Not looked into: what flattens the tones between a
crown alone and the game (the lift of woods seen from the air acts on shade as on light; the
look's grade; the air).

**Seen and not cured**: with the ground dark under them, the near trees' dark textured domes
(bottom of the 160 m picture) now stand on ground nearly their own tone, where the far cones
are pale on it: the line that is left is the crowns' (item 5). Cost: 11 sines a pixel of wooded
ground looked down on; not counted with `ground-cost --tiers`.
