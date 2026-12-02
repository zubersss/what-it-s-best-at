// The four powers and their sixteen abilities, as numbers only (docs/briefs/powers.md, section 4).
// Every size an ability has lives here: at a tap (charge 0.15) and at full charge (1), with
// `size(def, charge)` giving the numbers in between. Nothing else in the game holds one.
// Pure JavaScript: the page, the tests and the sketches read it alike.

// The might of each power: gravity ten times fire and wind, the sword ten times gravity.
export const MIGHT = { wind: 1, fire: 1.5, gravity: 15, sword: 150 };

// The smallest charge (a tap) and the curve from a tap to full: c = TAP + (1 - TAP) * min(1, held / chargeTime)
export const TAP = 0.15;

// key: the four ability inputs on a keyboard and mouse, in slot order (docs/briefs/powers.md section 1)
export const SLOT_KEYS = ['Mouse0', 'Mouse2', 'KeyC', 'KeyV'];
export const SLOT_LABELS = ['left click', 'right click', 'C', 'V'];
export const NEXT_POWER_KEY = 'KeyR';

// aim: how the ability is aimed. 'point': at the aim point (ground or air at reach);
// 'dir': from the hand along the line to the aim point and on; 'path': stands at the aim point
// and walks the way the view faces (horizontal); 'line': from the aim point along the view's
// horizontal heading; 'self': round the flier.
// marker: what the ground marker shows while charging: 'ring' (radius r), 'cone' (reach,
// half-angle), 'strip' (width, length), 'line' (width, length), 'dome' (radius r).
// hold: true for an ability that acts while held (the flame stream).
// Sizes: [at a tap, at full charge], metres unless said; lerped by the charge.
export const POWERS = [
  {
    id: 'wind', name: 'Wind', colour: [0.62, 0.95, 0.82], glyph: '🌀', chargeTime: 0.8,
    abilities: [
      { id: 'gale', name: 'Gale', aim: 'dir', marker: 'cone', cooldown: 0.3,
        reach: [30, 160], halfAngle: [16, 22], force: [8, 40], life: [0.5, 0.9], uprootFrom: 0.7 },
      { id: 'blade', name: 'Wind Blade', aim: 'dir', marker: 'strip', cooldown: 0.3,
        width: [4, 24], range: [120, 550], speed: 140, cutHeight: [0.6, 1.2] },
      { id: 'tornado', name: 'Tornado', aim: 'path', marker: 'ring', cooldown: 0.3,
        r: [6, 28], reachK: 2.5, life: [8, 30], speed: 12, lift: [10, 45] },
      { id: 'cyclone', name: 'Cyclone', aim: 'point', marker: 'ring', cooldown: 0.3,
        r: [80, 420], grow: 2.0, uprootK: 0.33, cloudHoleK: 3 },
    ],
  },
  {
    id: 'fire', name: 'Fire', colour: [1.0, 0.45, 0.12], glyph: '🔥', chargeTime: 1.0,
    abilities: [
      { id: 'fireball', name: 'Fireball', aim: 'dir', marker: 'ring', cooldown: 0.5,
        size: [1, 4], speed: 90, crater: [3, 14], craterDepthK: 0.35, burn: [8, 45], spread: [0.4, 0.9], spreadMax: [60, 250] },
      { id: 'stream', name: 'Flame Stream', aim: 'dir', marker: 'cone', cooldown: 0.5, hold: true,
        reach: [20, 90], halfAngle: [8, 12], maxHold: 6, igniteEvery: 0.25, burn: [5, 14], spread: [0.3, 0.6], spreadMax: [30, 120] },
      { id: 'firestorm', name: 'Firestorm', aim: 'point', marker: 'ring', cooldown: 0.5,
        r: [40, 260], count: [8, 48], height: 600, over: 3, crater: [3, 6], burn: [10, 25], spreadMax: [40, 160] },
      { id: 'inferno', name: 'Inferno', aim: 'point', marker: 'ring', cooldown: 0.5,
        r: [60, 480], charK: 0.6, craterK: 0.08, craterDepthK: 0.3, cloudHoleK: 2, plume: [2000, 3000] },
    ],
  },
  {
    id: 'gravity', name: 'Gravity', colour: [0.62, 0.38, 1.0], glyph: '🌑', chargeTime: 1.4,
    abilities: [
      { id: 'crush', name: 'Crush', aim: 'point', marker: 'ring', cooldown: 2.5,
        r: [50, 320], depth: [12, 90], crushK: 0.7, flattenK: 1.6, rimK: 0.12, cloudHoleK: 1.5 },
      { id: 'uplift', name: 'Uplift', aim: 'point', marker: 'ring', cooldown: 2.5,
        r: [15, 70], rise: [60, 250], pitK: 0.6, float: 12, throwSpeed: 120, craterK: 1.6 },
      { id: 'singularity', name: 'Singularity', aim: 'point', marker: 'ring', cooldown: 2.5,
        r: [200, 1200], life: [6, 14], lift: 30, core: [6, 20], cloudK: 4, craterK: 0.35, craterDepthK: 0.15, shockK: 1.5 },
      { id: 'starfall', name: 'Starfall', aim: 'point', marker: 'ring', cooldown: 2.5,
        r: [160, 1500], fall: 4, from: 25000, rockK: 0.08, depthK: 0.22, flattenK: 4, burnK: 1.5, cloudHoleK: 6 },
    ],
  },
  {
    id: 'sword', name: 'Sword Dao', colour: [1.0, 0.92, 0.7], glyph: '⚔️', chargeTime: 1.8,
    abilities: [
      { id: 'qi', name: 'Sword Qi', aim: 'dir', marker: 'strip', cooldown: 3.5,
        span: [40, 900], range: [1000, 30000], speed: 1500, shave: [50, 300],
        // (the owner, 2026-12-02: "a bar that expands in width till I choose to stop no limit": the span
        // grows for as long as it is held, quickly at first then steadily, with no cap: spanHeld)
        spanGrow: { from: 40, quick: 500, tau: 0.7, rate: 300 },
        // ("it should cut even trunks down further if I want": the blade's height over the aim point,
        // lowered or raised while charging; cutHeld)
        cutAt: { normal: 2, least: 0.12, most: 32 } },
      { id: 'myriad', name: 'Myriad Swords', aim: 'point', marker: 'ring', cooldown: 3.5,
        r: [60, 600], count: [60, 1000], waves: 4, over: 3, gash: [4, 14], gashDepth: [8, 40], spacing: [12, 30] },
      { id: 'cleave', name: 'Heaven-Splitting Cleave', aim: 'line', marker: 'line', cooldown: 3.5,
        length: [4000, 64000], width: [30, 250], depth: [150, 1000], swordHeight: [1500, 9000], skyLine: 120 },
      { id: 'domain', name: 'Sword Domain', aim: 'self', marker: 'dome', cooldown: 3.5,
        r: [150, 3000], spacing: [10, 60], gash: [3, 12], gashDepth: [6, 60], life: 4 },
    ],
  },
];

// The powers the player has (the owner, 2026-12-02: "get rid of the other powers and focus on the
// sword dao"). The other three stay defined and built (the tests, the screenshot casts and a later
// change of mind use them); only these are chosen, shown and cast by the player.
export const PLAYABLE = ['sword'];

// The deepest any power may dig: the air's tables end at 400 m under the datum.
export const FLOOR_MIN = -250;

export const powerById = (id) => POWERS.find((p) => p.id === id) || null;
export const abilityOf = (powerId, slot) => powerById(powerId)?.abilities[slot] || null;

// The numbers of an ability at a charge (0..1, at least TAP): every [a, b] pair lerped, the rest as is.
export function size(def, charge) {
  const c = Math.max(TAP, Math.min(1, charge)), k = (c - TAP) / (1 - TAP), out = { charge: c };
  for (const key in def) {
    const v = def[key];
    out[key] = Array.isArray(v) && v.length === 2 && typeof v[0] === 'number' ? v[0] + (v[1] - v[0]) * k : v;
  }
  return out;
}

// The span of an ability that widens while held (spanGrow): metres after `held` seconds, no cap.
export function spanHeld(g, held) {
  const t = Math.max(0, held);
  return g.from + g.quick * (1 - Math.exp(-t / g.tau)) + g.rate * t;
}
// The blade's height (cutAt) from the wheel's steps (each a factor CUT_STEP; positive lowers) and a
// finger's drag (-1..1, up raises: a factor CUT_DRAG either way), within least..most.
export const CUT_STEP = 1.35, CUT_DRAG = 16;
export function cutHeld(c, steps, drag) {
  const h = c.normal * Math.pow(CUT_STEP, -steps) * Math.pow(CUT_DRAG, Math.max(-1, Math.min(1, drag || 0)));
  return Math.max(c.least, Math.min(c.most, h));
}
// The wheel's steps kept within the blade's limits (drag aside): past them a step changes nothing, and
// the steps back from there were dead (six of them, from the bottom).
export function cutSteps(c, steps) {
  const lo = -Math.log(c.most / c.normal) / Math.log(CUT_STEP), hi = Math.log(c.normal / c.least) / Math.log(CUT_STEP);
  return Math.max(Math.floor(lo), Math.min(Math.ceil(hi), steps));
}
// The numbers of an ability as held: size(def, charge), with the span grown by the time held and the
// blade's height as set (the marker and the cast take the same: Powers._sizeOf).
export function sizeHeld(def, charge, held, cutSteps = 0, drag = 0) {
  const z = size(def, charge);
  if (def.spanGrow) z.span = spanHeld(def.spanGrow, held);
  if (def.cutAt) z.cutH = cutHeld(def.cutAt, cutSteps, drag);
  return z;
}

// The charge reached after holding for `held` seconds.
export function chargeOf(power, held) {
  return TAP + (1 - TAP) * Math.min(1, Math.max(0, held) / power.chargeTime);
}

// What the scale test pins (scripts/powers-test.mjs): at full charge, the ground an ability
// moves (m^3) and its reach (m: the farthest its strike changes the world).
export function devastation(powerId, def) {
  const s = size(def, 1);
  switch (`${powerId}.${def.id}`) {
    case 'wind.gale': return { moved: 0, reach: s.reach };
    case 'wind.blade': return { moved: 0, reach: s.range };
    case 'wind.tornado': return { moved: 0, reach: s.r * s.reachK + s.speed * s.life };
    case 'wind.cyclone': return { moved: 0, reach: s.r };
    case 'fire.fireball': { const r = s.crater, d = r * s.craterDepthK; return { moved: Math.PI * r * r * d / 2, reach: s.spreadMax }; }
    case 'fire.stream': return { moved: 0, reach: s.reach + s.spreadMax };
    case 'fire.firestorm': { const r = s.crater, d = r * 0.35; return { moved: s.count * Math.PI * r * r * d / 2, reach: s.r + s.spreadMax }; }
    case 'fire.inferno': { const r = s.r * s.craterK, d = r * s.craterDepthK; return { moved: Math.PI * r * r * d / 2, reach: s.r }; }
    case 'gravity.crush': return { moved: Math.PI * s.r * s.r * s.depth / 2, reach: s.r * s.flattenK };
    case 'gravity.uplift': { const r = s.r * s.craterK; return { moved: Math.PI * s.r * s.r * s.r * s.pitK + Math.PI * r * r * r * 0.35 / 2, reach: s.r + s.throwSpeed * 6 }; }
    case 'gravity.singularity': { const r = s.r * s.craterK, d = s.r * s.craterDepthK; return { moved: Math.PI * r * r * d / 2, reach: s.r * s.shockK }; }
    case 'gravity.starfall': { const d = s.r * s.depthK; return { moved: Math.PI * s.r * s.r * d / 2, reach: s.r * s.flattenK }; }
    case 'sword.qi': return { moved: s.span * s.range * s.shave * 0.25, reach: s.range };
    case 'sword.myriad': return { moved: s.count * 40 * s.gash * s.gashDepth, reach: s.r };
    case 'sword.cleave': return { moved: s.length * s.width * s.depth, reach: s.length };
    case 'sword.domain': return { moved: Math.PI * s.r * s.r * (s.gash / s.spacing) * 2 * s.gashDepth, reach: s.r };
    default: return { moved: 0, reach: 0 };
  }
}
