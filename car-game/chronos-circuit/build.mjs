// Builds a single self-contained index.html from index.src.html + src/*.js + vendored Three.js.
// The output uses a classic inline <script> so double-clicking index.html (file://) works without a server.
import { readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const read = p => readFileSync(resolve(root, p), 'utf8');

const MODULES = [
  'vendor/three/build/three.module.js',
  'vendor/three/examples/jsm/shaders/CopyShader.js',
  'vendor/three/examples/jsm/shaders/LuminosityHighPassShader.js',
  'vendor/three/examples/jsm/shaders/OutputShader.js',
  'vendor/three/examples/jsm/postprocessing/Pass.js',
  'vendor/three/examples/jsm/postprocessing/ShaderPass.js',
  'vendor/three/examples/jsm/postprocessing/MaskPass.js',
  'vendor/three/examples/jsm/postprocessing/RenderPass.js',
  'vendor/three/examples/jsm/postprocessing/EffectComposer.js',
  'vendor/three/examples/jsm/postprocessing/UnrealBloomPass.js',
  'vendor/three/examples/jsm/postprocessing/OutputPass.js',
  'src/materials.js',
  'src/water.js',
  'src/track.js',
  'src/world.js',
  'src/car.js',
  'src/physics.js',
  'src/audio.js',
  'src/main.js',
];

const keyOf = path => path === 'vendor/three/build/three.module.js' ? 'three' : basename(path);
const varOf = key => `__mod_${key.replace(/\.js$/, '').replace(/[^A-Za-z0-9_]/g, '_')}`;

function exportsOf(code) {
  const names = new Set();
  for (const m of code.matchAll(/^export\s+(?:const|let|var|function|class)\s+([A-Za-z0-9_$]+)/gm)) names.add(m[1]);
  for (const m of code.matchAll(/^export\s*\{([^}]*)\}/gm)) {
    for (const part of m[1].split(',')) {
      const t = part.trim();
      if (!t) continue;
      names.add(t.split(/\s+as\s+/).pop().trim());
    }
  }
  return [...names];
}

function stripExports(code) {
  return code
    .replace(/^export\s*\{[^}]*\}\s*;?\s*$/gm, '')
    .replace(/^export\s+(?=(?:const|let|var|function|class)\b)/gm, '');
}

function rewriteImports(code) {
  return code.replace(/^\s*import\s+([\s\S]*?)\s+from\s+['"]([^'"]+)['"];?\s*$/gm, (_, clause, spec) => {
    const key = spec === 'three' ? 'three' : basename(spec.split('?')[0]);
    const v = varOf(key);
    const c = clause.trim();
    if (c.startsWith('*')) return `const ${c.replace(/^\*\s+as\s+/, '')} = ${v};`;
    if (c.startsWith('{')) return `const ${c.replace(/(\w+)\s+as\s+(\w+)/g, '$1: $2')} = ${v};`;
    return `const ${c} = ${v};`;
  });
}

const parts = ['(() => {', '"use strict";'];
for (const path of MODULES) {
  const src = read(path);
  const key = keyOf(path);
  const names = exportsOf(src);
  let body = stripExports(rewriteImports(src));
  if (key === 'src/main.js') {
    // Entry module just runs.
    parts.push(`{ // ${path}\n${body}\n}`);
  } else {
    parts.push(`const ${varOf(key)} = (() => { // ${path}\n${body}\nreturn { ${names.join(', ')} };\n})();`);
  }
}
parts.push('})();');
const bundle = parts.join('\n');

const html = read('index.src.html')
  .replace(/<script type="importmap">[\s\S]*?<\/script>\s*/i, '')
  .replace(/<script type="module" src="\.\/src\/main\.js[^"]*"><\/script>/i,
    () => '<!--bundled-start-->\n<script>\n' + bundle.replace(/<\/script>/gi, '<\\/script>') + '\n</script>\n<!--bundled-end-->');

writeFileSync(resolve(root, 'index.html'), html);
console.log(`Built index.html (${(html.length / 1024).toFixed(0)} KB, self-contained)`);
