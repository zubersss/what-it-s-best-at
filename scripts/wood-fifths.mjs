// The number the wood-from-above briefs ask for with every pair: in a box of a picture that
// is all wood, the lightest fifth of the pixels against the darkest fifth (by brightness),
// each as its mean colour of 255, and the ratio of the two in green. Also how far apart the
// two are in hue: red over green and blue over green of each (a warm light side has more red
// to its green than the cool shade side, and less blue).
//   node scripts/wood-fifths.mjs [--box 0,0.35,0.33,1] file.png [file.png ...]     (the box: left, top, right, bottom as shares of the picture)
import { readPng } from './lib/png.mjs';
const args = process.argv.slice(2), bi = args.indexOf('--box'), box = (bi >= 0 ? args.splice(bi, 2)[1] : '0,0.35,0.33,1').split(',').map(Number);
if (!args.length) { console.error('no picture given'); process.exit(1); }
for (const file of args) {
  const im = readPng(file), W = im.width ?? im.w, H = im.height ?? im.h, px = im.pixels ?? im.data ?? im.rgb;
  const x0 = Math.round(box[0] * W), y0 = Math.round(box[1] * H), x1 = Math.round(box[2] * W), y1 = Math.round(box[3] * H), list = [];
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const o = (y * W + x) * 3; list.push([0.2126 * px[o] + 0.7152 * px[o + 1] + 0.0722 * px[o + 2], px[o], px[o + 1], px[o + 2]]); }
  list.sort((a, b) => a[0] - b[0]);
  const n = Math.floor(list.length / 5), mean = (part) => [1, 2, 3].map((k) => part.reduce((s, p) => s + p[k], 0) / part.length);
  const dark = mean(list.slice(0, n)), light = mean(list.slice(-n)), f = (c) => c.map((v) => v.toFixed(0)).join(' / ');
  console.log(`${file}: lightest fifth ${f(light)}, darkest fifth ${f(dark)}, ratio in green ${(light[1] / dark[1]).toFixed(2)}; red over green ${(light[0] / light[1]).toFixed(2)} against ${(dark[0] / dark[1]).toFixed(2)}, blue over green ${(light[2] / light[1]).toFixed(2)} against ${(dark[2] / dark[1]).toFixed(2)}`);
}
