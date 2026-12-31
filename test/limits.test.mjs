// What may be written: short, once, and read back whole. Older ledgers with longer lines still replay.
import { ledgerIn } from './folder.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { LIMITS, apply, empty, hashOf, replay } from '../core/engine.mjs';
import { project, run, tmp } from './helpers.mjs';

const long = (n) => 'x'.repeat(n);

test('text at the limit is written; one character more is refused and nothing is written', (t) => {
  const p = project(t);
  p.task();
  p.ok('note', 'T1', long(LIMITS.text));
  p.ok('handoff', 'T1', '--did', 'x', '--next', long(LIMITS.text));
  const before = p.read();
  const over = long(LIMITS.text + 1);
  for (const args of [['note', 'T1', over], ['lesson', over, '--pattern', 'p'], ['lesson', 'x', '--pattern', over], ['handoff', '--did', over, '--next', 'x'], ['handoff', '--did', 'x', '--next', over],
    ['task', 'x', '--accept', 'a', '--why', over], ['task', 'x', '--accept', long(LIMITS.field + 1)], ['decision', 'x', '--evidence', `file:${long(LIMITS.field + 1)}`],
    ['decision', 'x', ...Array.from({ length: LIMITS.evidence + 1 }, (_, i) => ['--evidence', `file:${i}`]).flat()]]) {
    assert.match(p.no(...args), /too-long[\s\S]*fix:/, args[0]);
  }
  assert.equal(p.read(), before);
});

test('the same note twice is refused, however it is spaced or cased; another task may have it', (t) => {
  const p = project(t);
  p.task();
  p.task('Do it again');
  p.ok('note', 'T1', 'The cache is per user');
  assert.match(p.no('note', 'T1', 'the cache  is per USER', '--who', 'bo'), /duplicate-note/);
  p.ok('note', 'T2', 'The cache is per user');
});

test('notes past the limit warn, per agent, and a new start counts afresh', () => {
  const st = empty();
  let n = 0;
  const add = (kind, who, extra = {}) => apply(st, { kind, who, ts: new Date().toISOString(), text: `${kind} ${n++}`, task: 'T1', ...extra }).warnings.map((w) => w.rule);
  add('task', 'op', { title: 't', acceptance: ['a'], steps: ['s', 'u'] });
  add('start', 'ana');
  for (let i = 0; i < LIMITS.notes; i++) assert.deepEqual(add('note', 'ana'), []);
  assert.deepEqual(add('note', 'Ana'), ['too-many-notes']);
  assert.deepEqual(add('note', 'bo'), []);
  add('block', 'ana');
  add('start', 'ana');
  assert.deepEqual(add('note', 'ana'), []);
});

test('a ledger written before the limits still replays, and its long task can still be judged', () => {
  const ts = new Date().toISOString();
  const criterion = long(LIMITS.field * 2);
  const E = [{ type: 'test', ref: 'x' }];
  let prev = null;
  const file = [{ kind: 'task', title: 't', acceptance: [criterion] }, { kind: 'note', text: long(5000) }, { kind: 'note', text: long(5000) }, { kind: 'start' }, { kind: 'done', evidence: E }]
    .map((l, i) => { const raw = JSON.stringify({ id: `L${i + 1}`, who: 'ana', ts, text: 't', task: 'T1', ...l, prev }); prev = hashOf(raw); return raw; }).join('\n');
  const st = replay(file);
  assert.equal(st.tasks.T1.notes.length, 2);
  apply(st, { kind: 'verdict', who: 'bo', ts, text: 'ok', task: 'T1', result: 'pass', evidence: E, criteria: [{ criterion, result: 'pass' }] });
  assert.equal(st.tasks.T1.status, 'passed');
});

test('what was learned reaches the next agent whole: brief wraps it, lessons finds it', (t) => {
  const p = project(t);
  p.task();
  const words = 'the export drops rows when a name holds a comma so quote every field before joining and check the count';
  p.ok('note', 'T1', words);
  p.ok('lesson', words, '--pattern', 'csv');
  p.ok('lesson', 'Other thing', '--pattern', 'dates');
  const brief = p.ok('brief', 'T1');
  assert.equal(brief.replace(/\s+/g, ' ').split(words).length, 3, brief);
  for (const l of brief.split('\n')) assert.ok(l.length <= LIMITS.width, l);
  assert.match(p.ok('lessons'), /^K2 .*\nK1 /);
  assert.ok(p.ok('lessons', 'CSV').includes(words));
  assert.ok(!p.ok('lessons', 'csv').includes('K2'));
  assert.match(p.ok('lessons', 'nothing-like-it'), /no lesson matches/);
  for (let i = 0; i < 10; i++) p.ok('lesson', `more ${i}`, '--pattern', 'm');
  assert.match(p.ok('lessons'), /and 2 more/);
});

test('init tells agents about the ledger in AGENTS.md, and never touches one that is there', (t) => {
  const p = project(t);
  const text = readFileSync(join(p.dir, 'AGENTS.md'), 'utf8');
  assert.ok(text.split('\n').length < 30);
  assert.ok(text.includes(`${LIMITS.text} characters`));
  const known = run(['help', 'all', '--project', p.dir]).out;
  for (const [, verb] of text.matchAll(/`ldgr ([a-z-]+)/g)) assert.ok(verb === 'help' || new RegExp(`^ {2}${verb}\\b`, 'm').test(known), verb);
  const mine = join(tmp(t), 'q');
  mkdirSync(mine);
  writeFileSync(join(mine, 'AGENTS.md'), 'mine\n');
  assert.match(run(['init', '--project', mine, '--yes']).out, /AGENTS\.md \(exists: kept[\s\S]*Add this line/);
  assert.equal(readFileSync(join(mine, 'AGENTS.md'), 'utf8'), 'mine\n');
  const people = join(tmp(t), 'r');
  run(['init', '--project', people, '--yes', '--runs', 'people']);
  assert.ok(existsSync(ledgerIn(people)) && !existsSync(join(people, 'AGENTS.md')));
});
