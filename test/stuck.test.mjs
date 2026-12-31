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

test('case 1: an overspent task is held under Next step, not called nothing open', (t) => {
  const p = setup(t);
  p.ok('cost', '--usd', '0.6', '--task', 'T1');
  const out = p.ok('go');
  assert.match(out, /^ {2}T1 has spent its budget: the captain decides$/m);
  assert.doesNotMatch(out, /nothing is open/);
});

test('case 2: a truly empty project still says nothing is open', (t) => {
  const p = setup(t);
  p.ok('drop', 'T1', 'not wanted');
  const out = p.ok('go');
  assert.match(out, /nothing is open: file the next piece of work/);
  assert.doesNotMatch(out, /has spent its budget/);
});
