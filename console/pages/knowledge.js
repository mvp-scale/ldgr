// The two knowledge pages: lessons and assumptions.
import { E, arr, num, ago, stamp, mod, title, card, table, empty, plural, HINT } from '../lib.js';

const newest = (list) => [...arr(list)].sort((a, b) => Number(!!a.superseded) - Number(!!b.superseded) || String(b.ts ?? '').localeCompare(String(a.ts ?? '')));

export function lessons(S, ui) {
  const k = mod(S, 'knowledge'), list = newest(k.lessons), patterns = [...arr(k.patterns)].sort((a, b) => num(b.count) - num(a.count));
  const pat = patterns.length ? card(`Patterns · ${patterns.length}`, table(['Pattern', 'Lessons', 'Latest'], patterns.map((p) => {
    const mine = list.filter((l) => l.pattern === p.pattern);
    return `<tr><td><span class="chip">${E(p.pattern)}</span></td><td class="num">${num(p.count)}${mine.length ? ' · ' + mine.map((l) => E(l.id)).join(', ') : ''}</td><td class="wrap">${mine[0] ? E(mine[0].text) : '—'}</td></tr>`;
  }))) : '';
  const cards = list.map((l) => `<div class="card lesson${l.superseded ? ' superseded' : ''}"><div class="small">${E(l.id)}${l.scope ? ' · ' + E(l.scope) : ''}${l.pattern ? ` · <span class="chip">${E(l.pattern)}</span>` : ''} · <span title="${E(stamp(l.ts))}">${E(ago(l.ts, ui.now))}</span>${l.superseded ? ' · superseded' : ''}</div><div class="body">${E(l.text)}</div></div>`).join('');
  return title('Lessons', list.length ? `${plural(list.length, 'lesson')} · newest first` : '')
    + `<div class="stack">${pat}${list.length ? `<div class="grid thirds">${cards}</div>` : card('', empty('No lessons yet. Record one with', HINT.lesson))}</div>`;
}

export function assumptions(S, ui) {
  const list = newest(mod(S, 'knowledge').assumptions);
  const held = list.filter((a) => !a.superseded).length;
  const rows = list.map((a) => `<tr class="${a.superseded ? 'superseded' : ''}"><td><b>${E(a.id)}</b>${a.superseded ? '<div class="small">superseded</div>' : ''}</td><td class="wrap">${E(a.text)}</td><td class="small">${E(a.scope ?? '')}</td><td class="small nw" title="${E(stamp(a.ts))}">${E(ago(a.ts, ui.now))}</td></tr>`);
  return title('Assumptions', list.length ? `${held} held · what the results depend on` : '')
    + card('', rows.length ? table(['ID', 'Assumption', 'Scope', 'When'], rows) : empty('No assumptions recorded yet. Record one with', HINT.assumption));
}
