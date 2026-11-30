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
  the three slices behind the surface's (900 m, 3 km and 7.5 km to the reach, a third again the
  steps in each, where four were), each laid as a sheet at its distance with the part of the
  surface that lies in its distances laid after it; with no deck, cell or rain within reach they
  are empty and the surface is laid once. A ray of those slices asks the field first whether
  any sheet lies on it (a look every 1.5 km, the field's own texel) and is not marched if none
  does: most rays cross the layer and meet no sheet. **Four forms were tried and thrown out, all
  caught by the front's view** (one of the four that must keep their look): (a) the rain of the
  whole stretch laid as one sheet at 900 m: rain from behind a ridge veiled the ridge; (b) a
  deck found as a surface: a plate with ruler edges, since a sheet's outline is the weather
  field's (1.5 km a texel) and not the noise's; (c) two slices for the three: a slice is laid
  where it begins, and one from 4 km to the reach put a front's rain over every mountain in it
  (the three had the same fault, smaller: the section on the front's view below);
  (d) the march's steps all put inside the sheet the looks had found: a thin deck was then as
  solid as its rule says, and a front's low decks, which the march's long steps have always half
  stepped over, hid the mountains. The part of a heap that stands inside a deck is the deck's to
  show (the surface is not laid there).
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
  with a faint wool left in it.** A deck cannot be the surface, nor be marched more finely
  without changing every deck there is (above: (b) and (d)).
- **A heap's underside has a light rim** (`HULL.RIM`): a flat base is the darkest tone, and from
  1 km a deck's edge overhead was one flat plate. Where the hull is low in the heap and near the
  heap's own outline the tone is lifted: lobes of the Sun's tone round a dark middle.

### The front's view: a slice of the sheets is laid where its cloud stands

`shot=front` is the one view that does NOT keep its picture to the pixel, and I think it should
not: `keep_front_before.png` (the march as it was), `keep_front_flat.png` (the surface, the
sheets laid as before), `keep_front_after.png` (now).

- **What was seen.** With the surface on, a dark flat-topped mass stood where the old picture
  had sky beside a pointed peak, and a veil with a ruler's edge lay over the far mountains.
- **Three guesses, each mended, none the cause** (the mends stand, each is right in itself and
  has its check): a heap behind a deck of its own slice drawn over the deck (the search now adds
  up the sheet it passes on its way to the hull and the heap keeps what that leaves:
  `--break veil`); the clean cut's summary counting the surface's tile by the ramp it holds and
  not by what is drawn of it; the tone of a heap's base under a deck.
- **What told**: the small picture's own numbers, read slice by slice at the mass in both forms
  in one page load. The same cloud, the same colour, solid in both. The difference was WHERE its
  sheet was laid, and the picture that was wrong was the old one: **the dark mass is a ridge**,
  2.4 to 3 km off. The cloud behind it begins 2.7 km and more from the eye; the old march's slice
  from 2.4 to 5 km was laid flat at 2.4 km, over the ridge. A slice is one picture laid at one
  distance: all its cloud over all the ground beyond where it begins. Four slices hid one ridge
  that way; three (a slice was given to the surface) hid none of that one and put a deck and its
  rain 12 km off over the mountains 8 km off instead (the veil with the ruler's edge).
- **The cure** (`sheetStand`, sky/heapHull.js; `SHEET_BENT_VERT`, cloudVolume.js): each of the
  three slices is laid as a sheet BENT to where its cloud stands. At each corner of a grid over
  the view (65 x 33) the field is asked along the line of sight, eight looks through the slice:
  each look takes of the line of sight what the deck's body there (and the rain under a base)
  hides, and the sheet stands at the mean place of what is seen: a solid deck where it begins, a
  veil at its middle; then the nearest storm cell's chord, as the far slices have it. Nothing in
  the rule switches, so the distance moves smoothly with the eye (its first form took the first
  look whose sum passed a mark and jumped three looks' lengths in five metres of flight where a
  near veil thinned; a check holds it now: `--break jump`). So a ridge in front of a deck hides it and a deck in front of a ridge is over it, to a
  look's length (260 m to 1 km), where it was to a slice's (2 to 8.5 km). Work at the grid's
  corners only (some 2 100 corners a sheet, up to 16 reads of the field's maps each, three sheets
  and only while a deck, cell or rain is within reach); the pixels do what they did, and the
  sheet keeps its early depth test. `__app.cloudVolume.bent = false` lays them flat as before.
- **What it changes elsewhere**: any view with ground standing inside a deck's slice. Mountain
  tops over a deck seen from the air were under the deck wherever the deck's slice began nearer
  than they stood. The storm, the mist and the opening hour are pictured again below.

### The pictures (`docs/shots/heaps-air/`, all at 880x412, dsf 1.25; each pair one page load)

| view | before | after |
|---|---|---|
| `shot=air3k` (noon, among the heaps) | `air3k_before.png` | `air3k_after.png` |
| `shot=ledge&alt=4513` (the opening hour) | `open3k_before.png` | `open3k_after.png` |
| `shot=air1k` (a heap's base overhead) | `air1k_before.png` | `air1k_after.png` |
| `shot=storm` (must keep its look) | `keep_storm_before.png` | `keep_storm_after.png` |
| `shot=mist` (must keep its look) | `keep_mist_before.png` | `keep_mist_after.png` |
| `shot=front` (changed, see above; `keep_front_flat.png`: the sheets laid flat) | `keep_front_before.png` | `keep_front_after.png` |
| `shot=ledge` (must keep its look) | `keep_ledge_before.png` | `keep_ledge_after.png` |
| `shot=air3k&debug=floor` | `air3k_floor_before.png` | `air3k_floor_after.png` |

The "after" pictures (and the "before" of the views that must keep their look) are of the last
build of this work, 0b1faca, before the owner's branch was merged in again (trees and woods; no
file of the sky's).
The three "before" pictures of the first rows are of the march untouched (builds made before
any tone was changed); the "before" of the others is the same page with
`__app.cloudVolume.hull = false`.

- **The noon view**: two tones with a clean line, bulges in the outline, no weave.
- **The opening hour**: the deck glows cream against the blue, its shade side cool; still the
  march's soft edge and a faint wool, the mist on the lakes as it was.
- **From 1 km**: the base overhead is lilac with lobes of light at its rim, where it was one
  soft cotton slab; the heaps beyond are cut clean.
- **Storm, mist, ledge**: as they were (the tower and its anvil to the pixel, the low
  heaps before the tower are the surface's; the mist on its lake and the opening view pixel for
  pixel but for the wind in the grass). Taken again after the sheets were bent.
- **Front**: the ridges stand in front of the deck and its rain, layer behind layer (above).
- **With every saving on, the surface is not in the picture**: the governor's last cloud step
  (`cloud-volume`) hands the layer's own cloud to the far shell, as before, and the far shell
  under `cloud-far` draws its heaps as flat shapes at one height, as before. So the floor's
  pictures are the same before and after. **A proposal, not done (the governor is not mine to
  change)**: the surface is one tile and some 60 reads a line; the last cloud step could keep it
  and drop only the march of the first 900 m and of the sheets. A phone at its floor would then
  have heaps with form instead of plates.

### By count (`scripts/heap-count.mjs`: the march compiled to count, in the real game at `shot=air3k`)

| at `shot=air3k`, a line of sight on average | steps | texture reads | passes over the main picture |
|---|---|---|---|
| the march as it was (every ray twice) | about 76 | about 189 | 6 |
| the march, its double steps mended | 38.2 | 94.3 | 6 |
| **the heaps as a surface** | 33.7 | 106.2 | 8 here (3 to 8 by the weather, below) |

The surface reads an eighth more than the mended march and 44 % less than the march as it was.

- The surface's own tile: 19 steps and 60 reads a line of sight on average (29 % of the lines
  end on cloud), where the three slices of the march it replaces made 7 steps each and 47 reads
  between them once mended (and twice that before).
- **Passes over the main picture: NOT yet "no more" in wet weather, and I say so plainly.** The
  march lays 6 sheets whatever the weather. The surface lays its own, the two slices of the
  first 900 m, and for each of the three slices behind it that a deck, a storm cell or rain can
  stand in, that slice's sheet and the part of the surface in its distances after it: **3 on a
  fair day, 4 to 7 with one or two such slices, 8 with all three.** The noon view has all three
  (light rain falls from a deck within 5 km of the eye): 8 against 6. The two more are passes
  that read the small picture and throw the pixel away, no shading; whether they cost anything
  is the phone's to say (the benchmark's row `heaps-march`). If they do, the cure is known and
  not done: lay the three sheets first and the surface once, each of its pixels reading the
  sheets that stand in front of it and laying `F*ha + (1 - Fa)*h` over what is there (F the
  sheets in front, h the heap): exact, 6 passes, three more reads a pixel of heap.
- **A slice of the sheets that no sheet can stand in is neither marched nor laid** (the texels of
  the field's maps within reach, each by the nearest and farthest its slab can be from the eye:
  `hullBoundsJS`'s rings; all three count while a storm cell or rain is within reach), and the
  part of the surface that lay in its distances is laid with the next slice's. Before this the
  count failed its own rule at the noon view: one faint sheet somewhere within reach had all
  three slices and three parts of the surface laid. Three things were counting for all three
  slices and now count only for those they can reach: a faint sheet anywhere within reach, a
  raining storm cell anywhere within 200 km, a deck's rain anywhere within reach. And standing
  still the place was asked once, before the field's snapshots had arrived, and never again:
  the march's bounds were the 25 looks' and not the texels' in every picture taken from a
  bookmark (asked again now until the snapshots are at hand).
- What it does NOT show: the phone. The benchmark's cost test has the row `heaps-march` for
  that; the first form of this work would have read more than the mended march and this count
  is what said so, three times, until it did not.

### In motion (`scripts/stability.mjs`, three frames a step apart at each station)

- **Into a heap** (`haven_heap_into`, new: a heap's face on the line of flight; five stations
  550 m apart, from 2 km outside it to out through its far side; `into_a_heap_five_stations.png`):

  | station | pixels that change | flicker | largest change |
  |---|---|---|---|
  | 0, outside: the surface | 0.51 % | 0.006 % | 92/255 |
  | 1, its face filling the lower view: the march of the first 900 m | 0.18 % | 0 % | 79/255 |
  | 2, entering it | 0 % | 0 % | 14/255 |
  | 3, inside | 0 % | 0 % | 3/255 |
  | 4, out through it, heaps ahead | 1.29 % | 0.048 % | 110/255 |

  Nothing pops where the surface gives way to the march: the face keeps its tone (the march
  takes the hull's), and only its edge goes from cut to soft.
- **Level flight among the heaps** (`haven_heaps_air`, 2 m a frame at 4.5 km): 0.17, 0.18 and
  0.26 % of the pixels change from frame to frame and 0.002, 0.004 and 0.006 % flicker: no
  crawl on a heap's face.
- **Not looked at in motion: a deck being flown along, and the bent sheets.** A bent sheet's
  corners are asked afresh every frame from the field (smooth over 1.5 km), so its distance moves
  smoothly with the eye; where it could show is a ridge's skyline against a deck a look's length
  behind it. I have no strip of it: the front's view from the ground takes this machine twenty
  minutes a frame. A walk along that view on the phone would say.

### After the owner session's notes of the 29th (read late: all eight arrived at once)

- **The spires on the heaps' tops** (`shot=ledge&alt=3500&heading=250&pitch=-6&t=4`;
  before: the land helper's `docs/shots/land-water/pair_mtn2km_noon.jpg`; now: `spires_after.png`). Found in
  the Node sketch in two seconds (`node scripts/heap-sketch.mjs --alt 3500 --heading 250 --pitch -6`),
  and measured there along a level and a plumb line through one. **What makes them**: the rule
  takes the height of a heap's top from the noise through a short ramp (0.32 of the noise for
  the whole rise of the dome). At full cover a heap is 3 km deep: a tenth of the noise is 600 m
  of height, and the fine reading changes by that in a hundred metres across. The march drew
  the same as soft fuzz; a surface draws it solid: pinnacles. Two wrong guesses first (a faint
  thick sheet stretching the heaps: true elsewhere and mended, a heap is now read by its own
  depth, `skyHeapYK`; things thin along the line of sight: they are thin ACROSS it).
  **The cure, in the surface's own rule** (`HULL.TOP_REF`, `hullTopK`): the top's height from
  the coarse reading alone, its rise spread over more of the noise the deeper the heap. What is
  left: a few low horns where the coarse reading peaks (it is read between texels 210 m apart:
  tents), a fifth of the spires' height. Spread wider still (600 m) they go and the noon view's
  heaps go flat as lenses; 1 000 m is the middle.
- **A heap reads as a heap** (the third note): the tone and the underside go by the height
  against the heap's OWN top (`HULL.TOP_TONE`), not by the height in the depth the cover
  allows: a low heap was shade all over, a lilac blot, and the shade sat as patches in the
  middle of a top. Now: tops lit, the side away from the Sun and the underside lilac
  (`air3k_after.png`).
- **The near march differs from the surface in these two things** (the top's height, the tone's
  height): within 900 m a deep heap still has the rule's own top. That goes with the next item.
- **NOT DONE: the cloud within 900 m in the hull's two tones and clean cut** (`shot=air1k`: the
  grey slab over the top third). The march's first hit already takes the hull's tone; what is
  missing is the clean cut and the solid face. The way I would do it: the surface's tile from
  300 m (HULL.NEAR is one number; the search's steps are by pixels, so it holds nearer), the
  two near slices kept for the eye inside a cloud only (the hull's alpha falling to nothing
  over the last 300 m, the march's rising). Not started: my context is nearly spent.

### What is not done, and what I would do next

- **Earth's two rules** (the review's last finding): needs the owner session's word on which
  side gives way, and pictures of Earth (no tile mirror on this machine).
- **The floor** (above): the last cloud step could keep the surface.
- **The first 900 m are still the march**, with its varied starts: the weave is still there on
  a cloud one is about to fly into. The same cure as the decks' (all the steps inside the cloud,
  between the entry found by halvings and a set depth behind it) would take most of it out.
- **A deck's top has one tone**: lit all over, as the middle cloud above it is. Shade in the
  hollows of its rolled top under a low Sun would need a shorter look toward the Sun than a
  heap's 220 m.
- **The far shell beyond the reach** draws a deep deck as a shell at one height: where a deck
  4 km deep crosses the reach its upper part ends on a circle 16 km round the traveller (seen in
  the front's view from the air, not from the ground). It did so before; the bounds from every
  texel (the march no longer cut flat) make it plainer.
- Near storm towers (within the reach) are marched as they were, two slices for four with half
  again the steps: I have no picture of a tower 5 to 12 km off that tells anything (the one I
  took stood inside a cloud).

### Checks

- `node scripts/heap-hull-test.mjs` (new, in `all-node-checks.sh`; 4 s): the shader's own text
  for a line of sight against its JS twin (tone within 0.016, distance within 2 m); 240 lines
  that go well inside a heap: 2 not drawn, none found late, and none of 1 435 clear lines
  drawn; **a place on a heap seen from two eyes some hundreds of metres apart is the same tone**
  (`--break eye`: a tone that takes the line of sight into account, fails); the bounds; whole
  steps; the streaks.
- The same script: **a slice whose cloud begins well inside it is laid there** (91 such stretches
  under the front: 6 over two looks too near, none too far; `--break bent`, laid flat: all 91),
  the bent sheet's GLSL against its twin, and **a heap behind a deck is veiled by it**
  (`--break veil`); a bent sheet's distance moves smoothly with the eye (`--break jump`); a slice
  the rings call empty holds no sheet (`--break rings`).
- `scripts/heap-sketch.mjs`: the surface from any place in 2 seconds, with the steps and reads a
  line took (`--check`: against a march in 10 m steps).
- On the last build: `./scripts/all-node-checks.sh` none failed; `npm run smoke -- --no-bench`
  passed (60 shaders, the most textures in one 15 of 16); `scripts/heap-count.mjs` within its count.
- `cloud-volume-test` and `fog-sheet-test` were run by nothing: both are in
  `all-node-checks.sh` now.
