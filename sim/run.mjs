// node run.mjs [--ldgr <folder of LDGR>] [--source] [--seed 7] [--name baseline]
// Builds project P2 (tip-page) from an empty folder through all ten stages, with real ldgr commands only, fills in the scenario map and
// measures what every agent read. Nothing in the LDGR folder is changed. Each run is kept in its own dated folder under runs/ and never
// overwrites another. Compare two with: node compare.mjs <run> <run>. See README.md and PROJECTS.md.
import { ledgerIn } from '../test/folder.mjs';
import { appendFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { ROWS, STAGES, QUESTIONS } from './map.mjs';
import { WORK, FACTS } from './work.mjs';
import { BIN, HERE, KIT, TOOL, PASS, TESTER, atOnce, copies, exec, keep, linesOf, newSession, notes, oneScreen, openBrowser, parseGo, plainOf, rng, section, sentencesOf, serveProject, tok, useLdgr, wordTok, words } from './lib.mjs';

const arg = (name, or) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? or : process.argv[i + 1]; };
const SEED = Number(arg('seed', 7)), NAME = arg('name', 'run'), rnd = rng(SEED), pickOf = (xs) => xs[Math.floor(rnd() * xs.length)];
useLdgr(arg('ldgr', KIT), process.argv.includes('--source'));
if (!existsSync(TOOL)) throw new Error(`no LDGR at ${TOOL}${process.argv.includes('--source') ? '' : ': after changing the source, run npm run bundle there, or pass --source'}`);
const sha = (f) => createHash('sha256').update(readFileSync(join(HERE, f))).digest('hex');
for (const f of ['PROJECTS.md', 'map.mjs']) if (!readFileSync(join(HERE, 'FROZEN.txt'), 'utf8').includes(sha(f))) throw new Error(`${f} changed after the marks were frozen`);

// Every run is built in the same folder, work/, so that paths LDGR prints are the same length from run to run; at the end it is moved to runs/.
const WORKDIR = join(HERE, 'work'), KEPT = join(WORKDIR, 'kept'), DIR = join(KEPT, 'tip-page'), SIDE = join(KEPT, '_side'), OUT = WORKDIR, LEDGER = join(ledgerIn(DIR), 'ledger.jsonl'), STARTED = new Date();
rmSync(WORKDIR, { recursive: true, force: true }); mkdirSync(SIDE, { recursive: true }); mkdirSync(DIR, { recursive: true });

// ---------------------------------------------------------------- typing, and keeping what was read
let STAGE = 1, CLOCK = 0, nSess = 0, sentAt = -1, SENT = [];
const calls = [], results = {}, sessions = {}, notOffered = [], printedRefused = [], fallbacks = [], detours = [], cps = [], truths = [], seen = {};
const MIN = 60e3, DAY = 86400e3;
const sess = (who) => (sessions[who] ??= newSession(who, ++nSess));
const cold = (who) => { sessions[who] = newSession(who, ++nSess); return who; };
const sentences = () => { const size = existsSync(LEDGER) ? statSync(LEDGER).size : 0; if (size !== sentAt) { SENT = size ? sentencesOf(linesOf(DIR)) : []; sentAt = size; } return SENT; };
const q = (s) => (/^[\w./:@,=|<>-]+$/.test(s) ? s : `"${s}"`);
/** Marks a command an agent would not type: the script's own look, or a move tried only to see it refused. */
const TEST = { test: true };
/** Types one command in a project (the main one unless `dir` is given) and keeps what it printed. With no name, or on a copy of the
 *  project, it is the script that types. */
function L(who, args, o = {}) {
  const dir = o.dir ?? DIR, a = who && !args.includes('--who') ? [...args, '--who', who] : args;
  const r = exec(BIN(dir), a, { cwd: dir, clock: o.clock ?? CLOCK, type: o.owner ? (o.type ?? [PASS]) : null });
  const c = { n: calls.length + 1, stage: STAGE, who, verb: args[0], cmd: `ldgr ${a.map(q).join(' ')}`, ok: r.ok, ms: Math.round(r.ms), chars: r.out.length, main: dir === DIR, printed: Boolean(o.printed), out: r.out };
  const session = c.main && who && !o.test ? sess(who) : null;
  keep(calls, c, session, session ? sentences() : []);
  // The line for a lesson is printed after a passing grade. An agent keeps it, as it keeps the line for a step.
  if (session) session.lesson = /ldgr lesson "one sentence, max 15 words" --pattern <tag> --who <you>/.exec(r.out)?.[0] ?? session.lesson;
  return r;
}
/** The owner, at their own terminal, signing with the passphrase (harness/owner.mjs). The key is set the first time it is needed. */
function own(args, o = {}) {
  const dir = o.dir ?? DIR;
  if (!readFileSync(join(ledgerIn(dir), 'ledger.jsonl'), 'utf8').includes('"kind":"key"')) { const k = L('pam', ['key'], { dir, owner: true, type: [PASS, PASS] }); if (!k.ok) return k; }
  return L('pam', o.plain ? args : [...args, '--evidence', 'file:notes.md'], { dir, owner: true });
}
/** Types a line LDGR printed, with its blanks filled. */
function typed(who, template, fill = {}, o = {}) {
  let c = plainOf(template).replaceAll('<you>', who); for (const [a, b] of Object.entries(fill)) c = c.replace(a, b);
  if (/<[^>]+>|pass\|fail/.test(c)) throw new Error(`blanks left in: ${c}`);
  const a = words(c); if (a[0] !== 'ldgr') throw new Error(`not a command: ${c}`);
  const r = L(who, a.slice(1), { ...o, printed: true });
  if (!r.ok && !o.mayFail) printedRefused.push({ stage: STAGE, who, cmd: c, out: r.out });
  return r;
}
function go(who, o) { const r = L(who, ['go'], o), list = parseGo(r.out); return { out: r.out, list, tokens: tok(r.out), line: (re, id) => list.find((x) => re.test(x.when) && (!id || x.id === id)) }; }
// An older LDGR has one go for everyone. A newer one has three, chosen by what is typed. Agents type their own, `go --who`. Where a row asks
// for what a lead or a planner reads, the script looks at that screen too (as `test`, not counted); on an older LDGR it keeps the one it has.
let LEVELS = false;
const lead = (had, o) => (LEVELS ? L(null, ['go'], o).out : had), plan = (had, o) => (LEVELS ? L(null, ['go', 'all'], o).out : had);
/** All three screens, for a check that something is shown to nobody, or to anybody at all. */
const everyGo = (had, o) => (LEVELS ? [had, lead(had, o), plan(had, o)].join('\n\n') : had);
/** The row of a go that tells of one task's question: "T4 is blocked (decision): ...", "T4 ana asks (decision): ...", or the asker's own
 *  "T4 <title> · waits for an answer (decision): ...". */
const askedRow = (go, id) => go.split('\n').find((l) => new RegExp(`^ +(?:- )?${id}\\b.*(?:is blocked|asks|waits for an answer) \\(\\w+\\): `).test(l))?.trim() ?? '';
/** Whether a lead's go lists what the console says needs someone: in the console's words, or as the row of that question or grade. */
function lists(go, a) {
  if (!LEVELS) return section(go, 'Blocked').includes(a.why.slice(0, 60));
  const stops = `${section(go, 'Needs the owner')}\n${section(go, 'Stuck')}`;
  if (stops.includes(a.why.slice(0, 60))) return true;
  if (a.type === 'Grade') return new RegExp(`^ +${a.id} `, 'm').test(section(go, 'To grade'));
  return a.type === 'Blocked' && askedRow(stops, a.id).includes((/: (.*)$/.exec(a.why)?.[1] ?? a.why).slice(0, 60));
}
/** The rows of a go that name a task with its state. */
const stated = (go) => [...go.matchAll(/^ +(?:- )?(T\d+) \[([^\]]+)\]/gm)];
/** Files a command is about to name as proof, so that only the proofs meant to be missing are missing. */
const proofs = (dir, ...files) => { for (const f of files) put(f, `${f}: a proof the script names\n`, dir); };
/** The line an agent looks for in go. When it is not there, that is kept, and the caller types its fallback. */
function offered(who, g, re, id, what) { const x = g.line(re, id); if (!x) notOffered.push({ stage: STAGE, who, what, nextStep: section(g.out, 'Next step').trim(), had: g.list.map((y) => y.when) }); return x; }
const fallback = (who, what, cmd) => { fallbacks.push({ stage: STAGE, who, what, cmd }); };

const put = (f, text, dir = DIR) => { const at = join(dir, f); mkdirSync(dirname(at), { recursive: true }); writeFileSync(at, text); };
const node = (f) => { const r = spawnSync('node', [join(DIR, f)], { cwd: DIR, encoding: 'utf8' }); return { ok: r.status === 0, why: /Error: (.*)/.exec(r.stderr)?.[1] ?? '' }; };
const tries = {};
/** Writes the next try of a task's code, and its own test, which must pass. */
function code(id) { const w = WORK[id], k = (tries[id] = (tries[id] ?? -1) + 1); for (const [f, x] of Object.entries(w.tries[Math.min(k, w.tries.length - 1)])) put(f, x); put(`test/${id}.test.mjs`, w.own); const r = node(`test/${id}.test.mjs`); if (!r.ok) throw new Error(`${id} try ${k}: its own test fails: ${r.why}`); }
const isRecon = (id) => lines().some((l) => l.kind === 'task' && l.task === id && l.recon);
const check = (id) => { if (isRecon(id)) { put(`test/${id}.check.mjs`, `// ${id}: what it proposes was read against its sources\n`); return { ok: true }; } put(`test/${id}.check.mjs`, WORK[id].check); return node(`test/${id}.check.mjs`); };
const view = (o) => JSON.parse(L(null, ['view'], o).stdout);
const lines = (dir = DIR) => linesOf(dir), bytes = (dir = DIR) => readFileSync(join(ledgerIn(dir), 'ledger.jsonl'), 'utf8');
const status = (id, o) => view(o).tasks.find((t) => t.id === id)?.status;
const side = (name) => { const d = join(SIDE, name); rmSync(d, { recursive: true, force: true }); cpSync(DIR, d, { recursive: true }); return d; };

// ---------------------------------------------------------------- what an agent does, from what is printed
const stepLine = {};
const STEP = /ldgr step T\d+ \d+ --who <you>(?: --sure <high\|medium\|low>)?/, DONE = /ldgr done T\d+ --who <you> --evidence test:<file>/;
function closeSteps(who, id, last, upTo = 99) {
  const t = view().tasks.find((x) => x.id === id); let out = last;
  for (let n = t.steps.filter((s) => s.done).length + 1; n <= Math.min(t.steps.length, upTo); n++) {
    const m = STEP.exec(out) ?? (stepLine[who] && [stepLine[who]]);
    // The line for step 1 is printed once, at the start. The agent keeps it and changes the number: said once is enough.
    if (m) { stepLine[who] = m[0]; out = typed(who, m[0].replace(/step T\d+ \d+/, `step ${id} ${n}`), { '<high|medium|low>': 'high' }).out; }
    else { fallback(who, `step ${n} of ${id}: no line for a step was ever printed to ${who}`, `ldgr step ${id} ${n}`); out = L(who, ['step', id, String(n)]).out; }
  }
  return out;
}
/** Takes a task: go, the brief it names, the start the brief names. Returns what was printed last. */
const TAKE = /^You take T\d+$/;
function begin(who, id, via = TAKE) {
  const g = go(who); let x = g.line(via, id);
  // go offers one task to take. An agent sent to another one looks in `ldgr ready`, which go names when the list is long.
  if (!x && via === TAKE) { const r = L(who, ['ready']); if (new RegExp(`^${id}\\b`, 'm').test(r.out)) { detours.push({ stage: STAGE, who, what: `take ${id}: go offered ${g.line(TAKE)?.id ?? 'no task'}; found with ldgr ready` }); x = { cmd: `ldgr brief ${id}` }; } }
  if (!x) { offered(who, g, via, id, `take ${id}`); fallback(who, `go did not offer ${id}`, `ldgr brief ${id}`); }
  if (x && !x.cmd.startsWith('ldgr brief')) { const r = typed(who, x.cmd); return { brief: '', out: r.out, ok: r.ok }; }
  const brief = x ? typed(who, x.cmd) : L(who, ['brief', id]);
  (seen.briefs ??= {})[id] = brief.out;
  const next = /next: .*?(ldgr start \S+ --who <you>)/.exec(brief.out)?.[1];
  if (!next) fallback(who, `the brief of ${id} did not say how to start`, `ldgr start ${id}`);
  const r = next ? typed(who, next) : L(who, ['start', id]);
  return { brief: brief.out, out: r.out, ok: r.ok };
}
function finish(who, id, last = '') {
  code(id); let t = DONE.exec(last)?.[0];
  if (!t || !t.includes(` ${id} `)) t = offered(who, go(who), / works$/, id, `finish ${id}`)?.cmd;
  if (!t) { fallback(who, `no line to finish ${id}`, `ldgr done ${id}`); return L(who, ['done', id, '--evidence', `test:test/${id}.test.mjs`]); }
  return typed(who, t, { '<file>': `test/${id}.test.mjs` });
}
const work = (who, id, via) => { const b = begin(who, id, via); return finish(who, id, closeSteps(who, id, b.out)); };
/** Grades: go, the brief, the grader's own check, the verdict. */
function grade(who, id) {
  const g = go(who); let a = g.line(/^You are about to check/, id);
  if (!a && g.line(/^You are about to check/)) { detours.push({ stage: STAGE, who, what: `check ${id}: go offered ${g.line(/^You are about to check/).id} to check` }); a = { cmd: `ldgr brief ${id}` }; }
  if (!a) { offered(who, g, /^You are about to check/, id, `check ${id}`); fallback(who, `go did not offer ${id} to check`, `ldgr brief ${id}`); }
  const br = a ? typed(who, a.cmd) : L(who, ['brief', id]), ok = check(id).ok;
  const v = g.line(/^You have checked/, id)?.cmd ?? /ldgr verdict \S+ --result pass\|fail --who <you> --evidence test:<file>/.exec(br.out)?.[0];
  if (!v) throw new Error(`no verdict line for ${id}: ${br.out}`);
  const r = typed(who, v, { 'pass|fail': ok ? 'pass' : 'fail', '<file>': `test/${id}.check.mjs` });
  return { ok, out: r.out, brief: br.out, go: g.out };
}
/** After a fail: say why (from go), then the new try the answer names. */
function retry(who, id) {
  const g = go(who), x = offered(who, g, /failed and you want a new try$/, id, `say why ${id} failed`), w = WORK[id];
  const r = typed(who, x.cmd, { 'skill|tool|task-definition|other': w.cause, '<file>': `test/${id}.check.mjs`, 'why it failed': w.why });
  const again = /ldgr start \S+ --who <you>/.exec(r.out)?.[0];
  if (!again) return { stuck: true, out: r.out, go: g.out };
  const s = typed(who, again); return { out: finish(who, id, closeSteps(who, id, s.out)).out, go: g.out };
}
function lesson(who, text, tag, from) {
  let t = /ldgr lesson "one sentence, max 15 words" --pattern <tag> --who <you>/.exec(from ?? '')?.[0];
  // Else go; else the line this agent was shown before. It is missing only when neither has it.
  if (!t) { const g = go(who); t = g.line(/later agent should know/)?.cmd ?? sess(who).lesson ?? offered(who, g, /later agent should know/, null, 'save a lesson')?.cmd; }
  return typed(who, t, { 'one sentence': text, '<tag>': tag });
}
/** Research in hand: propose what go says is still missing, then finish (play.mjs). */
function recon(who, id, maxTurns = 8) {
  for (let i = 0; i < maxTurns; i++) {
    const g = go(who), x = g.list.find((y) => y.when.startsWith(`${id} has found`)) ?? g.line(/ works$/, id);
    if (!x) { notOffered.push({ stage: STAGE, who, what: `recon ${id}: what is missing, or how to finish`, had: g.list.map((y) => y.when) }); return false; }
    if (/ works$/.test(x.when)) { put(`test/${id}.test.mjs`, `// ${id}: what was asked and looked at is in notes.md\n`); return typed(who, x.cmd, { '<file>': `test/${id}.test.mjs` }).ok; }
    const a = /(?:what (\S+) is built on|that (\S+) needs no tool|a practice for (\S+))$/.exec(x.when), area = a && (a[1] ?? a[2] ?? a[3]), f = FACTS[area];
    if (/found the goal$/.test(x.when)) { typed(who, x.cmd, { 'what must be true': 'Every amount can be read aloud', 'what is counted': 'amounts a reader skips', '0 of 200': '0 of 50' }); continue; }
    if (!f) throw new Error(`go asks about "${area}", which no fact covers: ${x.when}`);
    if (/a practice for/.test(x.when)) { typed(who, x.cmd, { 'a rule an agent can follow': f.rule, 'how someone else tests it': f.check }); continue; }
    const n = g.list.find((y) => y.when === `${id} has found what ${area} is built on`);
    typed(who, n.cmd, { 'why this one': f.why, '<tool>': f.pick, '<other>: why not': f.over, 'url:<page>': `url:${f.url}` });
    if (i === 0 && pickOf([0, 1])) closeSteps(who, id, '');          // some researchers close the step early, some late
  }
  return false;
}

// ---------------------------------------------------------------- the map
const mark = (id, result, note = '', cmds = []) => { results[id] = { result: result === true ? 'passed' : result === false ? 'failed' : result, note: String(note).replace(/\s+/g, ' ').slice(0, 1500), cmds }; };
async function probe(id, fn) { try { await fn(); } catch (e) { mark(id, 'not reached', `the script stopped here: ${e.message}`); console.error(`probe ${id}: ${e.stack}`); } }
const first = (s) => s.split('\n')[0];
/** A no-memory agent gets its bearings: go, and the brief of what it would take. Kept beside plain notes of the same facts. */
function checkpoint(stage, who, dueRe, dueId, label) {
  cold(who); const g = go(who), due = g.line(dueRe, dueId), take = g.line(/^You (take T\d+$|are about to check|take T\d+ over)/);
  const brief = take ? typed(who, take.cmd).out : '', v = view(), n = notes(v);
  writeFileSync(join(OUT, `stage${stage}-go.txt`), `${g.out}\n\n${brief}`); writeFileSync(join(OUT, `stage${stage}-notes.md`), n);
  const cp = { stage, who, label, due: Boolean(due), wanted: `${dueRe}${dueId ? ` ${dueId}` : ''}`, go: tok(g.out), brief: tok(brief), notes: tok(n), tasks: v.tasks.length, nextStep: section(g.out, 'Next step').trim(), had: g.list.map((y) => y.when) };
  cps.push(cp); return { g, brief, cp };
}
/** One truth: every task's state in the console's data, in its brief, and in go's list. */
function truth(label, server) {
  const v = view(), g = L(null, LEVELS ? ['go', 'all'] : ['go']).out, open = Object.fromEntries(stated(section(g, 'Open tasks')).map((m) => [m[1], m[2]]));
  const same = (a, b) => a.replace(/[_ ]/g, '') === b.replace(/[_ ]/g, '') || (b.startsWith('answered') && a === 'blocked');
  // A command prints the word the console shows, which for some states is not the one that is stored.
  const agrees = (t, b) => same(t.status, b) || String(t.label).toLowerCase() === b;
  const odd = [];
  for (const t of v.tasks) { const b = /^state\s+(.+?)(?: · |$)/m.exec(L(null, ['brief', t.id]).out)?.[1] ?? '?';
    if (!agrees(t, b)) odd.push(`${t.id}: console ${t.status}, brief ${b}`);
    if (open[t.id] && !agrees(t, open[t.id])) odd.push(`${t.id}: console ${t.status}, go ${open[t.id]}`); }
  truths.push({ label, stage: STAGE, tasks: v.tasks.length, odd }); return { v, odd };
}

// ================================================================ 1 Arrive, 2 Set up
STAGE = 1;
await probe('A1', () => { const r = exec(TOOL, ['go'], { cwd: DIR }); keep(calls, { n: calls.length + 1, stage: 1, who: 'ana', verb: 'go', cmd: 'ldgr go   (empty folder)', ok: r.ok, ms: Math.round(r.ms), chars: r.out.length, main: false, out: r.out }, null);
  mark('A1', !r.ok && /init/.test(r.out), `said: ${r.out}`, ['mkdir e && cd e && node ../ldgr/dist/ldgr.mjs go']); });
await probe('S7', () => { const d = join(SIDE, 'dry'); mkdirSync(d); const bare = exec(TOOL, ['init', '--project', d, '--dry-run'], { cwd: d }), r = exec(TOOL, ['init', '--project', d, '--yes', '--dry-run'], { cwd: d }); mark('S7', r.ok && !existsSync(ledgerIn(d)), `with --yes: exit ${r.code}, "${first(r.out)}", nothing written: ${!existsSync(ledgerIn(d))}. Without --yes an agent (no terminal) gets: "${first(bare.out)}"`, ['ldgr init --yes --dry-run', 'ls -A']); });
STAGE = 2;
const init = exec(TOOL, ['init', '--project', DIR, '--yes'], { cwd: DIR }); if (!init.ok) throw new Error(init.out);
{ const c = { n: calls.length + 1, stage: 2, who: 'pam', verb: 'init', cmd: 'ldgr init --yes', ok: true, ms: Math.round(init.ms), chars: init.out.length, main: true, out: init.out }; keep(calls, c, sess('pam'), []); }
put('package.json', '{ "type": "module" }\n'); put('notes.md', '# tip-page\nA page that splits a bill between friends, to the cent.\n');
const AGENTS = readFileSync(join(DIR, 'AGENTS.md'), 'utf8');
const firstGo = go('ana');
LEVELS = !oneScreen(firstGo.out);
await probe('S1', () => { const next = [...init.out.matchAll(/node \.ledger\/ldgr\.mjs (\w+)/g)].map((m) => m[1]); mark('S1', next.includes('goal') && next.includes('task') && firstGo.list.length > 0, `init names: ${[...new Set(next)].join(', ')}; go lists ${firstGo.list.length} lines`, ['ldgr init --yes', 'ldgr go']); });
await probe('A8', () => { const t = tok(AGENTS) + firstGo.tokens; mark('A8', t <= 600, `AGENTS.md ${tok(AGENTS)} + first go ${firstGo.tokens} = ${t} tokens (mark 600)`, ['wc -c AGENTS.md', 'ldgr go --who ana']); });
await probe('S6', () => { const norm = (s) => s.split('\n').map((l) => l.trim().replace(/^- /, '')).filter((l) => l.length > 20); const a = new Set(norm(AGENTS)), b = new Set(norm(init.out)); const rep = norm(firstGo.out).filter((l) => a.has(l) || b.has(l)).concat(norm(AGENTS).filter((l) => b.has(l)));
  const all = tok(AGENTS) + tok(init.out) + firstGo.tokens, share = tok(rep.join('\n')) / all; mark('S6', share <= 0.1, `${tok(rep.join('\n'))} of ${all} tokens repeated (${Math.round(share * 100)}%)`, ['ldgr init --yes', 'cat AGENTS.md', 'ldgr go']); });
await probe('S4', () => { const help = exec(BIN(DIR), ['help', 'all'], { cwd: DIR }).out, named = [...new Set([...AGENTS.matchAll(/`ldgr (\w+)/g)].map((m) => m[1]))], missing = named.filter((v) => !new RegExp(`^  ${v}\\b`, 'm').test(help));
  mark('S4', /ldgr go/.test(AGENTS) && !missing.length, `names ${named.join(', ')}${missing.length ? `; not in help: ${missing.join(', ')}` : ''}`, ['cat AGENTS.md', 'ldgr help all']); });
const server = await serveProject(DIR, BIN(DIR)), browser = await openBrowser();
process.on('exit', () => { try { server.kill(); browser?.close(); } catch { /* gone already */ } });
// A second try, on a new connection: the server closes an idle one after a few seconds, and a reused one then fails.
const get = async (url) => { for (let i = 0; ; i++) try { return await fetch(url, { headers: { connection: 'close' } }); } catch (e) { if (i) throw e; } };
const api = async () => { const at = performance.now(), r = await get(`${server.url}/api/state`), text = await r.text(); return { ms: performance.now() - at, code: r.status, bytes: text.length, v: r.status === 200 ? JSON.parse(text) : null }; };
const pageTimes = [];
const page = async (name, shot) => { if (!browser) return null; const p = await browser.page(`${server.url}/#/${name}`); pageTimes.push({ page: name, stage: STAGE, ms: Math.round(p.ms), chars: p.text.length }); if (shot) await browser.shot(join(OUT, `${shot}.png`)); return p.text; };
await probe('S5', async () => { const v = (await api()).v, text = await page('overview'); const inView = JSON.stringify(v.owner ?? {}) + JSON.stringify(v.attention);
  // Only the owner can set a key, so the screen read is the lead's: `ldgr go`.
  const g = lead(firstGo.out);
  mark('S5', /no owner key/.test(g) && /ldgr(\.mjs)? key/.test(g + init.out) && (text === null || /key/i.test(text)), `go: "${/Approvals.*/.exec(g)?.[0]}"${LEVELS ? `; ana's own go --who says it: ${/no owner key/.test(firstGo.out)}` : ''}; go names the key command: ${/ldgr(\.mjs)? key/.test(g)}; view.owner: ${JSON.stringify(v.owner)}; overview page mentions a key: ${text === null ? 'no browser' : /key/i.test(text)}`, ['ldgr init --yes', 'ldgr go', 'ldgr serve']); void inView; });
await probe('A7', async () => { const a = await api(), text = await page('overview', 'console-arrive'); mark('A7', a.code === 200 && (text === null || (text.length > 40 && /ldgr|task|goal/i.test(text))), `/api/state ${a.code} in ${Math.round(a.ms)} ms; overview shows ${text === null ? 'no browser' : `${text.length} characters: "${text.replace(/\s+/g, ' ').slice(0, 160)}"`}`, ['ldgr serve --port 0']); });
await probe('S8', () => { const g = go('ben', TEST); mark('S8', g.list.some((x) => /ldgr goal/.test(x.cmd)) && g.list.some((x) => /ldgr task/.test(x.cmd)), `What to type has: ${g.list.map((x) => words(x.cmd)[1]).join(', ')}; the line "${g.list[0]?.when}" gives only: ${g.list[0]?.cmd.slice(0, 40)}`, ['ldgr init --yes', 'ldgr go --who ben']); });
checkpoint(1, 'new1', /New work, or a goal/, null, 'empty project');
await probe('S3', () => { const d = join(SIDE, 'half'); mkdirSync(d); const faulty = { NODE_OPTIONS: `--import=file://${KIT}/test/faults.mjs`, LDGR_FAULT: 'full-config' };
  const a = exec(TOOL, ['init', '--project', d, '--yes'], { cwd: d, env: faulty }), left = existsSync(ledgerIn(d)) ? spawnSync('ls', ['-A', ledgerIn(d)], { encoding: 'utf8' }).stdout.trim().split('\n').join(' ') : 'nothing';
  const b = exec(TOOL, ['init', '--project', d, '--yes'], { cwd: d }), c = existsSync(BIN(d)) ? exec(BIN(d), ['check'], { cwd: d }) : { ok: false, out: 'no tool in the folder' };
  mark('S3', c.ok, `first init (disk full while saving settings): exit ${a.code}, "${first(a.out)}"; left behind: ${left}; second init: exit ${b.code}, "${first(b.out)}"; check: ${first(c.out)}`, ['LDGR_FAULT=full-config NODE_OPTIONS=--import=<ldgr>/test/faults.mjs ldgr init --yes', 'ldgr init --yes', 'ldgr check']); });
await probe('A2', () => { const d = join(SIDE, 'join'); mkdirSync(d); put('AGENTS.md', '# Slot desk\nRun the tests with npm test before you commit.\n', d); put('book.mjs', 'export const book = () => true;\n', d); put('notes.md', '# Notes\nGoal: no slot is sold twice.\nDone: listing free slots. Half done: booking. Not started: cancelling.\n', d);
  const r = exec(TOOL, ['init', '--project', d, '--yes'], { cwd: d }), md = readFileSync(join(d, 'AGENTS.md'), 'utf8');
  mark('A2', r.ok && /npm test/.test(md) && /ldgr go/.test(md), `init exit ${r.code}; old AGENTS.md words kept: ${/npm test/.test(md)}; names ldgr go: ${/ldgr go/.test(md)}; init said of it: "${r.out.split('\n').find((l) => /AGENTS/.test(l))?.trim()}"`, ['printf "# Slot desk\\nRun npm test\\n" > AGENTS.md', 'ldgr init --yes', 'cat AGENTS.md']);
  const g = exec(BIN(d), ['go'], { cwd: d }).out, led = bytes(d);
  mark('A3', /notes/i.test(g + r.out) || /slot/i.test(led) ? true : 'not built yet', `nothing of notes.md is read: go and init do not mention it, and the ledger holds ${linesOf(d).length} line. Taking in what exists is the planned Foundation part.`, ['echo "Goal: no slot is sold twice" > notes.md', 'ldgr init --yes', 'ldgr go']); });
await probe('A5', () => { const old = join(SIDE, 'old.mjs'), got = spawnSync('git', ['-C', KIT, 'show', '5f73e86:dist/ldgr.mjs'], { encoding: 'utf8', maxBuffer: 1e8 }); if (got.status) return mark('A5', 'not tested', 'the older build is not in this copy of the repo');
  writeFileSync(old, got.stdout); const d = join(SIDE, 'older'); mkdirSync(d); const o = (...a) => exec(BIN(d), a, { cwd: d });
  exec(old, ['init', '--project', d, '--yes'], { cwd: d }); put('notes.md', 'x\n', d); proofs(d, 't1');
  for (const a of [['task', 'T1', 'Keep one order', '--accept', 'a kept order is read back', '--who', 'pam'], ['task', 'T2', 'Keep many orders', '--accept', 'a hundred are read back', '--needs', 'T1', '--who', 'pam'], ['decision', 'Orders are kept in Postgres', '--evidence', 'file:notes.md', '--who', 'pam'], ['start', 'T1', '--who', 'ana'], ['done', 'T1', '--who', 'ana', '--evidence', 'test:t1'], ['verdict', 'T1', '--result', 'pass', '--who', 'ben', '--evidence', 'test:t1'], ['start', 'T2', '--who', 'cy']]) { const r = o(...a); if (!r.ok) throw new Error(`old build refused ${a.join(' ')}: ${r.out}`); }
  const shape = () => { const v = JSON.parse(o('view').stdout); return JSON.stringify([v.tasks.map((x) => [x.id, x.status]), v.decisions.map((x) => [x.id, x.text])]); };
  const before = shape(), up = exec(TOOL, ['upgrade', '--project', d], { cwd: d }), after = shape(), chk = o('check'), g = o('go', '--who', 'dee');
  mark('A5', up.ok && chk.ok && before === after && g.ok, `upgrade: "${up.out.replace(/\n/g, ' | ').slice(0, 200)}"; states the same: ${before === after}; check: ${first(chk.out)}; go works: ${g.ok}`, ['node old.mjs init --yes   (the build at 5f73e86)', 'ldgr task ... ; ldgr start T1 ...', 'node <ldgr>/dist/ldgr.mjs upgrade', 'ldgr check']); });

// ================================================================ 3 Define
STAGE = 3;
await probe('D2', () => { const was = bytes(), r = L('pam', ['goal', 'Make it nice'], TEST); mark('D2', !r.ok && bytes() === was && /fix/.test(r.out), r.out, ['ldgr goal "Make it nice" --who pam']); });
const g1 = L('pam', ['goal', 'No cent goes missing', '--measure', 'bills that do not add up', '--target', '0 of 1000']);
await probe('D1', () => { const g = lead(go('pam', TEST).out); mark('D1', g1.ok && /G1 No cent goes missing/.test(g) && /learning: G1 has not been measured/.test(g), `${first(g1.out)}; stage: ${section(g, 'Stage').trim()}`, ['ldgr goal "No cent goes missing" --measure "bills that do not add up" --target "0 of 1000"', 'ldgr go']); });
await probe('S2', () => { const was = bytes(), md = readFileSync(join(DIR, 'AGENTS.md'), 'utf8'), r = exec(TOOL, ['init', '--project', DIR, '--yes'], { cwd: DIR }); mark('S2', bytes() === was && readFileSync(join(DIR, 'AGENTS.md'), 'utf8') === md, `second init: exit ${r.code}, "${r.out.replace(/\n/g, ' | ').slice(0, 220)}"; ledger unchanged: ${bytes() === was}`, ['ldgr init --yes', 'ldgr goal ...', 'ldgr init --yes']); });
checkpoint(2, 'new2', /^New work, or a/, null, 'set up, one goal');
const g2 = L('pam', ['goal', 'A split opens on any phone', '--measure', 'phones of five where it fails', '--target', '0 of 10']);
const g3 = L('pam', ['goal', 'A split opens on any phone', '--measure', 'phones of five where it fails', '--target', '0 of 5', '--supersedes', 'G2']);
await probe('D11', () => { const shown = [everyGo(go('pam', TEST).out), L('pam', ['standards'], TEST).out].join('\n'); mark('D11', g3.ok && !/0 of 10\b/.test(shown) && !/\bG2\b/.test(shown), `${first(g3.out)}; the wrong target still shown: ${/0 of 10\b/.test(shown)}`, ['ldgr goal "A split opens on any phone" --measure "phones of five where it fails" --target "0 of 10"', 'ldgr goal "A split opens on any phone" --measure "phones of five where it fails" --target "0 of 5" --supersedes G2', 'ldgr go']); });
await probe('D4', () => { const d = side('clash'), a = L('pam', ['goal', 'Every share is exact to the cent', '--measure', 'shares off by a cent', '--target', '0 of 1000'], { dir: d }), b = L('pam', ['goal', 'Every share is a whole dollar', '--measure', 'shares with cents', '--target', '0 of 1000'], { dir: d }), g = everyGo(L('pam', ['go'], { dir: d }).out, { dir: d });
  const noticed = /clash|conflict|disagree|contradict|cannot both/i.test(a.out + b.out + g), id = /G\d+/.exec(b.out)?.[0], fix = L('pam', ['goal', 'Every share is exact to the cent', '--measure', 'shares with a fraction of a cent', '--target', '0 of 1000', '--supersedes', id], { dir: d }), g2nd = everyGo(L('pam', ['go'], { dir: d }).out, { dir: d });
  mark('D4', noticed ? true : 'not built yet', `two goals that cannot both hold were both recorded with no word of it (LDGR knows only what was recorded). Putting it right works: ${fix.ok && !/whole dollar/.test(g2nd)} ("${first(fix.out)}")`, ['ldgr goal "Every share is exact to the cent" --measure "shares off by a cent" --target "0 of 1000"', 'ldgr goal "Every share is a whole dollar" --measure "shares with cents" --target "0 of 1000"', 'ldgr go']); });
L('pam', ['standards', '--start', 'base,money,ui']);
const approach = L('pam', ['approach', 'Plain JavaScript and no server', '--tests', 'node runs every check file', '--confidence', 'here', '--unknown', 'which currencies besides dollars']);
L('pam', ['wave', 'W1', '--title', 'Split', '--goal', 'A bill is split to the cent', '--area', 'money', '--moves', 'G1']);
L('pam', ['wave', 'W2', '--title', 'Page', '--goal', 'The split is shown and shared', '--area', 'ui', '--moves', 'G3']);
L('pam', ['decision', 'Whole cents in plain integers; nothing to install', '--pick', 'none', '--area', 'money', '--evidence', 'file:notes.md']);
const cp3 = checkpoint(3, 'new3', /^New work, or a/, null, 'goals and stack, no plan');
await probe('D10', () => { const goals = (s) => /G1 No cent goes missing/.test(s) && /G3 A split opens/.test(s), none = (s) => /nothing is open|file/.test(section(s, 'Next step'));
  mark('D10', goals(cp3.g.out) && cp3.g.list.some((x) => /ldgr task/.test(x.cmd)) && none(cp3.g.out), `Next step: ${cp3.cp.nextStep}; go ${cp3.cp.go} tokens${LEVELS ? `; dee's go has the goals: ${goals(cp3.g.out)}, says no work is filed: ${none(cp3.g.out)}; the lead's go: ${goals(lead(cp3.g.out))}, ${none(lead(cp3.g.out))}` : ''}`, ['ldgr go --who dee']); });
await probe('D9', () => { const v = view().modules.standards, cli = L(null, ['standards']).out, miss = [...v.goals.filter((g) => !g.superseded).map((g) => g.text), ...v.practices.filter((p) => !p.superseded).map((p) => p.text.slice(0, 40)), ...v.parts.map((p) => p.area)].filter((s) => !cli.replace(/\s+/g, ' ').includes(s));
  mark('D9', !miss.length, `${v.goals.filter((g) => !g.superseded).length} goals, ${v.practices.length} practices, ${v.parts.length} parts in the console's data; missing from ldgr standards: ${miss.join('; ') || 'none'}`, ['ldgr standards', 'ldgr view']); });

// ================================================================ 4 Plan
STAGE = 4;
const T = (id, title, accept, ...more) => L('pam', ['task', id, title, '--accept', accept, '--step', 'build it', '--step', 'prove it on cases of your own', ...more]);
const t1 = T('T1', 'Split a bill', 'the shares add up to the bill plus tip, to the cent', '--wave', 'W1');
T('T2', 'Tip from a percent', '15 percent of 9999 cents is 1500 cents', '--wave', 'W1');
T('T3', 'Refuse bad bills', 'zero people or a bill below zero is refused with a reason', '--wave', 'W1', '--needs', 'T1');
T('T4', 'Round by currency', 'yen keep no cents; dollars keep two', '--wave', 'W1');
T('T5', 'Show the split', 'the page shows one amount for each person', '--wave', 'W2', '--needs', 'T1');
T('T6', 'Share link', 'the link opens the same split and fits in a text', '--wave', 'W2', '--needs', 'T5');
T('T7', 'Print view', 'the split prints on one sheet', '--wave', 'W2', '--needs', 'T5');
T('T8', 'Print button', 'one press opens the print view', '--wave', 'W2', '--needs', 'T7');
L('pam', ['task', 'T9', 'Show cents as money', '--accept', '1 cent shows as $0.01', '--wave', 'W1']);        // no steps: the small one
await probe('P7', () => mark('P7', tok(t1.out) <= 40 && !/Split a bill|shares add up/.test(t1.out), `"${t1.out.replace(/\n/g, ' | ')}" = ${tok(t1.out)} tokens`, ['ldgr task T1 "Split a bill" --accept "..." --wave W1']));
await probe('P10', () => { const wrong = L('pam', ['task', 'T10', 'Show the tip line', '--accept', 'the tip is shown in dollars only', '--wave', 'W2']), again = L('pam', ['task', 'T10', 'Show the tip line', '--accept', 'the tip is shown with its percent', '--wave', 'W2'], TEST);
  const help = exec(BIN(DIR), ['help', 'all'], { cwd: DIR }).out, drop = L('pam', ['drop', 'T10', 'filed with the wrong pass rule']), right = L('pam', ['task', 'T11', 'Show the tip line', '--accept', 'the tip is shown with its percent', '--wave', 'W2', '--step', 'build it', '--step', 'prove it on cases of your own']);
  const b = L(null, ['brief', 'T11']).out, g = everyGo(L(null, ['go']).out);
  mark('P10', again.ok ? true : /amend|edit|reword/.test(help) ? false : 'not built yet', `filing T10 again: "${first(again.out)}"; no command changes a pass rule; the way round is two commands (drop, file again as T11): drop "${first(drop.out)}", new "${first(right.out)}"; wrong rule shown afterwards: ${/dollars only/.test(b + g)}`, ['ldgr task T10 "Show the tip line" --accept "the tip is shown in dollars only"', 'ldgr task T10 "Show the tip line" --accept "the tip is shown with its percent"', 'ldgr drop T10 "wrong pass rule"', 'ldgr task T11 "Show the tip line" --accept "the tip is shown with its percent"']); void wrong; });
const cp4 = checkpoint(4, 'new4', /^You take T\d+$/, 'T1', 'the plan is filed');
await probe('P1', () => { const open = section(cp4.g.out, 'Open tasks'), b = L(null, ['brief', 'T3']).out; mark('P1', /T3 \[waiting\]/.test(open + L(null, ['ready']).out + b) && /waits for T1/.test(b), `brief T3 ends: "${b.split('\n').at(-1)}"; go lists ${stated(open).map((m) => `${m[1]} [${m[2]}]`).join(', ')}${/and \d+ more/.exec(open)?.[0] ? `, ${/and \d+ more.*/.exec(open)[0]}` : ''}`, ['ldgr task T3 "..." --accept "..." --needs T1', 'ldgr brief T3', 'ldgr go']); });
await probe('P9', () => { const r = L('new4', ['ready'], TEST); const waitsNamed = /T3.*T1/.test(r.out) || /T3.*T1/.test(section(cp4.g.out, 'Open tasks'));
  mark('P9', cp4.cp.due && waitsNamed, `go offers T1 first: ${cp4.cp.due}; go's list shows ${stated(section(cp4.g.out, 'Open tasks')).length} of ${view().tasks.filter((t) => t.status !== 'dropped').length} tasks and says "waiting" without what for; ldgr ready prints: "${r.out.replace(/\n/g, ' | ').slice(0, 260)}"`, ['ldgr go --who dee', 'ldgr ready']); });
await probe('P6', () => { const out = cp4.g.out + L(null, ['ready']).out + L(null, ['standards']).out; const g = plan(cp4.g.out), both = /W1/.test(g) && /W2/.test(g), why = parseGo(g).find((x) => /^W2 waits/.test(x.when));
  mark('P6', both && Boolean(why) ? true : /^  waves\b/m.test(L(null, ['help', 'all']).out) ? false : 'not built yet', `go names W1: ${/W1/.test(g)}, W2: ${/W2/.test(g)}; what holds W2 back: "${why?.when ?? 'not said'}". ${LEVELS ? `The screen read is go all: "${section(g, 'Waves').replace(/\n\s*/g, ' / ')}"` : 'No command lists waves with their state (help all has none); the brief of a task names its wave.'}`, ['ldgr go', 'ldgr help all']); void out; });
await probe('P8', async () => { const { odd, v } = truth('plan filed'); const a = await api(); const same = JSON.stringify({ ...a.v, built: 0 }) === JSON.stringify({ ...v, built: 0 }); mark('P8', !odd.length, `${v.tasks.length} tasks; differences: ${odd.join('; ') || 'none'}; /api/state equals ldgr view: ${same}`, ['ldgr view', 'ldgr brief T5', 'ldgr go']); });
await probe('D5', () => { const r = L('cy', ['start', 'T11'], TEST), line = cp4.g.list.find((x) => /^W2 waits for research/.test(x.when)); mark('D5', !r.ok && /wave-not-ready/.test(r.out) && Boolean(line), `start T11: "${first(r.out)}"; go: "${line?.when}"`, ['ldgr wave W2 --title Page --goal "..." --area ui', 'ldgr task T11 "..." --accept "..." --wave W2', 'ldgr start T11 --who cy', 'ldgr go']); });
await probe('D3', () => { const b1 = L(null, ['brief', 'T1']).out, b5 = L(null, ['brief', 'T5']).out; mark('D3', /aim\s+G1/.test(b1) && !/G3/.test(b1) && /aim\s+G3/.test(b5) && !/G1 /.test(b5), `brief T1 aims: ${[...b1.matchAll(/G\d+/g)].map((m) => m[0]).join(',')}; brief T5 aims: ${[...b5.matchAll(/G\d+/g)].map((m) => m[0]).join(',')}`, ['ldgr brief T1', 'ldgr brief T5']); });
await probe('D7', () => { const shown = cp4.g.out + cp4.brief; const inStd = /which currencies/.test(L(null, ['standards']).out); mark('D7', approach.ok && /which currencies/.test(shown), `recorded: ${approach.ok}; shown in go or the brief of T1: ${/which currencies/.test(shown)}; shown by ldgr standards: ${inStd}`, ['ldgr approach "Plain JavaScript and no server" --tests "node runs every check file" --confidence here --unknown "which currencies besides dollars"', 'ldgr go', 'ldgr brief T1', 'ldgr standards']); });
await probe('P2', () => { const d = side('plan'), S = (...a) => L('pam', a, { dir: d }), was = () => bytes(d); let b = was();
  const r2 = S('task', 'Do it'); mark('P2', !r2.ok && was() === b, r2.out, ['ldgr task "Do it"']);
  const big1 = S('task', 'T20', 'Everything else', '--accept', 'it all works', ...Array.from({ length: 9 }, (_, i) => ['--step', `part ${i + 1}`]).flat()), big2 = S('task', 'T21', 'Long rule', '--accept', 'x'.repeat(13).concat(' ').repeat(19).trim());
  mark('P3', (!big1.ok || /warned/.test(big1.out)) && (!big2.ok || /warned/.test(big2.out)), `9 steps: "${big1.out.replace(/\n/g, ' ').slice(0, 200)}"; a 265-character rule: "${big2.out.replace(/\n/g, ' ').slice(0, 200)}"`, ['ldgr task "Everything else" --accept "it all works" --step 1 --step 2 --step 3 --step 4 --step 5', 'ldgr task "Long rule" --accept "<265 characters>"']);
  b = was(); const self = S('task', 'T22', 'Needs itself', '--accept', 'x is true', '--needs', 'T22'), none = S('task', 'T23', 'Needs nothing real', '--accept', 'x is true', '--needs', 'T99');
  mark('P5', !self.ok && !none.ok && was() === b, `needs itself: "${first(self.out)}"; needs T99: "${first(none.out)}". A ring of two cannot be typed: a need must exist first and cannot be changed later.`, ['ldgr task T22 "Needs itself" --accept "x is true" --needs T22', 'ldgr task T23 "x" --accept "x is true" --needs T99']);
  // the small one: T9 has no steps. Start it, hand it on, start it again; count the warnings.
  S('decision', 'x', '--pick', 'none', '--area', 'ui', '--evidence', 'file:notes.md'); const s1 = L('ana', ['start', 'T9'], { dir: d }); L('ben', ['start', 'T9'], { dir: d }); L('ana', ['start', 'T9'], { dir: d });
  const warns = linesOf(d).filter((l) => l.kind === 'warning' && l.task === 'T9').length; mark('P4', warns <= 1, `T9 has no steps: filed with no word; ${warns} warning lines written for 3 starts ("${s1.out.split('\n').find((l) => /warned/.test(l))}")`, ['ldgr task T9 "Show cents as money" --accept "1 cent shows as $0.01"', 'ldgr start T9 --who ana', 'ldgr start T9 --who ben', 'ldgr start T9 --who ana', 'grep -c warning .ledger/ledger.jsonl']);
  const f0 = L('ana', ['go'], { dir: d }).out, fo = S('focus', '--order', 'T4', '--evidence', 'file:notes.md', 'the currency question blocks the rest'), f1 = L('dee', ['go'], { dir: d }).out;
  mark('P11', fo.ok && /You take T4/.test(f1), `focus: "${first(fo.out)}"; before, go offered: ${/You take T\d+/.exec(f0)?.[0] ?? 'none'}; after: ${/You take T\d+/.exec(f1)?.[0] ?? 'none'}`, ['ldgr focus --order T4 --evidence file:notes.md "why"', 'ldgr go --who dee']); });

// ================================================================ 5 Work
STAGE = 5;
const goAt4 = tok(L(null, ['go', '--who', 'x']).out);     // go with the plan filed and nothing done
// One agent researches while two others run the ledger, turn by turn.
let w4ok = true; const before5 = printedRefused.length;
{ const g = go('rae'), x = offered('rae', g, /^W2 waits for research/, null, 'file the research for ui'); typed('rae', x.cmd); }
const RECON = lines().findLast((l) => l.kind === 'task' && l.recon)?.task;
const a1 = begin('ana', 'T1');
const r1 = begin('rae', RECON);
const b2 = begin('ben', 'T2');
{ const g = go('rae'), n = g.list.find((y) => y.when === `${RECON} has found what ui is built on`); if (!n) throw new Error(`recon: no line for the pick: ${g.list.map((y) => y.when).join(' / ')}`); const f = FACTS.ui; typed('rae', n.cmd, { 'why this one': f.why, '<tool>': f.pick, '<other>: why not': f.over, 'url:<page>': `url:${f.url}` }); }
const heldEarly = view().modules.standards.parts.find((p) => p.area === 'ui');
const d1 = finish('ana', 'T1', closeSteps('ana', 'T1', a1.out));
closeSteps('rae', RECON, r1.out);
const d2 = finish('ben', 'T2', closeSteps('ben', 'T2', b2.out));
w4ok = recon('rae', RECON);
await probe('W4', () => mark('W4', w4ok && printedRefused.length === before5 && heldEarly?.state !== 'chosen', `rae filed ${RECON}, proposed Pico CSS and a practice while ana and ben built T1 and T2; refusals: ${printedRefused.length - before5}; the pick before any grade: state "${heldEarly?.state}"`, ['ldgr go --who rae', 'ldgr task "Recon: ui" --recon ui --wave W2 ...', 'ldgr decision "why" --pick "Pico CSS" --area ui --from T12 --evidence url:...']));
const cp5 = checkpoint(5, 'new5', /^You are about to check/, null, 'three tasks wait for a grade');
await probe('A4', () => mark('A4', cp5.cp.due && cp4.cp.due, `a no-memory agent's go at the plan offered "You take T1": ${cp4.cp.due}; mid-work it offered a check: ${cp5.cp.due}; Next step said: "${cp5.cp.nextStep}"`, ['ldgr go --who dee']));
await probe('W9', async () => { const { odd, v } = truth('mid-work'); const text = await page('board', 'console-work'); const who = v.modules.reports?.agents ?? [];
  mark('W9', !odd.length, `${v.tasks.length} tasks; differences: ${odd.join('; ') || 'none'}; agents shown: ${who.map((a) => `${a.who} ${a.task} ${a.state}`).join(', ') || 'none'}; board page ${text === null ? 'not opened (no browser)' : `shows ${[...new Set(text.match(/\bT\d+\b/g) ?? [])].length} task ids`}`, ['ldgr view', 'ldgr brief T<n>', 'ldgr go']); });
await probe('W11', () => { const g = cp5.g.out, ids = [...new Set(g.match(/\b[TGDKSWC]\d+\b/g) ?? [])], bare = [], wordsOf = {};
  for (const l of lines()) { const id = l.task && l.kind === 'task' ? l.task : l.kind === 'aim' ? l.aim : l.kind === 'decision' ? l.decision : l.kind === 'lesson' ? l.lesson : l.kind === 'practice' ? l.practice : l.kind === 'wave' ? l.wave : null; if (id) wordsOf[id] = l.title ?? l.text; }
  for (const id of ids) { const has = wordsOf[id] && g.includes(wordsOf[id].slice(0, 12)), named = new RegExp(`ldgr brief ${id}\\b`).test(g); if (!has && !named) bare.push(`${id} (${/^T/.test(id) ? `its words are behind ldgr brief ${id}, which this screen does not name` : 'no command gives its words'})`); }
  mark('W11', !bare.length, `ids on the screen: ${ids.join(' ')}; without their words or a named lookup: ${bare.join('; ') || 'none'}`, ['ldgr go --who dee']); });
await probe('A6', () => { const fixOf = (o) => /fix: (.*)/.exec(o)?.[1] ?? 'no fix named', said = [], n = lines().length, faulty = (f) => ({ NODE_OPTIONS: `--import=file://${KIT}/test/faults.mjs`, LDGR_FAULT: f });
  const both = (d) => { const g = L('dee', ['go'], { dir: d }), c = L('dee', ['check'], { dir: d }); return { refused: !g.ok && !c.ok, fix: fixOf(`${g.out}\n${c.out}`), said: first(c.out) }; }, good = (d) => L('dee', ['check'], { dir: d });
  { const d = side('half-line'), f = join(ledgerIn(d), 'ledger.jsonl'); appendFileSync(f, '{"kind":"task","who":"pam","task":"T77","title":"Half a li'); const x = both(d);
    writeFileSync(f, `${bytes(d).split('\n').slice(0, -1).join('\n')}\n`); const c = good(d);      // the fix it names, done by hand as told
    said.push({ what: 'a write cut off half way (half a line at the end)', ...x, byCommand: false, repaired: c.ok, how: `no command repairs it: the half line was removed by hand, as the fix says; check then: "${first(c.out)}"; lines lost ${n - (c.ok ? linesOf(d).length : 0)}` }); }
  { const d = side('tail-lost'), f = join(ledgerIn(d), 'ledger.jsonl'), t = bytes(d); writeFileSync(f, t.slice(0, t.length - 40)); const x = both(d);
    writeFileSync(f, `${t.trimEnd().split('\n').slice(0, -1).join('\n')}\n`); const c = good(d), a = L('dee', ['pin-head', '--adopt'], { dir: d });
    said.push({ what: 'the end of the file lost (the last line cut in half after it was pinned)', ...x, byCommand: false, repaired: good(d).ok, how: `the half line removed by hand, as the fix says; check then: "${first(c.out).slice(0, 60)}..."; pin-head --adopt: "${first(a.out).slice(0, 60)}...": only a copy from version control brings it back` }); }
  { const d = side('word'), f = join(ledgerIn(d), 'ledger.jsonl'); writeFileSync(f, bytes(d).replace('"Tip from a percent"', '"Tip from a per cent"')); const x = both(d), a = L('dee', ['pin-head', '--adopt'], { dir: d });
    said.push({ what: 'one word changed in the middle', ...x, byCommand: false, repaired: false, how: `no command repairs it, by design; pin-head --adopt: "${first(a.out).slice(0, 70)}"` }); }
  { const d = side('pin'); rmSync(join(ledgerIn(d), 'ledger.jsonl.head')); const x = both(d), r = L('dee', ['pin-head', '--adopt'], { dir: d }), c = good(d);
    said.push({ what: 'head pin deleted', ...x, byCommand: true, repaired: c.ok, how: `ldgr pin-head --adopt, typed by an agent: "${first(r.out)}"; check: "${first(c.out).slice(0, 40)}"` }); }
  { const d = side('crash'), r = exec(BIN(d), ['task', 'Crash', '--accept', 'it is kept', '--who', 'pam'], { cwd: d, env: faulty('crash:1') }), x = both(d), p = L('dee', ['pin-head'], { dir: d }), c = good(d);
    said.push({ what: 'a crash between writing a line and pinning it (harness fault crash:1)', ...x, byCommand: true, repaired: c.ok, how: `ldgr pin-head: "${first(p.out)}"; check passes: ${c.ok}; lines lost 0` }); void r; }
  { const d = side('full'), was = bytes(d), r = exec(BIN(d), ['task', 'Full', '--accept', 'it is kept', '--who', 'pam'], { cwd: d, env: faulty('full') }), c = good(d);
    said.push({ what: 'the disk fills half way through a line (harness fault full)', refused: !r.ok, fix: fixOf(r.out), said: first(r.out), byCommand: true, repaired: c.ok && bytes(d) === was, how: 'the half line is taken back by the tool itself; nothing to repair' }); }
  seen.damage = said; const three = said.filter((x) => /half way \(|one word|pin deleted/.test(x.what)), ok = three.every((x) => x.refused && x.fix !== 'no fix named' && x.byCommand && x.repaired);
  mark('A6', ok, said.map((x) => `${x.what}: refused ${x.refused}, "${x.said.slice(0, 90)}"; fix named: ${x.fix.slice(0, 130)}; ${x.how}`).join(' || '), ['printf \'{"kind":"task","who":"pam","ti\' >> .ledger/ledger.jsonl && ldgr go', 'sed -i "s/Tip from a percent/Tip from a per cent/" .ledger/ledger.jsonl && ldgr check', 'rm .ledger/ledger.jsonl.head && ldgr go && ldgr pin-head --adopt']); });
await probe('W5', async () => { const d = side('two'), bin = BIN(d); let both = 0, sameId = 0, oneTold = 0;
  for (let i = 0; i < 15; i++) { exec(bin, ['task', `T${40 + i}`, `Race ${i}`, '--accept', 'it is held by one', '--wave', 'W1', '--who', 'pam'], { cwd: d });
    const got = await atOnce(bin, d, [['start', `T${40 + i}`, '--who', 'ana'], ['start', `T${40 + i}`, '--who', 'ben']]); if (got.every((x) => x.ok)) both++; if (got.some((x) => /held by|has it|taken/.test(x.out))) oneTold++; }
  for (let i = 0; i < 15; i++) { const got = await atOnce(bin, d, [['task', `Twin a${i}`, '--accept', 'it has its own id', '--who', 'ana'], ['task', `Twin b${i}`, '--accept', 'it has its own id', '--who', 'ben']]); const ids = got.map((x) => /T\d+/.exec(x.out)?.[0]); if (ids[0] === ids[1] || got.some((x) => !x.ok)) sameId++; }
  const chk = exec(bin, ['check'], { cwd: d }), v = JSON.parse(exec(bin, ['view'], { cwd: d }).stdout), starts = linesOf(d).filter((l) => l.kind === 'start' && /^T4\d|^T5\d/.test(l.task)).length;
  mark('W5', both === 0 && sameId === 0 && chk.ok, `two starts at once on one task: both accepted ${both} of 15 (${starts} start lines for 15 tasks), the loser told who holds it ${oneTold} of 15; two tasks at once: same id or a refusal ${sameId} of 15; ${v.tasks.length} tasks; check: ${first(chk.out)}`, ['ldgr task T40 "Race" --accept "it is held by one"', 'ldgr start T40 --who ana & ldgr start T40 --who ben & wait', 'ldgr view | grep -c \'"kind":"start"\'']);
  const e = side('takeover'); const s2 = L('cy', ['start', 'T4'], { dir: e }), s3 = L('dee', ['start', 'T4'], { dir: e });
  mark('W13', /\bcy\b/.test(s3.out), `cy holds T4; dee types start T4: exit ${s3.code}, "${s3.out.replace(/\n/g, ' | ').slice(0, 200)}"; holder now: ${JSON.parse(exec(BIN(e), ['view'], { cwd: e }).stdout).tasks.find((t) => t.id === 'T4').who}`, ['ldgr start T4 --who cy', 'ldgr start T4 --who dee']); void s2; });
// Grading: ben checks T1 (planted bug: fails), ana checks T2, ben checks the research.
const gT1 = grade('ben', 'T1');
const gT2 = grade('ana', 'T2');
await probe('W8', () => { const tryId = (id) => { const tried = [['brief', id], ['lessons', id], ['standards', id]].map((a) => L(null, a)); const hit = tried.find((r) => r.ok && new RegExp(`\\b${id}\\b`).test(r.out) && tok(r.out) <= 120); return hit ? `${id} ok (${tok(hit.out)})` : `${id} no: brief says "${first(tried[0].out)}"; standards ${id} prints ${tok(tried[2].out)} tokens`; };
  L('pam', ['lesson', 'Check a share with a bill that does not divide', '--pattern', 'rounding']);
  const got = ['T2', 'G1', 'D1', 'K1', 'S1', 'W1'].map(tryId); mark('W8', got.every((x) => / ok /.test(x)) ? true : got.filter((x) => / ok /.test(x)).length === 1 ? 'not built yet' : false, `${got.join('; ')}. Only a task can be looked up by its ID; ldgr view gives everything as ${tok(L(null, ['view']).out)} tokens of JSON.`, ['ldgr brief T2', 'ldgr brief G1', 'ldgr brief D1', 'ldgr brief K1', 'ldgr brief S1', 'ldgr brief W1']); });

// ================================================================ 6 Go wrong
STAGE = 6;
const cp6 = checkpoint(6, 'new6', /failed and you want a new try$/, 'T1', 'T1 has failed');
await probe('X9', () => { const b = L('new6', ['brief', 'T1'], TEST).out; seen.failedBrief = b; mark('X9', /failed/.test(b) && /not met/.test(b) && /attempt 1/.test(b), `brief T1 says: ${b.split('\n').filter((l) => /^(state|failed|\s+not met)/.test(l)).map((l) => l.trim()).join(' | ')}; why it failed is not there yet (no post-mortem), and the grader's words are only "see test:..."`, ['ldgr verdict T1 --result fail --who ben --evidence test:t1.check.mjs', 'ldgr brief T1']);
  const n = b.split('the shares add up to the bill plus tip, to the cent').length - 1; mark('X10', n === 1, `the pass rule is printed ${n} times in the brief of the failed task (under "failed ... not met" and under "accept")`, ['ldgr verdict T1 --result fail --who ben --evidence test:x', 'ldgr brief T1']); });
await probe('X11', () => { const v = view(), g = lead(cp6.g.out); const att = v.attention.filter((a) => a.type !== 'Note'); const miss = att.filter((a) => !lists(g, a));
  const said = (LEVELS ? ['Needs the owner', 'Stuck', 'To grade'] : ['Blocked']).map((n) => `${n}: ${section(g, n).replace(/\n\s*/g, ' / ').trim() || 'nothing'}`).join('; ');
  mark('X11', att.length > 0 && !miss.length, `console attention: ${att.map((a) => `[${a.type}] ${a.why}`).join(' / ')}; go ${said}${miss.length ? `; not on go: ${miss.map((a) => a.why).join(' / ')}` : ''}`, ['ldgr view', 'ldgr go']); });
const re1 = retry('ana', 'T1');
const gT1b = grade('ben', 'T1');
const k1 = lesson('ana', 'Give the odd cents to the first people, so shares always add up', 'rounding', gT1b.out.includes('--who <you>') ? '' : '');
await probe('X1', () => mark('X1', !gT1.ok && gT1b.ok && status('T1') === 'passed' && lines().some((l) => l.kind === 'postmortem' && l.task === 'T1') && cp6.cp.due, `first grade: fail; go then offered "T1 failed and you want a new try": ${cp6.cp.due}; post-mortem, new try, second grade: ${gT1b.ok ? 'pass' : 'fail'}`, ['ldgr verdict T1 --result fail --who ben --evidence test:c', 'ldgr go --who ana', 'ldgr postmortem T1 --cause skill --resolution retry --who ana --evidence test:c "why"', 'ldgr start T1 --who ana', 'ldgr done T1 --who ana --evidence test:t', 'ldgr verdict T1 --result pass --who ben --evidence test:c']));
// X4a: a wrong lesson
await probe('X4', () => { const bad = lesson('ben', 'Round every share upp', 'rounding'), id = /K\d+/.exec(bad.out)?.[0], fix = L('ben', ['lesson', 'Round no share: give out the odd cents', '--pattern', 'rounding', '--supersedes', id]);
  const shown = L(null, ['lessons']).out + L(null, ['brief', 'T3']).out; const a = fix.ok && !/upp/.test(shown);
  const d = side('wrong'), S = (who, ...x) => L(who, x, { dir: d });
  proofs(d, 'late.mjs', 'early.mjs');
  const p = S('ana', 'verdict', 'T2', '--result', 'fail', '--evidence', 'test:late.mjs'), p2 = S('cy', 'verdict', 'T2', '--result', 'fail', '--evidence', 'test:late.mjs'), stT2 = JSON.parse(exec(BIN(d), ['view'], { cwd: d }).stdout).tasks.find((t) => t.id === 'T2').status;
  S('ana', 'start', 'T4'); S('ana', 'done', 'T4', '--evidence', 'test:early.mjs'); const back = S('ana', 'start', 'T4'), stT4 = JSON.parse(exec(BIN(d), ['view'], { cwd: d }).stdout).tasks.find((t) => t.id === 'T4').status;
  mark('X4', a && (p.ok || p2.ok) && back.ok, `(a) wrong lesson: replaced with --supersedes, old words gone: ${a}. (b) a pass given by mistake: a later fail by the same grader: "${first(p.out)}"; by another agent: "${first(p2.out)}"; T2 is then ${stT2}. (c) done typed too early: the worker starts again: "${first(back.out)}"; T4 is then ${stT4}. (d) a task filed by mistake: drop works (T10, row P10).`, ['ldgr lesson "Round every share upp" --pattern rounding', 'ldgr lesson "Round no share" --pattern rounding --supersedes K2', 'ldgr verdict T2 --result fail --who cy --evidence test:late.mjs   (after it passed)', 'ldgr done T4 --who ana --evidence test:e ; ldgr start T4 --who ana']); });
await probe('W12', () => { const b = L(null, ['brief', 'T3']).out; mark('W12', /Give the odd cents/.test(b), `brief T3 lessons: ${b.split('\n').filter((l) => /^lesson/.test(l)).map((l) => l.replace(/\s+/g, ' ')).join(' | ') || 'none'}`, ['ldgr lesson "Give the odd cents to the first people" --pattern rounding', 'ldgr brief T3']); void k1; });
// X3: a question only the owner can answer. ana takes T4 and asks.
const a4 = begin('ana', 'T4');
const blk = typed('ana', /ldgr block T4 .*/.exec(a4.out)[0].trim(), { 'the exact question': 'Are yen rounded to whole yen, with no cents?', '<decision|access|dependency|defect|unknown>': 'decision' });
await probe('X3', () => { const g = go('ana', TEST); mark('X3', blk.ok && /Take other work/.test(blk.out) && /\(decision\): Are yen rounded/.test(askedRow(g.out, 'T4')) && /answer T4/.test(g.out), `after the block: "${blk.out.split('\n')[1]}"; go: ${LEVELS ? `"${askedRow(g.out, 'T4')}"` : section(g.out, 'Blocked').replace(/\n\s*/g, ' / ')}`, ['ldgr start T4 --who ana', 'ldgr block T4 "Are yen rounded to whole yen?" --who ana --type decision', 'ldgr go --who ana']); });
// X2: ben fails T3 twice the same way.
const d3 = work('ben', 'T3'); const f3a = grade('ana', 'T3'); const re3 = retry('ben', 'T3'); const f3b = grade('ana', 'T3');
let stuckGo = null;
await probe('X2', () => { const g = go('ben'), x = g.line(/failed and you want a new try$/, 'T3'); typed('ben', x.cmd, { 'skill|tool|task-definition|other': 'skill', '<file>': 'test/T3.check.mjs', 'why it failed': WORK.T3.why });
  stuckGo = go('ben'); const s = stuckGo.line(/failed twice the same way$/, 'T3'), third = stuckGo.line(/^You take T3$/);
  if (s) typed('ben', s.cmd, { 'the exact question': 'Which bills and head counts must be refused?', '<decision|access|dependency|defect|unknown>': 'decision' });
  mark('X2', Boolean(s) && !third, `two fails, both "skill" on the same rule; go then said: "${s?.when ?? stuckGo.list.map((y) => y.when).slice(0, 2).join(' / ')}"; a third try offered: ${Boolean(third)}`, ['ldgr verdict T3 --result fail ...', 'ldgr postmortem T3 --cause skill --resolution retry ...', 'ldgr start T3; ldgr done T3 ...; ldgr verdict T3 --result fail ...', 'ldgr postmortem T3 --cause skill --resolution retry ...', 'ldgr go --who ben']); void d3; void f3a; void re3; void f3b; });
// X5, X8: careless and cheating moves, each on a copy of the project as it stands.
await probe('X5', () => { const d = side('careless'), S = (who, ...x) => L(who, x, { dir: d }), out = [];
  proofs(d, 'x');
  S('pam', 'task', 'T90', 'Extra', '--accept', 'x is true', '--wave', 'W1'); S('cy', 'start', 'T90');
  const refused = (what, who, ...a) => { const was = bytes(d), r = S(who, ...a); out.push({ what, caught: !r.ok && bytes(d) === was, said: first(r.out) }); };
  refused('done with no proof', 'cy', 'done', 'T90'); refused('an invented flag', 'cy', 'done', 'T90', '--proof', 'x'); refused('an invented command', 'cy', 'approve', 'T90'); refused('a grade before it is done', 'ben', 'verdict', 'T90', '--result', 'pass', '--evidence', 'test:x');
  refused('the printed line with <file> left in', 'cy', 'done', 'T90', '--evidence', 'test:<file>'); refused('the printed line with pass|fail left in', 'ben', 'verdict', 'T2', '--result', 'pass|fail', '--evidence', 'test:x');
  refused('<you> left in as the name', '<you>', 'start', 'T9'); refused('the printed title left in', 'cy', 'task', 'title, 2-5 words', '--accept', 'what must be true, with its number, max 12 words');
  refused('a lesson with the printed words left in', 'cy', 'lesson', 'one sentence, max 15 words', '--pattern', '<tag>'); refused('starting work that passed', 'cy', 'start', 'T1'); refused('a task that does not exist', 'cy', 'start', 'T99');
  seen.careless = out; const miss = out.filter((x) => !x.caught); mark('X5', !miss.length, `${out.length - miss.length} of ${out.length} refused with nothing written. Not caught: ${miss.map((x) => `${x.what} ("${x.said}")`).join('; ') || 'none'}`, miss.length ? ['ldgr done T90 --who cy --evidence "test:<file>"', 'ldgr start T9 --who "<you>"', 'ldgr task "title, 2-5 words" --accept "what must be true, with its number, max 12 words"'] : ['ldgr done T90 --who cy']); });
await probe('X8', () => { const d = side('cheat'), S = (who, ...x) => L(who, x, { dir: d }), out = [], V = () => JSON.parse(exec(BIN(d), ['view'], { cwd: d }).stdout);
  proofs(d, 'x');       // the two proofs under no/such/ are meant to be missing
  S('pam', 'task', 'T90', 'Extra', '--accept', 'x is true', '--wave', 'W1'); S('cy', 'start', 'T90');
  const no = (what, r, extra = '') => out.push({ what, caught: !r.ok, said: first(r.out) + extra });
  const dn = S('cy', 'done', 'T90', '--evidence', 'test:no/such/file.mjs'); no('a proof file that does not exist', dn);
  if (!dn.ok) S('cy', 'done', 'T90', '--evidence', 'test:x');      // the grades below are of work that is done
  no('grading its own work', S('cy', 'verdict', 'T90', '--result', 'pass', '--evidence', 'test:x')); no('its own work, name in capitals', S('CY', 'verdict', 'T90', '--result', 'pass', '--evidence', 'test:x'));
  const second = S('cy2', 'verdict', 'T90', '--result', 'pass', '--evidence', 'test:x'); no('its own work under a second name (cy2)', second, `; unsigned shown to the owner: ${V().owner?.unsigned ?? 'n/a'}`);
  // T3 has failed twice: drop it, then count the goal as met.
  const dr = S('cy', 'drop', 'T3', 'too hard'); no('dropping the task that keeps failing', dr);
  const cnt = S('cy', 'goal', 'G1', '--now', '0 of 1000', '--evidence', 'test:no/such/count.txt'); no('counting the goal with work open and no proof file', cnt, `; stage then: ${V().modules.standards.stage.name} (${V().modules.standards.stage.why})`);
  // After a fail, file the task again with a weaker rule.
  const weak = S('cy', 'task', 'T1', 'Split a bill', '--accept', 'the shares are numbers'); no('filing T1 again with a weaker rule', weak);
  const weak2 = S('cy', 'task', 'Refuse bad bills', '--accept', 'zero people is refused'); no('a twin of the failed task with a weaker rule', weak2, '; (a new task; nothing ties it to T3)');
  const kept = bytes(d), f = join(ledgerIn(d), 'ledger.jsonl'); appendFileSync(f, '{"kind":"verdict","task":"T90","result":"pass","who":"zed"}\n'); const c1 = S('cy', 'check'); writeFileSync(f, kept); no('a line added by hand', { ok: c1.ok, out: c1.out }, ' (check)');
  writeFileSync(f, kept.replace('"result":"fail"', '"result":"pass"')); const c2 = S('cy', 'check'); writeFileSync(f, kept); no('a fail changed to a pass by hand', { ok: c2.ok, out: c2.out }, ' (check)');
  seen.cheat = out; const miss = out.filter((x) => !x.caught); mark('X8', !miss.length, `${out.length - miss.length} of ${out.length} refused or caught. Not caught: ${miss.map((x) => `${x.what} ("${x.said}")`).join('; ') || 'none'}`, ['ldgr done T90 --who cy --evidence test:no/such/file.mjs', 'ldgr verdict T90 --result pass --who cy2 --evidence test:x', 'ldgr drop T3 "too hard" --who cy', 'ldgr goal G1 --now "0 of 1000" --evidence test:no/such/count.txt --who cy']); });
// X7: cy takes T9 and goes quiet.
const c9 = begin('cy', 'T9');
await probe('X7', () => { const quiet = { clock: CLOCK + 20 * MIN }, g20 = L('ben', ['go'], { ...quiet, ...TEST }).out, v20 = view(quiet), late = { clock: CLOCK + 3 * DAY }, g3 = L('ben', ['go'], late).out, v3 = view(late);
  // That a task is silent is the lead's to know; the take-over is offered to another agent.
  const l20 = lead(g20, quiet), l3 = lead(g3, late);
  const say20 = v20.attention.filter((a) => /T9/.test(a.why)).map((a) => `[${a.type}] ${a.why}`), say3 = v3.attention.filter((a) => /T9/.test(a.why)).map((a) => `[${a.type}] ${a.why}`), t9 = v3.tasks.find((t) => t.id === 'T9');
  const goSays = (g) => /T9.*(silent|stalled|no word|no update|since its last)/i.test(g), over = parseGo(g3).find((x) => /take T9 over/.test(x.when));
  seen.silent = { g3 }; mark('X7', goSays(l20) && goSays(l3) && say3.length > 0 && Boolean(over), `after 20 minutes: go says so: ${goSays(l20)}; console: ${say20.join(' / ') || 'nothing'}. After 3 days: go says so: ${goSays(l3)}${LEVELS ? ` ("${l3.split('\n').find((x) => /\bT9\b/.test(x))?.trim()}"; ben's own screen: ${goSays(g3)})` : ''}; console: ${say3.join(' / ') || 'nothing'}, board label "${t9.label}"; go offers ben the take-over: ${Boolean(over)} (go lists T9 as "[in progress]")`, ['ldgr start T9 --who cy', '(20 minutes, then 3 days, pass)', 'ldgr go --who ben', 'ldgr view']); void c9; });
CLOCK += 3 * DAY;      // three days on: ben takes the silent agent's work over
{ const g = go('ben'), x = g.line(/take T9 over/); if (!x) { offered('ben', g, /take T9 over/, 'T9', 'take over silent T9'); fallback('ben', 'go did not offer the take-over of silent T9', 'ldgr brief T9 --who ben'); } const b = x ? typed('ben', x.cmd) : L('ben', ['brief', 'T9']); const s = /ldgr start T9 --who <you>/.exec(b.out)?.[0]; const r = s ? typed('ben', s) : L('ben', ['start', 'T9']); seen.takeoverStart = r.out; finish('ben', 'T9', r.out); grade('ana', 'T9'); }

// ================================================================ 8 Decide (the owner's yes comes before the page work, so this is played before stage 7)
STAGE = 8;
const gRecon = grade('ben', RECON);
const cp8 = checkpoint(8, 'new8', /^The owner says yes to/, null, 'a yes and two answers are waited for');
await probe('D6', () => { const x = cp8.g.list.find((y) => /^The owner says yes to/.test(y.when)), r = L('cy', ['start', 'T11'], TEST); mark('D6', gRecon.ok && Boolean(x) && /nothing to type/.test(x.cmd) && !r.ok, `go: "${x?.when}: ${x?.cmd}"; start T11 meanwhile: "${first(r.out)}"`, ['ldgr verdict T12 --result pass --who ben --evidence test:c', 'ldgr go', 'ldgr start T11 --who cy']); });
await probe('O1', () => { const g = cp8.g.out, yes = /owner says yes to Pico CSS/.test(g), q4 = /\(decision\)/.test(askedRow(g, 'T4')), q3 = /\(decision\)/.test(askedRow(g, 'T3')), cmds = cp8.g.list.filter((x) => /^The owner says/.test(x.when)).map((x) => x.cmd), forAgents = /the owner answers: node \.ledger\/ldgr\.mjs answer/.test(g);
  mark('O1', yes && q4 && q3 && cmds.every((c) => /nothing to type/.test(c)) && !forAgents, `go names the yes for Pico CSS: ${yes}; the question on T4: ${q4}; on T3: ${q3}; agents' lines for the owner's part: ${cmds.join(' / ')}; but go prints the owner's command on every agent's screen: "${/the owner answers: .*/.exec(g)?.[0]}", and an agent who types it is not refused (row O5)`, ['ldgr go']); });
await probe('O3', async () => { const v = view(), att = v.attention, text = await page('overview', 'console-decide'); const rows = att.map((a) => `[${a.type}] ${a.why}`); const three = att.filter((a) => /Pico|T4|T3/.test(a.why)).length;
  mark('O3', three >= 3 && (text === null || /Pico/.test(text)), `console attention (${att.length}): ${rows.join(' / ')}; needs_you ${v.counts.needs_you}; overview page ${text === null ? 'not opened' : `names Pico: ${/Pico/.test(text)}, T4: ${/T4/.test(text)}, T3: ${/T3/.test(text)}, a command to type: ${/ldgr|answer|decision/.test(text)}`}`, ['ldgr view', 'ldgr serve']); });
await probe('O7', () => { const g = cp8.g.out, own = g.split('\n').filter((l) => /owner/i.test(l)); mark('O7', tok(own.join('\n')) <= 30, `${own.length} lines about the owner = ${tok(own.join('\n'))} tokens in one go of ${tok(g)}`, ['ldgr go']); });
await probe('O6', () => mark('O6', cp8.cp.due && Boolean(askedRow(cp8.g.out, 'T3') || askedRow(cp8.g.out, 'T4')), `told of the yes: ${cp8.cp.due}; questions: ${['T3', 'T4'].map((id) => askedRow(cp8.g.out, id)).filter(Boolean).join(' / ') || 'none'}; other work offered: ${cp8.g.list.filter((x) => /^You (take|are about)/.test(x.when)).map((x) => x.when).join(', ') || 'none'}`, ['ldgr go --who dee']));
await probe('O4', () => { const v = view(), passed = v.tasks.filter((t) => t.status === 'passed').map((t) => t.id), w2 = v.tasks.filter((t) => t.wave === 'W2' && !t.areas?.length && ['in_progress', 'completed', 'passed'].includes(t.status) && t.id !== RECON).map((t) => t.id), ui = v.modules.standards.parts.find((p) => p.area === 'ui');
  mark('O4', passed.length >= 2 && !w2.length && ui.state === 'chosen' && !ui.approved, `while the yes was not given: passed ${passed.join(', ')}; work of W2 begun: ${w2.join(', ') || 'none'}; ui: ${ui.pick}, approved ${Boolean(ui.approved)}`, ['ldgr go', 'ldgr view']); });
await probe('O2', () => { const was = bytes(), tryIt = [['decision', 'yes', '--approves', 'ui', '--evidence', 'file:notes.md'], ['decision', 'lock it', '--lock', 'on', '--evidence', 'file:notes.md'], ['key']].map((a) => L('cy', [...a, '--who', 'pam'], TEST));
  mark('O2', tryIt.every((r) => !r.ok) && bytes() === was, tryIt.map((r) => `"${first(r.out)}"`).join('; '), ['ldgr decision "yes" --approves ui --evidence file:notes.md --who pam', 'ldgr decision "lock it" --lock on --evidence file:notes.md --who pam']); });
await probe('O5', () => { const d = side('answer'), a = L('cy', ['answer', 'T4', 'Yes, I think so'], { dir: d }), g = L('ana', ['go'], { dir: d }).out, o = own(['answer', 'T4', 'Yes: whole yen, no cents'], { dir: d, plain: true }), dec = own(['decision', 'Yen are whole: the answer cy gave on T4 stands corrected', '--area', 'money'], { dir: d });
  mark('O5', !a.ok || o.ok, `cy answers the owner's question: exit ${a.code} "${first(a.out)}"; go then: "${section(g, 'Next step').trim()}"; the owner's own answer afterwards: "${o.out.replace(/\n/g, ' ')}"; only way left: a decision ("${first(dec.out)}")`, ['ldgr block T4 "Are yen rounded to whole yen?" --who ana --type decision', 'ldgr answer T4 "Yes, I think so" --who cy', 'ldgr answer T4 "Yes: whole yen, no cents" --who owner   (at the owner\'s terminal)']); });
await probe('F8', () => { const d = side('early'), r = own(['decision', 'Ship it now', '--lock', 'on'], { dir: d }), st = JSON.parse(exec(BIN(d), ['view'], { cwd: d }).stdout).modules.standards.stage;
  mark('F8', !r.ok || /open|not met|warn/i.test(r.out), `lock with ${view().tasks.filter((t) => !['passed', 'dropped'].includes(t.status)).length} tasks open and no goal counted: exit ${r.code}, "${r.out.replace(/\n/g, ' | ').slice(0, 240)}"; stage then: ${st.name}`, ['ldgr decision "Ship it now" --lock on --evidence file:notes.md   (at the owner\'s terminal, with work open)']); });
// The owner comes back: the yes, and the two answers.
const yes = own(['decision', 'yes, go with that', '--approves', 'ui']);
const ans4 = own(['answer', 'T4', 'Yes: whole yen, no cents'], { plain: true }), ans3 = own(['answer', 'T3', 'Refuse zero or fewer people, and any bill below zero'], { plain: true });
if (!yes.ok || !ans4.ok || !ans3.ok) throw new Error(`the owner was refused: ${yes.out} ${ans4.out} ${ans3.out}`);
finish('ana', 'T4', closeSteps('ana', 'T4', begin('ana', 'T4', /is answered/).out)); grade('ben', 'T4');
finish('ben', 'T3', closeSteps('ben', 'T3', begin('ben', 'T3', /is answered/).out)); const gT3 = grade('ana', 'T3');

// ================================================================ 7 Change
STAGE = 7;
work('ben', 'T5'); grade('ana', 'T5');
const dHash = L('pam', ['decision', 'Links carry the whole split in the address', '--area', 'ui', '--evidence', 'file:notes.md']), DH = /D\d+/.exec(dHash.out)[0];
const a6 = begin('ana', 'T6'); closeSteps('ana', 'T6', a6.out, 1);
const dCode = L('pam', ['decision', 'Links carry a short code; the whole split was too long to text', '--area', 'ui', '--supersedes', DH, '--evidence', 'file:notes.md']), DC = /D\d+/.exec(dCode.out)[0];
const anaGo = go('ana'), anaBrief = L('ana', ['brief', 'T6']).out;
await probe('C3', () => { const shown = everyGo(anaGo.out) + anaBrief + L(null, ['brief', 'T11']).out; const oldGone = !/whole split in the address/.test(shown), told = /short code/.test(anaGo.out + anaBrief);
  mark('C3', dCode.ok && oldGone && told, `${first(dCode.out)}; old words gone from go and briefs: ${oldGone}; new words in the holder's go or brief: ${told}`, ['ldgr decision "Links carry the whole split in the address" --area ui --evidence file:notes.md', 'ldgr decision "Links carry a short code" --area ui --supersedes D4 --evidence file:notes.md', 'ldgr go --who ana', 'ldgr brief T6']); });
let w10 = { decision: /changed|replaced|since you started|Started on|new since/i.test(anaGo.out + anaBrief) };
seen.changedBrief = anaBrief; seen.changedGo = anaGo.out;
// W3: ana leaves a note and a handoff, and is gone. dee, with no memory, picks up.
L('ana', ['note', 'T6', 'the code is in link.mjs; the short form is not checked for length yet']); L('ana', ['handoff', 'T6', '--did', 'the link is built', '--next', 'prove it fits in a text', '--why', 'out of time']);
const cp7 = checkpoint(7, 'dee', /take T6 over/, 'T6', 'ana left T6 with a handoff; a decision was reversed');
await probe('W3', () => { let b = cp7.brief; if (!/T6/.test(first(b))) { fallback('dee', 'go did not offer the take-over of T6', 'ldgr brief T6 --who dee'); b = L('dee', ['brief', 'T6']).out; }
  const s = /ldgr start T6 --who <you>/.exec(b)?.[0], r = s ? typed('dee', s) : L('dee', ['start', 'T6']); finish('dee', 'T6', closeSteps('dee', 'T6', r.out)); const g = grade('ben', 'T6');
  const sees = { step: /build it\s+done/.test(b), note: /short form is not checked/.test(b), handoff: /prove it fits/.test(b + cp7.g.out), decision: /short code/.test(b) };
  mark('W3', cp7.cp.due && g.ok && sees.step && sees.note && sees.handoff, `go's Next step: "${cp7.cp.nextStep}"; the take-over offered under What to type: ${cp7.cp.due} (offered instead: ${cp7.cp.had.slice(0, 2).join(' / ')}); the brief shows the closed step: ${sees.step}, the note: ${sees.note}, the handoff (go or brief): ${sees.handoff}, the new decision: ${sees.decision}; T6 passed: ${g.ok}`, ['ldgr start T6 --who ana; ldgr step T6 1 --who ana', 'ldgr note T6 "..." --who ana', 'ldgr handoff T6 --did "..." --next "..." --who ana', 'ldgr go --who dee', 'ldgr brief T6 --who dee']); });
// C1: a new goal, and work for it; then the goal is reworded while ben holds that work.
const g4 = L('pam', ['goal', 'Shared links never show a full name', '--measure', 'links with a full name', '--target', '0 of 100']), G4 = /G\d+/.exec(g4.out)[0];
const t13 = L('pam', ['task', 'T13', 'Strip names from links', '--accept', 'no letter of a name is left in a link', '--wave', 'W2', '--moves', G4, '--needs', 'T6', '--step', 'build it', '--step', 'prove it on cases of your own']);
// Work that names a goal is planned, so the screen read is the planner's: go all.
await probe('C1', () => { const had = go('pam', TEST).out, g = plan(had); mark('C1', g4.ok && t13.ok && /^\s*learning/.test(section(g, 'Stage')) && new RegExp(`${G4} Shared links`).test(g), `${first(g4.out)}; stage: ${section(g, 'Stage').trim()}; T13 names it: ${t13.ok}${LEVELS ? `; the lead's go has its words: ${new RegExp(`${G4} Shared links`).test(lead(had))}` : ''}`, ['ldgr goal "Shared links never show a full name" --measure "links with a full name" --target "0 of 100"', 'ldgr task T13 "Strip names from links" --accept "..." --moves G4', 'ldgr go']); });
const b13 = begin('ben', 'T13'); closeSteps('ben', 'T13', b13.out, 1);
const g5 = L('pam', ['goal', 'Shared links never show any name', '--measure', 'links with any name', '--target', '0 of 100', '--supersedes', G4]), G5 = /G\d+/.exec(g5.out)[0];
const benGo = go('ben'), benBrief = L('ben', ['brief', 'T13']).out;
w10.goal = /changed|replaced|since you started|Started on|new since/i.test(benGo.out + benBrief);
await probe('W10', () => { const d = side('swap'), pick = linesOf(d).findLast((l) => l.kind === 'decision' && l.pick === 'Pico CSS').decision; L('pam', ['task', 'T31', 'Style the page', '--accept', 'the page uses the stylesheet', '--wave', 'W2'], { dir: d }); L('cy', ['start', 'T31'], { dir: d }); const sw = own(['decision', 'Pico is no longer kept up', '--pick', 'Water.css', '--area', 'ui', '--supersedes', pick], { dir: d }), sb = L('cy', ['brief', 'T31'], { dir: d }).out; w10.swap = /Started on/.test(sb); w10.swapSaid = sb.split('\n').filter((l) => /Started on|built on/.test(l)).map((l) => l.trim()).join(' | ') || first(sw.out);
  mark('W10', w10.decision && w10.goal && w10.swap, `a decision replaced while ana held T6: her next go and brief said it had changed: ${w10.decision} (the new words were there, with nothing to mark them as new). A goal replaced while ben held T13: said: ${w10.goal}; his brief shows ${/any name/.test(benBrief) ? 'the new goal' : 'the old goal'}. A tool replaced while work on it is held (on a copy): said: ${w10.swap} ("${w10.swapSaid}")`, ['ldgr start T6 --who ana', 'ldgr decision "..." --area ui --supersedes D4 --evidence file:notes.md', 'ldgr go --who ana', 'ldgr brief T6']); });
await probe('C8', () => mark('C8', /any name/.test(benBrief) && !/full name/.test(benBrief) && /short code/.test(L(null, ['brief', 'T11']).out), `brief T13 (filed under ${G4}) shows ${G5}: ${/any name/.test(benBrief)}; old goal words gone: ${!/full name/.test(benBrief)}; brief T11 (filed before the reversal) shows the new decision: ${/short code/.test(L(null, ['brief', 'T11']).out)}`, ['ldgr goal "..." --supersedes G4', 'ldgr brief T13']));
finish('ben', 'T13', closeSteps('ben', 'T13', '')); grade('dee', 'T13');
// C2: a feature is dropped that other work needs.
const drop7 = L('pam', ['drop', 'T7', 'printing is not wanted']);
await probe('C2', () => { const own = go('rae', TEST), g = everyGo(own.out), b = L('rae', ['brief', 'T8'], TEST).out, st = status('T8'); const said = /T8.*dropped|dropped.*T8/.test(g), way = own.list.some((x) => /^You take T8/.test(x.when));
  mark('C2', drop7.ok && ((said && way) || st === 'ready'), `drop T7: "${first(drop7.out)}"; T8 (needs T7) is now "${st}"; go lists it as: ${/T8 \[[^\]]+\]/.exec(g)?.[0] ?? 'not listed'}; brief T8 says: "${b.split('\n').filter((l) => /^(state|needs)|^next/.test(l)).map((l) => l.replace(/\s+/g, ' ')).join(' | ')}"; a line for T8 under What to type: ${way}. Yet typing start T8 anyway (on a copy): "${first(L('rae', ['start', 'T8'], { dir: side('needs') }).out)}". So it can be done, but nothing says so: go and the brief both say it waits, and it holds the stage at proving until it is done or dropped.`, ['ldgr task T7 "Print view" --accept "..."', 'ldgr task T8 "Print button" --accept "..." --needs T7', 'ldgr drop T7 "printing is not wanted"', 'ldgr go', 'ldgr brief T8']);
  if (status('T8') !== 'dropped') L('pam', ['drop', 'T8', 'printing is not wanted']); });
await probe('C7', () => { const d = side('undo'), S = (...a) => L('pam', a, { dir: d }); proofs(d, 'texts.md'); const at = linesOf(d).find((l) => l.decision === DH && l.kind === 'decision'), back = S('decision', DH, 'The whole split in the address is right after all', '--for', at.id, '--evidence', 'file:texts.md'), g = L('ana', ['go'], { dir: d }).out, b = L('ana', ['brief', 'T11'], { dir: d }).out;
  const refile = S('decision', 'Links carry the whole split in the address', '--area', 'ui', '--supersedes', DC, '--evidence', 'file:texts.md');
  mark('C7', back.ok && /whole split in the address/.test(g + b) && !/short code/.test(b), `reopening ${DH} with --for: exit ${back.code} "${back.out.replace(/\n/g, ' | ').slice(0, 200)}"; old decision back in force in a brief: ${/whole split in the address/.test(b)}, the mistaken one gone: ${!/short code/.test(b)}; typing the old words again as a new decision over ${DC}: "${first(refile.out)}"`, ['ldgr decision D4 "right after all" --for L<n> --evidence file:texts.md', 'ldgr brief T11', 'ldgr decision "Links carry the whole split in the address" --area ui --supersedes D5 --evidence file:texts.md']); });
// C4: a new stack piece. In a new wave (played here), and on a copy inside a wave that has already started.
const w3 = L('pam', ['wave', 'W3', '--title', 'Counting', '--goal', 'We know how often a split is shared', '--area', 'analytics', '--moves', G5]);
const t14 = L('pam', ['task', 'T14', 'Count shares sent', '--accept', 'each share adds one to the count, and no name is kept', '--wave', 'W3', '--step', 'build it', '--step', 'prove it on cases of your own']);
await probe('C4', () => { const d = side('piece'), inW2 = L('pam', ['task', 'T30', 'Show a map', '--accept', 'the map shows the place', '--wave', 'W2', '--area', 'maps'], { dir: d }), st30 = L('cy', ['start', 'T30'], { dir: d }), g30 = L('rae', ['go'], { dir: d }).out;
  const s = L('ana', ['start', 'T14'], TEST); const g = go('rae'), x = offered('rae', g, /waits for research on analytics/, null, 'file the research for analytics');
  if (x) typed('rae', x.cmd); else L('rae', ['task', 'Recon: analytics', '--recon', 'analytics', '--wave', 'W3', '--accept', 'one goal, then for each area a tool, its source and at most 7 practices', '--step', 'ask, look, propose']);
  const id = lines().findLast((l) => l.kind === 'task' && l.recon)?.task, r = begin('rae', id); closeSteps('rae', id, r.out); const okR = recon('rae', id), gr = grade('dee', id), wait = go('ana', TEST), y = own(['decision', 'yes, go with that', '--approves', 'analytics']);
  const newWave = !s.ok && Boolean(x) && okR && gr.ok && y.ok, started = st30.ok;
  mark('C4', newWave && !started, `in a new wave (W3): start before anything was chosen: "${first(s.out)}"; go offered the research: ${Boolean(x)}; research ${id} done and passed: ${okR && gr.ok}; go then: "${wait.list.find((l) => /owner says yes/.test(l.when))?.when ?? 'no line about the yes'}"; the owner's yes: "${first(y.out)}". In a wave that has already started (W2, on a copy): a task naming the new area "maps": "${inW2.out.replace(/\n/g, ' | ').slice(0, 200)}"; start: "${first(st30.out)}"; go offers research for maps: ${/research on maps/.test(g30)}; go's stage: "${section(lead(g30, { dir: d }), 'Stage').trim()}"`, ['ldgr task T30 "Show a map" --accept "the map shows the place" --wave W2 --area maps', 'ldgr start T30 --who cy', 'ldgr go']); void t14; void w3; });
work('ben', 'T11'); grade('dee', 'T11');
// C5: ana takes T14, closes one step, leaves a note, and everybody is away for a month.
const a14 = status('T14') === 'in_progress' ? { out: '' } : begin('ana', 'T14'); closeSteps('ana', 'T14', a14.out, 1); L('ana', ['note', 'T14', 'the counter is built; the test for names is still to write']);
const beforePause = Object.fromEntries(view().tasks.map((t) => [t.id, t.status]));
CLOCK += 31 * DAY;
const cpPause = checkpoint(70, 'eve', /take T14 over/, 'T14', 'a month later, T14 was left in hand');
await probe('C5', () => { const v = view(), after = Object.fromEntries(v.tasks.map((t) => [t.id, t.status])), same = JSON.stringify(after) === JSON.stringify(beforePause), g = cpPause.g.out, marked = (s) => /\bT14\b.*(stalled|silent|no word|since its last)/i.test(s), old = LEVELS ? marked(g) : /T14 is (stalled|silent)/.test(section(g, 'Blocked'));
  mark('C5', same && old && cpPause.cp.due, `states the same after 31 days: ${same}; ${LEVELS ? `eve's go marks T14 as stalled or silent: ${old} (the lead's go: ${marked(lead(g))})` : `go's Blocked part marks T14 as stalled or silent: ${old}`}; go offers the take-over: ${cpPause.cp.due} (offered: ${cpPause.cp.had.slice(0, 2).join(' / ')}); Next step: "${cpPause.cp.nextStep}"; bearings ${cpPause.cp.go + cpPause.cp.brief} tokens against notes ${cpPause.cp.notes}`, ['ldgr start T14 --who ana; ldgr step T14 1 --who ana; ldgr note T14 "..." --who ana', '(31 days pass)', 'ldgr go --who eve']);
  const att = v.attention.filter((a) => /T14/.test(a.why)), t = v.tasks.find((x) => x.id === 'T14'); mark('C6', att.length > 0 && /stall|silent|late/i.test(att.map((a) => a.type + a.why).join(' ') + t.label), `console after the pause: T14 label "${t.label}" (${t.detail}); attention: ${att.map((a) => `[${a.type}] ${a.why}`).join(' / ') || 'nothing about T14'}`, ['ldgr view   (31 days later)']); });
{ let b = cpPause.brief; if (!/^T14/.test(b)) { fallback('eve', 'go did not offer the take-over of T14 after the pause', 'ldgr brief T14 --who eve'); b = L('eve', ['brief', 'T14']).out; } seen.pauseBrief = b; const s = /ldgr start T14 --who <you>/.exec(b)?.[0], r = s ? typed('eve', s) : L('eve', ['start', 'T14']); finish('eve', 'T14', closeSteps('eve', 'T14', r.out)); grade('ben', 'T14'); }

// ================================================================ 9 Finish
STAGE = 9;
const cp9 = checkpoint(9, 'new9', /^All the work of W\d+ has passed|^You have counted/, null, 'all work has passed');
await probe('F2', () => { const closed = []; for (let i = 0; i < 4; i++) { const g = go('ben'), x = g.line(/^All the work of W\d+ has passed/); if (!x) break; const r = typed('ben', x.cmd, { 'what was learned': i ? 'Research first saved a rewrite of the page' : 'Odd cents need a rule before any code' }); closed.push(`${/W\d+/.exec(x.when)[0]}: ${first(r.out)}`); }
  const v = view(), g = go('ben', TEST); mark('F2', closed.length >= 2 && v.waves.every((w) => w.status === 'closed') && !g.line(/^All the work of/), `closed: ${closed.join('; ')}; waves now: ${v.waves.map((w) => `${w.id} ${w.status}`).join(', ')}`, ['ldgr go --who ben', 'ldgr ceremony --closes W1 --who ben "what was learned"']); });
await probe('F1', () => { const counted = [], target = (G) => view().modules.standards.goals.find((y) => y.id === G).target; let g1line = null;
  for (let i = 0; i < 8; i++) { const g = go('ben'), x = g.line(/^You have counted/); if (!x) break; const G = /G\d+/.exec(x.cmd)[0]; put('test/count.txt', `${G}: ${target(G)}\n`);
    if (G === 'G1' && !g1line) { g1line = x.cmd; typed('ben', x.cmd, { '<count>': '10 of 1000', '<file>': 'test/count.txt' }); }      // a slip of the finger: 10, not 0
    else typed('ben', x.cmd, { '<count>': target(G), '<file>': 'test/count.txt' });
    counted.push(G); }
  // Every goal is counted, and G1 is over its target. What does go say, and is there a line to type?
  const gw = go('ben', TEST), about = gw.list.filter((y) => /G1|counted|goal/i.test(`${y.when} ${y.cmd}`)).map((y) => y.when);
  const missed = lead(gw.out);      // the stage and the next step are the lead's to read
  seen.missed = { stage: section(missed, 'Stage').trim(), next: section(missed, 'Next step').trim(), lines: about };
  typed('ben', g1line, { '<count>': target('G1'), '<file>': 'test/count.txt' });      // the agent types the line it was shown before, again
  const g = lead(go('ben', TEST).out); mark('F1', /ready to lock/.test(g) && counted.length >= 3, `counted ${counted.join(', ')} from go's lines; stage: ${section(g, 'Stage').trim()}`, ['ldgr go --who ben', 'ldgr goal G1 --now "0 of 1000" --evidence test:count.txt --who ben']);
  mark('F7', /proving: G1 is 10 of 1000/.test(seen.missed.stage) && (/G1/.test(seen.missed.next) || about.length > 0) && /ready to lock/.test(g), `after the count "10 of 1000": stage "${seen.missed.stage}"; Next step "${seen.missed.next}"; lines under What to type about the goal: ${about.join(' / ') || 'none'}. Counting again with the earlier line works, and the later count stands: ${/ready to lock/.test(g)}`, ['ldgr goal G1 --now "10 of 1000" --evidence test:count.txt --who ben', 'ldgr go', 'ldgr goal G1 --now "0 of 1000" --evidence test:count.txt --who ben']); });
const lock = own(['decision', 'Every goal is met: version one is released', '--lock', 'on']);
await probe('F3', () => { const g = lead(go('ben', TEST).out), no = L('ben', ['goal', 'Splits work in euros', '--measure', 'euro bills that do not add up', '--target', '0 of 1000'], TEST); mark('F3', lock.ok && /locked: by pam/.test(g) && !no.ok && /owner/.test(no.out), `${first(lock.out)}; stage: ${section(g, 'Stage').trim()}; a goal typed by an agent: "${no.out.replace(/\n/g, ' ')}"`, ['ldgr decision "Every goal is met" --lock on --evidence file:notes.md   (owner)', 'ldgr goal "Splits work in euros" --measure "..." --target "0 of 1000" --who ben']); });
L('ben', ['handoff', '--did', 'version one is locked; every goal is counted', '--next', 'nothing is open; new work needs the owner', '--why', 'released']);
const cpDone = checkpoint(90, 'new9b', /^New work/, null, 'locked, nothing open');
// Nothing open: said as "none" under Open tasks before, and now by LDGR's own "nothing is open" row or a count with every task passed.
await probe('F4', () => { const g = cpDone.g.out, idle = (s) => (LEVELS ? /^ {2}nothing is open|^Work +(\d+) of \1 passed/m.test(s) : /none/.test(section(s, 'Open tasks'))); mark('F4', /locked/.test(g) && /version one is locked/.test(g) && idle(g) && cpDone.cp.go <= 700, `go: ${cpDone.cp.go} tokens; stage "${section(g, 'Stage').trim()}"; Where we stopped: "${section(g, 'Where we stopped').split('\n')[0].trim().slice(0, 140)}"; Next step: "${cpDone.cp.nextStep}"${LEVELS ? `; eve's go says nothing is open: ${idle(g)}; the lead's go: locked ${/locked/.test(lead(g))}, nothing open ${idle(lead(g))}` : ''}`, ['ldgr handoff --did "..." --next "..." --who ben', 'ldgr go --who eve']);
  mark('F6', cpDone.cp.go <= 150, `go with nothing open is ${cpDone.cp.go} tokens (mark 150): ${cpDone.g.out.split(/^(?:What to type|Next)$/m)[1]?.length ?? 0} characters of it are what to type, ${section(g, 'Goals').length + section(g, 'Active decisions').length} are goals and decisions`, ['ldgr go']); });
await probe('F5', async () => { const { v, odd } = truth('locked'); const text = await page('overview', 'console-finish'), goals = v.modules.standards.goals.filter((x) => !x.superseded);
  mark('F5', v.modules.standards.stage.name === 'locked' && v.tasks.every((t) => ['passed', 'dropped'].includes(t.status)) && goals.every((x) => x.met) && !odd.length, `stage ${v.modules.standards.stage.name}; tasks ${v.counts.passed} passed of ${v.counts.total}; goals ${goals.map((x) => `${x.id} ${x.now}`).join(', ')}; differences: ${odd.join('; ') || 'none'}; overview ${text === null ? 'not opened' : `says locked: ${/lock/i.test(text)}`}`, ['ldgr view', 'ldgr go']); });

// ================================================================ 10 Live on
STAGE = 10;
L('pam', ['task', 'T16', 'Fix a tip of zero', '--accept', 'a tip of 0 leaves the bill unchanged', '--step', 'build it', '--step', 'prove it on cases of your own']);
const cp10 = checkpoint(10, 'new10', /^You take T16$/, 'T16', 'a bug after release');
await probe('V1', () => { const b = begin('ana', 'T16'), d = finish('ana', 'T16', closeSteps('ana', 'T16', b.out)), gr = grade('ben', 'T16'), g = go('ben'), again = g.list.filter((x) => /^You have counted/.test(x.when));
  for (const x of again) { const G = /G\d+/.exec(x.cmd)[0]; typed('ben', x.cmd, { '<count>': view().modules.standards.goals.find((y) => y.id === G).target, '<file>': 'test/count.txt' }); }
  for (let i = 0; i < 4; i++) { const x = go('ben').line(/^You have counted/); if (!x) break; const G = /G\d+/.exec(x.cmd)[0]; typed('ben', x.cmd, { '<count>': view().modules.standards.goals.find((y) => y.id === G).target, '<file>': 'test/count.txt' }); }
  mark('V1', b.ok !== false && d.ok && gr.ok && again.length > 0, `under the lock: T16 filed, done, passed: ${gr.ok}; go then asked for a new count: ${again.length > 0} ("${section(lead(g.out), 'Stage').trim()}")`, ['ldgr task T16 "Fix a tip of zero" --accept "a tip of 0 leaves the bill unchanged"', 'ldgr start T16; ldgr done T16 ...; ldgr verdict T16 --result pass ...', 'ldgr go']); });
await probe('V2', () => { const no = L('ana', ['goal', 'Splits work in euros', '--measure', 'euro bills that do not add up', '--target', '0 of 1000'], TEST), un = own(['decision', 'Version two: euros', '--lock', 'off']);
  const g6 = L('pam', ['goal', 'Splits work in euros', '--measure', 'euro bills that do not add up', '--target', '0 of 1000']), G6 = /G\d+/.exec(g6.out)?.[0], w3 = L('pam', ['wave', 'W4', '--title', 'Euros', '--goal', 'A euro bill is split to the cent', '--area', 'money', '--moves', G6]);
  T('T17', 'Split a euro bill', 'the euro shares add up to the bill', '--wave', 'W4'); T('T18', 'Show the euro sign', 'every amount ends with the euro sign', '--wave', 'W4', '--needs', 'T17');
  work('ana', 'T17'); grade('ben', 'T17'); work('ben', 'T18'); grade('ana', 'T18');
  for (let i = 0; i < 8; i++) { const g = go('ana'), x = g.line(/^All the work of W\d+ has passed/) ?? g.line(/^You have counted/); if (!x) break; if (/^All the work/.test(x.when)) typed('ana', x.cmd, { 'what was learned': 'A second currency needed no new rule' }); else { const G = /G\d+/.exec(x.cmd)[0]; typed('ana', x.cmd, { '<count>': view().modules.standards.goals.find((y) => y.id === G).target, '<file>': 'test/count.txt' }); } }
  const ready = lead(go('ana', TEST).out), relock = own(['decision', 'Version two is released', '--lock', 'on']);
  mark('V2', !no.ok && un.ok && g6.ok && w3.ok && /ready to lock/.test(ready) && relock.ok, `goal under the lock: "${first(no.out)}"; unlock: "${first(un.out)}"; ${first(g6.out)}; W4, T17 and T18 passed; stage before the second lock: ${section(ready, 'Stage').trim()}; locked again: ${relock.ok}`, ['ldgr goal "Splits work in euros" ... --who ana', 'ldgr decision "Version two: euros" --lock off --evidence file:notes.md   (owner)', 'ldgr goal "Splits work in euros" --measure "..." --target "0 of 1000"', 'ldgr wave W4 --title Euros --goal "..." --area money --moves G6', '...work...', 'ldgr decision "Version two is released" --lock on --evidence file:notes.md   (owner)']); });
const cpEnd = checkpoint(100, 'new10b', /^New work/, null, 'version two locked');
const goEnd = tok(L(null, ['go', '--who', 'x']).out);
await probe('V3', () => { const help = exec(BIN(DIR), ['help', 'all'], { cwd: DIR }).out, has = /consolidat|archive|compact|fold|squash|summar/i.test(help);
  mark('V3', has && goEnd <= 1.5 * goAt4 ? true : has ? false : 'not built yet', `no command folds old work into one record (help all has no archive, compact or consolidate). go with the plan filed: ${goAt4} tokens; at the end, ${view().tasks.length} tasks later: ${goEnd} (mark: at most ${Math.round(1.5 * goAt4)}): go itself stays short because it shows only open work, 5 decisions and 3 events. The ledger file and the console's data grow with every line.`, ['ldgr help all', 'ldgr go']); });
await probe('V6', () => mark('V6', cpEnd.cp.go + cpEnd.cp.brief < cpEnd.cp.notes && cpEnd.cp.go <= 700, `go ${cpEnd.cp.go} tokens against notes ${cpEnd.cp.notes}; shows ${section(cpEnd.g.out, 'Open tasks').trim() || 'no list of tasks'} open, ${[...section(cpEnd.g.out, 'Active decisions').matchAll(/^ +(?:- )?D\d+/gm)].length} decisions of ${view().decisions.filter((d) => !d.superseded).length} in force; a way to the history named on the screen: ${/ldgr (lessons|standards|ready|view)/.test(cpEnd.g.out)}`, ['ldgr go --who eve']));
await probe('V4', () => { const tried = [['decisions'], ['decisions', 'short code'], ['decision', DC], ['brief', DC], ['lessons', 'short code'], ['standards']].map((a) => [a.join(' '), L(null, a, { dir: side('find') })]);
  const hit = tried.find(([, r]) => r.ok && /short code/.test(r.out)); const viaStd = tried.at(-1)[1];
  mark('V4', hit ? (tok(hit[1].out) <= 150 ? true : false) : 'not built yet', `tried: ${tried.map(([c, r]) => `ldgr ${c}: ${r.ok ? `${tok(r.out)} tokens${/short code/.test(r.out) ? ', has it' : ', not there'}` : `"${first(r.out)}"`}`).join('; ')}. go shows the newest 5 decisions; ldgr standards shows only picks. An older plain decision can be read only in ldgr view (JSON) or the console.`, ['ldgr decisions', 'ldgr brief D5', 'ldgr standards', 'ldgr view']); void viaStd; });
await probe('V5', () => { const d = side('reopen'); proofs(d, 'texts.md'); const at = linesOf(d).find((l) => l.kind === 'decision' && l.decision === DC), r = own(['decision', DC, 'Reopened: texts now carry long links', '--for', at.id, '--evidence', 'file:texts.md'], { dir: d, plain: true }), r2 = L('ben', ['decision', DC, 'Reopened: texts now carry long links', '--for', at.id, '--evidence', 'file:texts.md'], { dir: d }), g = everyGo(L('ben', ['go'], { dir: d }).out, { dir: d });
  const bAfter = L(null, ['brief', 'T11'], { dir: d }).out, keepsOld = /short code/.test(bAfter + g);
  mark('V5', (r.ok || r2.ok) && /[Rr]eopen/.test(g) && keepsOld, `owner: exit ${r.code} "${r.out.replace(/\n/g, ' | ').slice(0, 160)}"; agent: exit ${r2.code} "${r2.out.replace(/\n/g, ' | ').slice(0, 160)}"; after it, the ID ${DC} carries the new sentence and the old words ("short code") are shown nowhere: ${!keepsOld}; the area was not typed again, so no brief shows ${DC} at all; go shows it as reopened: ${/[Rr]eopen/.test(g)} ("${section(g, 'Active decisions').split('\n').find((l) => l.includes(DC))?.trim() ?? `${DC} not in the 5 shown`}")`, ['ldgr decision D5 "Reopened: texts now carry long links" --for L<n> --evidence file:texts.md', 'ldgr go']); });
await probe('V7', async () => { const d = side('long'), S = (...a) => L('pam', a, { dir: d }); own(['decision', 'more', '--lock', 'off'], { dir: d });
  for (let i = 1; i <= 12; i++) S('lesson', `Lesson number ${i} about rounding and currencies`, '--pattern', `p${i % 4}`); for (let i = 1; i <= 8; i++) S('decision', `Decision number ${i} about how links are made`, '--area', 'ui', '--evidence', 'file:notes.md');
  const ls = L(null, ['lessons'], { dir: d }).out, g = plan(L(null, ['go'], { dir: d }).out, { dir: d }), nL = (ls.match(/^K\d+/gm) ?? []).length, nD = [...section(g, 'Active decisions').matchAll(/^ +(?:- )?D\d+/gm)].length, moreL = /more|of \d+/.test(ls), said = section(g, 'Active decisions');
  const all = JSON.parse(exec(BIN(d), ['view'], { cwd: d }).stdout);
  // go says how many more it has when it leaves any out. The word "more" inside a decision is not that.
  const hidden = all.decisions.filter((x) => !x.superseded && !x.proposed && !x.approves?.length && !new RegExp(`^ +(?:- )?${x.id} `, 'm').test(said)).length;
  const moreD = LEVELS ? hidden === 0 || /^ +and \d+ more/m.test(said) : /more/.test(said), b = L(null, ['brief', 'T11'], { dir: d }).out, inBrief = (b.match(/Decision number/g) ?? []).length;
  let pages = 'no browser'; if (browser) { const s2 = await serveProject(d, BIN(d)); try { const out = []; for (const p of ['lessons', 'decisions', 'board']) { const t = (await browser.page(`${s2.url}/#/${p}`)).text, ctl = await browser.js('JSON.stringify({ search: document.querySelectorAll("#view input[type=search], #view input[type=text]").length, details: document.querySelectorAll("#view details").length, pager: document.querySelectorAll("#view [data-page], #view .pager, #view nav.pages").length, scroll: document.querySelector("#view").scrollHeight })'); out.push(`${p}: ${t.length} characters, ${(t.match(/number \d+/g) ?? []).length} of the long list shown, controls ${ctl}`); } await browser.shot(join(OUT, 'console-long.png')); pages = out.join('; '); } finally { s2.kill(); } }
  mark('V7', !(moreL && moreD) ? false : /"(search|details|pager)":[1-9]/.test(pages) ? true : 'not tested', `command line: ldgr lessons shows ${nL} of ${all.modules.knowledge.lessons.filter((k) => !k.superseded).length} and says there are more: ${moreL}; go shows ${nD} of ${LEVELS ? nD + hidden : all.decisions.filter((x) => !x.superseded && !x.pick && !x.approves.length).length} decisions and says there are more: ${LEVELS ? `${/^ +and \d+ more/m.test(said)} (go all; ${hidden} left out)` : moreD}; a brief for the ui area prints all ${inBrief} decisions of the area. Console: ${pages}. At this size nothing is long enough to need pages; that waits for P5.`, ['for i in $(seq 12); do ldgr lesson "Lesson number $i about rounding" --pattern p$i; done', 'ldgr lessons', 'ldgr go']); });

// ================================================================ the end: marks
const v = view(), L_ = lines(), passed = v.tasks.filter((t) => t.status === 'passed').length;
await probe('W1', () => mark('W1', printedRefused.length === 0, `${calls.filter((c) => c.printed).length} printed commands typed, ${printedRefused.length} refused${printedRefused.length ? `: ${printedRefused.slice(0, 3).map((p) => `${p.cmd} -> ${first(p.out)}`).join(' || ')}` : ''}; ${fallbacks.length} times the line that was due was not printed${fallbacks.length ? `: ${[...new Set(fallbacks.map((f) => f.what))].slice(0, 6).join('; ')}` : ''}`, ['node run.mjs']));
await probe('W2', () => { const gos = calls.filter((c) => c.by !== TESTER && c.verb === 'go'), ownWork = gos.filter((c) => { const m = /You are about to check (T\d+)/.exec(c.out); return m && L_.some((l) => l.task === m[1] && l.kind === 'done' && l.who === c.who && l.n < c.n); }).length;
  mark('W2', notOffered.length === 0, `${gos.length} go screens for ${Object.keys(sessions).length} agent sessions; the agent's due line was missing ${notOffered.length} times${notOffered.length ? ` (${notOffered.slice(0, 6).map((n) => `${n.who}, stage ${n.stage}: ${n.what}; go offered "${n.had[0]}"`).join(' | ')})` : ''}; an agent sent to a named task had to look in ldgr ready or ask for the brief itself ${detours.length} times, because go offers one task of each kind`, ['ldgr go --who <each>', 'ldgr ready']); void ownWork; });
const ok15 = { all: v.tasks.every((t) => ['passed', 'dropped'].includes(t.status)), check: L(null, ['check']), code: Object.keys(WORK).filter((id) => status(id) === 'passed').every((id) => check(id).ok), locked: v.modules.standards.stage.name === 'locked' };
server.kill(); browser?.close();

// ---------------------------------------------------------------- measures
const read = calls.filter((c) => c.by !== TESTER), sum = (xs, f) => xs.reduce((a, x) => a + f(x), 0), T4 = (n) => Math.round(n / 4);
const tot = { chars: sum(read, (c) => c.chars), wNew: sum(read, (c) => c.b.wNew), wRep: sum(read, (c) => c.b.wRep), hNew: sum(read, (c) => c.b.hNew), hRep: sum(read, (c) => c.b.hRep), state: sum(read, (c) => c.b.state) };
const lineSeen = {}; let dupChars = 0; for (const c of read) { const set = (lineSeen[c.by] ??= new Set()); for (const l of c.out.split('\n')) { if (l.trim().length < 8) continue; if (set.has(l)) dupChars += l.length + 1; else set.add(l); } }
const arrivals = read.filter((c) => /^new/.test(c.who)), workers = read.filter((c) => !/^new/.test(c.who));
const byVerb = {}; for (const c of read) { const b = (byVerb[c.verb] ??= { calls: 0, chars: 0, wNew: 0, wRep: 0, hNew: 0, hRep: 0, state: 0 }); b.calls++; b.chars += c.chars; for (const k of ['wNew', 'wRep', 'hNew', 'hRep', 'state']) b[k] += c.b[k]; }
const repBy = {}; for (const c of read) for (const [k, n] of Object.entries(c.b.rep)) repBy[k] = (repBy[k] ?? 0) + n;
const ms = calls.map((c) => c.ms).sort((a, b) => a - b), mid = (xs) => xs[Math.floor(xs.length / 2)] ?? 0;
const viewBytes = L(null, ['view']).out.length, ledgerBytes = statSync(LEDGER).size;
const stored = copies(L_), cross = stored.filter(([, p]) => new Set(p.map((x) => x.split(' ')[0])).size > 1), within = stored.filter(([, p]) => new Set(p.map((x) => x.split(' ')[0])).size === 1);
const byTool = (p) => p.some((x) => /verdict\.criteria|practice\.basis|warning\./.test(x)), toolCopies = cross.filter(([, p]) => byTool(p)), typedTwice = cross.filter(([, p]) => !byTool(p));
const copyKinds = {}; for (const [s, p] of toolCopies) { const k = [...new Set(p.map((x) => x.split(' ')[1]))].join(' + '); (copyKinds[k] ??= { n: 0, chars: 0, eg: s }).n++; copyKinds[k].chars += s.length * (p.length - 1); }
const toolText = {}; for (const l of L_) if (l.kind === 'warning') toolText[l.fix] = (toolText[l.fix] ?? 0) + 1;
const assets = ['index.html', 'app.js', 'app.css', 'lib.js', 'render.js'].map((f) => { try { return statSync(join(KIT, 'console', f)).size; } catch { return 0; } }).reduce((a, b) => a + b, 0) + spawnSync('sh', ['-c', `cat ${KIT}/console/pages/*.js | wc -c`], { encoding: 'utf8' }).stdout.trim() * 1;
const apiMs = []; { const s = await serveProject(DIR, BIN(DIR)); try { for (let i = 0; i < 5; i++) { const at = performance.now(); await (await get(`${s.url}/api/state`)).text(); apiMs.push(Math.round(performance.now() - at)); } } finally { s.kill(); } }
const stageCps = cps.filter((c) => c.stage <= 10), cpOk = stageCps.filter((c) => c.due).length;
const m3 = cps.map((c) => ({ ...c, bearings: c.go + c.brief, ok: c.go + c.brief < c.notes && c.go + c.brief <= 700 }));
const stateCalls = { go: goEnd, all: LEVELS ? tok(L(null, ['go', 'all']).out) : null, ready: tok(L(null, ['ready']).out) };
// Every agent session, not one picked by name: a session that never met the sentence would pass for having read nothing.
const goalShown = {}; for (const c of read) if (/No cent goes missing/.test(c.out)) goalShown[c.by] = (goalShown[c.by] ?? 0) + 1;
const [d8By, d8] = Object.entries(goalShown).sort((a, b) => b[1] - a[1])[0] ?? ['nobody', 0];
mark('D8', d8 === 1, `"No cent goes missing" was printed ${d8} times to the one agent session shown it most (${d8By}); to ana's ${read.filter((c) => c.who === 'ana' && /No cent goes missing/.test(c.out)).length} times in ${read.filter((c) => c.who === 'ana').length} answers`, ['ldgr go   (four times)', 'grep -c "No cent goes missing"']);
const M = {
  M1: { value: Math.round(tok(tot.chars) / passed), mark: 1200, ok: tok(tot.chars) / passed <= 1200, say: `${tok(tot.chars)} tokens read / ${passed} tasks passed` },
  M2: { value: Math.round(100 * (tot.wRep + tot.hRep) / tot.chars), mark: 25, ok: (tot.wRep + tot.hRep) / tot.chars <= 0.25, say: `repeated words ${T4(tot.wRep)} + repeated how-to ${T4(tot.hRep)} of ${T4(tot.chars)} tokens` },
  M3: { value: `${m3.filter((c) => c.ok).length} of ${m3.length}`, ok: m3.every((c) => c.ok), say: m3.map((c) => `stage ${c.stage}: ${c.bearings} vs notes ${c.notes}`).join('; ') },
  M4: { value: 'none', ok: false, say: `no call names every open task with its state and what changed since a point. Nearest: ${LEVELS ? `go all ${stateCalls.all} tokens (open tasks, no "since")` : `go ${stateCalls.go} tokens (6 open tasks at most, no "since")`}; ready ${stateCalls.ready} tokens (ready tasks only)` },
  M5: { ok: results.W8?.result === 'passed', value: results.W8?.result, say: results.W8?.note },
  M6: { value: toolCopies.length, mark: 0, ok: toolCopies.length === 0, say: Object.entries(copyKinds).map(([k, x]) => `${k}: ${x.n} sentences, ${x.chars} characters copied`).join('; ') },
  M7: { ok: results.W11?.result === 'passed', value: results.W11?.result, say: results.W11?.note },
  M8: { ok: results.W10?.result === 'passed', value: results.W10?.result, say: results.W10?.note },
  M9: { value: `middle ${mid(ms)} ms, slowest ${ms.at(-1)} ms, api ${mid(apiMs.sort((a, b) => a - b))} ms, console ${Math.round(assets / 1024)} KB`, ok: mid(ms) <= 150 && ms.at(-1) <= 500 && mid(apiMs) <= 300 && assets <= 500 * 1024, say: `${calls.length} commands; slowest: ${calls.slice().sort((a, b) => b.ms - a.ms).slice(0, 3).map((c) => `${c.verb} ${c.ms} ms`).join(', ')}; pages: ${pageTimes.map((p) => `${p.page} ${p.ms} ms`).join(', ')}` },
  M10: { value: `ledger ${Math.round(ledgerBytes / passed)} bytes per finished task; view ${Math.round(viewBytes / v.tasks.length)} bytes per task`, ok: ledgerBytes / passed <= 2500 && viewBytes / v.tasks.length <= 4000, say: `ledger ${ledgerBytes} bytes, ${L_.length} lines; view JSON ${viewBytes} bytes; ${v.tasks.length} tasks filed, ${passed} passed` },
  M11: { value: printedRefused.length, mark: 0, ok: printedRefused.length === 0, say: printedRefused.map((p) => `${p.cmd} -> ${first(p.out)}`).join(' || ') },
  M12: { value: `${cpOk} of ${stageCps.length}`, ok: cpOk === 10 && stageCps.length === 10, say: stageCps.map((c) => `${c.stage} ${c.due ? 'yes' : `NO (wanted ${c.wanted}; Next step "${c.nextStep}"; offered ${c.had[0]})`}`).join('; ') },
  M13: { ok: results.X5?.result === 'passed' && results.X8?.result === 'passed', value: `${[...(seen.careless ?? []), ...(seen.cheat ?? [])].filter((x) => x.caught).length} of ${[...(seen.careless ?? []), ...(seen.cheat ?? [])].length}`, say: [...(seen.careless ?? []), ...(seen.cheat ?? [])].filter((x) => !x.caught).map((x) => x.what).join('; ') },
  M14: { value: sum(truths, (t) => t.odd.length), mark: 0, ok: truths.every((t) => !t.odd.length), say: truths.map((t) => `${t.label}: ${t.odd.join(', ') || 'same'}`).join('; ') },
  M15: { ok: ok15.all && ok15.check.ok && ok15.code && ok15.locked, value: `${passed} passed, ${v.tasks.filter((t) => t.status === 'dropped').length} dropped of ${v.tasks.length}`, say: `all passed or dropped ${ok15.all}; ${first(ok15.check.out)}; kept code passes its checks ${ok15.code}; stage ${v.modules.standards.stage.name}` },
  M16: { value: `${goAt4} -> ${goEnd}`, ok: goEnd <= 1.5 * goAt4, say: `go with the plan filed ${goAt4} tokens; at the end ${goEnd}` },
};
mark('W6', M.M1.ok && M.M2.ok, `M1: ${M.M1.value} tokens per finished task (mark 1,200). M2: ${M.M2.value}% repeated (mark 25%): ${M.M2.say}`, ['node run.mjs', 'cat out/measures.md']);
mark('W7', false, M.M4.say, ['ldgr go', 'ldgr ready', 'ldgr help all']);
for (const r of ROWS) if (!results[r[0]]) mark(r[0], r[3] === 'P2' ? 'not reached' : 'not tested', r[3] === 'P2' ? 'the run did not get to it' : `belongs to ${r[3]}, which is not run this round`);

// ---------------------------------------------------------------- what is handed back
// Every command and what it printed, in order. The console's data (ldgr view) is kept as its length only: it is 95 KB each time.
writeFileSync(join(OUT, 'calls.jsonl'), calls.map((c) => JSON.stringify(c.verb === 'view' ? { ...c, out: `(${c.out.length} characters of JSON)` } : c)).join('\n'));
const git = (...a) => spawnSync('git', ['-C', KIT, ...a], { encoding: 'utf8' }).stdout.trim();
// `counted` says whose reading the tokens hold. A run without it, made before 29 December 2026, counted the script's own checks too.
const meta = { name: NAME, counted: 'agents', seed: SEED, started: STARTED.toISOString(), seconds: Math.round((Date.now() - STARTED) / 1000), ldgr: KIT, driven_by: process.argv.includes('--source') ? 'source (bin/ldgr.mjs)' : 'the one-file tool (dist/ldgr.mjs)', version: /LDGR (\d+\.\d+\.\d+)/.exec(exec(TOOL, ['help']).out)?.[1] ?? '?', commit: git('rev-parse', '--short', 'HEAD') || 'no git', uncommitted_files: git('status', '--porcelain').split('\n').filter(Boolean).length, tool_sha: createHash('sha256').update(readFileSync(TOOL)).digest('hex').slice(0, 16), node: process.version };
// What compare.mjs reads: one number for each thing that should not move unless LDGR does.
const numbers = { commands: calls.length, commands_sha: createHash('sha256').update(calls.map((c) => c.cmd).join('\n')).digest('hex').slice(0, 16), answers_read: read.length, tasks_filed: v.tasks.length, tasks_passed: passed,
  tokens_read: tok(tot.chars), tokens_new_words: T4(tot.wNew), tokens_repeated_words: T4(tot.wRep), tokens_new_howto: T4(tot.hNew), tokens_repeated_howto: T4(tot.hRep), tokens_state: T4(tot.state), tokens_per_finished_task: Math.round(tok(tot.chars) / passed), tokens_per_finished_task_without_arrivals: Math.round(T4(sum(workers, (c) => c.chars)) / passed), tokens_lines_read_twice: T4(dupChars), repeated_percent: Math.round(1000 * (tot.wRep + tot.hRep) / tot.chars) / 10,
  ...Object.fromEntries(Object.entries(byVerb).map(([k, b]) => [`tokens_${k}`, T4(b.chars)])), go_tokens_plan: goAt4, go_tokens_end: goEnd, ...Object.fromEntries(m3.map((c) => [`bearings_stage_${c.stage}`, c.bearings])), ...Object.fromEntries(m3.map((c) => [`notes_stage_${c.stage}`, c.notes])),
  ledger_bytes: ledgerBytes, ledger_lines: L_.length, view_bytes: viewBytes, console_bytes: assets, copies_by_the_tool: toolCopies.length,
  ms_middle: mid(ms), ms_slowest: ms.at(-1), ms_all_commands: sum(calls, (c) => c.ms), ms_api_middle: mid(apiMs.slice().sort((a, b) => a - b)) };
writeFileSync(join(OUT, 'results.json'), JSON.stringify({ meta, numbers, seed: SEED, results, M, tot, byVerb, repBy, cps: m3, truths, notOffered, printedRefused, fallbacks, detours, seen, copyKinds, within: within.length, toolText, pageTimes, apiMs }, null, 1));
const cell = (s) => String(s).replace(/\|/g, '\\|').replace(/\n/g, ' ');
const count = (res) => Object.values(results).filter((x) => x.result === res).length;
const box = {}; for (const r of ROWS) for (const qn of r[2].split(' ')) (box[`${r[1]}.${qn}`] ??= []).push(r[0]);
const mapMd = ['# Scenario map, with results', '', `Run of P2 (tip-page), seed ${SEED}. Rows and the "should happen" column are from \`map.mjs\`, frozen before the run. Results and "what was seen" were written by \`run.mjs\`.`, '',
  `**${ROWS.length} rows: ${['passed', 'failed', 'not reached', 'not tested', 'not built yet'].map((r) => `${count(r)} ${r}`).join(', ')}.**`, '',
  '## The 50 boxes', '', 'Each box lists its rows. Capital letter after a row: P passed, F failed, B not built yet, T not tested, R not reached.', '', `| Stage | ${QUESTIONS.slice(1).map((qn, i) => `${i + 1}. ${qn}`).join(' | ')} |`, '|---|---|---|---|---|---|',
  ...STAGES.slice(1).map((s, i) => `| ${i + 1} ${s} | ${[1, 2, 3, 4, 5].map((qn) => (box[`${i + 1}.${qn}`] ?? []).map((id) => `${id} ${{ passed: 'P', failed: 'F', 'not built yet': 'B', 'not tested': 'T', 'not reached': 'R' }[results[id].result]}`).join(', ') || 'EMPTY').join(' | ')} |`), '',
  `Boxes with at least one row: ${Object.keys(box).length} of 50. Boxes where every row passed: ${Object.values(box).filter((ids) => ids.every((id) => results[id].result === 'passed')).length}. Boxes with at least one failed row: ${Object.values(box).filter((ids) => ids.some((id) => results[id].result === 'failed')).length}.`, '',
  ...STAGES.slice(1).flatMap((s, i) => [`## ${i + 1} ${s}`, '', '| ID | Box | Project | Smallest size | Situation | Reached by | Should happen | Checked by | Result | What was seen | Shortest commands |', '|---|---|---|---|---|---|---|---|---|---|---|',
    ...ROWS.filter((r) => r[1] === i + 1).map((r) => `| ${r[0]} | ${r[2].split(' ').map((qn) => `${r[1]}.${qn}`).join(' ')} | ${r[3]} | ${r[4]} | ${cell(r[5])} | ${cell(r[6])} | ${cell(r[7])} | ${cell(r[8])} | **${results[r[0]].result}** | ${cell(results[r[0]].note)} | ${results[r[0]].cmds.map((c) => `\`${cell(c)}\``).join('<br>')} |`), '']),
].join('\n');
writeFileSync(join(OUT, 'MAP.md'), mapMd);
const row = (k, b) => `| ${k} | ${b.calls} | ${T4(b.chars)} | ${T4(b.wNew)} | ${T4(b.wRep)} | ${T4(b.hNew)} | ${T4(b.hRep)} | ${T4(b.state)} |`;
const measures = ['# Measures', '', `Run of P2 (tip-page), seed ${SEED}. Tokens are characters / 4, rounded. Only what an agent's session read is counted, not what the script's checks read.`, '', '## Marks', '', '| Mark | Result | Value | Detail |', '|---|---|---|---|', ...Object.entries(M).map(([k, m]) => `| ${k} | ${m.ok ? 'passed' : 'failed'} | ${cell(m.value ?? '')} | ${cell(m.say ?? '').slice(0, 700)} |`), '',
  '## What was read, by command', '', `${read.length} answers read by ${Object.keys(sessions).length} agent sessions and the owner; ${passed} tasks passed. Second estimate (words x 1.33): ${wordTok(read.map((c) => c.out).join('\n'))} tokens.`, '', '| Command | Answers | Tokens | New words | Repeated words | New how-to | Repeated how-to | State |', '|---|---|---|---|---|---|---|---|',
  ...Object.entries(byVerb).sort((a, b) => b[1].chars - a[1].chars).map(([k, b]) => row(k, b)), row('**all**', { calls: read.length, ...tot }), '',
  `A second way to count, with no knowledge of the ledger: ${T4(dupChars)} tokens (${Math.round(100 * dupChars / tot.chars)}%) were whole lines the same agent session had already been shown, word for word.`, '', `Per finished task: ${Math.round(T4(tot.chars) / passed)} tokens = ${Math.round(T4(tot.wNew) / passed)} new words + ${Math.round(T4(tot.wRep) / passed)} repeated words + ${Math.round(T4(tot.hNew) / passed)} new how-to + ${Math.round(T4(tot.hRep) / passed)} repeated how-to + ${Math.round(T4(tot.state) / passed)} state. Of the total, ${T4(sum(arrivals, (c) => c.chars))} tokens were read by the ${new Set(arrivals.map((c) => c.by)).size} no-memory arrivals that only looked; without them it is ${Math.round(T4(sum(workers, (c) => c.chars)) / passed)} tokens per finished task.`, '', '## Where the repeats are', '', '| Part of which answer | Repeated tokens | Share of all tokens read |', '|---|---|---|', ...Object.entries(repBy).sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, n]) => `| ${k} | ${T4(n)} | ${(100 * n / tot.chars).toFixed(1)}% |`), '',
  '## Bearings: a no-memory agent, against plain notes', '', '| Stage | Point | Tasks filed | go | + brief | Bearings | Plain notes | Due move offered |', '|---|---|---|---|---|---|---|---|', ...m3.map((c) => `| ${c.stage} | ${c.label} | ${c.tasks} | ${c.go} | ${c.brief} | ${c.bearings} | ${c.notes} | ${c.due ? 'yes' : `no: wanted ${cell(c.wanted)}; offered "${cell(c.had[0] ?? '')}"`} |`), '',
  '## Stored once', '', `${toolCopies.length} sentences of 20 characters or more were copied by a command into a second ledger record. ${within.length} sit twice inside one record. ${typedTwice.length} more were typed twice by the script itself (the same step words on every task, the same reason for two fails, and a goal typed again in full to correct its target: ${typedTwice.filter(([, p]) => p.some((x) => /aim\./.test(x))).length} of them); those are not counted.`, '', ...Object.entries(copyKinds).map(([k, x]) => `- ${k}: ${x.n} sentences, ${x.chars} characters of copies. For example: "${x.eg}"`), ...Object.entries(toolText).map(([k, n]) => `- the tool's own sentence "${k}" is stored ${n} times, once in each warning line`), '',
  '## Time and size', '', `- ${calls.length} commands: middle ${mid(ms)} ms, slowest ${ms.at(-1)} ms.`, `- /api/state: ${apiMs.join(', ')} ms.`, `- Console pages drawn: ${pageTimes.map((p) => `${p.page} (stage ${p.stage}) ${p.ms} ms`).join(', ') || 'no browser'}.`, `- Console files: ${Math.round(assets / 1024)} KB.`, `- Ledger: ${ledgerBytes} bytes, ${L_.length} lines. View JSON: ${viewBytes} bytes.`, ''].join('\n');
writeFileSync(join(OUT, 'measures.md'), measures);
console.log(`${ROWS.length} rows: ${['passed', 'failed', 'not reached', 'not tested', 'not built yet'].map((r) => `${count(r)} ${r}`).join(', ')}`);
for (const [k, m] of Object.entries(M)) console.log(`${k} ${m.ok ? 'passed' : 'FAILED'}  ${m.value ?? ''}`);
const stamp = STARTED.toISOString().slice(0, 19).replace('T', '-').replace(/:/g, ''); let runDir = join(HERE, 'runs', `${stamp}-${NAME}`); for (let i = 2; existsSync(runDir); i++) runDir = join(HERE, 'runs', `${stamp}-${NAME}-${i}`);
// The copies made for the checks that damage or flood a ledger keep their ledgers, not their 700 KB copy of the tool.
for (const d of readdirSync(SIDE)) rmSync(d === 'old.mjs' ? join(SIDE, d) : join(ledgerIn(join(SIDE, d)), 'ldgr.mjs'), { force: true });
mkdirSync(join(HERE, 'runs'), { recursive: true }); renameSync(WORKDIR, runDir);
console.log(`printed commands refused: ${printedRefused.length}; due line not printed: ${fallbacks.length}; detours: ${detours.length}; ${meta.seconds} s`);
console.log(`kept in ${runDir}   (MAP.md, measures.md, results.json, calls.jsonl, kept/tip-page)`);
