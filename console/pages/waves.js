// The list view of the Timeline: each wave with its state, its tasks and its spend, opened one at a time.
import { E, arr, num, str, short, dot, money, isNum, ago, ms, on, tasksOf, taskHref, std, partsOf, partLink, partNote, goalLink, practiceLink, taskBadge, at, CLOSED_SHOWN, bar, card, table, empty, HINT, taskIn, tells, aside, tally, crewOf } from '../lib.js';

const WORD = { open: 'Open', completed: 'Done, not closed', closed: 'Closed', none: 'Not in a wave' };
const TONE = { open: 'live', completed: 'warn', closed: 'good', none: 'quiet' };

function taskRows(S, list) {
  const spend = on(S, 'spend');
  return table(['Task', 'Title', 'State', ...(spend ? ['Cost'] : [])], list.map((t) => `<tr data-href="${E(taskHref(t.id))}"><td><a href="${E(taskHref(t.id))}"><b>${E(t.id)}</b></a></td><td>${E(short(t.title, 90))}</td><td>${taskBadge(t)}</td>${spend ? `<td class="num">${isNum(t.usd) && num(t.usd) > 0 ? E(money(t.usd)) : '—'}</td>` : ''}</tr>`));
}

function row(S, ui, w, kind) {
  const spend = on(S, 'spend');
  const ids = arr(w.tasks), ts = tasksOf(S).filter((t) => ids.includes(t.id));
  const open = arr(ui.waveOpen).includes(w.id) || (w.id === ui.open && kind !== 'none');
  const { passed, total, says } = tally(S, 'waves', w.id);
  const last = ts.map((t) => t.last).filter((x) => ms(x) !== null).sort().pop();
  const cost = !spend ? '' : `<span class="num" title="${E(isNum(w.budget) ? 'budget ' + money(w.budget) : 'no budget')}">${isNum(w.usd) && num(w.usd) > 0 ? E(money(w.usd)) : '—'}${isNum(w.budget) ? `<span class="small"> / ${E(money(w.budget))}</span>` : ''}</span>`;
  // A wave none of whose work may start says so; one that has not started says whether it may.
  const [tone, word] = kind === 'open' && w.gate === 'waiting' ? ['warn', 'Waiting'] : kind === 'open' && w.gate === 'ready' ? ['ready', 'Ready to start'] : [TONE[kind], WORD[kind]];
  const head = `<button type="button" class="wv click" data-act="wave" data-id="${E(w.id)}"${kind === 'none' ? '' : at(w.id, ui.open)} aria-expanded="${open}"><span class="nw wst"><svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>${dot(tone)}${word}</span><b class="wid">${E(kind === 'none' ? '—' : w.id)}</b><span class="wvt" title="${E(w.title)}">${E(w.title || '')}</span><span class="wvp"${tells(says)}>${bar([[total ? (100 * passed) / total : 0, 'var(--good)']])}<span class="small num">${passed}/${total}</span>${aside(says)}</span>${cost}<span class="small">${last ? E(ago(last, ui.now)) : '—'}</span></button>`;
  if (!open) return head;
  const parts = partsOf(S), goals = arr(std(S).goals);
  const built = arr(w.areas).map((a) => { const p = parts.find((x) => x.area === a); return p ? partLink(p) + partNote(S, p) : E(`${str(a)}: not chosen yet`); }).join(' · ');
  const moves = arr(w.moves).map((id) => `${goalLink(id)} ${E(goals.find((g) => g?.id === id)?.text)}`).join(' · ');
  const held = arr(w.practices).map((id) => practiceLink(S, id)).join(' · ');
  const line = (name, body, cls = '') => (body ? `<div class="small${cls}"><b>${name}:</b> ${body}</div>` : '');
  return head + `<div class="wvb">${line('Goal', E(w.goal))}${line('Budget', E(w.said))}${line('Agents', E(crewOf(S, w.id)))}${line('Built on', built)}${line('Held to', held)}${line('Moves', moves)}${word === 'Waiting' ? line('Waiting', E(arr(w.waits).join('; ') || 'the wave says no more'), ' txt t-warn') : ''}${ts.length ? taskRows(S, ts) : empty('No tasks in this wave yet. Add one with', taskIn('wave', w.id))}</div>`;
}

/** Many closed waves as one row: how many, their tasks and their spend. Opening it lists them; so does an address that names one. */
function closedRows(S, ui, list) {
  if (list.length <= CLOSED_SHOWN) return list.map((w) => row(S, ui, w, 'closed'));
  const open = Boolean(ui.folds?.['waves.closed']) || list.some((w) => w.id === ui.open);
  const counts = list.map((w) => tally(S, 'waves', w.id)), sum = (k) => counts.reduce((n, c) => n + c[k], 0), passed = sum('passed'), total = sum('total');
  const usd = list.reduce((n, w) => n + num(w.usd), 0), says = counts[0].says;
  const cost = on(S, 'spend') ? `<span class="num">${usd > 0 ? E(money(usd)) : '—'}</span>` : '';
  const head = `<button type="button" class="wv gone click" data-act="fold" data-id="waves.closed" data-open="${open}" aria-expanded="${open}"><span class="nw wst"><svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>${dot(TONE.closed)}${WORD.closed}</span><b class="wid">—</b><span class="wvt">Closed waves ${list.length}</span><span class="wvp"${tells(says)}>${bar([[total ? (100 * passed) / total : 0, 'var(--good)']])}<span class="small num">${passed}/${total}</span>${aside(says)}</span>${cost}<span class="small"></span></button>`;
  return [head, ...(open ? list.map((w) => row(S, ui, w, 'closed')) : [])];
}

const kind = (w) => (w.status === 'closed' || w.status === 'completed' ? w.status : 'open');
/** The choices both views of the Timeline are filtered by. */
export const waveOptions = (S) => { const all = arr(S.waves); return all.length ? [['all', 'All waves', all.length], ...['open', 'completed', 'closed'].map((k) => [k, WORD[k], all.filter((w) => kind(w) === k).length])] : []; };
/** Whether a wave is one the filter shows. */
export const shows = (filter, w) => filter === 'all' || kind(w) === filter;

/** The waves as a list. */
export default function waves(S, ui, filter) {
  const all = arr(S.waves), spend = on(S, 'spend');
  const loose = tasksOf(S).filter((t) => !all.some((w) => arr(w.tasks).includes(t.id)));
  const head = `<div class="wv wvh${spend ? '' : ' nospend'}" aria-hidden="true"><span>State</span><span>Wave</span><span>Title</span><span>Tasks passed</span>${spend ? '<span>Spend / budget</span>' : ''}<span>Last change</span></div>`;
  const of = (k) => all.filter((w) => kind(w) === k && (filter === 'all' || filter === k));
  // Picked by the filter, the closed ones are what was asked for, so each is listed.
  const rows = [...['open', 'completed'].flatMap((k) => of(k).map((w) => row(S, ui, w, k))), ...(filter === 'all' ? closedRows(S, ui, of('closed')) : of('closed').map((w) => row(S, ui, w, 'closed')))];
  if (loose.length && filter === 'all') rows.push(row(S, ui, { id: '~none', title: 'Tasks filed outside any wave', tasks: loose.map((t) => t.id) }, 'none'));
  const nothing = !all.length ? card('', empty('No waves yet. Open one with', HINT.wave)) : !rows.length ? card('', '<div class="empty">No wave matches this filter.</div>') : '';
  return nothing + (rows.length ? `<div class="card waves${spend ? '' : ' nospend'}">${head}${rows.join('')}</div>` : '');
}
