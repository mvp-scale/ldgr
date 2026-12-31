// The ledger and the console as one: a project driven through the real command, then every page drawn from the view it really gives.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COUNTS, view } from '../core/view.mjs';
import { FIGURES } from '../modules/spend.mjs';
import { LANES, NEEDS_YOU, TALLY } from '../core/engine.mjs';
import { load } from '../core/store.mjs';
import sessions from '../modules/sessions.mjs';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { TILES } from '../console/pages/overview.js';
import { needing, needs } from '../console/lib.js';
import { openProject } from '../core/store.mjs';
import { parseRoute, renderDrawer, renderPage } from '../console/render.js';
import { KIT, fillDraft, project } from './helpers.mjs';

const text = (html) => html.replace(/<[^>]*>/g, ' ').replace(/&#39;/g, "'").replace(/\s+/g, ' ');

test('what the ledger records about the stack is what the pages say', (t) => {
  const p = project(t, { research: 'yes' });
  const url = 'https://example.org/postgres', E = ['--evidence', `url:${url}`], note = ['--evidence', 'file:notes.txt'];
  const finish = (id, result = 'pass', ...more) => { p.ok('done', id, '--who', 'ana', ...note); p.ok('verdict', id, '--result', result, '--who', 'ben', ...note, ...more); };
  p.ok('goal', 'Never lose an order', '--measure', 'lost orders', '--target', '0 of 100');
  p.ok('standards', '--start', 'base,database');
  p.ok('wave', '--title', 'Sync', '--goal', 'Both shops agree', '--area', 'database', '--moves', 'G1');
  p.task('Store orders', '--wave', 'W1');
  // Two recons propose for one area: the first to pass holds, the other's pick is struck although its task passed.
  for (const n of [2, 3]) {
    p.task(`Recon ${n}`, '--recon', 'database', '--wave', 'W1'); p.ok('start', `T${n}`, '--who', 'ana');
    p.ok('decision', `Recon ${n} says so`, '--pick', n === 2 ? 'Postgres' : 'SQLite', '--area', 'database', ...E, '--from', `T${n}`, '--who', 'ana');
  }
  p.ok('source', '--url', url, '--hash', 'a1b2c3', '--task', 'T2', 'Writers do not block readers');
  finish('T2'); finish('T3');
  p.owner('decision', 'The owner says yes', '--approves', 'database', ...note, '--who', 'owner');
  p.ok('start', 'T1', '--who', 'ana'); finish('T1', 'fail', '--failed', '1,S6');
  p.ok('postmortem', 'T1', '--cause', 'skill', '--resolution', 'retry', '--who', 'ana', ...note, 'no way back was written');
  p.ok('start', 'T1', '--who', 'ana');
  p.owner('decision', 'One file is enough', '--pick', 'SQLite', '--area', 'database', '--supersedes', 'D1', ...E);
  p.ok('wave', '--title', 'Texts', '--goal', 'Riders are told', '--area', 'sms');
  p.task('Send a text', '--wave', 'W2');
  p.owner('exception', 'T4', '--rule', 'wave-not-ready', ...note, 'a trial');

  const S = view(openProject(p.dir)), ui = { now: Date.now(), waveOpen: ['W1', 'W2'], tlOpen: [], actOpen: [] };
  const page = (name, more = {}) => text(renderPage(S, name, { ...ui, ...more }));
  assert.match(page('decisions'), /D2 replaced by D1 database: SQLite/, 'struck by a pass, so it does not say its task failed');
  assert.doesNotMatch(page('decisions'), /did not pass/);
  assert.match(page('built'), /database SQLite .*recorded by .*waits for the owner's yes.*sms not chosen yet W2 waits for it/);
  assert.match(page('built', { open: 'database' }), /Earlier D1 Postgres: Recon 2 says so replaced by D4.*T1 Store orders In progress started on Postgres/);
  assert.match(page('built', { open: 'database' }), /saved a1b2c3.*broken on T1/);
  assert.match(page('timeline', { view: 'list' }), /Built on: database: SQLite .*Held to: S1 · .*S6.*Built on: sms: not chosen yet .*Waiting: no practices for sms; nothing chosen for sms/);
  assert.match(page('lessons'), /T1 .*S6 A change to a live table can be undone no way back was written/);
  assert.match(page('rules'), /T4 wave-not-ready a trial/);
  // W2 and its task name no goal, so they are held to the one in force, as their briefs say: the chain starts at the goal for all of it.
  assert.match(page('goals'), /Parts database: SQLite waits for the owner's yes · sms: not chosen yet Waves W1 , W2 Tasks 2 of 4 passed T1 , T2 , T3 , T4/);
  assert.match(text(renderDrawer(S, { task: 'T1' }, ui)), /T1 · W1 .*Built on database: Postgres since replaced by SQLite, which waits for the owner's yes/);
  assert.match(text(renderDrawer(S, { task: 'T4' }, ui)), /Moves G1 Never lose an order Built on sms: not chosen yet/);
  assert.match(page('decisions'), /D3 yes to database The owner says yes covered database: Postgres, since replaced by D4/);
  assert.match(page('activity'), /decision database: SQLite\. One file is enough.*decision yes to database\. The owner says yes/);
  for (const id of ['T1', 'T2', 'T3', 'T4']) assert.doesNotMatch(renderDrawer(S, { task: id }, ui), /\bundefined\b|\bNaN\b|\bnull\b/, id);
});

/** Five tasks in one wave: passed, awaiting a grade, dropped, blocked and ready; with a cost and a plan against a limit of 10. */
function mixed(t) {
  const p = project(t, { runs: 'agents,paid-models', flags: ['--budget', '10'] }), note = ['--evidence', 'file:notes.txt'];
  p.ok('goal', 'Orders are never lost', '--measure', 'lost orders', '--target', '0 of 100');
  p.ok('standards', '--start', 'base');
  p.ok('wave', '--title', 'First', '--goal', 'It works', '--budget', '4');
  for (const name of ['Passed one', 'Awaiting one', 'Dropped one', 'Blocked one', 'Ready one']) p.task(name, '--wave', 'W1');
  for (const id of ['T1', 'T2']) { p.ok('start', id, '--who', 'ana'); p.ok('done', id, '--who', 'ana', ...note); }
  p.ok('verdict', 'T1', '--result', 'pass', '--who', 'ben', ...note);
  p.ok('drop', 'T3', 'not wanted', '--who', 'ana');
  p.ok('start', 'T4', '--who', 'cy'); p.ok('block', 'T4', 'which colour', '--who', 'cy');
  p.ok('cost', '--usd', '2', '--task', 'T1');
  p.ok('plan', '--est', '1.5', '--task', 'T5');
  return p;
}
const still = (more = {}) => ({ now: Date.now(), waveOpen: [], tlOpen: [], actOpen: [], ...more });
/** A number's sentence is on hover of what holds it, and read out. */
const told = (html, says, where) => {
  const escaped = says.replace(/'/g, '&#39;');
  assert.ok([`title="${escaped}`, ` ${escaped}"`, `<title>${escaped}`, ` ${escaped}</title>`].some((x) => html.includes(x)), `${where}: "${says}" on hover`);
  assert.match(html, new RegExp(`<span class="sr">[^<]*${escaped.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`), `${where}: "${says}" read out`);
};

test('dropped and awaiting tasks give the same figures on every page, each with the sentence that says what it counts', (t) => {
  const S = view(openProject(mixed(t).dir)), html = (name, more) => renderPage(S, name, still(more)), page = (name, more) => text(html(name, more));
  const { says, needs_you: _, waves, goals, ...counts } = S.counts;
  assert.deepEqual(counts, { total: 4, passed: 1, live: 0, awaiting: 1, stuck: 1, ready: 1 });
  assert.deepEqual([S.waves[0].passed, waves.W1.passed, waves.W1.total, waves['~none'].total], [1, 1, 4, 0]);
  assert.match(page('overview'), /Progress 1 \/4 tasks passed/);
  assert.match(page('how'), /Proven work 1 of 4 tasks passed/);
  assert.match(page('timeline', { view: 'list' }), /1\/4/);
  assert.match(page('timeline'), /1 of 4/);
  for (const name of ['overview', 'how', 'timeline']) for (const id of ['passed', 'total']) told(html(name), says[id], name);

  // "Needs you" is one thing: what only the owner can settle. The lane that holds blocked and unexplained work is Stuck.
  const n = S.counts.needs_you;
  assert.deepEqual([n, needing(S).length], [1, 1], 'one blocked for the owner, one waiting for an agent to grade');
  assert.match(page('overview'), /Needs you 1 .*Blocked .*Agents 1 to settle .*Grade /);
  assert.match(page('board'), /Stuck 1 /);
  assert.doesNotMatch(page('overview'), /need a decision/);
  assert.doesNotMatch(page('board') + page('timeline'), /Needs you/);
  told(html('overview'), needs(S).says, 'overview');

  // Money left and the share used are the spend module's.
  const money = S.modules.spend;
  assert.deepEqual([money.left, money.by_wave[0].used, money.by_wave[0].over], [6.5, 50, false]);
  assert.match(page('overview'), /\$6\.50 left after reserves/);
  assert.match(page('spend'), /Left \$6\.50 /);
  assert.match(page('spend'), /50%/);
  told(html('overview'), money.says.left, 'overview');
  told(html('spend'), money.says.left, 'spend');
  told(html('spend'), money.says.used, 'spend');
});

test('one more count, money figure, tile or lane is one entry in one list', (t) => {
  const p = mixed(t), added = (list, entry) => { list.push(entry); t.after(() => list.splice(list.indexOf(entry), 1)); };
  added(COUNTS, { id: 'dropped', says: 'Tasks set aside for good.', of: (x) => x.status === 'dropped' });
  added(FIGURES, { id: 'spoken_for', says: 'Spent and held together.', of: () => 3.5 });
  added(LANES, { id: 'parked', title: 'Parked', holds: ['dropped'] });
  added(TILES, { draw: (S) => `<div class="card"><h3>Dropped</h3>${S.counts.dropped} ${S.counts.says.dropped}</div>` });
  const S = view(openProject(p.dir)), page = (name, more) => text(renderPage(S, name, still(more)));
  assert.equal(S.counts.dropped, 1);
  assert.deepEqual([S.modules.spend.spoken_for, S.modules.spend.says.spoken_for], [3.5, 'Spent and held together.']);
  assert.match(page('overview'), /Dropped 1 Tasks set aside for good\./);
  assert.match(page('board'), /Parked 1 .*Dropped one/);
});

test('running work is watched in one place, with the command that collects it, and the four panels are gone', (t) => {
  const p = project(t, { runs: 'agents,jobs' });
  p.task(); p.ok('start', 'T1', '--who', 'ana');
  p.ok('handoff', 'T1', '--did', 'the skeleton', '--next', 'wire the button', '--who', 'ana');
  p.ok('run', '--what', 'nightly batch', '--collect', 'fetch-results batch-7', '--eta', '2020-01-01');
  p.ok('run', 'R2', '--what', 'broken job'); p.ok('run', 'R2', '--state', 'failed');
  const S = view(openProject(p.dir)), html = (name, more = {}) => renderPage(S, name, { ...still(), ...more });
  const overview = html('overview'), timeline = html('timeline');
  assert.doesNotMatch(text(overview), /Where we stopped|Recently finished/);
  assert.doesNotMatch(text(timeline), /Running now|Finished runs/);
  assert.match(overview, /<h3><button[^>]*data-id="ov\.runs"[\s\S]*?Running now[\s\S]*?Collect with[\s\S]*?<code>fetch-results batch-7<\/code>/);
  assert.match(p.ok('go'), /Where we stopped\n {2}handoff by ana/, 'go keeps it');
  // Both warnings lead to the card, and that address opens it.
  const warnings = S.attention.filter((a) => /^Run /.test(a.why));
  assert.deepEqual(warnings.map((a) => [a.why.split(':')[0], a.href]), [['Run R1 is late', '#/overview/runs'], ['Run R2 failed', '#/overview/runs']]);
  assert.deepEqual(parseRoute('#/overview/runs'), { page: 'overview', open: 'runs' });
  assert.match(html('overview', { open: 'runs', folds: { 'ov.runs': false } }), /data-at="runs"[\s\S]*?data-id="ov\.runs" data-open="true"/);
  assert.doesNotMatch(overview, /data-at="runs"/);
});

test('the Target, Trust and Velocity tiles show only when the project holds data for them', (t) => {
  const p = project(t, { recheck: 'yes', journey: 'yes' });
  fillDraft(p.dir);
  p.owner('release', '--by', 'owner');
  p.file('check.mjs', 'console.log("{}")\n');
  const tiles = () => {
    const html = renderPage(view(openProject(p.dir)), 'overview', still());
    return [...html.split('<div class="stack">')[1].split('<div class="grid lead2">')[0].matchAll(/<h3>([^<]+)<\/h3>/g)].map((m) => m[1]).filter((x) => ['Progress', 'Target', 'Trust', 'Velocity'].includes(x));
  };
  p.task('Plain work');
  assert.deepEqual(tiles(), ['Progress'], 'no task names a capability, there is no claim, and nothing has passed');
  p.task('Booking work', '--capability', 'first-capability');
  assert.deepEqual(tiles(), ['Target']);
  p.ok('drop', 'T2', 'not wanted', '--who', 'ana');
  assert.deepEqual(tiles(), ['Progress'], 'dropped work names nothing');
  p.task('Claimed work', '--rerun', 'node check.mjs');
  p.ok('start', 'T3', '--who', 'ana');
  assert.deepEqual(tiles(), ['Progress'], 'a command to replay is not yet a claim');
  p.ok('done', 'T3', '--who', 'ana', '--evidence', 'test:x');
  assert.deepEqual(tiles(), ['Progress', 'Trust']);
  p.ok('verdict', 'T3', '--result', 'pass', '--who', 'ben', '--evidence', 'test:x');
  assert.deepEqual(tiles(), ['Progress', 'Trust', 'Velocity'], 'something has passed, so there is a pace');
});

test('tasks outside any wave are counted the same way: a dropped one is not in the total', (t) => {
  const p = project(t, { runs: 'agents,jobs' }), note = ['--evidence', 'file:notes.txt'];
  p.task('Kept'); p.task('Finished'); p.task('Set aside');
  p.ok('start', 'T2', '--who', 'ana'); p.ok('done', 'T2', '--who', 'ana', ...note); p.ok('verdict', 'T2', '--result', 'pass', '--who', 'ben', ...note);
  p.ok('drop', 'T3', 'not wanted', '--who', 'ana');
  const S = view(openProject(p.dir)), page = (name, more) => text(renderPage(S, name, still(more)));
  assert.match(page('timeline', { view: 'list' }), /Tasks filed outside any wave 1\/2 /);
  assert.match(page('timeline'), /Not in a wave .*2 tasks/);
});

test('a rule changed in its one place moves every page with it: what needs someone, what is passed, what is in the total', async (t) => {
  const p = mixed(t), j = project(t, { journey: 'yes' }), note = ['--evidence', 'file:notes.txt'];
  fillDraft(j.dir);
  j.owner('release', '--by', 'owner');
  for (const name of ['Passed one', 'Awaiting one', 'Dropped one']) j.task(name, '--capability', 'first-capability');
  for (const id of ['T1', 'T2']) { j.ok('start', id, '--who', 'ana'); j.ok('done', id, '--who', 'ana', ...note); }
  j.ok('verdict', 'T1', '--result', 'pass', '--who', 'ben', ...note);
  j.ok('drop', 'T3', 'not wanted', '--who', 'ana');
  const pages = () => {
    const S = view(openProject(p.dir)), J = view(openProject(j.dir));
    const page = (of, name, more) => text(renderPage(of, name, still(more)));
    const found = (s, re) => re.exec(s)?.[1];
    const { st, config } = load(openProject(p.dir)), said = t.mock.method(console, 'log', () => {});
    sessions.verbs.go.run({ st, config, who: 'agent' });
    const go = said.mock.calls.map((c) => c.arguments[0]).join('\n');
    said.mock.restore();
    return {
      go: go.split(/^(?=\S)/m).filter((s) => /^(Needs the owner|Stuck|To grade)\n/.test(s)).join('').split('\n').filter((l) => /^ {2}\S/.test(l)).length,      // the command under one is not another
      card: found(page(S, 'overview'), /Needs you (\d+) /), listed: S.attention.filter((a) => a.you).length,
      progress: found(page(S, 'overview'), /Progress (\d+ \/\d+) tasks passed/), loop: found(page(S, 'how'), /Proven work (\d+ of \d+) tasks passed/),
      wave: found(page(S, 'timeline', { view: 'list' }), /(\d+\/\d+)/), line: found(page(S, 'timeline'), /(\d+ of \d+)/), goal: found(page(S, 'goals'), /Tasks (\d+ of \d+) passed/),
      journey: found(page(J, 'journey'), /(\d+\/\d+) tasks passed/),
    };
  };
  assert.deepEqual(pages(), { go: 2, card: '1', listed: 1, progress: '1 /4', loop: '1 of 4', wave: '1/4', line: '1 of 4', goal: '1 of 4', journey: '1/2' });
  const was = { of: NEEDS_YOU.of, ...TALLY };
  t.after(() => { NEEDS_YOU.of = was.of; Object.assign(TALLY, { total: was.total, passed: was.passed }); });
  NEEDS_YOU.of = (a) => a.type !== 'Note';
  Object.assign(TALLY, { total: () => true, passed: (x) => ['passed', 'completed'].includes(x.status) });
  assert.deepEqual(pages(), { go: 2, card: '2', listed: 2, progress: '2 /5', loop: '2 of 5', wave: '2/5', line: '2 of 5', goal: '2 of 5', journey: '2/3' });
});

test('a failed run is under Agents, with its collect command, for as long as its warning lasts', (t) => {
  const p = project(t, { runs: 'agents,jobs' });
  p.ok('run', '--what', 'broken job', '--collect', 'fetch-results batch-9');
  p.ok('run', 'R1', '--state', 'failed');
  const at = (hours) => view(openProject(p.dir), { now: new Date(Date.now() + hours * 3600e3).toISOString() });
  const card = (S) => /<span>Agents<\/span>[\s\S]*?<h3>/.exec(renderPage(S, 'overview', still()))?.[0] ?? '';
  assert.equal(at(1).attention.filter((a) => /R1 failed/.test(a.why)).length, 1);
  assert.match(text(card(at(1))), /Fix Run R1 failed: broken job .*fetch-results batch-9/);
  assert.equal(at(25).attention.filter((a) => /R1 failed/.test(a.why)).length, 0);
  assert.doesNotMatch(card(at(25)), /R1/, 'the warning has gone, and the row with it');
  assert.doesNotMatch(renderPage(at(1), 'overview', still()), /Running now/, 'and it is not running');
});

test('Running now comes first on the Overview, open when anything is in it, and takes no room with nothing to show', (t) => {
  const p = project(t, { runs: 'agents,jobs' });
  p.ok('goal', 'Orders are never lost', '--measure', 'lost orders', '--target', '0 of 100');
  const html = () => renderPage(view(openProject(p.dir)), 'overview', still());
  assert.doesNotMatch(html(), /Running now|data-card="runs"/);
  p.ok('run', '--what', 'nightly batch');
  const page = html();
  assert.ok(page.indexOf('data-card="runs"') < page.indexOf('class="grid tiles') && page.indexOf('class="grid tiles') < page.indexOf('<h3>Goals</h3>'));
  assert.match(page, /data-id="ov\.runs" data-open="true"/);
  p.ok('run', 'R1', '--state', 'done');
  assert.doesNotMatch(html(), /data-card="runs"/);
});

test('Passed and In progress are told apart by more than colour, wherever both are shown', (t) => {
  const p = mixed(t);
  p.ok('start', 'T5', '--who', 'dee');
  const S = view(openProject(p.dir)), css = readFileSync(join(KIT, 'console', 'app.css'), 'utf8');
  const timeline = renderPage(S, 'timeline', { ...still(), tlOpen: ['W1'] }), legend = timeline.split('class="legend"')[1];
  const bar = (id) => new RegExp(`<title>${id} [^<]*<\\/title>|fill="([^"]+)"><title>${id} `, 'g');
  const fill = (id) => [...timeline.matchAll(bar(id))].map((m) => m[1]).filter(Boolean)[0];
  assert.deepEqual([fill('T1'), fill('T5')], ['var(--good)', 'url(#wip)']);
  assert.match(readFileSync(join(KIT, 'console', 'index.html'), 'utf8'), /<pattern id="wip"[\s\S]*?var\(--accent\)[\s\S]*?<\/pattern>/, 'the stripes the drawing names');
  assert.match(legend, /background:var\(--good\)"><\/i>Passed/);
  assert.match(legend, /background:var\(--wip\)"><\/i>In progress/);
  assert.match(renderPage(S, 'overview', still()), /background:var\(--wip\)" title="in progress"/);
  assert.match(css, /--wip:repeating-linear-gradient\([^;]*var\(--accent\)/);
  assert.match(css, /\.sdot\.t-live\{background:var\(--wip\)/, 'the dots on Journey and How it works, beside "all passed"');
});

test('on a narrow screen each run is a few wrapped lines, every cell still carrying its name', (t) => {
  const p = project(t, { runs: 'agents,jobs' });
  p.ok('run', '--what', 'nightly batch', '--collect', 'fetch-results batch-7');
  const card = renderPage(view(openProject(p.dir)), 'overview', still()).split('data-card="runs"')[1];
  const heads = [...card.matchAll(/<th scope="col">([^<]*)<\/th>/g)].map((m) => m[1]);
  assert.deepEqual([...card.matchAll(/<td data-th="([^"]*)"/g)].map((m) => m[1]), heads);
  const phone = readFileSync(join(KIT, 'console', 'app.css'), 'utf8').split('@media (max-width:820px)')[1];
  assert.match(phone, /\.stacked tr\{display:flex;flex-wrap:wrap/);
});

test('each Board lane says what its count counts', (t) => {
  const S = view(openProject(mixed(t).dir)), board = renderPage(S, 'board', still());
  assert.deepEqual(S.lanes.map((l) => l.title), ['Stuck', 'Open', 'In progress', 'To grade', 'Passed']);
  for (const lane of S.lanes) told(board.split(`aria-label="${lane.title}"`)[1].split('</section>')[0], lane.says, lane.title);
  assert.equal(S.lanes[0].says, S.counts.says.stuck, 'one sentence for one thing');
});

test('a wave keeps only the counts a page reads', (t) => {
  const S = view(openProject(mixed(t).dir));
  for (const [id, counts] of Object.entries(S.counts.waves)) assert.deepEqual(Object.keys(counts), ['passed', 'total'], id);
});

test('the Board names each wave once in a strip above the lanes, and each lane packs its cards under their wave', (t) => {
  const p = project(t); p.ok('module', 'off', 'standards');
  for (const w of ['W1', 'W2']) p.ok('wave', w, '--title', `Round ${w}`, '--goal', `${w} works`);
  for (const [id, w] of [['T1', 'W1'], ['T2', 'W2'], ['T3', 'W1'], ['T4', null]]) p.ok('task', id, `Task ${id}`, '--accept', 'ok', '--step', 'a', ...(w ? ['--wave', w] : []), ...(id === 'T3' ? ['--needs', 'T1'] : []));
  p.ok('start', 'T2', '--who', 'a');
  const S = view(openProject(p.dir));
  // One wave is over its budget, and all of it is built on one tool.
  S.modules_on = [...new Set([...S.modules_on, 'spend'])]; Object.assign(S.waves.find((w) => w.id === 'W1'), { budget: 1, usd: 2 });
  for (const x of S.tasks) if (x.wave === 'W1') x.parts = [{ area: 'core', pick: 'Node', current: true }];
  const html = renderPage(S, 'board', still()), at = html.indexOf('<div class="kan"'), [strip, lanes] = [html.slice(0, at), html.slice(at)];
  assert.doesNotMatch(html, /class="band[" ]|grid-row/, 'no row runs across the lanes, and no lane leaves a hole for another');
  const items = [...strip.matchAll(/<a class="witem"[^>]*>.*?<\/a>/gs)].map((m) => m[0]);
  assert.equal(items.length, 2, 'one item for each wave, none for work in no wave');
  assert.match(strip, /<div class="wstrip" role="group" aria-label="Waves on the board">/);
  assert.match(items[0], /href="#\/timeline\/list" title="Round W1 · W1 works · built on Node"/);
  assert.match(text(items[0]), /^ ?W1 Round W1 0 of 2 passed \$2\.00 of \$1\.00 ?$/);
  assert.match(items[0], /class="num t-stop txt">\$2\.00 of \$1\.00</, 'over budget is marked');
  assert.match(items[0], /class="wbar"/); assert.match(text(items[1]), /W2 Round W2 0 of 1 passed/);
  // Every lane: the waves in one order, a label only where the wave has a card there, the cards under it, none lost.
  const groups = lanes.split('<section class="col"').slice(1).map((lane) => lane.split('<div class="wgroup">').slice(1).map((g) => {
    const [, title, label] = /^<h5 class="wlabel[^"]*" title="([^"]*)">(.*?)<\/h5>/.exec(g);
    assert.equal(text(label).trim(), title, 'the whole label is in its tooltip');
    return [title, [...g.matchAll(/class="tcard" href="#\/task\/([^"]+)"/g)].map((c) => c[1])];
  }));
  assert.deepEqual(groups.filter((g) => g.length), [[['W1 Round W1', ['T1', 'T3']], ['Not in a wave', ['T4']]], [['W2 Round W2', ['T2']]]]);
  const card = text(html.split('<a class="tcard"').find((c) => c.includes('#/task/T3"')).split('</a>')[0]); assert.match(card, /T3 waits for T1 Task T3\s*$/, 'two lines: the id with what it waits for, and the title'); assert.doesNotMatch(card, /W1|Node/);
  const none = renderPage(view(openProject(project(t).dir)), 'board', still());
  assert.doesNotMatch(none, /class="(wstrip|witem|wlabel)/, 'no waves, no strip and no labels');
  const css = readFileSync(join(KIT, 'console', 'app.css'), 'utf8');
  assert.match(css, /\.wstrip\{display:flex;flex-wrap:wrap/, 'the strip wraps by whole items');
  assert.match(css, /\.wlabel[^{]*\{[^}]*white-space:nowrap[^}]*text-overflow:ellipsis/, 'a long title is cut, not wrapped');
});
