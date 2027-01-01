// Goals, the approach and practices: kept in the ledger, shown in the brief of every task they apply to, and scored by how work turns out.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { view } from '../core/view.mjs';
import { openProject } from '../core/store.mjs';
import { PACKS } from '../modules/standards.mjs';
import { project } from './helpers.mjs';

const see = (p) => view(openProject(p.dir)).modules.standards;
const flat = (s) => s.replace(/\s+/g, ' ');
const goal = (p, ...more) => p.ok('goal', 'Customers never lose a cent', '--measure', 'wrong balances', '--target', '0 of 200', ...more);

test('a goal needs a measure and a target; its figure moves only with evidence, and its measure never moves', (t) => {
  const p = project(t);
  assert.match(p.no('goal', 'Be good'), /says what is counted/);
  assert.match(p.no('goal', 'Be good', '--measure', 'x'), /good enough/);
  assert.match(goal(p), /^G1 goal recorded/);
  assert.match(p.no('goal', 'G1', '--now', '3 of 200'), /figure needs evidence/);
  assert.match(p.no('goal', 'G1', '--now', '3 of 200', '--evidence', 'just-trust-me'), /figure needs evidence/);
  assert.match(p.no('goal', 'G1', '--now', '3', '--target', '5 of 200', '--evidence', 'test:a'), /does not move/);
  assert.ok(view(openProject(p.dir)).attention.some((a) => /G1 has never been measured/.test(a.why)));
  p.ok('goal', 'G1', '--now', '3 of 200', '--evidence', 'test:a');
  assert.equal(see(p).goals[0].now, '3 of 200');
  assert.match(flat(p.ok('go', 'all')), /Goals G1 Customers never lose a cent\. wrong balances: 3 of 200, target 0 of 200/);
  p.ok('goal', 'Customers never lose anything', '--measure', 'losses', '--target', '0', '--supersedes', 'G1');
  assert.deepEqual(see(p).goals.map((g) => g.superseded), [true, false]);
});

test('a brief carries the goal the task moves, the approach, what is undecided, and only the practices for its area', (t) => {
  const p = project(t);
  goal(p);
  p.ok('goal', 'Pages feel instant', '--measure', 'slow pages', '--target', '5 of 100');
  p.ok('approach', 'Keep every movement, work the balance out', '--tests', 'test first', '--confidence', 'new', '--unknown', 'Does credit expire?');
  p.ok('practice', 'Whole cents only', '--check', 'add 0.10 and 0.20', '--area', 'Money');
  p.ok('practice', 'One main action', '--check', 'ask a stranger', '--area', 'ui');
  p.ok('practice', 'The spec decides', '--check', 'trace refusals', '--area', 'all');
  assert.doesNotMatch(p.task('Take a payment', '--area', 'money', '--moves', 'G1'), /warned/);
  const b = p.ok('brief', 'T1'), f = flat(b);
  for (const want of ['G1 Customers never lose a cent', 'wrong balances: not measured yet, target 0 of 200', 'new: try it first', 'test first', 'Does credit expire? Not decided: do not guess', 'S1 Whole cents only check: add 0.10', 'S3 The spec decides']) assert.ok(f.includes(want), `${want}\n${b}`);
  for (const not of ['Pages feel instant', 'One main action']) assert.ok(!b.includes(not), not);
  assert.match(p.task('No aim'), /warned: no-aim/);
  assert.match(p.no('task', 'x', '--accept', 'y', '--moves', 'G9'), /no goal "G9"/);
});

test('a pass mark is shown whole, however it wraps', (t) => {
  const p = project(t);
  const mark = 'every page and job is asked for the records of clinic B, and 100 percent answer nothing';
  p.ok('task', 'Keep clinics apart', '--accept', mark, '--step', 'a', '--step', 'b');
  const b = p.ok('brief', 'T1');
  assert.ok(flat(b).includes(mark), b);
  for (const l of b.split('\n')) assert.ok(l.length <= 80, l);
});

test('a practice needs a check and an area, is held once, and a crowded area warns', (t) => {
  const p = project(t);
  assert.match(p.no('practice', 'Write good code', '--area', 'all'), /only a wish/);
  assert.match(p.no('practice', 'x', '--check', 'y'), /says where it applies/);
  assert.match(p.no('practice', 'x', '--check', 'y', '--area', 'all', '--from', 'K1'), /no lesson "K1"/);
  p.ok('lesson', 'Repeats were never tested', '--pattern', 'repeats');
  p.ok('practice', 'A repeat never makes two', '--check', 'send it twice', '--area', 'all', '--from', 'K1');
  assert.match(p.no('practice', 'a repeat  never makes TWO', '--check', 'z', '--area', 'all'), /S1 already says this/);
  p.ok('practice', 'A repeat never makes two, even at the same moment', '--check', 'send two together', '--area', 'all', '--supersedes', 'S1');
  assert.deepEqual(see(p).practices.map((x) => [x.id, x.superseded, x.from]), [['S1', true, 'K1'], ['S2', false, null]]);
  for (let i = 0; i < 6; i++) p.ok('practice', `rule ${i}`, '--check', 'c', '--area', 'all');
  assert.match(p.ok('practice', 'one more', '--check', 'c', '--area', 'all'), /warned: many-practices/);
});

test('a practice is scored on the first verdict of the tasks that started with it', (t) => {
  const p = project(t);
  p.task('Before', '--area', 'money');
  p.ok('start', 'T1', '--who', 'ana');
  p.ok('practice', 'Whole cents only', '--check', 'c', '--area', 'money');
  p.task('Fails first', '--area', 'money');
  p.task('Passes', '--area', 'money');
  p.task('Elsewhere', '--area', 'ui');
  const finish = (id, ...results) => { for (const r of results) { if (id !== 'T1') p.ok('start', id, '--who', 'ana'); p.ok('done', id, '--who', 'ana', '--evidence', 'test:a'); p.ok('verdict', id, '--result', r, '--who', 'ben', '--evidence', 'test:a'); if (r === 'fail') p.ok('postmortem', id, '--cause', 'skill', '--resolution', 'retry', '--who', 'ben', '--evidence', 'test:a', 'the first try missed'); } };
  finish('T1', 'pass'); finish('T2', 'fail', 'pass'); finish('T3', 'pass'); finish('T4', 'pass');
  assert.deepEqual([see(p).practices[0].judged, see(p).practices[0].first], [2, 1]);
  assert.match(p.ok('standards'), /held on 2 checked tasks, 1 passed first time/);
});

test('starting packs are added once, and every one has a check', (t) => {
  const p = project(t);
  assert.match(p.ok('standards', '--start', 'base,money'), /7 practices held \(S1 to S7\)/);
  assert.match(p.ok('standards', '--start', 'base'), /already held/);
  assert.match(p.call(['standards', '--start', 'magic']).out, /no pack "magic"/);
  assert.equal(see(p).practices.length, 7);
  for (const [name, [area, basis, rows]] of Object.entries(PACKS)) { assert.ok(area && basis && rows.length <= 7, name); for (const [rule, check] of rows) assert.ok(rule.length <= 200 && check, rule); }
});

test('an approach says how it is tested and how sure anyone is; the newest one stands', (t) => {
  const p = project(t);
  assert.match(p.no('approach', 'Do it well'), /how it will be tested/);
  assert.match(p.no('approach', 'Do it well', '--tests', 'x', '--confidence', '90%'), /use one of: here, elsewhere, new/);
  p.ok('approach', 'First idea', '--tests', 'trial with a limit', '--confidence', 'new');
  p.ok('approach', 'Better idea', '--tests', 'test first', '--confidence', 'here');
  assert.equal(see(p).approach.text, 'Better idea');
  p.ok('module', 'off', 'standards');
  p.ok('check');
  p.ok('module', 'on', 'standards');
  assert.equal(see(p).approach.text, 'Better idea', 'nothing is lost while the module is off');
});

test('two rules in letters that are not Latin are two rules, and the same one typed again is held', (t) => {
  const p = project(t), rule = (text) => ['practice', text, '--check', 'look at it', '--area', 'money', '--who', 'worker-1'];
  p.ok(...rule('金額は整数で数える')); p.ok(...rule('税は最後に丸める')); p.ok(...rule('Округлять один раз'));
  assert.match(p.no(...rule('税は 最後に丸める。')), /S2 already says this/);
});
