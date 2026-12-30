import { E, arr, str, short, ago, stamp, ms, controls, card, empty, taskLink, plural, HINT, picker, chosen } from '../lib.js';

export const GLYPH = { goal: '◎', wave: '▤', task: '□', add: '□', start: '▶', step: '·', note: '…', block: '✕', drop: '⊘', done: '✓', verdict: '⚑', exception: '!', decision: '✓', lesson: '✎', assumption: '≈', key: '✓', ceremony: '◇', postmortem: '◇', opportunity: '✦', focus: '➤', warning: '!', handoff: '⇄', cost: '$', plan: '$', run: '⇪', source: '⤓', answer: '↩', recheck: '↻', verify: '↻', module: '⚙' };

/** A goal is stored under an older word, and an answer to a question as a reply. */
export const KIND = { aim: 'goal', reply: 'answer' };
const dayName = (t) => (ms(t) === null ? 'Undated' : new Date(t).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }));

export default function activity(S, ui) {
  const all = arr(S.feed), kindOf = (e) => str(KIND[e.kind] ?? e.kind), groups = [];
  const options = [['all', 'All entries', all.length], ...[...new Set(all.map(kindOf))].filter(Boolean).sort().map((k) => [k, k.replace(/^./, (x) => x.toUpperCase()), all.filter((e) => kindOf(e) === k).length])];
  const filter = chosen('activity', ui, options), feed = filter === 'all' ? all : all.filter((e) => kindOf(e) === filter);
  for (const e of feed) {   // neighbours with the same kind, task and text fold into one row
    const k = `${str(e.kind)}|${str(e.task)}|${str(e.text)}`, g = groups[groups.length - 1];
    if (g && g.k === k) g.items.push(e); else groups.push({ k, items: [e] });
  }
  const open = new Set(arr(ui.actOpen));
  const row = (e, n, key, sub) => `<div class="ev${sub ? ' sub' : ''}"><span aria-hidden="true">${E(GLYPH[KIND[e.kind] ?? e.kind] ?? '·')}</span><span class="k">${E(KIND[e.kind] ?? e.kind)}</span><span class="t">${e.task ? `<b>${taskLink(S, e.task)}</b> ` : ''}<span title="${E(e.text)}">${E(short(e.text, 160))}</span>${n > 1 ? ` <button type="button" class="link" data-act="group" data-id="${E(key)}" aria-expanded="${open.has(key)}">×${n} ${open.has(key) ? '▾' : '▸'}</button>` : ''}</span><span class="small num who" title="${E(stamp(e.ts))}">${e.who ? E(e.who) + ' · ' : ''}${E(ago(e.ts, ui.now))}</span></div>`;
  let day = '', out = '', divided = false;
  groups.forEach((g) => {
    const e = g.items[0], d = dayName(e.ts), key = str(e.id);
    if (!divided && ui.seen && key === ui.seen && out) { out += '<div class="newdiv"></div>'; divided = true; }
    if (d !== day) { out += `<div class="day">${E(d)}</div>`; day = d; }
    out += row(e, g.items.length, key, false);
    if (g.items.length > 1 && open.has(key)) out += g.items.slice(1).map((x) => row(x, 1, '', true)).join('');
  });
  return controls(feed.length ? `latest ${plural(feed.length, 'entry', 'entries')}` : '', picker('activity', ui, 'Show entries of', options)) + card('', out || empty('Nothing recorded yet. The first entry comes from', HINT.task), ' data-feed="1"').replace('class="card"', 'class="card feed"');
}
