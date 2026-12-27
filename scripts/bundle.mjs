// Folds the source into one file, dist/ldgr.mjs: the tool, every module, the console, the templates and the YAML reader. It is left
// readable on purpose: people should be able to read what they run. The same source always gives the same bytes.
//   node scripts/bundle.mjs [--check]     --check writes nothing and fails when dist/ is behind the source
import { build } from 'esbuild';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { folder } from '../core/assets.mjs';

const KIT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(KIT, 'dist', 'ldgr.mjs');

export async function bundle() {
  const { version } = JSON.parse(readFileSync(join(KIT, 'package.json'), 'utf8'));
  const all = (name) => { const f = folder(join(KIT, name)); return Object.fromEntries(f.names().map((n) => [n, f.read(n)])); };
  const carried = { version, console: all('console'), template: all('template') };
  // Text is written as template strings, line by line as it is in the source, so the console inside the tool can be read too.
  const text = (s) => `\`${s.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${')}\``;
  const files = (o) => `{\n${Object.entries(o).map(([n, s]) => `${JSON.stringify(n)}: ${text(s)}`).join(',\n')}\n}`;
  const contents = `export default { version: ${JSON.stringify(version)}, console: ${files(carried.console)}, template: ${files(carried.template)} };`;
  const licence = readFileSync(join(KIT, 'node_modules', 'yaml', 'LICENSE'), 'utf8').trim().split('\n').map((l) => `// ${l}`.trimEnd()).join('\n');
  const r = await build({
    entryPoints: [join(KIT, 'bin', 'ldgr.mjs')], bundle: true, write: false, format: 'esm', platform: 'node', target: 'node20', charset: 'utf8', absWorkingDir: KIT,
    alias: { yaml: join(KIT, 'node_modules', 'yaml', 'browser', 'index.js') },        // its Node build needs require(), which a module has not
    banner: { js: `// ldgr ${version}\n// Ledger, in one file. Built by scripts/bundle.mjs: change the source, not this. Put a newer one in place with its "upgrade".` },
    footer: { js: `// ---\n// This file includes the "yaml" package, under this licence:\n${licence}` },
    plugins: [{ name: 'carry', setup(b) { b.onLoad({ filter: /core[\\/]embedded\.mjs$/ }, () => ({ contents, loader: 'js' })); } }],
  });
  return r.outputFiles[0].text;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const made = await bundle();
  if (process.argv.includes('--check')) {
    const same = existsSync(OUT) && readFileSync(OUT, 'utf8') === made;
    console.log(same ? 'dist/ldgr.mjs matches the source' : 'dist/ldgr.mjs is behind the source: npm run bundle');
    process.exitCode = same ? 0 : 1;
  } else {
    mkdirSync(dirname(OUT), { recursive: true });
    writeFileSync(OUT, made, { mode: 0o755 });
    console.log(`dist/ldgr.mjs: ${Math.round(Buffer.byteLength(made) / 1024)} KB`);
  }
}
