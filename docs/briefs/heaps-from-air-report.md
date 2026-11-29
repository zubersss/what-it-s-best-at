# The heaps seen from the air: report (branch `ccr-aa39490a-sky-air`)

For `docs/briefs/heaps-from-air.md` and `heaps-from-air-2.md`. Newest note last.

## First hand-back (2026-11-29): why one tone, why soft and grainy; the first pair

Asked of the real game at `shot=air3k`, one page load with a switch tried each time
(`scripts/sky-probe.mjs`, the march's own shader text changed in the page):
`docs/shots/heaps-air/why_now_noair_firststep.png` is the view as it is, with the air between
taken out, and with the first step in cloud made solid (no adding up along the line of sight).

1. **One tone: the split is asked INSIDE the mass, where it has no answer.** The march's tone is
   "is there less cloud 280 m toward the Sun than here" plus the height in the heap. Its steps
   are 370 m and more long and start at a different depth in every pixel: the step that takes
   the pixel lands some way inside the heap, where the cloud here and the cloud toward the Sun
   are both solid. Their difference is nought, and only the height is left: tops light, feet
   in shade. From above one sees tops. The Sun was 40 degrees up.
2. **It is not the air and not the adding up.** With the air out the picture is the same; with
   the first step solid (nothing averaged along the line) the smudges are a little darker and
   the heap is still one tone. Nor the exposure: the heap sits at 225/215/205 of 255, under
   white.
3. **Grainy: the depth the step lands at is the grain.** A different depth in every pixel is a
   different place in the heap, so a different tone and a different edge; the pattern of the
   starts shows through as the weave.
4. **Soft: three smoothings and a small picture.** A quarter of the view each way, then the
   mean of four looks to hide the grain, then the edge cut from a second mean of five: every
   outline is a blur some eight pixels of the screen wide, and no bulge smaller than that
   survives.
5. So the brief's design is the cure for both: at the place where the line of sight ENTERS the
   cloud the question has an answer (toward the Sun there is cloud or there is none), and with
   no start to vary there is no grain to smooth.

### What is built so far (a first working version)

- `src/sky/heapHull.js`: the rule. The cloud's own rule says by how much a place falls short
  of being cloud; a step is as long as that allows (short where a line grazes a heap, long in
  clear air), then five halvings between the last clear step and the first in cloud. The tone
  there: the cloud 220 m away from the Sun against the cloud 220 m toward it (which way the
  hull faces, and whether a neighbouring bulge stands in the light), with a smaller share for
  the height in the heap. Numbers, JS twins and the GLSL made from one table (`HULL`).
- `scripts/heap-sketch.mjs`: the surface drawn without a browser in 2 seconds from any place
  (`--check`: against a march in 10 m steps, how many lines of sight miss their cloud).
- `src/sky/cloudVolume.js`: beyond 900 m the layer's cloud is that surface, in ONE slice of the
  small picture (900 m to the reach) where four were marched; nearer, and for the storm cells,
  the march as it was. `?debug=heapsmarch` (or `__app.cloudVolume.hull = false`) puts the old
  march back.

### The first pair (one page load, the switch thrown between the two pictures)

`docs/shots/heaps-air/v1_air3k_before.png` (the march) and `v1_air3k_after.png` (the surface,
its colour still baked into the small picture and smoothed: two tones and no weave, but soft).

## Second note: the surface cut clean (the form that stands)

### What a heap beyond 900 m is now

- **One slice of the small picture, 900 m to the reach, holds no colour.** For each line of
  sight it holds where a HEAP was entered: how far inside the heap's outline the line passes
  (a ramp three small pixels wide), which way the hull faces there against the Sun (before the
  turn between the two tones), how high in the heap, how far from the eye.
- **The edge and the turn are cut when it is laid, at the screen's own pixels**
  (`HULL_LAY` in `cloudVolume.js`): read between the small picture's pixels each of those is a
  ramp, and a ramp's cut is a clean curve (as a letter is cut from a small picture of distances).
  The place is lit there by the same tones the march uses (`CLOUD_TONE_GLSL` in `cloudLook.js`:
  one text for both, where there were two copies of the formula), seen through the air to it, and
  **laid at its own depth**: a ridge in front of a heap hides it and a heap in front of a ridge is
  over it (the four slices' sheets stood at 900 m, 2.4, 5 and 9 km whatever was in them).
- **The tone** (`heapHull.js`): how solid the cloud is 220 m away from the Sun, less how solid
  220 m toward it (the side turned to the Sun, and a bulge standing in a neighbour's light),
  with half as much again for the height in the heap. Asked at the hull, never inside.
- **How the hull is found**: steps as long as the cloud's own rule allows. From a place that is
  not cloud: could there be cloud d metres on, were the two readings of the noise to rise as fast
  as they can (measured over 40 000 pairs of places: one unit in 912 m and in 1 630 m at the
  99th hundredth)? Asked by arithmetic at 45 m and doubled; no shorter than the edge's own ramp
  (a wisp thinner than the ramp is not drawn, so need not be found); then five halvings between
  the last clear step and the first in cloud. No start varies from pixel to pixel: no grain.
  **Three guesses at the step's length went wrong before this one** (a step by the cloud's
  shortfall at the place stepped over heaps from above: the rule has no cloud over a dome
  whatever stands beside it); the check below is what told them apart.
- **Within 900 m the march stays** (one flies into the cloud), and takes the HULL'S tone: where a
  marched ray first steps into a heap, the place it entered is found by the same halvings and
  asked the same question, so a heap does not change its two tones as it comes within 900 m.
- **The surface is the heaps' alone. Decks, storm cells and rain are marched as they were**, in
  the three slices behind the surface's (900 m, 2.4 km and 6 km to the reach, where four were),
  each laid as a sheet at its distance with the part of the surface that lies in its distances
  laid after it; with no deck, cell or rain within reach those three are empty and the surface is
  laid once. Two forms were tried and thrown out, both caught by the front's view (one of the
  four that must keep their look): (a) the rain of the whole stretch laid as one sheet at 900 m:
  rain from behind a ridge veiled the ridge; (b) a deck found as a surface: a plate with ruler
  edges, since a sheet's outline is the weather field's (1.5 km a texel) and not the noise's. The
  part of a heap that stands inside a deck is the deck's to show (the surface is not laid there).
- No new pass and no new target: the surface's tile goes through the pass that smooths the
  marched slices, at half its reach (a flat top seen edge on was cut as a stair without it).
- The governor: `cloud-steps` thins the surface's search (30 steps for 48) as it thins the
  march; `cloud-volume` and the rest are as they were. The benchmark's cost test has a row
  `heaps-march` ("... marched as before instead of found as a surface (what it adds)").

### The review's Part 2 (`sky-review.md`, made at dfbf8c1), finding by finding on this head

| finding | on this head | what was done | the check |
|---|---|---|---|
| rain shafts only on rays that cross a hull | **no longer holds** (the shafts are looked for over every cell before a slice is given up; `cloud-volume-test` pins it) | nothing | - |
| **the march's top bound cuts the tallest heaps flat, at a height that moves as one flies** | **held**: 92 of 60 000 places stood over the bound, by up to 670 m | the bounds are from EVERY texel of the two snapshots the maps are blended from (`hullBoundsJS`: nothing the maps hold within reach is higher than the highest texel's top); the far shell keeps its own mean height (the looks', as before), and decides "seen from below or from above" pixel by pixel instead of once for the whole shell | `heap-hull-test` 4 (`--break looks`: the old bound, fails) |
| fractional step counts on rays that cross a cell | **held** (the sum of a stretch's steps was up to 50 % over the stretch) | whole counts (`marchSteps`) | `heap-hull-test` 5 (`--break steps`) |
| above the ceiling (30 km) every tower goes in one frame, the shells keep holes | **held** | above the ceiling the cells alone are still marched while one is packed for the shaders; the shells cut a hole only for a tower the march draws this frame (`uCellCut`) | `cloud-volume-test` (`--break ceiling`) |
| the fog sheet's anchor never moves radially | **half held**: its axes are the anchor's own since the mist work, but the anchor stayed at the traveller's first height (from space: a sheet 3 km wide) and was never set anew after a jump or on a new world | the anchor stands on the ground's sphere; set anew after a jump of 32 steps and by `reset()` at `setWorld` | `fog-sheet-test` (`--break high`, `--break nojump`) |
| the shafts' streaks along the low pattern's third axis, read at a place that moves with the eye | **held** (100 m up moved the reading 0.23 of a period, 100 m sideways 0.36: hardly a streak, and leaning 40 degrees) | read where the line of sight crosses a set height under the base, stretched down the place's own vertical (`shaftStreakQ`) | `heap-hull-test` 6 (`--break streak`) |
| the lenses asked of the model every frame | **no longer holds**: asked again only when the clock has moved on (`LENS_EVERY`) | nothing (their appearing at full strength is not looked at) | - |
| Earth: the near volume cuts heaps by another rule than its far shell | **holds, NOT mended** | the volume cuts Earth's heaps at the cover itself with the lobes eating the edge (`skyPlainAt`); the shell and the shade cut at `skyCarve(cover)` with the lobes added to the noise (`cloudHeap`). One of the two must change and either changes how Earth's clouds look: that needs pictures of Earth, and this machine has no mirror of Earth's map tiles. Say which side is to give way and it is an hour's work with a parity check in `sky-system-test` | - |

### Found on the way, by the shader's own count: every ray was marched twice

`scripts/heap-count.mjs` compiles the march to count its steps and texture reads on the real
rays of a view. Its first run said **14 steps in a slice whose count is 7**. With no storm cell
on a ray the march's three stretches (the layer up to the cell, the cell, the layer after it)
had the cell's end at minus infinity, so "the layer after the cell" was the whole ray again:
every ray that crossed no storm, nearly every ray there is, marched its cloud twice over the
same places. Twice the march's cost for as long as the cells have been in it, and the layer's
cloud was twice as solid as on a ray that did cross a cell (a seam round every tower). Mended
(`heap-hull-test`, `--break twice`): one march, and the cloud keeps the solidity it has been
seen with (`LAYER_TWICE`). **The review's Part 2 did not have this one.**

### The look: three things beside the surface itself

- **A heap's shade side under a low Sun** gives up the Sun's own colour for its grey before the
  lilac (`SHADE_COOL`, in the shared tones and the far shell alike): the shade was the Sun's
  orange dulled to brown. At noon the Sun is white and nothing changes.
- **A deck's own top is lit.** The opening hour's "dull grey-brown blur" is not a heap: the
  field holds no heap cover within 30 km at that hour, it is a deck (a sheet), and decks are
  still marched. But its tone counted the cloud over a place to the top of the LAYER, of which a
  sheet fills only its share: so a deck looked down on was as grey on top as underneath. From
  the upper part of the sheet's own depth the count now goes to nought (`DECK_TOP0/1`, in the
  shared tones); its lower half, and all one sees of it from below, are as they were. And the
  top's light is taken at the height where the line of sight ENTERED the deck (found by halvings
  from the first step in it, `cloudEntry`), not at each step's own height: a march's steps land
  at a different depth in every pixel, and lit by that the top showed the weave five times as
  strongly as the grey slab had. **So that view glows now; it is still the march: soft-edged,
  with a faint wool left in it.** A deck cannot be the surface (above).
- **A heap's underside has a light rim** (`HULL.RIM`): a flat base is the darkest tone, and from
  1 km a deck's edge overhead was one flat plate. Where the hull is low in the heap and near the
  heap's own outline the tone is lifted: lobes of the Sun's tone round a dark middle.

### Checks

- `node scripts/heap-hull-test.mjs` (new, in `all-node-checks.sh`; 4 s): the shader's own text
  for a line of sight against its JS twin (tone within 0.016, distance within 2 m); 240 lines
  that go well inside a heap: 2 not drawn, none found late, and none of 1 435 clear lines
  drawn; **a place on a heap seen from two eyes some hundreds of metres apart is the same tone**
  (`--break eye`: a tone that takes the line of sight into account, fails); the bounds; whole
  steps; the streaks.
- `scripts/heap-sketch.mjs`: the surface from any place in 2 seconds, with the steps and reads a
  line took (`--check`: against a march in 10 m steps).
- `cloud-volume-test` and `fog-sheet-test` were run by nothing: both are in
  `all-node-checks.sh` now.
