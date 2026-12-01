// The sky's review put right (docs/briefs/sky-review-fixes.md and its report), without a browser:
// one check for each mend, each with a fault that can be put back to see it fail.
//
//   node scripts/sky-review-test.mjs                  every check (seconds)
//   node scripts/sky-review-test.mjs --break <fault>  one fault put back:
//        twice     the trees' material compiled without OWN_CLOUD_SHADOW (the clouds' shade taken
//                  at the tree and again at the traveller's feet)
//        gust      the wind at the traveller's spot handed to every blade and wave as it comes
//        seafog    the sea fog's banks read in the map's coordinates and switched by the day's number
//        moments   a whole moment of the weather worked out every frame (for the strikes), and the
//                  snapshot's moment pushed out of the cache
//        base      thunder and the flash's light measured to the cloud's base, not the channel
//        landfoot  a stroke's foot on the weather's coarse land, not the drawn ground
//        switch    nothing of the shade reset on a world switch
//        ratehold  the saving cloud-shade-rate holding the middle window back a frame after its lattice stepped
//        earthsky  the probe's sky channel taken on a world with no field (Earth's sky light forced to 1)
//        cloudsoff the governor's 'clouds' step taking every cloud shadow away
//        noprobe   the sky system's probe slot a stand-in again
//        narrow    the storm cells' candidates listed one reach each way (cells that are there
//                  or not by the window they are asked through)
//        uponly    the shade atlas following the Sun's ray upward only (low cloud's shadow
//                  kilometres from its cloud)
//        nofoot    Earth's strokes without a foot (x, y, z nought, as they were)
//        height    the storm's hold on the picture at any height (above the storm, from orbit)
//        snap      the traveller's weather from the storm cells of the last snapshot's time
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runGlsl } from './lib/glslRun.mjs';
import { SNAP_STEP } from '../src/weather/sky/format.js';
import { readWxLand, latOf, lonOf } from '../src/weather/sky/land.js';
import { cellGeometry, cellRain, cellFootprint } from '../src/weather/sky/cellShape.js';
import { SkyField } from '../src/sky/skyField.js';
import haven from '../src/worlds/haven.js';
import earth from '../src/worlds/earth.js';
import * as THREE from 'three';
import { Weather } from '../src/weather/weather.js';
import { STORM, cloudOverhead } from '../src/weather/storm.js';
import { makeSkyAt } from '../src/weather/sky/format.js';
import { Bolt } from '../src/weather/bolt.js';
import { G } from '../src/render/globals.js';
import { skyShadeJS } from '../src/sky/skyGlsl.js';
import { SHADE, CloudShade, CLOUD_SHADE_UNIFORMS, CLOUD_WET_UNIFORMS, shadeStrength } from '../src/sky/cloudShade.js';
import { SkySystem, SKY_SAVINGS } from '../src/sky/skySystem.js';
import { SKY_UNIFORMS } from '../src/sky/skyGlsl.js';
import { FEATURE_STEPS } from '../src/perf/governor.js';
import moon from '../src/worlds/moon.js';
import { dateToJD } from '../src/core/ephemeris.js';
import { ENC } from '../src/weather/sky/format.js';
import { LIGHTING_PARS } from '../src/render/lightingGlsl.js';
import { treeDefines } from '../src/life/trees.js';
import { farForestDefines } from '../src/life/farForest.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BREAK = (() => { const i = process.argv.indexOf('--break'); return i > 0 ? process.argv[i + 1] : null; })();
let failed = false;
const check = (ok, text) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}`); if (!ok) failed = true; };
const note = (text) => console.log(`     ${text}`);

// ---- 1. a tree's sunlight does not hang on the shade at the traveller's feet -----------------
// directSun's own text (render/lightingGlsl.js), the part that decides: compiled with each
// material's own defines and run with the probe's value (uWeather.x) at 1 and in a cloud's shadow.
{
  const m = /vec3 directSun\(vec3 planetPos\) \{[\s\S]*?(#ifdef OWN_CLOUD_SHADOW[\s\S]*?#endif)\s*\}/.exec(LIGHTING_PARS);
  check(!!m, "directSun's cloud-shade branch is found in the lighting text");
  const sunOf = (defines, probe) => {
    const head = Object.keys(defines).map((k) => `#define ${k}\n`).join('');
    const src = `${head}uniform vec4 uWeather;\nuniform vec3 uSunIrradiance;\nvec3 sun(vec3 T, vec3 circ) {\n${m[1]}\n}`;
    return runGlsl(src, { uWeather: [probe, 1, 0, 0], uSunIrradiance: [1, 1, 1] }).fn.sun([0.8, 0.8, 0.8], [0.05, 0.05, 0.05])[0];
  };
  const drop = (d) => { if (BREAK !== 'twice') return d; const o = { ...d }; delete o.OWN_CLOUD_SHADOW; return o; };
  for (const [name, defines] of [['the near trees', drop(treeDefines())], ['the far forest', drop(farForestDefines(4))]]) {
    const lit = sunOf(defines, 1), shaded = sunOf(defines, 0.28);
    check(Math.abs(lit - shaded) < 1e-6, `${name}: the Sun on a tree is the same whether the traveller stands in a cloud's shadow or not (${lit.toFixed(3)} against ${shaded.toFixed(3)})`);
  }
  // (and the rule itself still dims what has no shade of its own: the figure, the leaves in the air)
  check(Math.abs(sunOf({}, 0.28) / sunOf({}, 1) - 0.28) < 1e-5, 'what has no shade of its own is still dimmed by the shade at the traveller');
}

// ---- Haven's own weather, as the game's field holds it (no renderer: the maps are bytes) ------
const wxland = readWxLand(fs.readFileSync(path.join(root, 'public/data/haven_wxland_1024.u8')), JSON.parse(fs.readFileSync(path.join(root, 'public/data/haven_peaks.json'), 'utf8')).peaks);
const fieldOf = (test = {}, cells = {}) => {
  const f = new SkyField(null);
  f.setWorld({ ...haven, weather: { ...haven.weather, test: { ...(haven.weather.test || {}), ...test }, cells: { ...(haven.weather.cells || {}), ...cells } } }, { preset: 'model', wxland });
  return f;
};
// the weather clock at an hour of the game's ?t= (CLAUDE.md, the two clocks)
const tOf = (hours) => (Date.parse(haven.scene.dateUTC) - Date.parse(haven.weather.epoch)) / 1000 + hours * 3600;
const R = haven.radius;

// ---- 2. the traveller's weather is of the storm that is drawn ---------------------------------
// The storm bookmark's afternoon: the hardest-raining cell, places along its track ahead of it.
{
  const field = fieldOf(BREAK === 'snap' ? { cellsAtSnap: true } : {});
  const tk = Math.floor(tOf(8.25) / SNAP_STEP) * SNAP_STEP;
  const cell = field.cells(tk + 60).sort((a, b) => b.rain - a.rain)[0];
  check(!!cell && cell.rain > 5, `a raining storm cell at the storm bookmark's hour (${cell ? cell.rain.toFixed(1) : 0} mm/h)`);
  const a = field.cells(tk + 1).find((c) => c.id === cell.id), b = field.cells(tk + 119).find((c) => c.id === cell.id);
  const dir = [b.x - a.x, b.y - a.y, b.z - a.z], dl = Math.hypot(...dir) || 1;
  const places = [];
  for (let s = -40; s <= 40; s++) { const d = (s * 150) / R / dl, q = [b.x + dir[0] * d, b.y + dir[1] * d, b.z + dir[2] * d], ql = Math.hypot(...q); places.push([q[0] / ql, q[1] / ql, q[2] / ql]); }
  const here = (q, t) => { const o = field.at({ lat: latOf(q), lon: lonOf(q) }, t); return { rain: o.rain, storm: o.storm, wind: o.wind }; };
  // (a) nothing steps when a snapshot's time is passed
  let jump = 0, jumpS = 0, jumpW = 0, slope = 0;
  for (const q of places) {
    const p0 = here(q, tk + 119.9), p1 = here(q, tk + 120.1), m0 = here(q, tk + 60), m1 = here(q, tk + 60.2);
    jump = Math.max(jump, Math.abs(p1.rain - p0.rain)); jumpS = Math.max(jumpS, Math.abs(p1.storm - p0.storm)); jumpW = Math.max(jumpW, Math.abs(p1.wind - p0.wind));
    slope = Math.max(slope, Math.abs(m1.rain - m0.rain));
  }
  check(jump < 0.5, `the rain at a place does not step as a snapshot's time is passed (at most ${jump.toFixed(2)} mm/h in 0.2 s there, ${slope.toFixed(2)} in mid-step)`);
  check(jumpS < 0.02 && jumpW < 0.5, `nor the storm's dark (${jumpS.toFixed(3)}) nor the wind (${jumpW.toFixed(2)} m/s)`);
  // (b) the rain at the eye is the drawn shaft's, the dark the drawn tower's: the list the sky
  // system draws from (field.cells(t)), through the call it draws by (cellGeometry(cell, R))
  let worstR = 0, worstS = 0, wet = 0;
  for (const t of [tk + 37.3, tk + 119.9, tk + 120.1]) {
    const geoms = field.cells(t).map((c) => cellGeometry(c, R));
    for (const q of places) {
      const o = field.at({ lat: latOf(q), lon: lonOf(q), h: 0 }, t);
      const pm = [q[0] * R, q[1] * R, q[2] * R], under = 0 < o.field.base ? o.field.rain : 0;
      let rain = 0, storm = 0;
      for (const G of geoms) { rain = Math.max(rain, cellRain(G, pm)); storm = Math.max(storm, cellFootprint(G, q)); }
      if (rain > 0) wet++;
      worstR = Math.max(worstR, Math.abs(o.rain + o.snow - under - rain)); worstS = Math.max(worstS, Math.abs(o.storm - storm));
    }
  }
  check(wet > 20 && worstR < 0.01, `the cells' rain at a place is the drawn shaft's (${wet} wet places, at most ${worstR.toFixed(3)} mm/h apart)`);
  check(worstS < 1e-3, `the storm's dark at a place is the drawn tower's footprint (at most ${worstS.toFixed(4)} apart)`);
}

// ---- 3. the storm holds the picture only from under it ----------------------------------------
{
  const field = fieldOf();
  const t = tOf(8.25), cell = field.cells(t).sort((a, b) => b.rain - a.rain)[0];
  const SUN = new THREE.Vector3(0.3, 0.2, 0.93).normalize();
  // the Weather the game runs, at a height over the storm cell's middle
  const stormAt = (alt, world = haven, frame = null) => {
    const wx = new Weather(); wx.setWorld(world); wx.quiet = true; wx.overAll = BREAK === 'height';
    const rig = { pos: new THREE.Vector3(cell.x, cell.y, cell.z).multiplyScalar(world.radius + alt) };
    const here = field.at([rig.pos.x, rig.pos.y, rig.pos.z], t, makeSkyAt());
    wx.update(rig, 1 / 30, SUN, 180, 1, frame || { t, tPrev: null, field, here, cells: [], strikes: [], world, R: world.radius, noClouds: false });
    return { light: STORM.light, grade: STORM.grade, overcast: STORM.overcast, sun: wx.sunShade, top: here.top, base: here.base };
  };
  const under = stormAt(cell.base - 400), top = under.top;
  check(under.light < 0.3 && under.grade > 0.5, `under the storm the picture is held (light ${under.light.toFixed(2)}, grade ${under.grade.toFixed(2)}; base ${Math.round(under.base)} m, top ${Math.round(top)} m)`);
  for (const [name, alt] of [['2 km above its top', top + 2000], ['from orbit, 400 km up', 400000]]) {
    const s = stormAt(alt);
    check(s.light > 0.999 && s.grade < 1e-3 && s.overcast < 1e-3 && s.sun > 0.999, `${name}: nothing of it (light ${s.light.toFixed(2)}, grade ${s.grade.toFixed(2)}, overcast ${s.overcast.toFixed(2)}, the figure's Sun ${s.sun.toFixed(2)})`);
  }
  // (no step on the way up: the hold lets go smoothly through the cloud)
  let step = 0, last = null;
  for (let alt = 0; alt <= top + 1500; alt += 50) { const s = stormAt(alt); if (last != null) step = Math.max(step, Math.abs(s.light - last)); last = s.light; }
  check(step < 0.08, `climbing through it, the hold lets go without a step (at most ${step.toFixed(3)} of the light in 50 m)`);
  // Earth (its day's maps): a full overcast in rain under a 9 km top, made up
  const earthAt = (alt) => {
    const wx = new Weather(); wx.setWorld(earth); wx.quiet = true; wx.overAll = BREAK === 'height';
    const map = (v) => ({ data: new Uint8Array(4).fill(v), w: 2, h: 2 });
    wx.maps = { cloud: map(255), rain: map(150), tops: map(144) };     // cover 1, 4.7 mm/h, tops at 9 km
    wx.update({ pos: new THREE.Vector3(0.6, 0.5, 0.62).normalize().multiplyScalar(earth.radius + alt) }, 1 / 30, SUN, 180, 1, null);
    return { light: STORM.light, grade: STORM.grade };
  };
  const eu = earthAt(500), ea = earthAt(11000), eo = earthAt(400000);
  check(eu.light < 0.5 && ea.light > 0.999 && eo.light > 0.999 && eo.grade < 1e-3, `Earth: held under a rain deck (light ${eu.light.toFixed(2)}), not above its top (${ea.light.toFixed(2)}) nor from orbit (${eo.light.toFixed(2)}, grade ${eo.grade.toFixed(2)})`);
  check(cloudOverhead(100, 1500, 9000) === 1 && cloudOverhead(9000, 1500, 9000) === 0, 'the rule: all of the cloud from under its base, none from its top');
}

// ---- 4. Earth's strokes are drawn: each has a foot on the ground -----------------------------
{
  const map = (v) => ({ data: new Uint8Array(4).fill(v), w: 2, h: 2 });
  const GROUND = 640, AGL = 30;
  const run = (force) => {
    const wx = new Weather(); wx.setWorld(earth); wx.forceFlash = force;
    if (BREAK === 'nofoot') wx._footOf = (pos, h1) => ({ x: 0, y: 0, z: 0, h0: 0, h1 });
    wx.maps = { cloud: map(255), rain: map(240), tops: map(160) };     // a cloudburst under 10 km tops: it strikes
    const rig = { pos: new THREE.Vector3(0.6, 0.5, 0.62).normalize().multiplyScalar(earth.radius + GROUND + AGL), agl: AGL };
    const b = new Bolt(G);
    let strokes = 0, bad = 0, footOff = 0, topLow = Infinity, drawn = 0;
    for (let i = 0; i < (force ? 2 : 1800); i++) {
      wx.update(rig, 1 / 30, new THREE.Vector3(0.3, 0.2, 0.93).normalize(), 180, 1, null);
      const f = wx.flash, was = b.slots.map((q) => q.flash);
      b.update(wx, rig.agl, 1);
      if (!f || !f.ground || was.includes(f)) continue;
      strokes++;
      const k = b.slots.findIndex((q) => q.flash === f), a = b.slots[k].anchor, n = b.slots[k].pieces, o = k * (b.pos.length / b.slots.length);
      for (let j = 0; j < n * 12; j++) if (!Number.isFinite(b.pos[o + j]) || !Number.isFinite(b.to[o + j])) bad++;
      if (!a.every(Number.isFinite)) bad++;
      footOff = Math.max(footOff, Math.abs(Math.hypot(a[0], a[1], a[2]) - (earth.radius + GROUND)));
      topLow = Math.min(topLow, f.h1 - f.h0);
      if (b.mesh.visible) drawn++;
    }
    return { strokes, bad, footOff, topLow, drawn };
  };
  const play = run(false), shot = run(true);
  check(play.strokes >= 3 && play.bad === 0, `Earth in a cloudburst: ${play.strokes} strokes to the ground in a minute, no vertex of them not a number (${play.bad})`);
  check(play.footOff < 150 && play.topLow >= 200 && play.drawn === play.strokes, `each stands on the ground under the traveller (${play.footOff.toFixed(0)} m off at most), at least ${play.topLow.toFixed(0)} m tall, and is drawn`);
  check(shot.strokes >= 1 && shot.bad === 0 && shot.footOff < 150 && shot.drawn === shot.strokes, `a picture's stroke (debug=flash) the same (${shot.bad} bad, ${shot.footOff.toFixed(0)} m off)`);
}

// ---- 5. a low deck's shadow lies under the deck, along the Sun's ray ---------------------------
// The atlas's own rule (skyShade, its JS twin: sky-system-test holds the GLSL to it) at texels on
// the atlas's sphere, against the cloud a place on the ground has between it and the Sun: a deck
// 4 km across with its base at 800 m, the Sun 25 degrees up.
{
  const C = [1, 0, 0], E = [0, 1, 0], DISC = 2000, BASE = 800, THICK = 300, el = 25 * Math.PI / 180;
  const toSun = [Math.sin(el), Math.cos(el), 0];
  const dirOfUv = (uv) => { const lon = uv[0] * 2 * Math.PI, pol = uv[1] * Math.PI; return [Math.sin(pol) * Math.cos(lon), Math.sin(pol) * Math.sin(lon), Math.cos(pol)]; };
  const inDeck = (d) => Math.acos(Math.min(1, d[0] * C[0] + d[1] * C[1] + d[2] * C[2])) * R;
  const maps = {
    A: { sample: (uv) => [0, inDeck(dirOfUv(uv)) < DISC ? 1 : 0, BASE / ENC.BASE_STEP / 255, THICK / ENC.THICK_STEP / 255] },
    B: { sample: () => [0, 0, 0, 0] },
  };
  const noise = { sample: () => [0.5, 0.5, 0.5, 0.5] };
  const u = { uSkyLow: [1 / 5200, R, 0.85, 1], uCloudSteer: [0, 0, 0, 1], uCloudRise: [0, 0, 1] };
  // where a ray from g toward the Sun is at the radius rr
  const along = (g, rr) => { const b = g[0] * toSun[0] + g[1] * toSun[1] + g[2] * toSun[2], c = g[0] * g[0] + g[1] * g[1] + g[2] * g[2] - rr * rr, t = -b + Math.sqrt(b * b - c); return [g[0] + toSun[0] * t, g[1] + toSun[1] * t, g[2] + toSun[2] * t]; };
  let wrong = 0, shaded = 0, n = 0, lo = Infinity, hi = -Infinity;
  for (let x = -9000; x <= 9000; x += 100) {
    const g0 = [C[0] + E[0] * x / R, C[1] + E[1] * x / R, C[2] + E[2] * x / R], gl = Math.hypot(...g0), g = g0.map((v) => v / gl * R);
    const q = along(g, R + BASE + 0.35 * THICK), dq = inDeck(q.map((v) => v / Math.hypot(...q)));
    if (Math.abs(dq - DISC) < 150) continue;                // (the deck's very edge)
    const truth = dq < DISC, P = along(g, R + SHADE.REF);
    const got = skyShadeJS(maps, noise, u, P, toSun, { upOnly: BREAK === 'uponly' })[0] > 0.5;
    n++; if (got !== truth) wrong++; if (got) { shaded++; lo = Math.min(lo, x); hi = Math.max(hi, x); }
  }
  const where = -(BASE + 0.35 * THICK) / Math.tan(el);
  check(n > 150 && shaded > 30 && wrong === 0, `${n} places on the ground under a deck at ${BASE} m: each is shaded exactly when the deck is between it and the Sun (${wrong} wrong; the shadow from ${lo} to ${hi} m, its middle due at ${where.toFixed(0)} m)`);
}

// ---- 6. a storm cell is there from its birth to its end, whatever window it is asked through --
{
  const p = fieldOf({}, BREAK === 'narrow' ? { narrow: true } : {}).producer;
  const ids = (rec) => { const o = new Set(); for (let i = 0; i < rec.length; i += 16) o.add(rec[i]); return o; };
  let asked = 0, differ = 0, cellsSeen = 0;
  for (let day = 0; day < 4; day++) {
    const a = tOf(day * 24), W = ids(p.records(a - 6 * 3600, a + 30 * 3600));
    for (let t = a; t < a + 24 * 3600; t += 600) {
      const N = p.records(t, t), n = ids(N); asked++;
      let lo = Infinity, hi = -Infinity, bad = 0;
      for (const id of n) { const k = id % 1048576; lo = Math.min(lo, k); hi = Math.max(hi, k); if (!W.has(id)) bad++; }
      for (const id of W) { const k = id % 1048576; if (k >= lo && k <= hi && !n.has(id)) bad++; }
      if (bad) differ++;
      cellsSeen = Math.max(cellsSeen, n.size);
    }
  }
  check(cellsSeen > 0 && differ === 0, `the cells of ${asked} moments over four days are the cells a day-wide window has for the same slots (${differ} moments differ)`);
  // and so none is first seen grown, or goes before its end: the storm afternoon, minute by minute
  const seen = new Map(); let late = 0, early = 0;
  const t0 = tOf(5), t1 = tOf(12);
  for (let t = t0; t <= t1; t += 60) {
    const now = new Set();
    for (const c of p.cells(t)) { now.add(c.id); if (!seen.has(c.id)) { seen.set(c.id, c); if (t > t0 && c.age > 61) late++; } }
    for (const [id, c] of seen) if (!now.has(id) && !c.gone) { c.gone = t; if (t < c.end - 1) early++; }
  }
  check(seen.size >= 3 && late === 0 && early === 0, `${seen.size} cells of the storm afternoon: none first seen grown (${late}), none gone before its end (${early})`);
}

// ---- the game's own sky system, built here: every part the real one but the cloud shell (its
// map is an image), and a renderer that only keeps count ---------------------------------------
const drawnLog = [];
const counting = {
  autoClear: true, vp: [0, 0, 1, 1],
  getRenderTarget: () => null, setRenderTarget() {}, getViewport(v) { return v; }, getScissor(v) { return v; }, getScissorTest: () => false,
  setScissorTest() {}, setScissor() {}, clear() {}, setViewport(x, y, w, h) { this.vp = [x, y, w, h]; },
  render(mesh) { drawnLog.push(mesh.material?.name || this.vp.join(',')); },
  readRenderTargetPixels() {}, readRenderTargetPixelsAsync: () => new Promise(() => {}),
};
function realSky() {
  const shared = { uCloud: { value: null }, tClouds: { value: null }, uCloudHeap: { value: new THREE.Vector4() }, uCloudVol: { value: new THREE.Vector4() }, tCloudNoise: { value: null }, uWind: { value: new THREE.Vector4() } };
  const clouds = { mesh: new THREE.Object3D(), shadow: new THREE.Vector4(), heap: new THREE.Vector4(0.55, 0.44, 0, 1), texture: null, loading: false, shadows: true, uniforms: { uNearFade: { value: 0 }, tCloudNoise: { value: null } }, setWorld() {}, update() { this.shadow.set(this.shadows !== false ? 0.85 : 0, R + 2500, 0, 0); return 1e5; } };
  const sky = new SkySystem({ renderer: null, terrain: { shared, textures: { white: { name: 'white' } } }, parts: { clouds } });
  if (BREAK === 'noprobe') sky.probe = { pending: false, value: null, saving() {}, render() {}, partOut() {} };
  return sky;
}
const SUN5 = new THREE.Vector3(0.3, 0.5, 0.81).normalize();
const la0 = -48.5 * Math.PI / 180, lo0 = 49 * Math.PI / 180;
const posAt = (east, rr = R) => new THREE.Vector3(Math.cos(la0) * Math.cos(lo0 + east / (rr * Math.cos(la0))), Math.cos(la0) * Math.sin(lo0 + east / (rr * Math.cos(la0))), Math.sin(la0)).multiplyScalar(rr + 1500);
const rigAt = (east, world = haven) => ({ pos: posAt(east, world.radius), agl: 100, world, onFoot: false, mode: 'fly' });
// a live field, as SkyField leaves the shared uniforms once its maps are shown
const fieldLive = (on) => { SKY_UNIFORMS.uSkyLow.value[1] = R; SKY_UNIFORMS.uSkyLow.value[2] = 0.85; SKY_UNIFORMS.uSkyLow.value[3] = on ? 1 : 0; SKY_UNIFORMS.tWxB.value = on ? { name: 'B' } : null; };

// ---- 7. nothing of the shade is carried to another world ----------------------------------------
{
  if (BREAK === 'switch') CloudShade.prototype.setWorld = function () {};
  const sky = realSky(), cs = sky.treeShade, frame = { R, rate: 1, shotMode: false, world: haven, noClouds: false };
  sky.setWorld(haven, null); fieldLive(true); sky.clouds.update();
  for (let k = 0; k < 20; k++) cs.render(counting, rigAt(0), SUN5, true, frame);
  cs.probe.value = { sun: 0.3, sky: 0.5 }; cs.probe.values = [cs.probe.value];
  const before = { wet: CLOUD_WET_UNIFORMS.uCloudWet.value, w: CLOUD_SHADE_UNIFORMS.uShadeSun.value.w, whole: cs.whole };
  check(before.wet === 1 && before.w > 0 && before.whole === false, `on Haven with rain about: the ground reads the field's wet map (${before.wet}), the atlas casts (${before.w}), its world window is in strips`);
  sky.setWorld(moon, null);          // (the hand-over: App.switchWorld -> SkySystem.setWorld)
  const after = { wet: CLOUD_WET_UNIFORMS.uCloudWet.value, tex: CLOUD_WET_UNIFORMS.tCloudWet.value, w: CLOUD_SHADE_UNIFORMS.uShadeSun.value.w, whole: cs.whole, cleared: cs.cleared, probe: cs.probe.value };
  check(after.wet === 0 && after.tex == null && after.w === 0, `after the switch to the Moon the ground reads no wet map (${after.wet}) and no shade (${after.w})`);
  check(after.whole === true && after.cleared === false && after.probe == null, `and the atlas begins again: its world window whole (${after.whole}), cleared first (${!after.cleared}), the probe's eased value gone (${after.probe == null})`);
  sky.clouds.shadow.set(0, 0, 0, 0);
  cs.render(counting, rigAt(0, moon), SUN5, true, { R: moon.radius, rate: 1, world: moon, noClouds: false });
  check(CLOUD_WET_UNIFORMS.uCloudWet.value === 0 && CLOUD_SHADE_UNIFORMS.uShadeSun.value.w === 0, 'a frame on the Moon leaves both at nought');
  fieldLive(false);
}

// ---- 8. the saving cloud-shade-rate never leaves the middle window a lattice step behind -------
{
  const sky = realSky(), cs = sky.treeShade, frame = { R, rate: 1, shotMode: false, world: haven, noClouds: false };
  if (BREAK === 'ratehold') cs.faults.rateHolds = true;
  sky.setWorld(haven, null); fieldLive(true); sky.clouds.update();
  cs.saving('cloud-shade-rate', true);
  let behind = 0, drawn = 0;
  for (let k = 0; k < 400; k++) {
    cs.render(counting, rigAt(60 * k), SUN5, true, frame);         // (60 m a frame: a middle texel every 3.7 frames)
    if (cs.midDrawn !== cs.midRead) behind++;
    if (cs.drew & 2) drawn++;
  }
  check(behind === 0, `flying 60 m a frame with the saving on: the middle window is never read by a lattice it was not drawn for (${behind} frames of 400 behind)`);
  let still = 0; for (let k = 0; k < 240; k++) { cs.render(counting, rigAt(24000), SUN5, true, frame); if (cs.drew & 2) still++; }
  cs.saving('cloud-shade-rate', false);
  let full = 0; for (let k = 0; k < 240; k++) { cs.render(counting, rigAt(24000), SUN5, true, frame); if (cs.drew & 2) full++; }
  check(still > 0 && still <= full / 2 + 2, `and it still saves: standing, the middle window is drawn ${still} times in 240 frames with it, ${full} without`);
  fieldLive(false);
}

// ---- 9. the wiring, on the real parts -----------------------------------------------------------
{
  const sky = realSky(), cs = sky.treeShade;
  sky.setWorld(haven, null);
  check(sky.probe === cs.probe, "the sky system's probe is the shade map's own (it was a stand-in that never had a value)");
  // every sky step of the governor's ladder is a saving the sky knows, is built, and can be pulled and put back
  const app = { sky }, skyIds = Object.keys(SKY_SAVINGS);
  // (the powers' marks on the clouds, sky/powerSky.js: built with the powers, its step on the ladder
  // is the governor's to add - docs/briefs/powers-sky-report.md. Until it is there it is pulled and
  // put back through the sky's own setter.)
  const AWAITING = new Set(['power-sky']);
  let thrown = '', unbuilt = [];
  for (const id of skyIds) {
    let f = FEATURE_STEPS.find((x) => x.id === id);
    if (!f && AWAITING.has(id)) f = { apply: (a, off) => a.sky.setSaving(id, off) };
    if (!f) { thrown += ` ${id}: no step`; continue; }
    try { f.apply(app, true); f.apply(app, false); } catch (e) { thrown += ` ${id}: ${e.message}`; }
    if (id !== 'cloud-far' && !sky.hasSaving(id)) unbuilt.push(id);          // (cloud-far is the shell's, stood in here)
  }
  check(!thrown && unbuilt.length === 0, `each of the sky's ${skyIds.length} savings has a step on the governor's ladder, is built, and is pulled and put back without a throw (${thrown || 'none thrown'}${unbuilt.length ? '; not built: ' + unbuilt : ''})`);
  check(FEATURE_STEPS.some((f) => f.id === 'bolt-glow') && sky.hasSaving('bolt-glow'), "the strokes' saving (bolt-glow) is on the ladder and answers");
  sky.bolt.mesh.visible = true; const liveDrawn = sky.live('bolt-glow'); sky.bolt.mesh.visible = false;
  check(liveDrawn && !sky.live('bolt-glow'), 'and is live while a stroke is drawn, not otherwise');
  // every cloud left out of the benchmark: the shells, the fog, the lenses and the shade with the rest
  sky.partOut('clouds-all', true);
  const out = [sky.upper.off, sky.fog.off, sky.lenses.off, cs.out];
  sky.partOut('clouds-all', false);
  const back = [sky.upper.off, sky.fog.off, sky.lenses.off, cs.out];
  check(out.every((x) => x === true) && back.every((x) => !x), `'all the clouds' out takes the mid and high shells, the fog, the lenses and the shade (${out.join(', ')}) and puts them back (${back.join(', ')})`);
  // the probe's third texel is the lander's
  fieldLive(true); CLOUD_SHADE_UNIFORMS.uShadeSun.value.w = 0.85;
  const rig = rigAt(0), lander = rig.pos.clone().add(new THREE.Vector3(40, -25, 10));
  sky.probe.render?.({ renderer: counting, rig, sky: { shotMode: false }, lander });
  const at = sky.probe.at || [];
  check(at.length >= 3 && Math.abs(at[2].x - 40) < 1e-3 && Math.abs(at[2].y + 25) < 1e-3 && (at[2].x !== at[0].x), "the probe's third texel is the lander's place, not the traveller's again");
  check(/lander: this\.lander\?\.position/.test(fs.readFileSync(path.join(root, 'src/app.js'), 'utf8')), 'and the app hands the lander to the sky before the scene');
  CLOUD_SHADE_UNIFORMS.uShadeSun.value.w = 0; fieldLive(false);
  // the atlas's strength: the field's own where there is one, the map's without, none with the shade out
  check(shadeStrength({ mapStrength: 0, fieldLive: true, fieldStrength: 0.85 }) === 0.85 && shadeStrength({ mapStrength: 0.6, fieldLive: false }) === 0.6 && shadeStrength({ mapStrength: 0.85, fieldLive: true, fieldStrength: 0.85, off: true }) === 0 && shadeStrength({ mapStrength: 0.85, noClouds: true }) === 0,
    'with a live field the shadows are cast with no cloud map loaded; without a field by the map; none with the shade left out or under debug=noclouds');
}

// ---- 10. the sky's light on Earth is the weather's; the probe's only where the atlas has it ----
{
  const sky = realSky();
  if (BREAK === 'earthsky') sky._probeSky = () => true;
  const wx = sky.weather;
  wx.update = function () { this.own = true; this.wind.set(0, 0, 1); this.windSpeed = 9; this.sunShade = 0.3; this.skyShade = 0.4; this.wet = 0; this.veil = 0; this.rain = this.snow = 0; this.flashLight.set(0, 0, 0); this.flashes.length = 0; };
  const step = (world, live) => {
    sky.setWorld(world, null); fieldLive(live);
    sky.fieldWanted = false;
    sky.probe.value = { sun: 0.5, sky: 1 };
    const rig = { ...rigAt(0, world), east: [0, 1, 0], camera: { fov: 48 }, throttle: 0 };
    sky.weatherStep({ now: 1000, dt: 1 / 30, jd: dateToJD(Date.parse(world.scene?.dateUTC || '2024-09-22T17:00:00Z')), timeRate: 1, paused: false, rig, day: 265, sunE: 1, viewW: 880, viewH: 412, bench: false, transfer: null, audio: null });
    return [G.uWeather.value.x, G.uWeather.value.y];
  };
  const e = step(earth, false), h = step(haven, true);
  check(Math.abs(e[0] - 0.5) < 1e-6 && Math.abs(e[1] - 0.4) < 1e-6, `Earth under an overcast: the Sun on the figure from the probe (${e[0].toFixed(2)}), the sky's light the weather's own (${e[1].toFixed(2)}, not the atlas's constant 1)`);
  check(Math.abs(h[1] - 1) < 1e-6, `Haven, whose atlas has the sky's light: the probe's (${h[1].toFixed(2)})`);
  fieldLive(false);
}

// ---- 11. the governor's 'clouds' step thins: the broad shade stays ------------------------------
{
  if (BREAK === 'cloudsoff') { const sv = CloudShade.prototype.saving; CloudShade.prototype.saving = function (id, off) { if (id === 'clouds') this.partOut('cloud-shade', off); else sv.call(this, id, off); }; }
  const sky = realSky(), cs = sky.treeShade, frame = { R, rate: 1, shotMode: false, world: haven, noClouds: false };
  sky.setWorld(haven, null); fieldLive(true); sky.clouds.update();
  const stepOf = FEATURE_STEPS.find((f) => f.id === 'clouds');
  stepOf.apply({ sky }, true);
  for (let k = 0; k < 3; k++) cs.render(counting, rigAt(0), SUN5, true, frame);
  const w = CLOUD_SHADE_UNIFORMS.uShadeSun.value.w, heaps = cs.material.uniforms.uShadeLayer.value.y;
  check(w > 0 && heaps === 0 && sky.clouds.shadows !== false, `with the step taken the atlas still casts (strength ${w}): only the heaps' own shadows are left out (${heaps})`);
  stepOf.apply({ sky }, false);
  cs.render(counting, rigAt(0), SUN5, true, frame);
  check(cs.material.uniforms.uShadeLayer.value.y === 1, 'and put back, the heaps cast again');
  // the rule: a sheet's shade is the same with and without the heaps; a heap's own is gone
  const deck = { A: { sample: () => [0, 1, 800 / ENC.BASE_STEP / 255, 300 / ENC.THICK_STEP / 255] }, B: { sample: () => [0, 0, 0, 0] } };
  const heap = { A: { sample: () => [1, 0, 800 / ENC.BASE_STEP / 255, 0] }, B: { sample: () => [0, 0, 0, 0] } };
  const noise = { sample: () => [1, 1, 1, 1] }, u = { uSkyLow: [1 / 5200, R, 0.85, 1], uCloudSteer: [0, 0, 0, 1], uCloudRise: [0, 0, 1] };
  const P = [R + SHADE.REF, 0, 0], sunUp = [0.6, 0.8, 0];
  const d1 = skyShadeJS(deck, noise, u, P, sunUp)[0], d0 = skyShadeJS(deck, noise, u, P, sunUp, { heaps: false })[0];
  const h1 = skyShadeJS(heap, noise, u, P, sunUp)[0], h0 = skyShadeJS(heap, noise, u, P, sunUp, { heaps: false })[0];
  check(d1 === 1 && d0 === 1 && h0 === 0, `a deck's shade stays whole (${d1} -> ${d0}); a heap's own goes (${h1.toFixed(2)} -> ${h0})`);
  fieldLive(false);
}

// ---- 12. thunder comes from the stroke's channel, and the stroke ends on the drawn ground -------
{
  const GROUND = 300, BASE = 1800, DRAWN = 140;          // (the field's land there, the cloud's base, the drawn ground)
  const c0 = [Math.cos(la0) * Math.cos(lo0), Math.cos(la0) * Math.sin(lo0), Math.sin(la0)], east = [-Math.sin(lo0), Math.cos(lo0), 0];
  const strikeAt = (m) => { const d = [c0[0] + east[0] * m / R, c0[1] + east[1] * m / R, c0[2] + east[2] * m / R], l = Math.hypot(...d); return { x: d[0] / l, y: d[1] / l, z: d[2] / l, h0: GROUND, h1: BASE, ground: true, power: 1, seed: 123456789, t: 1000 }; };
  const run = (m) => {
    const wx = new Weather(); wx.setWorld(haven);
    if (BREAK === 'base') wx.baseOnly = true;
    wx.land = () => ({ height: () => DRAWN });
    if (BREAK === 'landfoot') wx.fieldGround = true;
    const rig = { pos: new THREE.Vector3(c0[0], c0[1], c0[2]).multiplyScalar(R + DRAWN + 2), agl: 2 };
    const here = makeSkyAt();
    wx.update(rig, 1 / 30, SUN5, 180, 1, { t: 1000.01, tPrev: 999.98, field: { on: true, strikes: () => [] }, here, cells: [], strikes: [strikeAt(m)], world: haven, R, noClouds: false });
    const th = wx.thunder[0], f = wx.flashes[0];
    return { delay: th ? th.at - wx.time : NaN, dist: f ? f.dist : NaN, foot: f ? f.h0 : NaN };
  };
  const a = run(500), b = run(3000);
  // (worked out here on its own: the channel is upright, so from the ground beside it the nearest point is its foot)
  const due = (m) => m / 343;
  check(Math.abs(a.delay - due(500)) < 0.15 && Math.abs(b.delay - due(3000)) < 0.15, `a stroke 500 m off is heard after ${a.delay.toFixed(2)} s (${due(500).toFixed(2)} s by its distance; it was 3.8 s to the cloud's base), one 3 km off after ${b.delay.toFixed(2)} s (${due(3000).toFixed(2)})`);
  check(Math.abs(a.dist - 500) < 20, `and its light on the land falls off from the channel (${a.dist.toFixed(0)} m), not from the base`);
  check(a.foot === DRAWN, `the stroke ends on the drawn ground (${a.foot} m above the sea; the field's land there says ${GROUND})`);
  // the ribbon is anchored there
  const wx = new Weather(); wx.setWorld(haven); wx.land = () => ({ height: () => DRAWN }); if (BREAK === 'landfoot') wx.fieldGround = true;
  const rig = { pos: new THREE.Vector3(c0[0], c0[1], c0[2]).multiplyScalar(R + DRAWN + 2), agl: 2 };
  wx.update(rig, 1 / 30, SUN5, 180, 1, { t: 1000.01, tPrev: 999.98, field: { on: true, strikes: () => [] }, here: makeSkyAt(), cells: [], strikes: [strikeAt(800)], world: haven, R, noClouds: false });
  const bolt = new Bolt(G); bolt.update(wx, 2, 1);
  const an = bolt.slots.find((q) => q.flash)?.anchor;
  check(!!an && Math.abs(Math.hypot(...an) - (R + DRAWN)) < 1, `and its ribbon stands on it (${an ? (Math.hypot(...an) - R).toFixed(0) : '?'} m)`);
}

// ---- 13. a frame of play does not work a whole moment of the weather out ----------------------
{
  const field = fieldOf(BREAK === 'moments' ? { momentEveryFrame: true } : {}), p = field.producer;
  const place = [posAt(0).x, posAt(0).y, posAt(0).z], out = makeSkyAt();
  let t = tOf(8.25) + 7, prev = t - 1 / 30;
  for (let k = 0; k < 90; k++) { field.at(place, t, out); field.cells(t); field.anvils(t); p.strikes(prev, t); prev = t; t += 1 / 30; }       // (warm)
  const before = p.momentsMade, FRAMES = 600;
  for (let k = 0; k < FRAMES; k++) { field.at(place, t, out); field.cells(t); field.anvils(t); p.strikes(prev, t); prev = t; t += 1 / 30; }
  const made = p.momentsMade - before;
  check(made <= FRAMES / 60 + 4, `${FRAMES} frames of play (at(), the cells, the anvils, the strikes): ${made} moments of the weather worked out (one every two seconds for the lists; it was one a frame and more)`);
}

// ---- 14. the sea fog has no seam at longitude 0 ------------------------------------------------
{
  const p = fieldOf(BREAK === 'seafog' ? { seaFogByDay: true } : {}).producer, { cWidth: CW, cHeight: CH } = p.layout;
  let worst = 0, seen = 0, at = '';
  for (let day = 0; day < 4; day++) for (const hour of [0, 6, 12, 18]) {
    const s = p.snapshot(tOf(day * 24 + hour));
    let seam = 0, inner = 0, n = 0;
    for (let j = 0; j < CH; j++) {
      const a = s.C[(j * CW + CW - 1) * 2], b = s.C[(j * CW) * 2], c = s.C[(j * CW + 1) * 2], d = s.C[(j * CW + CW - 2) * 2];
      if (a || b) { n++; seam += Math.abs(a - b); inner += 0.5 * (Math.abs(b - c) + Math.abs(a - d)); }
    }
    if (n < 6) continue;
    seen++;
    const ratio = (seam / n) / (inner / n + 1);
    if (ratio > worst) { worst = ratio; at = `day ${day} + ${hour} h: ${(seam / n).toFixed(1)} bytes across the meridian, ${(inner / n).toFixed(1)} between the texels beside it`; }
  }
  check(seen >= 2 && worst < 2, `fog on the meridian at ${seen} of 16 moments: its top steps no more across longitude 0 than between neighbours anywhere (worst: ${at})`);
}

// ---- 15. a gust front at the traveller does not turn every blade and wave in view at once -----
{
  const sky = realSky(); if (BREAK === 'gust') sky.windAtOnce = true;
  const wx = sky.weather; let blow = 4, dirE = 1;
  wx.update = function () { this.own = true; this.takesStrikes = true; this.wind.set(0, dirE, 0); this.windSpeed = blow; this.sunShade = this.skyShade = 1; this.wet = 0; this.veil = 0; this.rain = this.snow = 0; this.flashLight.set(0, 0, 0); this.flashes.length = 0; };
  sky.setWorld(haven, null); sky.fieldWanted = false;
  sky.field = { on: true, busy: false, update() {}, at: (p, t, out) => out, cells: () => [], strikes: () => [], anvils: () => [], setWorld() {} }; sky.frame.field = sky.field;
  const uW = sky.shared.uWind.value, rig = { ...rigAt(0), east: [0, 1, 0], camera: { fov: 48 }, throttle: 1 };
  const jd0 = dateToJD(Date.parse(haven.scene.dateUTC));
  const frame = (k) => sky.weatherStep({ now: 1000 + k * 33, dt: 1 / 30, jd: jd0 + k / 30 / 86400, timeRate: 1, paused: false, rig, day: 265, sunE: 1, viewW: 880, viewH: 412, bench: false, transfer: null, audio: null });
  for (let k = 0; k < 30; k++) frame(k);
  const first = uW.w;
  blow = 17; dirE = -1;                                        // (the front arrives: 4 -> 17 m/s, from the other side)
  let step = 0, prev = uW.w, after10 = 0;
  for (let k = 30; k < 30 + 600; k++) { const sp = frame(k); step = Math.max(step, Math.abs(uW.w - prev)); prev = uW.w; if (k === 30 + 300) after10 = uW.w; void sp; }
  check(Math.abs(first - 4) < 0.01 && step < 0.5 && after10 > 14 && Math.abs(uW.w - 17) < 0.2 && uW.y < -0.99, `a front takes the traveller's wind from 4 to 17 m/s in a frame: the wind on the grass and the waves follows at ${step.toFixed(2)} m/s a frame at most, ${after10.toFixed(1)} after ten seconds, ${uW.w.toFixed(1)} at last`);
}

console.log(failed ? 'FAILED' : 'all passed');
process.exit(failed ? 1 : 0);
