// Lessons: why work failed, what keeps coming back, and what was learned. A failure is the core's own record, so it shows with the
// knowledge module off; patterns and lessons need it on.
import { E, arr, obj, num, short, ago, stamp, on, mod, std, inForce, locked, newest, taskLink, practiceLink, evidenceLink, controls, card, table, empty, plural, badge, cmd, REPLACE, replaceWith, rowId, at, HINT } from '../lib.js';

/** Every failed verdict: what was not met, the practice it broke, and the reason once someone has given it. */
function failed(S, ui) {
  const list = arr(S.failures).filter(Boolean), practices = arr(std(S).practices);
  if (!list.length) return '';
  const rows = list.map((f) => {
    const b = f.because ? obj(f.because) : null, title_ = arr(S.tasks).find((t) => t.id === f.task)?.title, proof = arr(f.evidence).map(evidenceLink).join(', ');
    const broke = arr(f.broke).map((id) => `<div>${practiceLink(S, id)} ${E(practices.find((p) => p?.id === id)?.text)}</div>`).join('');
    return `<tr><td>${f.task ? `<b>${taskLink(S, f.task)}</b>` : '—'}${title_ ? `<div class="small">${E(short(title_, 40))}</div>` : ''}</td><td class="wrap">${E(f.text)}${arr(f.unmet).map((u) => `<div class="small">${E(u)}</div>`).join('')}${proof ? `<div class="small">${proof}</div>` : ''}</td><td class="wrap">${broke || '—'}</td><td class="wrap">${b ? `${E(b.text)}${b.cause || b.resolution ? `<div class="small">${[b.cause, b.resolution].filter(Boolean).map((x) => `<span class="chip">${E(x)}</span>`).join('')}</div>` : ''}` : '<span class="faint">not explained yet</span>'}</td><td class="small nw" title="${E(stamp(f.ts))}">${f.who ? `${E(f.who)} · ` : ''}${E(ago(f.ts, ui.now))}</td></tr>`;
  });
  return card('Why work failed', table(['Task', 'What failed', 'Practice broken', 'Why', 'Verdict'], rows));
}

export default function lessons(S, ui) {
  const fails = failed(S, ui);
  if (!on(S, 'knowledge')) return `<div class="stack">${fails || card('', empty('No work has failed. What is learned along the way is kept by the knowledge module:', 'ldgr module on knowledge'))}</div>`;
  const k = mod(S, 'knowledge'), list = newest(k.lessons), patterns = [...arr(k.patterns)].sort((a, b) => num(b.count) - num(a.count));
  // A lesson that a practice in force names has been acted on: it reaches every task the practice applies to.
  const became = new Map(inForce(std(S).practices).filter((p) => p.from).map((p) => [p.from, p.id]));
  const acted = (l) => (became.has(l.id) ? `became ${practiceLink(S, became.get(l.id))}` : '');
  // What keeps coming back is worth a practice, where practices are held; the command is offered only while the rules can change.
  const held = on(S, 'standards'), due = held ? patterns.filter((p) => num(p.count) > 1 && !list.some((l) => l.pattern === p.pattern && became.has(l.id))) : [];
  const pat = patterns.length ? card(`Patterns · ${patterns.length}`, table(['Pattern', 'Lessons', 'Latest', ...(held ? ['Practice'] : [])], patterns.map((p) => {
    const mine = list.filter((l) => l.pattern === p.pattern), done = mine.map(acted).filter(Boolean);
    return `<tr><td><span class="chip">${E(p.pattern)}</span></td><td class="num">${num(p.count)}${mine.length ? ' · ' + mine.map((l) => E(l.id)).join(', ') : ''}</td><td class="wrap">${mine[0] ? E(mine[0].text) : '—'}</td>${held ? `<td class="nw">${done.join(', ') || (due.includes(p) ? badge('warn', 'not a practice yet') : '—')}</td>` : ''}</tr>`;
  })) + (due.length && !locked(S) ? `<div class="small foot-note">What keeps coming back is worth holding every task to. Give it a check: ${cmd(HINT.practice)}</div>` : '')) : '';
  const cards = list.map((l) => `<div class="card lesson${l.superseded ? ' superseded' : ''}"${at(l.id, ui.open)}><div class="small">${[rowId('lessons', l.id, ui), l.scope ? E(l.scope) : '', l.pattern ? `<span class="chip">${E(l.pattern)}</span>` : '', `<span title="${E(stamp(l.ts))}">${E(ago(l.ts, ui.now))}</span>`, acted(l), l.superseded ? (l.replaced_by ? `replaced by ${E(l.replaced_by)}` : 'superseded') : ''].filter(Boolean).join(' · ')}</div><div class="body">${E(l.text)}</div>${l.superseded ? '' : replaceWith(ui, l.id, REPLACE.lesson(S, l))}</div>`).join('');
  return controls(list.length ? plural(list.length, 'lesson') : '')
    + `<div class="stack">${fails}${pat}${list.length ? `<div class="grid thirds">${cards}</div>` : card('', empty('No lessons yet. Record one with', HINT.lesson))}</div>`;
}
