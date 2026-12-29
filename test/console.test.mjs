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
  for (const p of S.modules?.standards?.parts ?? []) out['part ' + String(p?.area).slice(0, 12)] = renderPage(S, 'built', { ...u, open: p?.area });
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
  for (const S of [{}, { chain: { ok: true } }, { modules_on: ALL }, { modules_on: ALL, tasks: [{ id: 'T1' }], waves: [{ id: 'W1' }], feed: [{ id: 'L1' }], decisions: [{ id: 'D1' }], attention: [{}], next: ['T1'] },
    { modules_on: ALL, tasks: [{ id: 'T1', parts: [{}], moves: ['G9'], practices: ['S9'] }], waves: [{ id: 'W1', areas: ['x'], moves: ['G9'], gate: 'waiting' }], decisions: [{ id: 'D1', pick: 'x' }, { approves: ['x'] }], exceptions: [{}], failures: [{}, { because: {} }],
      modules: { standards: { goals: [{}], practices: [{}], parts: [{}, { area: 'x', proposed: ['D9'], earlier: ['D9'], sources: ['u'], practices: ['S9'], tasks: ['T9'], waits: ['W9'] }], lock: {} }, knowledge: { lessons: [{}], assumptions: [{}] }, sources: { items: [{}] } } }]) {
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
  m.standards.goals = m.standards.goals.map(blank); m.standards.practices = m.standards.practices.map(blank); m.standards.approach = blank(m.standards.approach); m.standards.parts = m.standards.parts.map(blank);
  S.waves = S.waves.map(blank); S.failures = S.failures.map(blank); S.exceptions = S.exceptions.map(blank);
  m.sources.items = m.sources.items.map(blank); m.spend.series = m.spend.series.map(blank); m.spend.by_wave = m.spend.by_wave.map(blank); m.spend.by_vendor = m.spend.by_vendor.map(blank);
  m.journey.stages = m.journey.stages.map(blank); m.journey.people.personas = m.journey.people.personas.map(blank); m.journey.people.moments = m.journey.people.moments.map(blank);
  S.tasks = S.tasks.map(blank); S.decisions = S.decisions.map(blank); S.feed = S.feed.map(blank);
  for (const [where, html] of Object.entries(everything(S))) checkMarkup(html, `blanked / ${where}`);
});

test('goals lead Value, and Governance is four pages', () => {
  const pages = (S) => navGroups(S).flatMap((g) => g.pages.map((p) => p.id));
  const group = (S, id) => navGroups(S).find((g) => g.id === id)?.pages.map((p) => p.title);
  assert.deepEqual(pages(buildView('none', NOW)), ['how', 'overview', 'timeline', 'board', 'waves', 'activity', 'decisions', 'lessons', 'rules']);
  assert.deepEqual(navGroups(buildView('none', NOW)).map((g) => g.id), ['guide', 'pipeline', 'governance']);
  assert.deepEqual(pages(buildView('all', NOW)), ['how', 'overview', 'timeline', 'board', 'waves', 'activity', 'spend', 'goals', 'journey', 'people', 'built', 'decisions', 'lessons', 'rules']);
  assert.deepEqual(pages(buildView('agents', NOW)), ['how', 'overview', 'timeline', 'board', 'waves', 'activity', 'goals', 'built', 'decisions', 'lessons', 'rules']);
  assert.deepEqual(pages(buildView('jobs', NOW)), ['how', 'overview', 'timeline', 'board', 'waves', 'activity', 'spend', 'decisions', 'lessons', 'rules']);
  assert.deepEqual(group(buildView('all', NOW), 'value'), ['Goals', 'Journey', 'People']);
  assert.deepEqual(group(buildView('all', NOW), 'governance'), ['Stack', 'Decisions', 'Lessons', 'Rules']);
  assert.ok(!sidebar(buildView('none', NOW), 'overview').includes('Value'));
});

test('a module that is off leaves no trace on the core pages', () => {
  const marks = { recheck: />Trust<|claims|Claimed output/, spend: />Budget<|>Spend|\$\d/, runs: /Running now|Recorded run|class="small cline txt t-(live|stop)">/, knowledge: /Recurring|lessons?\b/i, sources: /\bsources?\b/i, journey: />Target<|capabilit|>Journey/i };
  for (const [id, mark] of Object.entries(marks)) {
    const S = withModules(buildView('all', NOW), ALL.filter((x) => x !== id));
    for (const page of ['overview', 'board', 'waves']) assert.doesNotMatch(renderPage(S, page, ui(S)), mark, `${id} off, ${page}`);
    for (const t of S.tasks) assert.doesNotMatch(renderDrawer(S, { task: t.id }, ui(S)).replace(/<h2[\s\S]*?<\/h2>|<h3>History[\s\S]*$/g, ''), mark, `${id} off, drawer ${t.id}`);
    const on = buildView('all', NOW), seen = ['overview', 'board', 'waves'].map((p) => renderPage(on, p, ui(on))).join('') + on.tasks.map((t) => renderDrawer(on, { task: t.id }, ui(on))).join('');
    assert.match(seen, mark, `${id} on: the mark itself must be findable`);
  }
});

test('the overview stays whole with no modules: three tiles, and one table of what needs you and what is next', () => {
  const html = renderPage(buildView('none', NOW), 'overview', ui(buildView('none', NOW)));
  assert.match(html, /class="grid tiles n3"/);
  for (const name of ['Progress', 'Needs you', 'Velocity', 'Attention and next']) assert.ok(html.includes(`<h3>${name}</h3>`), name);
  assert.equal([...html.matchAll(/class="card"/g)].length, 4);
  assert.match(renderPage(buildView('all', NOW), 'overview', ui(buildView('all', NOW))), /class="grid tiles n4"[\s\S]*Target[\s\S]*Trust[\s\S]*Velocity[\s\S]*Budget/);
});

test('a fold remembers the reader\'s choice, and what is folded is still in the page', () => {
  const S = buildView('all', NOW), at = (folds) => renderPage(S, 'overview', ui(S, { folds }));
  const open = (html, id) => new RegExp(`data-id="${id}" data-open="(true|false)"`).exec(html)[1];
  assert.equal(open(at({}), 'ov.runs'), 'true');
  assert.equal(open(at({ 'ov.runs': false }), 'ov.runs'), 'false');
  assert.equal(open(at({ 'ov.runs': 'x' }), 'ov.runs'), 'true');
});

test('the timeline opens on the waves alone; opening one adds its tasks', () => {
  const S = buildView('all', NOW), rows = (tlOpen) => [...renderPage(S, 'timeline', ui(S, { tlOpen })).matchAll(/class="lab/g)].length;
  const first = S.waves.find((w) => w.tasks.length);
  assert.equal(rows([first.id]) - rows([]), first.tasks.length);
  assert.doesNotMatch(renderPage(S, 'timeline', ui(S)), /class="lab thin"/);
});

test('the timeline leaves dropped work out, rather than drawing it as not started', () => {
  const S = buildView('all', NOW), open = [...S.waves.map((w) => w.id), '~none'], drawn = () => page(S, 'timeline', { tlOpen: open });
  for (const id of ['T1', 'T15']) assert.ok(drawn().includes(`href="#/task/${id}"`), `${id} is drawn while it stands`);
  for (const t of S.tasks.filter((x) => ['T1', 'T15'].includes(x.id))) Object.assign(t, { status: 'dropped', lane: 'dropped', label: 'Dropped' });
  for (const id of ['T1', 'T15']) assert.doesNotMatch(drawn(), new RegExp(`href="#/task/${id}"`), `${id} is dropped`);
  S.tasks.forEach((t) => Object.assign(t, { status: 'dropped', lane: 'dropped' }));
  S.modules.runs = { running: [], recent: [], failed: [] };
  assert.doesNotMatch(drawn(), /class="lab/, 'a wave with only dropped work has no row');
});

test('running work has one honest heading for when it ends, due or ended', () => {
  const S = all();
  S.modules.runs.failed = [{ id: 'R9', what: 'x', where: 'y', task: null, started: S.built, ended: S.built, collect: null }];
  const card = cardOf(page(S, 'overview'), 'Running now') || page(S, 'overview').split('data-card="runs"')[1];
  assert.match(card, /<th scope="col">End<\/th>/);
  assert.match(card, /<td data-th="End"[^>]*>ended /);
  assert.doesNotMatch(card, /Est\. end/);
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
  assert.match(lanes[0], /T14/);
  assert.match(lanes[3], /T7[\s\S]*T12/);
  assert.match(lanes[4], /T6[\s\S]*T5/);
  assert.doesNotMatch(html, /#\/task\/T(1|4)"/);
  assert.match(html, /4 in closed waves/);
});

test('commands are shown as text and only web addresses become links', () => {
  const S = buildView('all', NOW);
  assert.match(renderPage(S, 'overview', ui(S)), /<code>gh run view 4411 --log<\/code>/);
  const h = buildView('hostile', NOW);
  assert.doesNotMatch(renderPage(h, 'sources', ui(h)), /href="javascript:/);
});

test('routes: pages, tasks, capabilities and anything else', () => {
  assert.deepEqual(parseRoute('#/board'), { page: 'board' });
  assert.deepEqual(parseRoute('#/board/x'), { page: 'board' });
  assert.deepEqual(parseRoute('#/built'), { page: 'built' });
  assert.deepEqual(parseRoute('#/built/database'), { page: 'built', open: 'database' });
  assert.deepEqual(parseRoute('#/built/new%20ground'), { page: 'built', open: 'new ground' });
  for (const [old, now] of [['standards', 'built'], ['assumptions', 'decisions'], ['sources', 'built']]) assert.deepEqual(parseRoute('#/' + old), { page: now }, old);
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

// ---------- version one: goal -> part -> practice -> wave -> task -> proof -> measured result, every link shown ----------

const all = () => buildView('all', NOW);
const page = (S, id, more) => renderPage(S, id, ui(S, more));
const unescape = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
const plain = (html) => unescape(text(html));
const without = (S, ...ids) => withModules(S, ALL.filter((x) => !ids.includes(x)));
/** The card with this heading, the table row that leads to this address, and the part that is opened. */
const cardOf = (html, heading) => html.split(/<(?:div|section) class="card/).find((c) => c.includes(`<h3>${heading}</h3>`)) ?? '';
const rowTo = (html, href) => html.split('<tr').find((r) => r.includes(`href="${href}"`)) ?? '';
const opened = (S, area) => page(S, 'built', { open: area }).split(`data-at="${area}"`)[1] ?? '';

test('the fixture has the fields the view has', () => {
  const KEYS = {
    view: 'name built contract last chain north_star modules_on counts velocity attention next focus tasks lanes waves decisions exceptions failures feed rules modules owner',
    task: 'id title why status lane tone label detail blocker who wave stage domain capability goal steps acceptance needs validator priority severity blast attempts notes evidence verdict rerun claim claim_changed usd areas moves practices parts last history',
    'task.parts': 'area id pick current',
    wave: 'id title goal status tasks passed budget usd areas moves practices gate waits',
    decision: 'id ts who text evidence rule mode areas superseded pick over from proposed approves approved replaces replaced_by signed',
    exception: 'id task rule text who ts evidence signed',
    failure: 'id task ts who text unmet broke evidence because',
    'failure.because': 'id ts who text cause resolution',
    standards: 'goals approach practices parts stage lock',
    goal: 'id text measure target now measured evidence by met superseded proposed replaces replaced_by',
    approach: 'text tests confidence unknown principles ts who',
    practice: 'id text check area basis from judged first broken superseded proposed replaces replaced_by',
    part: 'area state id pick why over evidence who ts from approved proposed earlier goals practices tasks waves waits sources',
    lesson: 'id ts text pattern scope superseded replaced_by',
    assumption: 'id ts text scope superseded replaced_by',
    source: 'ts url hash task note',
  };
  const rows = (S) => { const m = S.modules; return { view: [S], task: S.tasks, 'task.parts': S.tasks.flatMap((t) => t.parts), wave: S.waves, decision: S.decisions, exception: S.exceptions, failure: S.failures, 'failure.because': S.failures.map((f) => f.because),
    standards: [m.standards], goal: m.standards.goals, approach: [m.standards.approach], practice: m.standards.practices, part: m.standards.parts, lesson: m.knowledge.lessons, assumption: m.knowledge.assumptions, source: m.sources.items }; };
  for (const [name, list] of Object.entries(rows(all()))) {
    assert.ok(list.length, `${name}: the fixture holds one`);
    for (const row of list) assert.deepEqual(Object.keys(row), KEYS[name].split(' '), name);
  }
  // With every module off the view keeps its shape: empty lists and no gate.
  const none = buildView('none', NOW);
  for (const t of none.tasks) { assert.deepEqual(Object.keys(t), KEYS.task.split(' ')); assert.deepEqual([t.areas, t.moves, t.practices, t.parts, t.claim_changed], [[], [], [], [], false]); }
  for (const w of none.waves) { assert.deepEqual(Object.keys(w), KEYS.wave.split(' ')); assert.deepEqual([w.areas, w.gate, w.waits], [[], null, []]); }
  // The fixture holds a part of each state, a swap with work in hand, a yes whose pick was replaced and a source nothing cites.
  const S = all(), parts = S.modules.standards.parts;
  assert.deepEqual(parts.map((p) => p.state), ['chosen', 'chosen', 'open', 'none']);
  assert.ok(S.tasks.some((t) => t.status === 'in_progress' && t.parts.some((p) => !p.current)) && S.decisions.some((d) => d.approves.length && !S.decisions.some((p) => p.approved?.id === d.id && !p.superseded)));
  assert.ok(S.modules.sources.items.some((s) => !parts.some((p) => p.sources.includes(s.url))));
});

test('old addresses land somewhere right: standards, assumptions, sources', () => {
  const S = all();
  for (const [old, now, holds] of [['standards', 'built', /Boring tools before clever ones/], ['assumptions', 'decisions', /A ten minute hold is long enough to pay/], ['sources', 'built', /notes\/shop-interview-3\.txt/]]) {
    assert.ok(!Object.hasOwn(PAGES, old), `${old} is no longer a page`);
    assert.deepEqual(parseRoute('#/' + old), { page: now });
    assert.equal(page(S, old), page(S, now));
    assert.match(page(S, old), holds, old);
  }
});

test('what it is built on: each part with its pick, goals, research, practices and yes', () => {
  const S = all(), html = page(S, 'built'), t = plain(html);
  assert.match(t, /Boring tools before clever ones.*The rider never waits on us.*Phone first, one shop at a time.*Do shops share one price list\?/);
  assert.ok(html.indexOf('Boring tools') < html.indexOf('href="#/built/database"'), 'principles and approach come before the stack');
  assert.match(plain(rowTo(html, '#/built/database')), /database Postgres G1 G2 T3 .*postgresql\.org\/docs\/17\/mvcc\.html 2 D3 recorded by owner 2026-12-12/);
  assert.match(plain(rowTo(html, '#/built/payments')), /payments Stripe G2 recorded by owner .*docs\.stripe\.com\/refunds 1 waits for the owner's yes/);
  assert.match(plain(rowTo(html, '#/built/sms')), /sms not chosen yet W3 waits for it Twilio proposed in T12 G1 — 0 —/);
  for (const link of ['#/goals/G1', '#/task/T3', '#/task/T12', '#/waves/W3', 'https://www.postgresql.org/docs/17/mvcc.html']) assert.ok(rowTo(html, '#/built/database').includes(`href="${link}"`) || rowTo(html, '#/built/sms').includes(`href="${link}"`), link);
  // What waits for a grade leads the page, picks with the rest; a struck proposal never shows.
  const waiting = plain(cardOf(html, 'Proposed, waiting for a grade'));
  assert.match(waiting, /G3 A rider knows the bike is ready within the hour.*S9 A text names the shop and the bike.*D8 sms: Twilio.*Riders already get texts from it.*T12/);
  assert.ok(html.indexOf('Proposed, waiting for a grade') < html.indexOf('Boring tools'));
  assert.doesNotMatch(html, /A page framework/);
  // The commands it offers: a pick and no tool for the open area, one yes for what waits. None of them under a lock.
  assert.ok(t.includes('ldgr decision "why this one" --pick "its name" --area sms --evidence url:https://example.org/page'));
  assert.ok(t.includes('ldgr decision "why no tool is needed" --pick none --area sms --evidence file:notes.txt'));
  assert.ok(t.includes('node .ledger/ldgr.mjs decision "the owner\'s words" --approves payments --evidence file:notes.txt'));      // the owner copies this one
  S.modules.standards.stage = { name: 'locked', why: 'the owner locked it' };
  assert.doesNotMatch(page(S, 'built'), /--pick|--approves/);
  const chosen = all();
  chosen.modules.standards.parts = chosen.modules.standards.parts.filter((p) => p.state !== 'open').map((p) => ({ ...p, approved: p.approved ?? { id: 'D11', who: 'owner', ts: null } }));
  assert.doesNotMatch(page(chosen, 'built'), /--pick|--approves/, 'nothing open and nothing waiting: nothing to type');
});

test('an opened part shows why, what was turned down, its source, its practices and their record, earlier picks and its tasks', () => {
  const S = all(), db = plain(opened(S, 'database')), pay = opened(S, 'payments');
  assert.ok(page(S, 'built').indexOf('data-at=') < 0 && page(S, 'built', { open: 'nowhere' }) === page(S, 'built'), 'nothing is open until an area is named');
  assert.match(db, /database: Postgres/);
  assert.match(db, /Why Two shops write at once, and the rule must hold in the table.*D2.*sam/);
  assert.match(db, /Turned down SQLite: one writer at a time A spreadsheet: no rule can hold in it/);
  assert.match(db, /Source .*url:https:\/\/www\.postgresql\.org\/docs\/17\/mvcc\.html.*saved 9f8b7c6d/);
  assert.match(db, /S6 A change to a live table can be undone apply it, undo it, compare 0 of 1 task passed first time/);
  assert.match(db, /S7 Rules that must hold live in the database .* broken on T4/);
  for (const id of ['T2', 'T3', 'T4', 'T10', 'T15']) assert.ok(opened(S, 'database').includes(`href="#/task/${id}"`), `${id} links back`);
  assert.match(plain(pay), /Earlier D4 PayPal: Quickest to set up.*replaced by D7/);
  assert.match(plain(pay), /S8 A refund can be sent twice and pays once from lesson K1/);
  assert.match(plain(pay), /Refunds settle the same day/);
  assert.ok(pay.includes('href="#/lessons"') && pay.includes('href="#/decisions/D7"'));
  assert.match(plain(opened(S, 'ui')), /ui: no tool needed.*Why Plain pages from the server; nothing to install.*Also decided D1 Three taps from the shop page is the booking limit/);
  assert.match(plain(opened(S, 'sms')), /sms: not chosen yet.*Proposed D8 Twilio: Riders already get texts from it, and it has a sandbox.*T12.*Email only: riders do not read it at the shop door/);
  assert.match(rowTo(page(S, 'built', { open: 'payments' }), '#/built/payments'), /^[^>]*class="on"/, 'the open row is marked');
});

test('an area with no answer reads not chosen yet, and no tool needed sits under Also held to', () => {
  const S = all(), html = page(S, 'built'), also = html.slice(html.indexOf('Also held to</h3>'), html.indexOf('No longer held'));
  assert.ok(html.indexOf('Also held to</h3>') > 0 && html.indexOf('href="#/built/ui"') > html.indexOf('Also held to</h3>'), 'no tool needed is not a row of the stack');
  assert.match(plain(rowTo(html, '#/built/ui')), /ui no tool needed G1 G2 Plain pages from the server; nothing to install/);
  assert.match(plain(also), /Every task.*S1 The spec decides.*New ground.*S2 Try the risky part alone before building on it/);
  assert.doesNotMatch(plain(also), /S6|S8/, 'a part\'s practices show in the part');
  assert.match(plain(html.slice(html.indexOf('No longer held'))), /S5 replaced by S8 Check every refund by hand/);
  // slot-desk: areas and no wave. One part, nothing chosen, nothing waiting: it says so and does not nag.
  const desk = all(), blank = { state: 'open', id: null, pick: null, why: '', over: [], evidence: [], who: null, ts: null, from: null, approved: null, proposed: [], earlier: [], goals: [], practices: [], waves: [], waits: [], sources: [] };
  desk.modules.standards.parts = [{ area: 'booking', ...blank, tasks: ['T2', 'T3', 'T4'] }];
  desk.decisions = [{ id: 'D1', ts: null, who: 'owner', text: 'A booking is kept under its slot, one name each', evidence: [], areas: ['booking'], superseded: false, pick: null }];
  assert.match(plain(rowTo(page(desk, 'built'), '#/built/booking')), /booking not chosen yet — — 0 —/);
  assert.match(plain(opened(desk, 'booking')), /booking: not chosen yet.*Also decided D1 A booking is kept under its slot, one name each.*T2.*T3.*T4/);
  // kestrel-rate: a private formula needs no tool, and its spec is a file, never a link or a tool.
  const rate = all();
  rate.modules.standards.parts = [{ area: 'formula', ...blank, state: 'none', id: 'D3', why: 'The rate is our own formula: nothing is bought or installed', evidence: [{ type: 'file', ref: 'spec/kestrel.md' }], who: 'owner' }];
  assert.match(plain(rowTo(page(rate, 'built'), '#/built/formula')), /formula no tool needed — The rate is our own formula: nothing is bought or installed/);
  assert.match(plain(opened(rate, 'formula')), /Source file:spec\/kestrel\.md/);
  assert.doesNotMatch(page(rate, 'built'), /waits for the owner|--approves|href="spec/);
  // tip-page: no area anywhere. One line and the command that starts it.
  const tip = all();
  tip.modules.standards.parts = [];
  assert.ok(plain(page(tip, 'built')).includes('Nothing is recorded yet about what Fixit is built on. Say what one area is built on: ldgr decision "why this one" --pick "its name" --area database --evidence url:https://example.org/page'));
});

test('no source disappears: a cited one folds into its part, the rest are listed', () => {
  const S = all(), html = page(S, 'built'), parts = S.modules.standards.parts, other = cardOf(html, 'Other sources');
  assert.match(plain(other), /notes\/shop-interview-3\.txt What shops said about lunch hours c0ffee00/);
  assert.doesNotMatch(other, /stripe|postgresql/);
  for (const s of S.modules.sources.items) {
    const cited = parts.filter((p) => p.sources.includes(s.url));
    for (const p of cited) assert.ok(opened(S, p.area).includes(s.hash.slice(0, 8)), `${s.url} is in ${p.area}`);
    if (!cited.length) assert.ok(other.includes(s.url), `${s.url} is listed`);
  }
  // A part may cite an address the list no longer holds, and a source may come with nothing but its address.
  S.modules.standards.parts[0].sources.push('https://example.org/gone');
  S.modules.sources.items.push({ url: 'https://example.org/bare' });
  assert.ok(opened(S, 'database').includes('href="https://example.org/gone"') && cardOf(page(S, 'built'), 'Other sources').includes('href="https://example.org/bare"'));
  // Sources off: no source lines, the pick's own evidence stays. Standards off: the sources still have a page.
  const quiet = without(all(), 'sources');
  assert.doesNotMatch(page(quiet, 'built'), /Other sources/);
  assert.match(plain(opened(quiet, 'database')), /Source url:https:\/\/www\.postgresql\.org\/docs\/17\/mvcc\.html(?! saved)/);
  const bare = without(all(), 'standards');
  for (const s of bare.modules.sources.items) assert.ok(page(bare, 'decisions').includes(s.url), `${s.url} shows with standards off`);
  assert.doesNotMatch(page(all(), 'decisions'), /shop-interview/, 'and only there when standards is off');
});

test('the header, the tile and the card count attention alike, and notes are not counted', () => {
  const S = all(), counted = S.attention.filter((a) => a.type !== 'Note').length;
  assert.equal(counted, 7);
  assert.match(health(S).sentence, / · 7 need attention$/);
  const card = cardOf(page(S, 'overview'), 'Attention and next'), [first, noted] = card.split('data-id="ov.notes"'), rows = (html) => html.split('<tr><td><span class="sev').length - 1;
  assert.match(text(first), /7 need attention/);
  assert.equal(rows(first), 7 + S.next.length, 'every one is listed, none behind a count');
  assert.equal(rows(noted), 1);
  assert.match(text(noted), /Goal G2 has never been measured/);
  assert.ok(first.includes('href="#/built"') && plain(first).includes('The stack waits for the owner\'s yes: Stripe for payments'));
  assert.match(text(cardOf(page(without(S, 'recheck'), 'overview'), 'Needs you')), /Needs you 7 to look at .*1 ready to start · 1 note/);
  // One, none, and notes alone.
  const one = { ...S, attention: S.attention.slice(0, 1), counts: { ...S.counts, needs_you: 1 } };
  assert.match(health(one).sentence, / · 1 needs attention$/);
  assert.match(text(cardOf(page(one, 'overview'), 'Attention and next')), /1 needs attention/);
  const notes = { ...S, attention: S.attention.filter((a) => a.type === 'Note'), counts: { ...S.counts, needs_you: 0 } };
  assert.match(health(notes).sentence, / · all clear$/);
  assert.equal(health(notes).level, 'green');
  assert.match(text(cardOf(page(notes, 'overview'), 'Attention and next')), /✓ Clear .*Next T11 .*Notes 1 .*Goal G2/);
  assert.match(text(cardOf(page(without(notes, 'recheck'), 'overview'), 'Needs you')), /Needs you 0 to look at/);
});

test('one budget figure: left after reserves, the same on Overview and Spend', () => {
  const S = all();   // guard 10, spent 5.89, held back by plans 1.50
  assert.match(text(cardOf(page(S, 'overview'), 'Budget')), /\$2\.61 left after reserves/);
  assert.match(text(cardOf(page(S, 'spend'), 'Left')), /Left \$2\.61 /);
  assert.doesNotMatch(page(S, 'overview'), /to guard|\$4\.11/, 'the figure before reserves is gone');
  Object.assign(S.modules.spend, { reserved: 6, left: -1.89 });
  assert.match(text(cardOf(page(S, 'overview'), 'Budget')), /\$1\.89 over guard/);
  assert.match(text(cardOf(page(S, 'spend'), 'Over guard')), /Over guard \$1\.89 /);
  Object.assign(S.modules.spend, { guard: null, left: null });
  assert.match(text(cardOf(page(S, 'overview'), 'Budget')), /no guard set/);
  assert.match(text(cardOf(page(S, 'spend'), 'Left')), /Left — /);
});

test('the overview shows each goal with its count', () => {
  const S = all(), card = cardOf(page(S, 'overview'), 'Goals'), t = text(card);
  assert.match(t, /G1 A rider gets the bike booked without a phone call .*4 of 100 .*target 5 of 100 or fewer .*met/);
  assert.match(t, /G2 Nobody pays for work they did not agree to .*not measured yet .*target 0 of 100/);
  assert.doesNotMatch(t, /G0|G3/, 'only goals in force');
  assert.ok(card.includes('href="#/goals/G1"') && card.includes('href="#/goals/G2"'));
  assert.ok(plain(cardOf(page(buildView('empty', NOW), 'overview'), 'Goals')).includes('ldgr goal "what must be true"'));
  assert.equal(cardOf(page(without(S, 'standards'), 'overview'), 'Goals'), '');
});

test('the goals page shows the evidence behind each count and the parts, waves and tasks that move it', () => {
  const S = all(), html = page(S, 'goals'), g1 = html.split('data-goal="G1"')[1].split('data-goal=')[0], g2 = html.split('data-goal="G2"')[1].split('<div class="card"')[0];
  assert.match(plain(g1), /A rider gets the bike booked without a phone call.*met.*bookings that needed a call.*4 of 100.*5 of 100 or fewer.*rui.*2026-12-20.*test:counts\/calls\.txt/);
  for (const link of ['#/built/database', '#/built/sms', '#/built/ui', '#/waves/W1', '#/task/T1', '#/task/T4', '#/task/T12']) assert.ok(g1.includes(`href="${link}"`), link);
  assert.match(plain(g1), /Moved by .*database: Postgres.*sms: not chosen yet.*ui: no tool needed.*W1.*W3.*T1.*T13/);
  assert.doesNotMatch(g1, /#\/task\/T8"/);
  assert.match(plain(g2), /not measured yet.*Moved by .*payments: Stripe.*W2.*T8/);
  assert.doesNotMatch(plain(g2), / met/);
  assert.match(plain(cardOf(html, 'Proposed, waiting for a grade')), /G3 A rider knows the bike is ready within the hour.*80 of 100 or more.*T12/);
  assert.match(plain(html.slice(html.indexOf('No longer aimed at'))), /G0 replaced by G1 Riders book online/);
  // A goal that is counted and missed says so; one nothing moves yet says that.
  S.modules.standards.goals[0].met = false;
  S.modules.standards.goals[1].now = '3 of 100';
  S.tasks.forEach((x) => { x.moves = []; }); S.waves.forEach((w) => { w.moves = []; }); S.modules.standards.parts.forEach((p) => { p.goals = []; }); S.counts.goals = {};
  const after = page(S, 'goals');
  assert.match(plain(after.split('data-goal="G1"')[1]), /not met.*Moved by nothing yet/);
  assert.match(plain(after.split('data-goal="G2"')[1]), /3 of 100/);
});

test('a card names its part, and a failure set aside is not under Stuck', () => {
  const S = all(), html = page(S, 'board'), lanes = html.split('<section class="col"').slice(1);
  const cardFor = (id) => text(html.split('<a class="tcard"').find((c) => c.includes(`href="#/task/${id}"`)));
  assert.match(cardFor('T10'), /Postgres/);
  assert.match(cardFor('T8'), /PayPal, since replaced/);
  assert.doesNotMatch(cardFor('T7') + cardFor('T13') + cardFor('T14'), /no tool|not chosen|Postgres|PayPal/, 'only a tool is named');
  assert.doesNotMatch(lanes[0], /T9/);
  assert.match(text(lanes[1]), /T9 .*Failed, set aside · The price list is not agreed/);
  assert.match(text(lanes[1]), /T13 .*Waiting · W3 waits for T12, its recon/);
  assert.doesNotMatch(page(without(S, 'standards'), 'board'), /Postgres|PayPal/);
});

test('a wave shows its parts, its goals and whether it may start', () => {
  const S = all(), html = page(S, 'waves'), wave = (id, h = html) => h.split('class="wv click"').find((c) => c.includes(`data-id="${id}"`));
  assert.match(text(wave('W3')), /Waiting .*Built on: sms: not chosen yet.*Moves: G1 A rider gets the bike booked.*Waiting: no practices for sms; nothing chosen for sms/);
  assert.match(text(wave('W1')), /Built on: database: Postgres · ui: no tool needed.*Moves: G1/);
  assert.match(text(wave('W4')), /Ready to start/);
  assert.match(text(wave('W1')), /Held to: S1 · S6 · S7/, 'the practices its work is held to, each linked to its part');
  assert.ok(wave('W1').includes('href="#/built/database"'));
  assert.doesNotMatch(text(wave('W1')) + text(wave('W2')), /Ready to start|Waiting:/, 'a started wave is never judged again');
  for (const link of ['#/built/sms', '#/goals/G1']) assert.ok(wave('W3').includes(`href="${link}"`), link);
  // Folded, a wave that waits still says so.
  assert.match(text(wave('W3', page(S, 'waves', { waveOpen: [] }))), /Waiting/);
  const off = page(without(S, 'standards'), 'waves');
  assert.doesNotMatch(off, /Built on|Moves|Ready to start|Waiting:/);
});

test('the drawer links a task to its goals, parts and practices, and each links back', () => {
  const S = all(), drawer = (id, V = S) => renderDrawer(V, { task: id }, ui(V)), t8 = drawer('T8');
  assert.match(plain(t8), /Moves G2 Nobody pays for work they did not agree to Built on payments: PayPal since replaced by Stripe, which waits for the owner's yes Held to S1 The spec decides S8 A refund can be sent twice and pays once/);
  for (const link of ['#/goals/G2', '#/built/payments', '#/built/S1']) assert.ok(t8.includes(`href="${link}"`), link);
  assert.match(text(drawer('T9')), /Built on ui: no tool needed/);
  assert.match(text(drawer('T13')), /Built on sms: not chosen yet/);
  assert.match(text(drawer('T2')), /Built on database: Postgres ui: no tool needed Held to S1 The spec decides S6 .*S7 /);
  assert.match(text(drawer('T5')), /Held to S1 The spec decides S5 Check every refund by hand/, 'what it started with, even when no longer held');
  assert.doesNotMatch(text(drawer('T14')), /Moves|Built on/);
  assert.ok(opened(S, 'payments').includes('href="#/task/T8"') && page(S, 'goals').split('data-goal="G2"')[1].includes('href="#/task/T8"'), 'the part and the goal link back');
  assert.doesNotMatch(text(drawer('T8', without(S, 'standards'))), /Moves|Built on|Held to/);
});

test('a decision says what replaced it, and assumptions sit below', () => {
  const S = all();
  S.modules.standards.lock = { id: 'D10', who: 'ana', ts: '2026-12-19T09:00:00.000Z' };
  const html = page(S, 'decisions'), t = plain(html), row = (id) => plain(html.split('<tr').find((r) => r.includes(`<b>${id}</b>`)));
  assert.match(row('D2'), /D2 database: Postgres Two shops write at once.*over SQLite: one writer at a time; A spreadsheet: no rule can hold in it/);
  assert.match(row('D2'), /the owner's yes is D3 ?, recorded by owner/);
  assert.match(row('D6'), /D6 ui: no tool needed Plain pages from the server/);
  assert.match(row('D3'), /D3 yes to database Postgres is fine/);
  assert.match(row('D4'), /D4 replaced by D7 payments: PayPal/);
  assert.match(row('D9'), /D9 proposed in T9 ?, which did not pass/);
  assert.match(row('D8'), /D8 proposed in T12 ?, waiting for a grade sms: Twilio/);
  assert.match(row('D10'), /D10 locked the project/);
  assert.match(row('D1'), /D1 Three taps from the shop page is the booking limit for ui/);
  assert.ok(html.includes('href="#/built/database"') && html.includes('href="#/task/T12"'));
  assert.match(t.slice(t.indexOf('Assumptions')), /A2 A ten minute hold is long enough to pay.*A1 replaced by A2 A five minute hold/);
  assert.ok(html.indexOf('<h3>Assumptions</h3>') > html.indexOf('<b>D1</b>'));
  assert.doesNotMatch(page(without(S, 'knowledge'), 'decisions'), /Assumptions|ten minute hold/);
  assert.doesNotMatch(page(without(S, 'standards'), 'decisions'), /href="#\/built/);
});

test('lessons carry why work failed and the practice a lesson became', () => {
  const S = all(), html = page(S, 'lessons'), failed = cardOf(html, 'Why work failed');
  assert.match(plain(failed), /T4 .*Two riders held the 10:00 slot.*1\. A second booking of one slot is refused.*S7 Rules that must hold live in the database.*The check ran in the app, not in the table.*skill/);
  assert.match(plain(failed), /T9 .*Two shops show different prices.*The price list is not agreed.*task-definition/);
  assert.ok(failed.includes('href="#/built/database"') && failed.includes('href="#/task/T4"'));
  assert.match(plain(html), /K1 .*became S8/);
  assert.ok(html.split('became')[1].startsWith(' <a href="#/built/payments">S8</a>'));
  assert.match(plain(cardOf(html, 'Patterns · 2')), /assume-once 2 · K2, K1 .*became S8/);
  assert.match(plain(html), /K0 .*replaced by K1/);
  // A failure nobody has explained yet still shows, and says so.
  S.failures[0].because = null;
  assert.match(plain(cardOf(page(S, 'lessons'), 'Why work failed')), /T4 .*not explained yet/);
  // Knowledge off: the failures alone. Nothing failed either: one line, and the command that would fill the page.
  const off = without(all(), 'knowledge');
  assert.match(page(off, 'lessons'), /Why work failed/);
  assert.doesNotMatch(page(off, 'lessons'), /Patterns|K1|became/);
  off.failures = [];
  assert.match(plain(page(off, 'lessons')), /ldgr module on knowledge/);
});

test('rules carry the exceptions and the lock', () => {
  const S = all(), html = page(S, 'rules');
  assert.match(plain(cardOf(html, 'Exceptions')), /T8 no-validation The bank sandbox is down today; checked by hand owner file:notes\/sandbox\.md/);
  assert.ok(cardOf(html, 'Exceptions').includes('href="#/task/T8"'));
  assert.match(plain(cardOf(html, 'Lock')), /Not locked.*learning.*G2 has not been measured/);
  S.modules.standards.lock = { id: 'D10', who: 'ana', ts: '2026-12-19T09:00:00.000Z' };
  S.modules.standards.stage = { name: 'locked', why: 'the owner locked it' };
  const locked = cardOf(page(S, 'rules'), 'Lock');
  assert.match(plain(locked), /Locked by ana on 2026-12-19/);
  assert.ok(locked.includes('href="#/decisions/D10"'));
  const off = page(without(all(), 'standards'), 'rules');
  assert.doesNotMatch(off, /<h3>Lock<\/h3>/);
  assert.match(off, /<h3>Exceptions<\/h3>/, 'an exception is the core\'s, so it shows with standards off');
  assert.doesNotMatch(page(buildView('empty', NOW), 'rules'), /<h3>Exceptions<\/h3>/);
});

test('a capability whose claim no longer holds is not all passed', () => {
  const S = all(), cap = (V, name) => V.split('<a class="cap"').find((c) => c.includes(`>${name}<`));
  assert.match(cap(page(S, 'journey'), 'Repair'), /aria-label="Repair: 1 of 1 passed, 1 no longer holds"[^>]*><i class="sdot t-stop"/);
  assert.match(text(cardOf(page(S, 'overview'), 'Target')), /Target 0 \/7 capabilities done/);
  assert.match(page(S, 'journey'), /no longer holds<\/span>/, 'the legend names it');
  S.tasks.find((t) => t.id === 'T5').claim_changed = false;
  assert.match(cap(page(S, 'journey'), 'Repair'), /aria-label="Repair: all passed"/);
  assert.match(text(cardOf(page(S, 'overview'), 'Target')), /Target 1 \/7 capabilities done/);
  // A capability still in work whose claim changed says both.
  S.tasks.find((t) => t.id === 'T2').claim_changed = true;
  assert.match(cap(page(S, 'journey'), 'Payment'), /aria-label="Payment: 1 of 3 passed, 1 no longer holds"/);
});

test('the word review is in no console file', async () => {
  const files = (await readdir(ROOT, { recursive: true })).filter((f) => /\.(js|css|html)$/.test(f));
  assert.ok(files.length > 15);
  for (const f of files) assert.doesNotMatch(await readFile(join(ROOT, f), 'utf8'), /review/i, f);
  const S = all();
  assert.doesNotMatch(Object.values(everything(S)).join('').replace(/review batch|review\/prices\.png/g, ''), /review/i, 'nor on any page, but for what the ledger itself says');
});

test('no part, eight parts and long names all render', () => {
  const S = all(), std = S.modules.standards, long = 'a-very-long-area-name-that-someone-typed-without-thinking-of-the-table-' + 'x'.repeat(80);
  const eight = [...std.parts, ...std.parts.map((p, i) => ({ ...p, area: i ? `${p.area}-${i}` : long, pick: p.pick && 'P'.repeat(60) }))];
  for (const parts of [[], eight]) {
    std.parts = parts;
    for (const [where, html] of Object.entries(everything(S))) checkMarkup(html, `${parts.length} parts / ${where}`);
    const html = page(S, 'built');
    for (const p of parts) assert.ok(html.includes(`href="#/built/${encodeURIComponent(p.area)}"`), p.area);
    assert.equal(html.split('data-href="#/built/').length - 1, parts.length);
  }
  // One yes line names every part that waits, and an area is typed as a shell would take it.
  std.parts = eight.map((p) => ({ ...p, area: p.area.replace('a-very', 'a very'), approved: null }));
  const yes = /node \.ledger\/ldgr\.mjs decision "the owner's words" --approves (\S+|'[^']*') --evidence/.exec(plain(page(S, 'built')));
  assert.ok(yes && yes[1].startsWith('\'') && yes[1].split(',').length === std.parts.filter((p) => p.state === 'chosen').length, yes?.[1]);
});

test('each of sources, knowledge, journey, spend, recheck and standards can be off', () => {
  for (const id of ['sources', 'knowledge', 'journey', 'spend', 'recheck', 'standards']) {
    const S = without(all(), id);
    for (const [where, html] of Object.entries(everything(S))) checkMarkup(html, `${id} off / ${where}`);
  }
  const pages = (S) => navGroups(S).flatMap((g) => g.pages.map((p) => p.id));
  const std = without(all(), 'standards');
  assert.ok(!pages(std).includes('goals') && !pages(std).includes('built') && pages(std).includes('lessons'));
  for (const id of ['goals', 'built', 'standards']) assert.match(text(page(std, id)), /Standards module is off for this project.*ldgr module on standards/);
  assert.doesNotMatch(page(std, 'overview') + page(std, 'board') + page(std, 'waves') + std.tasks.map((t) => renderDrawer(std, { task: t.id }, ui(std))).join(''), /Built on|Held to|Postgres|href="#\/(goals|built)/);
  const know = without(all(), 'knowledge');
  assert.ok(!opened(know, 'payments').includes('href="#/lessons"') && plain(opened(know, 'payments')).includes('from lesson K1'), 'a lesson that cannot be opened is plain text');
  assert.deepEqual(navGroups(without(all(), 'journey')).find((g) => g.id === 'value').pages.map((p) => p.id), ['goals']);
  assert.doesNotMatch(page(without(all(), 'spend'), 'overview') + page(without(all(), 'spend'), 'board'), /\$\d|left after reserves/);
  assert.match(page(without(all(), 'recheck'), 'journey'), /aria-label="Repair: all passed"/);
});

// ---------- found by the three checks before version one ----------

test('a wave, a goal, a decision and a practice held by every task each have an address that opens them', () => {
  for (const [hash, at] of [['#/waves/W2', 'waves'], ['#/goals/G1', 'goals'], ['#/decisions/D4', 'decisions'], ['#/built/S1', 'built']]) assert.deepEqual(parseRoute(hash), { page: at, open: hash.split('/')[2] });
  const S = all(), marked = (html) => html.split('data-at=').length - 1, drawer = renderDrawer(S, { task: 'T8' }, ui(S));
  // Task to wave, and the wave it names is the one that opens.
  assert.ok(drawer.includes('<a href="#/waves/W2"'), 'the drawer names the wave as a link');
  const waves = page(S, 'waves', { waveOpen: [], open: 'W2' }), w2 = waves.split('class="wv click"').find((c) => c.includes('data-id="W2"'));
  assert.match(w2, /aria-expanded="true"/); assert.match(w2, /data-at="W2"/); assert.match(text(w2), /Built on: payments: Stripe/);
  assert.equal(marked(waves), 1); assert.equal(waves.split('aria-expanded="true"').length - 1, 1, 'and only that one');
  assert.equal(marked(page(S, 'waves', { waveOpen: [] })), 0);
  // Goal and part to wave; part, wave and task to goal.
  const goals = page(S, 'goals', { open: 'G2' });
  assert.ok(goals.includes('data-goal="G2" data-at="G2"') && marked(goals) === 1);
  for (const link of ['#/waves/W1', '#/waves/W3']) assert.ok(goals.split('data-goal="G1"')[1].split('data-goal=')[0].includes(`href="${link}"`), link);
  assert.ok(rowTo(page(S, 'built'), '#/built/sms').includes('href="#/waves/W3"') && rowTo(page(S, 'built'), '#/built/database').includes('href="#/goals/G1"'));
  assert.ok(drawer.includes('href="#/goals/G2"') && page(S, 'waves').includes('href="#/goals/G1"') && page(S, 'board').includes('href="#/waves/W2"'));
  // A decision by its id.
  const decisions = page(S, 'decisions', { open: 'D4' });
  assert.match(decisions.split('<tr').find((r) => r.includes('<b>D4</b>')), /^ class="superseded on" data-at="D4"/); assert.equal(marked(decisions), 1);
  assert.ok(opened(S, 'payments').includes('href="#/decisions/D7"') && opened(S, 'payments').includes('href="#/decisions/D4"'));
  // A practice of a part opens the part; one every task is held to opens its own row, whatever the reader had folded.
  assert.ok(drawer.includes('<a href="#/built/payments">S8</a>') && drawer.includes('<a href="#/built/S1">S1</a>'));
  const s1 = page(S, 'built', { open: 'S1', folds: { 'st.all': false } });
  assert.match(s1.split('<tr').find((r) => r.includes('<b>S1</b>')), /^ class="on" data-at="S1"/);
  assert.match(s1.split('data-id="st.all"')[1], /^ data-open="true"/);
  assert.equal(marked(s1), 1);
});

test('wherever a part is named it says when the owner has not said yes, and a yes says what it covers now', () => {
  const S = all(), drawer = (id) => plain(renderDrawer(S, { task: id }, ui(S)));
  assert.match(drawer('T8'), /Built on payments: PayPal since replaced by Stripe, which waits for the owner's yes Held to/, 'what replaced it, and that it waits');
  assert.match(drawer('T2'), /Built on database: Postgres ui: no tool needed Held to/, 'an approved part and one that needs no tool say nothing more');
  assert.match(plain(page(S, 'waves').split('class="wv click"').find((c) => c.includes('data-id="W2"'))), /Built on: payments: Stripe waits for the owner's yes/);
  assert.match(plain(page(S, 'goals').split('data-goal="G2"')[1]), /Parts .*payments: Stripe waits for the owner's yes/);
  const html = page(S, 'decisions'), row = (id) => plain(html.split('<tr').find((r) => r.includes(`<b>${id}</b>`)));
  assert.match(row('D7'), /payments: Stripe The shop has a Stripe account already .*waits for the owner's yes/);
  assert.match(row('D2'), /the owner's yes is D3 ?, recorded by owner/);
  assert.doesNotMatch(row('D2') + row('D6') + row('D4') + row('D8'), /waits for the owner's yes/, 'not an approved pick, no tool needed, a replaced pick or a proposal');
  assert.match(row('D3'), /D3 yes to database Postgres is fine: the shop's host runs it already covers database: Postgres/);
  assert.match(row('D5'), /D5 yes to payments PayPal will do to begin with covered payments: PayPal, since replaced by D7/);
  assert.match(plain(rowTo(page(S, 'built'), '#/built/database')), /2 D3 recorded by owner 2026-12-12/);
  assert.ok(rowTo(page(S, 'built'), '#/built/database').includes('href="#/decisions/D3"'));
});

test('a claim that no longer holds is said beside Passed wherever the task is listed', () => {
  const S = all(), gone = /Passed no longer holds/;
  assert.match(text(renderDrawer(S, { task: 'T5' }, ui(S))), /Passed no longer holds verdict pass/);
  assert.match(text(page(S, 'waves')), /T5 Ask the rider before any extra work Passed no longer holds/);
  assert.match(text(opened(S, 'payments')), /T5 Ask the rider before any extra work Passed no longer holds/);
  assert.match(text(renderDrawer(S, { cap: 'repair' }, ui(S))), /T5 Ask the rider before any extra work Passed no longer holds/);
  assert.doesNotMatch(text(renderDrawer(S, { task: 'T6' }, ui(S))), gone);
  assert.doesNotMatch(text(renderDrawer(without(S, 'recheck'), { task: 'T5' }, ui(S))), gone);
});

test('an opened part says what it is for and which waves touch it, and a part that needs no tool is for a goal too', () => {
  const S = all(), html = page(S, 'built');
  assert.match(plain(rowTo(html, '#/built/ui')), /ui no tool needed G1 G2 Plain pages from the server/);
  assert.ok(rowTo(html, '#/built/ui').includes('href="#/goals/G1"'));
  const ui_ = opened(S, 'ui'), db = opened(S, 'database');
  assert.match(plain(ui_), /For G1 A rider gets the bike booked without a phone call .*Waves W1/);
  assert.match(plain(db), /For G1 .*G2 Nobody pays for work they did not agree to Waves W1/);
  for (const link of ['#/goals/G1', '#/waves/W1']) assert.ok(ui_.includes(`href="${link}"`) && db.includes(`href="${link}"`), link);
  // A source that backed an earlier pick says so.
  S.modules.standards.parts.find((p) => p.area === 'payments').sources.push('https://developer.paypal.com/docs/checkout/');
  S.modules.sources.items.push({ ts: '2026-12-12T09:00:00.000Z', url: 'https://developer.paypal.com/docs/checkout/', hash: 'abcabcabcabc', task: null, note: 'Payment providers compared' });
  assert.match(plain(opened(S, 'payments')), /developer\.paypal\.com\/docs\/checkout\/ Payment providers compared saved abcabcab… for PayPal, an earlier pick/);
  assert.equal(plain(opened(S, 'payments')).split('an earlier pick').length - 1, 1, 'and only that one');
});

test('with standards off, Lessons offers no practice; under a lock, the page offers no command the lock refuses', () => {
  const off = page(without(all(), 'standards'), 'lessons');
  assert.match(off, /Patterns/); assert.doesNotMatch(off, /ldgr practice|not a practice yet|>Practice</);
  const S = all();
  S.modules.standards.stage = { name: 'locked', why: 'by owner, 2026-12-19' }; S.modules.standards.lock = { id: 'D10', who: 'owner', ts: '2026-12-19T09:00:00.000Z' };
  S.modules.standards.approach = null; S.modules.standards.practices = []; S.modules.standards.goals = [];
  for (const id of ['built', 'goals', 'lessons']) assert.doesNotMatch(plain(page(S, id)), /ldgr (approach|standards|practice|goal|decision)/, id);
  assert.match(plain(page(S, 'built')), /Principles and approach Not stated\. The project is locked.*Practices None held\. The project is locked/);
  assert.match(plain(cardOf(page(S, 'rules'), 'Lock')), /holds its rules: the goals, the approach, the practices and the stack\. None of them changes, and no pick, swap or yes is taken, until the owner unlocks it\. The work goes on\./);
  assert.match(plain(cardOf(page(all(), 'rules'), 'Exceptions')), /An exception lets one task past one rule, once\. Past wave-not-ready, that one start opens the wave for the rest of its tasks\./);
});

test('work its wave holds back is not shown as nothing to do', () => {
  const S = all();
  S.next = []; S.tasks = S.tasks.filter((t) => ['T12', 'T13'].includes(t.id)).map((t) => (t.id === 'T12' ? { ...t, status: 'passed', lane: 'passed', tone: 'good', label: 'Passed', detail: '' } : { ...t, detail: 'W3 waits for research on sms' }));
  S.waves = S.waves.filter((w) => w.id === 'W3'); S.attention = [{ tone: 'info', why: 'W3 waits for research on sms', href: '#/waves', id: 'W3' }]; S.counts.needs_you = 0;
  const next = cardOf(page(S, 'overview'), 'Attention and next');
  assert.match(plain(next), /Nothing can start yet: W3 waits\. no practices for sms; nothing chosen for sms/);
  assert.ok(next.includes('href="#/waves/W3"')); assert.doesNotMatch(next, /ldgr task/);
  assert.match(health(S).sentence, /^Waiting · W3: no practices for sms; nothing chosen for sms · all clear$/);
  // Nothing held: as before.
  S.waves[0].gate = 'ready'; S.waves[0].waits = [];
  assert.match(plain(cardOf(page(S, 'overview'), 'Attention and next')), /Nothing is ready\. File work with ldgr task/);
  assert.match(health(S).sentence, /^Idle · nothing ready/);
});

test('what moves a goal: no dropped work, and how much of it has passed', () => {
  const S = all();
  S.tasks.find((t) => t.id === 'T11').status = 'dropped';
  const counted = S.counts.goals.G2;   // as the view would count it now
  S.counts.goals.G2 = { ...counted, total: counted.total - 1, tasks: counted.tasks.filter((id) => id !== 'T11') };
  const g2 = S.tasks.filter((t) => t.moves.includes('G2') && t.status !== 'dropped'), card = page(S, 'goals').split('data-goal="G2"')[1];
  assert.match(plain(card), new RegExp(`Tasks ${g2.filter((t) => t.status === 'passed').length} of ${g2.length} passed `));
  assert.doesNotMatch(card, /#\/task\/T11"/); assert.ok(card.includes('href="#/task/T8"'));
});

test('a card with many parts stays one line, and a goal is called a goal in the feed', () => {
  const S = all(), t = S.tasks.find((x) => x.id === 'T10');
  t.parts = Array.from({ length: 8 }, (_, i) => ({ area: `a${i}`, id: `D${20 + i}`, pick: `A tool with quite a long name ${i}`, current: true }));
  const card = text(page(S, 'board').split('<a class="tcard"').find((c) => c.includes('href="#/task/T10"')));
  assert.match(card, /A tool with quite a long name 0 · A tool with quite a long name 1 · \+6 more/);
  S.feed = [{ id: 'L9', ts: S.feed[0].ts, kind: 'aim', who: 'owner', text: 'No slot is sold twice', task: null }];
  S.tasks[0].history = [{ ts: S.feed[0].ts, kind: 'aim', who: 'owner', text: 'x', evidence: [] }];
  assert.match(page(S, 'activity'), /<span class="k">goal<\/span>/); assert.doesNotMatch(page(S, 'activity'), />aim</);
  assert.match(renderDrawer(S, { task: S.tasks[0].id }, ui(S)), /<span class="k">goal<\/span>/);
});
