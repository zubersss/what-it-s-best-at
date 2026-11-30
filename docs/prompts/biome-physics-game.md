# Brief: a living-world physics game for one phone

## The owner and the device

You are building a browser game for one person, the owner. They are not a programmer, and they read your messages and play the game on their phone. Write to them in short plain messages and decide technical questions yourself. Ask them only about money, accounts, rights to assets, and matters of taste.

The game has exactly one target device, and everything is tuned for it:

- Samsung Galaxy S23 Ultra, Chrome for Android, held in landscape, touch only.
- The GPU as the browser reports it: ANGLE (Qualcomm, Adreno (TM) 740, OpenGL ES 3.2). That is a Snapdragon 8 Gen 2. WebGL 2 is certain; WebGPU should be offered too.
- Screen 3088 x 1440 (4.4 megapixels). With Chrome's bars showing, the page gets about 2808 x 1117.
- Chrome gives the page 60 refreshes a second, so 30 fps means every frame lasts exactly two refreshes.
- The GPU is tile-based, and the phone slows down from heat after about ten minutes of play.

## The goal

A gorgeous game that holds 30 fps on that phone without a stutter, using everything the phone can give.

"Using everything" means the 33 ms of every frame are filled with as much world as the warm phone can sustain: no power left idle, and none asked for that the phone cannot keep giving after fifteen minutes. An adaptive quality governor turns spare time into sharper pixels and richer detail, and gives them back before a frame comes late.

When goals pull against each other: first the steady 30, then the physics, then extra picture quality.

## The game

A physics sandbox. The player walks and runs through four small natural places and plays with the forces of nature. There are no enemies and no score: the reward is what the world does in answer. The physics of each place is the point of the game, and the picture exists to show it off.

### Four biomes

Each is a made-up map shaped by hand and by rule to be beautiful (no real terrain data), chosen from a start screen:

1. Dune desert. Sand: wind ripples, dunes that creep, slip faces that slide, dust devils, a dry riverbed and an oasis.
2. Snow mountain. Snow: falling, drifting, cornices, avalanches, melt streams, a frozen lake.
3. Autumn forest. Leaves: crowns and grass that sway with the wind where they stand, leaves that tear off, fly, land, pile up and float away down a brook.
4. Tropical coast. Water: surf and tide on a beach, a river with a waterfall, a lagoon, sudden rain, towering clouds.

These four are a proposal; the owner may swap any of them.

Size: small but not tiny. Sprinting in a straight line from one edge to the other takes about six minutes (about 3 km at an 8 m/s sprint). A map ends in something natural (sea, cliffs, a whiteout), never an invisible wall. Because a map is this small, all of it stays loaded and alive: nothing streams in during play, and what the player changes stays changed until they press Reset.

### The physics

The owner's words: "the physics of these biomes, from sand and snow to the leaves of the forest, how they sway and swing, how water forms and pools, how the clouds look and how they move, and how you interact with them."

Build each map as one set of shared fields living on the GPU, which everything reads and writes:

- the ground's height, and on it layers that each have a depth: sand, snow, fallen leaves, ash
- water: depth and flow
- wetness, temperature, fuel and fire
- wind: speed and direction everywhere, with gusts, and eddies behind hills and trees
- clouds and mist as part of the air, with rain and snow falling from them
- gravity: direction and strength, changeable place by place

What must be true to the eye:

- Water runs downhill, gathers in hollows, rises until it spills over the lowest lip, soaks in and dries up. It has waves, ripples, splashes and falls.
- Sand and snow lie no steeper than they can hold, and slide when they are. Wind picks them up and drops them in shelter. Feet leave tracks. Wet sand holds its shape. Snow piles up, comes down as avalanches, and melts into water that then runs.
- Grass, branches and crowns bend with the wind at their own spot and spring back. Leaves come loose, ride the wind, settle, pile up, get blown up again, float downstream.
- Fire spreads by fuel, dryness, wind and slope. It makes heat that lifts the air, smoke, and flying embers; it leaves char and ash; it stops at wet ground, water and snow.
- Clouds are volumes that drift with the wind, grow where moist air rises, cast moving shadows, and rain or snow when heavy. The player can walk into them.
- The player's body is part of it: footprints, a wake when wading, kicked-up leaves, grass brushed aside.

Nothing is a canned effect. A gust is a change in the wind field, and leaves, sand, flames, waves and clouds answer because they all read that field. That is what lets the powers combine in ways nobody scripted.

### The four powers

Each power writes into the shared fields. Each is aimed by touch, has a quick tap form and a held form that grows, and can be used while moving. Each must do something visible to every material:

- Wind: a gust, a steady stream, a whirl. Bends trees, strips leaves, moves dunes, raises a sandstorm or a blizzard, whips up waves, pushes, tears and herds clouds, fans a fire or blows it out, carries the player.
- Fire: a flame, a line of fire, heat. Lights dry leaves, grass and wood; melts snow into running water; boils water into steam that rises and becomes cloud; bakes wet sand and fuses dry sand to glass; its hot air pulls the wind toward it.
- Water: a jet, a spring, rain called down from a cloud. Fills hollows, cuts channels in sand, floods, soaks leaves so they neither fly nor burn, puts out fire in a burst of steam, freezes in the cold, feeds clouds.
- Gravity: lighter, heavier, or pulled toward a point. Lifts water, sand, snow and leaves into hanging masses that fall when let go; turns a waterfall round; sets off an avalanche or flattens a dune; drags a cloud down as fog; lets the player leap and float.

Combinations should fall out of the fields without special code: wind and fire make a firestorm, fire and water make steam and then rain, water and cold make ice, gravity and water make a lake in the air.

### The player and the look

Third person, on foot: walk, run, sprint, jump. Left thumb moves, right thumb looks and aims, four power buttons. The owner has a rigged, animated character model of their own (a GLB file); ask for it and use a simple stand-in until then.

Gorgeous at 30 fps beats photoreal at 20. Aim for a stylised, painterly naturalism: strong warm light and coloured shade, air that layers the distance, a big soft sun, bold readable shapes, weather and time of day that change the whole palette. Spend the picture's budget where the motion is: water, particles, foliage, clouds.

Original work only: made by rule or made for this game, or assets with a clear licence, each recorded in a file. Spend no money and create no accounts without asking.

## Technology

Yours to choose, by measuring on the phone. A starting point:

- On the first day, publish a one-page probe the owner opens on the phone. It prints what the browser offers (a WebGPU adapter and its limits, WebGL 2 extensions, float render targets and float filtering, largest texture, texture units per shader), runs two short stress tests (a 1024 x 1024 grid simulation, and a fill-rate test at several resolutions), and ends in a text to paste back. Choose WebGPU or WebGL 2 from that, once. Prefer WebGPU if it is offered and stable: compute shaders suit this game, and on a tile-based GPU a compute step avoids paying for a render pass per simulated field. With WebGL 2, pack the fields into few textures and step them in few passes.
- Simulate on the GPU: coarse fields over the whole map, plus a fine window that follows the player (footprints, ripples, splashes). Particles (leaves, grains, flakes, spray, embers, rain) are simulated and drawn on the GPU in the tens or hundreds of thousands. Use a fixed simulation time step, and step slow fields (clouds, temperature) in turns so every frame carries the same load.
- A static site, hosted where the owner has one link to open (GitHub Pages), with the build's version shown on screen.
- Keep short notes in the repository (what exists, what was decided and why, what the phone measured) so a later session can carry on.

## What is already known about this phone

Measured on this exact phone with an earlier WebGL 2 game. Use it to set the first budget, then replace it with your own measurements:

- A simple scene (13 render passes, 20 draw calls, 0.7 million triangles) at 1.9 megapixels held a flat 30.0 fps with no late frame.
- A rich scene (20 passes, 80 to 160 draw calls, 1 to 1.9 million triangles, marched clouds, a forest of cut-out foliage, grass) at 1.9 megapixels ran at 23 to 29 fps with 3 to 30 % of its frames late.
- Triangles were not what was slow: going from 3 million to under 2 million changed nothing. Pixels and passes were. Shading cost up to 8 to 10 ms per megapixel, sky and cloud took a third of the frame wherever sky showed, and a frame with the scenes emptied but most passes still running took 11 to 24 ms.
- The page's own JavaScript at 4.5 ms a frame was fine; at 10 to 13 ms it ate a third of the frame.
- Frames not paced to exactly two refreshes came out as two and five refreshes in turn.

So begin with: at most 8 to 10 passes a frame including the simulation, about 2 megapixels upscaled to the screen in the final pass, under 100 draw calls, JavaScript under 5 ms, and the layers of see-through and cut-out pixels (foliage, particles, clouds) counted and capped.

## Rules of this kind of phone

Each of these cost days to find, and none shows on a desktop or in a headless test:

- Tile-based GPU: every render pass starts with a clear and ends by discarding what will not be read. Never leave the main picture and come back to it within a frame, and never sample the depth of the picture being drawn: either makes the phone write the whole picture out and read it back (50 ms and more). A target that keeps its content between frames is read back every time it is bound, so bind those as seldom as possible.
- No texture uploads, mip-map generation or shader compiles during play: all of it while loading. A shader first used during play is a hitch of about 200 ms.
- At most 16 textures in a fragment shader (a desktop allows 32). One over and the thing silently draws nothing on the phone. Check every shader against the phone's limits automatically.
- Half-float targets lose precision below about 0.00006; state precision explicitly; do not name a variable patch, sample, filter, input, output, common, active or half (reserved in GLSL ES 3).
- Fixed-size pools made while loading, no garbage created per frame, heavy CPU work in workers.
- Lowering resolution cures only slow pixels. The governor must know whether pixels, passes or the page's own work is slow, judge a late frame against the 33.3 ms target, try a saving and put it back if it cured nothing, give up the cheapest visual loss first, and never stop the physics: a simulation may get coarser, it may not freeze.
- Any error from the graphics API is shown on screen in plain words. Never a black screen.

## Measuring

Frame rates from a desktop or a headless browser say nothing about the phone. From the start, build into the game a benchmark the owner starts with one button: a scripted route through all four biomes with every power cast at set moments, about ten minutes long so the heat shows, ending in a text to copy and paste back. It reports fps, late frames, worst frames, the resolution held, the page's work per frame, what each part costs (each switched off alone, frames timed until the GPU has finished them), and every hitch with its cause.

Ask the owner for that one benchmark after any change that adds real cost, and tune from its table, not from guesses. Between benchmarks, use counts that are true on any device: passes, draw calls, triangles, texture reads per pixel, layers of overdraw. Judge the picture by looking at screenshots taken at the phone's shape, and motion by short runs of frames, not by reading code.

## Order of work

1. The probe, and the choice of technology.
2. The simulation core on a bare grey test map: the shared fields and all four powers, drawn plainly. Benchmark it on the phone before making anything pretty: what the physics costs is the foundation of every other budget.
3. One biome finished end to end: gorgeous, 30 fps, powers, touch controls, benchmark. Checkpoint with the owner.
4. The other three as data on the same engine, a checkpoint each.
5. Sound driven by the simulation, polish, and a fifteen-minute soak test.

A checkpoint message is short: the link, what is new, three things to try, what to paste back, known problems.

## Done means

On the S23 Ultra in Chrome, in landscape: all four biomes at 30 fps with under 1 % of frames late over the whole benchmark, including its last minutes when the phone is hot; no hitch over 50 ms once loading has finished; every power visibly changing every material in every biome; changes to the world lasting until Reset; and the owner saying it is beautiful.
