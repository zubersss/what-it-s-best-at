// What a shader program asks of a phone, counted from its text in Node (no browser): texture
// units, uniform vectors and varyings by stage, the way `npm run smoke` counts them in the page
// (scripts/lib/glLimits.mjs, shaderUse): a uniform counts in a stage when the program uses it at
// all and its name is written at least twice in that stage's text (declared and read). "Uses it
// at all" is worked out here as the page's GLSL compiler would: reachable from main() through
// the functions it calls, after the preprocessor's #ifdef / #ifndef / #else / #endif.
//
//   import { shaderBudget } from './lib/glslBudget.mjs';
//   const b = shaderBudget(material);   // { vert: { textures, vectors, names }, frag: { ... }, varyings, textures }
//
// The built-in uniforms three puts before a ShaderMaterial's text are added as three adds them.
import { countVaryings } from './glLimits.mjs';

const PREFIX_V = 'uniform mat4 modelMatrix;\nuniform mat4 modelViewMatrix;\nuniform mat4 projectionMatrix;\nuniform mat4 viewMatrix;\nuniform mat3 normalMatrix;\nuniform vec3 cameraPosition;\nuniform bool isOrthographic;\n';
const PREFIX_F = 'uniform mat4 viewMatrix;\nuniform vec3 cameraPosition;\nuniform bool isOrthographic;\n';
const ROWS = { mat2: 2, mat3: 3, mat4: 4, mat2x2: 2, mat2x3: 2, mat2x4: 2, mat3x2: 3, mat3x3: 3, mat3x4: 3, mat4x2: 4, mat4x3: 4, mat4x4: 4 };
const SAMPLER = /^(?:[iu]?sampler\w+)$/;
const WORDS = /\b[A-Za-z_]\w*\b/g;

// The text as the compiler sees it: comments out, #ifdef blocks decided, object-like macros kept aside.
function preprocess(src, defines) {
  const known = new Map(Object.entries(defines || {}).map(([k, v]) => [k, String(v)]));
  const text = src.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/.*$/gm, ' ');
  const out = [], stack = [];
  let on = true;
  for (const line of text.split('\n')) {
    const t = line.trim();
    let m;
    if ((m = t.match(/^#\s*(ifdef|ifndef)\s+(\w+)/))) { stack.push(on); on = on && (m[1] === 'ifdef' ? known.has(m[2]) : !known.has(m[2])); continue; }
    if (/^#\s*else\b/.test(t)) { const outer = stack[stack.length - 1] ?? true; on = outer && !on; continue; }
    if (/^#\s*endif\b/.test(t)) { on = stack.pop() ?? true; continue; }
    if (!on) continue;
    if ((m = t.match(/^#\s*define\s+(\w+)(?:\s+(.*))?$/))) { known.set(m[1], m[2] ?? ''); continue; }
    if (/^#/.test(t)) continue;
    out.push(line);
  }
  return { code: out.join('\n'), macros: known };
}

// Functions defined at the top level: name -> [bodies] (overloads together).
function functions(code) {
  const fns = new Map();
  const re = /\b([A-Za-z_]\w*)\s+([A-Za-z_]\w*)\s*\(([^()]*)\)\s*\{/g;
  let m;
  while ((m = re.exec(code))) {
    if (['if', 'for', 'while', 'switch', 'return', 'else'].includes(m[1])) continue;
    let depth = 1, i = re.lastIndex;
    for (; i < code.length && depth > 0; i++) { if (code[i] === '{') depth++; else if (code[i] === '}') depth--; }
    const body = m[3] + ' ' + code.slice(re.lastIndex, i - 1);
    if (!fns.has(m[2])) fns.set(m[2], []);
    fns.get(m[2]).push(body);
    re.lastIndex = i;
  }
  return fns;
}

// Every identifier main() can reach (through functions it calls and macros it names).
function reachable(code, macros) {
  const fns = functions(code), seen = new Set(), names = new Set(), todo = ['main'];
  while (todo.length) {
    const f = todo.pop();
    if (seen.has(f)) continue;
    seen.add(f);
    const bodies = fns.get(f) || (macros.has(f) ? [macros.get(f)] : []);
    for (const b of bodies) for (const w of b.match(WORDS) || []) {
      names.add(w);
      if ((fns.has(w) || (macros.has(w) && macros.get(w))) && !seen.has(w)) todo.push(w);
    }
  }
  return names;
}

// uniform declarations: name -> { type, size }
function uniforms(code, macros) {
  const out = new Map();
  // (array sizes may be named by a const int as well as by a macro)
  const ints = new Map(macros);
  for (const m of code.matchAll(/\bconst\s+int\s+(\w+)\s*=\s*(\d+)\s*;/g)) ints.set(m[1], m[2]);
  macros = ints;
  for (const m of code.matchAll(/\buniform\s+(?:(?:highp|mediump|lowp)\s+)?(\w+)\s+([^;]+);/g)) {
    for (const d of m[2].split(',')) {
      const v = d.trim().match(/^(\w+)\s*(?:\[\s*([^\]]+)\s*\])?$/);
      if (!v) continue;
      let size = 1;
      if (v[2] != null) { const s = v[2].trim(); size = /^\d+$/.test(s) ? +s : +(macros.get(s) ?? 1) || 1; }
      out.set(v[1], { type: m[1], size });
    }
  }
  return out;
}

const count = (text, name) => (text.match(new RegExp('\\b' + name + '\\b', 'g')) || []).length;

export function shaderBudget(material) {
  const defs = material.defines || {};
  const defText = Object.entries(defs).map(([k, v]) => `#define ${k} ${v}`).join('\n') + '\n';
  const vsFull = defText + PREFIX_V + material.vertexShader, fsFull = defText + PREFIX_F + material.fragmentShader;
  const V = preprocess(PREFIX_V + material.vertexShader, defs), F = preprocess(PREFIX_F + material.fragmentShader, defs);
  const usedV = reachable(V.code, V.macros), usedF = reachable(F.code, F.macros);
  const uV = uniforms(V.code, V.macros), uF = uniforms(F.code, F.macros);
  // (active in the program: read by what either stage's main can reach)
  const active = new Set([...[...uV.keys()].filter((n) => usedV.has(n)), ...[...uF.keys()].filter((n) => usedF.has(n))]);
  const stage = (decl, full, used) => {
    const o = { textures: 0, vectors: 0, names: [], textureNames: [] };
    for (const [n, u] of decl) {
      if (!active.has(n) || count(full, n) < 2) continue;
      if (SAMPLER.test(u.type)) { o.textures += u.size; o.textureNames.push(n); continue; }
      const v = (ROWS[u.type] || 1) * u.size;
      o.vectors += v; o.names.push([n, v, used.has(n)]);
    }
    return o;
  };
  const vert = stage(uV, vsFull, usedV), frag = stage(uF, fsFull, usedF);
  return { vert, frag, textures: vert.textures + frag.textures, varyings: countVaryings(V.code, F.code) };
}
