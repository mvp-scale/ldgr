import { E, arr, obj, num, isNum, str, short, plural, money, ago, ms, on, mod, tasksOf, byId, taskHref, taskLink, capsOf, capState, needing, needWords, budget, std, inForce, goalMet, heldWave, waveLink, hrefTo, card, fold, table, bar, empty, cmd, HINT, shq } from '../lib.js';

const DAY = 864e5;
const tile = (name, big, unit, meter, note, tip = '') => card(E(name), `<div class="big num">${E(big)}${unit ? `<span class="unit">${unit.startsWith('/') ? '' : ' '}${E(unit)}</span>` : ''}</div>${meter}<div class="small"${tip ? ` title="${E(tip)}"` : ''}>${note}</div>`);

function progressTile(S) {
  const c = obj(S.counts), total = num(c.total), passed = num(c.passed);
  const lane = (id) => tasksOf(S).filter((t) => t.lane === id).length, pct = (n) => (total ? (100 * n) / total : 0);
  const meter = bar([[pct(passed), 'var(--good)', 'passed'], [pct(lane('awaiting')), 'var(--q3)', 'awaiting verdict'], [pct(lane('in_progress')), 'var(--accent)', 'in progress'], [pct(lane('needs')), 'var(--amber)', 'needs you']], '', `${passed} of ${total} tasks passed`);
  return tile('Progress', String(passed), `/${total} tasks passed`, meter, total ? `${num(c.live)} in progress · ${lane('awaiting')} awaiting verdict` : `No tasks yet: ${cmd(HINT.task)}`);
}

function needsTile(S) {
  const n = needing(S).length, notes = arr(S.attention).length - n;
  return tile('Needs you', String(n), 'to look at', bar([[n ? 100 : 0, 'var(--amber)']]), `${num(obj(S.counts).ready)} ready to start${notes ? ` · ${plural(notes, 'note')}` : ''}`);
}

function velocityTile(S, ui) {
  const v = obj(S.velocity), last7 = num(v.last7), prev7 = num(v.prev7), now = ui.now;
  const passed = tasksOf(S).filter((t) => t.status === 'passed' && t.verdict).map((t) => ms(t.verdict.ts)).filter((x) => x !== null);
  const perDay = Array.from({ length: 14 }, (_, i) => passed.filter((e) => e > now - (14 - i) * DAY && e <= now - (13 - i) * DAY).length);
  const max = Math.max(1, ...perDay), agrees = perDay.slice(7).reduce((a, x) => a + x, 0) === last7 && last7 + prev7 > 0;   // a sparkline that disagrees with the number is left out
  const spark = agrees ? `<svg class="spark" viewBox="0 0 56 16" width="56" height="16" role="img" aria-label="tasks passed per day, last 14 days">${perDay.map((n, i) => `<rect x="${i * 4}" y="${16 - (16 * n) / max}" width="3" height="${(16 * n) / max}" fill="var(--accent)"><title>${n}</title></rect>`).join('')}</svg>` : '';
  return card('Velocity', `<div class="split"><div class="big num">${last7}<span class="unit"> ${last7 === 1 ? 'task' : 'tasks'} this week</span></div>${spark}</div><div class="small">${last7 === prev7 ? 'Same as' : `${Math.abs(last7 - prev7)} ${last7 > prev7 ? 'more' : 'fewer'} than`} the week before</div>`);
}

function trustTile(S, ui) {
  const r = mod(S, 'recheck'), total = num(r.total), matched = num(r.matched), changed = arr(r.changed);
  if (!total) {
    // Claims are counted by the last replay, so work with claims that was never replayed is named from the tasks.
    const claims = tasksOf(S).filter((t) => t.claim).length;
    return tile('Trust', '0', 'claims', bar([]), claims ? `${plural(claims, 'claim')} never replayed: ${cmd(HINT.verify)}`
      : `Give a task a rerun command so its result can be replayed: ${cmd(HINT.rerun)}`);
  }
  const note = r.checked ? `${changed.length} changed · checked ${E(ago(r.checked, ui.now))}` : `Never replayed: ${cmd(HINT.verify)}`;
  return tile('Trust', String(matched), `/${total} claims replay`, bar([[(100 * matched) / total, 'var(--good)'], [(100 * changed.length) / total, 'var(--amber)']], '', `${matched} of ${total} claims replay`), note, changed.length ? 'changed: ' + changed.map(str).join(', ') : '');
}

function budgetTile(S, ui) {
  const { total, reserved, guard, left } = budget(S);
  const top = Math.max(guard ?? 0, total + reserved, 0.000001), pct = (n) => (100 * n) / top;
  const meter = bar([[pct(total), guard !== null && total > guard ? 'var(--red)' : 'var(--accent)', 'spent'], [pct(reserved), 'var(--q3)', 'reserved by plans']], guard !== null ? `<i class="guard" style="left:${Math.min(99.4, pct(guard)).toFixed(2)}%" title="${E('guard ' + money(guard))}"></i>` : '', `${money(total)} spent of ${money(guard)}`);
  return tile('Budget', money(total), '', meter, E(guard === null ? 'no guard set' : left >= 0 ? `${money(left)} left after reserves` : `${money(-left)} over guard`));
}

function targetTile(S) {
  const caps = capsOf(S), n = caps.length;
  const states = caps.map((c) => capState(S, c)[0]), done = states.filter((s) => s === 'good').length;
  const gap = states.filter((s) => s === 'quiet').length, part = n - done - gap;
  if (!n) return tile('Target', '0', 'capabilities', bar([]), 'The journey in the contract holds no capabilities yet');
  return tile('Target', String(done), `/${n} capabilities done`, bar([[(100 * done) / n, 'var(--good)'], [(100 * part) / n, 'var(--q3)']], '', `${done} of ${n} capabilities done`), `${part} in work${gap ? `, ${gap} not started` : ''} · <a href="#/journey">Journey</a>`);
}

function running(S, ui) {
  const list = arr(mod(S, 'runs').running);
  const rows = list.slice(0, 10).map((r) => {
    const start = ms(r.started), end = ms(r.est_end);
    return `<tr><td class="nw">${r.late ? '<span class="t-stop txt">✕ Late</span>' : '● Running'}</td><td><b>${E(r.id)}</b></td><td>${E(short(r.what, 60))}</td><td>${E(r.where ?? '—')}</td><td>${r.task ? taskLink(S, r.task) : '—'}</td><td class="num nw">${start === null ? '—' : E(ago(r.started, ui.now).replace(' ago', ''))}</td><td class="num nw">${end === null ? '—' : E(end < ui.now ? 'was due ' + ago(r.est_end, ui.now) : ago(r.est_end, ui.now))}</td></tr>`;
  });
  const body = list.length
    ? table(['State', 'Run', 'What', 'Where', 'Task', 'Running', 'Est. end'], rows) + (list.length > 10 ? `<div class="small">+${list.length - 10} more</div>` : '') + '<div class="small foot-note">Late = past its estimated end. The command that collects each run is on the <a href="#/timeline">Timeline</a>.</div>'
    : empty('○ Idle · nothing running. Record a run with', HINT.run);
  const late = list.filter((r) => r.late).length;
  return fold(ui, 'ov.runs', 'Running now', list.length ? `${list.length} running${late ? `, <span class="txt t-stop">${late} late</span>` : ''}` : 'nothing', body, !list.length, ' data-card="runs"');
}

// the engine writes the word none when nothing is in the way
const waiting = (b) => (b && str(b).toLowerCase() !== 'none' ? b : '');

function handoff(S, ui) {
  const h = mod(S, 'sessions').handoff;
  if (!h) return fold(ui, 'ov.stop', 'Where we stopped', 'nothing recorded', empty('No handoff recorded yet. Leave one with', HINT.handoff), true, ' data-card="sessions"');
  const cell = (label, value, cls = '') => `<div${cls ? ` class="${cls}"` : ''}><h4>${label}</h4><div>${value ? E(value) : '<span class="faint">—</span>'}</div></div>`;
  const who = [h.who, ago(h.ts, ui.now)].filter(Boolean).map(E).join(', ');
  return fold(ui, 'ov.stop', 'Where we stopped', who + (waiting(h.blocked) ? ', <span class="txt t-stop">blocked</span>' : ''), `<div class="handoff">${cell('Did', h.did)}${cell('Next', h.next)}${cell('Why', h.why)}${cell('Blocked', waiting(h.blocked), waiting(h.blocked) ? 'blocked' : '')}</div>${h.task ? `<div class="small foot-note">On ${taskLink(S, h.task)}</div>` : ''}`, true, ' data-card="sessions"');
}

/** The reason without the task's own id in front of it, which the row already shows. */
function reason(a) {
  const why = str(a.why), id = str(a.id);
  const rest = id && why.startsWith(id) ? why.slice(id.length).replace(/^\s*(is|:)?\s*/, '') : why;
  return rest.replace(/^./, (x) => x.toUpperCase());
}

/** Every stop and warning, all listed so the count beside them is the count on the page; then the notes, which are never counted. */
function attention(S) {
  const all = arr(S.attention).filter(Boolean), tasks = byId(S), counted = needing(S);
  const sev = { stop: ['red', '✕'], warn: ['amber', '!'], info: ['blue', 'i'] };
  const row = (a) => {
    const [cls, glyph] = sev[a.tone] ?? sev.info;
    const href = str(a.href).startsWith('#/') ? str(a.href) : tasks.has(str(a.id)) ? taskHref(a.id) : '';
    const name = tasks.get(str(a.id))?.title;
    return `<div class="att"><span class="sev ${cls}" aria-label="${cls === 'red' ? 'stop' : cls === 'amber' ? 'warning' : 'note'}">${glyph}</span><div>${name ? `<a href="${E(href)}"><b>${E(a.id)}</b> ${E(short(name, 60))}</a><div class="small">${E(short(reason(a), 110))}</div>` : href ? `<a href="${E(href)}">${E(short(a.why, 110))}</a>` : E(short(a.why, 110))}</div></div>`;
  };
  const notes = all.filter((a) => !counted.includes(a));
  const patterns = on(S, 'knowledge') ? arr(mod(S, 'knowledge').patterns).filter((p) => num(p.count) > 1) : [];
  const recurring = patterns.length ? `<div class="small foot-note ruled">Recurring: ${patterns.slice(0, 5).map((p) => `${E(p.pattern)} ×${num(p.count)}`).join(' · ')}</div>` : '';
  return card('Needs attention', (counted.length ? `<div class="small">${needWords(counted.length)}</div><div>${counted.map(row).join('')}</div>` : '<div class="empty">✓ Clear</div>')
    + (notes.length ? `<h4>Also noted</h4><div>${notes.map(row).join('')}</div>` : '') + recurring);
}

/** What the project is measured on, and where each count stands. */
function goals(S) {
  const rows = inForce(std(S).goals).map((g) => `<tr data-href="${E(hrefTo('goals', g.id))}"><td><a href="${E(hrefTo('goals', g.id))}"><b>${E(g.id)}</b></a> ${E(short(g.text, 90))}</td><td>${g.now ? `<b>${E(g.now)}</b>` : '<span class="small">not measured yet</span>'}</td><td class="small">target ${E(g.target)}</td><td>${goalMet(g)}</td></tr>`);
  return card('Goals', rows.length ? `<table class="list"><tbody>${rows.join('')}</tbody></table>` : empty('No goal yet. Say what must be true, and how it is counted:', HINT.goal));
}

/** What a wave that may not start yet says: its work is filed and held back, so asking for more work would be wrong. */
const heldBack = (w) => `<div class="empty">Nothing can start yet: ${waveLink(w.id)} waits. ${E(arr(w.waits).join('; '))}</div>`;

/** The command that would finish the work in hand, or, with none in hand, the one that files some. */
function nothingFinished(S) {
  const live = tasksOf(S).find((t) => t.status === 'in_progress'), held = heldWave(S);
  if (!live && held) return `<div class="empty">Nothing finished yet: ${waveLink(held.id)} has not started.</div>`;
  return live ? empty('Nothing finished yet. Close the task in hand with', `ldgr done ${shq(live.id)} --evidence test:file-that-proves-it`) : empty('Nothing finished yet. File work with', HINT.task);
}

function finished(S, ui) {
  const list = tasksOf(S).filter((t) => t.status === 'passed' || t.status === 'completed')
    .map((t) => ({ t, at: t.verdict?.ts ?? t.last })).sort((a, b) => (ms(b.at) ?? 0) - (ms(a.at) ?? 0)).slice(0, 5);
  const spend = on(S, 'spend');
  const rows = list.map(({ t, at }) => `<tr data-href="${E(taskHref(t.id))}"><td><a href="${E(taskHref(t.id))}"><b>${E(t.id)}</b></a> ${E(short(t.title, 52))}<div class="small">${E(t.status === 'passed' ? 'passed' : 'awaiting verdict')}${t.who ? ' · ' + E(t.who) : ''}</div></td>${spend ? `<td class="num">${isNum(t.usd) && num(t.usd) > 0 ? E(money(t.usd)) : ''}</td>` : ''}<td class="num small nw">${E(ago(at, ui.now))}</td></tr>`);
  return fold(ui, 'ov.done', 'Recently finished', list.length ? `latest ${E(list[0].t.id)}, ${E(ago(list[0].at, ui.now))}` : 'nothing yet', rows.length ? `<table class="list"><tbody>${rows.join('')}</tbody></table>` : nothingFinished(S), !list.length);
}

function upNext(S) {
  const tasks = byId(S), next = arr(S.next).map((id) => tasks.get(str(id))).filter(Boolean);
  const rows = next.slice(0, 5).map((t) => `<tr data-href="${E(taskHref(t.id))}"><td><a href="${E(taskHref(t.id))}"><b>${E(t.id)}</b></a> ${E(short(t.title, 60))}</td><td class="num small nw">${E(short(t.wave ?? '', 16))}</td></tr>`);
  const foot = next.length ? `<div class="small foot-note">${plural(next.length, 'task')} ready · <a href="#/board">Board →</a></div>` : '';
  const held = heldWave(S);
  return card('Up next', (rows.length ? `<table class="list"><tbody>${rows.join('')}</tbody></table>` : held ? heldBack(held) : empty('Nothing is ready. File work with', HINT.task)) + foot);
}

export default function overview(S, ui) {
  const tiles = [on(S, 'journey') ? targetTile(S) : progressTile(S), on(S, 'recheck') ? trustTile(S, ui) : needsTile(S), velocityTile(S, ui), ...(on(S, 'spend') ? [budgetTile(S, ui)] : [])];
  const first = byId(S).get(str(arr(S.next)[0]));
  const lead = S.focus?.text ? `Focus · ${str(S.focus.text)}` : first ? `Next · ${str(first.id)} ${str(first.title)}` : '';
  // The project opens its own page: its name, and what it is for when the owner has said so.
  const purpose = str(S.north_star?.statement);
  const at = on(S, 'standards') ? obj(mod(S, 'standards').stage) : {};
  return `<div class="hero"><h2>${E(str(S.name))}</h2>${purpose ? `<p>${E(purpose)}</p>` : ''}</div><div class="title"><h2>Overview</h2>${at.name ? `<span class="pill" title="${E(at.why)}">Stage · ${E(at.name)}</span>` : ''}${lead ? `<span class="pill lead" title="${E(lead)}">${E(short(lead, 90))}</span>` : ''}</div>
<div class="stack"><div class="grid tiles n${tiles.length}">${tiles.join('')}</div>
${on(S, 'standards') ? goals(S) : ''}<div class="grid lead2">${attention(S)}${upNext(S)}</div>
${on(S, 'sessions') ? handoff(S, ui) : ''}${on(S, 'runs') ? running(S, ui) : ''}${finished(S, ui)}</div>`;
}
