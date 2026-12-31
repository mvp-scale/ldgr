// Nobody has to remember a command: `go` and `start` print the moves that fit the state the work is in, and only those.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { moved } from './clock.mjs';
import { project } from './helpers.mjs';

const go = (p, who) => p.ok('go', ...(who ? ['--who', who] : []));
const next = (p, who) => go(p, who).split('Next\n')[1] ?? '';
const verbs = (s) => [...s.matchAll(/ldgr ([a-z]+)/g)].map((m) => m[1]);

test('go prints the moves for each state the work is in, then the two that always fit', (t) => {
  const p = project(t);
  assert.deepEqual(verbs(go(p)), ['goal', 'task', 'lesson']);
  p.task();
  assert.deepEqual(verbs(go(p)), ['brief']);
  p.ok('start', 'T1', '--who', 'ana');
  assert.deepEqual(verbs(go(p, 'ana')), ['brief', 'step', 'done', 'block', 'note']);
  assert.deepEqual(verbs(go(p, 'zed')), ['brief']);
  p.ok('block', 'T1', 'which?', '--who', 'ana');
  assert.deepEqual(verbs(go(p, 'ana')), ['start']);
  assert.deepEqual(verbs(go(p)), ['answer']);
  p.ok('answer', 'T1', 'that one', '--who', 'ben');
  p.ok('start', 'T1', '--who', 'ana'); p.ok('done', 'T1', '--who', 'ana', '--evidence', 'test:a');
  assert.deepEqual(verbs(go(p)), ['brief']);
  assert.deepEqual(verbs(go(p, 'ben')), ['brief', 'verdict']);
  assert.match(go(p, 'ana'), /T1 is your own work: nothing to type: tell the owner it waits for a grade/);
  p.ok('verdict', 'T1', '--result', 'fail', '--who', 'ben', '--evidence', 'test:b');
  assert.deepEqual(verbs(go(p)), ['postmortem']);
  p.ok('postmortem', 'T1', '--cause', 'skill', '--resolution', 'retry', '--who', 'ana', '--evidence', 'test:b', 'why');
  assert.deepEqual(verbs(go(p)), ['brief']);
  p.ok('start', 'T1', '--who', 'ana'); p.ok('done', 'T1', '--who', 'ana', '--evidence', 'test:a'); p.ok('verdict', 'T1', '--result', 'pass', '--who', 'ben', '--evidence', 'test:b');
  assert.deepEqual(verbs(go(p)), ['goal', 'task', 'task', 'lesson']);
});

test('go stays short: one task for each state, however many there are', (t) => {
  const p = project(t);
  for (let i = 0; i < 9; i++) p.task(`Piece ${i}`);
  p.ok('start', 'T1', '--who', 'ana'); p.ok('start', 'T2', '--who', 'ben');
  assert.deepEqual(verbs(go(p, 'ana')), ['brief', 'step', 'done', 'block', 'note']);
  assert.deepEqual(verbs(next(p, 'zed')), ['brief']);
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
  // 260 words of how to work, and 20 for where the program is and the one line that installs it.
  assert.ok(text.split(/\s+/).length < 280, `${text.split(/\s+/).length} words`);
});

test('go shows no command twice in one state, and every one it shows carries what it needs', (t) => {
  const p = project(t);
  p.task(); p.ok('start', 'T1', '--who', 'ana');
  assert.doesNotMatch(go(p, 'ana').split('Next\n')[0], /ldgr [a-z]/, 'commands are only in the list');
  for (const who of [undefined, 'ana', 'zed']) {
    const shown = go(p, who).split('\n').filter((l) => /ldgr [a-z]/.test(l));
    assert.equal(new Set(shown).size, shown.length, shown.join('\n'));
    for (const l of shown.filter((x) => /ldgr (start|done|block|note|verdict|postmortem|lesson)/.test(x))) assert.match(l, /--who /, l);
  }
});

test('go knows who asks: your own work comes first, and lines meant for others are left out', (t) => {
  const p = project(t), mine = (who) => p.ok('go', '--who', who).split('Next\n')[1];
  p.task('One'); p.task('Two'); p.ok('start', 'T1', '--who', 'ana'); p.ok('start', 'T2', '--who', 'ben');
  assert.match(mine('ben'), /it works: ldgr done T2 --who ben /);
  assert.doesNotMatch(mine('ben'), /You take|T1|<you>/, 'no line about work ana holds while ben has his own');
  assert.match(mine('cy'), /ana has T1: it frees in 30 min, or at once with ana's handoff/);
  assert.doesNotMatch(mine('cy'), /You take|ldgr (start|done|block|note)/);
  assert.match(p.call(['go', '--who', 'cy'], moved(31)).stdout, /You take T1 over from ana: ldgr brief T1 --who cy/);
  p.ok('done', 'T2', '--who', 'ben', '--evidence', 'test:b');
  assert.match(mine('ben'), /T2 is your own work: nothing to type/);
  assert.doesNotMatch(mine('ben'), /ldgr verdict/);
  p.ok('done', 'T1', '--who', 'ana', '--evidence', 'test:a');
  assert.match(mine('Ana'), /You have checked T2: ldgr verdict T2 .*--who Ana /);
  assert.doesNotMatch(mine('Ana'), /your own work/);
  assert.match(mine('ana'), /You have checked T2/); assert.match(mine('ben'), /You have checked T1/);
});

test('taking over what somebody else holds is offered only when nothing is free', (t) => {
  const p = project(t), mine = (who) => p.ok('go', '--who', who).split('Next\n')[1];
  p.task('One'); p.task('Two'); p.ok('start', 'T1', '--who', 'ana');
  assert.match(mine('cy'), /You take T2: /); assert.doesNotMatch(mine('cy'), /over from/);
  assert.doesNotMatch(mine('cy'), /ana has T1/);
  p.ok('start', 'T2', '--who', 'ben');
  assert.match(mine('cy'), /ana has T1: it frees in \d+ min/);
  assert.match(p.call(['go', '--who', 'cy'], moved(31)).stdout, /You take T1 over from ana/);
});

test('a finished wave is closed from the list, like everything else', (t) => {
  const p = project(t);
  p.ok('goal', 'g', '--measure', 'm', '--target', '0 of 1'); p.ok('standards', '--start', 'base'); p.ok('wave', '--title', 'A', '--goal', 'b');
  p.task('One', '--wave', 'W1'); p.ok('start', 'T1', '--who', 'ana'); p.ok('done', 'T1', '--who', 'ana', '--evidence', 'test:a'); p.ok('verdict', 'T1', '--result', 'pass', '--who', 'ben', '--evidence', 'test:b');
  const out = p.ok('go', '--who', 'ana');
  assert.doesNotMatch(out.split('Next\n')[0], /ldgr [a-z]/);
  assert.match(out, /All the work of W1 has passed, and you close it: ldgr ceremony --closes W1 --who ana "what was learned"/);
  p.ok('ceremony', '--closes', 'W1', '--who', 'ana', 'what was learned');
});
