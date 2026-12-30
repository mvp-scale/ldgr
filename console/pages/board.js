import { E, arr, num, str, short, plural, money, isNum, on, tasksOf, taskHref, tone, runsOn, capName, empty, HINT, tells, aside, stateWords, answerWith, controls, picker, chosen } from '../lib.js';

export function pips(steps) {
  const s = arr(steps);
  return s.length ? `<span class="pips" role="img" aria-label="${s.filter((x) => x.done).length} of ${s.length} steps done">${s.map((x) => `<b class="${x.done ? 'd' : ''}" title="${E(x.text)}"></b>`).join('')}</span>` : '<span></span>';
}

function taskCard(S, t) {
  const meta = [t.id, t.wave, capName(S, t.capability) || (on(S, 'journey') ? t.domain : '')].filter(Boolean).map(str);
  const status = (t.lane === 'needs' || t.lane === 'open' || t.label === 'Stalled') && t.label && t.label !== 'Ready'
    ? `<div class="small cline t-${tone(t.tone)} txt">${E(short([stateWords(t), t.detail].filter(Boolean).join(' · '), 90))}</div>` : '';
  const runs = runsOn(S, t.id).map((r) => `<div class="small cline txt t-${r.late ? 'stop' : 'live'}">${r.late ? '✕ late' : '●'} ${E(short([r.id, r.where].filter(Boolean).join(' · '), 36))}</div>`).join('');
  const usd = on(S, 'spend') && isNum(t.usd) && num(t.usd) > 0 ? money(t.usd) : '';
  // the tool of each of its parts that has one, the first two by name; an area with no tool, or none chosen, is left for the drawer
  const named = arr(t.parts).filter((p) => p?.pick).map((p) => `${str(p.pick)}${p.current === false ? ', since replaced' : ''}`);
  const tools = [...named.slice(0, 2), ...(named.length > 2 ? [`+${named.length - 2} more`] : [])];
  const foot = arr(t.steps).length || usd || t.priority ? `<div class="cfoot">${pips(t.steps)}<span class="small num">${t.priority ? `<span class="badge t-${tone(t.priority === 'P1' || t.priority === 'high' ? 'stop' : 'warn')}" title="bug priority">${E(t.priority)}</span> ` : ''}${E(usd)}</span></div>` : '';
  const card = `<a class="tcard" href="${E(taskHref(t.id))}"><div class="small">${E(meta.join(' · '))}</div><b>${E(t.title)}</b>${tools.length ? `<div class="small cline">${E(tools.join(' · '))}</div>` : ''}${status}${runs}${foot}</a>`;
  // Outside the link, so that selecting the command does not open the task.
  const answer = answerWith(S, t);
  return answer ? `<div>${card}${answer}</div>` : card;
}

export default function board(S, ui) {
  const lanes = arr(S.lanes);
  const closed = new Set(arr(S.waves).filter((w) => w.status === 'closed').map((w) => w.id));
  const all = tasksOf(S).filter((t) => lanes.some((l) => l.id === t.lane));
  const old = all.filter((t) => closed.has(t.wave)), now = all.filter((t) => !closed.has(t.wave)), waves = arr(S.waves).filter((w) => !closed.has(w.id));
  const loose = now.filter((t) => !waves.some((w) => w.id === t.wave));
  const options = [['all', 'All open waves', now.length], ...waves.map((w) => [w.id, short(`${str(w.id)} ${str(w.title)}`, 40), now.filter((t) => t.wave === w.id).length]),
    ...(waves.length && loose.length ? [['~none', 'Not in a wave', loose.length]] : []), ...(old.length ? [['~closed', 'Closed waves', old.length]] : [])];
  const filter = chosen('board', ui, options), live = filter === 'all' ? now : filter === '~closed' ? old : filter === '~none' ? loose : now.filter((t) => t.wave === filter);
  const head = controls(plural(live.length, 'task'), picker('board', ui, 'Show tasks of', options));
  const first = tasksOf(S).length ? '' : `<div class="card note">${empty('No tasks yet. File the first with', HINT.task)}</div>`;
  return head + first + `<div class="kan" style="--lanes:${lanes.length || 1}">${lanes.map((lane) => {
    let ts = live.filter((t) => t.lane === lane.id);
    const n = ts.length;
    let hidden = 0;
    if (lane.id === 'passed') { ts = [...ts].sort((a, b) => str(b.last).localeCompare(str(a.last))); hidden = Math.max(0, ts.length - 5); ts = ts.slice(0, 5); }
    if (lane.id === 'open') { const order = arr(S.next); const at = (t) => (order.includes(t.id) ? order.indexOf(t.id) : order.length); ts = [...ts].sort((a, b) => at(a) - at(b)); }
    const says = [lane.says, filter !== 'all' ? 'Only what the filter shows.' : closed.size ? 'Closed waves are left out.' : ''].filter(Boolean).join(' ');
    return `<section class="col" aria-label="${E(lane.title)}"><h4${tells(says)}>${E(lane.title)}<span>${n}</span></h4>${aside(says)}${ts.map((t) => taskCard(S, t)).join('') || '<div class="empty">—</div>'}${hidden ? `<a class="small" href="#/timeline/list">${hidden} older passed →</a>` : ''}</section>`;
  }).join('')}</div>`;
}
