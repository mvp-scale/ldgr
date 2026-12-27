import { E, arr, num, short, ago, stamp, mod, title, card, table, empty, taskLink, webLink, plural, HINT } from '../lib.js';

export default function sources(S, ui) {
  const s = mod(S, 'sources'), items = [...arr(s.items)].sort((a, b) => String(b.ts ?? '').localeCompare(String(a.ts ?? ''))), total = num(s.total, items.length);
  const rows = items.map((x) => `<tr><td class="wrap url">${x.url ? webLink(x.url) : '—'}</td><td>${x.hash ? `<code title="${E(x.hash)}">${E(short(x.hash, 20))}</code>` : '—'}</td><td>${x.task ? taskLink(S, x.task) : '—'}</td><td class="small nw" title="${E(stamp(x.ts))}">${E(ago(x.ts, ui.now))}</td></tr>`);
  return title('Sources', total ? `${plural(total, 'source')}${total > items.length ? ` · newest ${items.length} shown` : ''}` : '')
    + card('', rows.length ? table(['Address', 'Content hash', 'Task', 'When'], rows) + '<div class="small foot-note">A content hash is recorded once; a duplicate is refused.</div>' : empty('No sources yet. Record one with', HINT.source));
}
