# The sword's cut: what the cold review found (2026-12-02), to fix before it ships

Three reviewers read the cut's code (b6dbc50..885a729) cold, without a browser, each finding backed by
a replay in Node that imports the game's own modules. Their replays are in `scripts/review/sword-cut/`
(run each from the repository's root; they print what goes wrong). Fix each on the branch
`ccr-aa39490a-sword-cut` (merge `ccr-aa39490a-qiw63x` in first), and for each add a check to
`scripts/powers-sword-test.mjs` or `scripts/powers-controls-test.mjs` (or the deform / damage-map
tests) that fails before the fix and passes after (break it once to see it fail). Report in
`docs/briefs/sword-cut-review-report.md`; say "REVIEW-DONE" in your last message.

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
