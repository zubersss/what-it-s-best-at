// THE LAND AND THE WATER FROM THE AIR: the rules of their look that are plain arithmetic, as
// GLSL text for the ground's shader (terrain/terrainMaterial.js), the shared lighting text
// (lightingGlsl.js) and for a test that runs the very
// text in Node (scripts/from-air-test.mjs). Change the look in these.
//
// airCut: a far slope seen from the air, in two tones cut clean. nlc: the cosine between the
// slope and the relief light's Sun; shadow: how much of the Sun the land and the clouds leave
// it (0..1). The result is the slope's share of what level ground gets. ONE shade colour: a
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
// airPale (AIR_PALE_GLSL, in the lighting text: it needs uAirPale): what the air's own light
// is multiplied by, seen from up in the air. T: how much of what lies behind the air comes
// through it. uAirPale.rgb: the colour (a look's aloft.pale), .w: how far up in the air (0 on
// foot). 1 where the air hides nothing, all of the colour where it hides two fifths and more.
export const AIR_SHADE = 0.42, AIR_LIGHT = 1.10;
export const FROM_AIR_GLSL = /* glsl */`
float airCut(float nlc, float shadow) { return ${AIR_SHADE.toFixed(2)} + ${(AIR_LIGHT - AIR_SHADE).toFixed(2)} * smoothstep(0.30, 0.38, nlc) * shadow; }
vec3 waterBands(float depth, vec3 deepC) {
  float b1 = smoothstep(1.0, 1.8, depth), b2 = smoothstep(4.5, 6.5, depth), b3 = smoothstep(14.0, 20.0, depth);
  return mix(mix(mix(vec3(0.11, 0.23, 0.20), vec3(0.055, 0.15, 0.165), b1), mix(deepC, vec3(0.03, 0.10, 0.14), 0.5), b2), deepC, b3);
}
float snowEdge(float snowOwn, float cut) { return mix(snowOwn, smoothstep(0.34, 0.44, snowOwn), cut); }
`;
export const AIR_PALE_GLSL = /* glsl */`
vec3 airPale(vec3 T) { return 1.0 + (uAirPale.rgb - 1.0) * (uAirPale.w * smoothstep(0.0, 0.4, 1.0 - T.g)); }
`;
