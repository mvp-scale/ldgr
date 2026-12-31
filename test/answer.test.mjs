// A question is never erased, and the owner's answer wins: work waiting on a question is not started again until somebody answers,
// and the owner's signed answer stands in place of an agent's, with both kept on record.
import { ledgerIn } from './folder.mjs';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { load, openProject } from '../core/store.mjs';
import { view } from '../core/view.mjs';
import reports from '../modules/reports.mjs';
import { project, run } from './helpers.mjs';

const ASK = 'Round half up or to even?';
/** A project with T1 started by ana, who then asks a question of this type. */
function asked(t, type = 'decision', options) {
  const p = project(t, options);
  p.task();
  p.ok('start', 'T1', '--who', 'ana');
  p.ok('block', 'T1', ASK, '--type', type, '--who', 'ana');
  return p;
}
/** Nothing is written by a refused command; what it said is returned. */
function refused(p, ...args) {
  const before = p.read(), out = p.no(...args);
  assert.equal(p.read(), before, `ldgr ${args.join(' ')} wrote something`);
  return out;
}
const replies = (p) => p.lines().filter((l) => l.kind === 'reply');

test('start on an unanswered question is refused, whoever types it, and the question stays', (t) => {
  const p = asked(t);
  for (const who of ['ana', 'ben', 'owner']) {
    assert.match(refused(p, 'start', 'T1', '--who', who), /^refused: unanswered: T1 waits for the owner\n {2}fix: take other work: ldgr go$/m, who);
  }
  assert.match(p.ok('brief', 'T1'), /^waits on Round half up or to even\?$/m);
  p.ok('go');      // the fix, as typed
  p.ok('answer', 'T1', 'to even', '--who', 'ben');
  assert.match(p.ok('start', 'T1', '--who', 'ana'), /^T1 start recorded/m);
});

test('a question others may answer is waited on as such', (t) => {
  const p = asked(t, 'access');
  assert.match(refused(p, 'start', 'T1', '--who', 'ben'), /^refused: unanswered: T1 waits for an answer\n {2}fix: take other work: ldgr go$/m);
});

test('with the reports module off nobody can answer, so blocked work starts again as before; switched on, the old lines still read', (t) => {
  const p = asked(t, 'decision', { runs: 'people' });
  assert.match(p.ok('start', 'T1', '--who', 'ana'), /^T1 start recorded/m);
  p.ok('module', 'on', 'reports');
  p.ok('check');
});

test('the owner\'s signed answer stands in place of an agent\'s, and both stay on record', (t) => {
  const p = asked(t);
  p.key();
  p.ok('answer', 'T1', 'half up', '--who', 'ben');
  assert.match(p.ok('brief', 'T1'), /^answer {3}by ben \(not signed\): half up$/m);
  for (const who of ['ben', 'cy', 'ana']) assert.match(refused(p, 'answer', 'T1', 'to even', '--who', who), /^refused: bad-answer: T1 is already answered by ben\n {2}fix: whoever asked goes on: ldgr start T1 --who ana$/m, who);
  // Anybody can type the owner's name; only the owner can sign.
  assert.match(refused(p, 'answer', 'T1', 'to even', '--who', 'owner'), /this needs the owner: replace the answer of ben on T1: "to even"\n {2}fix: the owner runs in their own terminal: node \.ledger\/ldgr\.mjs answer T1 /);
  assert.match(p.owner('answer', 'T1', 'to even', '--who', 'owner'), /^T1 answer recorded/m);
  assert.deepEqual(replies(p).map((l) => [l.who, l.text, Boolean(l.sig)]), [['ben', 'half up', false], ['owner', 'to even', true]]);
  assert.match(p.ok('brief', 'T1'), /^answer {3}by owner: to even$/m);
  assert.match(p.ok('block', 'T1', '--wait', '--who', 'ana'), /^answered by owner: to even$/m);
  const v = view(openProject(p.dir));
  assert.equal(v.tasks[0].detail, 'answered by owner: to even');
  assert.deepEqual(v.feed.filter((a) => a.kind === 'reply').map((a) => a.text).sort(), ['half up (not signed)', 'to even'], 'only the unsigned one is marked');
  // The owner's answer is signed, so no agent's word takes its place.
  assert.match(refused(p, 'answer', 'T1', 'half up', '--who', 'ben'), /T1 is already answered by owner/);
  p.ok('check');
  p.ok('start', 'T1', '--who', 'ana');
});

test('with no owner key nobody can overrule an answer, and the refusal says to set one', (t) => {
  const p = asked(t);
  p.ok('answer', 'T1', 'half up', '--who', 'ben');
  for (const who of ['owner', 'cy']) {
    assert.match(refused(p, 'answer', 'T1', 'to even', '--who', who), /^refused: bad-answer: T1 is already answered by ben, and with no owner key nobody can overrule it\n {2}fix: the owner sets one, once, in their own terminal: node \.ledger\/ldgr\.mjs key$/m, who);
  }
  p.key();      // the fix, as typed
  p.owner('answer', 'T1', 'to even', '--who', 'owner');
  assert.equal(replies(p).length, 2);
});

test('a question that is the owner\'s to answer reads as waiting for the owner, with the line the owner types', (t) => {
  const p = project(t);
  p.task();
  p.ok('start', 'T1', '--who', 'ana');
  const after = p.ok('block', 'T1', ASK, '--type', 'decision', '--who', 'ana');
  const types = 'node .ledger/ldgr.mjs answer T1 "your answer" --who owner';
  assert.match(after, /^next: Learn\. T1 waits for the owner\. Take other work: ldgr go$/m);
  assert.ok(after.includes(`      The owner types: ${types}\n`), after);
  assert.ok(p.ok('brief', 'T1').includes(`answer   none yet: T1 waits for the owner\n         ${types}\n`));
});

/** The task's holder as the program that runs it is known: `facts` written over what the file says of ana. */
function heard(p, facts) {
  const file = join(ledgerIn(p.dir), 'now.json'), all = JSON.parse(p.ok('view')).modules.reports.agents;
  assert.equal(all.length, 1);
  writeFileSync(file, JSON.stringify({ v: 1, agents: { ana: { id: 'T1:ana', contextId: 'ana', status: { state: 'TASK_STATE_WORKING', message: { parts: [{ text: '' }] }, timestamp: new Date().toISOString() }, metadata: { ldgr: { who: 'ana', task: 'T1', ...facts } } } } }));
  const { st } = load(openProject(p.dir));
  return reports.alive(st, st.tasks.T1);
}

test('alive says whether the holder\'s program runs, has ended, or cannot be told', (t) => {
  const p = project(t);
  p.task();
  p.ok('start', 'T1', '--who', 'ana');
  assert.equal(heard(p, {}), undefined, 'no program was heard');
  assert.equal(heard(p, { program: 'claude-code' }), undefined, 'heard, with no process to look for, and not ended');
  assert.equal(heard(p, { program: 'claude-code', pid: process.pid }), true);
  assert.equal(heard(p, { program: 'claude-code', pid: 2 ** 22 }), false, 'its process is gone');
  assert.equal(heard(p, { program: 'claude-code', pid: process.pid, ended: new Date().toISOString() }), false, 'its session ended');
  writeFileSync(join(ledgerIn(p.dir), 'now.json'), '{');
  const { st } = load(openProject(p.dir));
  assert.equal(reports.alive(st, st.tasks.T1), undefined, 'no file to read');
});

test('a session is followed from a start that was recorded before, so a cleared agent is heard again', (t) => {
  const p = project(t);
  p.task();
  p.ok('start', 'T1', '--who', 'ana');
  const session = () => JSON.parse(p.ok('view')).modules.reports.agents[0];
  const bash = (command, stdout) => {
    const r = run(['report', 'claude-code', '--project', p.dir], { input: JSON.stringify({ session_id: 'sess-2', cwd: p.dir, hook_event_name: 'PostToolUse', tool_name: 'Bash', tool_input: { command }, tool_response: { stdout, stderr: '' } }), env: { CLAUDE_PID: String(process.pid) } });
    assert.equal(r.code, 0, r.out);
  };
  bash('node .ledger/ldgr.mjs task "x" --accept "y" --who ana', 'already recorded as T1\n');
  assert.equal(session().program, null, 'only a start binds a session');
  bash('node .ledger/ldgr.mjs start T1 --who ana', 'already recorded as T1\nnext: Do.\n');
  assert.equal(session().program, 'claude-code');
});
