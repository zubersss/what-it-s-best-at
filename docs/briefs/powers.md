# Powers (milestone 13): the design

The owner's word (2026-11-30): "time to work on the power aspects of this game starting with 4
powers wind, fire, gravity, sword dao make sure each power had 4 distinctive abilities with
easy controls i want to control how much and what direction it gets sent out and the powers
should be highly destructive specially the latter 2 being the most powerful at least 10x
stronger then each other with the sword dao being supreme focus on the destruction in the
environment and trees and grass and everything should be affected by the powers even the sky
and clouds".

So: four powers, sixteen abilities, each aimed (where) and charged (how much); the world
answers every one of them (trees, grass, ground, rocks, water, sky, clouds); wind and fire are
strong, gravity is ten times them, the sword ten times gravity and supreme. Everything here is
the plan of record; builders work to its interfaces (section 6) and send changes to it back.

## 1. Controls

**One gesture for every ability: hold to charge, aim while holding, let go to cast.**

- *How much*: the time held. A ring round the reticle fills from 15 % (a tap) to 100 % in the
  power's charge time (wind 0.8 s, fire 1.0 s, gravity 1.4 s, sword 1.8 s). While charging, a
  **marker on the ground at the aim point shows the area the ability will strike, at the size
  the charge has reached** (a ring for a blast, a line for a cut or a path), so the player sees
  how much before letting go.
- *What direction*: the reticle at the middle of the screen. The aim point is where the line of
  sight through it meets the ground (or, if it meets nothing within the ability's reach, the
  point at that reach in the air). Things fired go from the character's hand to the aim point.
  On the phone the finger that holds an ability button also steers the view: dragging it turns
  the camera exactly as a look-drag does, so the reticle walks onto the target while charging.
- Let go: the ability is cast with the charge reached. A short cool-down per ability (shown on
  its button) keeps the world's rebuilds in step: wind 0.3 s, fire 0.5 s, gravity 2.5 s,
  sword 3.5 s (section 4 says each).

**Desktop.** `R` next power (wind, fire, gravity, sword; `Shift+R` back). The current power's
four abilities: **left mouse**, **right mouse**, **`C`**, **`V`** (hold, aim with the mouse,
let go). The power bar at the bottom of the screen shows the four powers, the current one's
four abilities with their keys, the charge and the cool-downs. Every key the game already uses
keeps its meaning (bookmarks stay on 1 to 9).

**Phone.** Bottom right, round the thumb: four ability buttons in an arc and, at the arc's
centre, the power button (its glyph and colour show the power; tap: next power; hold: a wheel
of the four to pick from). Hold an ability button: charge; drag the same finger: aim (the view
turns); lift: cast. The buttons sit where nothing of today's layout is (section 6.1 gives the
places); the move stick and the look-drag are unchanged.

## 2. The scale of the powers

One number per power, its **might**: wind 1, fire 1.5, **gravity 15**, **sword 150**. Every
ability's size at full charge is set from it (section 4), and a test pins the ratios: at full
charge the volume of ground an ability can move and the area it can lay waste grow at least
ten times from fire to gravity and from gravity to the sword.

| power | colour | at full charge, the most it does |
| --- | --- | --- |
| wind | pale jade streaks | fells a wood 400 m round, a tornado across a kilometre, a clear eye in the clouds |
| fire | orange and red | burns 500 m of wood to ash with a fire that spreads downwind; a crater of 60 m |
| gravity | violet and black | a crater 1.5 km wide, forests flattened 5 km round, a hole in the clouds 10 km wide |
| sword | white gold, cyan edge | a canyon 64 km long and 1 km deep through mountains and sea; the clouds cut across the whole sky |

## 3. How the world answers (one record, many readers)

Everything a power does to the world is written once into **the scars** (`src/powers/scars.js`,
a fixed pool), and every part of the game reads its own answer from there; no part works out
destruction on its own (the lesson: when two places must agree on a rule, one works it out and
hands it to the other).

A scar is a shape on the world (a disc, a ring, a segment of a great circle with a width, a
growing ellipse for a fire) with a kind, a strength and a birth time. From the scars:

1. **The ground's shape**: craters, bowls, pits, cuts and canyons are a last term of the height
   function (`src/terrain/height/scars.js`, pure JavaScript: workers, page and Node alike), so
   the patches, their normals and baked shadows, the walker's and the flier's ground, and
   everything placed on the ground agree. A new scar re-builds the patches it touches and
   re-places what stands on them.
2. **The damage map** (`src/powers/damageMap.js`): a picture of the world round the traveller,
   drawn from the scars, that the ground, trees, grass and flowers read at their own place:
   burnt (char and ash), gone (torn out, nothing left standing), heat (burning now, glowing
   rock cooling), flattened (and which way), cut (at what height). One answer for a tree in
   every make (near mesh, whole-tree picture, far forest, shadow).
3. **Things thrown**: trees uprooted, cut tops sliding off, logs, rocks, clods, a disc of earth
   torn out with its trees, as bodies in a fixed pool (`src/powers/debris.js`) under gravity,
   with the wind of the power that threw them, falling onto the ground that is there now.
4. **Fire that spreads**: a fire is a scar that grows downwind (the day's ground wind from the
   weather) through what can burn (woods fastest, meadow, not rock, sand, snow or water), its
   front burning, its inside char; it stops at water and bare ground and when its fuel runs out.
5. **The sky**: a few disturbances at a time (holes, cuts, swirls) applied where the clouds'
   one shared rule decides how much cloud there is at a point, so the near volume, the far
   shells, the clouds' shade on the ground and the light on the figure all agree. They are
   placed in the clouds' own drifting coordinates, so a hole drifts away with the clouds and
   closes over minutes.
6. **The water**: rings from every impact, spray, steam where fire meets water, a waterspout,
   the sea parted along a cut for a few seconds.
7. **Light and air**: the fire, the explosions and the sword light the land round them (a few
   lights of the powers in the shared lighting chunk), bloom, a flash, a short shake of the
   view; gravity bends the light round the singularity.

The world keeps its scars while one stays on the world (the pool is large; when it is full the
oldest heal slowly, they never vanish at once).

## 4. The sixteen abilities

Numbers are at the smallest charge (a tap, 15 %) and at full charge; in between they follow
`lerp(min, max, c)` with `c` the charge. "R" is a radius, "D" a depth. Every number lives in
`src/powers/powerDefs.js` and nowhere else.

### Wind (might 1): left mouse, right mouse, C, V

| | ability | aim | what the charge sets | what it does to the world |
| --- | --- | --- | --- | --- |
| W1 | **Gale** | a cone from the hand along the aim | reach 30 to 160 m, force | the grass in the cone pressed flat away from the hand (it rises again over 20 s); trees bent hard, leaves and petals torn off and blown; from 70 % on, the small trees in the near half of the cone uprooted and thrown; water whipped into spray and ripples |
| W2 | **Wind Blade** | a crescent of air thrown from the hand to the aim point and on | width 4 to 24 m, range 120 to 550 m | a strip of meadow mown to stubble (flowers gone); every trunk it crosses cut at the blade's height, the top falling the way the blade flew; the blade ends in a gouge where it meets the ground |
| W3 | **Tornado** | stands where the reticle meets the ground, walks the way the view faces | funnel R 6 to 28 m, life 8 to 30 s | trees in its reach (2.5 R) uprooted and whirled up the funnel and flung out; the grass torn out along its track; dust, leaves and debris whirling; the cloud base pulled down into a funnel above it; a waterspout over water |
| W4 | **Cyclone** | centred where the reticle meets the ground | R 80 to 420 m | a ring of wind racing out from the centre over 2 s: every tree inside laid flat pointing outward (a felled forest, as at Tunguska), the inner third uprooted and thrown; grass flattened outward; a clear eye opens in the clouds above, 3 R wide, and drifts away with them; rings on water |

### Fire (might 1.5)

| | ability | aim | charge | what it does |
| --- | --- | --- | --- | --- |
| F1 | **Fireball** | from the hand to the aim point, 90 m/s | size 1 to 4 m, crater R 3 to 14 m, burn R 8 to 45 m | an explosion (a flash that lights the land, sparks, smoke), a small crater, the ground and trees round it burnt, and a fire that goes on spreading downwind; on water: a burst of steam and rings |
| F2 | **Flame Stream** | held: a stream of fire from the hand along the aim, steered while held | reach 20 to 90 m as it is held, up to 6 s | everything the stream touches catches fire (and spreads); water it touches boils off as steam |
| F3 | **Firestorm** | a rain of fire on the area round the aim point | area R 40 to 260 m, 8 to 48 comets | comets of fire fall from 600 m up over 3 s, each a small crater and a fire; the clouds above lit red from below |
| F4 | **Inferno** | centred on the aim point | R 60 to 480 m | a white flash, a fireball rising into a mushroom of smoke 2 to 3 km high; inside 0.6 R everything burnt to ash and char, out to R burning; the trees beyond knocked outward by the blast; a crater of 0.08 R; a hole in the clouds 2 R wide; a lake inside boils |

### Gravity (might 15)

| | ability | aim | charge | what it does |
| --- | --- | --- | --- | --- |
| G1 | **Crush** | a pillar of force slams down on the aim point | R 50 to 320 m, D 12 to 90 m | the ground pressed into a bowl with a broken raised rim; trees inside 0.7 R crushed to splinters, out to 1.6 R laid flat toward the centre; grass flattened inward; a ring of dust; a ring opened in the clouds above |
| G2 | **Uplift** | the disc of ground under the aim point | R 15 to 70 m | the disc is torn out of the ground with everything on it (trees, rocks, grass) and lifted 60 to 250 m, leaving a pit; it floats until the same ability is pressed again (or 12 s pass), then is hurled along the aim and strikes as a crater 1.6 times its size, flinging its trees |
| G3 | **Singularity** | at the aim point, 30 m over the ground (or in the air at reach) | pull R 200 to 1200 m, life 6 to 14 s | a black sphere that drinks the light round it (the view bends round it); trees uprooted from the inside out, spiralling in and swallowed; grass torn away; the ground sinking under it; the clouds within 4 R swirled into a disc and drawn down; at the end it collapses: a flash, a crater of 0.35 R and a shock that lays the land flat to 1.5 R |
| G4 | **Starfall** | the aim point | crater R 160 to 1500 m | a burning rock pulled down from space, punching a tunnel through the clouds; the strike: a crater with a raised rim, a flash, a wall of dust, trees laid flat outward to 4 R and burnt to 1.5 R, a hole in the clouds 6 R wide spreading out, a great ring on any water |

### Sword dao (might 150)

| | ability | aim | charge | what it does |
| --- | --- | --- | --- | --- |
| S1 | **Sword Qi** | a horizontal crescent of sword light flying from the hand along the aim at 1.5 km/s | span 40 to 900 m, range 1 to 30 km | everything above its plane in its swath is cut off: crowns and trunks (the tops slide off and fall), hilltops shaved flat (down to 50 to 300 m below where they stood), the clouds it rises into sliced through along its plane |
| S2 | **Myriad Swords** | the area round the aim point | R 60 to 600 m, 60 to 1000 swords | a ring of spectral swords forms in the sky and they rain down in waves: every tree diced into falling pieces, the grass cut, the ground scored with a crossing lattice of deep gashes, swords of light left standing in the ground, fading |
| S3 | **Heaven-Splitting Cleave** | a line from the aim point along the way the view faces | length 4 to 64 km, width 30 to 250 m, D 150 to 1000 m | a sword of light as tall as the clouds rises behind the flier and falls along the line: a straight canyon split through hills, mountains and sea, the trees along it gone, the clouds cut along the line through every layer across the whole sky, a line of light left in the sky, fading |
| S4 | **Sword Domain** | a sphere round the flier | R 150 to 3000 m | a dome of sword light: every tree inside cut to pieces, the grass cut to the root, the ground carved in a lattice of gashes, the clouds above diced into blocks; then the dome fades |

The ratios the test pins (`scripts/powers-test.mjs`), from the numbers in `powerDefs.js`, the
greatest of each power at full charge: **the ground it moves** (m³: fire's largest crater about
2.5e4, gravity's Starfall about 1.2e9, the sword's Cleave 1.6e10) and **its reach** (the farthest
its strike changes the world: wind 0.55 km, fire 0.48 km, gravity 6 km, the sword 64 km). Each
of gravity's is at least ten times the greatest of wind's and fire's, and each of the sword's
at least ten times gravity's. (The area laid waste is not pinned: a blast's area grows as its
reach squared and a cut's only as its length, so a fair cut would need a sword ten times
longer again.)

## 5. How it is built (the parts and who reads what)

The maps of every part the powers touch (2026-11-30, eight readers) are summed up here; the
numbers below are theirs.

| part | file(s) | what it is |
| --- | --- | --- |
| the numbers | `src/powers/powerDefs.js` | the four powers, sixteen abilities, might, charge and cool-down, every size at a tap and at full charge |
| the manager | `src/powers/powers.js`, `src/powers/aim.js` | which power, the held ability, its charge, the aim point (a march of the height function from the eye, 0.2 to 0.6 ms), casting, the live abilities, the powers' own clock (page time, never the game clock), screenshot casts |
| the abilities | `src/powers/abilities/wind.js`, `fire.js`, `gravity.js`, `sword.js` | what each of the sixteen does over its life, through the services below only |
| the record | `src/powers/scars.js` | every mark a power leaves: the ground's shape (`deform`), what stands and grows (`mark`), fires that spread (`ignite`); fixed pools, per world |
| the ground's shape | `src/terrain/height/deform.js`, `heightSource.js`, `chunkWorker.js`, `terrain.js` | the deform op, always last after `sea`, the same ordered list on the page and in every worker; patches touched rebuilt in one set, skirts grown, shadows re-baked downsun; things standing there placed again by a local test (`terrain.deformedSince`), never by the global serials |
| the damage map | `src/powers/damageMap.js` | an RGBA8 texture 2048 x 2048 drawn on the CPU from the marks: a fine window (1024², 2 m a texel, 2 km) and a wide one (1024², 16 m, 16 km), each with an A layer (burnt, gone, heat, cut height) and a B layer (lean direction, tree lean, grass press); uploaded in changed rows between frames; read in vertex shaders only (`DAMAGE_GLSL`) |
| the ground's colour and the water | `src/terrain/terrainMaterial.js`, `src/water/powerWater.js` | char, ash, bare soil, glowing rock cooling; the far canopy shell cleared where the wood is gone; rings on water, the sea parted, water boiling |
| trees | `src/life/trees.js`, `farForest.js` | burnt (bare and black), gone, laid flat, cut at a height, bent by a power's wind; the debris make (a tree with its own turn and a cut plane) |
| grass, leaves, rocks | `src/life/grass.js`, `leaves.js`, `pollen.js`, `src/rocks/rocks.js`, `farRocks.js` | burnt stubble, gone, cut, pressed flat; leaves and petals torn off in bursts; rocks gone |
| things thrown | `src/powers/debris.js` | a fixed pool of bodies (trees, tree tops, logs, rocks, clods, the torn-out disc of ground) falling onto the ground as it is now |
| effects | `src/fx/particles.js`, `src/powers/fx.js`, `src/powers/lights.js`, `src/post/post.js` | particles in closed form (no CPU work a particle), the effect meshes, the powers' lights, the bend of light round the singularity and the flash |
| the sky | `src/sky/powerSky.js` + the cloud shaders | holes, cuts and swirls in the clouds' one rule, clouds added as made-up storm cells (a mushroom, a funnel, a pyrocumulus), a line of light across the sky |
| the character | `src/hero/hero.js`, `heroAnim.js`, `heroRigMesh.js`, `src/hero/sword.js` | the cast poses, the hands' places, a jian in the right hand (made in code), facing the aim, the shove and the shake |
| controls | `src/controls/input.js`, `touch.js`, `src/ui/powerBar.js`, `index.html` | the keys and buttons, the reticle with its charge ring, the power bar, the buttons on the phone |
| sound | `src/audio/audio.js` | every power's sounds, synthesized; a limiter |

### Rules that bite (from the maps)

- **Textures a shader**: the ground's fragment shader is at 15 of 16 and its varyings at 15 of
  15. The damage map is read in the ground's VERTEX shader (11 of 16) and handed on in floats
  of widened varyings (vec3 to vec4: no new row). Trees, the far forest, grass and rocks read it
  in their vertex shaders (2 to 8 of 16 used). Nothing new in any fragment shader samples a map.
- **Uniform vectors**: the ground's fragment shader has about 13 vec4 free, the far forest's
  vertex shader about 40, the cloud march about 56. Lists are short and packed as vec4.
- **Nothing in the middle of the picture**: textures go up between frames (raw
  `texSubImage2D`, as `chunkPool.js` does); particles move in closed form from a burst's
  uniforms or attributes written once; no depth is ever a texture.
- **Light**: everything written to the HDR target is times `uExposure`; emissive things are
  added with alpha left alone; a glow is clamped well under 65 504 at night's exposure; a big
  flash sets `STORM.flash` so the meter does not darken the land.
- **One answer for a thing in every make**: a tree burnt near is burnt far; a crater is in the
  height function, so feet, trees, grass, rocks and the walker agree; the clouds' hole is in
  their one rule, so their shadow has the hole too.
- **A step thins, never removes**: every cost gets a governor step (`src/perf/governor.js`)
  and a cost-test row; a power's mark stays visible on the floor.
- **Deterministic pictures**: `?cast=<power>.<n>&charge=<0..1>&castage=<s>` casts at the
  reticle at frame 2 and runs the powers' clock in fixed steps of 0.05 s to that age, then
  holds it; `__shotReady` waits for the ground's rebuild and the damage map, and both can
  finish at any camera place.
- **Planet-fixed vectors are turned at a world hand-over** (`App.turnAxes`); the record is per
  world.
- **Floors never below -250 m** (the air's tables end at -400 m; the terrain's cull uses the
  deepest floor made).

## 6. The parts to build (phase A in parallel, then the abilities)

The skeleton (this branch, commit "Powers: the skeleton") holds the interfaces as code:
`src/powers/powerDefs.js` (the numbers), `scars.js` (the record), `damageMap.js` (the damage map's
uniforms and its GLSL reader, fixed; the class to build), `gusts.js` (the powers' winds, done),
`lights.js` (the powers' lights, done: `powerLight(rel, N)` in the lighting chunk), `aim.js`,
`powers.js` (the manager), `abilities/` (a placeholder for every ability), and stubs for
`src/fx/particles.js`, `src/powers/fx.js`, `src/powers/debris.js`, `src/sky/powerSky.js`,
`src/water/powerWater.js`. `App` already calls `powers.update` after the character is placed,
`powers.drawWorld` after the weather, `powers.drawEye` in the eye's slice, `powers.endFrame` after
post, `hero.updateHands(rig.pos)`, and waits on `powers.busy` in screenshot mode.

**For every builder.** Work in your own git worktree on the branch named in your part, begun from
the skeleton commit (`git checkout -B <branch> <sha>`), with `ln -s /home/user/what-it-s-best-at/node_modules
node_modules` if the worktree has none. Change only your part's files; anything another file
needs (app.js, governor, benchmark, another part's file) goes into your report as the exact
change wanted. **No headless browser** (the machine runs one at a time and the owning session
needs it): Node tests and `./scripts/build-check.sh` only; `./scripts/all-node-checks.sh` before
you finish. Make the Node tests you add fail first (break the thing once). Keep every pinned test
passing (teach it when you change a pinned shader line). Commit on your branch with the
repository's attribution lines; write `docs/briefs/powers-<part>-report.md`: what you built, the
behaviour changes, governor steps and benchmark rows wanted (id, label, what it thins), app.js
changes wanted, what is not done. Return the commit sha.

### A. Controls, the power bar, the manager (`powers-controls`)
Files: `src/controls/input.js`, `src/controls/touch.js`, `src/ui/powerBar.js` (new), `index.html`
(CSS), `src/powers/powers.js`, `src/powers/aim.js`.
- Input: a release edge (`released` set, `up(code)`), blur and pointercancel as a cancel; mouse
  buttons as `Mouse0`/`Mouse1`/`Mouse2` once the pointer is locked (the first click only locks),
  no context menu; `aimX/aimY` for a drag on a held ability button.
- Touch: an arc of four ability buttons round a power button, bottom right (left of `#tupdown`,
  below `#tbuttons`, clear of the stick's left 38 %; at least 44 px), `virtualDown('Ability1'..4)`;
  dragging the finger that holds an ability button turns the view (as the look-drag: delta x 1.6
  into `input.dx/dy`); the power button: tap = next power, hold = a wheel of the four; glyph and
  colour of the power; a charge ring and the cool-down on each button. Keep every selector the
  tests use (`#tbuttons button[data-act=...]`, `#touch button[data-act="go"]`, `#stick.on`).
- The power bar (desktop and phone): the reticle at the middle with its charge ring (SVG,
  transform/attributes only, no layout reads a frame), the four powers and the current one's four
  abilities with their keys and cool-downs; hidden in photo mode, menus, the benchmark and
  screenshot mode (unless `?cast=` and `hud=1`).
- The manager: finish `powers.js` (it works end to end already with placeholders): the menu
  section (`powers.menuSection()` returning `{ title, note, items }` for `App.menuSections`), stats
  for the HUD (`powers.stats()`), haptics on cast (`navigator.vibrate`), the aim's reach by
  ability, a cast during a GO trip ends the trip (say so in the report), the Shift+R back.
- Tests: `scripts/powers-controls-test.mjs` (the hold, release, tap, cancel and cool-down cycle
  through `Powers._step` with a stand-in input; the aim pick on Haven's height source in Node).

### B. The character, the sword, the shake, the sounds (`powers-hero`)
Files: `src/hero/hero.js`, `src/hero/heroAnim.js`, `src/hero/heroRigMesh.js`, `src/hero/sword.js`
(new), `src/powers/shake.js` (new), `src/audio/audio.js`.
- `hero.cast = { power, ability, t, dir (planet unit), weight }` is set by Powers at each cast;
  the figure answers in a pose by rule on the upper body (the aim solver of the map: RightArm,
  RightForeArm, RightHand toward the aim; both arms for gravity; a sword's swing arc for the
  sword), eased in and out (weight), laid over any clip; in flight the cast stance stands the
  figure upright (`f *= 1 - cast`); on foot the chest turns toward the aim (a spine twist while
  moving, the whole body when slow). Never touch the old figure's poses when no power is active
  (`scripts/hero-cost.mjs` must pass).
- `hero.updateHands(camPos)`: `hero.hands = { R: { pos: [x,y,z] planet m, x, y, z axes }, L: ... }`
  each frame from the rig's joints (the map's formula).
- `src/hero/sword.js`: a jian made in code (blade about 0.85 m, guard, grip, pommel, a few hundred
  triangles), in the right hand while the sword power is chosen, lit through the lighting chunk
  with a qi glow on the edge (emissive, times `uExposure`), a caster in the figure's shadow tile.
  `hero.swordGlow` (0..1) set by the sword's abilities.
- `src/powers/shake.js`: `class Shaker { apply(rig, amount, clock), restore(rig) }`: a small
  decaying turn of `rig.forward/right/up` and `rig.camera.quaternion` together, put in after the
  rig's update and taken out after post (Powers calls apply in update; `endFrame` restores). Never
  through heading or pitch.
- Sounds in `audio.js`, synthesized like `thunder()`: `power(kind, { power, dist })` for kinds
  whoosh, gust, blade, tornado (a loop handle with .set(power, dist) and .stop()), fireball,
  roar (loop), explosion, rumble, crush, ring (sword), slash, swords, cleave, domain, starfall;
  a DynamicsCompressor before the destination; at most 8 one-shots at once; delayed by
  distance / 343 m/s.
- Tests: `node scripts/hero-rig-preview.mjs --state "..."` takes the cast fields (cast poses
  pictured without a browser); `hero-bind-test`, `hero-cost` pass.

### C. The ground's shape (`powers-ground`)
Files: `src/terrain/height/deform.js` (new), `src/terrain/height/heightSource.js`,
`src/terrain/chunkWorker.js`, `src/terrain/terrain.js`, `src/terrain/chunkBuilder.js`,
`src/terrain/quadtree.js` (if needed), `src/atmosphere/atmosphere.js` (only the floor).
- The deform op (the map's design): always appended after the world's last layer, an empty list
  gives bit-identical heights; the kinds of `scars.js` (crater, bowl, pit, cut, plane, lattice);
  narrow features widened to `0.75 x c.minWL` keeping their cross-section; water after `sea`
  (river beds cut dry, sea and lakes keep their surface and deepen, inland pits stay dry);
  `c.slope` continuous; `fn.top` for rims; prepare/release per patch and a spatial hash for
  unprepared calls (never a scan of the whole list per sample); floors never below `FLOOR_MIN`.
- `hs.setDeforms(list)` / `hs.addDeform(rec)`; the workers told ('deform' message, no reply, before
  any later job).
- `Terrain.deform(rec)`, `Terrain.setDeforms(list)` (a world's record handed back), `deformBusy`,
  `deformSerial`, `deformedSince(serial, centre [x,y,z], radius m)`: the patches touched (drawn ones
  and their parents) rebuilt nearest first, their results uploaded together (no rebuilt patch
  beside an unbuilt one across a deep wall), loaded patches not drawn marked to rebuild when
  drawn; skirts grown by a patch's own height range where a deformation touches it; shadows
  re-baked down-sun of a change; the terrain's horizon cull floor and the air's floor from the
  deepest floor made. Never through `ringSerial`/`regions`.
- Tests: `scripts/deform-test.mjs`: empty list = identical heights; each kind's profile and floor;
  water rules; no aliasing (a cut's mean over a coarse sample equals the fine's); the spatial hash
  finds every record (from every cell); page and worker lists agree; a crater's patches are the
  ones rebuilt (a stand-in pool); `npm run lakes`, lake-shore, rocks, far-trees tests unchanged.

### D. The damage map, the ground's colour, the water (`powers-damage`)
Files: `src/powers/damageMap.js` (the class; keep the uniforms and GLSL reader's functions as they
are), `src/terrain/terrainMaterial.js`, `src/water/powerWater.js`, `src/water/waves.js`.
- The map: the four windows; draw the marks of `scars.js` (every shape and value; a fire by
  `fireAt`; ragged edges by a noise; `cut` heights, and `cutPlane` heights over the ground from a
  coarse grid of `hs.height`); only dirty boxes, within ~1.5 ms a frame (all at once in screenshot
  mode); upload changed rows between frames with raw `texSubImage2D` (as `chunkPool.js`); move a
  window when the traveller is a quarter of it from its middle; P0 chosen again 40 km away;
  `busy` while anything is left to draw; `sample(p)` the JS twin.
- The ground: read `dmgA` in the VERTEX shader, hand burn, gone and heat to the fragment in
  widened varyings (no new varying row, no new fragment sampler); char and ash (with a ragged
  noise edge), bare earth where gone, glowing rock cooling where hot (after the light, before the
  air, clamped), the grass paint, flowers, litter and the far canopy shell (vertex `tall` and
  fragment `canopyTall`) taken away where burnt or gone; `powerLight(rel, N)` added to the light.
- The water (in the same shader and `powerWater.js`): up to 4 rings (vertex lift where they are
  plus fragment slope and foam), up to 2 parted stretches (a local tide), boiling foam where heat
  lies on water; the same rule on the CPU (`powerWater.heightAt`, `waveHeightAt`).
- A uniform flag to thin it for the governor (`uDmg`-style; never a define switched in play).
- Tests: `scripts/damage-map-test.mjs` (each shape and value drawn where it should be, a fire
  growing downwind, healing, windows moving keep what is drawn, the GLSL reader's rule against
  `sample`), the terrain's limits counted in Node (15 of 16 fragment samplers, varyings 15).

### E. Trees (`powers-trees`)
Files: `src/life/trees.js`, `src/life/farForest.js`, `src/life/treeGeometry.js` (only if needed),
`scripts/lib/treesInNode.mjs` and the tree tests it touches.
- Read `dmgA`/`dmgB` at a tree's foot in `TREE_VERT` and the far forest's vertex shader: gone (out
  of the picture), burnt (bare, char bark and twigs, no petals, its shadow thinned the same way),
  heat (embers glowing on burnt trees, through the free varying room), lean (rotated about the
  foot toward the lean's direction, to lying flat; the normal too), cut (everything above the cut
  height thrown out; a clean edge). The far forest the same (lying far trees as a low shape).
- `gustAt` bends trees hard (a rotation about the foot growing with height, not a shear) and is
  fed to `fineCount` so shadows are not cut.
- `trees.treesIn(shape)` (disc `{at, r}`, capsule `{a, b, r}`, cone): the trees standing there
  from the near blocks and the far tiles (merged, no doubles), each `{ at, height, crown, arch,
  variant, species, own, rank, leaf, trunk }`.
- `trees.debris`: an instanced make that reuses the close or near geometry with its own turn
  (`iQ`), place and a cut plane, for thrown trees and cut tops: `add(tree, opts) -> slot`,
  `set(slot, at, quat, burnt)`, `remove(slot)`; in nearScene before frame 3 (precompiled), its
  depth make a caster.
- Placed again where the ground's shape changed: `terrain.deformedSince` (part C's API: until it
  lands, guard with `?.`) marks blocks and far tiles stale locally.
- `powerLight(rel, N)` in the trees' and far trees' light.
- Tests: `trees-motion-test`, `tree-shadow-test`, `season-test` pass; a new `scripts/trees-damage-test.mjs`
  on the real shaders' text (`treesInNode.mjs`): gone, burnt, lean, cut each do what they say.

### F. Grass, flowers, leaves, pollen, rocks (`powers-grass`)
Files: `src/life/grass.js`, `src/life/grassBlocks.js`, `src/life/leaves.js`, `src/life/pollen.js`,
`src/rocks/rocks.js`, `src/rocks/farRocks.js`.
- Blades and flowers read `dmgA`/`dmgB` (before `tableAt`): gone (out of the picture, ragged by
  the blade's own number), burnt (stubble, char, an ember glow while hot), cut (the height capped,
  seed heads and flower heads off), pressed (bent flat, its length kept); `gustAt` bends them; the
  CPU cull must still drop only what the shader surely drops, and its cache sees the map's version.
- Tables sampled again where the ground's shape changed (`terrain.deformedSince`).
- The light table gets `powerLight` (blades, flowers and pollen then have it for free).
- `kicked.burst({ at, vel, strength, colour, crownH, outward, count })` for leaves and petals torn
  off; lying leaves in a blast blown away.
- Pollen pushed by `gustAt` (added frame by frame).
- Rocks: gone where the map says gone (near rocks skipped at scatter, far rocks at fill);
  `rocks.rocksIn(shape)` for the debris; placed again where the ground's shape changed.
- Tests: grass-blocks, grass-flowers-pixels, grass-place, grass-light, leaf-rest, rocks pass; a new
  `scripts/grass-damage-test.mjs` on the shader's text.

### G. Effects and things thrown (`powers-fx`)
Files: `src/fx/particles.js`, `src/powers/fx.js`, `src/powers/debris.js`, `src/post/post.js`,
`src/powers/lights.js` (tuning only).
- Particles (the stub's interface): closed form, instanced quads, a fixed pool (16 384), writes
  only the written range on emit, lit kinds through the lighting chunk (per vertex), glowing
  kinds added; soft by height over the ground; `setShare` for the governor; `drawWorld(c, scene)`
  puts its meshes in the powers' scene; `drawEye(c)` draws the eye's slice (0.2 m to near, as the
  rain and pollen do).
- The shapes (the stub's interface), every one: crescent, fireball, flame, tornado, black hole
  (with the bend of light: `post.lens({ uv, radius, strength })` folded into the composite pass),
  swords (instanced, up to 1000), giant sword, dome, ring, meteor, sky line (in the sky's bolt
  slot), the ground marker. Our own shapes made in code: never another game's art.
- Debris (the stub's interface): the pool (384 bodies), gravity, drag, the powers' fields, the
  ground from `hs.height` (bounce, slide, rest, then sink away when the pool needs room); trees
  through `trees.debris` (part E: guard with `?.` until it lands), rocks and clods through a rock
  make of its own; the island built from the ground's heights in its disc with its trees riding
  on it; burning bodies emit flame and smoke.
- A white flash and a heat shimmer in the composite (uniform-gated).
- Tests: `scripts/particles-test.mjs` (the closed form against a step-by-step sum; the ring of
  writes), `scripts/debris-test.mjs` (bodies come to rest on a made-up ground; the pool never grows).

### H. The sky (`powers-sky`)
Files: `src/sky/powerSky.js`, `src/sky/skyGlsl.js`, `src/sky/cloudVolume.js`, `src/sky/heapHull.js`,
`src/sky/clouds.js`, `src/sky/upperClouds.js`, `src/sky/cloudShade.js`, `src/sky/skySystem.js`,
`src/sky/fogSheet.js`, the sky tests.
- `skyKeep(p)` in one guarded text (`SKY_DISTURB`): holes and cuts from a packed vec4 list
  (about 16 vec4 and a count), each placed in the low pattern's drifting axes so it rides with the
  clouds and closes over its life; applied at every site of the map (the march's ld and Sun look,
  cloudLayerD, the hull's g as a signed distance, the far shell, `skyShadeOf` with the atlas
  redrawn when the list changes, the upper shells' alpha and the anvils, a cell's density, the
  fog); a per-ray prefilter so a step loops over 2 to 4 entries at most; the JS twins kept in step.
- Clouds added as made-up cells (`cell()`): mushroom, pyrocumulus, funnel, the singularity's disc
  (spun by turning the cell's frame), with priority over real storms for the 8 slots, rain 0;
  `glow()` lights cloud from below (a colour and reach for the volume's `uBolt`-like light).
- The CPU twin on `sky.here` (no rain, no storm-dark grade under a punched hole).
- A governor saving `power-sky` (fewer entries a ray, no swirl) in the ladder and the families.
- Tests: sky-system, sky-review, heap-hull, cloud-shade tests pass with the list empty and with
  holes; a new check that a hole removes cloud in the march, the hull and the shade alike.

### I. The abilities (phase B: `powers-wind`, `powers-fire`, `powers-gravity`, `powers-sword`)
After phase A is merged: each of the four powers by one builder, its four abilities in
`src/powers/abilities/<power>.js` (classes extending `Ability`), exactly as section 4 says, through
`ctx` only; sounds, lights, shake, the character's pose, marks, deformations, debris, the sky and
the water each time; the screenshot cast for each (`?cast=<power>.<n>`) with the views to take.

## 7. The abilities, moment by moment (phase B)

What each ability does over its life, in the services' words (`ctx.*`). Numbers are `s.*` (the
sizes at the charge reached). "Mark" is `ctx.mark`, "deform" `ctx.deform`, "ignite" `ctx.ignite`.
Every ability also: plays its sound (`ctx.audio?.power(kind, { power, dist })`), poses the figure
(Powers sets `hero.cast`; the ability may set `hero.swordGlow`), shakes the view by its weight
(`ctx.shake`), and lights the land (`ctx.lights.add` / `flash`). Trees thrown are taken from
`ctx.trees.treesIn(shape)` (the nearest first, at most what the debris pool takes: 40 for wind
and fire, 120 for gravity and the sword at once) and their sites marked gone (`mark` disc r 1.5 m
each), the rest of the area marked as the table says. Water met: `ctx.water.ring` and spray.

**Wind** (pale jade streaks; sounds: gust, whoosh, blade, tornado loop)
- *Gale*: for `s.life`: a gust `{ at: from + dir*reach/2, radius: reach/2, mode: 'along', axis: dir, speed: s.force }`
  every frame; streak particles along the cone; at once a `press` mark (cone, mode along, amount
  0.9, heal 20 s); leaves torn off the trees in the cone (`ctx.leaves.burst`); from charge 0.7 the
  trees in the near half of the cone thrown (debris, velocity along dir 0.6 x force, up 0.3 x force);
  dust and spray where the cone meets the ground or water.
- *Wind Blade*: a pale crescent (`fx.crescent`, span = width) flying along `dir` at `s.speed` for
  `range`; each frame the stretch it crossed: a `cut` mark (capsule, r width/2, cut = its height over
  the ground, `gone` for flowers via cut 0.1 m where it skims under 1.5 m) and trees whose trunk it
  crosses cut at its height (`trees.treesIn` capsule; tops thrown as debris `cut`); it ends where
  it meets the ground in a gouge (`deform` cut 6 m long, 1.2 m deep) and a burst of dust.
- *Tornado*: a funnel (`fx.tornado`) at the aim point walking along `heading` at `s.speed` with a
  slow wander, for `s.life`; every frame a swirl gust (radius reachK x r) and a debris swirl field;
  every 0.5 s the trees within reachK x r thrown (spiral up, flung out at the top), a `gone` mark
  capsule along the last half-second of track (width 1.4 r), dust and leaves whirled; a funnel
  cloud over it (`ctx.sky.cell` spinning, base at the cloud base, radius 4 r) and a hole round it
  later; over water: spray up the funnel (a waterspout).
- *Cyclone*: a ring racing out over `s.grow` s to `r` (`fx.ring` on the ground and a wall of dust
  particles); `lean` mark (disc r, mode out, amount 1: every tree laid flat outward) and `press`
  (out, heal 40 s) growing with it (`grow`); trees in the inner `uprootK x r` thrown outward; a hole
  in the clouds `cloudHoleK x r` over it (`ctx.sky.hole`, life 300 s); water rings.

**Fire** (orange and red; sounds: fireball, roar loop, explosion)
- *Fireball*: a burning sphere (`fx.fireball`, size) from the hand to the aim point at `s.speed`
  with a trail of flame and smoke; on arrival: a flash (power 2 x charge), a light (orange, reach
  4 x burn, life 6 s, flicker), an explosion burst (flame, sparks, smoke, chips), `deform` crater
  (crater, crater x craterDepthK), `mark` disc burn r (burn 1, heat 1, gone 0.6 inside 0.4 r),
  `ignite` at the point (speed s.spread, max s.spreadMax); trees inside 0.4 burn thrown burning;
  over water: steam and rings, no fire.
- *Flame Stream*: while held, a stream (`fx.flame`) from the hand along the aim of the moment,
  its reach growing to `s.reach`; flame particles along it; every `igniteEvery` s where it meets the
  ground: a burn mark (r burn) and `ignite` (merge with one within 15 m); water it meets boils
  (steam, `water` foam); a light at its end.
- *Firestorm*: `count` comets of fire falling from `height` over `over` s onto random points of the
  disc (seeded); each strike a small fireball's strike (crater, burn, ignite); the clouds over it lit
  red (`ctx.sky.glow`), a pyrocumulus rising over it (`ctx.sky.cell`, tint smoke); lights.
- *Inferno*: a white flash (power 6), a fireball growing to 0.25 r and rising to 0.8 r; a shock ring
  (`fx.ring`) racing out to 1.3 r; `mark` disc 0.6 r (burn 1, gone 0.8, heat 1, cool 40), ring 0.6..r
  (burn 1, heat 1), `lean` ring r..1.3 r (out, 0.7); `ignite` round the edge (8 fires); a mushroom of
  smoke (`ctx.sky.cell` tint smoke, top s.plume) and a hole in the clouds 2 r; a crater; lakes inside
  boil (steam); the trees inside 0.3 r thrown burning.

**Gravity** (violet and black; sounds: rumble, crush, starfall)
- *Crush*: a violet pillar slamming down (`fx` dome/ring shapes) in 0.5 s; then `deform` bowl (r,
  depth, rim rimK x r), `mark` disc crushK x r (gone 1) and `lean` ring crushK x r .. flattenK x r (in,
  1), press in; splinters (trees inside thrown down and out, broken), a ring of dust racing out, a
  hole ring in the clouds over it; a heavy shake.
- *Uplift*: the disc torn out: `deform` pit (r, pitK x r), `mark` disc r gone; `debris.island` at the
  aim point with its trees (trees.treesIn disc r ridden on it) rising `rise` over 3 s, then floating
  (a slow turn, dust and stones falling off it); the button again (`again`) throws it along the aim
  of the moment at `throwSpeed`; not thrown within `float` s, it falls back; where it strikes: a
  crater craterK x r, its trees flung, dust.
- *Singularity*: a black sphere (`fx.blackHole`, core) 30 m over the aim point for `life` s; the lens
  in post; a pull field on debris and every frame the trees within the pull radius (from the inside
  out, more as it grows) uprooted and drawn spiralling in, swallowed at the core; grass gone inside
  0.5 r (mark), the ground sinking (a pit deform at the end); the clouds within cloudK x r swirled
  into a disc (`ctx.sky.cell` spinning, dark) and a hole; at the end it collapses: a flash, `deform`
  crater craterK x r, a shock ring laying the land flat to shockK x r (lean out), dust.
- *Starfall*: a burning rock (`fx.meteor`, radius rockK x r) falling from `from` m over `fall` s toward
  the aim point, punching a hole down through the clouds as it passes (`ctx.sky.hole`), its trail of
  fire and smoke; the strike: a flash (power 10), `deform` crater (r, depthK x r, rim), `mark` disc r
  gone, `lean` ring r .. flattenK x r (out), burn to burnK x r with fires round the edge, a wall of
  dust racing out, rock debris, a great ring on any water, a hole in the clouds cloudHoleK x r
  spreading, the heaviest shake.

**Sword dao** (white gold with a cyan edge; sounds: ring, slash, swords, cleave, domain)
- *Sword Qi*: the jian glows; a horizontal crescent of sword light (`fx.crescent`, span) flies along
  the aim at `speed` to `range`; its plane holds the flight direction and the horizontal across it;
  `deform` plane (the line it flies, span, the plane, shave), `mark` capsule (r span/2, cutPlane the
  plane): every tree, grass blade and flower above the plane in the swath cut off; the nearest cut
  tops thrown sliding off; where it rises into the clouds, `ctx.sky.cut` along its plane; dust and
  rock chips where it shaves the hills.
- *Myriad Swords*: a ring of spectral swords forms in the sky over the aim point (`fx.swords`, count)
  and falls in `waves` over `over` s, each sword striking a random point of the disc (seeded): a
  short `deform` cut there (gash, gashDepth) and a sword of light left standing in the ground,
  fading; `mark` lattice (r, spacing, gash) gone and cut 0.3 m; the trees inside diced (thrown in
  pieces as cut debris); a ring of light on the ground.
- *Heaven-Splitting Cleave*: a colossal sword of light (`fx.giantSword`, swordHeight) rises behind
  the flier over 1 s, then falls along the line from the aim point along `heading` (`length`): a line
  of light runs along the ground, then `deform` cut (the line, width, depth), `mark` capsule (r width,
  gone 1), `ctx.sky.cut` along the whole line through every layer (life 600 s), `fx.skyLine` across
  the sky; water parted along it (`ctx.water.part`); dust and rock thrown up all along it; the trees
  near the line thrown; a flash and the heaviest shake.
- *Sword Domain*: a dome of sword light (`fx.dome`, r) round the flier for `life` s, glints flickering
  over it; `deform` lattice (r, spacing, gash, gashDepth), `mark` lattice and disc (gone 1 within the
  lattice's lines, cut 0.2 m everywhere inside: trees and grass cut to the root), trees inside diced
  (as many as the pool takes, nearest first), the clouds over it cut in a lattice (`ctx.sky.cut` x 6
  crossing), a ring of light at its edge.
