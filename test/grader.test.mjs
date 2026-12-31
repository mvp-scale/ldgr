// Clear for the grader: what whoever grades work is shown and may say, who is named when they leave without a verdict, and when work that
// keeps failing stops being offered.
import assert from 'node:assert/strict';
import test from 'node:test';
import { project } from './helpers.mjs';

const EV = ['--evidence', 'test:a'];
const flat = (s) => s.replace(/\s+/g, ' ');
/** A task taken, its two steps closed, and handed in. */
const handIn = (p, id, who = 'ana') => {
  p.ok('start', id, '--who', who);
  for (const n of ['1', '2']) p.ok('step', id, n, '--who', who);
  p.ok('done', id, '--who', who, ...EV);
};
const fail = (p, id, ...words) => p.ok('verdict', id, ...words, '--result', 'fail', '--who', 'bo', ...EV);
const why = (p, id, cause) => p.ok('postmortem', id, 'a slip', '--cause', cause, '--resolution', 'retry', '--who', 'cap', ...EV);
const recon = (p) => { p.ok('task', 'Recon: money', '--recon', 'money', '--accept', 'one goal', '--step', 'look'); p.ok('start', 'T1', '--who', 'ana'); };
const PAGE = 'url:https://example.org/page';
const pick = (p, ...more) => p.ok('decision', 'Two shops write at once', '--pick', 'Postgres', '--area', 'money', '--over', 'SQLite: one writer', '--evidence', PAGE, '--from', 'T1', '--who', 'ana', ...more);

test('case 1: whoever grades reads the facts to check apart from the rules to judge', (t) => {
  const p = project(t);
  recon(p);
  p.ok('goal', 'Never lose a cent', '--measure', 'wrong balances', '--target', '0 of 200', '--from', 'T1', '--who', 'ana');
  p.ok('practice', 'Whole cents only', '--check', 'sum the shares', '--area', 'money', '--from', 'T1', '--who', 'ana');
  pick(p);
  assert.match(flat(p.ok('brief', 'T1')), /proposes G1 /, 'work in hand reads as it did');
  p.ok('done', 'T1', '--who', 'ana', ...EV);
  const said = flat(p.ok('brief', 'T1'));
  assert.match(said, /to check Facts: is each true\? Open its page and the code\. D1 money: Postgres, because Two shops write at once; not SQLite: one writer; source url:https:\/\/example\.org\/page to judge New rules: is each useful, and can it be tested\? G1 Never lose a cent; wrong balances, target 0 of 200 S1 Whole cents only; \[money\] check: sum the shares/);
  assert.doesNotMatch(said, /proposes /);
});

test('case 2: a fail with no reason is asked for one sentence, and whoever tries again reads the one given', (t) => {
  const p = project(t);
  p.task('One'); p.task('Two'); p.task('Three');
  handIn(p, 'T1');
  assert.match(flat(p.ok('brief', 'T1')), /to fail Say why: ldgr verdict T1 "why, max 15 words" --result fail --who <you> --evidence test:<file> grade ana did the work\./);
  assert.match(p.ok('help', 'verdict'), /\["why it failed, max 15 words"\]$/m);
  assert.match(fail(p, 'T1'), /^next: Repeat\. Say why it failed: ldgr postmortem T1 .*\n {6}No reason came with this fail: put what you saw in that sentence\.$/m);

  handIn(p, 'T2');
  assert.match(p.no('verdict', 'T2', 'the size is wrong', '--why', 'the file is gone', '--result', 'fail', '--who', 'bo', ...EV), /two reasons, and only one is kept\n {2}fix: say it once, in the quotes: ldgr verdict T2 "why, max 15 words"/);
  assert.match(p.no('verdict', 'T2', 'the size is wrong', '--why', '', '--result', 'fail', '--who', 'bo', ...EV), /two reasons, and only one is kept/, 'an empty one too');
  assert.doesNotMatch(fail(p, 'T2', 'the size is wrong'), /No reason came/);
  assert.match(p.ok('brief', 'T2'), /^failed {3}the size is wrong$/m);
  // The flag other commands take for a reason works here too.
  handIn(p, 'T3');
  assert.doesNotMatch(fail(p, 'T3', '--why', 'the colour is wrong'), /No reason came/);
  assert.match(p.ok('brief', 'T3'), /^failed {3}the colour is wrong$/m);
});

test('case 3: a note on something since replaced is left out of the brief, and the brief says so', (t) => {
  const p = project(t);
  recon(p);
  pick(p);
  p.ok('note', 'T1', 'D1 rests on the first page', '--who', 'ana');
  assert.match(p.ok('brief', 'T1'), /^note {5}D1 rests on the first page$/m, 'a note on what stands is shown');
  p.ok('done', 'T1', '--who', 'ana', ...EV);
  fail(p, 'T1', 'the page says otherwise');
  p.ok('note', 'T1', 'Count in whole cents', '--who', 'bo');
  const struck = p.ok('brief', 'T1');
  assert.doesNotMatch(struck, /D1 rests/);
  assert.match(struck, /^note {5}Count in whole cents$/m);
  assert.match(struck, /^note {5}1 left out: it names D1, since replaced\.$/m);

  const q = project(t);
  q.task('Take a deposit', '--area', 'money');
  q.ok('practice', 'Whole cents only', '--check', 'sum the shares', '--area', 'money');
  q.ok('decision', 'Deposits are a flat fee', '--area', 'money', '--evidence', 'file:n');
  q.ok('note', 'T1', 'D1 and S1 ask for a flat fee', '--who', 'ana');
  q.ok('decision', 'Deposits are 10 percent', '--area', 'money', '--supersedes', 'D1', '--evidence', 'file:n');
  q.ok('practice', 'Round down to the cent', '--check', 'sum the shares', '--area', 'money', '--supersedes', 'S1');
  const said = q.ok('brief', 'T1');
  assert.doesNotMatch(said, /ask for a flat fee/);
  assert.match(said, /^note {5}1 left out: it names D1 and S1, since replaced\.$/m);
});

test('case 4: whoever read finished work and left no verdict is named to the lead', (t) => {
  const p = project(t);
  p.task('One');
  p.ok('start', 'T1', '--who', 'ana');
  p.ok('note', 'T1', 'half way', '--who', 'zed');
  for (const n of ['1', '2']) p.ok('step', 'T1', n, '--who', 'ana');
  p.ok('done', 'T1', '--who', 'ana', ...EV);
  p.ok('note', 'T1', 'handed in', '--who', 'ana');
  assert.doesNotMatch(p.ok('go'), /no verdict/, 'words from before it was done, or from whoever did it, name nobody');
  p.ok('note', 'T1', 'I cannot run it here', '--who', 'Bo');
  assert.match(p.ok('go'), /^To grade\n {2}T1 One \(ana did it\): ldgr brief T1\n {4}Claiming done: T1, Bo left a note and no verdict$/m);
  p.ok('verdict', 'T1', '--result', 'pass', '--who', 'Bo', ...EV);
  assert.doesNotMatch(p.ok('go'), /no verdict/);
});

test('case 5: three fails in a row say stop, and two of a kind still say so in their own words', (t) => {
  const p = project(t);
  p.task('One');
  for (const cause of ['skill', 'tool']) { handIn(p, 'T1'); fail(p, 'T1', 'still wrong'); why(p, 'T1', cause); }
  assert.match(p.ok('go'), /^Hand out next\n {2}T1 One: ldgr brief T1$/m, 'two fails of two kinds: it is offered');
  handIn(p, 'T1'); fail(p, 'T1', 'still wrong');
  const stop = /^ {2}T1 failed 3 times running: rewrite its card or drop it: ldgr brief T1$/m;
  assert.match(p.ok('go'), stop, 'said before the reason is written too');
  assert.match(why(p, 'T1', 'other'), /^next: Learn\. T1 failed 3 times running: rewrite its card or drop it: ldgr go$/m);
  const lead = p.ok('go');
  assert.match(lead, stop);
  assert.equal(lead.match(/T1 failed 3 times/g).length, 1, lead);
  assert.doesNotMatch(lead, /Hand out next|nothing is open/);
  assert.doesNotMatch(p.ok('go', '--who', 'cy'), /You take T1/);
  assert.match(p.ok('ready'), /^nothing is ready$/m);
  assert.match(p.ok('brief', 'T1'), /^next: Learn\. T1 failed 3 times running: rewrite its card or drop it: ldgr go$/m);
  // With its card rewritten, whoever leads may still start it.
  handIn(p, 'T1', 'dee');
  p.ok('verdict', 'T1', '--result', 'pass', '--who', 'bo', ...EV);
  assert.doesNotMatch(p.ok('go'), /times running/);

  const q = project(t);
  q.task('One');
  for (let n = 0; n < 3; n += 1) { handIn(q, 'T1'); fail(q, 'T1', 'still wrong'); why(q, 'T1', 'skill'); }
  assert.match(q.ok('go'), /T1 failed twice the same way/);
  assert.doesNotMatch(q.ok('go') + q.ok('brief', 'T1'), /times running/);
});

test('also: a note left after the work was handed in keeps nobody from grading it', (t) => {
  const p = project(t);
  p.task('One');
  p.ok('start', 'T1', '--who', 'ana');
  for (const n of ['1', '2']) p.ok('step', 'T1', n, '--who', 'ana');
  p.ok('done', 'T1', '--who', 'ana', ...EV);
  p.ok('note', 'T1', 'I looked at it', '--who', 'bo');
  assert.match(p.no('verdict', 'T1', '--result', 'pass', '--who', 'ana', ...EV), /^refused: self-verdict: /);
  assert.match(p.ok('go', '--who', 'bo'), /You have checked T1: ldgr verdict T1 --result pass\|fail --who bo /);
  assert.match(p.ok('brief', 'T1', '--who', 'bo'), /^next: Grade\. Not your work\?/m);
  p.ok('verdict', 'T1', '--result', 'pass', '--who', 'bo', ...EV);
});

test('also: what waits beside work in hand is said so where the lead hands out next, after what is free', (t) => {
  const p = project(t);
  p.task('One', '--touches', 'a.mjs'); p.task('Two', '--touches', 'a.mjs'); p.task('Three', '--touches', 'b.mjs');
  p.ok('start', 'T1', '--who', 'ana');
  assert.match(p.ok('go'), /^Hand out next\n {2}T3 Three: ldgr brief T3\n {2}T2 Two \(waits beside T1\): ldgr brief T2$/m);

  // Nothing in hand: two ready tasks that name one file are not both free, on this line as on the Agents line.
  const q = project(t);
  q.ok('module', 'off', 'standards');
  q.ok('wave', '--title', 'Round one', '--goal', 'All done');
  for (const [title, file] of [['One', 'a.mjs'], ['Two', 'a.mjs'], ['Three', 'b.mjs']]) q.task(title, '--touches', file, '--wave', 'W1');
  const lead = q.ok('go');
  assert.match(lead, /free now: T1, T3 · T2 waits beside T1$/m);
  assert.match(lead, /^Hand out next\n {2}T1 One: ldgr brief T1\n {2}T3 Three: ldgr brief T3\n {2}T2 Two \(waits beside T1\): ldgr brief T2$/m);
});
