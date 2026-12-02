// THE LAND AND THE WATER FROM THE AIR: the rules of their look that are plain arithmetic, as
// GLSL text for the ground's shader (terrain/terrainMaterial.js), the shared lighting text
// (lightingGlsl.js) and for a test that runs the very
// text in Node (scripts/from-air-test.mjs). Change the look in these.
//
// airFace: which way a slope faces against the Sun's side, by its DIRECTION ALONE (1: its fall
// line runs toward the Sun's side, -1: straight away from it), whatever its steepness. N: the
// slope's normal, up: the vertical, L: the light. A mountain's shade side is a plane between a
// ridge and a gully: its edge is where the slope's direction turns. Asked by the cosine to the
// Sun (direction and steepness together) the cut wandered wherever a flank's steepness
// undulated: blots with round outlines, stains again. (The mesh's own triangles in place of
// the map's normal gave planes with saw teeth: looked at alone, grey, from 2 km.)
//
// airCut: a far slope seen from the air, in two tones cut clean. face: airFace; shadow: how
// much of the Sun the land and the clouds leave it (0..1). The result is the slope's share of
// what level ground gets. In the light: slopes whose fall line is within some 100 degrees of
// the Sun's side. ONE shade colour: a
// slope turned from the Sun and a slope in a shadow get the same share (AIR_SHADE), whatever
// the other number says: a hollow in shadow inside a shaded face was an ink blot.
//
// waterBands: still water's own colour from the air by its depth (m), in three bands with
// clean edges that follow the bed: pale green shallows, a blue-green shelf, a darker shelf,
// then the deep's own colour (deepC) and nothing but it beyond 20 m.
//
// snowEdge: the land's own snow (0..1, the colour map's paleness times its zone) cut at a
// level; cut 0..1: how much of the cut (0: the map's soft edge, as on foot).
//
// airTone: a far slope's light in the light, in two steps with a clean edge: faces tipped toward
// the Sun (their light more than level ground's) a step lighter, faces tipped away a step darker.
// rel: dot(N, L) - dot(up, L). With airCut's shade that is three tones, each a plane between a
// ridge and a gully; airCut alone made the lit side one flat tone at noon, where nearly every
// face is "toward the Sun's side", and the mountain had no form at all.
//
// airRock: a far mountain's colour from the air. tint: the land map's tint (1 at its mean), k:
// how much. The map's patches (pink heath, ochre, yellow, grey) a few hundred metres across,
// the same on the lit and the shade side, made a mountain a camouflage cloth from 1 km (the
// critic's first gap, 2026-12-02): from the air its colour keeps 0.4 of the map's hue and its
// brightness 0.6 of the way to the mean, warmed (a third was dull mauve-tan in the morning): one rock colour that the light
// and the shade divide.
//
// airSnow: the land's own snow from the air, by height: the line where the snow lies (own: m
// over the sea), broken by the place's noise (rough, -0.5..0.5) at two scales and moved down
// on slopes turned from the Sun (sunny: how far the slope leans to the Sun's side of the sky),
// and off the cliffs (slope, m per m). The map's pale patches cut at a level were white
// smears at no height.
//
// airPale (AIR_PALE_GLSL, in the lighting text: it needs uAirPale): what the air's own light
// is multiplied by, seen from up in the air. T: how much of what lies behind the air comes
// through it. uAirPale.rgb: the colour (a look's aloft.pale), .w: how far up in the air (0 on
// foot). 1 where the air hides nothing, all of the colour where it hides two fifths and more.
export const AIR_SHADE = 0.42, AIR_LIGHT = 1.10, AIR_TONE = [0.8, 1.2];
export const FROM_AIR_GLSL = /* glsl */`
float airFace(vec3 N, vec3 up, vec3 L) {
  vec3 Nh = N - up * dot(N, up), Lh = L - up * dot(L, up);
  float nh = length(Nh), lh = length(Lh);
  // (level ground faces no way, and a Sun overhead has no side: both are in the light)
  return nh > 1e-4 && lh > 0.05 ? dot(Nh, Lh) / (nh * lh) : 1.0;
}
float airCut(float face, float shadow) { return ${AIR_SHADE.toFixed(2)} + ${(AIR_LIGHT - AIR_SHADE).toFixed(2)} * smoothstep(-0.24, -0.16, face) * shadow; }
vec3 waterBands(float depth, vec3 deepC) {
  float b1 = smoothstep(1.0, 1.8, depth), b2 = smoothstep(4.5, 6.5, depth), b3 = smoothstep(14.0, 20.0, depth);
  return mix(mix(mix(vec3(0.11, 0.23, 0.20), vec3(0.055, 0.15, 0.165), b1), mix(deepC, vec3(0.03, 0.10, 0.14), 0.5), b2), deepC, b3);
}
float airTone(float rel) { return mix(${AIR_TONE[0].toFixed(2)}, ${AIR_TONE[1].toFixed(2)}, smoothstep(-0.05, 0.05, rel)); }
vec3 airRock(vec3 tint, float k) {
  float l = max(dot(tint, vec3(0.3333)), 1e-3);
  return mix(tint, mix(vec3(l), tint, 0.4) * (mix(l, 1.0, 0.6) / l) * vec3(1.08, 0.98, 0.90), k);
}
float airSnow(float height, float own, float rough, float sunny, float slope) {
  return smoothstep(-25.0, 25.0, height + rough * 260.0 + sunny * 220.0 - own) * (1.0 - smoothstep(1.1, 1.7, slope));
}
float snowEdge(float snowOwn, float cut) { return mix(snowOwn, smoothstep(0.34, 0.44, snowOwn), cut); }
`;
export const AIR_PALE_GLSL = /* glsl */`
vec3 airPale(vec3 T) { return 1.0 + (uAirPale.rgb - 1.0) * (uAirPale.w * smoothstep(0.0, 0.4, 1.0 - T.g)); }
`;
