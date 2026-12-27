import { E, arr, short, ago, stamp, title, card, table, empty, evidenceList, plural, HINT } from '../lib.js';

export default function decisions(S, ui) {
  const list = [...arr(S.decisions)].sort((a, b) => String(b.ts ?? '').localeCompare(String(a.ts ?? '')));
  const rows = list.map((d) => {
    const ev = evidenceList(d.evidence).join(', ');
    return `<tr class="${d.superseded ? 'superseded' : ''}"><td><b>${E(d.id)}</b>${d.superseded ? '<div class="small">superseded</div>' : ''}</td><td class="wrap">${E(d.text)}${arr(d.areas).length ? `<div class="small">for ${E(arr(d.areas).map((a) => (a === 'all' ? 'every task' : a)).join(', '))}</div>` : ''}</td><td class="small">${d.rule ? `${E(d.rule)}${d.mode ? ` → <b>${E(d.mode)}</b>` : ''}` : '—'}</td><td class="small wrap" title="${E(ev)}">${E(short(ev, 70)) || '—'}</td><td class="small">${E(d.who ?? '')}</td><td class="small nw" title="${E(stamp(d.ts))}">${E(ago(d.ts, ui.now))}</td></tr>`;
  });
  return title('Decisions', list.length ? `${plural(list.length, 'decision')} · newest first` : '')
    + card('', rows.length ? table(['ID', 'Decision', 'Rule', 'Evidence', 'By', 'When'], rows) : empty('No decisions yet. Record one with', HINT.decision));
}
