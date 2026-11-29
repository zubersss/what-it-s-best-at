# The heaps seen from the air: report (branch `ccr-aa39490a-sky-air`)

For `docs/briefs/heaps-from-air.md` and `heaps-from-air-2.md`. Newest note last.

## First hand-back (2026-11-29): why one tone, why soft and grainy; the first pair

Asked of the real game at `shot=air3k`, one page load with a switch tried each time
(`scripts/sky-probe.mjs`, the march's own shader text changed in the page):
`docs/shots/heaps-air/why_now_noair_firststep.png` is the view as it is, with the air between
taken out, and with the first step in cloud made solid (no adding up along the line of sight).

1. **One tone: the split is asked INSIDE the mass, where it has no answer.** The march's tone is
   "is there less cloud 280 m toward the Sun than here" plus the height in the heap. Its steps
   are 370 m and more long and start at a different depth in every pixel: the step that takes
   the pixel lands some way inside the heap, where the cloud here and the cloud toward the Sun
   are both solid. Their difference is nought, and only the height is left: tops light, feet
   in shade. From above one sees tops. The Sun was 40 degrees up.
2. **It is not the air and not the adding up.** With the air out the picture is the same; with
   the first step solid (nothing averaged along the line) the smudges are a little darker and
   the heap is still one tone. Nor the exposure: the heap sits at 225/215/205 of 255, under
   white.
3. **Grainy: the depth the step lands at is the grain.** A different depth in every pixel is a
   different place in the heap, so a different tone and a different edge; the pattern of the
   starts shows through as the weave.
4. **Soft: three smoothings and a small picture.** A quarter of the view each way, then the
   mean of four looks to hide the grain, then the edge cut from a second mean of five: every
   outline is a blur some eight pixels of the screen wide, and no bulge smaller than that
   survives.
5. So the brief's design is the cure for both: at the place where the line of sight ENTERS the
   cloud the question has an answer (toward the Sun there is cloud or there is none), and with
   no start to vary there is no grain to smooth.

### What is built so far (a first working version)

- `src/sky/heapHull.js`: the rule. The cloud's own rule says by how much a place falls short
  of being cloud; a step is as long as that allows (short where a line grazes a heap, long in
  clear air), then five halvings between the last clear step and the first in cloud. The tone
  there: the cloud 220 m away from the Sun against the cloud 220 m toward it (which way the
  hull faces, and whether a neighbouring bulge stands in the light), with a smaller share for
  the height in the heap. Numbers, JS twins and the GLSL made from one table (`HULL`).
- `scripts/heap-sketch.mjs`: the surface drawn without a browser in 2 seconds from any place
  (`--check`: against a march in 10 m steps, how many lines of sight miss their cloud).
- `src/sky/cloudVolume.js`: beyond 900 m the layer's cloud is that surface, in ONE slice of the
  small picture (900 m to the reach) where four were marched; nearer, and for the storm cells,
  the march as it was. `?debug=heapsmarch` (or `__app.cloudVolume.hull = false`) puts the old
  march back.

### The first pair (one page load, the switch thrown between the two pictures)

`docs/shots/heaps-air/v1_air3k_before.png` (the march, `cloudVolume.hull = false`) and
`v1_air3k_after.png` (the surface). The weave is gone and the heaps have a shade side (lilac,
on the faces turned from the Sun and in the hollows between bulges). **Still soft**: this
first version bakes the colour into the small picture and goes through the old smoothing and
the old edge cut. `sketch_surface_alone.png` (the Node sketch, 40 steps above, 96 below) shows
what the surface holds when it is cut clean: that is the next step (the small picture to hold
the hull's place, height and tone-before-its-turn; the turn and the edge cut when it is laid,
at the screen's own pixels, with each pixel's own distance as its depth so a ridge hides a
heap behind it).

By count so far (the sketch, this view): 25 steps a line of sight and 70 texture reads, in one
slice, where the march made 4 slices of 7 steps and about 5 reads each (140 a line that
crosses the layer in all four). To come down further: the steps are capped by a share of the
distance, not yet by the layer's own top and base.

Not yet done: the near march (0 to 900 m) taking the hull's tone, the storm cells within the
reach in a picture of their own, the review's Part 2, the Node check of the shader against
its twin, the motion strips, floor pictures, smoke.
