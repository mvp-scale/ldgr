// Nobody has to remember a command: `go` and `start` print the moves that fit the state the work is in, and only those.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { project } from './helpers.mjs';

const said = (p) => p.ok('go').split('What to type\n')[1] ?? '';
const verbs = (s) => [...s.matchAll(/ldgr ([a-z]+)/g)].map((m) => m[1]);

test('go prints the moves for each state the work is in, then the two that always fit', (t) => {
  const p = project(t);
  assert.deepEqual(verbs(said(p)), ['task', 'lesson']);
  p.task();
  assert.deepEqual(verbs(said(p)), ['brief', 'task', 'task', 'lesson']);
  p.ok('start', 'T1', '--who', 'ana');
  assert.deepEqual(verbs(said(p)), ['done', 'block', 'note', 'brief', 'task', 'task', 'lesson']);
  p.ok('block', 'T1', 'which?', '--who', 'ana');
  assert.deepEqual(verbs(said(p)), ['start', 'answer', 'task', 'task', 'lesson']);
  p.ok('start', 'T1', '--who', 'ana'); p.ok('done', 'T1', '--who', 'ana', '--evidence', 'test:a');
  assert.deepEqual(verbs(said(p)), ['brief', 'verdict', 'task', 'task', 'lesson']);
  assert.match(said(p), /T1 is your own work: nothing to type: tell the owner it waits for a grade/);
  p.ok('verdict', 'T1', '--result', 'fail', '--who', 'ben', '--evidence', 'test:b');
  assert.deepEqual(verbs(said(p)), ['postmortem', 'task', 'task', 'lesson']);
  p.ok('postmortem', 'T1', '--cause', 'skill', '--resolution', 'retry', '--who', 'ana', '--evidence', 'test:b', 'why');
  assert.deepEqual(verbs(said(p)), ['brief', 'task', 'task', 'lesson']);
});

test('go stays short: one task for each state, however many there are', (t) => {
  const p = project(t);
  for (let i = 0; i < 9; i++) p.task(`Piece ${i}`);
  p.ok('start', 'T1', '--who', 'ana'); p.ok('start', 'T2', '--who', 'ben');
  assert.deepEqual(verbs(said(p)), ['done', 'block', 'note', 'brief', 'brief', 'task', 'task', 'lesson']);
});

test('starting work prints the ways it can end', (t) => {
  const p = project(t);
  p.task();
  const out = p.ok('start', 'T1', '--who', 'ana');
  assert.deepEqual(verbs(out.slice(out.indexOf('next:'))).filter((v) => v !== 'step'), ['done', 'block', 'note']);
});

test('a plain task is followed by one next step', (t) => {
  assert.match(project(t).task(), /\nnext: Learn\. ldgr brief T1, then ldgr start T1 --who <you>\s*$/);
});

test('AGENTS.md asks nobody to remember a command', (t) => {
  const text = readFileSync(join(project(t).dir, 'AGENTS.md'), 'utf8');
  assert.deepEqual([...new Set(verbs(text))].filter((v) => v !== 'ready'), ['go']);
  assert.ok(text.split(/\s+/).length < 260, `${text.split(/\s+/).length} words`);
});

test('go shows no command twice in one state, and every one it shows carries what it needs', (t) => {
  const p = project(t);
  p.task(); p.ok('start', 'T1', '--who', 'ana');
  const all = p.ok('go');
  assert.doesNotMatch(all.split('What to type')[0], /ldgr [a-z]/, 'commands are only in the list');
  for (const l of said(p).split('\n').filter((x) => /ldgr (start|done|block|note|verdict|postmortem|lesson)/.test(x))) assert.match(l, /--who <you>/, l);
});

test('go knows who asks: your own work comes first, and lines meant for others are left out', (t) => {
  const p = project(t), mine = (who) => p.ok('go', '--who', who).split('What to type\n')[1];
  p.task('One'); p.task('Two'); p.ok('start', 'T1', '--who', 'ana'); p.ok('start', 'T2', '--who', 'ben');
  assert.match(mine('ben'), /T2 works: ldgr done T2 --who ben /);
  assert.doesNotMatch(mine('ben'), /You take|T1 works|<you>/, 'no line about work ana holds while ben has his own');
  assert.match(mine('cy'), /You take T1 over from ana: ldgr brief T1 --who cy/);
  assert.doesNotMatch(mine('cy'), /ldgr (done|block|note)/);
  p.ok('done', 'T2', '--who', 'ben', '--evidence', 'test:b');
  assert.match(mine('ben'), /T2 is your own work: nothing to type/);
  assert.doesNotMatch(mine('ben'), /ldgr verdict/);
  assert.match(mine('Ana'), /You have checked T2: ldgr verdict T2 .*--who Ana /);
  assert.doesNotMatch(mine('Ana'), /your own work/);
  p.ok('done', 'T1', '--who', 'ana', '--evidence', 'test:a');
  assert.match(mine('ana'), /You have checked T2/); assert.match(mine('ben'), /You have checked T1/);
});

test('taking over what somebody else holds is offered only when nothing is free', (t) => {
  const p = project(t), mine = (who) => p.ok('go', '--who', who).split('What to type\n')[1];
  p.task('One'); p.task('Two'); p.ok('start', 'T1', '--who', 'ana');
  assert.match(mine('cy'), /You take T2: /); assert.doesNotMatch(mine('cy'), /over from/);
  p.ok('start', 'T2', '--who', 'ben');
  assert.match(mine('cy'), /You take T1 over from ana/);
});

test('a finished wave is closed from the list, like everything else', (t) => {
  const p = project(t);
  p.ok('goal', 'g', '--measure', 'm', '--target', '0 of 1'); p.ok('standards', '--start', 'base'); p.ok('wave', '--title', 'A', '--goal', 'b');
  p.task('One', '--wave', 'W1'); p.ok('start', 'T1', '--who', 'ana'); p.ok('done', 'T1', '--who', 'ana', '--evidence', 'test:a'); p.ok('verdict', 'T1', '--result', 'pass', '--who', 'ben', '--evidence', 'test:b');
  const out = p.ok('go', '--who', 'ana');
  assert.doesNotMatch(out.split('What to type')[0], /ldgr [a-z]/);
  assert.match(out, /All the work of W1 has passed, and you close it: ldgr ceremony --closes W1 --who ana "what was learned"/);
  p.ok('ceremony', '--closes', 'W1', '--who', 'ana', 'what was learned');
});
