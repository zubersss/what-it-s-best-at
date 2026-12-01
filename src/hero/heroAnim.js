// Which of the rigged character's clips play, and how much of each (the clips are the
// owner's, made with the model: Idle, Walk, Run, Sprint, Jump, Hover, Flight, Landing).
// Hero (hero.js) still decides where the figure is, which way it faces and how far it lies
// along its flight; this turns that state into a pose of the skeleton (heroRig.js).
//
// On foot: Idle, Walk, Run and Sprint by the pace, the three gaits kept in step (one shared
// phase, each clip read from where its left foot is furthest forward) and played faster or
// slower with the pace; in the air on foot (a jump, a fall) the Jump clip's rising and
// falling frames by the vertical speed; after a touch-down the Landing clip from its
// contact, more of it the harder the landing. Flying: Hover, and Flight by how much the
// figure flies. The clips move the hips about (a jump rises, the landing falls three
// metres, the flight leans): where the game does that itself the hips are held.
import { HeroRig } from './heroRig.js';

const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// the pace a clip was made for (m/s, at the figure's size), and how far its speed may be bent
const PACE = { Walk: 1.75, Run: 4.4, Sprint: 8.0 }, BEND = [0.55, 1.7];
const LAND_RATE = 1.7;        // the Landing clip is played this much faster than made (its recovery is 1.7 s long)

export class HeroAnim {
  constructor(rig) {
    this.rig = rig; this.phase = 0; this.time = 0;
    const J = (n) => rig.names.indexOf(n), hips = J('Hips'), left = J('LeftFoot');
    // each gait's phase (0..1) at which the left foot is furthest ahead of the hips
    this.lead = {};
    for (const name of ['Walk', 'Run', 'Sprint']) {
      const c = rig.clips[name]; let best = -1e9, at = 0;
      for (let f = 0; f < c.frames - 1; f++) { rig.sample(name, f / c.fps, rig.pose, true); rig.solve(); const z = rig.world[left * 12 + 11] - rig.world[hips * 12 + 11]; if (z > best) { best = z; at = f; } }
      this.lead[name] = at / (c.frames - 1);
    }
    // the hips as the figure stands (Idle's first frame): held wherever the game moves the body itself
    this.stand = Float32Array.from(rig.sample('Idle', 0, new Float32Array(rig.count * 7)).subarray(0, 7));
    // the Jump clip's top, and the Landing clip's contact (the frame its hips come down to standing height)
    const top = (name) => { const c = rig.clips[name]; let b = -1e9, at = 0; for (let f = 0; f < c.frames; f++) if (c.pos[f * rig.count * 3 + 1] > b) { b = c.pos[f * rig.count * 3 + 1]; at = f; } return at / c.fps; };
    this.jumpTop = top('Jump');
    { const c = rig.clips.Landing; let f = 0; while (f < c.frames - 1 && c.pos[f * rig.count * 3 + 1] > this.stand[1]) f++; this.landAt = Math.max(0, f / c.fps - 0.03); let low = 1e9, lf = f; for (let k = f; k < c.frames; k++) if (c.pos[k * rig.count * 3 + 1] < low) { low = c.pos[k * rig.count * 3 + 1]; lf = k; } let e = lf; while (e < c.frames - 1 && c.pos[e * rig.count * 3 + 1] < this.stand[1] - 0.5) e++; this.landEnd = Math.min(c.duration, e / c.fps + 0.5); }
    // how far each clip's hips are lifted or dropped to put its boots on the game's ground
    // (the skeleton's own units; make-hero-rig measured each clip's ground)
    this.drop = {}; const idle = rig.clips.Idle.ground ?? 0;
    for (const c of Object.values(rig.clips)) this.drop[c.name] = ((idle - (c.ground ?? idle)) / rig.root[5]) / (rig.unit || 1);
    this._layers = []; this._b = new Float32Array(rig.count * 7); this._acc = new Float32Array(rig.count * 7);
    this.w = {};                                   // the weights last used (read by tests and the tools)
  }

  // st: { foot 0..1 (on foot), speed (m/s over the ground), air 0..1 (off the ground while on
  //       foot), vUp (m/s), fly 0..1 (how much it flies), since (s since the last touch-down),
  //       landSpeed (m/s it came down at) }
  update(dt, st) {
    const rig = this.rig, n = rig.count, P = rig.pose, B = this._b;
    this.time += dt;
    const foot = Math.min(1, Math.max(0, st.foot ?? 0)), speed = st.speed || 0, air = Math.min(1, Math.max(0, st.air || 0)), fly = Math.min(1, Math.max(0, st.fly || 0));
    // ---- the gaits ---------------------------------------------------------------------------
    const wWalk0 = ss(0.15, 1.2, speed), wRun0 = ss(2.0, 4.2, speed), wSpr0 = ss(7.0, 13.0, speed);
    const g = { Idle: 1 - wWalk0, Walk: wWalk0 * (1 - wRun0), Run: wRun0 * (1 - wSpr0), Sprint: wSpr0 };
    let rate = 0, gw = 0;
    for (const name of ['Walk', 'Run', 'Sprint']) { if (g[name] <= 0) continue; const k = Math.min(BEND[1], Math.max(BEND[0], speed / PACE[name])); rate += g[name] * k / rig.clips[name].duration; gw += g[name]; }
    if (gw > 0) this.phase = (this.phase + dt * rate / gw) % 1;
    // ---- on foot, in the air, landing ----------------------------------------------------------
    const since = st.since ?? 99, hard = Math.min(1, Math.max(0, ((st.landSpeed || 0) - 1.5) / 6));
    const lt = this.landAt + Math.max(0, since) * LAND_RATE, lEnd = this.landEnd;
    const land = since >= 0 && lt < lEnd ? hard * (1 - ss(lEnd - 0.45, lEnd, lt)) * (1 - ss(0.8, 2.5, speed)) * (1 - air) : 0;
    const jt = this.jumpTop - Math.min(1, Math.max(-1, (st.vUp || 0) / 3.5)) * 0.22;
    const L = this._layers; L.length = 0;
    const add = (name, time, weight, loop, hold) => { if (weight > 1e-3) L.push({ name, time, weight, loop, hold }); };
    const ground = foot * (1 - air) * (1 - land);
    add('Idle', this.time, ground * g.Idle, true, 0);
    for (const name of ['Walk', 'Run', 'Sprint']) add(name, (this.phase + this.lead[name]) * rig.clips[name].duration, ground * g[name], true, 0);
    add('Landing', lt, foot * (1 - air) * land, false, 0);
    add('Jump', jt, foot * air, false, 2);
    // ---- flying -------------------------------------------------------------------------------
    // (Flight is not a loop: it drifts through a flying pose; read there and back)
    add('Hover', this.time, (1 - foot) * (1 - fly), true, 1);
    // (the flying pose: arms stretched ahead, legs trailing, made by rule on the owner's skeleton
    // (scripts/make-hero-rig.mjs, "Superman"; the owner: "the superman animation flying pose
    // instead of mine"): a loop. A file without it flies in the model's own Flight clip, read
    // there and back as before.)
    if (rig.clips.Superman) add('Superman', this.time, (1 - foot) * fly, true, 2);
    else { const fd = rig.clips.Flight.duration, ft = this.time % (2 * fd); add('Flight', ft < fd ? ft : 2 * fd - ft, (1 - foot) * fly, false, 2); }
    // ---- blended ------------------------------------------------------------------------------
    // (hold 1: the hips' place is the standing one, the clip's sway about its own mean kept;
    //  hold 2: the hips' place and turn are the standing ones: the game lays the body along
    //  its flight, and moves it up and down in a jump)
    let total = 0; const A = this._acc; A.fill(0); this.w = {};
    for (const l of L) {
      rig.sample(l.name, l.time, B, l.loop);
      if (l.hold === 0) B[1] += this.drop[l.name];
      if (l.hold === 2) for (let e = 0; e < 7; e++) B[e] = this.stand[e];
      else if (l.hold === 1) { B[0] = this.stand[0]; B[2] = this.stand[2]; }
      for (let j = 0; j < n; j++) {
        const o = j * 7; let dot = 0; if (total > 0) for (let e = 3; e < 7; e++) dot += A[o + e] * B[o + e];
        const s = dot < 0 ? -l.weight : l.weight;
        for (let e = 0; e < 3; e++) A[o + e] += B[o + e] * l.weight;
        for (let e = 3; e < 7; e++) A[o + e] += B[o + e] * s;
      }
      total += l.weight; this.w[l.name] = (this.w[l.name] || 0) + l.weight;
    }
    if (total <= 0) { P.set(rig.rest); } else for (let j = 0; j < n; j++) { const o = j * 7; for (let e = 0; e < 3; e++) P[o + e] = A[o + e] / total; const q = Math.hypot(A[o + 3], A[o + 4], A[o + 5], A[o + 6]) || 1; for (let e = 3; e < 7; e++) P[o + e] = A[o + e] / q; }
    rig.solve();
    // ---- a power cast: the upper body posed by rule over whatever plays (below) ----------------
    // (st.cast null, or of no weight: nothing here runs, and the pose is the clips' to the last bit)
    if (st.cast && st.cast.w > 1e-4) this._caster().apply(st.cast, dt);
    else if (this._cp) this._cp.idle();
    return P;
  }

  _caster() { return this._cp || (this._cp = new CastPose(this)); }
}
export { HeroRig };

// ================================================================================================
// The powers' cast poses (docs/briefs/powers.md, part B). The owner's model has no clip of a cast,
// a throw or a cut, so the arms, the hands, the spine and the head are posed by rule over any clip
// (a stand, a run, the hover), as the flying pose "Superman" was made by rule from the standing one:
// each bone of a chain swung the shortest way to where it is wanted, parents first.
//
// A gesture is two or three key poses: k0, held while the ability is charged (the wind-up), k1 a
// moment on the way (an arc: a cut passes through it), k2 where the strike ends; and its times: go
// (from k0 to k2), hold (k2 held), back (eased back to the clip). Directions are [left, up, ahead]
// in the AIM'S frame: ahead toward the aim point, up toward the sky made square to it, left the
// figure's left; pk says how much of the aim's pitch the frame takes (0: level, 1: all of it: a
// hand raised to the sky stays raised whatever is aimed at). For an arm: d where the wrist is from
// the shoulder, r how far (1: the arm straight), pole the way the elbow points; then the hand: palm
// (the way the palm faces) and fingers (the way they point), or for the sword arm blade (the way
// the jian's blade points; its edge faces the way the gesture swings it, spin). lean: the spine bent
// forward (rad), twist: turned to the left (rad) on top of the turn toward the aim. circle: the hand
// circling (rad) while held. The left arm's d is to its own side when l > 0.
// ================================================================================================
const R_ = 'R', L_ = 'L';
export const GESTURES = {
  'wind.gale': { go: 0.12, hold: 0.25, back: 0.45,
    k0: { lean: -0.06, pk: 0.5, R: { d: [0.15, -0.45, 0.55], r: 0.42, palm: [0, 0, 1], fingers: [0, 1, 0.2] }, L: { d: [0.1, -0.5, 0.75], r: 0.6, palm: [-0.4, 0, 1], fingers: [0, 1, 0] } },
    k2: { lean: 0.12, pk: 1, R: { d: [0.1, 0.02, 1], r: 0.98, palm: [0, 0.1, 1], fingers: [0, 1, -0.15] }, L: { d: [0.3, -0.8, -0.25], r: 0.75, palm: [0, -1, 0], fingers: [0, 0, 1] } } },
  'wind.blade': { go: 0.14, hold: 0.2, back: 0.45,
    k0: { lean: -0.04, twist: 0.35, pk: 0.6, R: { d: [0.75, 0.0, 0.55], r: 0.55, palm: [0, -1, 0], fingers: [1, 0, 0.2] } },
    k1: { lean: 0.02, twist: 0, pk: 0.8, R: { d: [0.05, 0.02, 1], r: 0.95, palm: [0, -1, 0], fingers: [0, 0, 1] } },
    k2: { lean: 0.06, twist: -0.3, pk: 1, R: { d: [-0.85, 0, 0.5], r: 1, palm: [0, -1, 0], fingers: [-0.8, 0, 0.6] } } },
  'wind.tornado': { go: 0.2, hold: 0.9, back: 0.6,
    k0: { lean: 0.04, pk: 0.4, R: { d: [0.05, -0.85, 0.5], r: 0.7, palm: [0, 1, 0], fingers: [0, 0, 1] } },
    k2: { lean: -0.04, pk: 1, circle: 0.14, R: { d: [0.1, 0.25, 1], r: 0.95, palm: [0, 1, 0.3], fingers: [0, 0.2, 1] } } },
  'wind.cyclone': { go: 0.15, hold: 0.35, back: 0.6,
    k0: { lean: 0.15, pk: 0.4, R: { d: [0.65, -0.3, 0.7], r: 0.45, palm: [0, 0, -1], fingers: [0.5, 0.8, 0] }, L: { d: [-0.65, -0.25, 0.72], r: 0.45, palm: [0, 0, -1], fingers: [-0.5, 0.8, 0] } },
    k2: { lean: -0.12, pk: 0.4, R: { d: [-0.95, -0.05, 0.35], r: 1, palm: [-1, 0, 0.2], fingers: [0, 1, 0] }, L: { d: [0.95, -0.05, 0.35], r: 1, palm: [1, 0, 0.2], fingers: [0, 1, 0] } } },
  'fire.fireball': { go: 0.1, hold: 0.2, back: 0.45,
    k0: { lean: -0.08, twist: -0.3, pk: 0.5, R: { d: [-0.35, 0.2, -0.45], r: 0.42, palm: [0.2, 0.3, 1], fingers: [0, 1, -0.3] }, L: { d: [0.05, 0.0, 1], r: 0.85, palm: [0, 0, 1], fingers: [0, 1, 0] } },
    // (the throw passes by the ear: straight from behind the shoulder to ahead, the arm swung out to the side)
    k1: { R: { d: [-0.25, 0.35, 0.5], r: 0.6, palm: [0, 0.2, 1], fingers: [0, 1, 0] } },
    k2: { lean: 0.15, twist: 0.2, pk: 1, R: { d: [0.12, 0.02, 1], r: 1, palm: [0, 0, 1], fingers: [0, 1, 0] }, L: { d: [0.3, -0.75, -0.3], r: 0.75, palm: [0, -1, 0], fingers: [0, 0, 1] } } },
  'fire.stream': { go: 0.15, hold: 0.4, back: 0.5, held: true,
    k0: { lean: 0.05, twist: -0.35, pk: 0.5, R: { d: [-0.2, -0.75, 0.35], r: 0.55, palm: [0.6, 0.2, 0.6], fingers: [0, 0.3, 1] }, L: { d: [-0.55, -0.6, 0.45], r: 0.6, palm: [-0.6, 0.2, 0.6], fingers: [0, 0.3, 1] } },
    k2: { lean: 0.1, pk: 1, R: { d: [0.18, 0, 1], r: 0.95, palm: [0, 0, 1], fingers: [0, 1, 0] }, L: { d: [-0.18, 0, 1], r: 0.95, palm: [0, 0, 1], fingers: [0, 1, 0] } } },
  'fire.firestorm': { go: 0.28, hold: 0.3, back: 0.5,
    k0: { lean: -0.15, pk: 0, R: { d: [-0.1, 0.95, 0.25], r: 1, palm: [0, 0, 1], fingers: [0, 1, 0], pole: [-1, 0.2, -0.3] }, L: { d: [0.4, 0.85, 0.2], r: 1, palm: [0, 0, 1], fingers: [0.3, 1, 0], pole: [1, 0.2, -0.3] } },
    k1: { lean: 0, pk: 0.5, R: { d: [-0.15, 0.6, 0.8], r: 1, palm: [0, -0.3, 1], fingers: [0, 1, 0.3] }, L: { d: [0.6, 0.5, 0.5], r: 1, palm: [0, 0, 1], fingers: [0.5, 1, 0] } },
    k2: { lean: 0.15, pk: 1, R: { d: [-0.05, -0.15, 1], r: 1, palm: [0, -1, 0.3], fingers: [0, 0, 1] }, L: { d: [0.85, -0.1, 0.5], r: 1, palm: [0.3, -1, 0], fingers: [1, 0, 0.3] } } },
  'fire.inferno': { go: 0.2, hold: 0.35, back: 0.6,
    k0: { lean: -0.2, pk: 0, R: { d: [0.25, 1, 0.15], r: 0.95, palm: [1, 0, 0.2], fingers: [0, 1, 0], pole: [-1, 0.2, -0.2] }, L: { d: [-0.25, 1, 0.15], r: 0.95, palm: [-1, 0, 0.2], fingers: [0, 1, 0], pole: [1, 0.2, -0.2] } },
    k2: { lean: 0.2, pk: 1, R: { d: [0.12, -0.1, 1], r: 1, palm: [0, 0, 1], fingers: [0, 1, 0] }, L: { d: [-0.12, -0.1, 1], r: 1, palm: [0, 0, 1], fingers: [0, 1, 0] } } },
  'gravity.crush': { go: 0.14, hold: 0.4, back: 0.7,
    k0: { lean: -0.15, pk: 0.3, R: { d: [-0.3, 0.9, 0.3], r: 0.95, palm: [0, 0.3, 1], fingers: [0, 1, 0], pole: [-1, 0.2, 0] }, L: { d: [0.3, 0.9, 0.3], r: 0.95, palm: [0, 0.3, 1], fingers: [0, 1, 0], pole: [1, 0.2, 0] } },
    k2: { lean: 0.35, pk: 0.6, R: { d: [-0.15, -0.8, 0.6], r: 0.95, palm: [0, -1, 0], fingers: [0, 0, 1] }, L: { d: [0.15, -0.8, 0.6], r: 0.95, palm: [0, -1, 0], fingers: [0, 0, 1] } } },
  'gravity.uplift': { go: 0.3, hold: 0.5, back: 0.7,
    k0: { lean: 0.2, pk: 0.5, R: { d: [-0.1, -0.85, 0.5], r: 0.8, palm: [0, 1, 0], fingers: [0.3, 0, 1] }, L: { d: [0.1, -0.85, 0.5], r: 0.8, palm: [0, 1, 0], fingers: [-0.3, 0, 1] } },
    k2: { lean: -0.1, pk: 0.6, R: { d: [-0.15, 0.55, 0.85], r: 0.95, palm: [0, 1, 0.2], fingers: [0, 0.3, 1] }, L: { d: [0.15, 0.55, 0.85], r: 0.95, palm: [0, 1, 0.2], fingers: [0, 0.3, 1] } } },
  // (the uplift's throw: the same button pressed again while the disc floats)
  'gravity.throw': { go: 0.15, hold: 0.25, back: 0.5,
    k0: { lean: -0.2, pk: 0.3, R: { d: [-0.2, 0.9, -0.2], r: 0.8, palm: [0, 0.5, 1], fingers: [0, 1, 0], pole: [-1, 0.2, 0] }, L: { d: [0.2, 0.9, -0.2], r: 0.8, palm: [0, 0.5, 1], fingers: [0, 1, 0], pole: [1, 0.2, 0] } },
    k2: { lean: 0.25, pk: 1, R: { d: [0.1, 0.05, 1], r: 1, palm: [0, 0, 1], fingers: [0, 1, 0] }, L: { d: [-0.1, 0.05, 1], r: 1, palm: [0, 0, 1], fingers: [0, 1, 0] } } },
  'gravity.singularity': { go: 0.25, hold: 0.9, back: 0.8,
    k0: { lean: 0.05, pk: 0.6, R: { d: [0.4, -0.35, 0.8], r: 0.5, palm: [1, 0, 0.2], fingers: [0, 0.5, 1] }, L: { d: [-0.4, -0.35, 0.8], r: 0.5, palm: [-1, 0, 0.2], fingers: [0, 0.5, 1] } },
    k2: { lean: 0.1, pk: 1, circle: 0.04, R: { d: [0.16, 0.05, 1], r: 0.85, palm: [1, 0, 0.35], fingers: [0, 0.35, 1] }, L: { d: [-0.16, 0.05, 1], r: 0.85, palm: [-1, 0, 0.35], fingers: [0, 0.35, 1] } } },
  'gravity.starfall': { go: 0.32, hold: 0.5, back: 0.6,
    k0: { lean: -0.2, pk: 0, R: { d: [-0.05, 1, 0.12], r: 1, palm: [0, 0, 1], fingers: [0, 1, 0], pole: [-1, 0, -0.3] }, L: { d: [0.4, -0.75, 0.3], r: 0.7, palm: [-0.5, -1, 0], fingers: [0, 0, 1] } },
    k1: { lean: 0, pk: 0.5, R: { d: [-0.1, 0.7, 0.7], r: 1, palm: [0, -0.3, 1], fingers: [0, 1, 0.3] } },
    k2: { lean: 0.2, pk: 1, R: { d: [0, -0.1, 1], r: 1, palm: [0, -1, 0.2], fingers: [0, 0, 1] }, L: { d: [0.4, -0.75, 0.3], r: 0.7, palm: [-0.5, -1, 0], fingers: [0, 0, 1] } } },
  // the sword's: the right hand holds the jian (hero/sword.js); the left makes the sword seal
  'sword.qi': { go: 0.12, hold: 0.22, back: 0.55, sword: true, spin: [0, 1, 0],
    k0: { lean: -0.04, twist: -0.45, pk: 0.6, R: { d: [-0.8, 0.1, 0.2], r: 0.75, blade: [-0.45, 0.08, -0.9] }, L: { d: [0.35, -0.4, 0.85], r: 0.55, palm: [-1, 0, 0], fingers: [0, 0.3, 1] } },
    k1: { lean: 0.02, twist: 0, pk: 0.8, R: { d: [0, 0.05, 1], r: 1, blade: [0.5, 0.02, 0.87] } },
    k2: { lean: 0.08, twist: 0.4, pk: 1, R: { d: [0.8, 0, 0.5], r: 0.85, blade: [0.85, 0, -0.5] }, L: { d: [0.6, -0.5, -0.5], r: 0.7, palm: [0, -1, 0], fingers: [0, 0, -1] } } },
  'sword.myriad': { go: 0.25, hold: 0.9, back: 0.6, sword: true, spin: [1, 0, 0],
    k0: { lean: 0, pk: 0, R: { d: [0.1, -0.5, 0.75], r: 0.5, blade: [0, 1, 0.15] }, L: { d: [-0.25, -0.35, 0.9], r: 0.45, palm: [-1, 0, 0], fingers: [0, 1, 0] } },
    k2: { lean: -0.12, pk: 0, R: { d: [-0.1, 1, 0.2], r: 1, blade: [0, 0.75, 0.66], pole: [-1, 0, -0.2] }, L: { d: [-0.2, -0.3, 0.9], r: 0.45, palm: [-1, 0, 0.2], fingers: [0, 1, 0.1] } } },
  'sword.cleave': { go: 0.2, hold: 0.35, back: 0.7, sword: true, spin: [1, 0, 0],
    k0: { lean: -0.2, pk: 0, R: { d: [-0.2, 1, -0.15], r: 0.85, blade: [0, 0.25, -1], pole: [-1, 0.3, 0] }, L: { d: [0.3, 0.3, 0.9], r: 0.7, palm: [-1, 0, 0], fingers: [0, 1, 0.3] } },
    k1: { lean: 0.05, pk: 0.4, R: { d: [-0.1, 0.75, 0.65], r: 1, blade: [0, 0.95, 0.3] } },
    k2: { lean: 0.35, pk: 0.8, R: { d: [0.05, -0.35, 0.95], r: 1, blade: [0, -0.75, 0.66] }, L: { d: [0.4, -0.7, -0.3], r: 0.75, palm: [0, -1, 0], fingers: [0, 0, 1] } } },
  'sword.domain': { go: 0.3, hold: 1.3, back: 0.8, sword: true, spin: [1, 0, 0],
    k0: { lean: 0, pk: 0, R: { d: [0.3, -0.55, 0.75], r: 0.5, blade: [0, 1, 0.1] }, L: { d: [-0.3, -0.5, 0.8], r: 0.5, palm: [-1, 0, 0], fingers: [0, 1, 0] } },
    k2: { lean: -0.05, pk: 0, R: { d: [0.3, -0.15, 0.95], r: 0.5, blade: [0.05, 1, 0.05] }, L: { d: [-0.32, -0.1, 0.95], r: 0.48, palm: [-1, 0, 0], fingers: [0.05, 1, 0] } } },
};
// (which arms each moves)
for (const g of Object.values(GESTURES)) g.arms = [R_, L_].filter((a) => g.k0[a] || g.k2[a]);

// The gesture of an ability (null: none; the figure does not answer).
export const gestureOf = (power, ability) => (power && ability ? GESTURES[`${power}.${ability}`] || null : null);
// A gesture's length once cast (s): to the end of its easing back.
export const castLength = (g) => g.go + g.hold + g.back;

// How much of a gesture is on the figure (0..1): at a time t (s) since the cast, starting from
// `from` (what the last one left on it: a charge's wind-up flows into its cast), or while charging
// after `held` s. Pure: the figure (hero.js), the tools and the tests ask the same.
export function castWeight(g, phase, t, from = 0) {
  if (!g) return 0;
  if (phase === 'charge') return from + (1 - from) * ss(0, 0.16, t);
  const end = g.go + g.hold;
  return t < end ? from + (1 - from) * ss(0, 0.7 * g.go + 0.03, t) : 1 - ss(end, end + g.back, t);
}
// How far the figure in flight stands upright for it (0..1): the same, slower to come (an
// upright swing in a tenth of a second was a snap) and later to go.
export function castStance(g, phase, t, from = 0) {
  if (!g) return 0;
  if (phase === 'charge') return from + (1 - from) * ss(0, 0.3, t);
  const end = g.go + g.hold;
  return t < end ? from + (1 - from) * ss(0, Math.max(0.25, 0.7 * g.go + 0.03), t) : 1 - ss(end, end + g.back + 0.3, t);
}

// ---- sums on quaternions [x, y, z, w] and vectors, written into `o` (nothing made a frame) -----
function qmul(a, b, o) {
  const ax = a[0], ay = a[1], az = a[2], aw = a[3], bx = b[0], by = b[1], bz = b[2], bw = b[3];
  o[0] = aw * bx + ax * bw + ay * bz - az * by; o[1] = aw * by - ax * bz + ay * bw + az * bx; o[2] = aw * bz + ax * by - ay * bx + az * bw; o[3] = aw * bw - ax * bx - ay * by - az * bz;
  return o;
}
function qnorm(o) { const l = Math.hypot(o[0], o[1], o[2], o[3]) || 1; o[0] /= l; o[1] /= l; o[2] /= l; o[3] /= l; return o; }
function qaxis(x, y, z, ang, o) { const s = Math.sin(ang / 2), l = Math.hypot(x, y, z) || 1; o[0] = x / l * s; o[1] = y / l * s; o[2] = z / l * s; o[3] = Math.cos(ang / 2); return o; }
function qrot(q, v, o) {
  const x = q[0], y = q[1], z = q[2], w = q[3], tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
  o[0] = v[0] + w * tx + y * tz - z * ty; o[1] = v[1] + w * ty + z * tx - x * tz; o[2] = v[2] + w * tz + x * ty - y * tx;
  return o;
}
// the shortest turn taking unit a to unit b
function qfromTo(a, b, o) {
  const d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  if (d < -0.99999) { let x = 0, y = -a[2], z = a[1]; if (Math.hypot(y, z) < 1e-3) { x = a[2]; y = 0; z = -a[0]; } return qaxis(x, y, z, Math.PI, o); }
  o[0] = a[1] * b[2] - a[2] * b[1]; o[1] = a[2] * b[0] - a[0] * b[2]; o[2] = a[0] * b[1] - a[1] * b[0]; o[3] = 1 + d;
  return qnorm(o);
}
// a share of a turn (from no turn): q^s, for s in 0..1
function qpart(q, s, o) {
  const w = Math.min(1, Math.max(-1, q[3])), ang = 2 * Math.acos(Math.abs(w)), sg = w < 0 ? -1 : 1, l = Math.hypot(q[0], q[1], q[2]);
  if (l < 1e-9 || ang < 1e-9) { o[0] = o[1] = o[2] = 0; o[3] = 1; return o; }
  return qaxis(q[0] * sg, q[1] * sg, q[2] * sg, ang * s, o);
}
// between two turns (k: 0 a .. 1 b), the short way round
function qblend(a, ao, b, bo, k, out, oo) {
  const d = a[ao] * b[bo] + a[ao + 1] * b[bo + 1] + a[ao + 2] * b[bo + 2] + a[ao + 3] * b[bo + 3], s = d < 0 ? -k : k;
  let x = a[ao] * (1 - k) + b[bo] * s, y = a[ao + 1] * (1 - k) + b[bo + 1] * s, z = a[ao + 2] * (1 - k) + b[bo + 2] * s, w = a[ao + 3] * (1 - k) + b[bo + 3] * s;
  const l = Math.hypot(x, y, z, w) || 1; out[oo] = x / l; out[oo + 1] = y / l; out[oo + 2] = z / l; out[oo + 3] = w / l;
}
function vnorm(o) { const l = Math.hypot(o[0], o[1], o[2]) || 1; o[0] /= l; o[1] /= l; o[2] /= l; return o; }
const vdot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function vcross(a, b, o) { const x = a[1] * b[2] - a[2] * b[1], y = a[2] * b[0] - a[0] * b[2], z = a[0] * b[1] - a[1] * b[0]; o[0] = x; o[1] = y; o[2] = z; return o; }
// along the great circle from unit a to unit b
function vslerp(a, b, t, o) {
  const d = Math.min(1, Math.max(-1, vdot(a, b)));
  if (d > 0.9995) { for (let e = 0; e < 3; e++) o[e] = a[e] + (b[e] - a[e]) * t; return vnorm(o); }
  const th = Math.acos(d), s = Math.sin(th), ka = Math.sin((1 - t) * th) / s, kb = Math.sin(t * th) / s;
  for (let e = 0; e < 3; e++) o[e] = a[e] * ka + b[e] * kb;
  return vnorm(o);
}
// the rotation of a rows-of-a-3x4 joint (rig.world) as a quaternion
function rowsQ(W, m, o) {
  const m00 = W[m], m01 = W[m + 1], m02 = W[m + 2], m10 = W[m + 4], m11 = W[m + 5], m12 = W[m + 6], m20 = W[m + 8], m21 = W[m + 9], m22 = W[m + 10], tr = m00 + m11 + m22;
  if (tr > 0) { const s = 0.5 / Math.sqrt(tr + 1); o[3] = 0.25 / s; o[0] = (m21 - m12) * s; o[1] = (m02 - m20) * s; o[2] = (m10 - m01) * s; }
  else if (m00 > m11 && m00 > m22) { const s = 2 * Math.sqrt(1 + m00 - m11 - m22); o[3] = (m21 - m12) / s; o[0] = 0.25 * s; o[1] = (m01 + m10) / s; o[2] = (m02 + m20) / s; }
  else if (m11 > m22) { const s = 2 * Math.sqrt(1 + m11 - m00 - m22); o[3] = (m02 - m20) / s; o[0] = (m01 + m10) / s; o[1] = 0.25 * s; o[2] = (m12 + m21) / s; }
  else { const s = 2 * Math.sqrt(1 + m22 - m00 - m11); o[3] = (m10 - m01) / s; o[0] = (m02 + m20) / s; o[1] = (m12 + m21) / s; o[2] = 0.25 * s; }
  return qnorm(o);
}

// The hand's own axes (columns of its joint's turn): +Y runs along the fingers; the right palm
// faces its -X, the left its +X (measured on the owner's model: the relaxed fingers curl that way,
// and the thumb lies on that side).
export const PALM_SIDE = { R: -1, L: 1 };
// The jian's grip in the right hand (hero/sword.js reads it): the blade leaves the fist on the
// thumb's side (+Z), turned toward the fingers by this angle when wielded (a cut, a thrust), and
// further, nearly along the fingers, when carried (it hangs from the hand along the arm).
export const GRIP_ANGLE = { wield: 0.35, carry: 1.25 };

const UPPER = ['Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'RightShoulder', 'RightArm', 'RightForeArm', 'RightHand', 'LeftShoulder', 'LeftArm', 'LeftForeArm', 'LeftHand'];
const TWIST_MAX = 1.05, SPINE_SHARE = [0.3, 0.3, 0.4], HEAD_SHARE = [0.4, 0.6];

const V3 = () => [0, 0, 0], Q4 = () => [0, 0, 0, 1], UP0 = [0, 1, 0];

class CastPose {
  constructor(anim) {
    const rig = this.rig = anim.rig, J = (n) => { const i = rig.names.indexOf(n); if (i < 0) throw new Error(`no joint ${n}: the cast poses need it`); return i; };
    this.anim = anim;
    this.spine = ['Spine', 'Spine1', 'Spine2'].map(J); this.head = ['Neck', 'Head'].map(J);
    this.arm = { R: { sh: J('RightShoulder'), a: J('RightArm'), f: J('RightForeArm'), h: J('RightHand'), side: -1 }, L: { sh: J('LeftShoulder'), a: J('LeftArm'), f: J('LeftForeArm'), h: J('LeftHand'), side: 1 } };
    this.upper = UPPER.map(J);
    const nU = this.upper.length;
    this.p0 = new Float32Array(nU * 4); this.last = new Float32Array(nU * 4); this.snap = new Float32Array(nU * 4);
    this.lastW = 0; this.key = -1; this.xfT = 1;
    // working numbers (nothing is made while posing)
    this.q = Q4(); this.q1 = Q4(); this.q2 = Q4(); this.q3 = Q4(); this.qp = Q4(); this.ql = Q4(); this.qh = Q4();
    this.v = V3(); this.v2 = V3(); this.v3 = V3(); this.v4 = V3(); this.v5 = V3(); this.c = V3(); this.c2 = V3();
    this.S = V3(); this.E = V3(); this.H = V3(); this.T = V3(); this.Ew = V3(); this.fa = V3(); this.pole = V3();
    this.X = V3(); this.Y = V3(); this.Z = V3(); this.prim = V3(); this.sec = V3(); this.wantP = V3(); this.wantS = V3(); this.s1 = V3(); this.pa = V3(); this.pb = V3(); this.px = V3();
    this.F = [0, 0, 1]; this.U = [0, 1, 0]; this.Lf = [1, 0, 0]; this.aimH = [0, 0, 1]; this.spinB = [0, 1, 0]; this.up = UP0; this.pitch = 0;
    this._a = null; this._b = null; this._s = 0;
    // the key pose at this moment, in the body's frame
    const arm = () => ({ on: false, d: [0, 0, 1], r: 1, pole: [0, -1, 0], palm: [0, 0, 1], fingers: [0, 1, 0], sword: false, blade: [0, 1, 0] });
    this.k = { lean: 0, twist: 0, R: arm(), L: arm() };
    this.poleDef = { R: [-0.45, -0.8, -0.35], L: [0.45, -0.8, -0.35] };
  }

  // No cast this frame: the next one starts from nothing.
  idle() { this.lastW = 0; }

  // c: { g (a gesture id), phase ('charge' | 'cast'), t (s: held, or since the cast), charge,
  //      w (0..1, castWeight), aim [x,y,z] and up [x,y,z] (unit, the body's frame), key (a new
  //      number where the pose jumps: it is eased over from the last) }
  apply(c, dt) {
    const g = GESTURES[c.g]; if (!g) { this.lastW = 0; return; }
    const rig = this.rig, P = rig.pose, U = this.upper;
    // the pose as the clips left it (blended toward at the end by the weight)
    for (let i = 0; i < U.length; i++) for (let e = 0; e < 4; e++) this.p0[i * 4 + e] = P[U[i] * 7 + 3 + e];
    // a jump to another gesture: eased over from what was on the figure the last frame
    if (c.key !== this.key) { if (this.lastW > 0.01) { this.snap.set(this.last); this.xfT = 0; } else this.xfT = 1; this.key = c.key; }
    else this.xfT += dt;
    if (!this._frame(c)) return;
    this._keyAt(g, c);
    const k = this.k;
    // the spine turned toward the aim (and the gesture's own turn), bent by the gesture
    const yaw = Math.atan2(c.aim[0], c.aim[2]), pitchB = Math.asin(Math.max(-1, Math.min(1, c.aim[1])));
    const twist = Math.max(-TWIST_MAX, Math.min(TWIST_MAX, yaw * 0.75)) + k.twist, lean = k.lean + Math.max(-0.6, Math.min(0.6, -pitchB)) * 0.2;
    for (let i = 0; i < 3; i++) {
      const s = SPINE_SHARE[i];
      qmul(qaxis(0, 1, 0, twist * s, this.q2), qaxis(1, 0, 0, lean * s, this.q3), this.q);
      this._turnWorld(this.spine[i], this.q); rig.solve();
    }
    // the arms, the hands
    for (let i = 0; i < g.arms.length; i++) this._arm(g.arms[i], k[g.arms[i]]);
    // the head looks toward the aim with what the spine has not turned
    const yawH = Math.max(-0.8, Math.min(0.8, yaw - twist)) * 0.8, pitchH = Math.max(-0.5, Math.min(0.6, -pitchB - lean)) * 0.7;
    for (let i = 0; i < 2; i++) {
      const s = HEAD_SHARE[i];
      qmul(qaxis(0, 1, 0, yawH * s, this.q2), qaxis(1, 0, 0, pitchH * s, this.q3), this.q);
      this._turnWorld(this.head[i], this.q); rig.solve();
    }
    // as much of it as the weight says, over the clips' pose; eased over from a jump
    const w = Math.min(1, c.w), xf = 1 - ss(0, 0.14, this.xfT);
    for (let i = 0; i < U.length; i++) {
      const o = U[i] * 7 + 3;
      qblend(this.p0, i * 4, P, o, w, P, o);
      if (xf > 0) qblend(P, o, this.snap, i * 4, xf, P, o);
      for (let e = 0; e < 4; e++) this.last[i * 4 + e] = P[o + e];
    }
    this.lastW = Math.max(w, xf);
    rig.solve();
  }

  // The aim's frame (the body's frame): F the aim, U the sky square to it, Lf the left. False if the aim is no direction.
  _frame(c) {
    const a = c.aim, up = c.up || UP0;
    if (!(Math.hypot(a[0], a[1], a[2]) > 0.5)) { this.lastW = 0; return false; }
    // the aim along the ground (away from the sky); straight up or down: the chest's way
    const d = vdot(a, up), h = this.aimH;
    h[0] = a[0] - up[0] * d; h[1] = a[1] - up[1] * d; h[2] = a[2] - up[2] * d;
    if (Math.hypot(h[0], h[1], h[2]) < 1e-3) { h[0] = 0; h[1] = 0; h[2] = 1; const e = vdot(h, up); h[0] -= up[0] * e; h[1] -= up[1] * e; h[2] -= up[2] * e; }
    vnorm(h);
    this.pitch = Math.asin(Math.max(-1, Math.min(1, d)));
    this.up = up;
    return true;
  }
  // the frame for a share pk of the aim's pitch
  _frameAt(pk) {
    const p = this.pitch * pk, cp = Math.cos(p), sp = Math.sin(p), h = this.aimH, up = this.up, F = this.F, U = this.U;
    for (let e = 0; e < 3; e++) { F[e] = cp * h[e] + sp * up[e]; U[e] = -sp * h[e] + cp * up[e]; }
    vnorm(F); vnorm(U); vcross(U, F, this.Lf);
  }
  // [left, up, ahead] in the frame -> the body's frame
  _toBody(v, o) { const F = this.F, U = this.U, L = this.Lf, x = v[0], y = v[1], z = v[2]; for (let e = 0; e < 3; e++) o[e] = x * L[e] + y * U[e] + z * F[e]; return vnorm(o); }

  // The two ends of field `name` (of the arm `side`, or of the key itself) and the share between
  // them at u (0 at k0 .. 1 at k2): into this._a, this._b, this._s. Through k1 where it has the field.
  _seg(g, side, name, u) {
    const k0 = side ? g.k0[side] : g.k0, k2 = side ? g.k2[side] : g.k2, k1 = g.k1 ? (side ? g.k1[side] : g.k1) : null;
    let a = k0 ? k0[name] : undefined, b = k2 ? k2[name] : undefined;
    const m = k1 ? k1[name] : undefined;
    if (a === undefined) a = b; if (b === undefined) b = a;
    if (m !== undefined) { if (u < 0.5) { this._a = a; this._b = m; this._s = 2 * u; } else { this._a = m; this._b = b; this._s = 2 * u - 1; } }
    else { this._a = a; this._b = b; this._s = u; }
  }
  _num(g, side, name, u, def) { this._seg(g, side, name, u); const a = this._a ?? def, b = this._b ?? def; return a + (b - a) * this._s; }
  // a direction field at u, in the aim's frame [l, u, f] into o (unnormalised ends allowed); false if the gesture has none
  _dir(g, side, name, u, o) {
    this._seg(g, side, name, u);
    if (!this._a) return false;
    const A = this.v4, B = this.v5, a = this._a, b = this._b;
    A[0] = a[0]; A[1] = a[1]; A[2] = a[2]; vnorm(A); B[0] = b[0]; B[1] = b[1]; B[2] = b[2]; vnorm(B);
    vslerp(A, B, this._s, o);
    return true;
  }

  // The key pose at this moment into this.k (the body's frame).
  _keyAt(g, c) {
    const k = this.k;
    let u = 0, tremor = 0, circle = 0, ct = 0;
    if (c.phase === 'cast') {
      u = ss(0, 1, c.t / g.go);
      if (g.k2.circle) { ct = c.t - g.go; circle = g.k2.circle * ss(0, 0.25, ct); }
    } else tremor = 0.012 * Math.max(0, Math.min(1, c.charge ?? 1));
    k.lean = this._num(g, null, 'lean', u, 0); k.twist = this._num(g, null, 'twist', u, 0);
    this._frameAt(this._num(g, null, 'pk', u, 1));
    const T = this.anim.time;
    for (let i = 0; i < 2; i++) {
      const side = i ? L_ : R_, A = k[side];
      A.on = !!(g.k0[side] || g.k2[side]); if (!A.on) continue;
      // where the wrist goes
      this._dir(g, side, 'd', u, this.c);
      if (tremor) { this.c[0] += tremor * Math.sin(T * 41); this.c[1] += tremor * Math.sin(T * 37 + 1); }
      if (circle) { this.c[0] += circle * Math.sin(ct * 10); this.c[1] += circle * Math.cos(ct * 10); }
      this._toBody(this.c, A.d);
      A.r = this._num(g, side, 'r', u, 1);
      // (the elbow down, out and a little back unless the gesture says)
      if (!this._dir(g, side, 'pole', u, this.c)) { const p = this.poleDef[side]; this.c[0] = p[0]; this.c[1] = p[1]; this.c[2] = p[2]; }
      this._toBody(this.c, A.pole);
      A.sword = side === R_ && !!g.sword;
      if (A.sword) { this._dir(g, side, 'blade', u, this.c); this._toBody(this.c, A.blade); }
      else {
        this._dir(g, side, 'palm', u, this.c); this._toBody(this.c, A.palm);
        this._dir(g, side, 'fingers', u, this.c); this._toBody(this.c, A.fingers);
      }
    }
    if (g.spin) this._toBody(g.spin, this.spinB);
  }

  _pos(j, o) { const W = this.rig.world, m = j * 12; o[0] = W[m + 3]; o[1] = W[m + 7]; o[2] = W[m + 11]; return o; }
  // A turn about the joint's own place, in the skeleton's (the body's) axes: its local turn made so.
  _turnWorld(j, q) {
    const rig = this.rig, P = rig.pose, o = j * 7 + 3, p = rig.parents[j], ql = this.ql;
    ql[0] = P[o]; ql[1] = P[o + 1]; ql[2] = P[o + 2]; ql[3] = P[o + 3];
    if (p < 0) qmul(q, ql, ql);
    else {
      const qp = rowsQ(rig.world, p * 12, this.qp), t = this.qh;
      qmul(q, qp, t);                                          // q * parent
      qp[0] = -qp[0]; qp[1] = -qp[1]; qp[2] = -qp[2];          // parent^-1
      qmul(qp, t, t); qmul(t, ql, ql);
    }
    qnorm(ql); P[o] = ql[0]; P[o + 1] = ql[1]; P[o + 2] = ql[2]; P[o + 3] = ql[3];
  }
  // Swings joint j so that its bone (toward joint c) points at `to` (a place); the pose is solved again.
  _aim(j, c, to) {
    const a = this._pos(j, this.v), b = this._pos(c, this.v2), cur = this.v3, want = this.c2;
    cur[0] = b[0] - a[0]; cur[1] = b[1] - a[1]; cur[2] = b[2] - a[2]; vnorm(cur);
    want[0] = to[0] - a[0]; want[1] = to[1] - a[1]; want[2] = to[2] - a[2]; vnorm(want);
    this._turnWorld(j, qfromTo(cur, want, this.q)); this.rig.solve();
  }

  _arm(side, A) {
    if (!A.on) return;
    const J = this.arm[side], rig = this.rig, sd = J.side;
    // the collar bone raised for a hand raised high, brought forward for a hand far ahead
    {
      const raise = ss(0.25, 0.9, A.d[1]) * 0.45, fwd = Math.max(0, A.d[2]) * 0.15;
      qmul(qaxis(0, 0, 1, sd * raise, this.q2), qaxis(0, 1, 0, -sd * fwd, this.q3), this.q);
      this._turnWorld(J.sh, this.q); rig.solve();
    }
    // the arm: the elbow between the shoulder and the wrist wanted (two bones of fixed length)
    const S = this._pos(J.a, this.S), E = this._pos(J.f, this.E), H = this._pos(J.h, this.H);
    const l1 = Math.hypot(E[0] - S[0], E[1] - S[1], E[2] - S[2]), l2 = Math.hypot(H[0] - E[0], H[1] - E[1], H[2] - E[2]), Lt = l1 + l2;
    const dist = Math.max(Math.abs(l1 - l2) + 0.05 * Lt, Math.min(0.998 * Lt, A.r * Lt));
    const n = A.d, T = this.T;
    T[0] = S[0] + n[0] * dist; T[1] = S[1] + n[1] * dist; T[2] = S[2] + n[2] * dist;
    const a = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist), h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
    const pole = this.pole; pole[0] = A.pole[0]; pole[1] = A.pole[1]; pole[2] = A.pole[2];
    const pd = vdot(pole, n); pole[0] -= n[0] * pd; pole[1] -= n[1] * pd; pole[2] -= n[2] * pd;
    if (Math.hypot(pole[0], pole[1], pole[2]) < 1e-4) { pole[0] = sd; pole[1] = 0; pole[2] = 0; const e = vdot(pole, n); pole[0] -= n[0] * e; pole[1] -= n[1] * e; pole[2] -= n[2] * e; }
    vnorm(pole);
    const Ew = this.Ew; for (let e = 0; e < 3; e++) Ew[e] = S[e] + n[e] * a + pole[e] * h;
    this._aim(J.a, J.f, Ew);
    this._aim(J.f, J.h, T);
    // the hand: the forearm takes half of its roll first (a wrist turned alone twists its skin)
    const fa = this.fa; { const e = this._pos(J.f, this.v2), w = this._pos(J.h, this.v3); fa[0] = w[0] - e[0]; fa[1] = w[1] - e[1]; fa[2] = w[2] - e[2]; vnorm(fa); }
    let q = this._handTurn(J, A, side);
    const d = q[0] * fa[0] + q[1] * fa[1] + q[2] * fa[2], tw = this.q2; tw[0] = fa[0] * d; tw[1] = fa[1] * d; tw[2] = fa[2] * d; tw[3] = q[3]; qnorm(tw);
    this._turnWorld(J.f, qpart(tw, 0.5, this.q3)); rig.solve();
    q = this._handTurn(J, A, side);
    this._turnWorld(J.h, q); rig.solve();
  }

  // The turn that takes the hand from where it is to where the key wants it (palm and fingers, or
  // the blade and its edge): into this.q.
  _handTurn(J, A, side) {
    const W = this.rig.world, m = J.h * 12, X = this.X, Y = this.Y, Z = this.Z, fa = this.fa;
    X[0] = W[m]; X[1] = W[m + 4]; X[2] = W[m + 8]; Y[0] = W[m + 1]; Y[1] = W[m + 5]; Y[2] = W[m + 9]; Z[0] = W[m + 2]; Z[1] = W[m + 6]; Z[2] = W[m + 10];
    const prim = this.prim, sec = this.sec, wantP = this.wantP, wantS = this.wantS;
    if (A.sword) {
      const ca = Math.cos(GRIP_ANGLE.wield), sa = Math.sin(GRIP_ANGLE.wield);
      for (let e = 0; e < 3; e++) { prim[e] = sa * Y[e] + ca * Z[e]; sec[e] = ca * Y[e] - sa * Z[e]; }     // the blade, its edge
      this._limit(fa, A.blade, 0.45, 2.2, wantP);
      // (the edge leads: it faces the way the gesture swings the blade)
      vcross(this.spinB, wantP, wantS);
      if (Math.hypot(wantS[0], wantS[1], wantS[2]) < 1e-3) vcross(this.F, wantP, wantS);
    } else {
      const ps = PALM_SIDE[side];
      for (let e = 0; e < 3; e++) { prim[e] = Y[e]; sec[e] = ps * X[e]; }
      this._limit(fa, A.fingers, 0, 1.3, wantP);
      wantS[0] = A.palm[0]; wantS[1] = A.palm[1]; wantS[2] = A.palm[2];
    }
    // swing the main axis onto its want, then roll about it to bring the second as near as it goes
    const q1 = qfromTo(prim, wantP, this.q1), s1 = qrot(q1, sec, this.s1);
    const ds = vdot(s1, wantP), dw = vdot(wantS, wantP), a = this.pa, b = this.pb;
    for (let e = 0; e < 3; e++) { a[e] = s1[e] - wantP[e] * ds; b[e] = wantS[e] - wantP[e] * dw; }
    if (Math.hypot(a[0], a[1], a[2]) < 1e-4 || Math.hypot(b[0], b[1], b[2]) < 1e-4) { const q = this.q; q[0] = q1[0]; q[1] = q1[1]; q[2] = q1[2]; q[3] = q1[3]; return q; }
    vnorm(a); vnorm(b);
    const x = vcross(a, b, this.px), ang = Math.atan2(vdot(x, wantP), vdot(a, b));
    return qmul(qaxis(wantP[0], wantP[1], wantP[2], ang, this.qh), q1, this.q);
  }
  // `want` kept between lo and hi radians from the forearm's line `fa` (a wrist bends so far), into o
  _limit(fa, want, lo, hi, o) {
    o[0] = want[0]; o[1] = want[1]; o[2] = want[2]; vnorm(o);
    const cs = Math.max(-1, Math.min(1, vdot(fa, o))), ang = Math.acos(cs);
    if (ang >= lo && ang <= hi) return o;
    const to = ang < lo ? lo : hi, p = this.v5;
    p[0] = o[0] - fa[0] * cs; p[1] = o[1] - fa[1] * cs; p[2] = o[2] - fa[2] * cs;
    if (Math.hypot(p[0], p[1], p[2]) < 1e-5) { p[0] = -fa[1]; p[1] = fa[0]; p[2] = 0; if (Math.hypot(p[0], p[1]) < 1e-5) { p[0] = 1; p[1] = 0; } }
    vnorm(p);
    for (let e = 0; e < 3; e++) o[e] = fa[e] * Math.cos(to) + p[e] * Math.sin(to);
    return o;
  }
}
