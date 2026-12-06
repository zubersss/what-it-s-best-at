// Phone niceties: fullscreen with landscape lock, and keeping the screen awake.
// Both need a tap to be allowed, so they are called from tap handlers.
let wake = null, wanted = false;

export async function keepAwake() {
  wanted = true;
  try { if (!wake || wake.released) wake = await navigator.wakeLock?.request('screen'); } catch { /* optional */ }
}

// The browser drops the wake lock whenever the page is hidden: take it again on return.
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => { if (wanted && document.visibilityState === 'visible') keepAwake(); });
}

// Enters fullscreen and locks landscape. With toggle = true a second call leaves it.
export async function immersive(toggle = false) {
  try {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    else if (toggle) { await document.exitFullscreen(); return; }
    await screen.orientation?.lock?.('landscape');
  } catch { /* not allowed on this browser: ignore */ }
}

// Full screen always on a phone (the owner, 2026-12-06: "make it full screen always"). A page may ask
// for it only in a tap's own handler, and the browser leaves it on its own (the back gesture, another
// app, the notifications pulled down): so every touch that ends while the page is not full screen asks
// again. (A finger lifted: a touch's pointerup is what the browser counts as a tap; its pointerdown is not.)
// when(e): false where it must not (screenshot mode).
export function stayFullscreen(when = () => true) {
  if (typeof document === 'undefined' || document.fullscreenEnabled === false) return;
  const again = (e) => {
    if (e.pointerType !== 'touch' || document.fullscreenElement || !when(e)) return;
    immersive(); keepAwake();
  };
  document.addEventListener('pointerup', again, { capture: true, passive: true });
}
