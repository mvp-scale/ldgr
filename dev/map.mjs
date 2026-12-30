// Works the map out from the source each time it is asked: the files, who imports whom, which module answers which hook, and which tests
// import what. The words come from dev/words.mjs. Whatever no longer matches is listed in `problems`.
import { existsSync, readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { folder } from '../core/assets.mjs';

const ROOTS = ['adapters', 'bin', 'core', 'modules', 'console'];
/** Module keys that are settings, not hooks to follow. */
const SETTINGS = new Set(['id']);
const IMPORT = /^(?:import|export)\s+(?:([\w$*{}\s,]+?)\s+from\s+)?'([^']+)'/gm;
const HTML_LINK = /\s(?:src|href)="\/(console\/[^"]+)"/g;

const lineOf = (text, index) => text.slice(0, index).split('\n').length;
const listed = (all) => (all.length < 2 ? all.join('') : `${all.slice(0, -1).join(', ')} or ${all.at(-1)}`);
/** What an import brings in, as it reads: the names, or the whole module. */
const named = (clause) => (clause ? clause.replace(/\s+/g, ' ').replace(/[{}]/g, '').trim() : 'runs it');

function importsOf(path, text) {
  if (path.endsWith('.html')) return [...text.matchAll(HTML_LINK)].map((m) => ({ to: m[1], passes: 'loads it', line: lineOf(text, m.index) }));
  return [...text.matchAll(IMPORT)].filter((m) => m[2].startsWith('.'))
    .map((m) => ({ to: posix.join(posix.dirname(path), m[2]), passes: named(m[1]), line: lineOf(text, m.index) }));
}

export function buildMap(root, words, modules) {
  const problems = [];
  const texts = new Map();
  const read = (path) => {
    if (!texts.has(path)) texts.set(path, existsSync(join(root, path)) ? readFileSync(join(root, path), 'utf8') : null);
    return texts.get(path);
  };
  const there = (path, by) => { if (read(path) === null) problems.push(`${path} is named but not there (${by})`); return read(path) !== null; };
  /** Where a quoted piece of code is, worked out each time. It is meant to be there once: gone or doubled is a problem that names it. */
  const find = (path, holds, by) => {
    if (!there(path, by)) return null;
    const text = read(path), times = text.split(holds).length - 1;
    if (times !== 1) problems.push(times ? `${path} holds "${holds}" ${times} times, where one is meant (${by})` : `${path} no longer holds "${holds}" (${by})`);
    return times ? `${path}:${lineOf(text, text.indexOf(holds))}` : null;
  };
  const source = ROOTS.flatMap((d) => folder(join(root, d)).names().map((n) => `${d}/${n}`)).sort();
  for (const p of source) if (!words.files[p]) problems.push(`${p} is not in the map: name it in dev/words.mjs`);
  for (const p of Object.keys(words.files)) there(p, 'files');

  const edges = [];
  for (const from of source) for (const i of importsOf(from, read(from))) edges.push({ from, to: i.to, how: 'import', passes: i.passes, at: `${from}:${i.line}` });
  for (const l of words.links) edges.push({ from: l.from, to: l.to, how: 'read', passes: l.say, at: find(l.from, l.holds, `the link to ${l.to}`) ?? `${l.from}:?` });
  const known = new Map(words.hooks.map((h) => [h.hook, { ...h, at: find(h.in, h.holds, `hook ${h.hook}`) ?? `${h.in}:?` }]));
  for (const m of modules) {
    for (const key of Object.keys(m)) {
      if (SETTINGS.has(key)) continue;
      const h = known.get(key);
      if (!h) { problems.push(`hook "${key}" of ${m.id} is not in the map: add it to hooks in dev/words.mjs`); continue; }
      const from = h.at.split(':')[0], to = `modules/${m.id}.mjs`;
      if (from !== to) edges.push({ from, to, how: 'hook', passes: `${key}: ${h.say}`, at: h.at });
    }
  }
  const real = edges.filter((e) => source.includes(e.from) && source.includes(e.to));
  for (const e of edges) if (!real.includes(e) && e.how !== 'hook') there(e.to, `${e.how} at ${e.at}`);

  // Who imports whom, followed all the way back: what a change can reach through code that depends on it.
  const reach = (path) => {
    const seen = new Set([path]);
    for (const p of seen) for (const e of real) if (e.how === 'import' && e.to === p) seen.add(e.from);
    return seen.size - 1;
  };

  const tests = folder(join(root, 'test')).names().filter((n) => n.endsWith('.test.mjs') && !n.includes('/')).map((n) => `test/${n}`);
  const imported = new Map(tests.map((t) => [t, new Set(importsOf(t, read(t)).map((i) => i.to))]));

  const step = (x, by) => {
    const files = x.hook ? modules.filter((m) => m[x.hook]).map((m) => `modules/${m.id}.mjs`) : x.files ?? [x.file];
    if (!x.isNew && !x.holds) for (const f of files) there(f, by);
    return { files, say: x.say, isNew: !!x.isNew, at: x.holds ? find(x.file, x.holds, by) : null };
  };
  const recipes = words.recipes.map((x) => ({ id: x.id, title: x.title, intro: x.intro, test: (there(x.test.file, `recipe ${x.id}`), x.test), steps: x.steps.map((y) => step(y, `recipe ${x.id}`)) }));

  /** What a lead needs to know before giving a file to an agent: who else leans on it. A hook call is the core using a module, not the other way. */
  const sharing = (path) => {
    const users = [...new Set(real.filter((e) => e.to === path && e.how !== 'hook').map((e) => e.from))];
    const changedBy = recipes.filter((x) => x.steps.some((y) => y.files.includes(path))).map((x) => x.title);
    const shared = users.length >= 3 || changedBy.length >= 2;
    const used = `${users.length} file${users.length === 1 ? ' uses' : 's use'} it.`;
    const changed = changedBy.length ? ` Adding ${listed(changedBy.map((t) => t.replace(/^A /, 'a ')))} changes it.` : '';
    return { users, changedBy, shared, sharing: shared ? `${used}${changed} Give it to one agent at a time.` : `${used}${changed}` };
  };
  /** For a module: what switching it on brings. */
  const adds = (path) => {
    const m = modules.find((x) => `modules/${x.id}.mjs` === path);
    if (!m) return null;
    const x = { commands: Object.keys(m.verbs ?? {}), kinds: m.kinds ?? [], flags: Object.keys(m.extend ?? {}), rules: (m.rules ?? []).length + (m.dayOne ?? []).length, hooks: Object.keys(m).filter((k) => known.has(k)) };
    const say = [x.commands.length && `Commands: ${x.commands.join(', ')}.`, x.kinds.length && `Lines: ${x.kinds.join(', ')}.`, x.flags.length && `Extra flags on: ${x.flags.join(', ')}.`,
      x.rules && `${x.rules} rule${x.rules === 1 ? '' : 's'}.`].filter(Boolean).join(' ');
    return { ...x, say };
  };

  const files = source.map((path) => {
    const w = words.files[path] ?? { layer: '', job: '', rules: [], extend: '', breaks: '', tests: [] };
    for (const t of w.tests) there(t, `tests of ${path}`);
    return {
      path, layer: w.layer, job: w.job, extend: w.extend, breaks: w.breaks, lines: read(path).replace(/\n$/, '').split('\n').length, reach: reach(path),
      uses: real.filter((e) => e.from === path), usedBy: real.filter((e) => e.to === path), ...sharing(path), adds: adds(path),
      rules: w.rules.map((x) => ({ say: x.say, at: find(path, x.holds, `a rule of ${path}`) })),
      tests: [...new Set([...tests.filter((t) => imported.get(t).has(path)), ...w.tests])].sort(),
    };
  });

  const layerOf = new Map(files.map((x) => [x.path, x.layer]));
  const pairs = [];
  for (const e of real) {
    const from = layerOf.get(e.from), to = layerOf.get(e.to);
    if (!from || !to || from === to) continue;
    let pair = pairs.find((p) => p.from === from && p.to === to);
    if (!pair) pairs.push(pair = { from, to, say: words.passes[`${from}>${to}`] ?? '', files: new Set() });
    pair.files.add(`${e.from} ${e.to}`);
  }
  for (const p of pairs) if (!p.say) problems.push(`${p.from} now uses ${p.to}: say what passes in passes of dev/words.mjs`);
  const order = words.layers.map((l) => l.id);
  pairs.sort((a, b) => order.indexOf(a.from) - order.indexOf(b.from) || order.indexOf(a.to) - order.indexOf(b.to));

  return {
    summary: words.summary,
    layers: words.layers,
    arrows: words.arrows,
    pairs: pairs.map((p) => ({ ...p, files: p.files.size })),
    files,
    path: words.path.map((x) => ({ name: x.name, say: x.say, file: x.file, at: find(x.file, x.holds, `the path: ${x.name}`) })),
    recipes,
    problems,
  };
}
