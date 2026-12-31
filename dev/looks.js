// The same replay, laid out to fit one laptop screen. Three looks, beside the first one (replay.js), for the owner to choose from; the page never
// scrolls in them, the map takes all the height that is left, and nothing moves while it plays.
//   2 map first: the step in a strip under the map      3 side panel: the step in a column beside it      4 player: the step as a caption
import { E, badge } from '../console/lib.js';
import { STOPS, callMap } from '../console/callmap.js';
import { clampAt, went } from './replay.js';

export const LOOKS = [['1', 'Now'], ['2', 'Map first'], ['3', 'Side panel'], ['4', 'Player']];
const ORDER = ['Goal', 'Learn', 'Do', 'Grade', 'Repeat', 'Next'];
const TURN = { fail: ['stop', 'Failed: say why, try again'], cut: ['quiet', 'Memory gone: back to ldgr go'] };
const btn = (act, label, words, cls = 'hbtn', off = false) => `<button type="button" class="${cls}" data-replay="${act}" aria-label="${words}"${off ? ' disabled' : ''}>${label}</button>`;
const pick = (act, list, on, name) => `<span class="lkpick" role="group" aria-label="${name}">${list.map(([id, say]) => `<button type="button" data-replay="${act}" data-n="${id}" aria-pressed="${id === on}">${say}</button>`).join('')}</span>`;

/** Shown in every look while the owner chooses. */
export const chooser = (look = '1') => `<div class="lkchoose"><span class="small">Version</span>${pick('look', LOOKS.map(([id, say]) => [id, `${id} ${say}`]), look, 'Version of this page')}</div>`;

const bars = (r, at) => `<div class="rprog">${r.scenes.map((x, i) => `<button type="button" class="${i === at ? 'on' : i < at ? 'past' : ''}" data-replay="at" data-n="${i}" title="${E(x.title)}" aria-label="${i + 1}: ${E(x.title)}"${i === at ? ' aria-current="step"' : ''}></button>`).join('')}</div>`;
const buttons = (r, at, { playing, speed }) => `${btn('back', '←', 'Step back', 'hbtn', at === 0)}${btn('play', playing ? 'Pause' : at === r.scenes.length - 1 ? 'Again' : 'Play', playing ? 'Pause' : 'Play', 'hbtn main')}${btn('next', '→', 'Step on', 'hbtn', at === r.scenes.length - 1)}${btn('speed', `${speed}×`, `Speed, now ${speed} times`)}`;
const tabs = (tab) => pick('tab', [['replay', 'Replay'], ['results', 'Results']], tab, 'What this page shows');
const line = (s) => { const at = ORDER.indexOf(s.phase), t = TURN[s.turn]; return `<div class="lkline">${ORDER.map((n, i) => `<span class="${i === at ? 'on' : i < at ? 'past' : ''}"><i>${n === 'Goal' ? '◎' : n === 'Next' ? '→' : n[0]}</i>${n}</span>`).join('<b></b>')}<em>${t ? badge(...t) : ''}</em></div>`; };

const typed = (s) => (s.typed.length ? s.typed.map((c) => `<div class="hcmd${c.refused ? ' no' : ''}">${E(c.command)}${c.refused ? '<div class="small">Refused, with the way to put it right</div>' : ''}</div>`).join('') : `<div class="small">${s.phase === 'Next' ? 'Nothing: the run ends here.' : 'Typed by a script, before any agent came.'}</div>`);
const who = (s) => `${s.task ? `${E(s.task)} · try ${s.pass} · ` : ''}${E(s.phase)}${s.who ? ` · <b>${E(s.who)}</b> ${E(s.model)}` : ''}`;
/** What a call is for, when somebody clicks one this run never used; else the step in view. */
function told(s, picked) {
  if (picked) return { head: `<b>${E(picked)}</b> · a call of the map`, title: STOPS[picked].say, say: `Typed by ${STOPS[picked].who}.`, state: badge('quiet', 'Not used in this run'), typed: `<div class="hcmd">${E(STOPS[picked].type)}</div>`, lines: 'Nothing in this run.' };
  return { head: who(s), title: s.title, say: s.say, state: badge(...s.state), typed: typed(s), lines: s.lines.length ? E(s.lines.join(', ')) : 'Nothing: it only read.', rule: s.rule };
}
const part = (name, body, cls = '') => `<div class="lkpart ${cls}"><h4>${name}</h4>${body}</div>`;
const said = (x) => `<div class="lkpart lksaid"${x.rule ? ` title="${E(`LDGR holds to: ${x.rule}`)}"` : ''}><div class="small lkwho"><span>${x.head}</span>${x.state}</div><h2 class="hsay">${E(x.title)}</h2><p>${E(x.say)}</p></div>`;

export function look(r, play = {}) {
  const { look: id = '2', tab = 'replay', at: asked = 0, playing = false, speed = 1, picked = null } = play, at = clampAt(r, asked), s = r.scenes[at], on = went(r, at), unused = picked && on.stops[picked] === 'no' ? picked : null, x = told(s, unused);
  const used = Object.values(on.stops).filter((v) => v !== 'no').length, count = `<span class="small num">${E(r.name)} · ${at + 1} of ${r.scenes.length}</span>`;
  const top = (inner) => `<div class="lkbar">${inner}${tabs(tab)}</div>`;
  if (tab === 'results') return `${chooser(id)}${top('<span class="lkgap"></span>')}`;
  const map = `<div class="lkmap">${callMap({}, { call: unused ?? s.calls.at(-1) ?? 'go', went: on, bare: true })}<span class="small lkused">${used} of ${Object.keys(on.stops).length} calls used</span></div>`, full = count + bars(r, at) + buttons(r, at, { playing, speed });
  const body = {
    2: `${top(full)}${line(s)}${map}<div class="lkstrip">${said(x)}${part('What was typed', x.typed, 'lkscroll')}${part('In the ledger', `<p>${x.lines}</p>`)}</div>`,
    3: `${top(full)}<div class="lkside"><div class="lkmain">${line(s)}${map}</div><div class="lkcol">${said(x)}${part('What was typed', x.typed, 'lkscroll')}${part('In the ledger', `<p>${x.lines}</p>`)}</div></div>`,
    4: `${top(`${count}<span class="lkgap"></span>`)}${map}<div class="lkcap"><div class="small">${x.head}</div><h2 class="hsay">${E(x.title)}</h2>${x.state}<code>${E(unused ? STOPS[unused].type : s.typed.at(-1)?.command ?? '')}</code></div><div class="lkbar lkplay">${buttons(r, at, { playing, speed })}${bars(r, at)}</div>`,
  }[id];
  return `${chooser(id)}<div class="lk lk${id}">${body}</div>`;
}
