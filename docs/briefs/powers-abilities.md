# The powers' abilities, built and pictured (milestone 13, phase B)

For a helper session on a machine of its own. You are given one or two of the four powers (the
message that starts you names them and your branch, `ccr-aa39490a-powers-<name>`, begun from
`origin/ccr-aa39490a-qiw63x`). Report beside this brief: `docs/briefs/powers-abilities-<name>-report.md`.

Read first: `CLAUDE.md` (rules and the hard-won lessons; the ones on pictures, helpers, shaders,
the phone's limits), `docs/briefs/powers.md` (the design: section 1 the controls, section 2 the
scale, section 3 how the world answers, **section 4 the numbers and section 7 your abilities
moment by moment**), the phase A reports (`docs/briefs/powers-*-report.md`: the services as
built), and the code of the services: `src/powers/powers.js` (`_services`: the `ctx` your abilities
get), `abilities/base.js`, `powerDefs.js`, `scars.js`, `damageMap.js`, `gusts.js`, `lights.js`,
`src/fx/particles.js`, `src/powers/fx.js`, `debris.js`, `src/sky/powerSky.js`,
`src/water/powerWater.js`, `src/terrain/terrain.js` (deform), `src/life/trees.js` (`treesIn`,
`debris`), `src/life/leaves.js` (`burst`), `src/audio/audio.js` (`power`), `src/hero/hero.js`.

## What to build

`src/powers/abilities/<power>.js`: `export const <POWER> = { <abilityId>: class extends Ability }`
for the four abilities of `powerDefs.js`, exactly as section 7 says, through `ctx` only, every
number from `s` (the sizes at the charge reached). The owner's words: **highly destructive**,
**everything answers** (trees, grass, ground, water, sky and clouds), gravity ten times fire and
wind, **the sword supreme**. Make each ability read at once: what it is, where it went, what it did.

- Deterministic: randomness only from `ctx.random()`, time only from `dt`/age (screenshot casts run
  fixed 0.05 s steps: `?cast=<power>.<n>&charge=<0..1>&castage=<s>`).
- Bound the work a frame (tree queries and debris spread over frames; pools are fixed).
- Deformations few and large (each rebuilds ground patches); floors never under `FLOOR_MIN`.
- Planet-fixed metres everywhere; up at a place = normalize(p).
- A service that is missing or wrong: use what exists, guard with `?.`, and either fix it in a
  small commit of its own (name it in your report: other sessions touch the same services) or
  send the owning session a short note with the exact fix.

## Tests (no browser)

`scripts/powers-<power>-test.mjs`: each ability built against a stand-in `ctx` that records the
calls, stepped through its life in 0.05 s steps: it ends; it marks and deforms what section 7
says (kinds and sizes at charge 0.15 and 1); its work a frame stays bounded; two runs give the
same calls. Make it fail once first. `./scripts/build-check.sh`, `./scripts/all-node-checks.sh`.

## Pictures (your machine has its own browser: one at a time there)

For each ability, a view on Haven where it reads well (near the opening view, lat -58.68 lon
26.99: woods, a meadow, water; `scripts/find-overlook.mjs`, `scripts/peek.mjs`, `find-tree.mjs`,
`wood-sketch.mjs` help choose), from a frozen build (`--distdir`), with `hero=1`:
- three moments: the cast (`castage` small), the strike, and after (what the world keeps);
- one from the air (300 m to 2 km up) that shows the mark on the land and the sky;
- a pair `charge=0.15` / `charge=1` for the strongest of yours.
Check a new build first at a small size (`--size 440x206 --dsf 1`), the full size after
(`--size 880x412 --dsf 1.25`, `--timeout 2400`). Save the pictures under `docs/shots/powers/<power>/`.
Judge them by looking: is it spectacular, does the world visibly answer (trees down, burnt,
cut; ground cratered or cleft; clouds holed or cut; water thrown), does it fit the painted look
(few colours, bold shapes, coloured shade; our own shapes, never another game's art)? Fix and
picture again. Then `npm run smoke -- --no-bench --out <scratch>` once on your final frozen build
(every shader within a phone's limits).

## Hand-backs

End a turn with a one-line hand-back (the commit, what is pictured, your context's state) after
the first ability works end to end with its pictures, and at least every hour and a half; merge
`origin/ccr-aa39490a-qiw63x` before every push; push to your branch only. When all is done:
`POWERS-DONE <power>` with the report's list of behaviour changes, pictures and what is not done.
