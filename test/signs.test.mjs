// The signs a program shows: what an agent's own hooks tell that the ledger cannot. A stand-in Claude Code session is typed in the fields the
// current hooks documentation names. A field that is missing or of another shape raises nothing: a sign goes silent, never wrong.
import { ledgerIn } from './folder.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import reports from '../modules/reports.mjs';
import { NAMES } from '../modules/watch.mjs';
import { load, openProject } from '../core/store.mjs';
import { view } from '../core/view.mjs';
import { moved } from './clock.mjs';
import { project, run, tmp } from './helpers.mjs';

const later = (minutes) => new Date(Date.now() + minutes * 60000).toISOString();
const signs = (p, minutes = 0) => view(openProject(p.dir), { now: later(minutes) }).attention.map((a) => a.why).filter((why) => /^(Going dark|In isolation|Deciding alone|Drifting)/.test(why));
const running = (p) => reports.running(load(openProject(p.dir)).st, { now: later(0) });

/** ana has T1, on a card that names these files, and her program is heard. */
function heard(t, ...card) {
  const p = project(t);
  p.ok('task', 'Split a bill', '--accept', 'it works', '--step', 'one', '--step', 'two', ...(card.length ? ['--touches', card.join(',')] : []));
  p.ok('start', 'T1', '--who', 'ana');
  const transcript = join(tmp(t), 'sess-1.jsonl');
  writeFileSync(transcript, '');
  p.hook = (event, more = {}, at = 0) => {
    const input = { session_id: 'sess-1', transcript_path: transcript, cwd: p.dir, hook_event_name: event, ...more };
    const r = run(['report', 'claude-code', '--project', p.dir], { input: JSON.stringify(input), ...moved(at, { CLAUDE_PID: String(process.pid) }) });
    assert.equal(r.code, 0, r.out);
  };
  p.tool = (tool_name, tool_input, at = 0) => p.hook('PostToolUse', { tool_name, tool_input, tool_response: { stdout: '' } }, at);
  p.bash = (command, stdout = '', at = 0) => p.hook('PostToolUse', { tool_name: 'Bash', tool_input: { command }, tool_response: { stdout } }, at);
  p.edit = (file, tool = 'Edit', field = 'file_path') => p.tool(tool, { [field]: file.startsWith('/') ? file : join(p.dir, file), new_string: 'SECRET-CONTENT' });
  p.bash('ldgr start T1 --who ana', 'T1 start recorded (L3)');
  return p;
}

/** A released contract with one of the signs' numbers changed. */
function number(p, name, to) {
  p.ok('draft');
  const file = join(ledgerIn(p.dir), 'contract', 'v1.1', 'rules', 'ledger.yaml');
  writeFileSync(file, readFileSync(file, 'utf8').replace(new RegExp(`(\\n {2}${name}: )\\d+`), `$1${to}`));
  p.owner('release', 'v1.1', '--by', 'owner');
}

test('many tool calls and no note or question is deciding alone, until something is written', (t) => {
  const p = heard(t);
  number(p, 'deciding_alone', 3);
  p.bash('ls'); p.bash('ls');
  assert.deepEqual(signs(p), []);
  p.bash('ls');
  assert.deepEqual(signs(p), ['Deciding alone: T1, 3 tool calls and no note or question. Read: ldgr brief T1']);
  assert.equal(running(p)[0].calls, 3);
  assert.match(p.ok('go'), /\nSigns\n {2}Deciding alone: T1, 3 tool calls and no note or question\. Read: ldgr brief T1\n/);
  assert.match(p.ok('go', '--who', 'ana'), /Deciding alone: 3 tool calls and no note or question: ldgr block T1 "[^"]+" --who ana --type </);
  p.ok('note', 'T1', 'sum is done, shares next', '--who', 'ana');
  assert.deepEqual([running(p)[0].calls, signs(p)], [0, []]);
  p.bash('ls'); p.bash('ls'); p.bash('ls');
  assert.equal(signs(p).length, 1, 'counted again from the note');
  p.ok('block', 'T1', 'Which shop first?', '--type', 'access', '--who', 'ana');
  p.ok('answer', 'T1', 'the near one', '--who', 'ben');
  p.ok('start', 'T1', '--who', 'ana');
  p.bash('ldgr start T1 --who ana', 'T1 start recorded (L9)');
  assert.deepEqual([running(p)[0].calls, signs(p)], [0, []], 'and from a question, after the answer');
});

test('a file changed that the card does not name is drifting, told to the lead and to whoever changed it', (t) => {
  const p = heard(t, 'split.mjs', 'ui/');
  p.edit('split.mjs'); p.edit('ui/share/list.mjs');
  assert.deepEqual([running(p)[0].outside, signs(p)], [[], []], 'the card\'s own files, a folder among them');
  p.edit('server/pay.mjs');
  assert.deepEqual(signs(p), ['Drifting: T1, ana changed server/pay.mjs, which its card does not name. Read: ldgr brief T1']);
  assert.match(p.ok('go'), /Drifting: T1, ana changed server\/pay\.mjs, which its card does not name\. Read: ldgr brief T1\n/);
  assert.match(p.ok('go', '--who', 'ana'), /Drifting: server\/pay\.mjs is not on T1's card: ldgr note T1 "what is done, what is next" --who ana/);
  p.edit('docs/notes.md', 'Write');
  p.edit('try.ipynb', 'NotebookEdit', 'notebook_path');
  p.edit('server/pay.mjs');
  assert.deepEqual(running(p)[0].outside, ['server/pay.mjs', 'try.ipynb', 'docs/notes.md'], 'the newest first, each once, a few');
  const kept = readFileSync(join(ledgerIn(p.dir), 'now.json'), 'utf8');
  for (const word of ['SECRET', p.dir]) assert.ok(!kept.includes(word), word);
});

test('the test of a file on the card is the proof the flow asks for, not drift', (t) => {
  const p = heard(t, 'split.mjs', 'lib/rate.py', 'pay.go');
  for (const file of ['split.test.mjs', 'test/split.test.mjs', 'split.spec.mjs', 'split.check.mjs', 'tests/test_rate.py', 'pay_test.go']) p.edit(file);
  assert.deepEqual([running(p)[0].outside, signs(p)], [[], []]);
  p.edit('server/other.test.mjs'); p.edit('split.test.json');
  assert.deepEqual(running(p)[0].outside, ['split.test.json', 'server/other.test.mjs'], 'a test of something else is');
});

test('a changed format, and a file that is no business of the card, raise nothing', (t) => {
  const p = heard(t, 'split.mjs');
  p.tool('Edit', { path: join(p.dir, 'a.mjs') });
  p.tool('Edit', { file_path: ['a.mjs'] });
  p.tool('Edit', { file_path: 'a.mjs' });
  p.tool('Edit', undefined);
  p.tool('MultiFileEdit', { file_path: join(p.dir, 'a.mjs') });
  p.tool('Read', { file_path: join(p.dir, 'a.mjs') });
  p.tool('constructor', { file_path: join(p.dir, 'a.mjs') });
  p.edit('/etc/hosts');
  p.edit(join(p.dir, '..', 'other', 'a.mjs'));
  p.edit('.ledger/notes.md');
  p.edit('.claude/worktrees/w1/split.mjs');
  p.edit(join(p.dir, 'split.mjs'));
  p.hook('PostToolUseFailure', { tool_name: 'Edit', tool_input: { file_path: join(p.dir, 'a.mjs') }, error: 'no' });
  p.hook('PreToolUse', { tool_name: 'Edit', tool_input: { file_path: join(p.dir, 'a.mjs') } });
  assert.deepEqual([running(p)[0].outside, signs(p)], [[], []]);
});

test('a card that names no files, or names them by a pattern, is never drifted from', (t) => {
  const none = heard(t);
  none.edit('server/pay.mjs');
  assert.deepEqual(['outside' in running(none)[0], signs(none)], [false, []]);
  const pattern = heard(t, 'src/**/*.mjs');
  pattern.edit('src/a/b.mjs'); pattern.edit('server/pay.mjs');
  assert.deepEqual(signs(pattern), []);
});

test('with no program heard, neither count nor file is known', (t) => {
  const p = project(t);
  p.ok('task', 'Split a bill', '--accept', 'it works', '--step', 'one', '--touches', 'split.mjs');
  p.ok('start', 'T1', '--who', 'ana');
  assert.deepEqual(['calls' in running(p)[0], 'outside' in running(p)[0]], [false, false]);
});

test('heard and silent, heard and writing nothing, and ended with no note: each under its own name', (t) => {
  const p = heard(t);
  assert.deepEqual(signs(p, 31), ['Going dark: T1, no word from ana for 31 min, late by 1 min. Read: ldgr brief T1']);
  p.bash('ls', '', 31); p.bash('ls', '', 31);
  assert.deepEqual(signs(p, 31), ['In isolation: T1, ana has written nothing since starting it, 31 min, 2 tool calls, late by 1 min. Read: ldgr brief T1']);
  p.hook('SessionEnd', { reason: 'other' }, 31);
  assert.deepEqual(signs(p, 31), ['Going dark: T1 ended without a report from ana, last tick at 31 of 30 min, late by 1 min. Read: ldgr brief T1']);
});

/** A fail that names the tag of a lesson the task's start held, and the work taken again: the repeat that can be in hand. */
const failedOnce = (p, eta) => {
  p.ok('done', 'T1', '--who', 'ana', '--evidence', 'test:a');
  p.ok('verdict', 'T1', '--result', 'fail', '--who', 'ben', '--evidence', 'test:a', 'rounding is off by one cent');
  p.ok('postmortem', 'T1', '--cause', 'skill', '--resolution', 'retry', '--who', 'ben', '--evidence', 'test:a', 'the same slip');
  p.ok('start', 'T1', '--who', 'ana', ...eta);
};
/** What brings each sign about on a task ana holds, and the minute it is read at. `open: false` is work that is done, which cannot be late. */
const BRINGS = {
  going_dark: { type: (p) => p.ok('note', 'T1', 'on it', '--who', 'ana'), at: 40 },
  in_isolation: { at: 40 },
  deciding_alone: { type: (p) => p.ok('step', 'T1', '1', '--who', 'ana', '--sure', 'low'), at: 5 },
  drifting: { type: (p) => p.ok('step', 'T1', '2', '--who', 'ana'), at: 5 },
  claiming_done: { type: (p) => p.ok('done', 'T1', '--who', 'ana', '--evidence', 'test:a'), at: 40, open: false },
  repeating: { type: failedOnce, at: 5 },
};

test('late is said whatever the sign: every sign, late and not late', (t) => {
  assert.deepEqual(Object.keys(BRINGS).sort(), Object.keys(NAMES).sort(), 'a new sign says here what brings it about');
  for (const [name, { type, at, open = true }] of Object.entries(BRINGS)) {
    for (const late of [true, false]) {
      const what = `${NAMES[name]}, ${late ? 'late' : 'not late'}`;
      // The expected end is all that differs between the two.
      const p = project(t), eta = ['--eta', late ? '+1m' : '+10h'];
      p.ok('lesson', 'Give odd cents to the first people', '--pattern', 'rounding', '--who', 'cy');
      p.ok('task', 'Split a bill', '--accept', 'it works', '--step', 'one', '--step', 'two');
      p.ok('start', 'T1', '--who', 'ana', ...eta);
      type?.(p, eta);
      const seen = view(openProject(p.dir), { now: later(at) }).attention.filter((a) => a.id === 'T1').map((a) => a.why);
      const sign = seen.find((why) => why.startsWith(`${NAMES[name]}: `));
      assert.ok(sign, `${what}: ${seen.join(' | ')}`);
      assert.equal(/, late by \d+ min\. /.test(sign), late && open, `${what}: ${sign}`);
      assert.equal(seen.filter((why) => /late by/.test(why)).length, late && open ? 1 : 0, `${what}: ${seen.join(' | ')}`);
      const lead = p.call(['go'], moved(at)).stdout;
      assert.equal(/late by \d+ min/.test(lead), late && open, `${what}: ${lead}`);
    }
  }
});
