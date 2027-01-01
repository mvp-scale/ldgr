// Who is running and what is loose: the items `go` is built from. They come from the ledger, so they are there with no agent program,
// and say more where one is heard.
import { ledgerIn } from './folder.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { attention } from '../core/engine.mjs';
import { keep, load, openProject } from '../core/store.mjs';
import reports from '../modules/reports.mjs';
import { project, run, tmp } from './helpers.mjs';

const EV = ['--evidence', 'test:a'];
const later = (minutes) => new Date(Date.now() + minutes * 60000).toISOString();
const items = (p, hook, minutes = 0) => reports[hook](load(openProject(p.dir)).st, { now: later(minutes) });
const running = (p, minutes) => items(p, 'running', minutes);
const loose = (p, minutes) => items(p, 'loose', minutes);
const one = (list, task) => list.find((x) => x.task === task);
const pick = (from, ...keys) => Object.fromEntries(keys.map((k) => [k, from?.[k]]));

/** ana has T1 and bo has T2, each with two steps. */
function two(t) {
  const p = project(t);
  p.ok('task', 'Split a bill', '--accept', 'it works', '--step', 'one', '--step', 'two');
  p.ok('task', 'Show shares', '--accept', 'it works', '--step', 'one', '--step', 'two');
  p.ok('start', 'T1', '--who', 'ana');
  p.ok('start', 'T2', '--who', 'bo');
  return p;
}

/** The entry an agent's program keeps for one agent, changed by hand. */
const entry = (p, who, change) => keep(openProject(p.dir), 'now.json', (text) => {
  const j = JSON.parse(text);
  change(j.agents[who].metadata.ldgr, j.agents[who]);
  return JSON.stringify(j);
});

/** A Claude Code session, heard through its hooks as the settings file would call them. */
function session(t, p, id) {
  const transcript = join(tmp(t), `${id}.jsonl`);
  writeFileSync(transcript, '');
  const hook = (event, more = {}) => {
    const input = { session_id: id, transcript_path: transcript, cwd: p.dir, hook_event_name: event, ...more };
    const r = run(['report', 'claude-code', '--project', p.dir], { input: JSON.stringify(input), env: { CLAUDE_PID: String(process.pid) } });
    assert.equal(r.code, 0, r.out);
  };
  const bash = (command, stdout = '') => hook('PostToolUse', { tool_name: 'Bash', tool_input: { command }, tool_response: { stdout, stderr: '' } });
  return { hook, bash, start: (task, who) => bash(`node .ledger/ldgr.mjs start ${task} --who ${who}`, `${task} start recorded (L9)`) };
}

test('a lead\'s go names a working agent and its step', (t) => {
  const p = two(t);
  p.ok('step', 'T1', '1', '--sure', 'high', '--who', 'ana');
  assert.match(p.ok('go'), /^Running[^\n]*\n(?: [^\n]*\n)*? [^\n]*ana[^\n]*T1[^\n]*step 1 of 2/m);
});

/** The time of work just taken, with no tick yet and nothing counted. */
const TIME = { spent: 0, est: 30, late: 0, tokens: null, changed: null, tickAt: null, stalled: 0 };
test('running holds each task in hand, from the ledger alone where no program reports', (t) => {
  const p = two(t);
  p.ok('step', 'T1', '1', '--sure', 'high', '--who', 'ana');
  assert.deepEqual(running(p), [
    { task: 'T1', title: 'Split a bill', who: 'ana', state: 'working', step: 1, steps: 2, sure: 'high', quiet: 0, busy: false, program: null, note: null, ...TIME, tickAt: 0 },
    { task: 'T2', title: 'Show shares', who: 'bo', state: 'working', step: 0, steps: 2, sure: null, quiet: 0, busy: false, program: null, note: null, ...TIME },
  ]);
  // The file is kept for a day and is not in a clone: the ledger still says who has what.
  writeFileSync(join(ledgerIn(p.dir), 'now.json'), '{"v":1,"agents":{}}');
  assert.deepEqual(running(p).map((a) => [a.who, a.step, a.sure, a.program]), [['ana', 1, 'high', null], ['bo', 0, null, null]]);
  assert.deepEqual(running(p, 20).map((a) => [a.state, a.quiet]), [['silent', 20], ['silent', 20]]);
  p.ok('step', 'T2', '1', '--sure', 'low', '--who', 'bo');
  assert.equal(one(running(p), 'T2').state, 'unsure');
  p.ok('done', 'T1', '--who', 'ana', ...EV);
  assert.deepEqual(running(p).map((a) => a.task), ['T2'], 'finished work is not in hand');
});

test('work in hand is loose until its holder leaves a note, and a note by another does not count', (t) => {
  const p = two(t);
  assert.deepEqual(one(loose(p), 'T1'), { kind: 'unsaid', task: 'T1', title: 'Split a bill', who: 'ana', quiet: 0, after: 'start', late: false });
  p.ok('step', 'T1', '1', '--who', 'ana');
  assert.deepEqual(pick(one(loose(p, 14), 'T1'), 'after', 'quiet', 'late'), { after: 'step 1', quiet: 14, late: false });
  assert.deepEqual(pick(one(loose(p, 15), 'T1'), 'quiet', 'late'), { quiet: 15, late: true });
  p.ok('note', 'T1', 'seen it, looks right', '--who', 'cy');
  assert.equal(one(loose(p), 'T1').after, 'step 1', 'a note by another says nothing for the holder');
  assert.equal(one(running(p), 'T1').note, null);
  p.ok('note', 'T1', 'sum is done, shares next', '--who', 'ana');
  assert.deepEqual(loose(p).map((x) => x.task), ['T2']);
  assert.equal(one(running(p), 'T1').note, 'sum is done, shares next');
  p.ok('step', 'T1', '2', '--who', 'ana');
  assert.equal(one(loose(p), 'T1').after, 'step 2', 'work after the note is unsaid again');
  assert.equal(one(running(p), 'T1').note, 'sum is done, shares next', 'the newest note stays beside the agent');
  // A handoff that names no task speaks for whatever its writer holds.
  p.ok('handoff', '--did', 'half', '--next', 'the rest', '--who', 'ana');
  p.ok('handoff', '--did', 'half', '--next', 'the rest', '--who', 'bo');
  assert.deepEqual(loose(p), []);
});

test('a question with no answer and work with no grade are loose, and each says who can end it', (t) => {
  const p = two(t);
  p.ok('block', 'T1', 'Round half up or to even?', '--type', 'decision', '--who', 'ana');
  p.ok('block', 'T2', 'Is the export in?', '--type', 'dependency', '--who', 'bo');
  assert.deepEqual(one(loose(p, 30), 'T1'), { kind: 'asks', task: 'T1', title: 'Split a bill', who: 'ana', quiet: 30, type: 'decision', question: 'Round half up or to even?', owner: true });
  assert.equal(one(loose(p), 'T2').owner, false, 'another agent may clear a dependency');
  assert.deepEqual(running(p), [], 'a question is not work in hand');
  p.ok('note', 'T1', 'waiting on the rounding', '--who', 'ana');
  assert.equal(one(loose(p), 'T1').kind, 'asks', 'a note does not answer');
  p.ok('answer', 'T1', 'to even', '--who', 'pam');
  assert.equal(one(loose(p), 'T1'), undefined);
  p.ok('start', 'T1', '--who', 'ana');
  p.ok('done', 'T1', '--who', 'ana', ...EV);
  assert.deepEqual(one(loose(p, 45), 'T1'), { kind: 'ungraded', task: 'T1', title: 'Split a bill', who: 'ana', quiet: 45 });
  p.ok('verdict', 'T1', '--result', 'pass', '--who', 'cy', ...EV);
  assert.equal(one(loose(p), 'T1'), undefined);
});

test('who may answer is what attention says, for every type of question', (t) => {
  for (const type of ['decision', 'access', 'dependency', 'defect', 'unknown']) {
    const p = two(t);
    p.ok('block', 'T1', 'Which shop first?', '--type', type, '--who', 'ana');
    const { st } = load(openProject(p.dir));
    const said = attention(st).find((a) => a.type === 'Blocked' && a.id === 'T1');
    assert.equal(one(reports.loose(st, { now: later(0) }), 'T1').owner, said.owner !== false, type);
  }
});

test('where a program reports, its tool calls count as a word and its end is seen', (t) => {
  const p = two(t);
  const ana = session(t, p, 's-ana'), bo = session(t, p, 's-bo');
  ana.start('T1', 'ana');
  bo.start('T2', 'bo');
  assert.deepEqual(running(p).map((a) => [a.program, a.state, a.busy]), [['claude-code', 'working', false], ['claude-code', 'working', false]]);
  ana.hook('PreToolUse', { tool_name: 'Bash', tool_input: { command: 'sleep 1' } });
  assert.equal(one(running(p), 'T1').busy, true);
  // Heard 2 minutes before the screen, though the last ledger line is 20 old: it is working, and still has written nothing.
  entry(p, 'ana', (m, e) => { e.status.timestamp = later(18); });
  assert.deepEqual(pick(one(running(p, 20), 'T1'), 'state', 'quiet'), { state: 'working', quiet: 2 });
  assert.deepEqual(pick(one(loose(p, 20), 'T1'), 'quiet', 'late'), { quiet: 20, late: true });
  // Ended without a report.
  ana.hook('SessionEnd', { reason: 'other' });
  assert.equal(one(running(p), 'T1').state, 'ended');
  assert.equal(one(loose(p), 'T1').late, true, 'what it knew is not coming');
  // Said where it stopped, then ended: in hand, with nobody on it, and nothing unsaid.
  p.ok('note', 'T2', 'half done, tests next', '--who', 'bo');
  bo.bash('node .ledger/ldgr.mjs note T2 "half done, tests next" --who bo', 'T2 note recorded (L9)');
  bo.hook('SessionEnd', { reason: 'other' });
  assert.deepEqual(pick(one(running(p), 'T2'), 'state', 'note'), { state: 'left', note: 'half done, tests next' });
  assert.equal(one(loose(p), 'T2'), undefined);
});

test('a program whose process is gone has ended', (t) => {
  const p = two(t);
  const gone = spawnSync(process.execPath, ['-e', '']).pid;
  entry(p, 'ana', (m) => { m.pid = gone; m.program = 'claude-code'; });
  assert.equal(one(running(p), 'T1').state, 'ended');
  assert.equal(one(loose(p), 'T1').late, true);
});

test('the silence limit is the project\'s own where its rules set one', (t) => {
  const p = two(t);
  p.ok('draft');
  appendFileSync(join(ledgerIn(p.dir), 'contract', 'v1.1', 'rules', 'ledger.yaml'), '\nreports:\n  silent_minutes: 45\n');
  p.owner('release', 'v1.1', '--by', 'owner');
  assert.equal(one(running(p, 30), 'T1').state, 'working');
  assert.equal(one(loose(p, 30), 'T1').late, false);
  assert.equal(one(loose(p, 45), 'T1').late, true);
});
