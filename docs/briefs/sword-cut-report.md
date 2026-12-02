# The sword's cut: report (2026-12-02)

Brief: `docs/briefs/sword-cut.md`. Branch `ccr-aa39490a-sword-cut` (from `ccr-aa39490a-qiw63x` at b6dbc50).

## 1. Where the cut lands: one surface each

What was wrong: the marker and the cut were two different things. The qi's marker was a strip on the
ground from under the flier along the aim, while the cut was a level plane 4 m over the aim point
starting at the aim point (a tree on lower ground missed, a hill above shaved, no way to tell); the
cleave cut the clouds 30 km past both ends of its line, through every layer, for 600 s; the domain's
marker showed the circle where a sphere round the flier meets the ground while the cut was a disc of
the full radius on the ground under the flier.

What changed: each cut is worked out once in `src/powers/swordSurface.js` and handed both to the ability
(`abilities/sword.js`) and to the marker (`Powers` -> `fx.marker`, the outline's points carry the
surface's height):

- **Sword Qi**: a ribbon of two planes, both level across the throw: the *dive*, from the hand straight
  down the line of the throw to the aim point, then the *sweep*, level 2 m over the aim point
  (`QI_CUT_H`, was 4), on along the aim's way to the range. A trunk is cut where the ribbon crosses it
  (the stump is that tall, the top thrown cut at that height), the ground above it is shaved down to it,
  the clouds are sliced only where it passes through them. The marker draws the ribbon's edges and its
  middle at the ribbon's height where it stands over the ground and on the ground where the ground
  stands above it (the shaved hill shows as the outline climbing onto it).
- **Heaven-Splitting Cleave**: a vertical sheet standing on the line from the aim point along the view's
  heading, its length long, its width wide at the ground, as tall as the sword: the canyon along the
  ground, the clouds cut only over the line and under the sword's top (two boxes on a long line, so the
  chord does not sag under the world's curve), closing in 2 minutes.
- **Myriad Swords**: the disc round the aim point (as before; the marker's ring is that disc).
- **Sword Domain**: the dome on the ground under the flier, radius r (the marker now shows r, as carved);
  the clouds diced only where the dome reaches into them (a column as wide as the dome where it meets
  the cloud's base; none if it does not reach it).

## 2. Stumps

- Qi: unchanged rule, now exact: every top thrown is cut where a plane of the ribbon crosses its trunk
  (`scripts/powers-sword-test.mjs` checks each against the planes), and the damage map's `cutPlane` is
  the same plane, so the stump drawn is the same height.
- Cleave: inside the canyon (to the middle of its walls, 0.85 of the half-width) what stands goes with the
  ground (`gone`), the trees thrown falling into the opening canyon; on its lips (to 8 m beyond its
  edge) everything is cut at 1.2 m (`cut`) and the tops topple into the canyon. The lips' trees are asked
  for one lip a frame after the strike (the nearest to the line would all be inside it).

## 3. The ground: how fast, how it looks

Measured first (`scripts/cut-ground-time.mjs`, the real game in play mode at the opening place, a
Cleave at 0.6 aimed from the walker's eye, `Terrain.deformStats`): 21 drawn patches touched, 21 built again
in 875 ms of the workers' time (42 ms a patch); a second run 24 drawn, 26 built, 1010 ms (39 ms a patch).
Over the phone's 3 workers that is about 0.3 s of building (at this machine's speed a core; a phone core
perhaps half again slower), and the set lands in one frame when the last is in: the canyon is drawn about
0.3 to 0.5 s after the sword lands, while its line of light is still running (1.4 s) and before the dust
thrown behind the light has settled. The rebuilds already go nearest the eye first (`_refreshDeforms`);
no change was needed there. (The second run was meant from 300 m up: play mode starts on foot whatever the
address says, so it is the same place again; from the air the patches touched are coarser and fewer.)

Changes:
- The canyon's look: the height function now says how far a deformation lowered the ground (`hs.dug`);
  the patches take less of the sky the deeper the cut (`chunkBuilder.js` `DUG_SHADE` 0.55, an e-fold of
  `DUG_DEPTH` 120 m, packed into the cavity term the shader already reads: no new texture, varying or
  uniform): the walls go from raw rock at the lip, banded by the strata as before, darker down to the
  floor; the floor of a cut (bare where nothing is left standing) is broken rock mottled with paler stones
  instead of earth where it lies deep.
- While the ground of a cleave is still being built again for the picture, its dust hangs over the near
  3 km of the line (at most 8 s): never a glimpse of the old ground through the strike.

## 4. Water: what fills and what stays dry

The rule (`src/terrain/height/deform.js`, the op and `resolveDeform`): a cut fills with water only where
it is joined to water: from every place its line crosses the sea, a lake or a river, outward along it
while its floor lies under that water's level and the ground beside it holds the water; where the ground
beside it is lower than the water, the water runs out there and the level is that ground's (it fills to
where it spills). Anywhere else it stays dry, however far under the sea's level its floor lies. A river
crossed stops flowing where it is cut, fills the cut to where it spills, and its bed below the crossing
runs dry as far as it can be followed down its flow (a `dry` record, 4 km at most); above the crossing it
runs on. Water coming into a cleave's cut comes in from where it joins over seconds (at least 40 m/s,
the longest reach in 25 s: `powerWater` `part` with `fill`); a cut joined to nothing parts the water it
crossed for 10 s as before. The first 3 km of a line are asked every 4 m (a stream a few metres wide is
seen), the rest as before.

Checked at three places on Haven (`scripts/sword-water-test.mjs`, in `all-node-checks.sh`): a cut from
the shore at 62.5 S 28.5 E into the sea fills to the sea's level along 1.8 km of old land, its water
coming in from the sea's end; a cut 1 km deep through the wood at 58.68 S 26.99 E (no water on its way)
has its floor at -250 m and stays dry; a cut across the stream at 58.508 S 27.098 E fills to 558 m
(the stream's surface 589 m; the lowest ground its walls stand on, where the water would run out), the
stream's bed 300 m to 1.5 km below runs dry and above it the stream runs on. `deform-test` C1 now asks
the new rule. Seen to fail: `--break river|dry|inland`.

## 5. The clouds

- The cut no longer narrows as a whole: it stays whole for 30 % of its life, then closes in pockets, the
  cloud flowing back in from its edges unevenly along its length and depth (`SKY_DIST` waves; how far it
  has closed packed as the length of the cut's thin axis, no new uniform), shut within its life (120 s
  for every sword cut; the cleave's 600 s and the qi's 400 s gone).
- The cloud beside a fresh cut is pushed aside: denser by up to 1.45 in a band beside the gap, easing
  away as it closes (the low layer's readers: the march, the surface, the far shell, the field; the
  readers in the planet's axes, the shade atlas and the upper shells, take at most 1).
- Nothing glows after the strike: the qi's light goes out with its crescent, the cleave's when its line of
  light has run, the swords of Myriad stand 1.2 s (was 4) and their ring ends with the last strike, the
  domain's light with the dome; the glints along the ground live under a second. The test checks that no
  light, ring of light, glint or sky glow of any of the four is alive 2 s after the strike.

## 6. The phone

No new texture, varying or uniform anywhere: the cut's closing rides in the length of a vector already
sent, the canyon's depth in the cavity term already read. The sky's cut costs a few sines more where a
line of sight passes near a cut (the existing `power-sky` saving thins the marks). No new governor step.

The cast's own work (the main session's profile found resolveDeform at 15 ms on the qi's cast frame):
a plane (the qi) has its water asked coarsely, 1.3 ms for a 5 km stretch 1.7 km wide (one stretch at the
cast, the rest as the crescent reaches them); a cut (the cleave) asks its first 1.2 km every 8 m at 3 m
detail (a stream a few metres wide) and the rest in steps as wide as it, 7 ms for 64 km here (was 13),
on the fourth frame of the sword's rise, away from the cast's frame and the strike's; tracing a river
below a crossing adds a few hundred questions when there is one. The marker of a widening band is built
again about every other frame while it grows (some 330 questions of the height function at a coarse
detail, about a millisecond here).

## Checks

`scripts/powers-sword-test.mjs` (extended): the marker's points lie on the planes cut (150 points, 0
outside every swath); every top thrown is cut where a plane crosses its trunk; the qi's ribbon (a dive
holding the hand and the sweep's start, the sweep level 2 m over the aim point); the cleave's lips cut
and its inside gone, its clouds cut over the line alone under the sword's top; no glow alive 2 s after
the strike; every cloud cut closes within its life (stepped in the sky's own list). `power-sky-test`
(extended): a fresh cut pushes the cloud aside; a cut closes in pockets; its waves in the GLSL as in
the JS; its signed distance never overshoots. `sword-water-test` (new). Deform, damage map, sky tests
pass. `./scripts/all-node-checks.sh`: failed none. `npm run smoke -- --dist --dsf 0.5 --limit 7000` (a build of
this branch): passed, every shader within a phone's limits, none failed to compile.

## The owner's later words (2026-12-02, through the main session)

"the cutting should be a bar that expands in width till I choose to stop no limit but more precision as
well and it should cut even trunks down further if I want":
- Sword Qi's band widens for as long as it is held, with no cap: 40 m, then 500 m more quickly over the
  first second or so, then 300 m a second (720 m at 1 s, 1 040 m at full charge, 1 740 m at 4 s;
  `powerDefs` `spanGrow`, `spanHeld`). Its range and shave still come from the charge.
- Its middle line runs from the aim point along the view's own way over the ground (on the screen,
  straight up from the reticle; it was the hand's line to the aim point, off by the hand's place).
- Its height over the aim point: 2 m by default; the mouse wheel while charging (x1.35 a step, down
  lowers) or the finger dragged up or down on the held button (x16 at the full drag), 0.12 m to 32 m
  (`cutAt`, `cutHeld`). The stumps are that tall.
- The reticle's text says "N m wide · h m up"; letting go casts exactly the marker's numbers
  (`Powers._sizeOf`, checked in `powers-controls-test`). The marker is built again only when its start
  moves 0.3 m (or 0.2 % of its distance) or its width or height by 1 %: steady while the aim is.
- The marker (the main session's note): a faint band at the blade's height, brighter near its start,
  seen through the canopy it passes under; bright edges; solid where the ground rises through it. The
  same two draw calls (`MARK_POINTS` 160 to 256).
- Myriad Swords, the Cleave and the Domain are as before: their sizes stop at full charge.

## Pictures (`docs/shots/sword/`)

Small (880 x 412 at 0.6), from frozen builds of b6dbc50 (before) and of this branch, at the wood300
bookmark's hour, `hero=1`.
- `qi_marker_before_after.png`: Sword Qi charging at 0.6 over the wood (`castcharge=1`, new: a charge's
  marker in a picture). Before: a strip on the ground from under the flier; after: the sweep from the aim
  point (its edges and middle). `qi_marker_band_before_after.png` and `qi_marker_band.png`: the band (translucent, the wood seen through it, bright edges, from the aim point up the screen).
- `qi_side_before_after.png`: a qi at 0.6 aimed 50 degrees to the right, 1.2 s on: the sweep shaves the
  rising wood level, its walls standing. Alike from 400 m; the stumps are too small to see from there.
- `cleave_400m_before_after.png` and `cleave_close_before_after.png`: the Cleave at 0.6, 6 s on, from about
  400 m and about 150 m up. Before, the wood was bared to twice the canyon's width; after, it stands to the
  canyon's lips and the walls darken down to the floor.
- `cloud_cut_0_20_60_120s.png` (and `cloud_along_*s.png` whole): the Cleave at full charge from 2.6 km,
  looking along its line: at 20 s a clean gap through the high cloud and a notch in the bank, narrower at
  60 s, gone by 120 s.

## Not done

- The canyon's walls: their texture streaks down them (the ground's detail laid from above, stretched on
  near-vertical faces) instead of showing level strata; the strata bands by height are there but weak
  against it. Wants the detail laid across steep faces (a third projection) in the ground's shader,
  which is at 15 of 16 textures.
- No picture of a cut from land into the sea filling: two views meant for it aimed out over the sea (the
  coast near 62.5 S bends nearer than scouted). The rule is checked in Node (`sword-water-test`).
- Side-on cloud pictures: the cut aimed 70 degrees aside ran out of the frame; the series along the line
  is the one kept.
- The trees the qi will cut are not marked on their trunks in the marker (it would need the trees' list
  each time the marker is built).
- "Lifted a little": the cloud pushed aside is denser beside the cut but not raised.
- The full-size (1.25) set: not taken (each small picture took 15 to 30 minutes here).
