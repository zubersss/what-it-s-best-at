// The fog sheet's lattice, without a browser: it is a lattice OF THE WORLD, so nothing of it
// moves when the traveller moves between two anchors, and what the shader is given depends on
// the anchor alone and never on where the traveller stands in its cell.
//   node scripts/fog-sheet-test.mjs
import * as THREE from 'three';
import { FogSheet, FOG_LOOK, frameAt } from '../src/sky/fogSheet.js';
import { SKY_UNIFORMS } from '../src/sky/skyGlsl.js';
import haven from '../src/worlds/haven.js';

let fails = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${extra ? '  ' + extra : ''}`); if (!ok) fails++; };

const R = haven.radius;
const step = FOG_LOOK.SPAN / (FOG_LOOK.N - 1);
const half = (FOG_LOOK.N - 1) / 2;
SKY_UNIFORMS.uSkyLow.value.y = R;
// a field that says there is fog everywhere, and never asks the clock
const field = { on: true, at: (q, t, out) => { out.field.fogTop = 120; out.field.country = 20; return out; } };

const fog = new FogSheet(null);
fog.uniforms.tCloudNoise.value = {};                       // (the noise is made in a worker; its presence is all that is asked)

// the traveller walks 12 km north from a place on Haven, in steps of 60 m
const lat = -41.674 * Math.PI / 180, lon = 59.442 * Math.PI / 180, alt = 1800;
const start = new THREE.Vector3(Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)).multiplyScalar(R + alt);
const f0 = frameAt([start.x, start.y, start.z]);
const corner = (u) => {                                    // the far corner of the lattice, a world point
  const a = u.uAnchor.value, e = u.uEast.value, n = u.uNorth.value, d = half * step;
  return [a.x + e.x * d + n.x * d, a.y + e.y * d + n.y * d, a.z + e.z * d + n.z * d];
};
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

const pos = start.clone();
const frame = () => { fog.update({ rig: { pos }, sky: { R, t: 0, field, noClouds: false } }); return fog.ready; };
check('with fog in reach the sheet is drawn', frame() === true);

let worstHeld = 0, biggest = 0, moves = 0, anchors = 0;
let prevCorner = corner(fog.uniforms), prevAnchor = fog.uniforms.uAnchor.value.clone();
for (let i = 1; i <= 200; i++) {
  pos.addScaledVector(new THREE.Vector3(f0.north[0], f0.north[1], f0.north[2]), 60);
  frame();
  const c = corner(fog.uniforms), moved = dist(c, prevCorner);
  const anchorMoved = fog.uniforms.uAnchor.value.distanceTo(prevAnchor) > 1e-6;
  if (anchorMoved) { anchors++; biggest = Math.max(biggest, moved); }
  else worstHeld = Math.max(worstHeld, moved);
  if (moved > 1e-6) moves++;
  prevCorner = c; prevAnchor = fog.uniforms.uAnchor.value.clone();
}
check('over 12 km the lattice is re-anchored a few times, and only then does it move',
  anchors >= 20 && anchors <= 30 && moves === anchors, `${anchors} anchors, ${moves} moves`);
check('between two anchors no point of the sheet moves at all (the corner, 42 km out)',
  worstHeld < 1e-6, `${worstHeld.toExponential(1)} m`);
check('and at an anchor it moves by about one step, not by a swing of the whole sheet',
  biggest > 0 && biggest < 1.6 * step, `${biggest.toFixed(0)} m at the corner (a step is ${step.toFixed(0)} m)`);

// what the shader is given depends on the anchor alone: two travellers in the same cell, one at
// its edge, must be given the very same lattice
{
  const a = fog.uniforms.uAnchor.value.clone(), e = fog.uniforms.uEast.value.clone();
  const p2 = a.clone().addScaledVector(e, step * 0.49);
  const f2 = new FogSheet(null); f2.uniforms.tCloudNoise.value = {};
  f2._anchor = [a.x, a.y, a.z];
  f2.update({ rig: { pos: p2 }, sky: { R, t: 0, field, noClouds: false } });
  const far = dist(corner(f2.uniforms), corner(fog.uniforms));
  check('two travellers in the same cell are given the same lattice', far < 1e-6, `${far.toExponential(1)} m apart`);
}

// The weather model's own fog is found: it lies in hollows, BELOW the country (the ground
// smoothed over 15 km), and a sheet that asked for fog standing over the country drew none of it.
// Haven's scene morning at 07:00 (?t=-1) over the basin 35 km west-south-west of the opening place.
// (--break country: the old question, fog top less country, which must fail here)
{
  const { havenProducer, tWeather } = await import('./sky-scan.mjs');
  const prod = havenProducer(), tw = tWeather(-1);
  const la = -51.4 * Math.PI / 180, lo = 37.6 * Math.PI / 180;
  const over = new THREE.Vector3(Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)).multiplyScalar(R + 1500);
  const brk = process.argv.includes('--break') && process.argv[process.argv.indexOf('--break') + 1] === 'country';
  const at = (q, t, out) => { const o = prod.at(q, t, out); if (brk) o.field.fogTop = Math.max(0, o.field.fogTop - o.field.country); return o; };
  const wet = new FogSheet(null); wet.uniforms.tCloudNoise.value = {};
  wet.update({ rig: { pos: over }, sky: { R, t: tw, field: { on: true, at }, noClouds: false } });
  check("the model's morning fog in the hollows is drawn (Haven, 22 September 07:00, the basin west of the ledge)", wet.ready === true, `the highest fog top in reach ${Math.round(wet._fog)} m`);
  // ... and the shader lays the sheet at the fog's top, not at the country's height
  const vs = wet.material.vertexShader;
  check('the sheet stands at the fog top of the texels that have fog', /fogAt\(dir\)/.test(vs) && !/max\(top, country\)/.test(vs));
  // ... and it declares the eye it is drawn relative to. (It did not: the shader could not be
  // compiled, and since nothing ever asked for the sheet to be drawn, nothing said so. The build
  // does not compile shaders.)
  const bare = vs.replace(/\/\/.*$/gm, '');
  check("the sheet's vertex shader declares the eye's place it uses", !/\buCamPlanetPos\b/.test(bare.replace(/uniform\s+vec3\s+uCamPlanetPos\s*;/, '')) || /uniform\s+vec3\s+uCamPlanetPos\s*;/.test(bare));
}

// The mist's own land: the real surface under every point of the lattice is asked once, moved
// with the lattice when the anchor steps, and holds the WATER's surface over a lake.
// (--break noshift: the lattice steps and what is known is not moved with it)
{
  const brk = process.argv.includes('--break') && process.argv[process.argv.indexOf('--break') + 1] === 'noshift';
  // a land of long swells, with a lake 300 m deep whose bed the height function gives
  const hs = { waterDepth: 0, height(x, y, z) { const lo = Math.atan2(y, x), la = Math.asin(z); const lake = Math.cos(la * 900) > 0.97; this.waterDepth = lake ? 300 : 0; return (lake ? 200 + 300 : 500) + 250 * Math.sin(lo * 700) * Math.cos(la * 500); } };
  const surf = (q) => { const l = Math.hypot(q[0], q[1], q[2]); const g = hs.height(q[0] / l, q[1] / l, q[2] / l); return g; };      // (height() is the water's surface over water: the depth is not added to it)
  const f3 = new FogSheet(null); f3.uniforms.tCloudNoise.value = {}; f3.land = () => hs; f3.breakNoShift = brk;
  const sky = { R, t: 0, field, noClouds: false };
  f3.update({ rig: { pos: start.clone() }, sky });
  const first = f3.landAsked;
  const N = FOG_LOOK.N, halfN = (N - 1) / 2;
  const worst = () => {
    const a = f3.uniforms.uAnchor.value, e = f3.uniforms.uEast.value, n = f3.uniforms.uNorth.value; let w = 0;
    for (let j = 0; j < N; j += 7) for (let i = 0; i < N; i += 7) {
      const de = (i - halfN) * step, dn = (j - halfN) * step, q = [a.x + e.x * de + n.x * dn, a.y + e.y * de + n.y * dn, a.z + e.z * de + n.z * dn];
      const o = (j * N + i) * 4, got = (f3.landBytes[o] * 256 + f3.landBytes[o + 1]) / 8;
      w = Math.max(w, Math.abs(got - surf(q)));
    }
    return w;
  };
  check('the lattice holds the real surface under each of its points, a lake as its water', worst() < 0.2 && f3.uniforms.uFogLand.value.x === 1, `worst ${worst().toFixed(2)} m, ${first} questions the first time`);
  // the traveller goes 1.3 steps east: the anchor moves one step
  const e0 = f3.uniforms.uEast.value.clone(), asked0 = f3.landAsked;
  f3.update({ rig: { pos: start.clone().addScaledVector(e0, step * 1.3) }, sky });
  const more = f3.landAsked - asked0, w2 = worst();
  // (what was moved with the lattice was asked in the old anchor's axes: a few metres of place, which on these steep swells and at the lake's cliff of an edge is some tens of metres of height; not moved at all it is hundreds)
  check('a step of the anchor moves what is known and asks only the new column', w2 < 60 && more < N * (1 + FOG_LOOK.SUN_STEPS.length) + N * N / 16 * FOG_LOOK.SUN_STEPS.length + 200, `worst ${w2.toFixed(1)} m after the step, ${more} questions`);
}

// and with no fog in reach it is not drawn at all
{
  const dry = new FogSheet(null); dry.uniforms.tCloudNoise.value = {};
  dry.update({ rig: { pos: start.clone() }, sky: { R, t: 0, field: { on: true, at: (q, t, out) => { out.field.fogTop = 0; out.field.country = 20; return out; } }, noClouds: false } });
  check('with no fog in reach nothing is drawn', dry.ready === false);
}

// the governor's step and the benchmark's part: a coarser lattice over the same ground, the fog
// still there (a step thins; it does not take away what the place is about)
{
  const tri = (g) => g.index.count / 3;
  const fine = tri(fog.mesh.geometry);
  fog.saving('fog-sheet', true);
  frame();
  const coarse = tri(fog.mesh.geometry);
  check('the governor\'s step quarters the sheet\'s triangles and keeps the fog',
    coarse * 4 === fine && fog.ready === true && fog.uniforms.uStep.value === 2 * step,
    `${fine} -> ${coarse} triangles, step ${fog.uniforms.uStep.value} m`);
  check('and the step and the part are offered to the governor', fog.has('fog-sheet') && fog.has('fog') && fog.live('fog-sheet') === true);
  fog.saving('fog-sheet', false); frame();
  check('and it goes back when there is room again', tri(fog.mesh.geometry) === fine && fog.uniforms.uStep.value === step);
  fog.partOut('fog', true); frame();
  check('the benchmark can leave the fog out', fog.ready === false && fog.live('fog-sheet') === false);
  fog.partOut('fog', false);
}


// THE ANCHOR ON THE GROUND'S SPHERE (the sky review's finding): arriving from space, after a
// jump, and after a long flight the lattice spans its own span over the ground, under the
// traveller. (--break high: the anchor left at the traveller's own height; --break nojump: no
// new lattice after a jump.)
{
  const BRK = process.argv.includes('--break') ? process.argv[process.argv.indexOf('--break') + 1] : '';
  const f2 = new FogSheet(null);
  f2.uniforms.tCloudNoise.value = {};
  if (BRK === 'high') f2.breakAnchorHigh = true;
  if (BRK === 'nojump') f2.breakNoJump = true;
  const up0 = start.clone().normalize(), p2 = up0.clone().multiplyScalar(R * 12);       // from space, 11 radii up
  const fr = () => f2.update({ rig: { pos: p2 }, sky: { R, t: 0, field, noClouds: false } });
  fr();
  const span = () => { const a = f2.uniforms.uAnchor.value; return FOG_LOOK.SPAN * R / a.length(); };
  check('arriving from space, the sheet spans its own span over the ground', Math.abs(span() - FOG_LOOK.SPAN) < 1, `${(span() / 1000).toFixed(2)} km of ${(FOG_LOOK.SPAN / 1000).toFixed(0)}`);
  // down to 2 km, then 300 km of flight north in steps of 200 m
  p2.copy(up0).multiplyScalar(R + 2000); fr();
  const n0 = new THREE.Vector3(f0.north[0], f0.north[1], f0.north[2]);
  for (let i = 0; i < 1500; i++) { p2.addScaledVector(n0, 200); p2.setLength(R + 2000); fr(); }
  check('after 300 km of flight the anchor is still on the ground\'s sphere', Math.abs(f2.uniforms.uAnchor.value.length() - R) < 1, `${(f2.uniforms.uAnchor.value.length() - R).toFixed(2)} m off it`);
  // a jump to the other side of the world
  p2.copy(up0).multiplyScalar(-(R + 2000)); fr();
  const a = f2.uniforms.uAnchor.value, under = p2.clone().setLength(R);
  check('after a jump the lattice is set anew under the traveller', a.distanceTo(under) < 2 * step && Math.abs(a.length() - R) < 1, `${(a.distanceTo(under) / 1000).toFixed(1)} km from under the traveller`);
  f2.reset();
  check('a new world keeps nothing of the old lattice', f2._anchor === null && f2.ready === false);
}
console.log(fails ? `fog-sheet-test: ${fails} FAILED` : 'fog-sheet-test: all passed');
process.exit(fails ? 1 : 0);
