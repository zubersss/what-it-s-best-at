// A small stand-in for the browser's DOM, enough to run the game's own on-screen controls in Node
// (controls/touch.js, ui/powerBar.js): elements made from markup (innerHTML), classes, styles,
// attributes, data-*, listeners and events handed to them by hand, and simple selectors (tag,
// #id, .class, [attr="value"], and a space between them for "inside"). It also counts what the
// code writes (attributes, styles, classes, text) and every layout read, so a test can ask what a
// frame costs the page. Not a browser: no layout, no styles applied, no bubbling past the target
// unless asked.
//   import { installDom } from './lib/miniDom.mjs';
//   const dom = installDom();   // globalThis.document, window, HTMLInputElement
//   dom.fire(el, 'pointerdown', { pointerId: 1, clientX: 10, clientY: 20 }); dom.counts.writes
export function installDom() {
  const counts = { writes: 0, reads: 0 };
  const listen = (o) => {
    o._on = new Map();
    o.addEventListener = (t, fn) => { if (!o._on.has(t)) o._on.set(t, []); o._on.get(t).push(fn); };
    o.removeEventListener = (t, fn) => { const a = o._on.get(t); if (a) a.splice(a.indexOf(fn) >>> 0, 1); };
    return o;
  };
  class ClassList {
    constructor(el) { this.el = el; this.set = new Set(); }
    add(...c) { for (const x of c) if (!this.set.has(x)) { this.set.add(x); counts.writes++; } }
    remove(...c) { for (const x of c) if (this.set.delete(x)) counts.writes++; }
    toggle(c, force) { const on = force === undefined ? !this.set.has(c) : !!force; if (on) this.add(c); else this.remove(c); return on; }
    contains(c) { return this.set.has(c); }
    toString() { return [...this.set].join(' '); }
  }
  const style = () => new Proxy({ _p: {} }, {
    get: (t, k) => (k === 'setProperty' ? (n, v) => { if (t._p[n] !== String(v)) { t._p[n] = String(v); counts.writes++; } } : k === 'getPropertyValue' ? (n) => t._p[n] ?? '' : t[k] ?? ''),
    set: (t, k, v) => { if (t[k] !== v) { t[k] = v; counts.writes++; } return true; },
  });
  class Element {
    constructor(tag) {
      this.tagName = tag.toUpperCase(); this.children = []; this.parentNode = null; this.attrs = {}; this._text = '';
      this.classList = new ClassList(this); this.style = style(); this.dataset = {}; this.title = '';
      listen(this);
    }
    get id() { return this.attrs.id || ''; }
    set id(v) { this.attrs.id = v; }
    get className() { return this.classList.toString(); }
    set className(v) { this.classList.set = new Set(String(v).split(/\s+/).filter(Boolean)); counts.writes++; }
    setAttribute(k, v) {
      v = String(v);
      if (k === 'class') { this.className = v; return; }
      if (k === 'style') { for (const d of v.split(';')) { const i = d.indexOf(':'); if (i > 0) this.style[d.slice(0, i).trim()] = d.slice(i + 1).trim(); } return; }
      if (this.attrs[k] !== v) { this.attrs[k] = v; counts.writes++; }
      if (k.startsWith('data-')) this.dataset[k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = v;
    }
    getAttribute(k) { return k === 'class' ? this.className : this.attrs[k] ?? null; }
    appendChild(c) { c.parentNode = this; this.children.push(c); return c; }
    append(...cs) { for (const c of cs) this.appendChild(c); }
    remove() { const p = this.parentNode; if (p) p.children.splice(p.children.indexOf(this), 1); this.parentNode = null; }
    get textContent() { return this._text + this.children.map((c) => c.textContent).join(''); }
    set textContent(v) { this.children = []; this._text = String(v); counts.writes++; }
    set innerHTML(h) { this.children = []; this._text = ''; parse(h, this); counts.writes++; }
    get innerHTML() { return ''; }
    get offsetWidth() { counts.reads++; return 0; }
    get offsetHeight() { counts.reads++; return 0; }
    getBoundingClientRect() { counts.reads++; return { left: this._rect?.[0] ?? 0, top: this._rect?.[1] ?? 0, width: this._rect?.[2] ?? 0, height: this._rect?.[3] ?? 0 }; }
    setPointerCapture(id) { this._captured = id; }
    releasePointerCapture() { this._captured = null; }
    querySelectorAll(sel) { const out = []; const want = sel.split(',').map(parseSel); walk(this, (e) => { if (want.some((w) => matches(e, w, this))) out.push(e); }); return out; }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
    closest(sel) { const w = parseSel(sel); for (let e = this; e; e = e.parentNode) if (e.tagName && matches(e, w, null)) return e; return null; }
  }
  const walk = (root, fn) => { for (const c of root.children) { fn(c); walk(c, fn); } };
  // a selector: a list of compound parts (descendant), each { tag, id, classes, attrs }
  function parseSel(s) {
    return s.trim().split(/\s+/).map((part) => {
      const o = { tag: null, id: null, classes: [], attrs: [] };
      const re = /([a-zA-Z][\w-]*)|#([\w-]+)|\.([\w-]+)|\[([\w-]+)(?:="?([^"\]]*)"?)?\]|(:not\(([^)]*)\))/g;
      let m;
      while ((m = re.exec(part))) {
        if (m[1]) o.tag = m[1].toUpperCase(); else if (m[2]) o.id = m[2]; else if (m[3]) o.classes.push(m[3]);
        else if (m[4]) o.attrs.push([m[4], m[5]]); else if (m[6]) o.not = parseSel(m[7])[0];
      }
      return o;
    });
  }
  const one = (e, o) => (!o.tag || e.tagName === o.tag) && (!o.id || e.id === o.id) && o.classes.every((c) => e.classList.contains(c))
    && o.attrs.every(([k, v]) => (k === 'class' ? true : e.attrs[k] != null && (v == null || e.attrs[k] === v))) && (!o.not || !one(e, o.not));
  function matches(e, parts, scope) {
    if (!one(e, parts[parts.length - 1])) return false;
    let i = parts.length - 2;
    for (let a = e.parentNode; a && i >= 0 && a !== scope?.parentNode; a = a.parentNode) if (a.tagName && one(a, parts[i])) i--;
    return i < 0;
  }
  // markup: tags with attributes, self-closing tags, text (entities kept as they are)
  function parse(h, into) {
    const stack = [into], re = /<\/([\w-]+)\s*>|<([\w-]+)((?:\s+[\w:-]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>|([^<]+)/g;
    const VOID = new Set(['br', 'img', 'input', 'hr', 'meta', 'link']);
    let m;
    while ((m = re.exec(h))) {
      const top = stack[stack.length - 1];
      if (m[1]) { if (stack.length > 1) stack.pop(); continue; }
      if (m[5] != null) { if (m[5].trim()) { const t = new Element('#text'); t.tagName = null; t._text = m[5]; top.appendChild(t); } continue; }
      const el = new Element(m[2]);
      for (const a of m[3].matchAll(/([\w:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) el.setAttribute(a[1], a[2] ?? a[3] ?? a[4] ?? '');
      top.appendChild(el);
      if (!m[4] && !VOID.has(m[2].toLowerCase())) stack.push(el);
    }
  }
  const body = new Element('body');
  const doc = listen({ body, documentElement: new Element('html'), createElement: (t) => new Element(t), getElementById: (id) => body.querySelector('#' + id), querySelector: (s) => body.querySelector(s), querySelectorAll: (s) => body.querySelectorAll(s), pointerLockElement: null, visibilityState: 'visible' });
  const win = listen({ innerWidth: 880, innerHeight: 412, matchMedia: () => ({ matches: false }) });
  globalThis.document = doc; globalThis.window = win;
  globalThis.HTMLInputElement = class {};
  if (!globalThis.navigator?.vibrate) { try { Object.defineProperty(globalThis, 'navigator', { value: { ...(globalThis.navigator || {}), vibrate: (p) => { (dom.buzzes ||= []).push(p); return true; } }, configurable: true }); } catch { /* read-only here: no buzz count */ } }
  // an event handed to a target, and on to its parents if `bubbles`
  function fire(target, type, e = {}) {
    const ev = { type, target, defaultPrevented: false, stopped: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() { this.stopped = true; }, pointerType: 'touch', pointerId: 1, clientX: 0, clientY: 0, button: 0, ...e };
    for (let t = target; t; t = e.bubbles ? t.parentNode : null) { for (const fn of t._on?.get(type) || []) fn(ev); if (ev.stopped) break; }
    if (e.bubbles && !ev.stopped) for (const fn of win._on.get(type) || []) fn(ev);
    return ev;
  }
  const dom = { document: doc, window: win, body, counts, fire, Element };
  return dom;
}
