import { E, arr, obj, num, isNum, str, short, stamp, ms, dur, money, count, on, mod, tasksOf, taskHref, controls, card, table, plural, empty, HINT, CLOSED_SHOWN, sentences, aside, tells, tally, switcher, picker, chosen } from '../lib.js';
import waves, { waveOptions, shows } from './waves.js';

/** A lane's colour; a lane with none is grey. The names come from the one list of lanes. */
const SWATCH = { passed: 'var(--good)', in_progress: 'var(--wip)', awaiting: 'var(--q3)', needs: 'var(--amber)' };
const key = (colour, name) => `<span><i style="background:${colour}"></i>${E(name)}</span>`;

/** How wide the drawing is, in pixels: the room there is, or a usual width where none was measured. */
const across = ({ narrow, room }) => Math.max(narrow ? 300 : 640, room || (narrow ? 440 : 1000));
/** A row's name as the list writes it: the id bold, the rest plain, cut to fit before the bars. */
const named = ({ label, thin }, narrow) => E(short(label, narrow ? (thin ? 16 : 19) : 42)).replace(/^[A-Z]\d+/, '<tspan class="id">$&</tspan>');

/** Waves, their tasks and the runs on one time axis. Idle gaps longer than two hours are compressed. */
function gantt(S, ui, filter) {
  const open = new Set(arr(ui.tlOpen)), built = ms(S.built) ?? ui.now, rows = [];
  const work = tasksOf(S).filter((t) => t.status !== 'dropped');      // dropped work is not waiting to be started
  const span = (t) => {
    const h = arr(t.history).map((x) => ms(x.ts)).filter((x) => x !== null).sort((a, b) => a - b);
    const start = h[0] ?? ms(t.last);
    const end = t.status === 'passed' ? (ms(t.verdict?.ts) ?? ms(t.last)) : built;
    return start === null ? null : [start, Math.max(start, end ?? start)];
  };
  // Colour says how it stands. Groups start folded, so the first look is the waves and nothing else.
  const COLOR = { ...SWATCH, in_progress: 'url(#wip)' };     // inside the drawing the stripes are its own pattern
  const begun = (t) => num(t.attempts) > 0;            // failed and being tried again is work in hand, not work not started
  const color = (t) => COLOR[t.lane] ?? (t.lane === 'open' && begun(t) ? COLOR.in_progress : 'var(--idle)');
  const span2 = (items) => ({ start: Math.min(...items.map((x) => x.start)), end: Math.max(...items.map((x) => x.end)) });
  const group = (id, name, note, items, tint, tip, says = '', into = rows) => {
    if (!items.length) return;
    const exp = open.has(id);
    into.push({ label: name, note, says, wave: id, exp, ...span2(items), color: tint, tip });
    if (exp) into.push(...items);
  };
  const line = (t) => { const s = span(t); return s && { label: `${str(t.id)} ${str(t.title)}`, start: s[0], end: s[1], color: color(t), href: taskHref(t.id), thin: true, tip: `${str(t.id)} · ${str(t.label)}` }; };
  // Many closed waves are one row, which opens to the waves themselves.
  const shut = arr(S.waves).filter((w) => w.status === 'closed'), many = shut.length > CLOSED_SHOWN && filter === 'all', inside = [];
  for (const w of arr(S.waves).filter((x) => shows(filter, x))) {
    const ts = work.filter((t) => arr(w.tasks).includes(t.id));
    const tint = w.status === 'closed' ? COLOR.passed : ts.some((t) => t.lane === 'needs') ? COLOR.needs : ts.some((t) => ['in_progress', 'awaiting', 'passed'].includes(t.lane)) ? COLOR.in_progress : 'var(--idle)';
    group(w.id, `${str(w.id)} ${str(w.title)}`, `${tally(S, 'waves', w.id).passed} of ${tally(S, 'waves', w.id).total}`, ts.map(line).filter(Boolean), tint, str(w.goal || w.title), tally(S, 'waves', w.id).says, many && w.status === 'closed' ? inside : rows);
  }
  if (inside.length) group('~closed', 'Closed waves', plural(shut.length, 'wave'), inside.map((r) => (r.wave ? { ...r, within: true } : r)), COLOR.passed, 'Waves closed by a ceremony');
  if (filter !== 'all' && !rows.length) return '<div class="empty">No wave matches this filter.</div>';
  // What is in no wave, and the runs, belong to the whole picture.
  const loose = work.filter((x) => !arr(S.waves).some((w) => arr(w.tasks).includes(x.id)));
  if (filter === 'all') group('~none', 'Not in a wave', plural(tally(S, 'waves', '~none').total, 'task'), loose.map(line).filter(Boolean), 'var(--idle)', 'Tasks filed outside any wave', sentences(obj(S.counts).says, 'total'));
  const r = mod(S, 'runs'), runs = [];
  for (const x of [...arr(r.recent), ...arr(r.running)].filter((v, i, a) => a.findIndex((o) => o.id === v.id) === i)) {
    const live = arr(r.running).find((o) => o.id === x.id);
    const start = ms(x.started ?? live?.started);
    if (start === null) continue;
    const bad = x.state === 'failed' || live?.late;
    runs.push({ label: `${str(x.id)} ${str(x.what)}`, start, end: Math.max(start, ms(x.ended) ?? built), color: bad ? 'var(--red)' : live ? COLOR.in_progress : COLOR.passed, bad, thin: true, href: x.task && tasksOf(S).some((t) => t.id === x.task) ? taskHref(x.task) : '', tip: `${str(x.id)} · ${live?.late ? 'late' : str(x.state ?? 'running')}` });
  }
  const badRuns = runs.filter((x) => x.bad).length;
  if (filter === 'all') group('~runs', 'Runs', badRuns ? plural(badRuns, 'problem') : plural(runs.length, 'run'), runs, badRuns ? 'var(--red)' : 'var(--idle)', 'Work that runs elsewhere');
  if (!rows.length) return on(S, 'runs') ? empty('No timeline yet. It draws from tasks and runs; record a run with', HINT.run) : empty('No timeline yet. It draws from tasks; file one with', HINT.task);

  const iv = rows.map((x) => [x.start, Math.max(x.end, x.start + 60000)]).sort((a, b) => a[0] - b[0]);
  const merged = [];
  for (const [s, e] of iv) { const l = merged[merged.length - 1]; if (l && s <= l[1] + 2 * 3600e3) l[1] = Math.max(l[1], e); else merged.push([s, e]); }
  if (merged.length > 9) { while (merged.length > 9) { let k = 1; for (let i = 2; i < merged.length; i++) if (merged[i][0] - merged[i - 1][1] < merged[k][0] - merged[k - 1][1]) k = i; merged.splice(k - 1, 2, [merged[k - 1][0], merged[k][1]]); } }
  // Drawn at the width there is, one unit to a pixel, so its text is the size of the page's. A phone gets shorter names.
  const W = across(ui), labelW = ui.narrow ? 160 : 330, gapW = ui.narrow ? 14 : 26, padR = ui.narrow ? 74 : 110, active = Math.max(1, merged.reduce((a, [s, e]) => a + (e - s), 0));
  const avail = W - labelW - padR - gapW * (merged.length - 1), minW = Math.min(90, avail / merged.length);
  const segW = merged.map(([s, e]) => minW + ((avail - minW * merged.length) * (e - s)) / active);
  const X = (t) => { let x = labelW; for (let i = 0; i < merged.length; i++) { const [s, e] = merged[i]; if (t <= e) return x + (segW[i] * Math.max(0, t - s)) / Math.max(1, e - s); x += segW[i] + gapW; } return W - padR; };
  const rowH = 26, top = 36, H = top + rows.length * rowH + 30;
  let svg = `<svg class="gantt" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="group" aria-label="Project timeline">`;
  let x = labelW;
  merged.forEach(([s], i) => {
    const w = segW[i];
    if (w >= (ui.narrow ? 45 : 80)) svg += `<text x="${(x + 2).toFixed(1)}" y="18">${E(new Date(s).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }))}</text>`;
    svg += `<line class="grid" x1="${x.toFixed(1)}" y1="24" x2="${x.toFixed(1)}" y2="${H - 24}"/>`;
    x += w;
    if (i < merged.length - 1) { svg += `<rect class="gap" x="${(x + 3).toFixed(1)}" y="24" width="${gapW - 6}" height="${H - 48}" rx="4"/><text x="${(x + gapW / 2).toFixed(1)}" y="${H - 10}" text-anchor="middle">⋯</text>`; x += gapW; }
  });
  rows.forEach((row, i) => {
    const y = top + i * rowH, x1 = X(row.start), x2 = Math.max(x1 + 6, X(row.end)), h = row.thin ? 8 : 12;
    const label = `<text class="lab${row.thin ? ' thin' : ''}" x="${row.thin ? 34 : row.within ? 32 : 20}" y="${y + rowH / 2 + 4}">${named(row, ui.narrow)}</text>${row.thin ? '' : `<path class="tw-chev" transform="translate(${row.within ? 12 : 0} 0)" d="${row.exp ? `M4 ${y + 11}l4 4 4-4` : `M6 ${y + 9}l4 4-4 4`}"/>`}`;
    const shape = `<rect class="bar" x="${x1.toFixed(1)}" y="${y + (rowH - h) / 2}" width="${(x2 - x1).toFixed(1)}" height="${h}" rx="4" fill="${row.color}"><title>${E(row.tip)}\n${E(stamp(new Date(row.start).toISOString()))}</title></rect>`;
    if (row.wave !== undefined) svg += `<g class="hot" tabindex="0" role="button" aria-expanded="${row.exp}" data-act="timeline" data-id="${E(row.wave)}" data-open="${row.exp}">${label}${shape}</g>`;
    else svg += row.href ? `<a href="${E(row.href)}">${label}${shape}</a>` : label + shape;
    if (row.note) svg += `<text x="${W - padR + 10}" y="${y + rowH / 2 + 4}">${row.says ? `<title>${E(row.says)}</title>` : ''}${E(row.note)}</text>`;
  });
  const now = X(built);
  svg += `<line class="today" x1="${now.toFixed(1)}" y1="24" x2="${now.toFixed(1)}" y2="${H - 24}"/><rect x="${(now - 22).toFixed(1)}" y="${H - 24}" width="44" height="16" rx="4" fill="var(--ink2)"/><text x="${now.toFixed(1)}" y="${H - 12}" text-anchor="middle" class="now">Now</text>`;
  const first = merged[0][0], byDay = new Map();
  arr(S.decisions).forEach((d) => { const t = ms(d.ts); if (t !== null && t >= first) { const k = str(d.ts).slice(0, 10); byDay.set(k, [...(byDay.get(k) ?? []), d]); } });
  for (const ds of byDay.values()) svg += `<path d="M${X(ms(ds[0].ts)).toFixed(1)} 26 l5 5 l-5 5 l-5 -5z" fill="var(--ink)"><title>${E(ds.length === 1 ? 'decision ' + str(ds[0].id) : `${ds.length} decisions: ${ds.slice(0, 5).map((d) => str(d.id)).join(', ')}`)}</title></path>`;
  return `<div class="xscroll">${svg}</svg></div>${aside(rows.find((x) => x.says)?.says)}<div class="legend">${arr(S.lanes).map((l) => key(SWATCH[l.id] ?? 'var(--idle)', l.title)).join('')}${key('var(--red)', 'Late or failed run')}<span>◆ Decision</span></div>`;
}

/** Tasks and steps left, by phase and area as the view counted them. An area nothing was filed for is not planned. */
function remaining(S) {
  const left = obj(S.left), tasks = obj(left.tasks), steps = obj(left.steps);
  if (!left.tasks) return '';
  const cells = (x) => { const t = obj(x.tasks), s = obj(x.steps); return num(t.left) + num(t.passed)
    ? `<td class="num">${num(t.left)}</td><td class="num">${num(t.passed)}</td><td class="num">${num(s.open)}</td>` : '<td colspan="3" class="small">not planned</td>'; };
  const some = (x) => num(obj(obj(x).tasks).left) + num(obj(obj(x).tasks).passed) > 0;
  const rows = arr(left.phases).flatMap((p) => [`<tr class="phase"><td>${E(p.name)}</td>${cells(p)}</tr>`, ...arr(p.areas).map((a) => `<tr><td class="area">${E(a.name)}</td>${cells(a)}</tr>`),
    ...(some(p.loose) ? [`<tr><td class="area">No area yet</td>${cells(p.loose)}</tr>`] : [])]);
  if (rows.length && some(left.adrift)) rows.push(`<tr class="phase"><td>In no area</td>${cells(left.adrift)}</tr>`);
  const says = sentences(obj(S.counts).says, 'passed', 'total');
  return card('What is left', `<div class="small"${tells(says)}>${plural(num(tasks.passed), 'task')} passed, ${num(tasks.left)} left · ${plural(num(steps.closed), 'step')} closed, ${num(steps.open)} open</div>`
    + (rows.length ? `<div class="left">${table(['Phase and area', 'Tasks left', 'Passed', 'Steps open'], rows)}</div>` : ''));
}

/** Each figure of a finished task, as recorded: the middle value and how many tasks it is read from. */
const RECORDS = [['attempts', 'Attempts', String], ['seconds', 'Time', (s) => (s < 60 ? 'under 1m' : dur(s))], ['tokens', 'Tokens', count], ['usd', 'Cost', money, 'spend']];
function typical(S) {
  const t = obj(obj(S.left).typical), of = num(t.of);
  if (!obj(S.left).typical) return '';
  if (!of) return card('Typical finished task', '<div class="empty">No task has passed yet, so there is no past record.</div>');
  const one = ([id, name, show, module]) => {
    if (module && !on(S, module)) return '';
    const x = obj(t[id]), says = str(obj(t.says)[id]);
    return `<div${tells(says)}><h4>${name}</h4><div class="big num">${isNum(x.mid) ? E(show(x.mid)) : 'unknown'}</div>${num(x.n) < of ? `<div class="small">${num(x.n)} of ${of} recorded</div>` : ''}${aside(says)}</div>`;
  };
  return card('Typical finished task', `<div class="grid tiles n4 records">${RECORDS.map(one).join('')}</div>`);
}

/** What is left, and when. The waves are drawn on a time axis or listed; what is under them is the same either way. */
export default function timeline(S, ui) {
  const options = waveOptions(S), filter = chosen('timeline', ui, options);
  return controls(options.length ? plural(options.find(([id]) => id === filter)[2], 'wave') : '', picker('timeline', ui, 'Show waves', options), switcher('timeline', ui))
    + `<div class="stack">${ui.view === 'list' ? waves(S, ui, filter) : card('', gantt(S, ui, filter))}${remaining(S)}${typical(S)}</div>`;
}
