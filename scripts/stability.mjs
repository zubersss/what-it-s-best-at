// Stability test: three frames at several stations along short scripted moves, on the
// ground and in flight. Two kinds of run:
//
//   settled (the default)   Each of the three frames is one small camera step after the
//       last and is taken once the scene has SETTLED again (terrain idle, rocks placed,
//       exposure steady), so the frames are 6 or more rendered frames apart, not
//       consecutive. It shows what crawls, shimmers or sparkles in a finished picture as
//       the camera creeps (aliasing). It cannot show a chunk popping in while the terrain
//       streams, nor a fault that alternates frame by frame.
//   --streaming   Three truly consecutive rendered frames taken straight after the jump to
//       each station, without waiting for anything: chunks, rocks and fades are still
//       arriving. The page's animation frames are held back by this script and let
//       through one at a time, each with a fixed 1/60 s step. This is the run that shows
//       pops; finer detail arriving is an honest change, so look at the strips.
//
//   node scripts/stability.mjs [--streaming] [--dist] [--out docs/shots/stability] [--only walk,orbit] [--stations 3]
// With --only, the rows of the other moves in an existing report.json are kept; the rows
// of the other kind of run are always kept.
// For every move it saves a strip per station (frame 1 | frame 2 | frame 3 | amplified
// difference; streaming strips are named <move>_stream_<station>.png) and prints two numbers:
//   changed  share of pixels that change by more than 6 % of full scale between frames
//   flicker  share of pixels where the middle frame disagrees with both neighbours while
//            they agree with each other (a one-frame sparkle or pop)
// Look at the strips: the numbers only say where to look.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { open, opt, flag, root } from './lib/browser.mjs';
import { decodePNG, encodePNG } from './lib/png.mjs';
import { WORLDS } from '../src/worlds/index.js';

// step = what the camera does between two frames; stride = how far it travels between
// stations, in steps. Steps are kept to about a pixel of image motion: slow motion is
// what shows crawling and shimmer, and a pop shows at any speed, while a fast move only
// fills the difference picture with honest motion.
const MOVES = [
  { id: 'mars_walk', world: 'mars', shot: 'ledge', query: '', step: { fwd: 0.055 }, stride: 160 },
  { id: 'mars_turn', world: 'mars', shot: 'ledge', query: '', step: { yaw: 0.06 }, stride: 300 },
  { id: 'mars_wall_tele', world: 'mars', shot: 'wall', query: '', step: { yaw: 0.05 }, stride: 60 },
  { id: 'mars_low_flight', world: 'mars', shot: 'ledge', query: 'hero=1&alt=900', step: { fwd: 1 }, stride: 300 },
  { id: 'mars_high_flight', world: 'mars', shot: 'canyon', query: 'alt=60000&pitch=-30', step: { fwd: 150 }, stride: 150 },
  { id: 'mars_orbit', world: 'mars', shot: 'canyon', query: 'alt=400000&pitch=-25', step: { fwd: 800 }, stride: 150 },
  { id: 'moon_walk', world: 'moon', shot: 'ship', query: '', step: { fwd: 0.055 }, stride: 160 },
  { id: 'moon_turn', world: 'moon', shot: 'ledge', query: '', step: { yaw: 0.06 }, stride: 300 },
  { id: 'moon_low_flight', world: 'moon', shot: 'ledge', query: 'hero=1&alt=600', step: { fwd: 1 }, stride: 300 },
  { id: 'moon_orbit', world: 'moon', shot: 'ledge', query: 'alt=120000&pitch=-25', step: { fwd: 250 }, stride: 150 },
  // (Earth: slow here, ten minutes a station and more; run them by name. The forest from
  // 370 m: the canopy's crowns, the far trees and the clouds' shadows as the camera creeps.)
  // (Haven from the air: its made land, the lake, clouds and their shadows as the camera creeps)
  { id: 'haven_flight', world: 'haven', shot: 'ledge', query: 'alt=9000&pitch=-16&t=2', step: { fwd: 6 }, stride: 300, slow: true },
  // (Haven on foot through the opening meadow: the blades, the clumps beyond them and the
  // ground's own grass, where each field gives way to the next, as the traveller walks)
  // (a flower meadow, and low flight over grass: the flowers of every habit, the pollen, the far rings of blades; docs/briefs/grass-rich-report.md)
  { id: 'haven_flower_walk', world: 'haven', shot: 'ledge', query: 'lat=-54.39501&lon=38.28479&heading=45&t=5&pitch=-3', step: { fwd: 0.055 }, stride: 160, slow: true },
  { id: 'haven_grass_flight', world: 'haven', shot: 'ledge', query: 'lat=-54.39501&lon=38.28479&heading=45&t=5&alt=1508&pitch=-8', step: { fwd: 0.5 }, stride: 250, slow: true },
  { id: 'haven_meadow_walk', world: 'haven', shot: 'ledge', query: 'lat=-54.4271&lon=39.2697&heading=120&t=5&pitch=-3', step: { fwd: 0.055 }, stride: 160, slow: true },
  // (the land's own rocks, rocks/farRocks.js: walking toward a field of boulders on a steep
  // open slope, and flying low at it: rocks growing in with distance, the 80- and 20-triangle
  // blocks changing over, their shadows on the ground; nothing may pop)
  { id: 'haven_rocks_walk', world: 'haven', shot: 'ledge', query: 'lat=-48.80660&lon=47.22265&t=3&heading=80&pitch=2', step: { fwd: 0.055 }, stride: 160, slow: true },
  { id: 'haven_rocks_flight', world: 'haven', shot: 'ledge', query: 'lat=-48.80660&lon=47.22265&t=3&alt=2013&heading=135&pitch=-10', step: { fwd: 1 }, stride: 250, slow: true },
  // (Haven on foot, walking at a wood: the far forest's trees grow in as they are come at,
  // and the line where the trees one walks among take over from them must not show)
  // (0.4 m a frame: a tree or two crosses the 240 m line at every step, and the wood's
  // image hardly moves; the grass at one's feet does, so judge the strips' upper half)
  // (Haven on foot in the north wood, the cost view "in the forest": trunks pass at 2 to 40 m,
  // their bark's furrows, plates and bands, and the trees changing make as the walk goes on.
  // Some twenty minutes a frame on the cloud machine: run it by name, alone)
  { id: 'haven_wood_walk', world: 'haven', shot: 'ledge', query: 'lat=22.983&lon=129.507&heading=6&pitch=-4', step: { fwd: 0.055 }, stride: 160, slow: true },
  { id: 'haven_treeline', world: 'haven', shot: 'ledge', query: 'lat=-27.114&lon=51.987&heading=0&pitch=-3', step: { fwd: 0.4 }, stride: 100, slow: true },
  // (Haven from above, docs/briefs/from-above.md: level flight 1 km over the north wood
  // looking down at 45 degrees, the far trees' crown tops spreading and drawing in as the
  // distance to each changes; and a climb from 150 m over the opening place, looking down
  // at 60 degrees: the forms of a far tree changing over with the angle, its shadow coming
  // in, the forest's end. A step is a frame's flight at 240 and 120 m/s: fast, so that what
  // changes with distance shows between frames. What it cannot show: a tile of trees
  // arriving or being filled again while one flies, which --streaming shows.)
  { id: 'haven_above_flight', world: 'haven', shot: 'ledge', query: 'lat=22.983&lon=129.507&alt=2190&pitch=-45', step: { level: 4 }, stride: 300, slow: true },
  // (the clouds' shade, package C: the one atlas is fixed to the world, so nothing of it may
  // move as the traveller does. Flying low over country a third of which is in cloud shadow,
  // and walking at a shadow's edge: the shadows must hold still against the ground while the
  // camera creeps, and the world window's rows, which are redrawn a sixteenth at a time, must
  // not show a strip of their own in the distance. The clock is held, as it is in every
  // picture, so the clouds themselves do not move.)
  // (2026-11-27: its first place was inside a cloud at its hour, one grey picture that guarded
  // nothing. Now 3 km over the opening place at noon, looking down 25 degrees over open ground,
  // wood and water with the heaps' shadows across them: the shade is asked at the ground's
  // vertices, and a shadow's edge must not shift when a patch splits under the traveller.)
  { id: 'haven_cloudshade_flight', world: 'haven', shot: 'ledge', query: 'alt=4500&heading=30&pitch=-25&t=4', step: { fwd: 2 }, stride: 250, slow: true },
  { id: 'haven_shadeedge_walk', world: 'haven', shot: 'ledge', query: 'lat=-47.79320&lon=49.37973&heading=244&pitch=-6', step: { fwd: 0.055 }, stride: 160, slow: true },
  { id: 'haven_climb', world: 'haven', shot: 'ledge', query: 'alt=1663&pitch=-60', step: { up: 2 }, stride: 175, slow: true },      // (stations at 150, 500 and 850 m: from 1.2 km up the opening place is in cloud)
  // (flying level under the heaps with the clock held: no cloud may move between frames, and
  // none of its light may crawl, as the traveller crosses 300 m of country)
  // (under the model's own broken heaps on the second scene day: 0.55 cover, their bases 2 101 m
  // over ground at 1 444, the low wind 11.8 m/s toward 86 degrees, and the camera 300 m under
  // them looking across that wind. The stub's thin test pattern had nothing in this view: its
  // `t=` is counted from the scene's own moment, not from the weather's epoch.)
  { id: 'haven_cross', world: 'haven', shot: 'ledge', query: 'lat=-41.674&lon=59.442&alt=1800&pitch=8&heading=176&t=32&debug=sky:model', step: { fwd: 1 }, stride: 300, slow: true },
  // (sky-faults: the redone heaps. From the air among them at noon, toward the Sun: a heap's two
  // tones, its cut edge and the hand-over to the far shell at 16 km; and from the ground under them)
  { id: 'haven_heaps_air', world: 'haven', shot: 'ledge', query: 'alt=4500&heading=30&pitch=-12&t=4', step: { fwd: 2 }, stride: 250, slow: true },
  { id: 'haven_heaps_ground', world: 'haven', shot: 'ledge', query: 't=4&heading=20&pitch=16', step: { fwd: 0.055 }, stride: 160, slow: true },
  // (the look in motion, second list: flying level at 3 km under the noon heaps, their shade on
  // the country below redrawn in turns; sinking through the top of the mist on the lake of the
  // mist view, 6 cm a frame, from over it to 14 m inside it, where the air's veil is all there;
  // and standing still at the opening view while the clock runs half a second a frame: the
  // clouds drift, the shade map's windows are redrawn, and nothing else may change)
  { id: 'haven_heaps_3k', world: 'haven', shot: 'ledge', query: 'alt=3000&heading=30&pitch=-6&t=4', step: { fwd: 2 }, stride: 250, slow: true },
  // (INTO a heap: its face stands 2.1 km ahead on this line (node scripts/heap-sketch.mjs finds such a line); with
  // --stations 5 the stations are 2.1 km, 1.6 km and 1.0 km from it (the surface, sky/heapHull.js), 470 m (the march,
  // which takes the surface's tone) and 80 m inside: nothing may pop where the one gives way to the other)
  { id: 'haven_heap_into', world: 'haven', shot: 'ledge', query: 'alt=3600&heading=30&pitch=-14&t=4', step: { fwd: 2 }, stride: 550, slow: true },
  { id: 'haven_mist_sink', world: 'haven', shot: 'ledge', query: 'lat=-58.84&lon=26.85&alt=537&heading=268&pitch=-3&fov=60&t=0.75', step: { up: -0.06 }, stride: 130, slow: true },
  // (docs/briefs/mist-close.md: level flight 90 m over the shore of the mist view's lake at dawn,
  // along it, looking down 28 degrees: trees going into the mist by their depth, the billows of
  // its top; nothing may pop or crawl)
  { id: 'haven_mist_shore', world: 'haven', shot: 'ledge', query: 'lat=-58.68&lon=26.99&alt=580&heading=185&pitch=-28&t=0.75', step: { level: 0.5 }, stride: 200, slow: true },
  // (trees from above, docs/briefs/trees-above.md: over the wood on the mist lake's shore in
  // daylight, sinking from 200 m over it toward the treetops, and flying level 90 m over it:
  // nothing may pop where a tree's pictures give way to its solid make, by the angle it is
  // looked down at, nor where the near mesh takes over at 60 m, nor at the far forest's line.
  // Heading 150: over the wood. At 250 both looked out over the lake, the trees a strip along
  // the picture's foot, and the runs of 2026-11-29 said little.)
  { id: 'haven_wood_sink', world: 'haven', shot: 'ledge', query: 'lat=-58.68&lon=26.99&alt=690&heading=150&pitch=-45&t=5', step: { up: -0.28 }, stride: 250, slow: true },
  { id: 'haven_wood_over', world: 'haven', shot: 'ledge', query: 'lat=-58.68&lon=26.99&alt=580&heading=150&pitch=-40&t=5', step: { fwd: 0.25 }, stride: 200, slow: true },
  // (the wood from 400 m, docs/briefs/wood-from-above-3.md: level flight over it 400 m up (the height of the view the critic judged, turned to look over the wood), 0.25 m a frame:
  // the far crowns' two tones, their neighbours' shadow and the dark between them must lie still as the eye passes over)
  // (from-above-3, land: a mountain from 2 km at noon, its rock tones and snow line by height as the
  // camera creeps; a lake toward the Sun from 900 m, its painted crests and wind patches)
  { id: 'haven_land_mtn', world: 'haven', shot: 'ledge', query: 'alt=3500&heading=250&pitch=-6&t=4', step: { fwd: 2 }, stride: 250, slow: true },
  { id: 'haven_land_lake', world: 'haven', shot: 'ledge', query: 'lat=-58.68&lon=26.99&alt=900&pitch=-22&t=4&heading=22&east=-1500', step: { fwd: 1 }, stride: 250, slow: true },
  { id: 'haven_wood_400', world: 'haven', shot: 'wood300', query: 'heading=150', step: { fwd: 0.25 }, stride: 200, slow: true },
  // (a far mountain's two tones cut by the slope's direction, render/fromAir.js: flying at the
  // big mountain from 2 km, no face's edge may jump when a patch hands over to a finer one)
  { id: 'haven_mtn_flight', world: 'haven', shot: 'ledge', query: 'alt=3500&heading=250&pitch=-6&t=4', step: { fwd: 2 }, stride: 200, slow: true },
  // (the wood from 160 m, docs/briefs/wood-from-above-4.md: the canopy stands aside for the far trees that are drawn, by the angle it is
  // looked down at and the distance: level flight 160 m over the wood, nothing may pop where the canopy sinks or where the roof's crowns come in)
  { id: 'haven_wood_160', world: 'haven', shot: 'ledge', query: 'lat=-58.68&lon=26.99&alt=690&heading=150&pitch=-30&t=5', step: { fwd: 0.5 }, stride: 200, slow: true },
  { id: 'haven_drift_still', world: 'haven', shot: 'ledge', query: '', step: { time: 0.5 }, stride: 600, slow: true },
  { id: 'haven_storm_pass', world: 'haven', shot: 'ledge', query: 'alt=2600&pitch=4&heading=45&t=6&debug=storm', step: { fwd: 1 }, stride: 300, slow: true },
  { id: 'earth_forest_flight', world: 'earth', shot: 'ledge', query: 'lat=36.3&lon=247.9&alt=3000&heading=0&pitch=-25&t=5', step: { fwd: 1.5 }, stride: 300, slow: true },
];
// The list above is tuned by hand for the worlds it names. A world in the registry that
// it does not mention still gets tested: a walk, a turn, a low flight and an orbit from
// its first bookmark, sized from its radius. And a move that names a world or bookmark
// that no longer exists stops the run instead of quietly testing nothing.
for (const [id, w] of Object.entries(WORLDS)) {
  if (MOVES.some((m) => m.world === id)) continue;
  const shot = Object.keys(w.scene.bookmarks)[0], alt = Math.round(0.1 * w.radius);
  console.log(`no hand-tuned moves for "${id}": using a default walk, turn, low flight and orbit from its "${shot}" bookmark`);
  MOVES.push(
    { id: `${id}_walk`, world: id, shot, query: '', step: { fwd: 0.055 }, stride: 160 },
    { id: `${id}_turn`, world: id, shot, query: '', step: { yaw: 0.06 }, stride: 300 },
    { id: `${id}_low_flight`, world: id, shot, query: 'hero=1&alt=700', step: { fwd: 1 }, stride: 300 },
    { id: `${id}_orbit`, world: id, shot, query: `alt=${alt}&pitch=-25`, step: { fwd: Math.round(alt / 500) }, stride: 150 },
  );
}
for (const m of MOVES) {
  if (!WORLDS[m.world]?.scene.bookmarks[m.shot]) { console.log(`move ${m.id}: there is no bookmark "${m.shot}" on world "${m.world}" (see src/worlds/)`); process.exit(1); }
}
const STATIONS = Number(opt('stations', '3'));
const out = path.resolve(root, opt('out', 'docs/shots/stability')), only = opt('only', '');
await mkdir(out, { recursive: true });
const STREAMING = flag('streaming'), PASS = STREAMING ? 'streaming' : 'settled';
const { base, page, problems, snap, goto, close } = await open({ dist: flag('dist') });
if (STREAMING) {
  // Holds the page's animation frames back so that this script can let exactly one through
  // at a time. While window.__frameGoal is null everything runs as usual; once it is a
  // number, callbacks wait until the game's frame counter is below it, and get a clock
  // that advances 1/60 s per frame let through (so the game's time step is fixed).
  await page.addInitScript(() => {
    const raf = window.requestAnimationFrame.bind(window);
    let clock = 0, lastT = -1;
    window.__frameGoal = null;
    const gated = (cb) => raf((t) => {
      if (window.__frameGoal === null || !window.__app) { clock = t; return cb(t); }
      if (window.__app.frameCount >= window.__frameGoal) return gated(cb);        // held: ask again at the next refresh
      if (t !== lastT) { lastT = t; clock += 1000 / 60; }
      cb(clock);
    });
    window.requestAnimationFrame = gated;
  });
}
// (streaming) stop the frames / let exactly one more be drawn and wait until it has been
const holdFrames = () => page.evaluate(() => { window.__frameGoal = window.__app.frameCount; });
const oneFrame = async () => {
  const goal = await page.evaluate(() => ++window.__frameGoal);
  await page.waitForFunction((g) => window.__app.frameCount >= g, goal, { timeout: 240000, polling: 100 });
  const now = await page.evaluate(() => window.__app.frameCount);
  if (now !== goal) throw new Error(`asked for frame ${goal}, the game is at ${now}: the frames are not being held`);
};

const ready = (minFrame) => page.waitForFunction((n) => (window.__shotReady === true && window.__app.frameCount >= n) || window.__shotError, minFrame, { timeout: 900000, polling: 250 })
  .catch(async () => { console.log(`  not ready in time (waiting for: ${await page.evaluate(() => window.__stats?.wait || '?')}), using what is on screen`); });
const move = (step, times) => page.evaluate(({ step, times }) => {
  const a = window.__app, r = a.rig;
  if (step.fwd) {
    // along the view direction in flight, along the ground when walking
    if (r.mode === 'walk') { const h = r.heading * Math.PI / 180; r.offsetMetres(Math.sin(h) * step.fwd * times, Math.cos(h) * step.fwd * times, 1.7); }
    else { r.pos.addScaledVector(r.forward, step.fwd * times); r.agl = 0; }
  }
  // (in flight: straight up, and level along the way the view points whatever its pitch)
  if (step.up) { const l = r.pos.length(); r.pos.multiplyScalar((l + step.up * times) / l); r.agl = 0; }
  if (step.level) { const l = r.pos.length(), f = r.forward, k = (f.x * r.pos.x + f.y * r.pos.y + f.z * r.pos.z) / l, hx = f.x - r.pos.x / l * k, hy = f.y - r.pos.y / l * k, hz = f.z - r.pos.z / l * k, hl = Math.hypot(hx, hy, hz) || 1, d = step.level * times / hl; r.pos.set(r.pos.x + hx * d, r.pos.y + hy * d, r.pos.z + hz * d).setLength(l); r.agl = 0; }
  if (step.time) a.timeOffsetHours += step.time * times / 3600;          // the clock, in seconds a frame (the camera stays)
  if (step.yaw) r.heading = (r.heading + step.yaw * times + 360) % 360;
  return a.frameCount;
}, { step, times });
// Screenshot mode sets exposure instantly from each frame's metering, which would turn a
// 2 % metering difference into a frame-wide brightness step that play never shows
// (there exposure glides). So exposure is held for the three frames of a station.
const holdExposure = (on) => page.evaluate((on) => {
  const p = window.__app.post, s = p.settings;
  if (on && !p._held) { p._held = [s.min, s.max]; s.min = s.max = p.exposure; }
  if (!on && p._held) { [s.min, s.max] = p._held; p._held = null; }
}, on);

const lum = (img, i) => 0.2126 * img.rgb[i * 3] + 0.7152 * img.rgb[i * 3 + 1] + 0.0722 * img.rgb[i * 3 + 2];
// (a move marked slow runs only when it is named)
const wanted = (m) => (only ? only.split(',').some((k) => m.id.includes(k)) : !m.slow);
// Rows kept from an earlier report: the other kind of run, and with --only this kind's
// other moves. (Rows written before the two kinds existed are settled ones.)
let report = [];
try { report = JSON.parse(await readFile(path.join(out, 'report.json'), 'utf8')).filter((r) => (r.pass || 'settled') !== PASS || (only && !wanted({ id: r.move }))); } catch { /* no earlier report */ }
let failed = false;
for (const m of MOVES) {
  if (!wanted(m)) continue;
  await goto(`${base}?world=${m.world}&shot=${m.shot}${m.query ? '&' + m.query : ''}`);
  await ready(8);
  if (STREAMING) await holdFrames();
  for (let s = 0; s < STATIONS; s++) {
    const frames = [], busy = [];
    await holdExposure(false);
    try {
      for (let f = 0; f < 3; f++) {
        if (STREAMING) {
          // the jump to the station (also for the first one: something must be arriving),
          // then one camera step per rendered frame, waiting for nothing
          await move(m.step, f === 0 ? m.stride : 1);
          await oneFrame();
          busy.push(await page.evaluate(() => (window.__stats?.wait || '').trim() || 'settled'));
        } else {
          const n = await move(m.step, f === 0 ? (s === 0 ? 0 : m.stride) : 1);
          await ready(n + 6);
        }
        if (f === 0) await holdExposure(true);
        const file = path.join(out, `_${m.id}_${s}_${f}.png`);
        await snap(file);
        frames.push(decodePNG(await readFile(file)));
      }
    } catch (e) {
      console.log(`${m.id} station ${s}: FAILED — ${String(e).split('\n')[0]}`);
      failed = true;
      break;
    }
    const { width: W, height: H } = frames[0], N = W * H;
    let changed = 0, flicker = 0, worst = 0;
    const strip = new Uint8Array(W * 4 * H * 3);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x, a = lum(frames[0], i), b = lum(frames[1], i), c = lum(frames[2], i);
      const d = Math.max(Math.abs(b - a), Math.abs(c - b)), mid = Math.min(Math.abs(b - a), Math.abs(b - c)), ends = Math.abs(a - c);
      if (d > 15) changed++;
      const fl = mid > 12 && ends < mid * 0.5;
      if (fl) flicker++;
      worst = Math.max(worst, d);
      for (let k = 0; k < 3; k++) {
        const o = (y * W * 4 + x) * 3;
        for (let c2 = 0; c2 < 3; c2++) strip[o + k * W * 3 + c2] = frames[k].rgb[i * 3 + c2];
      }
      const o = (y * W * 4 + x + 3 * W) * 3, v = Math.min(255, d * 6);
      strip[o] = fl ? 255 : v; strip[o + 1] = fl ? 40 : v; strip[o + 2] = fl ? 40 : v;       // flicker in red
    }
    await writeFile(path.join(out, `${m.id}${STREAMING ? '_stream' : ''}_${s}.png`), encodePNG(W * 4, H, strip));
    const row = { move: m.id, pass: PASS, station: s, changed: +(100 * changed / N).toFixed(2), flicker: +(100 * flicker / N).toFixed(3), worst: Math.round(worst) };
    if (STREAMING) row.arriving = busy;         // what was still on its way at each frame
    report.push(row);
    console.log(`${m.id} station ${s} (${PASS}): changed ${row.changed} %  flicker ${row.flicker} %  largest change ${row.worst}/255${STREAMING ? '  still arriving: ' + busy.join(' | ') : ''}`);
  }
}
await writeFile(path.join(out, 'report.json'), JSON.stringify(report, null, 2));
await close();
// the single frames were only needed to build the strips
const { readdir, unlink } = await import('node:fs/promises');
for (const f of await readdir(out)) if (f.startsWith('_')) await unlink(path.join(out, f));
console.log(STREAMING
  ? 'These were consecutive frames while the scene streamed in.'
  : 'These were settled frames one camera step apart: pops while the terrain streams and frame-by-frame alternation are NOT covered (run with --streaming).');
console.log(problems.length ? `browser problems:\n  ${problems.join('\n  ')}` : 'done — look at the strips in ' + out);
if (failed) { console.log('some stations could not be taken — see FAILED above'); process.exit(1); }
