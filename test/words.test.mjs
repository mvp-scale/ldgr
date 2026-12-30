// One word for each state, the same in the console and in the commands; P is priority and nothing else, and it decides what is worked on
// first, after the owner's focus. What the ledger stores does not change.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { priorityOf } from '../core/engine.mjs';
import { openProject } from '../core/store.mjs';
import { view } from '../core/view.mjs';
import { project } from './helpers.mjs';

const EV = ['--evidence', 'test:a'];
const label = (p, id, days = 0) => view(openProject(p.dir), { now: new Date(Date.now() + days * 864e5).toISOString() }).tasks.find((t) => t.id === id).label;
const inPlan = (p, id) => new RegExp(`${id} \\[([^\\]]+)\\]`).exec(p.ok('go', 'all'))?.[1];

test('work to grade, work to try again and work with no update each have one name, in the console and in the commands', (t) => {
  const p = project(t);
  p.ok('task', 'One', '--accept', 'ok', '--step', 'a'); p.ok('start', 'T1', '--who', 'ana');
  assert.deepEqual([label(p, 'T1'), inPlan(p, 'T1')], ['In progress', 'in progress']);
  assert.equal(label(p, 'T1', 3), 'No update');
  p.ok('done', 'T1', '--who', 'ana', ...EV);
  assert.deepEqual([label(p, 'T1'), inPlan(p, 'T1')], ['To grade', 'to grade']);
  assert.match(p.ok('brief', 'T1'), /^state {4}to grade · attempt 1$/m);
  p.ok('verdict', 'T1', '--result', 'fail', '--who', 'ben', ...EV);
  p.ok('postmortem', 'T1', '--cause', 'skill', '--resolution', 'retry', '--who', 'ana', ...EV, 'why');
  assert.deepEqual([label(p, 'T1'), inPlan(p, 'T1')], ['Failed, try again', 'failed, try again']);
  assert.equal(JSON.parse(p.ok('view')).lanes.find((l) => l.id === 'awaiting').title, 'To grade');
});

test('a bug that is high and hits the whole system is P0, and P decides what comes first, after the owner\'s focus', (t) => {
  assert.deepEqual([priorityOf('high', 'system'), priorityOf('high', 'container'), priorityOf('high', 'code'), priorityOf('low', 'code')], ['P0', 'P1', 'P2', 'P3']);
  const p = project(t), bug = (title, severity, blast) => p.ok('task', title, '--severity', severity, '--blast', blast, ...EV, '--accept', 'ok', '--step', 'a');
  p.ok('task', 'Plain work', '--accept', 'ok', '--step', 'a');
  bug('Small', 'low', 'code'); bug('Wide', 'high', 'container'); bug('Down for all', 'high', 'system'); bug('Local', 'high', 'code');
  const order = () => p.ok('ready').split('\n').map((l) => /^[TB]\d+/.exec(l)?.[0]).filter(Boolean);
  assert.deepEqual(order(), ['B3', 'B2', 'T1', 'B4', 'B1'], 'P0, P1, then plain work beside P2 in the order filed, then P3');
  p.ok('focus', '--order', 'T1', ...EV, 'the owner wants this first');
  assert.equal(order()[0], 'T1');
});

test('a spending plan is an estimate, E1, and a plan filed as P1 before still settles', (t) => {
  const p = project(t, { runs: 'agents,paid-models' });
  assert.match(p.ok('plan', 'P1', '--est', '2'), /^P1 plan recorded/);
  assert.match(p.ok('plan', '--est', '3'), /^E1 plan recorded/);
  p.ok('cost', '--usd', '1', '--plan', 'P1');
  assert.equal(JSON.parse(p.ok('view')).modules.spend.reserved, 3);
});
