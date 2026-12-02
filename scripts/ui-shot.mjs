// The screen as a player on the phone sees it: the real game in play mode with touch controls, a
// picture after the start (the controls, the read-out's one line, nothing switched on by the URL).
//   node scripts/ui-shot.mjs --out file.png [--distdir <build>] [--size 880x412] [--dsf 0.6] [--wait 60] [--hold 1]
// --hold k: the sword button k held (charging) when the picture is taken.
import { open, opt } from './lib/browser.mjs';
const [W, H] = opt('size', '880x412').split('x').map(Number);
const { base, page, goto, close, problems, snap } = await open({ dist: !!opt('distdir', null), touch: true, width: W, height: H, dsf: +opt('dsf', '0.6') });
await goto(`${base}?world=haven`);
await page.waitForFunction(() => window.__app && window.__app.loaded, null, { timeout: 600000 });
await page.waitForSelector('#start button.primary:not([disabled])', { timeout: 600000 });
await page.click('#start button.primary', { noWaitAfter: true, timeout: 240000 });
const f0 = await page.evaluate(() => window.__app.frameCount);
const t0 = Date.now();
while (Date.now() - t0 < +opt('wait', 60) * 1000) { await page.waitForTimeout(3000); if ((await page.evaluate(() => window.__app.frameCount)) > f0 + 30) break; }
const hold = +opt('hold', 0);
if (hold) await page.evaluate((k) => { const b = document.querySelectorAll('#tpowers button.ab')[k - 1]; const r = b.getBoundingClientRect(); b.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 41, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, bubbles: true })); }, hold);
if (hold) await page.waitForTimeout(8000);
if (!(await snap(opt('out', 'ui.png')))) { console.log('no picture'); process.exit(1); }
console.log('picture: ' + opt('out', 'ui.png'));
if (problems?.length) console.log('problems:', problems.slice(0, 3).join(' | '));
await close();
