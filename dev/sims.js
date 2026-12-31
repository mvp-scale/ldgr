// The Simulations page, #/sims: what each simulation proves and how its latest run went. Only with `serve --dev`.
import { E, arr, badge, card, costOf, day, empty, fold, plural, table } from '../console/lib.js';
import replay from './replay.js';
import { chooser, look } from './looks.js';

/** The replay in the version chosen; a phone always has the first, which scrolls. */
export const played = (r, play, ui) => (ui.narrow || (play.look ?? '1') === '1' ? `${ui.narrow ? '' : chooser('1')}${replay(r, play, ui)}` : look(r, play));

const STATE = { held: ['good', 'Held'], missed: ['warn', 'Missed'], broken: ['stop', 'Broken'], none: ['quiet', 'Not run'] };
const score = (r) => (r.state === 'none' ? '—' : `${r.ok} of ${r.of} ${r.unit}`);
/** Agents type the long path; a person reads the short one. */
const brief = (s) => String(s ?? '').replace(/node \S*ldgr\.mjs( ldgr)?/g, 'ldgr');
const clip = (s) => { const t = brief(s); return t.length > 220 ? `${t.slice(0, 219)}…` : t; };

function headline(list) {
  const real = list.find((r) => r.id === 'real');
  if (!real || real.state === 'none') return ['No real run yet.', 'The owner starts one: node sim/real.mjs'];
  if (!real.of) return ['The last real run broke, so it proves nothing either way.', 'Open it below to see why.'];
  if (!real.ok) return ['No real run has held every mark yet.', real.of < 5 ? 'Fewer than five runs is a first look, not proof. What was missed is below.' : 'What was missed is below.'];
  return [`Real agents finished the project in ${real.ok} of ${plural(real.of, 'run')}.`, real.of < 5 ? 'Fewer than five runs is a first look, not proof.' : `${real.broken ? `${plural(real.broken, 'more run')} broke and did not count. ` : ''}Each agent had only ldgr go to guide it.`];
}
const row = (r) => `<tr><td><b>${E(r.title)}</b><div class="small">${E(r.proves)}</div></td><td>${E(r.how)}</td><td>${badge(...STATE[r.state])}</td><td>${E(score(r))}</td><td>${E(r.state === 'none' ? '—' : r.usd ? costOf(r.usd) : 'free')}</td><td class="dv-day">${E(day(r.at))}</td></tr>`;
const missed = (r, ui) => fold(ui, `sims.${r.id}.${r.title}`, r.title, plural(r.misses.length, 'miss', 'misses'),
  table(['What did not hold', 'What was seen'], r.misses.map((m) => `<tr><td>${E(clip(m.what))}</td><td>${E(clip(m.seen))}</td></tr>`)), r.id === 'real');

/** `list` is null until it has been fetched. */
export default function sims(list, { failed = '', ui = {}, play = {} } = {}) {
  if (!list) return failed ? empty(`The results could not be read: ${failed}`) : empty('Loading the results.');
  const [say, more] = headline(arr(list)), misses = list.filter((r) => r.misses.length), real = list.find((r) => r.route), fits = real && !ui.narrow && (play.look ?? '1') !== '1';
  const head = `<div class="dv-head"><h2>${E(say)}</h2><p>${E(more)}</p></div>`, run = real ? `<div id="replay" class="stack">${played(real.route, play, ui)}</div>` : '', fixed = real?.corrected ? `<p class="small">Corrected afterwards: ${E(real.corrected)}</p>` : '';
  const results = `${card('', table(['Simulation', 'Who does the work', 'Result', 'Score', 'Cost', 'Last run'], list.map(row)))}${misses.map((r) => missed(r, ui)).join('')}`;
  if (fits) return `<div class="dv dv-sims">${run}${play.tab === 'results' ? head + fixed + results : ''}</div>`;
  return `<div class="dv dv-sims">${head}${run}${fixed}${results}</div>`;
}
