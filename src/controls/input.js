// Keyboard + mouse state. No game logic here.
//
// Codes are KeyboardEvent.code strings, and any made-up string the game wants as a key: the
// touch buttons and the benchmark press 'Ability1'..'Ability4', 'PowerNext', 'Power1'..'Power4'
// (virtualDown / virtualUp / virtualTap), and the mouse's buttons are 'Mouse0' (left), 'Mouse1'
// (middle), 'Mouse2' (right) once the pointer is locked (the click that locks it is only that).
//
// Three edges a frame, all cleared by endFrame():
//   hit(code)   it went down
//   up(code)    it was let go (the powers cast on this)
//   lost(code)  it was taken away without being let go (the window lost focus, the pointer lock
//               was lost, a touch was cancelled by the browser): nothing is to be done for it

// The keys pressed with the slow key (left Ctrl) held that would otherwise run a shortcut of the
// browser: R (the next power; Shift+R the one before) and the moves (A, S, D, Q, E) and the slots
// (C, V). (W is among the moves, but Ctrl+W is one the browser keeps.)
const SLOW_GUARD = new Set(['KeyR', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'KeyC', 'KeyV']);

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.pressed = new Set();     // keys that went down since the last endFrame()
    this.released = new Set();    // ... were let go
    this.cancelled = new Set();   // ... were taken away without a let-go
    this.dx = 0; this.dy = 0; this.wheel = 0;
    this.moveX = 0; this.moveY = 0;       // analogue move stick (touch), -1..1
    this.aimX = 0; this.aimY = 0;         // a finger dragged on a held ability button (touch): -1..1 from where it was pressed (+y up)
    this.bladeHeld = false;               // a blade whose height is set is charging: the wheel and the button's drag up and down are its (Powers)
    this.locked = false;
    this.dragging = false;
    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement) return;
      if (!this.keys.has(e.code)) this.pressed.add(e.code);
      this.keys.add(e.code);
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab', 'Slash'].includes(e.code)) e.preventDefault();
      // (left Ctrl is the game's slow key: a key of the game pressed with it held is the game's, not
      // the browser's shortcut. R is the next power, and Ctrl+R reloaded the page: the session gone;
      // moving slowly, S and D opened the save and bookmark dialogs. The right Ctrl stays the
      // browser's. Ctrl+W, T and N the browser keeps for itself: nothing on a page can stop them.)
      if (e.ctrlKey && this.keys.has('ControlLeft') && SLOW_GUARD.has(e.code)) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.virtualUp(e.code));
    // (alt-tab with a key held: no let-go will ever come, and none is made up)
    window.addEventListener('blur', () => this.cancelAll());
    canvas.addEventListener('mousedown', (e) => {
      if (e.sourceCapabilities?.firesTouchEvents) return;       // synthetic mouse event from a touch
      this.dragging = true;
      if (e.button === 1) e.preventDefault();                   // (no autoscroll from the middle button)
      // the first click only takes the pointer; once it is held, a button is a key
      if (!this.locked) { canvas.requestPointerLock?.()?.catch?.(() => {}); return; }
      this.virtualDown('Mouse' + e.button);
    });
    window.addEventListener('mouseup', (e) => { this.dragging = false; this.virtualUp('Mouse' + e.button); });
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas;
      // (Esc with a button held: the button is taken away, not let go)
      if (!this.locked) for (const b of ['Mouse0', 'Mouse1', 'Mouse2']) this.cancel(b);
    });
    // the right button is a key of the game, not the browser's menu
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('mousemove', (e) => {
      if (this.locked || this.dragging) { this.dx += e.movementX; this.dy += e.movementY; }
    });
    canvas.addEventListener('wheel', (e) => { this.wheel += Math.sign(e.deltaY); e.preventDefault(); }, { passive: false });
  }

  // Used by the touch buttons: they behave exactly like keys.
  virtualDown(code) { if (!this.keys.has(code)) this.pressed.add(code); this.keys.add(code); }
  virtualUp(code) { if (this.keys.delete(code)) this.released.add(code); }
  // (a key pressed and let go at once: seen by the next frame)
  virtualTap(code) { this.pressed.add(code); }
  // Taken away without a let-go (a touch cancelled by the browser).
  cancel(code) { if (this.keys.delete(code)) this.cancelled.add(code); }
  cancelAll() { for (const c of this.keys) this.cancelled.add(c); this.keys.clear(); }

  down(code) { return this.keys.has(code); }
  hit(code) { return this.pressed.has(code); }
  up(code) { return this.released.has(code); }
  lost(code) { return this.cancelled.has(code); }
  endFrame() { this.pressed.clear(); this.released.clear(); this.cancelled.clear(); this.dx = 0; this.dy = 0; this.wheel = 0; }
}
