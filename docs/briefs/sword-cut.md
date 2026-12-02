# The sword's cut: where it lands, what it leaves, the ground, the water, the clouds (2026-12-02)

A brief for a helper session on a machine of its own. Read `CLAUDE.md` (the charter, the run list
and every hard-won lesson), `docs/briefs/powers.md` (the powers' design: the record, the damage
map, the deform op, the sky's marks) and `docs/briefs/powers-abilities-sword-report.md` (how the
sword was built) first. Work on branch `ccr-aa39490a-sword-cut`, made from `ccr-aa39490a-qiw63x`
at its head when you start; merge that branch into yours again whenever the main session says it
moved. Report in `docs/briefs/sword-cut-report.md` (what was wrong, with numbers; what changed;
the pictures; the checks; what is left), and say "CUT-DONE" in your last message.

## The owner's words (2026-12-02, after trying the four powers on the phone)

"get rid of the other powers and focus on the sword dao ... refine how the environment reacts to
cutting: cut and how fast it generates and how it looks and what parts fill in with water when
cut vs not and what it looks like under and also give me better control of where im cutting and
where I cut should be what gets cut even for trees stumps left behind or clouds and there's a
giant light left behind after a cut I dont like that it should just displace the clouds but they
should fill back up better"

Already done on the main branch (do not redo): the player has the sword alone (`PLAYABLE` in
`powerDefs.js`; the other three stay built for the tests); the phone's screen is one menu button,
up and down and the sword's four buttons (Slash, Swords, Cleave, Domain); the Heaven-Splitting
Cleave no longer leaves a line of light in the sky (`fx.skyLine` is not called; its test says so).

## What to do, in order

1. **Where I cut is what gets cut.** Today Sword Qi is a crescent that flies along the aim with a
   level plane `QI_CUT_H` = 4 m over the aim point, and cuts everything above that plane in its
   swath: a tree on lower ground is missed, a hill above it is shaved, and the player cannot tell
   which. The Cleave runs from the aim point along the view's level heading; the clouds are cut
   30 km past both its ends. Make each cut follow one swept surface the player can see before
   letting go (the charge marker on the ground, `fx.marker`, shows exactly that surface where it
   meets the ground, trees and water), and make everything that surface meets be cut there and
   nothing else: a trunk where the blade crosses it, the ground along the line, the clouds only
   where the blade's sheet passes through the layer. Say in the report what each of the four cuts
   now is, as a surface, in one sentence each.
2. **Trees leave stumps.** A tree the blade crosses is cut at the height the blade crosses it: the
   stump stays standing (the damage map's `cut` height already draws trees and grass cut at a
   height, `scars.js`; use it rather than `gone`), and the part above falls or slides off as a
   thrown body (`trees/treeDebris.js`, the debris pool) in the way the blade went. A tree inside
   the canyon's width goes with the ground; one at its edge is cut, not thrown whole.
3. **The ground cut: how fast it appears, how it looks, what is under.** Measure first: the time
   from the strike to the deformed ground drawn in every patch on screen, at the opening view and
   from 300 m up (the patches are built again in workers, `Terrain.deform` -> `_deformChanged`).
   Make it appear with the blade, not seconds after (order the rebuilds nearest first along the
   line, and cover any wait with the blade's own dust, never with a hole in the ground). Then the
   look: walls that read as cut rock (layered strata on the walls by depth, darker toward the
   floor, a lighter raw edge at the lip, scree on the floor), faceted as the painted look wants,
   at the opening view, from 300 m and from 1 km. Before and after pictures of each.
4. **Water: what fills and what stays dry.** Today `resolveDeform` floods a deformation that
   touches still water to that water's level and leaves land dry. Write the rule down in one
   paragraph and check it at three places: a cut from the shore into the sea (fills to sea level,
   the water coming in along the cut over seconds, not at once), a cut inland that dips under sea
   level far from water (stays dry), a cut across a river (the river runs into the cut and the
   cut fills to where it spills; below that the bed goes dry). Pictures of each.
5. **The clouds: displaced, then filling back.** The cut in the clouds (`sky/powerSky.js`, `cut`;
   `SKY_DIST` in `sky/skyGlsl.js`) is opened only where the blade passed through the layer, its
   edges pushed aside (the cloud there denser and lifted a little, as air shoved aside), and it
   closes as cloud flowing back in from the edges (billowing, uneven along its length) over one
   to two minutes, not as a uniform narrowing; the Cleave's `life: 600` goes. Nothing glows
   after the strike: check every light and glow a sword cast leaves (`ctx.lights`, `ctx.sky.glow`,
   `fx`) and end them with the blade. A picture series of a cloud cut at 0, 20, 60 and 120 s.
6. **The phone.** Anything that adds cost gets a governor step (`perf/governor.js`); buffers
   written during the frame go through `render/uploads.js`; shaders stay inside a phone's limits
   (`npm run smoke` checks every program). The owner's big benchmark has run G for the sword.

## Pictures to hand back (docs/shots/sword/, at the phone's shape `--size 880x412 --dsf 1.25`,
small first at `--dsf 0.6`)

`?cast=sword.<n>&charge=..&castage=..&castturn=<deg>` pictures a cast (the wind and fire
session added `castturn` to see a cast from the side). At least: a Slash through a wood seen from
the side (stumps, tops falling); the Cleave's canyon close up and from 300 m (walls, floor, a
coastal one filling, an inland one dry); the cloud cut at 0, 20, 60, 120 s; the charge marker
showing the cut's line before letting go.

## Checks

Every Node check (`./scripts/all-node-checks.sh`), the sword's (`scripts/powers-sword-test.mjs`,
extend it: the surface the marker shows is the surface cut; a tree crossed at height h leaves a
stump of h; no glow alive 2 s after a strike; a cloud cut closes within its life), the deform and
damage map tests, `npm run smoke -- --dsf 0.5 --limit 7000` once at the end.
