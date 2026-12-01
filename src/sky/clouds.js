// A layer of cloud round the home world: a real day's cloud map (the same one the globe
// wears from space) as a thin shell some kilometres up, seen from below and from above,
// broken up by finer generated detail (the map's cells are 10 km wide). Lit by the Sun
// through the air (so it reddens at sunset) and by the sky; its shadow on the ground is
// the terrain shader's business (uCloud, tClouds). A world file's `clouds` block:
//   { map: url (grey, north at the top), lon0: -180 if the map's left edge is longitude
//     -180 (else 0), altitude (m), cover (0..1, how much of the map's cloud is kept),
//     shadow (0..1, how dark its shadow is) }
// One draw call; the governor can switch it off (App.cloudsOn).
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { G } from '../render/globals.js';
import { LIGHTING_PARS, lightingUniforms } from '../render/lightingGlsl.js';
import { atmosphereDefines } from '../atmosphere/atmosphere.js';
import { HEAP_GLSL, SKY_UNIFORMS, SKY_NOISE_UNIFORM_GLSL, SKY_STEER_UNIFORM_GLSL, SKY_FIELD_GLSL, SKY_V0, CLOUD_RULE, SKY_POWER_GLSL } from './skyGlsl.js';
import { CLOUD_LOOK as TONE } from './cloudLook.js';

// A round shell with each corner handed to the GPU once: three's polyhedra are triangle soup
// (three corners a triangle, every one run through the vertex shader), and a shell is drawn
// every frame whatever is on screen. Positions alone: the shaders here read nothing else.
function shell(detail) {
  const soup = new THREE.IcosahedronGeometry(1, detail);
  soup.deleteAttribute('normal'); soup.deleteAttribute('uv');
  const geo = mergeVertices(soup, 1e-6);
  soup.dispose();
  return geo;
}

// The rule the shell, the volume and every shadow share (fair-weather fields, heaps carved
// from the noise on the low layer's steering) lives in sky/skyGlsl.js; passed on from here
// for the files that took it from here.
export { FAIR_GLSL, HEAP_GLSL } from './skyGlsl.js';

// a JS number as a GLSL float literal
const glf = (x) => { const s = String(x); return /[.eE]/.test(s) ? s : s + '.0'; };

const VERT = /* glsl */`
${SKY_FIELD_GLSL}
uniform float uShellR;         // the shell's radius with no field (m)
out vec3 vRel;
void main() {
  vec3 dir = normalize(position);
  // With a field, every vertex stands where the cloud over ITS OWN place is widest: the sheet
  // lies in the valleys and the heaps stand over the high ground, as the volume draws them near
  // the traveller. (One sphere for the whole world put a deck through the mountains.)
  float r = uShellR;
  if (uSkyLow.w > 0.5) {
    vec4 L = skyLow(dir);
    r = uSkyLow.y + mix(L.z, L.w, ${glf(SKY_V0.WIDEST)});
  }
  vec4 w = modelMatrix * vec4(dir * r, 1.0);
  vRel = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const FRAG = /* glsl */`
${LIGHTING_PARS}
uniform sampler2D tCloudMap;
uniform vec4 uCloud;           // x cover, y the shell's radius (m), z longitude shift of the map (turns), w 1 = the camera is below the shell
uniform float uFair;           // the cover of fair-weather cloud where the day's map has none (0: none; see cloudVolume.js)
precision highp sampler3D;
// (tCloudNoise: the volume's own noise: far off, this shell shows the same clouds the volume does
// near; uCloudSteer: the low layer's motion, its pattern read where it stands still, sky/skyGlsl.js)
${SKY_NOISE_UNIFORM_GLSL}${SKY_STEER_UNIFORM_GLSL}
uniform vec4 uVol;             // x: 1 / the noise's scale (1/m; 0: no volume), y: the world's radius in units of the fair-weather field, z: the radius at which the volume's masses are widest (m), w: the low pattern's rise (m, SKY_UNIFORMS.uCloudRise.x)
uniform float uNearFade;       // metres: nearer than this the cloud is drawn as a volume instead (cloudVolume.js); 0: all of it is this shell
uniform int uHeights;          // the heights at which the field's layer is read along each line of sight (3; 1 under the governor's step cloud-far)
in vec3 vRel;
layout(location = 0) out vec4 fragColor;
${SKY_FIELD_GLSL}
${HEAP_GLSL}
${SKY_POWER_GLSL}
float hash(vec3 p) { p = fract(p * 0.3183099 + vec3(0.71, 0.113, 0.419)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float vnoise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
void main() {
  vec3 planetPos = uCamPlanetPos + vRel, up = normalize(planetPos);
  float dist = length(vRel);
  // (nearer than the volume's reach the cloud is marched instead: thrown out before anything is
  // worked out for this pixel, not after)
  if (uNearFade > 0.0 && dist < 0.7 * uNearFade) discard;
  vec3 V = -vRel / dist;
  // the map, its footprint taken from the direction itself (no seam where longitude wraps)
  vec2 uv = vec2(atan(up.y, up.x) * 0.15915494 + uCloud.z, acos(clamp(up.z, -1.0, 1.0)) * 0.31830989);
  vec3 ux = dFdx(up), uy = dFdy(up);
  float k = 0.15915494 / max(dot(up.xy, up.xy), 1e-5);
  vec2 gx = vec2((up.x * ux.y - up.y * ux.x) * k, dFdx(uv.y)), gy = vec2((up.x * uy.y - up.y * uy.x) * k, dFdy(uv.y));
  bool field = uSkyLow.w > 0.5;
  float px = length(ux) + length(uy);                     // radians per pixel
  float m = 0.0, lo = 1.0 - uCloud.x, cover = 0.0;
  if (!field) {
    // (no field: the day's map, and finer shapes than it holds — three sizes of puff, fading out
    // where they would be smaller than a pixel)
    m = textureGrad(tCloudMap, uv, gx, gy).r;
    vec3 q = up * 900.0;
    float d = 0.0, a = 0.5, f = 1.0;
    // (the painted look: a cloud is a few round masses with a clean edge, not a fine froth)
    int octs = uPaint.x > 0.5 ? 2 : 4;
    for (int i = 0; i < octs; i++) { d += a * vnoise(q * f) * (1.0 - smoothstep(0.15, 0.6, px * 900.0 * f)); a *= 0.55; f *= 2.7; }
    if (uPaint.x > 0.5) d *= 1.18;
    // (the detail carves the map's cloud into pieces: thin cloud breaks up, thick cloud stays)
    float dens = m * (0.25 + 1.7 * d) + (d - 0.45) * 0.2 * smoothstep(0.1, 0.4, m);
    cover = smoothstep(lo - 0.08, lo + 0.34, dens);
  }
  // (how far off this is: 1 where a cloud's heaps are smaller than a pixel. Whether or not
  // there is a volume near the traveller: with the governor's last saving on there is
  // none, and from space the Earth then had no cloud at all.)
  // (by the pixel's width across the line of sight, not its length along it: seen at a low
  // angle a heap is still as wide as it was. By the longer of the two, every cloud a few
  // hundred kilometres off from 100 km up was a grey veil, with the crisp shadows of its
  // heaps on the ground under it.)
  // (heaps, some kilometres wide, stay heaps until a pixel is a kilometre and a half across)
  float far = smoothstep(1500.0, 5000.0, 2.0 * min(length(ux), length(uy)) * uCloud.y);
  float relief = 1.0;            // the Sun on a heap's own shape: over 1 on its sunward side, under 1 in its own shade
  float cFar = 0.0;              // what the layer is from so far that its heaps are smaller than a pixel
  float deck = 0.0;              // how much of the cover here is a sheet (a deck's underside is grey)
  vec3 tone = vec3(1.0);         // (the field's heaps) what the cloud makes of the Sun's light where the sight line meets it
  float glow = 1.0;              // ... and how much of the bright rim round the Sun it takes there (none in a heap's shade)
  if (field) {
    // The field's own cloud, carved by the shared forms: the same heaps and decks the volume
    // marches near the traveller, so a cloud keeps its place and its outline when one comes
    // near and the volume takes it over.
    vec4 A = wxRead(tWxA, up);
    vec4 L = skyLowOf(A);
    // (clear sky: nothing more is read. Most of a fair day's sky ends here.)
    if (max(L.x, L.y) < 0.02) discard;
    float share = skyLowShare(A, L), depth = max(L.w - L.z, 1.0);
    // THE POWERS' MARKS (sky/skyGlsl.js SKY_DIST): a gap at each place the line of sight is read, the
    // pattern turned by a swirl, and the veil seen from far off thinned by the gap over this place
    bool marks = skyDistOn();
    float keepHere = marks ? skyKeepP(planetPos) : 1.0;
    if (far >= 1.0 && keepHere <= 0.0) discard;          // (from far off the veil is all there is of it, and the gap takes it)
    float h0 = length(planetPos) - uSkyLow.y;            // where this pixel of the shell stands (m over the sea)
    float fine = 1.0 - smoothstep(150.0, 600.0, px * (uSkyLow.y + h0));
    // A HEAP HAS HEIGHT. The line of sight is followed through the layer at up to three heights,
    // the one the eye meets first first (from below the base, from above the top), each read
    // where the sight line itself crosses that height: so a heap far off shows its top to one
    // above it, its underside to one below, its side to one beside it, and toward the horizon
    // the heaps stand in front of one another as they do. (Read once, at the height where the
    // masses are widest, a field of heaps was flat cut-outs in one tone, and dashes at the
    // horizon. The governor step cloud-far goes back to that one reading.)
    vec3 rd = -V;
    float sinE = dot(rd, up), inv = 1.0 / (abs(sinE) < 0.07 ? (sinE < 0.0 ? -0.07 : 0.07) : sinE);
    float through = 1.0, yHit = 0.0, wHit = 0.0, dMid = 0.0, yMid = 0.5;
    vec3 pMid = planetPos;
    for (int i = 0; i < 3; i++) {
      if (i >= uHeights) break;
      float yi = uHeights == 1 ? ${glf(SKY_V0.WIDEST)} : sinE > 0.0 ? 0.2 + 0.3 * float(i) : 0.8 - 0.3 * float(i);
      float hi = L.z + yi * depth;
      vec3 pp = uHeights == 1 ? planetPos : planetPos + rd * ((hi - h0) * inv);
      vec3 pl = skyToLow(uCloudSteer, pp), qs = pl * uSkyLow.x;
      float keep = 1.0;
      if (marks) { keep = skyKeepL(pl); qs = skySwirl(qs, uSkyLow.x); }
      vec3 qf = skyFormQ(qs, normalize(qs), share, uSkyLow.y * uSkyLow.x);
      float low = skyMassLow(tCloudNoise, qf);
      vec2 n = skyMassOf(skyLowNoise2(tCloudNoise, qf, uSkyLow.y + hi, uCloudRise.x), low);
      // (a sheet thinner than the layer lies at its foot: asked at a height inside it)
      // (uHeights 3: the dome's height from the coarse reading mostly, as the volume has it)
      float d = max(uHeights == 1 ? skyHeapAt(n.x, L.x, yi) : skyHeapAtT(n.x, mix(n.x, low, ${glf(CLOUD_RULE.TOP_LOW)}), skyCarve(L.x), L.x, yi), skySheetAt(n.x, L.y, min(yi, 0.5 * share), share));
      d = skyEdgeEat(d, n.y * fine) * keep;
      float a = smoothstep(0.0, 0.45, d);
      yHit += through * a * yi; wHit += through * a;
      through *= 1.0 - a;
      if (i == (uHeights == 1 ? 0 : 1)) { dMid = d; pMid = pp; yMid = yi; }
    }
    float c = max(L.x, L.y) * keepHere;
    cFar = c; deck = L.y * keepHere;
    cover = mix((1.0 - through) * 0.75, c * 0.5, far);
    // Its two tones, as the volume gives them near the traveller: where the sight line meets
    // the cloud high in the heap, or on the side turned to the Sun (less cloud a few hundred
    // metres toward the Sun than here), the Sun's own warm white; low in it, or on the side
    // turned away, the lilac of its shade, and its underside a step darker.
    if (far < 1.0 && wHit > 0.003) {
      float yM = yHit / wHit, mu0s = max(dot(up, uSunDir), 0.0);
      vec3 ps = pMid + uSunDir * 450.0;
      vec3 pl1 = skyToLow(uCloudSteer, ps), q1 = pl1 * uSkyLow.x;
      float keep1 = 1.0;
      if (marks) { keep1 = skyKeepL(pl1); q1 = skySwirl(q1, uSkyLow.x); }
      float d1 = skyHeapAt(skyMass(tCloudNoise, skyFormQ(q1, normalize(q1), share, uSkyLow.y * uSkyLow.x), length(ps), uCloudRise.x), L.x, yMid + 450.0 * mu0s / depth) * keep1;
      float sunward = clamp(0.5 + (dMid - d1) * 2.2 + (yM - 0.42) * 1.1 - 0.3 * dot(rd, uSunDir) * (1.0 - yM), 0.0, 1.0);
      float inSun = smoothstep(0.4, 0.56, sunward);
      vec3 shade = vec3(${TONE.SHADE_TINT.map(glf).join(', ')}) * (${glf(TONE.SHADE)} * mix(${glf(TONE.UNDER)}, 1.0, smoothstep(0.02, 0.3, yM)));
      tone = mix(mix(shade, vec3(0.64), share), vec3(1.0), inSun);
      tone = mix(tone, vec3(1.0), far);
      glow = mix(mix(inSun, 1.0, share), 1.0, far);
    }
  } else if (uVol.x > 0.0) {
    // With a volume near the traveller, this shell is the same clouds seen from far off: the
    // same cover (the day's map, and fair-weather fields where it is clear), carved by the
    // same noise at the height where the masses are widest. A cloud keeps its place and
    // its outline when the traveller comes near and the volume takes it over. (Not where
    // a mass is smaller than a pixel: there, its mean.)
    vec2 hc = cloudHeap(tCloudNoise, up, m, lo, uFair, uVol, uCloudSteer, 1.0 - smoothstep(150.0, 600.0, px * uVol.z));
    float c = hc.y, dv = hc.x;
    float small = far;
    cover = mix(smoothstep(0.0, 0.45, dv) * 0.75, c * 0.5, small);
    // A heap seen from above has a lit side and a side in its own shade: the same cloud a
    // few hundred metres toward the Sun says which this is (as the volume does near the
    // traveller). Flat white, the layer was a picture laid over the land.
    if (small < 1.0) {
      float n1 = skyLowNoise(tCloudNoise, skyToLow(uCloudSteer, normalize(up + uSunDir * (450.0 / uVol.z))) * (uVol.z * uVol.x), uVol.z, uVol.w);
      float dv1 = clamp((n1 - (1.0 - c) * 0.85) / max(c * 0.85 + 0.15, 0.2) * 2.2, 0.0, 1.0);
      relief = clamp(1.0 + 1.25 * (dv - dv1), 0.6, 1.24);
    }
  }
  // seen at a slant the layer is longer to look through
  float mu = max(abs(dot(V, up)), 0.12);
  float alpha = 1.0 - exp(-cover * (0.4 + cover) * 1.7 / mu);
  // (a clean edge: a heap is white or it is not there. With a soft one, seen from above
  // the heaps were grey veils over the land.)
  if (uPaint.x > 0.0) alpha = mix(alpha, smoothstep(0.2, 0.38, cover) * 0.97, uPaint.x);
  // From far off (a cloud's heaps smaller than a pixel) the layer is the day's map itself, as
  // the globe seen from another world wears it (sky/bodies.js): all of its cloud, thin and
  // thick, every mass lit on its sunward side and in its own shade on the other. (It was the
  // heaps' mean cover: from orbit the Earth had hardly a cloud, and what it had was flat.)
  if (far > 0.0 && field) {
    // (from far off a field of heaps is a white veil as thick as the share of sky it covers: the
    // same cover they are cut from, so no cloud appears from far that is not there from near)
    alpha = mix(alpha, smoothstep(0.02, 0.8, cFar), far);
  } else if (far > 0.0) {
    vec3 ps = normalize(up + uSunDir * 0.0035);
    float m1 = textureGrad(tCloudMap, vec2(atan(ps.y, ps.x) * 0.15915494 + uCloud.z, acos(clamp(ps.z, -1.0, 1.0)) * 0.31830989), gx, gy).r;
    // (thin cloud shows only from very far, where the whole globe is in view: nearer, the
    // map's faint parts were grey veils of fog lying over the land)
    // Between the two (heaps too small to see one by one, the globe not yet whole in view) a
    // field of heaps is a white veil as thick as the share of sky it covers: the same cover
    // the heaps are cut from, so no cloud appears from far that is not there from near.
    // (With the map's own faint parts shown, grey sheets of fog lay over half the land.)
    alpha = mix(alpha, mix(0.55 * smoothstep(lo - 0.08, lo + 0.34, m), smoothstep(0.04, 0.9, m), smoothstep(4000.0, 12000.0, px * uCloud.y)), far);
    relief = mix(relief, clamp(1.0 + 1.3 * (m - m1), 0.55, 1.25), far);
  }
  if (uNearFade > 0.0) alpha *= smoothstep(0.7 * uNearFade, uNearFade, dist);
  // (a world without a field: the powers' gaps at the shell's own place, sky/skyGlsl.js SKY_DIST)
  if (!field) alpha *= skyKeepP(planetPos);
  if (alpha < 0.004) discard;
  // light: the Sun through the air to this height, more of it at the cloud's sunward edge
  // and around the Sun's direction; from below a thick cloud is grey
  float mu0 = dot(up, uSunDir), cs = dot(-V, uSunDir);
  float fwd = 0.6 + 0.9 * pow(max(cs, 0.0), 8.0);
  // (looked down on, a cloud shows its sunlit top: as bright as the Sun's height over it
  // makes a white thing. With the light of its under side, a field of heaps from 30 km was
  // hardly lighter than the desert under it. By the line of sight, not by where the
  // traveller is: on the way through the layer the clouds far off are seen edge on.)
  fwd = mix(0.6, fwd, glow);
  fwd = mix(fwd, 0.45 + 0.8 * max(mu0, 0.0), smoothstep(0.0, 0.3, dot(V, up)));
  // (from below: a heap's underside is light, a deck's is grey and a rain deck's nearly slate —
  // the same tones the volume gives them near the traveller, so the hand-over at its reach shows
  // no step)
  // FROM BELOW OR FROM ABOVE, pixel by pixel: is this place of the shell over the eye's own height?
  // (One answer for the whole shell, by its mean height, turned every cloud to the horizon from its
  // underside's tone to its top's in one frame as the traveller climbed through that height.)
  float below = field ? smoothstep(-100.0, 100.0, length(planetPos) - length(uCamPlanetPos)) : uCloud.w;
  float under = below > 0.5 ? mix(1.0, mix(uVol.x > 0.0 ? 0.6 : 0.42, ${glf(0.32)}, smoothstep(0.1, 0.6, deck)), cover) : 1.0;
  // (the field's heaps carry their own shade, the tone above: only its decks are greyed from below)
  if (field) under = mix(1.0, mix(1.0, ${glf(0.32)} / 0.64, smoothstep(0.1, 0.6, deck) * cover), below);
  vec3 sun = directSun(planetPos) * smoothstep(-0.06, 0.08, mu0) * fwd * under;
  // (a heap's shade side gives the Sun's own colour up for its grey before the lilac, as the volume's does: cloudLook.js SHADE_COOL)
  sun = mix(sun, vec3(dot(sun, vec3(0.3, 0.55, 0.15))), ${glf(TONE.SHADE_COOL)} * (1.0 - glow));
  // (matched to the volume near the traveller, whose sunlit faces are white)
  // (... and as white without the volume, in the painted look: with the governor's last
  // saving on, the same clouds were grey)
  vec3 col = vec3(0.86) * (sun * tone * (uVol.x > 0.0 ? 0.8 : mix(0.42, 0.8, uPaint.x)) + skyLight(below > 0.5 ? -up : up, up) * 0.9 + skyLight(up, up) * 0.25) / PI;
  // (the powers' glows on the cloud: a fire's light on its underside, sky/powerSky.js)
  if (uSkyGlow[0].w > 0.0 || uSkyGlow[2].w > 0.0) col += vec3(0.86) * skyGlowAt(vRel) / PI;
  // (... in two tones: its body, and its thick middle a step darker. From below only: seen
  // from above the thick middle of a heap is its sunlit top, and with it darkened a field
  // of heaps from 30 km was grey flakes with pale rims.)
  if (uPaint.x > 0.0 && !field) col *= mix(1.0, mix(1.0, 0.8, smoothstep(0.55, 0.7, cover)), uPaint.x * (1.0 - far) * below);
  col *= relief;
  col = aerialPerspective(col, vRel);
  fragColor = vec4(col * uExposure * alpha, alpha);
}`;

export class CloudLayer {
  constructor(renderer) {
    this.renderer = renderer;
    const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); blank.needsUpdate = true;
    this.blank = blank; this.texture = blank;
    this.uniforms = { ...lightingUniforms(), tCloudMap: { value: blank }, uCloud: { value: new THREE.Vector4(0.8, 1, 0, 1) }, uNearFade: { value: 0 }, uHeights: { value: 3 }, uFair: { value: 0 }, tCloudNoise: { value: null }, uVol: { value: new THREE.Vector4() }, uCloudSteer: SKY_UNIFORMS.uCloudSteer,
      uShellR: { value: 1 }, uSkyLow: SKY_UNIFORMS.uSkyLow, tWxA: SKY_UNIFORMS.tWxA, tWxB: SKY_UNIFORMS.tWxB, tWxC: SKY_UNIFORMS.tWxC, uCloudRise: SKY_UNIFORMS.uCloudRise,
      // (the powers' marks and glows: sky/powerSky.js)
      uSkyDist: SKY_UNIFORMS.uSkyDist, uSkyDistN: SKY_UNIFORMS.uSkyDistN, uSkyGlow: SKY_UNIFORMS.uSkyGlow, uSkyTint: SKY_UNIFORMS.uSkyTint };
    const mat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, defines: { ...atmosphereDefines(), SPACE_HAZE: 1, OWN_CLOUD_SHADOW: 1 }, uniforms: this.uniforms, vertexShader: VERT, fragmentShader: FRAG,
      side: THREE.DoubleSide, depthTest: true, depthWrite: false, transparent: true,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    });
    this.mesh = new THREE.Mesh(shell(48), mat);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 1000; this.mesh.visible = false;
    this.def = null; this.enabled = true; this.loading = false; this.radius = 0; this.epoch = 0;
    // what the terrain shader needs for the shadow: strength, shell radius, map shift (see setWorld / update)
    this.shadow = new THREE.Vector4(0, 1, 0, 0);
    // heap: x 1 - the cover, y the fair-weather cover, w 1 when the ground can be shaded by
    // the layer's own heaps (the volume's noise is there); the ground shader's uCloudHeap.
    this.heap = new THREE.Vector4(0, 0, 0, 0);
  }

  // The home world changed: its cloud map is fetched (decoded off the main thread).
  setWorld(world) {
    this.epoch++;
    const def = world.clouds || null, epoch = this.epoch;
    this.def = def;
    if (this.texture !== this.blank) { this.texture.dispose(); this.texture = this.blank; }
    this.uniforms.tCloudMap.value = this.blank;
    this.mesh.visible = false; this.shadow.x = 0; this.loading = !!def;
    if (!def) return;
    this.radius = world.radius + def.altitude;
    this.uniforms.uShellR.value = this.radius;
    const loader = new THREE.ImageBitmapLoader();
    loader.setOptions({ imageOrientation: 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    loader.load(import.meta.env.BASE_URL + def.map, (bitmap) => {
      if (epoch !== this.epoch) { bitmap.close?.(); return; }
      const t = new THREE.Texture(bitmap);
      t.flipY = false; t.format = THREE.RedFormat; t.colorSpace = THREE.NoColorSpace;
      t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping;
      t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true;
      t.needsUpdate = true; this.renderer.initTexture(t);
      this.texture = t; this.uniforms.tCloudMap.value = t; this.loading = false;
    }, undefined, () => { this.loading = false; });
  }

  // cam: the camera (planet-fixed, m). Returns how far the camera must be able to see for
  // the layer to reach its horizon (0: nothing to draw).
  // volume: the cloud volume (cloudVolume.js), whose clouds this shell shows from far off.
  update(cam, worldRadius, volume) {
    const on = !!this.def && this.enabled && this.texture !== this.blank;
    const v = this.def?.volume, match = !!(v && volume && volume.noise && volume.base != null);
    if (match) {
      // (the shell stands where the volume's masses are widest: a third of the way up them. With
      // a field each vertex stands over its own place, and this is only the mean, for the ground's
      // own shadow rule and for how far the layer reaches)
      // (the volume's looks round the traveller, not its march's bounds: those are every texel's, and wider)
      const vb = volume.shellBase ?? volume.base, vt = volume.shellTop ?? volume.top;
      this.radius = worldRadius + vb + 0.3 * Math.max(500, (vt ?? 0) - vb || (v.thick ?? 3000));
      this.uniforms.uShellR.value = this.radius;
      this.uniforms.tCloudNoise.value = volume.noise;
      this.uniforms.uVol.value.set(1 / (v.scale ?? 5200), worldRadius / (v.scale ?? 5200) * 0.11, this.radius, SKY_UNIFORMS.uCloudRise.value[0]);
    } else this.uniforms.uVol.value.x = 0;
    if (!on || !match) this.heap.w = 0;
    this.mesh.visible = on;
    this.shadow.x = on && this.shadows !== false ? (this.def.shadow ?? 0.6) : 0;
    if (!on) return 0;
    const r = cam.length(), shift = this.def.lon0 === -180 ? 0.5 : 0;
    this.mesh.position.set(-cam.x, -cam.y, -cam.z);
    this.uniforms.uCloud.value.set(this.def.cover ?? 0.8, this.radius, shift, r < this.radius ? 1 : 0);
    this.uniforms.uFair.value = this.def.volume?.fair ?? 0;
    this.shadow.y = this.radius; this.shadow.z = shift;
    // (what the ground needs to be shaded by the heaps the layer shows: see heap below)
    this.heap.set(1 - (this.def.cover ?? 0.8), this.uniforms.uFair.value, 0, match && this.shadows !== false ? 1 : 0);
    return Math.sqrt(Math.max(0, r * r - worldRadius * worldRadius)) + Math.sqrt(this.radius * this.radius - worldRadius * worldRadius);
  }
}
