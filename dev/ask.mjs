// The architecture view as plain text, for an agent with no browser. The same map as `serve --dev` draws, and nothing of its own.
//   node dev/ask.mjs                the system        node dev/ask.mjs <layer>      one layer
//   node dev/ask.mjs <file>         one file          node dev/ask.mjs add [<id>]   what to change to add something
import { resolve } from 'node:path';
import modules from '../modules/index.mjs';
import { buildMap } from './map.mjs';
import words from './words.mjs';

const map = buildMap(resolve(import.meta.dirname, '..'), words, modules);
const WIDTH = 100, RUN = 'node dev/ask.mjs';

/** Prints text wrapped to the width, the later lines indented further. */
function say(text = '', indent = 0, hang = indent) {
  let line = ' '.repeat(indent), empty = true;
  // Runs of spaces at the start of a word are kept: they line the columns up.
  for (const word of String(text).split(/(?<=\S) (?=\S)/)) {
    if (!empty && line.length + 1 + word.length > WIDTH) { console.log(line); line = ' '.repeat(hang); empty = true; }
    line += (empty ? '' : ' ') + word;
    empty = false;
  }
  console.log(line.trimEnd());
}
const head = (text) => { console.log(''); say(text); };
const next = (...what) => { console.log(''); say(`Next: ${what.map((w) => (w ? `${RUN} ${w}` : RUN)).join('  |  ')}`, 0, 6); };
const layerOf = (id) => map.layers.find((l) => l.id === id);
const short = (path) => path.replace(/^modules\/|\.mjs$/g, '');
const lineNo = (at) => `:${at.split(':').at(-1)}`;

function system() {
  say('LDGR: how the source fits together');
  say(map.summary);
  head('Parts');
  for (const l of map.layers) say(`${l.id.padEnd(8)} ${l.name}, ${map.files.filter((f) => f.layer === l.id).length} files. ${l.job}`, 2, 11);
  head('How they connect');
  for (const a of map.arrows) say(`${layerOf(a.a).name} -> ${layerOf(a.b).name}: ${a.say}${a.back ? `; back: ${a.back}` : ''}`, 2, 6);
  head('One command, start to finish');
  map.path.forEach((p, i) => say(`${i + 1} ${p.name.padEnd(9)}${p.at}`, 2));
  head('Shared files: give each to one agent at a time');
  say(map.files.filter((f) => f.shared).map((f) => f.path).join(', '), 2);
  next('<layer>', '<file>', 'add');
}

function layer(l) {
  const mine = map.files.filter((f) => f.layer === l.id);
  say(`${l.name} (${l.id}), ${mine.length} files`);
  say(l.job);
  head(l.id === 'modules' ? 'Modules, and what each adds' : 'Files');
  for (const f of mine) {
    const name = `${f.path}${f.shared ? ' [shared]' : ''}`;
    if (f.adds) { say(name, 2); say(f.job, 6); if (f.adds.say) say(f.adds.say, 6); } else say(`${name}: ${f.job}`, 2, 6);
  }
  head('Connects to');
  for (const p of map.pairs) {
    if (p.from === l.id) say(`uses ${p.to}: ${p.say}`, 2, 6);
    if (p.to === l.id) say(`used by ${p.from}: ${p.say}`, 2, 6);
  }
  next(mine[0].path, 'add');
}

/** The other end of each connection, said in as few rows as will do. */
function ends(edges, key, [imports, hooks, reads]) {
  const others = (of) => [...new Set(of.map((e) => e[key]))];
  const imported = edges.filter((e) => e.how === 'import'), called = edges.filter((e) => e.how === 'hook');
  if (others(imported).length > 5) say(`${imports} ${others(imported).length} files: ${others(imported).join(', ')}`, 2, 6);
  else for (const e of imported) say(`${imports} ${e[key]}${e.passes === 'loads it' ? '' : `: ${e.passes}`} (${lineNo(e.at)})`, 2, 6);
  const names = (of) => of.map((e) => e.passes.split(':')[0]);
  if (others(called).length > 3) say(`${hooks} ${others(called).length} modules (${others(called).map(short).join(', ')}): ${[...new Set(names(called))].join(', ')}`, 2, 6);
  else for (const other of others(called)) say(`${hooks} ${other}: ${names(called.filter((e) => e[key] === other)).join(', ')}`, 2, 6);
  for (const e of edges.filter((x) => x.how === 'read')) say(`${reads} ${e[key]} (${lineNo(e.at)}): ${e.passes}`, 2, 6);
  if (!edges.length) say('no source file', 2);
}

function file(f) {
  say(`${f.path}  (layer ${f.layer}, ${f.lines} lines)`);
  say(f.job);
  say(`${f.shared ? 'SHARED' : 'Not shared'}: ${f.sharing}`);
  if (f.adds?.say) say(`Adds: ${f.adds.say}`, 0, 6);
  if (f.rules.length) { head('Rules it keeps'); for (const r of f.rules) say(`${lineNo(r.at).padEnd(6)}${r.say}`, 2, 8); }
  head('How to extend it');
  say(f.extend, 2);
  head('If you change it');
  say(f.breaks, 2);
  head('Uses');
  ends(f.uses, 'to', ['imports', 'calls hooks of', 'reads or asks']);
  head('Used by');
  ends(f.usedBy, 'from', ['imported by', 'hooks called by', 'read or asked by']);
  head('Tests that use it');
  say(f.tests.join(', ') || 'none names it', 2);
  next(f.layer, 'add');
}

function adding() {
  say('I want to add... The files to change, in order, and the test to write first.');
  for (const r of map.recipes) { head(`add ${r.id.padEnd(16)} ${r.title}`); say(r.intro, 4); }
  next('add <id>');
}

function recipe(r) {
  say(`Add: ${r.title}`);
  say(r.intro);
  head(`First, the failing test: ${r.test.file}`);
  say(r.test.say, 2);
  head('Then, in order');
  r.steps.forEach((s, i) => {
    say(`${`${i + 1}.`.padEnd(4)}${s.at ?? s.files.join(', ')}${s.isNew ? '  (new file)' : ''}`, 0, 4);
    say(s.say, 4);
  });
  say('Last: npm run bundle, then npm run check');
  next(r.steps.flatMap((s) => s.files).find((p) => map.files.some((f) => f.path === p)) ?? 'add');
}

/** Says what a name that is not there could have been. */
function unknown(args) {
  const term = args.at(-1).toLowerCase().replace(/^\.\//, '');
  const all = [...map.layers.map((l) => l.id), ...map.recipes.map((r) => `add ${r.id}`), ...map.files.map((f) => f.path)];
  const like = all.filter((n) => n.toLowerCase().includes(term)).slice(0, 8);
  say(`Nothing is called "${args.join(' ')}".`);
  say(like.length ? `Did you mean: ${like.join(', ')}` : `Layers: ${map.layers.map((l) => l.id).join(', ')}. Or "add", or a file such as ${map.files[0].path}`);
  next('', 'add');
  process.exitCode = 1;
}

// A map that no longer matches the source says so before anything else.
if (map.problems.length) { say('WARNING: the map is behind the source (dev/words.mjs):'); for (const p of map.problems.slice(0, 5)) say(p, 2, 6); console.log(''); }

const args = process.argv.slice(2);
const [first, second] = args;
const name = first?.replace(/^\.\//, '');
if (!args.length) system();
else if (first === 'add' && args.length === 1) adding();
else if (first === 'add' && args.length === 2 && map.recipes.some((r) => r.id === second)) recipe(map.recipes.find((r) => r.id === second));
else if (args.length === 1 && layerOf(first)) layer(layerOf(first));
else if (args.length === 1 && map.files.some((f) => f.path === name)) file(map.files.find((f) => f.path === name));
else unknown(args);
