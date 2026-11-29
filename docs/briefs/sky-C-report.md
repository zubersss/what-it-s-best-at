# Report C: cloud shadows and the light under them

*Package C of `docs/briefs/clouds-weather-plan.md`, brief `docs/briefs/sky-C-shade.md`. Branch:
`ccr-aa39490a-sky-C-shade`.*

## What was built

**One cloud-shade atlas fixed to the world (`src/sky/cloudShade.js`), read by everything that is
lit.** It takes the place of the trees' shade map (`src/life/treeShade.js`, now four lines that
hand on its names), of the ground's own per-pixel cloud rule, and of the far rocks' own reads.

- **The atlas**: one RGBA8 texture 1024 x 768 (3 MB), three windows in it.
  - the **world window**, 1024 x 512 in latitude and longitude (1.53 km a texel on Haven), a
    sixteenth of its rows a frame (whole above x60 of the clock, and in a picture);
  - the **near window**, 256 x 256 at 55 m (14 km across), drawn whole every frame;
  - the **middle window**, 256 x 256 at 220 m (56 km across), drawn whole every frame.
  - Each texel is a point on the sphere R + 2 500 m. Channels: **R** the raw shade of the low
    cloud along the ray toward the Sun (the value whose crisp curve is the share of the Sun
    taken: readers apply the curve, so an edge stays sharp although the map is coarse), **G** the
    Sun through the mid and high layers, **B** the sky's light left, **A** the top of the low
    cloud along that ray (so a peak above a deck or above fog keeps its sunlight).
  - Where a world's weather is made by rule (the field) the channels are the shared rule's
    `skyShade()`, with **fog** from field C (an optical depth along the ray) and the **exact
    chord of every storm tower** the ray crosses (`cellLight`, with a cheap reject first, so a
    cell costs nothing where its shadow cannot fall). Where there is no field yet they are the
    rule the game draws with (the day's cloud map and the heaps carved from the noise), so every
    world looks as it did. One writer either way.
- **The cloud layer the shade is cast from, held still against the world.** The layer the game
  draws stands `base` metres over "the country", and the country is the elevation averaged over
  a few kilometres round *the traveller* (`cloudVolume.setGround`): it moved as the traveller
  did, by 25 to 51 m per 100 m flown, and every shadow slid over the land with it. The atlas
  latches that radius at a world's first frame and holds it (`shadeLayer`). Measured in the
  test: with the layer taken afresh every frame the shade at a fixed ground point moves **0.32**
  over a 2 km walk (the map as it was moved 0.39; the atlas moves 0.0000). The cost is that
  where the country is far higher or lower than it is where the world opened, a cloud and its
  shadow are not over one another; the field's per-place base (package A) ends that, and where
  there is a field this radius is not used at all.
- **The lattice.** The two windows lie on one tangent frame, anchored at a fixed world point,
  kept until the traveller is 2 km from it, and each window's first texel snapped to that
  frame's own lattice. A fixed place therefore keeps the very same texel however the traveller
  moves, and reads the very same byte.
  - **Two departures from the plan, both measured.** (a) *One* frame serves both windows, where
    the plan had two anchors 20 km and 80 km apart: a second anchor 80 km away would stretch the
    middle window's lattice by 2.5 % at a re-anchor (the `x D / R` term a small world shows),
    where one anchor held for 2 km stretches both by about 0.03 %. (b) The anchor is held for
    2 km, not 10-20 km, and at a re-anchor **the axes and the lattice's phase are carried over**
    (the new lattice is laid through the world point the old one held under the traveller).
    Without the carry-over a re-anchor turned the whole lattice by the meridians' convergence
    (3.5 degrees over 11 km at latitude 54) and slid shadow edges by a texel and more; with it a
    re-anchor moves the grid by 0.07 texels (near) and 0.23 texels (middle), and the shade at a
    fixed place by 0.005 at the 95th of 600 places.
- **The readers.** `cloudShadeLight(rel)` gives the share of the Sun's light and of the sky's at
  a place `rel` metres from the camera; `cloudShade(rel)` the Sun's alone, the name the trees,
  the far forest and the far grass already read by (so `trees.js`, `farForest.js`, `grass.js` and
  `treeLod.js` are untouched). One texture read, two inside a window's blend band. It takes the
  Sun's ray to the reference sphere **exactly** (the sphere's own quadratic), where the ground
  slid along a level plane: 699 m out at 2 km over the sphere with the Sun 15 degrees up.
  - the near ground at its vertices (`vCloud.xy`), the far ground per pixel;
  - the far ground's `0.5 x mean-cover` path is gone, and so is the ground's heap rule;
  - the far rocks: one sampler where there were two (`SUN_VERT` is now one line);
  - **the ground's fragment shader: 15 of 16 textures** (`tClouds` and `tCloudNoise` out,
    `tCloudShade` in), its vertex shader at its count (`tCloudShade` and the field's wet map in
    their place).
- **The probe** (`ShadeProbe`): three texels (the traveller - the figure's soles on foot, the
  figure itself in flight -, the camera, and the lander when one is handed over), drawn after the
  atlas into a 3 x 1 target and read back with `readRenderTargetPixelsAsync` as the exposure
  meter's is; read synchronously in a picture, so the figure is shaded in the first frame. Its
  value eases, so the figure never jumps from light to shade. It feeds `G.uWeather.x` and `.y`,
  by which the figure, the near rocks, the lander, the leaves, the dust and the grass within
  30 m are lit: **on a world without Earth's weather maps those were always 1, so they stood in
  full Sun inside a cloud's shadow.**
- **Wet per place**: the ground's vertex shader reads the field's wet map (`cloudWet`) into
  `vCloud.z`, in the place of `uWeather.z`, which was one number for the whole world. Without a
  field it is that number, as before.
- **The savings**: `cloud-shade-coarse` (the near window not drawn; readers take the middle one
  at 220 m, so the shadows stay and the figure stays shaded) and `cloud-shade-rate` (the middle
  window every other frame). Both answer `live` and `has`; `partOut('cloud-shade')` already
  reaches the atlas through `clouds.shadow.x`, which `SkySystem.beforeScene` zeroes for the part
  and for `debug=noclouds`, so no cloud casts a shadow anywhere and nothing is shaded by one.

## Checks (each with its numbers, and how it was seen to fail)

`node scripts/cloud-shade-test.mjs` (90 s, no browser): 16 checks, exit 1 on any failure. It
replays **two** addressings side by side - the atlas's and the trees' shade map as it was - over
a made-up sky with the heaps' own scales in it, and every check is measured for both. The
checks that read "the map as it was fails this" stay in the test for good: they are how each
check was seen to fail, and they go on guarding against a return to a map that follows the
traveller. `--break nosnap | hold | noband | probe` puts one fault in to see its checks fail.

| | check | the atlas | as it was |
| --- | --- | --- | --- |
| 1a | walking 2 km in 1 m steps, the shade at 24 fixed ground points | **0.0000** (<= 1/255), and the lattice under them does not move at all (0 texels) | **0.345** |
| 1b | flying 30 km in 100 m steps, the shade at 40 fixed places, a step at a time | **0.0000** while one window holds it; **0.014** inside a blend band (<= 0.03) | **0.396** a step |
| 2 | a re-anchor (after 3 km of flight) | the grid moves **0.07** texels (near), **0.23** (middle) (<= 0.25); the shade at fixed places **0.005** at the 95th of 600, mean 0.002, worst 0.018 (<= 0.02) | - |
| 2 | a fixed place left behind by the near window, the traveller walking 10 km away 20 m a step | **0.0000** a step (<= 0.03); 0.222 read near, 0.221 from the middle window | - |
| 3 | the texel the reader asks for, 2 km over the sphere with the Sun 15 degrees up | **0.00 m** from the Sun's ray through the place (<= 5 m) | the flat slide: **699 m** |
| 3 | a reader above the low cloud's top | takes only the Sun through the mid and high layers (40/40) | no such channel |
| 4 | the figure's probe against the ground's own texel | **0.0000** at 120 places | the figure was at 1.0 |
| 4 | the ground, a crown 30 m up and a far rock where the sky over them is the same | **0.007** at the 95th of 166, worst 0.012 (<= 0.03); the atlas is within 0.012 of the shade worked out at the place itself | - |
| 4 | the figure inside a cloud's shadow | **0.56 darker** than full Sun on the mean of 120 places | 1.0 everywhere |
| 5 | the reader's GLSL against its JS twin, 200 places out to 120 km | **5.7e-5** | - |
| 6 | the ground, the trees' shade and the far rocks | read the one atlas; none works the cloud rule out again | each worked it out itself |

`--break layer` (the cloud layer taken afresh from the country under the traveller every frame,
as the game's own base was) fails 1a at 0.323 and 1b at 0.059 a step; `--break nosnap` (the
windows not snapped) fails 1a at 0.006 and the lattice check; `--break hold` (the frame's anchor
held for 30 km) fails check 2's lattice shift at 0.67 texels; `--break noband` fails 1b at 0.200
a step; `--break probe` fails check 4 at 0.808.

A crown 30 m up is lit through another part of the cloud (64 m along the Sun's ray at 25
degrees), so check 4 asks what the brief means rather than what it says: where the true shade at
two of the four places is the same, no reader may add a disagreement of its own.

**Also green**: `./scripts/build-check.sh`, `node scripts/sky-system-test.mjs` (79 ok),
`sky-steer-test` (34), `sky-format-test` (47), `sky-cell-test` (31), `governor-sim`,
`far-ground-test`, `shadow-fine-rocks-test`, `far-tree-shade-test`.

**In a real GL** (the first run of any of this through a driver; Haven at a view over open
country, with no switch and with `debug=sky:storm`, `sky:fog`, `noclouds` and `floor`): every
program links, none is over a phone's limits, and the console is clean. The ground's program is
now **15 fragment textures** (of 16) where it was 16, and 13 in its vertex shader; 14 varyings.
The atlas's own two passes and the probe's are made only on a world with clouds, so `npm run
smoke` (which runs on Mars) never compiles them: that is why this check exists.

## Pictures (paths; before and after)

All in `docs/shots/sky/`, 880 x 412 at 1.25, from frozen builds: "before" is step 0's head
(0f9ae70), "after" is this branch.

- `haven_ledge_C-shadows-{before,after}.png`: over the forest plain 18 km from the opening place,
  650 m up, looking away from the Sun. Before (step 0): the day's cloud map and its heaps, a
  shadow's edge across the plain. After (the merged head, A's model always on): the model's sky
  over that country is clear at that moment, so there is no shadow to show. A first `after` of
  this view, taken on this branch before A was merged (the same clouds as `before`), showed the
  very same shadow in the very same place: the atlas changes how the shade is addressed, not what
  it looks like standing still; what it changes is motion, which the tests measure (check 1).
  The `-floor` picture (`?debug=floor`, every saving on, `cloud-shade-coarse` among them) is the
  same view and the same clear sky; `-air2k-after` the opening place from 1 km up.
- `haven_ledge_C-eye-{before,after}.png`: the opening view at the eye. Before: step 0's heaps and
  their shadows on the far hill; after: A's model has a clear sky there at that moment (overcast
  0.15, no cell in reach). The difference is the model's, not the atlas's. The `after` picture
  was saved "not ready after 1 400 s" with an empty wait list (`wait: ''`: the sky, the probe and
  the field were not what it waited on) and 173 frames in 25 minutes: the trees and grass of the
  ledge at software speed.
- **No `shadeedge` picture**: two places found for it took 25 minutes each without settling (one
  turned out to be in a wood), and with A's model merged every place found under step 0's clouds
  is in other weather now. The thing the picture was to show is measured instead, below.

**The figure in the real GL** (`scripts/cloud-shade-probe.mjs`, the atlas read back from the GPU
at the figure's feet against `G.uWeather.x`): on the merged head at the opening view the atlas
gives the Sun's share 1.000 at the figure's texel and the figure is lit by 1.000, within 0.0000;
on step 0 the figure is lit by 1.000 whatever is overhead. The opening view is in sun at that
moment, so this shows the wiring, not a shadow: that the figure takes the shade of its own texel
in a shadow is check 4 (0.56 darker on the mean of 120 places, 0.0000 from the ground's texel).

## Numbers for src/worlds/haven.js

Nothing has to change in `haven.js`. The numbers the atlas works by are in `SHADE`
(`src/sky/cloudShade.js`) and in `SKY_V0` (`src/sky/skyGlsl.js`, B's), not in the world file.
The world's own `clouds.shadow` (0.85) is still how dark a full shadow is, and is still the one
flag that says a cloud casts a shadow at all.

## Cost (headless work counts; the phone decides)

*(to follow)*

## Behaviour changes, for the checkpoint message

- Every cloud shadow is worked out once a frame into one map fixed to the world. **Shadows no
  longer slide over the land as the traveller walks or flies** - that was two faults at once (a
  map of shade that followed the traveller, and the cloud layer's own height, taken from the
  country under the traveller), each worth about 0.35 of full shade over a 2 km walk.
- **The character and the things lit with it - the near rocks, the lander, the leaves, the
  kicked-up dust and the grass within 30 m - are shaded by the clouds now.** On Haven they
  never were: they stood in full Sun inside a cloud's shadow.
- Far ground's cloud shade keeps its shape to the horizon (the old "half the mean cover" blend
  beyond a few kilometres is gone), and shadow edges stay crisp although the map is coarse.
- Where a world's weather is made by rule, how wet the ground is now varies by place (it was one
  number for the whole world, the traveller's own).
- On Earth the figure's cloud shade now comes from the same map the ground is shaded by, in
  place of the weather maps' own value at the traveller.
- Where the country is far higher or lower than it is where the world opened, a cloud and its
  shadow are not exactly over one another (see above; the field ends it).

## Open

- The ground's **sky light** still takes the traveller's own `uWeather.y` (the probe's), not the
  atlas's B channel per place: the shared lighting chunk applies `uWeather.y` to every surface,
  and a second factor would count it twice. The channel is read (it is what the probe hands to
  `uWeather.y`), but land far off under a storm is dimmed by the Sun's share alone until someone
  takes the sky's share through the lighting chunk.
- Fog's top is folded into channel A with the low cloud's top (`max`): where fog and a low deck
  stand over one place, a thing above the fog but under the deck takes the fog's share as well.
- Where there is no field (Earth, or Haven before A), the cloud layer is latched at the world's
  first frame: far from there a cloud and its shadow are not exactly over one another. With A's
  field always on, Haven no longer uses that path.
- **The cost is not measured.** `ground-cost-run.sh --before` against step 0's ground shader did
  not get its turn on this machine's one browser (pictures came first); the counts the plan
  wants (fewer reads at all ten views) remain to be taken, and the phone decides in any case.
  What is known by construction: the ground's far pixels read 1 texture (2 in a window's band)
  where they read the day's map plus up to three noise reads; the near ground reads the atlas at
  its vertices only; the far rocks read 1 texture a vertex where they read the map plus noise;
  the atlas itself is about 163 k texels a frame at 4 to 6 reads each (the plan's 0.3-0.6 ms).

## Settled on this branch, as the owning session asked (sky C)

1. **The probe in the frame order.** `SkySystem`'s constructor holds the shade map's own probe
   (`this.probe = parts.probe ?? this.treeShade.probe ?? stubPart('probe')`), and the shade map
   no longer renders it itself. `beforeScene`'s context carries `lander: this.lander?.position`
   (`app.js`), so the probe's third texel is the lander's (it repeated the traveller's).
2. **`clouds` is gone from the governor's ladder**; `cloud-shade-coarse` is in its place and keeps
   the shadows, coarser. `scripts/governor-sim.mjs` and `scripts/lib/governor-route.mjs` model
   the atlas with the plan's estimate until the phone measures it (Haven's ground views 1.7 ms
   lighter than the tenth results, the ledge 2.2; the coarse step buys 0.5): all its checks pass
   (without that, it failed two: the route at 2.36 MP and 8 savings on in flight).
   `sky-system-test.mjs`'s ladder line changed with it.
3. **The atlas no longer hangs on `haven_clouds_4096.jpg`.** Its strength comes from the field
   where the field is live (`uSkyLow.z`), from the cloud layer only where there is none, and is 0
   with the cloud shade or every cloud left out of the benchmark (`partOut` now reaches the
   atlas: `SkySystem.partOut` hands `cloud-shade` and `clouds-all` to it) or under
   `debug=noclouds`. As far as the shadows go, the map can leave `haven.js`; the far shell
   (`clouds.js`, B's) still turns itself on by it, so that is B's and yours to judge.
4. `cloud-shade-test.mjs` check 7 guards all three, reading the wiring from the files; it fails on
   the head before commit 519e906.
5. **Does any frame of the opening view wait on the probe?** Only boundedly. In a picture the
   probe reads back synchronously in the very frame it is drawn, so it has a value at once;
   `pending` is true only while it has drawn at least one frame and fewer than four and still has
   no value, and it is false whenever no cloud casts a shade. It cannot hold `__shotReady` for
   more than three frames. (One place on Haven, in a wood 1.5 km north-east of the opening view,
   did not settle in 25 minutes; the stats say it was the far rocks and trees streaming, not the
   sky: the opening view itself settles in about seven minutes on this machine.)
6. `scripts/sky-system-test.mjs` check 2 changed in the same commit as the thing it checks: its
   `readers` are the atlas, the shell and the volume; the ground, the trees' shade and the far
   rocks are checked the other way about (they read `tCloudShade`, work no heap out themselves).
