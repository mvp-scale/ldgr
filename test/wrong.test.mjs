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
