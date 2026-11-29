# The wood from above, from 300 m to 2 km (2026-11-29): a critic's first gap

For a helper session on a machine of its own. Branch: `ccr-aa39490a-wood-above`, begun from
`origin/ccr-aa39490a-qiw63x` (the owning branch; merge it into yours before every push).
Report: `docs/briefs/wood-from-above-3-report.md`. One short line with the commit to the owning
session at each hand-back (`send_message`, its id is in your first message). Nothing goes to
`main` from you.

Read first: `CLAUDE.md` (all of it), the top of `docs/PROGRESS.md`, **`docs/briefs/air-critic-2026-11-29.md`**
(an independent critic's five gaps from pictures alone; yours is gap 1 as seen from 300 m and
more), then `far-forest.md`, `from-above.md`, `from-above-2.md`, `trees-above.md` and their
reports (what was built and what was tried and turned down), and "Trees and leaves" in
`docs/ARCHITECTURE.md`.

## The owner, five times now

"I want the game to look beautiful when you're flying high above"; "the trees from above still
look bad". The critic on today's picture from 400 m over a wood at noon
(`docs/shots/air-critic/05_noon_400m_over_the_wood_and_lake_shore.png`: `?world=haven&shot=wood300`):
**"an even lawn-green rug covered in small pale pimples, all one size and evenly spaced. No
dark gaps, no shadows, no clearings, one colour."** And of the far hillside at dawn (01,
`shot=woodDawn`, x 0-400, y 50-400): "a grey streaky smear". Asked that often, it is the
technique that is wrong, not the tuning: say first what the picture is made of.

## Name what the picture is made of first (in the report, with pictures)

From 400 m everything in view is the far forest (`src/life/farForest.js`: beyond 240 m; its
trees looked down on are solid crowns of 18 triangles shaped in the vertex shader,
`farTreeForm.js` has the angles) and, further off, the ground's raised canopy
(`src/terrain/terrainMaterial.js`, "THE GROUND FROM AFAR, 1"). Find out, with one part out at a
time (`scripts/parts-out.mjs`, `scripts/far-forest-probe.mjs`, `debug=treesolidoff`,
`debug=farwhole`) and by looking at a crown ALONE first (`scripts/far-tree-above.mjs`, a sheet
in seconds):

1. Why is every crown one pale pimple on one green? What lights a far crown's top and its
   side: is there a side turned from the Sun at all at noon (the Sun stands some 40 degrees up
   at this place and hour), what tone does it get, and what is between two crowns (the ground's
   colour, the canopy's, a shadow)?
2. Why all one size and evenly spaced? The trees are the near trees thinned (a subset of the
   7 m lattice): are their sizes the trees' own (a fir 28 m, a pine 20 m, a cherry wide), and
   does the thinning keep the tall ones?
3. What did the lift of woods seen from the air do to the contrast (`farGreen`, `FAR_ALOFT`
   in `farTreeForm.js`, merged 2026-11-29 unchecked: a wood a kilometre off had been a quarter
   as bright as the meadow beside it)?

## What is wanted (the painted look: few colours, each a pair; bold shapes by their outline)

- **A crown has a light side and a shade side** by the Sun, in two tones with a short turn
  between them (the shade coloured, never black), and a darker foot: a wood from 400 m is
  rounded masses lit from one side, not dots.
- **Dark between crowns**: the gaps of a wood are in the shade of its trees. Shadows of far
  trees on the ground and on their neighbours, cheaply (a rule by the Sun's side and the
  wood's cover, not a new pass).
- **Variety that is the wood's own**: firs darker and pointed among lighter round broadleaves,
  crowns of the trees' own sizes, the clumps and clearings the land's rule already has showing
  as such, one hillside differing from the next.
- The hand-over to the ground's raised canopy further off (1.5 km and more) in the same two
  tones, so that the wood does not change kind at a line.
- At dawn and dusk (a low Sun) long light and shade over a hillside of trees, not a smear.

Views, all at `--size 880x412 --dsf 1.25` from a frozen build, each also with `&debug=floor`:
`shot=wood300`, `shot=woodDawn`, `shot=air1k` (these three tried on the owning head), and
`shot=wood300&alt=1500` (1 km over the wood: not tried; look before you trust it).
Must keep its look: `shot=ledge` (the opening view from the ground), and from the ground
nothing of the far forest may change (`node scripts/far-tree-form-test.mjs` promises it).

## Rules that bite

- Files: `src/life/farForest.js`, `farTreeForm.js`, `treeLandShade.js`, and in
  `terrainMaterial.js` ONLY "THE GROUND FROM AFAR, 1" (the raised canopy) and its helpers above
  `main` (`farCanopy*`, `farCrown*`). Not yours: `trees.js`, `treeGeometry.js`, `treeAtlasGen.js`,
  `treeLod.js` (the near trees: the owning session is giving the 60 to 240 m crowns their two
  tones; agree on the tones: read its commit when it lands and match it), the water and
  "THE GROUND FROM AFAR, 2 and 3" (another helper, `land-water-from-air.md`), everything of
  the sky.
- **Nothing about a tree may hang on where the traveller stands or looks** except its size on
  the screen and the angle it is looked down at (blended, never switched). One rule near and
  far: the far forest's trees ARE the near trees (`node scripts/far-trees-test.mjs`).
- **The forest is dear on the phone** (15 ms of a 33 ms frame at one picture size, thirteenth
  results). Nothing here may add a layer of cut-out pixels or a texture read a pixel: count
  before and after (`node scripts/overdraw.mjs --part farForest --query ..`, `scripts/gl-count.mjs`).
  Light worked out at the vertices is nearly free; a `debug=` switch that puts the old look
  back and a "what it adds" row in the cost test (`src/perf/benchmark.js`).
- A shader is known only by a picture run (`npm run smoke -- --no-bench` after shader edits);
  phones: 16 textures a shader; shaders made while loading (`App.precompile`).
- One headless browser at a time; views from the air take 5 to 15 minutes each here; long runs
  detached from a frozen build (`--distdir`), a log line a step. `./scripts/all-node-checks.sh`
  before each push. Never a model's name in a commit; end commit messages with the two
  attribution lines your session's instructions give. Do not read other sessions' transcripts.

## What to hand back

1. **Within the hour**: the three answers above in a few lines each, and a sheet of a far
   crown alone before and after a first try at two tones (`docs/shots/wood-above/`), pushed.
2. Then `shot=wood300` before and after, and the other views, full and floor; the counts; a
   motion strip flying level 400 m over the wood (`scripts/stability.mjs`, a case of your own:
   nothing may crawl or pop); `WOOD-ABOVE-DONE`.
