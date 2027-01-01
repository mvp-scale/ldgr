// Two lines that could change the wrong thing: `answer`'s fix named T1 whatever waited, and `focus --order` took a task that
// was not there, so the order in force was lost. A fix names only the task that was meant, and a new focus names only what is there.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { test } from 'node:test';
import { hashOf, serialise } from '../core/engine.mjs';
import { load, openProject } from '../core/store.mjs';
import { TYPED, project } from './helpers.mjs';

/** Nothing is written by a refused command; what it said is returned. */
function refused(p, ...args) {
  const before = p.read(), out = p.no(...args);
  assert.equal(p.read(), before, `ldgr ${args.join(' ')} wrote something`);
  return out;
}
const fixOf = (out) => /^ {2}fix: (.*)$/m.exec(out)?.[1];
/** Three tasks; ana asks about those named. */
function filed(t, waiting = [], type = 'access') {
  const p = project(t);
  for (const title of ['One', 'Two', 'Three']) p.task(title);
  for (const id of waiting) {
    p.ok('start', id, '--who', 'ana');
    p.ok('block', id, `Which port for ${id}?`, '--type', type, '--who', 'ana');
  }
  return p;
}
const ANSWER = (id) => `ldgr answer ${id} "the answer, max 15 words" --who <you>`;

test('two wait and the task is mistyped: the fix names the one that was typed', (t) => {
  const p = filed(t, ['T1', 'T2']);
  for (const typed of [['t2', '8080'], ['T2: 8080'], ['t2']]) {
    const out = refused(p, 'answer', ...typed, '--who', 'ben');
    assert.equal(fixOf(out), `name the task whose question you answer: ${ANSWER('T2')}`, typed.join(' '));
    assert.doesNotMatch(out, /T1/);
  }
  // Typed as printed it is no answer.
  assert.match(refused(p, 'answer', 'T2', 'the answer, max 15 words', '--who', 'ben'), /only shows where the answer goes/);
});

test('several wait and none is named: every waiting one is listed, and none is filled in', (t) => {
  const p = filed(t, ['T1', 'T2']);
  const out = refused(p, 'answer', '8080', '--who', 'ben');
  assert.match(out, /^refused: unknown-task: no task was named$/m);
  assert.equal(fixOf(out), `T1 and T2 wait; name the one you answer: ${ANSWER('<id>')}`);
});

test('one waits and none is named: the fix names it', (t) => {
  const p = filed(t, ['T2']);
  assert.equal(fixOf(refused(p, 'answer', '8080', '--who', 'ben')), `name the task whose question you answer: ${ANSWER('T2')}`);
});

test('the task named does not wait, or does not exist: it says so, and lists those that wait', (t) => {
  const p = filed(t, ['T1', 'T2']);
  const list = `T1 and T2 wait; name the one you answer: ${ANSWER('<id>')}`;
  const gone = refused(p, 'answer', 'T9', '8080', '--who', 'ben');
  assert.match(gone, /^refused: unknown-task: no task "T9"$/m);
  assert.equal(fixOf(gone), list);
  const idle = refused(p, 'answer', 'T3', '8080', '--who', 'ben');
  assert.match(idle, /^refused: bad-answer: T3 is not waiting for an answer$/m);
  assert.equal(fixOf(idle), list);
  // One waits, and another was named: it is listed, not filled in.
  const q = filed(t, ['T1']);
  for (const id of ['T3', 'T9', 't3']) assert.equal(fixOf(refused(q, 'answer', id, '8080', '--who', 'ben')), `T1 waits; name the one you answer: ${ANSWER('<id>')}`, id);
});

test('a question of the owner\'s is answered by the line the owner types', (t) => {
  const p = filed(t, ['T1', 'T2'], 'decision');
  assert.equal(fixOf(refused(p, 'answer', 't2', '8080', '--who', 'ben')), `name the task whose question you answer: ${TYPED} answer T2 "your answer" --who owner`);
  assert.equal(fixOf(refused(p, 'answer', '8080', '--who', 'ben')), `T1 and T2 wait; name the one you answer: ${TYPED} answer <id> "your answer" --who owner`);
});

test('nothing waits: as before', (t) => {
  const p = filed(t);
  assert.equal(fixOf(refused(p, 'answer', 'T9', '8080', '--who', 'ben')), 'name the task whose question you answer: ldgr answer T1 "..."');
  assert.equal(fixOf(refused(p, 'answer', 'T1', '8080', '--who', 'ben')), 'ldgr go says what is');
});

test('an answer with no words is refused, and the question still waits', (t) => {
  const p = filed(t, ['T1', 'T2']);
  for (const words of [[], [''], ['  ']]) assert.match(refused(p, 'answer', 'T2', ...words, '--who', 'ben'), /^refused: no-text: /, JSON.stringify(words));
});

const EV = ['--evidence', 'test:x', 'this first'];
const order = (p) => JSON.parse(p.ok('view')).focus.order;

test('focus refuses a task or a wave that is not there, and the order in force stays', (t) => {
  const p = filed(t);
  p.ok('focus', '--order', 'T2', ...EV);
  for (const [typed, said] of [['T1,T99', 'unknown-task: T99 is not a task'], ['T99', 'unknown-task: T99 is not a task'], ['B7', 'unknown-task: B7 is not a task'], ['W9', 'unknown-wave: W9 is not a wave'],
    // Small letters are no id here either, as start and brief have it.
    ['t99', 'unknown-task: t99 is not a task'], ['T1,t2', 'unknown-task: t2 is not a task'], ['w9', 'unknown-wave: w9 is not a wave']]) {
    const out = refused(p, 'focus', '--order', typed, ...EV);
    assert.ok(out.includes(`refused: ${said}\n  fix: the order in force stays; see what is filed: ldgr go all\n`), out);
  }
  assert.deepEqual(order(p), ['T2']);
});

test('focus takes the tasks and waves that are there, and names that are no id', (t) => {
  const p = filed(t);
  p.ok('wave', 'W1', '--title', 'First', '--goal', 'it works');
  p.ok('focus', '--order', 'T3,T1', '--order', 'W1', '--order', 'billing', ...EV);
  assert.deepEqual(order(p), ['T3', 'T1', 'W1', 'billing']);
});

test('an old ledger whose focus names a task that is not there reads as before', (t) => {
  const p = filed(t);
  const { st } = load(openProject(p.dir));
  const raw = serialise(st, { ts: new Date().toISOString(), kind: 'focus', who: 'ana', order: ['T99', 'T2'], text: 'old', evidence: [{ type: 'test', ref: 'x' }] });
  const text = `${p.read()}${raw}\n`;
  writeFileSync(p.ledger, text);
  writeFileSync(p.head, `L${text.split('\n').length - 1} ${hashOf(raw)} ${Buffer.byteLength(text)}\n`);
  p.ok('check');
  assert.deepEqual(order(p), ['T99', 'T2']);
  p.ok('note', 'T1', 'work goes on');
});
