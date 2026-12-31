// The Replay on one screen, in the owner's names. Three views move together: the Stack (what is proven), the Loop (which step) and the Map (where
// the run has been). With them the Player (its controls), the Step (what happened, and who) and the Record (what was typed, and what it wrote).
// The page never scrolls; the Map takes the height that is left. A phone has the longer page of replay.js instead.
import { E, badge } from '../console/lib.js';
import { STOPS, callMap } from '../console/callmap.js';
import { loop } from '../console/pages/how.js';
import { clampAt, went } from './replay.js';

const LETTERS = ['Learn', 'Do', 'Grade', 'Repeat'], ORDER = [['Goal', 34], ['Learn', 42], ['Do', 22], ['Grade', 44], ['Repeat', 52], ['Next', 34]];
const btn = (act, label, words, cls = 'hbtn', off = false) => `<button type="button" class="${cls}" data-replay="${act}" aria-label="${words}"${off ? ' disabled' : ''}>${label}</button>`;
const tabs = (tab) => `<span class="rspick" role="group" aria-label="What this page shows">${[['replay', 'Replay'], ['results', 'Results']].map(([id, say]) => `<button type="button" data-replay="tab" data-n="${id}" aria-pressed="${id === tab}">${say}</button>`).join('')}</span>`;

/** The blocks of How it works without their words: the Loop beside them has the names. */
const stack = (s) => `<div class="rsstack" title="${s.passed} of ${s.total} tasks proven">${loop({ counts: { passed: s.passed, total: s.total } }, LETTERS.indexOf(s.phase)).replace('viewBox="0 0 560 440"', 'viewBox="24 14 290 424"')}</div>`;

/** The line of the loop, names on it. The stretch just travelled draws itself; a fail or a lost memory goes back under it. */
function line(s) {
  const y = 15, x = ORDER.map((_, i) => 14 + i * 172), at = ORDER.findIndex(([n]) => n === s.phase);
  const part = (i, cls) => `<path class="rtrack ${cls}" pathLength="1" d="M${x[i] + 20 + ORDER[i][1] + 4} ${y}H${x[i + 1] - 15}"/>`;
  const back = (from, cls, words, wide) => { const mid = (x[1] + x[from]) / 2; return `<path class="rtrack ${cls} new" pathLength="1" d="M${x[from]} 28V38q0 10 -10 10H${x[1] + 10}q-10 0 -10 -10V29"/><path class="rtrack ${cls}" d="M${x[1] - 5} 34l5 -6 5 6"/><rect class="rsgap" x="${mid - wide / 2}" y="40" width="${wide}" height="16"/><text class="rturn ${cls}" x="${mid}" y="52.5">${words}</text>`; };
  const turn = s.turn === 'fail' ? back(s.phase === 'Grade' ? 3 : 4, 'c-failed', s.phase === 'Grade' ? 'Failed: say why, then try again' : 'Back to Learn, with the reason', 226) : s.turn === 'cut' ? back(2, 'c-stop', 'Memory gone', 92) : '';
  const stops = ORDER.map(([n], i) => `<g class="rstop${i === at ? ' on' : i < at ? ' past' : ''}"><circle cx="${x[i]}" cy="${y}" r="12.5"/><text class="rl" x="${x[i]}" y="${y + 4.5}">${n === 'Goal' ? '◎' : n === 'Next' ? '→' : n[0]}</text><text class="rname" x="${x[i] + 19}" y="${y + 4.5}">${n}</text></g>`).join('');
  return `<svg class="rsline" viewBox="0 0 930 58" role="img" aria-label="${E(`The loop, now at ${s.phase}${s.turn === 'fail' ? ', going back after a fail' : s.turn === 'cut' ? ', going back after its memory was lost' : ''}`)}">${ORDER.slice(1).map((_, i) => part(i, i < at ? `c-loop${i === at - 1 ? ' new' : ''}` : '')).join('')}${turn}${stops}</svg>`;
}

function player(r, at, { playing, speed }, tab) {
  const end = at === r.scenes.length - 1, bars = r.scenes.map((x, i) => `<button type="button" class="${i === at ? 'on' : i < at ? 'past' : ''}" data-replay="at" data-n="${i}" title="${E(x.title)}" aria-label="${i + 1}: ${E(x.title)}"${i === at ? ' aria-current="step"' : ''}></button>`).join('');
  return `<div class="rsbar">${btn('back', '←', 'Step back', 'hbtn', at === 0)}${btn('play', playing ? 'Pause' : end ? 'Again' : 'Play', playing ? 'Pause' : 'Play', 'hbtn main')}${btn('next', '→', 'Step on', 'hbtn', end)}${btn('speed', `${speed}×`, `Speed, now ${speed} times`)}<div class="rprog">${bars}</div><span class="small num">${at + 1} of ${r.scenes.length}</span>${tabs(tab)}</div>`;
}

const typed = (s) => (s.typed.length ? s.typed.map((c) => `<div class="hcmd${c.refused ? ' no' : ''}" title="${E(c.command)}">${c.refused ? '<b>Refused, then put right:</b> ' : ''}${E(c.command)}</div>`).join('') : `<div class="small">${s.phase === 'Next' ? 'Nothing: the run ends here.' : 'Typed by a script, before any agent came.'}</div>`);
/** The step in view; or, when somebody clicks a call this run never used, what that call is for. */
function told(s, picked) {
  if (picked) return { head: `<b>${E(picked)}</b> · a call of the map`, title: STOPS[picked].say, say: `Typed by ${STOPS[picked].who}.`, state: badge('quiet', 'Not used in this run'), typed: `<div class="hcmd">${E(STOPS[picked].type)}</div>`, lines: 'Nothing' };
  return { head: `${s.task ? `${E(s.task)} · try ${s.pass} · ` : ''}${E(s.phase)}${s.who ? ` · <b>${E(s.who)}</b> ${E(s.model)}` : ''}`, title: s.title, say: s.say, state: badge(...s.state), typed: typed(s), lines: s.lines.length ? E(s.lines.join(', ')) : 'Nothing: it only read' };
}

export default function screen(r, { tab = 'replay', at: asked = 0, playing = false, speed = 1, picked = null } = {}) {
  if (tab === 'results') return `<div class="rsbar"><span class="rsgrow"></span>${tabs(tab)}</div>`;
  const at = clampAt(r, asked), s = r.scenes[at], on = went(r, at), unused = picked && on.stops[picked] === 'no' ? picked : null, x = told(s, unused), used = Object.values(on.stops).filter((v) => v !== 'no').length;
  return `<div class="rs"><section class="rsband" aria-label="The Stack, the Loop, the Player and the Step">${stack(s)}<div class="rsmain">${line(s)}${player(r, at, { playing, speed }, tab)}
<div class="rsstep"><div class="small rswho"><span>${x.head}</span>${x.state}<span class="rsgrow"></span><span>${s.passed} of ${s.total} tasks proven</span></div><h2 class="hsay">${E(x.title)}</h2><p title="${E(x.say)}">${E(x.say)}</p></div></div></section>
<section class="rsmap" aria-label="The Map">${callMap({}, { call: unused ?? s.calls.at(-1) ?? 'go', went: on, bare: true })}<span class="small rsused">${E(r.name)}<br>${used} of ${Object.keys(on.stops).length} calls used</span></section>
<section class="rsrecord" aria-label="The Record"><h4>Typed</h4><div class="rstyped">${x.typed}</div><h4>In the ledger</h4><div class="rslines">${x.lines}</div></section></div>`;
}
