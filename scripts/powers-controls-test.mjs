// The powers' controls without a browser (docs/briefs/powers.md, section 1 and part A): the game's
// own Input (its listeners fed made-up events) and the game's own manager (src/powers/powers.js,
// its services stood in, every ability a recorder) frame by frame: hold to charge, let go to cast,
// a tap, a cancel, the cool-downs and the cast that waits for one, a panel or the free camera
// dropping a charge, the power chosen, a GO trip ended, the uplift's second press, the flame held;
// then the aim on Haven's own height function: the reticle meets the ground, the water, or nothing
// within the ability's reach, against a march in 2 m steps. A few seconds.
//   node scripts/powers-controls-test.mjs [--break lost|drop|reach|buffer]
//   (--break puts one fault in, to see its check fail)
import * as THREE from 'three';
import { loadWorld } from './lib/loadWorld.mjs';
import { installDom } from './lib/miniDom.mjs';

const brk = process.argv.includes('--break') ? process.argv[process.argv.indexOf('--break') + 1] : null;
let failed = 0; const check = (name, ok, info = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${info ? `  (${info})` : ''}`); if (!ok) failed++; };

// --- a page made up (scripts/lib/miniDom.mjs): the game's listeners kept, events handed to them --
const dom = installDom();
let lockAsked = 0;
const canvas = dom.document.createElement('canvas');
canvas.requestPointerLock = () => { lockAsked++; return Promise.resolve(); };
const where = { window: dom.window, document: dom.document, canvas };
const fire = (w, type, e = {}) => dom.fire(where[w], type, { code: '', movementX: 0, movementY: 0, deltaY: 0, pointerType: 'mouse', ...e });

const { Input } = await import('../src/controls/input.js');
const { Powers, BUFFER, markerSize, buzzOf } = await import('../src/powers/powers.js');
const { POWERS, TAP, size, chargeOf } = await import('../src/powers/powerDefs.js');
const { aimPick, aimReach, REACH } = await import('../src/powers/aim.js');
const { Scars } = await import('../src/powers/scars.js');
const { Ability } = await import('../src/powers/abilities/base.js');

if (brk === 'lost') Input.prototype.lost = () => false;
if (brk === 'drop') Powers.prototype._drop = function () {};
if (brk === 'reach') REACH.least = 0;

// ================================================================== the Input
{
  const input = new Input(canvas);
  fire('window', 'keydown', { code: 'KeyC' });
  check('a key down is held and hit', input.down('KeyC') && input.hit('KeyC') && !input.up('KeyC'));
  input.endFrame();
  fire('window', 'keyup', { code: 'KeyC' });
  check('let go: up() for one frame, held no more', input.up('KeyC') && !input.down('KeyC') && !input.lost('KeyC'));
  input.endFrame();
  check('... and the edge is gone the frame after', !input.up('KeyC'));
  fire('window', 'keyup', { code: 'KeyV' });
  check('a key let go that was never held gives no edge', !input.up('KeyV'));
  fire('window', 'keydown', { code: 'KeyV' }); input.endFrame();
  fire('window', 'blur');
  check('the window losing focus takes held keys away: lost(), not up()', input.lost('KeyV') && !input.up('KeyV') && !input.down('KeyV'));
  input.endFrame();
  // the mouse
  const md = fire('canvas', 'mousedown', { button: 0 });
  check('the first click only takes the pointer: no button key', lockAsked === 1 && !input.down('Mouse0') && !input.hit('Mouse0') && !md.defaultPrevented);
  dom.document.pointerLockElement = canvas; fire('document', 'pointerlockchange');
  fire('window', 'mouseup', { button: 0 });
  check("... and its let-go is no let-go of a key", !input.up('Mouse0'));
  input.endFrame();
  fire('canvas', 'mousedown', { button: 0 });
  check('locked: the left button is Mouse0', input.down('Mouse0') && input.hit('Mouse0'));
  fire('canvas', 'mousedown', { button: 2 });
  check('locked: the right button is Mouse2', input.down('Mouse2'));
  const cm = fire('canvas', 'contextmenu');
  check('the right button opens no menu', cm.defaultPrevented);
  const mid = fire('canvas', 'mousedown', { button: 1 });
  check('the middle button does not scroll the page', mid.defaultPrevented && input.down('Mouse1'));
  input.endFrame();
  fire('window', 'mouseup', { button: 2 });
  check('the right button let go: up(Mouse2)', input.up('Mouse2') && !input.down('Mouse2'));
  input.endFrame();
  dom.document.pointerLockElement = null; fire('document', 'pointerlockchange');
  check('the pointer lock lost with a button held (Esc): lost, not let go', input.lost('Mouse0') && !input.up('Mouse0') && !input.down('Mouse0'));
  input.endFrame();
  input.virtualDown('Ability2'); input.cancel('Ability2');
  check('a touch cancelled by the browser: lost', input.lost('Ability2') && !input.up('Ability2'));
  input.endFrame();
  check('endFrame clears every edge', !input.hit('Ability2') && !input.lost('Ability2') && !input.up('Mouse2'));
  // left Ctrl is the game's slow key: R with it held is the next power, not the browser's reload
  // (nor Shift+R its hard reload, nor S and D, moving slowly, its save and bookmark dialogs)
  fire('window', 'keydown', { code: 'ControlLeft', ctrlKey: true });
  const kr = fire('window', 'keydown', { code: 'KeyR', ctrlKey: true });
  const ksr = fire('window', 'keydown', { code: 'KeyR', ctrlKey: true, shiftKey: true });
  const ks = fire('window', 'keydown', { code: 'KeyS', ctrlKey: true });
  check('left Ctrl held (slow): R is the game\'s, the page is not reloaded (nor hard-reloaded, nor the save dialog opened)', kr.defaultPrevented && ksr.defaultPrevented && ks.defaultPrevented && input.hit('KeyR'));
  for (const c of ['KeyR', 'KeyS', 'ControlLeft']) fire('window', 'keyup', { code: c });
  input.endFrame();
  fire('window', 'keydown', { code: 'ControlRight', ctrlKey: true });
  const kr2 = fire('window', 'keydown', { code: 'KeyR', ctrlKey: true }), kl = fire('window', 'keydown', { code: 'KeyL', ctrlKey: true });
  check('... the right Ctrl is the browser\'s: Ctrl+R there still reloads, and Ctrl+L is left alone', !kr2.defaultPrevented && !kl.defaultPrevented);
  for (const c of ['KeyR', 'KeyL', 'ControlRight']) fire('window', 'keyup', { code: c });
  input.endFrame();
}

// ================================================================== the manager
const { world, hs } = await loadWorld('haven');
const R = world.radius, RAD = Math.PI / 180;
const s0 = world.scene.start;
const dirOf = (lat, lon) => { const c = Math.cos(lat * RAD); return [c * Math.cos(lon * RAD), c * Math.sin(lon * RAD), Math.sin(lat * RAD)]; };
// east, north and up at a place; a view of a heading and pitch
const frameAt = (u) => { const e = new THREE.Vector3(-u[1], u[0], 0).normalize(), up = new THREE.Vector3(...u), n = new THREE.Vector3().crossVectors(up, e); return { e, n, up }; };
function view(rig, heading, pitch) {
  const u = rig.pos.clone().normalize(), { e, n, up } = frameAt([u.x, u.y, u.z]);
  const h = heading * RAD, p = pitch * RAD;
  rig.forward.copy(n).multiplyScalar(Math.cos(h) * Math.cos(p)).addScaledVector(e, Math.sin(h) * Math.cos(p)).addScaledVector(up, Math.sin(p)).normalize();
  rig.right.crossVectors(rig.forward, up).normalize(); rig.up.crossVectors(rig.right, rig.forward).normalize();
  rig.localUp = [up.x, up.y, up.z];
}
function rigAt(lat, lon, over, heading, pitch) {
  const d = dirOf(lat, lon), g = hs.height(d[0], d[1], d[2], 1), r = R + Math.max(g, 0) + over;
  const rig = { mode: 'hero', pos: new THREE.Vector3(d[0] * r, d[1] * r, d[2] * r), forward: new THREE.Vector3(), right: new THREE.Vector3(), up: new THREE.Vector3(), heroRel: new THREE.Vector3(), localUp: [0, 0, 1] };
  view(rig, heading, pitch);
  rig.heroRel.copy(rig.forward).multiplyScalar(4.1).addScaledVector(rig.up, -0.9);
  return rig;
}

// The services stood in (the record is the real one); every ability a recorder.
const casts = [];
class Recorder extends Ability {
  constructor(ctx, s, cast, def, power) { super(ctx, s, cast); this.key = `${power.id}.${def.id}`; this.held = !!def.hold; this.holds = 0; this.released = null; casts.push(this); }
  hold(dt, c) { this.holds++; this.lastHold = c; }
  release(c) { this.released = c || true; }
  // (a held one lives while held; the rest half a second)
  update(dt) { this.age += dt; return this.alive && (this.held ? !this.released : this.age < 0.5); }
}
class Uplift extends Recorder {
  constructor(...a) { super(...a); this.thrown = 0; }
  again() { this.thrown++; return true; }
  update(dt) { this.age += dt; return this.alive && !this.thrown; }
}
const nop = () => {};
class TestPowers extends Powers {
  _makeParts() {
    this.scars = new Scars();
    this.markers = [];
    this.damage = { update: nop, setWorld: nop, busy: false };
    this.lights = { update: nop, clear: nop, active: false, flash: nop };
    this.particles = { update: nop, clear: nop, setWorld: nop, burst: nop };
    this.fx = { update: nop, clear: nop, setWorld: nop, marker: (m) => this.markers.push(m ? { ...m, size: { ...m.size } } : null) };
    this.debris = { update: nop, clear: nop, setWorld: nop };
    this.sky = { update: nop, clear: nop, setWorld: nop };
    this.water = { update: nop, clear: nop };
  }
}
const toasts = [];
const app = {
  world, hs, params: {}, renderer: null, shotMode: false, photo: null, benchmark: null, menuOpen: false, overlayOpen: false, switching: false,
  frameCount: 10, hero: {}, terrain: null, sky: null, toast: { show: (t) => toasts.push(t) },
  transfer: false, stopped: null, stopTransfer(msg) { this.transfer = false; this.stopped = msg; },
};
const rig = app.rig = rigAt(s0.lat, s0.lon, 30, s0.heading, -15);
// (the player has the sword alone, PLAYABLE; the controls' machinery is tried here with all four, the
// wind first, as it was built)
check('the player has the sword alone: a manager begins with it and has no other to choose', (() => { const q = new TestPowers({ ...app }); return q.current.id === 'sword' && q.play.length === 1; })());
const powers = new TestPowers(app);
powers.play = [0, 1, 2, 3]; powers.power = 0;
if (brk === 'buffer') powers.buffer = 0;
const abilities = {};
for (const p of POWERS) for (const d of p.abilities) abilities[`${p.id}.${d.id}`] = Recorder;
abilities['gravity.uplift'] = Uplift;
powers.abilities = abilities;
const input = new Input(canvas);
const DT = 1 / 60;
const frame = (n = 1, dt = DT) => { for (let i = 0; i < n; i++) { powers.update(dt, app.overlayOpen || app.menuOpen ? NO_INPUT : input, rig); input.endFrame(); } };
const NO_INPUT = { dx: 0, dy: 0, wheel: 0, moveX: 0, moveY: 0, aimX: 0, aimY: 0, down: () => false, hit: () => false, up: () => false };
const press = (code) => input.virtualDown(code), letGo = (code) => input.virtualUp(code);
const waitCool = () => frame(Math.ceil(4 / DT));
const slot = (k) => powers.slots[k];
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const ONE = 0.85 * DT / 0.8;    // the most a frame adds to a charge (the shortest charge time is 0.8 s): one frame's slack

// hold, then let go
{
  casts.length = 0; powers.markers.length = 0;
  press('Mouse0'); frame(24);                 // 0.4 s of wind (charge time 0.8 s)
  const want = chargeOf(POWERS[0], 0.4);
  check('held: nothing is cast yet', casts.length === 0);
  check('held: the charge fills with the time held', near(slot(0).charge, want, ONE * 1.01), `${slot(0).charge.toFixed(3)} for ${want.toFixed(3)}`);
  const m = powers.markers.at(-1);
  check('held: the marker on the ground shows the area at the charge reached (a cone, from the hand along the aim)', !!m && m.kind === 'cone' && near(m.size.reach, size(POWERS[0].abilities[0], slot(0).charge).reach, 1e-6) && m.size.half > 0.2 && near(m.at[0], m.from[0], 1e-9));
  letGo('Mouse0'); frame(1);
  check('let go: one cast, at the charge reached', casts.length === 1 && casts[0].key === 'wind.gale' && near(casts[0].s.charge, want, 2 * ONE), casts[0] ? casts[0].s.charge.toFixed(3) : 'none');
  check('let go: the cool-down begins', near(powers.coolOf(0), POWERS[0].abilities[0].cooldown, DT + 1e-9));
  check('let go: the marker is gone', powers.markers.at(-1) === null);
  check('the character is told of the cast (power, ability, the way it goes)', app.hero.cast?.power === 'wind' && app.hero.cast?.ability === 'gale' && Math.abs(Math.hypot(...app.hero.cast.dir) - 1) < 1e-9);
  waitCool();
}
// the sword's qi: its band widens for as long as it is held, no cap; the wheel lowers it; let go, it cuts what the marker showed
{
  casts.length = 0; powers.markers.length = 0; powers.power = 3;
  press('Mouse0'); frame(Math.ceil(1 / DT));
  const w1 = powers.markers.at(-1)?.size?.width;
  input.wheel = 3; frame(1);
  frame(Math.ceil(3 / DT));
  const m = powers.markers.at(-1), w4 = m?.size?.width, h = m?.size?.cutH;
  // (the marker's outline is built again when its width changes: at most once in three frames, each
  // build some five hundred heights of the ground)
  let changes = 0, closest = Infinity, lastAt = -1;
  for (let k = 1; k < powers.markers.length; k++) {
    const a = powers.markers[k - 1]?.size?.width, b = powers.markers[k]?.size?.width;
    if (a != null && b != null && a !== b) { changes++; if (lastAt >= 0) closest = Math.min(closest, k - lastAt); lastAt = k; }
  }
  check('the qi held: the band\'s width shown changes at most once in three frames (the marker built again no oftener)', changes > 10 && closest >= 3, `${changes} changes over ${powers.markers.length} frames, the closest ${closest} frames apart`);
  check('the qi held: its band widens with no cap (1 s, 4 s)', w1 > 600 && w4 > w1 + 800 && slot(0).charge === 1, `${w1?.toFixed(0)} m, ${w4?.toFixed(0)} m`);
  check('... the wheel lowers the blade (3 steps from 2 m)', near(h, 2 / 1.35 ** 3, 1e-6), `${h}`);
  letGo('Mouse0'); frame(1);
  const c = casts[0];
  check('... let go: the cast is the band the marker showed', !!c && near(c.s.span, w4, w4 * 0.01) && near(c.s.cutH, h, 1e-9), c ? `${c.s.span.toFixed(0)} m, ${c.s.cutH}` : 'none');
  waitCool(); powers.power = 0;
}
// held past the charge time: full and no more
{
  casts.length = 0;
  press('Mouse0'); frame(Math.ceil(2 / DT));
  check('held long: the charge stops at full, and says so', slot(0).charge === 1 && slot(0).full);
  letGo('Mouse0'); frame(1);
  check('... cast at full charge', casts.length === 1 && casts[0].s.charge === 1);
  waitCool();
}
// a tap: pressed and let go within one frame
{
  casts.length = 0;
  press('KeyC'); letGo('KeyC'); frame(1);
  check('a tap (down and up in one frame) casts once at the least charge', casts.length === 1 && casts[0].key === 'wind.tornado' && casts[0].s.charge === TAP, casts[0] ? casts[0].s.charge.toFixed(3) : 'none');
  waitCool();
}
// a cancel: the touch taken away, the window losing focus
{
  casts.length = 0;
  press('Ability4'); frame(18); input.cancel('Ability4'); frame(30);
  check('a touch cancelled by the browser: the charge dropped, nothing cast', casts.length === 0 && !slot(3).down);
  press('KeyV'); frame(10); fire('window', 'blur'); frame(30);
  check('the window losing focus while charging: nothing cast', casts.length === 0 && !slot(3).down);
  waitCool();
}
// the cool-down: let go just before it ends, the cast waits for it; long before, it is dropped
{
  casts.length = 0;
  powers.setPower(2);                                     // gravity: 2.5 s
  press('KeyC'); letGo('KeyC'); frame(1);
  const c0 = casts.length;
  frame(Math.round((2.5 - BUFFER * 0.6) / DT));          // into the last stretch of the cool-down
  press('KeyC'); letGo('KeyC'); frame(1);
  const waiting = casts.length === c0;
  frame(Math.ceil(BUFFER / DT) + 2);
  check('let go just before the ability is ready: cast the moment it is', c0 === 1 && waiting && casts.length === 2, `${casts.length} casts`);
  press('KeyC'); letGo('KeyC'); frame(1);
  frame(Math.ceil(3 / DT));
  check('let go long before it is ready: dropped', casts.length === 2, `${casts.length} casts`);
  // held through the cool-down: the charge fills only once it is ready
  casts.length = 0; waitCool();
  press('KeyV'); letGo('KeyV'); frame(1);
  press('KeyV'); frame(Math.round(2.0 / DT));
  const early = slot(3).charge;
  frame(Math.round(1.0 / DT));
  const late = slot(3).charge, want = chargeOf(POWERS[2], 0.5);
  check('held through a cool-down: the charge waits for it, then fills', early === TAP && near(late, want, 2 * ONE), `${early.toFixed(3)} then ${late.toFixed(3)} for ${want.toFixed(3)}`);
  letGo('KeyV'); frame(1);
  check('... and is cast at that charge', casts.length === 2 && near(casts[1].s.charge, want, 3 * ONE));
  waitCool();
}
// a panel opened, the free camera, the power changed: the charge is dropped
{
  casts.length = 0;
  press('Mouse2'); frame(20); app.overlayOpen = true; frame(5); letGo('Mouse2'); frame(5); app.overlayOpen = false; frame(5);
  check('a panel opened while charging: nothing cast', casts.length === 0 && !slot(1).down);
  press('Mouse2'); frame(20); app.overlayOpen = true; frame(5); app.overlayOpen = false; frame(20);
  check('... nor when it closes with the button still held', casts.length === 0);
  letGo('Mouse2'); frame(2);
  check('... nor at the let-go after', casts.length === 0);
  press('Mouse0'); frame(10); rig.mode = 'fly'; frame(3); rig.mode = 'hero'; letGo('Mouse0'); frame(3);
  check('the free camera while charging: nothing cast', casts.length === 0);
  press('Mouse0'); frame(10); input.virtualTap('KeyR'); frame(1); letGo('Mouse0'); frame(3);
  check('R while charging: the next power, the charge dropped', casts.length === 0 && powers.power === 3, `power ${powers.power}`);
  input.virtualDown('ShiftLeft'); input.virtualTap('KeyR'); frame(1); input.virtualUp('ShiftLeft'); frame(1);
  check('Shift+R: the power before', powers.power === 2);
  input.virtualTap('PowerNext'); frame(1);
  check("the phone's power button: the next power", powers.power === 3);
  input.virtualTap('Power2'); frame(1);
  check("the phone's wheel: a power by number", powers.power === 1 && toasts.at(-1)?.startsWith('Fire'));
  powers.setPower(0); waitCool();
}
// the cool-downs are the abilities': another power's ability on the same button has its own
{
  casts.length = 0;
  powers.setPower(3); press('KeyV'); letGo('KeyV'); frame(1);             // the sword's domain: 3.5 s
  powers.setPower(0); frame(Math.round(1 / DT));
  press('KeyV'); letGo('KeyV'); frame(1);                                 // the wind's cyclone: 0.3 s
  check("another power's ability on the same button: its own cool-down, not the last cast's", casts.length === 2 && casts[0].key === 'sword.domain' && casts[1].key === 'wind.cyclone', casts.map((c) => c.key).join(', '));
  powers.setPower(3);
  check("... and the sword's own still runs while another power is chosen", near(powers.coolOf(3), 3.5 - 1 - DT, 2 * DT + 1e-6), powers.coolOf(3).toFixed(3));
  waitCool(); powers.setPower(0);
}
// a GO trip, the uplift's second press, a held flame, two at once
{
  casts.length = 0;
  app.transfer = true; press('Ability1'); frame(1);
  check('an ability pressed during a GO trip ends the trip', app.transfer === false && app.stopped === 'You have control');
  letGo('Ability1'); frame(1); waitCool();
  powers.setPower(2); casts.length = 0;
  press('Mouse2'); letGo('Mouse2'); frame(1);
  const up = casts[0];
  frame(Math.ceil(3 / DT));
  // another power's ability on the same button while the island floats: that ability, the island left as it is
  powers.setPower(0); press('Mouse2'); letGo('Mouse2'); frame(1);
  check("another power's ability on that button while the uplift floats: cast, the island not thrown", up?.thrown === 0 && casts.length === 2 && casts[1].key === 'wind.blade', `${up?.thrown} thrown, ${casts.map((c) => c.key).join(', ')}`);
  powers.setPower(2); casts.length = 1; frame(1);
  press('Mouse2'); letGo('Mouse2'); frame(1);
  check('pressed again while the uplift floats: the throw, not a new charge', up?.key === 'gravity.uplift' && up.thrown === 1 && casts.length === 1 && !slot(1).down);
  powers.setPower(1); casts.length = 0; waitCool();
  press('Mouse2'); frame(1);
  const st = casts[0];
  check('the flame stream starts at the press', !!st && st.key === 'fire.stream' && slot(1).live === st);
  check('... and its cool-down waits for the let-go', powers.coolOf(1) === 0);
  frame(59);
  check('... is held each frame with the aim of the moment', !!st && st.holds >= 59 && !st.released, `${st?.holds} holds`);
  // the view turned while it is held: the figure's aim (the cast's dir) follows the stream's
  {
    const d0 = app.hero.cast?.dir?.slice();
    view(rig, s0.heading + 90, -15); frame(1);
    const d1 = app.hero.cast?.dir, h = st?.lastHold?.dir;
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    check("... turned while held: the figure's aim turns with it", !!d0 && !!d1 && !!h && dot(d1, h) > 1 - 1e-9 && dot(d0, d1) < 0.9 && app.hero.cast.ability === 'stream', d1 && h ? `aim against the stream's ${dot(d1, h).toFixed(4)}, against the first ${dot(d0, d1).toFixed(3)}` : 'none');
    view(rig, s0.heading, -15); rig.heroRel.copy(rig.forward).multiplyScalar(4.1).addScaledVector(rig.up, -0.9);
  }
  letGo('Mouse2'); frame(1);
  check('... let go: released, the cool-down begins', !!st.released && near(powers.coolOf(1), 0.5, DT + 1e-9));
  waitCool(); casts.length = 0;
  press('Mouse2'); frame(Math.ceil(7 / DT));
  check('... held past its longest (6 s): let go by itself', !!casts[0]?.released && !slot(1).down);
  letGo('Mouse2'); waitCool(); casts.length = 0;
  press('KeyC'); frame(10); press('KeyV'); frame(10);
  check('two held at once: the marker and the reticle follow the one pressed last', powers.charging === 3);
  letGo('KeyV'); frame(1);
  check('... let go, the other one is charging again', powers.charging === 2 && casts.length === 1);
  letGo('KeyC'); frame(1); waitCool();
}
// the read-out and the menu
{
  press('KeyC'); frame(12);
  const st = powers.stats();
  check('the read-out says the power, what charges and at what, the aim', /^Fire · charging Firestorm \d+% · (ground|water|air) /.test(st.text) && st.live >= 0, st.text);
  letGo('KeyC'); frame(1);
  const ms = powers.menuSection();
  check("the menu's section: the four powers to choose and the land mended", ms.title === 'Powers' && ms.items.length === 5 && ms.items.filter((i) => i.on).length === 1 && typeof ms.note === 'string');
  ms.items[3].act();
  check('... a power chosen from it', powers.power === 3);
  const scars = powers.scars.marks.length + powers.scars.deforms.length;
  powers.scars.mark({ shape: 'disc', at: [0, 0, R], r: 5, burn: 1 });
  const m1 = powers.menuSection().items[4]; m1.act();
  const asked = powers.scars.marks.length > 0, m2 = powers.menuSection().items[4];
  m2.act();
  check('Mend the land: asked twice, then every scar healed', scars === 0 && asked && /sure/i.test(m2.label) && powers.scars.marks.length === 0);
  check('the phone shakes harder for the greater powers', buzzOf('sword', 1).reduce((a, b) => a + b, 0) > buzzOf('gravity', 1).reduce((a, b) => a + b, 0) && buzzOf('gravity', 0.15).reduce((a, b) => a + b, 0) > buzzOf('fire', 1) && buzzOf('fire', 1) > buzzOf('wind', 1));
}
// every ability: a marker of its kind with a size, a reach for the reticle
{
  const bad = [];
  for (const p of POWERS) for (const d of p.abilities) {
    const z = size(d, 1), m = markerSize(d, z), r = aimReach(d, z);
    const ok = d.marker === 'cone' ? m.reach > 0 && m.half > 0 : d.marker === 'strip' || d.marker === 'line' ? m.width > 0 && m.length > 0 : m.r > 0;
    const okR = d.aim === 'self' ? r === 0 : d.aim === 'dir' ? r >= (z.range || z.reach || 1000) : r >= 3000 && r <= 25000;
    if (!ok || !okR) bad.push(`${p.id}.${d.id} (${d.marker} ${JSON.stringify(m)}, reach ${r})`);
  }
  check('every ability has a marker with a size and a reach for the reticle', bad.length === 0, bad.join('; '));
}

// ================================================================== on screen: the phone's buttons and the bar
// (the sword alone, the owner's word of 2026-12-02: one menu button, up and down, the sword's four
// moves round the right thumb; no power button, no wheel, no row of powers)
{
  const { TouchControls } = await import('../src/controls/touch.js');
  const { PowerBar, shortName } = await import('../src/ui/powerBar.js');
  const tin = new Input(canvas);
  const touch = new TouchControls(canvas, tin, { view: nop, target: nop, go: nop, map: nop, menu: nop });
  touch.enable();
  const root = touch.root, tp = root.querySelector('#tpowers');
  check("the phone's screen: a menu button, GO, up and down and the stick, nothing else at the top", !!root.querySelector('#tbuttons button[data-act="menu"]') && root.querySelectorAll('#tbuttons button').length === 1 && !!root.querySelector('button[data-act="go"]') && !!root.querySelector('#stick'));
  // HOVER (the owner, 2026-12-06: "add a hover button"): in the up/down column, a tap is the X key once,
  // and it is lit while hover is on (App.setHover calls setLit('KeyX'))
  {
    const hb = root.querySelector('#tupdown button.hover');
    check('HOVER on the phone: a button at the top of the up/down column', !!hb && hb.dataset.key === 'KeyX' && root.querySelector('#tupdown button') === hb && !hb.dataset.hold);
    dom.fire(hb, 'pointerdown', { pointerId: 12, clientX: 860, clientY: 200 });
    const tapped = tin.hit('KeyX');
    dom.fire(hb, 'pointerup', { pointerId: 12, clientX: 860, clientY: 200 });
    tin.endFrame();
    touch.setLit('KeyX', true); const lit = hb.classList.contains('lit');
    touch.setLit('KeyX', false); const unlit = !hb.classList.contains('lit');
    check('... a tap is the X key once (hover on or off), and it is lit while hover is on', tapped && !tin.down('KeyX') && lit && unlit);
  }
  // full screen always (the owner, 2026-12-06): a touch that ends outside full screen asks for it again
  {
    const { stayFullscreen } = await import('../src/ui/device.js');
    const doc = dom.document; let asked = 0, block = false;
    doc.fullscreenElement = null;
    doc.documentElement.requestFullscreen = async () => { asked++; };
    stayFullscreen(() => !block);
    const lift = (pointerType) => dom.fire(doc, 'pointerup', { pointerId: 30, pointerType, clientX: 300, clientY: 200 });
    lift('touch'); const a1 = asked;
    lift('mouse'); const a2 = asked;
    doc.fullscreenElement = doc.documentElement; lift('touch'); const a3 = asked;
    doc.fullscreenElement = null; block = true; lift('touch'); const a4 = asked;
    block = false;
    check('full screen always: a touch lifted outside it asks again; not a mouse, not when already in it, not in screenshot mode', a1 === 1 && a2 === 1 && a3 === 1 && a4 === 1, `asked ${a1} ${a2} ${a3} ${a4}`);
  }
  check('the sword on the phone: four buttons, the first large, no power button and no wheel', !!tp && tp.querySelectorAll('button.ab').length === 4 && tp.querySelectorAll('button.ab.main').length === 1 && touch.abButtons[0].classList.contains('main') && tp.querySelectorAll('button.pw, .chip, button.pt').length === 0);
  // the places: clear of one another (64 px the first, 50 px the others), of the up/down column (50 px
  // wide, 10 px from the right edge) and of the screen's foot, at the phone's size (880 x 412), the
  // cluster's middle as index.html puts it (#tpowers: 100 px from the right, 52 px up)
  {
    const W = 880, H = 412, cx = W - 10 - 100, cy = H - 52, half = (k) => (k === 0 ? 32 : 25);
    const at = touch.abButtons.map((b) => { const m = /translate\(([-\d.]+)px,\s*([-\d.]+)px\)/.exec(b.style.transform); return [cx + +m[1], cy + +m[2]]; });
    let gap = 1e9; for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) gap = Math.min(gap, Math.hypot(at[i][0] - at[j][0], at[i][1] - at[j][1]) - half(i) - half(j));
    const right = Math.max(...at.map((p, k) => p[0] + half(k))), foot = Math.max(...at.map((p, k) => p[1] + half(k))), left = Math.min(...at.map((p, k) => p[0] - half(k)));
    check('... 4 px or more apart, clear of the up/down column and the foot, clear of the stick (left 38 %)', gap >= 4 && right <= W - 10 - 50 - 4 && foot <= H - 4 && left > 0.38 * W, `gap ${gap.toFixed(1)} px, right edge ${right.toFixed(0)}, foot ${foot.toFixed(0)}, left ${left.toFixed(0)}`);
  }
  // a sword button: held, dragged, let go; cancelled
  const ab = touch.abButtons[0];
  dom.fire(ab, 'pointerdown', { pointerId: 7, clientX: 650, clientY: 300 });
  check('a finger on a sword button holds its key', tin.down('Ability1') && tin.hit('Ability1') && ab.classList.contains('on'));
  dom.fire(ab, 'pointermove', { pointerId: 7, clientX: 670, clientY: 290 });
  check('... dragged, it turns the view as a look-drag does (x 1.6) and says how far it went', tin.dx === 32 && tin.dy === -16 && near(tin.aimX, 0.25, 1e-9) && near(tin.aimY, 0.125, 1e-9));
  dom.fire(ab, 'pointermove', { pointerId: 9, clientX: 900, clientY: 0 });
  check('... another finger moving does not', tin.dx === 32);
  tin.endFrame();
  dom.fire(ab, 'pointerup', { pointerId: 7, clientX: 670, clientY: 290 });
  check('... lifted: let go, the aim offset back to nothing', tin.up('Ability1') && !tin.down('Ability1') && tin.aimX === 0 && !ab.classList.contains('on'));
  tin.endFrame();
  dom.fire(ab, 'pointerdown', { pointerId: 8 }); dom.fire(ab, 'pointercancel', { pointerId: 8 });
  check('... a touch the browser cancels: lost, not let go', tin.lost('Ability1') && !tin.up('Ability1'));
  tin.endFrame();

  // the bar and the reticle, driven by the manager frame by frame (the phone's buttons through it)
  const app2 = { ...app, touch, input: tin, hero: {}, overlayOpen: false, menuOpen: false, photo: null, benchmark: null, shotMode: false, transfer: false };
  const rig2 = rigAt(s0.lat, s0.lon, 30, s0.heading, -15); app2.rig = rig2;
  const p2 = new TestPowers(app2); p2.abilities = abilities;
  const SW = POWERS[p2.power];
  const bar = p2.bar = new PowerBar(app2, p2);
  const step = (n = 1) => { for (let i = 0; i < n; i++) { p2.update(DT, app2.overlayOpen || app2.menuOpen ? NO_INPUT : tin, rig2); tin.endFrame(); } };
  const shown = () => !bar.reticle.classList.contains('hidden') && !bar.bar.classList.contains('hidden') && !tp.classList.contains('hidden');
  const hidden = () => bar.reticle.classList.contains('hidden') && bar.bar.classList.contains('hidden') && tp.classList.contains('hidden');
  step();
  check('the reticle, the bar and the buttons show with the character', shown());
  check("... with the sword's moves on them, and no row of powers on the bar", SW.id === 'sword' && bar.cellNames.map((b) => b.textContent).join() === SW.abilities.map((d) => shortName(SW, d)).join() && tp.style.getPropertyValue('--pc').startsWith('rgb(') && touch.abButtons[0].querySelector('span').textContent === 'Slash' && bar.powerButtons.length === 0);
  const states = [['photo mode', () => { app2.photo = {}; }, () => { app2.photo = null; }], ['a panel', () => { app2.overlayOpen = true; }, () => { app2.overlayOpen = false; }],
    ['the start screen', () => { app2.menuOpen = true; }, () => { app2.menuOpen = false; }], ['a benchmark', () => { app2.benchmark = { active: true }; }, () => { app2.benchmark = null; }],
    ['the free camera', () => { rig2.mode = 'fly'; }, () => { rig2.mode = 'hero'; }], ['screenshot mode', () => { app2.shotMode = true; }, () => { app2.shotMode = false; }]];
  const bad = [];
  for (const [name, on, off] of states) { on(); step(); if (!hidden()) bad.push(name); off(); step(); if (!shown()) bad.push(name + ' (after)'); }
  check('hidden in photo mode, under a panel or the start screen, in a benchmark, in the free camera and in screenshot mode', bad.length === 0, bad.join(', '));
  app2.shotMode = true; app2.params = { cast: 'sword.1', hud: true }; p2._shotDone = true; step();
  check('... but shown in a screenshot of a cast with the read-out on (?cast=..&hud=1)', shown());
  app2.shotMode = false; app2.params = {}; step();
  // held: the rings follow the charge
  dom.fire(touch.abButtons[2], 'pointerdown', { pointerId: 11, clientX: 640, clientY: 330 });
  step(24);
  const c = p2.slots[2].charge, RING = 2 * Math.PI * 20, ABR = 2 * Math.PI * 23;
  const rOff = +bar.ring.getAttribute('stroke-dashoffset'), bOff = +touch.abRings[2].getAttribute('stroke-dashoffset');
  check('held: the reticle\'s ring, the button\'s ring and the bar\'s cell fill with the charge', near(rOff, RING * (1 - c), RING * 0.006) && near(bOff, ABR * (1 - c), ABR * 0.006) && bar.fills[2].style.transform === `scaleX(${Math.round(c * 200) / 200})` && bar.reticle.classList.contains('charging') && bar.cells[2].classList.contains('held'), `charge ${c.toFixed(3)}, ring ${rOff.toFixed(1)}, button ${bOff.toFixed(1)}`);
  // what a frame of charging costs the page: a few writes, no layout read
  const w0 = dom.counts.writes, r0 = dom.counts.reads; step(1);
  const wCharging = dom.counts.writes - w0, rCharging = dom.counts.reads - r0;
  step(140);
  check('full: the reticle says so, the button glows', bar.reticle.classList.contains('full') && touch.abButtons[2].classList.contains('full') && bar.aimTxt.textContent.startsWith(SW.abilities[2].name + ' · '), bar.aimTxt.textContent);
  dom.fire(touch.abButtons[2], 'pointerup', { pointerId: 11 });
  step(1);
  const cast = casts.at(-1);
  check('lifted: cast at full charge, the rings empty, the cool-down shown', cast?.key === 'sword.cleave' && cast.s.charge === 1 && +bar.ring.getAttribute('stroke-dashoffset') > RING * 0.99 && touch.abButtons[2].classList.contains('cooling') && /^scaleY\((1|0\.9\d*)\)$/.test(bar.shades[2].style.transform), bar.shades[2].style.transform);
  step(Math.ceil(SW.abilities[2].cooldown / DT) + 2);
  check('... and gone when it is ready', !touch.abButtons[2].classList.contains('cooling') && bar.shades[2].style.transform === 'scaleY(0)');
  step(15);
  const w1 = dom.counts.writes, r1 = dom.counts.reads; step(10);
  const wIdle = dom.counts.writes - w1, rIdle = dom.counts.reads - r1;
  check('a frame costs the page no layout read; nothing written when nothing changes, a few things while charging', rCharging === 0 && rIdle === 0 && wIdle === 0 && wCharging > 0 && wCharging <= 8, `${wCharging} writes a charging frame, ${wIdle} in 10 idle frames`);
  // R and the old power keys change nothing: the sword stays
  tin.virtualTap('KeyR'); step(1); tin.virtualTap('PowerNext'); step(1); tin.virtualTap('Power2'); step(1);
  check('R, the next power and a power by number: the sword stays', p2.power === POWERS.indexOf(SW));
}

// ================================================================== the aim on Haven
{
  // looking down from 30 m: the ground; the point on it; the march's answer against 2 m steps
  const fine = (eye, d, reach) => {
    let prev = 0;
    for (let t = 0; t <= reach; t += 2) {
      const x = eye[0] + d[0] * t, y = eye[1] + d[1] * t, z = eye[2] + d[2] * t, r = Math.hypot(x, y, z);
      if (r - R - hs.height(x / r, y / r, z / r, Math.max(1, t * 0.002)) <= 0) return { t, prev };
      prev = t;
    }
    return null;
  };
  const eyeOf = (rg) => [rg.pos.x, rg.pos.y, rg.pos.z], fw = (rg) => [rg.forward.x, rg.forward.y, rg.forward.z];
  const rg = rigAt(s0.lat, s0.lon, 30, s0.heading, -15), out = {};
  aimPick(hs, R, eyeOf(rg), fw(rg), 3000, out);
  const r = Math.hypot(...out.at), g = hs.height(out.at[0] / r, out.at[1] / r, out.at[2] / r, Math.max(1, out.dist * 0.002));
  const f = fine(eyeOf(rg), fw(rg), 3000);
  check('looking down from 30 m: the ground is met, the point on it', out.hit && Math.abs(r - R - g) < 0.6 && !!f && out.dist >= f.prev - 0.01 && out.dist <= f.t + 0.01, `${out.dist.toFixed(1)} m, ${(r - R - g).toFixed(2)} m off the ground, 2 m steps: ${f?.prev}..${f?.t}`);
  // looking up: nothing within reach, the point at the reach in the air
  const up = rigAt(s0.lat, s0.lon, 30, s0.heading, 12), o2 = {};
  aimPick(hs, R, eyeOf(up), fw(up), 2000, o2);
  check('looking up: nothing met, the point at the reach in the air', !o2.hit && near(o2.dist, 2000, 1e-6) && near(Math.hypot(o2.at[0] - up.pos.x, o2.at[1] - up.pos.y, o2.at[2] - up.pos.z), 2000, 1e-6));
  // over water (the sea nearest the golden shore, the world's own place): straight down from 200 m
  let wet = null;
  const shore = world.places.find((q) => q.id === 'eastshore') || s0;
  for (let k = 1; k <= 400 && !wet; k++) for (let a = 0; a < 360 && !wet; a += 10) {
    const la = shore.lat + k * 0.004 * Math.cos(a * RAD), lo = shore.lon + k * 0.004 * Math.sin(a * RAD) / Math.cos(shore.lat * RAD), d = dirOf(la, lo);
    hs.height(d[0], d[1], d[2], 1); if (hs.waterDepth > 5) wet = [la, lo];
  }
  if (wet) {
    const w = rigAt(wet[0], wet[1], 200, 0, -89.5), o3 = {};
    aimPick(hs, R, eyeOf(w), fw(w), 1000, o3);
    check('over water: the water is met, and said', o3.hit && o3.water && near(o3.dist, 200, 3), `${o3.dist.toFixed(1)} m down`);
  } else check('over water: a lake or the sea found near the start', false);
  // many lines of sight: the march agrees with 2 m steps (a ridge thinner than a step may be missed)
  let agree = 0, n = 0, calls = 0, most = 0, ms = 0;
  for (const over of [3, 40, 300, 1500]) for (let hd = 0; hd < 360; hd += 30) for (const pt of [-3, -8, -20, -45]) {
    const v = rigAt(s0.lat, s0.lon, over, hd, pt), reach = 6000, o = {};
    const t0 = performance.now(); aimPick(hs, R, eyeOf(v), fw(v), reach, o); ms += performance.now() - t0;
    calls += o.calls; most = Math.max(most, o.calls);
    const fr = fine(eyeOf(v), fw(v), reach);
    n++;
    if ((!fr && !o.hit) || (fr && o.hit && o.dist >= fr.prev - 0.01 && o.dist <= fr.t + 0.01) || (fr && o.hit && o.dist < fr.prev && o.dist > fr.prev - 2 * 2)) agree++;
  }
  check('192 lines of sight (3 m to 1.5 km up, every way, 3 to 45 degrees down): the march finds the 2 m steps\' ground in 97 % or more', agree >= 0.97 * n, `${agree} of ${n}`);
  check('a pick costs at most 212 calls of the height function', most <= 212, `${(calls / n).toFixed(0)} a pick on average, at most ${most}; ${(ms / n).toFixed(2)} ms a pick here`);
  // a mesa with sheer walls, 120 m across, 2 km off, seen from 1.5 km up 2 degrees down: half the
  // height over the ground would step over it in one stride; the march's longest stride does not
  {
    const RR = 250000, mesa = { height(x, y, z) { const s = RR * Math.atan2(x, z), w = RR * Math.atan2(y, z); this.waterDepth = 0; return s >= 2000 && s <= 2120 && Math.abs(w) < 500 ? 1450 : 0; }, waterDepth: 0 };
    const eye = [0, 0, RR + 1500], a = -2 * RAD, d = [Math.cos(a), 0, Math.sin(a)], o = {};
    aimPick(mesa, RR, eye, d, 6000, o);
    let wall = 0; for (let t = 0; t < 6000 && !wall; t += 0.25) { const x = d[0] * t, z = eye[2] + d[2] * t; if (Math.hypot(x, z) - RR - mesa.height(x, 0, z) <= 0) wall = t; }
    check('a sheer-walled mesa 120 m across is not stepped over at a grazing look', o.hit && Math.abs(o.dist - wall) < 1, `${o.hit ? o.dist.toFixed(1) + ' m' : 'missed'}, its wall at ${wall.toFixed(1)} m`);
  }
  // the ability's own reach: a point ability aimed past its reach meets nothing
  const crush = POWERS[2].abilities[0], reach = aimReach(crush, size(crush, 1));
  check(`a point ability looks as far as ten times its area (Crush: ${reach} m)`, reach === 3200, `${reach}`);
}

console.log(failed ? `${failed} FAILED` : 'powers controls test passed');
process.exit(failed ? 1 : 0);
