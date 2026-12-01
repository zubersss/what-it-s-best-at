// The game's own near trees (src/life/trees.js, the real class) built in Node over a made-up
// wood on level ground, for checks that fly an eye over it frame by frame; and the vertex
// shader's own lines about a far-made tree (how much of its solid, how wide its pictures and
// its crown's top) made into JavaScript from TREE_VERT's text, so a check asks the shader
// itself and not a copy of it. (From the cold review of 2026-11-29,
// docs/briefs/trees-motion-review.md; scripts/tree-shadow-test.mjs builds Trees the same way.)
import * as THREE from 'three';
globalThis.fetch = () => new Promise(() => {}); globalThis.createImageBitmap = () => new Promise(() => {});      // (the trees' picture: not needed)
const { Trees, TREE_VERT } = await import('../../src/life/trees.js');
const LOD = await import('../../src/life/treeLod.js');
const FORM = await import('../../src/life/farTreeForm.js');
const BLOCK = await import('../../src/life/treeBlock.js');
export { THREE, Trees, TREE_VERT, LOD, FORM, BLOCK };
export const RAD = Math.PI / 180;
export const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// A made-up world of Haven's size with a wood on level ground (radius R everywhere) round (lat, lon).
// treeAt(i): { tall, wide, species, own } for the i-th tree; spacing m.
export function makeTrees({ R = 250000, lat = -48.5, lon = 49, spacing = 7, day = 265, treeOf, world: w0 = null } = {}) {
  const wind = new THREE.Vector4(1, 0, 0, 0);
  const terrain = { shared: { uWind: { value: wind } }, coverSerial: 1, ringSerial: 1, epoch: 1, workers: { idle: 0, run: () => null }, tiles: { busy: true }, wanted: [] };
  const world = w0 || { radius: R, life: { trees: { radius: 240, spacing, below: 1500 } } };
  const trees = new Trees(world, terrain); trees.atlasReady = true;
  let seed = 12345; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const DEG = BLOCK.blockDeg(R), bi0 = Math.floor(lat / DEG), nb = 5, M = R * Math.PI / 180;
  let total = 0;
  for (let bi = bi0 - nb; bi <= bi0 + nb; bi++) {
    const dLon = BLOCK.blockLon(bi, DEG), count = Math.round(360 / dLon), bj0 = Math.floor(lon / dLon);
    for (let bu = bj0 - nb; bu <= bj0 + nb; bu++) {
      const bj = ((bu % count) + count) % count;
      const la0 = bi * DEG, lo0 = bu * dLon, hM = DEG * M, wM = dLon * M * Math.cos((la0 + DEG / 2) * RAD);
      const nx = Math.max(1, Math.round(wM / spacing)), ny = Math.max(1, Math.round(hM / spacing));
      const T = new Float32Array(nx * ny * BLOCK.TREE_FLOATS); let n = 0;
      const dir = (la, lo) => [Math.cos(la * RAD) * Math.cos(lo * RAD), Math.cos(la * RAD) * Math.sin(lo * RAD), Math.sin(la * RAD)];
      const o = dir(la0 + DEG / 2, lo0 + dLon / 2).map((v) => v * R);
      for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
        const la = la0 + (j + 0.5 + (rnd() - 0.5) * 0.6) / ny * DEG, lo = lo0 + (i + 0.5 + (rnd() - 0.5) * 0.6) / nx * dLon, d = dir(la, lo);
        const t = treeOf ? treeOf(rnd, la, lo) : { tall: 8 + 30 * rnd(), wide: 0.9, species: 3, own: rnd() };
        if (!t) continue;
        const q = n * BLOCK.TREE_FLOATS;
        T[q] = d[0] * R - o[0]; T[q + 1] = d[1] * R - o[1]; T[q + 2] = d[2] * R - o[2]; T[q + 3] = t.tall; T[q + 4] = t.wide ?? 0.9; T[q + 5] = rnd() * 6.28; T[q + 6] = t.species ?? 3; T[q + 7] = t.own ?? rnd(); T[q + 8] = rnd(); T[q + 9] = 1;
        n++;
      }
      trees.blocks.set(bi + ':' + bj, { state: 1, origin: o, trees: T.slice(0, n * BLOCK.TREE_FLOATS), count: n, vis: null, used: 1e12 });
      total += n;
    }
  }
  trees.serial = terrain.coverSerial * 100000 + terrain.ringSerial;
  const up = new THREE.Vector3(Math.cos(lat * RAD) * Math.cos(lon * RAD), Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD));
  const east = new THREE.Vector3(-Math.sin(lon * RAD), Math.cos(lon * RAD), 0), north = new THREE.Vector3().crossVectors(up, east);
  const rig = { pos: new THREE.Vector3(), agl: 1.7, velocity: new THREE.Vector3(), onFoot: false, footVel: new THREE.Vector3(), localUp: [up.x, up.y, up.z] };
  // the eye at e metres east, n north of the place, h over the floor (level ground: radius R)
  const place = (e, n, h) => { const d = up.clone().multiplyScalar(R).addScaledVector(east, e).addScaledVector(north, n).normalize(); rig.pos.copy(d).multiplyScalar(R + h); rig.agl = h; return rig.pos; };
  return { trees, terrain, world, rig, place, up, east, north, R, day, total, wind, blocks: new Map(trees.blocks) };
}


// ---- the vertex shader's own lines -------------------------------------------------------------
// text: TREE_VERT (or a copy with a fault put in). Returns far(v): what the shader makes of a
// far-list instance, v = { iF (1 or 1.25 its pictures, 2 or 2.25 its solid), downT (the sine of
// the angle its crown is looked down at), footLen (m from the eye), gone (iB.w), flower (iE.w),
// uSolid, and what the powers did: cut (m up the tree, -1 or none: not cut), lean (rad: laid over),
// height (m, 20 if not given) }: { solidG, edge (its upright pictures' width), rose (its crown
// top's), grow (how much of its size the solid has), whole (it stands whole: treeStands) }. Throws
// when a line it needs is not there: teach it.
export function shaderLines(text = TREE_VERT) {
  // (the picture's variant: the shadow pass's branches out)
  const pic = text.replace(/#ifdef TREE_DEPTH\n([\s\S]*?)#endif/g, (m, inner) => { const k = inner.indexOf('#else\n'); return k < 0 ? '' : inner.slice(k + 6); });
  const lines = pic.split('\n').map((l) => l.trim());
  const need = (re, what) => { const l = lines.find((x) => re.test(x)); if (!l) throw new Error(`TREE_VERT has no line for ${what}: teach scripts/lib/treesInNode.mjs`); return l; };
  // (against the tree's own up, treeUp: the up of the place turned by a lean of the powers, life/treePowers.js;
  // a standing tree's is the place's)
  const DOWN = 'dot(-normalize(foot + treeUp * (iA.w * 0.7)), treeUp)';
  const js = (l) => l.replace(/^(float|bool) /, 'const ').split(DOWN).join('downT').replace(/length\(foot\)/g, 'footLen');
  const downLine = need(/^float downT = /, 'downT'); if (!downLine.includes(DOWN)) throw new Error('TREE_VERT measures the angle a tree is looked down at another way now: teach scripts/lib/treesInNode.mjs');
  const roseLine = need(/^if \(aCrown\.z > 2\.5 && !solidMake\) p\.xz \*= /, "the crown top's width"), growLine = need(/^if \(solidMake && aLeaf > 0\.5\) p = mix\(aCrown, p, /, "the solid's growth");
  const cross = [...text.matchAll(/float (solidGrow|cardKeep)\(float g\) \{ return ([^;]+); \}/g)].map((m) => `const ${m[1]} = (g) => ${m[2]};`).join('\n');
  // (whether the tree stands whole, by the powers' rule: life/treePowers.js treeStands, asked in treePowers with the map's cut and lean)
  const stands = text.match(/bool treeStands\(float cut, float h, vec3 lean\) \{ return ([^;]+); \}/), wholeLine = lines.find((x) => /^treeWhole = treeStands\(/.test(x));
  if (!stands !== !wholeLine) throw new Error('TREE_VERT has treeStands without asking it in treePowers, or the other way round: teach scripts/lib/treesInNode.mjs');
  const body = `
    const smoothstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, max = Math.max, min = Math.min, mix = (a, b, t) => a + (b - a) * t, fract = (x) => x - Math.floor(x), clamp = (x, a, b) => Math.min(b, Math.max(a, x));
    ${cross}
    const { iF, downT, footLen, uSolid } = v, iB = { w: v.gone }, iE = { w: v.flower }, aLeaf = 4.0, solidMake = iF > 1.5;
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], treeDmg = { w: v.cut ?? -1 }, treeLean = [v.lean ?? 0, 0, 0], h = v.height ?? 20;
    ${stands ? `const treeStands = (cut, h, lean) => ${stands[1]};
    ${js(wholeLine).replace(/^treeWhole = /, 'const treeWhole = ')}` : 'const treeWhole = true;'}
    ${js(need(/^bool solidEarly = /, 'solidEarly'))}
    ${js(need(/^float bare = /, 'bare'))}
    ${js(need(/^float solidG = /, 'solidG'))}
    ${js(need(/^float edge = /, 'edge'))}
    const rose = ${js(roseLine).replace(/^if \(aCrown\.z > 2\.5 && !solidMake\) p\.xz \*= /, '').replace(/;$/, '')};
    const grow = ${js(growLine).replace(/^if \(solidMake && aLeaf > 0\.5\) p = mix\(aCrown, p, /, '').replace(/\);$/, '')};
    return { solidG, edge, rose, grow, bare, whole: treeWhole };`;
  return new Function('v', body);
}
// The shadow pass's variant of treePosition: its lines that shape the tree (anything that
// changes p) before the tree is turned and placed.
export function shadowShapeLines(text = TREE_VERT) {
  const dep = text.replace(/#ifdef TREE_DEPTH\n([\s\S]*?)#endif/g, (m, inner) => { const k = inner.indexOf('#else\n'); return k < 0 ? inner : inner.slice(0, k); });
  const lines = dep.split('\n').map((l) => l.trim()), at = lines.findIndex((l) => /^vec3 treePosition\(/.test(l)), end = lines.findIndex((l, k) => k > at && /^vec3 l = /.test(l));
  if (at < 0 || end < 0) throw new Error('TREE_VERT has no treePosition this can find: teach scripts/lib/treesInNode.mjs');
  return lines.slice(at + 1, end).filter((l) => /(^|\) )p(\.\w+)? (\*|\+|-)?= /.test(l));
}
// Whether the shader throws a far-list instance out for where it stands (beyond the reach, or
// inside the near radius of the eye at the last choice of makes): TREE_VERT's treeCull line,
// by hand (scripts/trees-near-test.mjs and tree-shadow-test.mjs hold that line to the lists).
// And for what the powers did: taken out (iA.w at 0 or under, Trees.remove), or gone by the damage
// map (gone: 1 when its foot's dmgA says so through treeGone; scripts/trees-damage-test.mjs).
export function culled(trees, s, i, gone = 0) {
  const sh = trees.shared, a = sh.uAnchorRel.value, u = sh.uTreeUp.value, cut = sh.uLodCut.value, I = s.iA.array, x = I[4 * i], y = I[4 * i + 1], z = I[4 * i + 2], h = I[4 * i + 3];
  return Math.hypot(a.x + x, a.y + y, a.z + z) > sh.uTreeRadius.value || Math.sqrt(LOD.treeD2(x - cut.x, y - cut.y, z - cut.z, u.x, u.y, u.z, h)) < cut.w || h <= 0 || gone > 0.5;
}
// What the shader is given for instance i of a far list: v for shaderLines' far().
export function instance(trees, s, i, uSolid = 1) {
  const sh = trees.shared, a = sh.uAnchorRel.value, u = sh.uTreeUp.value, I = s.iA.array, h = I[4 * i + 3];
  const fx = a.x + I[4 * i], fy = a.y + I[4 * i + 1], fz = a.z + I[4 * i + 2], cx = fx + u.x * h * 0.7, cy = fy + u.y * h * 0.7, cz = fz + u.z * h * 0.7;
  return { iF: s.iF.array[0], downT: -(cx * u.x + cy * u.y + cz * u.z) / Math.hypot(cx, cy, cz), footLen: Math.hypot(fx, fy, fz), gone: s.iB.array[4 * i + 3], flower: s.iE.array[4 * i + 3], uSolid };
}
