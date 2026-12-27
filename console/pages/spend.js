import { E, arr, num, isNum, str, money, day, ms, mod, title, card, table, bar, empty, HINT } from '../lib.js';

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

export default function spend(S, ui) {
  const s = mod(S, 'spend'), total = num(s.total), reserved = num(s.reserved), guard = isNum(s.guard) ? num(s.guard) : null;
  const tile = (name, big, note) => card(E(name), `<div class="big num">${E(big)}</div><div class="small">${E(note)}</div>`);
  const tiles = `<div class="grid tiles n4">
${tile('Spent', money(total), latestSpend(S, ui))}
${tile('Guard', money(guard), guard === null ? 'no spending limit set' : 'the spending limit')}
${tile('Reserved', money(reserved), 'held by open plan lines')}
${tile(guard !== null && guard - total - reserved < 0 ? 'Over guard' : 'Left', guard === null ? '—' : money(Math.abs(guard - total - reserved)), guard === null ? 'set a guard to see what is left' : 'guard minus spent and reserved')}</div>`;
  const vendors = [...arr(s.by_vendor)].sort((a, b) => num(b.usd) - num(a.usd)), vmax = Math.max(0.000001, ...vendors.map((v) => num(v.usd)));
  const byVendor = card('By vendor', vendors.length ? vendors.map((v) => `<div class="vrow"><div class="split"><span>${E(v.vendor || 'unnamed')}</span><span class="num">${E(money(v.usd))}</span></div>${bar([[(100 * num(v.usd)) / vmax, 'var(--accent)']])}</div>`).join('') : empty('No vendor yet. Record a cost with', HINT.cost));
  const waves = arr(s.by_wave);
  const byWave = card('By wave', waves.length ? table(['Wave', 'Spent', 'Budget', 'Used'], waves.map((w) => {
    const usd = num(w.usd), budget = isNum(w.budget) ? num(w.budget) : null, over = budget !== null && usd > budget;
    return `<tr><td><b>${E(w.wave ?? 'no wave')}</b></td><td class="num">${E(money(usd))}</td><td class="num">${E(money(budget))}</td><td class="meter">${budget ? bar([[(100 * usd) / budget, over ? 'var(--red)' : 'var(--good)']]) + `<span class="small num${over ? ' t-stop txt' : ''}">${Math.round((100 * usd) / budget)}%${over ? ' over' : ''}</span>` : '<span class="small">no budget</span>'}</td></tr>`;
  })) : empty('No wave has spend yet. Give a wave a budget with', HINT.budgetWave));
  return title('Spend', guard === null ? `${money(total)} spent` : `${money(total)} of ${money(guard)} guard`) + `<div class="stack">${tiles}${card('Cumulative spend', chart(arr(s.series), guard, ui.narrow))}<div class="grid halves">${byVendor}${byWave}</div></div>`;
}
