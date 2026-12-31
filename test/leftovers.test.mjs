// Small faults the earlier rounds left.
import { ledgerIn } from './folder.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { attention, empty } from '../core/engine.mjs';
import overview from '../console/pages/overview.js';
import { openProject, readConfig } from '../core/store.mjs';
import { view } from '../core/view.mjs';
import { navGroups, renderPage } from '../console/render.js';
import { offered } from '../core/setup.mjs';
import { buildView } from './console-fixture.mjs';
import { KIT, fillDraft, project } from './helpers.mjs';

test('help all shows the project\'s own types of block, as the short help does', (t) => {
  const p = project(t);
  p.ok('draft');
  appendFileSync(join(ledgerIn(p.dir), 'contract', 'v1.1', 'rules', 'ledger.yaml'), '\nblock_types: [money, legal]\n');
  p.owner('release', 'v1.1', '--by', 'owner');
  for (const help of [p.ok('help'), p.ok('help', 'all')]) {
    assert.match(help, /--type <money\|legal>/);
    assert.doesNotMatch(help, /access/);
  }
  assert.match(readFileSync(join(KIT, 'docs', 'reference.md'), 'utf8'), /block_types/);
});

test('the short help keeps one column: a long command puts its reason on the next line', (t) => {
  const lines = project(t).ok('help').split('\n');
  assert.ok(lines.every((l) => l.length <= 110), lines.find((l) => l.length > 110));
});

test('an attention item with no type says so instead of showing an empty cell', () => {
  const st = empty({ modules: [{ id: 'x', attention: () => [{ tone: 'warn', why: 'look', href: '#/x' }] }], enabled: ['x'] });
  assert.equal(attention(st)[0].type, 'Untyped');
});

test('a run just started is not "for just now"', () => {
  const now = Date.now();
  const html = overview({ tasks: [], modules_on: ['runs'], counts: {},
    modules: { runs: { running: [{ id: 'R1', what: 'x', started: new Date(now - 5000).toISOString() }] } } }, { now, folds: {} });
  assert.match(html, /<td data-th="Running" class="num nw">&lt;1m<\/td>/);
  assert.doesNotMatch(html, /just now/);
});

// ---------- page faults found on the last walk ----------

const NOW = Date.parse('2026-12-20T12:00:00Z');
const plain = (html) => html.replace(/<[^>]*>/g, ' ').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ');
const draw = (S, name) => renderPage(S, name, { now: NOW, folds: {}, waveOpen: [], tlOpen: [], actOpen: [], open: '' });
const cardNamed = (html, heading) => html.split(/<(?:div|section) class="card/).find((c) => c.includes(`<h3>${heading}</h3>`)) ?? '';

test('the Target tile counts done, in work, not started and no longer holds, each once, as the Journey page has them', () => {
  const S = buildView('all', NOW);
  const caps = S.modules.journey.stages.flatMap((s) => s.domains).flatMap((d) => d.capabilities);
  const tile = () => plain(cardNamed(draw(S, 'overview'), 'Target'));
  const count = (words) => Number(new RegExp(`(\\d+) ${words}`).exec(tile())?.[1] ?? 0);
  const sums = () => Number(/Target (\d+) \/\d+/.exec(tile())[1]) + count('in work') + count('not started') + count('no longer holds?');
  assert.equal(sums(), caps.length, tile());
  const dots = (tone) => draw(S, 'journey').split('<a class="cap"').slice(1).filter((c) => c.includes(`sdot t-${tone}"`)).length;
  assert.equal(Number(/Target (\d+) \/\d+/.exec(tile())[1]), dots('good'), 'done is the green dots');
  assert.equal(count('no longer holds?'), dots('stop'), 'no longer holds is the red dots');
  assert.ok(dots('stop') > 0, 'the fixture has one');
  // A capability whose tasks nobody has started is not in work, though tasks are filed for it.
  const before = count('not started'), idle = caps.find((c) => c.total > 0 && c.tasks.every((id) => !S.tasks.find((t) => t.id === id)?.claim_changed));
  for (const id of idle.tasks) Object.assign(S.tasks.find((t) => t.id === id), { attempts: 0 });
  Object.assign(idle, { passed: 0, active: 0 });
  assert.equal(count('not started'), before + 1, tile());
  assert.equal(sums(), caps.length, tile());
  // The Journey page says the same words for the same things.
  const journey = draw(S, 'journey');
  assert.match(journey, new RegExp(`aria-label="${idle.name}: 0 of \\d+ passed, not started"`));
  assert.equal(count('in work'), dots('live') + dots('warn'), 'in work is the same dots');
  assert.equal(count('not started'), dots('quiet'), 'not started is the grey ones');
  assert.doesNotMatch(plain(journey), /waiting|in progress|no work filed \//);
  for (const word of ['all passed', 'in work', 'not started', 'no longer holds']) assert.ok(plain(journey).includes(word), word);
});

test('the Spend page names the finished tasks with no cost', (t) => {
  const p = project(t, { runs: 'agents,paid-models' });
  for (const [id, extra] of [['T1', []], ['T2', ['--cost', '1']], ['T3', []]]) {
    p.ok('task', `work ${id}`, '--accept', 'ok'); p.ok('start', id, '--who', 'ana');
    p.ok('done', id, '--who', 'ana', '--evidence', 'test:x', ...extra);
  }
  const html = draw(view(openProject(p.dir)), 'spend');
  const note = /have no recorded cost:.*?<\/div>/.exec(html)?.[0] ?? '';
  assert.match(plain(note), /no recorded cost: T1 , T3/, html);
  assert.ok(note.includes('href="#/task/T1"'), note);
});

test('the Timeline counts a task with a phase and no area once', (t) => {
  const p = project(t, { runs: 'agents,jobs', journey: 'yes' });
  fillDraft(p.dir);
  p.owner('release', '--by', 'owner');
  const stage = view(openProject(p.dir)).modules.journey.stages[0];
  p.ok('task', 'In a phase only', '--accept', 'ok', '--stage', stage.id);
  p.ok('task', 'Nowhere', '--accept', 'ok');
  const left = view(openProject(p.dir)).left;
  assert.equal(left.tasks.left, 2);
  assert.equal(left.phases[0].tasks.left, 1);
  assert.equal(left.adrift.tasks.left, 1, 'only the one with no phase at all is outside');
  const card = plain(cardNamed(draw(view(openProject(p.dir)), 'timeline'), 'What is left'));
  assert.match(card, /No area yet 1 0 /, card);
  assert.match(card, /In no area 1 0 /, card);
});

test('done with a step still open names the step, and the note to leave', (t) => {
  const p = project(t);
  p.ok('task', 'Three', '--accept', 'ok', '--step', 'a', '--step', 'b', '--step', 'c');
  p.ok('start', 'T1', '--who', 'ana'); p.ok('step', 'T1', '1', '--who', 'ana');
  assert.match(p.ok('done', 'T1', '--who', 'ana', '--evidence', 'test:x'),
    /warned: steps-unfinished \(T1 is done with step 2 of 3 still open; fix: say why it was left: ldgr note T1 "why the step was left, max 15 words" --who <you>\)/);
});

test('on a phone each cell of the Stack page says its column, so nothing is cut off', () => {
  const html = draw(buildView('all', NOW), 'built');
  const tables = html.match(/<table>[\s\S]*?<\/table>/g);
  assert.ok(tables.length >= 2);
  for (const t of tables) for (const row of t.split('<tbody>')[1].split('</tr>').slice(0, -1)) assert.equal((row.match(/<td/g) ?? []).length, (row.match(/<td data-th="/g) ?? []).length, row);
  assert.equal((html.match(/class="labelled"/g) ?? []).length, tables.length, 'every table of the page stacks');
  assert.match(readFileSync(join(KIT, 'console', 'app.css'), 'utf8'), /\.labelled td::before|\.labelled td:not\(:first-child\)::before/);
});

test('a new project with agents only has a Timeline, and it says what is left', (t) => {
  const p = project(t);
  p.ok('task', 'Make search fast', '--accept', 'one second', '--step', 'find', '--step', 'fix');
  const S = view(openProject(p.dir));
  assert.ok(navGroups(S).flatMap((g) => g.pages).some((x) => x.id === 'timeline'), 'the menu has it');
  assert.match(renderPage(S, 'timeline', { now: Date.now(), folds: {} }), /1 left[^<]*/);
});

test('the Timeline\'s legend is the list of lanes: a renamed lane is renamed there too', () => {
  const S = buildView('all', Date.now());
  S.lanes = S.lanes.map((l) => (l.id === 'needs' ? { ...l, title: 'Held up' } : l));
  const legend = renderPage(S, 'timeline', { now: Date.now(), folds: {} }).split('class="legend"')[1];
  for (const l of S.lanes) assert.ok(legend.includes(l.title), l.title);
  assert.ok(!legend.includes('Stuck'));
});

test('every tile on the Overview says what its number counts', () => {
  const html = renderPage(buildView('all', Date.now()), 'overview', { now: Date.now(), folds: {} });
  for (const name of ['Target', 'Trust', 'Velocity', 'Budget']) {
    const tile = html.split(`<h3>${name}</h3>`)[1].split('</section>')[0];
    assert.match(tile, /class="big num" title="[A-Z][^"]+\."/, name);
    assert.match(tile, /class="sr">[A-Z][^<]+\./, `${name}, read out`);
  }
});

test('the words that stand for an answer are not one, so a line pasted as shown is refused', (t) => {
  const p = project(t);
  p.ok('task', 'One', '--accept', 'ok'); p.ok('start', 'T1', '--who', 'ana');
  p.ok('block', 'T1', 'Which shop first?', '--type', 'decision', '--who', 'ana');
  for (const words of ['your answer', 'the answer, max 15 words']) assert.match(p.no('answer', 'T1', words, '--who', 'owner'), /put your own answer/);
  p.ok('answer', 'T1', 'the near one', '--who', 'owner');
});

test('upgrade names a part this project\'s answers call for and does not have on', (t) => {
  const p = project(t);
  const config = readConfig(openProject(p.dir));
  // The optional layer is told of, and init never switches it on; a project has nothing else to be offered.
  assert.deepEqual(offered(config).map((said) => /also has (\w+)/.exec(said)[1]), ['patterns', 'tryout']);
  const lacks = { ...config, modules: config.modules.filter((m) => m !== 'reports') };
  assert.match(offered(lacks).join('\n'), /ldgr module on reports/);
});

test('a finish typed twice does not lead to the same money recorded twice', (t) => {
  const p = project(t, { runs: 'agents,paid-models' });
  p.ok('task', 'One', '--accept', 'ok', '--step', 'do it'); p.ok('start', 'T1', '--who', 'ana'); p.ok('step', 'T1', '1', '--who', 'ana');
  const done = ['done', 'T1', '--who', 'ana', '--evidence', 'test:a.mjs', '--cost', '0.2'];
  p.ok(...done);
  const again = p.no(...done);
  assert.doesNotMatch(again, /can be recorded now/);
  assert.match(again, /\$0\.200 is recorded for T1 already/);
});
