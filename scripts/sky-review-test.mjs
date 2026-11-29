// The sky's review put right (docs/briefs/sky-review-fixes.md and its report), without a browser:
// one check for each mend, each with a fault that can be put back to see it fail.
//
//   node scripts/sky-review-test.mjs                  every check (seconds)
//   node scripts/sky-review-test.mjs --break <fault>  one fault put back:
//        twice     the trees' material compiled without OWN_CLOUD_SHADOW (the clouds' shade taken
//                  at the tree and again at the traveller's feet)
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
import { SHADE } from '../src/sky/cloudShade.js';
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
const fieldOf = (test = {}) => {
  const f = new SkyField(null);
  f.setWorld({ ...haven, weather: { ...haven.weather, test: { ...(haven.weather.test || {}), ...test } } }, { preset: 'model', wxland });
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
    const got = skyShadeJS(maps, noise, u, P, toSun, BREAK === 'uponly')[0] > 0.5;
    n++; if (got !== truth) wrong++; if (got) { shaded++; lo = Math.min(lo, x); hi = Math.max(hi, x); }
  }
  const where = -(BASE + 0.35 * THICK) / Math.tan(el);
  check(n > 150 && shaded > 30 && wrong === 0, `${n} places on the ground under a deck at ${BASE} m: each is shaded exactly when the deck is between it and the Sun (${wrong} wrong; the shadow from ${lo} to ${hi} m, its middle due at ${where.toFixed(0)} m)`);
}

console.log(failed ? 'FAILED' : 'all passed');
process.exit(failed ? 1 : 0);
