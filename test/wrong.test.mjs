// A command typed wrongly: the answer names the right form of that one command, and never sends an agent off to read all of them.
import assert from 'node:assert/strict';
import test from 'node:test';
import { SHORT } from '../core/flow.mjs';
import { MODULES } from '../core/store.mjs';
import { project } from './helpers.mjs';

test('an invented flag on any of the few commands is refused with the right form', (t) => {
  const p = project(t);
  p.task();
  for (const verb of ['task', 'start', 'done', 'block', 'verdict', 'lesson']) {
    const said = p.no(verb, ...(['task', 'lesson'].includes(verb) ? ['words'] : ['T1']), '--invented', 'x');
    assert.match(said, new RegExp(`^refused: ${verb} does not take --invented\\n`), verb);
    assert.ok(said.includes(`fix: ldgr ${SHORT[verb][0]}`), said);
  }
  assert.equal(p.lines().filter((l) => l.kind !== 'task').length, p.lines().length - 1, 'nothing was written');
});

test('an invented flag on any other writing command shows how that one is used', (t) => {
  const p = project(t);
  assert.match(p.no('note', 'T1', 'x', '--invented', 'x'), /fix: ldgr note <id> "what you learned"/);
  assert.match(p.no('assumption', 'x', '--invented', 'x'), /fix: ldgr assumption "one sentence"/);
});

test('an unknown command points to the few, not to all of them', (t) => {
  const said = project(t).no('assign', 'T1', '--to', 'ben');
  assert.match(said, /unknown verb "assign"/);
  assert.match(said, /fix: ldgr help shows the few you need/);
});

test('a flag of a module that is off still says which module', (t) => {
  const off = MODULES.find((m) => m.id === 'journey');
  assert.ok(off.extend.task.flags.includes('--capability'));
  assert.match(project(t).no('task', 'x', '--accept', 'y', '--capability', 'z'), /--capability belongs to the journey module, which is off/);
});

test('a task id left out, or run into the words, is asked for by name', (t) => {
  const p = project(t);
  p.task(); p.ok('start', 'T1', '--who', 'ana');
  for (const verb of ['note', 'block', 'drop']) {
    const said = p.no(verb, 'T1: the test is still to do', '--who', 'ana');
    assert.match(said, new RegExp(`which task\\? ${verb} names one first`), said);
    assert.match(said, new RegExp(`fix: ldgr ${verb} T1 `));
  }
});

test('work that waits for a grade, or has passed, says what to do instead', (t) => {
  const p = project(t);
  p.task(); p.ok('start', 'T1', '--who', 'ana'); p.ok('done', 'T1', '--who', 'ana', '--evidence', 'test:a');
  assert.match(p.no('block', 'T1', 'who can grade this?', '--who', 'ana'), /T1 is done and waits for a different agent to grade it[\s\S]*fix: nothing more to record: tell the owner if nobody else can/);
  p.ok('verdict', 'T1', '--result', 'pass', '--who', 'ben', '--evidence', 'test:b');
  assert.match(p.no('start', 'T1', '--who', 'ana'), /T1 has passed[\s\S]*fix: file the new work: ldgr task/);
});

test('a name is welcome on every command, also one that only reads', (t) => {
  const p = project(t);
  p.task();
  for (const args of [['brief', 'T1'], ['ready'], ['go'], ['check'], ['lessons'], ['standards'], ['rules']]) p.ok(...args, '--who', 'ana');
});

test('starting what is already started says how to finish it', (t) => {
  const p = project(t);
  p.task(); p.ok('start', 'T1', '--who', 'ana');
  assert.match(p.ok('start', 'T1', '--who', 'ana'), /already recorded as T1[\s\S]*ldgr done T1 --who <you> --evidence test:<file>/);
});

test('the word ldgr typed twice is taken as typed once', (t) => {
  const p = project(t);
  p.task();
  assert.match(p.ok('ldgr', 'brief', 'T1'), /next: Do\. Before any work/);
  p.ok('ldgr', 'start', 'T1', '--who', 'ana');
});

test('work in hand is taken over only once it frees, and only its holder finishes it', (t) => {
  const p = project(t);
  p.task(); p.ok('start', 'T1', '--who', 'ana');
  assert.match(p.ok('brief', 'T1', '--who', 'cy'), /next: Learn\. ana has T1: it frees in 30 min, or at once with ana's handoff/);
  assert.match(p.ok('start', 'T1', '--who', 'Ana'), /already recorded as T1/);
  p.no('start', 'T1', '--who', 'cy');
  p.ok('handoff', 'T1', '--did', 'half of it', '--next', 'the rest', '--who', 'ana');
  p.ok('start', 'T1', '--who', 'cy');
  assert.match(p.ok('brief', 'T1', '--who', 'cy'), /next: Do\. When it works/);
  assert.match(p.no('done', 'T1', '--who', 'ana', '--evidence', 'test:x'), /not-owner: cy has T1/);
  p.ok('done', 'T1', '--who', 'cy', '--evidence', 'test:x');
  // Both had a hand in it, so neither grades it.
  for (const who of ['ana', 'cy']) p.no('verdict', 'T1', '--result', 'pass', '--who', who, '--evidence', 'test:y');
  p.ok('verdict', 'T1', '--result', 'pass', '--who', 'ben', '--evidence', 'test:y');
  assert.match(p.ok('brief', 'T1'), /attempt 1/);
  p.ok('check');
});

test('work started with no steps: the advice is something that can still be typed', (t) => {
  const p = project(t);
  p.ok('task', 'Fix cent rounding', '--accept', '1.005 rounds to 1.01');
  const said = /warned: no-steps \((.*)\)/.exec(p.ok('start', 'T1', '--who', 'ana'))[1];
  // Nothing adds steps to work that is filed, so the advice is for the next filing, and names the flag.
  assert.match(said, /when you file work.*--step/); assert.doesNotMatch(said, /give it/);
  assert.ok(said.length < 90, said);
});
