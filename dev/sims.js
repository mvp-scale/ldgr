// The Simulations page, #/sims: what each simulation proves and how its latest run went. #/sims/<folder> is one kept run, with every call it
// typed and what LDGR answered. Only with `serve --dev`.
import { E, arr, badge, card, chosen as filtered, controls, costOf, day, empty, fold, labelled, picker, plural, table } from '../console/lib.js';
import { LINES, STOPS } from '../console/callmap.js';
import replay, { planned } from './replay.js';
import onOne, { which } from './screen.js';

/** The replay: on one screen, or on a phone as the longer page, with the choice of run above it. */
export const played = (r, play, ui, runs) => (ui.narrow ? `${which(r, runs, play.run, play.kept)}${replay(r, play, ui)}` : onOne(r, play, runs));
/** The runs that can be played, and the one chosen: the chain first, since it goes everywhere. Random plan is one choice over every kept run of
 *  the walk, each named by its folder. */
const SAY = { chain: 'The chain', real: 'Real agents', random: 'Random plan' };
export const playable = (list) => { const all = arr(list).filter((r) => r.route); return all.filter((r, i) => all.findIndex((x) => x.id === r.id) === i).map((r) => ({ id: r.id, say: SAY[r.id] ?? r.title, ...(r.id === 'random' ? { kept: all.filter((x) => x.id === r.id).map((x) => x.folder) } : {}) })); };
export const chosen = (list, id, folder) => { const all = arr(list).filter((r) => r.route); return all.find((r) => r.id === id && r.folder === folder) ?? all.find((r) => r.id === id) ?? all.find((r) => r.id === 'chain') ?? all[0]; };
const STATE = { held: ['good', 'Held'], missed: ['warn', 'Missed'], broken: ['stop', 'Broken'], none: ['quiet', 'Not run'] };
/** A random plan that missed a rule broke, as the Replay says it. */
const saidState = (r) => (r.id === 'random' && r.state === 'missed' ? ['stop', 'Broke'] : STATE[r.state]);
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
/** The address of one kept run. */
const runAt = (folder) => `#/sims/${encodeURIComponent(folder)}`;
const name = (r) => (r.route ? `<a href="${runAt(r.folder)}"><b>${E(r.title)}</b></a>` : `<b>${E(r.title)}</b>`);
const row = (r) => `<tr${r.route ? ` data-href="${runAt(r.folder)}"` : ''}><td>${name(r)}<div class="small">${E(r.proves)}</div></td><td>${E(r.how)}</td><td>${badge(...saidState(r))}</td><td>${E(score(r))}</td><td>${E(r.state === 'none' ? '—' : r.usd ? costOf(r.usd) : 'free')}</td><td class="dv-day">${E(day(r.at))}</td></tr>`;
const missed = (r, ui) => fold(ui, `sims.${r.id}.${r.title}`, r.title, plural(r.misses.length, 'miss', 'misses'),
  table(['What did not hold', 'What was seen'], r.misses.map((m) => `<tr><td>${E(clip(m.what))}</td><td>${E(clip(m.seen))}</td></tr>`)), r.id === 'real');

/** Every call of a run in the order typed, each with where the Replay shows it; `why` on the one that broke a rule. */
export const callsOf = (route) => route.scenes.flatMap((s, at) => s.typed.map((c, n) => ({ ...c, at, n, who: s.who, why: s.broke === n ? s.why : null })));
const answerOf = (c) => (c.refused ? 'refused' : c.warned || c.wrong ? 'warned' : 'taken');
const ANSWER = { taken: ['good', 'Taken'], warned: ['warn', 'Warned'], refused: ['stop', 'Refused'] };
/** LDGR's own words in one line, the line that matters, and whole on a click. An older record kept only why it refused. */
function words(c) {
  const all = c.answer?.trim();
  if (!all) return `<div class="small">${c.said ? `refused: ${E(c.said)} · ` : ''}answer not kept</div>`;
  const one = all.split('\n').find((l) => l.startsWith(c.refused ? 'refused:' : 'warned:')) ?? all.split('\n')[0];
  return `<details class="rnsaid"><summary>${E(one)}</summary><pre>${E(all)}</pre></details>`;
}
/** The station a call stands on, in the colour of its line on the map, so that the way through it is seen. */
function station(call) {
  const line = LINES.find((l) => l.calls.includes(call));
  return line ? `<td class="rnstn c-${line.id}"><i></i>${E(STOPS[call].name ?? call)}</td>` : '<td class="rnstn off" title="this command has no station on the map"><i></i>off the map</td>';
}
const broke = (w) => (w ? `<div class="rnwhy"><b>${E(w.rule)}.</b> Expected: ${E(w.expected)}.${w.seen ? ` ${w.by}: ${E(w.seen)}` : ''}</div>` : '');
const call = (c, i) => `<tr id="call-${i}"${c.why ? ' class="broke"' : ''}><td><button type="button" class="link num" data-run="call" data-n="${i}" title="Play the run from this call">${i + 1}</button></td><td class="nw">${E(c.who)}</td><td class="rncall"><code>${E(c.command)}</code>${words(c)}${broke(c.why)}</td>${station(c.call)}<td class="nw">${badge(...ANSWER[answerOf(c)])}${c.did ? ` <span class="rndid${c.did.includes('work failed') ? ' bad' : ''}">${E(c.did)}</span>` : ''}</td></tr>`;
/** Held or broke, and on which rule. */
function verdict(r, calls) {
  const say = saidState(r), at = calls.findIndex((c) => c.why);
  const rules = r.misses.map((m) => m.what).join(', ') || 'every rule kept';
  return `<p class="rnheld">${badge(...say)} ${E(clip(rules))}${at < 0 ? '' : ` <button type="button" class="rsgo" data-run="broke" data-n="${at}">Show it</button>`}</p>`;
}
/** The calls a count of the plan line stands for (route.mjs): a choice of the filter only while it is the one chosen. */
const KINDS = { fail: 'Failed grades', cleared: 'Cleared half way', asked: 'Questions for the owner', dropped: 'Dropped tasks', twice: 'Two at once', mistake: 'Mistakes made on purpose' };
/** An address under the page: the run's folder and, after a link of its plan line, which of its calls. */
export const addressed = (open) => String(open ?? '').split('/');
/** One kept run: its plan, how it went, and its calls, all, refused, warned or one agent's. */
function opened(r, ui, only) {
  const calls = callsOf(r.route), page = `sims:${r.folder}`, count = (x) => calls.filter((c) => answerOf(c) === x).length;
  const asked = only ?? ui.filters?.[page], seen = only ? { ...ui, filters: { ...ui.filters, [page]: only } } : ui, is = (c, key) => c.is?.includes(key);
  const who = [...new Set(calls.map((c) => c.who))].map((w) => [`who:${w}`, w, calls.filter((c) => c.who === w).length]);
  const options = [['all', 'All calls', calls.length], ['refused', 'Refused', count('refused')], ['warned', 'Warned', count('warned')], ...who, ...(Object.hasOwn(KINDS, asked ?? '') ? [[asked, KINDS[asked], calls.filter((c) => is(c, asked)).length]] : [])], want = filtered(page, seen, options);
  const shown = calls.map((c, i) => [c, i]).filter(([c]) => want === 'all' || want === answerOf(c) || want === `who:${c.who}` || is(c, want));
  const sum = `${plural(calls.length, 'call')}: ${count('taken')} taken, ${count('warned')} warned, ${count('refused')} refused`;
  return `<div class="dv-head"><p><a href="#/sims">← All results</a></p><h2>${E(r.route.plan.title)}</h2><p>${planned(r.route.plan, r.folder)}</p></div>${verdict(r, calls)}${r.corrected ? `<p class="small">Corrected afterwards: ${E(r.corrected)}</p>` : ''}
${controls(sum, picker(page, seen, 'Which calls', options))}${card('', `<div class="rncalls">${labelled(['#', 'Who', 'Command, and what LDGR said', 'Station', 'Answer'], shown.map(([c, i]) => call(c, i)))}</div>`)}`;
}
/** The page of one run: `full` is it with its answers, null while it is read, and left out where the list has them. */
function one(list, ui, full) {
  const [folder, only] = addressed(ui.open);
  const back = (say) => `<div class="dv dv-sims"><p><a href="#/sims">← All results</a></p>${empty(say)}</div>`;
  if (full === null) return back('Loading the run.');
  const listed = list.find((x) => x.folder === folder);
  if (full?.error && listed) return back(`The run could not be read: ${full.error}`);
  const r = full?.error ? null : full ?? listed;
  return r?.route ? `<div class="dv dv-sims">${opened(r, ui, only)}</div>` : back(`No kept run is called ${folder}.`);
}

/** `list` is null until it has been fetched. */
export default function sims(list, { failed = '', ui = {}, play = {}, full } = {}) {
  if (!list) return failed ? empty(`The results could not be read: ${failed}`) : empty('Loading the results.');
  if (ui.open) return one(list, ui, full);
  const [say, more] = headline(arr(list)), misses = list.filter((r) => r.misses.length), run1 = chosen(list, play.run, play.kept), real = list.find((r) => r.id === 'real'), fits = run1 && !ui.narrow;
  const head = `<div class="dv-head"><h2>${E(say)}</h2><p>${E(more)}</p></div>`, run = run1 ? `<div id="replay" class="stack">${played(run1.route, { ...play, run: run1.id, kept: run1.folder }, ui, playable(list))}</div>` : '', fixed = real?.corrected ? `<p class="small">Corrected afterwards: ${E(real.corrected)}</p>` : '';
  const results = `${card('', labelled(['Simulation', 'Who does the work', 'Result', 'Score', 'Cost', 'Last run'], list.map(row)))}${misses.map((r) => missed(r, ui)).join('')}`;
  if (fits) return `<div class="dv dv-sims">${run}${play.tab === 'results' ? head + fixed + results : ''}</div>`;
  return `<div class="dv dv-sims">${head}${run}${fixed}${results}</div>`;
}
