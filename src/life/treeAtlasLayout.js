// Where things are in the trees' picture (public/data/tree_atlas.png, made by
// scripts/make-tree-atlas.mjs from life/treeAtlasGen.js): sprays of foliage on the left,
// whole trees seen from the side on the right. Shared by what draws the picture, what
// builds the tree meshes (their texture coordinates) and the preview.
//
// Row 0 of the picture is its top; v runs downward. A spray has its root at the left of
// its cell and its tip at the right. A whole tree stands on the bottom of its cell.
//
// The sprays are 512 pixels: a card a metre and a quarter long (what the nearest trees
// are made of) holds 400 texels a metre, which is a texel a pixel from 3.4 m on a screen
// 1 440 pixels tall. (They were 256 on cards four metres long: 60 texels a metre.)
export const ATLAS_W = 4096, ATLAS_H = 2048;
export const SPRAY = 512, SPRAY_COLS = 4;            // sprays: 4 x 4 cells of 512
export const IMP_X0 = 2048, IMP_W = 256, IMP_H = 512, IMP_COLS = 8; // whole trees: 8 across, 4 rows; shape a, variant v is cell a * 3 + v
// A whole tree's cell covers this much of the tree's own space: x from -IMP_HALF to
// IMP_HALF, y from 0 to IMP_TALL.
export const IMP_HALF = 0.55, IMP_TALL = 1.1;

// fir: a bough from the side (the middle distance); firTop: a frond from above; firHang: the
// twigs hanging under a bough; pine, pine2: bursts of needles; pineTwig: a branch's end
// with its tufts; leaf, leaf2, aspen, big, fine: twigs of leaves; blossom: a twig in flower;
// tuft: a juniper's; roseN, roseL, roseB: crowns from straight above (needles, leaves, blossom).
export const SPRAYS = { fir: 0, firTop: 1, pine: 2, leaf: 3, leaf2: 4, aspen: 5, big: 6, fine: 7, tuft: 8, pine2: 9, roseN: 10, roseL: 11, firHang: 12, pineTwig: 13, blossom: 14, roseB: 15 };

// [u0, v0, u1, v1] of a spray's cell, a pixel and a half inside it.
export function sprayRect(i) {
  const x = (i % SPRAY_COLS) * SPRAY, y = Math.floor(i / SPRAY_COLS) * SPRAY, m = 1.5;
  return [(x + m) / ATLAS_W, (y + m) / ATLAS_H, (x + SPRAY - m) / ATLAS_W, (y + SPRAY - m) / ATLAS_H];
}
// Where a whole tree's cell begins (shape, variant): [x, y] in pixels.
export function impostorCell(arch, variant) { const i = arch * 3 + variant; return [IMP_X0 + (i % IMP_COLS) * IMP_W, Math.floor(i / IMP_COLS) * IMP_H]; }
// ... and its [u0, v0, u1, v1].
export function impostorRect(arch, variant) {
  const [x, y] = impostorCell(arch, variant), m = 1.5;
  return [(x + m) / ATLAS_W, (y + m) / ATLAS_H, (x + IMP_W - m) / ATLAS_W, (y + IMP_H - m) / ATLAS_H];
}

// Crown tops: a tree's crown seen from above (the far mesh's rosette, which the far forest
// draws too, and what a tree's solid make carries on its domes): 256 pixels, in the whole
// trees' free cells (shapes 9 x 3 variants fill 27 of the 32: room for ten).
export const CROWN = 256, CROWN_X0 = IMP_X0 + 3 * IMP_W, CROWN_Y0 = 3 * IMP_H;
export const CROWNS = { N: 0, L: 1, B: 2, P: 3, T: 4, U: 5, J: 6, S: 7, LB: 8, BB: 9 };
// Each is its tree shape's own middle mesh seen from straight above (treeAtlasGen.js,
// addCrownTops): N a fir (shape 0), L a broadleaf (2), B a tree in blossom (8), P a pine (1),
// T a tropical crown (3), U an umbrella crown (4), J a bush (5), S a slender tree (7).
// LB, BB: the broadleaf and the blossom tree BARE, their boughs and twigs alone: what a far
// make's crown top is when its leaves are gone (a leafy top with every leaf thrown away was
// nothing at all, and a bare grove seen from above a clearing strewn with sticks). Each lies
// two cells along and one down from its leafy picture (CROWN_BARE_GLSL).
export const CROWN_OF = { N: 0, L: 2, B: 8, P: 1, T: 3, U: 4, J: 5, S: 7, LB: 2, BB: 8 };
export const CROWN_BARE = { LB: true, BB: true };
export function crownCell(k) { return [CROWN_X0 + (k % 5) * CROWN, CROWN_Y0 + Math.floor(k / 5) * CROWN]; }
export function crownRect(k) {
  const [x, y] = crownCell(k), m = 1.5;
  return [(x + m) / ATLAS_W, (y + m) / ATLAS_H, (x + CROWN - m) / ATLAS_W, (y + CROWN - m) / ATLAS_H];
}

// Where a crown top's bare picture is: vec2 crownBare(vec2 uv), uv a corner of a crown-top
// picture (every corner lies inside its own cell: crownRect's margin). The broadleaf's and
// the blossom tree's go to theirs; any other stays as it is (a needle tree keeps its needles).
export const CROWN_BARE_GLSL = /* glsl */`
vec2 crownBare(vec2 uv) {
  vec2 cell = floor((uv * vec2(${ATLAS_W}.0, ${ATLAS_H}.0) - vec2(${CROWN_X0}.0, ${CROWN_Y0}.0)) / ${CROWN}.0);
  return cell.y > -0.5 && cell.y < 0.5 && cell.x > 0.5 && cell.x < 2.5 ? uv + vec2(${(2 * CROWN)}.0 / ${ATLAS_W}.0, ${CROWN}.0 / ${ATLAS_H}.0) : uv;
}
`;
