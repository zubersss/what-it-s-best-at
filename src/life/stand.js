// A closed wood's stands: which kind leads where (one rule, in JavaScript for the trees,
// life/treeBlock.js, and as GLSL for the ground's raised canopy, terrain/terrainMaterial.js,
// so that a stand of firs among the trees drawn one by one is a stand of firs in the canopy
// beyond them, seen from the air).
//
// Two noises of the place, `sa` and `sb`, some STAND.size metres to a cell; each of the wood's
// kinds leans its own way between them (life/treeBlock.js, pickDrift): one kind leads for a
// couple of hundred metres, the others scattered through it.
//
// The noise is gradient noise with Perlin's own gradients and fade, its lattice hashed by the
// permutation polynomial (34 x + 1) x mod 289 (every number in it a whole number under 2^24:
// exact in a phone's 32-bit floats as in JavaScript's, where a hash by 32-bit multiplies has
// no exact twin a shader can take, and sines of large numbers differ from GPU to GPU). The
// lattice repeats every 289 cells (66 km at 230 m): more than any view shows at once.
// (Until 2026-12-02 the stands were the terrain's Perlin noise3, a permutation table no shader
// could hold; the canopy beyond the drawn trees knew nothing of them, and a wood seen from a
// kilometre up was one even felt where its trees stood in stands: docs/briefs/from-above-3.md.)
//
// Plain arithmetic: runs in the workers, on the main thread and in Node.

// size, ageSize: metres to a cell of the noises; lean: how strongly a kind leads in its own
// stand (e to this, at the noise's full); age: a stand's height, give or take this share.
export const STAND = { size: 230, lean: 5.0, ageSize: 310, age: 0.3 };

const perm = (x) => { const m = x - 289 * Math.floor(x / 289); return ((34 * m + 1) * m) % 289; };
const grad = (h, x, y, z) => {
  const g = h % 16, u = g < 8 ? x : y, v = g < 4 ? y : (g === 12 || g === 14 ? x : z);
  return ((g & 1) ? -u : u) + ((g & 2) ? -v : v);
};
const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);

// Gradient noise, roughly -1 .. 1 (the same spread as terrain/height/noise.js noise3).
export function standNoise(x, y, z) {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z);
  const fx = x - X, fy = y - Y, fz = z - Z, u = fade(fx), v = fade(fy), w = fade(fz);
  const h = (i, j, k) => perm(perm(perm(X + i) + Y + j) + Z + k);
  const n = (i, j, k) => grad(h(i, j, k), fx - i, fy - j, fz - k);
  const l = (a, b, t) => a + (b - a) * t;
  return l(l(l(n(0, 0, 0), n(1, 0, 0), u), l(n(0, 1, 0), n(1, 1, 0), u), v), l(l(n(0, 0, 1), n(1, 0, 1), u), l(n(0, 1, 1), n(1, 1, 1), u), v), w) * 1.05;
}

// The two stand noises at a place (metres, planet axes: the place's direction times the
// world's radius). out: [sa, sb].
export function standLeans(px, py, pz, out = [0, 0]) {
  const s = STAND.size;
  out[0] = standNoise(px / s + 11.3, py / s - 7.7, pz / s + 5.9);
  out[1] = standNoise(px / s - 4.1, py / s + 13.9, pz / s - 9.2);
  return out;
}

// The trees that flower stand in drifts (a noise some 420 m to a cell) and within a drift in
// groves (130 m), in a closed wood by this noise (life/treeBlock.js; open country keeps its
// own): the weight their kinds are given against the rest is their weight times this drift.
// (So that the canopy can carry the groves: from a kilometre up the far forest's thinned trees
// in flower were a pepper of pink dots, docs/briefs/from-above-3-wood-critic.md, 5.)
const ss01 = (x) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
export function standGrove(px, py, pz) { return ss01((0.5 + 0.5 * standNoise(px / 130 + 1.7, py / 130 - 4.1, pz / 130 + 2.3) - 0.48) / 0.2); }
export function standDrift(px, py, pz, grove = standGrove(px, py, pz)) { return 0.05 + 14.0 * ss01((0.5 + 0.5 * standNoise(px / 420 - 5.3, py / 420 + 2.9, pz / 420 + 7.7) - 0.5) / 0.2) * grove; }

// The same in GLSL: vec2 standLeans(vec3 p), p: the place on the datum's sphere, metres from
// the world's centre. scripts/wood-stands-test.mjs runs this text against standLeans.
const f = (v) => { const s = String(v); return /[.e]/.test(s) ? s : s + '.0'; };
export const standGlsl = () => /* glsl */`
// (whole numbers only, and each taken from the middle of its step, (x + 0.5) / n: a GPU's
// division may be an ulp short, and floor(x / n) at an exact multiple one step short)
float standMod(float x, float n) { return x - n * floor((x + 0.5) / n); }
float standPerm(float x) { float m = standMod(x, 289.0); return standMod((34.0 * m + 1.0) * m, 289.0); }
float standGrad(float h, vec3 d) {
  float g = standMod(h, 16.0), u = g < 7.5 ? d.x : d.y, v = g < 3.5 ? d.y : (abs(g - 12.0) < 0.5 || abs(g - 14.0) < 0.5 ? d.x : d.z);
  float s1 = standMod(g, 2.0) > 0.5 ? -1.0 : 1.0, s2 = standMod(floor((g + 0.5) / 2.0), 2.0) > 0.5 ? -1.0 : 1.0;
  return s1 * u + s2 * v;
}
float standNoise(vec3 q) {
  vec3 c = floor(q), t = q - c, w = t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
  float a0 = standPerm(c.x), a1 = standPerm(c.x + 1.0);
  float b00 = standPerm(a0 + c.y), b10 = standPerm(a1 + c.y), b01 = standPerm(a0 + c.y + 1.0), b11 = standPerm(a1 + c.y + 1.0);
  float n000 = standGrad(standPerm(b00 + c.z), t), n100 = standGrad(standPerm(b10 + c.z), t - vec3(1.0, 0.0, 0.0));
  float n010 = standGrad(standPerm(b01 + c.z), t - vec3(0.0, 1.0, 0.0)), n110 = standGrad(standPerm(b11 + c.z), t - vec3(1.0, 1.0, 0.0));
  float n001 = standGrad(standPerm(b00 + c.z + 1.0), t - vec3(0.0, 0.0, 1.0)), n101 = standGrad(standPerm(b10 + c.z + 1.0), t - vec3(1.0, 0.0, 1.0));
  float n011 = standGrad(standPerm(b01 + c.z + 1.0), t - vec3(0.0, 1.0, 1.0)), n111 = standGrad(standPerm(b11 + c.z + 1.0), t - vec3(1.0, 1.0, 1.0));
  float x00 = mix(n000, n100, w.x), x10 = mix(n010, n110, w.x), x01 = mix(n001, n101, w.x), x11 = mix(n011, n111, w.x);
  return mix(mix(x00, x10, w.y), mix(x01, x11, w.y), w.z) * 1.05;
}
vec2 standLeans(vec3 p) {
  vec3 q = p / ${f(STAND.size)};
  return vec2(standNoise(q + vec3(11.3, -7.7, 5.9)), standNoise(q + vec3(-4.1, 13.9, -9.2)));
}
float standDrift(vec3 p) {
  float grove = smoothstep(0.0, 1.0, (0.5 + 0.5 * standNoise(p / 130.0 + vec3(1.7, -4.1, 2.3)) - 0.48) / 0.2);
  return 0.05 + 14.0 * smoothstep(0.0, 1.0, (0.5 + 0.5 * standNoise(p / 420.0 + vec3(-5.3, 2.9, 7.7)) - 0.5) / 0.2) * grove;
}
// the weights of a height's kinds at a place: x all of them, y those that drop their leaves
// (k: as standFall's; s: standLeans)
vec2 standSum(vec4 k, vec2 s) {
  float n = dot(step(vec4(1e-6), abs(k)), vec4(1.0));
  float all = 0.0, down = 0.0;
  for (int i = 0; i < 4; i++) {
    float e = k[i];
    if (abs(e) < 1e-6) continue;
    float a = 0.7 + 6.2831853 * float(i) / n, w = abs(e) * exp(${STAND.lean.toFixed(3)} * (s.x * cos(a) + s.y * sin(a)));
    all += w; if (e < 0.0) down += w;
  }
  return vec2(all, down);
}
// fallShare: k, a height's kinds as life/cover.js standKindsYear hands them over (each its
// weight, negative for a kind that drops its leaves, nought for none); s: standLeans. -1 where
// there are no kinds.
float standFall(vec4 k, vec2 s) {
  if (dot(abs(k), vec4(1.0)) < 1e-6) return -1.0;
  vec2 w = standSum(k, s);
  return w.y / w.x;
}
`;

// The share of a closed wood's trees at a place that drop their leaves, by its stand: list, the
// wood's kinds [[species, weight], ...] (as life/treeBlock.js pickDrift takes them, the
// flowering ones left out: they stand in groves of their own); falls(species): whether a kind
// drops its leaves; sa, sb: standLeans. One rule with pickDrift's.
export function standKinds(list, isBlossom) { return list.filter((e) => !isBlossom(e[0])); }
export function fallShare(kinds, falls, sa, sb) {
  let all = 0, down = 0;
  for (let k = 0; k < kinds.length; k++) {
    const a = 0.7 + 6.2831853 * k / kinds.length, w = kinds[k][1] * Math.exp(STAND.lean * (sa * Math.cos(a) + sb * Math.sin(a)));
    all += w; if (falls(kinds[k][0])) down += w;
  }
  return all > 0 ? down / all : 0;
}
