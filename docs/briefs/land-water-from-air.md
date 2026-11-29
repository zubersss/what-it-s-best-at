# The far land and the water seen from the air (2026-11-29): a critic's third and fourth gaps

For a helper session on a machine of its own. Branch: `ccr-aa39490a-land-water`, begun from
`origin/ccr-aa39490a-qiw63x` (the owning branch; merge it into yours before every push).
Report: `docs/briefs/land-water-from-air-report.md`. One short line with the commit to the
owning session at each hand-back (`send_message`, its id is in your first message). Nothing
goes to `main` from you.

Read first: `CLAUDE.md` (all of it; the lessons on looks from above, on the air and on water
bite here), the top of `docs/PROGRESS.md`, **`docs/briefs/air-critic-2026-11-29.md`** (an
independent critic's five gaps from pictures alone; yours are gaps 3 and 4), then
`plains-far.md` and its report, `air-from-above.md` and its report, `ground-cost.md` and its
report (what the ground's shading costs and how it was cut: nothing here may undo it), and
"The painted look", "Water" and "Radiometry" in `docs/ARCHITECTURE.md`.

## The owner

"I want the game to look beautiful when you're flying high above"; "the plains and the grass
things are dark far away". The critic on today's pictures (`docs/shots/air-critic/`):

- **Gap 3, the far land** (06 `?world=haven&shot=air1k`, 08 `shot=air3k`, 07 `shot=storm`):
  "the distant plain is dark teal, darker than the ground near by; the lake is navy";
  "mountains are soft mauve, brown and pink stains with pepper specks, no crisp ridges or
  planes." Wanted: sunlit plains pale and warm, growing lighter and bluer in clear steps with
  distance (the far ground lost in the air layer by layer); mountains in clean facets of one
  light colour and one shade colour, with a sharp snow line.
- **Gap 4, the water** (03, 04, 05: the lake of `shot=wood300` and `shot=woodDawn`): "over
  half the frame is a bare blue gradient. No horizon, no far shore; lake and sky cannot be
  told apart"; "flat blue, no ripples, glitter or reflection." Wanted: a far shore and a
  horizon, a path of Sun glitter, a wave pattern, shallow-to-deep bands, the sky's colour in
  it. (The mist over the lake at dawn is the sky helper's, not yours.)

## Name what the picture is made of first (in the report, with pictures)

1. **Why is the far plain darker than the near ground?** The ground helper before you made
   the far WOODS lighter with distance and the land's colour map anew (`plains-far-report.md`);
   the critic still sees dark teal at 5 to 30 km in 06 and 08. Which of these is it: the land's
   colour map itself there (a wood's dark green, `public/data/haven_day_*`), the raised canopy,
   the air's own colour over a long path (`src/render/look.js`, `uHaze` aloft), the clouds'
   shade (06 was taken under a broad cloud: take one `debug=noclouds` to tell), the exposure?
   Switch each suspect off in one build and look (`scripts/sky-probe.mjs` loads a view once and
   tries switches in seconds each; `debug=nofar`, `norelief`).
2. **Why are the mountains stains?** What a far mountain side is lit by ("THE GROUND FROM AFAR,
   3", the relief light; the land's painted patches, 2), where its ridge lines and its snow
   line come from, and what the "pepper specks" are (far rocks? `debug=farrocksoff`).
3. **What is a lake from the air made of?** Its colour by depth, the sky it mirrors, its
   sheen, waves; what happens to them with height and distance (`waterAir`, `waterFar` in the
   ground shader's water), and why there is no horizon between lake and sky in 03 (the air?
   the mist's leftovers at noon? the far shore under the horizon on a world 250 km in radius?).
   The parked branch `origin/ccr-6f4f9272-water` (`docs/briefs/living-water-report.md` on it)
   holds inland water from the air (a tighter glint, more sky, a teal river), far rivers as
   ribbons, surf and a wider beach: weigh it; merge what serves this and say what you left.

## Rules that bite

- Files: in `src/terrain/terrainMaterial.js` the water, "THE GROUND FROM AFAR, 2" (the land's
  painted patches) and "3" (the relief light); `src/render/look.js`; the `look` numbers of
  `src/worlds/haven.js`; `scripts/make-world-maps.mjs` if the colour map itself must change
  (then its mean goes into haven.js as the script prints it). Not yours: "THE GROUND FROM
  AFAR, 1" and the far forest (another helper, `wood-from-above-3.md`), the trees, the sky,
  the mist.
- **Nothing may change at eye height**: `shot=ledge`, `sun`, `dusk` and a wood at eye height
  look as they do (pairs). A change to a world's air shows most where you are not looking.
  Blend by height and by distance, no step, nothing hanging on where the traveller looks.
- **The ground's shading is the dearest thing after the sky** and was cut read by read
  (`ground-cost-report.md`): its fragment shader stands at 15 of 16 textures; no new texture,
  no new read a pixel, arithmetic only; `scripts/ground-cost-run.sh --tiers` before and after
  (the counts must not rise). Anything that adds cost gets a governor step.
- A shader is known only by a picture run (`npm run smoke -- --no-bench` after shader edits).
  GLSL ES 3 reserves ordinary-looking words; no backtick in a GLSL comment.
- One headless browser at a time; views from the air first (5 to 15 minutes each here); long
  runs detached from a frozen build, a log line a step. `./scripts/all-node-checks.sh` before
  each push (`far-ground-test`, `lake-shore-test` must pass). Never a model's name in a commit;
  end commit messages with the two attribution lines your session's instructions give. Do not
  read other sessions' transcripts.

## What to hand back

1. **Within the hour**: the three answers above in a few lines each with the pictures that
   show them (`docs/shots/land-water/`), pushed.
2. Then the far land: `shot=air1k`, `shot=air3k` and one view toward the big mountain from
   2 km (`shot=ledge&alt=3500&heading=250&pitch=-6`: not tried here, look before you trust it) before and after, full and `debug=floor`,
   at noon and at the opening hour; the eye-height pairs unchanged.
3. Then the water: `shot=wood300`, a lake from 100 m looking along it toward the Sun and away,
   a river from 500 m; before and after; the counts.
4. `LAND-WATER-DONE` with the report (every behaviour change listed).
