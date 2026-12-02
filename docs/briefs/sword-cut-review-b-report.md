# The sword's cut, review part B (the cut in the clouds): report (2026-12-02)

Brief: `docs/briefs/sword-cut-review.md`, part B. Branch `ccr-aa39490a-sword-cut` (with
`ccr-aa39490a-qiw63x` merged in first). Each finding has a check that failed before its fix (seen to fail
again by taking the fix out once), in `scripts/power-sky-test.mjs` (B1 to B3) and
`scripts/powers-sword-test.mjs` (B4).

## B1. Earlier cuts closed in about 6 s, jumped wider, one vanished in a frame

Cause: a nearly full list ended its oldest mark with `end(6)`, which shortened its life; the cut's
spread (`CUT_SPREAD` over half its life) was reckoned on that shortened life and arrived in one frame;
a full list spliced out its most closed mark at once.

Fix (`sky/powerSky.js`, `sky/skyGlsl.js`): the spread is reckoned on the life first asked (`life0`); room
is made by closing the oldest over `CLOSE_ROOM` 15 s (through its pockets, as any cut closes), not 6;
the list holds 8 marks (`SKY_DIST.MAX`, was 6: 24 vec4; every sky program still within a phone's limits,
the check says so).

Check: a cut every 3.5 s for a minute, the list full: no gap grows more than 5 % in a quarter-second step
after its first 2 s, and none is dropped while it is still open. Broken (the old spread and `end(6)`): 12
jumps.

## B2. A cut that looked shut still halved the far clouds in a band, then snapped

Cause: the gap's soft edge came from its open half-width and did not shrink as it closed: at half-width
nought the keep on its middle plane was a half for the far readers.

Fix (`skyGap` and its twin): from 0.75 of `CUT_UMAX` to all of it the signed distance is pushed out by
the soft edge, so a shut cut keeps all the cloud before it is dropped.

Check: a cut stepped to its end keeps the cloud along its middle at its last frame (1.000). Broken: 0.500.

## B3. The cloud "pushed aside" showed from afar and not near

Cause: the lip (keep over 1 beside a fresh cut) was taken by the far shell, the shade, the sheets, the
march's look toward the Sun and the weather at the traveller, not by the march's density nor the heaps'
surface, which cannot take a density over the cloud's own: it moved with the eye.

Fix: one rule everywhere, no lip (`SKY_DIST.LIP` 0; the code stays for a reader that can take it in every
part). The "pushed aside" of the first brief is therefore not done; the cut's own closing in pockets is.

Check: beside a fresh cut no reader keeps more than the cloud (GLSL and JS: 1.000). Broken: 1.450.

## B4. The Cleave's two boxes left an uncut wedge at the joint

Cause: each box's end was square to its own chord (the chords 7.3 degrees apart for 32 km pieces), the
second box was packed with no length until its delay ended, and the cut ran at 6 km/s, not with the line
of light.

Fix (`abilities/sword.js` `skyCut`, `sky/powerSky.js`): each box carried past the joint by
(top + sag) l / (2R) plus the cut's half-width; both run at the light's own speed (the length over
`CL_RUN`), the second from when the light reaches it; a cut whose delay has not ended takes no slot.

Check: the two boxes overlap at the joint by at least twice that, run at length / 1.4 s, the second's
delay is when the light reaches its start. Broken (no overlap): fails.

## Checks run

`power-sky-test`, `powers-sword-test`, `sky-system`, `sky-review`, `cloud-shade`, `cloud-volume`,
`fog-sheet`: pass; `./scripts/build-check.sh`: builds. Every sky program within a phone's limits with 8 marks
(march 211 of 224 vectors, 12 of 16 textures). `heap-hull-test` fails one check ("a bent sheet's distance
moves smoothly with the eye", 0.506 of a look's length a step) on `ccr-aa39490a-qiw63x` as merged, with none
of these changes in (seen with them stashed): it came with the main branch's latest work, not from part B.
