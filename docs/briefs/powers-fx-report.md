# Powers, part G: effects and things thrown (report)

Branch `powers-fx`, begun from the skeleton (`e4cbb30`). Files: `src/fx/particles.js`,
`src/powers/fx.js`, `src/powers/debris.js`, `src/post/post.js`, `src/powers/lights.js` (a cap only),
and three new tests (`scripts/particles-test.mjs`, `scripts/fx-test.mjs`, `scripts/debris-test.mjs`).
No headless browser was used (the brief's rule): nothing here has been seen on a screen yet. What
stands in for that is in "Tests": every shader of the part is run in Node through both of its stages.

## What was built

### Particles (`src/fx/particles.js`)

- Two fixed pools, one draw call each: lit (10 240: smoke, dust, steam, spray, chips, ash, leaves)
  and glowing (6 144: flame, embers, sparks, wind streaks, sword glints). Instanced quads, 5 vec4 a
  particle (born where and when; its velocity and life; the velocity it relaxes toward and its
  drag; its colour and opacity; its sizes, kind and seed, and the ground under its burst).
- **Closed-form motion in the vertex shader**: `x(t) = x0 + u t + (v0 - u)(1 - e^(-kt)) / k`, where
  `u = wind * windShare + up * (lift - g * fall) / k` (the exact solution of dv/dt = a + k(w - v)). The
  wind is the one at the particle's birth (the day's ground wind and the powers' gusts there), held
  for its life: a change of the day's wind does not move what already flies.
- **Writes only the written range, handed over between frames**: a burst writes its stretch of the
  ring (`addUpdateRange`, two stretches when it wraps) and `flushUploads()` renders a scene of
  stand-ins (the same geometries, a material that is never drawn) during `update`, before any pass:
  three hands the changed buffers over there, and at the real draw they are already current. The
  same helper (`uploadProxy`, `markUpload`, `flushUploads`, `setUploadRenderer`) hands over the
  shapes' sword pool and marker and the debris instances. Nothing is uploaded inside the picture's
  pass after the first frame (the renderer is learnt at the first `drawWorld`).
- Lit kinds are lit at their middle through the shared lighting chunk (`directSun`, `skyLight`,
  `planetShine`, `powerLight`, `hazeAffine`, as the trees do at their vertices), shaded as a round
  puff (a lit side, a sky-coloured shade side, forward scattering), blended with the picture's
  alpha kept. Glowing kinds are added, alpha 0, times `uExposure`, clamped by their largest channel
  at 256 (layers of fire add up far under 65 504). A particle is never under 1.5 px across: a thinner
  one is drawn that wide and fainter (no sparkle). The part of a puff under the ground under its
  burst fades out (no hard line). Things beyond the picture's far plane are pulled in along their
  line of sight.
- API (the stub's, plus fields): `burst(b)` with `kind, at, vel, spread, count, size, life, colour,
  lift, drag, radius, up, seed` and `opacity, fall, wind, carry, shape ('ball'|'disc'|'ring'|'line'),
  to, outward, upward, cone {dir, half}, ground, birth`; `emitter(e)` (rate a second; move `.at`,
  `.vel`; `.stop()`): a moving source leaves a trail spread over the frame; `update`, `drawWorld(c,
  scene)`, `drawEye(c)`, `setShare(f)`, `partOut(out)`, `clear()`, `stats()`. Every kind has defaults
  (`RULES`), so `burst({ kind: 'smoke', at, count: 40 })` is a whole call.
- The anchor moves only for a burst 100 km away (the rest of what flies moved with it); the clock
  starts again from nought once nothing flies after an hour (every life zeroed: nothing flares up).

### The shapes (`src/powers/fx.js`)

Every family is one draw call: a template drawn once per live handle (`gl_InstanceID`) from small
uniform lists filled each frame in doubles, camera-relative (no buffer uploads), except the swords
(instance attributes, only the changed stretch handed over). Each call returns a handle the ability
moves (`.at`, `.radius`, `.alpha` ...) and ends (`.end()`, `.life`, `.fadeOut(s)`).

| call | what it draws | most at once |
| --- | --- | --- |
| `crescent({ from, dir, up, span, colour, glow, thickness, speed?, range?, life?, trail?, bow?, edge?, streak? })` | an arc of light facing the eye, thick in the middle, with a smear behind it; streaky for wind (pale jade), smooth with an edge colour for the sword | 16 |
| `fireball({ at, radius, colour, glow, heat?, corona?, life? })` | a burning sphere (fire by heat: white, yellow, orange, red), turbulent, with a corona | 24 |
| `flame({ from, dir, reach, half, colour })` | a cone of flame scrolling out from the hand, swaying, rising at its end | 4 |
| `tornado({ at, radius, height, spin, colour })` | a lit, dusty funnel opening into the cloud, a debris skirt at the ground, bands spinning | 4 |
| `blackHole({ at, radius, disc, colour?, glow?, spin?, tilt? })` | a black core (writes depth: what is behind is hidden), the ring of light round it, a disc (faster inside, the side coming at the eye brighter), and the last pass's bend of light round it | 2 |
| `swords({ count, colour, glow, width? })` -> `.set(i, pos, dir, up, length, alpha)` | spectral swords (made in code: blade, guard, grip, pommel, 52 faces), white gold with a cyan edge, a light sweeping along the blade; `pos` is the guard, `up` the blade's face | 1024 in all |
| `giantSword({ at, dir, up, length, width, colour, glow, aura? })` | the colossal sword (one of the pool) and a glow round it | 2 |
| `dome({ at, radius, colour, glow, up? })` | a sphere of light: its rim from outside, a lattice of sword light from inside | 2 |
| `ring({ at, up, radius, width, colour, glow, speed, life?, maxRadius?, dust?, drape? })` | a shock ring racing out, hugging the ground (48 heights round it, asked at most ten times a second); of light, or a lit wall of dust | 8 |
| `meteor({ from, to, radius, colour, speed?, duration?, onArrive? })` | a tumbling rock, white-hot on its face, cracks glowing, a trail of fire, a fireball round its head; falls by itself when given a speed or a duration | 2 |
| `skyLine({ a, b, width, colour, glow, life })` | a line of light along the great circle at the ends' heights, at least 2.5 px wide, fading over its life; drawn in the sky's slot for strokes (`sky.boltScene`) so cloud in front covers it | 4 |
| `marker({ kind, at, up, dir, size, colour })` / `marker(null)` | the charge's outline draped on the ground (ring, cone from under the flier, strip from under the flier, line from the aim point, the dome's circle round the flier), bright, and faint through what hides it | 1 |
| `flash({ colour, power, life, at?, reach? })` | a white-out over the whole picture (the last pass), fading | 8 |
| `shimmer({ at, radius, strength, life })` | heat shaking the air (the last pass); fireballs and flames make their own | 8 |

The `size` the marker reads is the ability's numbers (`powerDefs.size`): `r`, `burn`/`crater`
(fireball), `reach`/`range`, `halfAngle` (degrees) or `half`, `width`/`span`, `length`.

### The last pass (`src/post/post.js`)

`POST_FX` (exported, like `STORM`): `lens {u, v, radius, strength}`, `shimmer {u, v, radius,
strength}`, `flash [r, g, b]`, `on`. Written each frame by `fx` (or by `post.lens()`,
`post.shimmer()`, `post.flash()`), read by `render()` and let go after use. In the composite pass,
three uniform-gated steps before the tone map: the bend (a thin lens round the singularity's
core: a ray seen at r comes from `r - E^2/r`, from the other side of the hole when less than nought,
fading out by nine core radii; nothing moves inside the core), the shimmer (ripples, only within
its radius), the flash (added before AgX, so it stays in HDR). The bloom is read at the bent
coordinates too. With nothing asked the picture is unchanged (checked by running the pass).

### Things thrown (`src/powers/debris.js`)

- A pool of 384 rigid bodies: rocks, clods, chunks (a slab) and trees (a rod: both ends and the
  middle touch the ground). Gravity, the powers' gusts (`gustAtJS`), the fields (`field({ kind:
  'swirl' | 'pull' | 'push', at, radius, strength, axis?, core? })`: bodies are driven toward the
  field's speed at their kind's rate; a swirl lifts along its axis, a pull swallows what reaches its
  core), sub-steps for fast bodies, an impulse with restitution and friction at each contact point
  (trees topple and lie down), rest after 0.4 s still. Wood floats on water, stone sinks to the bed
  slowed. A crater under bodies at rest wakes them (`terrain.deformSerial`, part C, read with `?.`;
  and a slow round-robin besides). Past 336 bodies the oldest at rest sink away over 2.5 s; when the
  pool is full the oldest sinking (then at rest) are taken over.
- The ground is the height function (`hs.height`, with the craters in it once part C lands): asked
  only when a body has moved a fair way, never for one far over its ground, at most 128 times a frame
  (begun at a different body each frame, so the budget is shared). A tree knows the ground at its
  foot when it is torn out.
- Trees are drawn by the trees' own make when there is one (`trees.debris`, part E) and by a trunk
  and crown of our own otherwise; rocks and the rest by a rock make of our own (instanced lumps,
  faceted, lit as `rocks.js` lights rocks: painted two tones, the near shadow map, the sky, the powers'
  lights, the air; char and glowing cracks when burnt), a caster in the near shadow map.
- `island({ at, radius, depth?, onHit?, trees?, rocks? })`: a mesh built from the ground's heights in
  its disc (top in the world's grass colour, earth at the rim and sides, rock beneath to a point), its
  trees (`trees.treesIn`, part E) and rocks (`rocks.rocksIn`, part F) riding on it. The handle: `.at`
  (where it floats to while `.hold`), `.throw(vel)`, `.landed`; on the ground it breaks into chunks,
  flings its trees and calls `onHit({ at, vel, radius })` once (the ability makes the crater).
- Burning bodies throw flame, smoke and embers (a few bursts a frame for them all) and burn out over
  14 s. Hard landings throw dust and chips; bodies entering water throw spray.
- No allocation a frame in the hot paths (scratch arrays; the burning bursts are three objects made
  once).

### The powers' lights (`src/powers/lights.js`, a cap only)

Each light, and the flash, is capped at `LIGHT_CAP / exposure` (2000): a fire at night wrote
8 000 000 into the half-float picture (Inf, which the bloom spreads) until the meter caught up. By day
nothing changes.

## Conventions the other parts must match

- **`trees.debris` (part E)**: `add(tree, { cut, burnt }) -> slot` (tree as `treesIn` lists it; `cut`
  m above the foot: only what is above is drawn; null/undefined when it cannot take one, and our own
  trunk and crown are drawn instead); `set(slot, foot, quat, burnt)`: `foot` the WHOLE tree's foot
  (its make's origin) in planet metres, `quat` `[x, y, z, w]` the turn from where it stood, in planet
  axes, about that foot; `burnt` 0..1. The arrays are scratch arrays read at once (copy, do not keep).
  `set` is called only while the body moves; `remove(slot)` when it is let go.
- `trees.treesIn({ at, r })` returns `{ at (foot), height, crown, leaf, trunk, ... }`; `rocks.rocksIn({
  at, r })` returns `{ at, size }` (either may be missing: the island then carries none).
- The abilities must mark what they throw as gone in the damage map themselves (a tree thrown and
  still standing in the map is drawn twice).

## Behaviour changes

- None visible until a power is used. With no effect alive every mesh is hidden and the composite
  pass computes exactly what it did (its three new steps are gated by uniforms that are 0).
- The powers' lights cannot exceed 2000 over the exposure (only at night's exposures, in the first
  moment of a big fire).
- `Debris` attaches its meshes to `app.nearScene` and the near shadow map, and `PowerFx` its sky line
  to `app.sky.boltScene`, by themselves at their first update (through `window.__app` when Powers does
  not pass the app): that is App's own wiring, done here so that it works in any order of merging.

## Governor steps and benchmark rows wanted

`src/perf/governor.js`, in the tail section until the phone has measured them (cheapest loss first):

```js
{ id: 'power-shapes', buys: 0.3, label: 'powers: one layer of noise in the shapes, no heat shimmer',
  live: (app) => !!app.powers?.fx?.active, apply: (app, off) => app.powers?.fx?.setDetail(off ? 0.5 : 1) },
{ id: 'power-particles', buys: 0.4, label: 'powers: half the particles a burst throws',
  live: (app) => (app.powers?.particles?.alive || 0) > 0, apply: (app, off) => app.powers?.particles?.setShare(off ? 0.5 : 1) },
{ id: 'power-debris', buys: 0.3, label: 'powers: half the things thrown', hold: true,
  live: (app) => (app.powers?.debris?.count || 0) > 0, apply: (app, off) => app.powers?.debris?.setShare(off ? 0.5 : 1) },
```

(`power-debris` has `hold: true`: it changes shadows in view.) `src/perf/costPlan.js`
`SAVING_GROUPS`: a family `{ id: 'powers', label: 'the powers', steps: ['power-shapes',
'power-particles', 'power-debris', ...the other parts' power steps] }` (cost-plan-test fails
otherwise). `src/perf/benchmark.js` `PARTS_OUT`: the 'powers' row through `powers.partOut` (below);
the 'everything' row must take the sky line out too (it is in the sky's slot: `fx.partOut(true)`
does). The cost test needs a held power at a cost view (`?cast=sword.4&castage=1.5` is a good
heavy one: the dome, swords, rings and particles at once).

## Changes wanted outside the part

1. `src/powers/powers.js` (part A):
   - pass the app: `this.particles = new Particles(app); this.fx = new PowerFx(app); this.debris =
     new Debris(app, this.particles);` (they fall back to `window.__app` without it);
   - `partOut(out)`: add `this.particles.partOut?.(out); this.fx.partOut?.(out); this.debris.partOut?.(out);`;
   - `stats()` (the HUD): add `particles.stats()`, `fx.stats()`, `debris.stats()`;
   - `get active()`: `|| this.fx.active || this.debris.active || this.particles.alive > 0`.
2. `src/app.js` frame step 6: the eye's slice also when the character is hidden (free camera, the
   first-person walk), after the `if (this.hero.group.visible) { ... }` block:
   ```js
   else if (near > 1.0) { renderer.clearDepth(); rig.finalize(aspect, 0.2, 400); this.powers.drawEye({ renderer, rig, aspect, near, far, slice: true }); }
   ```
   (without it, effects nearer than 0.15 x the height over the ground are cut off when the figure is
   away). Optional, explicit instead of the lazy wiring: `this.powers.debris.attach?.(this)` right after
   `this.powers = new Powers(this)` in `init`.
3. `scripts/all-node-checks.sh`: add `particles-test fx-test debris-test` to the list.
4. `src/perf/governor.js`, `src/perf/costPlan.js`, `src/perf/benchmark.js`: as above.

## Tests

- `node scripts/particles-test.mjs`: the shader's own motion text (32-bit, `glslRun`) against a
  Runge-Kutta sum of the motion it stands for, for every kind (worst 2.4e-6 of the way flown); the JS
  twin; the ring of writes (only the stretch, wrapping, oldest first, a quarter of the pool at most,
  never growing, every kind into its pool); clearing; the clock starting again with no ghost; the
  anchor moving 120 km with a particle in flight staying put (2 mm); emitters' rates; the share; the
  look of every kind. Breaks: `decay`, `ring`, `ghost`, `anchor`, `streak` each fail it.
- `node scripts/fx-test.mjs`: the 20 materials of the part against a phone's limits (largest: the
  rings at 211 of 256 vertex vectors, the crescents at 180; at most 6 varyings; 7 textures); no
  gl_FragColor, reserved names, bare integers or `pow()` of a base that may be under nought; every shader's own text parsed and run in Node with
  the lighting chunk stood in for, a vertex of each shape through both stages (in front, finite, light
  added with alpha 0, lit things blended or alpha 1, the black core opaque black, a dead particle
  thrown out); the composite pass itself run (unchanged with nothing asked, the bend moves what is
  seen, the flash brightens); the bend's and shimmer's functions (nothing moves inside the core,
  light from nearer the middle just outside, no seam, nothing far out); POST_FX let go after one
  picture; the governor's post step; handles (lives and fades, a crescent's range, a ring's growth and
  its ground, the sword pool handed out and given back whole, the marker of every kind, a flash's
  fade, the sky's slot, clear); the lights' cap (failed on the skeleton's lights: 8 000 000).
  Breaks: `limits`, `typo` (a misspelt function: its run fails), `pow` (a square taken by `pow()` of
  a base that may be under nought, undefined in GLSL and NaN on some phones: the lint finds it),
  `link` (a fragment input of another type than its vertex output), `bend`, `pool`, `fade`.
- `node scripts/debris-test.mjs` on a made-up ground with a lake: 232 bodies thrown come to rest in
  22 s, their lowest points within -0.07..0.05 m of the ground, all thrown trees lying; wood floats,
  stone sinks; at most 128 ground questions a frame; a crater under a body at rest drops it 12 m; the
  pool holds at 600 asked, the oldest go first, past the headroom they sink; the trees' make (a
  stand-in) is set only while they move and let go of when they are; a swirl lifts trees 34 m in 3 s, a
  pull swallows all 8; the island rides 60 m up with its trees, is thrown, breaks once on the ground
  (onHit at 0.0 m), flings its trees; burning bodies make at most 27 bursts a frame for 40. Breaks:
  `ground`, `rest`, `sink`, `budget`.
- The skeleton's manager as it is (`new Particles()`, `new PowerFx()`, `new Debris()` with no
  arguments), in Node with a stand-in app: a placeholder cast held and let go draws its marker while
  charging and none after, writes its 40 dust particles, and the powers' scene gets the part's meshes
  (a throwaway script, not kept).
- `./scripts/build-check.sh`: builds. `./scripts/all-node-checks.sh`: every check passes (the three
  new tests are not in its list yet: see "Changes wanted outside the part").

## Not done, and what to look at first

- **No picture has been taken.** The shaders compile in no real GLSL compiler here; the Node run
  catches syntax, undeclared names and wrong arity, not GLSL ES type errors (an int where a float
  belongs is linted by text). The first browser run should open the console and take
  `?cast=wind.2`, `fire.1`, `fire.4`, `gravity.3`, `sword.2`, `sword.4` once the abilities exist (or
  call `__app.powers.fx.fireball({...})` etc. by hand), and `npm run smoke` for the limits counted by
  the driver (`scripts/lib/glLimits.mjs`).
- Looks are tuned by reasoning only: fire's brightness (a flame core about ten times a sunlit white
  wall), smoke's darkness, the crescent's width, the dome's lattice, the disc's colours. Tune from
  pictures.
- Overdraw is the likeliest cost on the phone: big smoke puffs and the inferno's fireball. The
  governor's `power-particles` halves new bursts; nothing yet shrinks puffs already in the air.
- Debris contacts push along the vertical, not the ground's normal: bodies do not slide down slopes.
  Bodies do not collide with each other. Splashes throw spray only (no rings on the water: part D's
  `powerWater` can be asked by the abilities).
- The island's top is coloured by rule (the world's mean grass, earth at the rim), not from the
  ground's colour map.
- The lens bends the light round the strongest singularity in view only (one at a time).
