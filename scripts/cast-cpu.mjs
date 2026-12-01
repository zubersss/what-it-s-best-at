// What a cast costs the page's own work (the CPU: the abilities, the ground built again, the trees
// felled, the damage drawn, uploads): the real game in play mode, one cast after another at the
// reticle, and for each the time of the cast itself, then the page's own work frame by frame and by
// part (perf/profile.js) for the frames after it against the frames before. The page's own work is
// fair on any machine (it is JavaScript); the drawing is software WebGL here and is not judged.
//   node scripts/cast-cpu.mjs --distdir <frozen build> [--casts "fire.3,gravity.2"] [--settle 90] [--after 12]
//        [--size 880x412] [--dsf 0.5] [--query ..] [--cpu [--steady 12]]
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
  const look = () => { if (a.frameCount !== last) { last = a.frameCount; window.__cc.push({ f: last, ms: a.scriptMs || 0, tot: Array.from(a.profile.total), up: a.lastUploads || 0, built: a.terrain.built }); if (window.__cc.length > 400) window.__cc.shift(); } setTimeout(look, 20); };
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
console.log(`haven, ${W} x ${H} x ${opt('dsf', '0.5')}, settled ${settle} s, frame ${await frameNow()}`);
for (const spec of casts) {
  const [pid, n] = spec.split('.');
  await waitFrames(before + 1);
  const fc = await frameNow();
  const pre = await rows(fc - before - 1, fc);
  if (cdp) { await cdp.send('Profiler.start'); }
  const r = await page.evaluate(([pid, n]) => {
    const a = window.__app, t = performance.now(), c = a.powers?.benchCast?.(pid, (+n || 1) - 1, 1, 2);
    return { name: c ? c.def.name : null, ms: performance.now() - t, f: a.frameCount };
  }, [pid, n]);
  await waitFrames(after + 1);
  const post = await rows(r.f, r.f + after + 1);
  if (cdp) { const { profile } = await cdp.send('Profiler.stop'); console.log(hot(profile)); }
  const st = await page.evaluate(() => { const p = window.__app.powers; return { particles: p.particles.alive, debris: p.debris.count || 0, deforms: p.scars.deforms.length, marks: p.scars.marks.length, gov: window.__app.governor.offIds.length, ms: p.ms ? Object.entries(p.ms).filter((e) => e[1] >= 0.1).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(' · ') : '' }; });
  const preMs = pre.slice(1).map((x) => x.ms), postMs = post.map((x) => x.ms);
  const mean = (v) => (v.length ? v.reduce((s, x) => s + x, 0) / v.length : 0);
  console.log(`${spec} ${r.name || 'NONE'}: the cast itself ${r.ms.toFixed(1)} ms; own work a frame before ${mean(preMs).toFixed(1)} ms, after ${mean(postMs).toFixed(1)} ms (most ${Math.max(0, ...postMs).toFixed(0)}; frames: ${postMs.map((x) => x.toFixed(0)).join(' ')}); patches built ${post.length ? post[post.length - 1].built - (pre[0]?.built ?? 0) : '?'}; ${st.particles} particles, ${st.debris} thrown, ${st.deforms} deforms, ${st.marks} marks`);
  console.log(`        before: ${parts(pre)}\n        after:  ${parts(post)}${st.ms ? `\n        the powers' own parts (ms a frame): ${st.ms}` : ''}`);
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
if (problems.length) console.log('problems:', problems.slice(0, 5).join(' | '));
await close();
