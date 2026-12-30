// The three rings and their edges: every hook is named in core/hooks.mjs, no file reaches into another ring in a new way, and an adapter
// has every member. A module's hook is optional and called as m.<name>?.(), so a misspelled one is silently never called: only this notices.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, posix } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { ADAPTER, HOOKS } from '../core/hooks.mjs';
import MODULES from '../modules/index.mjs';
import { KIT } from './helpers.mjs';

const RINGS = ['bin', 'core', 'modules', 'adapters', 'console'];
const SOURCES = Object.fromEntries(RINGS.flatMap((ring) => readdirSync(join(KIT, ring), { recursive: true }).map(String)
  .filter((file) => /\.m?js$/.test(file))
  .map((file) => posix.join(ring, file.replaceAll('\\', '/'))))
  .map((path) => [path, readFileSync(join(KIT, path), 'utf8')]));

const ringOf = (path) => path.split('/')[0];
const without = (all, others) => all.filter((x) => !others.includes(x)).sort();
const found = (text, patterns) => patterns.flatMap((pattern) => [...text.matchAll(pattern)].map((m) => m[1]));

// ---------- hooks ----------

/** How the sources read from a module. The core holds one as `m`, `mod`, `quiet` or `module`, gets one from moduleById() or owner(), or
 *  names the field it merges; a module reaches another's hook only as m.<name>?.(). `st.mod` is the modules' state, not a module. */
const CORE_READS = [/(?<![\w.])(?:m|mod|quiet|module|moduleById\([^()]*\)|owner\([^()]*\))\??\.([a-zA-Z]\w*)/g, /\bmerged\(st, '(\w+)'/g];
const MODULE_READS = [/\bm\.(\w+)\?\.\(/g];
/** `m` also names a pattern's match (m.exec) and a row of what setup found (m.because). */
const NOT_HOOKS = ['exec', 'because'];

const offeredBy = (modules) => [...new Set(modules.flatMap((m) => Object.keys(m)))];
const calledIn = (sources) => without([...new Set(Object.entries(sources)
  .filter(([path]) => ['bin', 'core', 'modules'].includes(ringOf(path)))
  .flatMap(([path, text]) => found(text, ringOf(path) === 'modules' ? MODULE_READS : CORE_READS)))], NOT_HOOKS);

test('every hook a module offers is named, and every name is offered', () => {
  assert.deepEqual(without(offeredBy(MODULES), HOOKS), [], 'a module offers this, and core/hooks.mjs does not name it');
  assert.deepEqual(without(HOOKS, offeredBy(MODULES)), [], 'named in core/hooks.mjs, and no module offers it');
  assert.equal(new Set(HOOKS).size, HOOKS.length, 'a hook is named twice');
  assert.deepEqual(without(offeredBy([{ attnetion() {} }]), HOOKS), ['attnetion']);
});

test('every hook the tool calls is named, and every name is called', () => {
  assert.deepEqual(without(calledIn(SOURCES), HOOKS), [], 'called, and core/hooks.mjs does not name it: is it misspelled?');
  assert.deepEqual(without(HOOKS, calledIn(SOURCES)), [], 'named in core/hooks.mjs, and nothing calls it');
  assert.deepEqual(without(calledIn({ 'core/x.mjs': 'st.on.map((m) => m.attnetion?.(st))' }), HOOKS), ['attnetion']);
});

// ---------- rings ----------

/** The rings each one may import from. modules/index.mjs is the list of modules, so it alone imports them. */
const MAY = { bin: ['bin', 'core'], core: ['core'], modules: ['core'], adapters: ['adapters'], console: ['console'] };
const COMPUTED = 'a path worked out as it runs';
/** Today's edges against that, listed and not moved. The list may only shrink. */
const KNOWN = [
  `core/serve.mjs -> ${COMPUTED}`, // the dev pages' answers, out of dev/
  'core/store.mjs -> modules/index.mjs', // the core fetches its own extensions
  'modules/knowledge.mjs -> modules/standards.mjs', // one module leans on another
  'modules/reports.mjs -> adapters/claude-code.mjs', // a module fetches its adapter
];
const IMPORTS = [/^(?:import|export)\s+(?:[\w$*{},\s]+?\s+from\s+)?['"]([^'"]+)['"]/gm, /\bimport\(\s*['"]([^'"]+)['"]/g];

/** What a file imports from this repo; packages and Node's own are in no ring. */
const importsOf = (from, text) => [
  ...found(text, IMPORTS).filter((spec) => spec.startsWith('.')).map((spec) => posix.join(posix.dirname(from), spec)),
  ...[...text.matchAll(/\bimport\((?!\s*['"])/g)].map(() => COMPUTED),
];
const allowed = (from, to) => MAY[ringOf(from)].includes(ringOf(to)) || (from === 'modules/index.mjs' && ringOf(to) === 'modules');
const crossings = (sources) => Object.entries(sources)
  .flatMap(([from, text]) => importsOf(from, text).filter((to) => !allowed(from, to)).map((to) => `${from} -> ${to}`)).sort();

test('no file imports across a ring, beyond the edges listed', () => {
  assert.deepEqual(crossings(SOURCES), KNOWN);
});

test('a new import across a ring is found, however it is written', () => {
  const planted = {
    'core/a.mjs': "import spend from '../modules/spend.mjs';",
    'core/b.mjs': "export {\n  x,\n} from '../adapters/claude-code.mjs';",
    'modules/c.mjs': "const y = await import('../adapters/claude-code.mjs');",
    'adapters/d.mjs': "import '../core/engine.mjs';",
    'console/e.js': "import { z } from '../core/view.mjs';",
    'bin/f.mjs': "import spend from '../modules/spend.mjs';",
  };
  assert.equal(crossings(planted).length, Object.keys(planted).length);
  assert.deepEqual(crossings({ 'modules/g.mjs': "import { bare } from '../core/engine.mjs';\nimport { join } from 'node:path';" }), []);
});

// ---------- adapters ----------

const ADAPTER_FILES = Object.keys(SOURCES).filter((path) => ringOf(path) === 'adapters');
const adapters = await Promise.all(ADAPTER_FILES.map(async (path) => (await import(pathToFileURL(join(KIT, path)).href)).default));
const TYPES = { id: 'string', callMs: 'number' };
const missing = (adapter) => ADAPTER.filter((name) => typeof adapter[name] !== (TYPES[name] ?? 'function'));

test('every adapter has every member, and the members named are the ones used', () => {
  const used = Object.entries(SOURCES).filter(([path]) => ringOf(path) === 'modules')
    .flatMap(([, text]) => found(text, [/\badapter\??\.(\w+)/g, /\bADAPTERS\[\w+\]\??\.(\w+)/g]));
  assert.deepEqual([...new Set(used)].sort(), [...ADAPTER].sort(), 'the members a module uses and the ones core/hooks.mjs names');
  assert.ok(adapters.length);
  for (const adapter of adapters) assert.deepEqual(missing(adapter), [], adapter.id);
  for (const name of ADAPTER) assert.deepEqual(missing({ ...adapters[0], [name]: undefined }), [name]);
});

test('only the known file in the core names a program an adapter speaks for', () => {
  const named = Object.entries(SOURCES).filter(([path, text]) => ['bin', 'core'].includes(ringOf(path))
    && adapters.some((adapter) => text.includes(`'${adapter.id}'`))).map(([path]) => path);
  assert.deepEqual(named, ['core/agents.mjs']);
});
