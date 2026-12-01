# Powers, part A: the controls, the power bar, the phone's buttons, the manager (report)

Branch `powers-controls`, begun from the skeleton (e4cbb30). Brief: `docs/briefs/powers.md`,
section 1 and part A. Files changed: `src/controls/input.js`, `src/controls/touch.js`,
`src/ui/powerBar.js` (new), `index.html` (CSS only), `src/powers/powers.js`, `src/powers/aim.js`;
tests: `scripts/powers-controls-test.mjs` (new), `scripts/lib/miniDom.mjs` (new). Nothing else was
touched; what other files need is listed under "Changes wanted elsewhere".

## What it does

**One gesture for every ability: hold to charge, aim with the view while holding, let go to
cast.** The manager (`Powers`) reads it every frame from the game's `Input`:

- *The keys.* Desktop: left click, right click, `C`, `V` (`powerDefs.SLOT_KEYS`) for the chosen
  power's four abilities; `R` the next power, `Shift+R` the one before. Phone: the four ability
  buttons (`'Ability1'..'Ability4'`), the power button (`'PowerNext'`), the wheel
  (`'Power1'..'Power4'`). The desktop bar's power buttons take a click while the pointer is free.
- *A tap* (down and up within one frame) casts at the least charge (`TAP`, 15 %) exactly: the
  charge counts from the frame after the press.
- *Held*, the charge fills over the power's charge time (wind 0.8 s ... sword 1.8 s) and stops at
  full (`slot.full`, a short buzz on the phone). The reticle's ring, the held button's ring and
  the bar's cell fill with it; the ground marker (`fx.marker`, part G) shows the area at the
  charge reached.
- *Let go*: the ability is cast with the charge reached; its cool-down begins (a held ability's
  at its let-go). The character is told (`hero.cast`), the phone buzzes by the power's might
  (`buzzOf`: wind 10-24 ms ... the sword a five-beat pattern up to 240 ms).
- *A press while the ability cools* charges from the moment it is ready (the ring waits). Let go
  within 0.35 s of its end (`BUFFER`), the cast waits for it and goes the moment it is ready;
  let go earlier, nothing is cast.
- *Taken away without a let-go* (the window losing focus, the pointer lock lost with Esc, a touch
  the browser cancels), *a panel or the start screen opened, photo mode, a benchmark, the free
  camera, a world switch, the power changed*: the charge is dropped and nothing is cast (a held
  flame is let go where it is).
- *Pressed again while the last cast of that slot lives and wants it* (`ability.again`, the
  uplift's throw): that, not a new charge.
- *A held ability* (`def.hold`, the flame stream) starts at the press (once ready), is held each
  frame with the aim of the moment, and is let go at the let-go or after its longest hold.
- *Two held at once*: the marker, the reticle and `charging` follow the one pressed last.
- *A press during a GO trip ends the trip* ("You have control"), as the stick does: the player
  aims. This is done in `powers.js` (`app.stopTransfer`), so `app.js`'s list of keys that end a
  trip is unchanged.

**The aim** (`aim.js`). The line of sight through the reticle (the middle of the screen,
`rig.forward` from `rig.pos`) marched along the height function (which stands on the water's
surface where there is water) until it meets the ground or the water, or else the point at the
ability's reach in the air. A stride is half the height over the ground, never more than 2 % of
the way plus 50 m (a sheer-walled mesa 120 m across 2 km off is not stepped over at a grazing
look), never less than 1 % of it; then twelve halvings. No allocation a pick. On Haven: 48 calls
of the height function a pick on average, at most 117 of a possible 212; 0.05 to 0.17 ms a pick
in Node here. Once a frame at most (the marker, a held ability and the cast share it), and only
while a button is held.

**The reach by ability** (`aimReach(def, size(def, 1))`, the same at every charge so a target does
not drop out of reach while the ring fills): thrown things (`aim: 'dir'`) as far as they go (their
`range` or `reach`; the fireball as far as it flies in 20 s, 1.8 km); things struck where the
reticle meets the ground (`point`, `path`) ten times the area's radius, at least 3 km, at most
25 km (Crush 3.2 km, the singularity 12 km, Starfall 15 km); the cleave (`line`) an eighth of its
length, at least 3 km (8 km at full); the sword domain (`self`) no pick at all.

**The marker** (`markerSize(def, z)`, one rule from each ability's own numbers): `r` for a ring
or dome (the area struck: the tornado's reach is `r x reachK`, the fireball's its burn), `reach`
and `half` (radians) for a cone, `width` and `length` for a strip or line. Placed at the hand
along the cast's way for a cone or strip, at the aim point along the view's heading for a ring or
line, round the flier for the dome. Passed to `fx.marker(m)` every frame while charging as one
object filled in place: `{ kind, at, from, up, dir, size: { r, reach, half, width, length },
colour, hit, charge }` (read it, do not keep it), and `null` when nothing charges.

**On screen** (`ui/powerBar.js`, `controls/touch.js`, styles in `index.html`):

- *The reticle*: a small cross at the middle of the screen with a ring that fills with the charge
  in the power's colour, a little larger as it fills, glowing at full; under it the ability and
  what it is aimed at ("Starfall · 4.2 km", "water 300 m", "in the air"), written as a charge
  begins and ends and five times a second between, on the powers' own clock.
- *Desktop*: the bar at the screen's foot: the four powers (the chosen one lit in its colour,
  `R` beside them), the chosen power's name and its four abilities with their keys ("left click",
  "right click", "C", "V"); the held one's cell outlined, filling along its foot, glowing at full;
  each cell shaded from the foot by its cool-down. Raised above the time slider when that shows.
- *Phone*: bottom right, round the right thumb, left of the up/down column: the power button
  (56 px, the power's glyph in a ring of its colour; tap: the next power; hold 0.32 s: the wheel
  of the four opens where the abilities are, slide onto one and lift; lifted on the button:
  nothing) and the four ability buttons (50 px) on an arc of 94 px at 80, 116, 152 and 188
  degrees: 8 px apart, 9 px clear of the up/down column, 14 px clear of the foot, all right of
  652 px at the phone's 880 x 412 (the stick is the left 38 %, the tests' look-drag ends at 604
  px). Each shows a short name, its charge as a ring and its cool-down as a shade sweeping round;
  a held button's finger turns the view exactly as a look-drag does (x 1.6) and sets
  `input.aimX/aimY` (-1..1 from where it was pressed); the desktop bar is hidden on a phone.
- *Hidden* in photo mode, under the menu, map, picker and journal, under the start and results
  screens, in a benchmark, away from the character (the free camera, the first-person walk) and
  in screenshot mode, unless a picture of a cast asks for it (`?cast=..&hud=1`).
- *Cost*: no draw call, no texture. A frame writes only what changed, only transforms, SVG dash
  offsets and classes: four writes a charging frame, none when nothing changes; no layout is read
  in a frame (the power button's place is read once a press). Counted in the test.

**The menu and the read-out.** `powers.menuSection()` returns `{ title: 'Powers', note, items }`:
the note says the chosen power's abilities and how to use them (for the phone or the keyboard,
whichever is in use); the items are the four powers (with their abilities' names; the chosen one
lit) and "Mend the land" (asked twice: every scar of this world healed, the ground's shape handed
back to the terrain). `powers.stats()` returns `{ power, held, charge, aim, live, deforms, marks,
casts, aimMs, text }`, `text` being one line for the full read-out, e.g. "Fire · charging
Firestorm 31% · ground 552 m · 0 live · 0 ground, 0 marks · aim 0.04 ms".

## Interfaces for the other parts

- `Input`: `up(code)` (let go this frame), `lost(code)` (taken away), `cancel(code)`,
  `cancelAll()`; `aimX`, `aimY`; mouse buttons `'Mouse0'`, `'Mouse1'`, `'Mouse2'` once locked.
- `Powers.cast(powerId, n, charge = 1)`: a cast by name now at the reticle, the cool-down not
  asked (screenshots use it; the benchmark may).
- `Powers.benchAim` (m): when set, the reticle's pick is run every frame at that reach, as while
  charging (for a benchmark row; 0 by default).
- `Powers.reachOf(def)`, `markerSize`, `buzzOf`, `BUFFER`, `fmtDist` (in `ui/powerBar.js`).
- The cast an ability gets (`base.js`'s fields) also has `view` (unit: the line of sight), `dist`
  (m from the eye to the aim point) and `reach` (m). The cast handed to `hold`, `release` and
  `again` is a fresh object each call (an ability may keep it).
- `hero.charging`: `{ power, ability, charge, dir, at }` each frame while an ability charges (one
  object filled in place), `null` otherwise; for the character's charging stance (part B). And
  `hero.cast = { power, ability, t: 0, dir, weight: 1 }` at each cast, as the brief says.
- `ctx.ground(p)` (`groundUnder`) still returns fresh arrays (an ability may keep `out.at`).
- `TouchControls`: `setPowersShown(on)`, `setPowerFace({ glyph, colour, names, wheel, current })`,
  `setSlot(k, charge, cool, full)`, `onBuzz` (set by the bar).

## Behaviour changes (for the checkpoint message)

1. A reticle (a small cross) now sits at the middle of the screen whenever the character is in
   play (not in the free camera, photo mode, menus, benchmarks or screenshots).
2. Desktop: a bar of the powers at the foot of the screen (above the time slider when the full
   read-out shows it).
3. Phone: five new round buttons bottom right, left of the up/down buttons. A drag that begins on
   one of them now charges an ability (it still turns the view); before, a drag there was a plain
   look-drag.
4. Desktop: once the pointer is locked, the left and right mouse buttons charge and cast; the
   right button no longer opens the browser's menu over the game; the middle button no longer
   starts the page's autoscroll. The click that locks the pointer is still only that.
5. Pressing an ability during a GO trip ends the trip, as the stick does.
6. The menu's notes keep their line breaks (`white-space: pre-line`; no note had one before, so
   nothing else changes); the Powers section is in the menu once app.js adds it (below).
7. On a phone, a cast vibrates (by the power's might and the charge), as do a full charge, the
   wheel opening and a power changed.

## Changes wanted elsewhere

**`src/app.js`** (exact):

1. `NO_INPUT` (line 70): add `lost: () => false` (the manager guards with `?.`, but every reader
   of `Input` should find it):
   `const NO_INPUT = { dx: 0, dy: 0, wheel: 0, moveX: 0, moveY: 0, aimX: 0, aimY: 0, down: () => false, hit: () => false, up: () => false, lost: () => false };`
2. `menuSections()`: after the `{ title: 'Things to do', ... }` entry, insert
   `...(this.powers ? [this.powers.menuSection()] : []),`
   (the ui-test's labels Map, Targets, Journal, Photograph, Today, Free camera and Sound appear in
   none of its buttons).
3. `collectStats(jd)`: add `powers: this.powers?.stats(),` to the object returned.

**`src/debug/hud.js`**: in the full read-out's `lines`, after the `gravity` line:
`...(s.powers ? [`powers     ${s.powers.text}`] : []),`

**`src/powers/powers.js`, once part B (`powers-hero`, `src/powers/shake.js`) is merged**: add
`import { Shaker } from './shake.js';` and in the constructor replace `this.shaker = null;` with
`this.shaker = new Shaker();` (`update` already calls `shaker.apply(rig, amount, clock)` after the
frame's step and `endFrame` calls `shaker.restore(rig)`; a static import of a file that is not
there yet would break the build on this branch).

**`scripts/all-node-checks.sh`**: add `powers-controls-test` to the list of tests in the `for` line.

## Governor steps and benchmark rows

- **No governor step for part A.** It draws nothing; its cost is the page's own work: the aim's
  pick only while a button is held (48 height calls a pick on average, at most 212; under 0.2 ms
  in Node here, perhaps 0.5 ms on the phone) and a few DOM writes while charging (four a frame,
  none at rest). A step that thinned the pick would put strikes in the wrong place.
- **Benchmark row wanted (small, optional)**: at the opening view of Haven's route, the page's
  own work per frame with `app.powers.benchAim = 8000` (the reticle's pick every frame at the
  cleave's reach, as while charging the farthest ability) against `0`, two takes each, printed as
  "powers: the reticle's pick, every frame while charging: +x.x ms of the page's own work". It
  belongs in the big benchmark's text (`src/perf/bigBench.js` lists the runs), not in the cost
  test's parts (the pick is something added while charging, not a part to leave out).

## Tests

`node scripts/powers-controls-test.mjs` (a second; in Node, no browser): 83 checks.

- The game's own `Input` fed made-up events through `scripts/lib/miniDom.mjs` (a small stand-in
  for the page: elements from markup, classes, styles, attributes, listeners, simple selectors;
  it counts writes and layout reads): the let-go edge, the blur and Esc as losses, the locking
  click, the three mouse buttons, the context menu, the middle button.
- The game's own `Powers` (its services stood in, every ability a recorder, `Scars` real) frame by
  frame: hold and let go (the charge against the time held, the marker's kind and size, one cast
  at the charge reached, the cool-down, the character told), held long (full), a tap (exactly
  `TAP`), a cancelled touch and a blur (nothing cast), the cool-down's buffer (a cast that waits;
  one dropped), a charge held through a cool-down, a panel opened while charging (nothing cast,
  not even when it closes with the button still held), the free camera, R, Shift+R, the phone's
  power button and wheel, a GO trip ended, the uplift's second press, the flame stream (started
  at the press, held each frame, its cool-down at the let-go, let go by itself at 6 s), two held
  at once, the read-out, the menu (a power chosen, the land mended after asking twice), the phone's
  buzz by might, every ability's marker and reach.
- The game's own `TouchControls` and `PowerBar` on the stand-in page: every selector the browser
  tests use still there; the arc's places clear of one another, the up/down column, the foot, the
  stick and the tests' look-drag; a held button's key, its drag turning the view (x 1.6) and its
  aim offset, another finger ignored, the let-go, a cancel; the power button's tap, its wheel
  (hold, slide onto the third, lift: that power; lifted on the button: none); shown with the
  character, hidden in photo mode, under a panel, under the start screen, in a benchmark, in the
  free camera and in screenshot mode, shown for `?cast=..&hud=1`; the three rings and the bar's
  fill following the charge, full shown, the cast at full charge, the cool-down's shade and its
  end; four writes a charging frame, none at rest, no layout read; the power changed from the
  phone and from the bar, every name, glyph and colour following.
- The aim on Haven's own height function (`scripts/lib/loadWorld.mjs`): from 30 m looking down,
  the point on the ground (0.00 m off it) and inside the 2 m steps' bracket; looking up, the point
  at the reach; over the sea off the golden shore, the water met and said; 192 lines of sight (3 m
  to 1.5 km up, every way, 3 to 45 degrees down) against a march in 2 m steps: 192 agree; a pick
  at most 212 calls; a sheer-walled mesa 120 m across at a grazing look is not stepped over; the
  reach of a point ability.

Every check was seen to fail once: `--break lost|drop|reach|buffer` put four faults in from the
test itself, and twenty more were put into the code by hand one at a time and taken out again (a
tap counted on the press frame, no second press for the uplift, the stream not started at the
press, its cool-down at the press, the GO trip not ended, the first held slot followed instead of
the last, the charge filling while cooling, the locking click a key, no context-menu guard, no
let-go edge, water not said, no halving, no longest stride, a drag not turning the view, a
cancelled touch taken as a let-go, the wheel picking nothing, the bar writing every frame, shown
in photo mode, the reticle's ring not following, the names not following the power).

`./scripts/build-check.sh`: passes. `./scripts/all-node-checks.sh` on this branch: all 48 lines `ok`
("failed: none"; run with a log and `TMPDIR` of its own: the builders' runs share the machine, and
two runs writing one log mixed their lines).

## Not done

- Nothing was looked at in a browser (the brief forbids a headless browser here). The layout of
  the bar, the reticle and the phone's buttons is checked by numbers in Node only: the owning
  session should take one picture of each (desktop at 880 x 412 with `?hero=1&hud=1&cast=wind.1`,
  and the same with `touch=1`) and run `scripts/ui-test.mjs` and `scripts/target-test.mjs`.
- The shake (part B's `Shaker`) is wired in `update`/`endFrame` but not made: see the change
  wanted above.
- The ground marker itself is part G's (`fx.marker`); until it lands, a charge shows on the
  reticle and the buttons only.
- `input.aimX/aimY` are set but nothing reads them yet (the view's turn is what aims); an ability
  that wants a second axis while held (the flame stream's spread, say) can read them.
- The wheel picks by the way the finger slides from the power button; a tap on a chip while the
  wheel is open (with the finger already lifted) is not a choice: the wheel closes when the finger
  lifts.
