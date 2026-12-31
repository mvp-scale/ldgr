// Lead sees stuck work: an overspent task is named under Next step, and "nothing is open" is said only when nothing is.
import assert from 'node:assert/strict';
import test from 'node:test';
import { project } from './helpers.mjs';

function setup(t) {
  const p = project(t, { runs: 'agents,paid-models', flags: ['--budget', '20'] });
  p.ok('module', 'off', 'standards');
  p.ok('task', 'One', '--accept', 'ok', '--step', 'a', '--budget', '0.5');
  return p;
}

test('case 1: an overspent task is named once, with who decides and what to type, and not called nothing open', (t) => {
  const p = setup(t);
  p.ok('cost', '--usd', '0.6', '--task', 'T1');
  const out = p.ok('go');
  assert.deepEqual(out.split('\n').filter((l) => /T1.*budget/.test(l)), ['  T1 is over budget, $0.600 of $0.500: the captain decides: ldgr budget T1 <usd> "why"']);
  assert.doesNotMatch(out, /nothing is open/);
});

test('case 2: a truly empty project still says nothing is open', (t) => {
  const p = setup(t);
  p.ok('drop', 'T1', 'not wanted');
  const out = p.ok('go');
  assert.match(out, /nothing is open: file the next piece of work/);
  assert.doesNotMatch(out, /has spent its budget/);
});
