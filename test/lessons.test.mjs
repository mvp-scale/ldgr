// Lessons that helped come first. What a task's brief held when it was taken is scored at its first grade, and the counts are shown,
// since few grades mislead.
import assert from 'node:assert/strict';
import test from 'node:test';
import { load, openProject } from '../core/store.mjs';
import { view } from '../core/view.mjs';
import { project } from './helpers.mjs';

const EV = ['--evidence', 'test:a'];
const lesson = (p, text, ...rest) => p.ok('lesson', text, '--pattern', 'r', '--who', 'ana', ...rest);
/** Each task under its own title: the same one typed while it is open is the same task. */
let filed = 0;
const file = (p, ...rest) => p.task(`Split bill ${++filed}`, ...rest).match(/^([TB]\d+) /m)[1];
const take = (p, id) => { p.ok('start', id, '--who', 'ana'); p.ok('done', id, '--who', 'ana', ...EV); };
const grade = (p, id, result) => p.ok('verdict', id, '--result', result, '--who', 'ben', ...EV);
const retry = (p, id) => { p.ok('postmortem', id, '--cause', 'skill', '--resolution', 'retry', '--who', 'ben', ...EV, 'why it failed'); take(p, id); };
/** One task from filing to its first grade. */
function graded(p, result, ...rest) {
  const id = file(p, ...rest);
  take(p, id);
  grade(p, id, result);
  return id;
}
/** The lessons a brief holds, in its order. */
const shown = (p, id) => [...p.ok('brief', id).matchAll(/^lesson +(K\d+) /gm)].map((m) => m[1]);
const flat = (text) => text.replace(/\s+/g, ' ');
const state = (p) => load(openProject(p.dir)).st.mod.knowledge;

test('a lesson that helped comes first, with its count, and the newest keeps a seat so it is tried', (t) => {
  const p = project(t);
  lesson(p, 'Give odd cents first');
  graded(p, 'pass');
  for (const text of ['Second lesson', 'Third lesson', 'Fourth lesson']) lesson(p, text);
  const id = file(p);
  assert.deepEqual(shown(p, id), ['K1', 'K4', 'K3']);
  assert.match(flat(p.ok('brief', id)), /lesson K1 Give odd cents first \(1 of 1 passed first time\)/);
  assert.doesNotMatch(p.ok('brief', id), /Fourth lesson.*passed/, 'a lesson nobody has been graded with shows no count');
});

test('a new lesson keeps one seat even when three have helped', (t) => {
  const p = project(t);
  for (const text of ['one', 'two', 'three']) lesson(p, `Lesson ${text}`);
  graded(p, 'pass');
  lesson(p, 'Lesson four');
  lesson(p, 'Lesson five');
  assert.deepEqual(shown(p, file(p)), ['K3', 'K2', 'K5'], 'two that helped, then the newest untried');
});

test('a lesson shown to work that failed first falls behind one nobody has tried, and only the first grade counts', (t) => {
  const p = project(t);
  lesson(p, 'Round at the end');
  const id = graded(p, 'fail');
  lesson(p, 'Round each share');
  assert.deepEqual(shown(p, file(p)), ['K2', 'K1']);
  retry(p, id);
  grade(p, id, 'pass');
  assert.match(flat(p.ok('lessons')), /K1 \[r\] Round at the end · 0 of 1 passed first time/);
  assert.deepEqual(state(p).scores.K1, { shown: 1, passed: 0 });
});

test('the area still comes first, and within it what helped', (t) => {
  const p = project(t);
  lesson(p, 'Count the cents', '--scope', 'money');
  graded(p, 'pass', '--area', 'money');
  lesson(p, 'Ask early');
  for (const text of ['Say which way', 'Never round twice']) lesson(p, text, '--scope', 'money');
  assert.deepEqual(shown(p, file(p, '--area', 'money')), ['K1', 'K4', 'K3']);
});

test('ldgr lessons lists what helped first, with its count', (t) => {
  const p = project(t);
  lesson(p, 'Older and it helped', '--scope', 'money');
  graded(p, 'pass', '--area', 'money');
  lesson(p, 'Newer and untried');
  assert.equal(p.ok('lessons'), 'K1  [r] Older and it helped (money) · 1 of 1 passed first time\nK2  [r] Newer and untried\n');
});

test('a lesson written while the work is in hand is not scored by it, and view keeps a lesson as it was written', (t) => {
  const p = project(t);
  lesson(p, 'Known before');
  const id = file(p);
  p.ok('start', id, '--who', 'ana');
  lesson(p, 'Learned on the way');
  p.ok('done', id, '--who', 'ana', ...EV);
  grade(p, id, 'pass');
  assert.deepEqual(state(p).held[id], ['K1']);
  assert.deepEqual(state(p).scores, Object.assign(Object.create(null), { K1: { shown: 1, passed: 1 } }));
  for (const row of view(openProject(p.dir)).modules.knowledge.lessons) assert.deepEqual(Object.keys(row), ['id', 'ts', 'text', 'pattern', 'scope', 'superseded', 'replaced_by']);
});

test('what a brief held is kept for the latest grade, whatever the first one scored', (t) => {
  const p = project(t);
  lesson(p, 'First');
  const id = graded(p, 'fail');
  lesson(p, 'Second');
  retry(p, id);
  grade(p, id, 'pass');
  assert.deepEqual(state(p).held[id], ['K2', 'K1']);
});
