// The Replay on one screen, in the owner's names. Three views move together: the Stack (what is proven), the Loop (which step) and the Map (where
// the run has been). With them the Player (its controls), the Step (what happened, and who) and the Record (what was typed, and what it wrote).
// The page never scrolls; the Map takes the height that is left. A phone has the longer page of replay.js instead.
import { E, badge } from '../console/lib.js';
import { STOPS, callMap } from '../console/callmap.js';
import { loop } from '../console/pages/how.js';
import { clampAt, verbOf, went } from './replay.js';

const LETTERS = ['Learn', 'Do', 'Grade', 'Repeat'], ORDER = [['Goal', 34], ['Learn', 42], ['Do', 22], ['Grade', 44], ['Repeat', 52], ['Next', 34]];
const btn = (act, label, words, cls = 'hbtn', off = false) => `<button type="button" class="${cls}" data-replay="${act}" aria-label="${words}"${off ? ' disabled' : ''}>${label}</button>`;
const tabs = (tab) => `<span class="rspick" role="group" aria-label="What this page shows">${[['replay', 'Replay'], ['results', 'Results']].map(([id, say]) => `<button type="button" data-replay="tab" data-n="${id}" aria-pressed="${id === tab}">${say}</button>`).join('')}</span>`;

/** The blocks of How it works without their words: the Loop beside them has the names. */
const stack = (s) => `<div class="rsstack" title="${s.passed} of ${s.total} tasks proven">${loop({ counts: { passed: s.passed, total: s.total } }, LETTERS.indexOf(s.phase)).replace('viewBox="0 0 560 440"', 'viewBox="24 14 290 424"')}</div>`;

/** The line of the loop, names on it. The stretch just travelled draws itself; a fail or a lost memory goes back under it. */
function line(s, fresh, turning) {
  const y = 15, x = ORDER.map((_, i) => 14 + i * 172), at = ORDER.findIndex(([n]) => n === s.phase);
  const part = (i, cls) => `<path class="rtrack ${cls}" pathLength="1" d="M${x[i] + 20 + ORDER[i][1] + 4} ${y}H${x[i + 1] - 15}"/>`;
  const back = (from, cls, words, wide) => { const mid = (x[1] + x[from]) / 2; return `<path class="rtrack ${cls}${turning ? ' new' : ''}" pathLength="1" d="M${x[from]} 28V38q0 10 -10 10H${x[1] + 10}q-10 0 -10 -10V29"/><path class="rtrack ${cls}" d="M${x[1] - 5} 34l5 -6 5 6"/><rect class="rsgap" x="${mid - wide / 2}" y="40" width="${wide}" height="16"/><text class="rturn ${cls}" x="${mid}" y="52.5">${words}</text>`; };
  const turn = s.turn === 'fail' ? back(s.phase === 'Grade' ? 3 : 4, 'c-failed', s.phase === 'Grade' ? 'Failed: say why, then try again' : 'Back to Learn, with the reason', 226) : s.turn === 'cut' ? back(2, 'c-stop', 'Memory gone', 92) : '';
  const stops = ORDER.map(([n], i) => `<g class="rstop${i === at ? ' on' : i < at ? ' past' : ''}"><circle cx="${x[i]}" cy="${y}" r="12.5"/><text class="rl" x="${x[i]}" y="${y + 4.5}">${n === 'Goal' ? '◎' : n === 'Next' ? '→' : n[0]}</text><text class="rname" x="${x[i] + 19}" y="${y + 4.5}">${n}</text></g>`).join('');
  return `<svg class="rsline" viewBox="0 0 930 58" role="img" aria-label="${E(`The loop, now at ${s.phase}${s.turn === 'fail' ? ', going back after a fail' : s.turn === 'cut' ? ', going back after its memory was lost' : ''}`)}">${ORDER.slice(1).map((_, i) => part(i, i < at ? `c-loop${fresh && i === at - 1 ? ' new' : ''}` : '')).join('')}${turn}${stops}</svg>`;
}

function player(r, at, n, { playing, speed }, tab) {
  const end = at === r.scenes.length - 1, bars = r.scenes.map((x, i) => `<button type="button" class="${i === at ? 'on' : i < at ? 'past' : ''}" data-replay="at" data-n="${i}" title="${E(x.title)}" aria-label="${i + 1}: ${E(x.title)}"${i === at ? ' aria-current="step"' : ''}></button>`).join('');
  return `<div class="rsbar">${btn('back', '←', 'Step back', 'hbtn', at === 0 && n === 0)}${btn('play', playing ? 'Pause' : end ? 'Again' : 'Play', playing ? 'Pause' : 'Play', 'hbtn main')}${btn('next', '→', 'Step on', 'hbtn', end)}${btn('speed', `${speed}×`, `Speed, now ${speed} times`)}<div class="rprog">${bars}</div><span class="small num">${at + 1} of ${r.scenes.length}</span>${tabs(tab)}</div>`;
}

/** One line of the prompt: `ldgr <call>` stands out, its task is plain, the rest is quiet, and what came of it stands at the end. Pointing at it
 *  shows it whole. The name is left out of the command, since the prompt has it. */
function command({ command: c, refused, wrong, said, line: id }, who, cls) {
  const [, call, task = '', rest = ''] = /^(ldgr \S+)(?: ([A-Z]+\d+)\b)?\s*([^]*)$/.exec(c) ?? [null, c], came = refused ? `Refused: ${said || 'it says how to put it right'}` : wrong ? 'Let through, with a warning' : id ? `Saved as ${id}` : cls.includes('why') ? '' : 'Only read';
  return `<div class="rscmd ${cls}${refused || wrong ? ' no' : ''}" title="${E(c)}"><span class="rswhom">${E(who)} ❯</span><span class="rstext"><b>${E(call)}</b>${task ? ` <i>${E(task)}</i>` : ''} ${E(rest.replace(/\s*--who \S+/, '').trim())}</span><span class="rscame">${E(came)}</span></div>`;
}
/** The prompt, as a terminal shows it: the command being typed at the foot, and the one before it above. */
function prompt(r, at, n) {
  const all = r.scenes.slice(0, at + 1).flatMap((s, i) => s.typed.slice(0, i === at ? n + 1 : undefined).map((c) => [c, s.who])), here = r.scenes[at].typed.length > 0, last = here ? all.slice(-2) : all.slice(-1);
  const rows = last.map(([c, who], i) => command(c, who, here && i === last.length - 1 ? 'now' : 'past')); if (!here) rows.push('<div class="rscmd now"><span class="rswhom">❯</span><span class="rstext">The run ends here.</span></div>');
  return `${rows.length < 2 ? '<div class="rscmd past"></div>' : ''}${rows.join('')}`;
}

/** What this agent has in memory by now: how much of each layer LDGR has loaded since it was cleared, and how much that is in all; what the last
 *  command added stands out. Then how each element of the foundation stands. */
function memory(s, n) {
  const k = s.typed[n]?.knows, was = n > 0 ? s.typed[n - 1].knows?.load : null, chip = (cls, words) => `<span class="${cls}">${words}</span>`;
  if (!k?.load) return `<div class="rsknows"><b>Memory</b><span>${s.who === 'setup' || s.model === 'script' && !s.typed.length ? 'nothing to load: a script' : s.phase === 'Next' ? '—' : 'not kept for this one'}</span></div>`;
  const levels = Object.entries(k.load).map(([layer, level]) => chip(level === 'none' ? 'off' : level === (was?.[layer] ?? 'none') ? 'had' : 'new', `${E(layer)} <b>${E(level)}</b>`)).join('');
  // The elements that are the owner's are the most: they are counted when all are, and named only where one stands apart.
  const all = Object.entries(s.foundation ?? {}), named = (state) => all.filter(([, x]) => x === state).map(([name]) => name), states = [...new Set(all.map(([, state]) => state))];
  const says = states.map((state) => `<b>${E(state)}</b> ${E(named(state).length === all.length ? 'all five' : named(state).join(', '))}`).join(' · ');
  return `<div class="rsknows" title="How much of each layer it has loaded since it was cleared: full; focus, the part this round needs; link, only the command to get it; or none. Estimated: four letters to a token."><b>Memory</b>${levels}<span class="had" title="About how much LDGR has told this agent since it was cleared, and how much of that the command above added. Four letters count as one token.">Read <b class="num">${k.tokens}</b> tokens, <i>+${s.typed[n].tokens}</i></span>${says ? `<span class="rsfive">${says}</span>` : ''}</div>`;
}

/** Where a step is decided: until that command is typed, the state and the way back are not told. */
const DECIDES = ['verdict', 'postmortem', 'done'];
const settledAt = (s) => { const i = s.typed.findIndex((c) => !c.refused && DECIDES.includes(verbOf(c))); return i < 0 ? s.typed.length - 1 : i; };
export const lastOf = (r, at) => Math.max(0, r.scenes[at].typed.length - 1);

/** The step in view; or, when somebody clicks a call this run never used, what that call is for. */
function told(s, picked) {
  if (picked) return { head: `<b>${E(picked)}</b> · a call of the map`, title: STOPS[picked].say, say: `Typed by ${STOPS[picked].who}.`, state: badge('quiet', 'Not used in this run') };
  return { head: `${s.task ? `${E(s.task)} · try ${s.pass} · ` : ''}${E(s.phase)}${s.who ? ` · <b>${E(s.who)}</b> ${E(s.model)}` : ''}`, title: s.title, say: s.say, state: badge(...s.state) };
}

/** The runs that can be played, to choose from. */
const chooser = (runs, on) => (runs.length < 2 ? '' : `<span class="rspick" role="group" aria-label="Which run plays">${runs.map(({ id, say }) => `<button type="button" data-replay="run" data-n="${E(id)}" aria-pressed="${id === on}">${E(say)}</button>`).join('')}</span>`);

export default function screen(r, { tab = 'replay', at: asked = 0, n: nth = 0, playing = false, speed = 1, picked = null, run = '' } = {}, runs = []) {
  if (tab === 'results') return `<div class="rsbar"><span class="rsgrow"></span>${tabs(tab)}</div>`;
  const at = clampAt(r, asked), n = Math.min(nth, lastOf(r, at)), whole = r.scenes[at], before = r.scenes[at - 1], settled = !before || n >= settledAt(whole), s = settled ? whole : { ...whole, turn: null, passed: before.passed, state: ['live', 'Under way'] };
  const on = went(r, at, n), unused = picked && on.stops[picked] === 'no' ? picked : null, x = told(s, unused), used = Object.values(on.stops).filter((v) => v !== 'no').length;
  return `<div class="rs"><section class="rsband" aria-label="The Stack, the Loop, the Player and the Step">${stack(s)}<div class="rsmain">${line(s, n === 0, n === settledAt(whole))}${player(r, at, n, { playing, speed }, tab)}
<div class="rsstep"><div class="small rswho"><span>${x.head}</span>${x.state}<span class="rsgrow"></span><span>${s.passed} of ${s.total} tasks proven</span></div><h2 class="hsay">${E(x.title)}</h2><p title="${E(x.say)}">${E(x.say)}</p></div></div></section>
<section class="rsrecord" aria-label="The Record: each command as it is typed, and what came of it">${unused ? `<div class="rscmd past"></div>${command({ command: STOPS[unused].type }, 'for example', 'now why')}` : prompt(r, at, n) + memory(whole, n)}</section>
<section class="rsmap" aria-label="The Map">${callMap({}, { call: unused ?? Object.keys(on.stops).find((id) => on.stops[id] === 'now') ?? 'go', went: on, bare: true })}<span class="small rsused">${chooser(runs, run) || `${E(r.name)}<br>`}${used} of ${Object.keys(on.stops).length} calls used</span></section></div>`;
}
