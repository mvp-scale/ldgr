// docs/extend.md is true: every command in it is typed, every file in it is written where it says, and what it promises is looked at.
import { ledgerIn } from './folder.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cpSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ADAPTER } from '../core/hooks.mjs';
import { KIT, project, run, tmp } from './helpers.mjs';

const guide = readFileSync(join(KIT, 'docs', 'extend.md'), 'utf8');
/** The guide's blocks, in order: the language of each, the file its first line names, and its text. */
const blocks = [...guide.matchAll(/^```(\w+)\n([\s\S]*?)^```$/gm)].map(([, lang, body]) => ({ lang, body, file: /^(?:#|\/\/) (\S+\.\w+)\n/.exec(body)?.[1] }));
const of = (lang, start) => blocks.filter((b) => b.lang === lang && b.file?.startsWith(start));
const commands = blocks.filter((b) => b.lang === 'sh').flatMap((b) => b.body.split('\n').filter((l) => l.startsWith('ldgr ')));
/** The words of one typed line, quotes taken off. */
const words = (line) => line.slice('ldgr '.length).match(/(?:[^\s"]|"[^"]*")+/g).map((w) => w.replaceAll('"', ''));
const write = (path, text) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text); };

test('the guide is one page, and every block in it is one this test knows', () => {
  assert.ok(guide.split('\n').length <= 210, 'one page');
  for (const b of blocks) assert.ok(b.lang === 'sh' || b.file, `a block of ${b.lang} names no file:\n${b.body}`);
  assert.ok(commands.length >= 15, `${commands.length}`);
});

/** A project under way, with a wave that nothing holds back. */
function underWay(t) {
  const p = project(t, { recheck: 'yes' });
  p.ok('goal', 'people can start', '--measure', 'people who cannot', '--target', '0 of 200');
  p.ok('standards', '--start', 'base', '--who', 'lead');
  return p;
}

test('the guide says what a newcomer cannot guess: how to type ldgr, the key before the first release, and a goal for the wave', () => {
  assert.match(guide, /node ~\/\.ldgr\/ldgr\.mjs/);
  assert.ok(guide.indexOf('`ldgr key`') > 0 && guide.indexOf('`ldgr key`') < guide.indexOf('ldgr release --by'), 'the key comes before the release');
  assert.match(guide.slice(guide.indexOf('the dry run')), /ldgr goal [\s\S]*ldgr wave W1 [\s\S]*ldgr try W1/);
});

test('every command and pattern file in the guide, in the order it gives them', (t) => {
  const p = underWay(t), out = new Map();
  const contract = () => join(ledgerIn(p.dir), 'contract');
  let draft = null;
  const type = (line) => {
    if (line.startsWith('ldgr release')) return p.owner(...words(line));
    const said = p.ok(...words(line));
    draft = /^(v\d+\.\d+) is open/m.exec(said)?.[1] ?? draft;
    out.set(line, said);
    return said;
  };
  // A file of the contract goes into the open draft; any other is the project's own. All the patterns are written before the first release.
  const patterns = of('yaml', 'patterns/');
  for (const b of blocks) {
    if (b.lang === 'js' && b.file === 'links.mjs') p.file(b.file, b.body);
    if (b.file === 'rules/ledger.yaml') {
      const rules = join(contract(), draft, b.file), [was, now] = [/free_minutes: \d+/, /free_minutes: \d+/.exec(b.body)[0]];
      writeFileSync(rules, readFileSync(rules, 'utf8').replace(was, now));
    }
    if (b.lang !== 'sh') continue;
    for (const line of b.body.split('\n').filter((l) => l.startsWith('ldgr '))) {
      type(line);
      if (line !== 'ldgr draft' || patterns.every((x) => x.written)) continue;
      for (const x of patterns) { write(join(contract(), draft, x.file), x.body); x.written = true; }
      assert.doesNotMatch(type('ldgr draft'), /fix:/, 'the guide\'s files have no mistakes');
    }
  }

  assert.match(out.get('ldgr brief T1'), /^proof +the page, and what a new reader did/m);
  assert.match(out.get('ldgr ready'), /· write/);
  assert.match(out.get('ldgr brief T1 --team captain'), /^team {5}captain[\s\S]*worker {3}ldgr brief T1/m);
  assert.match(out.get('ldgr done T2 --who ben --evidence test:links.mjs'), /T2 done recorded/);
  assert.equal(p.lines().find((l) => l.kind === 'done' && l.task === 'T2').claim, '{"broken":0}');
  assert.match(out.get('ldgr task "Share by link" --workflow small-change'), /^T3, T4 task recorded/m);
  assert.match(out.get('ldgr try W1'), /All \d+ tasks of W1 passed under the rules/);
  // The number the owner released is the one now said.
  p.task('Wait for it');
  const id = p.lines().findLast((l) => l.kind === 'task').task;
  p.ok('start', id, '--who', 'ana');
  assert.match(p.no('start', id, '--who', 'cy'), /it frees in 45 min/);
});

/** A copy of the source, where a module or an adapter of the guide is added as it says. */
function source(t) {
  const root = tmp(t);
  for (const part of ['bin', 'core', 'modules', 'adapters', 'template', 'console', 'dist', 'package.json']) cpSync(join(KIT, part), join(root, part), { recursive: true });
  symlinkSync(join(KIT, 'node_modules'), join(root, 'node_modules'));
  return root;
}
const change = (root, file, from, to) => {
  const path = join(root, file), text = readFileSync(path, 'utf8');
  assert.ok(text.includes(from), `${file} no longer holds ${from}`);
  writeFileSync(path, text.replace(from, to));
};

test('the module in the guide works as it says', (t) => {
  const root = source(t), [module] = of('js', 'modules/');
  write(join(root, module.file), module.body);
  change(root, 'modules/index.mjs', 'export default [', "import hello from './hello.mjs';\nexport default [hello, ");
  const dir = join(tmp(t), 'proj'), cli = join(root, 'bin', 'ldgr.mjs');
  const ok = (...args) => { const r = run([...args, '--project', dir], { cli }); assert.equal(r.code, 0, r.out); return r.out; };
  ok('init', '--yes');
  ok('module', 'on', 'hello');
  assert.match(ok('task', 'Fix', '--accept', 'it works'), /warned: vague-title/);
  assert.match(ok('brief', 'T1'), /^hello +T1 is one of 1 tasks$/m);
  assert.match(ok('hello'), /^1 tasks$/m);
});

test('the adapter in the guide has every member, and its hook ends quietly', async (t) => {
  const root = source(t), [adapter] = of('js', 'adapters/');
  write(join(root, adapter.file), adapter.body);
  change(root, 'modules/reports.mjs', "export const ADAPTERS = { 'claude-code': claude };", "import myProgram from '../adapters/my-program.mjs';\nexport const ADAPTERS = { 'claude-code': claude, 'my-program': myProgram };");
  const made = (await import(pathToFileURL(join(root, adapter.file)).href)).default;
  assert.deepEqual(ADAPTER.filter((name) => made[name] === undefined), []);
  const dir = join(tmp(t), 'proj'), cli = join(root, 'bin', 'ldgr.mjs');
  const began = run(['init', '--yes', '--project', dir], { cli });
  assert.equal(began.code, 0, began.out);
  const r = run(['report', 'my-program', '--project', dir], { cli, input: '{"session":"s1"}', env: { LDGR_DEBUG: '1' } });
  assert.deepEqual([r.code, r.out], [0, '']);
});
