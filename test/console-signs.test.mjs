// The console's first page shows each sign whole: its name, what was seen and the command, under Agents with the rest of the agents' work.
// The names and paths here are long on purpose, as a page that cuts a sentence cuts its command first.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { renderPage } from '../console/render.js';
import { append, openProject } from '../core/store.mjs';
import { view } from '../core/view.mjs';
import { project, run, tmp } from './helpers.mjs';

const LONG = 'integration-agent-seven', HEARD = 'refunds-and-payments-agent';
const EV = ['--evidence', 'test:a'];

const unescaped = (s) => s.replaceAll('&#39;', "'").replaceAll('&quot;', '"').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&');
const plain = (html) => unescaped(html.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
/** The rows of one card of the Overview, as words. */
function rows(p, card) {
  const html = renderPage(view(openProject(p.dir)), 'overview', { now: Date.now(), folds: {} });
  const body = html.split(/<(?:div|section) class="card(?: fold)?"/).find((c) => c.includes(`<h3>${card}`) || c.includes(`<span>${card}</span>`)).split('<tbody>')[1].split('</tbody>')[0];
  return body.split('<tr').slice(1).map((r) => plain(`<tr${r}`));
}

/** Lines as an agent wrote them a while ago: no test waits. */
function ago(p, minutes, who, ...lines) {
  const ts = new Date(Date.now() - minutes * 60000).toISOString();
  const made = append(openProject(p.dir), lines.map(([kind, task, more = {}]) => ({ kind, who, task, ts, text: `${task} ${kind}`, ...more })));
  assert.ok(made.ok, made.why);
}

/** A Claude Code session of `who`, which takes `task` and then edits `file`. */
function edits(t, p, who, task, file) {
  p.ok('start', task, '--who', who);
  const transcript = join(tmp(t), 'sess-1.jsonl');
  writeFileSync(transcript, '');
  const tool = (tool_name, tool_input, stdout = '') => {
    const input = { session_id: 'sess-1', transcript_path: transcript, cwd: p.dir, hook_event_name: 'PostToolUse', tool_name, tool_input, tool_response: { stdout } };
    const r = run(['report', 'claude-code', '--project', p.dir], { input: JSON.stringify(input), env: { CLAUDE_PID: String(process.pid) } });
    assert.equal(r.code, 0, r.out);
  };
  tool('Bash', { command: `ldgr start ${task} --who ${who}` }, `${task} start recorded (L9)`);
  tool('Edit', { file_path: join(p.dir, file) });
}

function fail(p, id, who) {
  p.ok('start', id, '--who', who);
  p.ok('done', id, '--who', who, ...EV);
  p.ok('verdict', id, '--result', 'fail', '--failed', '1', '--who', 'ben', ...EV);
  p.ok('postmortem', id, '--cause', 'skill', '--resolution', 'retry', '--who', 'ben', ...EV, 'the sum was off');
}

/** One project holding every sign. */
function troubled(t) {
  const p = project(t);
  for (const title of ['Split a bill', 'Round the odd cent', 'Show each share', 'Share by link', 'Pay a share']) p.task(title);
  // A wave is paused until there is a goal to measure and a practice to keep.
  p.ok('goal', 'No cent is lost', '--measure', 'bills that do not add up', '--target', '0 of 200');
  p.ok('standards', '--start', 'base');
  p.ok('wave', '--title', 'Money', '--goal', 'g');
  for (const title of ['Refund a payment', 'Refund a tip']) p.task(title, '--wave', 'W1');
  p.task('Halve a cent', '--touches', 'split.mjs');
  ago(p, 45, 'ana', ['start', 'T1'], ['step', 'T1', { step: 1 }]);
  ago(p, 45, LONG, ['start', 'T2']);
  p.ok('start', 'T3', '--who', 'cy');
  p.ok('step', 'T3', '1', '--sure', 'low', '--who', 'cy');
  ago(p, 90, 'dee', ['start', 'T4'], ['step', 'T4', { step: 1 }], ['step', 'T4', { step: 2 }], ['done', 'T4', { evidence: [{ type: 'test', ref: 'a' }] }]);
  fail(p, 'T5', 'eli');
  fail(p, 'T5', 'eli');
  fail(p, 'T6', 'fay');
  fail(p, 'T7', 'gus');
  edits(t, p, HEARD, 'T8', 'server/payments/refunds/round-half-even.mjs');
  return p;
}

/** Each sign the page is to show: its type, what it is on, and the sentence, which ends in the command. */
const SHOWN = [
  [/^! Late T1 Split a bill Going dark: T1, no line from ana for 45 min, late by 15 min\. Read: ldgr brief T1$/, 'Going dark'],
  [/^! Late T2 Round the odd cent In isolation: T2, integration… has written nothing since starting it, 45 min, late by 15 min\. Read: ldgr brief T2$/, 'In isolation'],
  [/^! Late T3 Show each share Deciding alone: T3, step 1 closed unsure, no question asked\. Read: ldgr brief T3$/, 'Deciding alone'],
  [/^! Grade T4 Share by link Claiming done: T4 is done, not graded for 90 min\. Grade: ldgr brief T4$/, 'Claiming done'],
  [/^! Fix T5 Pay a share Repeating: T5 failed twice the same way\. Read: ldgr brief T5$/, 'Repeating'],
  [/^! Fix Repeating: W1, 2 tasks failed from one cause, skill\. Read: ldgr go W1$/, 'Repeating, of a wave'],
  [/^! Late T8 Halve a cent Drifting: T8, refunds-and-payment… changed server\/payments\/refunds\/round…, which its card does not name\. Read: ldgr brief T8$/, 'Drifting, as a program shows it'],
];

test('the first page shows each sign whole, with its name, what was seen and the command', (t) => {
  const said = rows(troubled(t), 'Agents');
  for (const [row, name] of SHOWN) assert.ok(said.some((r) => row.test(r)), `${name}: no row reads ${row}\n${said.join('\n')}`);
});

test('a long reason that ends in no command is still cut', (t) => {
  const p = project(t);
  p.task(); p.ok('start', 'T1', '--who', 'ana');
  const question = 'Which of the two payment providers do we keep for refunds, and who tells the shops about it before Friday?';
  p.ok('block', 'T1', question, '--type', 'dependency', '--who', 'ana');
  const [row] = rows(p, 'Agents');
  assert.ok(row.includes('…') && !row.includes(question), row);
});
