# The sky's review, put right (2026-11-29): the model, the shade, the storm, the wiring

For a helper session on a machine of its own. Branch: `ccr-aa39490a-sky-fixes`, begun from
`origin/ccr-aa39490a-qiw63x` (the owning branch; merge it into yours before every push).
Report: `docs/briefs/sky-review-fixes-report.md`. One short line with the commit to the owning
session at each hand-back (`send_message`, its id is in your first message). Nothing goes to
`main` from you.

Read first: `CLAUDE.md` (all of it: the lessons are the checklist), the top of
`docs/PROGRESS.md` ("Where things stand"), "The sky by rule" and the sections after it in
`docs/ARCHITECTURE.md`, then **`docs/briefs/sky-review.md`**: a cold code review of the sky
made at commit dfbf8c1 (2026-11-25), 38 findings, each then given to a refuter; 33 held.

## The job

The code has moved a great deal since dfbf8c1 (another session cut the sky's cost, moved its
light to vertices, rebuilt the mist, mended the field's textures and its default). So for each
finding below, in this order: **(1) say whether it still holds on today's head** (read the
code; replay the arithmetic in Node; name the commit you read); **(2) if it holds, mend it,
with a check in Node that fails before the mend and passes after** (a `--break` switch that
puts the fault back, as `scripts/sky-slots-test.mjs` and `sky-list-test.mjs` have); **(3) a
line in the report** (held / gone since, by which commit / mended in which commit, by which
check). Findings that are plainly gone need one line, no more.

Yours are the review's Part 1 (the model and the field), Part 3 (the clouds' shade), Part 4
(the weather at the traveller) and Part 5 (the wiring). **Part 2 is not yours** (the clouds
one sees: `cloudVolume.js`, `clouds.js`, `fogSheet.js`, `lenticulars.js`, `upperClouds.js`,
`cloudLook.js` belong to another helper, `heaps-from-air-2.md`): do not edit those files; if a
mend of yours needs a line there, send it to the owning session.

In this order (what a player sees first):

1. **Trees and the far forest take the cloud shade twice** (Part 3, high): once at their own
   place and once at the traveller's feet through `directSun`'s `uWeather.x`. Under broken
   cloud the trees go too dark and change as the traveller walks in and out of shade.
2. **The traveller's rain, wind and storm dark come from cells held at the last snapshot's
   time** (Part 4 high, Part 1 medium: `at()` takes `timeOf(tk)`): the rain at the traveller
   steps every 120 s and lags the storm that is drawn. `src/weather/sky/listClock.js` already
   gives the cells at t cheaply: `at()` should take the cells of t (and their lean as drawn).
3. **The storm's hold on the picture from any height** (Part 4, high): the meter, the grade
   and the grey sky apply even from far above a storm.
4. **Earth's strokes of lightning have no foot** (Part 4, high): every ribbon vertex NaN.
   Earth must draw its strokes as it did before the sky by rule.
5. **The atlas never traces down to cloud below its 2 500 m sphere** (Part 3, high): low cloud
   and fog cast their shadows kilometres from where they are drawn.
6. **A fast or a backwards clock** (Part 1, two high): the jump test that cannot fire, x600 and
   x3600 keeping up, no fade after a jump. `scripts/sky-slots-test.mjs` covers the textures and
   the letting go; extend it for the rates and the jump.
7. **Storm cells that pop in mature and vanish mid-life** by the window they are asked through
   (Part 1, medium).
8. **Nothing of the shade reset on a world switch** (Parts 3 and 5): Haven's wet ground on the
   Moon; `cloud-shade-rate` reading a stale window with this frame's texel; Earth's probe
   forcing the sky's light to 1.
9. **Sky C's last commit, 519e906, is not in the tree** (its session finished after the code
   had moved): the probe in the frame order, the lander's texel, shade that no longer needs
   the old cloud map (`haven_clouds_4096.jpg` loaded only for a flag). Re-apply by hand what
   still fits (`git show 519e906`), with its check 7 of `scripts/cloud-shade-test.mjs`.
10. **The governor's `clouds` step** (Parts 3 and 5): it takes every cloud shadow away, a
    storm's dark on the ground included. The other session kept it on the phone's thirteenth
    results (1.3 ms from the air). The lesson stands ("a step thins, it does not remove what
    the place is about"): make the step keep the broad shade (sheets, storm cells) and drop
    only the heaps' own, or show with a `debug=floor` pair under the storm that the place
    stays what it is; `scripts/sky-system-test.mjs` pins the ladder, `npm run govsim` passes.
11. The rest, as far as time goes: thunder's delay measured to the channel, strokes ending on
    the drawn ground, `bolt-glow` wired or removed, the per-frame garbage of `timeOf`, the
    sea fog's seam at longitude 0, the tests that assert stand-ins (Part 5), the benchmark's
    "all the clouds" row leaving sky drawn.

## Rules that bite

- **Look at the game as the player gets it**: no `sky:` switch in the URL. A check of a
  default asks what the default is.
- **Two clocks**: `?t=` counts hours from the scene's moment, the weather's clock seconds from
  `weather.epoch` (CLAUDE.md's last lesson has the conversion).
- Earth and the airless worlds must not change by accident: say for each mend what Earth
  draws after it (`npm run worlds -- --only earth,moon` once at the end).
- A shader is known only by a picture run: after any shader edit, `npm run smoke -- --no-bench`
  and one picture. Phones: 16 textures a shader (the ground's fragment shader stands at 15).
- One headless browser at a time; pictures from the air first, from a frozen build
  (`--distdir`), detached, with a log line a step. `./scripts/all-node-checks.sh` before each
  push (add your new checks to it and to CLAUDE.md's run list).
- Never a model's name in a commit; end commit messages with the two attribution lines your
  session's instructions give. Do not read other sessions' transcripts.

## What to hand back

Within the hour: the table "holds today / gone" for all of Parts 1, 3, 4, 5 (one line each),
pushed. Then each mend as it lands, one line with the commit. At the end
`SKY-FIXES-DONE` with the report, and three pictures from your head with no switch:
`?world=haven&shot=storm`, `?world=haven&shot=ledge&alt=2500&heading=200&pitch=2&fov=60&t=4`
(noon, heaps over the ranges) and `?world=earth&shot=ledge` (`--timeout 600`).
