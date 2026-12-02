// What a cast costs the page's own work (the CPU: the abilities, the ground built again, the trees
// felled, the damage drawn, uploads): the real game in play mode, one cast after another at the
// reticle, and for each the time of the cast itself, then the page's own work frame by frame and by
// part (perf/profile.js) for the frames after it against the frames before. The page's own work is
// fair on any machine (it is JavaScript); the drawing is software WebGL here and is not judged.
//   node scripts/cast-cpu.mjs --distdir <frozen build> [--casts "fire.3,gravity.2"] [--settle 90] [--after 12]
//        [--size 880x412] [--dsf 0.5] [--query ..] [--cpu [--steady 12] [--alloc 30]]
// --cpu: the browser's own sampling profiler over each cast and the frames after it: the functions the
// time went to (self time, with the calls that led there). Run it without --distdir (the dev server:
// the source's own names; a build's are cut short).
import { open, opt, flag } from './lib/browser.mjs';

const [W, H] = opt('size', '880x412').split('x').map(Number);
const casts = opt('casts', 'wind.1,wind.4,fire.1,fire.3,fire.4,gravity.1,gravity.2,gravity.3,gravity.4,sword.1,sword.2,sword.3,sword.4').split(',');
const settle = +opt('settle', 90), after = +opt('after', 12), before = 4;
const { base, page, problems, goto, close } = await open({ dist: !!opt('distdir', null), touch: true, width: W, height: H, dsf: +opt('dsf', '0.5') });
await goto(`${base}?world=haven&hud=1${opt('query', '') ? '&' + opt('query', '') : ''}`);
await page.waitForFunction(() => window.__app && window.__app.loaded, null, { timeout: 600000 });
await page.waitForSelector('#start button.primary:not([disabled])', { timeout: 600000 });
await page.click('#start button.primary', { noWaitAfter: true, timeout: 240000 });
// (every frame's own work and the parts' running totals, kept in the page by a watcher on the frame count)
await page.evaluate(() => {
  const a = window.__app; window.__cc = [];
  let last = a.frameCount;
  const look = () => { if (a.frameCount !== last) { last = a.frameCount; window.__cc.push({ f: last, ms: a.scriptMs || 0, tot: Array.from(a.profile.total), up: a.lastUploads || 0, built: a.terrain.built, pw: a.powers?.msLast ? { ...a.powers.msLast } : null }); if (window.__cc.length > 400) window.__cc.shift(); } setTimeout(look, 20); };
  look();
});
// (the sampling profiler: self time by function, and for the heaviest the calls that led there)
let cdp = null;
if (flag('cpu')) { cdp = await page.context().newCDPSession(page); await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 500 }); }
function hot(profile) {
  const byId = new Map(profile.nodes.map((n) => [n.id, n])), parent = new Map(), self = new Map();
  for (const n of profile.nodes) for (const c of n.children || []) parent.set(c, n.id);
  for (let i = 0; i < profile.samples.length; i++) self.set(profile.samples[i], (self.get(profile.samples[i]) || 0) + (profile.timeDeltas[i] || 0) / 1000);
  const name = (n) => `${n.callFrame.functionName || '(anon)'} ${(n.callFrame.url || '').split('/').slice(-2).join('/').replace(/\?.*$/, '')}:${n.callFrame.lineNumber + 1}`;
  const fn = new Map();
  for (const [id, ms] of self) { const k = name(byId.get(id)); fn.set(k, (fn.get(k) || 0) + ms); }
  const top = [...fn].filter(([k]) => !/^\((idle|program|garbage collector)\)/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, 14);
  const chains = [...self].sort((a, b) => b[1] - a[1]).filter(([id]) => !/^\((idle|program)/.test(byId.get(id).callFrame.functionName)).slice(0, 5).map(([id, ms]) => {
    const st = []; for (let p = id, k = 0; p != null && k < 9; p = parent.get(p), k++) st.push(name(byId.get(p)).replace(/ .*:/, ':'));
    return `          ${ms.toFixed(0)} ms in ${st.join(' < ')}`;
  });
  const gc = [...fn].filter(([k]) => /garbage/.test(k)).reduce((s, x) => s + x[1], 0);
  return `        profile: ${top.map(([k, ms]) => `${k} ${ms.toFixed(0)}`).join(' | ')}${gc > 5 ? ` | garbage collector ${gc.toFixed(0)}` : ''}\n${chains.join('\n')}`;
}
const frameNow = () => page.evaluate(() => window.__app.frameCount);
const waitFrames = async (n) => { const f0 = await frameNow(); const t0 = Date.now(); while ((await frameNow()) < f0 + n && Date.now() - t0 < 600000) await page.waitForTimeout(200); };
const t0 = Date.now();
while (Date.now() - t0 < settle * 1000) await page.waitForTimeout(2000);
const names = await page.evaluate(() => window.__app.profileParts);
const rows = (from, to) => page.evaluate(([from, to]) => window.__cc.filter((r) => r.f > from && r.f <= to), [from, to]);
const parts = (rs) => {
  if (rs.length < 2) return '';
  const a = rs[0].tot, b = rs[rs.length - 1].tot, n = rs.length - 1;
  return names.map((nm, i) => [nm, (b[i] - a[i]) / n]).filter((p) => p[1] >= 0.3).sort((x, y) => y[1] - x[1]).map((p) => `${p[0]} ${p[1].toFixed(1)}`).join(' · ');
};
const near = await page.evaluate(() => { const a = window.__app, p = a.rig.pos; try { return a.trees.treesIn({ at: [p.x, p.y, p.z], r: 150 }, [], { max: 4096 }).length; } catch (e) { return String(e); } });
console.log(`haven, ${W} x ${H} x ${opt('dsf', '0.5')}, settled ${settle} s, frame ${await frameNow()}; ${near} trees within 150 m`);
for (const spec of casts) {
  const [pid, n] = spec.split('.');
  await waitFrames(before + 1);
  const fc = await frameNow();
  const pre = await rows(fc - before - 1, fc);
  if (cdp) { await cdp.send('Profiler.start'); }
  const r = await page.evaluate(([pid, n]) => {
    const a = window.__app, progs = (a.renderer.info.programs || []).length, t = performance.now(), c = a.powers?.benchCast?.(pid, (+n || 1) - 1, 1, 2);
    window.__progs0 = progs;
    return { name: c ? c.def.name : null, ms: performance.now() - t, f: a.frameCount };
  }, [pid, n]);
  await waitFrames(after + 1);
  const post = await rows(r.f, r.f + after + 1);
  if (cdp) { const { profile } = await cdp.send('Profiler.stop'); console.log(hot(profile)); }
  const st = await page.evaluate(() => { const a = window.__app, p = a.powers; return { calls: a.stats?.calls ?? 0, tris: a.stats?.triangles ?? 0, felled: a.trees?.debris?.count ?? 0, particles: p.particles.alive, debris: p.debris.count || 0, deforms: p.scars.deforms.length, marks: p.scars.marks.length, gov: a.governor.offIds.length, ms: p.ms ? Object.entries(p.ms).filter((e) => e[1] >= 0.1).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(' · ') : '' }; });
  const preMs = pre.slice(1).map((x) => x.ms), postMs = post.map((x) => x.ms);
  const mean = (v) => (v.length ? v.reduce((s, x) => s + x, 0) / v.length : 0);
  console.log(`${spec} ${r.name || 'NONE'}: the cast itself ${r.ms.toFixed(1)} ms; own work a frame before ${mean(preMs).toFixed(1)} ms, after ${mean(postMs).toFixed(1)} ms (most ${Math.max(0, ...postMs).toFixed(0)}; frames: ${postMs.map((x) => x.toFixed(0)).join(' ')}); patches built ${post.length ? post[post.length - 1].built - (pre[0]?.built ?? 0) : '?'}; ${st.particles} particles, ${st.debris} thrown, ${st.felled} trees lying, ${st.deforms} deforms, ${st.marks} marks; ${st.calls} draw calls, ${(st.tris / 1e6).toFixed(2)}M triangles`);
  console.log(`        before: ${parts(pre)}\n        after:  ${parts(post)}${st.ms ? `\n        the powers' own parts (ms a frame): ${st.ms}` : ''}`);
  // (the heaviest frame after the cast, by its own parts; and any shader made since the cast: on a phone
  // each is a hitch of tens to hundreds of ms)
  const made = await page.evaluate(() => (window.__app.renderer.info.programs || []).length - window.__progs0);
  let worst = null;
  for (let k = 1; k < post.length; k++) if (!worst || post[k].ms > worst.ms) worst = { ms: post[k].ms, d: names.map((nm, i) => [nm, post[k].tot[i] - post[k - 1].tot[i]]).filter((x) => x[1] >= 1).sort((x, y) => y[1] - x[1]).slice(0, 4), up: post[k].up, pw: post[k].pw };
  const pws = (pw) => (pw ? Object.entries(pw).filter((e) => e[1] >= 0.5).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(' · ') : '');
  console.log(`        shaders made since the cast: ${made}; the heaviest frame after it: ${worst ? `${worst.ms.toFixed(0)} ms (${worst.d.map((x) => `${x[0]} ${x[1].toFixed(0)}`).join(' · ')}; ${worst.up} patches up; the powers' parts in it: ${pws(worst.pw)})` : '-'}`);
  // (and the powers' parts frame by frame after the cast: where their own work spikes)
  // (a frame's sum: the top parts alone; 'damage: rows' and the like are shares of 'damage')
  const sumPw = (pw) => Object.entries(pw).reduce((x, [k, v]) => x + (k.includes(':') ? 0 : v), 0);
  console.log(`        the powers a frame: ${post.map((r) => (r.pw ? sumPw(r.pw) : 0).toFixed(0)).join(' ')}; the most: ${pws(post.reduce((b, r) => (r.pw && (!b || sumPw(r.pw) > sumPw(b)) ? r.pw : b), null))}`);
}
// --steady <frames>: after the casts, the profiler over so many frames with nothing new cast (what the
// effects in flight and the marks left cost a frame, without the hitch of a cast)
const steady = +opt('steady', 0);
if (steady && cdp) {
  await waitFrames(2);
  const f0 = await frameNow();
  await cdp.send('Profiler.start');
  await waitFrames(steady);
  const { profile } = await cdp.send('Profiler.stop');
  const rs = await rows(f0, f0 + steady);
  console.log(`steady, ${rs.length} frames: own work ${(rs.reduce((x, r) => x + r.ms, 0) / Math.max(1, rs.length)).toFixed(1)} ms a frame; ${parts(rs)}`);
  console.log(hot(profile));
}
// --alloc <frames>: what the page allocates a frame with nothing new cast (the garbage collector's work
// comes from it): the heap's sampling profiler, bytes by the function that allocated them
const alloc = +opt('alloc', 0);
if (alloc && cdp) {
  await cdp.send('HeapProfiler.enable');
  await waitFrames(2);
  await cdp.send('HeapProfiler.startSampling', { samplingInterval: 4096, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
  await waitFrames(alloc);
  const { profile } = await cdp.send('HeapProfiler.stopSampling');
  const by = new Map();
  const walk = (n, chain) => {
    const cf = n.callFrame, name = `${cf.functionName || '(anon)'} ${(cf.url || '').split('/').slice(-2).join('/').replace(/\?.*$/, '')}:${cf.lineNumber + 1}`;
    if (n.selfSize) { const e = by.get(name) || { b: 0, from: new Map() }; e.b += n.selfSize; const c = chain.slice(-3).join(' < '); e.from.set(c, (e.from.get(c) || 0) + n.selfSize); by.set(name, e); }
    for (const k of n.children || []) walk(k, chain.concat(name.replace(/ .*:/, ':')));
  };
  walk(profile.head, []);
  const total = [...by.values()].reduce((x, e) => x + e.b, 0);
  console.log(`allocated over ${alloc} frames: ${(total / 1e6).toFixed(1)} MB (${(total / alloc / 1e3).toFixed(0)} kB a frame); by function:`);
  for (const [k, e] of [...by].sort((a, b) => b[1].b - a[1].b).slice(0, 16)) {
    const top = [...e.from].sort((a, b) => b[1] - a[1])[0];
    console.log(`  ${(e.b / alloc / 1e3).toFixed(1)} kB a frame  ${k}   (from ${top ? top[0] : '?'})`);
  }
}
if (problems.length) console.log('problems:', problems.slice(0, 5).join(' | '));
await close();
