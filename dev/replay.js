// A real run, played: one compact loop that branches only where the run did, and under it the map of How it works, lit as far as the run has
// come. The scenes are made in sim/route.mjs. Pages are strings; register.js moves the state { at, playing, speed, picked }.
import { E, badge, card, plural } from '../console/lib.js';
import { STOPS, callMap } from '../console/callmap.js';
import { loop } from '../console/pages/how.js';

const LETTERS = ['Learn', 'Do', 'Grade', 'Repeat'], ORDER = ['Goal', ...LETTERS, 'Next'];
export const PACE = 2400, SPEEDS = [1, 2, 4];
export const clampAt = (r, at) => Math.min(r.scenes.length - 1, Math.max(0, at));

/** The line of the loop. It is straight until something happens: a fail goes back under it in red, a lost memory in grey. */
function track(s, narrow) {
  const w = narrow ? 420 : 1000, y = 30, x = ORDER.map((_, i) => (w * [7, 25, 42, 59, 76, 93][i]) / 100), at = ORDER.indexOf(s.phase), r = 17;
  const back = (from, cls, words) => { const a = x[1] - (narrow ? 26 : 60), b = x[from] + (narrow ? 26 : 60), mid = (a + b) / 2; return `<path class="rtrack ${cls}" d="M${x[from]} ${y}H${b - 12}q12 0 12 12V94q0 12 -12 12H${a + 12}q-12 0 -12 -12V${y + 12}q0 -12 12 -12H${x[1]}M${mid + 4} 101l-6 5 6 5"/><text class="rturn ${cls}" x="${mid}" y="125">${words}</text>`; };
  const turn = s.turn === 'fail' ? back(4, 'c-failed', s.phase === 'Grade' ? 'Failed: say why, then try again' : 'Back to Learn, with the reason') : s.turn === 'cut' ? back(2, 'c-stop', 'Memory gone: back to ldgr go') : '';
  const stops = ORDER.map((n, i) => `<g class="rstop${i === at ? ' on' : i < at ? ' past' : ''}"><circle cx="${x[i]}" cy="${y}" r="${r}"/><text class="rl" x="${x[i]}" y="${y + 5}">${n === 'Goal' ? '◎' : n === 'Next' ? '→' : n[0]}</text><text class="rname" x="${x[i]}" y="${y + 38}">${n}</text></g>`).join('');
  return `<svg class="rloop" viewBox="0 6 ${w} 126" role="img" aria-label="${E(`The loop, now at ${s.phase}${s.turn === 'fail' ? ', going back after a fail' : s.turn === 'cut' ? ', going back after its memory was lost' : ''}`)}"><path class="rtrack" d="M${x[0]} ${y}H${x[5]}"/>${turn}<path class="rtrack c-loop" d="M${x[0]} ${y}H${x[at]}"/>${stops}</svg>`;
}

/** Each call of the map: 'now', 'ok' once the run has typed it, 'later' where it still will, 'no' where it never does. */
export function went(r, at) {
  const first = {}; r.scenes.forEach((s, i) => s.calls.forEach((c) => { first[c] ??= i; }));
  return Object.fromEntries(Object.keys(STOPS).map((id) => [id, r.scenes[at].calls.includes(id) ? 'now' : !(id in first) ? 'no' : first[id] < at ? 'ok' : 'later']));
}

export default function replay(r, { at: asked = 0, playing = false, speed = 1, picked = null } = {}, ui = {}) {
  const at = clampAt(r, asked), s = r.scenes[at], last = at === r.scenes.length - 1, on = went(r, at), used = Object.values(on).filter((x) => x !== 'no').length;
  const btn = (act, label, words, cls = 'hbtn', off = false) => `<button type="button" class="${cls}" data-replay="${act}" aria-label="${words}"${off ? ' disabled' : ''}>${label}</button>`;
  const bars = r.scenes.map((x, i) => `<button type="button" class="${i === at ? 'on' : i < at ? 'past' : ''}" data-replay="at" data-n="${i}" title="${E(x.title)}" aria-label="${i + 1}: ${E(x.title)}"${i === at ? ' aria-current="step"' : ''}></button>`).join('');
  const typed = s.typed.length ? s.typed.map((c) => `<div class="hcmd${c.refused ? ' no' : ''}">${E(c.command.length > 170 ? `${c.command.slice(0, 169)}…` : c.command)}${c.refused ? '<div class="small">Refused, with the way to put it right</div>' : ''}</div>`).join('') : `<div class="small">${s.phase === 'Next' ? 'Nothing: the run ends here.' : 'Typed by a script, before any agent came.'}</div>`;
  const part = (name, body) => `<div class="hpart"><h4>${name}</h4>${body}</div>`;
  const head = `${s.task ? `${E(s.task)} · try ${s.pass} · ` : ''}${E(s.phase)}${s.who ? ` · <b>${E(s.who)}</b> ${E(s.model)}` : ''}`;
  return card(`${E(r.name)}: what happened, step by step`, `<div class="hbody"><div><div class="small">${head}</div><h2 class="hsay">${E(s.title)}</h2><p class="hwhy">${E(s.say)}</p><div>${badge(...s.state)}</div></div>
${ui.narrow ? '' : loop({ counts: { passed: s.passed, total: s.total } }, LETTERS.indexOf(s.phase))}</div>
<div class="rbar"><span class="small num">${at + 1} of ${r.scenes.length}</span>${btn('back', '←', 'Step back', 'hbtn', at === 0)}${btn('play', playing ? 'Pause' : last ? 'Play again' : 'Play', playing ? 'Pause' : 'Play', 'hbtn main')}${btn('next', '→', 'Step on', 'hbtn', last)}${btn('speed', `${speed}×`, `Speed, now ${speed} times`)}</div><div class="rprog">${bars}</div>
${track(s, ui.narrow)}<div class="hflow">${part('What was typed', typed)}${part('What LDGR holds to', `<p class="rsay">${E(s.rule)}</p>`)}${part('Written in the ledger', `<p class="rsay">${s.lines.length ? E(s.lines.join(', ')) : 'Nothing: it only read.'}</p>`)}</div>`)
  + card(`The whole system: this run used ${used} of ${plural(Object.keys(on).length, 'call')}`, `${callMap({}, { call: picked ?? s.calls.at(-1) ?? 'go', narrow: ui.narrow, went: on })}
<p class="small">Green: used so far. Hollow: still to come. Faint: this run never went there. H1 is Haiku at low effort: the model’s first letter, then the effort from 1, low, to 5, max.${r.renamed ? ' This run’s agents had first names; they are shown here by what they did.' : ''}</p>`);
}
