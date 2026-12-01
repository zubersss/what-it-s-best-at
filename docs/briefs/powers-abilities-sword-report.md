# The sword dao's abilities (milestone 13, phase B): report

Brief: `docs/briefs/powers-abilities.md`. Branch `ccr-aa39490a-powers-sword` (from
`ccr-aa39490a-qiw63x`). The design: `docs/briefs/powers.md` sections 4 and 7.

## What is built

`src/powers/abilities/sword.js`: `SWORD = { qi, myriad, cleave, domain }`, each a class extending
`Ability` (through a shared `SwordAbility`: the jian's glow at the cast, sounds with distance, the
ground asked within a budget, trees asked for once a stretch and thrown from a timed queue).

- **Sword Qi** (`qi`): a level crescent of white-gold light with a cyan edge leaves the blade's tip,
  grows from 8 m to its span as it flies (1.4 m of span a metre flown), dives to the aim point and
  flies on level from there along the aim's way over the ground at 1.5 km/s to its range. Its plane
  is level at the aim point, 4 m over the ground there (`QI_CUT_H`: trunks cut, tops slide off;
  further on the world curves away under it, so it rises: 2 m at 1 km, 50 m at 5 km, 1.8 km at
  30 km, and where it rises into the clouds it slices them). Met nothing, the plane is the blade's
  own (through the tip along the aim). The swath is cut in stretches of 5 km (at most six), each when
  the crescent reaches it: one `deform` plane (span/2, shave) and one `mark` capsule with `cutPlane`
  a stretch; the nearest trees above the plane (60 in the first stretch, 20 in each later one, the
  first 1.5 km of it) have their tops thrown sliding off the way the blade flew (whole trees where the
  plane passes under their feet); dust and rock chips where the ground stands above the plane (asked
  at 8 places a stretch, when the crescent passes); glints along the edge where it first bites;
  `ctx.sky.cut` along the plane for the whole range (life 400 s); a light that rides with it; a
  ring and spray on water.
- **Myriad Swords** (`myriad`): `count` spectral swords (one `fx.swords` handle) form over 0.8 s in a
  ring 0.55 to 1 r from the middle, 0.7 r (at least 120 m) over the aim point, bobbing, then fall in
  `waves` over `over` s, each in 0.35 s, onto a point of a gash line of the lattice (so the swords
  strike where the gashes open); each stands with two fifths of its blade in the ground for 4 s and
  fades over a second. At the first strike: one `deform` lattice (r, spacing, gash, gashDepth, a
  random angle), `mark` lattice (gone 1, 1.4 x the gash wide) and disc (cut 0.3 m), the trees inside
  diced (up to 120: the top above a random 0.3 to 0.6 of the height thrown, a log of its trunk for
  the 80 nearest), a ring of light at the edge, a ring of dust racing out to 1.3 r, a flash; dust and
  sparks where swords strike (four bursts a frame at most), a shake each frame swords land.
- **Heaven-Splitting Cleave** (`cleave`): a colossal sword (`fx.giantSword`, `swordHeight` long, 0.6
  of the width wide, at least 12 m) rises out of the light at the start of the line, a little ahead
  of the flier, over 1 s, tilted back, then falls forward along the view's heading in 0.45 s. Where it lands: one `deform` cut from the aim
  point along the great circle of the heading for `length` (width, depth), `mark` capsule r = width
  gone, `ctx.sky.cut` along the whole line through every layer (a vertical plane, life 600 s), a line
  of light across the sky over the line (`fx.skyLine`, `skyLine` wide, 2.5 km up, 90 s, fading over
  its last 30), the water parted along it (`ctx.water.part`, 10 s), a flash (light and picture), the
  heaviest shake, `cleave` and `rumble`. A line of glints runs along the ground from the aim point to
  the end in 1.4 s, the ground splitting 0.25 s behind it: dust and chips thrown up along the stretch
  passed (two bursts a frame), rocks flung out of the canyon in its first 3 km (40 at most), and the
  trees within 1.5 widths of the line in its first 2.5 km (120 at most) thrown aside and up as the
  split passes them. The pose is held while the sword rises (`hero.cast.hold`).
- **Sword Domain** (`domain`): a dome of sword light (`fx.dome`) opens round the ground under the
  flier in 0.5 s, glints flicker over it, it fades over its last second (`life`). When open: one
  `deform` lattice (r, spacing, gash, gashDepth), `mark` lattice (gone 1) and disc (cut 0.2 m: trees
  and grass cut to the root), the clouds above cut in a lattice (`ctx.sky.lattice`, period r/4, bars r/40
  wide, turned to the ground's lattice, life 300 s; six `ctx.sky.cut` where the sky has no lattice), the trees inside diced over the dome's life (up to 120, nearest first), a ring
  of light at its edge, a ring of dust racing out, dust over the disc, a flash, a ring on water. The
  pose is held while it lives.

Bounds a frame: things thrown at most `THROW_FRAME` (10) from the queue, plus 3 rocks of the
cleave; `treesIn` at most once a frame (once a cast, or once a qi stretch); the height function at
most `GROUND_FRAME` (12) times; a dozen particle bursts at most. A cast throws at most 120 trees,
80 logs and 40 rocks (the debris pool holds 384).

## Tests

`scripts/powers-sword-test.mjs` (a second, in `./scripts/all-node-checks.sh`): each ability against a
stand-in ctx that records every call (a made-up wood, a smooth world with one hill), stepped in
0.05 s to its end, at charge 0.15 and 1: it ends; the deformations and marks of section 7 with
the sizes of powerDefs (the qi's planes add up to its range and lie level 4 m over the aim point,
the cleave's cut is its length along the ground and along the heading, the lattices' numbers);
the sky cuts, the water parted, the swords all struck, the trees diced or thrown; the work a frame
bounded; two runs give the same calls (the swords' places included). Seen to fail: the throw
budget lifted (63 thrown a frame), `Math.random` in the swords' places (two runs differ), a wrong
shave (the planes' check).

## Shared services touched

- `scripts/all-node-checks.sh`: `powers-sword-test` added to the list (commit 5dd1e43; again in the merge c747439).

## Pictures

`docs/shots/powers/sword/`, from frozen builds, `hero=1`, at the wood300 bookmark's hour. The view
(V): lat -58.68 lon 26.99, 900 m over the sea (about 400 m over the wood), heading 100 (over the wood,
away from the sea to the west), pitch -35. Small first (440 x 206), the full size after.
- Myriad Swords, charge 0.6 (r 346 m, 558 swords), V: `myriad_1_form` (0.6 s: the ring of swords
  formed over the wood), `myriad_2_strike` (1.9 s: raining down, the disc cut bare),
  `myriad_3_after` (7 s: the lattice of gashes, the swords standing in it, fading).
- Sword Qi, charge 0.6 (span 495 m, range 16 km, shave 182 m), V: `qi_1_cast` (0.15 s: the crescent,
  a bar of light across the view as it leaves the blade), `qi_2_strike` (0.9 s: the slice shaved
  through the rising wood ahead, flat-floored, its walls lit), `qi_3_after` (5 s).
- Heaven-Splitting Cleave, charge 0.6 (36 km x 146 m x 600 m), V: `cleave_1_rise` (0.8 s: the
  colossal sword rising out of the light at the start of the line), `cleave_2_strike` (1.9 s: fallen
  along the line, the light running on, the strip cleared), `cleave_3_after` (6 s: the canyon).
- Sword Domain, charge 0.35 (r 820 m, gashes 5 m wide and 19 m deep every 22 m), 210 m over the
  wood (700 m over the sea), pitch -30, the eye inside the dome: `domain_1_open` (0.4 s: the dome's
  lattice overhead, the wood still standing), `domain_2_strike` (1.6 s: the wood gone, the ground
  diced into blocks as far as the dome reaches, a lake inside cut too), `domain_3_after` (4.5 s: the
  dome gone, the diced ground and the wood beyond its edge).
- From the air, 2.6 km over the sea, heading 100, pitch -30: `cleave_air_charge015` and
  `cleave_air_charge1` (4 s after, a tap against full charge: a thin line against a canyon cut into
  the ridge ahead, the far part under the clouds), `myriad_air` (full charge, 7 s: the swords' dome of
  light standing over the land), `qi_air` (full charge, 6 s: the ridge ahead shaved level, the swath's two walls standing in it).

The full-size set was taken from a frozen build (b4) made before the review fixes of 98fce17
(cool-downs a slot, debris in the eye's slice, the damage map's wide window fading at 6.5-7.5 km);
nothing in sword.js depends on them, and the merged branch builds and passes with them.

What the pictures changed:
- The cleave's colossal sword first rose over the flier's own shoulder: the eye was inside its glow
  and the picture was a pale wall (`cleave_1` of the first run). It now rises from the start of
  the line, in front of the flier, 0.35 of the canyon's width wide, and falls along the line.
- The domain at a tap from 400 m up opens round the ground under the flier, out of a following
  camera's view; a view from 70 m over the wood did not settle in 45 minutes here (trees near):
  it is pictured from 210 m at a larger charge.
- The pictures before the screenshot cast waited for the scene (549ee66) were cast at frame 2:
  no trees had come in to be thrown. The full-size set is from a build with the wait.

Smoke (`npm run smoke -- --no-bench`) on a frozen build of the merged branch (c17c378): passed,
every shader within a phone's limits, none failed to compile.

## Behaviour changes

- The four sword abilities are cast in place of the placeholder (a flash and a small mark).

## Not done

- The domain is centred on the ground under the flier with radius r, as section 7 says; cast high
  up at a small charge it opens out of view below. A sphere round the flier (carving only where it
  meets the ground) would read better from the air; left as designed.
- Rocks in a cut's path are taken by the marks (gone) but not thrown as themselves
  (`rocks.rocksIn`/`take`): the cleave throws rocks of the debris' own make.
- The shared check list (`scripts/all-node-checks.sh`) conflicts at every merge, one line for every
  session's test: a glob over `scripts/powers-*-test.mjs` would end that (not changed here: it is
  the owning session's file).
