// Finding a project's folder: .ldgr/ (the new name) or .ledger/ (the old one).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { project as made, run, start, tmp } from './helpers.mjs';

/** Every project here begins as an older version named it, .ledger/, and each test makes of it what it is about. */
const project = (t) => made(t, { old: true });

const TWO = /holds two ledgers, \.ldgr\/ and \.ledger\//;

test('a project in .ldgr/ works with --project and from its folder', (t) => {
  const p = project(t);
  renameSync(join(p.dir, '.ledger'), join(p.dir, '.ldgr'));
  p.ok('task', 'Find', '--accept', 'x');
  p.ok('go');
  p.ok('brief', 'T1');
  p.ok('view');
  p.ok('check');
  assert.match(readFileSync(join(p.dir, '.ldgr', 'ledger.jsonl'), 'utf8'), /"T1"/);
});

test('go from a folder two levels under a .ldgr/ project finds it', (t) => {
  const p = project(t);
  renameSync(join(p.dir, '.ledger'), join(p.dir, '.ldgr'));
  mkdirSync(join(p.dir, 'sub', 'low'), { recursive: true });
  const r = run(['go'], { cwd: join(p.dir, 'sub', 'low') });
  assert.equal(r.code, 0, r.out);
});

test('go from a subfolder finds the project above it', (t) => {
  const p = project(t);
  mkdirSync(join(p.dir, 'sub'), { recursive: true });
  const r = run(['go'], { cwd: join(p.dir, 'sub') });
  assert.equal(r.code, 0, r.out);
});

test('a folder holding two ledgers is refused, by --project and from the folder', (t) => {
  const p = project(t);
  cpSync(join(p.dir, '.ledger'), join(p.dir, '.ldgr'), { recursive: true });
  const before = readFileSync(join(p.dir, '.ledger', 'ledger.jsonl'), 'utf8');
  assert.match(p.no('go'), TWO);
  const r = run(['go'], { cwd: p.dir });
  assert.notEqual(r.code, 0, r.out);
  assert.match(r.out, TWO);
  assert.equal(readFileSync(join(p.dir, '.ledger', 'ledger.jsonl'), 'utf8'), before);
});

test('7: a .ldgr/ that has lost its ledger is refused, and nothing is written to a project above it', (t) => {
  const p = project(t), low = join(p.dir, 'sub');
  mkdirSync(low);
  assert.equal(run(['init', '--project', low, '--yes', '--runs', 'agents']).code, 0);
  rmSync(join(low, '.ldgr', 'ledger.jsonl'));
  const before = p.read(), r = run(['task', 'Lost x', '--accept', 'ok', '--step', 'a'], { cwd: low });
  assert.equal(r.code, 1, r.out); assert.match(r.out, /head pin mismatch/);
  assert.equal(p.read(), before);
});

test('8: init on a project in .ldgr/ is refused, and adds no second ledger', (t) => {
  const p = project(t);
  renameSync(join(p.dir, '.ledger'), join(p.dir, '.ldgr'));
  const r = run(['init', '--project', p.dir, '--yes', '--runs', 'agents']);
  assert.equal(r.code, 1, r.out); assert.match(r.out, /holds a project already, in \.ldgr\//);
  assert.ok(!existsSync(join(p.dir, '.ledger')));
});

test('9: a .ldgr/ with no ledger that is not the shared install is refused, never passed over: empty, or a link to nowhere', (t) => {
  for (const make of [(at) => mkdirSync(at), (at) => symlinkSync('nowhere', at)]) {
    const p = project(t), low = join(p.dir, 'sub');
    mkdirSync(low); make(join(low, '.ldgr'));
    const before = p.read(), r = run(['task', 'Lost x', '--accept', 'ok', '--step', 'a'], { cwd: low });
    assert.equal(r.code, 1, r.out); assert.match(r.out, /\.ldgr\/ holds no ledger\n {2}fix: [^\n]*--project/);
    assert.equal(p.read(), before);
  }
});

test('10: the shared install is passed over, wherever LDGR_HOME says it is', (t) => {
  const p = project(t), low = join(p.dir, 'sub'), home = join(low, '.ldgr');
  mkdirSync(home, { recursive: true }); writeFileSync(join(home, 'ldgr.mjs'), '');
  assert.equal(run(['go'], { cwd: low, env: { LDGR_HOME: home } }).code, 0);
  assert.equal(run(['go'], { cwd: low }).code, 1);
});

test('11: --project may name the ledger\'s own folder, such as .ldgr/v0, and nothing is made inside it', (t) => {
  const p = project(t), v0 = join(p.dir, '.ldgr', 'v0');
  mkdirSync(join(p.dir, '.ldgr')); renameSync(join(p.dir, '.ledger'), v0);
  for (const args of [['go'], ['task', 'One', '--accept', 'ok', '--step', 'a'], ['start', 'T1', '--who', 'ana'], ['step', 'T1', '1', '--who', 'ana'], ['done', 'T1', '--who', 'ana', '--evidence', 'test:a'], ['check']]) { const r = run([...args, '--project', v0]); assert.equal(r.code, 0, `${args[0]}: ${r.out}`); }
  assert.match(readFileSync(join(v0, 'ledger.jsonl'), 'utf8'), /"title":"One"/);
  for (const at of [v0, join(p.dir, '.ldgr')]) { const r = run(['init', '--project', at, '--yes', '--runs', 'agents']); assert.equal(r.code, 1, r.out); assert.match(r.out, /a ledger's folder, or in one/); }
  assert.ok(!existsSync(join(v0, '.ledger')) && !existsSync(join(p.dir, '.ldgr', '.ledger')));
});

test('12: a .ldgr/ with no ledger beside an old .ledger/ is refused too, unless it is the shared install', (t) => {
  const p = project(t), at = join(p.dir, '.ldgr');
  mkdirSync(at);
  const before = p.read();
  for (const r of [p.call(['task', 'Lost x', '--accept', 'ok', '--step', 'a']), run(['task', 'Lost x', '--accept', 'ok', '--step', 'a'], { cwd: p.dir })]) { assert.equal(r.code, 1, r.out); assert.match(r.out, /holds no ledger/); }
  assert.equal(p.read(), before);
  assert.equal(p.call(['go'], { env: { LDGR_HOME: at } }).code, 0);
});

test('13: links are followed: none leads init into a .ldgr/, and a linked home is still the home', (t) => {
  const p = project(t), at = join(p.dir, '.ldgr'), link = join(p.dir, 'way');
  renameSync(join(p.dir, '.ledger'), at); symlinkSync(at, link);
  const r = run(['init', '--project', link, '--yes', '--runs', 'agents']);
  assert.equal(r.code, 1, r.out); assert.ok(!existsSync(join(at, '.ledger')));
  assert.equal(run(['go', '--project', link]).code, 0, 'it opens the project it leads to');
  const q = project(t), real = join(q.dir, 'kept'), low = join(q.dir, 'sub');
  mkdirSync(real); mkdirSync(low); symlinkSync(real, join(low, '.ldgr'));
  assert.equal(run(['go'], { cwd: low, env: { LDGR_HOME: real } }).code, 0);
});

test('14: from inside .ldgr/ too, two ledgers are refused; and what holds none never offers an init that would be refused', (t) => {
  const p = project(t), at = join(p.dir, '.ldgr');
  cpSync(join(p.dir, '.ledger'), at, { recursive: true });
  for (const r of [run(['go'], { cwd: at }), run(['go', '--project', at])]) { assert.equal(r.code, 1, r.out); assert.match(r.out, /holds two ledgers/); }
  const q = project(t), bare = join(q.dir, 'sub', '.ldgr');
  mkdirSync(bare, { recursive: true });
  const r = run(['go', '--project', bare]);
  assert.match(r.out, /holds no ledger/); assert.doesNotMatch(r.out, /ldgr init/);
});

test('15: a .ldgr/ or a .ldgr/v0 that is a link is opened, never begun again; and from the folder it leads to nothing reaches another project', (t) => {
  for (const name of [['.ldgr'], ['.ldgr', 'v0']]) {
    const p = project(t), kept = join(p.dir, 'low', 'kept'), at = join(p.dir, 'sub', ...name);
    mkdirSync(join(p.dir, 'low')); mkdirSync(join(at, '..'), { recursive: true });
    cpSync(join(p.dir, '.ledger'), kept, { recursive: true }); symlinkSync(kept, at);
    const before = p.read();
    assert.equal(run(['task', 'Lost x', '--accept', 'ok', '--step', 'a', '--project', at]).code, 0);
    assert.match(readFileSync(join(kept, 'ledger.jsonl'), 'utf8'), /"title":"Lost x"/);
    assert.equal(run(['init', '--project', at, '--yes', '--runs', 'agents']).code, 1);
    const r = run(['task', 'Lost y', '--accept', 'ok', '--step', 'a'], { cwd: kept });
    assert.equal(r.code, 1, r.out); assert.match(r.out, /is a ledger's own folder/);
    assert.equal(p.read(), before); assert.ok(!existsSync(join(kept, '.ledger')));
  }
});

test('16: a ledger inside a ledger\'s folder is refused, and a settings file in a plugin is no project', (t) => {
  const p = project(t), at = join(p.dir, '.ldgr');
  renameSync(join(p.dir, '.ledger'), at); mkdirSync(join(at, 'plugins', 'x'), { recursive: true }); writeFileSync(join(at, 'plugins', 'x', 'config.yaml'), 'a: 1\n');
  assert.equal(run(['go'], { cwd: join(at, 'plugins', 'x') }).code, 0);
  assert.match(run(['go', '--project', join(at, 'plugins', 'x')]).out, /holds no ledger/);
  cpSync(at, join(p.dir, 'kept'), { recursive: true }); renameSync(join(p.dir, 'kept'), join(at, '.ledger'));
  assert.match(p.no('go'), /holds two ledgers/);
});

test('17: a file of the project\'s own called ledger.jsonl changes nothing, in the project or below it', (t) => {
  for (const name of ['.ledger', '.ldgr']) {
    const p = project(t), low = join(p.dir, 'sub');
    if (name === '.ldgr') renameSync(join(p.dir, '.ledger'), join(p.dir, name));
    mkdirSync(low);
    for (const at of [p.dir, low]) { writeFileSync(join(at, 'ledger.jsonl'), '{"mine":1}\n'); writeFileSync(join(at, 'config.yaml'), 'mine: 1\n'); }
    for (const [n, at] of [p.dir, low].entries()) assert.equal(run(['task', `Kept ${n}`, '--accept', 'ok', '--step', 'a'], { cwd: at }).code, 0);
    assert.equal(readFileSync(join(p.dir, name, 'ledger.jsonl'), 'utf8').match(/"title":"Kept \d"/g).length, 2);
  }
  const q = join(project(t).dir, 'sub'); mkdirSync(q); writeFileSync(join(q, 'ledger.jsonl'), '');
  assert.equal(run(['init', '--project', q, '--yes', '--runs', 'agents']).code, 0, 'and a project may begin beside one');
});

test('18: init in a ledger\'s own folder is refused, by whatever way it was reached', (t) => {
  const p = project(t), kept = join(p.dir, 'kept');
  renameSync(join(p.dir, '.ledger'), kept); symlinkSync(kept, join(p.dir, '.ldgr'));
  for (const r of [run(['init', '--yes', '--runs', 'agents'], { cwd: kept }), run(['init', '--yes', '--runs', 'agents'], { cwd: join(p.dir, '.ldgr') }), run(['init', '--project', kept, '--yes', '--runs', 'agents'])]) assert.equal(r.code, 1, r.out);
  assert.ok(!existsSync(join(kept, '.ledger')));
  assert.equal(run(['go', '--project', p.dir]).code, 0);
});

test('19: in every state a ledger\'s folder can be in, however it is reached, no work lands in the project above and no second ledger is made', async (t) => {
  const p = project(t), src = join(p.dir, '.ledger'), before = p.read(), states = {
    whole: (d) => cpSync(src, d, { recursive: true }), lost: (d) => { cpSync(src, d, { recursive: true }); rmSync(join(d, 'ledger.jsonl')); }, noSettings: (d) => { cpSync(src, d, { recursive: true }); rmSync(join(d, 'config.yaml')); },
    empty: (d) => mkdirSync(d), linked: (d) => { cpSync(src, `${d}-kept`, { recursive: true }); symlinkSync(`${d}-kept`, d); }, dangling: (d) => symlinkSync('nowhere', d), aFile: (d) => writeFileSync(d, ''),
  };
  const ledgers = (d) => readdirSync(d, { recursive: true }).filter((f) => /(^|\/)ledger\.jsonl\.head$/.test(String(f))).length, jobs = [];
  for (const [state, make] of Object.entries(states)) for (const names of [['.ldgr'], ['.ldgr', '.ledger'], ['.ledger']]) for (const way of ['root', 'below', 'inside', 'flag', 'flagInside']) for (const cmd of ['task', 'init']) {
    const root = join(p.dir, 'sub', `${state}-${names.join('')}-${way}-${cmd}`), at = join(root, names[0]);
    mkdirSync(join(root, 'low'), { recursive: true });
    for (const n of names) make(join(root, n));
    if (way === 'inside' && !['whole', 'lost', 'noSettings', 'empty', 'linked'].includes(state)) continue;
    const cwd = { root, below: join(root, 'low'), inside: at }[way] ?? root, flag = { flag: root, flagInside: at }[way], was = ledgers(root);
    const args = cmd === 'task' ? ['task', 'Lost', '--accept', 'ok', '--step', 'a'] : ['init', '--yes', '--runs', 'agents'];
    jobs.push(async () => {
      const r = await start([...args, ...(flag ? ['--project', flag] : [])], { cwd }), what = `${state}, ${names.join(' and ')}, ${way}, ${cmd}: ${r.out}`;
      // Beside a folder with no ledger at all, the old name makes no claim, and init from a folder below begins a project there, as it always did.
      if (cmd === 'init' && way === 'below') return;
      if (was) assert.ok(ledgers(root) <= was, `a second ledger: ${what}`);
      if (cmd === 'task' && r.code === 0) assert.ok(readdirSync(root, { recursive: true }).some((f) => /ledger\.jsonl$/.test(String(f)) && readFileSync(join(root, String(f)), 'utf8').includes('"Lost"')), `written elsewhere: ${what}`);
      if (names[0] === '.ldgr' && names.length === 1 && state === 'whole' && cmd === 'task') assert.equal(r.code, 0, `refused a good one: ${what}`);
    });
  }
  await Promise.all(Array.from({ length: 6 }, async () => { for (let j; (j = jobs.shift());) await j(); }));
  assert.equal(p.read(), before, 'the project above is as it was');
});

test('20: gone into through a link, a .ldgr/ is still known for one: whole, with versions in it, or with its ledger and pin lost', (t) => {
  for (const state of ['versions', 'lost']) for (const cmd of [['task', 'Lost', '--accept', 'ok', '--step', 'a'], ['init', '--yes', '--runs', 'agents']]) {
    const p = project(t), kept = join(p.dir, 'low', 'kept'), root = join(p.dir, 'sub'), before = p.read();
    mkdirSync(kept, { recursive: true }); mkdirSync(root); symlinkSync(kept, join(root, '.ldgr'));
    if (state === 'versions') cpSync(join(p.dir, '.ledger'), join(kept, 'v0'), { recursive: true }); else writeFileSync(join(kept, 'config.yaml'), 'name: x\n');
    const r = run(cmd, { cwd: join(root, '.ldgr'), env: { PWD: join(root, '.ldgr') } });
    assert.equal(r.code, 1, `${state}, ${cmd[0]}: ${r.out}`);
    assert.equal(p.read(), before); assert.ok(!existsSync(join(kept, '.ledger')));
  }
});

test('21: a shared install never holds a ledger: LDGR_HOME that names a project\'s .ldgr/ hides nothing; and no project is begun inside .ledger/', (t) => {
  const p = project(t), low = join(p.dir, 'sub'), at = join(low, '.ldgr');
  mkdirSync(low); cpSync(join(p.dir, '.ledger'), at, { recursive: true });
  const before = p.read();
  assert.equal(run(['task', 'Mine', '--accept', 'ok', '--step', 'a'], { cwd: low, env: { LDGR_HOME: at } }).code, 0);
  assert.equal(p.read(), before); assert.match(readFileSync(join(at, 'ledger.jsonl'), 'utf8'), /"Mine"/);
  for (const d of [join(p.dir, '.ledger'), join(p.dir, '.ledger', 'contract')]) assert.equal(run(['init', '--project', d, '--yes', '--runs', 'agents']).code, 1);
});

test('22: a short --project starts from the way in as well: ., v0 and ../.. through a linked .ldgr/', (t) => {
  const p = project(t), kept = join(p.dir, 'low', 'kept'), root = join(p.dir, 'sub'), at = join(root, '.ldgr'), before = p.read();
  mkdirSync(kept, { recursive: true }); mkdirSync(root); symlinkSync(kept, at); cpSync(join(p.dir, '.ledger'), join(kept, 'v0'), { recursive: true });
  const from = (...args) => run(args, { cwd: at, env: { PWD: at } }), TASK = ['task', 'Mine', '--accept', 'ok', '--step', 'a'], NEW = ['init', '--yes', '--runs', 'agents'];
  assert.equal(from(...TASK, '--project', 'v0').code, 0); assert.match(readFileSync(join(kept, 'v0', 'ledger.jsonl'), 'utf8'), /"Mine"/);
  const r = from('go', '--project', '.'); assert.equal(r.code, 1); assert.doesNotMatch(r.out, /ldgr init/);
  for (const d of ['.', 'v1']) assert.equal(from(...NEW, '--project', d).code, 1, d);
  assert.equal(from(...TASK, '--project', '..').code, 1, 'sub holds a .ldgr/ with no ledger of its own');
  assert.equal(p.read(), before); assert.ok(!existsSync(join(kept, '.ledger')) && !existsSync(join(kept, 'v1')));
});

test('23: a shortcut into a project\'s own folder opens that project, as it always did, never the one around the shortcut', (t) => {
  for (const name of ['.ledger', '.ldgr']) {
    const p = project(t), q = project(t), link = join(q.dir, 'way'), before = q.read();
    if (name === '.ldgr') renameSync(join(p.dir, '.ledger'), join(p.dir, name));
    mkdirSync(join(p.dir, 'sub', 'low'), { recursive: true }); symlinkSync(join(p.dir, 'sub', 'low'), link);
    const env = { PWD: link };
    assert.equal(run(['task', 'Mine', '--accept', 'ok', '--step', 'a'], { cwd: link, env }).code, 0);
    assert.equal(run(['task', 'Mine too', '--accept', 'ok', '--step', 'a', '--project', '../..'], { cwd: link, env }).code, 0);
    assert.equal(q.read(), before); assert.equal(readFileSync(join(p.dir, name, 'ledger.jsonl'), 'utf8').match(/"title":"Mine/g).length, 2);
  }
});

test('22: the program in the user\'s own home is passed over too, when LDGR_HOME names another; a damaged project never is', (t) => {
  const user = tmp(t), other = join(user, 'other'), env = { HOME: user, LDGR_HOME: other }, low = join(user, 'work'), go = () => run(['go'], { cwd: low, env });
  for (const at of [join(user, '.ldgr'), other, low]) mkdirSync(at);
  for (const at of [join(user, '.ldgr'), other]) writeFileSync(join(at, 'ldgr.mjs'), '');
  assert.match(go().out, /no \.ldgr\/ here or above/);
  // What holds a ledger, or a project's settings, is no install: it is never passed over.
  writeFileSync(join(user, '.ldgr', 'ledger.jsonl.head'), 'L1 x 1\n');
  assert.doesNotMatch(go().out, /no \.ldgr\/ here or above/);
  rmSync(join(user, '.ldgr', 'ledger.jsonl.head')); writeFileSync(join(user, '.ldgr', 'config.yaml'), 'name: x\n');
  for (const home of [other, '']) { const r = run(['go'], { cwd: low, env: { HOME: user, LDGR_HOME: home } }); assert.notEqual(r.code, 0); assert.doesNotMatch(r.out, /no \.ldgr\/ here or above/, `LDGR_HOME ${home}`); }
  mkdirSync(join(low, '.ldgr'));
  assert.match(go().out, /work\/\.ldgr\/ holds no ledger/);
});
