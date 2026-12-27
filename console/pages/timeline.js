import { E, arr, num, str, short, money, isNum, ago, stamp, ms, on, mod, tasksOf, taskHref, taskLink, title, card, fold, plural, table, badge, empty, HINT } from '../lib.js';

const TONE = { running: 'live', done: 'good', failed: 'stop', stopped: 'warn' };

/** Waves, their tasks and the runs on one time axis. Idle gaps longer than two hours are compressed. */
function gantt(S, ui) {
  const open = new Set(arr(ui.tlOpen)), built = ms(S.built) ?? ui.now, rows = [];
  const span = (t) => {
    const h = arr(t.history).map((x) => ms(x.ts)).filter((x) => x !== null).sort((a, b) => a - b);
    const start = h[0] ?? ms(t.last);
    const end = t.status === 'passed' ? (ms(t.verdict?.ts) ?? ms(t.last)) : built;
    return start === null ? null : [start, Math.max(start, end ?? start)];
  };
  // Colour says how it stands. Groups start folded, so the first look is the waves and nothing else.
  const COLOR = { passed: 'var(--good)', in_progress: 'var(--accent)', awaiting: 'var(--q3)', needs: 'var(--amber)' };
  const begun = (t) => num(t.attempts) > 0;            // failed and being tried again is work in hand, not work not started
  const color = (t) => COLOR[t.lane] ?? (t.lane === 'open' && begun(t) ? COLOR.in_progress : 'var(--idle)');
  const group = (id, name, note, items, tint, tip) => {
    if (!items.length) return;
    const exp = open.has(id);
    rows.push({ label: name, note, wave: id, exp, start: Math.min(...items.map((x) => x.start)), end: Math.max(...items.map((x) => x.end)), color: tint, tip });
    if (exp) rows.push(...items);
  };
  const line = (t) => { const s = span(t); return s && { label: `${str(t.id)} ${str(t.title)}`, start: s[0], end: s[1], color: color(t), href: taskHref(t.id), thin: true, tip: `${str(t.id)} · ${str(t.label)}` }; };
  for (const w of arr(S.waves)) {
    const ts = tasksOf(S).filter((t) => arr(w.tasks).includes(t.id));
    const tint = w.status === 'closed' ? COLOR.passed : ts.some((t) => t.lane === 'needs') ? COLOR.needs : ts.some((t) => ['in_progress', 'awaiting', 'passed'].includes(t.lane)) ? COLOR.in_progress : 'var(--idle)';
    group(w.id, `${str(w.id)} ${str(w.title)}`, `${num(w.passed)} of ${ts.length}`, ts.map(line).filter(Boolean), tint, str(w.goal || w.title));
  }
  const loose = tasksOf(S).filter((x) => !arr(S.waves).some((w) => arr(w.tasks).includes(x.id)));
  group('~none', 'Not in a wave', plural(loose.length, 'task'), loose.map(line).filter(Boolean), 'var(--idle)', 'Tasks filed outside any wave');
  const r = mod(S, 'runs'), runs = [];
  for (const x of [...arr(r.recent), ...arr(r.running)].filter((v, i, a) => a.findIndex((o) => o.id === v.id) === i)) {
    const live = arr(r.running).find((o) => o.id === x.id);
    const start = ms(x.started ?? live?.started);
    if (start === null) continue;
    const bad = x.state === 'failed' || live?.late;
    runs.push({ label: `${str(x.id)} ${str(x.what)}`, start, end: Math.max(start, ms(x.ended) ?? built), color: bad ? 'var(--red)' : live ? COLOR.in_progress : COLOR.passed, bad, thin: true, href: x.task && tasksOf(S).some((t) => t.id === x.task) ? taskHref(x.task) : '', tip: `${str(x.id)} · ${live?.late ? 'late' : str(x.state ?? 'running')}` });
  }
  const badRuns = runs.filter((x) => x.bad).length;
  group('~runs', 'Runs', badRuns ? plural(badRuns, 'problem') : plural(runs.length, 'run'), runs, badRuns ? 'var(--red)' : 'var(--idle)', 'Work that runs elsewhere');
  if (!rows.length) return empty('No timeline yet. It draws from tasks and runs; record a run with', HINT.run);

  const iv = rows.map((x) => [x.start, Math.max(x.end, x.start + 60000)]).sort((a, b) => a[0] - b[0]);
  const merged = [];
  for (const [s, e] of iv) { const l = merged[merged.length - 1]; if (l && s <= l[1] + 2 * 3600e3) l[1] = Math.max(l[1], e); else merged.push([s, e]); }
  if (merged.length > 9) { while (merged.length > 9) { let k = 1; for (let i = 2; i < merged.length; i++) if (merged[i][0] - merged[i - 1][1] < merged[k][0] - merged[k - 1][1]) k = i; merged.splice(k - 1, 2, [merged[k - 1][0], merged[k][1]]); } }
  // a phone gets a narrower drawing with shorter names, so the text stays readable without scrolling sideways
  const W = ui.narrow ? 440 : 1000, labelW = ui.narrow ? 170 : 330, gapW = ui.narrow ? 14 : 26, padR = ui.narrow ? 74 : 110, active = Math.max(1, merged.reduce((a, [s, e]) => a + (e - s), 0));
  const avail = W - labelW - padR - gapW * (merged.length - 1), minW = Math.min(90, avail / merged.length);
  const segW = merged.map(([s, e]) => minW + ((avail - minW * merged.length) * (e - s)) / active);
  const X = (t) => { let x = labelW; for (let i = 0; i < merged.length; i++) { const [s, e] = merged[i]; if (t <= e) return x + (segW[i] * Math.max(0, t - s)) / Math.max(1, e - s); x += segW[i] + gapW; } return W - padR; };
  const rowH = 30, top = 40, H = top + rows.length * rowH + 30;
  let svg = `<svg class="gantt" viewBox="0 0 ${W} ${H}" width="100%" role="group" aria-label="Project timeline">`;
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
    const label = `<text class="lab${row.thin ? ' thin' : ''}" x="${row.thin ? 34 : 20}" y="${y + rowH / 2 + 4}">${E(short(row.label, ui.narrow ? 19 : 42))}</text>${row.thin ? '' : `<path class="tw-chev" d="${row.exp ? `M4 ${y + 13}l4 4 4-4` : `M6 ${y + 11}l4 4-4 4`}"/>`}`;
    const shape = `<rect class="bar" x="${x1.toFixed(1)}" y="${y + (rowH - h) / 2}" width="${(x2 - x1).toFixed(1)}" height="${h}" rx="4" fill="${row.color}"><title>${E(row.tip)}\n${E(stamp(new Date(row.start).toISOString()))}</title></rect>`;
    if (row.wave !== undefined) svg += `<g class="hot" tabindex="0" role="button" aria-expanded="${row.exp}" data-act="timeline" data-id="${E(row.wave)}" data-open="${row.exp}">${label}${shape}</g>`;
    else svg += row.href ? `<a href="${E(row.href)}">${label}${shape}</a>` : label + shape;
    if (row.note) svg += `<text x="${W - padR + 10}" y="${y + rowH / 2 + 4}">${E(row.note)}</text>`;
  });
  const now = X(built);
  svg += `<line class="today" x1="${now.toFixed(1)}" y1="24" x2="${now.toFixed(1)}" y2="${H - 24}"/><rect x="${(now - 22).toFixed(1)}" y="${H - 24}" width="44" height="16" rx="4" fill="var(--ink2)"/><text x="${now.toFixed(1)}" y="${H - 12}" text-anchor="middle" class="now">Now</text>`;
  const first = merged[0][0], byDay = new Map();
  arr(S.decisions).forEach((d) => { const t = ms(d.ts); if (t !== null && t >= first) { const k = str(d.ts).slice(0, 10); byDay.set(k, [...(byDay.get(k) ?? []), d]); } });
  for (const ds of byDay.values()) svg += `<path d="M${X(ms(ds[0].ts)).toFixed(1)} 26 l5 5 l-5 5 l-5 -5z" fill="var(--ink)"><title>${E(ds.length === 1 ? 'decision ' + str(ds[0].id) : `${ds.length} decisions: ${ds.slice(0, 5).map((d) => str(d.id)).join(', ')}`)}</title></path>`;
  return `<div class="xscroll">${svg}</svg></div><div class="legend"><span><i style="background:var(--good)"></i>Passed</span><span><i style="background:var(--accent)"></i>In progress</span><span><i style="background:var(--q3)"></i>Awaiting verdict</span><span><i style="background:var(--amber)"></i>Needs you</span><span><i style="background:var(--idle)"></i>Not started</span><span><i style="background:var(--red)"></i>Late or failed run</span><span>◆ Decision</span></div>`;
}

export default function timeline(S, ui) {
  const r = mod(S, 'runs'), running = arr(r.running), recent = arr(r.recent), spend = on(S, 'spend');
  const live = running.map((x) => `<tr><td>${x.late ? badge('stop', 'late') : badge('live', 'running')}</td><td><b>${E(x.id)}</b></td><td class="wrap">${E(x.what ?? '')}</td><td>${E(x.where ?? '—')}</td><td>${x.task ? taskLink(S, x.task) : '—'}</td><td class="num nw" title="${E(stamp(x.started))}">${E(ago(x.started, ui.now))}</td><td class="num nw" title="${E(stamp(x.est_end))}">${E(ago(x.est_end, ui.now))}</td><td class="wrap">${x.collect ? `<code>${E(x.collect)}</code>` : '—'}</td></tr>`);
  const done = recent.map((x) => `<tr><td>${badge(TONE[x.state] ?? 'quiet', x.state ?? 'unknown')}</td><td><b>${E(x.id)}</b></td><td class="wrap">${E(x.what ?? '')}</td><td>${E(x.where ?? '—')}</td><td>${x.task ? taskLink(S, x.task) : '—'}</td><td class="num nw" title="${E(stamp(x.started))}">${E(ago(x.started, ui.now))}</td><td class="num nw" title="${E(stamp(x.ended))}">${E(ago(x.ended, ui.now))}</td>${spend ? `<td class="num">${isNum(x.usd) ? E(money(x.usd)) : '—'}</td>` : ''}</tr>`);
  const late = running.filter((x) => x.late).length;
  return title('Timeline', 'Open a wave to see its tasks')
    + `<div class="stack">${card('', gantt(S, ui))}${fold(ui, 'tl.now', 'Running now', running.length ? `${running.length} running${late ? `, <span class="txt t-stop">${late} late</span>` : ''}` : 'nothing', live.length ? table(['State', 'Run', 'What', 'Where', 'Task', 'Started', 'Est. end', 'Collect with'], live) + '<div class="small foot-note">The collect command is shown to copy. The console never runs it.</div>' : empty('Nothing is running. Record a run with', HINT.run))}${fold(ui, 'tl.done', 'Finished runs', plural(recent.length, 'run'), done.length ? table(['State', 'Run', 'What', 'Where', 'Task', 'Started', 'Ended', ...(spend ? ['Cost'] : [])], done) : empty('No finished run yet. Close one with', HINT.run), !recent.length)}</div>`;
}
