// Touch controls for phones (the test device is a Samsung Galaxy S23 Ultra).
// Left part of the screen: a floating move stick. Rest of the screen: drag to look.
// One menu button (the character, the map, targets and the rest are in the menu); HOVER, GO, up and down
// in a column at the right edge; and the sword's four moves under the right thumb.
import { immersive, keepAwake } from '../ui/device.js';

export class TouchControls {
  // actions: { view(): void }  (bookmark cycling lives in the app)
  constructor(canvas, input, actions) {
    this.canvas = canvas; this.input = input; this.actions = actions;
    this.stickId = null; this.lookId = null;
    this.sx = 0; this.sy = 0; this.lx = 0; this.ly = 0;
    this.enabled = false;
    this.root = document.createElement('div');
    this.root.id = 'touch';
    this.root.className = 'hidden';
    this.root.innerHTML = `
      <div id="stick"><div id="knob"></div></div>
      <div id="tbuttons">
        <button data-act="menu" class="menu" aria-label="menu"><i></i><i></i><i></i></button>
      </div>
      <div id="tupdown">
        <button data-key="KeyX" class="hover" aria-label="hover">HOVER</button>
        <button data-act="go" class="go hidden">GO</button>
        <button data-key="Space" data-hold="1">&#9650;</button>
        <button data-key="KeyQ" data-hold="1">&#9660;</button>
      </div>`;
    document.body.appendChild(this.root);
    this.stick = this.root.querySelector('#stick'); this.knob = this.root.querySelector('#knob');

    for (const b of this.root.querySelectorAll('button')) {
      const key = b.dataset.key, hold = b.dataset.hold, act = b.dataset.act;
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault(); e.stopPropagation();
        try { b.setPointerCapture?.(e.pointerId); } catch { /* no live pointer (a synthetic tap): the press still counts */ }
        if (key) input.virtualDown(key);
        if (act === 'view') actions.view();
        if (act === 'target') actions.target?.();
        if (act === 'go') actions.go?.();
        if (act === 'map') actions.map?.();
        if (act === 'menu') actions.menu?.();
        b.classList.add('on');
      });
      const up = (e) => { e.preventDefault(); if (key && hold) input.virtualUp(key); else if (key) input.virtualUp(key); b.classList.remove('on'); };
      b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up);
      b.addEventListener('contextmenu', (e) => e.preventDefault());
    }
    this.buildPowers();

    canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'touch') return;
      this.enable();
      e.preventDefault();
      const w = canvas.clientWidth;
      // (with the controls put away, in photo mode, every touch is a look: no hidden stick)
      if (e.clientX < w * 0.38 && this.stickId === null && !this.suppressed) {
        this.stickId = e.pointerId; this.sx = e.clientX; this.sy = e.clientY;
        this.stick.style.left = (e.clientX - 60) + 'px'; this.stick.style.top = (e.clientY - 60) + 'px';
        this.stick.classList.add('on'); this.knob.style.transform = 'translate(0px, 0px)';
      } else if (this.lookId === null) {
        this.lookId = e.pointerId; this.lx = e.clientX; this.ly = e.clientY;
      }
    }, { passive: false });
    const move = (e) => {
      if (e.pointerId === this.stickId) {
        let dx = e.clientX - this.sx, dy = e.clientY - this.sy;
        const l = Math.hypot(dx, dy), R = 56;
        if (l > R) { dx *= R / l; dy *= R / l; }
        this.knob.style.transform = `translate(${dx}px, ${dy}px)`;
        input.moveX = dx / R; input.moveY = -dy / R;
      } else if (e.pointerId === this.lookId) {
        // look deltas are in the same units as mouse movement
        input.dx += (e.clientX - this.lx) * 1.6; input.dy += (e.clientY - this.ly) * 1.6;
        this.lx = e.clientX; this.ly = e.clientY;
      }
    };
    const end = (e) => {
      if (e.pointerId === this.stickId) { this.stickId = null; input.moveX = 0; input.moveY = 0; this.stick.classList.remove('on'); }
      if (e.pointerId === this.lookId) this.lookId = null;
    };
    window.addEventListener('pointermove', move, { passive: true });
    window.addEventListener('pointerup', end); window.addEventListener('pointercancel', end);
    if (window.matchMedia?.('(pointer: coarse)').matches) this.enable();
  }

  enable() {
    if (this.enabled) return;
    this.enabled = true;
    if (!this.suppressed) this.root.classList.remove('hidden');
    document.body.classList.add('touch');
  }

  // Keeps a toggle button lit while its state is on (HOVER).
  setLit(key, on) { this.root.querySelector(`button[data-key="${key}"]`)?.classList.toggle('lit', on); }

  // Hidden while a benchmark plays by itself or a full-screen panel is up.
  // GO shows only while there is a target; lit while a trip is under way.
  setGo(show, on) {
    const b = this._go || (this._go = this.root.querySelector('button.go'));
    if (!b) return;
    b.classList.toggle('hidden', !show); b.classList.toggle('active', !!on);
  }
  setVisible(v) { this.suppressed = !v; if (this.enabled) this.root.classList.toggle('hidden', !v); }

  fullscreen() { immersive(true); keepAwake(); }

  // --- the sword (docs/briefs/powers.md, section 1; the owner, 2026-12-02: "make it simple and easy to
  // play focused on the sword dao") -----------------------------------------------------------------
  // Bottom right, under the right thumb: the sword's first move (Sword Qi) a large button, its other
  // three on an arc round it. Hold a button: it charges ('Ability1'..'Ability4' held, as a key); drag
  // the same finger: the view turns as a look-drag does (and input.aimX/aimY say how far from where it
  // was pressed); lift: strike; a touch the browser cancels: nothing is cast. Each button shows its
  // charge as a ring and its cool-down as a shade. Places, measured from the large button's middle
  // (px, +y down): the arc at ARC px, at the angles of ANGLES (degrees from the right, counter-clockwise).
  buildPowers() {
    const input = this.input;
    const ARC = 84, ANGLES = [null, 92, 136, 180];
    const place = (a) => (a == null ? [0, 0] : [ARC * Math.cos(a * Math.PI / 180), -ARC * Math.sin(a * Math.PI / 180)]);
    const ring = (r, cls) => `<svg viewBox="-36 -36 72 72"><circle class="cool" r="${r / 2}" stroke-width="${r}" transform="rotate(-90)"/><circle class="${cls}" r="${r}" transform="rotate(-90)"/></svg>`;
    const p = this.powers = document.createElement('div');
    p.id = 'tpowers'; p.className = 'hidden';
    p.innerHTML = ANGLES.map((a, k) => { const [x, y] = place(a); return `<button class="ab${k === 0 ? ' main' : ''}" data-ab="${k + 1}" style="transform:translate(${x.toFixed(1)}px,${y.toFixed(1)}px)">${ring(k === 0 ? 33 : 23, 'charge')}<span></span></button>`; }).join('');
    this.root.appendChild(p);
    this.abButtons = [...p.querySelectorAll('button.ab')];
    this.abRings = this.abButtons.map((b) => b.querySelector('circle.charge'));
    this.abCools = this.abButtons.map((b) => b.querySelector('circle.cool'));
    this.abLast = this.abButtons.map(() => ({ c: -1, k: -1, full: null }));
    this._ringC = this.abButtons.map((b, k) => 2 * Math.PI * (k === 0 ? 33 : 23));
    this._coolC = this.abButtons.map((b, k) => 2 * Math.PI * (k === 0 ? 16.5 : 11.5));
    this.abRings.forEach((r, k) => r.setAttribute('stroke-dasharray', this._ringC[k].toFixed(2)));
    this.abCools.forEach((r, k) => r.setAttribute('stroke-dasharray', this._coolC[k].toFixed(2)));
    const clamp = (v) => Math.max(-1, Math.min(1, v));

    // the buttons: a key held while the finger is on, the finger's drag turns the view
    this.abButtons.forEach((b, k) => {
      const code = 'Ability' + (k + 1);
      let id = null, x0 = 0, y0 = 0, lx = 0, ly = 0;
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault(); e.stopPropagation();
        if (id !== null) return;
        id = e.pointerId;
        try { b.setPointerCapture?.(e.pointerId); } catch { /* a synthetic tap: no live pointer */ }
        x0 = lx = e.clientX; y0 = ly = e.clientY;
        input.virtualDown(code); b.classList.add('on'); this.onBuzz?.(6);
      });
      b.addEventListener('pointermove', (e) => {
        if (e.pointerId !== id) return;
        // (the same units as a look-drag: touch.js's look pointer, x 1.6; up and down is the blade's
        // height, not the view's pitch, while a blade that is raised or lowered charges: input.bladeHeld)
        input.dx += (e.clientX - lx) * 1.6; if (!input.bladeHeld) input.dy += (e.clientY - ly) * 1.6;
        lx = e.clientX; ly = e.clientY;
        input.aimX = clamp((e.clientX - x0) / 80); input.aimY = clamp((y0 - e.clientY) / 80);
      });
      const end = (cancelled) => (e) => {
        if (e.pointerId !== id) return;
        e.preventDefault(); id = null;
        if (cancelled) input.cancel(code); else input.virtualUp(code);
        input.aimX = 0; input.aimY = 0; b.classList.remove('on');
      };
      b.addEventListener('pointerup', end(false)); b.addEventListener('pointercancel', end(true));
      b.addEventListener('contextmenu', (e) => e.preventDefault());
    });
  }

  // Shown while the character can use its powers (not in the free camera, not in photo mode).
  setPowersShown(on) { this.powers?.classList.toggle('hidden', !on); }

  // The power on the buttons (called when it changes): { colour (css), names: [4 short] }.
  setPowerFace(f) {
    if (!this.powers) return;
    this.powers.style.setProperty('--pc', f.colour);
    this.abButtons.forEach((b, k) => {
      const s = b.querySelector('span'), n = f.names[k] || '';
      s.textContent = n; s.className = n.length > 8 ? 'long' : '';
      this.abLast[k].c = this.abLast[k].k = -1;
    });
  }

  // An ability button's charge (0: not held; TAP..1 while held) and cool-down (share left, 0..1).
  // Writes only what changed (a ring's dash, a shade's dash: attributes, no layout).
  setSlot(k, charge, cool, full) {
    const last = this.abLast?.[k];
    if (!last) return;
    const c = Math.round(charge * 200) / 200, q = Math.round(cool * 200) / 200;
    if (c !== last.c) { last.c = c; this.abRings[k].setAttribute('stroke-dashoffset', (this._ringC[k] * (1 - c)).toFixed(2)); }
    if (q !== last.k) { last.k = q; this.abCools[k].setAttribute('stroke-dashoffset', (this._coolC[k] * (1 - q)).toFixed(2)); this.abButtons[k].classList.toggle('cooling', q > 0); }
    if (full !== last.full) { last.full = full; this.abButtons[k].classList.toggle('full', !!full); }
  }
}
