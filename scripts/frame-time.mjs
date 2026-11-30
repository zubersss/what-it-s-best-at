// Seconds a frame on software WebGL at one view of the real game, then again with switches
// tried one after another, all in one page load. A COUNT OF WORK for comparing two builds on the
// same machine, or the parts of one build: never a frame rate, and nothing about the phone.
//   node scripts/frame-time.mjs --distdir <frozen build> [--shot ledge] [--query "alt=3500&heading=250&pitch=-6&t=4"]
//        [--frames 5] [--size 880x412] [--dsf 1.25] [--seconds 900]
//        [--try "cloudsOut=__app.sky.partOut('clouds-all',true);;back=__app.sky.partOut('clouds-all',false)"]
// The tries ADD UP (put a switch back in the next try's code). After a restart of the machine
// time an older frozen build first: the machine itself may be slower (CLAUDE.md).
import { open, opt } from './lib/browser.mjs';
const [W, H] = opt('size', '880x412').split('x').map(Number);
const { base, page, errors, goto, close } = await open({ dist: true, width: W, height: H, dsf: +opt('dsf', '1.25') });
await goto(`${base}?world=haven&shot=${opt('shot', 'ledge')}&${opt('query', '')}`);
const frame = () => page.evaluate(() => window.__stats?.frame ?? 0);
const waitFrames = async (n) => { const f0 = await frame(), t0 = Date.now(); while ((await frame()) < f0 + n) { await page.waitForTimeout(500); if (Date.now() - t0 > 900000) break; } return (Date.now() - t0) / 1000 / Math.max(1, (await frame()) - f0); };
const t0 = Date.now();
while (Date.now() - t0 < +opt('seconds', 900) * 1000) { await page.waitForTimeout(3000); if (await page.evaluate(() => window.__shotReady === true || !!window.__shotError)) break; }
console.log(`ready=${await page.evaluate(() => window.__shotReady === true)} after ${((Date.now() - t0) / 1000).toFixed(0)} s, frame ${await frame()}; sky: ${await page.evaluate(() => window.__stats?.sky || '')}`);
const N = +opt('frames', '6');
console.log(`base: ${(await waitFrames(N)).toFixed(2)} s a frame`);
for (const tr of opt('try', '').split(';;').filter(Boolean)) {
  const k = tr.indexOf('='), name = tr.slice(0, k), code = tr.slice(k + 1);
  try { await page.evaluate(code); } catch (e) { console.log(`${name}: ERROR ${String(e).split('\n')[0]}`); continue; }
  await waitFrames(2);
  console.log(`${name}: ${(await waitFrames(N)).toFixed(2)} s a frame`);
}
if (errors.length) console.log('PAGE ERRORS: ' + errors.slice(0, 4).join(' | '));
await close();
