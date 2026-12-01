// Touch controls for phones (the test device is a Samsung Galaxy S23 Ultra).
// Left part of the screen: a floating move stick. Rest of the screen: drag to look.
// A small button row maps onto the same actions the keyboard has.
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
        <button data-key="KeyG">HERO</button>
        <button data-act="target">TARGET</button>
        <button data-key="KeyX">HOVER</button>
        <button data-key="KeyZ" data-hold="1">ZOOM</button>
        <button data-act="map">MAP</button>
        <button data-act="menu">MENU</button>
      </div>
      <div id="tupdown">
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

  // --- the powers (docs/briefs/powers.md, section 1) -------------------------------------------
  // Bottom right, round the right thumb: the power button (its glyph and colour; tap: the next
  // power, hold: a wheel of the four to slide onto and lift) and an arc of four ability buttons
  // round it. Hold an ability button: it charges ('Ability1'..'Ability4' held, as a key); drag the
  // same finger: the view turns as a look-drag does (and input.aimX/aimY say how far from where
  // it was pressed); lift: cast; a touch the browser cancels: nothing is cast. Each button shows
  // its charge as a ring and its cool-down as a shade. Places, measured from the power button's
  // middle (px, +y down): the arc at ARC px, at the angles of ANGLES (degrees from the right,
  // counter-clockwise), clear of the up/down column to the right and of the screen's foot.
  buildPowers() {
    const input = this.input;
    const ARC = 94, ANGLES = [80, 116, 152, 188];
    const place = (a) => [ARC * Math.cos(a * Math.PI / 180), -ARC * Math.sin(a * Math.PI / 180)];
    const ring = (r, cls) => `<svg viewBox="-27 -27 54 54"><circle class="cool" r="${r / 2}" stroke-width="${r}" transform="rotate(-90)"/><circle class="${cls}" r="${r}" transform="rotate(-90)"/></svg>`;
    const p = this.powers = document.createElement('div');
    p.id = 'tpowers'; p.className = 'hidden';
    p.innerHTML = `<button class="pw" aria-label="power"><span></span></button>`
      + ANGLES.map((a, k) => { const [x, y] = place(a); return `<button class="ab" data-ab="${k + 1}" style="transform:translate(${x.toFixed(1)}px,${y.toFixed(1)}px)">${ring(23, 'charge')}<span></span></button>`; }).join('')
      + `<div class="wheel hidden">${ANGLES.map((a, k) => { const [x, y] = place(a); return `<div class="chip" data-p="${k + 1}" style="transform:translate(${x.toFixed(1)}px,${y.toFixed(1)}px)"><b></b><span></span></div>`; }).join('')}</div>`
      // (the four powers in a row over the arc, every one in sight, one tap to choose: the owner
      // found "just 4" when the other twelve hid behind the round button's tap and hold)
      + `<div class="tabs">${[0, 1, 2, 3].map((k) => `<button class="pt" data-p="${k + 1}" style="transform:translate(${(-170 + 52 * k).toFixed(1)}px,-155px)"><b></b><span></span></button>`).join('')}</div>`;
    this.root.appendChild(p);
    this.abButtons = [...p.querySelectorAll('button.ab')];
    this.abRings = this.abButtons.map((b) => b.querySelector('circle.charge'));
    this.abCools = this.abButtons.map((b) => b.querySelector('circle.cool'));
    this.abLast = this.abButtons.map(() => ({ c: -1, k: -1, full: null }));
    this.pwButton = p.querySelector('button.pw');
    this.wheel = p.querySelector('.wheel'); this.chips = [...this.wheel.querySelectorAll('.chip')];
    this.tabs = [...p.querySelectorAll('button.pt')];
    this.tabs.forEach((t, k) => {
      t.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); input.virtualTap('Power' + (k + 1)); this.onBuzz?.(8); });
      t.addEventListener('contextmenu', (e) => e.preventDefault());
    });
    const CHARGE_C = 2 * Math.PI * 23, COOL_C = 2 * Math.PI * 11.5;
    for (const r of this.abRings) r.setAttribute('stroke-dasharray', `${CHARGE_C.toFixed(2)}`);
    for (const r of this.abCools) r.setAttribute('stroke-dasharray', `${COOL_C.toFixed(2)}`);
    this._ringC = CHARGE_C; this._coolC = COOL_C;
    const clamp = (v) => Math.max(-1, Math.min(1, v));

    // the ability buttons: a key held while the finger is on, the finger's drag turns the view
    this.abButtons.forEach((b, k) => {
      const code = 'Ability' + (k + 1);
      let id = null, x0 = 0, y0 = 0, lx = 0, ly = 0;
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault(); e.stopPropagation();
        if (id !== null) return;
        id = e.pointerId;
        try { b.setPointerCapture?.(e.pointerId); } catch { /* a synthetic tap: no live pointer */ }
        x0 = lx = e.clientX; y0 = ly = e.clientY;
        input.virtualDown(code); b.classList.add('on');
      });
      b.addEventListener('pointermove', (e) => {
        if (e.pointerId !== id) return;
        // (the same units as a look-drag: touch.js's look pointer, x 1.6)
        input.dx += (e.clientX - lx) * 1.6; input.dy += (e.clientY - ly) * 1.6;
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

    // the power button: a tap is the next power; held, the wheel opens where the abilities are
    // and the finger picks one by the way it slides from the button (lifted on the button: none)
    const pw = this.pwButton;
    let pid = null, cx = 0, cy = 0, timer = 0, open = false, pick = -1;
    const show = (on) => { open = on; this.wheel.classList.toggle('hidden', !on); p.classList.toggle('picking', on); if (!on) { pick = -1; for (const c of this.chips) c.classList.remove('on'); } };
    pw.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      if (pid !== null) return;
      pid = e.pointerId;
      try { pw.setPointerCapture?.(e.pointerId); } catch { /* a synthetic tap */ }
      const r = pw.getBoundingClientRect(); cx = r.left + r.width / 2; cy = r.top + r.height / 2;     // (once a press: no layout read a frame)
      pw.classList.add('on');
      timer = setTimeout(() => { timer = 0; show(true); this.onBuzz?.(6); }, 320);
    });
    pw.addEventListener('pointermove', (e) => {
      if (e.pointerId !== pid || !open) return;
      const dx = e.clientX - cx, dy = cy - e.clientY;
      let best = -1;
      if (Math.hypot(dx, dy) > 34) {
        const a = Math.atan2(dy, dx) * 180 / Math.PI, w = a < -90 ? a + 360 : a;
        let gap = 1e9;
        ANGLES.forEach((g, k) => { const d = Math.abs(g - w); if (d < gap && d < 30) { gap = d; best = k; } });
      }
      if (best !== pick) { pick = best; this.chips.forEach((c, k) => c.classList.toggle('on', k === pick)); }
    });
    const pend = (cancelled) => (e) => {
      if (e.pointerId !== pid) return;
      e.preventDefault(); pid = null; pw.classList.remove('on');
      if (timer) { clearTimeout(timer); timer = 0; if (!cancelled) input.virtualTap('PowerNext'); }
      else if (open && pick >= 0 && !cancelled) input.virtualTap('Power' + (pick + 1));
      show(false);
    };
    pw.addEventListener('pointerup', pend(false)); pw.addEventListener('pointercancel', pend(true));
    pw.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  // Shown while the character can use its powers (not in the free camera, not in photo mode).
  setPowersShown(on) { this.powers?.classList.toggle('hidden', !on); }

  // The chosen power on the buttons (called when it changes): { glyph, colour (css), names: [4 short],
  // wheel: [{ glyph, name, colour }] x 4, current }.
  setPowerFace(f) {
    if (!this.powers) return;
    this.powers.style.setProperty('--pc', f.colour);
    this.pwButton.querySelector('span').textContent = f.glyph;
    this.abButtons.forEach((b, k) => {
      const s = b.querySelector('span'), n = f.names[k] || '';
      s.textContent = n; s.className = n.length > 8 ? 'long' : '';
      this.abLast[k].c = this.abLast[k].k = -1;
    });
    this.tabs?.forEach((t, k) => {
      const w = f.wheel[k]; if (!w) return;
      t.querySelector('b').textContent = w.glyph; t.querySelector('span').textContent = w.name;
      t.style.setProperty('--wc', w.colour); t.classList.toggle('cur', k === f.current);
    });
    this.chips.forEach((c, k) => {
      const w = f.wheel[k]; if (!w) return;
      c.querySelector('b').textContent = w.glyph; c.querySelector('span').textContent = w.name;
      c.style.setProperty('--wc', w.colour); c.classList.toggle('cur', k === f.current);
    });
  }

  // An ability button's charge (0: not held; TAP..1 while held) and cool-down (share left, 0..1).
  // Writes only what changed (a ring's dash, a shade's dash: attributes, no layout).
  setSlot(k, charge, cool, full) {
    const last = this.abLast?.[k];
    if (!last) return;
    const c = Math.round(charge * 200) / 200, q = Math.round(cool * 200) / 200;
    if (c !== last.c) { last.c = c; this.abRings[k].setAttribute('stroke-dashoffset', (this._ringC * (1 - c)).toFixed(2)); }
    if (q !== last.k) { last.k = q; this.abCools[k].setAttribute('stroke-dashoffset', (this._coolC * (1 - q)).toFixed(2)); this.abButtons[k].classList.toggle('cooling', q > 0); }
    if (full !== last.full) { last.full = full; this.abButtons[k].classList.toggle('full', !!full); }
  }
}
