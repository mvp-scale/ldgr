import { E, arr, num, isNum, str, short, money, count, costOf, PRICE, day, ms, mod, budget, tasksOf, taskLink, title, card, table, bar, empty, fold, folding, CLOSED_SHOWN, HINT, tells, aside } from '../lib.js';

/** Words for the latest day of spend, from the series, so the label can never claim a window it did not measure. */
export function latestSpend(S, ui) {
  const s = mod(S, 'spend');
  const series = [...arr(s.series)].sort((a, b) => str(a.date).localeCompare(str(b.date)));
  const last = series[series.length - 1];
  if (isNum(s.day)) return `${money(s.day)} today`;
  if (!last) return 'nothing spent yet';
  return str(last.date).slice(0, 10) === day(new Date(ui.now).toISOString()) ? `${money(last.usd)} today` : `${money(last.usd)} on ${str(last.date).slice(0, 10)}`;
}

function chart(series, guard, narrow) {
  const pts = series.map((r) => ({ t: ms(r.date), date: str(r.date).slice(0, 10), usd: num(r.usd), cum: num(r.cum) })).filter((r) => r.t !== null).sort((a, b) => a.t - b.t);
  if (!pts.length) return empty('No spend recorded yet. Record a cost with', HINT.cost);
  const W = narrow ? 380 : 1000, H = narrow ? 210 : 240, L = 58, R = 20, T = 16, B = 30;
  const t0 = pts[0].t, t1 = pts[pts.length - 1].t, max = Math.max(guard ?? 0, ...pts.map((r) => r.cum), 0.01) * 1.08;
  const X = (t) => (t1 === t0 ? (L + W - R) / 2 : L + ((W - L - R) * (t - t0)) / (t1 - t0)), Y = (v) => H - B - ((H - T - B) * v) / max;
  const line = pts.map((r) => `${X(r.t).toFixed(1)},${Y(r.cum).toFixed(1)}`).join(' ');
  const grid = [0, 0.5, 1].map((f) => { const v = (max / 1.08) * f; return `<line class="grid" x1="${L}" x2="${W - R}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}"/><text x="${L - 8}" y="${(Y(v) + 4).toFixed(1)}" text-anchor="end">${E(money(v))}</text>`; }).join('');
  const guardLine = guard === null ? '' : `<line x1="${L}" x2="${W - R}" y1="${Y(guard).toFixed(1)}" y2="${Y(guard).toFixed(1)}" stroke="var(--amber)" stroke-width="1.5" stroke-dasharray="5 4"/><text x="${W - R}" y="${(Y(guard) - 6).toFixed(1)}" text-anchor="end">guard ${E(money(guard))}</text>`;
  const dots = pts.map((r) => `<g class="pt"><circle class="hit" cx="${X(r.t).toFixed(1)}" cy="${Y(r.cum).toFixed(1)}" r="12"/><circle cx="${X(r.t).toFixed(1)}" cy="${Y(r.cum).toFixed(1)}" r="4" fill="var(--accent)"/><title>${E(r.date)} · ${E(money(r.usd))} that day · ${E(money(r.cum))} in total</title></g>`).join('');
  return `<div class="xscroll"><svg class="chart" viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Cumulative spend by day">${grid}${guardLine}<polyline points="${line}" fill="none" stroke="var(--accent)" stroke-width="2" stroke-linejoin="round"/>${dots}<text x="${L}" y="${H - 8}">${E(pts[0].date)}</text>${t1 !== t0 ? `<text x="${W - R}" y="${H - 8}" text-anchor="end">${E(pts[pts.length - 1].date)}</text>` : ''}</svg></div>`;
}

/** How many tasks with no cost are named before the rest are counted. */
const NAMED = 20;
/** With more tasks than this, the list by task starts folded. */
const TASKS_SHOWN = 10;
/** What was spent, grouped one way: its tokens and its cost, each "unknown" where nobody said. */
const grouped = (first, rows, name) => (rows.length ? table([first, 'Tokens', 'Cost'], rows.map((r) => `<tr><td>${name(str(r.name))}</td><td class="num">${E(count(r.tokens))}</td><td class="num">${E(costOf(r.usd))}</td></tr>`))
  : empty('Nothing recorded yet. Record a cost with', HINT.cost));

export default function spend(S, ui) {
  const s = mod(S, 'spend'), { spent, uncosted, reserved, guard, left, says } = budget(S);
  const tile = (name, big, note, what) => card(E(name), `<div class="big num"${tells(what)}>${E(big)}</div><div class="small">${E(note)}</div>${aside(what)}`);
  const tiles = `<div class="grid tiles n4">
${tile('Spent', spent, [spent === 'unknown' ? '' : latestSpend(S, ui), uncosted].filter(Boolean).join(' · '), says.total)}
${tile('Guard', money(guard), guard === null ? 'no spending limit set' : 'the spending limit', says.guard)}
${tile('Reserved', money(reserved), 'held by open plan lines', says.reserved)}
${tile(left < 0 ? 'Over guard' : 'Left', left === null ? '—' : money(Math.abs(left)), left === null ? 'set a guard to see what is left' : uncosted ? 'guard minus recorded costs and reserved' : 'guard minus spent and reserved', says.left)}</div>`;
  const vendors = [...arr(s.by_vendor)].sort((a, b) => num(b.usd) - num(a.usd)), vmax = Math.max(0.000001, ...vendors.map((v) => num(v.usd)));
  const byVendor = card('By vendor', vendors.length ? vendors.map((v) => `<div class="vrow"><div class="split"><span>${E(v.vendor || 'unnamed')}</span><span class="num">${E(money(v.usd))}</span></div>${bar([[(100 * num(v.usd)) / vmax, 'var(--accent)']])}</div>`).join('') : empty('No vendor yet. Record a cost with', HINT.cost));
  const waves = arr(s.by_wave);
  const waveTable = (rows) => table(['Wave', 'Spent', 'Budget', 'Used'], rows.map((w) => {
    const used = isNum(w.used) ? num(w.used) : null, over = w.over === true;
    return `<tr><td><b>${E(w.wave ?? 'no wave')}</b></td><td class="num">${E(w.usd === null ? 'unknown' : money(num(w.usd)))}</td><td class="num">${E(money(w.budget))}</td><td class="meter"${used === null ? '' : tells(says.used)}>${used === null ? `<span class="small">${isNum(w.budget) ? 'unknown' : 'no budget'}</span>` : `${bar([[used, over ? 'var(--red)' : 'var(--good)']])}<span class="small num${over ? ' t-stop txt' : ''}">${used}%${over ? ' over' : ''}</span>`}</td></tr>`;
  }));
  // Many closed waves are folded under the ones still in work, with how many there are.
  const shut = new Set(arr(S.waves).filter((w) => w.status === 'closed').map((w) => w.id));
  const closed = waves.filter((w) => shut.has(w.wave)), many = closed.length > CLOSED_SHOWN;
  const byWave = card('By wave', waves.length ? waveTable(many ? waves.filter((w) => !shut.has(w.wave)) : waves)
    + (many ? `<div class="fold">${folding(ui, 'spend.closed', 'h4', 'Closed waves', String(closed.length), waveTable(closed), false)}</div>` : '') + aside(says.used)
    : empty('No wave has spend yet. Give a wave a budget with', HINT.budgetWave));
  const byModel = card('By model', grouped('Model', arr(s.by_model), (n) => E(n)));
  const byPrice = card('By batch or real time', grouped('Price', arr(s.by_price), (n) => E(PRICE[n] ?? n)));
  const titles = new Map(tasksOf(S).map((t) => [str(t.id), str(t.title)]));
  const rows = arr(s.by_task);
  const byTask = fold(ui, 'spend.tasks', 'By task', String(rows.length), grouped('Task', rows, (n) => (titles.has(n) ? `<b>${taskLink(S, n)}</b> ${E(short(titles.get(n), 60))}` : E(n === 'unknown' ? 'no task' : n))), rows.length <= TASKS_SHOWN);
  // Those left out of the sum are named, the first of them where there are many.
  const none = arr(s.uncosted_tasks), named = none.slice(0, NAMED).map((id) => taskLink(S, id)).join(', ');
  const note = uncosted ? `<div class="small foot-note">${E(uncosted)}: unknown, not $0.${named ? ` No recorded cost: ${named}${none.length > NAMED ? ` and ${none.length - NAMED} more` : ''}` : ''}</div>` : '';
  const sub = spent === 'unknown' ? `spent unknown${guard === null ? '' : `, guard ${money(guard)}`}` : guard === null ? `${spent} spent` : `${spent} of ${money(guard)} guard`;
  return title('Spend', sub) + `<div class="stack">${tiles}${card('Cumulative spend', chart(arr(s.series), guard, ui.narrow))}<div class="grid halves">${byVendor}${byWave}</div><div class="grid halves">${byModel}${byPrice}</div>${byTask}${note}</div>`;
}
