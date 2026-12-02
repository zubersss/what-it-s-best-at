# The sword's cut, review part A (the surfaces and the controls): report (2026-12-02)

Brief: `docs/briefs/sword-cut-review.md`, part A. Branch `ccr-aa39490a-cut-fix-a`, from `ccr-aa39490a-qiw63x` at
f7199bf. Every finding has a check in a new file, `scripts/powers-sword-aim-test.mjs` (picked up by
`all-node-checks.sh` with the other `powers-*-test.mjs`; one second). It fails on f7199bf (23 of the 27 it reaches,
then stops where the marker's function does not exist yet), passes now, and each fix was broken once by hand
and its check seen to fail (the list at the end). The other powers' marks and the deform op's other kinds are
as they were: square ends are a flag on the record (`square: true`), set only by the sword's.

## The findings

**1. A Sword Qi cast from the air dug a deep pit just past the aim point.** The dive (the plane from the hand
down to the aim point) was a plane record with a round end at the aim point, so its falling plane carried on
past it: with the hand 200 m up and 300 m back and a band of 1.7 km, the ground 50 m past the aim point was dug
31 m, 150 m past 97 m, and the trees there cut to nothing, where the marker showed the level blade 2 m over the
ground. Now the plane's ends are square (finding 3), and in the fade a coarse patch keeps beyond a square end
(at most half the patch's detail, never more than the plane's own soft edge) the plane is carried on level as it
stands at the end, so a falling plane digs nothing past its end however coarse the patch: 0.00 m dug at 50, 150
and 15 m past the aim point, at full detail and on a patch of 64 m (4.3 m on that patch without the carry). The
trees there are cut at the blade, 2.0 to 2.1 m. (`deform.js`, the plane branch of `bedAfter` and
`compileDeform`.)

**2. On the phone the blade's height set by the drag was thrown away at the let-go, and the drag swung the view
15 degrees.** The button's let-go set `aimY` to 0 in the same moment, and the slot took it before casting: the
marker said 32 m, the cast was 2 m. Now the slot keeps the drag (and the wheel's steps) from the last frame the
button was down, and casts the numbers the marker last showed (finding 5); and while a blade whose height is set
charges, `Powers` sets `input.bladeHeld`: the button's vertical drag no longer goes into the view's pitch (it
moved 15.4 degrees; now 0), its horizontal drag still turns the view. (`powers.js` `_slot`, `touch.js`,
`input.js`.)

**3. Round ends: the Qi's sweep and the Cleave's marks cut behind the aim point, round and under the flier.**
All three rules had round ends: the deform op's plane, the damage map's strip and the trees' strip. On foot with
a band of 1.7 km a 14 m tree where the player stood was cut to 2.0 m and one 380 m behind to 2.5 m; from the
air, one under the flier to 2.2 m and 300 m behind it to 2.8 m; the Cleave cut (1.2 m) or took (gone) everything
in a half-disc 106 to 133 m behind its start. Now `square: true` on the sword's records cuts them off square at
their two ends in all three rules alike: the deform op (`deform.js`), the damage map's strip (`damageMap.js`
`_place`: the end is a signed distance of its own, not wiggled by the ragged edge, which stays on the sides) and
the trees' strip (`life/treePowers.js` `shapeOf`). The qi's plane, mark and trees asked for, the Cleave's two
marks and its trees asked for carry it. Checked: nothing cut or dug behind the aim point, under the flier, where
the player stands or 380 m behind; the band begins at the aim point (2 m past it, cut at 2.00 m); no tree thrown
from behind; every strip of trees asked for holds a place on its line and none 5 m past either end.

**4. With the aim on nothing a wedge was dug behind the player; straight up, a disc of the band's span round the
player was cut while the marker showed nothing.** Looking 20 degrees up the plane through the hand, tilted with
the pitch, ran down behind the player: 53 m dug 150 m behind, 144 m 400 m behind; straight up its two ends fell
together and the op took any great circle through them: a disc 1.4 km wide cut round the player at the hand's
height. Now with square ends nothing lies behind the hand (the ground there is left whole, nothing cut); a
square-ended record whose ends fall together (under 0.5 m along the ground) is refused by `compileDeform`, and
the qi does not make one (`cutPart`); the reticle says "N m wide" alone, without "h m up", when the aim meets
nothing (`ui/powerBar.js`). Checked at 5 and 20 degrees up and straight up (no record on the ground, no tree
thrown).

**5. The marker over water floated at the water's depth, its hill line was judged on ground up to 42 m off, and
the cast was a frame of growth and a step of the outline ahead of it.** `fx.js` added `waterDepth` to a height
that is already the water's surface: over the sea 60 km south of the opening place the marker was drawn 450 to
640 m up and every point flagged "the ground rises through the blade". Now `markerGround` takes the height as it
is (`markerPlace` puts every point: drawn on the ground at the detail of a few pixels at its distance, 0.002 of
it, at most the old `big / 60`, lifted as before; whether the ground rises through the blade is asked at full
detail and without the lift): over the sea 3.6 m over the datum (the water plus the lift), not taken for ground;
on land, 763 points of three views, every one judged as the ground at full detail says (25 were judged otherwise
with the lift counted), drawn within 2.4 m of the full-detail ground. The rings that drape on the ground
(`_drape`: Myriad's ring of light and dust rings) had the same addition and lie on the water now too. The cast:
the let-go's frame no longer adds its dt to the time held, and a held band's width and the blade's height are
shown in steps of a hundredth (`Powers._sizeOf`, `SHOWN_STEP`; the marker's outline is built again at each step,
its key now the exact numbers) and the cast takes the step last shown: 1053.6 m shown, 1053.6 m cast (was 1065.3).

**6. Below 0.5 m the nearest trees vanished whole, with no stump.** `cut <= 0.5` removed the tree: with the blade
lowered to 0.33 m, 30 of the 60 trees thrown went whole; at 0.13 m all 60. Now a tree is taken out only where the
blade passes under its foot (`cut <= 0`, the ground shaved there); otherwise its top is thrown and the stump
stays at the blade's height (0.33 to 0.45 m and 0.14 to 0.25 m: the plane is level at the aim point and the
world curves away under it, 0.3 m at 400 m).

**7. The wheel also changed the telephoto; steps past the limits were dead; a queued cast dropped the set
height.** The rig reads the wheel before the powers: 15 steps down took the telephoto from 7.5 to 30 degrees.
Now the rig leaves the wheel to the blade while `input.bladeHeld`. The steps are kept within the blade's limits
(`powerDefs.js` `cutSteps`: at most one step past each, so a step back always moves it; 15 down then one up went
0.120 -> 0.120 m, now 0.120 -> 0.134). A cast let go in the cool-down's last moments and cast when it ends now
keeps the time held, so its band and height are those shown (it was cast with `size()`: no `cutH`, the band at
its unheld width).

**8. The trees' query on a cast frame grew with the band's width.** The qi asked for trees in a strip as wide as
the band: at 10 km the ball it scans was 5.6 km (121 of 122 far tiles; some 10 to 15 ms in Node at the widest).
Now it asks within `QI_TREES_REACH` = 600 m of its line (`sword.js`): the ball is 1.4 km at most whatever the
width (as a band of 1.2 km; some 7 ms in the reviewer's replay of a wood of 3000 trees a tile). The rest of the
band is cut where it stands by the mark (the stumps the damage map draws), without thrown tops.

## What the player sees change (every behaviour change)

- Sword Qi: nothing is dug or cut behind the aim point, round the player, under the flier or past the range's
  end; from the air no pit past the aim point; aimed at the sky nothing on the ground behind; straight up
  nothing on the ground at all (the clouds are still sliced).
- Heaven-Splitting Cleave: the trees on its lips are cut and those inside it go only between its two ends (they
  went in a half-disc behind its start too).
- Sword Qi: tops are thrown only from trees within 600 m of its line; beyond, the trees are cut where they stand.
- A blade lowered under half a metre leaves stumps that low instead of taking the trees out.
- Phone: dragging up or down on a held Slash button sets the blade's height without pitching the view; the
  height and band shown are the ones cast.
- Mouse: the wheel while Slash charges no longer changes the telephoto; past the blade's lowest or highest
  height one step back moves it.
- A Slash let go just before it is ready keeps its band and height when it is cast.
- The marker's band grows in steps of 1 % (as its outline was already built again), and the cast is the step
  shown.
- The marker and the rings of light and dust that lie on the ground lie on the water's surface over water (they
  floated at the water's depth); the marker's band is solid exactly where the ground rises through the blade.
- The reticle says "h m up" only when the aim meets the ground or the water.

## Checks

`scripts/powers-sword-aim-test.mjs` (new): the real abilities over a level world with a wood, their records
judged by the real deform op (`compileDeform` + `bedAfter`, full detail and a patch of 64 m), the damage map's own
rule (`DamageMap.truth`) and the trees' own rule (`shapeOf`); then the game's own Input, touch buttons, manager,
power bar and camera rig on Haven. On f7199bf: 23 of the 27 checks before the marker's fail; the marker's three stop there, its function not yet written.
Each fix broken alone, its check seen to fail: the plane's square ends (findings 1, 4), the level carry past an
end (1, on the coarse patch: 4.3 m), the strip's square ends in the damage map (1, 3, 4) and in the trees' rule
(3), the refusal of ends that fall together (4), the trees' reach (8), the stump rule (6), the touch drag (2), the
rig's wheel (7), the clamped steps (7), the queued cast (7), the reticle (4), the water added again (5), the lift
in the solid test (5). The drag kept at the let-go and the shown step are two guards for one fault (2), as are
the let-go's dt and the shown step (5): each pair broken together fails.

`./scripts/build-check.sh`: passes. `./scripts/all-node-checks.sh`: on the branch as first pushed every check passed
but `heap-hull-test` ("a bent sheet's distance moves smoothly with the eye"), which failed the same way on f7199bf
and is outside this part (the main session: the clouds helper is fixing it). After merging `ccr-aa39490a-qiw63x`
again (part B's cut in the clouds, 0dec701 and on): failed none.

## The phone

No shader, texture, varying or uniform changed. The cast frame's trees query is now bounded by the line, not the
band (finding 8); the marker asks the height function once or twice a point where it asked once (measured: the
detail asked costs the same; some 0.3 ms more a rebuild, about every 1 % of growth). No new governor step.

## Pictures

`docs/shots/sword/qi_air_ends_before_after.png` (880 x 412 at 0.6, frozen builds of f7199bf and of this branch):
the wood300 bookmark, `hero=1&cast=sword.1&charge=0.6&castage=1.2&castturn=-25`, a qi cast from 900 m into the
wood beside the shore. Before: the shaved band ends near the flier in a round scoop with steep walls (the round
ends of the plane and the dive carried past the aim point); after: the band begins at a straight edge across the
aim point, the wood standing whole up to it and behind it. (A first try at `castturn=50`, the earlier report's
view, cast into the sea from where the bookmark now stands and showed nothing.)

## Smoke

`npm run smoke -- --dist --dsf 0.5 --limit 7000` (a build of this branch): passed; 88 shaders, the most textures in
one 15 of 16, every shader within a phone's limits, none failed to compile or link. No shader changed in part A.
