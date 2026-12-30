// The map on How it works. The words of each call are typed here, in the order a project meets them, so the map can show none that is
// refused. What is drawn is held too: every call is on a line, and a number is the tasks that wait there.
import assert from 'node:assert/strict';
import test from 'node:test';
import { LINES, STOPS, callMap } from '../console/callmap.js';
import { atTerminal, project } from './helpers.mjs';

/** A call as typed: its placeholders filled in, and a quoted part kept as one word. */
const typed = (id) => STOPS[id].type.replace('<tool>', 'decimal.js').replace('url:<page>', 'url:https://example.org/decimal').replace(/<(file|notes)>/g, 'proof.mjs')
  .match(/(?:[^\s"]|"[^"]*")+/g).slice(1).map((w) => w.replaceAll('"', ''));

/** Each call when it is due. BETWEEN are the ones a second task or a second name needs, which the map does not show twice. */
const ORDER = ['goal', 'base', 'wave', 'task', 'go', 'brief', 'start', 'note', 'handoff', 'block', 'answer', 'start', 'step', 'done', 'fail', 'postmortem', 'start', 'step', 'done', 'verdict', 'lesson',
  'fileT2', 'recon', 'takeT3', 'pick', 'giveT3', 'approve', 'practice', 'doT2', 'ceremony', 'measure', 'lock'];
const BETWEEN = {
  base: [['standards', '--start', 'base', '--who', 'lead']],
  fail: [['verdict', 'T1', '--result', 'fail', '--failed', '1', '--who', 'ben', '--evidence', 'test:proof.mjs', 'a cent is lost']],
  fileT2: [['task', 'T2', 'Show each share', '--accept', 'each share is shown']],
  takeT3: [['start', 'T3', '--who', 'rae']],
  giveT3: [['step', 'T3', '1', '--who', 'rae'], ['done', 'T3', '--who', 'rae', '--evidence', 'file:proof.mjs'], ['verdict', 'T3', '--result', 'pass', '--who', 'cy', '--evidence', 'file:proof.mjs']],
  doT2: [['start', 'T2', '--who', 'ana'], ['done', 'T2', '--who', 'ana', '--evidence', 'test:proof.mjs'], ['verdict', 'T2', '--result', 'pass', '--who', 'ben', '--evidence', 'test:proof.mjs']],
};

test('every call on the map can be typed as it stands, in the order a project meets them', (t) => {
  assert.deepEqual(Object.keys(STOPS).filter((id) => !ORDER.includes(id)), [], 'every call is typed');
  const p = project(t, { research: 'yes' });
  p.key(); p.file('proof.mjs', '// what the proofs name\n');
  for (const id of ORDER) for (const words of BETWEEN[id] ?? [typed(id)]) {
    const r = p.call(words, { env: ['approve', 'lock'].includes(id) ? atTerminal() : {} });
    assert.equal(r.code, 0, `${id}: ldgr ${words.join(' ')}\n${r.out}`);
  }
});

test('every call is on a line, and every line and every next lead to a call', () => {
  const stops = new Set(LINES.flatMap((l) => l.calls));
  assert.deepEqual([...stops].sort(), Object.keys(STOPS).sort());
  for (const [id, s] of Object.entries(STOPS)) if (s.next) assert.ok(Object.hasOwn(STOPS, s.next), `${id} leads to ${s.next}`);
});

test('a call holds the tasks that wait there, on the map and in the list for a phone, and what the ledger says is escaped', () => {
  const S = { tasks: [{ id: 'T1', title: '<b>Split</b>', status: 'in_progress' }, { id: 'T2', title: 'Round', status: 'in_progress' }, { id: 'T3', title: 'Show', status: 'completed' }, { id: 'T4', title: 'Old', status: 'passed' }] };
  const map = callMap(S, { call: 'step' });
  assert.match(map, /aria-label="step: [^"]*2 tasks here now, being worked on\."/);
  assert.match(map, /aria-label="verdict: [^"]*1 task here now, waiting for a grade\."/);
  assert.match(map, /2 tasks here now, being worked on: <a href="#\/task\/T1">T1 &lt;b&gt;Split/);
  assert.doesNotMatch(map, /T4|<b>Split/);
  const list = callMap(S, { call: 'step', narrow: true });
  assert.match(list, /data-id="step"[^>]*>step <b>2<\/b>/);
  assert.doesNotMatch(list, /<svg/);
  assert.match(callMap({}, { call: 'nonsense' }), /<h2 class="hsay">go<\/h2>/, 'it opens on go');
});
