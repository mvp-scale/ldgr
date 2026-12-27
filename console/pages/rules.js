import { E, arr, obj, num, plural, day, ago, stamp, std, title, card, table, badge, taskLink, decisionLink, evidenceLink, HINT, cmd } from '../lib.js';

export function northStar(S) {
  const n = obj(S.north_star);
  if (!n.statement && !n.positioning) return '';
  return card('North star', `${n.statement ? `<div class="statement">${E(n.statement)}</div>` : ''}${n.positioning ? `<div class="small">${E(n.positioning)}</div>` : ''}`);
}

/** Whether the rules can still change: who locked the project and with which decision, or the stage it has reached and why. */
function lock(S) {
  const m = std(S), l = m.lock ? obj(m.lock) : null, at = obj(m.stage);
  if (l) return card('Lock', `<div>Locked by <b>${E(l.who ?? 'the owner')}</b> on ${E(day(l.ts))}${l.id ? ` · decision ${decisionLink(l.id)}` : ''}</div><div class="small">A locked project holds its rules: the goals, the approach, the practices and what it is built on. None of them changes, and no pick, swap or yes is taken, until the owner unlocks it. The work goes on.</div>`);
  return at.name ? card('Lock', `<div>Not locked. Stage: <b>${E(at.name)}</b></div>${at.why ? `<div class="small">${E(at.why)}</div>` : ''}`) : '';
}

/** Each time the owner let one task past a rule, and on what grounds. */
function exceptions(S, ui) {
  const list = arr(S.exceptions).filter(Boolean);
  if (!list.length) return '';
  return card('Exceptions', table(['Task', 'Rule', 'Why', 'By', 'Evidence', 'When'], list.map((x) => `<tr><td>${x.task ? `<b>${taskLink(S, x.task)}</b>` : '—'}</td><td><span class="chip">${E(x.rule)}</span></td><td class="wrap">${E(x.text)}</td><td class="small">${E(x.who ?? '')}</td><td class="small wrap">${arr(x.evidence).map(evidenceLink).join(', ') || '—'}</td><td class="small nw" title="${E(stamp(x.ts))}">${E(ago(x.ts, obj(ui).now))}</td></tr>`))
    + '<div class="small foot-note">An exception lets one task past one rule, once. Past wave-not-ready, that one start opens the wave for the rest of its tasks.</div>');
}

export default function rules(S, ui) {
  const r = obj(S.rules), warnings = arr(r.warnings), enforced = arr(r.enforced), dayOne = arr(r.day_one);
  const five = card('The rules of the ledger', arr(r.five).length ? `<ol class="five">${arr(r.five).map((x) => `<li>${E(x)}</li>`).join('')}</ol>` : `<div class="empty">No released contract holds the rules yet. Open one with ${cmd(HINT.draft)} then release it with ${cmd(HINT.release)}</div>`);
  const chips = (list) => list.map((x) => `<span class="chip">${E(x)}</span>`).join('');
  const hard = card('Enforced', `<h4>From day one · ${dayOne.length}</h4>${dayOne.length ? chips(dayOne) : '<div class="small">none listed</div>'}<h4>By decision · ${enforced.length}</h4>${enforced.length ? chips(enforced) : '<div class="small">none yet: a decision citing warnings turns a rule on</div>'}`);
  const rows = warnings.map((w) => `<tr><td><b>${E(w.rule)}</b></td><td class="num">${num(w.count)}</td><td class="wrap">${arr(w.tasks).map((t) => taskLink(S, t)).join(', ') || '—'}</td><td class="wrap">${E(w.text ?? '')}${w.fix ? `<div class="small">Fix: ${E(w.fix)}</div>` : ''}</td><td>${w.ready ? badge('warn', 'ready to enforce') : badge('quiet', 'warn mode')}</td></tr>`);
  const warn = card('Warnings', (rows.length ? table(['Rule', 'Times', 'Tasks', 'What happened', 'Status'], rows) : '<div class="empty">✓ No rule has warned yet.</div>')
    + `<div class="small foot-note">A rule in warn mode lets the work through and records why. After it warns on ${plural(num(r.ready_after, 3), 'separate task')} it is ready to enforce.</div>`);
  return title('Rules') + `<div class="stack">${northStar(S)}<div class="grid halves">${five}${hard}</div>${lock(S)}${warn}${exceptions(S, ui)}</div>`;
}
