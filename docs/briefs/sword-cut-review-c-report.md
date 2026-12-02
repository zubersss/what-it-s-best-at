# The sword's cut, part C of the review: the ground and the water (2026-12-02)

Branch `ccr-aa39490a-cut-fix-c` from `ccr-aa39490a-qiw63x` at f7199bf. The brief: `docs/briefs/sword-cut-review.md`, part C.
Every finding has a check in the new `scripts/sword-cut-ground-test.mjs` (in `all-node-checks.sh`, about 25 s), which
failed on f7199bf (15 of 15 checks failing), passes now, and fails again with each fix taken out
(`--break hole|bed|lip|ridge|shore|rings|sea|qi`: seen, each failing its own checks).

Changes stay in `resolveDeform`, the flood/dry terms, the dug term and the placers' "near water" test (part A's
measuring along and across a record is untouched). Files: `terrain/height/deform.js`, `height/heightSource.js`
(`hs.dried`, `hs.riverS/riverA`, `hs.waterZoomAt`), `height/dem.js` (`waterZoomAt`), `terrain/terrain.js`
(`_refineDeforms`), `powers/powers.js` (dry records by `dryRecords`, and those a refinement finds),
`life/treeBlock.js`, `rocks/rockBlock.js`, `life/grassSample.js`.

## The findings

1. **A hole 150 m deep in a flooded canyon's water where it crosses a 25 m river.** Was: every river sample its own
   source (three stretches 388.297 / 388.290 / 388.283 m), and `bedAfter` took the highest level even in a fading
   ramp, so at 600 to 632 m along the surface fell to 241 m over a floor of 238. Now: the places of water in a row
   are one run (one source, its middle), walked from both ends; stretches of one level (within 5 cm) are one
   whatever their source; `bedAfter` and the op pick the stretch whose water stands highest *as weighed by its
   ramp*. Now one stretch, 71 of 71 places at its level. Check `1 hole` (two lines). The cleaves at 40 and 60
   degrees to the river (`river-wide.mjs`) were 6 and 12 stretches with steps of up to 8 m; now one each.
2. **Trees in the dried river bed; a strip still wet.** Was: 462 of 3519 trees in the old bed, 2 to 5 m of a 25 m
   river still wet (dry band 24 m from an off-centre trace). Now: `traceDown` puts each kept point on the river's
   middle line (`hs.riverS`) and records its widest half-width (`rec.dryW`); `dryRecords(rec)` makes each dry
   record wide enough (fully dry out to 0.6 of the width); the op writes `c.dried` where a river's bed has run
   dry, `hs.dried` hands it on, and trees, rocks and grass treat it as water. Now 0 of 3057 trees, 0 m wet, 331 of
   331 places of the old bed marked. Check `2 bed` (three lines).
3. **Water 5 to 35 m over the ground outside the lower lip.** Was: the spill level from the middle line's ground
   only (worst 0.8, 8.4, 34.6 m at the three cleaves of `lip.mjs`). Now the ground just outside each lip (3 m beyond
   the wall) counts as the ground beside: it spills at the lowest of the three. Asked lazily, only where water
   reaches. Now 0.4, 0.0, 0.3 m (within the 8 m spacing of the samples). Check `3 lip`.
4. **A pit behind a ridge flooded.** Was: the reach of an earlier pass at a higher level kept (`spill-pass1`:
   150 and 250 m along under 20 m of water behind a 140 m ridge). Now the reach is worked again at each pass.
   Check `4 ridge`.
5. **A coastal cut left dry beside a wall of sea.** Was: only the middle line was asked (floor at -250 m beside the
   sea at 0). Now water inside each wall's top (0.85 of the half-width, asked at the wall's scale) joins the cut
   too. Now fills to 0 across the cut. Check `5 shore`.
   (A consequence: `sword-water-test`'s "inland" way had a stream 30 m from its middle line, inside the 120 m cut;
   that test now picks a way whose whole width meets no water. Its "river" spill check now counts the ground
   outside the lips, where the walls stand.)
6. **Filling decided by where the player stood when casting.** Was: resolved 20 km off (no streams under 3 m3/s
   there) the cleave across the 3.5 m stream stayed dry for good. Now a cut's or a plane's probes are kept with
   the record on the page (`rec._probe`, 26 bytes a place, never sent to workers), each with the zoom of the ring
   that answered its water (`hs.waterZoomAt`). When a ring with water arrives (`Terrain.setRing`) the page asks
   each line record again, one a frame (`Terrain._refineDeforms` -> `refineDeform`): only the places where water
   now answers from a finer ring, with the ground as it was before the record (`deformOp.until(rec)`); the others
   keep theirs. Changed, the record is compiled again, told to the workers, its ground built again, and a river now
   seen to cross it gets its dry records (`terrain.dryOut`, taken by `Powers.update` into the world's record).
   Now: refined to 554.3 m and one dry record, as resolved beside it; a second refinement with the same rings asks
   no height; the page's cut holds water at the crossing. Check `6 rings` (three lines). Not seen in a browser.
7. **One flood stretch a sample of sea (60 % slower height function in the cut).** Cured by 1: a 20 km cleave out
   to sea now carries one stretch (was 101 on the made-up line, 330 on Haven). `sea-cost.mjs 64000`: 1 stretch,
   1.4 us a sample as with them merged. Check `7 sea`.
8. **Qi-shaved level ground darkened as a canyon's floor.** Was: `c.dug` for every kind (2447 places shaved level,
   all darkened, median 35 m). Now the plane's share is taken out: `dug` only where walls stand. The water rules
   still use the whole depth. Now 0 of 2447. Check `8 qi`.

## Costs

`resolve-time.mjs` (the 64 km cleave across the stream): 2.2 -> 3.0..3.6 ms untraced, 3.7 -> 5.7..6.2 ms traced, on
this machine (the walls' water asked at their own coarse scale; the ground beyond the lips only where water reaches;
the trace now centres its kept points). The refinement: nothing asked until a finer ring comes; then only the places
under it, one record a frame. Memory: some 110 KB for a full-length cleave's probes.

## Not done (the reviewer's smaller points)

A 'dry' record changes no height yet sends shadows down-Sun to be baked again; when the 512-record limit drops a cut
its dry records stay; a refinement does not take back dry records when finer water shows the river elsewhere.

## Checks run

On top of the main branch with parts A and B and the clouds' sheet fix merged (0dec701): `./scripts/build-check.sh`
passes; every Node check passed (`all-node-checks.sh`) on top of A and B, with only `heap-hull-test`'s "bent sheet"
line failing then (the main branch's own, outside this part); after merging 0dec701 `heap-hull-test`,
`sword-cut-ground-test` and `deform-test` pass. `npm run smoke -- --dist --dsf 0.5 --limit 7000`: passed (every
shader within a phone's limits, none failed). No browser picture was taken: the findings are in heights and water
that the Node checks read directly.
