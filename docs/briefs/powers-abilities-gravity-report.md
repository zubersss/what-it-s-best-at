# Powers, phase B: gravity (report)

Branch `ccr-aa39490a-powers-gravity`, begun from `origin/ccr-aa39490a-qiw63x`. Brief:
`docs/briefs/powers-abilities.md`; the design: `docs/briefs/powers.md`, sections 4 and 7.

## What was built

`src/powers/abilities/gravity.js`: the four abilities, through `ctx` only, every size from `s`,
randomness from `ctx.random()`, time from their own age.

- **Crush** (left click). For half a second three violet rings of light come down round the aim
  point, a dome of deep violet light rises over it and streaks fall inside; the air is pressed down
  (a gust inward). The blow: the ground pressed into a bowl (`deform` bowl r, depth, rim 0.12 r,
  broken), everything inside 0.7 r gone (`mark` disc), the trees out to 1.6 r laid flat toward the
  middle and the grass pressed in (`mark` ring, lean in 1, press in), the trees inside thrown down
  and out as splinters (up to 120, 12 a frame), leaves torn off the ring of laid trees, rocks and
  chunks of ground thrown, a wall of dust racing out to 1.6 r and a ring of violet light under it,
  a hole in the clouds over it (1.5 r), a violet-white flash, the crush sound, a heavy shake, a ring
  on any water. Then a push on the debris and a gust outward for a second and a half.
- **Uplift** (right click). The disc under the aim point torn out as an island (`debris.island`,
  built from the ground as it was, its trees and rocks riding on it), then the pit it leaves
  (`deform` pit r, 0.6 r deep) and the disc marked gone; dust and earth round the rim, a ring of
  violet light under it, a deep violet light following it. It rises `rise` m over 3 s and floats,
  shedding dust and now and then a stone. **Pressed again** (while it floats, after 0.6 s) it is
  hurled at the aim point of the moment at 120 m/s, aimed to land there (the drop gravity takes on
  the way given back upward); not thrown within 12 s it falls back into its pit. Where it strikes:
  a crater 1.6 r (0.35 deep, a rim), gone inside, the trees round it laid outward and up to 60
  thrown, dust, rocks, a flash, the crush sound, a shake, a ring on water. (Pictures: `?again=<s>`
  throws it at that age toward a point 6 r beyond the aim point along the view.)
- **Singularity** (C). A black sphere (`fx.blackHole`, core 6 to 20 m, its disc 7 cores, the lens in
  the last pass) 30 m over the ground at the aim point for 6 to 14 s, a deep violet light round it,
  a ring of light on the ground at the edge of its pull. A pull field on the debris (swallowing at
  the core). Four times a second the trees inside its reach (growing from 0.12 r to r over 80 % of
  its life, from the inside out) are uprooted and thrown spiralling in toward it (up to 120, 12 a
  frame), leaves torn off them; the grass gone inside 0.5 r (a disc growing from the middle), the
  land round pressed and leaning in; a swirl gust over the whole reach; dust drawn in along the
  ground and violet streaks falling into it; the clouds over it swirled into a dark disc
  (`sky.cell`, 0.5 x 4 r round) with a hole opening in its middle; a slow tremor. At the end it
  collapses: a crater 0.35 r (0.15 r deep), a shock ring of light and a wall of dust racing out to
  1.5 r and laying the land flat outward, what it still held flung out, rocks thrown, glints, a
  bigger hole in the clouds, a violet-white flash, the explosion, a heavy shake, a ring on water.
- **Starfall** (V). A burning rock (`fx.meteor`, 0.08 r) falls from 25 km over 4 s (faster as it
  comes), in from behind the flier so it is seen over the land ahead, trailing smoke and flame and
  lighting the land; it punches a hole down through the clouds as it passes 5 km. The strike: a
  crater r (0.22 r deep, rim 0.07 r), gone and burnt inside, burnt with heat to 1.5 r (the burn
  racing out), the trees laid flat outward to 4 r (the lean racing out at 900 m/s), eight fires at
  the edge of the burnt land, the trees just beyond the crater thrown out burning (up to 120),
  leaves torn off the trees beyond, a wall of dust racing out to 4 r, a ring of light racing out,
  a fireball over the crater, dust, smoke, embers and sparks, rocks, a hole in the clouds 6 r wide
  spreading over 20 s, the clouds lit orange from below, the brightest flash (10), heat shimmer,
  the explosion, the heaviest shake, a great ring on any water.

## Tests

`scripts/powers-gravity-test.mjs` (no browser, a second; in `scripts/all-node-checks.sh`): each
ability against a stand-in `ctx` that records every call, stepped in 0.05 s steps at charge 0.15 and
1: it ends; its deformations (kind, radius, depth, rim) and marks (gone, lean in/out with their
reach, burn, press, grass gone growing) as section 7 says; the sky's hole, cell and the meteor's
tunnel; its sound, flash and shake; trees thrown, never more than 12 a frame or 120 a cast, the
singularity asking for trees at most once a frame; the uplift falling back when not thrown, thrown
by a second press and by `?again=`; two runs make the same calls. `--break bound|crater|again|random`
each make checks fail (6, 11, 4, 4).

## Pictures (`docs/shots/powers/gravity/`, 440 x 206 small size first)

From 600 m over the wood east of the opening view's lake (`?shot=wood300&alt=1100&heading=125&pitch=-32&hero=1`):
- `crush_full_a` (0.35 s): the pillar's rings coming down. `crush_full_b` (1.2 s): the bowl pressed,
  a ring of dust, a ring of light racing out over the wood. `crush_full_c` (8 s): the bare bowl, the
  ring of flattened wood round it.
- Judged: Crush reads at once (where, what it did). Its rings were white (glow lowered since);
  an earlier pale lattice dome read as the sword's (taken out). Still weak: the flattened ring is
  faint from 600 m, and the thrown trees are not seen at this distance.
