# Roadmap

The owner's roadmap, in order. Work one milestone at a time, to its checkpoint, following
"How to work on every milestone" in `CLAUDE.md`. "continue" from the owner means: a
milestone at `checkpoint sent` is accepted (mark it `done`), then start the next milestone
that is not `done`.

Status values: `not started`, `in progress`, `checkpoint sent` (built, waiting for the
owner's reply or phone results), `done`.

| # | Milestone | Status |
| --- | --- | --- |
| 0 | Foundation: Mars (Coprates Chasma), the Moon, flight between them, the character | done |
| 1 | Phone link and measurement | done |
| 2 | Fix the known problems | done |
| 3 | Make Mars and the Moon beautiful | done |
| 4 | Character and flight feel | done |
| — | **Benchmark on the phone**: the gate before anything new was built. The owner ran it on 2026-11-20 (Smooth); the charter's limits were lifted (`CLAUDE.md`, "The one goal") | done |
| 5 | Earth and the Sun from space | done |
| 6 | New landable worlds | done |
| 7 | Getting around | done |
| 8 | Things to do | done |
| 9 | Earth's surface | done |
| 10 | A living Earth (owner, with the fourth phone results): the whole planet in real detail, seas, lakes and rivers, real forests, clouds to fly through, weather | done |
| 11 | The painted look (owner: a new art direction for the whole game, Earth and its forests first) | seventh delivery sent (Earth from space to landing: the globe with its clouds, relief and cloud shadows from the air, a canopy of crowns and far trees; and a governor that no longer sinks to its floor). Before it: sixth delivery (Earth: trees as cut-out foliage on a skeleton with dark hearts, far trees as silhouettes, grass and flowers, a full sky of clouds that keep their place, the land from the air, ground loaded ahead and from high up, a tide, rain in strips, squalls; 57 fps on the phone at the third, 54 at the fifth with Earth at 48: the sixth is the answer to that and is not measured yet); the other worlds to follow |
| 12 | **A small living world** (owner, 2026-11-23: "simply flying somewhere beautiful ... a living world": a made-up planet small enough to show its curve and its mountains from the air, water that follows the land, seasons, five biomes, in the look of the owner's reference pictures) | delivery 1 sent (the planet and its first biome: Haven, 250 km in radius, where the game now opens); then, on the owner's word after flying it, **the far view**: trees to 5.6 km, grass and flowers without an end, boulders over the whole land (sent 2026-11-24); then Haven rich and smooth (trees rebuilt, blossom and petals, denser grass and 26 flowers, pollen, the view from above, Sharp by default: links of 2026-11-24 night and 2026-11-25 morning); the sky (clouds and weather by rule): its four packages built on the working branch by 2026-11-25 late morning (that day's link was never merged), with known faults; **2026-11-27: all of it joined and merged to `main` by the session that took the work back, and the owner's sculpt drawn as the character** (`docs/PROGRESS.md`, top); 2026-11-29: the trees seen from the air (full trees under a low flier, leafy crowns beyond) and the sky's code review put right, sent as a link; the view from the air judged by a critic and worked on in its order; **2026-11-29 evening, a second link**: clouds as clean shapes, the far land and the water from the air, woods with stands, glades and blossom, the trees in motion put right after a cold review (shadows from the air, no pinch, bare and flowering crowns); the big benchmark asked for with the link after it (the wood's roof and the storm first); **2026-11-30: the owner paused all work, then asked for "a link to everything done so far merged at top quality"**: every helper's saved work joined, checked and sent (pull request 49: far trees standing whole, the wood's tones, mountain faces, the storm's tower, anvil and shadow, heaps without spires); the helpers stay paused until the owner says |
| 13 | **Powers** (owner, 2026-11-30: "time to work on the power aspects of this game starting with 4 powers wind, fire, gravity, sword dao ... each power 4 distinctive abilities with easy controls ... control how much and what direction ... highly destructive ... the latter 2 ... at least 10x stronger than each other with the sword dao being supreme ... trees and grass and everything should be affected by the powers even the sky and clouds") | done 2026-12-02: all sixteen abilities built, pictured and joined (`docs/briefs/powers.md`, the parts' reports beside it); then speed from two big benchmarks (pull requests 53 and 55); the owner then chose the sword alone (milestone 14) |
| 14 | **The sword dao** (owner, 2026-12-02: "get rid of the other powers and focus on the sword dao ... make it simple and easy to play ... where I cut should be what gets cut ... it should just displace the clouds") | under way: the sword alone and a simple phone screen done (b6dbc50); the cut (aim, stumps, the ground, the water, the clouds) with a helper (`docs/briefs/sword-cut.md`), its first part merged (each cut one surface the marker shows, the band widening while held with no cap, its height 0.12 to 32 m); the owner's "when I cut a bunch of things down it all starts slowing down": the grass after a cut in the workers, the damage map in the frame's spare time, what lies about bounded (`docs/PROGRESS.md`) |
| 15 | **Haven from further up, third round** (owner, 2026-12-02: "spend a bunch of agents working how things look from further up") | third round done 2026-12-02: the wood, the land and water and the clouds from above each by a helper (`docs/briefs/from-above-3-*-report.md`), merged; what is left is listed in each report |

## 1. Phone link and measurement

- Publish the static build to a public link that updates on every push (GitHub Pages
  through GitHub Actions). Tell the owner exactly what to tap if anything is needed.
- Show the commit hash on the start screen and the HUD.
- Benchmark button: a scripted 3-minute run through every bookmark on Mars, the flight
  from Mars to orbit to the Moon and down, then every lunar bookmark; plus a 10-minute
  soak option.
- Results screen with a Copy results button: average fps, 1 percent low, worst frame ms,
  average and minimum render resolution, governor steps, hitches over 100 ms and their
  cause, GPU string, screen size and pixel ratio, mode, commit hash.
- The governor, and the Smooth and Sharp modes.

Built. Pages is on; the owner ran the benchmark and the soak test in both modes on the
phone, and the governor was tuned from those results (`docs/PROGRESS.md`, "The owner's
first phone results").

## 2. Fix the known problems

- Detail popping as terrain refines.
- No atmospheric glow on the planet's edge from orbit.
- The horizon roll at the Mars to Moon hand-over.
- Slow lunar chunk builds.
- Haze in the shadowed canyon looking sunlit.
- Ledges reading as smooth dunes up close.
- The over-hazed far wall.
- Rigid character limbs and the cloak clipping the arms.
- Phobos and Deimos never checked.

Built (see `docs/PROGRESS.md` for what each fix is and what is left of each problem).
Moved on to milestone 3, because they need its real maps or materials: the far wall's
remaining softness, contact shadows in terrain shade, the two-lobe dust phase function.

## 3. Make Mars and the Moon beautiful

- Real lunar elevation and colour from NASA's public-domain maps, with procedural detail
  below their resolution.
- Both worlds from orbit, with terminator and night side.
- More real landmark bookmarks, as data.
- Ground materials that hold up at walking distance.
- Dust kicked up on landing.

Built (see `docs/PROGRESS.md`). The Moon is now the real one, with its main site at Hadley
Rille and the Apollo 15 landing place; Mars has its real colours; each world has two more
real places with their own elevation (Olympus Mons and Gale; Tycho and the Apollo 17
valley). Left for later milestones, with the reason, in the known-problems table:
anti-aliasing (waits for phone numbers from this build), contact shadows in shade, the
twilight edge and sky colour on Mars, relief shadows along the terminator from far away.

## 4. Character and flight feel

- Hover, cruise, fast-flight and banking poses.
- Landing and take-off transitions.
- A target selector with marker, distance and time to arrival.
- A boost for long transfers.
- A camera that keeps the character in view.

Built (see `docs/PROGRESS.md`). Poses for cruising, boosting, turning, climbing and
coming down; a launch, a landing flare and a three-point landing; a target list of each
world's real places and everything in the sky, with a marker, distance and trip time; GO,
a hands-off trip with its own boost (the ground to another world in about 15 s); a chase
camera; and, from the known problems, a suit with detail, darkening at the foot of the
lander and rocks, and dust that reads as dust. The critic's main gaps were about the
worlds (soft landforms, thick Martian haze, white Earth, flat lunar light): they are in
the known-problems table under milestones 5 to 7.

Reviewed after the checkpoint at the owner's request (two rounds of independent code
reviewers and a picture critic) and its errors fixed: GO now stops and holds above the
target, a real three-point landing, the boots in frame while hovering, dust on every
take-off and landing, a GO button that no longer reshuffles the row, a marker that points
over the horizon (`docs/PROGRESS.md`, "Milestone 4 review"). Done.

## 5. Earth and the Sun from space

Earth as a full globe with public-domain NASA colour, a cloud layer, night-side city
lights, sun-glint on oceans and a thin blue edge. Not landable yet.

Built (see `docs/PROGRESS.md`, "Milestone 5: what was built"). Earth is a real globe from
NASA's maps with clouds of a real day, city lights, the Sun's glint on its seas and a
thin blue edge; the Sun grows as you approach and shows its surface; eclipses dim the
light; a bright body keeps its colour in a dark scene. Accepted by the owner ("finish up
the rest of the milestones", with the third benchmark).

## 6. New landable worlds

One at a time, each as a data file with real maps where they exist. (The owner asked for
the rest of the milestones in one go: no stop after every two worlds; each stage is
merged and reported.)

- Phobos and Deimos
- Mercury
- Io and Europa, with Jupiter and its moving bands filling the sky
- Saturn with rings, plus Enceladus and Titan
- Venus
- Triton, with Neptune
- Pluto and Charon
- Ceres

Built (see `docs/PROGRESS.md`, "Milestone 6: what was built"). Twelve new worlds, each one
data file on real maps where they exist; Jupiter with drifting bands, Saturn with rings,
Neptune and Uranus in every sky at their places (orbits fitted to JPL Horizons). The
weakest ones are listed at the end of that section.

## 7. Getting around

Bodies at their real positions for a chosen date, a solar system map, fast travel
between planets with a clear visual effect, time controls.

Built (`docs/PROGRESS.md`, "Milestones 7 and 8: what was built"): the clock (faster,
slower, backwards, stop, today, any date from 1950 to 2099), the map (tap a body, then
Set target or GO), the streaking-stars effect on a GO trip, one MENU for everything that
is not flown with the stick.

## 8. Things to do

Photo mode (a single frame at full native resolution), real landmarks to discover with a
journal, progress saved in the browser, procedural audio for suit, wind and ambience.

Built (same section): photo mode, 98 real places to find with a line about each, a
journal, the place you last stood and what you found kept in the browser, sound made in
the page (suit, wind where there is air, flight, footsteps, a chime).

## 9. Earth's surface

The riskiest part. Write its plan in `docs/PROGRESS.md` before starting.

Built to its plan (`docs/PROGRESS.md`, "Milestone 9: what was built"): real elevation,
Blue Marble colour, a sea, air, clouds with shadows; five sites at 90 to 190 m per pixel.
No trees, grass, buildings or rivers: bare ground only.

## 10. A living Earth

The owner, with the fourth phone results: "hyper focus on earth for now and the physics
of it": the rivers and seas, clouds that can be flown through, forests of the trees that
really grow there, wind that moves the trees and takes their leaves, rain with thunder
and lightning, hurricanes and the other weather of Earth, and above all beautiful.
Accepts milestones 6 to 9. Delivered in stages, each merged and reported; the plan is in
`docs/PROGRESS.md`, "Milestone 10 plan".

1. The whole Earth in real detail (terrain and colour streamed as you fly), the sea.
2. Lakes and rivers.
3. Forests, wind in the trees, leaves, seasons.
4. Clouds to fly through.
5. Weather: rain, snow, lightning and thunder, storms, wind.

Built, all five (see `docs/PROGRESS.md`, "Milestone 10, stages 1 and 2" and "stages 3 to
5", and what is not done in each). Earth streams its terrain, colour and land cover from
AWS Terrain Tiles and NASA GIBS; the sea, lakes and rivers; forests of each region's
trees with wind, seasons and falling leaves; clouds with depth; the real weather of
8 September 2017 with its three Atlantic hurricanes, rain, snow, lightning, thunder and
a rainbow. Reviewed (30 findings fixed). Nothing of it is measured on the phone yet.

## 11. The painted look

The owner, with nine reference pictures of a stylised landscape game: "change the
direction and everything you need to change ... idc if its a 180% change ... let's start
with earth though and the forests". This replaces "mission-camera realism" as the look
the game aims at (`CLAUDE.md`, "Choices in force"). The plan and the principles are in
`docs/PROGRESS.md`, "Milestone 11 plan". The places, their shapes, the sky's geometry and
the data stay real; how they are drawn changes.

1. Earth: light in two tones with coloured shade, clean colours, the far ground lost in
   the air layer by layer, a grade for each time of day.
2. The forest: tree shapes that are known by their outline, grass, cut rocks.
3. Sky, clouds and water in the same hand; then the other worlds, one by one.


## 12. A small living world

The owner's direction since 2026-11-23 (`CLAUDE.md`, "What this game is"). One world,
`haven`, made by rule; the real solar system stays as it is and is no longer where the
work goes. Each delivery is something to fly and judge on the phone, and each asks for
a benchmark when it adds cost.

1. **The planet.** A small world (250 km in radius): the horizon bends from a few
   kilometres up, mountains stand on its edge from space. Peaks, stepped plateaus,
   canyons, valleys and a sea, shaped by rule and baked into maps
   (`scripts/make-world.mjs`); rivers and lakes worked out from the land (the hydrology
   Earth uses); the first biome: mountain pine forest, the one in the owner's pictures.
   Flyable from space to the ground.
   *Between 1 and 2, asked for by the owner after flying it*: **the far view** ("at least a
   mile in the ground worth of stuff ... trees and grass rendered in further than I can
   see"): the same trees near and far to 5.6 km, grass with no end, the land's own
   boulders. `docs/PROGRESS.md`, "The far view: what was built".
2. **The look on the ground**: big faceted rock, ridge behind ridge with trees on the
   skyline, mist over water, light shafts, a colour pair for each time of day.
3. **Living water**: rivers with a current, rapids and falls, lakes, a tidal sea, rain
   that swells streams and leaves puddles.
4. **Seasons**: a year of its own; leaves turn, fall with the wind and gather on the
   ground; snow comes and goes.
5. to 8. **Four more biomes**, one a delivery. Proposed to the owner (who may swap any):
   red-rock canyon desert; a broadleaf valley of lakes; tropical islands with a lagoon;
   high snow peaks with fjords.

Where "as close as possible" stops, as told to the owner: water follows the land and
moves convincingly but is not a simulation of every drop; places are made by rule, with
a few composed by hand in each biome; the look takes the pictures' principles, never
that game's artwork.

## 13. Powers

The owner's word (2026-11-30): four powers, wind, fire, gravity and the sword dao, each with
four abilities of its own; easy controls that choose how much and in what direction; highly
destructive, gravity ten times fire and wind, the sword ten times gravity and supreme; and
everything answers: the trees, the grass, the ground, the water, the sky and its clouds. The
design, the controls and what each ability does to the world are in `docs/briefs/powers.md`.

