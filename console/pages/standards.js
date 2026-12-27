// Goals & practices: what the project is measured on, the approach it takes, and the rules it holds to, with how each has done.
import { E, arr, obj, num, str, plural, on, mod, title, card, fold, table, empty, cmd, HINT, badge } from '../lib.js';

const CONFIDENCE = { here: ['good', 'Proven here'], elsewhere: ['info', 'Proven elsewhere'], new: ['warn', 'New: try it first'] };

function goals(list) {
  if (!list.length) return card('Goals', empty('No goal yet. Say what must be true, and how it is counted:', HINT.goal));
  return card('Goals', table(['', 'What must be true', 'Counted', 'Now', 'Target'], list.map((g) => `<tr><td><b>${E(g.id)}</b></td><td class="wrap">${E(g.text)}</td><td class="wrap">${E(g.measure)}</td><td class="nw">${g.now ? `<b>${E(g.now)}</b>` : '<span class="small">not measured yet</span>'}</td><td class="nw">${E(g.target)}</td></tr>`)));
}

function approach(a) {
  if (!a) return card('Approach', empty('Not stated yet. Say how it will be done, and how you will know:', HINT.approach));
  const [tone, word] = CONFIDENCE[a.confidence] ?? ['quiet', 'Not stated'];
  const unknown = arr(a.unknown).map((u) => `<div>${E(u)}</div>`).join('');
  return card('Approach', `<div class="handoff"><div><h4>How</h4><div>${E(a.text)}</div></div><div><h4>Tests</h4><div>${E(a.tests)}</div></div><div><h4>Confidence</h4><div>${badge(tone, word)}</div></div><div><h4>Not decided</h4>${unknown || '<div class="faint">Nothing open</div>'}</div></div>`);
}

const record = (p) => (num(p.judged) ? `${num(p.first)} of ${plural(num(p.judged), 'task')} passed first time` : E(p.basis));
const areaName = (a) => (a === 'all' ? 'Every task' : a === 'ui' || a === 'ai' ? a.toUpperCase() : str(a).replace(/-/g, ' ').replace(/^./, (x) => x.toUpperCase()));

/** What a recon has proposed and nobody has graded yet. */
function waiting(rows) {
  if (!rows.length) return '';
  return card('Proposed, waiting for a grade', table(['', 'Proposal', 'How it is checked', 'From'], rows.map((r) => `<tr><td><b>${E(r.id)}</b></td><td class="wrap">${E(r.text)}${arr(r.replaces).length ? `<div class="small">replaces ${E(arr(r.replaces).join(', '))}</div>` : ''}</td><td class="wrap small">${E(r.measure ? `${str(r.measure)}, target ${str(r.target)}` : r.check)}</td><td><a href="#/task/${E(r.proposed)}">${E(r.proposed)}</a></td></tr>`))
    + '<div class="small foot-note">These come into force when a different agent passes the task that proposed them.</div>');
}

function practices(S, ui, all) {
  const live = all.filter((p) => !p.superseded && !p.proposed), gone = all.filter((p) => p.superseded && !p.proposed);
  if (!live.length) return card('Practices', empty('None held yet. Start from a tested few:', HINT.standards));
  const areas = [...new Set(live.map((p) => str(p.area)))].sort((a, b) => (b === 'all') - (a === 'all') || a.localeCompare(b));
  const rows = (list) => table(['', 'Practice', 'Check', 'Record'], list.map((p) => `<tr${p.superseded ? ' class="superseded"' : ''}><td><b>${E(p.id)}</b></td><td class="wrap">${E(p.text)}${p.from ? `<div class="small">from ${/^K/.test(str(p.from)) ? 'lesson ' : ''}${E(p.from)}</div>` : ''}</td><td class="wrap small">${E(p.check)}</td><td class="small">${record(p)}</td></tr>`));
  return areas.map((a) => { const mine = live.filter((p) => str(p.area) === a); return fold(ui, `st.${a}`, areaName(a), plural(mine.length, 'practice'), rows(mine), a === 'all' || areas.length < 4); }).join('')
    + (gone.length ? fold(ui, 'st.gone', 'No longer held', String(gone.length), rows(gone), false) : '');
}

/** Lessons that keep coming back and are not a practice yet: what the project has learned but not acted on. */
function learned(S, all) {
  if (!on(S, 'knowledge')) return '';
  const k = mod(S, 'knowledge'), used = new Set(all.map((p) => p.from).filter(Boolean));
  const lessons = arr(k.lessons).filter((l) => !l.superseded);
  const due = arr(k.patterns).filter((p) => num(p.count) > 1 && !lessons.some((l) => l.pattern === p.pattern && used.has(l.id)));
  if (!due.length) return '';
  return card('Learned, not yet a practice', table(['Pattern', 'Times', 'Latest lesson'], due.map((p) => { const l = obj(lessons.filter((x) => x.pattern === p.pattern).sort((a, b) => str(b.ts).localeCompare(str(a.ts)))[0]); return `<tr><td><span class="chip">${E(p.pattern)}</span></td><td class="num">${num(p.count)}</td><td class="wrap">${E(l.text)} <span class="small">${E(l.id)}</span></td></tr>`; }))
    + `<div class="small foot-note">Give one a check and it reaches every task it applies to: ${cmd(HINT.practice)}</div>`);
}

export default function standards(S, ui) {
  const m = mod(S, 'standards'), all = arr(m.practices);
  return title('Goals & practices', 'Every task starts with the goals it moves and the practices for its area')
    + `<div class="stack">${waiting([...arr(m.goals), ...all].filter((r) => r.proposed && !r.superseded))}${goals(arr(m.goals).filter((g) => !g.superseded && !g.proposed))}${approach(m.approach ? obj(m.approach) : null)}${practices(S, ui, all)}${learned(S, all)}</div>`;
}
