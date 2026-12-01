// The figure run through set motions without a browser, as the game runs it each frame
// (hero/hero.js placing, facing and laying the body; hero/heroAnim.js posing the owner's rigged
// skeleton): what scripts/hero-cast-test.mjs compares against the reference of the figure
// with no power at work (scripts/lib/hero-pose-reference.json), and what it casts from.
import fs from 'node:fs';
import * as THREE from 'three';
import { parseHero } from '../../src/hero/heroFile.js';
import { HeroRig } from '../../src/hero/heroRig.js';
import { HeroAnim } from '../../src/hero/heroAnim.js';
import { Hero } from '../../src/hero/hero.js';

let FILE = null;
export function rigFile() {
  if (FILE) return FILE;
  const b = fs.readFileSync(new URL('../../public/data/hero_rig.bin', import.meta.url));
  return (FILE = parseHero(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)));
}

// A figure with the owner's skeleton, posed by the game's own code, drawn by nothing (the mesh
// stands in): { hero, rig (HeroRig), anim (HeroAnim) }.
export function makeFigure() {
  const rig = new HeroRig(rigFile()), anim = new HeroAnim(rig);
  const hero = new Hero(); hero.group.visible = true;
  // (what HeroRigMesh is to the Hero: its pose, its skeleton, its update; the hands read rig.world)
  hero.useRig({ mesh: new THREE.Object3D(), rig, anim, pose: (dt, st) => anim.update(dt, st), update() {} });
  return { hero, rig, anim };
}

// The camera rig as Hero reads it: up +Y, the view along +Z, its right -X (as in hero-rig-preview).
export function makeRig(kind) {
  const r = {
    localUp: [0, 1, 0], forward: new THREE.Vector3(0, 0, 1), right: new THREE.Vector3(-1, 0, 0), up: new THREE.Vector3(0, 1, 0),
    pos: new THREE.Vector3(0, 250000, 0), pitch: 0, agl: 50, heroRel: new THREE.Vector3(0, -0.9, 4), velocity: new THREE.Vector3(0, 0, 0),
    throttle: 0, boost: false, onFoot: false, airborne: false, yawRate: 0, vUp: 0, clock: 0, landedAt: -99, landSpeed: 0,
  };
  switch (kind) {
    case 'fly': r.velocity.set(0, 0, 25); r.throttle = 1; break;
    case 'fast': r.velocity.set(0, 0, 80); r.throttle = 1; r.boost = true; break;
    case 'climb': r.velocity.set(0, 25, 0); r.throttle = 1; break;
    case 'bank': r.velocity.set(0, 0, 30); r.throttle = 1; r.yawRate = 45; break;
    case 'hover': break;
    case 'stand': r.onFoot = true; r.agl = 0; break;
    case 'walk': r.onFoot = true; r.velocity.set(0, 0, 1.6); r.agl = 0; break;
    case 'run': r.onFoot = true; r.velocity.set(0, 0, 5.5); r.agl = 0; break;
    case 'side': r.onFoot = true; r.velocity.set(-5.5, 0, 0); r.agl = 0; break;          // running across the view, to the right
    case 'super': r.onFoot = true; r.velocity.set(0, 0, 45); r.throttle = 1; r.agl = 0; break;
    case 'jump': r.onFoot = true; r.airborne = true; r.vUp = 2.5; r.agl = 1.6; break;
    case 'land': r.onFoot = true; r.agl = 0; r.landedAt = 2.0; r.landSpeed = 12; break;
    default: throw new Error('no motion ' + kind);
  }
  return r;
}
export const MOTIONS = ['stand', 'walk', 'run', 'side', 'super', 'jump', 'land', 'hover', 'fly', 'fast', 'climb', 'bank'];
export const ENV = { gravity: 9.8, air: 1, groundClearance: null };

// What is compared: the skeleton's joints (rig.world), the body's turn, the group's place, the
// chase distance, the cloth's flow, the facing.
export function snapshot(hero, rig) {
  const r6 = (v) => Math.round(v * 1e6) / 1e6;
  return {
    world: Array.from(rig.world, r6),
    body: hero.body.quaternion.toArray().map(r6),
    group: hero.group.position.toArray().map(r6),
    chase: r6(hero.chaseBack), facing: hero.facing.toArray().map(r6), flow: Array.from(hero.flow || [0, 0, 0, 0], r6),
  };
}

// A motion run for `seconds` at 60 frames a second; snapshots at the half and the end.
export function runMotion(kind, seconds = 3, each = null) {
  const { hero, rig } = makeFigure(), grig = makeRig(kind), out = [];
  const n = Math.round(seconds * 60);
  for (let i = 1; i <= n; i++) {
    grig.clock += 1 / 60;
    each?.(i / 60, hero, grig);
    hero.update(1 / 60, grig, ENV);
    if (i === n >> 1 || i === n) out.push(snapshot(hero, rig));
  }
  return out;
}
