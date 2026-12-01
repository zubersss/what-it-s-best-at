// Sound, all of it made here (no recordings): the suit's own quiet hum, the wind where
// there is air, the rush of flight, footsteps and landings as the suit carries them, a
// chime for a place found, the shimmer of very fast travel. Web Audio; nothing plays
// until the first tap (browsers require it) and one switch silences it all.
//
// In a vacuum nothing outside the suit is heard: wind needs air (its loudness follows the
// world's air density), and footsteps are dull thuds through the boots everywhere.
// How loud a clap of thunder is: by the stroke's power and how far off it struck, to nothing by
// fifty kilometres. (Pure, so that scripts/weather-test.mjs can print a thunder log.)
export function thunderLoudness(power, dist) {
  return Math.min(1, power * 1.8 / (1 + dist / 3000)) * Math.max(0, 1 - dist / 50000);
}

// ---- the powers' sounds (docs/briefs/powers.md, part B) ----------------------------------------
// audio.power(kind, { power, dist, ... }): a one-shot (or, for a loop, a handle with .set(power,
// dist) and .stop()). power: 1 is the sound as made for the ability at full charge (0..2; an
// ability passes less for a tap); dist: metres from the listener to where it happens: it arrives
// dist / 343 s later, quieter, and duller (the air takes the highs first). The kinds, how far each
// carries (m) and the distance at which it is down to half:
export const SOUND_SPEED = 343;
export const POWER_SOUNDS = {
  whoosh: { reach: 400, half: 40 },          // a throw of air or fire leaving the hand
  gust: { reach: 3000, half: 300 },          // a wind's blast (the gale, the cyclone's ring)
  blade: { reach: 1500, half: 150 },         // the wind blade's whistle
  tornado: { reach: 6000, half: 600, loop: true },   // the funnel's roar and howl
  fireball: { reach: 2000, half: 200 },      // a ball of fire flung, its crackle and thump
  roar: { reach: 3000, half: 300, loop: true },      // a fire burning (the flame stream, a wood alight)
  explosion: { reach: 30000, half: 1500 },   // a blast: the crack, the body, the low thump
  rumble: { reach: 40000, half: 3000 },      // the ground shaking, long and low
  crush: { reach: 25000, half: 1500 },       // gravity pressing down: a deep thud and groan
  ring: { reach: 2000, half: 200 },          // the sword's ring (drawn, charged)
  slash: { reach: 2000, half: 200 },         // a sword's cut through the air
  swords: { reach: 8000, half: 600 },        // a rain of swords: whistles and strikes ({ count, over })
  cleave: { reach: 80000, half: 4000 },      // the heaven-splitting cut: a rising tone, the cut, the long roar
  domain: { reach: 10000, half: 800 },       // the sword domain's chord
  starfall: { reach: 60000, half: 4000 },    // a star falling ({ time }: s until it strikes; the strike is an explosion)
  charge: { reach: 60, half: 20, loop: true },       // the caster's own charge rising ({ of: the power }; set(charge))
};
export const MAX_SHOTS = 8, MAX_LOOPS = 4;
// How loud (0..1.5) a power's sound is heard: by its power and its distance, to nothing at its reach.
export function powerLoudness(kind, power, dist) {
  const k = POWER_SOUNDS[kind]; if (!k) return 0;
  const d = Math.max(0, dist || 0);
  return Math.min(1.5, Math.max(0, power ?? 1) / (1 + d / k.half)) * Math.max(0, 1 - d / k.reach);
}
// The air's dulling: the cut-off of the highs (Hz) at a distance.
export const airCutoff = (dist) => Math.max(250, Math.min(16000, 16000 / (1 + Math.max(0, dist || 0) / 400)));
// An exponential ramp cannot reach nothing.
const E = (v) => Math.max(1e-4, v);

export class Audio {
  constructor() { this.ctx = null; this.on = true; this.awake = true; this.steps = 0; this.lastAir = false; this.warp = 0; this.shots = []; this.loops = []; this.maxShots = MAX_SHOTS; this.soundSpeed = SOUND_SPEED; }

  // Call from a tap or key press (the first one starts the sound).
  start() {
    if (this.ctx || typeof window === 'undefined') { if (this.on && this.awake) this.ctx?.resume?.(); return; }
    if (!this.on) return;                      // (nothing is made until the sound is wanted)
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const c = this.ctx = new AC();
    this.master = c.createGain(); this.master.gain.value = this.on ? 0.9 : 0;
    // A limiter before the speakers: a storm's thunder and a power's blasts together would clip
    // (each one-shot is loud by itself; eight at once are not eight times louder).
    const lim = this.limiter = c.createDynamicsCompressor();
    lim.threshold.value = -8; lim.knee.value = 6; lim.ratio.value = 12; lim.attack.value = 0.003; lim.release.value = 0.25;
    this.master.connect(lim); lim.connect(c.destination);
    // the powers' own bus (their sounds, a little under the rest)
    this.fx = c.createGain(); this.fx.gain.value = 0.8; this.fx.connect(this.master);
    // two seconds of noise, looped by every voice that needs it
    const len = 2 * c.sampleRate, buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; b0 = 0.99765 * b0 + w * 0.0990460; b1 = 0.96300 * b1 + w * 0.2965164; b2 = 0.57000 * b2 + w * 1.0526913; d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.16; }
    this.noise = buf;
    // ... and two seconds of crackle: sparse clicks dying away in a few milliseconds (a fire)
    const cb = c.createBuffer(1, len, c.sampleRate), cd = cb.getChannelData(0);
    for (let i = 0, amp = 0; i < len; i++) { if (Math.random() < 0.0009) amp = 0.3 + 0.7 * Math.random(); amp *= 0.993; cd[i] = amp * (Math.random() * 2 - 1); }
    this.crackle = cb;
    const voice = (type, freq, q) => {
      const src = c.createBufferSource(); src.buffer = buf; src.loop = true; src.playbackRate.value = 0.8 + Math.random() * 0.4;
      const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
      const g = c.createGain(); g.gain.value = 0;
      src.connect(f); f.connect(g); g.connect(this.master); src.start();
      return { f, g };
    };
    this.wind = voice('bandpass', 400, 0.6);
    this.gust = voice('bandpass', 900, 1.2);
    this.rush = voice('lowpass', 300, 0.3);
    this.shimmer = voice('highpass', 2500, 0.4);
    // the suit: two low tones a hair apart, beating slowly, and a breath of air
    this.hum = c.createGain(); this.hum.gain.value = 0; this.hum.connect(this.master);
    for (const f of [54, 54.7, 108.4]) { const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = f; const g = c.createGain(); g.gain.value = f > 100 ? 0.25 : 0.5; o.connect(g); g.connect(this.hum); o.start(); }
    this.air = voice('bandpass', 1800, 0.5);
    this.rainV = voice('highpass', 2200, 0.2);         // rain on the suit and the ground
    this.rainLow = voice('bandpass', 500, 0.4);        // ... and its body, in a downpour
    this.rumble = voice('lowpass', 95, 1.1);           // the low rumble of a storm that is near and striking
  }

  // Thunder: a crack if it is near, then the long roll. power 0..1.5; dist (m).
  // (the stroke's own moment plus its distance over 343 m/s is the weather's: weather.js queues
  // each one and sky/skySystem.js calls this when it arrives, below 20 km over the ground)
  thunder(power, dist) {
    const c = this.ctx; if (!c || !this.on) return;
    const t = c.currentTime, near = Math.max(0, 1 - dist / 4000), loud = thunderLoudness(power, dist);
    // A storm that is near and striking leaves a rumble between its claps: each one that
    // arrives raises a low bed that dies away over some fifteen seconds, so while a cell is
    // within thirty kilometres (two to twelve strokes a minute) the air never goes quiet.
    this.rumbleLevel = Math.min(1, (this.rumbleLevel || 0) + loud * (dist < 30000 ? 0.5 : 0.15));
    if (loud < 0.01) return;
    const roll = (freq, q, peak, at, len) => {
      const src = c.createBufferSource(); src.buffer = this.noise; src.loop = true; src.playbackRate.value = 0.35 + Math.random() * 0.25;
      const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = freq; f.Q.value = q;
      const g = c.createGain(); g.gain.setValueAtTime(0.0001, t + at); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + at + 0.03 + 0.3 * (1 - near));
      // (the roll swells and fades two or three times as echoes come in)
      const n = 3 + Math.floor(Math.random() * 3);
      for (let k = 1; k <= n; k++) g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak * (0.25 + 0.6 * Math.random()) * (1 - k / (n + 1))), t + at + len * k / n);
      g.gain.exponentialRampToValueAtTime(0.0001, t + at + len + 0.6);
      src.connect(f); f.connect(g); g.connect(this.master); src.start(t + at, Math.random()); src.stop(t + at + len + 1);
    };
    if (near > 0.2) roll(2600, 0.5, loud * near * 1.2, 0, 0.35);                 // the crack
    roll(140 + 160 * near, 0.7, loud * 1.4, 0.02, 4 + 5 * Math.random());       // the roll
    roll(70, 1.0, loud * 1.0, 0.3, 6 + 4 * Math.random());
  }

  // ---- the powers' sounds ------------------------------------------------------------------------
  // A power's sound (POWER_SOUNDS): o = { power (0..2, 1: full), dist (m), of (the power, for
  // the charge), count and over (the swords), time (the star's fall, s) }. A one-shot returns its
  // record (or null: unheard, or quieter than the eight already playing); a loop returns a handle
  // { set(power, dist), stop(), alive } (one that does nothing while the sound is off).
  power(kind, o = {}) {
    const def = POWER_SOUNDS[kind]; if (!def) return null;
    if (def.loop) return this._loop(kind, o);
    const c = this.ctx; if (!c || !this.on) return null;
    const dist = Math.max(0, o.dist || 0), loud = powerLoudness(kind, o.power ?? 1, dist);
    if (loud < 0.005) return null;
    const now = c.currentTime;
    this._purge(now);
    // (at most eight at once: a louder one takes the quietest one's place, a quieter one is not played)
    if (this.shots.length >= this.maxShots) {
      let q = this.shots[0]; for (const s of this.shots) if (s.loud < q.loud) q = s;
      if (q.loud >= loud) return null;
      this._kill(q, now); this.shots.splice(this.shots.indexOf(q), 1);
    }
    const at = now + dist / this.soundSpeed;
    const out = c.createGain(); out.gain.value = loud;
    const air = c.createBiquadFilter(); air.type = 'lowpass'; air.frequency.value = airCutoff(dist); air.Q.value = 0.5;
    out.connect(air); air.connect(this.fx);
    const shot = { kind, loud, at, end: at, out, air, srcs: [] };
    shot.end = this['_' + kind](shot, at, o);
    for (const s of shot.srcs) s.stop(shot.end + 0.05);
    this.shots.push(shot);
    return shot;
  }
  // (one-shots over are forgotten; their sources stopped themselves)
  _purge(now) { for (let i = this.shots.length - 1; i >= 0; i--) if (this.shots[i].end + 0.1 < now) this.shots.splice(i, 1); }
  _kill(s, now) { s.out.gain.cancelScheduledValues?.(now); s.out.gain.setTargetAtTime(0, now, 0.01); for (const x of s.srcs) { try { x.stop(now + 0.06); } catch (e) { /* already stopped */ } } }

  // The parts the sounds are made of, each fed into `into` (a one-shot's or a loop's output).
  _src(shot, at, rate = 1, buf = this.noise) {
    const s = this.ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.playbackRate.value = rate * (0.92 + 0.16 * Math.random());
    s.start(at, Math.random() * 1.9); shot.srcs.push(s); return s;
  }
  _osc(shot, at, type, f) { const o = this.ctx.createOscillator(); o.type = type; o.frequency.value = f; o.start(at); shot.srcs.push(o); return o; }
  _filter(type, f, q) { const b = this.ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; }
  // a gain whose envelope is [[t, v], ...] (s after `at`), rising from silence; src -> (filter) -> gain -> into
  _voice(src, filter, at, env, into) {
    const g = this.ctx.createGain(); g.gain.setValueAtTime(1e-4, at);
    for (const [t, v] of env) g.gain.exponentialRampToValueAtTime(E(v), at + t);
    if (filter) { src.connect(filter); filter.connect(g); } else src.connect(g);
    g.connect(into); return g;
  }
  // a frequency swept through [[t, f], ...] (exponentially)
  _sweep(param, at, f0, pts) { param.setValueAtTime(f0, at); for (const [t, f] of pts) param.exponentialRampToValueAtTime(E(f), at + t); }

  _whoosh(s, at) {
    const f = this._filter('bandpass', 380, 1.1); this._sweep(f.frequency, at, 380, [[0.16, 1900], [0.42, 500]]);
    this._voice(this._src(s, at), f, at, [[0.1, 0.6], [0.48, 0]], s.out);
    return at + 0.5;
  }
  _gust(s, at) {
    const f = this._filter('lowpass', 500, 0.8); this._sweep(f.frequency, at, 500, [[0.3, 1500], [1.6, 400]]);
    this._voice(this._src(s, at, 0.7), f, at, [[0.35, 0.5], [0.9, 0.25], [1.8, 0]], s.out);
    const h = this._filter('bandpass', 900, 3); this._sweep(h.frequency, at, 900, [[0.4, 1600], [1.6, 700]]);
    this._voice(this._src(s, at), h, at, [[0.4, 0.12], [1.7, 0]], s.out);
    return at + 1.9;
  }
  _blade(s, at) {
    const w = this._filter('bandpass', 3400, 9); this._sweep(w.frequency, at, 3400, [[0.32, 1300]]);
    this._voice(this._src(s, at), w, at, [[0.04, 0.5], [0.38, 0]], s.out);
    const b = this._filter('bandpass', 700, 1.2); this._sweep(b.frequency, at, 700, [[0.12, 2600], [0.4, 600]]);
    this._voice(this._src(s, at), b, at, [[0.08, 0.45], [0.42, 0]], s.out);
    return at + 0.45;
  }
  _fireball(s, at) {
    const r = this._filter('lowpass', 1800, 0.7); this._sweep(r.frequency, at, 1800, [[0.8, 600]]);
    this._voice(this._src(s, at, 0.6), r, at, [[0.06, 0.55], [0.9, 0]], s.out);
    this._voice(this._src(s, at, 1, this.crackle), this._filter('highpass', 1400, 0.7), at, [[0.03, 0.5], [0.7, 0]], s.out);
    const o = this._osc(s, at, 'sine', 95); this._sweep(o.frequency, at, 95, [[0.3, 40]]);
    this._voice(o, null, at, [[0.01, 0.6], [0.35, 0]], s.out);
    return at + 0.95;
  }
  _explosion(s, at) {
    this._voice(this._src(s, at), this._filter('lowpass', 4200, 0.4), at, [[0.004, 1.0], [0.3, 0]], s.out);           // the crack
    const b = this._filter('lowpass', 900, 0.7); this._sweep(b.frequency, at, 900, [[2.5, 250]]);
    this._voice(this._src(s, at, 0.45), b, at, [[0.03, 0.9], [0.8, 0.35], [3.0, 0]], s.out);                          // the body
    const o = this._osc(s, at, 'sine', 62); this._sweep(o.frequency, at, 62, [[1.4, 26]]);
    this._voice(o, null, at, [[0.02, 0.9], [1.6, 0]], s.out);                                                          // the thump
    this._voice(this._src(s, at, 0.8, this.crackle), this._filter('bandpass', 2500, 0.8), at, [[0.2, 0.25], [1.6, 0]], s.out);   // what falls
    return at + 3.1;
  }
  _rumble(s, at) {
    this._voice(this._src(s, at, 0.35), this._filter('lowpass', 75, 1.2), at, [[0.6, 0.7], [1.8, 0.45], [2.6, 0.6], [5, 0]], s.out);
    this._voice(this._osc(s, at, 'sine', 34), null, at, [[0.8, 0.4], [4.5, 0]], s.out);
    return at + 5.1;
  }
  _crush(s, at) {
    const o = this._osc(s, at, 'sine', 50); this._sweep(o.frequency, at, 50, [[1.0, 22]]);
    this._voice(o, null, at, [[0.015, 1.0], [1.2, 0]], s.out);
    this._voice(this._src(s, at), this._filter('lowpass', 200, 1), at, [[0.006, 0.9], [0.7, 0]], s.out);
    this._voice(this._src(s, at), this._filter('bandpass', 1800, 0.8), at, [[0.004, 0.5], [0.15, 0]], s.out);
    const g = this._osc(s, at, 'sawtooth', 48); this._sweep(g.frequency, at, 48, [[1.4, 38]]);
    this._voice(g, this._filter('lowpass', 220, 0.7), at, [[0.2, 0.25], [1.5, 0]], s.out);
    return at + 1.6;
  }
  // the sword's ring: a few partials of a struck blade, the highest dying first (and, beating, two
  // fundamentals a hair apart)
  _ring(s, at, o = {}, gain = 1) {
    const f0 = 1180 * (o.pitch || 1), parts = [[1, 1, 2.4], [1.0013, 0.5, 2.2], [2.32, 0.5, 1.5], [4.25, 0.28, 0.9], [6.63, 0.14, 0.5]];
    for (const [r, g, d] of parts) this._voice(this._osc(s, at, 'sine', f0 * r), null, at, [[0.004, 0.35 * g * gain], [d, 0]], s.out);
    return at + 2.5;
  }
  _slash(s, at) {
    const f = this._filter('bandpass', 6000, 3); this._sweep(f.frequency, at, 6000, [[0.2, 1800]]);
    this._voice(this._src(s, at), f, at, [[0.02, 0.6], [0.25, 0]], s.out);
    this._voice(this._src(s, at), this._filter('highpass', 5000, 0.7), at, [[0.005, 0.3], [0.12, 0]], s.out);
    this._voice(this._osc(s, at, 'sine', 2600), null, at, [[0.01, 0.12], [0.7, 0]], s.out);
    this._voice(this._osc(s, at, 'sine', 6050), null, at, [[0.01, 0.06], [0.4, 0]], s.out);
    return at + 0.75;
  }
  // a rain of swords: whistles coming down and strikes, on a few chains of their own (each chain's
  // sweeps one after the other: a parameter's events must not cross)
  _swords(s, at, o = {}) {
    // (no more strikes than four chains can carry: a chain's next sweep may not begin before its last ended)
    const over = Math.max(1, o.over || 2.5), n = Math.max(3, Math.min(24, Math.floor(over / 0.09), Math.round(o.count ? Math.sqrt(o.count) * 2 : 10))), step = over / n, chains = Math.min(4, Math.ceil(0.36 / step));
    const ch = Array.from({ length: chains }, () => {
      const wf = this._filter('bandpass', 4200, 9), wg = this.ctx.createGain(), tf = this._filter('lowpass', 260, 1), tg = this.ctx.createGain();
      wg.gain.setValueAtTime(1e-4, at); tg.gain.setValueAtTime(1e-4, at); wf.frequency.setValueAtTime(4200, at);
      this._src(s, at).connect(wf); wf.connect(wg); wg.connect(s.out); this._src(s, at, 0.7).connect(tf); tf.connect(tg); tg.connect(s.out);
      return { wf, wg, tg };
    });
    let end = at;
    for (let k = 0; k < n; k++) {
      const c = ch[k % chains], tk = at + step * (k + 0.5 * Math.random()), v = 0.6 + 0.4 * Math.random();
      c.wf.frequency.setValueAtTime(3600 + 1200 * Math.random(), tk); c.wf.frequency.exponentialRampToValueAtTime(1300, tk + 0.22);
      c.wg.gain.setValueAtTime(1e-4, tk); c.wg.gain.exponentialRampToValueAtTime(E(0.35 * v), tk + 0.03); c.wg.gain.exponentialRampToValueAtTime(1e-4, tk + 0.24);
      c.tg.gain.setValueAtTime(1e-4, tk + 0.22); c.tg.gain.exponentialRampToValueAtTime(E(0.55 * v), tk + 0.227); c.tg.gain.exponentialRampToValueAtTime(1e-4, tk + 0.34);
      end = Math.max(end, tk + 0.36);
    }
    return end;
  }
  _cleave(s, at) {
    const rise = this._osc(s, at, 'sawtooth', 110); this._sweep(rise.frequency, at, 110, [[0.7, 880]]);
    const rf = this._filter('bandpass', 440, 2); this._sweep(rf.frequency, at, 440, [[0.7, 3000]]);
    this._voice(rise, rf, at, [[0.6, 0.25], [0.85, 0]], s.out);
    const sn = this._osc(s, at, 'sine', 220); this._sweep(sn.frequency, at, 220, [[0.7, 1760]]);
    this._voice(sn, null, at, [[0.6, 0.2], [0.85, 0]], s.out);
    const cut = this._filter('bandpass', 5000, 2); this._sweep(cut.frequency, at + 0.75, 5000, [[0.35, 1500]]);
    this._voice(this._src(s, at), cut, at, [[0.74, 0.001], [0.77, 0.8], [1.1, 0]], s.out);
    this._voice(this._src(s, at, 0.4), this._filter('lowpass', 110, 1), at, [[0.8, 0.001], [0.85, 1.0], [2.5, 0.5], [7.5, 0]], s.out);
    const sub = this._osc(s, at, 'sine', 40); this._sweep(sub.frequency, at + 0.8, 40, [[4.2, 25]]);
    this._voice(sub, null, at, [[0.8, 0.001], [0.9, 0.8], [5, 0]], s.out);
    this._ring(s, at + 0.75, { pitch: 0.8 }, 0.6);
    return at + 7.6;
  }
  _domain(s, at) {
    const lfo = this._osc(s, at, 'sine', 5.2), depth = this.ctx.createGain(); depth.gain.value = 2.5; lfo.connect(depth);
    for (const f of [220, 277.2, 329.6, 440]) { const o = this._osc(s, at, 'sine', f); depth.connect(o.frequency); this._voice(o, null, at, [[1.0, 0.22], [3.5, 0.22], [5, 0]], s.out); }
    this._ring(s, at, { pitch: 1.1 }, 0.8);
    return at + 5.2;
  }
  _starfall(s, at, o = {}) {
    const T = Math.max(0.5, o.time || 4);
    const r = this._filter('bandpass', 3000, 1.4); this._sweep(r.frequency, at, 3000, [[T, 250]]);
    this._voice(this._src(s, at, 0.8), r, at, [[0.3, 0.15], [T, 1.0], [T + 0.15, 0]], s.out);
    const w = this._filter('bandpass', 2400, 10); this._sweep(w.frequency, at, 2400, [[T, 500]]);
    this._voice(this._src(s, at), w, at, [[0.3, 0.05], [T * 0.9, 0.3], [T + 0.1, 0]], s.out);
    return at + T + 0.2;
  }

  // A sound that lasts until stopped: a tornado, a fire, the caster's own charge.
  _loop(kind, o) {
    const c = this.ctx, dead = { kind, alive: false, set() {}, stop() {} };
    if (!c || !this.on) return dead;
    // (at most four: the oldest gives way)
    if (this.loops.length >= MAX_LOOPS) this.loops.shift().stop();
    const now = c.currentTime, h = { kind, alive: true, srcs: [], out: c.createGain(), air: this._filter('lowpass', 16000, 0.5), params: null };
    h.out.gain.value = 0; h.out.connect(h.air); h.air.connect(this.fx);
    const v = (src, filter, gain) => { const g = c.createGain(); g.gain.value = gain; if (filter) { src.connect(filter); filter.connect(g); } else src.connect(g); g.connect(h.out); return g; };
    if (kind === 'tornado') {
      v(this._src(h, now, 0.5), this._filter('lowpass', 240, 0.8), 0.7);
      const howl = this._filter('bandpass', 650, 3), lfo = this._osc(h, now, 'sine', 0.37), d = c.createGain(); d.gain.value = 180; lfo.connect(d); d.connect(howl.frequency);
      v(this._src(h, now), howl, 0.35);
      h.params = (p) => howl.frequency.setTargetAtTime(450 + 400 * Math.min(1, p), c.currentTime, 0.3);
    } else if (kind === 'roar') {
      const body = v(this._src(h, now, 0.55), this._filter('lowpass', 650, 0.6), 0.6);
      // (its flicker: a slow noise riding on the body's loudness)
      const fl = c.createGain(); fl.gain.value = 0.35; this._src(h, now, 0.04).connect(fl); fl.connect(body.gain);
      v(this._src(h, now, 1, this.crackle), this._filter('highpass', 1300, 0.7), 0.45);
    } else if (kind === 'charge') {
      // the power's own voice: wind airy, fire a growl, gravity deep, the sword a clear tone
      const base = { wind: [330, 'triangle'], fire: [110, 'sawtooth'], gravity: [55, 'sine'], sword: [660, 'sine'] }[o.of] || [220, 'triangle'];
      const lp = this._filter('lowpass', 400, 2), a = this._osc(h, now, base[1], base[0]), b = this._osc(h, now, base[1], base[0] * 1.005);
      a.connect(lp); b.connect(lp); const tg = c.createGain(); tg.gain.value = 0.25; lp.connect(tg); tg.connect(h.out);
      const hiss = this._filter('bandpass', 800, 2); v(this._src(h, now), hiss, 0.15);
      h.params = (p) => { const t = c.currentTime, k = Math.min(1, Math.max(0, p)); a.frequency.setTargetAtTime(base[0] * (1 + k), t, 0.05); b.frequency.setTargetAtTime(base[0] * 1.005 * (1 + k), t, 0.05); lp.frequency.setTargetAtTime(400 + 3600 * k, t, 0.05); hiss.frequency.setTargetAtTime(800 + 2200 * k, t, 0.05); };
    }
    const self = this;
    h.set = function (power, dist) {
      if (!this.alive) return;
      const t = c.currentTime;
      this.out.gain.setTargetAtTime(powerLoudness(kind, kind === 'charge' ? 0.6 + 0.6 * Math.min(1, power ?? 0) : power ?? 1, dist), t, 0.1);
      this.air.frequency.setTargetAtTime(airCutoff(dist), t, 0.2);
      this.params?.(power ?? 0);
    };
    h.stop = function () {
      if (!this.alive) return;
      this.alive = false;
      const t = c.currentTime; this.out.gain.cancelScheduledValues?.(t); this.out.gain.setTargetAtTime(0, t, 0.12);
      for (const x of this.srcs) { try { x.stop(t + 0.6); } catch (e) { /* already stopped */ } }
      const i = self.loops.indexOf(this); if (i >= 0) self.loops.splice(i, 1);
    };
    h.set(o.power ?? (kind === 'charge' ? 0 : 1), o.dist || 0);
    this.loops.push(h);
    return h;
  }

  setOn(on) {
    this.on = on;
    if (on) this.start();
    if (this.master) this.master.gain.setTargetAtTime(on ? 0.9 : 0, this.ctx.currentTime, 0.05);
    this._rest();
  }
  // The page shown or hidden: a hidden page makes no sound and does no audio work.
  setAwake(awake) { this.awake = awake; this._rest(); }
  // The audio engine runs only while there is something to hear (it is stopped a moment
  // after the fade, so switching off does not click).
  _rest() {
    const c = this.ctx; if (!c) return;
    clearTimeout(this.restTimer);
    if (this.on && this.awake) c.resume?.();
    else this.restTimer = setTimeout(() => { if (!(this.on && this.awake)) c.suspend?.(); }, this.awake ? 300 : 0);
  }

  // A short thud (a footstep, a landing): strength 0..1.
  thud(strength, pitch = 1) {
    const c = this.ctx; if (!c || !this.on) return;
    const t = c.currentTime, src = c.createBufferSource(); src.buffer = this.noise; src.loop = true;
    src.playbackRate.value = 0.5 + Math.random() * 0.3;
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 170 * pitch; f.Q.value = 1.2;
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.9 * strength, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14 + 0.2 * strength);
    src.connect(f); f.connect(g); g.connect(this.master); src.start(t, Math.random()); src.stop(t + 0.5);
  }

  // Two rising notes: a place found.
  chime() {
    const c = this.ctx; if (!c || !this.on) return;
    const t = c.currentTime;
    [[523.25, 0], [783.99, 0.14], [1046.5, 0.28]].forEach(([f, at]) => {
      const o = c.createOscillator(), g = c.createGain(); o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t + at); g.gain.exponentialRampToValueAtTime(0.16, t + at + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + at + 0.9);
      o.connect(g); g.connect(this.master); o.start(t + at); o.stop(t + at + 1);
    });
  }

  // Every frame. s: { airDensity (kg/m3 at the traveller, 0 in vacuum), speed (m/s), onFoot,
  // airborne, throttle (0..1), boost, flying, warp (0..1), landed (m/s, once, or 0) }
  update(dt, s) {
    const c = this.ctx; if (!c) return;
    const t = c.currentTime, set = (p, v, k = 0.15) => p.setTargetAtTime(v, t, k);
    // wind: the air's own (a breeze even standing still) and the air rushing past
    const air = Math.min(1, Math.pow(Math.max(0, s.airDensity) / 1.2, 0.33));            // Earth 1, Mars 0.26, Titan 1 (capped), Pluto 0.04
    const pass = Math.min(1, s.speed / 120);
    // (the weather's wind is heard standing still: a gale howls)
    const blow = Math.min(1, Math.max(pass, (s.wind || 0) / 45));
    set(this.wind.g.gain, air * (0.10 + 0.6 * blow)); set(this.wind.f.frequency, 260 + 900 * blow + 120 * Math.sin(t * 0.31));
    set(this.gust.g.gain, air * 0.06 * (0.5 + 0.5 * Math.sin(t * 0.17) * Math.sin(t * 0.059)) * (1 + 2.5 * blow));
    const rn = Math.min(1, (s.rain || 0) / 9);
    set(this.rainV.g.gain, 0.11 * Math.sqrt(rn), 0.4); set(this.rainLow.g.gain, 0.10 * rn, 0.4);
    // the storm's rumble, dying away between the claps
    this.rumbleLevel = (this.rumbleLevel || 0) * Math.exp(-dt / 14);
    if (this.rumble) { set(this.rumble.g.gain, air * 0.085 * this.rumbleLevel, 0.8); set(this.rumble.f.frequency, 80 + 40 * this.rumbleLevel); }
    // flight: the suit's thrust, heard through the suit (so in vacuum too), louder with the stick
    const fly = s.flying ? 0.05 + 0.22 * s.throttle + (s.boost ? 0.12 : 0) : 0;
    set(this.rush.g.gain, fly); set(this.rush.f.frequency, 160 + 500 * s.throttle + (s.boost ? 500 : 0));
    set(this.shimmer.g.gain, 0.16 * s.warp, 0.3); set(this.shimmer.f.frequency, 1800 + 3000 * s.warp);
    set(this.hum.gain, 0.045); set(this.air.g.gain, 0.012 + 0.006 * Math.sin(t * 1.3));
    // footsteps: one every stride
    if (s.onFoot && !s.airborne && s.speed > 0.4) {
      this.steps += s.speed * dt;
      const stride = s.speed > 9 ? 2.6 : s.speed > 3 ? 1.5 : 0.75;
      if (this.steps > stride) { this.steps = 0; this.thud(0.16 + Math.min(0.2, s.speed * 0.012), 0.9 + Math.random() * 0.3); }
    } else this.steps = 0.5;
    if (s.landed > 0.5) this.thud(Math.min(1, 0.25 + s.landed * 0.05), 0.7);
  }
}
