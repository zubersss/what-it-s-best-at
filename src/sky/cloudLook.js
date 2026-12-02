// The numbers of the clouds' look, in one place: the volume near the traveller (sky/cloudVolume.js)
// and the far shell (sky/clouds.js) give a heap the same two tones, so the hand-over at the
// volume's reach shows no step. No three, no DOM.
export const CLOUD_LOOK = Object.freeze({
  SUN_LOOK: 280,            // m toward the Sun: the look that splits a heap into its two tones
  SHADE: 0.34, LIT: 1.0,     // the two tones of a heap, with a clean line between them: the share of the Sun's light its shade side keeps ... (0.42 until 2026-12-02: from above at noon the shade side, lit by the sky as well, was hardly paler than the lit one: "one flat cream", the critic)
  SHADE_TINT: [0.8, 0.8, 1.12],   // ... and the lilac that light is turned to on the way through the cloud (the sky's own light is added to both)
  UNDER: 0.72,              // a heap's flat underside is this much darker again than its shade side
  SHADE_COOL: 0.8,          // how much of the Sun's own colour a heap's shade side gives up for its grey before the lilac: under a low Sun the shade is the cool of the pair, not the Sun's orange dulled to brown (at noon the Sun is white and nothing changes)
  CELL_SHADE: 0.64,         // a tower's own two tones (as they were: its slate comes from its depth)
  CELL_DENSE: 1.45,         // a cell is this much more solid than a heap
  CELL_FACE0: 250, CELL_FACE1: 700,   // m of chord between which a tower's own face turns from the Sun's tone to its shade
  CELL_LIT: 300,            // m of chord toward the Sun under which a tower's cloud is fully lit ...
  CELL_DEEP: 2600,          // ... and over which it is as dark as it gets
  CELL_FLOOR: 0.11,         // the light the base of a tower keeps (0.08..0.15 of the lit top)
  CELL_TINT: [0.62, 0.66, 1.0],   // the slate-indigo its shade is pulled toward
  CELL_SKY: 0.2,            // the share of the sky's light that reaches the heart of a tower
  CELL_BOIL: 5.5,           // m/s: its noise boils upward in the cell's own moving frame (3..8)
  CELL_LUMP: 0.5, CELL_LUMP_K: 0.9,   // a broader reading of the noise (this many times the noise's own scale) that moves the hull in bulges, and how much
  CELL_TURN: 0.5, CELL_TURN_LUMP: 1.4,   // how soft the turn from a tower's lit side to its shade is (in the cosine to the Sun), and how far the bulges move it
  CELL_NOISE: 0.55,         // the share of the cell's own noise that eats at its hull
  // THE STORM'S OWN TONES (docs/briefs/storm-look.md; SKY_UNIFORMS.uStormLook 1, ?debug=stormold puts the tones above back):
  // a cell and its anvil are not fair cloud. Dark by how much cloud stands OVER the place looked at.
  STORM_LIT: 1.5,           // its sunlit side against a heap's: the brightest white in the frame
  STORM_SHADE: 0.5,         // the tower's own shade side, against its lit side (before the depth's slate)
  STORM_FLOOR: 0.035,       // the light the base of a tower keeps of the Sun
  STORM_TINT: [0.7, 0.72, 0.95],   // the slate-indigo of a storm's shade (tower and anvil)
  STORM_SKY: 0.07,          // the share of the sky's light under the whole depth of a storm ...
  STORM_OVER0: 150, STORM_OVER1: 2200,   // ... m of the cell's own cloud straight overhead between which the sky's light is shut out
  STORM_SIDE_LIT: 0.17,     // the share of the Sun's light that comes round into the tower's shade SIDE (its base keeps STORM_FLOOR)
  STORM_SIDE_IN: 0.7,       // how far into the tower's edge band (0 its hull .. 1 its heart) the open sky beside it still lights its side
  // the tower as a mass with lumps: a broad reading of the cell's noise (STORM_BULGE_K times the noise's own scale: bulges some three kilometres across)
  // says how far in from the cell's hull the cloud begins, in its edge band (0 the hull .. 1 its heart)
  STORM_BULGE_K: 0.3, STORM_BULGE0: 0.25, STORM_BULGE: 1.0, STORM_BULGE_FINE: 0.15, STORM_BULGE_SOFT: 0.1,
  STORM_BULGE_LOOK: 600, STORM_BULGE_TURN: 2.0,   // m toward the Sun the bulges are asked again for which side of one a place is on, and how far that moves the turn (5.0 until 2026-12-02: the lit side was spotted with slate patches that had nothing to do with the Sun, "camouflage" to the critic)
  STORM_TURN: 0.2,          // how soft the turn from the lit side to the shade is (CELL_TURN before): a clean line
  // THE LOW CLOUD IN A STORM'S SHADOW IS OFF (0) until it has been pictured at a low Sun: built last
  // by the storm helper and never pictured, it turned a front's whole overcast slate with a bright
  // hard-edged block in it in the evening (shot=front: two anvils far off toward a low Sun, a chord
  // of tens of kilometres through each looked at three times, and for the march asked once a ray at
  // its middle). 1 puts it back (sky/cloudVolume.js, stormSunLeft); docs/briefs/storm-look-report.md.
  STORM_CAST: 0,
  STORM_CAST_CELL: 550, STORM_CAST_ANVIL: 420, STORM_CAST_SKY: 0.55,   // the low cloud in a storm's shadow: m of tower and of anvil toward the Sun that take nearly all of it (the shade atlas's own two lengths), and the sky's light left under them
  STORM_DEEP: 1800,         // m of chord toward the Sun over which a tower is as dark as it gets (CELL_DEEP before)
  STORM_RAIN: 0.22,         // the share of the sky's light a storm cell's rain shows (SHAFT_GREY under open sky): it falls in the storm's own shadow, darker than what stands behind it
  STORM_GROUND: 0.25,       // the share of the ground's light that comes up under a storm (GROUND_HALF before)
  CELL_HAZE: 0.3,           // the share of the air's veil a tower far off keeps (40 km and farther; all of it within half the reach)
  ROUND: 0.18, ROUND_K: 0.22,   // the light that comes round into a cloud from its sides, and how deep it reaches
  FLOOR_DECK: 0.3,              // the least light a deck's base keeps (coloured shade, never black)
  DECK_TOP0: 0.5, DECK_TOP1: 0.92,   // the heights in a sheet's own depth between which the cloud counted over a place goes to nought (its top is lit, its underside grey)
  GROUND_HALF: 0.5,         // under a storm the light from the ground below is halved
  MID_K: 1.2, HIGH_K: 0.35, // the Sun left by the layers above: exp(-MID_K mid - HIGH_K high)
  SHAFT_K: 0.00014, SHAFT_P: 0.85,   // the rain's optical depth a metre: K rate^P
  SHAFT_FALL: 9,            // m/s a drop falls (its foot is offset downwind by this)
  SHAFT_NEAR: 600,          // m: nearer than this the shafts fade out (D's streaks take over)
  SHAFT_MIST: 300,          // m over the country that a shaft's foot turns to mist
  SHAFT_GREY: 0.7,          // the share of the sky's light a shaft shows
  SHAFT_GLOW: 1.1,          // the silver glow with a low Sun behind it
  VIRGA: 2000,              // m: light rain under a base this far over the ground fades out
});

// The tones as GLSL, made from the numbers above: one text for the march's steps and for the
// surface when it is laid (sky/cloudVolume.js), so a heap is the same two tones whichever draws it.
const glf = (x) => { const s = String(x); return /[.eE]/.test(s) ? s : s + '.0'; };
const K = CLOUD_LOOK;
export const CLOUD_TONE_GLSL = /* glsl */`
// What a place in the layer's own cloud takes of the light. d: how solid it is; inSun: 1 where
// the Sun strikes it, 0 in its own shade; y: its height in the layer (0 base .. 1 top); yIn: the
// height at which the line of sight entered the cloud it is in (a deck is lit by that); depth
// metres deep; share: how much of the layer's depth is a sheet; cover: the heap cover there;
// mu0: the Sun's height (sine); sigma: how fast full cloud takes light out (1/m); painted: the
// field's cloud (false: a world without one, the rule as it was).
//   lit: the share of the Sun that reaches it; sunTint: what the cloud has made of the Sun's
//   colour on the way (a heap's shade side is lilac); glow: how much of the bright rim round the
//   Sun it takes (none in a heap's shade); skyK: the share of the sky's light.
void cloudTones(float d, float inSun, float y, float yIn, float depth, float share, float cover, float mu0, float sigma, bool painted, out float lit, out vec3 sunTint, out float glow, out float skyK) {
  // how much cloud stands between this place and the Sun inside its own column
  float above = sigma * (1.0 - y) * depth * max(d, share) * 0.35 / max(mu0, 0.25);
  // Only a cover that is nearly whole stands between the Sun and what is under it: among
  // scattered heaps the light comes down between them and goes round inside each one, so a fair
  // heap is light all over. A sheet darkens by its own depth, however much sky is left beside
  // it: that is what makes a deck grey and a rain deck nearly slate.
  above *= max(smoothstep(0.74, 0.97, cover), share);
  // (A DECK'S OWN TOP HAS NOTHING OVER IT. The column above was counted to the top of the LAYER,
  // of which a sheet fills only its share: so a deck looked down on was as grey on top as it is
  // underneath, a dull slab where the Sun should set it glowing. From the upper part of the
  // sheet's own depth the count goes to nought at its top; its lower half, and what one sees of
  // it from below, are as they were.)
  // (by the height at which the line of sight ENTERED the cloud, yIn, not by the height of the step:
  // a march's steps land at a different depth in every pixel, and the top's light then showed
  // that as a weave)
  above *= mix(1.0, 1.0 - smoothstep(${glf(K.DECK_TOP0)} * share, ${glf(K.DECK_TOP1)} * share, yIn), smoothstep(0.0, 0.3, share));
  // (two tones with a clean line between them, the shade a light one: a poster's cloud)
  float through = clamp(exp(-above) + ${glf(K.ROUND)} * exp(-${glf(K.ROUND_K)} * above), mix(1.0, ${glf(K.FLOOR_DECK)}, share), 1.0);
  // (a heap, not a deck: a warm white where the Sun strikes, and a lilac shade side with the
  // underside a step darker again; a deck keeps its greys. Without a field, the rule as it was.)
  lit = mix(painted ? mix(${glf(K.SHADE)}, 0.64, share) : 0.64, ${glf(K.LIT)}, inSun) * through;
  sunTint = vec3(1.0);
  if (painted) sunTint = mix(vec3(1.0), vec3(${K.SHADE_TINT.map(glf).join(', ')}) * mix(${glf(K.UNDER)}, 1.0, smoothstep(0.02, 0.3, y)), (1.0 - inSun) * (1.0 - share));
  glow = painted ? mix(inSun, 1.0, share) : 1.0;
  // (a sheet shuts the sky's light out as well as the Sun's; among heaps it comes round between them)
  skyK = mix(1.0, through, share);
}
// The light of a place from those: sunC the Sun's light there, skyC and skyDown the sky's from
// above and from the ground below, phase the forward lobe (cloudPhase), groundK the share of the
// ground's light (halved under a storm).
vec3 cloudLightOf(vec3 sunC, vec3 skyC, vec3 skyDown, float phase, float lit, vec3 sunTint, float glow, float skyK, float y, float groundK) {
  // (glow is 1 where the Sun strikes a heap, and everywhere on a deck and on a world without a
  // field: only a heap's own shade gives the Sun's colour up)
  vec3 sun = mix(sunC, vec3(dot(sunC, vec3(0.3, 0.55, 0.15))), ${glf(K.SHADE_COOL)} * (1.0 - glow));
  return sun * sunTint * (lit * mix(0.85, min(0.6 + 0.4 * phase, 2.5), glow)) + (skyC * (0.45 + 0.55 * y) + skyDown * (1.0 - y) * 0.5 * groundK) * (0.55 * skyK);
}
// (forward: the bright rim round the Sun; back: a soft glow away from it. cs: the cosine of the angle to the Sun)
float cloudPhase(float cs) { return 0.55 * (1.0 - 0.72 * 0.72) / pow(1.0 + 0.72 * 0.72 - 2.0 * 0.72 * cs, 1.5) + 0.45 * (1.0 - 0.04) / pow(1.04 + 0.4 * cs, 1.5); }`;

// WHERE A RAIN SHAFT'S STREAKS ARE READ in the clouds' noise (noise units), for one line of sight.
// upQ: the direction from the world's middle, in the low pattern's axes, of a place on the line
// that is fixed to the world (where it crosses a set height under the base); rn: the world's
// radius in noise units; hn: the height over the sea (noise units) of the middle of the line's
// stretch through the rain; fall: how far the rain has fallen (0..1 of the noise's period).
// Fine across the shaft (STREAK_ACROSS), long down it (STREAK_DOWN), and DOWN IS THE PLACE'S OWN
// VERTICAL: the streaks were once stretched and made to fall along the pattern's third axis,
// which at Haven's opening place leans 40 degrees from upright, and read at the middle of the
// stretch, a place that moves with the eye (the streaks slid sideways as one walked).
export const STREAK_ACROSS = 15.3, STREAK_DOWN = 1.7;
export const shaftStreakQJS = (upQ, rn, hn, fall) => { const k = rn * STREAK_ACROSS + hn * STREAK_DOWN - fall; return [upQ[0] * k, upQ[1] * k, upQ[2] * k]; };
export const SHAFT_STREAK_GLSL = /* glsl */`
vec3 shaftStreakQ(vec3 upQ, float rn, float hn, float fall) { return upQ * (rn * ${glf(STREAK_ACROSS)} + hn * ${glf(STREAK_DOWN)} - fall); }`;

// THE TOWER'S BULGES in JS (the march's cloudCellDensity under the storm's look, sky/cloudVolume.js,
// is the same lines in GLSL: change both; scripts/tower-sketch.mjs draws from this one).
// e: the cell's own solidity at the place (cellShape.js cellDensity: 0 at its hull .. 1 in its
// heart); b, m, nx: the broad, the middle and the fine reading of the cell's noise there.
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const stormBulgeThrJS = (b, m, nx) => Math.min(0.9, Math.max(0.03, K.STORM_BULGE0 + K.STORM_BULGE * (0.5 - b) + K.STORM_BULGE_FINE * (0.5 - m) + 0.1 * (0.5 - nx)));
export const stormBulgeJS = (e, b, m, nx) => { const thr = stormBulgeThrJS(b, m, nx); return sstep(thr, thr + K.STORM_BULGE_SOFT, e); };
