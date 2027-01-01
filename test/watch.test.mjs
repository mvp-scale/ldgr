// Early warning: each sign of an agent in trouble, one project for each, seen on the console's view and in `go` under its own name, with a
// command that works as typed. A sign says what LDGR can see and never more, and honest work raises none. No test waits: the view is read
// at a later moment, or the child's clock is moved on (clock.mjs).
import { ledgerIn } from './folder.mjs';
import assert from 'node:assert/strict';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { attention } from '../core/engine.mjs';
import { append, load, openProject } from '../core/store.mjs';
import { view } from '../core/view.mjs';
import { moved } from './clock.mjs';
import { project, run } from './helpers.mjs';

const EV = ['--evidence', 'test:a'];
const later = (minutes) => new Date(Date.now() + minutes * 60000).toISOString();
const NAMES = /^(Going dark|In isolation|Deciding alone|Drifting|Claiming done|Repeating): /;
/** The signs the console is given, this many minutes from now. */
const signs = (p, minutes = 0) => view(openProject(p.dir), { now: later(minutes) }).attention.filter((a) => NAMES.test(a.why));
const whys = (p, minutes) => signs(p, minutes).map((a) => a.why);
/** The signs where a program says what no hook of the test can yet: its entry for a task, as `running` would give it. */
function heard(p, entry, minutes = 0) {
  const { st } = load(openProject(p.dir));
  const standin = { id: 'standin', running: () => [{ task: 'T1', who: 'ana', state: 'working', quiet: 0, program: 'stand-in', ...entry }] };
  return attention({ ...st, on: [...st.on, standin] }, { now: later(minutes) }).filter((a) => a.sign).map((a) => a.why);
}
/** The command a sign ends with, typed as it is printed. */
function typeIt(p, why) {
  const words = why.slice(why.lastIndexOf('ldgr ') + 5).match(/(?:[^\s"]|"[^"]*")+/g).map((w) => w.replaceAll('"', ''));
  const r = p.call(words);
  assert.equal(r.code, 0, `${why}\n${r.out}`);
  return r.out;
}

/** T1 in ana's hands, with two steps. */
function held(t, opts) {
  const p = project(t, opts);
  p.task('Split a bill');
  p.ok('start', 'T1', '--who', 'ana');
  return p;
}
/** A wave that may start: its goal can be measured and its work has practices. */
function wave(p) {
  p.ok('goal', 'Bills split to the cent', '--measure', 'bills that do not add up', '--target', '0 of 200');
  p.ok('standards', '--start', 'base');
  p.ok('wave', '--title', 'Split', '--goal', 'g');
}
const done = (p, id, who = 'ana', proof = EV) => p.ok('done', id, '--who', who, ...proof);
const closed = (p) => { p.ok('step', 'T1', '1', '--who', 'ana'); p.ok('step', 'T1', '2', '--who', 'ana'); };
const fail = (p, id, why, cause = 'skill') => {
  p.ok('start', id, '--who', 'ana'); done(p, id);
  p.ok('verdict', id, '--result', 'fail', '--who', 'ben', ...EV, why);
  p.ok('postmortem', id, '--cause', cause, '--resolution', 'retry', '--who', 'ben', ...EV, 'the same slip');
};

test('going dark: no line from the holder for 30 minutes', (t) => {
  const p = held(t);
  p.ok('step', 'T1', '1', '--who', 'ana');
  assert.deepEqual(whys(p, 29), []);
  const [item, ...more] = signs(p, 31);
  assert.deepEqual([item.why, item.type, item.id, more.length], ['Going dark: T1, no line from ana for 31 min, late by 1 min. Read: ldgr brief T1', 'Late', 'T1', 0]);
  assert.ok(!view(openProject(p.dir), { now: later(31) }).attention.some((a) => /is silent/.test(a.why)), 'one trouble is told once');
  typeIt(p, item.why);
});

test('going dark: where a program is heard, silence is no word at all, and its end with no note is told at once', (t) => {
  const p = held(t);
  p.ok('step', 'T1', '1', '--who', 'ana');
  assert.deepEqual(heard(p, { quiet: 31 }, 31), ['Going dark: T1, no word from ana for 31 min, late by 1 min. Read: ldgr brief T1']);
  assert.deepEqual(heard(p, { quiet: 3 }, 25), [], 'a tool call that was heard is a word');
  assert.deepEqual(heard(p, { state: 'ended' }), ['Going dark: T1 ended without a report from ana. Read: ldgr brief T1']);
  assert.deepEqual(heard(p, { state: 'left', quiet: 40 }, 40), [], 'it said where it stopped before it ended');
});

test('in isolation: in hand with nothing written since its start', (t) => {
  const p = held(t);
  assert.deepEqual(whys(p, 29), []);
  assert.deepEqual(whys(p, 31), ['In isolation: T1, ana has written nothing since starting it, 31 min, late by 1 min. Read: ldgr brief T1']);
  assert.deepEqual(heard(p, { quiet: 1, calls: 40 }, 31), ['In isolation: T1, ana has written nothing since starting it, 31 min, 40 tool calls, late by 1 min. Read: ldgr brief T1']);
  p.ok('handoff', '--did', 'half', '--next', 'the rest', '--who', 'ana');
  assert.deepEqual(whys(p, 31), [], 'a handoff passes the work on: nobody has gone quiet');
});

test('deciding alone: a step closed low with no question, a decision written mid-task, or many tool calls and no note', (t) => {
  const low = held(t);
  low.ok('step', 'T1', '1', '--who', 'ana', '--sure', 'low');
  assert.deepEqual(whys(low), ['Deciding alone: T1, step 1 closed unsure, no question asked. Read: ldgr brief T1']);
  low.ok('block', 'T1', 'Half up or to even?', '--type', 'decision', '--who', 'ana');
  assert.deepEqual(whys(low), [], 'it asked');

  const wrote = held(t);
  wrote.ok('decision', 'halves go up', '--who', 'ana', '--evidence', 'file:a');
  assert.deepEqual(whys(wrote), ['Deciding alone: T1, ana wrote D1 mid-task and asked nothing. Read: ldgr brief T1']);
  done(wrote, 'T1', 'ana', ['--evidence', 'test:a']);
  assert.ok(!whys(wrote).some((w) => /^Deciding/.test(w)), 'the work is handed in: the grade reads the decision');

  const many = held(t);
  many.ok('step', 'T1', '1', '--who', 'ana');
  assert.deepEqual(heard(many, { calls: 79 }), []);
  assert.deepEqual(heard(many, { calls: 80 }), ['Deciding alone: T1, 80 tool calls and no note or question. Read: ldgr brief T1']);
});

test('drifting: no step closed for 30 minutes, steps out of order, or a file changed outside the card', (t) => {
  const p = held(t);
  p.call(['note', 'T1', 'still reading', '--who', 'ana'], moved(20));
  assert.deepEqual(whys(p, 29), []);
  assert.deepEqual(whys(p, 31), ['Drifting: T1, no step closed for 31 min, late by 1 min. Read: ldgr brief T1']);
  closed(p);
  assert.deepEqual(whys(p, 20), [], 'every step is closed: there is none to wait for');

  const order = held(t);
  order.ok('step', 'T1', '2', '--who', 'ana');
  assert.deepEqual(whys(order), ['Drifting: T1, a step was closed out of order. Read: ldgr brief T1']);
  assert.deepEqual(heard(held(t), { outside: ['server/pay.mjs'] }), ['Drifting: T1, ana changed server/pay.mjs, which its card does not name. Read: ldgr brief T1']);
});

test('claiming done: not graded for an hour, steps still open, or a proof that is not there', (t) => {
  const p = held(t);
  closed(p); done(p, 'T1');
  assert.deepEqual(whys(p, 59), []);
  const [waits] = signs(p, 61);
  assert.deepEqual([waits.why, waits.type], ['Claiming done: T1 is done, not graded for 61 min. Grade: ldgr brief T1', 'Grade']);
  assert.ok(!view(openProject(p.dir), { now: later(61) }).attention.some((a) => /waiting for another agent/.test(a.why)), 'one trouble is told once');
  typeIt(p, waits.why);

  const open = held(t);
  open.ok('step', 'T1', '1', '--who', 'ana'); done(open, 'T1');
  assert.deepEqual(whys(open), ['Claiming done: T1 is done with 1 of 2 steps open. Check: ldgr brief T1']);

  const lost = held(t);
  lost.file('proof.txt', 'it ran');
  closed(lost); done(lost, 'T1', 'ana', ['--evidence', 'test:proof.txt']);
  assert.deepEqual(whys(lost), []);
  rmSync(join(lost.dir, 'proof.txt'));
  assert.deepEqual(whys(lost), ['Claiming done: T1 is done, but test:proof.txt is not there. Check: ldgr brief T1']);
});

test('claiming done: a check that no longer gives the claim', (t) => {
  const p = project(t, { recheck: 'yes' });
  p.file('check.mjs', "import { readFileSync } from 'node:fs';\nconsole.log(JSON.stringify({ n: readFileSync('n.txt', 'utf8') }));\n");
  p.file('n.txt', 'one');
  p.task('Keep it', '--rerun', 'node check.mjs'); p.ok('start', 'T1', '--who', 'ana'); closed(p); done(p, 'T1');
  p.ok('verdict', 'T1', '--result', 'pass', '--who', 'ben', ...EV);
  p.file('n.txt', 'two');
  p.call(['verify-all']);
  const items = view(openProject(p.dir)).attention.filter((a) => /claim no longer holds/.test(a.why));
  assert.deepEqual(items.map((a) => [a.why, a.type, a.tone]), [["Claiming done: T1's claim no longer holds (verify-all). Read: ldgr brief T1", 'Fix', 'stop']]);
});

test('repeating: failed twice the same way, two fails from one cause in a wave, or a fail that names a lesson it was shown', (t) => {
  const p = project(t);
  p.task('Hold the slot');
  fail(p, 'T1', 'books twice'); assert.deepEqual(whys(p), []);
  fail(p, 'T1', 'books twice');
  assert.deepEqual(whys(p), ['Repeating: T1 failed twice the same way. Read: ldgr brief T1']);
  assert.match(typeIt(p, whys(p)[0]), /ldgr block T1 "/);

  const two = project(t);
  wave(two);
  two.task('Split a bill', '--wave', 'W1'); two.task('Show shares', '--wave', 'W1'); two.task('Share by link', '--wave', 'W1');
  fail(two, 'T1', 'no cent check'); fail(two, 'T3', 'no mark', 'other'); assert.deepEqual(whys(two), []);
  fail(two, 'T2', 'no total check');
  assert.deepEqual(whys(two), ['Repeating: W1, 2 tasks failed from one cause, skill. Read: ldgr go W1']);
  typeIt(two, whys(two)[0]);

  const told = project(t);
  told.ok('lesson', 'Give odd cents to the first people', '--pattern', 'rounding', '--who', 'cy');
  told.task('Split a bill');
  fail(told, 'T1', 'Rounding is off by one cent');
  const { st } = load(openProject(told.dir));
  st.mod.knowledge.held = { T1: ['K1'] };
  assert.deepEqual(attention(st).filter((a) => a.sign).map((a) => a.why), ["Repeating: T1's fail names rounding, the tag of lesson K1 its brief held. Read: ldgr brief T1"]);
  st.mod.knowledge.held = {};
  assert.deepEqual(attention(st).filter((a) => a.sign), [], 'a lesson the task was never shown is not held against it');
});

test('honest work raises no sign', (t) => {
  const p = project(t);
  wave(p);
  p.task('Split a bill', '--wave', 'W1');
  p.ok('start', 'T1', '--who', 'ana');
  p.ok('step', 'T1', '1', '--who', 'ana', '--sure', 'high'); p.ok('step', 'T1', '2', '--who', 'ana');
  assert.deepEqual(whys(p), []);
  done(p, 'T1');
  p.ok('verdict', 'T1', '--result', 'pass', '--who', 'ben', ...EV);
  assert.deepEqual(whys(p, 600), []);
});

test('a new try after a fail goes through its steps again, and that is no wrong order', (t) => {
  const p = held(t);
  closed(p); done(p, 'T1');
  p.ok('verdict', 'T1', '--result', 'fail', '--who', 'ben', ...EV, 'a cent is lost');
  p.ok('postmortem', 'T1', '--cause', 'skill', '--resolution', 'retry', '--who', 'ben', ...EV, 'rounded each share alone');
  p.ok('start', 'T1', '--who', 'ana');
  for (const step of ['1', '2']) assert.doesNotMatch(p.ok('step', 'T1', step, '--who', 'ana', '--sure', 'high'), /warned/);
  assert.deepEqual(whys(p), []);
  assert.match(p.ok('step', 'T1', '3', '--who', 'ana'), /warned: step-order \(T1 has no step 3/);
});

test('a planner reads every sign, or those of one wave, so none is left behind "and more"', (t) => {
  const p = project(t);
  wave(p);
  p.task('Split a bill', '--wave', 'W1'); p.task('Show a share');
  for (const [id, who] of [['T1', 'ana'], ['T2', 'ben']]) { p.ok('start', id, '--who', who); p.ok('step', id, '1', '--who', who, '--sure', 'low'); }
  assert.match(p.ok('go', 'all'), /^Signs\n {2}Deciding alone: T1, .*ldgr brief T1\n {2}Deciding alone: T2, .*ldgr brief T2$/m);
  assert.match(p.ok('go', 'W1'), /^Signs\n {2}Deciding alone: T1, .*$/m);
  assert.doesNotMatch(p.ok('go', 'W1'), /Deciding alone: T2/);
});

test('an agent that holds more trouble than fits is told how much more', (t) => {
  const p = project(t);
  for (let n = 1; n <= 9; n++) { p.task(`Part ${n}`); p.ok('start', `T${n}`, '--who', 'ana'); p.ok('step', `T${n}`, '1', '--who', 'ana', '--sure', 'low'); }
  const out = p.ok('go', '--who', 'ana'), seen = out.match(/Deciding alone/g)?.length ?? 0;
  assert.ok(seen === 9 || new RegExp(`and ${9 - seen} more|Not shown: .*Signs 9`).test(out), out);
});

test('a task carries one sign of lost time, not three', (t) => {
  const p = held(t);
  assert.equal(signs(p, 300).length, 1);
  assert.match(whys(p, 3 * 24 * 60)[0], /^In isolation: T1, /);
  assert.equal(view(openProject(p.dir), { now: later(3 * 24 * 60) }).attention.filter((a) => a.id === 'T1').length, 1);
});

/** A released contract whose rules are these, after `change`. */
function rules(p, version, change) {
  p.ok('draft');
  const file = join(ledgerIn(p.dir), 'contract', version, 'rules', 'ledger.yaml');
  writeFileSync(file, change(readFileSync(file, 'utf8')));
  p.owner('release', version, '--by', 'owner');
}

test('each number is the project\'s own where its rules set one, and with the module off nothing changes', (t) => {
  const old = held(t);
  rules(old, 'v1.1', (text) => text.replace(/^watch:\n( .*\n)+/m, ''));
  assert.match(whys(old, 31)[0], /^In isolation: /, 'a contract from before the signs uses the same numbers');

  const p = held(t);
  rules(p, 'v1.1', (text) => text.replace('in_isolation: 30', 'in_isolation: 90').replace('going_dark: 30', 'going_dark: 100').replace('drifting: 30', 'drifting: 100'));
  assert.deepEqual(whys(p, 89), []);
  assert.match(whys(p, 91)[0], /^In isolation: /);
  p.ok('module', 'off', 'watch');
  assert.deepEqual(whys(p, 300), []);
  assert.doesNotMatch(p.ok('go'), /Signs/);
});

test('a lead reads each sign once, under its name, and it is not listed again as loose, to grade or failed twice', (t) => {
  const p = project(t);
  for (const title of ['Split a bill', 'Show shares', 'Hold the slot']) p.task(title);
  p.ok('start', 'T1', '--who', 'ana');
  p.ok('start', 'T2', '--who', 'ben'); p.ok('step', 'T2', '1', '--who', 'ben'); p.ok('step', 'T2', '2', '--who', 'ben'); done(p, 'T2', 'ben');
  fail(p, 'T3', 'books twice'); fail(p, 'T3', 'books twice');
  const out = p.call(['go'], moved(61)).out;
  assert.match(out, /^Signs\n(?: {2}.*\n)* {2}In isolation: T1, ana has written nothing since starting it, 61 min, late by 31 min\. Read: ldgr brief T1$/m);
  assert.match(out, /^To grade\n {2}T2 Show shares \(ben did it\): ldgr brief T2\n {4}Claiming done: T2 is done, not graded for 61 min$/m);
  assert.equal(out.match(/ldgr brief T2/g).length, 1, 'its command is said once');
  assert.match(out, /^ {2}Repeating: T3 failed twice the same way\. Read: ldgr brief T3$/m);
  assert.doesNotMatch(out, /^Loose$/m, out);
  assert.doesNotMatch(out, /T3 failed twice the same way: ldgr block/);
  p.ok('module', 'off', 'watch');
  assert.doesNotMatch(p.call(['go'], moved(61)).out, /Claiming done|^Signs$/m, 'with the signs off the screen is as it was');
});

test('a worker reads its own sign with a line it can type, and the check-in goes under the sign\'s name', (t) => {
  const p = held(t);
  p.ok('step', 'T1', '1', '--who', 'ana', '--sure', 'low');
  const out = p.ok('go', '--who', 'ana');
  assert.match(out, /^Signs\n {2}Deciding alone: step 1 closed unsure, no question asked: ldgr block T1 "the exact question, max 15 words" --who ana --type <[a-z|]+>$/m);
  assert.doesNotMatch(out, /Going dark|Drifting/);

  // Heard from lately, and no step for half an hour: the check-in says it, so the sign is not said a second time beside it.
  const slow = held(t);
  slow.call(['note', 'T1', 'still reading', '--who', 'ana'], moved(20));
  const said = slow.call(['go', '--who', 'ana'], moved(31)).out;
  assert.match(said, /^Drifting\n {2}- no step of T1 has finished for 31 minutes/m);
  assert.equal(said.match(/Drifting|no step/g).length, 2, said);
  assert.match(held(t).call(['go', '--who', 'ana'], moved(31)).out, /^ {2}In isolation: nothing written since your start, 31 min: ldgr note T1 /m);
  const drift = held(t);
  drift.ok('step', 'T1', '2', '--who', 'ana');
  assert.match(drift.ok('go', '--who', 'ana'), /^ {2}Drifting: a step was closed out of order: ldgr note T1 "what is done, what is next" --who ana$/m);
});

test('the screens stay within their limits with many signs at once, and no command is cut', (t) => {
  const p = project(t);
  const ts = new Date(Date.now() - 90 * 60000).toISOString(), lines = [];
  const add = (line) => lines.push({ ts, ...line });
  const who = 'an-agent-with-a-very-long-name';
  for (let i = 1; i <= 40; i++) {
    const id = `T${i}`, worker = i % 2 ? who : `agent-${i}`;
    add({ kind: 'task', who: 'lead', task: id, title: 'Split every bill to the cent for all of them', text: 'Split', acceptance: ['it works'], steps: ['one', 'two'] });
    add({ kind: 'start', who: worker, task: id, text: `${id} started` });
    if (i % 4 === 1) add({ kind: 'step', who: worker, task: id, step: 2, sure: 'low', text: `${id} step` });
    if (i % 4 === 2) add({ kind: 'done', who: worker, task: id, text: `${id} done`, evidence: [{ type: 'test', ref: 'a' }] });
  }
  const made = append(openProject(p.dir), lines);
  assert.ok(made.ok, made.why);
  for (const [args, limit] of [[['go'], 400], [['go', '--who', who], 250], [['go', '--who', 'agent-4'], 250]]) {
    const out = run([...args, '--project', p.dir]).out;
    assert.ok(Math.ceil(out.length / 4) <= limit, `${args.join(' ')}: ${Math.ceil(out.length / 4)} tokens\n${out}`);
    assert.doesNotMatch(out, /ldgr [^\n]*…/, out);
    assert.match(out, /^Signs\n|\nSigns\n|Drifting|In isolation/, out);
  }
  for (const why of whys(p)) assert.ok(why.length <= 115, `${why.length}: ${why}`);
});
