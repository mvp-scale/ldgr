// Learn, Do, Grade, Repeat: every command has a place, agents are shown only a few, and each command says what comes next.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FLOW, SHORT } from '../core/flow.mjs';
import { STEPS } from '../console/pages/how.js';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MODULES, openProject } from '../core/store.mjs';
import { view } from '../core/view.mjs';
import { KIT, project } from './helpers.mjs';

const verbs = (out) => [...out.matchAll(/^ {2}([a-z][a-z-]*)/gm)].map((m) => m[1]);
const all = { runs: 'people,agents,jobs,paid-models', recheck: 'yes', research: 'yes', journey: 'yes' };

test('every command has one place in the flow, and the short help shows only the few', (t) => {
  const p = project(t, all);
  const long = p.ok('help', 'all'), short = p.ok('help');
  assert.doesNotMatch(long, /^Others/m, 'a new command is given a place in core/flow.mjs');
  const placed = FLOW.flatMap((f) => [...f.verbs, ...f.more]);
  assert.equal(new Set(placed).size, placed.length, 'none is listed twice');
  assert.deepEqual(verbs(short), FLOW.flatMap((f) => f.verbs));
  assert.ok(verbs(short).length < 10 && verbs(long).length > 40);
  for (const v of verbs(short)) assert.ok(verbs(long).includes(v) && SHORT[v], v);
  assert.deepEqual(STEPS.map((s) => s.id), ['Learn', 'Do', 'Grade', 'Repeat']);
  assert.equal(STEPS.map((s) => s.id[0]).join(''), 'LDGR');
});

test('without sessions and knowledge the short help offers only what works', (t) => {
  const p = project(t, { runs: 'people' });
  assert.deepEqual(verbs(p.ok('help')), ['task', 'ready', 'brief', 'start', 'done', 'block', 'verdict', 'serve']);
  p.ok('task', 'x', '--accept', 'y', '--step', 'z'); p.ok('start', 'T1', '--who', 'ana'); p.ok('done', 'T1', '--who', 'ana', '--evidence', 'test:a');
  const out = p.ok('verdict', 'T1', '--result', 'pass', '--who', 'ben', '--evidence', 'test:a');
  assert.match(out, /next: Repeat\. Carry on: ldgr ready/);
});

test('following what the tool says comes next takes a task all the way round, through a fail', (t) => {
  const p = project(t, { runs: 'agents' });
  p.ok('goal', 'It works', '--measure', 'failed runs', '--target', '0 of 10');
  p.ok('standards', '--start', 'base');
  const next = (...args) => /^next: (.*)$/m.exec(p.ok(...args))?.[1] ?? '';
  assert.match(next('task', 'x', '--accept', 'y', '--step', 'z'), /^Learn\. ldgr brief T1, then ldgr start T1/);
  assert.match(next('start', 'T1', '--who', 'ana'), /^Do\. Close each step \(ldgr step T1 1 .*ldgr done T1/);
  p.ok('step', 'T1', '1', '--who', 'ana');
  assert.match(next('done', 'T1', '--who', 'ana', '--evidence', 'test:a'), /^Grade\. A different agent: ldgr verdict T1/);
  assert.match(next('verdict', 'T1', '--result', 'fail', '--who', 'ben', '--evidence', 'test:a'), /^Repeat\. Say why it failed: ldgr postmortem T1/);
  assert.match(next('postmortem', 'T1', '--cause', 'skill', '--resolution', 'retry', '--who', 'ana', '--evidence', 'test:a', 'why'), /^Do\. .*ldgr start T1/);
  assert.match(next('start', 'T1', '--who', 'ana'), /^Do\. When it works, ldgr done T1/);
  p.ok('done', 'T1', '--who', 'ana', '--evidence', 'test:b');
  assert.match(next('verdict', 'T1', '--result', 'pass', '--who', 'ben', '--evidence', 'test:b'), /^Repeat\. Learned something\? ldgr lesson .* Then ldgr go$/);
  assert.match(next('lesson', 'z', '--pattern', 'p'), /^Learn\. ldgr go$/);
  assert.equal(next('task', 'waits', '--accept', 'y', '--step', 'z', '--needs', 'T1').startsWith('Learn.'), true);
  p.ok('task', 'later', '--accept', 'y', '--step', 'z', '--needs', 'T2');
  assert.equal(next('task', 'even later', '--accept', 'y', '--step', 'z', '--needs', 'T3'), '', 'work that has to wait is not offered');
});

test('docs/commands.md lists every command once, in its place, with the few in bold and the right part to switch on', () => {
  const text = readFileSync(join(KIT, 'docs', 'commands.md'), 'utf8');
  const rows = [...text.matchAll(/^\| (\*\*)?([a-z][a-z-]*)(?:\*\*)? \| .* \| `ldgr ([a-z-]+)/gm)];
  for (const [, , verb, example] of rows) assert.equal(example, verb);
  assert.deepEqual(rows.map((r) => r[2]), FLOW.flatMap((f) => [...f.verbs, ...f.more]).filter((v) => v !== 'add'));
  assert.deepEqual(rows.filter((r) => r[1]).map((r) => r[2]), FLOW.flatMap((f) => f.verbs));
  assert.ok(text.includes(`There are ${rows.length}.`));
  for (const m of MODULES.filter((x) => Object.keys(x.verbs ?? {}).length)) {
    const row = new RegExp(`^\\| ${m.id} \\| (\`.*) \\|$`, 'm').exec(text)?.[1] ?? '';
    assert.deepEqual([...row.matchAll(/`([a-z-]+)`/g)].map((x) => x[1]).sort(), Object.keys(m.verbs).sort(), m.id);
  }
});

test('a brief ends with the one thing to type next, whatever state the task is in', (t) => {
  const p = project(t), next = () => p.ok('brief', 'T1').trim().split('\n').at(-1);
  p.task();
  assert.equal(next(), 'next: Do. Before any work: ldgr start T1 --who <you>');
  p.ok('start', 'T1', '--who', 'ana');
  assert.equal(next(), 'next: Do. When it works: ldgr done T1 --who <you> --evidence test:<file>');
  p.ok('block', 'T1', 'which one?', '--who', 'ana');
  assert.equal(next(), 'next: Do. Once it is answered: ldgr start T1 --who ana');
  p.ok('answer', 'T1', 'this one', '--who', 'ben'); p.ok('start', 'T1', '--who', 'ana'); p.ok('done', 'T1', '--who', 'ana', '--evidence', 'test:a');
  assert.equal(next(), 'next: Grade. Not your work? Check it yourself, then: ldgr verdict T1 --result pass|fail --who <you> --evidence test:<file>');
  p.ok('verdict', 'T1', '--result', 'fail', '--who', 'ben', '--evidence', 'test:b');
  assert.match(next(), /^next: Repeat\. Say why it failed: ldgr postmortem T1 /);
  p.ok('postmortem', 'T1', '--cause', 'skill', '--resolution', 'retry', '--who', 'ana', '--evidence', 'test:b', 'why');
  assert.equal(next(), 'next: Do. Before any work: ldgr start T1 --who <you>');
  p.ok('start', 'T1', '--who', 'ana'); p.ok('done', 'T1', '--who', 'ana', '--evidence', 'test:a'); p.ok('verdict', 'T1', '--result', 'pass', '--who', 'ben', '--evidence', 'test:b');
  assert.doesNotMatch(p.ok('brief', 'T1'), /^next:/m);
  p.task('Later', '--needs', 'T1'); p.task('Much later', '--needs', 'T2');
  assert.match(p.ok('brief', 'T3'), /next: Learn\. It waits for T2: ldgr go\s*$/);
});

test('go sends a grader to the brief before the verdict', (t) => {
  const p = project(t);
  p.task(); p.ok('start', 'T1', '--who', 'ana'); p.ok('done', 'T1', '--who', 'ana', '--evidence', 'test:a');
  assert.match(p.ok('go'), /^To grade\n {2}T1 Do it \(ana did it\): ldgr brief T1$/m);
  assert.match(p.ok('go', '--who', 'ben'), /You are about to check T1: ldgr brief T1\n.*You have checked T1: ldgr verdict T1 --result pass\|fail --who ben /);
});

test('a failure already explained and set aside is not asked for its reason again', (t) => {
  const p = project(t);
  p.task(); p.ok('start', 'T1', '--who', 'ana'); p.ok('done', 'T1', '--who', 'ana', '--evidence', 'test:a');
  p.ok('verdict', 'T1', '--result', 'fail', '--who', 'ben', '--evidence', 'test:b');
  p.ok('postmortem', 'T1', '--cause', 'skill', '--resolution', 'pooled', '--who', 'ana', '--evidence', 'test:b', 'why');
  assert.match(p.ok('brief', 'T1'), /next: Do\. Why it failed is on record\. To try again: ldgr start T1 --who <you>\s*$/);
  p.ok('start', 'T1', '--who', 'ana');
});

test('a failure explained and set aside asks for nobody', (t) => {
  const p = project(t), now = () => { const v = view(openProject(p.dir)), { status, lane, tone, label, detail } = v.tasks[0]; return [status, lane, tone, label, detail, v.attention.find((a) => a.id === 'T1' && !a.note)?.type]; };
  p.task(); p.ok('start', 'T1', '--who', 'ana'); p.ok('done', 'T1', '--who', 'ana', '--evidence', 'test:a');
  assert.deepEqual(now(), ['completed', 'awaiting', 'warn', 'Awaiting verdict', 'done, not yet judged', 'Grade']);
  p.ok('verdict', 'T1', '--result', 'fail', '--who', 'ben', '--evidence', 'test:b');
  assert.deepEqual(now(), ['failed', 'needs', 'stop', 'Failed', '', 'Fix']);
  p.ok('postmortem', 'T1', '--cause', 'task-definition', '--resolution', 'pooled', '--who', 'ana', '--evidence', 'test:b', 'The price list is not agreed');
  assert.deepEqual(now(), ['failed', 'open', 'quiet', 'Failed, set aside', 'The price list is not agreed (task-definition)', undefined]);
  assert.match(p.ok('go'), /^Hand out next\n {2}T1 Do it: ldgr brief T1$/m);
  assert.match(p.ok('go', '--who', 'zed').split('Next\n')[1], /^ {2}You take T1: ldgr brief T1\n/);
  // A failure that will be tried again asks for nobody either.
  p.ok('start', 'T1', '--who', 'ana'); p.ok('done', 'T1', '--who', 'ana', '--evidence', 'test:a'); p.ok('verdict', 'T1', '--result', 'fail', '--who', 'ben', '--evidence', 'test:b');
  p.ok('postmortem', 'T1', '--cause', 'skill', '--resolution', 'retry', '--who', 'ana', '--evidence', 'test:b', 'why');
  assert.deepEqual(now().slice(0, 4), ['retry', 'open', 'stop', 'Failed, retrying']);
});
