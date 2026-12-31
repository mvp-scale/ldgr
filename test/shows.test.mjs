import { test } from 'node:test';
import assert from 'node:assert/strict';
import { project } from './helpers.mjs';
import { view } from '../core/view.mjs';
import { openProject } from '../core/store.mjs';
import { renderPage } from '../console/render.js';

/** A project with the spend module on and wave W1, its one task T1, and the costs typed for it. */
function wave(t, flags = ['--budget', '1'], ...costs) {
  const p = project(t, { runs: 'agents' });
  p.ok('module', 'on', 'spend', '--budget', '20');
  p.ok('wave', '--title', 'Pay', '--goal', 'Friends can pay', ...flags);
  p.task('Pay a share', '--wave', 'W1');
  for (const c of costs) p.ok('cost', ...c, '--task', 'T1');
  return p;
}
const budgets = (out) => out.split('\n').filter((l) => l.startsWith('Budget ') || / with a budget: /.test(l));
const SAID = '1,200,000 tokens · $0.100 spent of $1.00 (calculated, subscription) · $0.900 left';
const PAID = ['--usd', '0.10', '--tokens', '1200000', '--vendor', 'subscription'];

test('every lead and planner screen of a wave with a budget says it, and a worker is told nothing new', (t) => {
  const p = wave(t, undefined, PAID);
  for (const a of [['go'], ['go', 'W1'], ['go', 'all']]) assert.deepEqual(budgets(p.ok(...a)), [`Budget W1: ${SAID}`], a.join(' '));
  assert.deepEqual(budgets(p.ok('go', '--who', 'worker-1')), []);
});

test('what was not said is unknown, and only recorded dollars are shown', (t) => {
  const said = (...costs) => budgets(wave(t, undefined, ...costs).ok('go', 'W1'))[0];
  assert.equal(said(), 'Budget W1: nothing spent yet · $1.00 left of $1.00');
  assert.equal(said(['--tokens', '5000']), 'Budget W1: 5,000 tokens · cost unknown');
  assert.equal(said(['--usd', '0.10']), 'Budget W1: tokens unknown · $0.100 spent of $1.00 (calculated) · $0.900 left');
  assert.equal(said(['--usd', '1']), 'Budget W1: tokens unknown · $1.00 spent of $1.00 (calculated) · $0.00 left');
  assert.equal(said(['--usd', '1.20', '--tokens', '9000']), 'Budget W1: 9,000 tokens · $1.20 spent of $1.00 (calculated) · $0.200 over');
  assert.equal(said(['--usd', '0.10', '--vendor', 'subscription'], ['--usd', '0.20', '--vendor', 'api']), 'Budget W1: tokens unknown · $0.300 spent of $1.00 (calculated) · $0.700 left');
});

test('a sum that misses something says at least, and what is left at most', (t) => {
  const said = (...costs) => budgets(wave(t, undefined, ...costs).ok('go', 'W1'))[0], both = ['--usd', '0.10', '--tokens', '3000'];
  assert.equal(said(['--tokens', '3000'], ['--usd', '0.10']), 'Budget W1: at least 3,000 tokens · at least $0.100 spent of $1.00 (calculated) · at most $0.900 left');
  assert.equal(said(both, ['--usd', '0.10']), 'Budget W1: at least 3,000 tokens · $0.200 spent of $1.00 (calculated) · $0.800 left');
  assert.equal(said(both, ['--tokens', '1000']), 'Budget W1: 4,000 tokens · at least $0.100 spent of $1.00 (calculated) · at most $0.900 left');
  assert.equal(said(['--usd', '1.20', '--tokens', '9000'], ['--tokens', '1000']), 'Budget W1: 10,000 tokens · at least $1.20 spent of $1.00 (calculated) · at least $0.200 over');
});

test('no budget, no line; a closed wave keeps its line; the lead is shown three', (t) => {
  assert.deepEqual(budgets(wave(t, [], PAID).ok('go', 'W1')), []);
  const p = wave(t, undefined, PAID);
  p.ok('drop', 'T1', 'not wanted');
  p.ok('ceremony', '--closes', 'W1', 'nothing');
  assert.deepEqual(budgets(p.ok('go', 'W1')), [`Budget W1: ${SAID}`]);
  assert.deepEqual(budgets(p.ok('go')), []);
  const many = project(t, { runs: 'agents' });
  many.ok('module', 'on', 'spend', '--budget', '20');
  for (const n of [1, 2, 3, 4, 5]) many.ok('wave', '--title', `Round ${n}`, '--goal', 'it works', '--budget', String(n));
  assert.equal(budgets(many.ok('go')).length, 4);
  assert.match(many.ok('go'), /^ {2}and 2 more with a budget: ldgr go all$/m);
  assert.equal(budgets(many.ok('go', 'all')).length, 5);
});

test('the console says the same words, on the Timeline and on the Board', (t) => {
  const S = view(openProject(wave(t, undefined, PAID).dir));
  const ui = { now: Date.now(), view: 'list', open: 'W1', waveOpen: ['W1'], tlOpen: [], actOpen: [], views: { timeline: 'list' } };
  assert.equal(S.waves[0].said, SAID);
  assert.ok(renderPage(S, 'timeline', ui).includes(`<b>Budget:</b> ${SAID}</div>`), 'Timeline list, the wave opened');
  const hovers = [...renderPage(S, 'board', ui).matchAll(/<span class="wsum"[^>]* title="([^"]*)"/g)].map((m) => m[1]);
  assert.equal(hovers.length, 1, 'Board: one label holds the wave\'s totals');
  assert.ok(hovers[0].includes(SAID), 'Board, on hover of the wave\'s totals');
});
