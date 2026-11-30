# Foliage 60 to 240 m off, at the phone's sharpness (2026-11-30)

For a tree helper on a machine of its own: branch `ccr-aa39490a-foliage`, begun from
`origin/ccr-aa39490a-qiw63x`; report `docs/briefs/foliage-phone-density-report.md` beside this
brief. Read first: `CLAUDE.md` (the lessons on trees, on helpers and on pictures), "Trees and
leaves" in `docs/ARCHITECTURE.md`, and `docs/briefs/trees-motion-review.md` (what a tree must
not do in motion; all of it is fixed and pinned by `scripts/trees-motion-test.mjs`).

This is the fifth gap of the independent critic (`docs/briefs/air-critic-2026-11-29.md`:
"near foliage fuzzy and smeared, not finely cut" from a low height), and the owner's word:
"really refine the trees". The other four gaps are with other helpers (the wood's roof and
tones from 160 m up: `farForest.js`, `farTreeForm.js`, `terrainMaterial.js`; the sky). **Yours
is `src/life/trees.js` (the near trees, to 240 m) and the atlas (`treeAtlasGen.js`,
`treeAtlasLayout.js`, `scripts/make-tree-atlas.mjs`)**. Anything in another file: send me the
line.

## What is wrong today, in one picture

`docs/shots/join-2026-11-29/foliage_at_phone_density_55m_fee701a.png`
(`shot=ledge&lat=-58.68&lon=26.99&alt=545&heading=150&pitch=-35&t=5&fov=21`, 880x412 at 1.25:
55 m over a wood's floor, looking down 35 degrees through a lens of 21 degrees, which at this
picture's size is the phone's own 26 to 30 pixels a degree at its 48 degree lens; a picture
at the phone's density of the whole view is `--size 880x412 --dsf 3.5` and takes far longer).

- The crowns' outlines are cut clean. **Their insides are smeared**: every tree between 60 and
  240 m from the eye is drawn from whole-tree pictures (the atlas's cells of 256 x 512 texels:
  `treeAtlasLayout.js` `IMP_W`, `IMP_H`), and a 25 m tree 60 m off is 600 to 700 pixels tall on
  the phone, 300 at 120 m. From 60 to some 130 m the picture is drawn larger than it is, up to
  twice and more: its tone (the atlas's green, `cut.g`, `trees.js` near "leafC *= 0.46 + 0.6 *
  cut.g") is a blur of bilinear texels. Nothing in the crown has an edge.
- The near meshes (inside 60 m) have what the look asks for: patches of three tones with clean
  edges (`leafCells`, the two `smoothstep`s 0.40 to 0.44 and 0.58 to 0.62), on mesh leaves
  only (`!card`), and those fade out from 60 to 140 m: just where the pictures take over.
- So a traveller flying low sees finely cut trees to 60 m and soft green cotton behind them,
  on a screen sharp enough to show the difference at once. At the reference pictures' size
  (880x412 at 1.25 through the 48 degree lens) a texel is under a pixel from 60 m on and
  nothing of this shows: **judge every change at the phone's density**, and check at the
  reference size that nothing has changed there.

## What I ask for

The painted look's foliage: bold shapes in few tones with CUT edges, at the phone's density,
from 60 m to where a texel of the picture is a pixel again; unchanged beyond that and at the
reference size. In the order of what I would try, cheapest first; you decide by pictures:

1. **The picture's own tone cut into the look's bands.** A smooth field read with bilinear
   filtering and cut at fixed levels has a clean curved edge at any magnification (how sharp
   lettering is drawn from a small picture). `cut.g` cut at two or three levels, each edge a
   `smoothstep` one pixel wide (`fwidth` of the value, taken before any `discard`: see the
   comment at `uvW`), gives clumps in three tones with clean outlines that are the tree's own
   clumps. By the pixel's footprint in the picture (`lod` is already there): all of it where a
   texel is two pixels, none where a texel is under a pixel, so that nothing changes beyond
   and nothing switches at a distance. No texture read added.
2. **Leaf-scale grain with a cut edge inside the bands**, if the bands alone are plates: the
   near meshes' own patches (`leafCells` at the tree's own coordinates, `vTreeM`) carried on
   to the pictures while they are magnified, or a spray of the atlas read again at a leaf's
   scale (one read more of the same sampler: count it, and it needs a governor step).
3. **A sharper picture**, if 1 and 2 are not enough: what the 256 x 512 cells hold (are they
   drawn at their full size, with mip levels made off the GPU that keep the cut; is the tone
   written into them already soft?). A larger atlas is the last resort: it is 4096 x 2048
   today, three bytes a texel, on a phone that has it beside everything else; say what a
   doubling would cost in memory and in upload time before making one.
4. Only if all three fail: the near meshes drawn further out on a sharp screen. They are cut
   foliage and cost layers of cut-out pixels (5.6 layers a pixel at a low view over a wood
   already: `node scripts/overdraw.mjs --part trees`); four times the trees is not a change
   to make without the phone's word. Say what it would cost and leave it to me.

## Rules that bite here

- **One answer for a tree's season on all its makes**: the bare trees, the blossom (petals by
  the atlas's blue, flower by flower), the thinning clump by clump (`treeThinned` takes
  `cut.g` and `lodC`: do not change what it is given). `node scripts/season-test.mjs`,
  `node scripts/trees-motion-test.mjs`, `node scripts/tree-solid-test.mjs`.
- **At 240 m the far forest takes over** (`farForest.js` reads the same atlas and lights by
  its corners; `trees.js` gives way to that from 180 m on): the two sides of the line must
  stay alike. At the reference size nothing is magnified there; at the phone's density a tree
  240 m off is 150 pixels tall, under the picture's size: your change should have faded out
  well before the line. Show it.
- **Nothing may crawl**: a cut edge on a magnified picture moves with the tree, not with the
  eye, but an edge one pixel wide can sparkle where the picture is minified (hence "none where
  a texel is under a pixel"). `npm run stability -- --only haven_wood_160` (three frames one
  step apart, 160 m over this wood) before and after; a case nearer the wood at `fov=21` if
  you can make one settle.
- The crown top pictures (`CROWNS`, looked down on) and the solid makes carry tones of their
  own; from above a tree's top and its side must still be one tree.
- A phone's shader has 16 textures and its own word list (`patch`, `sample`, `filter`, ...
  are reserved); no backtick inside a GLSL comment. `./scripts/build-check.sh`, then
  `npm run smoke -- --no-bench --out <scratch>` on a frozen build after any shader edit.
- Every cost added gets a step in the governor (`src/perf/governor.js`) and a row in the
  benchmark's cost test (`src/perf/benchmark.js`); what costs nothing more needs none. A
  `debug=` switch that puts the old picture back, so that a pair comes from one page load
  (`scripts/sky-probe.mjs --try` loads a view once and pictures it under each switch; or
  `scripts/grass-cull-pair.mjs --set`).
- One headless browser at a time; pictures from a frozen build (`--distdir`), never from the
  working tree; long runs detached and as steps that write a line to a log. A ground-level
  picture of a wood can take twenty minutes and more: check a new build first at a small size.
- `scripts/tree-preview.mjs` draws every make without a browser in seconds, by a copy of the
  look in JavaScript: good for the atlas and the shapes, but what you change is the shader's
  own text, and only the browser shows it.

## Pictures to hand back

Each pair from one head, the old half by the switch:

- the view above (55 m over the wood, `fov=21`): the first pair, **early, with the first
  working version of point 1**, before anything else;
- the same place looking level at the wood's edge from the ground or a few metres up (trees 60
  to 150 m off, side on; find the spot with `scripts/find-tree.mjs` and `scripts/wood-sketch.mjs`;
  say the query), `fov=21`;
- cherries in flower and a bare stand at `fov=21` (both are in
  `shot=ledge&lat=-58.68&lon=26.99&alt=620&heading=150&pitch=-50&t=5`, the view of
  `docs/shots/join-2026-11-29/cherries_90m_fee701a.png` and `bare_eae23ba.png`: 90 m over the
  same wood): petals and twigs must not be banded into leaves;
- at the reference size through the game's own lens: the opening view (`shot=ledge`) and the
  wood from 160 m (`shot=ledge&lat=-58.68&lon=26.99&alt=690&heading=150&pitch=-45&t=5`): the
  count of pixels that differ (it should be next to none);
- the motion numbers.

End a turn with a one-line hand-back (the commit, your context's state) after every pair and
at least every hour and a half: my notes reach you only then unless marked to join a running
turn. Merge `origin/ccr-aa39490a-qiw63x` before every push. When all is done:
`FOLIAGE-DONE` with the report's list of behaviour changes and of what is not done.
