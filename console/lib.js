// Small pure helpers shared by every page. No DOM here: pages return strings, so tests can render them in node.
export const E = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const arr = (x) => (Array.isArray(x) ? x : []);
export const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});
export const num = (x, d = 0) => (x === null || x === undefined || x === '' || !Number.isFinite(Number(x)) ? d : Number(x));
export const isNum = (x) => x !== null && x !== undefined && x !== '' && Number.isFinite(Number(x));
export const str = (x) => (x === null || x === undefined ? '' : typeof x === 'object' ? JSON.stringify(x) : String(x));
export const short = (s, n) => { const t = str(s); return t.length > n ? t.slice(0, n - 1) + '…' : t; };
export const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
/** A tiny cost is shown with its own figures, never as zero. */
export const money = (v) => {
  if (!isNum(v)) return '—';
  const n = Number(v), size = Math.abs(n);
  return '$' + (n !== 0 && size < 0.001 ? String(Number(n.toPrecision(3))) : n.toFixed(size < 1 && n !== 0 ? 3 : 2));
};
export const words = (s) => str(s).replace(/_/g, ' ');

const time = (t) => { const n = t ? Date.parse(t) : NaN; return Number.isFinite(n) ? n : null; };
export const ms = time;
export function ago(t, now = Date.now()) {
  const at = time(t);
  if (at === null) return '—';
  const s = (now - at) / 1000;
  if (s < -60) return 'in ' + dur(-s);
  return s < 60 ? 'just now' : s < 3600 ? `${Math.floor(s / 60)}m ago` : s < 86400 ? `${Math.floor(s / 3600)}h ago` : `${Math.floor(s / 86400)}d ago`;
}
export const dur = (s) => (!Number.isFinite(s) ? '—' : s < 3600 ? `${Math.max(0, Math.round(s / 60))}m` : s < 172800 ? `${(s / 3600).toFixed(1)}h` : `${Math.round(s / 86400)}d`);
export const day = (t) => (time(t) === null ? '—' : new Date(t).toISOString().slice(0, 10));
export const stamp = (t) => (time(t) === null ? '—' : new Date(t).toISOString().slice(0, 16).replace('T', ' ') + ' UTC');

export const on = (S, id) => arr(S?.modules_on).includes(id);
export const mod = (S, id) => obj(obj(S?.modules)[id]);
export const tasksOf = (S) => arr(S?.tasks);
export const byId = (S) => new Map(tasksOf(S).map((t) => [str(t.id), t]));

export const taskHref = (id) => '#/task/' + encodeURIComponent(str(id));
export const capHref = (id) => '#/cap/' + encodeURIComponent(str(id));
/** A link to a task when the view holds it, plain text when it does not. */
export function taskLink(S, id, label = id) {
  if (id === null || id === undefined || id === '') return '';
  return tasksOf(S).some((t) => t.id === id) ? `<a href="${E(taskHref(id))}">${E(label)}</a>` : E(label);
}

export const TONES = ['good', 'live', 'stop', 'warn', 'ready', 'quiet', 'info'];
export const tone = (t) => (TONES.includes(t) ? t : 'quiet');
export const badge = (t, text) => `<span class="badge t-${tone(t)}">${E(text)}</span>`;
export const dot = (t) => `<i class="sdot t-${tone(t)}" aria-hidden="true"></i>`;

export const cmd = (c) => `<code>${E(c)}</code>`;

/** The commands shown as hints. Each runs as written; the tests run every one. */
export const HINT = {
  task: 'ldgr task "Title of the work" --accept "what must be true"',
  rerun: 'ldgr task "Title of the work" --accept "what must be true" --rerun "node check.mjs"',
  wave: 'ldgr wave --title "Title" --goal "what it achieves"',
  budgetWave: 'ldgr wave --title "Title" --goal "what it achieves" --budget 10',
  run: 'ldgr run --what "what is running" --eta +1h',
  handoff: 'ldgr handoff --did "what was done" --next "what comes next"',
  cost: 'ldgr cost --usd 1.50 "what it paid for"',
  lesson: 'ldgr lesson "what was learned" --pattern short-tag',
  assumption: 'ldgr assumption "what you take to be true"',
  source: 'ldgr source --url https://example.org/page --file saved-page.html',
  goal: 'ldgr goal "what must be true" --measure "what is counted" --target "0 of 200"',
  approach: 'ldgr approach "how we will do it" --tests "test first" --confidence new',
  practice: 'ldgr practice "a rule to hold to" --check "how to test it" --area all',
  standards: 'ldgr standards --start base',
  decision: 'ldgr decision "what was decided" --evidence file:notes.txt',
  verify: 'ldgr verify-all',
  draft: 'ldgr draft',
  release: 'ldgr release --by owner',
};
/** A word as typed in a shell. */
export const shq = (s) => (/^[\w.:-]+$/.test(str(s)) ? str(s) : `'${str(s).replace(/'/g, `'\\''`)}'`);
export const taskIn = (flag, id) => `${HINT.task} --${flag} ${shq(id)}`;
/** An empty state always says which command fills it. `say` is trusted text written in this console. */
export const empty = (say, command) => `<div class="empty">${E(say)}${command ? ` ${cmd(command)}` : ''}</div>`;
export const title = (name, sub = '', extra = '') => `<div class="title"><h2>${E(name)}</h2>${sub ? `<span class="sub">${E(sub)}</span>` : ''}${extra}</div>`;
export const card = (heading, body, attrs = '') => `<div class="card"${attrs}>${heading ? `<h3>${heading}</h3>` : ''}${body}</div>`;
/** A card that folds to its heading and a short summary. `ui.folds` remembers what the reader chose; `open` is how it starts. */
export const fold = (ui, id, heading, summary, body, open = true, attrs = '') => {
  const chosen = obj(ui?.folds)[id], show = typeof chosen === 'boolean' ? chosen : open;
  return `<section class="card fold"${attrs}><h3><button type="button" class="foldh" data-act="fold" data-id="${E(id)}" data-open="${show}" aria-expanded="${show}"><svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg><span>${E(heading)}</span><span class="aside">${summary}</span></button></h3><div${show ? '' : ' hidden'}>${body}</div></section>`;
};
export const table = (heads, rows) => `<div class="tw"><table><thead><tr>${heads.map((h) => `<th scope="col">${E(h)}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
export const bar = (segments, extra = '', label = '') => `<div class="bar"${label ? ` role="img" aria-label="${E(label)}"` : ''}>${segments.map(([pct, color, tip]) => (num(pct) > 0 ? `<span style="width:${Math.min(100, num(pct)).toFixed(2)}%;background:${color}"${tip ? ` title="${E(tip)}"` : ''}></span>` : '')).join('')}${extra}</div>`;

/** Evidence arrives as {type, ref} objects or "type:ref" strings. */
export const evidence = (e) => (e && typeof e === 'object' ? [e.type, e.ref].filter((x) => x !== null && x !== undefined && x !== '').map(str).join(':') : str(e));
export const evidenceList = (x) => (Array.isArray(x) ? x : x ? [x] : []).map(evidence).filter(Boolean);
/** Only plain web addresses become links. */
export const webLink = (u, label = u) => (/^https?:\/\//i.test(str(u)) ? `<a href="${E(u)}" target="_blank" rel="noopener noreferrer">${E(label)}</a>` : E(label));

export const runsOn = (S, id) => (on(S, 'runs') ? arr(mod(S, 'runs').running).filter((r) => r.task === id) : []);
export const capsOf = (S) => arr(mod(S, 'journey').stages).flatMap((s) => arr(s.domains).flatMap((d) => arr(d.capabilities).map((c) => ({ ...c, stage: s, domain: d }))));
export const capName = (S, id) => (on(S, 'journey') ? str(capsOf(S).find((c) => c.id === id)?.name ?? id ?? '') : '');
