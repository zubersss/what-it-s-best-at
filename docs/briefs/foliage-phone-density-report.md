# Foliage 60 to 240 m off at the phone's sharpness: report

**Work in progress: stopped on the owner's pause (2026-11-30), before any shader edit.**

## Where I stopped

- Read the brief, `trees.js` (the fragment shader's card branch) and the atlas's maker.
- Looked at the whole-tree cells' tone (the atlas's green) alone: it has real structure
  (light sprays at the tips, dark hearts), so point 1 has something to cut. Tone by share of
  the leaf texels (0..255, at 5/25/50/75/95 %): fir 70/106/171/188/202, pine 73/84/138/166/195,
  broadleaf 53/76/93/140/206, blossom tree 58/76/96/150/214.
- A sketch off the GPU (the cell magnified twice with bilinear filtering, the tone cut at
  0.36 and 0.62 with an edge `fwidth` wide, tones 0.60 / 0.75 / 0.94 against today's
  `0.46 + 0.6 * tone`): the crown's inside becomes leaf shapes in three tones with clean
  edges; the outline is unchanged. Point 1 looks worth building. No picture from the game yet.

## What comes next (nothing of it begun)

1. In `trees.js`, card branch: `fwidth(cut.g)` taken right after the read (before the
   `discard`), the footprint without its floor of one texel a pixel
   (`0.5 * log2(max(dFdx.., dFdy..))` unclamped), the bands mixed in by it: none at a texel a
   pixel or smaller, all from about a texel 1.4 pixels wide (a 25 m tree 60 m off on the phone
   is only 1.45 pixels a texel: "all at two pixels" would never be reached). Only on leaves of
   a whole-tree picture (`vCrown.z > 0.5`, not wood, not petal); `treeThinned` given what it
   is given today.
2. A uniform `uBands` (1 on) for the old picture; `?debug=treebandsoff` needs one line in
   `src/app.js` (the owning session's file), beside `treeairpixel`:
   `if (params.debug.includes('treebandsoff') && this.trees) this.trees.shared.uBands.value = 0;`
3. The first pair of the brief's view with `scripts/sky-probe.mjs --try` from a frozen build.

## Behaviour changes

None: no source file is changed.
