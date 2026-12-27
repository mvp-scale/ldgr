import { E, arr, num, str, short, plural, money, isNum, on, tasksOf, taskHref, hrefTo, tone, runsOn, capName, empty, HINT } from '../lib.js';

export const LANES = [{ id: 'needs', title: 'Needs you' }, { id: 'open', title: 'Open' }, { id: 'in_progress', title: 'In progress' }, { id: 'awaiting', title: 'Awaiting verdict' }, { id: 'passed', title: 'Passed' }];

export function pips(steps) {
  const s = arr(steps);
  return s.length ? `<span class="pips" role="img" aria-label="${s.filter((x) => x.done).length} of ${s.length} steps done">${s.map((x) => `<b class="${x.done ? 'd' : ''}" title="${E(x.text)}"></b>`).join('')}</span>` : '<span></span>';
}

function taskCard(S, t) {
  const meta = [t.id, t.wave, capName(S, t.capability) || (on(S, 'journey') ? t.domain : '')].filter(Boolean).map(str);
  const status = (t.lane === 'needs' || t.lane === 'open' || t.label === 'Stalled') && t.label && t.label !== 'Ready'
    ? `<div class="small cline t-${tone(t.tone)} txt">${E(short([t.label, t.detail].filter(Boolean).join(' · '), 90))}</div>` : '';
  const runs = runsOn(S, t.id).map((r) => `<div class="small cline txt t-${r.late ? 'stop' : 'live'}">${r.late ? '✕ late' : '●'} ${E(short([r.id, r.where].filter(Boolean).join(' · '), 36))}</div>`).join('');
  const usd = on(S, 'spend') && isNum(t.usd) && num(t.usd) > 0 ? money(t.usd) : '';
  // the tool of each of its parts that has one, the first two by name; an area with no tool, or none chosen, is left for the drawer
  const named = arr(t.parts).filter((p) => p?.pick).map((p) => `${str(p.pick)}${p.current === false ? ', since replaced' : ''}`);
  const tools = [...named.slice(0, 2), ...(named.length > 2 ? [`+${named.length - 2} more`] : [])];
  const foot = arr(t.steps).length || usd || t.priority ? `<div class="cfoot">${pips(t.steps)}<span class="small num">${t.priority ? `<span class="badge t-${tone(t.priority === 'P1' || t.priority === 'high' ? 'stop' : 'warn')}" title="bug priority">${E(t.priority)}</span> ` : ''}${E(usd)}</span></div>` : '';
  return `<a class="tcard" href="${E(taskHref(t.id))}"><div class="small">${E(meta.join(' · '))}</div><b>${E(t.title)}</b>${tools.length ? `<div class="small cline">${E(tools.join(' · '))}</div>` : ''}${status}${runs}${foot}</a>`;
}

export default function board(S) {
  const lanes = arr(S.lanes).length ? S.lanes : LANES;
  const closed = new Set(arr(S.waves).filter((w) => w.status === 'closed').map((w) => w.id));
  const all = tasksOf(S).filter((t) => lanes.some((l) => l.id === t.lane));
  const live = all.filter((t) => !closed.has(t.wave));
  const archived = all.length - live.length;
  const chips = arr(S.waves).filter((w) => w.status !== 'closed').slice(0, 6).map((w) => `<a class="pill" href="${E(hrefTo('waves', w.id))}" title="${E(w.goal || w.title || '')}">${E(w.id)} ${num(w.passed)}/${arr(w.tasks).length}${on(S, 'spend') && num(w.usd) > 0 ? ' · ' + E(money(w.usd)) : ''}</a>`).join(' ');
  const head = `<div class="title"><h2>Board</h2><span class="sub">${plural(live.length, 'task')}</span>${chips}${archived ? ` <a class="small" href="#/waves">${archived} in closed waves →</a>` : ''}</div>`;
  const first = tasksOf(S).length ? '' : `<div class="card note">${empty('No tasks yet. File the first with', HINT.task)}</div>`;
  return head + first + `<div class="kan">${lanes.map((lane) => {
    let ts = live.filter((t) => t.lane === lane.id);
    const n = ts.length;
    let hidden = 0;
    if (lane.id === 'passed') { ts = [...ts].sort((a, b) => str(b.last).localeCompare(str(a.last))); hidden = Math.max(0, ts.length - 5); ts = ts.slice(0, 5); }
    if (lane.id === 'open') { const order = arr(S.next); const at = (t) => (order.includes(t.id) ? order.indexOf(t.id) : order.length); ts = [...ts].sort((a, b) => at(a) - at(b)); }
    return `<section class="col" aria-label="${E(lane.title)}"><h4>${E(lane.title)}<span>${n}</span></h4>${ts.map((t) => taskCard(S, t)).join('') || '<div class="empty">—</div>'}${hidden ? `<a class="small" href="#/waves">${hidden} older passed →</a>` : ''}</section>`;
  }).join('')}</div>`;
}
