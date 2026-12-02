// URL parameters (see CLAUDE.md for the list).
const q = new URLSearchParams(typeof location !== 'undefined' ? location.search : '');

function num(name, fallback) {
  if (!q.has(name)) return fallback;
  const v = parseFloat(q.get(name));
  return Number.isFinite(v) ? v : fallback;
}

function stored(key) { try { return localStorage.getItem(key); } catch { return null; } }

export const PARAMS = {
  // (the world chosen on the start screen last time, unless the address or a screenshot says otherwise)
  // (sse.world.2: the choices remembered before the made world was the game are let go)
  world: q.get('world') || (!q.get('shot') && stored('sse.world.2')) || (q.get('shot') ? 'mars' : 'haven'),
  shot: q.get('shot') || null,          // bookmark name; also switches to deterministic "screenshot mode"
  timeOffsetHours: num('t', null),
  season: q.get('season'),              // spring|summer|autumn|winter, or a point of the year 0..1: the clock moved on to that season at the place (life/season.js)
  hud: q.has('hud') ? q.get('hud') !== '0' : null,
  scale: num('scale', null),            // fixed render scale (switches the governor off)
  mode: q.get('mode'),                  // 'smooth' (60 fps target) or 'sharp' (30 fps target)
  bench: q.get('bench'),                // 'run' or 'soak': start a benchmark as soon as the scene is ready
  cost: q.get('cost'),                  // '0': a benchmark without its cost test at the end (the big benchmark's later runs)
  big: q.get('big') === '1', bigtest: q.get('bigtest') === '1',   // a run of the big benchmark's chain (perf/bigBench.js); bigtest: the chain's own short check
  fly: q.get('fly') === '1',
  dpr: num('dpr', null),                // pretend the screen has this device pixel ratio
  touch: q.get('touch') === '1',        // force the touch controls on
  hero: q.has('hero') ? q.get('hero') !== '0' : null,   // flying character on/off (default: on, off in screenshots)
  target: q.get('target'),              // the target marker on a body, 'sun' or 'place:<id>' (screenshots)
  heropose: q.get('heropose'),          // screenshots: in the air fly (default), fast, bank, climb, hover; on foot stand|walk|run|super|jump
  posedir: q.get('posedir'),            // screenshots on foot: 'side' = moving to the right of the view
  dust: q.get('dust') === 'run' ? 'run' : q.get('dust') === '1',   // screenshots: 1 = a touch-down dust burst frozen in mid-flight; run = the last footfalls' puffs
  // screenshots of a power (docs/briefs/powers.md): cast=<power>.<1..4> at the reticle at frame 2, charge 0..1, the powers' clock run to castage s
  cast: q.get('cast') || null, charge: q.has('charge') ? +q.get('charge') : null, castage: q.has('castage') ? +q.get('castage') : null, castturn: q.has('castturn') ? +q.get('castturn') : 0, castcharge: q.get('castcharge') === '1', again: q.has('again') ? +q.get('again') : null,
  lat: num('lat', null), lon: num('lon', null), alt: num('alt', null),
  heading: num('heading', null), pitch: num('pitch', null), fov: num('fov', null),
  east: num('east', null), north: num('north', null),   // metres from the bookmark's place, standing on the ground
  at: q.get('at'),                      // put the camera beside a sky body, looking at it: <body>:<distance from its centre in radii>[:<degrees round from the Sun's side>[:<degrees up>]]
  aim: q.get('aim'),                    // turn the view to this sky body (e.g. phobos, earth, sun) once it is placed
  debug: q.get('debug') || '',
};
