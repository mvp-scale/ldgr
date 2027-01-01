// Learn, Do, Grade, Repeat: every command has a place, agents are shown only a few, and each command says what comes next.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FLOW, SHORT } from '../core/flow.mjs';
import { STEPS } from '../console/pages/how.js';
import { cpSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MODULES, openProject } from '../core/store.mjs';
import { view } from '../core/view.mjs';
import { KIT, project, run, tmp } from './helpers.mjs';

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
