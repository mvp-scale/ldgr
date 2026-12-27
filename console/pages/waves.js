import { E, arr, num, str, short, dot, money, isNum, ago, ms, on, tasksOf, taskHref, std, partsOf, partLink, partNote, goalLink, practiceLink, taskBadge, at, bar, card, title, table, empty, HINT, taskIn } from '../lib.js';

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
  const passed = isNum(w.passed) ? num(w.passed) : ts.filter((t) => t.status === 'passed').length;
  const last = ts.map((t) => t.last).filter((x) => ms(x) !== null).sort().pop();
  const cost = !spend ? '' : `<span class="num" title="${E(isNum(w.budget) ? 'budget ' + money(w.budget) : 'no budget')}">${isNum(w.usd) && num(w.usd) > 0 ? E(money(w.usd)) : '—'}${isNum(w.budget) ? `<span class="small"> / ${E(money(w.budget))}</span>` : ''}</span>`;
  // A wave that has not started says whether it may: the gate is judged once, at its first start, and never again.
  const [tone, word] = kind === 'open' && w.gate === 'waiting' ? ['warn', 'Waiting'] : kind === 'open' && w.gate === 'ready' ? ['ready', 'Ready to start'] : [TONE[kind], WORD[kind]];
  const head = `<button type="button" class="wv click" data-act="wave" data-id="${E(w.id)}"${kind === 'none' ? '' : at(w.id, ui.open)} aria-expanded="${open}"><span class="nw wst"><svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>${dot(tone)}${word}</span><b class="wid">${E(kind === 'none' ? '—' : w.id)}</b><span class="wvt" title="${E(w.title)}">${E(w.title || '')}</span><span class="wvp">${bar([[ids.length ? (100 * passed) / ids.length : 0, 'var(--good)']])}<span class="small num">${passed}/${ids.length}</span></span>${cost}<span class="small">${last ? E(ago(last, ui.now)) : '—'}</span></button>`;
  if (!open) return head;
  const parts = partsOf(S), goals = arr(std(S).goals);
  const built = arr(w.areas).map((a) => { const p = parts.find((x) => x.area === a); return p ? partLink(p) + partNote(S, p) : E(`${str(a)}: not chosen yet`); }).join(' · ');
  const moves = arr(w.moves).map((id) => `${goalLink(id)} ${E(goals.find((g) => g?.id === id)?.text)}`).join(' · ');
  const held = arr(w.practices).map((id) => practiceLink(S, id)).join(' · ');
  const line = (name, body, cls = '') => (body ? `<div class="small${cls}"><b>${name}:</b> ${body}</div>` : '');
  return head + `<div class="wvb">${line('Goal', E(w.goal))}${line('Built on', built)}${line('Held to', held)}${line('Moves', moves)}${word === 'Waiting' ? line('Waiting', E(arr(w.waits).join('; ') || 'the wave says no more'), ' txt t-warn') : ''}${ts.length ? taskRows(S, ts) : empty('No tasks in this wave yet. Add one with', taskIn('wave', w.id))}</div>`;
}

export default function waves(S, ui) {
  const all = arr(S.waves), filter = ui.waveFilter || 'all', spend = on(S, 'spend');
  const kind = (w) => (w.status === 'closed' || w.status === 'completed' ? w.status : 'open');
  const loose = tasksOf(S).filter((t) => !all.some((w) => arr(w.tasks).includes(t.id)));
  const select = `<select data-act="wavefilter" aria-label="Show waves">${['all', 'open', 'completed', 'closed'].map((k) => `<option value="${k}"${k === filter ? ' selected' : ''}>${k === 'all' ? 'All waves' : WORD[k]} (${k === 'all' ? all.length : all.filter((w) => kind(w) === k).length})</option>`).join('')}</select>`;
  const head = `<div class="wv wvh${spend ? '' : ' nospend'}" aria-hidden="true"><span>State</span><span>Wave</span><span>Title</span><span>Tasks passed</span>${spend ? '<span>Spend / budget</span>' : ''}<span>Last change</span></div>`;
  const rows = ['open', 'completed', 'closed'].flatMap((k) => all.filter((w) => kind(w) === k && (filter === 'all' || filter === k)).map((w) => row(S, ui, w, k)));
  if (loose.length && filter === 'all') rows.push(row(S, ui, { id: '~none', title: 'Tasks filed outside any wave', tasks: loose.map((t) => t.id) }, 'none'));
  const nothing = !all.length ? card('', empty('No waves yet. Open one with', HINT.wave)) : !rows.length ? card('', '<div class="empty">No wave matches this filter.</div>') : '';
  return title('Waves', 'Open a wave to see its tasks', all.length ? select : '') + nothing + (rows.length ? `<div class="card waves${spend ? '' : ' nospend'}">${head}${rows.join('')}</div>` : '');
}
