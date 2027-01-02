// One holder: work in hand is its holder's until it frees. An agent known to be running is never taken over; one known to have ended, or
// one that handed the work off, frees it at once; after a note, the silence limit of quiet does; with nothing to tell, 30 quiet
// minutes do; the owner's exception always does. No test waits: the child's clock is moved on instead (clock.mjs).
import { ledgerIn } from './folder.mjs';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { moved } from './clock.mjs';
import { atTerminal, project } from './helpers.mjs';

const PROOF = ['--evidence', 'command:npm test'];

/** A project with T1 in ana's hands. */
function held(t, opts) {
  const p = project(t, opts);
  p.task();
  p.ok('start', 'T1', '--who', 'ana');
  p.later = (minutes, ...args) => p.call(args, moved(minutes));
  return p;
}
const refused = (r, say) => { assert.equal(r.code, 1, r.out); assert.match(r.out, say); };
const took = (r) => { assert.equal(r.code, 0, r.out); assert.match(r.out, /^T1 start recorded/); };
const unwritten = (p, run) => { const before = p.read(); const out = run(); assert.equal(p.read(), before, 'nothing is written'); return out; };

/** The command a refusal or a screen printed, as words to type: quoted words stay one. */
const words = (line) => line.slice(line.indexOf('ldgr ') + 5).match(/(?:[^\s"']|"[^"]*"|'[^']*')+/g).map((w) => w.replace(/["']/g, ''));

test('held work is refused to anyone else, saying who has it, when it frees and the ways through', (t) => {
  const p = held(t);
  for (const args of [['start', 'T1'], ['step', 'T1', '1'], ['done', 'T1', ...PROOF], ['block', 'T1', 'Which size?', '--type', 'decision'], ['drop', 'T1', 'not wanted']]) {
    for (const who of ['ben', 'owner']) {
      const out = unwritten(p, () => p.no(...args, '--who', who));
      assert.match(out, /^refused: not-owner: ana has T1: it frees in 30 min, or at once with ana's handoff\n {2}fix: /, `${args[0]} ${who}: ${out}`);
    }
  }
  // The way through it names works as it is typed.
  const fix = p.no('start', 'T1', '--who', 'ben').match(/ldgr exception .*$/m)[0];
  p.key();
  const typed = p.call(words(fix), { env: atTerminal() });
  assert.equal(typed.code, 0, typed.out);
  took(p.call(['start', 'T1', '--who', 'ben']));
  assert.match(p.no('start', 'T1', '--who', 'cy'), /not-owner: ben has T1/, 'the exception freed one hold, not the next');
  p.ok('check');
});

test('the holder typing start again is told it is recorded, and nothing is written', (t) => {
  const p = held(t);
  for (const who of ['ana', 'Ana']) {
    const out = unwritten(p, () => p.ok('start', 'T1', '--who', who));
    assert.match(out, /^already recorded as T1\nnext: Do\. .*ldgr done T1 --who <you>/, out);
  }
  p.ok('step', 'T1', '1', '--who', 'ana');
  assert.match(p.ok('brief', 'T1'), /attempt 1/);
});

test('thirty minutes with no line from the holder frees the work, and then the old holder is refused', (t) => {
  const p = held(t);
  refused(p.later(29, 'start', 'T1', '--who', 'ben'), /ana has T1: it frees in 1 min/);
  refused(p.later(29, 'done', 'T1', ...PROOF, '--who', 'ben'), /not-owner/);
  // A hold that has ended lets another take the work, and only start does that: nothing is finished for somebody else.
  refused(p.later(31, 'done', 'T1', ...PROOF, '--who', 'ben'), /not-owner: ana has T1, and it is free to take\n {2}fix: take it first: ldgr start T1 --who <you>/);
  took(p.later(31, 'start', 'T1', '--who', 'ben'));
  for (const args of [['step', 'T1', '1'], ['done', 'T1', ...PROOF]]) refused(p.later(32, ...args, '--who', 'ana'), /not-owner: ben has T1/);
});

test('every line of the holder starts the thirty minutes again, and another agent\'s note does not', (t) => {
  const p = held(t);
  assert.equal(p.later(20, 'step', 'T1', '1', '--who', 'ana').code, 0);
  assert.equal(p.later(40, 'note', 'T1', 'ben was here', '--who', 'ben').code, 0);
  refused(p.later(45, 'start', 'T1', '--who', 'ben'), /ana has T1: it frees in 5 min/);
  took(p.later(51, 'start', 'T1', '--who', 'ben'));
});

test('a handoff that is the holder\'s last line passes the work on at once', async (t) => {
  for (const task of [['T1'], []]) {
    await t.test(`a handoff ${task.length ? 'on the task' : 'that names no task'}`, (t) => {
      const p = held(t);
      p.ok('handoff', ...task, '--did', 'half of it', '--next', 'the test', '--who', 'ana');
      took(p.call(['start', 'T1', '--who', 'ben']));
    });
  }
});

test('a note in the middle of work does not pass it on: it frees once its holder is quiet for the silence limit', (t) => {
  const p = held(t);
  p.ok('note', 'T1', 'chose the small size, going on', '--who', 'ana');
  refused(p.call(['start', 'T1', '--who', 'ben']), /^refused: not-owner: ana has T1: it frees in 15 min, or at once with ana's handoff\n/);
  assert.match(go(p, 'cy'), /ana has T1: it frees in 15 min, or at once with ana's handoff/);
  refused(p.later(14, 'start', 'T1', '--who', 'ben'), /it frees in 1 min/);
  took(p.later(16, 'start', 'T1', '--who', 'ben'));
});

test('a note with work written after it, or on other work, leaves the thirty minutes', async (t) => {
  await t.test('work written after it', (t) => {
    const p = held(t);
    p.ok('note', 'T1', 'starting with the test', '--who', 'ana');
    p.ok('step', 'T1', '1', '--who', 'ana');
    refused(p.later(16, 'start', 'T1', '--who', 'ben'), /it frees in 14 min/);
  });
  await t.test('a note on other work', (t) => {
    const p = held(t);
    p.task('Other');
    p.ok('note', 'T2', 'seen', '--who', 'ana');
    refused(p.later(16, 'start', 'T1', '--who', 'ben'), /it frees in 14 min/);
  });
});

test('how long silence takes is the number the contract holds, after a note and without one', (t) => {
  const p = held(t);
  p.ok('draft');
  const rules = join(ledgerIn(p.dir), 'contract', 'v1.1', 'rules', 'ledger.yaml');
  writeFileSync(rules, `${readFileSync(rules, 'utf8').replace('free_minutes: 30', 'free_minutes: 12')}\nreports:\n  silent_minutes: 5\n`);
  p.owner('release', 'v1.1', '--by', 'owner');
  refused(p.later(8, 'start', 'T1', '--who', 'ben'), /it frees in [34] min/);
  p.ok('note', 'T1', 'still on it', '--who', 'ana');
  refused(p.later(3, 'start', 'T1', '--who', 'ben'), /it frees in [23] min/);
  took(p.later(6, 'start', 'T1', '--who', 'ben'));
});

// ---------- an agent's program ----------

/** What Claude Code's hooks would tell of ana's session, its program being this test's own process: alive. */
function hook(p, event, extra = {}) {
  const r = p.call(['report', 'claude-code'], { env: { CLAUDE_PID: String(process.pid) }, input: JSON.stringify({ hook_event_name: event, session_id: 's1', ...extra }) });
  assert.equal(r.code, 0, r.out);
}
const bind = (p) => hook(p, 'PostToolUse', { tool_name: 'Bash', tool_input: { command: 'ldgr start T1 --who ana' }, tool_response: { stdout: 'T1 start recorded (L3)' } });

test('an agent known to be running is never taken over, after any silence or its own note', (t) => {
  const p = held(t);
  bind(p);
  for (const minutes of [0, 90]) refused(p.later(minutes, 'start', 'T1', '--who', 'ben'), /not-owner: ana has T1 and is running: it is not taken over/);
  p.ok('note', 'T1', 'still at it', '--who', 'ana');
  refused(p.later(0, 'start', 'T1', '--who', 'ben'), /is running/);
  assert.match(p.later(90, 'go', '--who', 'cy').out, /ana is running T1/);
  p.owner('exception', 'T1', '--rule', 'not-owner', '--evidence', 'command:why', 'it loops', '--who', 'owner');
  took(p.call(['start', 'T1', '--who', 'ben']));
});

test('an agent known to have ended frees its work at once', (t) => {
  const p = held(t);
  bind(p);
  hook(p, 'SessionEnd');
  took(p.call(['start', 'T1', '--who', 'ben']));
});

test('an agent cleared in a new session, typing start again, is followed there', (t) => {
  const p = held(t);
  bind(p);
  hook(p, 'SessionEnd');
  const said = p.ok('start', 'T1', '--who', 'ana');
  hook(p, 'PostToolUse', { session_id: 's2', tool_name: 'Bash', tool_input: { command: 'ldgr start T1 --who ana' }, tool_response: { stdout: said } });
  assert.match(p.no('start', 'T1', '--who', 'ben'), /ana has T1 and is running/);
});

// ---------- work that asked ----------

const ask = (p, who = 'ana') => p.ok('block', 'T1', 'Which colour?', '--type', 'decision', '--who', who);

test('work that asked and was answered is still its holder\'s, until it frees', (t) => {
  const p = held(t);
  ask(p);
  p.ok('answer', 'T1', 'the green one', '--who', 'cy');
  assert.match(p.no('start', 'T1', '--who', 'ben'), /not-owner: ana has T1: it frees in 30 min/);
  assert.match(p.no('drop', 'T1', 'no', '--who', 'ben'), /not-owner/);
  p.ok('start', 'T1', '--who', 'ana');
  ask(p);
  p.ok('answer', 'T1', 'the red one', '--who', 'cy');
  took(p.later(31, 'start', 'T1', '--who', 'ben'));
});

test('a question asked about failed work holds nothing: anyone takes it once it is answered', (t) => {
  const p = held(t);
  p.ok('step', 'T1', '1', '--who', 'ana'); p.ok('step', 'T1', '2', '--who', 'ana');
  p.ok('done', 'T1', '--who', 'ana', ...PROOF);
  p.ok('verdict', 'T1', '--result', 'fail', '--who', 'cy', ...PROOF, 'the colour is wrong');
  p.ok('postmortem', 'T1', '--cause', 'skill', '--resolution', 'retry', '--who', 'cy', ...PROOF, 'guessed the colour');
  ask(p, 'ben');
  p.ok('answer', 'T1', 'the green one', '--who', 'cy');
  took(p.call(['start', 'T1', '--who', 'ben']));
});

// ---------- drop ----------

test('work that waits for a grade is graded, not dropped', (t) => {
  const p = held(t);
  p.ok('done', 'T1', '--who', 'ana', ...PROOF);
  for (const who of ['ana', 'ben', 'owner']) {
    const out = unwritten(p, () => p.no('drop', 'T1', 'no', '--who', who));
    assert.match(out, /bad-transition: T1 is done and waits for a grade, so it is not dropped\n {2}fix: a different agent grades it: ldgr brief T1/, out);
  }
});

test('failed work is not dropped by whoever worked it; another agent may', (t) => {
  const p = held(t);
  p.ok('handoff', 'T1', '--did', 'half of it', '--next', 'the rest', '--who', 'ana');
  p.ok('start', 'T1', '--who', 'ben');
  p.ok('done', 'T1', '--who', 'ben', ...PROOF);
  p.ok('verdict', 'T1', '--result', 'fail', '--who', 'cy', ...PROOF, 'it does not work');
  for (const who of ['ana', 'ben']) assert.match(unwritten(p, () => p.no('drop', 'T1', 'no', '--who', who)), /bad-transition: T1 failed on work of [ab]\w+, who therefore does not drop it\n {2}fix: /);
  p.ok('drop', 'T1', 'not worth another try', '--who', 'dee');
});

test('work whose hold has ended may be dropped by another', (t) => {
  const p = held(t);
  refused(p.later(29, 'drop', 'T1', 'gone', '--who', 'ben'), /not-owner/);
  assert.equal(p.later(31, 'drop', 'T1', 'gone', '--who', 'ben').code, 0);
});

// ---------- what the screens offer ----------

const go = (p, who, minutes = 0) => p.call(['go', '--who', who], moved(minutes)).out;
const brief = (p, who, minutes = 0) => p.call(['brief', 'T1', '--who', who], moved(minutes)).out;

test('no screen offers start on work another holds; each says when it frees, and offers it once it has', (t) => {
  const p = held(t);
  for (const out of [go(p, 'cy'), brief(p, 'cy')]) {
    assert.doesNotMatch(out, /ldgr start|You take/, out);
    assert.match(out, /ana has T1: it frees in 30 min, or at once with ana's handoff/, out);
  }
  assert.match(go(p, 'cy', 31), /You take T1 over from ana: ldgr brief T1 --who cy/);
  const read = brief(p, 'cy', 31);
  assert.match(read, /next: Do\. ana has it, and it is free\. To take it over: ldgr start T1 --who <you>/, read);
  took(p.later(31, ...words('ldgr start T1 --who cy')));
});

test('answered work is offered to nobody but its holder while it is held', (t) => {
  const p = held(t);
  ask(p);
  assert.match(p.ok('brief', 'T1'), /next: Learn\. T1 waits for the owner\./);
  // Before the answer, nothing about starting it is another's to type.
  for (const out of [go(p, 'cy'), brief(p, 'cy')]) assert.doesNotMatch(out, /ldgr start/, out);
  p.ok('answer', 'T1', 'the green one', '--who', 'ben');
  for (const out of [go(p, 'cy'), brief(p, 'cy')]) {
    assert.doesNotMatch(out, /ldgr start/, out);
    assert.match(out, /ana has T1: it frees in \d+ min, or at once with ana's handoff/, out);
  }
  assert.match(go(p, 'ana'), /ldgr start T1 --who ana/);
  // Quiet since the answer is not left behind: a day of it is.
  assert.match(brief(p, 'cy', 31), /next: Learn\. ana goes on with it\./);
  assert.match(brief(p, 'cy', 1441), /ana has it, and it is free\. To take it over: ldgr start T1 --who <you>/);
});

test('the ledger keeps the takeover it was given, and reads it back', (t) => {
  const p = held(t);
  took(p.later(31, 'start', 'T1', '--who', 'ben'));
  p.ok('check');
  assert.ok(readFileSync(p.ledger, 'utf8').includes('"who":"ben"'));
});

test('work handed over by an agent still running is not offered, and free work still is', (t) => {
  const p = held(t);
  p.ok('task', 'Free work', '--accept', 'ok');
  bind(p);
  p.ok('handoff', 'T1', '--did', 'half', '--next', 'the rest', '--who', 'ana');
  const said = p.ok('go', '--who', 'cy');
  assert.match(said, /You take T\d+: ldgr brief T\d+/);
  assert.doesNotMatch(said, /You take T1 over|is running T1/);
});
