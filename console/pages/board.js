import { tally, E, arr, num, str, short, plural, money, isNum, on, tasksOf, taskHref, tone, runsOn, capName, empty, HINT, tells, aside, stateWords, answerWith, controls, picker, chosen, crewOf } from '../lib.js';

export function pips(steps) {
  const s = arr(steps);
  return s.length ? `<span class="pips" role="img" aria-label="${s.filter((x) => x.done).length} of ${s.length} steps done">${s.map((x) => `<b class="${x.done ? 'd' : ''}" title="${E(x.text)}"></b>`).join('')}</span>` : '<span></span>';
}

/** The tools a task is built on: the first two by name; an area with no tool, or none chosen, is left for the drawer. */
function toolsOf(t) {
  const named = arr(t.parts).filter((p) => p?.pick).map((p) => `${str(p.pick)}${p.current === false ? ', since replaced' : ''}`);
  return [...named.slice(0, 2), ...(named.length > 2 ? [`+${named.length - 2} more`] : [])].join(' · ');
}

/** What stands at the end of a card: a bug's priority, how far work in hand has come, and what it cost. */
function footOf(S, t) {
  const usd = on(S, 'spend') && isNum(t.usd) && num(t.usd) > 0 ? money(t.usd) : '';
  const badge = t.priority ? `<span class="badge t-${tone(['P0', 'P1'].includes(t.priority) ? 'stop' : 'warn')}" title="bug priority">${E(t.priority)}</span>` : '';
  const steps = ['in_progress', 'needs'].includes(t.lane) && arr(t.steps).length ? pips(t.steps) : '';
  return badge || steps || usd ? `<span class="cend num">${badge}${steps}${usd ? `<span>${E(usd)}</span>` : ''}</span>` : '';
}

/** One task in two lines: which it is with how it stands and what it cost, then its title. Its wave is the label it stands under, and a tool all of the wave is
 *  built on is said on the wave's label. */
function taskCard(S, t, { shared = '', banded = true } = {}) {
  const tools = toolsOf(t), meta = [t.id, banded ? '' : t.wave, capName(S, t.capability) || (on(S, 'journey') ? t.domain : ''), tools === shared ? '' : tools].filter(Boolean).map(str);
  // Under Open a task that waits needs no more than what it waits for: the word is the colour's to say.
  const loud = (t.lane === 'needs' || t.lane === 'open' || t.label === 'No update') && t.label && t.label !== 'Ready';
  const says = !loud ? '' : t.label === 'Waiting' && t.detail ? str(t.detail).replace(/^on /, 'waits for ') : [stateWords(t), t.detail].filter(Boolean).join(' · ');
  const runs = runsOn(S, t.id).map((r) => `<div class="small cline txt t-${r.late ? 'stop' : 'live'}">${r.late ? '✕ late' : '●'} ${E(short([r.id, r.where].filter(Boolean).join(' · '), 36))}</div>`).join('');
  // A few words stand beside the id; a sentence, such as why it failed, takes a line of its own.
  const brief = says.length <= 24, state = says ? `<span class="t-${tone(t.label === 'Waiting' ? 'warn' : t.tone)} txt">${E(short(says, 90))}</span>` : '';
  const card = `<a class="tcard" href="${E(taskHref(t.id))}"><div class="small ctop"><span>${E(meta.join(' · '))}</span>${brief ? state : ''}${footOf(S, t)}</div><b>${E(t.title)}</b>${brief ? '' : `<div class="small cline">${state}</div>`}${runs}</a>`;
  // Outside the link, so that selecting the command does not open the task.
  const answer = answerWith(S, t);
  return answer ? `<div>${card}${answer}</div>` : card;
}

/** What the label of a wave says of it. `first` is its label on the leftmost lane with its cards: it alone has the second line, how much has passed and
 *  what was spent, and reads out the whole, so both are seen and heard once. Every label has the whole, its goal, tool and agents too, on hover. */
function waveLabel(S, { wave: w, shared }, first) {
  const { passed, total } = tally(S, 'waves', w.id), over = isNum(w.budget) && num(w.usd) > num(w.budget);
  const paid = on(S, 'spend') && (num(w.usd) > 0 || isNum(w.budget)) ? [money(num(w.usd)), ...(isNum(w.budget) ? [money(w.budget)] : [])] : [], cost = paid.join(' of ');
  const whole = [w.goal, `${passed} of ${total} passed`, w.said || (cost && `${cost} spent`), shared ? `built on ${shared}` : '', crewOf(S, w.id)].filter(Boolean).join(' · ');
  // Both ways of writing "of": the style sheet shows the slash where the lane is too narrow for the word.
  const of = '<span class="wide"> of </span><span class="narrow">/</span>';
  const hover = tells([w.title, whole].filter(Boolean).join(' · '));   // on the lines, not the link: a link's title is read out too
  const sum = first ? `<span class="wsum" aria-hidden="true"${hover}>${passed}${of}${total}${cost ? ` · <span${over ? ' class="t-stop txt"' : ''}>${paid.map(E).join(of)}</span>` : ''}</span>` : '';
  return `<a href="#/timeline/list"><span class="wname"${hover}>${E(w.id)} ${E(w.title)}</span>${sum}${first ? aside(whole) : ''}</a>`;
}
/** The tool every task of a wave is built on, where it is one and the same. */
const sharedBy = (tasks) => { const all = [...new Set(tasks.map(toolsOf))]; return tasks.length > 1 && all.length === 1 ? all[0] : ''; };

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
  // One group for each wave that has work here, in the same order in every lane, then what is in none. A project with no waves has no labels.
  const known = arr(S.waves), of = (id) => live.filter((t) => (known.some((w) => w.id === t.wave) ? t.wave : null) === id);
  const bands = [...known, null].map((w) => ({ wave: w, tasks: of(w ? w.id : null) })).filter((b) => b.tasks.length)
    .map((b) => ({ ...b, shared: sharedBy(b.tasks), first: lanes.find((l) => b.tasks.some((t) => t.lane === l.id))?.id }));
  const banded = bands.some((b) => b.wave);
  const order = arr(S.next), next = (t) => (order.includes(t.id) ? order.indexOf(t.id) : order.length);
  const group = (lane, band) => {
    let ts = band.tasks.filter((t) => t.lane === lane.id), hidden = 0;
    if (lane.id === 'passed') { const most = bands.length > 1 ? 3 : 5; ts = [...ts].sort((a, b) => str(b.last).localeCompare(str(a.last))); hidden = Math.max(0, ts.length - most); ts = ts.slice(0, most); }
    if (lane.id === 'open') ts = [...ts].sort((a, b) => next(a) - next(b));
    if (!ts.length) return '';
    const label = !banded ? '' : band.wave ? `<h5 class="wlabel">${waveLabel(S, band, lane.id === band.first)}</h5>` : '<h5 class="wlabel loose"><span class="wname">Not in a wave</span></h5>';
    return `<div class="wgroup">${label}${ts.map((t) => taskCard(S, t, { shared: band.shared, banded })).join('')}${hidden ? `<a class="small" href="#/timeline/list">${hidden} older passed →</a>` : ''}</div>`;
  };
  return head + first + `<div class="kan" style="--lanes:${lanes.length || 1}">${lanes.map((lane) => {
    const n = live.filter((t) => t.lane === lane.id).length;
    const says = [lane.says, filter !== 'all' ? 'Only what the filter shows.' : closed.size ? 'Closed waves are left out.' : ''].filter(Boolean).join(' ');
    return `<section class="col" aria-label="${E(lane.title)}"><h4${tells(says)}>${E(lane.title)}<span>${n}</span></h4>${aside(says)}${n ? bands.map((b) => group(lane, b)).join('') : '<div class="empty">—</div>'}</section>`;
  }).join('')}</div>`;
}
