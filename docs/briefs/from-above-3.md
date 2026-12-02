# Haven from further up, third round (2026-12-02): the wood, the land and water, the clouds

Three briefs in one file, one for each helper session on a machine of its own. Read `CLAUDE.md`
(the charter, the run list and every hard-won lesson: most of them were learned on exactly this
work), then the last round's reports for your part, then your part below. Each session works on
its own branch made from `ccr-aa39490a-qiw63x` at its head when it starts, merges that branch in
again whenever the main session says it moved, and writes its report beside this file
(`from-above-3-<part>-report.md`: what was wrong, with numbers; what changed; the pictures; the
checks; the cost; what is left). Say "ABOVE-DONE <part>" in your last message.

## The owner's words (2026-12-02)

"spend a bunch of agents working how things look from further up that still needs alot of work"
(with: "It runs better but keep optimizing it".)

## Rules for all three

- **Look first, as the phone gets it.** Begin with today's pictures of your part from the set of
  views (`scripts/from-above-shots.sh <frozen build> <suffix> [view ...]`; a view is
  `<ledge|wood|steppe>_<metres over the ground>_p<degrees down>[_phone|_floor|_clear]`), at 90 m,
  300 m, 1 km and 3 km, toward the Sun and away, at dawn and at noon, at the phone's density for
  the final ones (`--dsf 2.2` on the 880 x 412 window, or `_phone`) and once with `_floor` (every
  saving on: what a phone that has given up draws). Then have an independent critic (a subagent
  that sees only the pictures and the paragraph "What this game is" of `CLAUDE.md`, never the
  code) name the five biggest gaps of your part, ranked. Work on its list, top first.
- **The look**: the painted look of `CLAUDE.md` ("Choices in force"): few colours, a light and a
  shade colour for each time of day, shade coloured and never black, the far land lost in the air
  layer by layer, bold shapes known by their outline. Our own colours and shapes, never a copy of
  any game's.
- **The phone**: the owner's last big benchmark (`docs/benchmarks/2026-12-01-big-9d85940.txt`):
  Haven ran 11 to 19 fps; the clouds near the traveller cost 23 to 42 ms of a frame at the ground
  views, the ground's shading 20 to 36. Nothing you add may cost the phone more without a step in
  the governor (`perf/governor.js`, cheapest loss first) and a row in the benchmark's cost test
  where it can be measured; a change that makes a part cheaper for the same picture is worth as
  much as one that makes it better. Count what a change costs (`scripts/gl-count.mjs`,
  `scripts/ground-cost-run.sh --tiers`, `scripts/heap-count.mjs`, `scripts/overdraw.mjs`), never
  guess it from a headless frame rate. Buffers written during a frame go through
  `render/uploads.js`; every shader stays inside a phone's limits (16 textures, 224 uniform
  vectors, 15 varyings: `npm run smoke` checks them).
- **Motion**: nothing may move with the eye (the lesson about the clouds that "moved when I
  moved"): run `npm run stability` on a view of yours before you hand back.
- **The sword**: another session reworks the sword's cut (`docs/briefs/sword-cut.md`), including
  the cut in the clouds (`sky/powerSky.js` and the `SKY_DIST` part of `sky/skyGlsl.js`). Leave
  those to it; if you must change them, say so in a note to the main session first.

## A. The wood from above (branch `ccr-aa39490a-above-wood`)

Last round: `trees-above-report.md`, `far-forest-report.md`, `air-critic-2026-11-29.md` gap 1.
What the critic said then of the wood from 90 m to 400 m: an even rug, flat paper scraps, no lit
and shade side, no gaps, no clumps, one colour; since then the solid crowns, the stands and glades
and the far trees' form from above came in. Find what is still wrong from 90 m to 3 km: the
crowns' light and shade side, the dark between crowns, glades and stands that read from above,
firs darker than broadleaves, blossom in groves, the trees' shadows on the ground, the far wood's
texture from 1 to 3 km (a wood, not a carpet), the foliage 60 to 240 m off at the phone's
density. The trees are a large part of the frame's cost in a wood (the cost test: the forest 8
to 14 ms): a better wood that costs the same or less.

## B. The land and the water from above (branch `ccr-aa39490a-above-land`)

Last round: `land-water-from-air-report.md`, `plains-far-report.md`, the critic's gaps 3 and 4.
Find what is still wrong from 300 m to 3 km: plains pale and warm in the light, lighter and bluer
step by step with distance; mountains in clean facets of one light colour and one shade colour,
ridges that read, a sharp snow line, no ruler lines (the rock bands on flanks left at one slope)
and no pepper specks (the far rocks, a pixel or two each); water with a far shore, a path of
glitter toward the Sun, a wave pattern that reads from height, shallow to deep in bands; mist as
shaped banks with land and water showing through. The ground's shading is the frame's second
cost (20 to 36 ms): a better land that costs the same or less.

## C. The clouds from above and from among them (branch `ccr-aa39490a-above-clouds`)

Last round: `heaps-from-air-report.md`, `storm-look-report.md`, `sky-*-report.md`, the critic's
gap 2. Find what is still wrong from 300 m to 5 km and flying through: fair heaps fewer, bigger
and of varied size, flat-bottomed, with billowed outlines and a lit and a shade side; no wallpaper
of identical flecks in the mid layer; no staircase edges; the cloud within 900 m (the march) soft
but not smeared or grainy; the storm a tall tower with a dark slate base, a bright rim, a rain veil
and darkened land under it. The clouds near the traveller are the frame's largest cost on the
phone (23 to 42 ms at the ground views): a cheaper march for the same picture is the first prize
of this part (its step `cloud-steps` now marches at a sixth of the view each way; see whether the
picture can stay as it is at that size by default, and what else the march spends).
