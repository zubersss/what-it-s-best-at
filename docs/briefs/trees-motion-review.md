# The trees in motion: a cold review (2026-11-29, at ff5d596)

One reviewer read the near trees cold (`life/trees.js`, `treeLod.js`, `treeGeometry.js`
`solidOf`, `farTreeForm.js`, the line with `farForest.js`), no browser, every finding backed
by a small replay in Node. The replays are kept beside this file
(`docs/briefs/trees-motion-review/`; run one from that directory: `node r4-pinch.mjs`).
`harness.mjs` builds the real `Trees` over a made-up wood; its `shaderFar` is a copy BY HAND
of the vertex shader's lines as they were at ff5d596, so replays that use it show the fault as
it was, not the code as it is now. The checks that hold the fixes ask the shader's own text
(`scripts/lib/treesInNode.mjs`, `scripts/trees-motion-test.mjs`).

What pictures from a standing camera had not shown, most visible first:

| # | finding | replay | whose | state |
|---|---|---|---|---|
| 1 | **From the air, trees 150 to 240 m from the eye cast no shadow**, with shadows inside (the near map, to 150 m) and beyond (the far forest's shadow quads, from 240 m). A shadowless band or disc that travels with the flier over open country with trees. | `r5-shadow-gap.mjs` | far forest (`farForest.js:215`: the shadow quad is thrown out inside `uFar.z` with the tree) | **fixed here** (the shadow quad of a near tree is drawn where the near map has faded, by the map's own two numbers, `NEAR_SHADOW_FADE`) |
| 2 | **Every tree pinches to half its size and grows back as one flies past it**: pictures and solid crossed over by size (g and 1 - g), so in the middle of the band both were half size. A ring of thin trees at a set angle under the flier. Fir 50 in a hundred, broadleaf 60, pine 62. | `r4-pinch.mjs` | both | **near trees fixed** (`solidGrow`, `cardKeep` in `farTreeForm.js`: the solid whole by the middle of the band, the pictures drawn in after); the far forest's half fixed here too |
| 3 | **A leafless tree in flower is a solid beyond the 240 m line and never one inside it**: the near trees gated the solid by the leaves gone, the far forest by leaves gone and not in flower. On the opening day every cherry and blackthorn. (This, not the far solid's shape, is most of "a cherry's crown is three times the area beyond the line".) | `r6-season.mjs`, `r9b-cherry.mjs` | near trees | **fixed** (`bare` in `TREE_VERT`: a tree in flower is not bare) |
| 4 | **A bare tree looked down on from steeper than 68 degrees is drawn by nothing**: its upright pictures draw in to nothing, its crown top's texels are all thrown away, and a bare tree has no solid. A hole that follows the flier over aspens in spring, any wood in winter. | `r8-bare.mjs`, `probe-atlas.mjs` | both | **fixed in both** (a bare tree keeps its upright pictures at every angle) |
| 5 | **The crown top's shadow grows and shrinks with where the eye is** (the shadow pass sized the rosette by the main eye's angle and distance: 0.55 to 1.0 of its width). | `r7-rose-shadow.mjs` | near trees | **fixed** (in the shadow pass the crown top is whole) |
| 6 | **A part-bare tree's crown top is thinned by another rule inside the line than beyond it** (`ROSETTE_THIN` never applied in `trees.js`: the rosette is a card of `aLeaf` 3 and the rule asked for 3.5 and more). | `r6-season.mjs` | near trees | **fixed** (`rosette`, `picThin` in the vertex shader; the fragment's clump-by-clump thinning takes the crown top too) |
| 7 | **All the solids were handed over as soon as one far-list tree was seen from 23 degrees up**: 936 000 vertices a frame at 25 m over a wood for solids none of which could show. Cost, not a picture fault. | `r3-cost.mjs`, `r3c-solid-verts.mjs` | near trees | **fixed** (`_lookDown`: each shape's solids up to the last tree of its list that can show one; none at 25 m, 350 of 4 606 at 45 m) |
| 8 | **At the 60 m line some shapes change the ground they cover in one step**: blossom x1.40, conifer x0.77, bush x0.78, palm x0.70 (umbrella x1.61). | `r9-handover-size.mjs` | near trees | **fixed** (`SOLID_WIDE`, a fir's notches; `tree-solid-test` holds every shape between 0.8 and 1.25, now 0.85 to 1.17) |
| 9 | **With the governor's far-trees step on, half the trees end at the 240 m line** and the rest stand wider: a disc of full wood round the flier inside a thinner one (on a phone that has given that step up, and under `?debug=floor`). | `r7-rose-shadow.mjs` (second half) | far forest | **fixed here** (`farShare`: all the trees at the line, the governor's share 180 m beyond, in the shader and in what a tile is handed) |
| 10 | One frame without solids (and without the lists themselves) when the lists were empty the frame before. | `r1b-first-frame.mjs` | near trees | **fixed** (lists made in a frame are shown in it; the look-down runs after them) |

Not replayed, seen in the code: `trees.reach` is a sphere to the nearest missing block; in fast
low flight one late block ahead would hand the trees behind and beside the flier to the far
forest's makes and back in one frame. Needs the real workers to show.

## Checked and found right (need not be checked again)

- **The lists against the shader's cut**: walking; level flight at 25, 60 and 120 m; climbing
  3 to 200 m; sinking; a 45 degree dive at 40 m/s; bobbing; boosted 36 m/s; `trees-far` at
  0.66; the close mesh off; trees 8 to 38 m. No tree drawn by no list in any case, by two only
  inside the cut-in band (0.009 m), stale far cards no nearer than 46 to 54 m.
- The rebuild margins hold with the stem rule and vertical travel. `_lookDown` uses the
  shader's own point (0.7 of the height). Nothing in `trees.js` depends on the view's direction.
  One up for all trees leans a 38 m tree's top 4 mm at a rebuild. The shadow pass makes the
  picture's cut; solids cast nothing by design. Near trees and far forest are cut by one
  measure. No cap is reached (4 700 trees in reach, 1 555 at most in one far list of 4 096).
- **The stem rule against the foot rule** (closed wood; close / near / triangles): at 1.7 m
  23 / 210 / 148k both; at 25 m 21 / 208 / 141k against 0 / 194 / 81k; at 45 m 7 / 191 / 98k
  against 0 / 105 / 44k; at 60 m 0 / 150 / 62k against none; at 80 m 0 / 35 / 14k; none from
  100 m. The stem rule never exceeds a walker's lists. Those near lists also cast as near
  meshes (346 triangles a tree).
- Page time (Node): the whole list of 4 700 trees 2.7 to 5.1 ms every 25 m; the close and
  near lists 0.1 to 0.2 ms.

## The behaviour changes of the fixes (near trees, 2026-11-29)

- A tree flown past no longer thins in the middle of the band of angles where its solid takes
  over: between the two halves of the band both its solid and its pictures are whole.
- Cherries and blackthorns in flower have their domes inside 240 m from above (they were two
  crossed pictures and a plate).
- Bare trees (aspen and cottonwood in the opening spring; every leaf-dropping tree in winter)
  are seen from straight above as their two crossed pictures: thin crosses of boughs, where
  there was nothing.
- A far-made tree's shadow (60 to 240 m) has its crown top whole whatever the eye does (a
  little rounder than before from the ground).
- A part-bare crown seen from 20 degrees down and from the air is thinner inside 240 m
  (autumn, spring): as the far forest thins it.
- Firs' solids have shallower notches between their tips; palms', bushes' wider; cherries',
  umbrella crowns' narrower.
- Fewer vertices: no solid is handed to the GPU that cannot show.
- (the far forest, same day) From the air, the near trees 150 to 240 m from the eye cast shadows
  (the far forest's shadow quads, from some 110 m up); far trees no longer thin in the middle
  of the band of angles either; bare far trees keep their crossed pictures from straight
  above; with the governor's far-trees step on, the far trees thin over the 180 m beyond the
  240 m line and not at it (a few thousand more trees drawn in that ring on a phone that has
  given the step up).
