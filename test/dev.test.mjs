// The architecture view for working on LDGR itself: `ldgr serve --dev`, from the source only. These tests hold its map to the source,
// so a file that appears, goes or changes under a connection the map states is noticed here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cpSync, existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { bundle } from '../scripts/bundle.mjs';
import { folder } from '../core/assets.mjs';
import { createLedgerServer } from '../core/serve.mjs';
import { openProject } from '../core/store.mjs';
import { PAGES, parseRoute } from '../console/render.js';
import { CLI, KIT, project, run, tmp } from './helpers.mjs';

const BUILT = Boolean(process.env.LDGR_TEST_BUILT);
const load = (file) => import(pathToFileURL(join(KIT, file)).href);
const mapOf = async (root = KIT) => {
  const [{ buildMap }, { default: words }, { default: modules }] = await Promise.all([load('dev/map.mjs'), load('dev/words.mjs'), load('modules/index.mjs')]);
  return buildMap(root, words, modules);
};
const source = () => ['adapters', 'bin', 'core', 'modules', 'console'].flatMap((d) => folder(join(KIT, d)).names().map((n) => `${d}/${n}`)).sort();

function get(port, path) {
  return new Promise((done, fail) => {
    const req = request({ host: '127.0.0.1', port, path }, (res) => {
      let body = '';
      res.on('data', (d) => { body += d; });
      res.on('end', () => done({ status: res.statusCode, type: res.headers['content-type'], body }));
    });
    req.on('error', fail);
    req.end();
  });
}

/** Starts the real command and gives back its port and what it printed. */
function serving(t, p, ...flags) {
  const child = spawn(process.execPath, [CLI, 'serve', '--port', '0', ...flags, '--project', p.dir]);
  t.after(() => child.kill());
  let out = '';
  return new Promise((done, fail) => {
    child.stdout.on('data', (d) => { out += d; const m = /http:\/\/127\.0\.0\.1:(\d+)\//.exec(out); if (m) setTimeout(() => done({ port: Number(m[1]), out: () => out }), 50); });
    child.on('exit', (code) => fail(new Error(`exited ${code}: ${out}`)));
  });
}

// ---------- without --dev there is no dev view ----------

test('without --dev there is no menu entry, #/dev is the overview, and nothing of dev/ is served', async (t) => {
  assert.equal(PAGES.dev, undefined, 'the console on its own has no such page');
  assert.deepEqual(parseRoute('#/dev'), { page: 'overview' });
  assert.deepEqual(parseRoute('#/dev/file/core/store.mjs'), { page: 'overview' });
  const p = project(t);
  const server = createLedgerServer(openProject(p.dir));
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  t.after(() => new Promise((done) => { server.closeAllConnections(); server.close(done); }));
  const { port } = server.address();
  assert.doesNotMatch((await get(port, '/')).body, /\/dev\//);
  for (const path of ['/dev/map.json', '/dev/register.js', '/dev/page.js', '/dev/words.mjs']) assert.equal((await get(port, path)).status, 404, path);
});

test('--dev is left out of the help, and no other command takes it', (t) => {
  const p = project(t);
  for (const args of [['help'], ['help', 'all']]) assert.doesNotMatch(p.ok(...args), /--dev/);
  assert.match(p.no('ready', '--dev'), /ready does not take --dev/);
});

test('serve --dev serves the view from the source, and is refused by the built tool with the reason', { timeout: 30000 }, async (t) => {
  const p = project(t);
  if (BUILT) {
    const r = run(['serve', '--dev', '--port', '0', '--project', p.dir], { timeout: 15000 });
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /refused: --dev shows how LDGR itself is built/);
    assert.match(r.out, /fix: .*node bin\/ldgr\.mjs serve --dev/);
    return;
  }
  const s = await serving(t, p, '--dev');
  assert.match(s.out(), /#\/dev/, 'it says where the view is');
  const index = (await get(s.port, '/')).body;
  assert.ok(index.indexOf('/dev/register.js') > 0 && index.indexOf('/dev/register.js') < index.indexOf('/console/app.js'), 'the page is registered before the app starts');
  assert.match(index, /href="\/dev\/dev\.css"/);
  for (const [path, type] of [['/dev/register.js', /javascript/], ['/dev/page.js', /javascript/], ['/dev/dev.css', /css/], ['/console/app.js', /javascript/]]) {
    const r = await get(s.port, path);
    assert.equal(r.status, 200, path);
    assert.match(r.type, type, path);
  }
  const map = JSON.parse((await get(s.port, '/dev/map.json')).body);
  assert.deepEqual(map.files.map((f) => f.path).sort(), source());
  assert.deepEqual(map.problems, []);
  for (const path of ['/dev/nothing.js', '/dev/../package.json', '/dev/%2e%2e/package.json']) assert.equal((await get(s.port, path)).status, 404, path);
  assert.equal((await get(s.port, '/api/state')).status, 200);
});

test('the built tool carries nothing of the view', async () => {
  const [{ default: words }, built] = [await load('dev/words.mjs'), await bundle()];
  assert.ok(!built.includes(words.layers[0].job), 'no words from the map');
  for (const mark of ['buildMap', 'dv-crumb', 'register.js"', 'words.mjs']) assert.ok(!built.includes(mark), mark);
});

// ---------- the map is true to the source ----------

test('every source file is in the map, and everything the map names is there', async () => {
  const map = await mapOf();
  assert.deepEqual(map.problems, []);
  assert.deepEqual(map.files.map((f) => f.path).sort(), source());
  for (const f of map.files) {
    assert.ok(f.job && map.layers.some((l) => l.id === f.layer), `${f.path}: a job and a layer`);
    assert.ok(f.extend && f.breaks, `${f.path}: how to extend it and what breaks`);
  }
});

test('connections come from the source, and the ones imports cannot show are listed with their line', async () => {
  const map = await mapOf();
  const file = (path) => map.files.find((f) => f.path === path);
  const uses = (from, to) => file(from).uses.filter((u) => u.to === to);
  const [engine] = uses('core/store.mjs', 'core/engine.mjs');
  assert.equal(engine.how, 'import');
  assert.match(engine.passes, /replay/);
  assert.match(lineAt(KIT, engine.at), /^import .*'\.\/engine\.mjs'/);
  assert.ok(file('core/engine.mjs').usedBy.some((u) => u.from === 'core/store.mjs'));
  assert.equal(uses('modules/standards.mjs', 'modules/knowledge.mjs')[0].how, 'read');
  assert.match(uses('console/app.js', 'core/serve.mjs').map((u) => u.passes).join(), /state/);
  assert.equal(uses('console/index.html', 'console/app.js')[0].how, 'import');
  // A hook is followed to every module that offers it, worked out from the modules themselves.
  const views = file('core/view.mjs').uses.filter((u) => u.how === 'hook' && u.passes.startsWith('view:')).map((u) => u.to);
  assert.equal(views.length, 13);
  assert.ok(file('modules/spend.mjs').usedBy.some((u) => u.from === 'core/engine.mjs' && u.passes.startsWith('holds:')));
  assert.ok(file('core/store.mjs').tests.includes('test/store.test.mjs'));
  assert.ok(file('core/engine.mjs').reach > file('core/engine.mjs').usedBy.filter((u) => u.how === 'import').length);
});

const PARTS = ['adapters', 'bin', 'core', 'modules', 'console', 'test', 'docs', 'examples', 'template', 'dev'];
const copy = (t) => { const root = tmp(t); for (const d of PARTS) cpSync(join(KIT, d), join(root, d), { recursive: true }); return root; };
const lineAt = (root, at) => { const [path, n] = at.split(':'); return readFileSync(join(root, path), 'utf8').split('\n')[Number(n) - 1]; };
/** Every file:line the map states, under what states it. */
const stated = (map) => [
  ...map.files.flatMap((f) => [...f.uses.map((u) => [`${u.from} ${u.how} ${u.to} ${u.passes}`, u.at]), ...f.rules.map((r) => [`${f.path} ${r.say}`, r.at])]),
  ...map.path.map((p) => [`path ${p.name}`, p.at]),
  ...map.recipes.flatMap((r) => r.steps.map((x, i) => [`${r.id} ${i}`, x.at])),
].filter(([, at]) => at);
const edit = (root, path, change) => writeFileSync(join(root, path), change(readFileSync(join(root, path), 'utf8')));

test('lines added to any file move the line numbers and nothing else', async (t) => {
  const root = copy(t), before = await mapOf(root);
  const mark = { mjs: '// added', js: '// added', css: '/* added */', html: '<!-- added -->', md: '<!-- added -->', yaml: '# added' };
  const touched = new Set([...source(), ...stated(before).map(([, at]) => at.split(':')[0])]);
  for (const path of touched) edit(root, path, (text) => {
    const lines = text.split('\n'), add = mark[path.split('.').at(-1)];
    lines.splice(Math.floor(lines.length / 2), 0, add);
    lines.splice(0, 0, add);
    return lines.join('\n');
  });
  const after = await mapOf(root);
  assert.deepEqual(after.problems, []);
  const now = new Map(stated(after));
  assert.equal(now.size, new Map(stated(before)).size);
  for (const [what, at] of stated(before)) {
    assert.equal(lineAt(root, now.get(what)), lineAt(KIT, at), what);
    assert.notEqual(now.get(what), at, `${what}: the number moved`);
  }
});

test('a new file, a file that has gone, and a quote that is gone or doubled are each noticed', async (t) => {
  const root = copy(t);
  assert.deepEqual((await mapOf(root)).problems, []);
  writeFileSync(join(root, 'core', 'extra.mjs'), 'export const x = 1;\n');
  renameSync(join(root, 'console', 'pages', 'spend.js'), join(root, 'console', 'pages', 'money.js'));
  edit(root, 'modules/standards.mjs', (s) => s.replace('st.mod.knowledge?.lessons', 'st.mod.other?.lessons'));
  edit(root, 'core/engine.mjs', (s) => `${s}\n// m.check?.(st, l, ctx)\n`);
  const problems = (await mapOf(root)).problems.join('\n');
  assert.match(problems, /core\/extra\.mjs is not in the map/);
  assert.match(problems, /console\/pages\/money\.js is not in the map/);
  assert.match(problems, /console\/pages\/spend\.js is named but not there/);
  assert.match(problems, /modules\/standards\.mjs no longer holds "st\.mod\.knowledge\?\.lessons"/);
  assert.match(problems, /core\/engine\.mjs holds "m\.check\?\.\(st, l, ctx\)" 2 times/);
});

test('a rule points at the code that keeps it, not at a comment or a list of names', async () => {
  const map = await mapOf();
  for (const f of map.files) for (const r of f.rules) assert.doesNotMatch(lineAt(KIT, r.at).trim(), /^(\/\/|\/\*|\*|dayOne:|rules:|export const (DAY_ONE|WARN_RULES))/, `${f.path}: ${r.say} (${r.at})`);
  const gate = map.files.find((f) => f.path === 'modules/standards.mjs').rules.find((r) => /wave/.test(r.say));
  assert.match(lineAt(KIT, gate.at), /bad\('wave-not-ready'/);
});

test('a file many use, or that several kinds of addition change, is marked shared', async () => {
  const map = await mapOf();
  const of = (path) => map.files.find((f) => f.path === path);
  for (const f of map.files) assert.equal(f.shared, f.users.length >= 3 || f.changedBy.length >= 2, f.path);
  assert.ok(of('core/engine.mjs').users.length >= 14 && of('core/engine.mjs').shared);
  assert.ok(of('console/render.js').shared, 'one file uses it, but a module and a page both change it');
  assert.ok(!of('console/pages/waves.js').shared && !of('modules/spend.mjs').shared);
  assert.deepEqual(of('modules/spend.mjs').adds.commands, ['cost', 'plan', 'budget']);
});

test('a new module hook is noticed', async () => {
  const [{ buildMap }, { default: words }, { default: modules }] = await Promise.all([load('dev/map.mjs'), load('dev/words.mjs'), load('modules/index.mjs')]);
  const changed = [{ ...modules[0], surprise: () => null }, ...modules.slice(1)];
  assert.match(buildMap(KIT, words, changed).problems.join('\n'), /hook "surprise" of foundation is not in the map/);
});

test('each thing you can add has its files in order and the test to write first', async () => {
  const { recipes } = await mapOf();
  assert.deepEqual(recipes.map((r) => r.id), ['command', 'module', 'page', 'view-field', 'line-field', 'fixed-words', 'attention-value', 'rule']);
  for (const r of recipes) {
    assert.ok(r.test.file.startsWith('test/') && r.test.say, `${r.id}: a test first`);
    assert.ok(r.steps.length >= 3 && r.steps.every((s) => s.say && s.files.length && (s.isNew || s.files.every((f) => existsSync(join(KIT, f))))), r.id);
  }
  const files = (id) => recipes.find((r) => r.id === id).steps.flatMap((s) => s.files);
  for (const f of ['core/engine.mjs', 'bin/ldgr.mjs', 'core/flow.mjs', 'core/view.mjs', 'template/contract-v1.0/rules/ledger.yaml']) assert.ok(files('fixed-words').includes(f), f);
  const { default: modules } = await load('modules/index.mjs');
  for (const m of modules.filter((x) => x.attention)) assert.ok(files('attention-value').includes(`modules/${m.id}.mjs`), m.id);
  for (const f of ['core/engine.mjs', 'core/view.mjs', 'console/pages/overview.js', 'console/lib.js', 'test/console-fixture.mjs']) assert.ok(files('attention-value').includes(f), f);
});

// ---------- the page ----------

const TAGS = new Set('a b br button code div g h2 h3 h4 li ol p path rect section span svg table tbody td text th thead tr ul'.split(' '));
/** What is on screen before anything is unfolded. */
const inView = (html) => html.replace(/<div hidden>[\s\S]*?<\/section>/g, '</section>');
function checkMarkup(html, where) {
  assert.doesNotMatch(html, /\bundefined\b|\bNaN\b|\[object /, where);
  assert.doesNotMatch(html, /<zz/, `${where}: unescaped input`);
  for (const [tag] of html.matchAll(/<[^>]*>?/g)) {
    const m = /^<\/?([a-zA-Z][a-zA-Z0-9]*)((?:\s+[a-zA-Z][-a-zA-Z0-9:]*(?:="[^"<>]*")?)*)\s*\/?>$/.exec(tag);
    assert.ok(m && TAGS.has(m[1].toLowerCase()), `${where}: ${tag.slice(0, 120)}`);
    for (const [, name, value = ''] of m[2].matchAll(/\s+([-a-zA-Z0-9:]+)(?:="([^"]*)")?/g)) {
      assert.ok(!/^on/i.test(name), `${where}: event attribute`);
      if (name === 'href') assert.match(value, /^#\/dev/, `${where}: ${value}`);
    }
  }
  for (const t of ['div', 'span', 'table', 'a', 'svg', 'ol', 'ul']) assert.equal([...html.matchAll(new RegExp(`<${t}[\\s>]`, 'g'))].length, [...html.matchAll(new RegExp(`</${t}>`, 'g'))].length, `${where}: unbalanced <${t}>`);
}

test('every level draws, wide and narrow, and each thing on it has its own address', async () => {
  const [{ default: page }, map] = await Promise.all([load('dev/page.js'), mapOf()]);
  const addresses = ['', 'add', ...map.layers.map((l) => `layer/${l.id}`), ...map.files.map((f) => `file/${f.path}`), ...map.recipes.map((r) => `add/${r.id}`)];
  const linked = new Set(['']);
  for (const narrow of [false, true]) for (const open of addresses) {
    const html = page(map, open, { narrow });
    checkMarkup(html, `#/dev/${open}`);
    assert.doesNotMatch(html, /Not in the map/, open);
    for (const [, to] of html.matchAll(/href="#\/dev\/?([^"]*)"/g)) linked.add(decodeURIComponent(to));
  }
  assert.deepEqual(addresses.filter((a) => !linked.has(a)), [], 'every address is reached by a click');
  assert.deepEqual([...linked].filter((a) => !addresses.includes(a)), [], 'no click leads nowhere');
  for (const open of ['nope', 'file/nope', 'layer/<zz>', 'add/<zz>', 'file/<zz>']) {
    const html = page(map, open, {});
    checkMarkup(html, open);
    assert.match(html, /Not in the map/, open);
  }
  assert.match(page(null, '', {}), /Reading the source/);
  assert.match(page(null, '', { failed: '<zz>' }), /could not be read/);
});

test('what the source says is escaped on the page', async () => {
  const [{ default: page }, map] = await Promise.all([load('dev/page.js'), mapOf()]);
  const bad = JSON.parse(JSON.stringify(map).replace(/"(job|say|passes|extend|breaks|name|title|short|intro|at)":"/g, '"$1":"<zz a=\\"b\\">'));
  bad.problems = ['<zz> is not in the map'];
  for (const open of ['', 'add', 'layer/engine', 'file/core/engine.mjs', 'add/command']) checkMarkup(page(bad, open, {}), open);
});

test('the diagram draws only connections the source has', async () => {
  const map = await mapOf();
  assert.ok(map.arrows.length >= 4);
  for (const a of map.arrows) assert.ok(map.pairs.some((p) => (p.from === a.a && p.to === a.b) || (p.from === a.b && p.to === a.a)), `${a.a} and ${a.b}`);
  for (const p of map.pairs) assert.ok(p.say, `${p.from} to ${p.to}: says what passes`);
});

test('once registered, the dev addresses reach the dev page', async () => {
  const { addPage } = await load('console/render.js');
  addPage('dev', { title: 'Architecture', group: 'dev', levels: true, fn: () => '' }, { id: 'dev', title: 'Dev', icon: '' });
  assert.deepEqual(parseRoute('#/dev'), { page: 'dev' });
  assert.deepEqual(parseRoute('#/dev/file/core/store.mjs'), { page: 'dev', open: 'file/core/store.mjs' });
  const { navGroups } = await load('console/render.js');
  assert.deepEqual(navGroups({}).at(-1).pages, [{ id: 'dev', title: 'Architecture' }]);
});

test('a layer page leads with the short answer and folds the detail', async () => {
  const [{ default: page }, map] = await Promise.all([load('dev/page.js'), mapOf()]);
  for (const narrow of [false, true]) for (const l of map.layers) {
    const html = page(map, `layer/${l.id}`, { narrow });
    // One row a file and one a connection: the modules layer has a file each for patterns and the dry run.
    assert.ok([...inView(html).matchAll(/<(li|tr)[\s>]/g)].length <= 22, `${l.id}: a short page`);
    assert.match(inView(html), /Connects to/, l.id);
    assert.match(html, /Every connection/, l.id);
  }
  const modules = inView(page(map, 'layer/modules', {}));
  for (const f of map.files.filter((x) => x.layer === 'modules' && x.adds)) assert.ok(modules.includes(`>${f.path}<`), f.path);
  assert.match(modules, /cost, plan, budget/);
  assert.doesNotMatch(modules, /assignId|dayOne/, 'hook names are folded away');
  assert.match(page(map, 'layer/modules', {}), /assignId/);
  // Unfolding is remembered, as it is elsewhere in the console.
  assert.match(inView(page(map, 'layer/modules', { ui: { folds: { 'dev:hooks': true } } })), /assignId/);
});

test('the system page answers what the parts are and how they connect before any table', async () => {
  const [{ default: page }, map] = await Promise.all([load('dev/page.js'), mapOf()]);
  for (const narrow of [false, true]) {
    const html = inView(page(map, '', { narrow }));
    assert.doesNotMatch(html, /<table|What passes</);
    assert.ok(html.indexOf('<svg class="dv-map') < html.indexOf('One command'), 'the diagram comes first');
    for (const a of map.arrows) assert.ok(html.includes(`>${a.say}</text>`), `${narrow ? 'phone' : 'wide'}: ${a.say}`);
  }
  assert.match(page(map, 'file/core/engine.mjs', {}), /Tests that use it/);
  assert.doesNotMatch(page(map, 'file/core/engine.mjs', {}), /protect/);
  assert.match(page(map, 'file/core/engine.mjs', {}), /Shared/);
});

// ---------- the same map, as plain text ----------

const ask = (...args) => run(args, { cli: join(KIT, 'dev', 'ask.mjs') });

test('dev/ask.mjs answers in plain text, short, and says what to ask next', { timeout: 120000 }, async () => {
  const map = await mapOf();
  const questions = [[], ['add'], ...map.recipes.map((r) => ['add', r.id]), ...map.layers.map((l) => [l.id]), ...map.files.map((f) => [f.path])];
  let longest = 0;
  for (const q of questions) {
    const { code, out } = ask(...q), lines = out.trimEnd().split('\n');
    assert.equal(code, 0, `${q.join(' ')}: ${out}`);
    assert.ok(lines.length <= 60, `${q.join(' ')}: ${lines.length} lines`);
    assert.ok(lines.every((x) => x.length <= 100), `${q.join(' ')}: a line over 100`);
    assert.match(lines.at(-1), /^Next: node dev\/ask\.mjs/, q.join(' '));
    assert.doesNotMatch(out, /undefined|NaN|\[object |<\/?(div|span|a)\b/, q.join(' '));
    longest = Math.max(longest, lines.length);
  }
  assert.ok(longest > 20, `the longest is ${longest}`);
  const flat = (out) => out.replace(/\s+/g, ' ');
  const engine = flat(ask('core/engine.mjs').out), of = map.files.find((f) => f.path === 'core/engine.mjs');
  for (const fact of [of.job, of.extend, of.breaks, ...of.rules.map((r) => r.say), ...of.tests, 'SHARED']) assert.ok(engine.includes(fact), fact);
  const recipe = flat(ask('add', 'fixed-words').out);
  for (const x of map.recipes.find((r) => r.id === 'fixed-words').steps) assert.ok(recipe.includes(x.say), x.say);
});

test('dev/ask.mjs says what an unknown name could have been, and exits 1', () => {
  for (const [q, wanted] of [[['engine.mjs'], /core\/engine\.mjs/], [['modul'], /modules/], [['add', 'field'], /view-field.*line-field|line-field.*view-field/s], [['nothing-like-it'], /node dev\/ask\.mjs/]]) {
    const { code, out } = ask(...q);
    assert.equal(code, 1, q.join(' '));
    assert.match(out, /Nothing is called/);
    assert.match(out, wanted, q.join(' '));
  }
});
