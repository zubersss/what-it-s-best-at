// The powers' deformations wait for their water from a terrain worker (src/powers/powers.js, _putIn and
// _drain; terrain.js resolveAsync), the game's own manager over Haven's height function with a stand-in
// terrain whose worker answers after a set number of frames (no browser, a second):
//   1 a record made goes into neither the ground nor the powers' record before its answer, and the frame its
//     answer is in it does, worked out by the worker (none on the page)
//   2 no answer within DEFORM_WAIT frames: it goes in, worked out on the page (the old way)
//   3 in the order made: a slow record holds the ones behind it, and each is asked only when all before it
//     are in (the worker's list is then the page's)
//   4 a cut that took a river's water: its dry records follow it, asked and put in the same way
//   5 a record already worked out (the Cleave's, asked on its rise) goes in at once, in its frame
//   6 screenshots: at once, worked out on the page
//   7 a world left with records waiting: they stay in that world's record, none goes into the next world's ground
//   node scripts/powers-deform-queue-test.mjs [--break page|order]
import { installDom } from './lib/miniDom.mjs';
import { loadWorld } from './lib/loadWorld.mjs';

const brk = process.argv.includes('--break') ? process.argv[process.argv.indexOf('--break') + 1] : null;
let failed = 0; const check = (name, ok, info = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${info ? `  (${info})` : ''}`); if (!ok) failed++; };

installDom();
const { Powers } = await import('../src/powers/powers.js');
const { Scars } = await import('../src/powers/scars.js');
const { world, hs } = await loadWorld('haven');

const nop = () => {};
class TestPowers extends Powers {
  _makeParts() {
    this.scars = new Scars();
    this.damage = { update: nop, setWorld: nop, busy: false };
    this.lights = { update: nop, clear: nop, active: false, flash: nop };
    this.particles = { update: nop, clear: nop, setWorld: nop, burst: nop };
    this.fx = { update: nop, clear: nop, setWorld: nop, marker: nop };
    this.debris = { update: nop, clear: nop, setWorld: nop };
    this.sky = { update: nop, clear: nop, setWorld: nop };
    this.water = { update: nop, clear: nop };
  }
}
// (--break page: every record worked out on the page in the frame it is made, as before the queue;
// --break order: a record that has its answer goes in ahead of a slower one before it)
if (brk === 'page') TestPowers.prototype._putIn = function (rec) { this.app.terrain.deform(this.scars.deform(rec)); };
if (brk === 'order') {
  TestPowers.prototype._drain = function (tick) {
    const T = this.app.terrain;
    for (const q of this.deformQueue.slice()) {
      const rec = q.rec;
      if (!(rec.flood !== undefined && rec.low !== undefined)) { if (!q.asked) q.asked = T.resolveAsync(rec); if (tick) q.wait++; if (q.wait < 10) continue; }
      this.deformQueue.splice(this.deformQueue.indexOf(q), 1);
      T.deform(this.scars.deform(rec));
    }
  };
}

// the worker's answer (made up: no flood; a record marked `river` crossed one and runs its bed dry)
const answer = (rec) => {
  rec.flood = null; rec.low = 0;
  if (rec.river) { rec.dryPts = [[[1, 0, 0], [1, 0.001, 0]], [[1, 0, 0.001], [1, 0.002, 0.001]]]; rec.dryW = [12, 30]; }
};
const terrain = {
  frame: 0, lag: 2, asked: [], putIn: [], page: [], waiting: [],
  resolveAsync(rec) {
    if (rec.flood !== undefined && rec.low !== undefined) return true;
    if (rec._asking) return true;
    rec._asking = true;
    this.asked.push({ rec, frame: this.frame, inBefore: this.putIn.length });
    this.waiting.push({ rec, at: this.frame + (rec.lag ?? this.lag) });
    return true;
  },
  // (between frames: the answers whose time has come, written on their records)
  tick() {
    this.frame++;
    this.waiting = this.waiting.filter((w) => {
      if (w.at > this.frame) return true;
      w.rec._asking = false;
      if (w.rec.flood === undefined) answer(w.rec);
      return false;
    });
  },
  deform(r) {
    if (r.flood === undefined || r.low === undefined) { this.page.push(r); answer(r); }
    this.putIn.push({ r, frame: this.frame });
  },
  setDeforms: nop,
};
const app = {
  world, hs, params: {}, renderer: null, shotMode: false, photo: null, benchmark: null, menuOpen: false, overlayOpen: false, switching: false,
  frameCount: 10, hero: {}, terrain, sky: null, toast: { show: nop }, transfer: false,
};
const rig = { mode: 'free', pos: { x: world.radius, y: 0, z: 0 } };
const NO_INPUT = { dx: 0, dy: 0, wheel: 0, moveX: 0, moveY: 0, aimX: 0, aimY: 0, down: () => false, hit: () => false, up: () => false, lost: () => false };
const powers = new TestPowers(app);
const frame = (n = 1) => { for (let i = 0; i < n; i++) { terrain.tick(); powers.update(1 / 30, NO_INPUT, rig); } };
const rec = (o = {}) => ({ kind: 'plane', a: [world.radius, 0, 0], b: [world.radius, 100, 0], span: 50, n: [1, 0, 0], d: world.radius - 5, shave: 1, ...o });
const inAt = (r) => terrain.putIn.find((p) => p.r.tag === r.tag);
const serial0 = () => powers.scars.deformSerial;

// ---- 1. the answer in two frames
{
  const r = rec({ tag: 'one', lag: 2 }), s0 = serial0(), f0 = terrain.frame;
  powers.ctx.deform(r);
  const before = !inAt(r) && serial0() === s0;
  frame(1);
  const still = !inAt(r) && serial0() === s0;
  frame(1);
  const p = inAt(r);
  check('1 a record waits for its answer: in neither the ground nor the powers\' record before it', before && still);
  check('1 ... and goes in the frame its answer is in, worked out by the worker (none on the page)', !!p && p.frame === f0 + 2 && !terrain.page.some((x) => x.tag === 'one') && serial0() === s0 + 1,
    `in at frame ${p ? p.frame - f0 : 'never'}, on the page ${terrain.page.length}`);
  check('1 the powers\' record holds it, its water with it and no trace of the asking', powers.scars.deforms.some((d) => d.tag === 'one' && d.flood === null && d._asking === undefined && d.id > 0));
}

// ---- 2. no answer: worked out on the page after DEFORM_WAIT frames
{
  const r = rec({ tag: 'slow', lag: 1000 }), f0 = terrain.frame;
  powers.ctx.deform(r);
  frame(9);
  const waited = !inAt(r);
  frame(3);
  const p = inAt(r);
  check('2 no answer: it waits ten frames, then goes in worked out on the page', waited && !!p && p.frame - f0 === 10 && terrain.page.some((x) => x.tag === 'slow'), `in at frame ${p ? p.frame - f0 : 'never'}`);
  terrain.waiting.length = 0;
}

// ---- 3. in order: a slow record holds a quick one behind it; each asked when all before it are in
{
  const a = rec({ tag: 'A', lag: 4 }), b = rec({ tag: 'B', lag: 1 }), c = rec({ tag: 'C', lag: 1 });
  powers.ctx.deform(a); powers.ctx.deform(b); powers.ctx.deform(c);
  frame(12);
  const ia = inAt(a), ib = inAt(b), ic = inAt(c);
  const order = terrain.putIn.map((p) => p.r.tag).filter((t) => 'ABC'.includes(t)).join('');
  const askB = terrain.asked.find((x) => x.rec.tag === 'B'), askC = terrain.asked.find((x) => x.rec.tag === 'C');
  const inBeforeB = askB ? terrain.putIn.slice(0, askB.inBefore).some((p) => p.r.tag === 'A') : false;
  const inBeforeC = askC ? terrain.putIn.slice(0, askC.inBefore).some((p) => p.r.tag === 'B') : false;
  check('3 in the order made: A (slow) before B and C (quick)', order === 'ABC' && ia && ib && ic && ia.frame <= ib.frame && ib.frame <= ic.frame, `order ${order}`);
  check('3 ... each asked only once all before it are in (the worker\'s list is the page\'s)', !!askB && !!askC && inBeforeB && inBeforeC && !terrain.page.some((x) => 'ABC'.includes(x.tag)));
}

// ---- 4. a cut across a river: its dry records follow it
{
  const r = rec({ kind: 'cut', tag: 'river', river: true, width: 40, depth: 50, lag: 2 });
  delete r.span; delete r.n; delete r.d; delete r.shave;
  powers.ctx.deform(r);
  frame(10);
  const i = terrain.putIn.findIndex((p) => p.r.tag === 'river'), after = terrain.putIn.slice(i + 1).map((p) => p.r);
  const dry = after.filter((d) => d.kind === 'dry');
  check('4 a cut that took a river\'s water: its two dry records go in after it, asked of the worker, none worked out on the page',
    i >= 0 && dry.length === 2 && dry.every((d) => terrain.asked.some((x) => x.rec.kind === 'dry' && x.rec.pts === d.pts)) && !terrain.page.some((x) => x.kind === 'dry'),
    `${dry.length} dry, ${terrain.page.filter((x) => x.kind === 'dry').length} on the page`);
}

// ---- 5. already worked out (the Cleave's): at once
{
  const r = rec({ kind: 'cut', tag: 'cleave', width: 40, depth: 50, flood: null, low: 3 }), f0 = terrain.frame;
  const back = powers.ctx.deform(r);
  const p = inAt(r);
  check('5 a record already worked out goes in at once, in its frame, and the caller reads its flood', !!p && p.frame === f0 && back === r && back.flood === null);
}

// ---- 6. screenshots
{
  app.shotMode = true;
  const r = rec({ tag: 'shot', lag: 5 }), f0 = terrain.frame;
  powers.ctx.deform(r);
  const p = inAt(r);
  check('6 in screenshot mode: at once, worked out on the page', !!p && p.frame === f0 && terrain.page.some((x) => x.tag === 'shot'));
  app.shotMode = false;
}

// ---- 7. a world left with records waiting
{
  const r = rec({ tag: 'left', lag: 50 }), n0 = terrain.putIn.length;
  powers.ctx.deform(r);
  frame(1);
  const home = world.id;
  powers.setWorld({ ...world, id: 'elsewhere', name: 'Elsewhere' }, hs);
  frame(20);
  const none = terrain.putIn.length === n0 && powers.deformQueue.length === 0;
  powers.setWorld(world, hs);
  check('7 records waiting when a world is left: none goes into the next world\'s ground; they are kept in their own world\'s record',
    none && powers.scars.deforms.some((d) => d.tag === 'left') && powers.scars.w === powers.scars.worlds.get(home), `put in ${terrain.putIn.length - n0}`);
}

console.log(failed ? `powers-deform-queue-test: ${failed} failed` : 'powers-deform-queue-test: all passed');
process.exit(failed ? 1 : 0);
