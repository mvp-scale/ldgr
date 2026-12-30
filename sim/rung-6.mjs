// Rung 6 of the ladder, kestrel-year: a pretend year of 1,000 tasks, with twelve pauses, three versions and a change of direction half way.
//   node sim/rung-6.mjs [--name <name>] [--ldgr <folder of LDGR>] [--source]
// Built in /dev/shm/ldgr-rung-6 through LDGR's own writer, kept in sim/runs/rung-6-<date>[-<name>]/. Exits 1 when a check fails. It times
// commands and pages: run it on a quiet machine.
//
// What should happen, written before the first run:
//   L7  after each of twelve months' pauses an agent with no memory is offered the work that was left in hand; its go and brief together
//       stay within 700 tokens, and under plain notes of the same project
//   L6  with 1,000 tasks no command takes a second, and go is no longer than it was with 20
//   L8  200 lessons and 100 decisions: a brief carries the few that fit
//   L5  every console page draws in a second   V7  and its long lists fold, page or search
//   The change of direction reaches every open task's brief: the new goal, and never the old one.
import { append, openProject } from '../core/store.mjs';
import { PAGES } from '../console/render.js';
import { BIN, PASS, notes, openBrowser, parseGo, serveProject, tok } from './lib.mjs';
import { rung } from './rung.mjs';

const R = rung(6, 'kestrel-year'), { DIR, put, init, check, look, holds, end } = R, DAY = 864e5, START = Date.now() - 372 * DAY, BUILT = performance.now();
const AREAS = ['rates', 'loans', 'books', 'reports', 'imports', 'alerts', 'screens'], WHO = ['ana', 'ben', 'cy', 'dee', 'eli'], EV = [{ type: 'test', ref: 't.mjs' }], NOTE = ['--evidence', 'file:notes.md'];
const at = (day) => { R.clock = START + day * DAY - Date.now(); };
const cli = (...a) => { const r = look(a); if (!r.ok) throw new Error(`refused: ${a.join(' ')}\n${r.out}`); return r.out; };
const owner = (...a) => { const r = look(a, DIR, { type: a[0] === 'key' ? [PASS, PASS] : [PASS] }); if (!r.ok) throw new Error(`the owner was refused: ${a.join(' ')}\n${r.out}`); return r.out; };
const project = () => openProject(DIR);
const write = (lines) => { const r = append(project(), lines, {}); if (!r.ok) throw new Error(`${r.why}\n${r.fix}`); };

init(); at(0); put('t.mjs', ''); put('notes.md', 'Rates for a private book of loans\n');
owner('key'); cli('standards', '--start', 'base', '--who', 'pam');
let goal = 'Every rate matches version 1 of the private formula'; cli('goal', goal, '--measure', 'rates that differ', '--target', '0 of 1000', '--who', 'pam');
for (const a of AREAS) { cli('practice', `Show the ${a} work with a made-up book first`, '--check', 'open the made-up book', '--area', a, '--who', 'pam'); cli('decision', `plain code is enough for ${a}`, '--pick', 'none', '--area', a, ...NOTE, '--who', 'pam'); }

// ---------------------------------------------------------------- the year
let n = 0, w = 0, lesson = 0, decided = 0, g20 = null; const bearings = [], lateStart = [];
const stamp = (day, k) => new Date(START + day * DAY + k * 1000).toISOString();
function wave(day, size, open) {
  const id = `W${++w}`, area = AREAS[w % 7], ls = []; let k = 0; const add = (l) => ls.push({ who: 'pam', text: l.kind, ts: stamp(day, k++), ...l });
  add({ kind: 'wave', wave: id, title: `Better ${area}`, goal: `${area} are right the first time`, text: id, areas: [area] });
  const first = n + 1; n += size;
  for (let i = first; i <= n; i++) add({ kind: 'task', task: `T${i}`, title: `${area} part ${i}`, text: `${area} part ${i}`, acceptance: [`case ${i} matches the formula`], steps: ['build it', 'prove it'], wave: id, areas: [area] });
  for (let i = first; i <= n; i++) {
    const task = `T${i}`, by = WHO[i % 5], grader = WHO[(i + 1) % 5], left = i - (n - open); if (left > 2) continue;                      // the last few stay open
    for (const last of i % 9 === 0 && left < 1 ? [false, true] : [true]) {
      add({ kind: 'start', who: by, task }); add({ kind: 'step', who: by, task, step: 1 });
      if (left === 1) { add({ kind: 'note', who: by, task, text: `half of ${i} is built, the odd case is next` }); break; }                // left in hand
      add({ kind: 'step', who: by, task, step: 2 }); add({ kind: 'done', who: by, task, evidence: EV, tokens: 30000 + i }); if (left === 2) break;   // left for a grade
      const result = last ? 'pass' : 'fail'; add({ kind: 'verdict', who: grader, task, result, evidence: EV, criteria: [{ criterion: `case ${i} matches the formula`, result }] });
      if (!last) add({ kind: 'postmortem', who: by, task, cause: 'skill', resolution: 'retry', text: 'only the short case was tried', evidence: EV });
    }
    if (i % 5 === 0) { lesson++; add({ kind: 'lesson', who: by, text: `Try case ${i} with an odd book before the plain one`, pattern: `habit ${lesson % 30}` }); }
    if (i % 10 === 0) { decided++; add({ kind: 'decision', text: `The ${area} list is kept in one place, settled on ${i}`, areas: [area], evidence: EV }); }
  }
  if (!open) add({ kind: 'ceremony', closes: [id], text: `${area}: try the odd book first` });
  write(ls); return { id, area, left: open ? `T${n - open + 1}` : null };
}
/** Finishes a wave whose last tasks were left open, as the agents who came back did. */
function finish(day, open) {
  const v = JSON.parse(cli('view')), ls = []; let k = 0; const add = (l) => ls.push({ text: l.kind, ts: stamp(day, k++), ...l });
  for (const t of v.tasks.filter((x) => x.wave === open.id && x.status !== 'passed')) {
    if (!t.who) { add({ kind: 'start', who: 'fay', task: t.id }); add({ kind: 'step', who: 'fay', task: t.id, step: 1 }); }
    else if (t.status === 'in_progress') add({ kind: 'start', who: 'fay', task: t.id });
    if (t.status !== 'completed') { add({ kind: 'step', who: 'fay', task: t.id, step: 2 }); add({ kind: 'done', who: 'fay', task: t.id, evidence: EV }); }
    add({ kind: 'verdict', who: 'gil', task: t.id, result: 'pass', evidence: EV, criteria: t.acceptance.map((criterion) => ({ criterion, result: 'pass' })) });
  }
  add({ kind: 'ceremony', who: 'pam', closes: [open.id], text: 'finished after the pause' }); write(ls);
}
/** An agent with no memory comes back after the pause: its go, and the brief go sends it to. */
function back(month, open) {
  const go = cli('go', '--who', 'new'), take = parseGo(go).find((x) => /You take|You are about to check/.test(x.when)), brief = take ? cli(...take.cmd.replace('ldgr ', '').split(' ')) : '', plain = tok(notes(JSON.parse(cli('view'))));
  const b = { month, tasks: n, go: tok(go), brief: tok(brief), notes: plain, to: take?.cmd, left: open.left, offered: parseGo(go).some((x) => new RegExp(`brief ${open.left}\\b`).test(x.cmd)), lead: tok(cli('go')) }; bearings.push(b); return brief;
}
let open = null, day = 0;
for (let month = 1; month <= 12; month++) {
  at(day); if (open) finish(day, open);
  if (month === 7) { const was = goal; goal = 'Every rate matches version 2, and no loan is named outside the firm'; owner('goal', goal, '--measure', 'rates that differ', '--target', '0 of 1000', '--supersedes', 'G1', ...NOTE); void was; }
  if ([5, 9].includes(month)) cli('approach', `Version ${month === 5 ? 2 : 3}: the same formula, with a second check written apart`, '--tests', 'two solvers agree', '--confidence', 'here', '--who', 'pam');
  if (month === 1) { wave(day, 20, 0); at(day + 1); g20 = { lead: tok(cli('go')), worker: tok(cli('go', '--who', 'new')) }; }
  for (let i = month === 1 ? 2 : 0; i < 6; i++) wave(day + i * 1.5 + 1, 12, 0);
  open = wave(day + 11, 12, 5); at(day + 31); back(month, open); day += 31;
}
const built = Math.round((performance.now() - BUILT) / 1000);

// ---------------------------------------------------------------- after the year
const worst = [...bearings].sort((a, b) => b.go + b.brief - a.go - a.brief)[0], last = bearings.at(-1), fresh = cli('brief', open.left);
check('the year is as big as asked', n >= 1000 && lesson >= 190 && decided >= 95, `${n} tasks, ${w} waves, ${lesson} lessons, ${decided} decisions`);
check('L7: after every pause the work left in hand is offered', bearings.every((b) => b.offered), bearings.filter((b) => !b.offered).map((b) => `month ${b.month}: ${b.to}, not ${b.left}`).join('; '));
check('L7: bearings within 700 tokens after every pause', worst.go + worst.brief <= 700, `worst, month ${worst.month}: go ${worst.go} + brief ${worst.brief}`);
check('L7: bearings under plain notes after every pause', bearings.every((b) => b.go + b.brief < b.notes), `month 1: ${bearings[0].go + bearings[0].brief} against ${bearings[0].notes}; month 12: ${last.go + last.brief} against ${last.notes}`);
check('L6: go is no longer than with 20 tasks, but for the work left open', last.lead <= g20.lead + 150 && last.go <= g20.worker + 150, `lead ${g20.lead} then ${last.lead}, worker ${g20.worker} then ${last.go}`);
const lessons = (fresh.match(/^lesson /gm) ?? []).length, decisions = (fresh.match(/^decided /gm) ?? []).length;
check('L8: a brief carries the few lessons that fit', lessons > 0 && lessons <= 5, `${lessons} of ${lesson}`); check('a brief carries the few decisions that fit', decisions > 0 && decisions <= 5, `${decisions} printed; ${decided} in all, ${tok(fresh)} tokens`);
const flat = fresh.replace(/\s+/g, ' '); check('the change of direction reached the open work', flat.includes('no loan is named outside the firm') && !flat.includes('version 1 of the private'), 'the brief of what is in hand');
for (const a of [['go'], ['go', '--who', 'new'], ['go', 'all'], ['go', 'W3'], ['brief', open.left], ['brief', 'D20'], ['ready'], ['lessons'], ['standards'], ['foundation'], ['check'], ['view'], ['note', open.left, 'one more line', '--who', 'new']]) {
  const t = Array.from({ length: a[0] === 'note' ? 1 : 3 }, () => { const s = performance.now(), r = look(a); if (!r.ok) throw new Error(r.out); return { ms: performance.now() - s, size: tok(r.out) }; }).sort((x, y) => x.ms - y.ms); lateStart.push({ cmd: a.join(' ').slice(0, 24), ms: Math.round(t[t.length >> 1].ms), tokens: t[0].size });
}
const slow = [...lateStart].sort((a, b) => b.ms - a.ms)[0]; check('L6: no command takes a second', slow.ms < 1000, `${slow.cmd}: ${slow.ms} ms`);

// ---------------------------------------------------------------- the console
const server = await serveProject(DIR, BIN(DIR)), browser = await openBrowser(), pages = [];
try {
  if (browser) for (const id of Object.keys(PAGES)) { const p = await browser.page(`${server.url}/#/${id}`), rows = await browser.js('[...document.querySelectorAll("#view tr, #view li, #view .card")].filter((e) => e.offsetParent && e.getBoundingClientRect().height > 0).length'), high = await browser.js('document.documentElement.scrollHeight'), more = await browser.js('Boolean(document.querySelector("#view details, #view [data-id], #view input[type=search], #view .pager"))'); pages.push({ id, ms: Math.round(p.ms), rows, high, more, shown: p.text.length }); }
  check('L5: every page was drawn, with no error', browser && pages.every((p) => p.shown > 40) && !browser.errors.length, browser ? `${pages.length} pages; ${browser.errors.join('; ')}` : 'no browser here');
  const late = [...pages].sort((a, b) => b.ms - a.ms)[0], long = [...pages].sort((a, b) => b.rows - a.rows)[0];
  check('L5: every page draws in a second', late?.ms < 1000, `${late?.id}: ${late?.ms} ms`); check('V7: long lists fold: no page shows more than 200 rows', long?.rows <= 200, `${long?.id}: ${long?.rows} rows`);
} finally { server.kill(); browser?.close(); }
const { v } = holds({ owned: true }); void v;
end(`**A year of ${n} tasks, written in ${built} s. After a month away: ${last.go + last.brief} tokens to be back at work, against ${last.notes} for plain notes.**`,
  ['| Month | Tasks | go | brief | plain notes | sent to |', '|---|---|---|---|---|---|', ...bearings.map((b) => `| ${b.month} | ${b.tasks} | ${b.go} | ${b.brief} | ${b.notes} | ${b.to} |`), '', '| Command | ms | Tokens |', '|---|---|---|', ...lateStart.map((c) => `| ${c.cmd} | ${c.ms} | ${c.tokens} |`), '',
    '| Page | ms | Rows seen | Pixels high |', '|---|---|---|---|', ...pages.map((p) => `| ${p.id} | ${p.ms} | ${p.rows} | ${p.high} |`)], { bearings, commands: lateStart, pages, g20 });
