// Faults the simulation's ladder found, each with the rung that showed it.
import assert from 'node:assert/strict';
import test from 'node:test';
import { project } from './helpers.mjs';

const two = (t) => { const p = project(t); p.ok('task', 'Share link', '--accept', 'x'); p.ok('task', 'Print view', '--accept', 'x'); p.ok('task', 'Page', '--accept', 'x'); return p; };

test('rung 2: work handed over is offered to the next agent, before work nobody has begun', (t) => {
  const p = two(t);
  p.ok('start', 'T2', '--who', 'bo'); p.ok('start', 'T1', '--who', 'ana');
  assert.doesNotMatch(p.ok('go', '--who', 'dee'), /over from/, 'both are still held');
  p.ok('handoff', 'T1', '--did', 'half', '--next', 'the rest', '--who', 'ana');
  const said = p.ok('go', '--who', 'dee');
  assert.match(said, /You take T1 over from ana: ldgr brief T1 --who dee/);
  assert.doesNotMatch(said, /You take T3: /, 'one thing to do, not two');
  assert.doesNotMatch(said, /T2 .*over from|bo is running/);
  p.ok('start', 'T1', '--who', 'dee');
  assert.match(p.ok('go', '--who', 'eli'), /You take T3: /);
});

test('rung 2: the agent that handed its work over is offered it as its own, never from itself', (t) => {
  const p = two(t);
  p.ok('start', 'T1', '--who', 'ana'); p.ok('handoff', 'T1', '--did', 'half', '--next', 'the rest', '--who', 'ana');
  assert.doesNotMatch(p.ok('go', '--who', 'ana'), /over from/);
});

test('rung 2: a waiting task says what it waits for, on the worker\'s and the planner\'s screens', (t) => {
  const p = project(t);
  p.ok('task', 'Split', '--accept', 'x'); p.ok('task', 'Round', '--accept', 'x'); p.ok('task', 'Page', '--accept', 'x', '--needs', 'T1,T2');
  for (const go of [p.ok('go', '--who', 'dee'), p.ok('go', 'all')]) assert.match(go, /T3 \[waiting\] Page · after T1, T2$/m);
});

test('rung 2: a printed line typed with its blanks left in is refused, and nothing is written', (t) => {
  const p = project(t); p.task();
  const before = p.lines().length;
  for (const line of [['start', 'T1', '--who', '<you>'], ['task', 'title, 2-5 words', '--accept', 'it works'], ['task', 'Split', '--accept', 'what must be true, with its number, max 12 words'],
    ['lesson', 'one sentence, max 15 words', '--pattern', 'rounding', '--who', 'ana'], ['lesson', 'Round once', '--pattern', '<tag>', '--who', 'ana'], ['note', 'T1', '<what you chose>', '--who', 'ana'],
    ['start', 'T1', '--who=<you>']]) assert.match(p.no(...line), /refused: "[^\n]*" is a blank to fill in\n {2}fix: /, line.join(' '));
  assert.equal(p.lines().length, before);
  // Words of one's own that only look a little like one are taken.
  p.ok('task', 'Show <b> as text', '--accept', 'a title of at most 5 words');
});
