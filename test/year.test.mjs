// Growing old: what is finished folds to a short summary, and what is read every day stays as short as on the first day. Nothing is
// archived or taken out of the ledger: the summary is worked out from the lines each time.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { append, openProject } from '../core/store.mjs';
import { view } from '../core/view.mjs';
import { renderPage } from '../console/render.js';
import { project } from './helpers.mjs';

const EV = [{ type: 'test', ref: 'a' }];
/** So many finished waves of two tasks each, the first task of a wave failing once, with a lesson and a decision to a wave. */
function aged(t, waves) {
  const p = project(t, { runs: 'agents,paid-models' });
  p.ok('module', 'off', 'standards', '--who', 'owner'); p.ok('module', 'off', 'foundation');
  const lines = [];
  for (let w = 1; w <= waves; w++) {
    const add = (l) => lines.push({ who: 'ana', text: l.kind, ts: new Date(Date.parse('2026-01-01T09:00:00Z') + w * 864e5).toISOString(), ...l });
    const grade = (task, result) => { add({ kind: 'start', task }); add({ kind: 'step', task, step: 1 }); add({ kind: 'done', task, evidence: EV, tokens: 1000 }); add({ kind: 'verdict', who: 'ben', task, result, evidence: EV, criteria: [{ criterion: 'ok', result }] }); };
    add({ kind: 'wave', wave: `W${w}`, title: `Wave ${w}`, goal: `goal ${w} is met` });
    const [a, b] = [`T${2 * w - 1}`, `T${2 * w}`];
    for (const task of [a, b]) add({ kind: 'task', task, title: `Do ${task}`, acceptance: ['ok'], steps: ['a'], wave: `W${w}` });
    grade(a, 'fail'); add({ kind: 'postmortem', task: a, cause: 'skill', resolution: 'retry', evidence: EV }); grade(a, 'pass'); grade(b, 'pass');
    add({ kind: 'lesson', text: `Lesson ${w}`, pattern: 'real-cases' }); add({ kind: 'decision', text: `Decision ${w}`, evidence: EV });
    add({ kind: 'ceremony', closes: [`W${w}`], text: `wave ${w} taught us to measure first` });
  }
  const r = append(openProject(p.dir), lines); assert.ok(r.ok, r.why);
  return p;
}

test('a closed wave reads as a short summary: what for, how it went, what was learned and what it took', (t) => {
  const p = aged(t, 12), out = p.ok('go', 'W3');
  assert.match(out, /^W3 Wave 3 \(closed 2026-01-04\)$/m);
  assert.match(out, /^ {2}for: goal 3 is met$/m);
  assert.match(out, /^ {2}went: 2 of 2 passed, 1 first time$/m);
  assert.match(out, /^ {2}learned: wave 3 taught us to measure first$/m);
  assert.match(out, /^Whole cost of W3: at least 3,000 tokens/m);
  assert.doesNotMatch(out, /Active decisions|Decision 12|Where we stopped|the lead types/);
  assert.ok(out.length / 4 < 120, `${out.length / 4} tokens`);
  p.ok('wave', '--title', 'Now', '--goal', 'g'); p.ok('task', 'Go on', '--accept', 'ok', '--step', 'a', '--wave', 'W13');
  assert.match(p.ok('go', 'W13'), /Active decisions/, 'an open wave is still a plan');
});

test('the planner sees the open wave first, then the latest few that closed, and how many came before', (t) => {
  const p = aged(t, 40);
  p.ok('wave', '--title', 'Now', '--goal', 'g'); p.ok('task', 'Go on', '--accept', 'ok', '--step', 'a', '--wave', 'W41');
  const waves = p.ok('go', 'all').split('Waves\n')[1].split('\nActive decisions')[0];
  assert.deepEqual(waves.split('\n').map((l) => l.trim().split(' ')[0]), ['W41', 'W40', 'W39', 'W38', '37']);
  assert.match(waves, /^ {2}37 closed before these; one of them: ldgr go W37$/m);
});

test('the lead\'s and a worker\'s screens do not grow with what is finished', (t) => {
  const young = aged(t, 2), old = aged(t, 40), size = (p, ...a) => p.ok('go', ...a).length / 4;
  for (const a of [[], ['--who', 'ana']]) assert.ok(size(old, ...a) - size(young, ...a) <= 5, `go ${a.join(' ')}: ${size(young, ...a)} then ${size(old, ...a)}`);
});

test('the Lessons page shows the newest and folds the rest, and a pattern names a few of its lessons', (t) => {
  const html = renderPage(view(openProject(aged(t, 40).dir)), 'lessons', { now: Date.now(), folds: {} }), [top, older] = html.split('data-id="lessons.older"');
  assert.equal(top.split('class="card lesson').length - 1, 12);
  assert.ok(top.includes('Lesson 40') && !top.includes('Lesson 20<'));
  assert.match(html, /Why work failed[\s\S]*data-id="lessons.failed" data-open="false"[\s\S]*35 failures/);
  assert.equal(html.split('data-id="lessons.failed"')[0].split('<tbody>')[1].split('<tr>').length - 1, 5, 'the newest five failures');
  assert.match(older, /data-open="false"[\s\S]*28 lessons/); assert.ok(older.includes('Lesson 20'));
  assert.match(html, /40 · K40, K39, K38, K37, K36 and 35 more/);
});
