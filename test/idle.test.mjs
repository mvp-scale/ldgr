// What an agent with nothing in hand reads: the goals before there is any work, that nothing is open and where the project stands once
// there is none, how long work another holds has been silent, and one word for work its wave holds back, wherever it is read.
import assert from 'node:assert/strict';
import test from 'node:test';
import { moved } from './clock.mjs';
import { project } from './helpers.mjs';

const PROOF = ['--evidence', 'command:npm test'];
const go = (p, minutes = 0) => {
  const r = p.call(['go', '--who', 'dee'], moved(minutes));
  assert.equal(r.code, 0, r.out);
  assert.ok(r.out.length / 4 <= 250, `the worker's screen is at most 250 tokens:\n${r.out}`);
  return r.out;
};
const goals = (p) => {
  p.ok('goal', 'Bills split to the cent', '--measure', 'bad bills', '--target', '0 of 200', '--who', 'pam');
  p.ok('goal', 'Shares are shown', '--measure', 'hidden shares', '--target', '0 of 20', '--who', 'pam');
};
const passed = (p) => {
  p.task();
  p.ok('start', 'T1', '--who', 'ana');
  p.ok('done', 'T1', '--who', 'ana', ...PROOF);
  p.ok('verdict', 'T1', '--result', 'pass', '--who', 'ben', ...PROOF);
};

test('goals set and nothing filed: the goals with their IDs, and that nothing is filed', (t) => {
  const p = project(t, { research: 'yes' });
  goals(p);
  const out = go(p);
  assert.match(out, /^Next step\n {2}nothing is filed yet$/m);
  assert.match(out, /^Goals\n {2}G1 Bills split to the cent: not measured, target 0 of 200\n {2}G2 Shares are shown: /m);
  assert.match(out, /ldgr task .*--moves <goal>/);
});

test('nothing open: it says so and where the project stands', (t) => {
  const p = project(t, { research: 'yes' });
  goals(p);
  passed(p);
  const out = go(p);
  assert.match(out, /^Next step\n {2}nothing is open/m);
  assert.match(out, /^Stage\n {2}\S/m);
  assert.doesNotMatch(out, /nothing is filed/);
  // All that is left has passed or been dropped, so a new task that waits for it would wait for nothing: no such line.
  assert.doesNotMatch(out, /must wait for/);
});

test('with work open, neither is said', (t) => {
  const p = project(t);
  p.task();
  assert.doesNotMatch(go(p), /nothing is (open|filed)|^Stage$/m);
});

test('work another agent holds in silence past the limit is marked on its row', (t) => {
  const p = project(t);
  p.task();
  p.task('Other');
  p.ok('start', 'T1', '--who', 'ana');
  assert.match(go(p, 2), /^ {2}T1 \[in progress\] Do it$/m, 'not before the limit');
  assert.match(go(p, 20), /^ {2}T1 \[in progress\] Do it · ana, silent 20 min$/m);
  assert.match(go(p, 5 * 60 + 1), /· ana, silent 5 hours$/m);
  assert.match(go(p, 3 * 24 * 60 + 1), /· ana, silent 3 days$/m);
  assert.match(go(p, 24 * 60 + 1), /· ana, silent 1 day$/m);
});

test('work its wave holds back is waiting wherever its state is said', (t) => {
  const p = project(t, { research: 'yes' });
  goals(p);
  p.ok('wave', 'W1', '--title', 'Split', '--goal', 'A bill splits', '--who', 'pam');
  p.task('Split', '--wave', 'W1', '--area', 'money', '--moves', 'G1');
  p.task('Show', '--needs', 'T1');
  assert.match(go(p), /^ {2}T1 \[waiting\] Split$/m);
  assert.match(p.ok('go', 'all'), /^ {2}T1 \[waiting\] Split/m);
  assert.match(p.ok('brief', 'T1'), /^state {4}waiting · /m);
  assert.match(p.ok('brief', 'T2'), /^needs {4}T1 waiting/m);
  const [task] = JSON.parse(p.ok('view')).tasks;
  assert.deepEqual([task.status, task.label, task.lane], ['waiting', 'Waiting', 'open']);
});
