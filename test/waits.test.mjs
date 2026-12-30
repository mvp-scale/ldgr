// Only dependent work waits: a task waits when its own area lacks research, or it needs the recon. The gate, `go`, a brief and the console
// say the same, from one place.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { replay, serialise } from '../core/engine.mjs';
import { view } from '../core/view.mjs';
import { MODULES, openProject, readConfig } from '../core/store.mjs';
import { words } from '../modules/recheck.mjs';
import { project } from './helpers.mjs';

const see = (p) => view(openProject(p.dir));
const E = ['--evidence', 'url:https://example.org/page'];
const pick = (p, tool, area, ...more) => p.ok('decision', `Why ${tool}`, '--pick', tool, '--area', area, ...E, ...more);
const practice = (p, area) => p.ok('practice', `A rule for ${area}`, '--check', 'c', '--area', area);
/** A practice and an answer: all an area needs when no tool is chosen. */
const ready = (p, area) => { practice(p, area); pick(p, 'none', area); };
const recon = (p, area) => p.ok('task', `Recon: ${area}`, '--recon', area, '--wave', 'W1', '--accept', 'what it is built on', '--step', 'look');
const row = (p, id) => { const t = see(p).tasks.find((x) => x.id === id); return [t.label, t.detail]; };

/** A wave on `database`, which has nothing chosen: T1 draws the wave's area, T2 names `api`, which is ready, and T3 `queue`, which has nothing. */
function paused(t) {
  const p = project(t);
  p.ok('goal', 'Never lose a cent', '--measure', 'wrong balances', '--target', '0 of 200');
  practice(p, 'database'); ready(p, 'api');
  p.ok('wave', '--title', 'Sync', '--goal', 'Both shops agree', '--area', 'database');
  p.task('Read events', '--wave', 'W1'); p.task('Serve events', '--wave', 'W1', '--area', 'api'); p.task('Queue events', '--wave', 'W1', '--area', 'queue');
  return p;
}

test('the gate: a task waits for what its own area lacks, and a task in another area of a paused wave starts', (t) => {
  const p = paused(t), before = p.read();
  assert.match(p.no('start', 'T1', '--who', 'ana'), /^refused: wave-not-ready: W1 is paused: nothing chosen for database\n {2}fix: do a short recon: ldgr task "Recon: database" --recon database --wave W1 /);
  assert.match(p.no('start', 'T3', '--who', 'ana'), /^refused: wave-not-ready: T3 is paused: no practices for queue, and nothing chosen for queue\n {2}fix: do a short recon: ldgr task "Recon: queue" --recon queue --wave W1 /);
  assert.equal(p.read(), before, 'nothing is written');
  p.ok('start', 'T2', '--who', 'ana');
  // Work under way in one area opens no other.
  assert.match(p.no('start', 'T1', '--who', 'cy'), /W1 is paused: nothing chosen for database\n/);
  assert.match(p.no('start', 'T3', '--who', 'cy'), /T3 is paused: no practices for queue/);
  // A recon sent for one area is not the recon of another.
  recon(p, 'database');
  assert.match(p.no('start', 'T1', '--who', 'cy'), /fix: T4 is its recon: ldgr brief T4;/);
  assert.match(p.no('start', 'T3', '--who', 'cy'), /fix: do a short recon: ldgr task "Recon: queue" /);
});

test('go: offers what can start, says what the rest waits for, and its command works as typed', (t) => {
  const p = paused(t), go = p.ok('go', '--who', 'ana');
  assert.match(go, /T1 \[waiting\] Read events\n {2}T2 \[ready\] Serve events\n {2}T3 \[waiting\] Queue events\n/);
  assert.match(go, /^ {2}You take T2: ldgr brief T2$/m);
  const [, command] = /^ {2}Part of W1 waits for research on database, queue: (ldgr task .*)$/m.exec(go) ?? [];
  assert.ok(command, go);
  assert.match(p.ok(...words(command).slice(1)), /^T4 task recorded/);
  assert.match(p.no('start', 'T3', '--who', 'ana'), /T3 is paused[\s\S]*fix: T4 is its recon: ldgr brief T4;/);
});

test('the brief and the line after filing: each task is told what it waits for itself', (t) => {
  const p = paused(t);
  assert.match(p.ok('brief', 'T1'), /\nnext: Learn\. W1 waits for research on database: ldgr go\s*$/);
  assert.match(p.ok('brief', 'T3'), /\nnext: Learn\. T3 waits for research on queue: ldgr go\s*$/);
  assert.match(p.ok('brief', 'T2'), /\nnext: Do\. Before any work: ldgr start T2 --who <you>\s*$/);
  assert.match(p.task('More api', '--wave', 'W1', '--area', 'api'), /\nnext: Learn\. ldgr brief T4, then ldgr start T4 --who <you>\s*$/);
  assert.match(p.task('Send', '--wave', 'W1', '--area', 'sms'), /\nnext: Learn\. T5 is paused: no practices for sms, and nothing chosen for sms\. A short recon first: ldgr task "Recon: sms" --recon sms --wave W1 /);
});

test('the console: each task its own wait, and the wave waits only when none of its work can start', (t) => {
  const p = paused(t);
  assert.deepEqual(['T1', 'T2', 'T3'].map((id) => row(p, id)), [['Waiting', 'W1 waits for research on database'], ['Ready', ''], ['Waiting', 'T3 waits for research on queue']]);
  const waits = ['no practices for queue', 'nothing chosen for database, queue'], note = (v) => v.attention.filter((a) => a.id === 'W1').map((a) => a.why);
  let v = see(p);
  assert.deepEqual([v.waves[0].gate, v.waves[0].waits, note(v)], ['ready', waits, ['Part of W1 waits for research on database, queue']]);
  p.ok('start', 'T2', '--who', 'ana');
  v = see(p);
  assert.deepEqual([v.waves[0].gate, v.waves[0].waits], ['started', waits]);
  p.ok('drop', 'T2', 'not needed', '--who', 'ana');
  v = see(p);
  assert.deepEqual([v.waves[0].gate, v.waves[0].waits, note(v)], ['waiting', waits, ['W1 waits for research on database, queue']]);
  assert.deepEqual(v.modules.standards.parts.map((x) => [x.area, x.waits ?? []]), [['api', []], ['database', ['W1']], ['queue', ['W1']]]);
});

test('a task that needs the recon waits for it, and the recon itself never waits', (t) => {
  const p = paused(t);
  recon(p, 'queue'); p.task('Name the queues', '--needs', 'T4');
  assert.match(p.ok('go', 'all'), /T5 \[waiting\] Name the queues/);
  assert.match(p.ok('brief', 'T5'), /\nnext: Learn\. It waits for T4: ldgr go\s*$/);
  assert.match(p.call(['start', 'T5', '--who', 'cy']).out, /needs-unmet/);
  p.ok('start', 'T4', '--who', 'ana');
});

test('an area is judged once for a wave, and an area named later is judged at its own first work', (t) => {
  const p = paused(t);
  const chosen = /^(D\d+) decision/.exec(pick(p, 'none', 'database'))[1];
  ready(p, 'queue');
  p.ok('start', 'T1', '--who', 'ana');
  // Under way: a new tool with no yes does not stop the wave's work on that area, or on one that was ready when it began.
  p.owner('decision', 'Why MySQL', '--pick', 'MySQL', '--area', 'database', ...E, '--supersedes', chosen);
  p.task('More rows', '--wave', 'W1'); p.ok('start', 'T4', '--who', 'bo');
  p.ok('start', 'T3', '--who', 'cy');
  p.task('Send', '--wave', 'W1', '--area', 'sms');
  assert.match(p.no('start', 'T5', '--who', 'di'), /T5 is paused: no practices for sms, and nothing chosen for sms\n/);
  // What the owner lets through is work on that area: the rest of it follows.
  p.owner('exception', 'T5', '--rule', 'wave-not-ready', '--evidence', 'command:ask', 'a trial');
  p.ok('start', 'T5', '--who', 'di');
  p.task('Send again', '--wave', 'W1', '--area', 'sms'); p.ok('start', 'T6', '--who', 'eve');
  p.ok('check');
});

/** Lines as an older build wrote them: chained to what is there, and never judged by today's rules. */
function older(p, lines) {
  const at = openProject(p.dir), opts = { modules: MODULES, enabled: readConfig(at).modules };
  let text = readFileSync(p.ledger, 'utf8'), n = 0;
  for (const [kind, who, extra] of lines) text += `${serialise(replay(text, opts), { kind, who, ts: new Date(Date.now() + 1000 * ++n).toISOString(), text: extra.title ?? `${extra.task} ${kind}`, ...extra })}\n`;
  writeFileSync(p.ledger, text); rmSync(p.head, { force: true });
  p.ok('pin-head', '--adopt'); p.ok('check');
}

test('an older ledger reads: what was held for no reason shows ready, and an area nobody researched or worked on shows waiting', (t) => {
  const p = paused(t);
  // T2 is in an area that is ready: the gate held it with the rest of its wave.
  assert.deepEqual(row(p, 'T2'), ['Ready', '']);
  const task = (id, area) => ['task', 'pam', { task: id, title: `Work ${id}`, acceptance: ['it works'], wave: 'W1', areas: [area] }];
  // The old gate judged a wave once, so work in an area named later started with nothing researched. Those lines are on record.
  older(p, [['start', 'ana', { task: 'T2' }], task('T4', 'sms'), ['start', 'bo', { task: 'T4' }], task('T5', 'sms'), task('T6', 'mail')]);
  assert.deepEqual(['T2', 'T4', 'T5', 'T6'].map((id) => row(p, id)[0]), ['In progress', 'In progress', 'Ready', 'Waiting']);
  assert.deepEqual(row(p, 'T6'), ['Waiting', 'T6 waits for research on mail']);
});
