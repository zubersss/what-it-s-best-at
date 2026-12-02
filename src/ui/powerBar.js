// The powers on screen (docs/briefs/powers.md, section 1): the reticle at the middle with its
// charge ring (where the abilities go, and how much), and the bar of powers at the foot of the
// screen: the four powers (the chosen one lit; a click chooses one while the pointer is free) and
// the chosen power's four abilities with their keys, the charge of the one held and the cool-down
// of each. On a phone the bar gives way to the buttons round the right thumb (controls/touch.js),
// which this drives too; the reticle stays.
//
// Plain DOM over the canvas, no draw call. Once a frame (Powers.update) it writes only what
// changed, and only attributes and transforms (a ring's dash, a fill's scale): no layout is read
// and no text is written a frame (the aim's distance at most five times a second). Hidden in photo
// mode, under the menus and panels, during a benchmark, away from the character (the free camera)
// and in screenshot mode unless a picture of a cast asks for it (?cast=..&hud=1). Styles in index.html.
import { POWERS, PLAYABLE, SLOT_LABELS } from '../powers/powerDefs.js';

// The abilities' names on a button or a bar cell (a word or two: the menu has the whole names).
export const SHORT = {
  'wind.gale': 'Gale', 'wind.blade': 'Blade', 'wind.tornado': 'Tornado', 'wind.cyclone': 'Cyclone',
  'fire.fireball': 'Fireball', 'fire.stream': 'Stream', 'fire.firestorm': 'Firestorm', 'fire.inferno': 'Inferno',
  'gravity.crush': 'Crush', 'gravity.uplift': 'Uplift', 'gravity.singularity': 'Black hole', 'gravity.starfall': 'Starfall',
  'sword.qi': 'Slash', 'sword.myriad': 'Swords', 'sword.cleave': 'Cleave', 'sword.domain': 'Domain',
};
export const shortName = (power, def) => SHORT[`${power.id}.${def.id}`] || def.name.split(' ').pop();
// A distance as it is read: 412 m, 1.3 km, 12 km.
export function fmtDist(m) { return m >= 10000 ? `${(m / 1000).toFixed(0)} km` : m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`; }
export const css = (c) => `rgb(${Math.round(255 * Math.min(1, c[0]))}, ${Math.round(255 * Math.min(1, c[1]))}, ${Math.round(255 * Math.min(1, c[2]))})`;

const RING = 2 * Math.PI * 20;            // the reticle's charge ring (r 20 in its 60 x 60 box)

function el(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }

export class PowerBar {
  constructor(app, powers) {
    this.app = app; this.powers = powers;
    // the reticle
    this.reticle = el('div', 'hidden', `<svg viewBox="-30 -30 60 60" width="60" height="60" aria-hidden="true">`
      + `<circle class="track" r="20"/><circle class="charge" r="20" transform="rotate(-90)" stroke-dasharray="${RING.toFixed(2)}" stroke-dashoffset="${RING.toFixed(2)}"/>`
      + `<path class="cross" d="M-11 0H-5M5 0H11M0 -11V-5M0 5V11"/><circle class="dot" r="1.3"/></svg><div class="aimtxt"></div>`);
    this.reticle.id = 'reticle';
    this.ring = this.reticle.querySelector('circle.charge');
    this.aimTxt = this.reticle.querySelector('.aimtxt');
    // the bar
    // (the powers to choose from: only when the player has more than one, PLAYABLE)
    const play = POWERS.filter((p) => PLAYABLE.includes(p.id));
    this.bar = el('div', 'hidden', (play.length > 1 ? `<div class="pws">${play.map((p, i) => `<button data-p="${i + 1}" title="${p.name}" style="--wc:${css(p.colour)}">${p.glyph}</button>`).join('')}<i class="key">R</i></div>` : '')
      + `<div class="abs"><b class="name"></b>${SLOT_LABELS.map((k) => `<div class="ab"><i class="shade"></i><i class="fill"></i><b></b><span>${k}</span></div>`).join('')}</div>`);
    this.bar.id = 'powerbar';
    this.powerButtons = [...this.bar.querySelectorAll('.pws button')];
    this.cells = [...this.bar.querySelectorAll('.ab')];
    this.fills = this.cells.map((c) => c.querySelector('.fill'));
    this.shades = this.cells.map((c) => c.querySelector('.shade'));
    this.cellNames = this.cells.map((c) => c.querySelector('b'));
    this.powerName = this.bar.querySelector('.name');
    // (a click on a power while the pointer is free: as a key)
    for (const b of this.powerButtons) {
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); app.input?.virtualTap('Power' + b.dataset.p); });
      b.addEventListener('contextmenu', (e) => e.preventDefault());
    }
    document.body.append(this.reticle, this.bar);
    if (app.touch) app.touch.onBuzz = (p) => powers._buzz(p);
    this.shown = null; this.power = -1;
    this.last = this.cells.map(() => ({ c: -1, k: -1, held: null, full: null }));
    this.rc = -1; this.rFull = null; this.rOn = null; this.txt = ''; this.txtAt = 0;
  }

  // Shown now? (the character's own view, nothing over it)
  visibleFor(rig) {
    const app = this.app;
    return rig.mode === 'hero' && !app.photo && !app.menuOpen && !app.overlayOpen && !app.benchmark?.active
      && (!app.shotMode || (!!app.params?.cast && !!app.params?.hud));
  }

  update(p, rig) {
    const show = this.visibleFor(rig);
    if (show !== this.shown) {
      this.shown = show;
      this.reticle.classList.toggle('hidden', !show); this.bar.classList.toggle('hidden', !show);
      this.app.touch?.setPowersShown?.(show);
    }
    if (!show) return;
    if (p.power !== this.power) this.face(p);
    const cur = p.current, touch = this.app.touch;
    for (let k = 0; k < 4; k++) {
      const s = p.slots[k], def = cur.abilities[k], L = this.last[k];
      // (the cool-down of the chosen power's ability: each ability has its own)
      const charge = s.down ? s.charge : 0, cool = def.cooldown > 0 ? Math.min(1, p.coolOf(k) / def.cooldown) : 0;
      const c = Math.round(charge * 200) / 200, q = Math.round(cool * 200) / 200;
      if (c !== L.c) { L.c = c; this.fills[k].style.transform = `scaleX(${c})`; }
      if (q !== L.k) { L.k = q; this.shades[k].style.transform = `scaleY(${q})`; }
      if (s.down !== L.held) { L.held = s.down; this.cells[k].classList.toggle('held', s.down); }
      const full = s.down && s.full;
      if (full !== L.full) { L.full = full; this.cells[k].classList.toggle('full', full); }
      touch?.setSlot?.(k, charge, cool, full);
    }
    // the reticle: the charge of the ability held (the one pressed last), a little larger as it fills
    const k = p.charging, s = k >= 0 ? p.slots[k] : null;
    const c = s ? Math.round(s.charge * 200) / 200 : 0, on = !!s;
    if (on !== this.rOn) { this.rOn = on; this.reticle.classList.toggle('charging', on); }
    if (c !== this.rc) {
      this.rc = c;
      this.ring.setAttribute('stroke-dashoffset', (RING * (1 - c)).toFixed(2));
      this.reticle.style.transform = `scale(${(1 + 0.18 * c).toFixed(3)})`;
    }
    const full = !!s?.full;
    if (full !== this.rFull) { this.rFull = full; this.reticle.classList.toggle('full', full); }
    // what it is aimed at, how far (as a charge begins and ends, and five times a second on the
    // powers' own clock between)
    if (on !== !!this.txt || p.clock - this.txtAt > 0.1) {
      this.txtAt = p.clock;
      const def = s ? cur.abilities[k] : null;
      // (a band that widens while held: its width now, and the blade's height over the ground)
      const z = p._marker?.size, band = s && def.spanGrow && z ? ` · ${Math.round(z.width)} m wide${z.cutH != null && p._marker?.hit ? ' · ' + (z.cutH < 1 ? z.cutH.toFixed(2) : z.cutH.toFixed(1)) + ' m up' : ''}` : '';
      const t = !s ? '' : def.aim === 'self' ? `${def.name}` : `${def.name} · ${p.aim.hit ? (p.aim.water ? 'water ' : '') + fmtDist(p.aim.dist) : 'in the air'}${band}`;
      if (t !== this.txt) { this.txt = t; this.aimTxt.textContent = t; }
    }
  }

  // The chosen power: names, colours, the lit button (text written only here).
  face(p) {
    this.power = p.power;
    const cur = p.current, col = css(cur.colour);
    for (const e of [this.reticle, this.bar]) e.style.setProperty('--pc', col);
    this.powerName.textContent = cur.name;
    this.powerButtons.forEach((b) => b.classList.toggle('cur', POWERS.findIndex((q) => q.name === b.title) === p.power));
    cur.abilities.forEach((d, k) => { this.cellNames[k].textContent = shortName(cur, d); this.cells[k].title = d.name; this.last[k].c = this.last[k].k = -1; });
    this.app.touch?.setPowerFace?.({ glyph: cur.glyph, colour: col, current: p.power, names: cur.abilities.map((d) => shortName(cur, d)), wheel: POWERS.map((q) => ({ glyph: q.glyph, name: q.name, colour: css(q.colour) })) });
  }
}
