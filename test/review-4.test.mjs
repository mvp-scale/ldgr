// Five faults the owner asked to have fixed. Each was reproduced here before it was fixed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { view } from '../core/view.mjs';
import { openProject } from '../core/store.mjs';
import { project } from './helpers.mjs';

const see = (p) => view(openProject(p.dir));
const N = ['--evidence', 'file:n'];
const typed = (p, who) => p.ok('go', ...(who ? ['--who', who] : [])).split('Next\n')[1];
const goal = (p, text = 'Never lose a cent', target = '0 of 200') => p.ok('goal', text, '--measure', 'wrong balances', '--target', target);
const grade = (p, id, result = 'pass', why = 'same') => { p.ok('start', id, '--who', 'ana'); p.ok('done', id, '--who', 'ana', ...N); return p.ok('verdict', id, '--result', result, '--who', 'ben', ...N, why); };
const pass = (p, id) => grade(p, id);

test('1: no field takes a book of text, and the refusal says how many words fit', (t) => {
  const p = project(t), book = 'word '.repeat(80).trim(), before = p.read();
  const tries = { title: ['task', book.slice(0, 180), '--accept', 'a'], accept: ['task', 'Short', '--accept', book], step: ['task', 'Short', '--accept', 'a', '--step', book],
    'wave title': ['wave', '--title', book.slice(0, 180), '--goal', 'g'], 'wave goal': ['wave', '--title', 't', '--goal', book.slice(0, 180)], area: ['task', 'Short', '--accept', 'a', '--area', book],
    goal: ['goal', book.slice(0, 180), '--measure', 'm', '--target', '0 of 1'], measure: ['goal', 'g', '--measure', book, '--target', '0 of 1'], target: ['goal', 'g', '--measure', 'm', '--target', book],
    practice: ['practice', book.slice(0, 180), '--check', 'c', '--area', 'all'], check: ['practice', 'p', '--check', book, '--area', 'all'], 'practice area': ['practice', 'p', '--check', 'c', '--area', book],
    lesson: ['lesson', book.slice(0, 180), '--pattern', 'p'], pattern: ['lesson', 'l', '--pattern', book.slice(0, 180)], who: ['lesson', 'l', '--pattern', 'p', '--who', book], id: ['task', `T${'1'.repeat(40)}`, 'Short', '--accept', 'a'],
    tests: ['approach', 'a', '--tests', book, '--confidence', 'new'], decision: ['decision', book.slice(0, 180), '--area', 'all', ...N], over: ['decision', 'd', '--pick', 'A', '--area', 'a', '--over', `B: ${book.slice(0, 180)}`, ...N] };
  for (const [field, args] of Object.entries(tries)) { const r = p.call(args); assert.notEqual(r.code, 0, `${field} was saved`); assert.match(r.out, /too-long|bad-id/, `${field}: ${r.out}`); }
  assert.equal(p.read(), before, 'nothing is written');
  assert.match(p.no('task', book.slice(0, 180), '--accept', 'a'), /fix: say it in 2-5 words/);
});

test('1: every line the ledger prints says how long its parts may be, and fits its own limits', (t) => {
  const p = project(t);
  p.ok('wave', '--title', 'Money back', '--goal', 'g', '--area', 'payments,database,notifications'); p.task('Give it back', '--wave', 'W1');
  const recon = /: (ldgr task "Recon.*)$/m.exec(typed(p, 'ana'))[1];
  const words = [...recon.matchAll(/"([^"]*)"|(\S+)/g)].map((m) => m[1] ?? m[2]).slice(1);
  p.ok(...words);
  // The lines that file work and save a lesson come when nothing is open: read on a second project.
  const lines = typed(project(t), 'ana');
  assert.match(lines, /ldgr task "title, 2-5 words" --accept "what must be true, with its number, max 12 words"/);
  assert.match(lines, /ldgr lesson "one sentence, max 15 words"/);
});

test('2: the module that holds the approval stays on while work waits for it', (t) => {
  const p = project(t);
  p.ok('wave', '--title', 'Orders', '--goal', 'g', '--area', 'database'); p.task('Store it', '--wave', 'W1');
  assert.match(p.no('start', 'T1', '--who', 'ana'), /wave-not-ready/);
  assert.match(p.no('module', 'off', 'standards'), /standards stays on: W1 waits for research on database/);
  p.ok('drop', 'T1', 'not wanted');
  p.ok('module', 'off', 'standards');
});

test('3: a project does not lock while a part has nothing chosen, and go says what to type', (t) => {
  const p = project(t);
  goal(p); p.task('Book a slot', '--area', 'booking'); pass(p, 'T1'); p.ok('goal', 'G1', '--now', '0 of 200', ...N);
  assert.match(p.ok('go'), /Stage\n {2}proving: nothing is chosen for booking/);
  assert.match(p.no('decision', 'done', '--lock', 'on', ...N), /not ready to lock: nothing is chosen for booking/);
  assert.match(typed(p), /The owner says what booking is built on: ldgr decision .*--pick "<tool or none>" --area booking/);
  assert.doesNotMatch(typed(p), /--lock on/);
  p.ok('decision', 'A row under its slot; nothing is bought', '--pick', 'none', '--area', 'booking', ...N);
  p.owner('foundation', 'yes');
  assert.match(p.ok('go'), /ready to lock/);
  p.owner('decision', 'done', '--lock', 'on', ...N);
});

test('4: finished work is not credited to a goal made after it passed', (t) => {
  const p = project(t), moves = () => see(p).tasks.map((x) => x.moves);
  p.task('Early'); pass(p, 'T1');
  goal(p);
  assert.deepEqual(moves(), [['G1']], 'work done before any goal counts for the first one');
  goal(p, 'Nobody waits'); p.task('Late');
  assert.deepEqual(moves(), [['G1'], ['G1', 'G2']], 'open work moves every goal in force');
  p.ok('goal', 'Never lose a tenth', '--measure', 'm', '--target', '0 of 9', '--supersedes', 'G1');
  assert.deepEqual(moves()[0], ['G3'], 'a goal that replaces another keeps its work');
  assert.ok(!('filed' in see(p).modules.standards.goals[0]), 'kept out of the view');
});

test('5: after two failures of the same kind the next step is a question, and the third try counts', (t) => {
  const p = project(t);
  p.task('Hold the slot');
  const why = (cause = 'skill') => p.ok('postmortem', 'T1', '--cause', cause, '--resolution', 'retry', ...N, 'books twice', '--who', 'ana');
  grade(p, 'T1', 'fail'); assert.match(why(), /next: Do\. Try again with a better idea/);
  grade(p, 'T1', 'fail'); const said = why();
  assert.match(said, /next: Learn\. T1 failed twice the same way\. Ask the owner: ldgr block T1 "/);
  assert.doesNotMatch(said, /Try again/);
  assert.match(typed(p, 'ana'), /T1 failed twice the same way: ldgr block T1 "/);
  assert.doesNotMatch(typed(p, 'ana'), /You take T1/);
  assert.match(p.ok('brief', 'T1'), /next: .*ldgr block T1 "/);
  // The offered command is typed, not only read.
  p.ok('block', 'T1', 'Hold it on the server or in the page?', '--who', 'ana');
  p.ok('answer', 'T1', 'On the server', '--who', 'cy');
  p.ok('start', 'T1', '--who', 'ana');
  assert.match(p.ok('brief', 'T1'), /attempt 3/);
  // An answer still allows another try, and a failure of another kind is not the same failure. It is the third in a row, though.
  p.ok('done', 'T1', '--who', 'ana', ...N); p.ok('verdict', 'T1', '--result', 'fail', '--who', 'ben', ...N, 'slow');
  assert.match(why('tool'), /next: Learn\. T1 failed 3 times running: rewrite its card or drop it/);
});

test('5: a failed task with no reason on record cannot be parked behind a question', (t) => {
  const p = project(t);
  p.task('Hold the slot'); grade(p, 'T1', 'fail');
  assert.match(p.no('block', 'T1', 'what now?', '--who', 'ana'), /bad-transition/);
});

test('5: work set aside on purpose after two failures is left alone', (t) => {
  const p = project(t);
  p.task('Hold the slot');
  for (const how of ['retry', 'pooled']) { grade(p, 'T1', 'fail'); p.ok('postmortem', 'T1', '--cause', 'skill', '--resolution', how, ...N, 'books twice', '--who', 'ana'); }
  assert.doesNotMatch(p.ok('go') + p.ok('brief', 'T1'), /failed twice/);
});
