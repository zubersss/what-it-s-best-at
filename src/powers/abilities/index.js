// Every ability by '<power>.<ability>' (powerDefs.js ids).
import { WIND } from './wind.js';
import { FIRE } from './fire.js';
import { GRAVITY } from './gravity.js';
import { SWORD } from './sword.js';

export const ABILITIES = {};
for (const [p, set] of [['wind', WIND], ['fire', FIRE], ['gravity', GRAVITY], ['sword', SWORD]]) for (const k in set) ABILITIES[`${p}.${k}`] = set[k];
