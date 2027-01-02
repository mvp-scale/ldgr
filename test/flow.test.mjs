// Learn, Do, Grade, Repeat: every command has a place, agents are shown only a few, and each command says what comes next.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FLOW, SHORT } from '../core/flow.mjs';
import { STEPS } from '../console/pages/how.js';
import { execFile, spawnSync } from 'node:child_process';
import { cpSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { MODULES, openProject } from '../core/store.mjs';
import { view } from '../core/view.mjs';
import { moved } from './clock.mjs';
import { CLI, KIT, project, run, tmp } from './helpers.mjs';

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
  assert.match(next('verdict', 'T1', '--result', 'pass', '--who', 'ben', '--evidence', 'test:b'), /^Repeat\. Not finished yet\. T1 failed first, "why"\. Save that for the next agent, now: ldgr lesson .* Then ldgr go$/);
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
  assert.deepEqual(now(), ['completed', 'awaiting', 'warn', 'To grade', 'done, not graded yet', 'Grade']);
  p.ok('verdict', 'T1', '--result', 'fail', '--who', 'ben', '--evidence', 'test:b');
  assert.deepEqual(now(), ['failed', 'needs', 'stop', 'Failed', '', 'Fix']);
  p.ok('postmortem', 'T1', '--cause', 'task-definition', '--resolution', 'pooled', '--who', 'ana', '--evidence', 'test:b', 'The price list is not agreed');
  assert.deepEqual(now(), ['failed', 'open', 'quiet', 'Failed, set aside', 'The price list is not agreed (task-definition)', undefined]);
  assert.match(p.ok('go'), /^Hand out next\n {2}T1 Do it: ldgr brief T1$/m);
  assert.match(p.ok('go', '--who', 'zed').split('Next\n')[1], /^ {2}You take T1: ldgr brief T1\n/);
  // A failure that will be tried again asks for nobody either.
  p.ok('start', 'T1', '--who', 'ana'); p.ok('done', 'T1', '--who', 'ana', '--evidence', 'test:a'); p.ok('verdict', 'T1', '--result', 'fail', '--who', 'ben', '--evidence', 'test:b');
  p.ok('postmortem', 'T1', '--cause', 'skill', '--resolution', 'retry', '--who', 'ana', '--evidence', 'test:b', 'why');
  assert.deepEqual(now().slice(0, 4), ['retry', 'open', 'stop', 'Failed, try again']);
});

// Every line a screen prints for a reader is accepted when that reader types it.

/** Each command printed in this, with its blanks filled in, as the words typed. A verdict is for another agent, whoever reads it. */
const printed = (out, who) => [...out.replace(/\n {9}(?=\S)/g, ' ').replace(/^next: |\)$/gm, '').matchAll(/\bldgr ((?:go|brief|start|step|note|done|verdict|postmortem)\b.*?)(?=, then |\), |$)/gm)]
  .map(([, line]) => line.replace('<you>', line.startsWith('verdict') ? 'cy' : who).replace('<cause>', 'skill').replace('skill|tool|task-definition|other', 'skill').replace('pass|fail', 'pass').replace('test:<file>', 'test:a').replace(/"[^"]*max \d+ words"/, '"in my own words"'))
  .map((line) => [...line.matchAll(/"([^"]*)"|(\S+)/g)].map((m) => m[1] ?? m[2]));
/** Types each printed line in its own copy of the project as it stands, so no line changes what the next one meets. */
function accepted(t, p, out, who) {
  for (const words of printed(out, who)) {
    const copy = join(tmp(t), 'copy');
    cpSync(p.dir, copy, { recursive: true });
    const r = run([...words, '--project', copy]);
    assert.equal(r.code, 0, `printed, then typed by ${who}: ldgr ${words.join(' ')}\n${r.out}`);
  }
}
/** The screens a reader may meet after a fail: the worker's, another worker's, the grader's, the lead's, go all, and the brief. */
const SCREENS = [['go', '--who', 'ana'], ['go', '--who', 'zed'], ['go', '--who', 'ben'], ['go'], ['go', 'all'], ['brief', 'T1'], ['brief', 'T1', '--who', 'ana'], ['brief', 'T1', '--who', 'zed']];
const PROOF = ['--evidence', 'test:a'];
const early = ['postmortem', 'T1', '--cause', 'skill', '--resolution', 'retry', '--who', 'ana', ...PROOF, 'too early'];
const reason = ['postmortem', 'T1', '--cause', 'skill', '--resolution', 'retry', '--who', 'ana', ...PROOF, 'why'];
/** One try of T1 by ana that ben fails; `before` is typed between the finish and the grade. */
function failedTry(p, ...before) {
  p.ok('start', 'T1', '--who', 'ana'); p.ok('step', 'T1', '1', '--who', 'ana');
  p.ok('done', 'T1', '--who', 'ana', ...PROOF);
  for (const args of before) p.ok(...args);
  p.ok('verdict', 'T1', '--result', 'fail', '--who', 'ben', ...PROOF);
}
const oneStep = (t) => { const p = project(t); p.ok('task', 'One', '--accept', 'ok', '--step', 's'); return p; };
/** Every screen asks for the reason, none offers a start, and all it prints is accepted. */
function asksWhy(t, p) {
  for (const args of SCREENS) {
    const out = p.ok(...args), who = args[2] === '--who' ? args[3] : args[1] === '--who' ? args[2] : 'cy';
    assert.doesNotMatch(out, /ldgr start T1/, `ldgr ${args.join(' ')}`);
    assert.match(out, /ldgr postmortem T1 /, `ldgr ${args.join(' ')}`);
    assert.doesNotMatch(out, /[1-9] ready|^Hand out next|failed, try again/m, `ldgr ${args.join(' ')}`);
    accepted(t, p, out, who);
  }
  assert.match(p.no('start', 'T1', '--who', 'ana'), /^refused: unexplained/);
}

test('a reason typed before the grade does not answer for the fail that follows: every screen asks for it, and none offers a start', (t) => {
  const p = oneStep(t);
  failedTry(p, early);
  assert.equal(p.lines().filter((l) => l.kind === 'warning').length, 2, 'the early one is taken with its warnings');
  asksWhy(t, p);
  assert.equal(view(openProject(p.dir)).tasks[0].label, 'Failed');
  // With the reason written the start is offered and accepted.
  p.ok(...reason);
  assert.match(p.ok('brief', 'T1'), /next: Do\. .*ldgr start T1/);
  assert.match(p.ok('go'), /^Hand out next\n {2}T1 /m);
  accepted(t, p, p.ok('brief', 'T1'), 'ana');
  p.ok('start', 'T1', '--who', 'ana');
});

test('each fail needs a reason of its own, whatever was written or done before it', (t) => {
  const p = oneStep(t);
  failedTry(p);
  asksWhy(t, p);
  p.ok(...reason);
  failedTry(p);
  asksWhy(t, p);
  p.ok('postmortem', 'T1', '--cause', 'tool', '--resolution', 'retry', '--who', 'ana', ...PROOF, 'another');
  // Asked the owner between, and a reason typed while the work was in hand: the next fail still asks.
  p.ok('block', 'T1', 'Which one?', '--type', 'decision', '--who', 'ana');
  p.ok('answer', 'T1', 'the round one', '--who', 'cy');
  p.ok('start', 'T1', '--who', 'ana'); p.ok(...early);
  p.ok('done', 'T1', '--who', 'ana', ...PROOF); p.ok('verdict', 'T1', '--result', 'fail', '--who', 'ben', ...PROOF);
  asksWhy(t, p);
  p.ok('drop', 'T1', 'not wanted', '--who', 'cy');
  assert.doesNotMatch(p.ok('go'), /ldgr (start|postmortem) T1/);
});

const open = (p, who) => { p.ok('task', 'Two', '--accept', 'ok', '--step', 's', '--step', 'u'); p.ok('start', 'T1', '--who', who); };

test('done with a step open names a note, which is accepted, and the grader still sees the step', (t) => {
  const p = project(t);
  open(p, 'ana');
  const said = p.ok('done', 'T1', '--who', 'ana', ...PROOF);
  const [warned] = /^warned: steps-unfinished .*$/m.exec(said);
  assert.match(warned, /fix: say why it was left: ldgr note T1 "why the step was left, max 15 words" --who <you>\)$/);
  assert.doesNotMatch(said, /ldgr step/);
  assert.equal(printed(warned, 'ana').length, 1);
  accepted(t, p, said, 'ana');
  p.ok(...printed(warned, 'ana')[0]);
  const brief = p.ok('brief', 'T1', '--who', 'ben');
  assert.match(brief, /^steps {4}1\. s\n {9}2\. u$/m, 'neither step says done');
  assert.match(brief, /^note {5}in my own words$/m);
  for (const [args, who] of [[['go', '--who', 'ana'], 'ana'], [['go', '--who', 'ben'], 'ben'], [['go'], 'ben'], [['go', 'all'], 'ben'], [['brief', 'T1'], 'ben']]) accepted(t, p, p.ok(...args), who);
});

test('where the owner has steps enforced, done is refused and names the step, which is accepted', (t) => {
  const p = project(t);
  for (const id of ['T1', 'T2', 'T3', 'T4', 'T5']) { p.ok('task', `Work ${id}`, '--accept', 'ok', '--step', 's'); p.ok('start', id, '--who', 'ana'); p.ok('done', id, '--who', 'ana', ...PROOF); }
  const cited = p.lines().filter((l) => l.kind === 'warning').flatMap((l) => ['--evidence', `line:${l.id}`]);
  p.owner('decision', 'steps are enforced', '--rule', 'steps-unfinished', '--mode', 'enforce', ...cited);
  p.ok('task', 'Six', '--accept', 'ok', '--step', 's'); p.ok('start', 'T6', '--who', 'ana');
  const said = p.no('done', 'T6', '--who', 'ana', ...PROOF);
  assert.match(said, /fix: close it before done: ldgr step T6 1 --who <you>$/m);
  p.ok(...printed(said, 'ana')[0]);
  p.ok('done', 'T6', '--who', 'ana', ...PROOF);
});

test('done says nothing of steps where none is open, and a step left open can be closed on a new try', (t) => {
  const p = oneStep(t);
  p.ok('start', 'T1', '--who', 'ana'); p.ok('step', 'T1', '1', '--who', 'ana');
  assert.doesNotMatch(p.ok('done', 'T1', '--who', 'ana', ...PROOF), /warned/);
  p.ok('task', 'None', '--accept', 'ok'); p.ok('start', 'T2', '--who', 'ana');
  assert.doesNotMatch(p.ok('done', 'T2', '--who', 'ana', ...PROOF), /steps-unfinished/);
  p.ok('task', 'Left', '--accept', 'ok', '--step', 's'); p.ok('start', 'T3', '--who', 'ana');
  p.ok('done', 'T3', '--who', 'ana', ...PROOF);
  p.ok('verdict', 'T3', '--result', 'fail', '--who', 'ben', ...PROOF);
  p.ok('postmortem', 'T3', '--cause', 'skill', '--resolution', 'retry', '--who', 'ana', ...PROOF, 'why');
  p.ok('start', 'T3', '--who', 'ana');
  p.ok('step', 'T3', '1', '--who', 'ana');
});

// A fix that names a task asks what go and brief ask of the same reader.

/** Somebody proposes from a task that cannot be proposed from: the refusal, whose fix must never be a line that is refused. */
const fromTask = (p, id, who) => p.no('goal', 'It is quick', '--measure', 'seconds', '--target', '1', '--from', id, '--who', who);
const fixOf = (out) => /^ {2}fix: (.*)$/m.exec(out)?.[1];

test('a fix for a task that waits names what it waits for, not a start', (t) => {
  const p = project(t);
  p.ok('task', 'One', '--accept', 'ok', '--step', 's'); p.ok('task', 'Two', '--accept', 'ok', '--step', 's', '--needs', 'T1');
  const out = fromTask(p, 'T2', 'cy');
  assert.equal(fixOf(out), 'It waits for T1: ldgr go');
  accepted(t, p, out, 'cy');
});

test('a fix for a task somebody else holds names who, with a line this reader may type', (t) => {
  const p = oneStep(t);
  p.ok('start', 'T1', '--who', 'ana'); p.ok('block', 'T1', 'which one?', '--type', 'unknown', '--who', 'ana'); p.ok('answer', 'T1', 'the first', '--who', 'dan');
  const out = fromTask(p, 'T1', 'cy');
  assert.match(fixOf(out), /^ana has T1: it frees in \d+ min.*\. Other work: ldgr go$/);
  accepted(t, p, out, 'cy');
  // Its holder is told to go on with it, and by name.
  assert.equal(fixOf(fromTask(p, 'T1', 'ana')), 'ldgr start T1 --who ana');
  p.ok('handoff', '--did', 'half', '--next', 'rest', '--who', 'ana');
  const free = fromTask(p, 'T1', 'cy');
  assert.equal(fixOf(free), 'ana has it, and it is free. To take it over: ldgr start T1 --who cy');
  accepted(t, p, free, 'cy');
});

test('a fix for failed work with no reason written is the postmortem line', (t) => {
  const p = oneStep(t);
  failedTry(p);
  const out = fromTask(p, 'T1', 'cy');
  assert.match(fixOf(out), /^Say why it failed: ldgr postmortem T1 /);
  accepted(t, p, out, 'cy');
});

test('a wave\'s own screen says how failed work with no reason goes on', (t) => {
  const p = project(t);
  p.ok('module', 'off', 'standards');
  p.ok('wave', '--title', 'One', '--goal', 'it works'); p.ok('task', 'One', '--accept', 'ok', '--step', 's', '--wave', 'W1');
  assert.doesNotMatch(p.ok('go', 'W1'), /ldgr postmortem/);
  failedTry(p);
  const out = p.ok('go', 'W1');
  assert.match(out, /ldgr postmortem T1 /);
  assert.doesNotMatch(out, /ldgr start T1/);
  accepted(t, p, out, 'cy');
});

test('a team brief prints a start only where a start is taken', (t) => {
  const p = project(t);
  p.ok('task', 'One', '--accept', 'ok', '--step', 's'); p.ok('task', 'Two', '--accept', 'ok', '--step', 's', '--needs', 'T1');
  const team = (id, who) => p.ok('brief', id, '--team', 'solo', ...(who ? ['--who', who] : [])).split('\nteam ')[1].split('\nsteps')[0];
  assert.match(team('T1'), /ldgr start T1 --who <worker> --team solo\n.*ldgr done T1 /);
  assert.doesNotMatch(team('T2'), /ldgr (start|done) T2/);
  assert.match(team('T2'), /It waits for T1: ldgr go/);
  failedTry(p);
  assert.doesNotMatch(team('T1'), /ldgr (start|done) T1/);
  assert.match(team('T1'), /ldgr postmortem T1 /);
  p.ok(...reason); p.ok('start', 'T1', '--who', 'ana');
  assert.match(team('T1', 'cy'), /ana has T1.*ldgr go/);
  assert.doesNotMatch(team('T1', 'cy'), /ldgr (start|done) T1/);
  // Its holder is never sent away: held work shows how it ends, by name or read by nobody named, as `brief` itself does.
  for (const who of ['ana', undefined]) {
    assert.match(team('T1', who), /ldgr done T1 /);
    assert.doesNotMatch(team('T1', who), /Other work|ldgr start T1/);
  }
  accepted(t, p, team('T1', 'ana').replace(/^ +/gm, ''), 'ana');
  p.ok('block', 'T1', 'which one?', '--type', 'unknown', '--who', 'ana');
  for (const who of ['ana', undefined]) assert.match(team('T1', who), /Once it is answered: ldgr start T1 --who ana --team solo\n.*ldgr done T1 /);
  assert.doesNotMatch(team('T1', 'cy'), /ldgr (start|done) T1/);
  p.ok('answer', 'T1', 'the first', '--who', 'dan');
  for (const who of ['ana', undefined]) assert.match(team('T1', who), / {2}ldgr start T1 --who ana --team solo\n.*ldgr done T1 /);
  assert.doesNotMatch(team('T1', 'cy'), /ldgr (start|done) T1/);
  accepted(t, p, /ldgr start .*/.exec(team('T1', 'ana'))[0], 'ana');
  p.ok('start', 'T1', '--who', 'ana'); p.ok('done', 'T1', '--who', 'ana', ...PROOF); p.ok('verdict', 'T1', '--result', 'pass', '--who', 'ben', ...PROOF);
  assert.doesNotMatch(team('T1'), /ldgr (start|done) T1/);
  assert.match(team('T1'), /nothing to do: T1 is passed/);
});

test('work taken with no name, asked about and answered, goes on: its holder is not sent away', (t) => {
  const p = project(t);
  p.ok('module', 'off', 'standards');
  p.ok('task', 'One', '--accept', 'ok', '--step', 's'); p.ok('start', 'T1'); p.ok('block', 'T1', 'which one?', '--type', 'unknown');
  for (const said of [p.ok('answer', 'T1', 'the first', '--who', 'captain-1'), p.ok('block', 'T1', '--wait')]) {
    assert.doesNotMatch(said, /Other work/);
    assert.match(said, /ldgr start T1/);
  }
});

// A closed wave takes no new work: nothing there could be held, or raised, or closed again.

/** W1 with its one task passed, and closed. */
function closedWave(t) {
  const p = project(t);
  p.ok('module', 'off', 'standards');
  p.ok('wave', '--title', 'One', '--goal', 'it works'); p.ok('task', 'One', '--accept', 'ok', '--step', 's', '--wave', 'W1');
  p.ok('start', 'T1', '--who', 'ana'); p.ok('step', 'T1', '1', '--who', 'ana'); p.ok('done', 'T1', '--who', 'ana', ...PROOF);
  p.ok('verdict', 'T1', '--result', 'pass', '--who', 'ben', ...PROOF);
  p.ok('ceremony', '--closes', 'W1', '--who', 'ana', 'learned');
  return p;
}
const late = (...more) => ['task', 'Late', '--accept', 'ok', '--step', 's', ...more];
/** The line a fix ends in, filled and typed. */
const typeFix = (p, out) => {
  const [, line] = /^ {2}fix: .*?: ldgr (.*)$/m.exec(out);
  return p.ok(...[...line.replace('<you>', 'cy').matchAll(/"([^"]*)"|(\S+)/g)].map((m) => m[1]?.replace(/.*max \d+ words|2-\d words/, 'in my own words') ?? m[2]));
};

test('a closed wave refuses a new task, and the fix names a new wave, or the open one, and is accepted', (t) => {
  const p = closedWave(t), before = p.read();
  const none = p.no(...late('--wave', 'W1'));
  assert.match(none, /^refused: wave-closed: wave W1 is closed by a ceremony\n {2}fix: open a new wave first: ldgr wave /);
  assert.equal(p.read(), before, 'nothing is written');
  typeFix(p, none);
  const open = p.no(...late('--wave', 'W1'));
  assert.match(open, /\n {2}fix: file it in the open wave: ldgr task .* --wave W2 --project \S+$/m);
  typeFix(p, open);
  assert.match(p.ok('check'), /ledger replays/);
});

test('the fix for a closed wave is what was typed with only the wave changed, so a bug stays a bug', (t) => {
  const p = closedWave(t);
  p.ok('wave', '--title', 'Two', '--goal', 'it works');
  const bug = ['task', 'The total is off', '--accept', 'the sum is right', '--step', 's', '--needs', 'T1', '--severity', 'high', '--blast', 'component', '--evidence', 'test:a'];
  const out = p.no(...bug, '--wave', 'W1');
  assert.match(out, /\n {2}fix: file it in the open wave: ldgr task "The total is off" --accept "the sum is right" --step s --needs T1 --severity high --blast component --evidence test:a --wave W2 --project \S+$/m);
  typeFix(p, out);
  const [filed] = p.lines().filter((l) => l.kind === 'task').slice(-1);
  assert.deepEqual([filed.wave, filed.needs, filed.severity, filed.blast], ['W2', ['T1'], 'high', 'component']);
  assert.match(p.no('task', 'Late', '--accept=it "works"', '--wave=W1'), / ldgr task "Late" --accept 'it "works"' --wave W2 /);
});

test('a task for a wave that is not there is told the whole wave line, which is accepted once filled', (t) => {
  const p = project(t);
  p.ok('module', 'off', 'standards');
  const out = p.no(...late('--wave', 'W1'));
  assert.match(out, /\n {2}fix: open it first: ldgr wave W1 --title "2-4 words" --goal "what is true when it ends, max 15 words" --who <you>$/m);
  typeFix(p, out);
  p.ok(...late('--wave', 'W1'));
  // A name no wave can have is left out of the line, and the next id is given.
  const odd = p.no('task', 'Other', '--accept', 'ok', '--step', 's', '--wave', 'sprint');
  assert.match(odd, /fix: open it first: ldgr wave --title /);
  typeFix(p, odd);
});

test('no fix names a command that is refused as it stands there', (t) => {
  const p = project(t, { runs: 'agents,paid-models' });
  p.ok('module', 'on', 'spend');
  const goals = p.no('foundation', 'goal', 'x');
  assert.match(goals, /ldgr goal "what must be true, max 15 words" --measure "[^"]+" --target "0 of 200"; ldgr decision "[^"]+" --pick "<tool>" --area <area> --evidence url:<page>$/m);
  p.ok('budget', '1');
  assert.match(p.no('plan', '--est', '2'), /raise the guard: ldgr budget <usd\|none>$/m);
});

test("a team's brief signs the reader's name only on the line that is the reader's own to type", (t) => {
  for (const [team, role, teller] of [['solo', 'worker'], ['scout', 'worker', 'scout'], ['pod', 'holder', 'member'], ['captain', 'worker']]) {
    const p = oneStep(t), own = `${role}-1`, at = (who) => `${team}, read by ${who}`;
    const rows = (who) => p.ok('brief', 'T1', '--team', team, ...(who ? ['--who', who] : [])).split('\nteam ')[1].split('\nsteps')[0];
    /** The do-task lines as printed, typed by the one whose role they name. */
    const typed = (who, by) => accepted(t, p, rows(who).replaceAll(`<${role}>`, '<you>').split('\n').filter((l) => /ldgr start /.test(l)).join('\n').replace(/^ +(\d\. +\S+ +)?/gm, ''), by);
    const others = [...(teller ? [`${teller}-1`] : []), 'captain-1', 'grader-1', `${role}ish`, 'ana', undefined];
    assert.match(rows(`${role}-2`), new RegExp(`ldgr start T1 --who ${role}-2 --team ${team}\n +ldgr done T1 --who <you> `), at(`${role}-2`));
    typed(`${role}-2`, `${role}-2`);
    for (const who of others) {
      assert.match(rows(who), new RegExp(`ldgr start T1 --who <${role}> --team ${team}\n +ldgr done T1 --who <${role}> `), at(who));
      typed(who, own);
    }
    if (teller) {
      assert.match(rows(`${teller}-2`), /ldgr note T1 "what you found" --who <you>/);
      for (const who of [own, 'captain-1', 'ana', undefined]) assert.match(rows(who), new RegExp(`ldgr note T1 "what you found" --who <${teller}>`), at(who));
    }
    p.ok('start', 'T1', '--who', own, '--team', team);
    assert.match(rows(own), /ldgr done T1 --who <you> /);
    assert.match(rows(undefined), new RegExp(`ldgr done T1 --who <${role}> `));
    for (const who of [`${role}-2`, 'captain-1', 'ana']) assert.doesNotMatch(rows(who), /ldgr (start|done) /, at(who));
    for (const state of [['block', 'T1', 'which one?', '--who', own, '--type', 'unknown'], ['answer', 'T1', 'the first', '--who', 'dan']]) {
      p.ok(...state);
      for (const who of [own, undefined]) assert.match(rows(who), new RegExp(`ldgr start T1 --who ${own} --team ${team}\n +ldgr done T1 --who <${who ? 'you' : role}> `), at(who));
      for (const who of [`${role}-2`, 'captain-1', 'ana']) assert.doesNotMatch(rows(who), /ldgr (start|done) /, at(who));
      if (state[0] === 'answer') typed(own, own);
    }
    p.ok('start', 'T1', '--who', own, '--team', team); p.ok('step', 'T1', '1', '--who', own); p.ok('done', 'T1', '--who', own, ...PROOF);
    for (const who of [own, `${role}-2`, ...others]) assert.doesNotMatch(rows(who), /ldgr (start|done) /, at(who));
  }
});

/** What the lead put first: each order by each setup. The program before this change says what a screen was. */
const WAS = spawnSync('git', ['show', 'cf44d56:dist/ldgr.mjs'], { cwd: KIT, encoding: 'utf8', maxBuffer: 1e8 });

/** A project with a wave W1 and the tasks of one setup, typed by these short words. Names are the ids the program gives. */
function played(t, build) {
  const p = project(t, { journey: 'yes' }), ev = ['--evidence', 'test:proof.txt'];
  let filed = 0;
  p.file('proof.txt', 'x');
  p.ok('module', 'on', 'spend');
  p.ok('goal', 'It works', '--measure', 'failed runs', '--target', '0 of 10');
  p.ok('standards', '--start', 'base');
  p.ok('wave', '--title', 'Two words', '--goal', 'it is done', '--who', 'lead');
  const file = (...more) => p.ok('task', `Job ${++filed}`, '--accept', 'it works', '--step', 'one', ...more);
  const bug = (id, severity, blast, ...more) => p.ok('task', id, 'A bug', '--accept', 'it works', '--step', 'one', '--severity', severity, '--blast', blast, '--evidence', 'test:proof.txt', ...more);
  const take = (id, who = 'ana') => p.ok('start', id, '--who', who);
  const hand = (id, who = 'ana') => { take(id, who); p.ok('done', id, '--who', who, ...ev); };
  const fail = (id, who = 'ana') => { hand(id, who); p.ok('verdict', id, '--result', 'fail', '--who', 'gil', ...ev); };
  const again = (id, cause = 'skill', who = 'ana') => { fail(id, who); p.ok('postmortem', id, '--cause', cause, '--resolution', 'retry', '--who', who, ...ev, 'it broke'); };
  const ask = (id, who = 'cy') => { take(id, who); p.ok('block', id, 'which one?', '--who', who, '--type', 'decision'); };
  const left = (id, who) => { take(id, who); p.ok('handoff', '--did', 'half', '--next', 'the rest', '--who', who); };
  const drop = (...ids) => ids.forEach((id) => p.ok('drop', id, 'not wanted', '--who', 'lead', ...ev));
  build({ p, ev, file, bug, take, hand, fail, again, ask, left, drop, four: () => [1, 2, 3, 4].forEach(() => file()) });
  return p;
}

const typed = (cli, env, ...args) => new Promise((done) => execFile(process.execPath, [cli, ...args], { env: { ...process.env, LDGR_WHO: '', ...env } }, (error, stdout, stderr) => done({ code: error?.code ?? 0, out: `${stdout}${stderr}` })));
const W = ['--wave', 'W1', '--capability', 'billing'];
const ORDERS = ['', 'nowhere', 'T4', 'T4,T2', 'W1', 'W1,T1', 'T1,W1', 'billing', 'billing,T1', 'T1,billing'];
const inW1 = (first, t1) => ({ W1: first, 'W1,T1': first, billing: first, 'billing,T1': first, 'T1,W1': t1, 'T1,billing': t1 });
/** Each setup: who reads, what is built, and the task each order puts at the head of Next. An order not named here moves nothing. */
const SETUPS = {
  'T4 ready; others to grade, failed, blocked': { build: (x) => { x.four(); x.hand('T1'); x.fail('T2', 'bo'); x.ask('T3'); },
    lead: { T4: 'take T4', 'T4,T2': 'take T4', 'W1,T1': 'grade T1', 'T1,W1': 'grade T1', 'billing,T1': 'grade T1', 'T1,billing': 'grade T1' } },
  'T4 handed in by another; older work also to grade': { build: (x) => { x.four(); x.drop('T2', 'T3'); x.hand('T1'); x.hand('T4', 'bo'); },
    lead: { T4: 'grade T4', 'T4,T2': 'grade T4', 'W1,T1': 'grade T1', 'T1,W1': 'grade T1', 'billing,T1': 'grade T1', 'T1,billing': 'grade T1' } },
  'T4 handed in by this agent': { who: 'dee', build: (x) => { x.four(); x.drop('T3'); x.hand('T1'); x.hand('T4', 'dee'); },
    lead: { 'T4,T2': 'take T2', 'W1,T1': 'grade T1', 'T1,W1': 'grade T1', 'billing,T1': 'grade T1', 'T1,billing': 'grade T1' } },
  'T4 left by its holder; T2 left too': { build: (x) => { x.four(); x.drop('T1', 'T3'); x.left('T2', 'bo'); x.left('T4', 'cy'); },
    lead: { T4: 'over T4', 'T4,T2': 'over T4' } },
  'T4 ready; T3 left by its holder': { build: (x) => { x.four(); x.drop('T1', 'T2'); x.left('T3', 'bo'); },
    lead: { T4: 'take T4', 'T4,T2': 'take T4' } },
  'two ready in W1: B1 low, B2 P0': { build: (x) => { x.four(); x.drop('T2', 'T3', 'T4'); x.bug('B1', 'low', 'component', ...W); x.bug('B2', 'high', 'system', ...W); x.hand('T1'); },
    lead: { ...inW1('take B2', 'grade T1') } },
  'B1 P0 ready, B2 low to grade': { build: (x) => { x.four(); x.drop('T2', 'T3', 'T4'); x.bug('B1', 'high', 'system', ...W); x.bug('B2', 'low', 'component', ...W); x.hand('B2'); },
    lead: { ...inW1('take B1', 'take T1'), 'T1,W1': 'take T1', 'T1,billing': 'take T1' } },
  'W1: same urgency, one to grade, one ready; T1 ready; older work left': { build: (x) => { x.file(); x.file(...W); x.file(...W); x.file(); x.drop('T4'); x.file(); x.hand('T3'); x.left('T5', 'bo'); },
    lead: { ...inW1('grade T3', 'take T1'), 'T4,T2': 'take T2' } },
  'W1: ready, to be tried again, left by its holder': { build: (x) => { x.file(); x.file(...W); x.file(...W); x.file(...W); x.drop('T1'); x.again('T3'); x.left('T4', 'bo'); },
    lead: { ...inW1('over T4', 'over T4'), T4: 'over T4', 'T4,T2': 'over T4' } },
  'W1: ready, and a higher number to be tried again': { build: (x) => { x.file(); x.file(...W); x.file(...W); x.file(); x.drop('T4'); x.again('T3'); x.file(); x.hand('T5'); },
    lead: { ...inW1('retry T3', 'take T1'), 'T4,T2': 'take T2' } },
  'all of W1 passed, held, blocked, waiting, over budget or out of tries': { build: (x) => {
    x.file(); x.file(...W); x.file(...W); x.file(...W); x.file(...W, '--needs', 'T3'); x.file(...W, '--budget', '1'); x.file(...W); x.file();
    x.hand('T2'); x.p.ok('verdict', 'T2', '--result', 'pass', '--who', 'gil', ...x.ev); x.take('T3', 'bo'); x.ask('T4');
    x.take('T6', 'eve'); x.p.ok('cost', '--usd', '5', '--task', 'T6', '--who', 'eve', 'calls'); x.p.ok('handoff', '--did', 'half', '--next', 'rest', '--who', 'eve');
    for (const cause of ['skill', 'tool', 'other']) x.again('T7', cause, 'fay');
    x.hand('T8', 'hal');
  }, lead: { 'W1,T1': 'take T1', 'T1,W1': 'take T1', 'billing,T1': 'take T1', 'T1,billing': 'take T1' } },
  'this agent holds work in hand': { held: true, build: (x) => { x.four(); x.hand('T1'); x.take('T2', 'zed'); }, lead: {} },
};
const SAYS = { take: (id) => `You take ${id}:`, retry: (id) => `You take ${id}:`, grade: (id) => `You are about to check ${id}:`, over: (id) => `You take ${id} over from ` };
const nextRows = (out) => out.split('\nNext\n')[1]?.split('\n').filter((l) => l.startsWith('  ')).map((l) => l.trim()) ?? [];
const handedOut = (out) => /^Hand out next\n {2}(\S+)/m.exec(out)?.[1];

test('what the lead put first leads Next: each order by each setup, by name and with none', { skip: WAS.status !== 0 && 'this copy of the repo does not hold the old build' }, async (t) => {
  const was = join(tmp(t), 'was.mjs'), wrong = [];
  writeFileSync(was, WAS.stdout);
  for (const [name, { who = 'zed', held, build, lead }] of Object.entries(SETUPS)) {
    const built = played(t, build);
    const plain = run(['go', '--who', who, '--project', built.dir], { cli: was }).out;
    // The orders of one setup side by side: each on a copy of its own.
    await Promise.all(ORDERS.map(async (order) => {
      const dir = join(tmp(t), 'proj'), at = `${name} | ${order || 'no order'}`;
      cpSync(built.dir, dir, { recursive: true });
      const go = async (cli, ...args) => (await typed(cli, {}, 'go', ...args, '--project', dir)).out;
      if (order) {
        const set = await typed(CLI, {}, 'focus', 'first', ...order.split(',').flatMap((id) => ['--order', id]), '--evidence', 'test:proof.txt', '--project', dir);
        assert.equal(set.code, 0, `${at}\n${set.out}`);
      }
      const [own, all, allWas] = await Promise.all([go(CLI, '--who', who), go(CLI), go(was)]);
      const says = (why, is, should) => is === should || wrong.push(`${at} | ${why}: ${JSON.stringify(is)}, not ${JSON.stringify(should)}`);
      says('the lead\'s go', all, allWas);
      const head = lead[order];
      if (held || !order || order === 'nowhere') says('as before', own, await go(was, '--who', who));
      else if (!head) says('as with no order', own, plain);
      else {
        const [how, id] = head.split(' ');
        says('leads Next', nextRows(own)[0]?.startsWith(SAYS[how](id)) ? head : nextRows(own)[0], head);
        // For ready work the lead's own list names the same task; at a tie it does not put a new try first.
        if (how === 'take') says('the lead hands out', handedOut(all), id);
      }
    }));
  }
  assert.deepEqual(wrong.sort(), []);
});

test('what the lead put first leaves the rest where it was: work left by its holder, and this agent\'s own failed work stays above', (t) => {
  const left = played(t, SETUPS['T4 ready; T3 left by its holder'].build), rows = () => nextRows(left.ok('go', '--who', 'zed'));
  const first = rows();
  assert.match(first[0], /^You take T3 over from bo:/);
  left.ok('focus', 'first', '--order', 'T4', '--evidence', 'test:proof.txt');
  assert.deepEqual(rows().slice(1, first.length + 1), first.slice(0, rows().length - 1));
  assert.match(rows()[0], /^You take T4:/);

  const own = played(t, (x) => { x.four(); x.hand('T1'); x.fail('T2', 'zed'); });
  own.ok('focus', 'first', '--order', 'T4', '--evidence', 'test:proof.txt');
  const [why, retry, led] = nextRows(own.ok('go', '--who', 'zed'));
  assert.match(why, /^To read why T2 failed:/);
  assert.match(retry, /^T2 failed and you want a new try:/);
  assert.match(led, /^You take T4:/);
});

test('a full screen keeps the lead\'s line and this agent\'s own failed work', (t) => {
  const p = played(t, (x) => {
    for (let i = 1; i <= 30; i++) x.p.ok('task', `Considerably elongated descriptive heading-${i}`, '--accept', 'it works', '--step', 'one');
    x.fail('T2', 'worker-1');
    x.hand('T3'); x.left('T4', 'bo');
    for (let i = 7; i <= 18; i++) { x.take(`T${i}`, `asker-${i}`); x.p.ok('block', `T${i}`, `which of the many possible options do we take for job number ${i}`, '--who', `asker-${i}`, '--type', 'decision'); }
    x.p.ok('handoff', '--did', 'a long account of what was done in this session, at some length', '--next', 'a long account of what comes next, also long', '--who', 'lead');
  });
  p.ok('focus', 'first', '--order', 'T6', '--evidence', 'test:proof.txt');
  const out = p.ok('go', '--who', 'worker-1');
  assert.deepEqual(nextRows(out).slice(0, 3).map((row) => /T\d+/.exec(row)?.[0]), ['T2', 'T2', 'T6'], out);
  assert.ok(out.length <= 1000, `${out.length} characters`);
});

/** What Claude Code's hooks tell of the holder's program, which is this test's own process. */
function told(p, event, id, who) {
  const r = p.call(['report', 'claude-code'], { env: { CLAUDE_PID: String(process.pid) },
    input: JSON.stringify({ hook_event_name: event, session_id: 's1', tool_name: 'Bash', tool_input: { command: `ldgr start ${id} --who ${who}` }, tool_response: { stdout: `${id} start recorded (L9)` } }) });
  assert.equal(r.code, 0, r.out);
}
/** Each way bo can hold T3: what bo did, how many minutes on it is read, and whether the work is left behind. Nothing else is taken over. */
const HELD = {
  'running, and long silent': { after: (x) => told(x.p, 'PostToolUse', 'T3', 'bo'), at: 90 },
  'quiet 21 min after a note': { after: (x) => x.p.ok('note', 'T3', 'half way', '--who', 'bo'), at: 21 },
  'quiet 40 min': { at: 40 },
  'its program ended': { after: (x) => { told(x.p, 'PostToolUse', 'T3', 'bo'); told(x.p, 'SessionEnd', 'T3', 'bo'); }, at: 1 },
  'handed off': { after: (x) => x.p.ok('handoff', '--did', 'half', '--next', 'rest', '--who', 'bo'), left: true },
  'a day old': { at: 1500, left: true },
  'asked and answered, its asker running': { asked: true, after: (x) => told(x.p, 'PostToolUse', 'T3', 'bo'), at: 90 },
  // The old build offers this take-over; answered work is no longer offered on quiet alone (T91), so its one line is taken out of the old screen.
  'asked and answered, its asker quiet': { asked: true, at: 40, withheld: true },
  'asked and answered, its asker gone a day': { asked: true, at: 1500, left: true },
};

test('work somebody holds leads only where it is left behind, and nothing shown before is lost to the order', { skip: WAS.status !== 0 && 'this copy of the repo does not hold the old build' }, async (t) => {
  const was = join(tmp(t), 'was.mjs'), wrong = [], ids = (out) => [...new Set(nextRows(out).map((row) => /\bT\d+\b/.exec(row)?.[0]).filter(Boolean))];
  writeFileSync(was, WAS.stdout);
  for (const [way, { asked, after, at = 0, left, withheld }] of Object.entries(HELD)) {
    for (const [free, cys] of [[true, false], [false, false], [true, true], [false, true]]) {
      // T1 is what cy handed off, T2 is free work and T3 is what bo holds; T2 and T3 are of W1.
      const built = played(t, (x) => {
        x.file(); x.file(...W); x.file(...W);
        if (cys) x.left('T1', 'cy'); else x.drop('T1');
        if (!free) x.drop('T2');
        x.take('T3', 'bo');
        after?.(x);
        if (asked) { x.p.ok('block', 'T3', 'which one?', '--who', 'bo', '--type', 'decision'); x.p.ok('answer', 'T3', 'the first', '--who', 'owner'); }
      });
      const state = { T1: 'in hand', T2: 'ready', T3: asked ? 'asked' : 'in hand' }, later = moved(at).env;
      const t3 = left && 'over T3', t2 = free && 'take T2';
      const lead = { '': null, T1: cys && 'over T1', T2: t2, T3: t3, 'T3,T2': t3 || t2, W1: t3 || t2, 'W1,T1': t3 || t2 || (cys && 'over T1'), 'T1,W1': cys ? 'over T1' : t3 || t2 };
      await Promise.all(Object.entries(lead).map(async ([order, head]) => {
        const dir = join(tmp(t), 'proj'), cell = `${way} | ${free ? 'T2 free' : 'no free work'}${cys ? ', T1 left' : ''} | ${order || 'no order'}`;
        const go = async (cli, project) => (await typed(cli, later, 'go', '--who', 'zed', '--project', project)).out;
        cpSync(built.dir, dir, { recursive: true });
        if (order) {
          const set = await typed(CLI, {}, 'focus', 'first', ...order.split(',').flatMap((id) => ['--order', id]), '--evidence', 'test:proof.txt', '--project', dir);
          assert.equal(set.code, 0, `${cell}\n${set.out}`);
        }
        const [own, ...old] = await Promise.all([go(CLI, dir), go(was, dir), go(was, built.dir)]);
        const [before, plain] = withheld ? old.map((out) => out.replace(/^ {2}You take T3 over from bo: .*\n/m, '').replace(/^Next\n(?! )/m, '')) : old;
        if (withheld && /You take T3/.test(own)) wrong.push(`${cell} | offers T3`);
        const [how, id] = head ? head.split(' ') : [];
        if (!head) { if (own !== plain) wrong.push(`${cell} | not as with no order: ${nextRows(own)[0]}`); }
        else if (!nextRows(own)[0]?.startsWith(SAYS[how](id))) wrong.push(`${cell} | leads ${nextRows(own)[0]}, not ${head}`);
        const lost = ids(before).filter((gone) => !ids(own).includes(gone) && !(head && state[gone] === state[id]));
        if (lost.length) wrong.push(`${cell} | lost ${lost.join(', ')}`);
      }));
    }
  }
  assert.deepEqual(wrong.sort(), []);
});
