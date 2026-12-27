// The console without a browser: every page of every variant rendered to a string and checked.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildView, serve, withModules, ALL } from './console-fixture.mjs';
import { PAGES, renderPage, renderDrawer, sidebar, health, chainPill, footer, navGroups, parseRoute } from '../console/render.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'console');
const NOW = Date.parse('2026-12-20T12:00:00Z');
const VARIANTS = ['all', 'none', 'agents', 'jobs', 'empty', 'empty-none', 'broken', 'hostile', 'hostile-null'];
const ui = (S, more = {}) => ({ now: NOW, waveOpen: [...(S.waves ?? []).map((w) => w.id), '~none'], waveFilter: 'all', tlOpen: [], actOpen: (S.feed ?? []).map((e) => e.id), seen: S.feed?.[3]?.id ?? '', ...more });

/** Every string the console would put on screen for a view. */
function everything(S) {
  const u = ui(S), out = {};
  for (const page of Object.keys(PAGES)) out[page] = renderPage(S, page, u);
  for (const t of S.tasks) out['task ' + t.id.slice(0, 8)] = renderDrawer(S, { task: t.id }, u);
  for (const stage of S.modules?.journey?.stages ?? []) for (const d of stage.domains) for (const c of d.capabilities) out['cap ' + c.id.slice(0, 12)] = renderDrawer(S, { cap: c.id }, u);
  for (const how of [1, 2, 3, 4, 99, -1, 'x']) out[`how ${how}`] = renderPage(S, 'how', { ...u, how });
  out.missingTask = renderDrawer(S, { task: 'T999<zz-x>' }, u);
  out.missingCap = renderDrawer(S, { cap: 'no<zz-x>' }, u);
  out.sidebar = sidebar(S, 'overview');
  out.footer = footer(S);
  return out;
}

const TAGS = new Set('a b br button circle code div g h2 h3 h4 h5 i li line ol option p path polyline pre rect section select span svg table tbody td text th thead title tr ul'.split(' '));
function checkMarkup(html, where) {
  assert.doesNotMatch(html, /\bundefined\b|\bNaN\b|\bnull\b|\[object |Invalid Date|Infinity/, where);
  assert.doesNotMatch(html, /<zz/, `${where}: unescaped input`);
  for (const [tag] of html.matchAll(/<[^>]*>?/g)) {
    const m = /^<\/?([a-zA-Z][a-zA-Z0-9]*)((?:\s+[a-zA-Z][-a-zA-Z0-9:]*(?:="[^"<>]*")?)*)\s*\/?>$/.exec(tag);
    assert.ok(m, `${where}: malformed tag ${tag.slice(0, 120)}`);
    assert.ok(TAGS.has(m[1].toLowerCase()), `${where}: unexpected tag ${m[1]}`);
    for (const [, name, value = ''] of m[2].matchAll(/\s+([-a-zA-Z0-9:]+)(?:="([^"]*)")?/g)) {
      assert.ok(!/^on/i.test(name), `${where}: event attribute in ${tag.slice(0, 120)}`);
      if (name === 'href') assert.match(value, /^(#\/|https?:\/\/)/, `${where}: unsafe link ${value.slice(0, 60)}`);
    }
  }
  const open = (re) => [...html.matchAll(re)].length;
  for (const t of ['div', 'span', 'table', 'a', 'button', 'svg', 'section']) assert.equal(open(new RegExp(`<${t}[\\s>]`, 'g')), open(new RegExp(`</${t}>`, 'g')), `${where}: unbalanced <${t}>`);
}
const text = (html) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');

for (const variant of VARIANTS) {
  test(`${variant}: every page and drawer is clean and escaped`, () => {
    const S = buildView(variant, NOW);
    for (const [where, html] of Object.entries(everything(S))) checkMarkup(html, `${variant} / ${where}`);
  });
}

test('the markup check itself catches bad input', () => {
  for (const bad of ['<div><zz-x></div>', '<div title="a" onx="1">x</div>', '<div>undefined</div>', '<a href="javascript:alert(1)">x</a>', '<div style="width:NaN%"></div>']) assert.throws(() => checkMarkup(bad, 'sample'));
});

test('every view field may be missing altogether', () => {
  for (const S of [{}, { chain: { ok: true } }, { modules_on: ALL }, { modules_on: ALL, tasks: [{ id: 'T1' }], waves: [{ id: 'W1' }], feed: [{ id: 'L1' }], decisions: [{ id: 'D1' }], attention: [{}], next: ['T1'] }]) {
    const view = { tasks: [], waves: [], ...S };
    for (const [where, html] of Object.entries(everything(view))) checkMarkup(html, `sparse ${JSON.stringify(S).slice(0, 40)} / ${where}`);
  }
});

test('null fields inside module lists do not show', () => {
  const S = buildView('all', NOW);
  const blank = (o) => Object.fromEntries(Object.keys(o).map((k) => [k, ['id', 'history', 'tasks', 'domains', 'capabilities'].includes(k) ? o[k] : null]));
  const m = S.modules;
  m.runs.running = m.runs.running.map(blank); m.runs.recent = m.runs.recent.map(blank);
  m.knowledge.lessons = m.knowledge.lessons.map(blank); m.knowledge.assumptions = m.knowledge.assumptions.map(blank);
  m.standards.goals = m.standards.goals.map(blank); m.standards.practices = m.standards.practices.map(blank); m.standards.approach = blank(m.standards.approach);
  m.sources.items = m.sources.items.map(blank); m.spend.series = m.spend.series.map(blank); m.spend.by_wave = m.spend.by_wave.map(blank); m.spend.by_vendor = m.spend.by_vendor.map(blank);
  m.journey.stages = m.journey.stages.map(blank); m.journey.people.personas = m.journey.people.personas.map(blank); m.journey.people.moments = m.journey.people.moments.map(blank);
  S.tasks = S.tasks.map(blank); S.decisions = S.decisions.map(blank); S.feed = S.feed.map(blank);
  for (const [where, html] of Object.entries(everything(S))) checkMarkup(html, `blanked / ${where}`);
});

test('navigation is built from modules_on', () => {
  const pages = (S) => navGroups(S).flatMap((g) => g.pages.map((p) => p.id));
  assert.deepEqual(pages(buildView('none', NOW)), ['how', 'overview', 'board', 'waves', 'activity', 'decisions', 'rules']);
  assert.deepEqual(navGroups(buildView('none', NOW)).map((g) => g.id), ['guide', 'pipeline', 'governance']);
  assert.deepEqual(pages(buildView('all', NOW)), ['how', 'overview', 'timeline', 'board', 'waves', 'activity', 'spend', 'journey', 'people', 'standards', 'decisions', 'lessons', 'assumptions', 'sources', 'rules']);
  assert.deepEqual(pages(buildView('agents', NOW)), ['how', 'overview', 'board', 'waves', 'activity', 'standards', 'decisions', 'lessons', 'assumptions', 'rules']);
  assert.deepEqual(pages(buildView('jobs', NOW)), ['how', 'overview', 'timeline', 'board', 'waves', 'activity', 'spend', 'decisions', 'rules']);
  assert.ok(!sidebar(buildView('none', NOW), 'overview').includes('Value'));
});

test('a module that is off leaves no trace on the core pages', () => {
  const marks = { sessions: /Where we stopped/, recheck: />Trust<|claims|Claimed output/, spend: />Budget<|>Spend|\$\d/, runs: /Running now|Recorded run|class="small cline txt t-(live|stop)">/, knowledge: /Recurring|lessons?\b/i, sources: /\bsources?\b/i, journey: />Target<|capabilit|>Journey/i };
  for (const [id, mark] of Object.entries(marks)) {
    const S = withModules(buildView('all', NOW), ALL.filter((x) => x !== id));
    for (const page of ['overview', 'board', 'waves']) assert.doesNotMatch(renderPage(S, page, ui(S)), mark, `${id} off, ${page}`);
    for (const t of S.tasks) assert.doesNotMatch(renderDrawer(S, { task: t.id }, ui(S)).replace(/<h2[\s\S]*?<\/h2>|<h3>History[\s\S]*$/g, ''), mark, `${id} off, drawer ${t.id}`);
    const on = buildView('all', NOW), seen = ['overview', 'board', 'waves'].map((p) => renderPage(on, p, ui(on))).join('') + on.tasks.map((t) => renderDrawer(on, { task: t.id }, ui(on))).join('');
    assert.match(seen, mark, `${id} on: the mark itself must be findable`);
  }
});

test('the overview stays whole with no modules: three tiles, what needs you, what is next, and the rest folded away', () => {
  const html = renderPage(buildView('none', NOW), 'overview', ui(buildView('none', NOW)));
  assert.match(html, /class="grid tiles n3"/);
  for (const name of ['Progress', 'Needs you', 'Velocity', 'Needs attention', 'Up next']) assert.ok(html.includes(`<h3>${name}</h3>`), name);
  assert.equal([...html.matchAll(/class="card"/g)].length, 5);
  assert.match(html, /data-id="ov.done" data-open="false" aria-expanded="false"[\s\S]*Recently finished[\s\S]*<div hidden>/);
  assert.match(renderPage(buildView('all', NOW), 'overview', ui(buildView('all', NOW))), /class="grid tiles n4"[\s\S]*Target[\s\S]*Trust[\s\S]*Velocity[\s\S]*Budget/);
});

test('a fold remembers the reader\'s choice, and what is folded is still in the page', () => {
  const S = buildView('all', NOW), at = (folds) => renderPage(S, 'overview', ui(S, { folds }));
  const open = (html, id) => new RegExp(`data-id="${id}" data-open="(true|false)"`).exec(html)[1];
  assert.deepEqual(['ov.stop', 'ov.runs', 'ov.done'].map((id) => open(at({}), id)), ['true', 'false', 'false']);
  assert.equal(open(at({ 'ov.runs': true }), 'ov.runs'), 'true');
  assert.equal(open(at({ 'ov.stop': false }), 'ov.stop'), 'false');
  assert.equal(open(at({ 'ov.runs': 'x' }), 'ov.runs'), 'false');
});

test('the timeline opens on the waves alone; opening one adds its tasks', () => {
  const S = buildView('all', NOW), rows = (tlOpen) => [...renderPage(S, 'timeline', ui(S, { tlOpen })).matchAll(/class="lab/g)].length;
  const first = S.waves.find((w) => w.tasks.length);
  assert.equal(rows([first.id]) - rows([]), first.tasks.length);
  assert.doesNotMatch(renderPage(S, 'timeline', ui(S)), /class="lab thin"/);
});

test('the project is the name on the door, and LDGR signs at the foot', async () => {
  const page = await readFile(join(ROOT, 'index.html'), 'utf8');
  assert.match(page, /<div class="brand" id="proj"><span class="mark"[^>]*><\/span><span class="bt" id="brand"><\/span>/);
  assert.ok(page.indexOf('Kept with LDGR') > page.indexOf('id="foot"'), 'the tool is named last');
  assert.doesNotMatch(page, />Collapse</);
  const S = buildView('all', NOW);
  const over = renderPage(S, 'overview', ui(S)), how = renderPage(S, 'how', ui(S));
  assert.ok(over.indexOf(S.name) < over.indexOf('Overview') && text(over).includes(S.north_star.statement));
  assert.match(how, new RegExp(`How ${S.name} gets built`));
  const goal = S.modules.standards.goals.find((g) => !g.superseded);
  assert.ok(text(how).includes(goal.text.slice(0, 20)), 'its own goal goes in');
  assert.match(renderPage(buildView('none', NOW), 'how', ui(S)), /you set it/);
});

test('a page of a module that is off says so in one line', () => {
  const S = buildView('none', NOW);
  for (const [id, p] of Object.entries(PAGES).filter(([, p]) => p.module)) {
    const t = text(renderPage(S, id, ui(S))).trim();
    assert.match(t, new RegExp(`module is off for this project.*ldgr module on ${p.module}`), id);
    assert.ok(t.length < 120, t);
  }
});

test('a broken chain shows the error and none of the work', () => {
  const S = { ...buildView('all', NOW), chain: { ok: false, lines: 41, head: 'bb068743070d', error: 'L42: prev does not match' } };
  for (const page of Object.keys(PAGES)) {
    const html = renderPage(S, page, ui(S));
    assert.match(html, /The ledger does not replay/);
    assert.match(html, /L42: prev does not match/);
    for (const t of S.tasks) assert.ok(!html.includes(t.title), `${page} shows stale work`);
  }
  assert.equal(renderDrawer(S, { task: 'T1' }, ui(S)), '');
  assert.equal(health(S).level, 'red');
  assert.match(chainPill(S).long, /chain broken/);
  assert.doesNotMatch(footer(S), /\$/);
});

test('every empty state of a new project names a command', () => {
  const S = buildView('empty', NOW);
  for (const page of Object.keys(PAGES)) {
    const html = renderPage(S, page, ui(S));
    for (const [, inner] of html.matchAll(/<div class="empty">([\s\S]*?)<\/div>/g)) {
      if (['—', '✓ Clear', '✓ No rule has warned yet.'].includes(inner)) continue;
      assert.match(inner, /<code>ldgr /, `${page}: ${text(inner)}`);
    }
    if (page !== 'overview') assert.match(html, /<code>ldgr |✓ No rule/, page);
  }
  assert.match(health(S).sentence, /no tasks yet/);
});

test('the board sorts tasks into lanes and keeps closed waves off it', () => {
  const S = buildView('all', NOW), html = renderPage(S, 'board', ui(S));
  const lanes = html.split('<section class="col"').slice(1);
  assert.equal(lanes.length, 5);
  assert.match(lanes[0], /T9/);
  assert.match(lanes[3], /T7/);
  assert.match(lanes[4], /T6[\s\S]*T5[\s\S]*T4/);
  assert.doesNotMatch(html, /#\/task\/T1"/);
  assert.match(html, /3 in closed waves/);
});

test('commands are shown as text and only web addresses become links', () => {
  const S = buildView('all', NOW);
  assert.match(renderPage(S, 'timeline', ui(S)), /<code>gh run view 4411 --log<\/code>/);
  const h = buildView('hostile', NOW);
  assert.doesNotMatch(renderPage(h, 'sources', ui(h)), /href="javascript:/);
});

test('routes: pages, tasks, capabilities and anything else', () => {
  assert.deepEqual(parseRoute('#/board'), { page: 'board' });
  assert.deepEqual(parseRoute('#/task/T1'), { task: 'T1' });
  assert.deepEqual(parseRoute('#/cap/a%20b'), { cap: 'a b' });
  assert.deepEqual(parseRoute('#/task/%E0%A4'), { task: '%E0%A4' });
  for (const h of ['', '#', '#/nope', '#/constructor', '#/__proto__']) assert.deepEqual(parseRoute(h), { page: 'overview' }, h);
});

test('served assets exist, every import resolves and no file reaches outside', async () => {
  const s = await serve('all');
  try {
    const index = await (await fetch(s.url)).text();
    for (const [, path] of index.matchAll(/(?:href|src)="(\/[^"]+)"/g)) assert.equal((await fetch(new URL(path, s.url))).status, 200, path);
    const files = ['app.js', 'render.js', 'lib.js', ...(await readdir(join(ROOT, 'pages'))).map((f) => 'pages/' + f)];
    for (const f of files) {
      const res = await fetch(new URL('/console/' + f, s.url));
      assert.equal(res.status, 200, f);
      assert.match(res.headers.get('content-type'), /javascript/);
      for (const [, spec] of (await res.text()).matchAll(/from '([^']+)'/g)) {
        assert.match(spec, /^\.\.?\//, `${f} imports ${spec}: only relative files, no packages or CDN`);
        assert.equal((await fetch(new URL(spec, new URL('/console/' + f, s.url)))).status, 200, `${f} -> ${spec}`);
      }
      assert.equal(spawnSync(process.execPath, ['--check', join(ROOT, f)]).status, 0, `${f} parses`);
    }
    const etag = (await fetch(new URL('/api/state', s.url))).headers.get('etag');
    assert.equal((await fetch(new URL('/api/state', s.url), { headers: { 'if-none-match': etag } })).status, 304);
  } finally { await s.close(); }
});

test('no outside addresses, web fonts, inline handlers or model names in the console', async () => {
  const files = ['index.html', 'app.css', 'app.js', 'render.js', 'lib.js', ...(await readdir(join(ROOT, 'pages'))).map((f) => 'pages/' + f)];
  for (const f of files) {
    const body = await readFile(join(ROOT, f), 'utf8');
    assert.doesNotMatch(body, /(src|href)=["']https?:|@import|@font-face|url\(\s*["']?https?:/i, f);
    assert.doesNotMatch(body, /claude-(opus|sonnet|haiku)/i, f);
    assert.doesNotMatch(body, /\son(click|change|load|error)=/i, `${f}: no inline handlers`);
  }
});

test('a decision shows the area it applies to, and an old one without any still shows', () => {
  const S = buildView(VARIANTS[0], NOW);
  S.decisions = [{ ...S.decisions[0], id: 'D8', text: 'Ten percent', areas: ['money', 'all'] }, { ...S.decisions[0], id: 'D7', text: 'Older', areas: undefined }];
  const html = text(PAGES.decisions.fn(S, ui(S)));
  assert.match(html, /D8 .*Ten percent for money, every task/);
  assert.match(html, /D7 .*Older(?! for)/);
});
