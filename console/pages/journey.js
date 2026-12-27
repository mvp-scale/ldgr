// The two value pages, journey and people: the content structure of the kit's viewer in the console's look.
import { E, arr, obj, num, str, words, mod, title, card, table, bar, dot, capHref, capsOf, empty, plural, HINT, cmd } from '../lib.js';
import { northStar } from './rules.js';

export function capState(c) {
  const n = arr(c.tasks).length, passed = num(c.passed);
  if (!n) return ['quiet', 'no work filed'];
  if (passed === n) return ['good', 'all passed'];
  if (num(c.active)) return ['live', `${passed} of ${n} passed, in progress`];
  return ['warn', `${passed} of ${n} passed, waiting`];
}

export function journey(S) {
  const stages = arr(mod(S, 'journey').stages), head = title('Journey', stages.length ? 'stage, then domain, then capability' : '');
  if (!stages.length) return head + `<div class="stack">${northStar(S)}${card('', `<div class="empty">The contract holds no journey yet. Open a version to fill in with ${cmd(HINT.draft)} then release it with ${cmd(HINT.release)}</div>`)}</div>`;
  const cols = stages.map((s, i) => {
    const caps = arr(s.domains).flatMap((d) => arr(d.capabilities));
    const all = caps.reduce((n, c) => n + arr(c.tasks).length, 0), done = caps.reduce((n, c) => n + num(c.passed), 0);
    return `<section class="card stage"><h3>Stage ${i + 1}</h3><h4>${E(s.name)}</h4><div class="q" title="${E(s.goal)}">${E(s.question ?? '')}</div>${bar([[all ? (100 * done) / all : 0, 'var(--good)']], '', `${done} of ${all} tasks passed`)}<div class="small num">${done}/${all} tasks passed</div>${arr(s.domains).map((d) => `<div class="domain"><div class="dn" title="${E(d.definition || d.goal)}">${E(d.name)}</div>${arr(d.capabilities).map((c) => {
      const [t, say] = capState(c);
      return `<a class="cap" href="${E(capHref(c.id))}" aria-label="${E(`${str(c.name)}: ${say}`)}" title="${E(say)}">${dot(t)}<span class="cn">${E(c.name)}</span><span class="small num">${arr(c.tasks).length ? `${num(c.passed)}/${arr(c.tasks).length}` : ''}</span></a>`;
    }).join('') || '<div class="small faint">no capabilities</div>'}</div>`).join('')}</section>`;
  }).join('');
  const legend = '<div class="legend">' + [['good', 'all passed'], ['live', 'in progress'], ['warn', 'waiting'], ['quiet', 'no work filed']].map(([t, l]) => `<span>${dot(t)} ${l}</span>`).join('') + '</div>';
  return head + `<div class="stack">${northStar(S)}${legend}<div class="stages">${cols}</div></div>`;
}

export function people(S) {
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
  return title('People', any ? `${plural(personas.length, 'persona')} · ${plural(outcomes.length, 'outcome')}` : '')
    + (any ? `<div class="stack">${personas.length ? `<h3 class="sech">Who it serves</h3><div class="grid thirds">${personas.map(persona).join('')}</div>` : ''}${outcomes.length ? `<h3 class="sech">What they get</h3><div class="grid thirds">${outcomes.map(outcome).join('')}</div>` : ''}${moments.length ? card('Moments', table(['Moment', 'Stage', 'Who', 'Needs', 'Friction'], rows)) : ''}</div>`
      : card('', `<div class="empty">The contract has no experience overlay yet. Open a version with ${cmd(HINT.draft)} add experience.yaml to it, then ${cmd(HINT.release)}</div>`));
}

export const findCap = (S, id) => capsOf(S).find((c) => str(c.id) === id);
