# The far land and the water from the air: report (brief: `land-water-from-air.md`)

Branch `ccr-aa39490a-land-water`. Pictures: `docs/shots/land-water/`. Kept up to date piece by
piece; the newest hand-back is at the end.

## 1. What the picture is made of (before any change; frozen build of 9c31004)

How it was found: one view loaded once (`scripts/sky-probe.mjs`), then a part switched off and
the view pictured again, the switches adding up. Parts of the ground's shader were switched off
in the loaded page by swapping a line of its text and compiling it again (`material.fragmentShader`
with `needsUpdate`): seconds a try, no new build. Colours are display levels of 255, means of a box.

### 1.1 Why the far plain is dark (`q1_air1k_suspects.jpg`: `shot=air1k`)

| what | as the game is | clouds out | ... and haze off | clouds out, grade off |
|---|---|---|---|---|
| the wood near by | 56 86 44 | 74 104 56 | 78 108 43 | 82 99 62 |
| the plain 6 km off | 73 102 105 | 102 128 125 | 100 127 57 | 107 125 127 |
| the plain 15 to 25 km off | 85 115 129 | 114 139 148 | 97 129 96 | 117 136 150 |
| the lake | 51 84 120 | 74 108 143 | 52 85 132 | 84 107 138 |
| the mountain in the Sun | 171 120 106 | 205 147 130 | 210 151 131 | 187 147 141 |
| the sky just over the horizon | 108 129 143 | 117 145 162 | 122 149 165 | 119 142 163 |

1. **The air is the cause, by its colour and not by its amount.** With the haze off the same
   plain is a sunny green to the horizon (100 127 57 at 6 km), and a second lake shows that the
   haze hides. With it on, the plain goes from green to a slate teal in the first 6 km and then
   hardly changes: 6 km (102 128 125), 20 km (114 139 148), the sky at the horizon (117 145 162).
   The air's own light over a long path is that slate blue-grey: no lighter than a wood in the
   Sun, a third darker than the lit mountain (205 147 130), and cool. So distance takes the
   colour out of the land and puts no light in: all of it lands in one dull teal, with no steps
   (the three boxes from 6 km to the sky are 20 levels apart).
2. **The cloud in picture 06 takes another quarter off everything** (the whole picture: near
   wood 74 -> 56, far plain 114 -> 85, mountain 205 -> 171): its shade on the land under it and
   the meter making room for a white cloud over a third of the frame. That is what made "dark
   teal" of "dull teal". (The sky's, not this brief's.)
3. **The land itself**: the plain is wood from edge to edge, and a wood's green is half the
   mountain's brightness even after the ground helper's lift. Not the cause of the teal.
4. **Not the cause**: the grade (the far plain is the same with it off: 114 139 148 against
   117 136 150); the far forest's trees (taken out: 1.3 % of the picture changes, the plain's
   box not at all); the raised canopy is the wood's green near by and is under the haze beyond
   6 km; the exposure (3.06 in both).
5. **The lake is navy** because water from the air is one albedo lit like matte ground (see
   1.3); the haze makes it lighter with distance (52 85 132 without, 74 108 143 with).

### 1.2 Why the mountains are stains (`q2_mountain_suspects.jpg`: the big mountain from 2 km at
noon, `shot=ledge&alt=3500&heading=250&pitch=-6&t=4&debug=noclouds`; the view holds: the range
fills the right half; `before_mtn_2km_noon_clear.jpg`)

- **A far mountain side is lit in soft ramps on round normals.** Its light is the painted two
  tones (`paintLit`), then the relief light (a Sun held at 35 degrees) and "planes" (a wide ramp
  that darkens faces turned from the Sun), all read from the patch's normal map, which far off
  is smooth: so every face shades into the next. With the relief light and planes off the
  brown and mauve clouding goes and nothing takes its place: there are no facets from afar at
  all (the look's `facets` is for near rock). The brown is the planes' ramp over the map's pink,
  the mauve and violet the land's own baked shadow in the sky's violet light (soft, a texel wide).
- **The colour under it is the land's map**: pink heath, ochre, yellow and green patches each a
  few hundred metres across with soft edges. The painted patches (2) change next to nothing on a
  mountain (their weight is the ground's flatness).
- **The thin dark level lines** are the rock bands (in 3): on a flank the maker left at one
  slope they are ruler lines, some 20 of them across the opening mountain.
- **The pepper specks are the far rocks** (`q2_air1k_specks.jpg`: every speck goes with them),
  each a dark dot with a light one beside it, a pixel or two across from 1 to 3 km.
- **The snow line** is the map's own pale colour (a texel is tens of metres) times a zone by
  height: its edge is a soft wavy blur, white running into pink over some 100 m.
- **Ridge lines** exist only where the sky is behind them: inside the range a nearer ridge
  against a farther one is the same pink, and the haze between them (a few levels in 5 km) is
  not enough to part them.

### 1.3 What a lake from the air is made of (`q3_lake400_suspects.jpg`: `shot=wood300`)

| the lake from 400 m | near (300 m) | middle (1 km) | far (the top of the picture) |
|---|---|---|---|
| as the game is | 76 114 163 | 82 119 165 | 141 165 188 |
| clouds out | 76 112 160 | 81 116 161 | 135 160 184 |
| ... and haze off | 78 115 162 | 81 117 163 | 125 153 187 |
| ... the water mirroring as on foot | 68 105 153 | 85 117 159 | 148 161 178 |
| ... no sky in the water at all | 71 108 156 | 76 112 157 | 116 144 170 |

- **Its colour by depth**: pale sand to turquoise in the first 5 m (`tg`), then one slate blue
  whatever the depth (the sea's colour pulled toward grey from the air). On this lake that is a
  rim a few pixels wide and one flat fill.
- **The sky in it is five levels of 255.** From the air the mirrored direction is turned to
  straight up (the zenith, the sky's darkest blue), the share is the grazing-angle rule with a
  floor of a tenth, and it is divided by the look's extra sky light (3.3). Taking the sky out of
  the water altogether moves the lake by 4 to 8 levels. What is left is the water's own albedo
  lit by the Sun as matte ground is: a painted floor.
- **Its sheen**: the Sun's glint is there, narrow, and at noon it lies in the water toward the
  Sun's side only (this view looks away from it). No path of glitter: far off the water's
  normal is the plain vertical.
- **Waves**: the long waves are drawn while a wave is over two pixels long and lakes have a
  fifth of the sea's; the ripples only tilt the normal, and the normal changes only the sheen
  (five levels) and the glint. So nothing of a wave can show in the colour from any height.
- **With height and distance** (`waterAir`, `waterFar`): from 20 to 150 m up the mirror turns
  to the zenith and the deep colour to slate; beyond 1.5 to 6 km the shore becomes a soft margin
  and the shallows a greener water. Nothing gets lighter toward the horizon but by the haze.
- **No horizon in 03**: not the air and not mist (the haze off changes nothing in the water).
  The view is 55 m up and pitched 28 degrees down: its top edge is 2 degrees over the level,
  and on this world the horizon from 55 m is 5 km off and 1.2 degrees under the level, so the
  horizon is the picture's top 8 pixels; the far shore lies beyond 5 km, under the horizon. In
  05 (pitched 35 degrees down) the horizon is outside the picture. What the frame holds is
  water alone, and water is one fill. (A second look from 55 m at a level pitch is rendering.)

**The parked branch `origin/ccr-6f4f9272-water`**: its from-the-air commit (2f41338) is three
small things in the ground's water: an inland water's glint an eighth as rough as the sea's
(tighter), its deep colour greyer, its mirror's floor 0.3 instead of 0.1 ("more sky"). The
first serves a path of glitter and goes in with the water work; the other two are replaced by
what 1.3 calls for (a mirror of the sky where one looks, not of the zenith). Far rivers as
ribbons, falls, surf and the wider beach change the hydrology and the patch builder (49 files):
not this brief's, left parked.

### What follows from it (the plan)

- **The far land**: from the air the air's own light paler and warmer over a long path, so the
  plain grows lighter with distance (in `look.js` as a number of the look, applied where the
  haze is worked out so ground, trees and canopy agree; nothing at eye height). Mountains: the
  relief light's ramps replaced by two tones cut on faceted normals (the slope's direction in
  whole steps), the snow line cut sharp, the rock bands broken, the far rocks' specks left to
  the rocks' own rule (their reach from above is already cut; not this brief's file).
- **The water**: the sky where one looks (pale toward the horizon) in place of the zenith; a
  path of Sun glitter from the ripples already read; cat's-paws (ruffled and slick stretches)
  by arithmetic; three bands of depth. No new read.

## 2. The far land from the air (what changed)

Everything here is by height (`aloft`: nothing on foot and up to 20 m over the ground, all of it
from some 80 to 150 m) and by distance; nothing hangs on where one looks. No texture added, no
read added (see "Counts").

1. **The air's own light grows paler and warmer over a long path** (`look.aloft.pale`, Haven:
   `[2.0, 1.6, 1.2]`; `render/look.js` -> `G.uAirPale`; `airPale` in `render/lightingGlsl.js`,
   called where the haze is worked out for the ground's vertices, trees, grass, far forest
   (`hazeAffine`) and for small things (`hazeOverGroundFull`), so all agree). The air's light
   is multiplied by up to that colour by how much of what is behind it the air hides (nothing
   near by or straight below, all of it where the air hides two fifths). From 1 km with the
   clouds out: the plain 15 to 25 km off 114 139 148 -> 137 152 147, the lit mountain and the
   near wood unchanged. Tuned in one loaded view (1.45/1.35/1.2 by plain opacity: next to
   nothing; 2.5/1.8/1.15: the far third of the picture a cream fog).
2. **A far mountain in two tones cut clean** ("THE GROUND FROM AFAR, 3", `kc`): from the air
   and beyond 1.2 to 3 km, a slope is in the light or out of it with a narrow edge (where it
   turns from the relief light's Sun), in place of the two wide ramps; the planes' ramp and the
   rock bands (the ruler lines) fade out where the cut is in (on foot both are as they were).
   **One shade colour**: the land's own shadow and a cloud's on such a slope are the same shade
   as a face turned from the Sun (four tenths of the light; at three tenths the shade was a muddy dark, 56 % of the light under a cloud), not a darker one inside it: a
   hollow in shadow was an ink blot once its edge was sharp.
3. **The snow line cut sharp** from the air beyond 0.7 to 2.2 km (`snowCut`): the map's pale
   blur is cut at a level, and snow lies on a mountain's steep faces too.

Not changed: the far rocks' specks (the rocks' own files; their reach from above is already
cut to 0.45), the land's colour map, the painted patches (2).

**Found and not mine** (`found_canopy_wedge_air3k.jpg`): the dark teal wedge beside the lake in
08 (`shot=air3k`) is the raised canopy ("THE GROUND FROM AFAR, 1"), not a shadow and not the
air: it stays with the land's shadow off, the haze off and the far trees out, and goes with
`vShell = 0`. Its edges are straight, as a patch's are. For the wood helper.

## 3. The water from the air (what changed)

All of it in the ground's water, by `waterAir` (the same height rule), nothing on foot; no read
added (the glitter uses the foam's lace and the ripples' third channel, which the water read
already).

1. **Its colour in bands of depth** (`waterBands`): pale green shallows to 1 m, a blue-green
   shelf to 5 m, a darker one to 15 m, then the deep's slate; clean edges that follow the bed.
   Before: turquoise gone by 5 m and one fill beyond.
2. **The wind on it**: stretches the wind has ruffled, darker and bluer and mirroring less,
   beside slick ones, some 150 by 400 m, drawn out down the wind, with soft cut edges; and long
   streaks down the wind (9 by 110 m) while a streak is over a few pixels. Two noises by
   arithmetic, fixed to the water (they do not travel). The streaks go with the governor's
   `water` step.
3. **The sky where one looks**: still water mirrors the sky as far over the horizon as the eye
   looks down on it: the zenith's blue under the traveller, the horizon's pale sky far off, by
   the grazing-angle rule. The horizon's colour is the air's own light over a long path, which
   the ground's vertices have already (`vHazeL / (1 - vHazeT)`). So a lake pales toward its far
   shore, the shore stands dark on it, and at a level look there is a horizon.
4. **The Sun's path**: a lobe round the Sun's mirror place on level water (a roughness of
   0.085 to 0.23 by the wind, less inland: the parked branch's "tighter glint"), broken into
   points of light where a pixel can hold one (the lattice of the first version, points in
   rows 13 m apart, is gone with the ripples' channel added to the lace's).

Views and pairs: section 7.

## 4. The far land, before and after (both halves on one head)

Before: the head this branch stood on at ce29697 with this work's source changes taken out
(the reverse of its diff, built in a tree of its own). After: the same head with them (the
build of f7a9697's land). Reference size (880 x 412 at 1.25). Pairs in `docs/shots/land-water/`
(before above, after below). (Hand-back 2's nine pairs, taken on 769590f with the first cut,
are replaced by these.)

| view | pairs |
|---|---|
| `shot=air1k` | `pair_air1k_noon.jpg`, `pair_air1k_opening.jpg` |
| `shot=air3k` | `pair_air3k_noon_floor.jpg` (`debug=floor`) |
| the big mountain from 2 km (`shot=ledge&alt=3500&heading=250&pitch=-6`) | `pair_mtn2km_noon.jpg`, `pair_mtn2km_opening.jpg`, `pair_mtn2km_noon_floor.jpg` |
| 300 m over the opening place (`shot=ledge&alt=1813&heading=235&pitch=-10&t=4`) | `pair_air300_noon.jpg` (the cut from near, over open ground) |

(The brief's mountain view holds: the range fills the right half. At noon the day's heaps
stand over it; the floor's pair, where the clouds are thin, shows the range best.)

`shot=air1k`, box means of 255, before -> after:

| | the plain 15 to 25 km | the plain 6 km | the wood near by | the lake | the lit mountain |
|---|---|---|---|---|---|
| noon (under the cloud) | 89 118 132 -> 112 131 131 | 77 105 108 -> 78 105 106 | 54 84 46 -> 52 82 45 | 54 87 123 -> 64 95 121 | 176 123 109 -> 165 116 103 |
| the opening hour | 113 131 137 -> 139 147 136 | 99 117 113 -> 103 119 112 | 68 91 48 -> 66 89 46 | 80 103 134 -> 92 110 131 | 191 128 112 -> 181 121 108 |

What the pairs say, plainly:
- The far plain is a quarter lighter and warm where it was slate (the red up by 23 to 26
  levels, the blue not at all); the near wood is the same to two levels. The plain at 6 km has
  not moved: there the air hides too little for the rule to act, and the wood's own green is
  what one sees. The whole picture is some 5 % darker in the lit mountain (the meter making
  room for the paler distance).
- Under the broad cloud of 06 the far plain is still the darkest thing after the lake: the
  cloud's shade is the sky's, and this work does not undo it.
- The mountain is light and shade in faces (section 5), with no ruler lines. The far range's
  shade is lighter than it was (one shade colour, and the paler air): its relief is flatter
  than before from 10 km. The pepper specks (far rocks) are as they were.
- The snow's edge is a line.

## 5. The mountain's shade as faces (after hand-back 2; the owning session's note)

**Why it came out round.** The cut of hand-back 2 asked the cosine between the slope and the
relief light's Sun, which is the slope's direction and its steepness together. Across a flank
the direction holds and the steepness goes up and down (the far normal map is not a blur: it
shows every undulation, a texel some 5 m), so the cut wandered wherever a flank steepened or
eased: blots with round outlines.

**Looked at alone** (`mtn_alone_grey_cut_by_direction.jpg`: the mountain from 2 km with its
albedo a flat grey and only the two tones; and four cuts tried in one loaded view):
- by the cosine (hand-back 2): blots;
- **by the slope's direction alone** (which side of the Sun's side its fall line runs to,
  whatever its steepness): the shade lies in faces, the largest a kilometre and more across,
  whose edges run along ridges and down gullies for hundreds of metres, gently bent;
- by the mesh's own triangles (the geometric normal), with either rule: planes, but every edge
  a row of saw teeth 15 m long (a patch is 40 quads across).

So the rule is the second (`airFace` in `render/fromAir.js`; in the light: slopes whose fall
line is within some 100 degrees of the Sun's side). `from-air-test` holds a flank whose
steepness goes from 10 to 50 degrees to one face (`--break steep` fails it).

**What is still not a plane**: where a gully is broken ground (the middle of the picture) its
shade is still a string of patches; and where the cut comes in with distance (1.2 to 3 km from
the eye) the shade's nearer end fades over that stretch instead of ending at a ridge: seen from
2 km, a soft arc across the nearest flank. The near ground's own light knows no such faces, so
the two cannot meet in a line.

**The arc, mended** (`mtn_alone_grey_cut_from_near.jpg`; the owning session's note: let the cut
come in by a face's size in the picture). The cut now comes in between 200 and 600 m from the
eye (it was 1.2 to 3 km): from the air a face some hundreds of metres across is a hundred
pixels and more at every distance between there and 3 km, and under it a face no longer fits
the picture and the ground keeps its near light. The shade's faces now run to the nearest
flank and end at ridges. It costs arithmetic on the slopes between 200 m and 1.2 km seen from
the air (no read; the counts will say). Tried and dropped: asking the face of the patch's
normal map alone (to keep the near ground's grain out of it): the kilometre-wide face broke
into streaks; the ground's whole normal, with the far relief in it, is what makes a face.

## 6. Nothing changes at eye height

`shot=ledge`, `sun`, `dusk`, the same two builds as the land's pairs (before: this work taken
out; after), 528 x 247. Pixels more than 8 levels of 255 apart: `ledge` 2.6 %, `sun` 2.1 %,
`dusk` 10.5 %, and every one of them a blade of grass
(`eye_height_dusk_ledge_before_after_difference.jpg`: before, after, the difference x 6; the
mountain, the far wood, the lake's mist and the sky are black in it). The parts of the pictures
with no grass in them differ by at most 6 levels (`ledge`), 2 (`sun`), 1 (`dusk`). The blades
sway in the wind; that two runs of ONE build differ by as much was not run here, so this is read
off the picture, not measured. On foot every term of this work has weight zero
(`from-air-test`, check 1).

## 7. The water, before and after (both halves on one head, as the land's)

| view | pair |
|---|---|
| the lake of `shot=wood300` from 400 m | `pair_lake400.jpg` |
| the same lake from 110 m over its middle, away from the Sun (`shot=wood300&north=-4000&alt=600&heading=185&pitch=-12`) | `pair_lake110_away.jpg` |
| ... toward the Sun (`heading=5&pitch=-15`) | `pair_lake110_toward_sun.jpg` |
| water from 500 m, toward the Sun (`shot=ledge&lat=-50.46406&lon=50.91133&alt=810&heading=45&pitch=-30&t=4`) | `pair_lake_from_500m_toward_sun.jpg` |

- **The brief's river from 500 m is not in it.** The fourth view was picked as the largest river
  near the opening place (`scripts/haven-rivers.mjs`: 80 m3/s); for the 5 km I aimed at it lies
  level at 310 m: a lake it runs through. The other streams there carry 0.2 to 3.6 m3/s; whether
  one shows from 500 m was not looked at. A river from the air is still to be pictured; its own
  colour (`riverBody`) is untouched by this work, and it takes the sky and the Sun's path as a
  lake does.
- What the pairs show: bands of depth along the shore; ruffled and slick stretches; the lake
  paling to a far shore that stands dark on it, and a horizon at a level look; the Sun's path.
- **The glitter's rows.** Its points first stood in rows 13 m apart (the detail tile's
  repeats); the ripples' channel broke that near by, and from 500 m they are gathered into
  drifts by a noise of the place. Beyond some 600 m from the eye, where the drifts fade (a pixel
  over 3 to 8 m), fine rows still show at the far end of the path in the 500 m view.
- The ruffled stretches are fixed to the water: they do not drift with the wind.

## 8. Counts (`scripts/ground-cost-run.sh --tiers`, 1936 x 906, the ground alone)

Before: the same head with this work taken out. Reads a pixel, all the ground / water pixels:

| view | before | after |
|---|---|---|
| the opening view (eye height) | 14.1 / 14.5 | 14.1 / 14.5 (every column the same) |
| 300 m up | 13.2 / 14.8 | 13.1 / 13.8 |
| 3 km up | 11.6 / 15.3 | 11.5 / 14.3 |
| the lake from 400 m (`lake400`, a view added to `ground-cost.mjs`; water 60 % of the ground) | 14.6 / 16.5 | 14.0 / 15.5 |

- **No read added; from the air a pixel of water makes one less** (the old mirror's read of the
  sky is made only between 20 and 80 m up, where it still has weight; the zenith's light comes
  from what the vertices carry). The first count found the opposite, one read MORE a pixel of
  water (16.5 -> 17.5): my `skyLight` for the zenith. Mended in 1a031a5, counted again, and the
  lake's picture is the same to one level of 255 in every pixel.
- **Arithmetic added on water from the air**: noises a pixel of water 1.5 -> 4.1 at the lake
  (the ruffles, the streaks, the glitter's drifts; eight integer hashes each). The streaks and
  the drifts go with the governor's `water` step (two of the 2.6); the ruffles stay.
- The land: no read, no noise; the two-tone cut is some twenty operations on slopes from 200 m
  out, in place of the planes' ramp where it is in ("planes" pixels at 3 km: 80 % -> 35 %).
- No new texture in any shader (`smoke`: every shader inside a phone's limits). No governor
  step added; the `water` step's label says what it now also leaves out.
- Not measured: time. Software WebGL counts a noise dear; what 2.6 noises on a lake cost a phone
  only its benchmark says (the row "the ground's shading" at a view with water).

## 9. Every behaviour change (all from the air only: nothing on foot or under 20 m)

1. The air's own light is paler and warmer the more the air hides (`look.aloft.pale`, Haven
   `[2.0, 1.6, 1.2]`): far land, far trees, far cloud and far water are lighter toward the horizon.
2. Slopes beyond 200 to 600 m are lit in two tones cut where the slope's direction turns from
   the Sun's side; the planes' ramp and the rock bands fade out there.
3. On such slopes the land's shadow and a cloud's shadow are no darker than a slope turned from
   the Sun (0.42 of the light): cloud shadows on mountain sides are weaker than they were.
4. The land's own snow ends at a line beyond 0.7 to 2.2 km, and lies on steep faces there.
5. Water: its colour in bands of depth; ruffled stretches and streaks; the sky by the angle one
   looks at (pale far off, in place of the zenith's blue); the Sun's path as points of light.
6. The governor's `water` step also leaves out the streaks and the glitter's drifts.

Other files touched: `scripts/ground-cost.mjs` (the view `lake400`), `scripts/all-node-checks.sh`
and `CLAUDE.md` (the new test), `docs/ARCHITECTURE.md` ("The land and the water from the air").
`render/lightingGlsl.js` and `render/globals.js` are outside the brief's list: the air's rule
must sit where the ground, the trees and the grass all ask for their haze.

## 10. Not done, and known

- A river from the air (see 7). The parked water branch's far rivers as ribbons, falls, surf and
  beach: left parked (hydrology and the patch builder).
- The plain 6 km off is as it was; under a broad cloud the far plain is still dark (the sky's).
- The far range from 10 km has less relief than before (its shade lighter).
- Broken gullies' shade is strings of patches. The far rocks' specks are untouched.
- The glitter's rows at the far end of the path from 500 m.
- The dark wedge of raised canopy beside the lake in `shot=air3k` (for the wood helper).
- No motion test was run (`npm run stability`): the two-tone cut is a threshold on the ground's
  normal, and whether a face's edge jumps when a patch hands over to its parent in flight has
  not been looked at. That is the first thing I would check before this ships.
- The phone has not seen any of it.

Checks on the final code: `./scripts/all-node-checks.sh` (none failed), `npm run smoke --
--no-bench` (10 checks, run on the tree of 1a031a5), `from-air-test` with each of its five faults
seen to fail.

LAND-WATER-DONE
