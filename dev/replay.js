// A real run, played: one compact loop that branches only where the run did, and under it the map of How it works, lit as far as the run has
// come. The scenes are made in sim/route.mjs. Pages are strings; register.js moves the state { at, playing, speed, picked }.
import { E, badge, card, plural } from '../console/lib.js';
import { LINES, STOPS, callMap } from '../console/callmap.js';
import { loop } from '../console/pages/how.js';

const LETTERS = ['Learn', 'Do', 'Grade', 'Repeat'], ORDER = ['Goal', ...LETTERS, 'Next'];
/** How long a scene stands on a phone, and one command on the wide screen. */
export const PACE = 2400, BEAT = 1100, SPEEDS = [1, 2, 4];
export const clampAt = (r, at) => Math.min(r.scenes.length - 1, Math.max(0, at));

/** The line of the loop. It is straight until something happens: a fail goes back under it in red, a lost memory in grey. */
function track(s, narrow) {
  const w = narrow ? 420 : 1000, y = 30, x = ORDER.map((_, i) => (w * [7, 25, 42, 59, 76, 93][i]) / 100), at = ORDER.indexOf(s.phase), r = 17;
  const back = (from, cls, words) => { const a = x[1] - (narrow ? 26 : 60), b = x[from] + (narrow ? 26 : 60), mid = (a + b) / 2; return `<path class="rtrack ${cls}" d="M${x[from]} ${y}H${b - 12}q12 0 12 12V94q0 12 -12 12H${a + 12}q-12 0 -12 -12V${y + 12}q0 -12 12 -12H${x[1]}M${mid + 4} 101l-6 5 6 5"/><text class="rturn ${cls}" x="${mid}" y="125">${words}</text>`; };
  const turn = s.turn === 'fail' ? back(4, 'c-failed', s.phase === 'Grade' ? 'Failed: say why, then try again' : 'Back to Learn, with the reason') : s.turn === 'cut' ? back(2, 'c-stop', 'Memory gone: back to ldgr go') : '';
  const stops = ORDER.map((n, i) => `<g class="rstop${i === at ? ' on' : i < at ? ' past' : ''}"><circle cx="${x[i]}" cy="${y}" r="${r}"/><text class="rl" x="${x[i]}" y="${y + 5}">${n === 'Goal' ? '◎' : n === 'Next' ? '→' : n[0]}</text><text class="rname" x="${x[i]}" y="${y + 38}">${n}</text></g>`).join('');
  return `<svg class="rloop" viewBox="0 6 ${w} 126" role="img" aria-label="${E(`The loop, now at ${s.phase}${s.turn === 'fail' ? ', going back after a fail' : s.turn === 'cut' ? ', going back after its memory was lost' : ''}`)}"><path class="rtrack" d="M${x[0]} ${y}H${x[5]}"/>${turn}<path class="rtrack c-loop" d="M${x[0]} ${y}H${x[at]}"/>${stops}</svg>`;
}

// ---------- how far the run has come on the map ----------

/** A track as points close together, so that a stretch of it can be cut out. The tracks use only M, H, V and Q. */
function points(d) {
  const out = []; let x = 0, y = 0;
  const line = (a, b) => { const n = Math.max(1, Math.ceil(Math.hypot(a - x, b - y) / 2)); for (let i = 1; i <= n; i++) out.push([x + ((a - x) * i) / n, y + ((b - y) * i) / n]); x = a; y = b; };
  for (const [, c, v] of d.matchAll(/([MHVQ])([^MHVQ]*)/g)) {
    const n = v.trim().split(/[\s,]+/).map(Number);
    if (c === 'M') { [x, y] = n; out.push([x, y]); } else if (c === 'H') line(n[0], y); else if (c === 'V') line(x, n[0]);
    else { const [a, b] = [x, y], [p, q, e, f] = n; for (let i = 1; i <= 8; i++) { const t = i / 8, u = 1 - t; out.push([u * u * a + 2 * u * t * p + t * t * e, u * u * b + 2 * u * t * q + t * t * f]); } x = e; y = f; }
  }
  return out;
}
const near = (ps, id) => { let best = 0; ps.forEach(([x, y], i) => { const d = (p) => Math.hypot(p[0] - STOPS[id].x, p[1] - STOPS[id].y); if (d([x, y]) < d(ps[best])) best = i; }); return best; };
const cut = (ps, a, b) => { const part = ps.slice(Math.min(a, b), Math.max(a, b) + 1); return `M${part.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}`; };

/** The stretches travelled: from one call to the next one used on the same line, where it was typed after the first. A side line is travelled only
 *  by a call of its own; the loop closes once work has passed and somebody typed go again. */
function travelled(r, at, here) {
  const seq = r.scenes.slice(0, at + 1).flatMap((s, i) => (i === at ? here : s.calls).filter((id) => STOPS[id]).map((id) => ({ id, pass: s.turn === 'pass' }))), paths = {};
  const then = (a, b, only = () => true) => { const i = seq.findIndex((x) => x.id === a && only(x)); return i >= 0 && seq.findIndex((x, j) => j > i && x.id === b) >= 0; };
  for (const l of LINES) {
    const ps = points(l.path), loop = l.id === 'loop', calls = loop ? l.calls.slice(0, -1) : l.calls;
    calls.forEach((a, i) => {
      const b = calls.slice(i + 1).find((id) => seq.some((x) => x.id === id)); if (!b || !then(a, b) || (!loop && STOPS[a].main && STOPS[b].main)) return;
      (paths[l.id] ??= []).push(cut(ps, near(ps, a), near(ps, b)));
    });
    // Round again: from the grade that passed, or the lesson after it, along the way back to go.
    const from = then('lesson', 'go') ? 'lesson' : then('verdict', 'go', (x) => x.pass) ? 'verdict' : null;
    if (loop && from) paths.loop.push(cut(ps, near(ps, from), ps.length - 1), cut(ps, 0, near(ps, 'go')));
  }
  return { paths, round: then('lesson', 'go') || then('verdict', 'go', (x) => x.pass), has: (id) => seq.some((x) => x.id === id) };
}

export const verbOf = (c) => c.call;
/** A plan's line, with each count that stands for calls a link to just those in the run's own page. */
export const planned = (plan, folder) => (folder ? (plan.links ?? []).reduce((t, [words, key]) => t.replace(E(words), `<a href="#/sims/${encodeURIComponent(folder)}/${key}">${E(words)}</a>`), E(plan.drawn)) : E(plan.drawn));
/** A step's mark on the bar: where the run is, where it has been, and where a rule broke. */
export const barOf = (r, i, at) => [i === at ? 'on' : i < at ? 'past' : '', r.broke?.at === i ? 'broke' : ''].filter(Boolean).join(' ');
/** The one control to the break, while the player is not there. */
export const toBreak = (r, at, n = null) => (!r.broke || (at === r.broke.at && (n === null || n >= r.broke.n)) ? '' : '<button type="button" class="rsgo" data-replay="broke">Go to the break</button>');
/** With `n`, only as far as that command of the scene. Each call: 'now', 'ok' once the run has typed it, 'later' where it still will, 'no' where it never does; and the tracks and letters passed. */
export function went(r, at, n = null) {
  const s = r.scenes[at], here = n === null ? s.calls : s.typed.slice(0, n + 1).filter((c) => !c.wrong).map(verbOf), now = n === null ? here : s.typed[n] ? [verbOf(s.typed[n])] : [];
  const been = new Set([...r.scenes.slice(0, at).flatMap((x) => x.calls), ...here]), ever = new Set(r.scenes.flatMap((x) => x.calls)), { paths, round, has } = travelled(r, at, here);
  const stops = Object.fromEntries(Object.keys(STOPS).map((id) => [id, now.includes(id) ? 'now' : been.has(id) ? 'ok' : ever.has(id) ? 'later' : 'no']));
  return { stops, paths, letters: [['Learn', has('go')], ['Do', has('start')], ['Grade', has('verdict')], ['Repeat', round || has('lesson')]].filter(([, on]) => on).map(([n]) => n) };
}

export default function replay(r, { at: asked = 0, n: nth = 0, mark = false, playing = false, speed = 1, picked = null, kept = '' } = {}, ui = {}) {
  const at = clampAt(r, asked), s = r.scenes[at], last = at === r.scenes.length - 1, on = went(r, at), used = Object.values(on.stops).filter((x) => x !== 'no').length;
  const btn = (act, label, words, cls = 'hbtn', off = false) => `<button type="button" class="${cls}" data-replay="${act}" aria-label="${words}"${off ? ' disabled' : ''}>${label}</button>`;
  const bars = r.scenes.map((x, i) => `<button type="button" class="${barOf(r, i, at)}" data-replay="at" data-n="${i}" title="${E(x.title)}" aria-label="${i + 1}: ${E(x.title)}"${i === at ? ' aria-current="step"' : ''}></button>`).join('');
  const typed = s.typed.length ? s.typed.map((c, i) => `<div class="hcmd${c.refused ? ' no' : ''}${mark && i === nth ? ' on' : ''}">${E(c.command.length > 170 ? `${c.command.slice(0, 169)}…` : c.command)}${c.refused ? '<div class="small">Refused, with the way to put it right</div>' : ''}</div>`).join('') : `<div class="small">${s.phase === 'Next' ? 'Nothing: the run ends here.' : 'Typed by a script, before any agent came.'}</div>`;
  const part = (name, body) => `<div class="hpart"><h4>${name}</h4>${body}</div>`;
  const head = `${s.task ? `${E(s.task)} · try ${s.pass} · ` : ''}${E(s.phase)}${s.who ? ` · <b>${E(s.who)}</b> ${E(s.model)}` : ''}`;
  return card(`${E(r.name)}: what happened, step by step`, `<div class="hbody"><div><div class="small">${head}</div><h2 class="hsay">${E(s.title)}</h2><p class="hwhy">${s.say === r.plan?.drawn ? planned(r.plan, kept) : E(s.say)}</p><div class="badges">${badge(...s.state)}${toBreak(r, at)}</div></div>
${ui.narrow ? '' : loop({ counts: { passed: s.passed, total: s.total } }, LETTERS.indexOf(s.phase))}</div>
<div class="rbar"><span class="small num">${at + 1} of ${r.scenes.length}</span>${btn('back', '←', 'Step back', 'hbtn', at === 0)}${btn('play', playing ? 'Pause' : last ? 'Play again' : 'Play', playing ? 'Pause' : 'Play', 'hbtn main')}${btn('next', '→', 'Step on', 'hbtn', last)}${btn('speed', `${speed}×`, `Speed, now ${speed} times`)}</div><div class="rprog"${r.scenes.length > 40 ? ' style="gap:0"' : ''}>${bars}</div>
${track(s, ui.narrow)}<div class="hflow">${part('What was typed', typed)}${part('What LDGR holds to', `<p class="rsay">${E(s.rule)}</p>`)}${part('Written in the ledger', `<p class="rsay">${s.lines.length ? E(s.lines.join(', ')) : 'Nothing: it only read.'}</p>`)}</div>`)
  + card(`The whole system: this run used ${used} of ${plural(Object.keys(on.stops).length, 'call')}`, `${callMap({}, { call: picked ?? s.calls.at(-1) ?? 'go', narrow: ui.narrow, went: on })}
<p class="small">Lit: where the run has been so far. The rest is dimmed, and lights up if the run gets there. H1 is Haiku at low effort: the model’s first letter, then the effort from 1, low, to 5, max.${r.renamed ? ' This run’s agents had first names; they are shown here by what they did.' : ''}</p>`);
}
