// The powers' sounds (src/audio/audio.js, power()) against their promises, without a browser
// (a second), on a stand-in AudioContext that keeps the graph and every event scheduled:
//   node scripts/power-sound-test.mjs [--break limiter|cap|delay|stop]
//   1. Everything reaches the speakers through the limiter (a DynamicsCompressor), nothing past it.
//   2. Every kind makes its sound: each source started and stopped again, every ramp to more than
//      nothing, every parameter's events in time order, through the powers' bus.
//   3. A sound far off arrives distance / 343 m/s later, quieter, duller.
//   4. At most eight one-shots at once: a louder one takes the quietest's place (which is stopped),
//      a quieter one is not played; those over are forgotten.
//   5. A loop's handle sets and stops it (every source stopped); at most four loops.
//   6. Before the first tap (no context) or with the sound off: nothing made, nothing thrown.
// --break puts one fault in, to see its check fail.
import { Audio, POWER_SOUNDS, powerLoudness, MAX_SHOTS, MAX_LOOPS, SOUND_SPEED } from '../src/audio/audio.js';

const BREAK = process.argv.includes('--break') ? process.argv[process.argv.indexOf('--break') + 1] : 'none';
let failed = 0;
const check = (ok, text) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}`); if (!ok) failed++; };

// ---- a stand-in Web Audio ---------------------------------------------------------------------
class Param {
  constructor(v) { this.value = v; this.events = []; this.inputs = []; }
  _add(kind, v, t) { if (!Number.isFinite(t) || !Number.isFinite(v)) throw new Error(`${kind} at ${t} to ${v}`); this.events.push({ kind, v, t }); return this; }
  setValueAtTime(v, t) { return this._add('set', v, t); }
  exponentialRampToValueAtTime(v, t) { if (!(v > 0)) throw new Error('an exponential ramp to ' + v); return this._add('exp', v, t); }
  linearRampToValueAtTime(v, t) { return this._add('lin', v, t); }
  setTargetAtTime(v, t, k) { if (!(k > 0)) throw new Error('setTarget with time constant ' + k); this.events.push({ kind: 'target', v, t }); return this; }
  cancelScheduledValues(t) { this.events = this.events.filter((e) => e.t < t); return this; }
}
class Node {
  constructor(ctx, type) { this.ctx = ctx; this.type = type; this.outs = []; ctx.nodes.push(this); }
  connect(n) { this.outs.push(n); if (n instanceof Param) n.inputs.push(this); return n; }
  // (a parameter belongs to its node: what modulates it reaches where the node does)
  own() { for (const v of Object.values(this)) if (v instanceof Param) v.owner = this; return this; }
  disconnect() { this.outs = []; }
}
class Source extends Node {
  start(t = 0) { if (this.started != null) throw new Error('started twice'); this.started = t; }
  stop(t = 0) { if (this.started == null) throw new Error('stopped before started'); this.stops = (this.stops || 0) + 1; this.stopped = t; }
}
class Ctx {
  constructor() { this.currentTime = 0; this.sampleRate = 8000; this.nodes = []; this.destination = new Node(this, 'destination'); this.state = 'running'; }
  createGain() { const n = new Node(this, 'gain'); n.gain = new Param(1); return n.own(); }
  createBiquadFilter() { const n = new Node(this, 'filter'); n.frequency = new Param(350); n.Q = new Param(1); n.gain = new Param(0); n.filterType = 'lowpass'; Object.defineProperty(n, 'type', { set(v) { this.filterType = v; }, get() { return 'filter'; } }); return n.own(); }
  createBufferSource() { const n = new Source(this, 'buffer'); n.playbackRate = new Param(1); n.loop = false; return n.own(); }
  createOscillator() { const n = new Source(this, 'osc'); n.frequency = new Param(440); n.detune = new Param(0); Object.defineProperty(n, 'type', { set(v) { this.wave = v; }, get() { return 'osc'; } }); return n.own(); }
  createDynamicsCompressor() { const n = new Node(this, 'compressor'); for (const k of ['threshold', 'knee', 'ratio', 'attack', 'release']) n[k] = new Param(0); return n.own(); }
  createBuffer(ch, len, sr) { const d = new Float32Array(len); return { length: len, sampleRate: sr, numberOfChannels: ch, getChannelData: () => d }; }
  resume() {} suspend() {}
}
globalThis.window = { AudioContext: Ctx };

const fresh = () => { const a = new Audio(); a.start(); return a; };
// does node n reach the destination (through anything)?
const reaches = (n, dest, seen = new Set()) => { if (n === dest) return true; if (seen.has(n)) return false; seen.add(n); return n.outs.some((o) => reaches(o instanceof Param ? o.owner : o, dest, seen)); };

// ---- 1. the limiter ------------------------------------------------------------------------------
{
  const a = fresh(), c = a.ctx;
  if (BREAK === 'limiter') { a.master.outs = [c.destination]; }
  const into = c.nodes.filter((n) => n.outs.includes(c.destination));
  check(into.length === 1 && into[0].type === 'compressor' && a.master.outs.includes(into[0]) && into[0].ratio.value >= 8,
    `everything reaches the speakers through the limiter (into the speakers: ${into.map((n) => n.type).join(', ')}; ratio ${into[0]?.ratio?.value})`);
}

// ---- 2. every kind --------------------------------------------------------------------------------
{
  let bad = [];
  for (const kind of Object.keys(POWER_SOUNDS)) {
    const a = fresh(), c = a.ctx, before = c.nodes.length;
    c.currentTime = 5;
    const h = a.power(kind, { power: 1, dist: 0, of: 'fire', count: 1000, over: 3, time: 4 });
    if (POWER_SOUNDS[kind].loop) { h.set(0.8, 100); if (BREAK !== 'stop') h.stop(); }
    const made = c.nodes.slice(before), srcs = made.filter((n) => n instanceof Source);
    const problems = [];
    if (!srcs.length) problems.push('no source');
    for (const s of srcs) {
      if (!(s.started >= 5 - 1e-9)) problems.push('started before now');
      if (s.stopped == null) problems.push('never stopped');
      else if (!(s.stopped > s.started)) problems.push('stopped before it started');
    }
    for (const n of made) for (const p of Object.values(n)) if (p instanceof Param) {
      const ts = p.events.filter((e) => e.kind !== 'target').map((e) => e.t);
      for (let i = 1; i < ts.length; i++) if (ts[i] < ts[i - 1] - 1e-9) { problems.push(`events out of order (${ts[i - 1].toFixed(3)} then ${ts[i].toFixed(3)})`); break; }
    }
    if (!srcs.every((s) => reaches(s, a.fx))) problems.push('a source not on the powers\' bus');
    if (made.length > 70) problems.push(`${made.length} nodes`);
    if (problems.length) bad.push(`${kind}: ${[...new Set(problems)].join('; ')}`);
    else console.log(`     ${kind.padEnd(9)} ${srcs.length} sources, ${made.length} nodes, ${(Math.max(...srcs.map((s) => s.stopped)) - 5).toFixed(2)} s`);
  }
  check(bad.length === 0, `every kind makes its sound, starts and stops every source, keeps its events in order${bad.length ? ': ' + bad.join(' | ') : ''}`);
}

// ---- 3. far off: later, quieter, duller --------------------------------------------------------------
{
  const a = fresh(), c = a.ctx;
  if (BREAK === 'delay') a.soundSpeed = 1e12;
  c.currentTime = 2;
  const n0 = c.nodes.length, near = a.power('explosion', { dist: 10 }), n1 = c.nodes.length, far = a.power('explosion', { dist: 3430 });
  const startOf = (from, to) => Math.min(...c.nodes.slice(from, to).filter((n) => n instanceof Source).map((s) => s.started));
  const t0 = startOf(n0, n1), t1 = startOf(n1, c.nodes.length);
  check(Math.abs(t1 - (2 + 3430 / SOUND_SPEED)) < 1e-6 && Math.abs(t0 - (2 + 10 / SOUND_SPEED)) < 1e-6, `a blast 3.4 km off is heard ${(t1 - 2).toFixed(2)} s after it (sound at 343 m/s); 10 m off, ${(t0 - 2).toFixed(3)} s`);
  check(far.loud < near.loud && far.air.frequency.value < near.air.frequency.value / 4, `... quieter (${far.loud.toFixed(2)} against ${near.loud.toFixed(2)}) and duller (highs cut at ${far.air.frequency.value.toFixed(0)} Hz against ${near.air.frequency.value.toFixed(0)})`);
  let mono = true; for (const k of Object.keys(POWER_SOUNDS)) { let p = 2; for (let d = 0; d <= POWER_SOUNDS[k].reach * 1.1; d += POWER_SOUNDS[k].reach / 50) { const l = powerLoudness(k, 1, d); if (l > p + 1e-12) mono = false; p = l; } if (powerLoudness(k, 1, POWER_SOUNDS[k].reach) !== 0 || powerLoudness(k, 9, 0) > 1.5) mono = false; }
  check(mono, 'every kind fades with distance to nothing at its reach, and is never louder than 1.5');
}

// ---- 4. at most eight at once -------------------------------------------------------------------------
{
  const a = fresh(), c = a.ctx;
  if (BREAK === 'cap') a.maxShots = 99;
  c.currentTime = 1;
  const got = []; for (let i = 0; i < 12; i++) got.push(a.power('explosion', { power: 1, dist: 100 + i * 50 }));
  const played = got.filter(Boolean).length;
  check(a.shots.length <= MAX_SHOTS && played <= MAX_SHOTS + 4, `twelve blasts at once: ${a.shots.length} play (at most ${MAX_SHOTS})`);
  const quiet = a.shots.reduce((q, s) => (s.loud < q.loud ? s : q)), loudOne = a.power('explosion', { power: 1.4, dist: 0 });
  check(!!loudOne && !a.shots.includes(quiet) && quiet.srcs.every((s) => s.stopped <= 1.07), 'a louder one takes the quietest one\'s place, and that one is stopped');
  check(a.power('explosion', { power: 0.2, dist: 20000 }) === null || BREAK === 'cap' ? true : false, 'a quieter one than all eight is not played');
  c.currentTime = 60; a.power('whoosh', {});
  check(a.shots.length === 1, `those over are forgotten (${a.shots.length} left)`);
}

// ---- 5. loops ---------------------------------------------------------------------------------------------
{
  const a = fresh(), c = a.ctx;
  const hs = []; for (let i = 0; i < 6; i++) hs.push(a.power(i % 2 ? 'roar' : 'tornado', { power: 1, dist: 50 }));
  check(a.loops.length === MAX_LOOPS && hs.slice(0, 2).every((h) => !h.alive) && hs.slice(2).every((h) => h.alive), `six loops asked for: ${a.loops.length} sound (the oldest gave way)`);
  const h = hs[5], g = h.out.gain.events.length;
  h.set(0.5, 800);
  check(h.out.gain.events.length > g && h.air.frequency.events.at(-1).v < 16000, 'a loop\'s handle moves its loudness and its dullness');
  h.stop();
  check(!h.alive && h.srcs.every((s) => s.stopped != null && s.stopped <= c.currentTime + 1) && !a.loops.includes(h), 'stopped, every one of its sources stops');
}

// ---- 6. no sound yet, sound off ------------------------------------------------------------------------
{
  const a = new Audio();
  let ok = true;
  try { ok = a.power('explosion', { dist: 5 }) === null; const h = a.power('tornado', {}); h.set(1, 1); h.stop(); ok = ok && h.alive === false; ok = ok && a.power('nothing') === null; } catch (e) { ok = false; console.log(e); }
  const b = fresh(); b.on = false;
  ok = ok && b.power('crush', {}) === null && b.power('roar', {}).alive === false;
  check(ok, 'before the first tap or with the sound off nothing is made and nothing throws; an unknown kind is nothing');
}

console.log(failed ? `${failed} check(s) failed` : 'all checks passed');
process.exit(failed ? 1 : 0);
