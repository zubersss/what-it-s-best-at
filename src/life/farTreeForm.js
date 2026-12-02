// The far tree's forms by how steeply it is looked down on (life/farForest.js draws them;
// scripts/far-tree-above.mjs sketches them without a browser from the mirror below).
//
// A far tree is three quads: two crossed upright pictures of the whole tree and a rosette
// lying in its crown; for a traveller in the air a fourth, its shadow. From the side the
// upright ones are the tree. From above they are on edge and show nothing, and what the
// tree is from there is its crown's top, and its shadow on the ground beside it. So, by the
// sine of the angle the tree is looked down at (`down`: 0 from the side, 1 from straight
// above), everything **blended**, nothing switched:
//
// - the rosette is the crown's top. Where the trees are thinned by distance, a tree that is
//   kept stands for the 1 / keep trees round it: from above the rosette spreads toward
//   their ground (wider by a power of 1 / keep, TOP_POW below), **where the wood is
//   closed** (`closed`, from the chance a site there has of carrying a tree): a closed wood
//   then stays a wood from above at every distance. A lone tree on open ground stays a
//   lone tree of its own size.
// - the upright pictures draw in to nothing from 49 degrees to 68 (steeper than that they
//   are a pair of bright lines crossed on every crown);
// - the shadow is the picture of the whole tree laid on the ground along the Sun's ray: the
//   tree's own outline, as long as the Sun is low. (It was first made of the second upright
//   picture, which left a tree looked down on at 30 to 50 degrees with one picture, a line
//   from two sides of it.)
//
// The shadow's quad is handed over only from the air (two triangles a tree more, there);
// none of the rest is seen from the ground (down < TOP0).

// The solid make of a tree one flies among (60 to 240 m: life/treeGeometry.js, solidOf; drawn
// by life/trees.js): it grows out of the crown's middle between these sines of the angle the
// tree is looked down at (24 and 41 degrees), and the tree's pictures draw in as it grows.
// From the side a tree is its pictures, from above a thing with a top and sides. (First set
// at 20 to 38 degrees: looked at from 30 degrees up a tree's pictures still show its side,
// finely cut, and the solids were the poorer picture there; it is from steeper than 40 that
// the pictures are cards on edge.)
// (2026-12-02: from 24 degrees to 41, where they were 38 and 59. Looked at from the air the
// spires' pictures, finely cut, were "a bristle-brush of upright teal spikes" at 300 m and "teal
// smears leaning out from the frame's middle" at 100 m, docs/briefs/from-above-3-wood-critic.md,
// 2: what reads from up there is the solid's tiered cone with a lit face and a shade face.)
export const SOLID0 = 0.40, SOLID1 = 0.66;
// ... those are a fir's and a palm's (their pictures show a spire or a fan of fronds finely cut
// until one is nearly over them). A broad crown, a pine, a bush is its leafy domes from 25
// degrees to 40: its rosette is a plate with its upright pictures across it from as low as that.
export const SOLID_B0 = 0.42, SOLID_B1 = 0.64;
// (the shapes that keep their pictures longer: life/cover.js ARCH, conifer and palm)
export const solidLate = (arch) => arch === 0 || arch === 6;
// ... and of a far tree (life/farForest.js: one faceted crown a tree, shaped in the vertex
// shader from the tree's own measures, spread as the rosette is where the wood is thinned):
// by the same angles, out to these distances (m), beyond which a tree is a few pixels and its
// rosette serves.
export const SOLID_FAR0 = 1000, SOLID_FAR1 = 1500;
// Whether a tile is handed its solids' draw: when the most steeply seen of its trees at its
// last fill is near the angle solids begin at (as shadowGate, for the shadows).
export function solidGate(maxDown, rise, near) { return maxDown * 1.05 + Math.max(0, rise) / Math.max(50, near) > SOLID_B0 - 0.03; }
// How a tree's solid and its pictures cross over as the solid's share g goes from 0 to 1 (the
// angle between SOLID0 and SOLID1, or the _B pair): the solid is whole by the middle of the
// band, and only then do the pictures and the crown's top draw in. (Crossed by g and 1 - g, both
// were half size in the middle of the band: every tree pinched to 50 or 60 in a hundred of
// itself and grew back as one flew past it, a ring of thin trees at a set angle under the
// flier. docs/briefs/trees-motion-review.md, 2.) One rule for the near trees and the far forest.
export const solidGrow = (g) => ss(0, 0.5, g), cardKeep = (g) => 1 - ss(0.5, 1, g);
export const SOLID_CROSS_GLSL = /* glsl */`
float solidGrow(float g) { return smoothstep(0.0, 0.5, g); }
float cardKeep(float g) { return 1.0 - smoothstep(0.5, 1.0, g); }
`;
// The governor's share of the far trees (its far-trees step draws 0.45 of them) comes in over
// SHARE_EASE metres beyond the line where the near trees end, never at the line: at the line
// half the trees ended and the rest stood 1.22 times as wide, a disc of full wood 240 m round
// the flier inside a thinner one (docs/briefs/trees-motion-review.md, 9). d: a tree's distance
// from the eye; inner: where the near trees end (the far forest's uFar.z); thin: the share.
export const SHARE_EASE = 180;
export const farShare = (d, inner, thin) => 1 + (thin - 1) * ss(inner, inner + SHARE_EASE, d);
export const FAR_SHARE_GLSL = /* glsl */`
float farShare(float d, float inner, float thin) { return mix(1.0, thin, smoothstep(inner, inner + ${SHARE_EASE.toFixed(1)}, d)); }
`;
export const TOP0 = 0.30, TOP1 = 0.72;        // the rosette spreads between these
export const TOP_POW = 0.17;                  // ... by keep^-(1/4 + this) in a closed wood. (At 1/4 more the cover would be kept whole, and every
                                              // crown would look the same size on the screen at any distance: a forest with no depth.
                                              // A closed wood's crowns overlap two deep, so less keeps it closed for kilometres.)
export const TOP_MAX = 8;                     // ... and to at most this many crown widths
export const CLOSED0 = 0.12, CLOSED1 = 0.45;  // a site's chance of a tree: an open scatter below, a closed wood above
export const SHADOW0 = 0.30, SHADOW1 = 0.50;  // the shadow darkens in between these
export const EDGE0 = 0.75, EDGE1 = 0.93;      // the upright pictures draw in to nothing between these (from 49 degrees to 68: steeper than
                                              // that they are bright slivers beside the crown's top, scratches on the wood)
export const SHADOW_DARK = 0.5;               // how much of the ground's light shadow takes: one tree's alone, or those of a wood's edge lying over one another
export const SITE_M2 = 49;                    // the ground one tree site has (m2)
export const SHADOW_LONG = 5.0;               // a shadow is at most this many tree heights long
export const SHADOW_FAR0 = 1600, SHADOW_FAR1 = 4200;   // shadows fade out between these distances (m): the air's own light lies over them
export const END_ABOVE = 0.6;                 // seen from above the far forest's trees begin to draw in at this share of its reach (0.86 from the side)
export const DENS_STEPS = 31;                 // the site's chance is carried in this many steps beside the tree's rank

const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// How wide the tree's parts stand, in crown widths. keep: the share of sites drawn at its
// distance; down: see above; dens: its site's chance of a tree (0..1).
export function widths(keep, down, dens) {
  const side = Math.min(1.5, Math.max(1, Math.pow(Math.max(keep, 1e-3), -0.25)));
  const closed = ss(CLOSED0, CLOSED1, dens);
  const top = side + (Math.min(TOP_MAX, Math.max(side, Math.pow(Math.max(keep, 1e-4), -0.25 - TOP_POW))) - side) * closed;
  return {
    card: side * (1 - ss(EDGE0, EDGE1, down)),
    rose: side + (top - side) * ss(TOP0, TOP1, down),
    shadow: ss(SHADOW0, SHADOW1, down),
  };
}

// The same in the vertex shader. Expects: keep, down, dens (floats). Gives: wCard, wRose
// (crown widths), wShadow (0..1).
export const FORM_GLSL = /* glsl */`
  float wSide = clamp(pow(max(keep, 1e-3), -0.25), 1.0, 1.5);
  float wClosed = smoothstep(${CLOSED0.toFixed(3)}, ${CLOSED1.toFixed(3)}, dens);
  float wTop = mix(wSide, clamp(pow(max(keep, 1e-4), -0.25 - ${TOP_POW.toFixed(3)}), wSide, ${TOP_MAX.toFixed(2)}), wClosed);
  float wCard = wSide * (1.0 - smoothstep(${EDGE0.toFixed(3)}, ${EDGE1.toFixed(3)}, down));
  float wRose = mix(wSide, wTop, smoothstep(${TOP0.toFixed(3)}, ${TOP1.toFixed(3)}, down));
  float wShadow = smoothstep(${SHADOW0.toFixed(3)}, ${SHADOW1.toFixed(3)}, down);
`;

// How dark one tree's shadow is. Shadows multiply where they lie over one another, and at
// a wood's edge several do: each is made so much lighter that the lot of them come to
// SHADOW_DARK. area: the shadow's own ground (m2); dens, keep: as above.
export function shadowAlpha(area, dens, keep) { return 1 - Math.pow(1 - SHADOW_DARK, 1 / Math.max(1, dens * keep * area / SITE_M2)); }
export const SHADOW_GLSL = /* glsl */`
  float shadowAlpha(float area, float dens, float keep) { return 1.0 - pow(${(1 - SHADOW_DARK).toFixed(3)}, 1.0 / max(1.0, dens * keep * area / ${SITE_M2.toFixed(1)})); }
`;

// The far green: from the line where the near trees end (nothing changes there) out to a
// kilometre and more a far tree's leaf colour goes over to a dark warm olive of the same
// brightness. Here so that whatever stands in for far trees (the canopy the ground raises
// between and beyond them) can be the same green by the same rule: leaf is a leaf's colour
// as the trees have it before the light (a species' leaf albedo x 0.61, through paintLeaf
// of life/trees.js in the painted look, x 0.76 for the tone of the cut-out), dist metres
// from the eye.
export const FAR_GREEN_GLSL = /* glsl */`
float farGreenW(float dist) { return smoothstep(300.0, 1300.0, dist); }
// (a leaf turned gold or red keeps its colour far off: gone over to the olive, an autumn wood
// from the air was a tint, not gold and red crowns among green ones. Nothing changes for a
// leaf with more green than red in it; the same guard as paintLeaf's, life/trees.js.)
// (and LIGHTER with distance, FAR_LIFT at 2.6 km and beyond: a leaf's own colour reflects a
// twentieth of the light, and a wood of it seen from the air was a black-green floor a third
// as bright as the open ground beside it, a plain of wood a slate one. "The far ground lost
// in the air layer by layer" begins with the wood's own tone: a rich mid green from afar,
// the dark of a leaf only near by, where one is among the trees. Green leaves only.)
const float FAR_LIFT = 3.0;
const vec3 FAR_OWN = vec3(0.70, 1.25, 0.44);   // (the standard leaf's hue at unit brightness, painted: (0.045, 0.085, 0.03) x 0.61 through paintLeaf, over its dot with (0.3, 0.6, 0.1))
const float FAR_ALOFT = 0.45;
vec3 farGreen(vec3 leaf, float dist) {
  float green = 1.0 - smoothstep(0.0, 0.3, (leaf.r - leaf.g) / max(leaf.r, 1e-4));
  // (the olive by the leaf's own hue against the standard leaf's, FAR_OWN: the standard green
  // goes over to the olive as it always did, a fir's teal stays cooler and an aspen's lime
  // warmer. Gone over to one olive, the two were one colour from 1 km and a wood of fir and
  // aspen stands one green felt from the air: docs/briefs/from-above-3-wood-critic.md, 1)
  float lumL = dot(leaf, vec3(0.3, 0.6, 0.1));
  vec3 kind = clamp(leaf / max(lumL, 1e-6) / FAR_OWN, vec3(0.6), vec3(1.7));
  vec3 c = mix(leaf, lumL * vec3(0.72, 0.88, 0.38) * kind, 0.7 * farGreenW(dist) * green);
  // (and from up in the air, uAloft of the lighting text, part of it from much nearer: a wood
  // looked down on shows its crowns' tops, the most lit thing a tree has, and from 300 m up
  // the wood a kilometre off was a quarter as bright as the meadow beside it. FAR_ALOFT of
  // the lift from 80 m, all of it by 500 m. On foot nothing changes: uAloft is 0 there.)
  float w = max(smoothstep(300.0, 2600.0, dist), FAR_ALOFT * uAloft * smoothstep(80.0, 500.0, dist));
  return c * (1.0 + (FAR_LIFT - 1.0) * green * w);
}
`;

// ---- A far crown in two tones (the wood from 300 m to 2 km: docs/briefs/wood-from-above-3.md) ----
// A solid crown looked down on was a pale pimple: painted light at its top and darker round
// its skirt whatever the Sun did, lit through a rule that wraps the light round a mass (what
// makes a cut-out card a soft round thing from the side), with light "through the leaves" on
// the side turned from the Sun: no side of it was in the shade at all. From above a crown is
// a solid thing with **a light side and a shade side by the Sun**, a short turn between the
// two (CROWN_TURN0 to CROWN_TURN1 of the cosine between its surface and the Sun), the shade
// the sky's colour on the leaf, never black.
export const CROWN_TURN0 = -0.06, CROWN_TURN1 = 0.2;
// (and on the light side a second, softer step toward the face turned full to the Sun, CROWN_FULL
// of the light short of it: under a high Sun every face is in the light, and without it a
// crown was one flat tone, a paper cut-out)
export const CROWN_FULL = 0.3;
export function crownSide(nl) { return ss(CROWN_TURN0, CROWN_TURN1, nl) * (1 - CROWN_FULL * (1 - ss(0.35, 0.95, nl))); }
// **Its neighbours' shadow**: in a closed wood the tree toward the Sun stands a site away
// (sqrt(SITE_M2 / the site's chance of a tree) metres), and its top's shadow crosses this
// crown CROWN_REACH of that gap times the tangent of the Sun's height under this crown's own
// top: the Sun lights a crown down to that line and no further. A high Sun lights crowns to
// their skirts; a low one only their tops, a hillside of lit tips over a wood in shade. A
// lone tree (an open scatter, CLOSED0) has no neighbour and is lit whole. depth: metres under
// the crown's top; sunUp: the sine of the Sun's height; gives the share of the Sun LEFT (1: all).
export const CROWN_REACH = 1.15, CROWN_FOOT = 0.12;   // (CROWN_FOOT: what a wood's inside keeps of the Sun, flecks through the crowns)
export function crownNeighbour(depth, dens, sunUp) {
  const closed = ss(CLOSED0, CLOSED1, dens), gap = Math.sqrt(SITE_M2 / Math.max(dens, 0.08));
  const line = CROWN_REACH * gap * Math.max(sunUp, 0) / Math.sqrt(Math.max(1 - sunUp * sunUp, 1e-4));
  return 1 - (1 - CROWN_FOOT) * closed * ss(0.55 * line, 1.5 * line + 0.5, depth);
}
// The far tree's PICTURES (its two upright cards) take the two tones as well, by how steeply
// the tree is looked down on (the sine, CROWN_AIR0 to CROWN_AIR1: from 9 degrees to 27),
// blended: from 400 m over a wood, looking ahead, most of what is in the picture is trees
// seen at 15 to 40 degrees, still their pictures (a fir is until 38), and those were lit as
// soft round masses with light through them, every one the same pale tone on both sides.
// Seen from the ground (level, or up at a crown) nothing changes.
export const CROWN_AIR0 = 0.15, CROWN_AIR1 = 0.45;
// (a picture takes CROWN_CARD of its neighbours' shadow: all of it, a wood seen at 15 degrees
// from 1 km up, where one looks at the crowns' sides, was dull dark masses with lit tips too
// small to see; a solid, seen from above, takes all of it, its skirt being under its top)
export const CROWN_CARD = 0.5;
export function crownAir(down) { return ss(CROWN_AIR0, CROWN_AIR1, down); }
// **The shade keeps the leaf's own depth.** The lift of woods seen from the air (farGreen,
// FAR_ALOFT: up to 1.9 times a green leaf's colour from 500 m) is on the leaf's colour, so on
// shade as on light, and it is what held a wood's two tones at 1.4 and 1.7 to 1: the dark of a
// crown's shade side and of the floor could not go under the lifted leaf in the sky's light.
// The lift belongs to what the Sun lights: of the sky's light on a far crown seen from the air
// (and on the canopy in the crowns' shade) CROWN_UNLIFT of it is taken off again. On foot
// nothing changes (uAloft is 0 there). d: metres from the eye.
export const CROWN_UNLIFT = 0.85;
// (after FAR_GREEN_GLSL and the lighting's uAloft, in a fragment shader)
export const CROWN_UNLIFT_GLSL = /* glsl */`
float crownUnlift(float d) { return 1.0 / (1.0 + (FAR_LIFT - 1.0) * FAR_ALOFT * uAloft * smoothstep(80.0, 500.0, d) * ${CROWN_UNLIFT.toFixed(2)}); }
`;
// (the same two in GLSL; crownNeighbour is asked at the vertices)
export const CROWN_GLSL = /* glsl */`
float crownSide(float nl) { return smoothstep(${CROWN_TURN0.toFixed(3)}, ${CROWN_TURN1.toFixed(3)}, nl) * (1.0 - ${CROWN_FULL.toFixed(3)} * (1.0 - smoothstep(0.35, 0.95, nl))); }
float crownAir(float down) { return smoothstep(${CROWN_AIR0.toFixed(3)}, ${CROWN_AIR1.toFixed(3)}, down); }
float crownNeighbour(float depth, float dens, float sunUp) {
  float closed = smoothstep(${CLOSED0.toFixed(3)}, ${CLOSED1.toFixed(3)}, dens), gap = sqrt(${SITE_M2.toFixed(1)} / max(dens, 0.08));
  float line = ${CROWN_REACH.toFixed(3)} * gap * max(sunUp, 0.0) / sqrt(max(1.0 - sunUp * sunUp, 1e-4));
  return 1.0 - ${(1 - CROWN_FOOT).toFixed(3)} * closed * smoothstep(0.55 * line, 1.5 * line + 0.5, depth);
}
`;

// ---- THE ROOF (docs/briefs/wood-from-above-4.md, 2): the crowns of the trees that are not drawn ----
// Beyond `full` only keep(d) = (full / d)^2 of the trees are drawn (56 in a hundred at 600 m,
// 20 at 1 km), and the canopy the ground raises under them was one dark sheet: light crowns
// standing apart on it. Where trees are left out the canopy carries THEIR crowns: a pattern
// of crowns at the trees' own spacing (ROOF_CELLS to the ground's 64 m detail tile: sites
// 7.1 m apart) and sizes, each lit by the rule the drawn crowns are lit by (crownSide: a
// light side and a shade side by the Sun; crownNeighbour: the Sun reaches down a crown as far
// as its neighbour's top lets it), each present by a rank of its own against the share of
// trees not drawn there (`gone`: none at `full`, four in five at 1 km), growing in as that
// share rises. From 400 m a drawn crown and a patterned one differ in that the drawn one
// stands up.
// What the ground's own crowns were when they were tried within 3 km, "bubble wrap"
// (terrain/terrainMaterial.js crowns(), farCrownShade), and what is done about each:
// - every dome shaded by its RADIUS, light in the middle and dark all round its rim whatever
//   the Sun did, and that in its colour: a pale dot in a dark ring, the same on every dome.
//   Here a dome is lit by the Sun from one side, in the Sun's light, not in its colour;
// - no dome touched another (radius 0.3 to 0.66 of a cell, the nearest centre's dome alone
//   drawn to its own rim): discs with dark ground all round each. Here a crown is wide enough
//   to meet its neighbours (ROOF_R0 to ROOF_R1 of a cell) and the higher of two wins where
//   they meet: a crack between two crowns, open ground only where a crown is missing;
// - one crown a cell of a square lattice, bent by one long wave only: rows. Here the lattice
//   is also pushed about by the detail tile's 13 m blobs (`warp`, which the canopy has read
//   already), by up to ROOF_WARP of a cell;
// - seen at a low angle a painted dome is a flat oval: the roof is weighted by how steeply it
//   is looked down on, as the dark between crowns is.
// (The block searched is 2 x 2 cells: a centre is at most ROOF_JIT / 2 of a cell from its
// cell's middle and a radius at most ROOF_R1, and ROOF_R1 <= 1 - ROOF_JIT / 2.)
export const ROOF_CELLS = 9, ROOF_R0 = 0.42, ROOF_R1 = 0.8, ROOF_JIT = 0.4, ROOF_WARP = 0.22;
// A crown of rank k is whole when the share of trees not drawn is over ROOF_RANK * k + ROOF_GROW
// and not there under ROOF_RANK * k: none at all where every tree is drawn.
export const ROOF_RANK = 0.8, ROOF_GROW = 0.2;
// roofCrowns: uv: the detail tile's coordinates; warp: two numbers about zero (-0.5 .. 0.5)
// that vary over some 13 m; gone: the share of trees not drawn here (0 .. 1); period: the
// crowns repeat every so many tiles (the ground knows its tile modulo that many).
// Gives xy: where in the crown, outward from its middle, in radii (x * x + y * y = 1 - z);
// z: how high in the crown (1 its top, 0 its rim and wherever there is no crown); w: a number
// of the crown's own (0 .. 1).
// roofSun: what a place on a patterned crown keeps of the Sun. out2: xy of roofCrowns along
// the tile's two axes e and n (unit vectors on the ground); up; sun: the Sun's direction;
// deep: the crown's depth from its top to its rim (m); dens: how closed the wood is.
export const ROOF_GLSL = /* glsl */`
vec4 roofCrowns(vec2 uv, vec2 warp, float gone, float period) {
  vec2 p = uv * ${ROOF_CELLS.toFixed(1)} + warp * ${(2 * ROOF_WARP).toFixed(3)};
  vec2 b = floor(p - 0.5);
  vec4 best = vec4(0.0); float hb = 0.0;
  for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) {
    vec2 c = b + vec2(float(i), float(j)), w = mod(c, ${ROOF_CELLS.toFixed(1)} * period);
    vec3 h = fract(sin(vec3(dot(w, vec2(127.1, 311.7)), dot(w, vec2(269.5, 183.3)), dot(w, vec2(419.2, 371.9)))) * 43758.5453);
    float rank = fract(h.z * 7.31), g = smoothstep(${ROOF_RANK.toFixed(2)} * rank, ${ROOF_RANK.toFixed(2)} * rank + ${ROOF_GROW.toFixed(2)}, gone);
    if (g <= 0.0) continue;
    vec2 d = p - (c + 0.5 + (h.xy - 0.5) * ${ROOF_JIT.toFixed(2)});
    float r = (${ROOF_R0.toFixed(2)} + ${(ROOF_R1 - ROOF_R0).toFixed(2)} * h.z * h.z) * g, hgt = 1.0 - dot(d, d) / (r * r);
    if (hgt > hb) { hb = hgt; best = vec4(d / r, hgt, fract(h.z * 3.17)); }
  }
  return best;
}
float roofSun(vec4 rc, vec3 e, vec3 n, vec3 up, vec3 sun, float deep, float dens) {
  vec3 nC = normalize(e * rc.x + n * rc.y + up * (0.05 + sqrt(max(rc.z, 0.0))));
  return crownSide(dot(nC, sun)) * crownNeighbour((1.0 - rc.z) * deep, dens, dot(up, sun));
}
`;
