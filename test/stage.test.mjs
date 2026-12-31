// A project goes learning, proving, ready to lock, locked. The stage is worked out from the ledger, and a lock holds the rules, never the work.
import assert from 'node:assert/strict';
import test from 'node:test';
import { changesRules, met } from '../modules/standards.mjs';
import { openProject } from '../core/store.mjs';
import { view } from '../core/view.mjs';
import { project } from './helpers.mjs';

const stage = (p) => /^Stage\n {2}(.*)$/m.exec(p.ok('go'))?.[1];
const finish = (p, id) => { p.ok('start', id, '--who', 'ana'); p.ok('done', id, '--who', 'ana', '--evidence', 'test:a'); p.ok('verdict', id, '--result', 'pass', '--who', 'ben', '--evidence', 'test:b'); };
const GOAL = ['goal', 'No wrong balance', '--measure', 'wrong balances', '--target', '0 of 200'];
const measure = (p, now) => p.ok('goal', 'G1', '--now', now, '--evidence', 'test:count');
const ready = (t) => { const p = project(t); p.ok(...GOAL); p.task(); finish(p, 'T1'); measure(p, '0 of 200'); p.owner('foundation', 'yes'); return p; };

test('a figure is held against its target only when both can be read', () => {
  for (const [now, target, want] of [['0 of 200', '0 of 200', true], ['3 of 200', '0 of 200', false], ['4 of 100', '5 of 100 or fewer', true], ['12 of 100', '5 of 100 or fewer', false], ['95 of 100', '95 of 100 or more', true], ['190 of 200', '95 of 100 or more', true],
    ['90 of 100', 'at least 95 of 100', false], ['0.8 seconds', 'under 1 second', true], ['1,200 ms', 'at most 1000 ms', false], ['97 of 100', '95 of 100', null], ['95 of 100', '95 of 100', true], ['good', '0 of 200', null], ['3', 'nice and quick', null]]) assert.equal(met(now, target), want, `${now} against ${target}`);
});

test('the stage follows the goal: learning, proving, ready to lock', (t) => {
  const p = project(t);
  assert.equal(stage(p), 'learning: no goal yet');
  p.ok(...GOAL); p.task();
  assert.equal(stage(p), 'learning: G1 has not been measured');
  finish(p, 'T1'); measure(p, '3 of 200');
  assert.equal(stage(p), 'proving: G1 is 3 of 200, target 0 of 200');
  p.task(); measure(p, '0 of 200');
  assert.equal(stage(p), 'proving: T2 is not finished');
  finish(p, 'T2');
  assert.equal(stage(p), 'proving: G1 was measured before the last work passed');
  measure(p, '0 of 200');
  assert.equal(stage(p), 'proving: the owner has not said yes to Goals');
  p.owner('foundation', 'yes');
  assert.equal(stage(p), 'ready to lock: every goal is met and nothing is open');
});

test('go asks for the count when the work for a goal has passed, and only then', (t) => {
  const p = project(t), ask = () => /You have counted "wrong balances": ldgr goal G1 --now "<count>" --evidence test:<file> --who <you>/.test(p.ok('go'));
  p.ok(...GOAL); p.task();
  assert.equal(ask(), false);
  finish(p, 'T1');
  assert.equal(ask(), true);
  assert.match(p.ok('go'), /Next step\n {2}G1: count wrong balances, target 0 of 200/);
  measure(p, '0 of 200');
  assert.equal(ask(), false);
});

test('finished work with no goal is asked for one', (t) => {
  const p = project(t);
  p.task();
  assert.doesNotMatch(p.ok('go'), /ldgr goal/);
  finish(p, 'T1');
  assert.match(p.ok('go'), /The owner can say what number shows it worked: ldgr goal "what must be true, max 15 words" --measure "what is counted, max 8 words" --target "0 of 200" --who <you>/);
});

test('a lock needs a project that is ready, holds the rules, and lets the work go on', (t) => {
  const early = project(t);
  early.ok(...GOAL);
  assert.match(early.no('decision', 'Lock it', '--lock', 'on', '--evidence', 'file:n'), /not ready to lock: G1 has not been measured/);
  assert.match(early.no('decision', 'Lock it', '--lock', 'maybe', '--evidence', 'file:n'), /--lock on or --lock off/);
  const p = ready(t);
  assert.match(p.ok('go'), /The owner says to lock it: nothing to type: the owner does this in their own terminal/);
  p.owner('decision', 'It has held for a month', '--lock', 'on', '--who', 'owner', '--evidence', 'file:n');
  assert.match(stage(p), /^locked: by owner, \d{4}-\d\d-\d\d$/);
  for (const args of [['goal', 'New', '--measure', 'x', '--target', '0 of 1'], ['practice', 'New rule', '--check', 'x', '--area', 'all'], ['approach', 'Other', '--tests', 'x', '--confidence', 'new'], ['standards', '--start', 'base'],
    ['module', 'off', 'knowledge']]) assert.match(p.no(...args), /the project is locked[\s\S]*fix: ask the owner: only they unlock it/, args.join(' '));
  assert.ok(changesRules({ kind: 'decision', rule: 'no-steps', mode: 'enforce' }) && changesRules({ kind: 'decision', guard: 90 }) && changesRules({ kind: 'exception' }) && changesRules({ kind: 'release' }));
  // The work, a new count, a lesson, a plain decision and a graded proposal all go on.
  p.task('More'); finish(p, 'T2'); measure(p, '0 of 200'); p.ok('lesson', 'x', '--pattern', 'y'); p.ok('decision', 'Blue', '--area', 'ui', '--evidence', 'file:n');
  p.ok('task', 'Recon: money', '--recon', 'money', '--accept', 'at most 7'); p.ok('start', 'T3', '--who', 'ana'); p.ok('practice', 'Whole cents', '--check', 'x', '--area', 'money', '--from', 'T3', '--who', 'ana');
  p.ok('check');
  p.owner('decision', 'A new market', '--lock', 'off', '--who', 'owner', '--evidence', 'file:n');
  p.ok('practice', 'New rule', '--check', 'x', '--area', 'all');
  assert.doesNotMatch(stage(p), /^locked/);
  p.ok('check');
});

test('no way round a lock: a new goal filed with a count, or a decision that takes an enforced rule back', (t) => {
  const p = project(t);
  p.ok(...GOAL);
  for (const title of ['One', 'Two', 'Three']) p.ok('task', title, '--accept', 'x');
  for (const id of ['T1', 'T2', 'T3']) finish(p, id);
  const warned = p.lines().filter((l) => l.kind === 'warning' && l.rule === 'no-steps').slice(0, 3).flatMap((l) => ['--evidence', `line:${l.id}`]);
  p.owner('decision', 'Steps are needed', '--rule', 'no-steps', '--mode', 'enforce', ...warned);
  measure(p, '0 of 200'); p.owner('foundation', 'yes'); p.owner('decision', 'Lock', '--lock', 'on', '--evidence', 'file:n');
  const D = p.lines().find((l) => l.rule === 'no-steps' && l.kind === 'decision').decision;
  assert.match(p.no('goal', 'Easy', '--measure', 'm', '--target', '0 of 1', '--now', '0 of 1', '--evidence', 'test:x', '--supersedes', 'G1'), /the project is locked/);
  assert.match(p.no('decision', 'Never mind', '--supersedes', D, '--evidence', 'file:n'), /the project is locked/);
  assert.match(p.no('decision', D, 'Again', '--for', p.lines().find((l) => l.decision === D).id, '--evidence', 'file:new'), /the project is locked/);
  measure(p, '0 of 200');
  assert.match(stage(p), /^locked/);
});

test('a locked project refuses a pick, a swap and a yes', (t) => {
  const p = project(t), E = ['--evidence', 'url:https://example.org/page'], LOCKED = /^refused: locked: the project is locked, so its rules do not change\n {2}fix: ask the owner: only they unlock it, /;
  p.ok(...GOAL); p.ok('standards', '--start', 'base');
  p.ok('decision', 'Why', '--pick', 'Postgres', '--area', 'database', ...E); p.ok('decision', 'Why', '--pick', 'Hono', '--area', 'api', ...E);
  p.owner('decision', 'The owner said yes', '--approves', 'database,api', '--evidence', 'file:n', '--who', 'owner');
  p.task(); finish(p, 'T1'); measure(p, '0 of 200'); p.owner('foundation', 'yes');
  p.owner('decision', 'It has held for a month', '--lock', 'on', '--who', 'owner', '--evidence', 'file:n');
  p.ok('task', 'Recon: cache', '--recon', 'cache', '--accept', 'x', '--step', 'look'); p.ok('start', 'T2', '--who', 'ana');
  const before = p.read(), pick = p.lines().find((l) => l.decision === 'D1').id;
  for (const args of [['--pick', 'Redis', '--area', 'cache'], ['--pick', 'none', '--area', 'cache'], ['--pick', 'MongoDB', '--area', 'database', '--supersedes', 'D1', '--who', 'anyone'], ['--approves', 'database'],
    ['--area', 'database', '--supersedes', 'D1'], ['--supersedes', 'D3'], ['--pick', 'Redis', '--area', 'cache', '--from', 'T2', '--who', 'ana']]) assert.match(p.no('decision', 'Use it now', ...args, ...E), LOCKED, args.join(' '));
  assert.match(p.no('decision', 'D1', 'Again', '--for', pick, '--evidence', 'file:new'), LOCKED, 'reopening a pick');
  assert.equal(p.read(), before, 'nothing is written');
  // Work goes on, and a wave added late says who can open it.
  p.ok('decision', 'Blue', '--area', 'ui', '--evidence', 'file:n');
  const LATER = 'W1 waits for the owner to unlock, in their own terminal. Carry on: ldgr go';
  assert.ok(p.ok('wave', '--title', 'Late', '--goal', 'Riders are told', '--area', 'sms').includes(`next: Learn. ${LATER}`));
  p.task('Text the rider', '--wave', 'W1');
  const go = p.ok('go', 'all');
  assert.ok(go.includes('  The owner says to unlock it, so W1 can choose what it is built on: nothing to type: the owner does this in their own terminal\n'), go);
  assert.match(go, /^ {2}T3 \[waiting\] Text the rider/m); assert.doesNotMatch(go, /owner says yes|waits for research/);
  assert.match(p.ok('brief', 'T3'), /\nnext: Learn\. W1 waits for the owner to unlock: ldgr go\s*$/);
  assert.ok(p.no('start', 'T3', '--who', 'ana').includes('\n  fix: ask the owner: only they unlock it, in their own terminal; the Decisions page gives the command\n'));
  // A recon may still look, but what it finds waits for the same unlock.
  p.ok('task', 'Recon: sms', '--recon', 'sms', '--wave', 'W1', '--accept', 'x', '--step', 'look'); p.ok('start', 'T4', '--who', 'ana'); p.ok('done', 'T4', '--who', 'ana', '--evidence', 'test:a');
  assert.ok(p.ok('verdict', 'T4', '--result', 'pass', '--who', 'ben', '--evidence', 'test:b').includes(`next: Learn. T4 passed. ${LATER}`));
  p.ok('check');
});

test('a project is not ready to lock while a tool waits for the owner\'s yes', (t) => {
  const p = ready(t), E = ['--evidence', 'url:https://example.org/page'];
  p.ok('decision', 'Nothing is installed', '--pick', 'none', '--area', 'ui', '--evidence', 'file:n');
  assert.match(stage(p), /^ready to lock/);
  p.ok('decision', 'Why', '--pick', 'Postgres', '--area', 'database', ...E);
  assert.equal(stage(p), 'proving: Postgres for database waits for the owner\'s yes');
  assert.match(p.no('decision', 'Lock it', '--lock', 'on', '--evidence', 'file:n'), /not ready to lock: Postgres for database waits for the owner's yes/);
  assert.doesNotMatch(p.ok('go'), /lock it/);
  p.owner('decision', 'The owner said yes', '--approves', 'database', '--evidence', 'file:n');
  assert.equal(stage(p), 'ready to lock: every goal is met and nothing is open');
  p.owner('decision', 'Lock it', '--lock', 'on', '--who', 'owner', '--evidence', 'file:n');
  const { lock } = view(openProject(p.dir)).modules.standards, l = p.lines().at(-1);
  assert.deepEqual(lock, { id: l.decision, who: 'owner', ts: l.ts });
});
