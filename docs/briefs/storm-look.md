# The storm seen from the air, and the fair clouds from below (2026-11-29)

For a sky helper on a machine of its own (see "Where the sky stands" below for the branch and
the report; the rules are those of `heaps-from-air.md` and `heaps-from-air-2.md`, which read
first with their report). This is the second gap of the
independent critic (`docs/briefs/air-critic-2026-11-29.md`), and the owner's own words from
before it: "thunder clouds should be much darker and stormy looking with lightning and
thunder", "I want the game to look beautiful when you're flying high above".

The files that were another helper's are free now (its work is merged): `model.js`,
`cellShape.js`, `cloudShade.js`, `weather.js`, `bolt.js`, `storm.js` may be changed where the
look needs it. `skyField.js` and `governor.js`: send me the line.

## Where the sky stands (2026-11-29, 23:00 UTC), and three things left over from the heaps

The heaps' helper finished its brief (`HEAPS-AIR-DONE`, its branch's 7a77aa6, merged into the
owning branch; `docs/briefs/heaps-from-air-report.md` ends with what is not done). **This
brief is a fresh session's**: branch `ccr-aa39490a-sky-storm`, begun from
`origin/ccr-aa39490a-qiw63x`; report `docs/briefs/storm-look-report.md`. Before the storm,
three things the join's pictures showed and the heaps' helper did not get to (its notes
reached it late), each small beside the storm; do them first if they are quick, say so if not:

1. **The cloud within 900 m of the eye is still the soft march**: from 1 km up the heap whose
   base is just overhead is a grey blurred slab over the top third of the frame
   (`docs/shots/join-2026-11-29/air1k_bccadf1.png`, `shot=air1k`; the report's own cure: all
   the steps inside the cloud, between the entry found by halvings and a set depth behind it).
   Wanted: the same two tones and the same clean cut as beyond 900 m, as near the eye as they
   can come; inside the cloud itself the soft march is right.
2. **Thin vertical spires on the heaps' tops** seen side on from near their own height
   (`docs/shots/land-water/pair_mtn2km_noon.jpg`: `shot=ledge&alt=3500&heading=250&pitch=-6`
   at noon): a dozen needles, tall as the heap again. A heap's top is rounded bulges.
3. From 3 km the heaps read as flat cut-out blobs with a lilac patch more than as heaps with
   a top and an underside (`docs/shots/join-2026-11-29/air3k_bccadf1.png`).

The owning session's notes reach you only when your turn ends unless they are marked to join a
running turn: end a turn (a one-line hand-back with the commit and your context's state) after
every pair and at least every hour and a half.

## What is wrong today, in one picture

`docs/shots/heaps-air/keep_storm_after.png` on your branch (the bookmark `shot=storm`: 2 600 m
up, 30 km from the cell, looking a little up, the afternoon's storm hour). Measured on it, of 255:

| thing | today | what it should be |
|---|---|---|
| the anvil's underside | 136 / 128 / 131: a pale mauve-grey disc, three times as bright as the sky behind it (44 / 77 / 120) | **the darkest thing in the sky**: slate-indigo, about 55-75 / 60-80 / 95-115; darkest round the tower and over the rain, thinner and lighter toward its far rim where the light comes through |
| the tower | a short white stalk a sixth of the anvil's width; its lit side 180 / 167 / 159, duller than a fair heap (200 / 182 / 164); its shade side 108 / 117 / 138 | the picture's subject: a tall, bulging mass (the lumps the heaps' hull now has), **its sunlit top and rim the brightest white in the frame**, its shade side and its base deep slate, the two tones cut clean as the heaps' are |
| under the base | nothing: no rain is seen | **a rain veil**: streaks from the base to the ground leaning with the wind, darker than what stands behind them, densest under the core, ragged at its edges |
| the land under the storm | 138 / 140 / 148, the land beside it 140 / 139 / 149: no shadow | clearly darker under the anvil and the tower (a third to a half), and the shadow's edge on the land readable from the air |
| the fair clouds, from below | hundreds of alike cream flecks in rows over the whole sky ("wallpaper", the critic) | fewer, bigger, of varied size, flat dark bottoms seen from below; **none near the storm** (a ring of clear sky round a cell is what sets it apart) |

The critic's words for the first four: "the storm is a flat pale-grey disc on a short white
stalk, as bright as the fair clouds. No dark base, no rain, no shadow on the land." Wanted: "a
tall tower, deep slate-indigo below, a bright rim on top, a rain veil and darkened land
beneath; fair clouds fewer, bigger, of varied size, flat-bottomed heaps with smooth billowed
outlines." Also from it: "cloud outlines are staircases of square steps" (its picture 08, taken
before your clean cut): say whether any stair is left on your head, and where.

## Before changing anything: what is each thing made of

One page load with switches (`scripts/sky-probe.mjs --try`), as you did for the heaps. Answer
in the report, with the picture:

1. The anvil's underside: which pass draws it at this view (the march's slices, the high
   shell?), and why it is pale. Is it lit by the sky's light from below with no account of the
   cloud above it? A storm's underside is dark because everything over it is cloud: the light
   that reaches it is what comes in under its rim.
2. The tower: its height against the anvil's width at this hour by the model's own numbers
   (`node scripts/sky-scan.mjs`, the cells' list): is the stalk the model's tower, or is most
   of the tower hidden behind the horizon and the hills (30 km off on Haven the ground drops
   1.8 km under the eye's level)? If the tower is there and small, the cell's shape needs more
   body (a wider tower, flanking towers that are the cell's own, a base wider than the column);
   if it is hidden, the bookmark needs to stand elsewhere (higher, or nearer).
3. The rain: the shafts are in the march (`cloud-volume-test` pins that they are looked for
   over every cell). Why are they not seen here: too thin against the bright land behind, lit
   as bright as it, or cut by a slice? (CLAUDE.md: "something meant to be seen against the
   scene must be lit by something the scene is not".)
4. The land's shade: is the cell (tower and anvil) in the shade atlas at this distance, and
   how dark is its shadow where it falls (`debug=treeshade` paints the trees by it; the ground
   reads the same atlas)? The atlas's windows end somewhere: beyond them, what shades the land?
5. The fair clouds overhead: the share of the sky under heaps at this hour
   (`node scripts/sky-above.mjs`, with the weather's clock: `Steer.t`), and the sizes of the
   masses. Is the "wallpaper" the fine reading of the noise repeating, or simply many small
   heaps of one size?

## What I ask for

In this order, each with a pair from one page load, each behind a switch until I have seen it:

1. **The storm's own tones.** A cell and its anvil are not fair cloud: their shade tone is the
   slate-indigo above (a world's look may name it: a number in the world file's weather or look
   block, never `if (haven)`), their lit tone whiter than a heap's. Dark from below by how much
   cloud stands over the place looked at (the model knows the cell's depth there: `cellLight`
   is the exact length inside the hull toward the Sun; toward the zenith the same sum tells how
   much is overhead), not by the height in the cloud alone.
2. **The tower as a mass with lumps**, found as a surface as the heaps are if that is what
   gives it its two clean tones (your hull, with the cell's own shape as the rule), with the
   bright rim where the Sun's side meets the sky. Whatever is done, a cell must stay the same
   cloud from every side and distance and keep its life (born, mature, decaying: strength 0 at
   both ends), and `sky-cell-test` must hold (the GLSL against its JS).
3. **The rain veil** seen from outside the storm, from the air and from the ground.
4. **The land darkened** under the storm, out to where the storm is seen from (the bookmark's
   30 km and from 6 km up at 20 km).
5. **The fair clouds round a storm and from below**: fewer and bigger where the day builds
   toward storms, clear sky round a mature cell (the model's choice: say which number), and
   flat shaded bottoms from below.
6. Lightning in the dark base: with `debug=flash` the stroke and its glow inside the cloud
   must read against the new dark tones (they were set against pale ones).

## Rules that bite here

- Nothing about a cloud may hang on where the traveller stands or looks (CLAUDE.md, the four
  times the clouds did). The storm's darkness is the storm's.
- Nothing leaves the main picture between its clear and its last draw; no new target that is
  bound every frame without need; every new cost a governor step (thin, never remove: at the
  floor a storm is still a dark storm) and a row in the benchmark's cost test.
- A phone's shader has 16 textures: `npm run smoke -- --no-bench` checks every program.
- Earth has storms too (the hurricane's view): its pictures must not get worse; if you cannot
  take them (no mirror of Earth's tiles on your machine), say which of your changes reach
  Earth and I take them here.
- The four views that keep their look: the bookmarks `mist`, `front`, `crown`, and the opening
  view (`ledge`). And `debug=floor` at the storm.

## Pictures to hand back (880x412 at 1.25, from a frozen build)

- `shot=storm` (the bookmark), before and after; the same at `debug=floor`; the same with
  `debug=flash`.
- The storm from the air, side on: from 6 km up, 20 km off, level (find the place with the
  model's cell list for the hour; on Haven the ground falls d x d / 2R under the eye's level,
  0.8 km at 20 km: a top at 9.5 km then stands 8 degrees over the level of an eye at 6 km and
  the base 15 under it, the whole tower in a 50 degree lens; from 40 km the top is half a
  degree over the level and the picture is of an anvil's edge).
- From the ground at the edge of the rain, looking in under the base.
- From straight above the anvil's edge at 12 km (what a traveller coming down from space sees).
- The fair clouds from the ground at the opening place, an hour with many heaps, before and after.

A first working version of point 1 with one pair, early, before the rest.
