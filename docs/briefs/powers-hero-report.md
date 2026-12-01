# Powers, part B: the character, the sword, the shake, the sounds (report)

Branch `powers-hero`, begun from the skeleton commit `e4cbb30`. The brief is
`docs/briefs/powers.md`, section 6, part B. Nothing here is visible until a power is used:
with no power at work the figure is what it was, to the last bit (checked, below).

## What was built

| file | what |
| --- | --- |
| `src/hero/heroAnim.js` | the seventeen gestures (`GESTURES`: the sixteen abilities and the uplift's throw), their weights over time (`castWeight`, `castStance`), and the solver that lays a gesture over any clip (`CastPose`) |
| `src/hero/hero.js` | the cast's timeline (`hero.cast`, `hero.charging`, `stepCast`), the flier upright to cast, facing the aim on foot, the shove, the robe blown, the hands (`updateHands`), the jian placed, `turnCast` |
| `src/hero/heroRigMesh.js` | the figure lit by the powers' lights (`powerLight`) |
| `src/hero/sword.js` (new) | the jian, made in code; its grip; its shader with the qi glow |
| `src/powers/shake.js` (new) | the view's shake (`Shaker`) |
| `src/audio/audio.js` | every sound of the powers (`audio.power`), a limiter before the speakers |
| `scripts/hero-cast-test.mjs`, `scripts/shake-test.mjs`, `scripts/power-sound-test.mjs` (new) | the tests |
| `scripts/lib/heroMotions.mjs`, `scripts/lib/hero-pose-reference.json` (new) | the figure run through twelve set motions in Node; what the code before the powers gave for them |
| `scripts/hero-rig-preview.mjs` | takes the cast fields and draws the jian |
| `docs/shots/hero/powers/cast_<power>.png` | each gesture: from the side its wind-up, the strike's middle and end; from behind (the player's view) the end |

## How it works

**The gestures.** The owner's model has no clip of a cast, a throw or a cut (and no finger
bones), so each ability's gesture is made by rule, as the flying pose "Superman" was. A gesture
is two or three key poses: `k0` the wind-up (held while the ability is charged), `k1` a moment on
the way (a cut's arc passes through it), `k2` where the strike ends; and its times: `go` (from the
wind-up to the strike's end, 0.1 to 0.32 s), `hold`, `back` (eased back to the clip). Every
direction is in the aim's own frame: ahead toward the aim point, up toward the sky made square to
it, left the figure's left; `pk` says how much of the aim's pitch a key takes (a hand raised to the
sky stays raised whatever is aimed at). An arm's key gives where the wrist is from the shoulder
(`d`, `r`: 1 the arm straight) and the elbow's way (`pole`); the hand's: palm and fingers, or for
the sword arm the blade (its edge then faces the way the gesture swings it, `spin`). Between keys
the directions go along great circles.

**The solver** (`CastPose`, after the clips are blended, before the surface is skinned), on the
skeleton's own joints, parents first: the spine turned toward the aim (three quarters of the aim's
yaw, at most 60 degrees, shared 0.3/0.3/0.4 over Spine, Spine1, Spine2) and bent by the gesture;
for each arm the collar bone raised for a hand raised high, the elbow placed between shoulder and
wrist by two bones of fixed length and the pole, each bone swung the shortest way; the hand turned
to its palm and fingers (or blade and edge), half of its roll given to the forearm first (a wrist
turned alone twists its skin), its bend kept within a wrist's reach; the head looking at the aim
with what the spine has not turned. The whole is blended over the clips' pose by the gesture's
weight; a jump to another gesture is eased over from the last frame's pose in 0.14 s. It costs
about 0.03 ms a frame on this machine (the figure without a cast: 0.04).

**The timeline** (hero.js). `hero.charging` (set by Powers while a button is held) shows the
wind-up, rising in 0.16 s; `hero.cast` (set by Powers at the release) flows from it into the
strike (one movement: the cast starts from the weight the wind-up reached), holds and eases away.
A gesture that acts while held (the flame stream) holds its strike while its button is held; an
ability that goes on acting can hold it with `hero.cast.hold = true` (and let go with `false`). The
cast's clock is the powers' (`hero.stepCast(dt)` from Powers each step: a screenshot's cast stepped
to its age gives its pose at that age); if Powers does not step it, the figure's own frame time does.

**The body.** In flight a cast stands the figure upright to face the aim (`f *= 1 - stance`, the
stance slower to come than the arms, 0.25 s), the chase distance held where it was (else the figure
lurched 1.4 m away and back for every cast). On foot, standing or walking slowly, the whole figure
turns to the aim at 20/s; running, it keeps its way (turned against its gait a runner moonwalks)
and its spine turns. Each cast throws the figure back a little by its power (wind 6 cm, fire 10,
gravity 25, the sword 32, eased back as any lag; `hero.shove(dir, m)` for more), and throws its
robe and hair back from the aim at the strike; the powers' winds (`gusts.js`) blow them downwind.
The figure is lit by the powers' lights. The figures before the rigged one (the sculpt, the figure
built in code, used only where the rigged one cannot be drawn) raise their arms toward the aim.

**The hands** (`hero.updateHands(cam)`, after the skeleton's matrices): `hero.hands = { R, L }`,
each `{ pos, x, y, z, palm }` in planet metres and planet axes (`pos` the middle of the hand's
surface, measured on the model; `y` along the fingers; `palm` the way the palm faces), null while
the figure is hidden. With the jian: `hero.blade = { base, tip, dir }` (the guard, the point).

**The jian** (`src/hero/sword.js`): straight, double-edged, 1.07 m (a blade of 0.84 m and 3.5 cm,
a diamond section with a ridge, narrowing to the point; a brass guard with its wings swept up, a
dark red corded grip, a brass pommel), 172 triangles, faceted. In the right hand while the sword
is the power chosen (`hero.power`; until Powers sets it, after a sword cast), its grip across the
palm in the relaxed fingers' curl (measured). Carried, the blade runs along the arm (down beside
the leg standing, ahead of the fists in flight); while a sword's gesture is on, it is turned in the
hand to cut. On foot its point never goes into the ground: where it would (a hard landing's deep
crouch put half the blade in it), the jian turns in the hand toward the thumb's side, forward of a
hanging hand, just as far as clears it (`clearGrip`). Lit through the lighting chunk (the Sun, the sky, the near shadows, the air, the
powers' lights; steel's hard glint, brass between, cord as cloth), its edges glowing with qi
(`hero.swordGlow`, set by the sword's abilities and fading at 0.8 a second; the charge and the cast
light it too; a faint glow always), the glow running up the blade, added after the air, held under
12 on screen, and a glowing pixel written with alpha 0 so the exposure meter does not take it for a
sunlit surface (a small bright thing must not darken the land).

**The shake** (`src/powers/shake.js`): `apply(rig, amount, clock)` turns the rig's view axes and the
camera's quaternion together (the sky builds its rays from the axes, the rest from the quaternion)
by a sum of waves of 3.1, 7.3 and 13.7 Hz, the roll half the others, at most 0.06 rad; `restore(rig)`
gives both back exactly. Never through heading or pitch. A shake not taken out (a frame that ended
early) is forgotten, not put back over the next frame's view.

**The sounds** (`audio.power(kind, { power, dist, ... })`), all synthesized from noise and
oscillators as the thunder is: one-shots `whoosh`, `gust`, `blade`, `fireball`, `explosion`, `rumble`,
`crush`, `ring`, `slash`, `swords` (`{ count, over }`), `cleave`, `domain`, `starfall` (`{ time }`: s
until the strike; the strike itself is an `explosion`); loops `tornado`, `roar` (a fire) and `charge`
(the caster's own, in its power's voice: `{ of }`; `.set(charge)`), each a handle `{ set(power,
dist), stop(), alive }`. `power` is 1 for the sound made for the ability at full charge (0..2); `dist`
the metres from the camera to where it happens: heard `dist / 343` s later, quieter by the kind's
reach (`POWER_SOUNDS`), duller (the highs cut by distance). At most eight one-shots (a louder one
takes the quietest's place) and four loops. The powers have a bus of their own (0.8), and every
sound now passes a DynamicsCompressor (threshold -8 dB, ratio 12) before the speakers.

## For the abilities (phase B)

- The pose comes by itself from `hero.cast` (Powers sets it). For an ability that goes on acting
  (the uplift while its disc floats, the singularity, the domain): `ctx.hero.cast.hold = true`, and
  `false` when it lets go. The uplift's throw (`again`): `ctx.hero.cast = { power: 'gravity',
  ability: 'throw', t: 0, dir, weight: 1 }`.
- Things fired leave from `ctx.hero.hands.R.pos` (both hands: `.L.pos`); a sword's qi from
  `ctx.hero.blade.tip` along `ctx.hero.blade.dir`. The hand reaches the strike `GESTURES[id].go`
  seconds after the release (0.1 to 0.32 s); launching at the release is fine, at `0.6 * go` is in
  step with the arm.
- `ctx.hero.swordGlow = 1` at a sword cast (it fades by itself); `ctx.hero.shove(dir, m)` for a
  harder push than the cast's own.
- Sounds: `ctx.audio.power(kind, { power, dist })` with `dist` from `ctx.rig.pos`; loops kept by the
  ability and stopped in `end()`. Suggested: gale `gust`; wind blade `blade`; tornado `tornado` loop;
  cyclone `gust` then `rumble`; fireball `fireball` then `explosion` at the strike; flame stream
  `roar` loop; firestorm `whoosh` a comet, `explosion` (power 0.5) each strike; inferno `explosion`
  (power 2) and `rumble`; crush `crush` and `rumble`; uplift `rumble`, `crush` at the throw's strike; singularity `rumble`
  while it lives, `crush` and `explosion` at its collapse; starfall `starfall` then `explosion`
  (power 2) and `rumble`; qi `slash`; myriad `ring` then `swords`; cleave `cleave`; domain `domain`.
- Shake: `ctx.shake(amount)` in radians (at most 0.06): wind 0.004 to 0.01, fire 0.008 to 0.02,
  gravity 0.02 to 0.045, the sword 0.03 to 0.06, less with distance.

## Behaviour changes

- None while no power is used: the rigged figure's joints, body, place, chase distance, cloth
  flow and facing are the same to the last bit in twelve set motions (`hero-cast-test`); the old
  figure's cloth is within 0.000 mm of its reference (`hero-cost`).
- Every sound (thunder, footsteps, wind) now passes a limiter before the speakers: a near
  thunderclap no longer clips; quiet sounds are as before.
- With the powers: the cast poses, the jian while the sword is chosen, the figure thrown back a
  little at each cast, its robe blown, the figure lit by the powers' lights, the shake (once Powers
  applies it, below), the sounds (once the abilities make them).

## Changes wanted in other files

**`src/powers/powers.js` (part A)** — the manager drives the character and the shake:

1. Import and make the shaker: `import { Shaker } from './shake.js';` and in the constructor
   `this.shaker = new Shaker();` (`endFrame` already calls `this.shaker?.restore(rig)`).
2. At the end of `update(dt, input, rig)`, after `this._step(...)` (the aim is taken; the figure was
   placed with the view unshaken): `this.shaker.apply(rig, this.app.shotMode ? 0 : this.shake.amount, this.clock);`
3. In `_step`, the marker block becomes (the wind-up pose while a button is held, and the cast's clock):
   ```js
   const hero = this.app.hero;
   if (this.charging >= 0) {
     const s = this.slots[this.charging], def = this.current.abilities[this.charging];
     const c = this._cast(rig, def, s.charge), z = size(def, s.charge);
     this.fx.marker({ kind: def.marker, at: c.at, up: c.up, dir: c.heading, size: z, colour: this.current.colour });
     if (hero) { const hc = this._heroCharge || (this._heroCharge = { power: '', ability: '', charge: 0, dir: null }); hc.power = this.current.id; hc.ability = def.id; hc.charge = s.charge; hc.dir = c.dir; hero.charging = hc; }
   } else { this.fx.marker(null); if (hero) hero.charging = null; }
   hero?.stepCast?.(dt);
   ```
   (`stepCast` matters most for screenshots: `_shotRun` steps the clock to `castage` with no frame of
   the figure in between; without it a `?cast=` picture shows the cast at its first instant, nearly
   no pose.)
4. The chosen power to the figure (the jian shows for the sword): in the constructor after
   `this.setWorld(...)`: `if (app.hero) app.hero.power = this.current.id;`; in `setPower(i)` after
   `this.power = i;` and in `_shotRun` after `this.power = i;`: `if (this.app.hero) this.app.hero.power = this.current.id;`
5. In `clearEffects()`: `if (this.app.hero) { this.app.hero.cast = null; this.app.hero.charging = null; }`
6. (optional) The charge's own sound: at a press, `s.sound = this.app.audio?.power('charge', { of: this.current.id, power: 0 });`
   while held `s.sound?.set(s.charge, 0);`, at the release and in `setPower`/`clearEffects` `s.sound?.stop(); s.sound = null;`.

**`src/app.js`**:

1. The jian's shadow, in the figure's own tile (after the line that adds `this.hero.casters`):
   ```js
   this.nearShadow.addCaster(this.hero.sword.mesh, this.hero.depthMaterial, () => this.hero.group.visible && this.hero.sword.mesh.visible && !this.hero.sword.light);
   ```
2. In `updateHero`, the hands for every figure (the sculpt and the built figure publish them from
   their limbs): remove `hero.updateHands?.(rig.pos);` from inside `if (hero.rigMesh) { ... }` and put
   it after the whole `if (hero.rigMesh) { ... } else if (hero.sculpt) { ... }` block:
   `hero.updateHands?.(rig.pos);          // (the hands' places in the world, for the powers; the jian put in the hand)`
3. In `turnAxes(turn)`, after `for (const v of [hero.prevVel, hero.lag, hero.facing]) turn(v);`:
   `hero.turnCast?.(turn);`

**`src/perf/governor.js`**: the `figure` step also takes the jian's shadow out:
`apply: (app, off) => { if (app.hero?.sculpt) app.hero.sculpt.light = off; if (app.hero?.rigMesh) app.hero.rigMesh.light = off; if (app.hero?.sword) app.hero.sword.light = off; }`

**`scripts/all-node-checks.sh`**: add `hero-cast-test shake-test power-sound-test` to the list of
tests (beside `hero-bind-test hero-cost`).

## Governor steps and benchmark rows

- No new step. The cast pose costs some 0.03 ms of the page's work a frame (less than a tenth of
  the figure's own), the shake nothing, the sounds the audio thread (5 to 25 nodes a one-shot, at
  most eight one-shots and four loops). The jian is 172 triangles drawn in the figure's pass and a
  caster in the figure's 3.5 m shadow tile: the existing `figure` step thins it (no shadow of it,
  above).
- No new benchmark row: the jian is in `heroScene`, which the `figure` row of `PARTS_OUT` already
  takes out. A powers route in the big benchmark (phase B) will cover the sword drawn and glowing.

## Tests

- `node scripts/hero-cast-test.mjs` (2 s): all pass. No power: twelve motions as before to the bit;
  every gesture's wrist (within 0.1 degrees, reach exact) and blade (0.0 degrees) where its key
  says for six aims, the bones keeping their lengths; a palm push faces the aim; a half weight
  between clip and gesture; the weights; in flight upright with the chase distance still (0.00 mm),
  flying on as before after; standing, turned to an aim 60 degrees aside within 0.5 s; running,
  its way kept; the shove; a hand-over turns the aim; a screenshot's cast the same each time; the
  hands in the middle of the hand's surface (0.1 cm); the jian's measures, its grip in the fist, its
  blade from guard to point, none for another power, its point out of the ground on foot (landing,
  running, standing, walking: at least 6 cm over the soles). Each check was seen to fail under its
  `--break` (blend, arm, hand, face, stance, chase, turn, hands, grip, ground, shot).
- `node scripts/shake-test.mjs`: all pass (axes and camera together to 1e-15, square, the size asked
  for, given back to the bit, nothing for nothing, a shake left in not put back); each seen to fail
  under `--break quat|restore|axes|nothing`.
- `node scripts/power-sound-test.mjs`: all pass (the limiter; every kind's sources started and
  stopped, events in order; 3.4 km heard 10.00 s later, quieter and duller; eight at most; loops;
  nothing before the first tap); each seen to fail under `--break limiter|cap|delay|stop`.
- `hero-cost` (the old figure's cloth within 0.000 mm of its reference), `hero-bind-test`,
  `weather-test` (thunder's loudness) pass; `./scripts/build-check.sh` builds.
- `./scripts/all-node-checks.sh`: see the result in the hand-back message of this part.
- Pictures without a browser: `node scripts/hero-rig-preview.mjs --state "foot=1,speed=0,cast=sword.cleave" --sword --times -1,0.1,0.22 --yaw 90`;
  in the game's figure: `--pose run --cast wind.gale --aim 50,0 --times 0,0.1,0.3 --yaw 200`; the sheets
  in `docs/shots/hero/powers/`.

## Not done, and what to look at

- Nothing was seen in the real game (no browser in this part): the jian's light, glint, glow and
  shadow, the figure's poses in the game's light, the shove and the shake want a look with
  `?cast=<power>.<n>&castage=..&hero=1` (after part A's `stepCast`), from behind (the player's view),
  on foot and in flight, and the glow at night (it is held under 12 on screen).
- Linear skinning: the shoulders' armour bulges in a raised arm, and a strong twist shears the robe a
  little; the gestures keep the spine's turn within 60 degrees and the wrists within their reach.
  `hero-bind-test` measures the old sculpt only; the rigged figure's tears in the cast poses are
  not counted (a test like it for the rig would be worth having).
- The left hand's sword seal (two fingers out) cannot be made: the model has no finger bones. The
  hand is placed and turned; its fingers stay as modelled.
- No pose for being struck by one's own blast, and none in a GO trip's boost (a cast ends the trip,
  part A).
- The figures before the rigged one (only where it cannot be drawn) answer with both arms raised
  toward the aim and hold no sword.
- The sounds are heard only once the abilities call them, and the charge's sound only if part A
  adds it (item 6 above).
