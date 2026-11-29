// The sky's review put right (docs/briefs/sky-review-fixes.md and its report), without a browser:
// one check for each mend, each with a fault that can be put back to see it fail.
//
//   node scripts/sky-review-test.mjs                  every check (seconds)
//   node scripts/sky-review-test.mjs --break <fault>  one fault put back:
//        twice     the trees' material compiled without OWN_CLOUD_SHADOW (the clouds' shade taken
//                  at the tree and again at the traveller's feet)
import { runGlsl } from './lib/glslRun.mjs';
import { LIGHTING_PARS } from '../src/render/lightingGlsl.js';
import { treeDefines } from '../src/life/trees.js';
import { farForestDefines } from '../src/life/farForest.js';

const BREAK = (() => { const i = process.argv.indexOf('--break'); return i > 0 ? process.argv[i + 1] : null; })();
let failed = false;
const check = (ok, text) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}`); if (!ok) failed = true; };
const note = (text) => console.log(`     ${text}`);

// ---- 1. a tree's sunlight does not hang on the shade at the traveller's feet -----------------
// directSun's own text (render/lightingGlsl.js), the part that decides: compiled with each
// material's own defines and run with the probe's value (uWeather.x) at 1 and in a cloud's shadow.
{
  const m = /vec3 directSun\(vec3 planetPos\) \{[\s\S]*?(#ifdef OWN_CLOUD_SHADOW[\s\S]*?#endif)\s*\}/.exec(LIGHTING_PARS);
  check(!!m, "directSun's cloud-shade branch is found in the lighting text");
  const sunOf = (defines, probe) => {
    const head = Object.keys(defines).map((k) => `#define ${k}\n`).join('');
    const src = `${head}uniform vec4 uWeather;\nuniform vec3 uSunIrradiance;\nvec3 sun(vec3 T, vec3 circ) {\n${m[1]}\n}`;
    return runGlsl(src, { uWeather: [probe, 1, 0, 0], uSunIrradiance: [1, 1, 1] }).fn.sun([0.8, 0.8, 0.8], [0.05, 0.05, 0.05])[0];
  };
  const drop = (d) => { if (BREAK !== 'twice') return d; const o = { ...d }; delete o.OWN_CLOUD_SHADOW; return o; };
  for (const [name, defines] of [['the near trees', drop(treeDefines())], ['the far forest', drop(farForestDefines(4))]]) {
    const lit = sunOf(defines, 1), shaded = sunOf(defines, 0.28);
    check(Math.abs(lit - shaded) < 1e-6, `${name}: the Sun on a tree is the same whether the traveller stands in a cloud's shadow or not (${lit.toFixed(3)} against ${shaded.toFixed(3)})`);
  }
  // (and the rule itself still dims what has no shade of its own: the figure, the leaves in the air)
  check(Math.abs(sunOf({}, 0.28) / sunOf({}, 1) - 0.28) < 1e-5, 'what has no shade of its own is still dimmed by the shade at the traveller');
}

console.log(failed ? 'FAILED' : 'all passed');
process.exit(failed ? 1 : 0);
