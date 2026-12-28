// The architecture view: four levels, each with its own address.
//   #/dev                  the system          #/dev/layer/<id>   one layer
//   #/dev/file/<path>      one file            #/dev/add[/<id>]   what to do to add something
import { E, arr, badge, card, fold, plural, table } from '../console/lib.js';

const href = (to) => '#/dev' + (to ? '/' + to.split('/').map(encodeURIComponent).join('/') : '');
const link = (to, label, cls = '') => `<a${cls ? ` class="${cls}"` : ''} href="${E(href(to))}">${E(label)}</a>`;
const layerOf = (map, id) => map.layers.find((l) => l.id === id);
const fileOf = (map, path) => map.files.find((x) => x.path === path);
const fileLink = (map, path) => (fileOf(map, path) ? link(`file/${path}`, path, 'dv-file') : `<span class="dv-file">${E(path)}</span>`);
const layerLink = (map, id) => link(`layer/${id}`, layerOf(map, id)?.name ?? id);
const line = (at) => (at ? `<span class="dv-at">line ${E(at.split(':').at(-1))}</span>` : '');
const where = (at) => `<span class="dv-at">${E(at)}</span>`;
const list = (items, none) => (items.length ? `<ul class="dv-list">${items.map((x) => `<li>${x}</li>`).join('')}</ul>` : `<div class="empty">${E(none)}</div>`);

/** The way back up, and the one other door. */
function crumbs(...trail) {
  const steps = [['', 'System'], ...trail];
  const here = steps.at(-1)[0];
  return `<div class="dv-crumb">${steps.map(([to, label], i) => (i === steps.length - 1 ? `<b>${E(label)}</b>` : link(to, label))).join('<span>/</span>')}<span class="dv-gap"></span>${here === 'add' ? '' : link('add', 'I want to add...', 'dv-go')}</div>`;
}
const head = (name, sub) => `<div class="dv-head"><h2>${E(name)}</h2><p>${E(sub)}</p></div>`;

// ---------- 1: the system ----------

const WIDE = { view: '0 0 990 228', w: 168, h: 66, at: { command: [6, 6], engine: [281, 6], server: [556, 6], console: [816, 6], setup: [6, 156], modules: [281, 156] } };
// Narrower boxes on a phone, so the words between two side by side still fit.
const NARROW = { view: '0 0 360 442', w: 132, h: 66, at: { command: [2, 4], setup: [226, 4], engine: [2, 128], modules: [226, 128], server: [2, 252], console: [2, 372] } };

/** A straight arrow between the facing edges of two boxes, with its words beside it. */
function arrow(a, shape) {
  const [ax, ay] = shape.at[a.a], [bx, by] = shape.at[a.b], { w, h } = shape;
  const across = ay === by;
  const x1 = across ? ax + w : ax + w / 2, y1 = across ? ay + h / 2 : ay + h;
  const x2 = across ? bx : x1, y2 = across ? y1 : by;
  const tip = (x, y, dx, dy) => `M${x - 8 * dx - 5 * dy} ${y - 8 * dy - 5 * dx}L${x} ${y}L${x - 8 * dx + 5 * dy} ${y - 8 * dy + 5 * dx}`;
  const d = `M${x1} ${y1}L${x2} ${y2} ${tip(x2, y2, across ? 1 : 0, across ? 0 : 1)}${a.back ? ` ${tip(x1, y1, across ? -1 : 0, across ? 0 : -1)}` : ''}`;
  const mid = (x1 + x2) / 2, half = (y1 + y2) / 2;
  const word = (x, y, text, anchor) => `<text x="${x}" y="${y}" text-anchor="${anchor}">${E(text)}</text>`;
  const words = !across ? word(x1 + 9, half - (a.back ? 4 : -4), a.say, 'start') + (a.back ? word(x1 + 9, half + 11, a.back, 'start') : '')
    : word(mid, half - 9, a.say, 'middle') + (a.back ? word(mid, half + 18, a.back, 'middle') : '');
  return `<path class="dv-wire" d="${d}"/>${words}`;
}

function diagram(map, narrow) {
  const shape = narrow ? NARROW : WIDE;
  const boxes = map.layers.filter((l) => shape.at[l.id]).map((l) => {
    const [x, y] = shape.at[l.id], n = map.files.filter((f) => f.layer === l.id).length;
    return `<a href="${E(href(`layer/${l.id}`))}"><rect x="${x}" y="${y}" width="${shape.w}" height="${shape.h}" rx="10"/><text class="dv-name" x="${x + shape.w / 2}" y="${y + 24}" text-anchor="middle">${E(l.name)}</text><text class="dv-sub" x="${x + shape.w / 2}" y="${y + 41}" text-anchor="middle">${E(l.short)}</text><text class="dv-sub" x="${x + shape.w / 2}" y="${y + 56}" text-anchor="middle">${plural(n, 'file')}</text></a>`;
  }).join('');
  return `<svg class="dv-map${narrow ? ' dv-narrow' : ''}" viewBox="${shape.view}" role="img" aria-label="The layers of LDGR and what passes between them">${map.arrows.map((a) => arrow(a, shape)).join('')}${boxes}</svg>`;
}

/** A table, or on a phone the same rows one under another, so nothing is cut off at the side. */
const rowsOr = (narrow, heads, rows, stacked) => (narrow ? list(stacked, '') : table(heads, rows));

function system(map, narrow, ui) {
  const path = `<ol class="dv-path">${map.path.map((p, i) => `<li><span class="dv-num">${i + 1}</span><b>${E(p.name)}</b><p>${E(p.say)}</p>${fileLink(map, p.file)} ${line(p.at)}</li>`).join('')}</ol>`;
  const rows = map.pairs.map((p) => `<tr><td>${layerLink(map, p.from)}</td><td>${layerLink(map, p.to)}</td><td class="wrap">${E(p.say)}</td><td class="num">${E(p.files)}</td></tr>`);
  const stacked = map.pairs.map((p) => `<div>${layerLink(map, p.from)} <span class="dv-arrow">uses</span> ${layerLink(map, p.to)}</div><div class="small">${E(p.say)}</div>`);
  return crumbs() + head('How LDGR is built', map.summary)
    + `<div class="stack">${card('The parts, and what passes. Pick one.', diagram(map, narrow))}${card('One command, start to finish', path)}${fold(ui, 'dev:who', 'Who uses whom', `${map.pairs.length} pairs of layers`, rowsOr(narrow, ['This layer', 'uses', 'What passes', 'File pairs'], rows, stacked), false)}</div>`;
}

// ---------- 2: a layer ----------

/** What two files pass, said once for each way they are connected: hook calls are named together, each with its line in the caller. */
function passing(edges) {
  const how = (word, body, plain) => `<div class="small"><span class="dv-how${plain ? '' : ' dv-unseen'}">${word}</span> ${body}</div>`;
  const hooks = edges.filter((e) => e.how === 'hook');
  const called = hooks.length ? how('calls hooks', hooks.map((e) => `<span class="nw">${E(e.passes.split(':')[0])} <span class="dv-at">:${E(e.at.split(':').at(-1))}</span></span>`).join(', '), false) : '';
  return called + edges.filter((e) => e.how !== 'hook').map((e) => (e.how !== 'import' ? how('reads or asks', `${E(e.passes)} ${where(e.at)}`, false)
    // A page loading a script or a style sheet brings in no names.
    : e.passes === 'loads it' ? how('loads', where(e.at), true) : how('imports', `${E(e.passes)} ${where(e.at)}`, true))).join('');
}
const grouped = (edges, key) => [...edges.reduce((by, e) => by.set(key(e), [...(by.get(key(e)) ?? []), e]), new Map()).values()];
/** One row for each pair of files. */
const pairRows = (map, edges) => grouped(edges, (e) => `${e.from} ${e.to}`).map((all) => `<div>${fileLink(map, all[0].from)} <span class="dv-arrow">uses</span> ${fileLink(map, all[0].to)}</div>${passing(all)}`);

const shared = (f) => (f.shared ? ` ${badge('warn', 'shared')}` : '');

/** The files of a layer. A module's row says what it adds; other files say how many use them. */
function filesOf(map, files, narrow) {
  if (files.some((f) => f.adds)) {
    const what = (f) => (f.adds?.say ? E(f.adds.say) : '<span class="faint">The list itself.</span>');
    return rowsOr(narrow, ['Module', 'What it adds'], files.map((f) => `<tr><td class="wrap">${fileLink(map, f.path)}${shared(f)}<div class="small">${E(f.job)}</div></td><td class="wrap">${what(f)}</td></tr>`),
      files.map((f) => `<div>${fileLink(map, f.path)}${shared(f)}</div><div class="small">${E(f.job)}</div><div class="small"><b>Adds</b> ${what(f)}</div>`));
  }
  const used = (f) => new Set(f.usedBy.map((e) => e.from)).size;
  return rowsOr(narrow, ['File', 'Its one job', 'Used by'], files.map((f) => `<tr><td>${fileLink(map, f.path)}${shared(f)}</td><td class="wrap">${E(f.job)}</td><td class="num">${used(f)}</td></tr>`),
    files.map((f) => `<div>${fileLink(map, f.path)}${shared(f)}</div><div class="small">${E(f.job)} Used by ${used(f)}.</div>`));
}

/** The short answer first: the parts this one touches and what passes. Every file and hook is one click further. */
function layer(map, l, narrow, ui) {
  const mine = map.files.filter((f) => f.layer === l.id), has = (p) => fileOf(map, p)?.layer === l.id;
  const into = mine.flatMap((f) => f.usedBy).filter((e) => !has(e.from)), all = mine.flatMap((f) => f.uses);
  const out = all.filter((e) => !has(e.to)), inside = all.filter((e) => has(e.to));
  // A long layer shows the files of its own folder and folds those a folder further down.
  const deep = mine.length > 10 ? mine.filter((f) => f.path.split('/').length > 2) : [];
  const more = deep.length ? fold(ui, `dev:${l.id}:more`, `${deep.length} more files`, E([...new Set(deep.map((f) => f.path.slice(0, f.path.lastIndexOf('/'))))].join(', ')), filesOf(map, deep, narrow), false) : '';
  const ties = [...map.pairs.filter((p) => p.from === l.id).map((p) => `<div><span class="dv-arrow">It uses</span> ${layerLink(map, p.to)}</div><div class="small">${E(p.say)}</div>`),
    ...map.pairs.filter((p) => p.to === l.id).map((p) => `<div>${layerLink(map, p.from)} <span class="dv-arrow">uses it</span></div><div class="small">${E(p.say)}</div>`)];
  const part = (name, edges) => (edges.length ? `<h4>${name}</h4>${list(pairRows(map, edges), '')}` : '');
  const every = fold(ui, `dev:${l.id}:all`, 'Every connection', 'file by file, with the line', part('Comes in', into) + part('Goes out', out) + part('Inside this layer', inside), false);
  const hooks = mine.some((f) => f.adds) ? fold(ui, 'dev:hooks', 'Which hooks each module offers', 'how the core asks them',
    list(mine.filter((f) => f.adds).map((f) => `<div>${fileLink(map, f.path)}</div><div class="small">${E(f.adds.hooks.join(', '))}</div>`), ''), false) : '';
  return crumbs([`layer/${l.id}`, l.name]) + head(l.name, l.job)
    + `<div class="stack">${card('Files', filesOf(map, mine.filter((f) => !deep.includes(f)), narrow))}${more}${card('Connects to', list(ties, 'No other layer.'))}${hooks}${every}</div>`;
}

// ---------- 3: a file ----------

/** One row for each file on the other end, with every way the two are connected. */
const ends = (map, edges, key) => grouped(edges, (e) => e[key]).map((all) => `<div>${fileLink(map, all[0][key])}</div>${passing(all)}`);

function file(map, f) {
  const direct = new Set(f.usedBy.filter((e) => e.how === 'import').map((e) => e.from)).size;
  const imported = `${plural(direct, 'file')} import${direct === 1 ? 's' : ''} it`;
  const reach = !f.reach ? 'No source file imports it.' : f.reach > direct ? `${imported}; counting what imports those, ${f.reach} depend on it.` : `${imported}, and nothing imports those.`;
  const l = layerOf(map, f.layer);
  return crumbs([`layer/${f.layer}`, l?.name ?? f.layer], [`file/${f.path}`, f.path]) + head(f.path, f.job) + `<div class="small dv-meta">${plural(f.lines, 'line')} in ${layerLink(map, f.layer)}</div>`
    + `<div class="dv-share">${f.shared ? badge('warn', 'Shared') : badge('quiet', 'Not shared')} <span>${E(f.sharing)}</span></div>`
    + `<div class="stack"><div class="grid halves">${card('It uses', list(ends(map, f.uses, 'to'), 'No other source file.'))}${card('Used by', list(ends(map, f.usedBy, 'from'), 'No source file.'))}</div>`
    + `<div class="grid halves">${card('Rules it keeps', list(arr(f.rules).map((r) => `<div>${E(r.say)} ${line(r.at)}</div>`), 'None of its own.'))}${card('How to extend it', `<p class="dv-say">${E(f.extend)}</p>`)}</div>`
    + `<div class="grid halves">${card('If you change it', `<p class="dv-say">${E(f.breaks)}</p><div class="small">${E(reach)}</div>`)}${card('Tests that use it', f.tests.length ? `<div class="dv-tests">${f.tests.map((t) => `<span class="chip dv-file">${E(t)}</span>`).join('')}</div>` : '<div class="empty">No test names it.</div>')}</div></div>`;
}

// ---------- 4: I want to add... ----------

function adds(map) {
  return crumbs(['add', 'I want to add...']) + head('I want to add...', 'The files to change, in order, and the test to write first.')
    + `<div class="grid thirds">${map.recipes.map((r) => card(link(`add/${r.id}`, r.title), `<p class="dv-say">${E(r.intro)}</p><div class="small">${plural(r.steps.length, 'step')} after the test</div>`)).join('')}</div>`;
}

function recipe(map, r) {
  const step = (s) => `<li><div>${s.files.map((x) => fileLink(map, x)).join(', ')} ${line(s.at)}${s.isNew ? ` ${badge('ready', 'new file')}` : ''}</div><div>${E(s.say)}</div></li>`;
  return crumbs(['add', 'I want to add...'], [`add/${r.id}`, r.title]) + head(r.title, r.intro)
    + `<div class="stack">${card('First, the failing test', `<div><span class="dv-file">${E(r.test.file)}</span></div><p class="dv-say">${E(r.test.say)}</p>`)}${card('Then these files, in order', `<ol class="dv-steps">${r.steps.map(step).join('')}</ol>`)}${card('Last', '<p class="dv-say">Run <code>npm run bundle</code>, then <code>npm run check</code>.</p>')}</div>`;
}

export default function dev(map, open = '', { narrow = false, failed = '', ui = {} } = {}) {
  if (failed) return card('', `<div class="empty">The map could not be read from the source: ${E(failed)}. Reload to try again.</div>`);
  if (!map) return '<div class="empty">Reading the source…</div>';
  const [level, ...rest] = String(open ?? '').split('/'), id = rest.join('/');
  const found = level === 'layer' ? layerOf(map, id) : level === 'file' ? fileOf(map, id) : level === 'add' && id ? map.recipes.find((r) => r.id === id) : null;
  const body = !level ? system(map, narrow, ui) : level === 'add' && !id ? adds(map)
    : found ? (level === 'layer' ? layer(map, found, narrow, ui) : level === 'file' ? file(map, found) : recipe(map, found))
      : crumbs([open, 'Not found']) + card('', `<div class="empty">Not in the map: ${E(open)}</div>`);
  // A map that no longer matches the source says so on every level.
  const stale = map.problems.length ? `<div class="card broken" role="alert"><h2>The map is behind the source</h2>${list(map.problems.map(E), '')}</div>` : '';
  return `<div class="dv">${stale}${body}</div>`;
}
