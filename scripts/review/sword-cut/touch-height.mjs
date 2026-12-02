// Replay: the qi held on the phone's button with the finger dragged up (the blade raised), then lifted.
// The game's own Input and Powers (as scripts/powers-controls-test.mjs builds them), the touch button's
// handlers copied line for line from src/controls/touch.js (pointerdown 136-145, pointermove 146-151,
// pointerup 152-157). What the marker showed last against what is cast.
//   node scripts/review/sword-cut/touch-height.mjs
process.chdir('/home/user/what-it-s-best-at');
const S = '/home/user/what-it-s-best-at';
const THREE = await import('/home/user/what-it-s-best-at/node_modules/three/build/three.module.js');
const { installDom } = await import(S + '/scripts/lib/miniDom.mjs');
const { loadWorld } = await import(S + '/scripts/lib/loadWorld.mjs');
const dom = installDom();
const canvas = dom.document.createElement('canvas'); canvas.requestPointerLock = () => Promise.resolve();
const { Input } = await import(S + '/src/controls/input.js');
const { Powers } = await import(S + '/src/powers/powers.js');
const { POWERS } = await import(S + '/src/powers/powerDefs.js');
const { Scars } = await import(S + '/src/powers/scars.js');
const { Ability } = await import(S + '/src/powers/abilities/base.js');
const { world, hs } = await loadWorld('haven');
const R = world.radius, RAD = Math.PI / 180, s0 = world.scene.start;
const dirOf = (lat, lon) => { const c = Math.cos(lat * RAD); return [c * Math.cos(lon * RAD), c * Math.sin(lon * RAD), Math.sin(lat * RAD)]; };
function rigAt(lat, lon, over, heading, pitch) {
  const d = dirOf(lat, lon), g = hs.height(d[0], d[1], d[2], 1), r = R + Math.max(g, 0) + over;
  const rig = { mode: 'hero', pos: new THREE.Vector3(d[0] * r, d[1] * r, d[2] * r), forward: new THREE.Vector3(), right: new THREE.Vector3(), up: new THREE.Vector3(), heroRel: new THREE.Vector3(), localUp: [0, 0, 1] };
  const u = rig.pos.clone().normalize(), e = new THREE.Vector3(-u.y, u.x, 0).normalize(), n = new THREE.Vector3().crossVectors(u, e);
  rig.forward.copy(n).multiplyScalar(Math.cos(heading * RAD) * Math.cos(pitch * RAD)).addScaledVector(e, Math.sin(heading * RAD) * Math.cos(pitch * RAD)).addScaledVector(u, Math.sin(pitch * RAD)).normalize();
  rig.right.crossVectors(rig.forward, u).normalize(); rig.up.crossVectors(rig.right, rig.forward).normalize(); rig.localUp = [u.x, u.y, u.z];
  return rig;
}
const casts = [];
class Recorder extends Ability { constructor(ctx, s, cast, def, power) { super(ctx, s, cast); casts.push(this); } update(dt) { this.age += dt; return this.age < 0.5; } }
const nop = () => {};
class TestPowers extends Powers {
  _makeParts() {
    this.scars = new Scars(); this.markers = [];
    this.damage = { update: nop, setWorld: nop }; this.lights = { update: nop, clear: nop }; this.particles = { update: nop, clear: nop, setWorld: nop };
    this.fx = { update: nop, clear: nop, setWorld: nop, marker: (m) => this.markers.push(m ? { ...m, size: { ...m.size } } : null) };
    this.debris = { update: nop, clear: nop, setWorld: nop }; this.sky = { update: nop, clear: nop, setWorld: nop }; this.water = { update: nop, clear: nop };
  }
}
const app = { world, hs, params: {}, renderer: null, shotMode: false, frameCount: 10, hero: {}, terrain: null, sky: null, toast: { show: nop }, transfer: false };
const rig = app.rig = rigAt(s0.lat, s0.lon, 30, s0.heading, -15);
const powers = new TestPowers(app);
const abilities = {}; for (const p of POWERS) for (const d of p.abilities) abilities[`${p.id}.${d.id}`] = Recorder; powers.abilities = abilities;
const input = new Input(canvas);
const DT = 1 / 30;
const frame = (n = 1) => { for (let i = 0; i < n; i++) { powers.update(DT, input, rig); input.endFrame(); } };
// touch.js's button handlers, as written there
const clamp = (v) => Math.max(-1, Math.min(1, v));
const code = 'Ability1';
let x0 = 0, y0 = 0, lx = 0, ly = 0;
const pointerdown = (x, y) => { x0 = lx = x; y0 = ly = y; input.virtualDown(code); };
const pointermove = (x, y) => { input.dx += (x - lx) * 1.6; input.dy += (y - ly) * 1.6; lx = x; ly = y; input.aimX = clamp((x - x0) / 80); input.aimY = clamp((y0 - y) / 80); };
const pointerup = () => { input.virtualUp(code); input.aimX = 0; input.aimY = 0; };

pointerdown(800, 300); frame(1);
let dyTotal = 0;
for (let k = 1; k <= 10; k++) { pointermove(800, 300 - 8 * k); dyTotal += input.dy; frame(1); }     // the finger 80 px up: the blade raised to its most
frame(Math.round(1.5 / DT));
const m = powers.markers.at(-1);
console.log(`while held: the marker's blade ${m.size.cutH.toFixed(2)} m up, band ${m.size.width.toFixed(0)} m (the reticle says so)`);
console.log(`the same drag turned the view by ${(-dyTotal * 0.12).toFixed(1)} degrees of pitch (cameraRig.js 158-162: 0.12 a unit at the default lens), when the rig reads it`);
pointerup(); frame(1);
const c = casts.at(-1);
console.log(`let go: the cast's blade ${c?.s?.cutH?.toFixed(2)} m up, band ${c?.s?.span?.toFixed(0)} m`);
console.log(c && Math.abs(c.s.cutH - m.size.cutH) > 0.01 ? 'MISMATCH: the height set by the drag is dropped on the frame of the let-go' : 'same');
