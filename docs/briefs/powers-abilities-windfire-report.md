# Powers, phase B: wind and fire (report)

Branch `ccr-aa39490a-powers-windfire`, begun from `origin/ccr-aa39490a-qiw63x` (merged again with
part F). Brief: `docs/briefs/powers-abilities.md`; design: `docs/briefs/powers.md` sections 4 and 7.

## What was built

`src/powers/abilities/wind.js` and `fire.js`: the eight abilities, through `ctx` only, every number
from `s`, randomness only from `ctx.random()`, time only from `dt`. `src/powers/abilities/abilityKit.js`
(new): small vector helpers and a throw budget, free for the other powers to use.

**Wind** (pale jade)
- *Gale*: the cone's line sampled 16 times at the cast to find where the wind meets the ground; a
  `press` mark (cone along the wind, amount 0.9, heals 20 s; a disc blown outward when aimed
  straight down); a gust along the aim every frame of its life (fading); jade streaks along the cone
  over its life; dust (land) or spray and a ring (water) along the footprint; leaves torn off the
  eight nearest trees; from charge 0.7 the small trees (8 to 28 m by charge) in the near half thrown
  along the wind (at most 40). Sounds gust and whoosh; a small shake.
- *Wind Blade*: a jade crescent followed in steps of at most 4 m at 140 m/s; once it meets the
  ground it skims it at `cutHeight` along the ground (a rise steeper than it can climb stops it);
  every 0.25 s a `cut` capsule mark of its width over the stretch flown (cut 0.12 m, mown to
  stubble, where it skimmed under 1.5 m; else cut at its height, so a blade thrown high crowns the
  wood), and the trees there taller than the cut thrown as cut tops the way it flew (at most 40);
  clippings (or spray) while it skims; it ends at its range or a rise in a gouge (`deform` cut 6 m
  long, 1.2 m deep) with chips and dust.
- *Tornado*: a funnel (`fx.tornado`, 300 to 1400 m tall by charge) walking the view's way at 12 m/s
  with a slow seeded wander, following the ground; a swirl gust every frame and a swirl field on the
  debris; a dust ring emitter at its foot (a waterspout of spray over water, rings); every 0.5 s a
  `gone` capsule along the track (r 0.7 r) and the trees within 2.5 r thrown up and round (at most
  40 thrown in any 6 s); a funnel cloud (`sky.cell`, funnel) over it moving with it, a hole in the
  clouds where it ends; the tornado loop sound; it fades over 2 s.
- *Cyclone*: `lean` out (amount 1, disc r, growing over 2 s), `press` out (heals 40 s), the eye
  (half the inner third) torn bare (`gone`) as the front reaches it; a lit wall of dust (`fx.ring`, dust)
  racing out; dust thrown up along the front ten times a second (bigger and denser at full charge); the trees of the inner third
  thrown outward as the front reaches them (at most 40); a clear eye in the clouds 3 r wide (life
  300 s); rings on water; a faint jade flash; gust sound; shake by distance.

**Fire** (orange and red)
- *Fireball*: a fireball (`fx.fireball`) with a trail of flame and smoke and its own light, flown
  from the hand to the aim point at 90 m/s (a hill in the way bursts it there; nothing met: it
  bursts in the air, no crater). The strike (shared with the firestorm's comets): a light and a
  flash, flame, sparks, embers, smoke and earth thrown; `deform` crater (crater, x 0.35 deep, a
  rim); `mark` burn to the burn radius and burn + gone 0.6 inside 0.4 of it; `ignite` (spreading at
  `spread` to `spreadMax`); the trees inside 0.4 burn thrown burning; a dust ring and heat shimmer;
  on water steam, spray, a ring and heat (boiling), no fire, no crater.
- *Flame Stream* (held): `fx.flame` and a flame emitter from the hand along the aim of the moment,
  its reach growing with the hold (to 90 m) and stopped where its line meets the ground (10 samples
  a frame); every 0.25 s there a burn mark and a fire (none within 15 m of one it lit); on water
  steam and heat; a light at its end; the roar loop. It ends a second after the let-go.
- *Firestorm*: 8 to 48 comets (fireball heads with flame trails, slanted in from one side) falling
  from 600 m over 3 s onto seeded points of the disc, each striking as above; to keep the ground's
  rebuilds few only 8 of them make craters and 12 light spreading fires (the rest burn their spot);
  the clouds over it lit red (`sky.glow`) and a pyrocumulus (`sky.cell`); a light over the area.
- *Inferno*: a white flash (power 6) and a picture flash; the shock: a wall of dust to 1.3 r and a
  bright front; `mark` disc 0.6 r burn + gone 0.8 + heat (cool 40), ring 0.6 to r burn + heat, `lean`
  ring r to 1.3 r outward 0.7, each growing with the shock; a crater of 0.08 r; eight fires round the
  edge (dry ground only); lakes inside boil (steam where the sampled ground is water); the trees inside
  0.3 r thrown burning; the fireball swelling to 0.25 r and rising to 0.8 r over 8 s with a column of
  smoke and flame; a mushroom (`sky.cell`, top `plume`) and a hole in the clouds 2 r; explosion and
  rumble; the heaviest shake of the two powers.

## Shared services touched (small named commits)

- `src/powers/powers.js` (commit 549ee66): a screenshot cast (`?cast=`) waits for the scene to have
  come in (terrain idle, the lakes' water tiles in, trees, far forest and grass not busy; at most 400
  frames) instead of casting at frame 2. At frame 2 a cast over the lake by the opening wood struck the
  lake's BED (the water had not streamed in) and `treesIn` found no trees (0 thrown); after it, 40.

- `src/powers/powers.js`, `src/core/params.js` (commit b055cf1): `?castturn=<deg>` aims a screenshot
  cast that far to the right of the view (the view restored after), so that a picture sees an
  ability from the side (a gale seen from behind shows nothing of the trees it bends).

## Behaviour changes

- The eight wind and fire abilities replace their placeholders.
- The inferno at a small charge (r under 150 m) has no mushroom stem; its glow on the clouds grows
  with the charge (0.4 to 1.5).
- The flame stream's drawn shape is 0.45 of the cone it burns and at 0.04 of its glow (a faint heat
  haze); its flame particles carry the fire (100 + 2 a metre of reach a second, from 120 + 2.5).
- Screenshot casts happen when the scene is in, not at frame 2 (all powers' pictures).

## Tests

- `scripts/powers-wind-test.mjs`, `scripts/powers-fire-test.mjs` (in `all-node-checks.sh`, a second
  each), on `scripts/lib/abilityCtx.mjs`: a stand-in of `ctx` over Haven's own height function with a
  made-up wood, that records every call frame by frame. Each ability at a tap and at full charge: it
  ends; its marks and deformations of the kinds and sizes section 7 gives; trees thrown within the
  budget; on water steam/spray and rings and no fire or crater; its work a frame bounded (tree lists,
  ground asked, particles, marks, deformations, debris, gusts); two runs give the same calls. Each
  `--break` (wind: mark, bound, random, end; fire: crater, water, bound, random) was run and fails.

## Pictures (`docs/shots/powers/wind/`, `.../fire/`)

Taken from frozen builds at the phone's shape (880 x 412, dsf 1.25), over the wood by the lake at
lat -58.68, lon 26.99, t=4 (at the opening hour that wood lies in mist), `hero=1`. A full set
(cast, strike, after, from the air, at a tap) for the strongest ability of each power; a strike
picture for each of the others (a picture here takes 25 to 35 minutes).

- Cyclone: `cyclone_1_cast` (0.3 s: the first trees lifting), `cyclone_2_strike` (1.4 s: the wood
  felled outward in streaks, a ring of trees in the air, dust), `cyclone_3_after` (6 s: the felled
  ring round the bare eye, dust drifting off), `cyclone_4_air` (900 m over a closed wood, 2.2 s),
  `cyclone_5_tap` (charge 0.15).
- Inferno: `inferno_1_cast` (0.15 s: the white flash), `inferno_2_strike` (1.5 s: the fireball, the
  shock's dust wall, the wood burning), `inferno_3_after` (11 s: the burnt disc, the column and the
  mushroom), `inferno_4_air` (1.5 km), `inferno_5_tap` (charge 0.15).
- Strikes: `gale_strike`, `blade_strike`, `tornado_strike`, `fireball_strike`, `stream_strike`,
  `firestorm_strike`.

Judged by looking, and fixed after it:
- the cyclone's eye was torn bare before the front reached it (now it grows with the front); a line
  of light for its front glared white over the lake and hid under the canopy on land (removed: the
  dust carries the front); from 900 m its dust was thin (made bigger and denser while it grows);
- the inferno's heat shimmer wobbled the whole picture (now weak, and only over the fireball); its
  mushroom's stem was a dark wall (narrowed, lighter, raised; the smoke column thinner); at a tap the
  stem rose 2 km over a 60 m blast as a pillar of light (no stem under r = 150 m; the glow on the
  clouds by the charge);
- the burnt ground was cream (part D's heat glow; fixed there, 076dfe0);
- the gale, blade and stream were first pictured from among the crowns, where nothing they do can be
  seen (the gale's cone did not reach the ground): taken again from 85 and 58 m over the ground,
  looking down where they strike.
- the flame stream was drawn as wide as the cone it burns (12 degrees): from behind the flier a
  glowing tube 40 m across that filled the view and took the exposure down (now drawn at 0.45 of it,
  dimmer);
- the gale and the wind blade were pictured too early (at 0.5 s a thrown tree has hardly tipped and
  reads as one standing; at 1 s the blade had not come down to the ground): taken later, from the side
  (`castturn`);
- From 1.4 km up a tree laid flat is drawn like a standing one (the trees seen from above, part E):
  the felled ring is lost there; it reads from 900 m over a closed wood.

## Not done / notes

- The flame stream does not read as fire (`stream_strike`): its shape (`fx.flame`, shared) is a
  smooth cone, drawn as a cream, yellow or khaki balloon over the view at every glow tried (0.6, 0.22,
  0.06, 0.04; with the shape left out, a picture had no balloon); and its flame particles (an emitter
  of 'flame', some 300 alive) did not show in any of the pictures, with the shape or without it. Left
  as a faint shape at 0.04; a flame of broken tongues belongs to that shader, and why the emitter's
  flames do not show to the particles.
- Known problems (for the thrown-tree drawing): round the cyclone, seen from above, the thrown trees
  are large flat yellow ellipses tens of metres long (`cyclone_4_air`); and from 900 m the trees the
  cyclone lays flat read as standing (the dust disc carries it there).
- Shapes over the picture from behind the flier: the flame stream's was the one (trimmed, above); the
  others are drawn where they strike, away from the eye.

- At t=4 the sky over the wood is clear: the holes, cells and glow in the clouds (called as part H's
  interface says) are not in these pictures.
- Firestorm: craters only for 8 comets (deformations few), spreading fires for 12.
- The strike moments of the fireball and the stream are chosen by their flight and hold times, not
  found frame by frame.
- Cast and after pictures only for the cyclone and the inferno.
