// Scratch harness (review): the real Trees (src/life/trees.js) in Node, as scripts/tree-shadow-test.mjs builds it.
import * as THREE from '../../../node_modules/three/build/three.module.js';
globalThis.fetch = () => new Promise(() => {}); globalThis.createImageBitmap = () => new Promise(() => {});
const ROOT = new URL('../../..', import.meta.url).pathname.replace(/\/$/, '');
const { Trees, TREE_VERT } = await import(ROOT + '/src/life/trees.js');
const LOD = await import(ROOT + '/src/life/treeLod.js');
const FORM = await import(ROOT + '/src/life/farTreeForm.js');
const COVER = await import(ROOT + '/src/life/cover.js');
const BLOCK = await import(ROOT + '/src/life/treeBlock.js');
export { THREE, Trees, TREE_VERT, LOD, FORM, COVER, BLOCK, ROOT };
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
  return { trees, terrain, world, rig, place, up, east, north, R, day, total, wind };
}

// What the vertex shader does with one instance of a far list, copied BY HAND from TREE_VERT (trees.js, lines 173-211):
// returns { cull (the tree is not drawn by this make at all), solidG, edge (the upright pictures' width), rose (the rosette's width factor) }.
export function shaderFar(trees, s, i, solidMake, uSolid = 1) {
  const sh = trees.shared, a = sh.uAnchorRel.value, u = sh.uTreeUp.value, cut = sh.uLodCut.value, rad = sh.uTreeRadius.value;
  const I = s.iA.array, B = s.iB.array, x = I[4 * i], y = I[4 * i + 1], z = I[4 * i + 2], h = I[4 * i + 3], gone = B[4 * i + 3];
  const fx = a.x + x, fy = a.y + y, fz = a.z + z, footLen = Math.hypot(fx, fy, fz);
  const cx = fx + u.x * h * 0.7, cy = fy + u.y * h * 0.7, cz = fz + u.z * h * 0.7, cl = Math.hypot(cx, cy, cz);
  const downT = -(cx * u.x + cy * u.y + cz * u.z) / cl;
  const iF = s.iF.array[0], early = (iF % 1) > 0.1;
  const solidG = ss(early ? FORM.SOLID_B0 : FORM.SOLID0, early ? FORM.SOLID_B1 : FORM.SOLID1, downT) * (1 - ss(0.35, 0.5, gone)) * uSolid;
  const edge = (1 - ss(FORM.EDGE0, FORM.EDGE1, downT)) * (1 - solidG);
  const inCut = Math.sqrt(LOD.treeD2(x - cut.x, y - cut.y, z - cut.z, u.x, u.y, u.z, h)) < cut.w;
  const out = footLen > rad || inCut;
  const rose = (1 - solidG) * (ss(180, 240, footLen) + (1 - ss(180, 240, footLen)) * (0.55 + 0.45 * ss(FORM.TOP0, FORM.TOP1, downT)));
  return { out, downT, solidG, edge, rose, gone, footLen, h,
    cards: !out && edge > 0, rosette: !out && !(solidG >= 1), solid: !out && solidG > 0 };
}
