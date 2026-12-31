// The journey, seen by phase or by the people who go through it.
import { E, arr, obj, num, str, words, on, mod, controls, card, table, bar, dot, capHref, capState, plural, HINT, cmd, tells, aside, sentences, switcher } from '../lib.js';
import { earlier, notYet, partOf, proposed } from './pitch.js';

function phases(S, ui) {
  const stages = arr(mod(S, 'journey').stages), head = controls(stages.length ? plural(stages.length, 'phase') : '', '', switcher('journey', ui));
  if (!stages.length) return head + card('', `<div class="empty">The contract holds no journey yet. Open a version to fill in with ${cmd(HINT.draft)} then release it with ${cmd(HINT.release)}</div>`);
  const cols = stages.map((s, i) => {
    const caps = arr(s.domains).flatMap((d) => arr(d.capabilities));
    const all = caps.reduce((n, c) => n + num(c.total), 0), done = caps.reduce((n, c) => n + num(c.passed), 0), says = sentences(obj(S.counts).says, 'passed', 'total');
    return `<section class="card stage"><h3>Phase ${i + 1}</h3><h4>${E(s.name)}</h4><div class="q" title="${E(s.goal)}">${E(s.question ?? '')}</div>${bar([[all ? (100 * done) / all : 0, 'var(--good)']], '', `${done} of ${all} tasks passed`)}<div class="small num"${tells(says)}>${done}/${all} tasks passed</div>${aside(says)}${arr(s.domains).map((d) => `<div class="domain"><div class="dn" title="${E(d.definition || d.goal)}">${E(d.name)}</div>${arr(d.capabilities).map((c) => {
      const [t, say] = capState(S, c);
      return `<a class="cap" href="${E(capHref(c.id))}" aria-label="${E(`${str(c.name)}: ${say}`)}" title="${E(say)}">${dot(t)}<span class="cn">${E(c.name)}</span><span class="small num">${num(c.total) ? `${num(c.passed)}/${num(c.total)}` : ''}</span></a>`;
    }).join('') || '<div class="small faint">no capabilities</div>'}</div>`).join('')}</section>`;
  }).join('');
  const legend = '<div class="legend">' + [['good', 'all passed'], ['live', 'in work, an agent on it'], ['warn', 'in work'], ...(on(S, 'recheck') ? [['stop', 'no longer holds']] : []), ['quiet', 'not started']].map(([t, l]) => `<span>${dot(t)} ${l}</span>`).join('') + '</div>';
  return head + `<div class="stack">${legend}<div class="stages">${cols}</div></div>`;
}

function people(S, ui) {
  const p = obj(mod(S, 'journey').people), personas = arr(p.personas), outcomes = arr(p.outcomes), moments = arr(p.moments);
  const names = new Map(personas.map((x) => [str(x.id), str(x.name ?? x.id)]));
  const chips = (list) => arr(list).map((x) => `<span class="chip">${E(words(x))}</span>`).join('');
  const persona = (x) => {
    const m = x.mental_state, state = typeof m === 'string' ? m : obj(m).state, basis = obj(m).basis;
    return card('', `<h4 class="name">${E(x.name ?? x.id)}</h4>${state ? `<div>${E(state)}${basis ? ` <span class="small">(${E(basis)})</span>` : ''}</div>` : ''}${['drives', 'frictions', 'delights'].map((k) => (arr(x[k]).length ? `<h5>${k}</h5>${chips(x[k])}` : '')).join('')}`);
  };
  const outcome = (o) => card('', `<h4 class="name">${E(o.name ?? o.id)}</h4>${arr(o.personas).length ? `<div class="small">for ${arr(o.personas).map((id) => E(names.get(str(id)) ?? id)).join(', ')}</div>` : ''}${arr(o.measures).length ? `<h5>measured by</h5>${chips(o.measures)}` : ''}`);
  const stageName = (id) => arr(mod(S, 'journey').stages).find((s) => s.id === id)?.name ?? id;
  const rows = moments.flatMap((m) => {
    const views = Object.entries(obj(m.viewpoints));
    return (views.length ? views : [['', {}]]).map(([who, v]) => `<tr><td><b>${E(m.id)}</b></td><td>${E(stageName(m.stage) ?? '—')}</td><td>${E(names.get(who) ?? who) || '—'}</td><td class="wrap">${E(obj(v).needs ?? '—')}</td><td class="wrap">${E(obj(v).friction ?? '—')}</td></tr>`);
  });
  const any = personas.length || outcomes.length || moments.length;
  return controls(any ? `${plural(personas.length, 'persona')} · ${plural(outcomes.length, 'outcome')}` : '', '', switcher('journey', ui))
    + (any ? `<div class="stack">${personas.length ? `<h3 class="sech">Who it serves</h3><div class="grid thirds">${personas.map(persona).join('')}</div>` : ''}${outcomes.length ? `<h3 class="sech">What they get</h3><div class="grid thirds">${outcomes.map(outcome).join('')}</div>` : ''}${moments.length ? card('Moments', table(['Moment', 'Phase', 'Who', 'Needs', 'Friction'], rows)) : ''}</div>`
      : card('', `<div class="empty">The contract has no experience overlay yet. Open a version with ${cmd(HINT.draft)} add experience.yaml to it, then ${cmd(HINT.release)}</div>`));
}

/** The journey as the foundation holds it: its phases in order, each with its areas, and who goes through it. */
const drawn = (r) => `${r.people ? `<div class="small">Who goes through it: <b>${E(r.people)}</b></div>` : ''}<div class="stages">${arr(r.phases).map((p, i) => `<section class="card stage"><h3>Phase ${i + 1}</h3><h4>${E(p.name)}</h4>${arr(p.areas).map((a) => `<div class="cap"><span class="cn">${E(a)}</span></div>`).join('')}</section>`).join('')}</div>`;
function ours(S, ui) {
  const p = partOf(S, 'journey');
  if (!p?.row && !p?.proposal) return notYet('What does the customer go through, from first step to last?', ` ${cmd(HINT.foundation)}`, p);
  return `<div class="stack">${p.row ? drawn(p.row) : ''}${proposed(S, p, drawn)}${earlier(p, ui, drawn)}</div>`;
}

/** Work tied to a journey in the contract is drawn from there; else the journey is the foundation's. */
export default (S, ui) => (!on(S, 'journey') || (!arr(mod(S, 'journey').stages).length && on(S, 'foundation')) ? ours : ui.view === 'people' ? people : phases)(S, ui);
