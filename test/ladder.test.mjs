// Faults the simulation's ladder found, each with the rung that showed it.
import { ledgerIn } from './folder.mjs';
import assert from 'node:assert/strict';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { hashOf } from '../core/engine.mjs';
import { moved } from './clock.mjs';
import { KIT, project, run, tmp } from './helpers.mjs';

const VERSION = JSON.parse(readFileSync(join(KIT, 'package.json'), 'utf8')).version;

const two = (t) => { const p = project(t); p.ok('task', 'Share link', '--accept', 'x'); p.ok('task', 'Print view', '--accept', 'x'); p.ok('task', 'Page', '--accept', 'x'); return p; };

test('rung 2: work handed over is offered to the next agent, before work nobody has begun', (t) => {
  const p = two(t);
  p.ok('start', 'T2', '--who', 'bo'); p.ok('start', 'T1', '--who', 'ana');
  assert.doesNotMatch(p.ok('go', '--who', 'dee'), /over from/, 'both are still held');
  p.ok('handoff', 'T1', '--did', 'half', '--next', 'the rest', '--who', 'ana');
  const said = p.ok('go', '--who', 'dee');
  assert.match(said, /You take T1 over from ana: ldgr brief T1 --who dee/);
  assert.doesNotMatch(said, /You take T3: /, 'one thing to do, not two');
  assert.doesNotMatch(said, /T2 .*over from|bo is running/);
  p.ok('start', 'T1', '--who', 'dee');
  assert.match(p.ok('go', '--who', 'eli'), /You take T3: /);
});

test('rung 2: the agent that handed its work over is offered it as its own, never from itself', (t) => {
  const p = two(t);
  p.ok('start', 'T1', '--who', 'ana'); p.ok('handoff', 'T1', '--did', 'half', '--next', 'the rest', '--who', 'ana');
  assert.doesNotMatch(p.ok('go', '--who', 'ana'), /over from/);
});

test('rung 2: a waiting task says what it waits for, on the worker\'s and the planner\'s screens', (t) => {
  const p = project(t);
  p.ok('task', 'Split', '--accept', 'x'); p.ok('task', 'Round', '--accept', 'x'); p.ok('task', 'Page', '--accept', 'x', '--needs', 'T1,T2');
  for (const go of [p.ok('go', '--who', 'dee'), p.ok('go', 'all')]) assert.match(go, /T3 \[waiting\] Page · after T1, T2$/m);
});

test('rung 2: a printed line typed with its blanks left in is refused, and nothing is written', (t) => {
  const p = project(t); p.task();
  const before = p.lines().length;
  for (const line of [['start', 'T1', '--who', '<you>'], ['task', 'title, 2-5 words', '--accept', 'it works'], ['task', 'Split', '--accept', 'what must be true, with its number, max 12 words'],
    ['lesson', 'one sentence, max 15 words', '--pattern', 'rounding', '--who', 'ana'], ['lesson', 'Round once', '--pattern', '<tag>', '--who', 'ana'], ['note', 'T1', '<what you chose>', '--who', 'ana'],
    ['start', 'T1', '--who=<you>']]) assert.match(p.no(...line), /refused: "[^\n]*" is a blank to fill in\n {2}fix: /, line.join(' '));
  assert.equal(p.lines().length, before);
  // Words of one's own that only look a little like one are taken.
  p.ok('task', 'Show <b> as text', '--accept', 'a title of at most 5 words');
});

test('rung 2: a decision or a goal replaced while work is in hand is marked as new in that work\'s brief, until it is started again', (t) => {
  const p = project(t);
  p.ok('goal', 'Every cent adds up', '--measure', 'bills off', '--target', '0 of 100');
  p.ok('decision', 'Links carry the whole split', '--area', 'ui', '--evidence', 'file:n');
  p.ok('task', 'Share link', '--accept', 'x', '--area', 'ui', '--moves', 'G1');
  p.ok('start', 'T1', '--who', 'ana');
  assert.doesNotMatch(p.ok('brief', 'T1'), /New since/);
  p.ok('decision', 'Links carry a short code', '--area', 'ui', '--supersedes', 'D1', '--evidence', 'file:n');
  p.ok('goal', 'No cent is ever lost', '--measure', 'bills off', '--target', '0 of 100', '--supersedes', 'G1');
  const flat = p.ok('brief', 'T1').replace(/\s+/g, ' ');
  assert.match(flat, /D2 Links carry a short code New since the start, in place of D1/);
  assert.match(flat, /G2 No cent is ever lost New since the start, in place of G1/);
  p.ok('handoff', 'T1', '--did', 'half', '--next', 'the rest', '--who', 'ana'); p.ok('start', 'T1', '--who', 'bo');
  assert.doesNotMatch(p.ok('brief', 'T1'), /New since/, 'whoever starts now read it before starting');
});

test('rung 2: a decision reopened keeps its area, so the briefs that showed it still do', (t) => {
  const p = project(t);
  p.ok('decision', 'Links carry a short code', '--area', 'ui', '--evidence', 'file:n');
  p.ok('task', 'Share link', '--accept', 'x', '--area', 'ui');
  const at = p.lines().find((l) => l.kind === 'decision').id;
  assert.doesNotMatch(p.ok('decision', 'D1', 'Links carry the split again', '--for', at, '--evidence', 'file:notes.txt'), /No brief will show/);
  assert.match(p.ok('brief', 'T1'), /D1 Links carry the split again/);
  assert.match(p.ok('brief', 'D1'), /before: Links carry a short code/);
});

test('rung 2: brief takes the id of anything on record, and says when it was replaced', (t) => {
  const p = project(t);
  p.ok('goal', 'Every cent adds up', '--measure', 'bills off', '--target', '0 of 100');
  p.ok('decision', 'Links carry the whole split', '--area', 'ui', '--evidence', 'file:n', '--who', 'pam');
  p.ok('decision', 'Links carry a short code', '--area', 'ui', '--supersedes', 'D1', '--evidence', 'file:n');
  p.ok('lesson', 'Try an odd bill', '--pattern', 'rounding'); p.ok('practice', 'Count whole cents', '--check', 'add up', '--area', 'ui');
  p.ok('wave', 'W1', '--title', 'Split', '--goal', 'A bill is split');
  const before = p.read();
  const d1 = p.ok('brief', 'D1');
  assert.match(d1, /^D1 +Links carry the whole split$/m); assert.match(d1, /by pam/); assert.match(d1, /file:n/); assert.match(d1, /replaced by D2/);
  assert.match(p.ok('brief', 'G1'), /^G1 +Every cent adds up$[^]*bills off: not measured yet, target 0 of 100/m);
  assert.match(p.ok('brief', 'K1'), /^K1 +Try an odd bill$[^]*rounding/m);
  assert.match(p.ok('brief', p.lines().findLast((l) => l.kind === 'practice').practice), /Count whole cents\n[^]*check: add up/);
  assert.match(p.ok('brief', 'W1'), /^W1 +Split$[^]*A bill is split/m);
  assert.match(p.no('brief', 'D9'), /nothing here is called "D9"|no task "D9"/);
  assert.equal(p.read(), before);
});

test('rung 3: joining a folder with notes, an agent is sent to them, and told how to record what works already', (t) => {
  const p = project(t), sent = /Your work now: put everything notes\.md names in the ledger, one task each, all of it before you stop\. What is wanted: ldgr task /;
  assert.doesNotMatch(p.ok('go', '--who', 'ana'), /ldgr foundation/, 'an empty project has nothing to read');
  writeFileSync(join(p.dir, 'README.md'), 'Riding\n');
  assert.match(p.ok('go', '--who', 'ana'), /Read what is here already, README\.md: ldgr foundation/, 'a README lists no work'); assert.doesNotMatch(p.ok('foundation'), /notes\.md names/);
  writeFileSync(join(p.dir, 'notes.md'), 'Done: list\n');
  assert.match(p.ok('go', '--who', 'ana'), sent);
  const five = p.ok('foundation');
  assert.match(five, /--evidence file:notes\.md/);
  assert.match(five, /What works already: file it as a task, start it, then hand it in with its test\. Another agent grades it\./);
  assert.match(five, /What is half done: file it as a task, with --why "where it stands"\./);
  assert.match(p.ok('task', 'First', '--accept', 'it works'), /next: Learn\. Is everything notes\.md names filed, also what works already\? If not, file the next piece\. If so: ldgr go/);
  assert.doesNotMatch(p.ok('go', '--who', 'ana'), sent); assert.doesNotMatch(p.ok('foundation'), /works already/);
});

test('rung 4: a write cut off half way is repaired by the one command the refusal names, and no whole line is lost', (t) => {
  const p = project(t), at = join(ledgerIn(p.dir), 'ledger.jsonl'), pin = `${at}.head`;
  p.task(); p.ok('start', 'T1', '--who', 'ana');
  const good = p.read(), goodPin = readFileSync(pin, 'utf8');
  appendFileSync(at, '{"id":"L9","kind":"note","who":"ana","te');
  for (const line of [['go', '--who', 'ana'], ['check'], ['note', 'T1', 'x', '--who', 'ana']]) assert.match(p.no(...line), /refused: the last line is cut off[^\n]*\n {2}fix: [^\n]*: ldgr pin-head$/m);
  assert.match(p.ok('pin-head'), /took off a half line[^\n]*every whole line is kept/);
  assert.equal(p.read(), good); assert.equal(readFileSync(pin, 'utf8'), goodPin); p.ok('check');
  // The last whole line cut: the pin says it was recorded, so it is not thrown away.
  writeFileSync(at, good.slice(0, -5));
  assert.match(p.no('check'), /cut off[^\n]*\n {2}fix: restore \.ldgr\/ from version control/);
  assert.match(p.no('pin-head'), /cut off/); assert.equal(p.read(), good.slice(0, -5));
  // A whole word changed above the half line is not hidden by the repair.
  writeFileSync(at, `${good.replace('it works', 'it wurks')}{"id"`);
  assert.match(p.no('pin-head'), /not pinning a broken ledger/);
});

test('rung 4: a line whose ending alone is missing is finished, not taken off', (t) => {
  const p = project(t), at = join(ledgerIn(p.dir), 'ledger.jsonl');
  p.task(); const pin = readFileSync(`${at}.head`, 'utf8');
  p.ok('start', 'T1', '--who', 'ana'); const good = p.read();
  const lines = good.trimEnd().split('\n'), first = lines.findIndex((l) => JSON.parse(l).kind === 'start'), upTo = `${lines.slice(0, first + 1).join('\n')}\n`;
  const next = `L${first + 1} ${hashOf(lines[first])} ${Buffer.byteLength(upTo)}\n`;
  writeFileSync(at, upTo.slice(0, -1)); writeFileSync(`${at}.head`, pin); writeFileSync(`${at}.next`, next);
  assert.match(p.ok('pin-head'), /finished the last line/);
  assert.equal(p.read(), upTo); p.ok('check');
});

test('rung 4: upgrade on a ledger with a half line names the repair as the newer tool runs it', (t) => {
  const p = project(t, { old: true }), at = join(ledgerIn(p.dir), 'ledger.jsonl');      // only an older project holds a copy to upgrade
  p.task(); appendFileSync(at, '{"id"'); writeFileSync(join(ledgerIn(p.dir), 'ldgr.mjs'), readFileSync(join(KIT, 'dist', 'ldgr.mjs'), 'utf8').replaceAll(VERSION, '1.9.0'));
  // An older project moves only onto an installed program, so its owner installs first, into a home of this test's own.
  const home = process.env.LDGR_HOME;
  t.after(() => { process.env.LDGR_HOME = home; });
  process.env.LDGR_HOME = join(tmp(t), 'home');
  assert.equal(run(['install']).code, 0);
  const fix = /fix: .*: node (\S+) pin-head --project (\S+)$/m.exec(p.no('upgrade'));
  assert.ok(fix, p.no('upgrade'));
  assert.equal(run(['pin-head', '--project', fix[2]], { cli: fix[1] }).code, 0);
  p.ok('upgrade'); p.ok('check');
});

test('rung 4: a changed word in the middle is refused, and the fix says where the file comes back from', (t) => {
  const p = project(t); p.task(); p.ok('start', 'T1', '--who', 'ana');
  writeFileSync(join(ledgerIn(p.dir), 'ledger.jsonl'), p.read().replace('it works', 'it wurks'));
  assert.match(p.no('go'), /chain-broken[^\n]*\n {2}fix: [^\n]*version control/);
});

test('rung 4: work left silent for a day is offered before work nobody has begun; after half an hour it is not', (t) => {
  const p = two(t), later = (hours) => p.call(['go', '--who', 'dee'], moved(hours * 60)).stdout;
  p.ok('start', 'T2', '--who', 'ana');
  assert.match(later(1), /You take T1: /); assert.doesNotMatch(later(1), /over from/);
  assert.match(later(25), /You take T2 over from ana: ldgr brief T2/); assert.doesNotMatch(later(25), /You take T1: /);
});

test('rung 5: a second goal is set beside the first, so a clash is asked about before any work', (t) => {
  const p = project(t), goal = (text, ...more) => p.ok('goal', text, '--measure', 'shares off', '--target', '0 of 100', ...more);
  assert.doesNotMatch(goal('Every share is exact to the cent'), /both hold/);
  assert.match(goal('Every share is a whole dollar'), /next: Learn\. Can it and G1 \(Every share is exact to the cent\) both hold\? If not, ask the owner which stands, and replace the other: ldgr goal "[^\n]*" --supersedes <the one that goes>/);
  assert.doesNotMatch(goal('Every share is a round dollar', '--supersedes', 'G2'), /both hold/, 'a goal put right is not asked about again');
  assert.doesNotMatch(p.ok('goal', 'G1', '--now', '3 of 100', '--evidence', 'test:a'), /both hold/);
});

test('rung 6: a brief carries the newest five decisions of its area, says how many more there are, and one command lists them all', (t) => {
  const p = project(t), decide = (n, area = 'rates') => p.ok('decision', `Settled on ${n}`, '--area', area, '--evidence', 'file:n');
  for (let n = 1; n <= 5; n++) decide(n);
  p.ok('task', 'Rate a book', '--accept', 'x', '--area', 'rates');
  assert.doesNotMatch(p.ok('brief', 'T1'), /more decisions/);
  for (let n = 6; n <= 12; n++) decide(n);
  decide(13, 'loans');
  const said = p.ok('brief', 'T1');
  assert.deepEqual([...said.matchAll(/^decided +(D\d+)/gm)].map((m) => m[1]), ['D8', 'D9', 'D10', 'D11', 'D12']);
  assert.match(said, /^ +and 7 more decisions, before you go against one: ldgr brief rates$/m);
  const all = p.ok('brief', 'rates');
  assert.deepEqual([...all.matchAll(/\bD\d+\b/g)].map((m) => m[0]), Array.from({ length: 12 }, (_, i) => `D${12 - i}`));
  // One replaced while the work is in hand is told, however many there are.
  p.ok('start', 'T1', '--who', 'ana'); p.ok('decision', 'Settled again on 1', '--area', 'rates', '--supersedes', 'D1', '--evidence', 'file:n');
  assert.match(p.ok('brief', 'T1'), /Settled again on 1\n +New since the start, in place of D1/);
  assert.match(p.no('brief', 'nowhere'), /no task "nowhere"/);
});

test('real agents: a grader is told where its own cases go, and what to type when it cannot check', (t) => {
  const p = project(t); p.task(); p.ok('start', 'T1', '--who', 'ana'); p.ok('done', 'T1', '--who', 'ana', '--evidence', 'test:a');
  assert.match(readFileSync(join(p.dir, 'AGENTS.md'), 'utf8'), /Checking\? In a new file here, run cases the author did not use\./);
  const said = p.ok('brief', 'T1');
  assert.match(said.replace(/\s+/g, ' '), /check Your own cases go in a new file in this project\. If you cannot check it: ldgr note T1 "what stops you" next: Grade\./);
  const q = project(t); q.task(); assert.doesNotMatch(q.ok('brief', 'T1'), /Your own cases/, 'only finished work says so');
  p.ok('note', 'T1', 'what stops you: no shell here', '--who', 'ben');
});

test('real agents: when two have looked at finished work and neither graded it, the lead is told at once', (t) => {
  const p = project(t); p.task(); p.ok('start', 'T1', '--who', 'ana'); p.ok('note', 'T1', 'half way', '--who', 'zed'); p.ok('done', 'T1', '--who', 'ana', '--evidence', 'test:a');
  p.ok('note', 'T1', 'handed in', '--who', 'ana'); p.ok('note', 'T1', 'I may not run it', '--who', 'ben'); p.ok('note', 'T1', 'still not', '--who', 'ben');
  assert.match(p.ok('go'), /Claiming done: T1, ben left a note and no verdict/, 'words from before it was done name nobody');
  assert.doesNotMatch(p.ok('go'), /looked/);
  p.ok('note', 'T1', 'nor may I', '--who', 'cy');
  assert.match(p.ok('go'), /Claiming done: T1, 2 agents looked and none graded it/);
  p.ok('verdict', 'T1', '--result', 'pass', '--who', 'dee', '--evidence', 'test:a');
  assert.doesNotMatch(p.ok('go'), /looked/);
});

test('real agents: whoever holds the work is told that closing its steps and handing it in is theirs, not the grader\'s', (t) => {
  const p = project(t); p.task(); p.ok('start', 'T1', '--who', 'ana'); p.ok('step', 'T1', '1', '--who', 'ana');
  assert.match(p.ok('brief', 'T1').replace(/\s+/g, ' '), /yours Whoever has it closes every step and types done, with their own test\. Only then does another agent grade it\. next: Do\./);
  assert.match(readFileSync(join(p.dir, 'AGENTS.md'), 'utf8').replace(/\s+/g, ' '), /One agent finishes every step, then another grades it\./);
  p.ok('step', 'T1', '2', '--who', 'ana'); p.ok('done', 'T1', '--who', 'ana', '--evidence', 'test:a'); assert.doesNotMatch(p.ok('brief', 'T1'), /^yours/m, 'only work in hand says so');
});

test('real agents: a note that names a grader keeps nobody else from grading, and the brief says who did the work', (t) => {
  const p = project(t); p.task(); p.ok('start', 'T1', '--who', 'dee'); p.ok('done', 'T1', '--who', 'dee', '--evidence', 'test:a'); p.ok('note', 'T1', 'Both tests pass. Next: ben grades.', '--who', 'dee');
  assert.match(p.ok('brief', 'T1').replace(/\s+/g, ' '), /grade dee did the work\. Anyone who had no hand in it may grade it, whoever a note names\. check Your own cases/);
  p.ok('verdict', 'T1', '--result', 'pass', '--who', 'eli', '--evidence', 'test:b');
});

test('real agents: whoever passes work that failed first is told why it failed, to save it for the others', (t) => {
  const p = project(t); p.task(); const hand = (x) => { p.ok('start', 'T1', '--who', 'ana'); p.ok('done', 'T1', '--who', 'ana', '--evidence', `test:${x}`); };
  hand('a'); p.ok('verdict', 'T1', '--result', 'fail', '--who', 'ben', '--evidence', 'test:b');
  p.ok('postmortem', 'T1', '--cause', 'skill', '--resolution', 'retry', '--who', 'cy', '--evidence', 'test:b', 'each share is rounded alone'); hand('c');
  // Said before the grade as well: of 9 real agents told only after it, 3 had already stopped.
  assert.match(p.ok('go', '--who', 'eli'), /Passed\? It failed before, so save what it taught too: ldgr lesson /);
  assert.match(p.ok('brief', 'T1').replace(/\s+/g, ' '), /Passed\? It failed before, so save what it taught too: ldgr lesson /);
  assert.match(p.ok('verdict', 'T1', '--result', 'pass', '--who', 'eli', '--evidence', 'test:d'), /next: Repeat\. Not finished yet\. T1 failed first, "each share is rounded alone"\. Save that for the next agent, now: ldgr lesson .* --who <you>\. Then ldgr go/);
  p.task('Other'); p.ok('start', 'T2', '--who', 'ana'); p.ok('done', 'T2', '--who', 'ana', '--evidence', 'test:a');
  assert.doesNotMatch(p.ok('brief', 'T2'), /failed before/);
  assert.doesNotMatch(p.ok('verdict', 'T2', '--result', 'pass', '--who', 'eli', '--evidence', 'test:d'), /failed first/);
});

test('real agents: a note with no name is kept, and its writer is told that nobody is named on it', (t) => {
  const p = project(t); p.task();
  assert.match(p.ok('note', 'T1', 'half way'), /next: Nobody is named on this note\. Put --who <you> on every line you write\./);
  assert.doesNotMatch(p.ok('note', 'T1', 'more', '--who', 'ana'), /Nobody is named/);
});
