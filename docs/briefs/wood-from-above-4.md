# The wood from above, taken further (2026-11-29, evening)

For the wood helper (`ccr-aa39490a-wood-above`), or for a fresh session that takes its place.
`wood-from-above-3.md` and its report are done and merged (far crowns in two tones on every
make, their neighbours' shadow, the dark between the crowns taken from the Sun's light on the
canopy, the solids' tones matched to the near domes). The report's own first known problem is
what the owner still sees: **"far crowns are still small and apart"**. This brief is that, and
what the join's pictures showed (`docs/shots/join-2026-11-29/`). Same branch, same rules, the
report goes on in `wood-from-above-3-report.md` under a new heading; one line with the commit
to the owning session at each hand-back; merge `ccr-aa39490a-qiw63x` before every push and take
both halves of a pair on the same head.

Read first, beside the old brief: `docs/briefs/trees-motion-review.md` (all its findings are
fixed; the far forest's four by the owning session, in `farForest.js`: `scripts/trees-motion-test.mjs`
part 7 reads those lines by their text) and "Trees and leaves" in `docs/ARCHITECTURE.md`
(glades, stands, bare crown tops are new).

## Where it stands (2026-11-29, 21:30 UTC)

**Point 1 is done** by the first wood helper before its context ran out (its branch's cc1bb79,
merged into the owning branch at df9b4f3; `terrainMaterial.js` block 1, "THE GROUND UNDER A
WOOD, LOOKED DOWN ON"; pictures `docs/shots/wood-above/wood160_ground_before.png` and
`_after.png`; its report's last section, "After DONE", says exactly what was built). Left of
point 1: the eleven sines a pixel it added are not counted (`ground-cost --tiers`); the opening
view was not pictured again after it (the owning session takes that picture). The lightest
fifth against the darkest went from 1.35 to 1.50 at 160 m: point 4 is open.
**Points 2 to 5 are open and are a fresh session's**: branch `ccr-aa39490a-wood-roof`, begun
from `origin/ccr-aa39490a-qiw63x`; report `docs/briefs/wood-from-above-4-report.md`. The
owning session's notes reach you only when your turn ends unless they are marked to join a
running turn: end a turn (a one-line hand-back) at least every hour and a half, and after
every pair.

## In order

1. **One answer for the ground under a wood looked down on, near and far.**
   `wood_160m_bccadf1.png` and `wood160_eae23ba.png` (160 m over the wood, 45 degrees down:
   `shot=ledge&lat=-58.68&lon=26.99&alt=690&heading=150&pitch=-45&t=5`): inside the near trees'
   reach the ground between the trees is lighter than beyond it; the line between is the near
   radius and travels with the eye. Two causes to tell apart with one probe run: the block
   "A clearing in a wood, seen from the air, is a glade" (`terrainMaterial.js`) paints the
   meadow's colour wherever the land carries trees and the shell is not there, and inside the
   reach the shell is never there; and your dark between the crowns asks for the shell. (The
   third cause is cured: from 150 m up no near tree cast a shadow at all; they do since
   ebcc421.) Wanted: where the trees' own rule says glade (`src/life/glade.js`: `gladeAt` in
   JavaScript, `gladeGlsl()` in GLSL, eleven sines; the place on the datum's sphere,
   `normalize(place) * the world's radius`) the meadow in the Sun; everywhere else in a closed
   wood the dark between the crowns, with or without the shell. From the ground nothing changes.
2. **The roof closed.** Beyond `full` (450 m) only (450/d)^2 of the trees are drawn: 56 in a
   hundred at 600 m, 20 at 1 km. `wood300_eae23ba.png`: light crowns standing apart on a dark
   sheet. Where trees are left out the canopy carries THEIR crowns: a crown pattern at the
   trees' own size and spacing (sites 7 m apart, crowns 4 to 9 m), in the two tones from the
   same Sun, dark in the cracks, weighted by the share of trees not drawn there (nothing at
   `full`, most of the roof by 1 km), open where `gladeAt` says glade. From 400 m a drawn crown
   and a patterned one differ only in that the drawn one stands up. The ground's own crowns
   were taken out within 3 km once as "bubble wrap": say what made them so (one size, a
   lattice, no shade side) and cure that. No new texture read if it can be helped (the ground's
   fragment shader is at 15 of 16 maps); count what it adds (`scripts/ground-cost-run.sh --tiers`);
   a `debug=` switch and a row in the benchmark's cost test.
3. **A stand shows as a stand.** Since 769590f a wood has aspen groves (light, round; bare and
   pale in the opening spring), fir and spruce stands (dark, pointed), groves of cherry, and
   glades (`node scripts/wood-sketch.mjs --lat -58.68 --lon 26.99 --span 3600 --px 3` draws
   them from above in two seconds). The roof's tone and grain follow the kind that leads there.
4. **Two tones that are far apart.** On `wood_160m_bccadf1.png` the wood's lightest fifth of
   pixels against its darkest is 1.3 to 1 in green, the hue hardly moving: one mid green. The
   painted look: a crown's Sun side light and warm (toward yellow green), its shade side and
   the cracks dark and cool (toward blue green), **2 to 1 and more at midday seen from 160 m
   to 1 km**. Find what flattens them between a sheet of a crown alone and the game (the lift
   of woods seen from the air on shade as on light; the look's grade; the air) and say which.
   Print the number with every pair. Tell the owning session the two tones: the near crowns
   (`trees.js`) will be set to them.
5. **The crowns at the 240 m line**: pale smooth far cones against dark textured near domes
   (`docs/shots/trees-above/handover_240m_*.png`). From 240 to some 400 m the far solid is the
   near solid's twin: the crown-top picture of its kind (`treeAtlasLayout.js` `CROWNS`,
   `CROWN_OF`), the near solid's width there (the wider stand of thinned trees comes in with
   distance, not at the line), the same rim darkening (`trees.js`: `rim`), the same tones.

## Also

- A wooded slope that faces a low Sun, for the brief's "long light at dawn" (your report: the
  hillside of `woodDawn` gets no Sun at its hour): find one with `scripts/find-overlook.mjs`
  and `scripts/peek.mjs`, and say the query.
- Counts by `scripts/overdraw.mjs --part farForest` and `scripts/gl-count.mjs` at wood300 and
  at the cost view "over the wood at dawn": the far forest hands over 932 606 triangles there
  where the build before the solids handed over 350 882 (18 triangles for every tree of every
  tile with ANY tree looked down on). Cuts to weigh: the solid's own test first in its vertex's
  work; fewer triangles a solid beyond some distance; a tile's solids handed over by its bands.

## What to hand back

A wood300 pair and a 160 m pair for 1 and 2 as soon as there is one (the link to the owner
after the next waits on the roof), each with the fifths' number; then the rest, the floor
pictures, a motion strip at 160 m and at 400 m, the counts; `WOOD-ABOVE-4-DONE`.
