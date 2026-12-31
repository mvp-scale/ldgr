// The ledger file: a cut, edited or reordered file is refused; the head pin and its one repair; a dead process's lock; many writers at
// once; the verbs that write every kind of line; and released contract versions.
import { ledgerIn } from './folder.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { view } from '../core/view.mjs';
import { openProject } from '../core/store.mjs';
import { faulty, project, run, start, tmp } from './helpers.mjs';

/** A project with a few lines in it. */
function seeded(t) {
  const p = project(t);
  p.task('First thing');
  p.ok('start', 'T1', '--who', 'ana');
  p.ok('note', 'T1', 'halfway there', '--who', 'ana');
  return p;
}
const raw = (p) => p.read().split('\n').filter(Boolean);
const put = (p, list) => writeFileSync(p.ledger, list.map((l) => `${l}\n`).join(''));

test('a new project replays, with the release of its rules on the record and pinned', (t) => {
  const p = project(t);
  assert.deepEqual(p.lines().map((l) => l.kind), ['release']);
  assert.match(readFileSync(p.head, 'utf8'), /^L1 [0-9a-f]{64} \d+\n$/);
  assert.match(p.ok('check'), /ledger replays: 1 lines.*head pin holds; contract intact/);
});

test('a truncated tail is refused: a whole line, part of a line, or everything', (t) => {
  const p = seeded(t);
  const whole = raw(p);
  put(p, whole.slice(0, -1));
  assert.match(p.no('check'), /head pin mismatch/);
  assert.match(p.no('note', 'T1', 'more'), /refused: head pin mismatch/);
  assert.equal(raw(p).length, 3, 'nothing was appended to a file that lost a line');
  put(p, whole);
  p.ok('check');
  writeFileSync(p.ledger, p.read().slice(0, -20));
  assert.match(p.no('check'), /cut off|not one complete JSON record/);
  assert.match(p.no('pin-head'), /refused: not pinning/);
  writeFileSync(p.ledger, '');
  assert.match(p.no('check'), /head pin mismatch/);
  rmSync(p.ledger);
  assert.match(p.no('check'), /head pin mismatch/, 'a deleted ledger is not an empty one');
});

test('deleting the ledger and its pin together is refused, not read as an empty ledger', (t) => {
  const p = seeded(t);
  rmSync(p.ledger);
  rmSync(p.head);
  assert.match(p.no('check'), /head pin .* is missing/);
  assert.match(p.no('task', 'x', '--accept', 'y'), /head pin .* is missing/);
  assert.match(p.no('pin-head'), /is missing/);
  assert.ok(!existsSync(p.ledger));
});

test('an edited line is refused, in the middle or at the end', (t) => {
  const p = seeded(t);
  const whole = raw(p);
  put(p, [whole[0], whole[1].replace('First thing', 'Other thing'), ...whole.slice(2)]);
  assert.match(p.no('check'), /line 3: chain-broken/);
  put(p, [...whole.slice(0, -1), whole.at(-1).replace('halfway there', 'all the way!!')]);
  assert.match(p.no('check'), /head pin mismatch/);
  assert.match(p.no('pin-head'), /head pin mismatch/, 'pin-head never blesses an edit');
  put(p, [...whole.slice(0, -1), whole.at(-1).replace('halfway there', 'halfway there, and more')]);
  assert.match(p.no('pin-head'), /head pin mismatch/);
});

test('reordered or removed lines are refused', (t) => {
  const p = seeded(t);
  const [first, a, b, c] = raw(p);
  put(p, [first, a, c, b]);
  assert.match(p.no('check'), /chain-broken/);
  put(p, [b, first, a, c]);
  assert.match(p.no('check'), /line 1:/);
  put(p, [first, a, c]);
  assert.match(p.no('check'), /chain-broken/);
});

test('a blank line is refused by check and by pin-head alike', (t) => {
  const p = seeded(t);
  writeFileSync(p.ledger, `${p.read()}\n`);
  assert.match(p.no('check'), /line 5 is empty/);
  rmSync(p.head);
  assert.match(p.no('pin-head', '--adopt'), /not pinning a broken ledger: line 5/);
});

test('a broken ledger still gives a view: not ok, with no work', (t) => {
  const p = seeded(t);
  put(p, raw(p).slice(0, -1));
  const v = view(openProject(p.dir));
  assert.equal(v.chain.ok, false);
  assert.match(v.chain.error, /head pin/);
  assert.deepEqual([v.tasks, v.next, v.feed, v.decisions, v.waves], [[], [], [], [], []]);
  assert.equal(v.counts.total, 0);
  assert.equal(v.attention[0].tone, 'stop');
});

/** A real crash: the writer dies after its line reached the file and before the pin moved. */
function crash(p, args, move = 1) {
  const r = p.call(args, { env: faulty(`crash:${move}`) });
  assert.equal(r.code, 9, r.out);
}

test('a pin left one line behind by a crash is refused until pin-head adopts that line; two behind never is', (t) => {
  const p = seeded(t);
  const pinAt4 = readFileSync(p.head, 'utf8');
  crash(p, ['note', 'T1', 'fifth line']);
  assert.equal(readFileSync(p.head, 'utf8'), pinAt4);
  assert.match(p.no('check'), /one line behind[\s\S]*ldgr pin-head/);
  assert.match(p.no('note', 'T1', 'sixth'), /one line behind/);
  assert.match(p.ok('pin-head'), /adopted L5 \(note/);
  p.ok('check');
  assert.match(p.ok('pin-head'), /already current/);
  p.ok('note', 'T1', 'sixth line');
  writeFileSync(p.head, pinAt4);
  assert.match(p.no('pin-head'), /head pin mismatch[\s\S]*fix:/);
  assert.equal(readFileSync(p.head, 'utf8'), pinAt4, 'a refused pin is left as it was');
});

test('a line typed onto the end by hand is never adopted, even correctly chained', (t) => {
  const p = seeded(t);
  const prev = createHash('sha256').update(raw(p).at(-1)).digest('hex');
  const forged = JSON.stringify({ id: 'L5', kind: 'note', who: 'ana', task: 'T1', text: 'typed by hand', ts: new Date().toISOString(), prev });
  writeFileSync(p.ledger, `${p.read()}${forged}\n`);
  assert.match(p.no('check'), /added by hand/);
  assert.match(p.no('pin-head'), /added by hand/);
  assert.match(p.no('note', 'T1', 'more'), /added by hand/);
});

test('a write with warnings is pinned line by line, so a crash between its lines leaves it one behind', (t) => {
  const p = project(t);
  crash(p, ['task', 'No pass mark'], 2);              // the line, its pin, the warning, then the crash
  assert.deepEqual(p.lines().map((l) => l.kind), ['release', 'task', 'warning']);
  assert.match(p.ok('pin-head'), /adopted L3 \(warning/);
  p.ok('check');
});

test('a full disk leaves no cut line: the ledger is as it was', (t) => {
  const p = seeded(t);
  const before = [p.read(), readFileSync(p.head, 'utf8')];
  const r = p.call(['note', 'T1', 'this one does not fit'], { env: faulty('full') });
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /refused: the line could not be written \(ENOSPC\); the ledger is as it was/);
  assert.doesNotMatch(r.out, /at .*\.mjs:\d+/);
  assert.deepEqual([p.read(), readFileSync(p.head, 'utf8')], before);
  p.ok('check');
  p.ok('note', 'T1', 'this one does');
});

test('a contract file that cannot be read is never released', (t) => {
  const p = project(t, { journey: 'yes' });
  writeFileSync(join(ledgerIn(p.dir), 'contract', 'v1.1', 'journey.yaml'), 'stages: [unclosed\n');
  assert.match(p.no('release', 'v1.1', '--by', 'me'), /journey\.yaml is not valid YAML/);
  assert.ok(!existsSync(join(ledgerIn(p.dir), 'contract', 'v1.1', 'release.yaml')));
  p.ok('check');
});

test('a missing pin is refused; creating it takes --adopt, which says what git could not confirm', (t) => {
  const p = seeded(t);
  rmSync(p.head);
  assert.match(p.no('check'), /head pin .* is missing/);
  assert.match(p.no('pin-head'), /--adopt/);
  assert.match(p.ok('pin-head', '--adopt'), /pinned 4 lines; git could not confirm/);
  p.ok('check');
  const git = (...a) => spawnSync('git', ['-C', p.dir, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...a], { encoding: 'utf8' });
  assert.equal(git('init', '-q').status, 0);
  git('add', '-A');
  assert.equal(git('commit', '-qm', 'x').status, 0);
  rmSync(p.head);
  assert.match(p.ok('pin-head', '--adopt'), /continue the copy committed in git/);
});

test('--adopt refuses a history that is not a continuation of what git holds', (t) => {
  const p = seeded(t);
  const git = (...a) => spawnSync('git', ['-C', p.dir, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...a], { encoding: 'utf8' });
  if (git('init', '-q').status !== 0) return t.skip('git is not available');
  git('add', '-A');
  assert.equal(git('commit', '-qm', 'x').status, 0);
  put(p, raw(p).slice(0, -1));
  rmSync(p.head);
  assert.match(p.no('pin-head', '--adopt'), /history was rewritten/);
});

/** A process id that certainly no longer runs: one of a child that has already exited. */
const deadPid = () => spawnSync(process.execPath, ['-e', '']).pid;

test('a lock left by a dead process is reclaimed; a live one is respected', (t) => {
  const p = project(t);
  p.task();
  const lock = `${p.ledger}.lock`;
  writeFileSync(lock, `${deadPid()}\n`);
  const began = Date.now();
  p.ok('note', 'T1', 'after a dead writer');
  assert.ok(Date.now() - began < 10000);
  assert.ok(!existsSync(lock));

  writeFileSync(lock, `${process.pid}\n`);
  const r = p.call(['note', 'T1', 'while another writes'], { env: { LDGR_LOCK_WAIT_MS: '400' } });
  assert.equal(r.code, 1);
  assert.match(r.out, new RegExp(`locked by process ${process.pid}`));
  assert.equal(readFileSync(lock, 'utf8'), `${process.pid}\n`, 'the live owner keeps its lock');
  assert.equal(p.lines().length, 3);

  writeFileSync(lock, '');                                         // a lock naming nobody, long abandoned
  const old = new Date(Date.now() - 60000);
  utimesSync(lock, old, old);
  p.ok('note', 'T1', 'after an empty lock');
  writeFileSync(`${lock}.reclaim`, `${deadPid()}\n`);              // a reclaimer that died mid-way
  writeFileSync(lock, `${deadPid()}\n`);
  p.ok('note', 'T1', 'after a dead reclaimer');
  p.ok('check');
});

test('20 writers at once append 20 valid chained lines, even over a dead lock', async (t) => {
  const p = project(t);
  p.task();
  writeFileSync(`${p.ledger}.lock`, `${deadPid()}\n`);
  const results = await Promise.all(Array.from({ length: 20 }, (_, i) => start(['note', 'T1', `writer ${i}`, '--who', `w${i}`, '--project', p.dir])));
  for (const r of results) assert.equal(r.code, 0, r.out);
  const lines = p.lines();
  assert.equal(lines.length, 22);
  assert.deepEqual(lines.map((l) => l.id), Array.from({ length: 22 }, (_, i) => `L${i + 1}`));
  assert.equal(new Set(lines.slice(2).map((l) => l.text)).size, 20);
  assert.match(p.ok('check'), /22 lines/);
  assert.ok(!existsSync(`${p.ledger}.lock`));
});

test('20 writers filing tasks at once each get their own id, and readers never see a false break', async (t) => {
  const p = project(t);
  const writers = Array.from({ length: 20 }, (_, i) => start(['task', `job ${i}`, '--accept', 'ok', '--project', p.dir]));
  const readers = Array.from({ length: 10 }, () => start(['check', '--project', p.dir]));
  for (const r of await Promise.all(writers)) assert.equal(r.code, 0, r.out);
  for (const r of await Promise.all(readers)) assert.equal(r.code, 0, r.out);
  assert.equal(new Set(p.lines().filter((l) => l.kind === 'task').map((l) => l.task)).size, 20);
  p.ok('check');
});

test('wave, postmortem, opportunity and ceremony can be written, with ids assigned', (t) => {
  const p = project(t);
  p.ok('goal', 'It works end to end', '--measure', 'failed runs', '--target', '0 of 10');
  p.ok('standards', '--start', 'base');
  assert.match(p.ok('wave', '--title', 'First wave', '--goal', 'it works end to end'), /^W1 wave recorded/);
  assert.match(p.task('Wave work', '--wave', 'W1'), /^T1 task recorded/);
  p.ok('start', 'T1', '--who', 'ana');
  p.ok('step', 'T1', '1', '--who', 'ana');
  p.ok('step', 'T1', '2', '--who', 'ana');
  p.ok('done', 'T1', '--who', 'ana', '--evidence', 'test:a.test.js');
  assert.match(p.no('verdict', 'T1', '--result', 'pass', '--who', ' ANA ', '--evidence', 'test:a'), /self-verdict/);
  p.ok('verdict', 'T1', '--result', 'fail', '--who', 'rui', '--evidence', 'test:a.test.js');
  assert.match(p.ok('postmortem', 'T1', '--cause', 'skill', '--resolution', 'pooled', '--evidence', 'test:a', 'missed an edge case'), /^T1 postmortem recorded/);
  const from = p.lines().at(-1).id;
  assert.match(p.ok('opportunity', '--cause', 'skill', '--from', from, 'write the edge cases down first'), /^I1 opportunity recorded/);
  assert.match(p.ok('ceremony', '--closes', 'W1', '--pattern', 'skill=I1', 'learned to list edge cases'), /^C1 ceremony recorded/);
  assert.match(p.ok('decision', 'we list edge cases', '--evidence', 'line:L1'), /^D1 decision recorded/);
  assert.match(p.ok('task', '--severity', 'high', '--blast', 'system', '--evidence', 'test:x', 'It crashes', '--accept', 'no crash'), /^B1 task recorded/);
  p.ok('focus', '--order', 'B1', '--evidence', 'test:x', 'crashes first');
  assert.match(p.ok('ready'), /^B1 /);
  assert.match(p.ok('brief', 'B1'), /P0 \(high, system\)/);
  assert.match(p.ok('check'), /contract intact/);
  assert.match(p.no('start', 'T9'), /unknown-task/);
  assert.match(p.no('done', 'B1', '--evidence', 'test:x'), /bad-transition/);
});

test('nothing is written by a command with a typo', (t) => {
  const p = project(t);
  p.task();
  for (const args of [['note', 'T1', 'x', '--evidnce', 'a:b'], ['start', 'T1', '--budget', '5'], ['done', 'T1', '--evidence', 'nocolon'], ['task', 'x', '--accept'], ['verdict', 'T1', '--failed', '9', '--result', 'fail'], ['frobnicate']]) {
    assert.equal(p.call(args).code, 2, args.join(' '));
  }
  assert.equal(p.lines().length, 2);
});

test('a folder whose .ledger is not an ldgr project is never touched', (t) => {
  const dir = tmp(t);
  cpSync(ledgerIn(project(t).dir), ledgerIn(dir), { recursive: true });
  rmSync(join(ledgerIn(dir), 'config.yaml'));
  const before = readFileSync(join(ledgerIn(dir), 'ledger.jsonl.head'), 'utf8');
  for (const args of [['check'], ['note', 'T1', 'x'], ['pin-head', '--adopt'], ['serve']]) {
    const r = run(args, { cwd: dir });
    assert.equal(r.code, 1, args.join(' '));
    assert.match(r.out, /not an ldgr ledger/);
  }
  assert.equal(readFileSync(join(ledgerIn(dir), 'ledger.jsonl.head'), 'utf8'), before);
});

test('the project is the nearest folder above holding .ledger', (t) => {
  const p = project(t);
  p.task('Found from below');
  mkdirSync(join(p.dir, 'sub', 'deeper'), { recursive: true });
  const r = run(['ready'], { cwd: join(p.dir, 'sub', 'deeper') });
  assert.match(r.out, /Found from below/);
  assert.equal(run(['ready'], { cwd: tmp(t) }).code, 1);
});

test('a released contract is locked: an edit is refused by name, and a change is a new version', (t) => {
  const p = project(t);
  const rules = join(ledgerIn(p.dir), 'contract', 'v1.0', 'rules', 'ledger.yaml');
  const text = readFileSync(rules, 'utf8');
  writeFileSync(rules, `${text}more: x\n`);
  assert.match(p.no('check'), /v1\.0\/rules\/ledger\.yaml changed after release/);
  assert.match(p.no('verify'), /changed after release/);
  assert.match(p.no('release', 'v1.0', '--by', 'me'), /never an edit/);
  writeFileSync(rules, text);
  p.ok('check');
  cpSync(join(ledgerIn(p.dir), 'contract', 'v1.0'), join(ledgerIn(p.dir), 'contract', 'v1.1'), { recursive: true, filter: (s) => !s.endsWith('release.yaml') });
  assert.match(p.ok('versions'), /v1\.1 {2}not released/);
  assert.match(p.no('release', 'v1.1'), /who released it/);
  assert.match(p.owner('release', '--by', 'me'), /released v1\.1/);
  assert.match(p.ok('verify'), /contract intact: v1\.0, v1\.1/);
  assert.match(p.ok('rules'), /contract v1\.1[\s\S]*One line per fact/);
});
