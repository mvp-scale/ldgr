// The drawer: one task, or one capability when the journey is on.
import { E, arr, obj, num, isNum, str, money, count, PRICE, ago, stamp, on, mod, byId, taskHref, taskLink, std, partLink, partNote, goalLink, waveLink, practiceLink, badge, taskBadge, evidenceList, webLink, runsOn, capName, capsOf, empty, taskIn, answerWith } from '../lib.js';
import { GLYPH, KIND } from './activity.js';

const close = '<button type="button" class="x" data-act="close" aria-label="Close">✕</button>';
const sec = (name, body) => (body ? `<h3>${name}</h3>${body}` : '');
const list = (items) => (items.length ? `<ul>${items.map((x) => `<li>${x}</li>`).join('')}</ul>` : '');

export function taskDrawer(S, id, ui) {
  const t = byId(S).get(id);
  if (!t) return `${close}<h2 id="dtitle">Not found: ${E(id)}</h2><div class="small">No task in this ledger has that id.</div>`;
  const journey = on(S, 'journey');
  const where = journey ? [arr(mod(S, 'journey').stages).find((s) => s.id === t.stage)?.name ?? t.stage, arr(mod(S, 'journey').stages).flatMap((s) => arr(s.domains)).find((d) => d.id === t.domain)?.name ?? t.domain, capName(S, t.capability), capsOf(S).find((c) => c.id === t.capability)?.goals?.find((g) => g.id === t.goal)?.title ?? t.goal].filter(Boolean).map(str).join(' › ') : '';
  const v = t.verdict;
  const badges = `${taskBadge(t)}${v ? ` ${badge(v.result === 'pass' ? 'good' : 'stop', 'verdict ' + str(v.result))}` : ''}${t.priority ? ` ${badge('warn', 'bug ' + str(t.priority))}` : ''}${on(S, 'spend') && isNum(t.usd) ? ` <span class="small num">${E(money(t.usd))}</span>` : ''}`;
  const steps = arr(t.steps).map((s) => `<div class="stepline${s.done ? ' done' : ''}"><span aria-label="${s.done ? 'done' : 'not done'}">${s.done ? '✓' : '○'}</span><span>${E(s.text)}</span></div>`).join('');
  const needs = list(arr(t.needs).map((n) => `${taskLink(S, n.id)} ${E(n.title ?? '')} <span class="small">${E(n.label ?? '')}</span>`));
  const runs = list(runsOn(S, t.id).map((r) => `${r.late ? badge('stop', 'late') : badge('live', 'running')} <b>${E(r.id)}</b> ${E(r.what ?? '')}${r.where ? ` <span class="small">on ${E(r.where)}</span>` : ''}${r.collect ? `<br><code>${E(r.collect)}</code>` : ''}`));
  const claim = on(S, 'recheck') && (t.rerun || t.claim) ? `${t.rerun ? `<div class="small">Replayed with (from the command line only):</div><pre class="code">${E(t.rerun)}</pre>` : ''}${t.claim ? `<div class="small">Claimed output:</div><pre class="code">${E(str(t.claim))}</pre>` : ''}${arr(mod(S, 'recheck').changed).includes(t.id) ? badge('warn', 'changed on the last replay') : ''}` : '';
  const srcs = on(S, 'sources') ? list(arr(mod(S, 'sources').items).filter((x) => x.task === t.id).map((x) => webLink(x.url))) : '';
  // The chain a task hangs on: the goals it moves, what its areas are built on, and the practices it started with.
  const m = std(S), held = on(S, 'standards');
  const moves = held ? list(arr(t.moves).map((g) => `${goalLink(g)} ${E(arr(m.goals).find((x) => x?.id === g)?.text)}`)) : '';
  const built = held ? list(arr(t.parts).filter((p) => str(p?.area)).map((p) => partLink(p) + partNote(S, p))) : '';
  const practices = held ? list(arr(t.practices).map((p) => `${practiceLink(S, p)} ${E(arr(m.practices).find((x) => x?.id === p)?.text)}`)) : '';
  const history = [...arr(t.history)].reverse().map((h) => {
    const ev = evidenceList(h.evidence).join(', ');
    return `<div class="hist"><span aria-hidden="true">${E(GLYPH[KIND[h.kind] ?? h.kind] ?? '·')}</span><span class="k">${E(KIND[h.kind] ?? h.kind)}</span><span>${E(h.text ?? '')}${ev ? `<div class="small">${E(ev)}</div>` : ''}<div class="small" title="${E(stamp(h.ts))}">${h.who ? E(h.who) + ' · ' : ''}${E(ago(h.ts, ui.now))}</div></span></div>`;
  }).join('');
  const owner = t.who ? `${E(t.who)}${num(t.attempts) > 1 ? ` <span class="small">attempt ${num(t.attempts)}</span>` : ''}` : '';
  // What the work used, once it has been finished at all; what nobody said is unknown.
  const u = obj(t.used), finished = ['completed', 'passed', 'failed', 'retry'].includes(t.status) || isNum(u.tokens);
  const used = finished && t.used ? [isNum(u.tokens) ? `${count(u.tokens)} tokens` : 'tokens unknown', str(u.model), PRICE[u.price] ? `${PRICE[u.price].toLowerCase()} price` : '',
    on(S, 'spend') ? (isNum(t.usd) ? money(t.usd) : 'cost unknown') : ''].filter(Boolean).join(' · ') : '';
  return `${close}<div class="small">${[E(t.id), t.wave ? waveLink(t.wave) : ''].filter(Boolean).join(' · ')}</div><h2 id="dtitle">${E(t.title)}</h2>${where ? `<div class="small">${E(where)}</div>` : ''}<div class="badges">${badges}</div>${t.detail ? `<div class="small">${E(t.detail)}</div>` : ''}${answerWith(S, t)}
${sec('Why', t.why ? `<div>${E(t.why)}</div>` : '')}
${sec('Moves', moves)}
${sec('Built on', built)}
${sec('Held to', practices)}
${sec('Running', runs)}
${sec('Steps', steps)}
${sec('Done when', list(arr(t.acceptance).map(E)) || empty('No acceptance criteria.', ''))}
${sec('Needs first', needs)}
${sec('Notes', list(arr(t.notes).map((n) => E(typeof n === 'object' && n ? n.text : n))))}
${sec('Owner', owner)}
${sec('Used', used ? `<div class="num">${E(used)}</div>` : '')}
${sec('Validated by', t.validator ? `<div>${E(t.validator)}</div>` : '')}
${sec('Bug', t.severity || t.blast ? `<div>severity ${E(t.severity ?? '—')} · blast radius ${E(t.blast ?? '—')}</div>` : '')}
${sec('Evidence', list(evidenceList(t.evidence).map((x) => `<code>${E(x)}</code>`)))}
${sec('Verdict', v ? `<div>${E(v.result)}${v.who ? ' by ' + E(v.who) : ''} · <span class="small" title="${E(stamp(v.ts))}">${E(ago(v.ts, ui.now))}</span></div>` : '')}
${sec('Claim', claim)}
${sec('Sources', srcs)}
${sec('History', history || '<div class="empty">No activity yet.</div>')}`;
}

export function capDrawer(S, id) {
  const c = capsOf(S).find((x) => str(x.id) === id);
  if (!c) return `${close}<h2 id="dtitle">Not found: ${E(id)}</h2><div class="small">The journey holds no capability with that id.</div>`;
  const tasks = byId(S);
  const row = (tid) => { const t = tasks.get(str(tid)); return t ? `<a href="${E(taskHref(t.id))}">${E(t.id)} ${E(t.title)}</a> ${taskBadge(t)}` : E(tid); };
  const goals = list(arr(c.goals).map((g) => `<b>${E(g.title ?? g.id)}</b>${g.why ? `<div class="small">${E(g.why)}</div>` : ''}${arr(g.acceptance).length ? `<div class="small">Holds when: ${arr(g.acceptance).map(E).join(' · ')}</div>` : ''}${arr(g.functions).length ? `<div class="small">How: ${arr(g.functions).map((f) => E(typeof f === 'object' && f ? f.name ?? f.title : f)).join(' · ')}</div>` : ''}${g.future ? `<div class="small">Later: ${E(g.future)}</div>` : ''}${arr(g.tasks).map((t) => `<div>${row(t)}</div>`).join('')}`));
  const entities = arr(c.entities).map((e) => (typeof e === 'object' && e ? `<span class="chip" title="${E(e.note)}">${E(e.name)}</span>` : `<span class="chip">${E(e)}</span>`)).join('');
  return `${close}<div class="small">${[c.stage.name, c.domain.name].filter(Boolean).map(E).join(' › ')}${c.tier ? ` · ${E(c.tier)}` : ''}</div><h2 id="dtitle">${E(c.name ?? c.id)}</h2>${c.definition ? `<div>${E(c.definition)}</div>` : ''}
${sec('Work', list(arr(c.tasks).map(row)) || empty('No work filed. File a task with', taskIn('capability', c.id)))}
${sec('Goals', goals)}
${sec('Owns', entities)}
${sec('Stories', list(arr(c.stories).map((s) => E(typeof s === 'object' && s ? s.story : s))))}
${sec('In its domain', c.domain.definition || c.domain.goal ? `<div class="small">${E(c.domain.definition || c.domain.goal)}</div>` : '')}`;
}
