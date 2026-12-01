// The shape every ability has (docs/briefs/powers.md, section 6, part I). An ability is made at
// the cast with its numbers at the charge reached (`s`, from powerDefs.size) and the cast
// (`cast`: where from, where to), lives while update() returns true, and acts on the world only
// through ctx (the services: scars, terrain, trees, grass, debris, fx, particles, sky, water,
// lights, gusts, audio, hero; see Powers.ctx).
//
// cast = { from: [x,y,z] (the hand, planet m), dir: [unit] (hand to aim point), at: [x,y,z] (aim
//          point), hit (the line of sight met ground or water), water (it met water), up: [unit]
//          (local up at the aim point), heading: [unit] (the view's way along the ground), eye:
//          [x,y,z] (the camera), self: [x,y,z] (the flier's middle), charge (0.15..1) }
export class Ability {
  constructor(ctx, s, cast) {
    this.ctx = ctx; this.s = s; this.cast = cast;
    this.age = 0; this.alive = true;
  }
  // Each frame (dt on the powers' clock); return false when nothing of it is left to run.
  update(dt) { this.age += dt; return this.alive; }
  // Held abilities (def.hold): each frame while the button is held, with the aim of the moment.
  hold(dt, cast) {}
  // Held abilities: the button let go.
  release(cast) {}
  // The same button pressed again while this one lives (the uplift's throw): return true if used.
  again(cast) { return false; }
  // Asked to stop now (a world switch, a bookmark): drop what it holds.
  end() { this.alive = false; }
}

// A stand-in for an ability not built yet: a flash, a ring of dust and a small mark, so the
// framework can be tried end to end before the sixteen exist.
export class Placeholder extends Ability {
  constructor(ctx, s, cast, power) {
    super(ctx, s, cast);
    const c = power.colour;
    ctx.lights.flash({ colour: c, power: 0.3, life: 0.3, at: cast.at, reach: 2000 });
    ctx.particles.burst({ kind: 'dust', at: cast.at, vel: [0, 0, 0], spread: 6, count: 40, size: [1, 4], life: [1, 2], colour: [0.5, 0.45, 0.4], lift: 0.5, drag: 1 });
    ctx.mark({ shape: 'disc', at: cast.at, r: 6, burn: power.id === 'fire' ? 1 : 0, gone: 0.5, edge: 2 });
  }
}
