// The Activity page: one row a task that changed, with what it took and what was planned for it; the lines themselves a filter away.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { view } from '../core/view.mjs';
import { openProject } from '../core/store.mjs';
import { renderPage } from '../console/render.js';
import { KIT, project } from './helpers.mjs';

const NOW = Date.parse('2026-03-10T12:00:00Z');
const at = (minutes, seconds = 0) => new Date(NOW - minutes * 60000 + seconds * 1000).toISOString();
const draw = (S, more = {}) => renderPage(S, 'activity', { now: NOW, waveOpen: [], tlOpen: [], actOpen: [], folds: {}, ...more });
/** What a reader sees: no tags, and none of the words only a screen reader is told. */
const seen = (html) => html.replace(/<span class="sr">[^<]*<\/span>/g, '').replace(/<[^>]*>/g, ' ').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim();
/** The row of one task, from its button to the end of it. */
const rowOf = (html, id) => new RegExp(`<button[^>]*data-act="group" data-id="${id}"[\\s\\S]*?</button>`).exec(html)?.[0] ?? '';
/** One cell of a row, by its class: what it says and what it says on hover. */
function cell(row, name) {
  const start = row.search(new RegExp(`<span class="${name}[ "]`));
  assert.ok(start >= 0, `no ${name} cell in ${row}`);
  let depth = 0, end = start;
  for (const m of row.slice(start).matchAll(/<(\/?)span\b[^>]*>/g)) { depth += m[1] ? -1 : 1; end = start + m.index + m[0].length; if (!depth) break; }
  const html = row.slice(start, end);
  return { says: seen(html), tip: /^<span[^>]*title="([^"]*)"/.exec(html)?.[1] ?? '', html };
}
const says = (S, id, name, more) => cell(rowOf(draw(S, more), id), name).says;

test('a row says the result, tries, tokens, cost and how it stands against its plan, as the ledger records them', (t) => {
  const p = project(t, { runs: 'agents,paid-models' }), note = ['--evidence', 'file:notes.txt'];
  p.ok('goal', 'Orders are never lost', '--measure', 'lost orders', '--target', '0 of 100');
  p.ok('standards', '--start', 'base');
  p.ok('wave', '--title', 'First', '--goal', 'It works', '--budget', '10');
  const file = (name, ...more) => p.task(name, '--wave', 'W1', ...more);
  file('Under plan', '--budget', '0.5'); file('Over plan', '--budget', '0.2'); file('No plan'); file('On plan', '--budget', '0.25'); file('Half counted', '--budget', '1');
  const work = (id) => { p.ok('start', id, '--who', 'ana'); p.ok('done', id, '--who', 'ana', ...note); };
  work('T1'); p.ok('cost', '--usd', '0.1', '--tokens', '1300000', '--task', 'T1'); p.ok('verdict', 'T1', '--result', 'pass', '--who', 'ben', ...note);
  work('T2'); p.ok('cost', '--usd', '0.4', '--tokens', '900', '--task', 'T2');
  work('T3');
  work('T4'); p.ok('cost', '--usd', '0.25', '--task', 'T4');
  p.ok('start', 'T5', '--who', 'cy'); p.ok('cost', '--usd', '0.3', '--tokens', '5000', '--task', 'T5'); p.ok('cost', '--tokens', '2000', '--task', 'T5'); p.ok('cost', '--usd', '0.1', '--task', 'T5');
  const S = view(openProject(p.dir)), html = draw(S, { now: Date.now() });
  const row = (id) => Object.fromEntries(['ast', 'an', 'atk', 'acost', 'aplan', 'aw'].map((c) => [c, cell(rowOf(html, id), c)]));

  const one = row('T1');
  assert.deepEqual([one.ast.says, one.aw.says, one.an.says, one.atk.says, one.acost.says, one.aplan.says], ['Passed', 'ana', '1', '1.3M', '$0.100', '$0.400 under']);
  assert.match(one.atk.tip, /1,300,000 tokens/);
  assert.match(one.aw.tip, /graded by ben/);
  const two = row('T2');
  assert.deepEqual([two.ast.says, two.atk.says, two.acost.says, two.aplan.says], ['To grade', '900', '$0.400', '$0.200 over']);
  assert.match(two.aplan.html, /class="txt t-stop"/);
  const three = row('T3');
  assert.deepEqual([three.atk.says, three.acost.says, three.aplan.says], ['—', '—', '—'], 'nothing was recorded, so nothing is made up');
  assert.match(three.aplan.tip, /no cost was planned/);
  assert.match(three.acost.tip, /not recorded/);
  assert.equal(row('T4').aplan.says, 'on plan');
  assert.equal(row('T4').atk.says, '—', 'a cost that gave no tokens leaves them unknown');
  // T5: one record gave no cost and another no tokens, so each sum is at least that.
  const five = row('T5');
  assert.deepEqual([five.atk.says, five.acost.says, five.aplan.says], ['at least 7k', 'at least $0.400', 'at most $0.600 under']);
  assert.doesNotMatch(html, /\$0\.00(?!\d)/);

  // The page is given a task's plan and what its sums miss by the module that owns the money, and only where there is something to give.
  assert.deepEqual(S.tasks.map((x) => x.budget), [0.5, 0.2, undefined, 0.25, 1]);
  assert.ok(!('budget' in S.tasks[2]));
  const sums = Object.fromEntries(S.modules.spend.by_task.map((x) => [x.name, x.partial]));
  assert.deepEqual([sums.T1, sums.T5], [undefined, ['usd', 'tokens']]);
});

const line = (ts, kind, who, text, task = null) => ({ id: `L${ts}${kind}`, ts, kind, who, text, task });
/** A view made by hand, so the times are known: one task finished in two tries, one running, one never begun. */
function made() {
  const task = (id, title, status, tone, label, history, more = {}) => ({ id, title, status, lane: status, tone, label, who: null, attempts: 0, used: { tokens: null }, usd: null, verdict: null, history: history.map(([ts, kind, who, text]) => ({ ts, kind, who, text, evidence: [] })), last: history.at(-1)[0], ...more });
  const T1 = task('T1', 'Ship the slots', 'passed', 'good', 'Passed', [
    [at(300), 'task', 'lead', 'Ship the slots'],
    [at(200), 'start', 'ana', 'T1 started'], [at(200), 'warning', 'ana', 'T1 has no step 3'], [at(197), 'done', 'ana', 'T1 completed'], [at(196), 'verdict', 'ben', 'T1 fail'],
    [at(100), 'start', 'ana', 'T1 started'], [at(100), 'warning', 'ana', 'T1 has no step 3'], [at(99, 20), 'done', 'ana', 'T1 completed'], [at(30), 'verdict', 'ben', 'T1 pass'],
  ], { attempts: 2, who: 'ana', verdict: { result: 'pass', who: 'ben' } });
  const T2 = task('T2', 'Take the money', 'in_progress', 'live', 'In progress', [[at(90), 'task', 'lead', 'Take the money'], [at(80), 'start', 'cy', 'T2 started'], [at(70), 'block', 'cy', 'which bank'], [at(12), 'start', 'cy', 'T2 started']], { attempts: 1, who: 'cy' });
  const T3 = task('T3', 'Text the rider', 'ready', 'ready', 'Ready', [[at(60), 'task', 'lead', 'Text the rider']]);
  const tasks = [T1, T2, T3];
  const feed = [...tasks.flatMap((t) => t.history.map((h) => line(h.ts, h.kind, h.who, h.text, t.id))), line(at(45), 'decision', 'owner', 'One file is enough')].sort((a, b) => Date.parse(b.ts) - Date.parse(a.ts));
  return { name: 'demo', chain: { ok: true }, modules_on: [], modules: {}, tasks, feed, waves: [] };
}

test('one row a task, newest change first, with a change that belongs to no task in its place by time', () => {
  const S = made(), html = draw(S);
  assert.deepEqual([...html.matchAll(/data-act="group" data-id="(T\d+)"/g)].map((m) => m[1]), ['T2', 'T1', 'T3']);
  assert.ok(html.indexOf('data-id="T1"') < html.indexOf('One file is enough') && html.indexOf('One file is enough') < html.indexOf('data-id="T3"'));
  assert.match(html, /<span class="k">decision<\/span>/);
  assert.match(seen(html), /Result Task Who Tries Time Tokens Cost Against plan Last change/);
  assert.match(seen(html), /3 tasks changed/);
  assert.match(rowOf(html, 'T1'), /^<button type="button"[^>]*aria-expanded="false"/);
  assert.match(seen(rowOf(html, 'T1')), /Passed T1 Ship the slots/);
});

test('time is hands-on: start to finish summed over tries, so far while running, and a wait for an answer is not counted', () => {
  const S = made();
  const one = cell(rowOf(draw(S), 'T1'), 'atm');
  assert.equal(one.says, '4m');
  assert.match(one.tip, /3m 00s \+ 1m 20s/);
  const two = cell(rowOf(draw(S), 'T2'), 'atm');
  assert.equal(two.says, '22m so far', 'ten minutes before the question and twelve since; the hour of waiting is not work');
  assert.equal(says(S, 'T3', 'atm'), '—');
  assert.equal(says(S, 'T3', 'an'), '0');
  assert.equal(says(S, 'T3', 'aw'), '—', 'filing a task is not having it');
  // A finish with no start on record: the sum misses that try and says so.
  S.tasks[0].history = S.tasks[0].history.filter((h, i) => !(h.kind === 'start' && i > 4));
  assert.equal(says(S, 'T1', 'atm'), 'at least 3m');
});

test('an older view, with no plan and no usage, shows dashes and breaks nothing', () => {
  const S = made();
  S.tasks = S.tasks.map((x) => Object.fromEntries(Object.entries(x).filter(([k]) => !['used', 'usd', 'verdict'].includes(k))));
  const html = draw(S);
  for (const id of ['T1', 'T2', 'T3']) assert.deepEqual(['atk', 'acost', 'aplan'].map((c) => cell(rowOf(html, id), c).says), ['—', '—', '—'], id);
  assert.doesNotMatch(html, /undefined|NaN|\bnull\b|\$0/);
});

test('an opened row lists its lines, each once, without saying the id twice', () => {
  const S = made(), html = draw(S, { actOpen: ['T1'] });
  assert.match(rowOf(html, 'T1'), /aria-expanded="true"/);
  const body = seen(html.split('<div class="abody"')[1].split('<button')[0]);
  assert.match(body, /has no step 3 ×2/);
  assert.equal(body.match(/has no step 3/g).length, 1);
  assert.equal(body.match(/started/g).length, 1);
  for (const word of ['pass', 'fail', 'filed']) assert.ok(body.includes(word), word);
  assert.doesNotMatch(body, /T1 (started|has|completed|pass|fail)/);
  assert.ok(html.includes('href="#/task/T1"'), 'the task itself is one click away');
  assert.doesNotMatch(draw(S), /class="abody"/, 'shut until it is opened');
});

test('nothing is lost: every line, and one kind of line, are a filter away', () => {
  const S = made(), lines = draw(S, { filters: { activity: 'lines' } });
  assert.match(draw(S), /<option value="lines"[^>]*>Every line \(15\)<\/option>/);
  assert.doesNotMatch(lines, /class="arow/);
  assert.equal([...lines.matchAll(/class="ev"/g)].length, 15);
  assert.match(seen(lines), /T1 has no step 3/);
  const verdicts = draw(S, { filters: { activity: 'verdict' } });
  assert.deepEqual([...new Set([...verdicts.matchAll(/<span class="k">([^<]+)</g)].map((m) => m[1]))], ['verdict']);
});

/** The quiet line an opened row begins with: each thing it says, and whether it is for a narrow screen only. */
function lineOf(S, id) {
  const body = draw(S, { actOpen: [id] }).split('<div class="abody">')[1] ?? '';
  const first = /^<div class="aline small">((?:<span[^>]*>[^<]*<\/span>)*)<\/div>/.exec(body);
  assert.ok(first, `an opened row begins with its line: ${body.slice(0, 200)}`);
  const items = [...first[1].matchAll(/<span( class="aonly")?>([^<]*)<\/span>/g)].map((m) => ({ says: m[2], narrow: Boolean(m[1]) }));
  return { all: items.map((x) => x.says), narrow: items.filter((x) => x.narrow).map((x) => x.says), wide: items.filter((x) => !x.narrow).map((x) => x.says) };
}

test('an opened row begins with what the closed row does not show, and a phone alone is told what the columns hold', () => {
  const S = made(), one = lineOf(S, 'T1');
  // A phone's row has no who, tries or tokens; a wider one shows the first two, so there the line leaves them out.
  assert.deepEqual(one.narrow, ['ana', '2 tries']);
  for (const said of ['graded by ben', 'tokens not recorded', 'time 3m 00s + 1m 20s', 'cost not recorded', 'no cost was planned']) assert.ok(one.wide.includes(said), `${said} in ${one.wide}`);
  assert.ok(one.wide.some((x) => /^changed 2026-03-10 \d\d:\d\d UTC$/.test(x)), one.wide.join(' | '));
  assert.equal(new Set(one.all).size, one.all.length, 'no line twice');
  S.tasks[0].used = { tokens: 1300000 };
  assert.ok(lineOf(S, 'T1').wide.includes('1,300,000 tokens'), 'the exact figure is on no column');
  S.tasks[0].used = { tokens: 900 };
  assert.ok(lineOf(S, 'T1').narrow.includes('900 tokens'), 'the column already says 900');
  // Shown to a phone and to nothing wider.
  const css = readFileSync(join(KIT, 'console', 'app.css'), 'utf8'), [wide, phone] = css.split('@media (max-width:820px)');
  assert.match(wide, /\.aline \.aonly\{display:none\}/);
  assert.match(phone, /\.aline \.aonly\{display:inline\}/);
});

test('a plan with no cost yet says what was planned, and what a hover says is in the opened line', () => {
  const S = made();
  S.tasks[2].budget = 1;
  S.tasks[0].budget = 0.5;
  S.tasks[0].usd = 0.4;
  assert.equal(says(S, 'T3', 'aplan'), '$1.00 planned');
  assert.equal(says(S, 'T2', 'aplan'), '—', 'the dash is for no plan');
  assert.ok(lineOf(S, 'T3').wide.includes('cost not recorded') && lineOf(S, 'T3').wide.includes('not started'));
  assert.ok(!lineOf(S, 'T3').all.some((x) => x.includes('planned')), 'the column says it already');
  assert.ok(lineOf(S, 'T1').wide.includes('$0.400 of $0.500 planned'));
  S.tasks[1].detail = '1 of 2 steps done';
  assert.ok(lineOf(S, 'T2').wide.includes('1 of 2 steps done'), 'what the result says on hover');
});
