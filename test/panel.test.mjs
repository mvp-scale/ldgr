// The side panel and the pages it leads to: daily work first, one question to a page, and a page seen two ways is one page with a switch.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildView } from './console-fixture.mjs';
import { PAGES, footer, freshness, navGroups, parseRoute, renderPage, sidebar } from '../console/render.js';

const NOW = Date.parse('2026-12-20T12:00:00Z');
const all = () => buildView('all', NOW);
const page = (S, id, more = {}) => renderPage(S, id, { now: NOW, waveOpen: [], tlOpen: [], actOpen: [], folds: {}, ...more });
const text = (html) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');

test('the panel runs from what is used daily to what is looked up', () => {
  const tree = (S) => navGroups(S).map((g) => [g.title, ...g.pages.map((p) => p.title)]);
  assert.deepEqual(tree(all()), [
    ['Overview', 'Overview'],
    ['Pipeline', 'Board', 'Activity', 'Timeline', 'Spend'],
    ['Foundation', 'Pitch', 'Domain', 'Journey', 'Goals', 'Stack'],
    ['Governance', 'Lessons', 'Decisions', 'Rules'],
    ['How it works', 'How it works'],
  ]);
  assert.deepEqual(tree(buildView('none', NOW))[2], ['Foundation', 'Pitch', 'Domain'], 'both show whatever is switched on');
  assert.match(sidebar(all(), 'overview'), /^<section class="grp one"><a class="grph on" href="#\/overview"/, 'a page on its own is a link, not a group');
});

test('waves and people are views, and their old addresses are gone', () => {
  for (const id of ['waves', 'people', 'standards', 'assumptions', 'sources']) assert.deepEqual([Object.hasOwn(PAGES, id), parseRoute(`#/${id}/W1`)], [false, { page: 'overview' }], id);
  assert.deepEqual(parseRoute('#/timeline'), { page: 'timeline' });
  assert.deepEqual(parseRoute('#/timeline/list'), { page: 'timeline', view: 'list' });
  assert.deepEqual(parseRoute('#/timeline/W2'), { page: 'timeline', open: 'W2', view: 'list' }, 'a wave opens in the list');
  assert.deepEqual(parseRoute('#/journey/people'), { page: 'journey', view: 'people' });
  assert.deepEqual(parseRoute('#/spend/nonsense'), { page: 'spend' });
});

test('every page with views shows one switch, marks the one in view, and starts on the first', () => {
  const S = all(), seen = Object.entries(PAGES).filter(([, p]) => p.views);
  assert.deepEqual(seen.map(([id, p]) => [id, ...Object.values(p.views)]), [['timeline', 'Chart', 'List'], ['spend', 'Wave', 'Model', 'Vendor'], ['journey', 'Phases', 'People']]);
  for (const [id, p] of seen) for (const view of Object.keys(p.views)) {
    const html = page(S, id, { view });
    assert.equal(html.split('class="views"').length, 2, `${id} ${view}`);
    assert.deepEqual([...html.matchAll(/<a class="on" aria-current="true" href="([^"]+)"/g)].map((m) => m[1]), [`#/${id}/${view}`]);
    if (view === Object.keys(p.views)[0]) assert.equal(page(S, id), html, 'the first is the default');
  }
});

test('a chart is drawn at the width there is and never stretched, so its text stays the size of the page', () => {
  for (const id of ['timeline', 'spend']) for (const room of [330, 900, 2200]) {
    const [, w, h, width, height] = /viewBox="0 0 (\d+) (\d+)" width="([^"]+)" height="([^"]+)"/.exec(page(all(), id, { room, narrow: room < 800 })) ?? [];
    assert.deepEqual([width, height], [w, h], `${id} at ${room}: one unit to a pixel`);
    assert.equal(Number(w), room, `${id} fills the room`);
  }
});

test('each view holds what its page held before', () => {
  const S = all(), of = (id, view) => page(S, id, { view });
  assert.ok(of('timeline', 'chart').includes('class="gantt"') && !of('timeline', 'chart').includes('class="wv click"'));
  assert.ok(of('timeline', 'list').includes('data-act="filter"') && of('timeline', 'list').includes('class="wv click"') && !of('timeline', 'list').includes('class="gantt"'));
  assert.ok(of('journey', 'phases').includes('class="stages"'));
  assert.match(text(of('journey', 'people')), /Who it serves .*What they get .*Moments/);
  assert.match(text(of('spend', 'wave')), /By wave/); assert.match(text(of('spend', 'vendor')), /By vendor/);
  assert.match(text(of('spend', 'model')), /By model .*By batch or real time/);
  for (const view of ['wave', 'model', 'vendor']) assert.match(text(of('spend', view)), /Cumulative spend .*By task/, view);
});

test('each fact has one home', () => {
  const S = all(), on = (what) => Object.keys(PAGES).filter((id) => Object.keys(PAGES[id].views ?? { '': '' }).some((view) => page(S, id, { view }).includes(what)));
  assert.deepEqual(on('<h3>Principles and approach</h3>'), ['rules']);
  assert.deepEqual(on('<div class="statement">'), ['pitch']);
  assert.deepEqual(on('This project, right now'), []);
});

test('a pitch or a domain nobody has given says so, and asks one small question', () => {
  const S = all(); S.north_star = {};
  assert.match(text(page(S, 'pitch')), /Not defined yet\. Why does this project exist\?/);
  assert.match(text(page(S, 'domain')), /Not defined yet\. What world is this project in\?/);
});

const barOf = (html) => /<div class="title">([\s\S]*?)(?=<div class="(?:stack|card|kan|grid)|$)/.exec(html)?.[1] ?? '';
test('every page has the same bar: a count, then a filter and the views, and nothing else', () => {
  const S = all();
  for (const [id, p] of Object.entries(PAGES)) for (const view of Object.keys(p.views ?? { '': '' })) {
    const bar = barOf(page(S, id, { view })), where = `${id} ${view}: ${bar}`;
    if (!bar) continue;      // nothing to count and nothing to choose
    assert.match(bar, /^(<span class="sub">[^<]+<\/span>)?(<div class="ctl">(<select [\s\S]*?<\/select>)?(<div class="views">[\s\S]*?<\/div>)?<\/div>)?<\/div>\s*$/, where);
    assert.ok((/class="sub">([^<]*)/.exec(bar)?.[1] ?? '').length <= 28, where);
  }
  assert.deepEqual(Object.keys(PAGES).filter((id) => !barOf(page(S, id))), ['overview', 'pitch', 'domain', 'how']);
  const filtered = Object.keys(PAGES).filter((id) => barOf(page(S, id)).includes('<select'));
  assert.deepEqual(filtered, ['board', 'activity', 'timeline'], 'only a list long enough to need it has a filter');
  for (const id of filtered) assert.ok(page(S, id).includes(`data-act="filter" data-id="${id}"`), id);
});

test('a filter shows what it names, says how many, and a choice that has gone falls back to all', () => {
  const S = all(), by = (id, value, more = {}) => page(S, id, { filters: { [id]: value }, ...more }), cards = (html) => [...html.matchAll(/class="tcard" href="#\/task\/([^"]+)"/g)].map((m) => m[1]);
  const wave = S.waves.find((w) => w.status !== 'closed' && cards(by('board', w.id)).length), mine = cards(by('board', wave.id));
  assert.ok(mine.length < cards(page(S, 'board')).length && mine.every((id) => S.tasks.find((t) => t.id === id).wave === wave.id));
  assert.ok(cards(by('board', '~closed')).length > 0 && cards(by('board', '~closed')).every((id) => !cards(page(S, 'board')).includes(id)), 'work in closed waves can be seen here too');
  const kinds = [...by('activity', 'decision').matchAll(/<span class="k">([^<]+)</g)].map((m) => m[1]);
  assert.ok(kinds.length && kinds.every((k) => k === 'decision'));
  for (const view of ['chart', 'list']) assert.ok(!text(by('timeline', 'closed', { view }).split('</select>')[1].split('What is left')[0]).includes(wave.title), `${view} keeps to the filter`);
  for (const id of ['board', 'activity', 'timeline']) assert.equal(by(id, 'gone'), page(S, id), id);
});

const top = (html) => /^<div class="hero"><h1>([^<]*)<\/h1><p>([^<]*)<\/p><\/div>/.exec(html)?.slice(1);
test('every page opens with its name and its promise, and the bar above says neither', async () => {
  const S = all(), promises = Object.values(PAGES).map((p) => p.promise);
  for (const [id, p] of Object.entries(PAGES).filter(([x]) => x !== 'overview')) for (const view of Object.keys(p.views ?? { '': '' })) assert.deepEqual(top(page(S, id, { view })), [p.title, p.promise], id);
  assert.ok(promises.every((x) => /^[A-Z].{10,50}\.$/.test(x)), 'one short statement to a page');
  assert.equal(new Set(promises).size, promises.length, 'no two pages promise the same');
  assert.doesNotMatch(await readFile(new URL('../console/index.html', import.meta.url), 'utf8'), /<h1|hgoal/);
});

test('a sound ledger wears no badge; the foot of the panel says so to whoever points at it', async () => {
  assert.match(await readFile(new URL('../console/index.html', import.meta.url), 'utf8'), /<span class="pill bad" id="chain" hidden><\/span>/);
  assert.match(footer(all()), /none changed or missing/);
  assert.doesNotMatch(footer({ ...all(), chain: { ok: false, lines: 3, error: 'line 2' } }), /none changed/);
});

test('Overview opens with the project, and its promise is the pitch in one sentence', () => {
  const S = { ...all(), north_star: { statement: 'Riders lose no time. Shops fill their week.' }, focus: { text: 'scheduling first' } }, html = page(S, 'overview');
  assert.deepEqual(top(html), [S.name, 'Riders lose no time.']);
  assert.equal(barOf(html), '');
  assert.match(text(html), /Focus: scheduling first/, 'the focus is with what is ready');
  assert.deepEqual(top(page({ ...S, north_star: {} }, 'overview')), [S.name, PAGES.overview.promise], 'with no pitch yet, the page promises for itself');
});

test('the pill says when the work last changed, in one unit, and says so when it cannot know', () => {
  const at = (s) => freshness({ last: new Date(NOW - s * 1000).toISOString() }, NOW, 'Live');
  assert.deepEqual([0, 30, 59, 60, 3599, 3600, 86399, 86400, 40 * 86400].map(at), ['0s', '30s', '59s', '1m', '59m', '1h', '23h', '1d', '40d'].map((x) => `Last update ${x} ago`));
  assert.equal(at(-5), 'Last update 0s ago', 'a clock a little ahead is not the future');
  for (const mode of ['Offline', 'Reconnecting', 'Connecting']) assert.equal(freshness({ last: new Date(NOW).toISOString() }, NOW, mode), mode);
  assert.equal(freshness({}, NOW, 'Live'), 'No updates yet');
});

test('text is not wrapped early: no line of words is held narrower than its box', async () => {
  for (const file of ['../console/app.css', '../dev/dev.css']) assert.doesNotMatch(await readFile(new URL(file, import.meta.url), 'utf8'), /max-width:[\d.]+ch|text-wrap/, file);
});

// ---------- what needs the owner, and what the agents settle ----------

const headOf = (html, name) => text(html.split(/<(?:div|section) class="card(?: fold)?"/).find((c) => c.includes(`<h3>${name}`) || c.includes(`<span>${name}</span>`)) ?? '');
test('Overview starts with what needs the owner, then what agents settle', () => {
  const S = all(), html = page(S, 'overview'), you = headOf(html, 'Needs you'), next = headOf(html, 'Agents');
  assert.deepEqual([...html.matchAll(/<h3>(?:<button[^>]*>.*?<span>)?([A-Z][a-z]+(?: [a-z]+)?)/g)].slice(0, 3).map((m) => m[1]), ['Needs you', 'Agents', 'Running now']);
  const mine = S.attention.filter((a) => a.you), theirs = S.attention.filter((a) => !a.you && !a.note);
  assert.ok(mine.length && theirs.length && mine.length === S.counts.needs_you);
  assert.match(you, new RegExp(`Needs you ${mine.length} `));
  for (const a of mine) assert.ok(you.includes(a.type) && !next.includes(a.why), a.why);
  for (const type of new Set(theirs.map((a) => a.type))) assert.ok(next.includes(type), type);
  assert.match(you, /Focus:/);
  assert.match(headOf(page({ ...S, attention: theirs, counts: { ...S.counts, needs_you: 0 } }, 'overview'), 'Needs you'), /Nothing needs you/);
});

test('nothing is said twice, or explained where it is not asked', () => {
  const S = all(), seen = Object.keys(PAGES).flatMap((id) => Object.keys(PAGES[id].views ?? { '': '' }).map((view) => [id, text(page(S, id, { view }))]));
  for (const [id, t] of seen) {
    assert.doesNotMatch(t, /Late = past|The console never runs it|Recurring:|need attention|Past records only|hash is recorded once|the spending limit|held by open plan lines|\bguard\b/i, id);
    if (id !== 'how') assert.doesNotMatch(t, /in warn mode lets|An exception lets/, id);
    assert.doesNotMatch(t, /--supersedes/, `${id}: a replace command shows on the row that is open, and no other`);
  }
  assert.match(text(page(S, 'how')), /in warn mode lets .*An exception lets/);
  const spend = text(page(S, 'spend')); assert.equal(spend.split('no recorded cost').length - 1 <= 2, true);
  const run = { id: 'R9', what: 'nightly import', collect: 'fetch-it' }; S.modules.runs.failed = [run]; S.attention.push({ type: 'Fix', tone: 'warn', why: 'Run R9 failed: nightly import', href: '#/overview/runs', id: 'R9' });
  assert.equal(text(page(S, 'overview')).split(run.id + ' ').length - 1, 1, 'a failed run is listed once');
});

test('opening a row by its id shows the command that replaces it, and closing it hides it again', () => {
  const S = all();
  for (const [id, open] of [['goals', 'G1'], ['decisions', S.decisions.find((d) => !d.superseded && !d.proposed && d.pick).id], ['decisions', S.modules.knowledge.assumptions.find((a) => !a.superseded).id],
    ['lessons', S.modules.knowledge.lessons.find((l) => !l.superseded).id], ['built', S.modules.standards.practices.find((p) => !p.superseded && !p.proposed && p.area === 'all').id]]) {
    assert.ok(page(S, id).includes(`href="#/${id}/${open}"`), `${open} can be opened`);
    assert.deepEqual(parseRoute(`#/${id}/${open}`), { page: id, open });
    const html = page(S, id, { open });
    assert.equal(html.split('--supersedes').length - 1, 1, `${open} and only it`);
    assert.ok(html.includes(`--supersedes ${open}`) && html.includes(`<a href="#/${id}"`), `${open} closes`);
  }
});
