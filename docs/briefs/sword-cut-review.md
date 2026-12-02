# The sword's cut: what the cold review found (2026-12-02), to fix before it ships

Three reviewers read the cut's code (b6dbc50..885a729) cold, without a browser, each finding backed by
a replay in Node that imports the game's own modules. Their replays are in `scripts/review/sword-cut/`
(run each from the repository's root; they print what goes wrong).

Who fixes what (each on a branch of its own made from `ccr-aa39490a-qiw63x` at its head when it starts;
merge that branch in again whenever the main session says it moved):
- **A** (the surfaces and the controls): a fresh session, branch `ccr-aa39490a-cut-fix-a`, report
  `docs/briefs/sword-cut-review-a-report.md`, last message "REVIEW-DONE A".
- **B** (the cut in the clouds): the cut's own builder, on `ccr-aa39490a-sword-cut`, report
  `docs/briefs/sword-cut-review-b-report.md`, "REVIEW-DONE B".
- **C** (the ground and the water): a fresh session, branch `ccr-aa39490a-cut-fix-c`, report
  `docs/briefs/sword-cut-review-c-report.md`, "REVIEW-DONE C".
A and C both work in `terrain/height/deform.js`, in different parts of it (A: the ends of the plane and
cut records, where a place is measured along and across a record; C: `resolveDeform`, the flood, dry
and dug terms): keep each change local to its part, so the two merge cleanly.

For each finding: first a check that fails on today's code (in `scripts/powers-sword-test.mjs`,
`scripts/powers-controls-test.mjs`, `scripts/deform-test.mjs`, `scripts/sword-water-test.mjs`,
`scripts/power-sky-test.mjs` or the damage-map test; the replay can become the check), then the fix,
then break the fix once to see the check fail. Every Node check (`./scripts/all-node-checks.sh`) and
the build check (`./scripts/build-check.sh`) pass before a push; `npm run smoke -- --dist --dsf 0.5
--limit 7000` once at the end. One before/after picture where a finding is seen (`?cast=sword.<n>&...`,
see `docs/briefs/sword-cut.md`), small (`--dsf 0.6`). Rules: `CLAUDE.md`, its lessons.

The owner's words this rests on: "where I cut should be what gets cut", "the cutting should be a bar
that expands in width till I choose to stop no limit but more precision as well and it should cut even
trunks down further if I want", "30 fps constant even when im using abilities".

## A. The surfaces and the controls (reviewer 1; replays qi-footprint, dive2, touch-height, low-blade,
water-marker, marker-ground, trees-in-cost, twice)

1. **Every Qi cast from the air digs a deep pit just past the aim point.** `swordSurface.js:66` (the
   dive, from the hand to P0, half-width up to span/2), cut whole at `sword.js:170`, `217-218`; the
   plane record's ROUND end at P0 (`deform.js:339-343`) carries the dive's falling plane past the aim
   point: the ground there is shaved up to `shave` (50 to 300 m) and its trees cut to nothing, while
   the marker shows the level blade 2 m over the ground. Hand 200 m up, 300 m back: 31 m dug 50 m past
   the aim point, 97 m 150 m past. `node scripts/review/sword-cut/qi-footprint.mjs` (case 1), `dive2.mjs`.
2. **On the phone the blade's height set by the drag is thrown away at let-go, and the same drag swings
   the view 15 degrees.** `touch.js:152-156` sets `input.aimY = 0` in the pointerup handler with
   `virtualUp`; on the release frame `_slot` takes `s.drag = input.aimY` (0) before casting: every
   phone cast is 2 m whatever the reticle said. The drag also adds to `input.dy` (`cameraRig.js:158-162`).
   `touch-height.mjs`. Fix: keep `s.drag` from the last frame the button was down; no vertical drag into
   the look while an ability that sets a height charges.
3. **Round ends: the Qi's sweep and the Cleave's marks cut behind the aim point, round and under the
   flier.** All three rules have round ends: the plane op (`deform.js:339`), the damage map's capsule
   (`damageMap.js:828`), the trees' query capsule (`treePowers.js:244`). With the band uncapped that is a
   half-disc kilometres wide round the player: on foot, a band of 1.7 km cuts a 14 m tree where the
   player stands to 2 m, and one 380 m behind. The Cleave cuts or removes trees in a half-disc of 106 to
   133 m behind its start. Fix: square ends for the sword's records (a flag on the record, so the other
   powers' marks are as they were), in all three rules alike.
4. **With the aim on nothing (sky, horizon) a wedge is dug behind the player; looking straight up, a
   disc of the band's span round the player is cut while the marker shows nothing.** `swordSurface.js:71-75`
   (the plane through the hand tilted by the pitch), `deform.js:339`, the "a and b together" disc in
   `compileDeform`. 20 degrees up: 53 m dug 150 m behind, 144 m 400 m behind. The reticle still says
   "N m up". Fix: with no hit, nothing on the ground behind the hand (square ends, only ahead); refuse a
   record whose ends fall together; no "m up" without a hit.
5. **Over water the marker floats at the water's depth (450 to 640 m over the sea), and on land its hill
   line is judged on ground up to 42 m off.** `fx.js:1400`, `1411` add `waterDepth` to a height that is
   already the water's surface; `fx.js:1380` asks the ground at detail `max(span, range)/60`. Also the
   cast takes one frame more of growth than the last marker (+11 m at 1 km), and the outline is rebuilt
   only every 1 % (50 m stale at 5 km): make the cast use the marker's own last numbers.
   `water-marker.mjs`, `marker-ground.mjs`.
6. **Below 0.5 m the nearest trees vanish whole, with no stump.** `sword.js:230` (`cut <= 0.5` removes):
   from 0.33 m down every thrown tree is taken out. Remove only when the foot is above the plane
   (`cut <= 0`). `low-blade.mjs`.
7. **The wheel also changes the telephoto; steps past the limits are dead; a queued cast drops the set
   height.** `app.js:1423` runs the rig's wheel before the powers; `powers.js:399` sums `s.cut` without
   a limit while `powerDefs.js:115-118` clamps the result (six dead steps back up from the bottom);
   `powers.js:417` casts a queued ability with `size()`, no `cutH`. `low-blade.mjs`.
8. **The trees' query on a cast frame grows with the band's width** (`sword.js:219`, a capsule of radius
   span/2 over every far tile in its ball: 15 tiles at 900 m wide, 65 at 5 km, 121 of 122 at 10 km;
   some 10 to 15 ms in Node at the widest). Limit the query to some 600 m round the line; the damage
   map cuts the rest. `trees-in-cost.mjs`.

## B. The cut in the clouds (reviewer 3; replays cut-close, cut-end-jump, cleave-joint, cleave-delay)

1. **Casting near the cool-down, earlier cuts close in about 6 s, jump first to nearly twice their
   width, and one vanishes in a frame.** `powerSky.js:215-229` (`_add`), `:88-96` (`Handle.end`), `:273`:
   the list holds 6 marks (a Cleave adds 2, a Qi 1 or 2); at 5 the oldest is ended with `end(6)`; at the
   7th the most closed is spliced out in one frame; `end()` shortens `m.life` and `z.hw` uses
   `sstep(0, 0.5 * m.life, age)`, so the gap's whole spread arrives in one frame. Keep the spread on the
   life first asked (`life0`); make room by closing over tens of seconds through U; drop only a mark
   whose U has reached `CUT_UMAX`. `cut-close.mjs` (part 3), `cut-end-jump.mjs`.
2. **A cut that looks shut still halves the far clouds in a band some 300 m wide for its last 30 s, then
   snaps full in one frame.** `skyGlsl.js:220-223`, `:243` (JS twin `:388-389`): the soft edge `e` is from
   `b.w`, which no longer shrinks as the cut closes, doubled by `(1 + min(U, 1))`; at half-width 0 the
   keep is 0.5 on the middle plane for the far shell, the shade and the sheets (the march already shows
   it closed). Shrink `e` with the closed half-width, or fade keep to 1 as U nears `CUT_UMAX`, so the cut
   ends at keep 1 before it is dropped. `cut-close.mjs` (part 1).
3. **The "pushed aside" lip (keep over 1) shows from afar and not near**: the march's density
   (`cloudVolume.js:488`) and the heaps' surface (`heapHull.js:417, 428`) do not take the lip; the far
   shell, the shade, the sheets, the march's look toward the Sun and `twinHere` (rain and storm x1.45 beside
   a cut) do. The boundary is the volume's reach round the traveller (a thing that moves with the eye), and
   near by decks beside the cut turn to their shade tone at a 320 m margin. One rule everywhere: either the
   march and the hull take (1 + lip) too, or the far readers, the look toward the Sun and `twinHere` drop
   it. `cut-close.mjs` (part 2).
4. **The Cleave's two boxes leave an uncut, denser wedge of cloud at the line's middle** (each box's end
   square to its own chord, the chords 7.3 degrees apart at 32 km pieces; the second box of length 0 until
   its delay ends; the cut's 6000 m/s behind or ahead of the line of light). `sword.js:540-548`
   (`skyCut`, `CL_SKY_PIECE`). Extend each box past the joint by about (top + sag) l / (2R); pack no box of
   length 0; run the cut at the line's own speed. `cleave-joint.mjs`, `cleave-delay.mjs`.

## C. The ground and the water (reviewer 2; replays river-hole2, river-wide, spill-pass, spill-pass1,
bed-trees, wide-dry, lip, lip2, shore-wall, ring-dep2, sea-cost, qi-dug, resolve-time)

1. **A flooded canyon has a hole 150 m deep in its water where it crosses a river wider than about 8 m,
   and its two sides stand at different levels.** `deform.js:672`, `689-706`, `360`: every river sample is
   its own source, the merge at `:706` needs the same `src`, and `bedAfter` (`:360`) takes the highest
   level even inside a fading ramp (6 mm higher at weight 0.26 beats a whole neighbour). One source for a
   run of the same water (walk from both ends), merge stretches of equal level whatever their `src`, and in
   `bedAfter` the stretch whose weighted water stands highest. `river-hole2.mjs` (water 388 m, then 241 m
   over a floor of 238), `river-wide.mjs -52.6732,11.3272`, `spill-pass.mjs`.
2. **A line of trees springs up in the dried river bed** (`deform.js:268-273`, the 'dry' record, and
   `treeBlock.js:87-89`: the place is still "near water", and every place near water gets at least half
   density; `rockBlock.js:166` and `grassSample.js:23` ask the same). 462 of 3519 trees in the old bed.
   Tell the placers where the bed has dried (e.g. `hs.dried`) and keep it bare; size and centre the dry
   band to the river's own width (a strip stays wet down a 25 m river). `bed-trees.mjs`, `wide-dry.mjs`.
3. **Water stands 5 to 35 m over the ground just outside the canyon's lower lip** (`deform.js:695`: the
   spill level from the ground on the middle line only). Read the original ground at both lips too and
   spill at the lowest of the three. `lip2.mjs`, `lip.mjs`.
4. **A pit behind a ridge in the cut floods though no water reaches it** (`deform.js:689-700`: `lo`, `hi`
   keep the reach of an earlier pass at a higher level). Reset them at each pass. `spill-pass1.mjs`.
5. **A cut along a coast stays dry beside a wall of sea** (`deform.js:666-672`: only the middle line is
   probed). Probe at both lips as well. `shore-wall.mjs`.
6. **Whether a cut fills depends on where the player stood when it was cast** (resolveDeform reads the
   page's water, which beyond the fine ring, some 12 km, has no streams under 3 m3/s). Resolve the
   record's stretch again and send it again when a finer ring with water arrives over it, or resolve
   against the finest water along the whole line. `ring-dep2.mjs 4.6`.
7. **One flood stretch per sample of sea makes the height function some 60 % slower inside a cut** (330
   stretches for a Cleave out to sea; 3.1 against 1.9 us a sample; some 47 against 29 ms a patch). The
   merge of finding 1 cures it. `sea-cost.mjs 64000`.
8. **Ground the Qi shaves level is darkened as a canyon's floor** (`deform.js:513`, `chunkBuilder.js:218`:
   `c.dug` for every kind). Write `dug` only where walls stand (cut, pit, lattice, crater), or measure the
   ground's depth under the ground beside it. `qi-dug.mjs`.

Smaller (the reviewer's): tracing the river adds some 6 ms to the Cleave's resolve frame (on the sword's
rise); a 'dry' record changes no height yet sends the shadows down-Sun of it to be baked again; when the
512-record limit drops a cut its dry records stay.

## Done already on the main branch (do not redo)

Reviewer 3's findings on the speed work: felled things far off measured along the ground, the farthest
sink first, the governor's share never sinks what lies about (`debris-test` 14); no spare time on a frame
that made a mark (`damage-map-test` 7b); a grass job overtaken by a newer cut asks again
(`scripts/grass-race-test.mjs`).
