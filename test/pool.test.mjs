// The pool: a wave pauses when there is nothing to aim for or hold to; a recon proposes; a grade puts it in force; tasks draw only their part.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { view } from '../core/view.mjs';
import { openProject } from '../core/store.mjs';
import { renderPage } from '../console/render.js';
import { project } from './helpers.mjs';

const see = (p) => view(openProject(p.dir));
const flat = (s) => s.replace(/\s+/g, ' ');
const held = (p) => see(p).modules.standards.practices.filter((x) => !x.superseded && !x.proposed).map((x) => x.id);
const recon = (p, ...more) => p.ok('task', 'Recon: money', '--recon', 'money', '--accept', 'a goal and practices', '--step', 'look', ...more);
const propose = (p, id, text = 'Whole cents only') => p.ok('practice', text, '--check', 'add 0.10 and 0.20', '--area', 'money', '--from', id);
const goal = (p, ...more) => p.ok('goal', 'Never lose a cent', '--measure', 'wrong balances', '--target', '0 of 200', ...more);
const explain = (p, id) => p.ok('postmortem', id, '--cause', 'skill', '--resolution', 'retry', '--who', 'ana', '--evidence', 'file:notes', 'the rule was wrong');
const finish = (p, id, result) => { p.ok('done', id, '--who', 'ana', '--evidence', 'file:notes'); return p.ok('verdict', id, '--result', result, '--who', 'ben', '--evidence', 'file:notes'); };

test('a wave with nothing to aim for pauses, a graded recon fills the pool, and the wave goes on', (t) => {
  const p = project(t);
  assert.match(p.ok('wave', '--title', 'Prepaid credit', '--goal', 'Pay ahead', '--area', 'Money'), /next: Learn\. W1 is paused: no goal that can be measured, and no practices for money, and nothing chosen for money\. A short recon first: .*--recon money --wave W1 [^;]*$/);
  p.task('Top up', '--wave', 'W1');
  const before = p.lines().length;
  assert.match(p.no('start', 'T1', '--who', 'ana'), /W1 is paused: no goal that can be measured, and no practices for money, and nothing chosen for money[\s\S]*ldgr task "Recon: money"[\s\S]*ldgr exception T1/);
  assert.equal(p.lines().length, before, 'nothing is written');

  recon(p, '--wave', 'W1');
  assert.match(p.ok('start', 'T2', '--who', 'ana'), /next: Learn\. ldgr brief T2/);
  assert.match(flat(p.ok('brief', 'T2')), /at most three questions.*First here: ldgr lessons money.*--from T2/);
  assert.match(p.no('start', 'T1', '--who', 'cy'), /paused/, 'doing the recon does not open the wave');
  goal(p, '--from', 'T2'); propose(p, 'T2'); p.ok('decision', 'Whole cents need no tool', '--pick', 'none', '--area', 'money', '--evidence', 'file:notes', '--from', 'T2');
  assert.deepEqual(held(p), [], 'a proposal is not held');
  assert.doesNotMatch(p.ok('brief', 'T1'), /Whole cents|Never lose/);
  assert.match(flat(p.ok('brief', 'T2')), /proposes G1 Never lose a cent; wrong balances, target 0 of 200 proposes S1 Whole cents only; \[money\] check/);
  assert.match(p.ok('standards'), /waiting for a grade\n  G1 .*\(T2\)\n  S1/);
  assert.match(renderPage(see(p), 'built', {}), /waiting for a grade[\s\S]*Whole cents only/);
  assert.match(finish(p, 'T2', 'pass'), /next: Do\. What T2 proposed is now held/);

  assert.deepEqual(held(p), ['S1']);
  p.ok('start', 'T1', '--who', 'cy');
  assert.match(flat(p.ok('brief', 'T1')), /aim G1 Never lose a cent.*hold to S1 Whole cents only/);
  p.ok('check');
});

test('a failed or dropped recon puts nothing in force, and a new try proposes again', (t) => {
  const p = project(t);
  recon(p); p.ok('start', 'T1', '--who', 'ana'); propose(p, 'T1');
  assert.match(p.no('practice', 'whole cents ONLY', '--check', 'c', '--area', 'money', '--from', 'T1'), /S1 already says this/);
  finish(p, 'T1', 'fail');
  assert.deepEqual(held(p), []);
  assert.match(p.no('practice', 'Late', '--check', 'c', '--area', 'money', '--from', 'T1'), /not in progress/);
  explain(p, 'T1'); p.ok('start', 'T1', '--who', 'ana'); propose(p, 'T1', 'Whole cents, always'); finish(p, 'T1', 'pass');
  assert.deepEqual(held(p), ['S2'], 'what was failed does not come back');
  recon(p); p.ok('start', 'T2', '--who', 'ana'); propose(p, 'T2', 'Another'); p.ok('drop', 'T2', 'not needed', '--who', 'ana');
  assert.deepEqual(held(p), ['S2']);
});

test('arguing with a practice replaces it only when the argument passes', (t) => {
  const p = project(t);
  p.ok('practice', 'Round at each step', '--check', 'c', '--area', 'money');
  const argue = (id) => p.ok('practice', 'Round once, at the end', '--check', 'c', '--area', 'money', '--supersedes', 'S1', '--from', id);
  recon(p); p.ok('start', 'T1', '--who', 'ana'); argue('T1');
  assert.deepEqual(held(p), ['S1'], 'the old one stands while it is argued');
  finish(p, 'T1', 'fail');
  assert.deepEqual(held(p), ['S1']);
  explain(p, 'T1'); p.ok('start', 'T1', '--who', 'ana'); argue('T1'); finish(p, 'T1', 'pass');
  assert.deepEqual(held(p), ['S3']);
});

test('the pause is judged once for a wave, the owner can waive it, and a wave under way is never stopped', (t) => {
  const p = project(t);
  p.ok('wave', '--title', 'A', '--goal', 'b');
  p.task('One', '--wave', 'W1'); p.task('Two', '--wave', 'W1', '--area', 'ui');
  p.no('start', 'T1', '--who', 'ana');
  p.owner('exception', 'T1', '--rule', 'wave-not-ready', '--evidence', 'file:mail', 'a trial');
  p.ok('start', 'T1', '--who', 'ana');
  // The waiver opened what T1 draws. T2 names an area of its own, which still has nothing.
  assert.match(p.no('start', 'T2', '--who', 'cy'), /T2 is paused: no goal that can be measured, and no practices for ui, and nothing chosen for ui\n/);
  // Work outside a wave is never paused, so it is only sent on to its brief.
  assert.match(p.task('Small fix'), /next: Learn\. ldgr brief T3, then ldgr start T3 --who <you>\s*$/);
  p.ok('start', 'T3', '--who', 'di');
  p.task('Three', '--wave', 'W1'); p.ok('start', 'T4', '--who', 'ed');
});

test('a wave that has its goal and practices starts, and a wrong goal is refused', (t) => {
  const p = project(t);
  goal(p); p.ok('standards', '--start', 'base,money'); p.ok('decision', 'Whole cents need no tool', '--pick', 'none', '--area', 'money', '--evidence', 'file:notes');
  assert.match(p.no('wave', '--title', 'A', '--goal', 'b', '--moves', 'G9'), /no goal "G9"/);
  assert.doesNotMatch(p.ok('wave', '--title', 'A', '--goal', 'b', '--area', 'money', '--moves', 'G1'), /recon/);
  assert.doesNotMatch(p.task('One', '--wave', 'W1'), /no-aim|recon/, 'it takes the goal from its wave');
  p.ok('start', 'T1', '--who', 'ana');
  p.ok('wave', '--title', 'B', '--goal', 'b', '--area', 'money,ui');
  p.task('Two', '--wave', 'W2');
  assert.match(p.no('start', 'T2', '--who', 'ana'), /no practices for ui, and nothing chosen for ui\n/);
});

test('a task draws from its wave unless it names its own part, and lessons reach every task in their area', (t) => {
  const p = project(t);
  goal(p); p.ok('standards', '--start', 'money,ui');
  p.ok('wave', '--title', 'A', '--goal', 'b', '--area', 'money,ui');
  p.task('Both', '--wave', 'W1'); p.task('Only money', '--wave', 'W1', '--area', 'money'); p.task('Only ui', '--area', 'ui');
  p.ok('lesson', 'Round once', '--pattern', 'r', '--scope', 'Money');
  for (let i = 1; i <= 4; i++) p.ok('lesson', `General ${i}`, '--pattern', 'g');
  const [both, money, ui] = ['T1', 'T2', 'T3'].map((id) => p.ok('brief', id));
  assert.ok(/whole cents/.test(both) && /One main action/.test(both));
  assert.ok(/whole cents/.test(money) && !/One main action/.test(money));
  assert.ok(/Round once/.test(both) && /Round once/.test(money) && !/Round once/.test(ui));
  assert.equal(money.match(/^lesson/gm).length, 3, 'the area comes first, then the newest for everyone');
  assert.match(money, /General 4/); assert.doesNotMatch(money, /General 2/);
});
