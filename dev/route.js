// The map of a real run on the Simulations page: the stops its work can pass, which of them this run reached, and who was there. What it reached
// is worked out in sim/route.mjs; here is only where each stop is drawn.
import { E, card, table } from '../console/lib.js';

const row = (n, y) => ({ [`${n}.ready`]: ['Ready', 120, y], [`${n}.doing`]: ['Doing', 270, y], [`${n}.done`]: ['Handed in', 420, y], [`${n}.grade`]: ['Graded', 570, y], [`${n}.passed`]: ['Passed', 720, y] });
/** Each stop: what it is called, and where. */
const STOPS = { ...row(1, 90), lesson: ['Lesson saved', 880, 90], '1.retry': ['Tried again', 270, 180], '1.why': ['Said why', 420, 180], '1.failed': ['Failed', 570, 180],
  ...row(2, 310), wave: ['Wave closed', 880, 310], cut: ['Cut off', 200, 400], go: ['ldgr go', 340, 400],
  ask: ['Asked a question', 120, 520], answered: ['Answered', 270, 520], twice: ['Failed twice the same way', 420, 520], owner: ['Owner asked', 570, 520], takeover: ['Taken over', 720, 520], dropped: ['Dropped', 880, 520] };
const LINES = [['main', 'M120 90H880M720 90V230Q720 244 706 244H64Q50 244 50 258V296Q50 310 64 310H880'], ['fail', 'M570 90V180H270V90'], ['lost', 'M270 310V355H200V400H340V355H270'], ['ask', 'M120 520H270'], ['twice', 'M420 520H570']];
const NAMES = [['Task 1: split a bill', 64, 38], ['Task 2: show it on a page', 64, 263], ['Failure', 610, 185], ['Lost memory', 380, 405], ['Other states an agent can meet', 64, 478]];
const STATE = { ok: 'reached, and done right', miss: 'due, and missed', none: 'not tested yet' };

function stop(id, stops) {
  const [name, x, y] = STOPS[id], s = stops[id], state = s?.state ?? 'none', who = (s?.who ?? []).join(', '), says = `${name}: ${STATE[state]}${who ? `, ${who}` : ''}`;
  const long = name.length > 20, under = y === 180 || y === 400 || y === 520, at = under ? [y + 27, y + 42] : [y - 31, y - 16];
  const label = long ? `<tspan x="${x}">Failed twice</tspan><tspan x="${x}" dy="15">the same way</tspan>` : E(name);
  return `<g class="rst r-${state}"><title>${E(says)}</title><circle cx="${x}" cy="${y}" r="9"/>${state === 'none' ? '' : `<text class="rk" x="${x}" y="${y + 4.5}">${state === 'ok' ? '✓' : '!'}</text>`}<text class="rn" x="${x}" y="${at[0]}">${label}</text>${who ? `<text class="rw" x="${x}" y="${at[1]}">${E(who)}</text>` : ''}</g>`;
}
const drawing = ({ stops }) => `<div class="dv-scroll"><svg class="dv-route" viewBox="0 14 990 560" role="img" aria-label="${E(Object.keys(STOPS).map((id) => `${STOPS[id][0]}: ${STATE[stops[id]?.state ?? 'none']}`).join('. '))}">${LINES.map(([id, d]) => `<path class="rl l-${id}" d="${d}"/>`).join('')}${NAMES.map(([n, x, y]) => `<text class="rh" x="${x}" y="${y}">${n}</text>`).join('')}${Object.keys(STOPS).map((id) => stop(id, stops)).join('')}</svg></div>`;
const key = Object.entries({ ok: 'Reached, done right', miss: 'Due, and missed', none: 'Not tested yet' }).map(([s, say]) => `<span class="rkey r-${s}"><i>${{ ok: '✓', miss: '!', none: '' }[s]}</i>${say}</span>`).join('');

export default function route(r) {
  const own = Object.keys(STOPS), n = (state) => own.filter((id) => (r.route.stops[id]?.state ?? 'none') === state).length;
  const story = r.route.story.map((s, i) => `<tr><td>${i + 1}</td><td class="dv-day"><b>${E(s.who)}</b></td><td>${E(s.model)}</td><td>${E(s.did)}${s.right === null ? '' : s.right ? ', and was right' : ', and was wrong'}</td></tr>`);
  return card(`What the last real run${r.route.name ? `, ${E(r.route.name)},` : ''} went through`, `<div class="dv-keys">${key}<span class="small">${n('ok')} of ${own.length} stops done right, ${n('miss')} missed, ${n('none')} not tested yet</span></div>${drawing(r.route)}${r.corrected ? `<p class="small">Corrected afterwards: ${E(r.corrected)}</p>` : ''}
${table(['', 'Agent', 'Model', 'What it did'], story)}<p class="small">H1 is Haiku at low effort: the model’s first letter, then the effort from 1, low, to 5, max.</p>`);
}
