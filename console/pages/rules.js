import { E, arr, obj, num, plural, title, card, table, badge, taskLink, empty, HINT, cmd } from '../lib.js';

export function northStar(S) {
  const n = obj(S.north_star);
  if (!n.statement && !n.positioning) return '';
  return card('North star', `${n.statement ? `<div class="statement">${E(n.statement)}</div>` : ''}${n.positioning ? `<div class="small">${E(n.positioning)}</div>` : ''}`);
}

export default function rules(S) {
  const r = obj(S.rules), warnings = arr(r.warnings), enforced = arr(r.enforced), dayOne = arr(r.day_one);
  const five = card('The rules of the ledger', arr(r.five).length ? `<ol class="five">${arr(r.five).map((x) => `<li>${E(x)}</li>`).join('')}</ol>` : `<div class="empty">No released contract holds the rules yet. Open one with ${cmd(HINT.draft)} then release it with ${cmd(HINT.release)}</div>`);
  const chips = (list) => list.map((x) => `<span class="chip">${E(x)}</span>`).join('');
  const hard = card('Enforced', `<h4>From day one · ${dayOne.length}</h4>${dayOne.length ? chips(dayOne) : '<div class="small">none listed</div>'}<h4>By decision · ${enforced.length}</h4>${enforced.length ? chips(enforced) : '<div class="small">none yet: a decision citing warnings turns a rule on</div>'}`);
  const rows = warnings.map((w) => `<tr><td><b>${E(w.rule)}</b></td><td class="num">${num(w.count)}</td><td class="wrap">${arr(w.tasks).map((t) => taskLink(S, t)).join(', ') || '—'}</td><td class="wrap">${E(w.text ?? '')}${w.fix ? `<div class="small">Fix: ${E(w.fix)}</div>` : ''}</td><td>${w.ready ? badge('warn', 'ready to enforce') : badge('quiet', 'warn mode')}</td></tr>`);
  const warn = card('Warnings', (rows.length ? table(['Rule', 'Times', 'Tasks', 'What happened', 'Status'], rows) : '<div class="empty">✓ No rule has warned yet.</div>')
    + `<div class="small foot-note">A rule in warn mode lets the work through and records why. After it warns on ${plural(num(r.ready_after, 3), 'separate task')} it is ready to enforce.</div>`);
  return title('Rules & path') + `<div class="stack">${northStar(S)}<div class="grid halves">${five}${hard}</div>${warn}</div>`;
}
