// A repeat counts once. An agent that is cleared, or unsure whether a line went in, types it again and is told under which id it stands.
// Swallowing a real line is worse than writing one twice, so most of this is what must still be written.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { atTerminal, project } from './helpers.mjs';

const EV = ['--evidence', 'command:npm test'];
const goal = (target = '0 of 200') => ['goal', 'Bills split to the cent', '--measure', 'bills that do not add up', '--target', target, '--who', 'lead'];
const task = (title, accept = 'no cent is lost', ...rest) => ['task', title, '--accept', accept, '--step', 'one', '--step', 'two', '--who', 'lead', ...rest];
const lesson = (who = 'ben', pattern = 'rounding') => ['lesson', 'Give odd cents to the first people', '--pattern', pattern, '--who', who];
const decision = (text = 'Halves go to the first people', ...rest) => ['decision', text, ...EV, '--who', 'lead', ...rest];
const handoff = ['handoff', '--did', 'the split', '--next', 'the shares', '--who', 'dee'];

/** Types a command, which must write; the id it was recorded as. A handoff is known by its line, the rest by their own id. */
function filed(p, args) {
  const before = p.lines().length, out = p.ok(...args);
  const [, about, line] = out.match(/^(?:(\S+) )?\w+ recorded \((L\d+)/) ?? assert.fail(`not recorded: ${out}`);
  assert.ok(p.lines().length > before, out);
  return about && /^[TBWGDK]\d+$/.test(about) ? about : line;
}

/** Types a command that is on record already: it is told where, exit 0, and the ledger does not move. */
function again(p, args, id) {
  const before = p.read();
  const out = p.ok(...args);
  assert.match(out, new RegExp(`^already recorded as ${id}\\n`), `ldgr ${args.join(' ')}\n${out}`);
  assert.equal(p.read(), before, `ldgr ${args.join(' ')} wrote a line`);
  return out;
}

/** Types a command whose line is new, however like an old one: the ledger grows by it. */
function writes(p, args, { env } = {}) {
  const before = p.lines().length, r = p.call(args, { env });
  assert.equal(r.code, 0, `ldgr ${args.join(' ')}\n${r.out}`);
  assert.doesNotMatch(r.out, /already recorded/);
  assert.ok(p.lines().length > before, `ldgr ${args.join(' ')} wrote nothing`);
  return r.out;
}

test('ten commands typed twice write ten lines, and each second one names the first', (t) => {
  const p = project(t);
  const ten = [goal(), ['wave', '--title', 'Split', '--goal', 'A bill is split', '--who', 'lead'], decision(), task('Split a bill'),
    task('Show each share', 'each share is shown'), lesson(), handoff, ['start', 'T1', '--who', 'ana'], ['step', 'T1', '1', '--who', 'ana'], ['step', 'T1', '2', '--who', 'ana']];
  const before = p.lines().length;
  const ids = ten.map((args) => (args[0] === 'step' ? (writes(p, args), 'T1') : filed(p, args)));
  ten.forEach((args, i) => again(p, args, ids[i]));
  assert.equal(p.lines().length, before + 10);
});

test('the repeat says what to type next, from where things stand now', (t) => {
  const p = project(t);
  p.ok(...task('Split a bill'));
  assert.match(again(p, task('Split a bill'), 'T1'), /\nnext: Learn\. ldgr brief T1, then ldgr start T1 --who <you>\n/);
  p.ok('start', 'T1', '--who', 'ana');
  assert.equal(again(p, task('Split a bill'), 'T1'), 'already recorded as T1\n');
});

test('any typed field that differs makes a new line', (t) => {
  const p = project(t);
  for (const args of [goal(), decision(), task('Split a bill'), lesson()]) p.ok(...args);
  p.ok('wave', '--title', 'Split', '--goal', 'A bill is split', '--who', 'lead');
  for (const args of [
    goal('0 of 500'),
    decision('Halves go to the first people', '--area', 'money'),
    ['decision', 'Halves go to the first people', '--evidence', 'command:npm run count', '--who', 'lead'],
    task('Split a bill', 'no share is lost'),
    task('Split a bill', 'no cent is lost', '--wave', 'W1'),
    ['task', 'Split a bill', '--accept', 'no cent is lost', '--step', 'one', '--who', 'lead'],
    ['wave', '--title', 'Split', '--goal', 'Every share is shown', '--who', 'lead'],
    lesson('ben', 'money'),
    lesson('cy'),
  ]) writes(p, args);
});

test('a name is the same however it is typed, and an id typed with it must be the same', (t) => {
  const p = project(t);
  p.ok(...lesson('ben'));
  again(p, lesson(' Ben'), 'K1');
  p.ok('task', 'T5', 'Split a bill', '--accept', 'no cent is lost', '--who', 'lead');
  again(p, ['task', 'T5', 'Split a bill', '--accept', 'no cent is lost', '--who', 'lead'], 'T5');
  again(p, ['task', 'Split a bill', '--accept', 'no cent is lost', '--who', 'lead'], 'T5');
  writes(p, ['task', 'T9', 'Split a bill', '--accept', 'no cent is lost', '--who', 'lead']);
});

test('what no longer stands is filed again: a dropped or passed task, a closed wave, what was superseded', (t) => {
  const p = project(t);
  p.ok(...task('Split a bill'));
  p.ok('drop', 'T1', 'not now', '--who', 'lead');
  assert.equal(filed(p, task('Split a bill')), 'T2');
  p.ok('start', 'T2', '--who', 'ana');
  p.ok('done', 'T2', '--who', 'ana', ...EV);
  again(p, task('Split a bill'), 'T2');          // waiting for its grade, it still stands
  p.ok('verdict', 'T2', '--result', 'pass', '--who', 'ben', ...EV);
  assert.equal(filed(p, task('Split a bill')), 'T3');     // LDGR's own words for work that passed: file the new work

  const wave = ['wave', '--title', 'Split', '--goal', 'A bill is split', '--who', 'lead'];
  p.ok(...wave);
  p.ok('task', 'Round a share', '--accept', 'halves go up', '--wave', 'W1', '--who', 'lead');
  p.ok('drop', 'T4', 'not now', '--who', 'lead');
  p.ok('ceremony', '--closes', 'W1', '--who', 'lead', 'nothing to learn');
  assert.equal(filed(p, wave), 'W2');

  p.ok(...lesson());
  p.ok('lesson', 'Count the cents first', '--pattern', 'rounding', '--supersedes', 'K1', '--who', 'ben');
  writes(p, lesson());
  p.ok(...decision());
  p.ok('decision', 'Halves go to the payer', '--supersedes', 'D1', ...EV, '--who', 'lead');
  writes(p, decision());
  p.ok(...goal());
  p.ok('goal', 'Every share is shown', '--measure', 'shares not shown', '--target', '0 of 9', '--supersedes', 'G1', '--who', 'lead');
  writes(p, goal());
});

test('a reading of a goal is a measurement, so it is recorded each time', (t) => {
  const p = project(t);
  p.ok(...goal());
  const reading = ['goal', 'G1', '--now', '3 of 200', ...EV, '--who', 'cy'];
  writes(p, reading);
  writes(p, reading);
});

test('a cost or a run typed twice stays two', (t) => {
  const p = project(t, { runs: 'paid-models', flags: ['--budget', '10'] });
  for (const args of [['cost', '--usd', '0.40', '--who', 'ana'], ['run', 'R1', '--what', 'train', '--who', 'ana']]) {
    writes(p, args);
    writes(p, args);
  }
  assert.equal(p.lines().filter((l) => l.kind === 'cost').length, 2);
  assert.equal(p.lines().filter((l) => l.kind === 'run').length, 2);
});

test('a handoff is the one on record only while its writer has written nothing since', (t) => {
  const p = project(t);
  p.ok(...task('Split a bill'));
  const id = filed(p, handoff);
  again(p, handoff, id);
  p.ok('lesson', 'Count the cents first', '--pattern', 'rounding', '--who', 'ben');   // somebody else's line changes nothing
  again(p, handoff, id);
  p.ok('start', 'T1', '--who', 'dee');
  writes(p, handoff);
});

test('a step closed again is a repeat within one try, and only for who holds the work', (t) => {
  const p = project(t);
  p.ok(...task('Split a bill'));
  p.ok('start', 'T1', '--who', 'ana');
  p.ok('step', 'T1', '1', '--who', 'ana');
  again(p, ['step', 'T1', '1', '--who', 'ana'], 'T1');
  assert.match(p.no('step', 'T1', '1', '--who', 'ben'), /not-owner/);
  assert.match(writes(p, ['step', 'T1', '1', '--sure', 'low', '--who', 'ana']), /warned: step-order/);
  p.ok('step', 'T1', '2', '--who', 'ana');
  p.ok('done', 'T1', '--who', 'ana', ...EV);
  assert.match(p.no('step', 'T1', '1', '--who', 'ana'), /bad-transition/);
  p.ok('verdict', 'T1', '--result', 'fail', '--who', 'ben', ...EV, 'a cent is lost');
  p.ok('postmortem', 'T1', '--cause', 'skill', '--resolution', 'retry', '--who', 'ben', ...EV, 'rounded twice');
  p.ok('start', 'T1', '--who', 'ana');
  writes(p, ['step', 'T1', '1', '--who', 'ana']);        // the same words, a new try
});

test('done, block and note keep the answers they give today', (t) => {
  const p = project(t);
  p.ok(...task('Split a bill'));
  p.ok('start', 'T1', '--who', 'ana');
  p.ok('note', 'T1', 'halfway there', '--who', 'ana');
  assert.match(p.no('note', 'T1', 'halfway there', '--who', 'ana'), /duplicate-note/);
  p.ok('block', 'T1', 'Round half up?', '--type', 'decision', '--who', 'ana');
  assert.match(p.no('block', 'T1', 'Round half up?', '--type', 'decision', '--who', 'ana'), /bad-transition/);
  p.ok('answer', 'T1', 'yes', '--who', 'ben');
  p.ok('start', 'T1', '--who', 'ana');
  p.ok('done', 'T1', '--who', 'ana', ...EV);
  assert.match(p.no('done', 'T1', '--who', 'ana', ...EV), /bad-transition/);
});

test("the owner's word is never swallowed: a rule set back again, and a yes said again", (t) => {
  const p = project(t);
  p.key();
  const warn = ['decision', 'steps are not needed here', ...EV, '--rule', 'no-steps', '--mode', 'warn', '--who', 'owner'];
  writes(p, warn, { env: atTerminal() });
  writes(p, warn, { env: atTerminal() });

  p.ok('decision', 'many writers', '--pick', 'Postgres', '--area', 'database', ...EV, '--who', 'lead');
  const yes = ['decision', 'yes', '--approves', 'database', ...EV, '--who', 'owner'];
  writes(p, yes, { env: atTerminal() });
  writes(p, yes, { env: atTerminal() });
  p.owner('decision', 'fewer moving parts', '--pick', 'SQLite', '--area', 'database', '--supersedes', 'D3', ...EV, '--who', 'owner');
  writes(p, yes, { env: atTerminal() });
  // Typed by an agent, the owner's words are asked for, as ever, and are not answered with "recorded".
  assert.match(p.no(...yes), /needs the owner/);
});

test('a pick typed again names itself, and a plain pick is filed again once it was swapped', (t) => {
  const p = project(t);
  const pick = (tool, ...rest) => ['decision', `${tool} fits`, '--pick', tool, '--area', 'database', ...EV, '--who', 'lead', ...rest];
  p.ok(...pick('Postgres'));
  again(p, pick('Postgres'), 'D1');
  p.ok(...pick('SQLite', '--supersedes', 'D1'));
  writes(p, pick('Postgres', '--supersedes', 'D2'));
});

test('a setting the tool records itself is written each time it is changed', (t) => {
  const p = project(t);
  for (const state of ['off', 'on', 'off', 'on']) writes(p, ['module', state, 'knowledge']);
});
