// A task's card may name the files it touches. The brief shows them, and a start on files that another agent has in hand is warned about,
// never refused: the list can be out of date, so only the agents can tell whether the two will collide.
import assert from 'node:assert/strict';
import test from 'node:test';
import { atTerminal, project } from './helpers.mjs';

const card = (p, title, files, ...rest) => p.task(title, ...(files ? ['--touches', files] : []), ...rest);
const start = (p, id, who) => p.ok('start', id, '--who', who);
const WARNED = /^warned: shared-files /m;

test('the card names its files, and the brief shows them', (t) => {
  const p = project(t);
  card(p, 'Split a bill', 'split.mjs, ./share.mjs');
  card(p, 'Show shares', null);
  assert.match(p.ok('brief', 'T1'), /^touches {2}split\.mjs, share\.mjs$/m);
  assert.doesNotMatch(p.ok('brief', 'T2'), /^touches/m);
  assert.deepEqual(p.lines().find((l) => l.task === 'T1').touches, ['split.mjs', './share.mjs'], 'kept as typed');
  assert.match(p.ok('help', 'all'), /--touches a\.mjs,b\.mjs/);
});

test('a start on files another has in hand is recorded, and warns with the task, who has it and the files', (t) => {
  const p = project(t);
  card(p, 'Split a bill', 'split.mjs,share.mjs');
  card(p, 'Round the odd cent', './share.mjs,round.mjs,split.mjs');
  assert.doesNotMatch(start(p, 'T1', 'ana'), WARNED, 'nothing else is in hand');
  const out = start(p, 'T2', 'ben');
  assert.match(out, /^T2 start recorded/);
  assert.match(out, /^warned: shared-files \(T2 shares share\.mjs, split\.mjs with T1, which ana has in hand; fix: see where it stands before you change them: ldgr brief T1\)$/m);
  // The command it names works as typed.
  assert.match(p.ok(...out.match(/ldgr (brief T\d+)\)$/m)[1].split(' ')), /^T1 {2}Split a bill/);
  // Typed again it writes nothing, so it warns no second time.
  assert.doesNotMatch(start(p, 'T2', 'ben'), WARNED);
});

test('work that asked is still in hand; finished work, other files and one\'s own are not warned about', (t) => {
  const p = project(t);
  card(p, 'Split a bill', 'split.mjs');
  card(p, 'Round the odd cent', 'split.mjs');
  card(p, 'Other work', 'other.mjs');
  card(p, 'No files', null);
  card(p, 'Last one', 'split.mjs');
  start(p, 'T1', 'ana');
  assert.doesNotMatch(start(p, 'T2', 'ana'), WARNED, 'both are its own');
  assert.doesNotMatch(start(p, 'T3', 'ben'), WARNED);
  assert.doesNotMatch(start(p, 'T4', 'cy'), WARNED);
  p.ok('done', 'T2', '--who', 'ana', '--evidence', 'test:a');
  p.ok('block', 'T1', 'Round half up or to even?', '--type', 'decision', '--who', 'ana');
  assert.match(start(p, 'T5', 'dee'), /T5 shares split\.mjs with T1, which ana has in hand/, 'asked, and still hers');
});

test('a folder covers the files under it, and a long list is counted, not printed whole', (t) => {
  const p = project(t);
  card(p, 'The whole folder', 'src/');
  card(p, 'Five files', 'src/a.mjs,src/b.mjs,src/c.mjs,src/d.mjs,src/e.mjs');
  card(p, 'Beside it', 'src-old/a.mjs');
  start(p, 'T1', 'ana');
  assert.match(start(p, 'T2', 'ben'), /T2 shares src\/a\.mjs, src\/b\.mjs, src\/c\.mjs and 2 more with T1,/);
  assert.doesNotMatch(start(p, 'T3', 'cy'), WARNED);
});

test('it only ever warns: no decision makes it a refusal, and the ledger reads back the same', (t) => {
  const p = project(t);
  for (let n = 1; n <= 8; n++) card(p, `Part ${n}`, 'same.mjs');
  for (let n = 1; n <= 4; n++) start(p, `T${n}`, `agent-${n}`);
  const view = JSON.parse(p.ok('view'));
  const listed = view.rules.warnings.find((w) => w.rule === 'shared-files');
  assert.equal(listed.ready, false, 'three tasks warned, and it is still not offered to be enforced');
  assert.deepEqual(view.rules.enforced, []);
  p.key();
  const made = p.call(['decision', 'Refuse shared files', '--rule', 'shared-files', '--mode', 'enforce', '--evidence', 'file:n'], { env: atTerminal() });
  assert.equal(made.code, 1, made.out);
  assert.match(made.out, /"shared-files" only warns/);
  assert.match(start(p, 'T5', 'agent-5'), /^T5 start recorded[\s\S]*^warned: shared-files \(T5 shares same\.mjs with T1, which agent-1 has in hand, and with 3 more;/m);
  p.ok('check');
  assert.match(p.ok('brief', 'T5'), /^touches {2}same\.mjs$/m);
});
