// Skills and tools on a task's card. A card takes its skill's steps and check when it is filed; an unknown skill only warns, because old
// ledgers hold free words; a skill is scored at a task's first grade and shown in `ready`. A tool's command runs where a card's check
// already runs, and nowhere else.
import { ledgerIn } from './folder.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { project } from './helpers.mjs';

const RUN_CHECK = 'node check.mjs';
/** check.mjs leaves a mark each time it runs, so what ran it, and what did not, can be told. */
const CHECK = "import { appendFileSync } from 'node:fs';\nappendFileSync('ran.txt', 'ran\\n');\nconsole.log(JSON.stringify({ ok: true }));\n";
const write = (path, text) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text); };

/** A project whose own fix skill, drafted and not yet released, names its own check tool. */
function ready(t, options) {
  const p = project(t, options);
  p.ok('draft');
  p.file('check.mjs', CHECK);
  const file = (name) => join(ledgerIn(p.dir), 'contract', 'v1.1', 'patterns', name);
  write(file('tools/check.yaml'), `use_when: a test\nrun: ${RUN_CHECK}\n`);
  write(file('skills/fix.yaml'), 'use_when: broken\nsteps:\n  - a failing check\n  - the fault repaired\nproof: the check, kept as a test\ntool: check\n');
  p.file_ = file;
  p.release = () => cpSync(file(''), join(ledgerIn(p.dir), 'plugins'), { recursive: true });   // in force once in plugins/
  return p;
}
const add = (p, title, ...rest) => p.ok('task', title, '--accept', 'it works', ...rest);
const card = (p, id) => p.lines().find((l) => l.kind === 'task' && l.task === id);
const ran = (p) => existsSync(join(p.dir, 'ran.txt'));
const done = (p, id, who = 'ana') => { p.ok('start', id, '--who', who); for (const n of card(p, id).steps.keys()) p.ok('step', id, String(n + 1), '--who', who); p.ok('done', id, '--who', who, '--evidence', 'test:a'); };
const grade = (p, id, result) => p.ok('verdict', id, '--result', result, '--who', 'ben', '--evidence', 'test:a');

test('a card with no steps takes its skill\'s, and a card with steps keeps them', (t) => {
  const p = ready(t);
  p.release();
  add(p, 'Fix it', '--skill', 'fix');
  add(p, 'Fix it my way', '--skill', 'fix', '--step', 'mine');
  assert.deepEqual(card(p, 'T1').steps, ['a failing check', 'the fault repaired']);
  assert.deepEqual(card(p, 'T2').steps, ['mine']);
  assert.match(add(p, 'Fix it', '--skill', 'fix'), /^already recorded as T1$/m);
});

test('a skill is read only by the brief of a task that names it', (t) => {
  const p = ready(t);
  p.release();
  add(p, 'Fix it', '--skill', 'fix');
  add(p, 'Other');
  assert.match(p.ok('brief', 'T1'), /^proof +the check, kept as a test$/m);
  assert.doesNotMatch(p.ok('brief', 'T2'), /^proof/m);
  assert.doesNotMatch(p.ok('go'), /kept as a test/);
});

test('a name of its own that a project already files work under goes on, and a new one beside it is refused', (t) => {
  const p = project(t);
  p.ok('module', 'off', 'patterns'); p.ok('task', 'Old', '--accept', 'it works', '--skill', 'our-way'); p.ok('module', 'on', 'patterns');
  p.ok('task', 'Next', '--accept', 'it works', '--skill', 'our-way');
  assert.match(p.no('task', 'Typo', '--accept', 'it works', '--skill', 'our-wya'), /unknown-skill: no skill "our-wya"/);
});

test('an unknown skill is refused, before a release of the project\'s own skills and after it', (t) => {
  const p = ready(t);
  assert.match(p.no('task', 'Before', '--accept', 'it works', '--skill', 'nosuch'), /unknown-skill: no skill "nosuch"; skills here: build, fix, research, review/);
  p.release();
  assert.match(p.no('task', 'After', '--accept', 'it works', '--skill', 'nosuch'), /unknown-skill/);
  assert.match(p.no('wave', 'W1', '--title', 'One', '--goal', 'one', '--skill', 'odd'), /unknown-skill: no skill "odd"/);
  p.ok('check');
});

test('a tool is the card\'s check: run at done and verify-all, and by nothing else', (t) => {
  const p = ready(t, { recheck: 'yes' });
  p.release();
  add(p, 'Fix it', '--skill', 'fix');
  assert.equal(card(p, 'T1').rerun, RUN_CHECK);
  for (const args of [['ready'], ['brief', 'T1'], ['go'], ['view'], ['check'], ['draft'], ['start', 'T1', '--who', 'ana']]) p.ok(...args);
  assert.equal(ran(p), false);
  p.ok('step', 'T1', '1', '--who', 'ana');
  p.ok('step', 'T1', '2', '--who', 'ana');
  p.ok('done', 'T1', '--who', 'ana', '--evidence', 'test:a');
  assert.equal(ran(p), true);
});

test('a draft is never run, and with the recheck module off no command is put on a card', (t) => {
  const drafted = ready(t, { recheck: 'yes' });
  add(drafted, 'Fix it', '--skill', 'fix');
  // The core skill of that name is what is in force until the owner releases.
  assert.equal(card(drafted, 'T1').rerun, undefined);
  assert.equal(card(drafted, 'T1').steps.length, 3);

  const off = ready(t);
  off.release();
  add(off, 'Fix it', '--skill', 'fix');
  assert.equal(card(off, 'T1').rerun, undefined);
});

test('a skill is scored at a task\'s first grade, and ready shows it', (t) => {
  const p = ready(t);
  rmSync(p.file_('tools'), { recursive: true });
  write(p.file_('skills/fix.yaml'), 'use_when: broken\nsteps:\n  - repaired\nproof: a test\n');
  p.release();
  add(p, 'One', '--skill', 'fix');
  assert.match(p.ok('ready'), /^T1 {2}- {2}One · fix$/m);
  done(p, 'T1');
  grade(p, 'T1', 'fail');
  p.ok('postmortem', 'T1', '--cause', 'skill', '--resolution', 'retry', '--who', 'ben', '--evidence', 'test:a', 'why');
  p.ok('start', 'T1', '--who', 'cy');
  p.ok('done', 'T1', '--who', 'cy', '--evidence', 'test:b');
  grade(p, 'T1', 'pass');
  add(p, 'Two', '--skill', 'fix');
  done(p, 'T2');
  grade(p, 'T2', 'pass');
  add(p, 'Three', '--skill', 'fix');
  // The retry that passed did not count: only the first grade of each task.
  assert.match(p.ok('ready'), /^T3 {2}- {2}Three · fix: 1 of 2 passed first time$/m);
});

test('with the module off, a card, ready and a brief are what they were', (t) => {
  const p = ready(t);
  p.release();
  p.ok('module', 'off', 'patterns');
  assert.doesNotMatch(add(p, 'Fix it', '--skill', 'nosuch'), /warned: unknown/);
  add(p, 'Two', '--skill', 'fix');
  assert.equal(card(p, 'T2').steps, undefined);
  assert.match(p.ok('ready'), /^T2 {2}- {2}Two$/m);
  assert.doesNotMatch(p.ok('brief', 'T2'), /^proof/m);
});
