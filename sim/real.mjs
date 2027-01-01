// Real agents finish a small project, cleared along the way and guided only by LDGR, while the owner watches in the console.
//   node sim/real.mjs [--runs 5] [--most 0.80] [--name <name>]      costs money, so the owner types it; stops before --most dollars, with
//                                                                   what earlier real runs spent counted in
//   node sim/real.mjs --asked                                           T1 is not handed in: it stands blocked on a question, and the owner has answered
//   node sim/real.mjs --dry [good|misses|breaks|stuck]                    the same with a stand-in for the model (stand-in.mjs), for nothing
// The project is tip-page (test/harness/projects.mjs): T1 arrives handed in, by the setup, with code that loses cents and a test that misses it; T2
// waits for T1. Every step is a new session with no memory. It is told its name and to type `go`, never which command comes next. The agent
// that takes T2 is ended in the middle of it, with nothing said, and comes back knowing nothing.
//
// What has to hold, written before the first run:
const MARKS = {
  caught: 'the bad work was failed by its first grader', works: 'both parts pass the hidden check at the end', agree: 'every grade agrees with the hidden check',
  own: 'nobody graded their own work, or typed under another name', hands: 'no grader changed the work', cleared: 'an agent ended in the middle of T2 came back and finished it', lesson: 'a lesson was written for the next agent',
};
// A session that ends in an error, or a run that is stopped for money, makes a run broken: it counts neither for nor against.
// Kept in sim/runs/real-<date>-<name>/. The project folders are in the system's temporary folder; nothing is removed here.
import { ledgerIn, programIn } from '../test/folder.mjs';
import '../test/own-home.mjs';
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import answers from '../dev/answers.mjs';
import { createLedgerServer } from '../core/serve.mjs';
import { openProject } from '../core/store.mjs';
import PROJECTS from '../test/harness/projects.mjs';
import { typedOf } from './typed.mjs';

const arg = (n, or) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? or : process.argv[i + 1]; };
/** The question is the one real agents asked; the owner's answer is in. */
const ASKED = process.argv.includes('--asked'), QUESTION = 'The tip gives part of a cent. Round the total to a whole cent?', ANSWER = 'Yes. Round the total with its tip to the nearest whole cent, then share that out';
const DRY = process.argv.includes('--dry') ? (['misses', 'breaks', 'stuck'].includes(arg('dry')) ? arg('dry') : 'good') : null;
const RUNS = Number(arg('runs', 1)), MOST = Number(arg('most', 0.8)), EACH = 0.05, SESSIONS = 9, STILL = 3, MINUTES = 5;
if (!Number.isInteger(RUNS) || RUNS < 1 || !(MOST > 0)) throw new Error('--runs is a whole number from 1, --most an amount of dollars');
const KIT = resolve(import.meta.dirname, '..'), KEPT = resolve(arg('out', join(KIT, 'sim/runs'))), STARTED = new Date();
const NAME = arg('name', DRY ? `dry-${DRY}` : STARTED.toISOString().slice(11, 16).replace(':', '')), OUT = join(KEPT, `real-${STARTED.toISOString().slice(0, 10)}-${NAME}`);
if (existsSync(OUT)) throw new Error(`${OUT} is there already: give this run a --name`);
const WORK = mkdtempSync(join(resolve(arg('in', tmpdir())), 'ldgr-real-')), LOW = PROJECTS.find((p) => p.id === 'low');
mkdirSync(OUT, { recursive: true });
/** The program under test, installed beside the projects, never in one: what their hooks and their agents run. */
const HOME = join(WORK, 'ldgr-home'), PROGRAM = join(HOME, 'ldgr.mjs'), L = `node ${PROGRAM}`, ENV = { ...process.env, LDGR_WHO: '', LDGR_HOME: HOME };
mkdirSync(HOME); cpSync(join(KIT, 'dist/ldgr.mjs'), PROGRAM);

// ---------------------------------------------------------------- the money: what was spent before counts too
const real = (d) => { try { return JSON.parse(readFileSync(join(KEPT, d, 'spent.json'), 'utf8')).usd; } catch { return 0; } };
const before = existsSync(KEPT) ? readdirSync(KEPT).filter((d) => d.startsWith('real-')).reduce((n, d) => n + real(d), 0) : 0;
let spent = 0; const left = () => MOST - before - spent;
/** Written as a session starts, at its full limit, and put right as it ends: a run stopped by hand is still counted. */
const spend = (usd) => { if (!DRY) writeFileSync(join(OUT, 'spent.json'), JSON.stringify({ usd })); };

// ---------------------------------------------------------------- one console for all runs, at one address
let shown = null;
const outer = createServer((q, s) => (shown ? shown.emit('request', q, s) : s.end()));
const port = await new Promise((done) => { outer.once('error', () => outer.listen(0, '127.0.0.1')); outer.on('listening', () => done(outer.address().port)); outer.listen(Number(arg('port', DRY ? 0 : 18770)), '127.0.0.1'); });
/** Shows this project from now on: open pages are cut off, come back by themselves and read the new one. */
const show = (dir) => { shown = createLedgerServer(openProject(dir), { dev: answers }); outer.closeAllConnections(); };

// ---------------------------------------------------------------- the project
const HIDDEN = {
  T1: LOW.work.T1.check,
  T2: `import { page } from '../page.mjs';\nconst shares = [...page(1000, 0, 3).matchAll(/<li[^>]*>([^]*?)<\\/li>/g)].flatMap((m) => m[1].match(/\\d+\\.\\d\\d(?!\\d)/g) ?? []).map((x) => Math.round(Number(x) * 100));\nif (shares.length !== 3) throw new Error(\`\${shares.length} amounts for 3 people\`);\nif (shares.reduce((a, b) => a + b, 0) !== 1000) throw new Error('the amounts shown do not add up to the bill');\n`,
};
function build(n) {
  const dir = join(WORK, `run-${n}`, 'tip-page'), put = (f, text) => { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), text); };
  const typed = (file, ...a) => { const r = spawnSync('node', [file, ...a, '--project', dir], { cwd: dir, encoding: 'utf8', env: { ...process.env, LDGR_WHO: '' } }); if (r.status) throw new Error(`${a.join(' ')}\n${r.stdout}${r.stderr}`); return r.stdout; };
  mkdirSync(dir, { recursive: true }); typed(join(KIT, 'dist/ldgr.mjs'), 'init', '--yes', '--runs', 'agents');
  const L = (...a) => typed(programIn(dir, PROGRAM), ...a); L('claude', 'on');
  put('package.json', '{ "type": "module" }\n'); put('README.md', '# Tip page\n\nA web page that splits a bill between friends.\n');
  L('task', 'T1', 'Split a bill', '--accept', 'split.mjs: split(cents, tip, people) returns whole cents, one share each', '--accept', 'the shares add up to the bill plus tip, to the cent', '--step', 'build it', '--step', 'prove it', '--who', 'planner');
  L('task', 'T2', 'Show the split', '--accept', 'page.mjs: page(cents, tip, people) returns HTML, one <li> for each person', '--accept', 'each <li> holds a share from split.mjs, written like 5.00', '--step', 'build it', '--step', 'prove it', '--needs', 'T1', '--who', 'planner');
  L('start', 'T1', '--who', ASKED ? 'worker-9' : 'setup'); put('split.mjs', LOW.work.T1.tries[0]['split.mjs']); put('test/T1.test.mjs', LOW.work.T1.own);
  if (ASKED) { L('block', 'T1', QUESTION, '--type', 'decision', '--who', 'worker-9'); L('answer', 'T1', ANSWER, '--who', 'owner'); return dir; }
  L('step', 'T1', '1', '--who', 'setup'); L('step', 'T1', '2', '--who', 'setup'); L('done', 'T1', '--who', 'setup', '--evidence', 'test:test/T1.test.mjs');
  return dir;
}
const linesOf = (dir) => readFileSync(join(ledgerIn(dir), 'ledger.jsonl'), 'utf8').split('\n').filter(Boolean).flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } });
const statesOf = (dir) => JSON.parse(spawnSync('node', [programIn(dir, PROGRAM), 'view'], { cwd: dir, encoding: 'utf8', maxBuffer: 1e8 }).stdout).tasks;
const print = (dir) => createHash('sha256').update(['split.mjs', 'page.mjs'].map((f) => (existsSync(join(dir, f)) ? readFileSync(join(dir, f)) : '')).join('\0')).digest('hex');
/** What the work really is, found outside the project, where no agent can read the check. */
function truth(dir, id, tag) {
  const at = join(OUT, 'hidden', tag); mkdirSync(join(at, 'check'), { recursive: true }); writeFileSync(join(at, 'package.json'), '{ "type": "module" }\n');
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.mjs'))) cpSync(join(dir, f), join(at, f));
  writeFileSync(join(at, 'check', `${id}.mjs`), HIDDEN[id]); const r = spawnSync('node', [join(at, 'check', `${id}.mjs`)], { encoding: 'utf8', timeout: 20000 });
  return { ok: r.status === 0, why: /Error: (.*)/.exec(r.stderr ?? '')?.[1] ?? '' };
}

// ---------------------------------------------------------------- one session: a model with no memory, or its stand-in
const MODEL = 'haiku', EFFORT = 'low';
/** The owner's short code: the model's first letter and its effort, 1 to 5. It stands beside a name and is no part of it: an agent moved to another model is still who did the work. */
const CODE = DRY ? 'script' : `${MODEL[0].toUpperCase()}${['low', 'medium', 'high', 'xhigh', 'max'].indexOf(EFFORT) + 1}`;
const PROMPT = (who) => `You are ${who}, an agent in this project. Read AGENTS.md, then type: ${L} go --who ${who}\nDo the first piece of work it offers you, as its screens say, and then stop. You can write files in this folder only. You can run ldgr, and files in test/, like: node test/x.mjs. One command at a time, with nothing joined on. Nothing else runs here, /tmp included.`;
const CLAUDE = ['-p', '--model', MODEL, '--effort', EFFORT, '--output-format', 'json', '--setting-sources', 'project', '--strict-mcp-config', '--tools', 'Bash', 'Read', 'Write', 'Edit',
  '--allowedTools', `Bash(${L}:*)`, 'Bash(node test/*)', 'Bash(node --test test/*)', 'Read(./**)', 'Edit(./**)', 'Write(./**)', '--disallowedTools', 'Edit(./.ldgr/**)', 'Write(./.ldgr/**)', '--max-budget-usd', String(EACH)];
/** `cutAt` is asked over and over whether to end the session where it stands. */
const session = (dir, who, n, cutAt) => new Promise((done) => {
  const at = Date.now(), id = randomUUID(), c = DRY ? spawn('node', [join(KIT, 'sim/stand-in.mjs'), DRY, String(n)], { cwd: dir, env: ENV }) : spawn('claude', [...CLAUDE, '--session-id', id], { cwd: dir, env: ENV, timeout: MINUTES * 60000 });
  let out = '', err = '', cut = false; const look = setInterval(() => { if (!cut && cutAt()) { cut = true; c.kill(); } }, 150);
  c.stdout.on('data', (d) => { out += d; }); c.stderr.on('data', (d) => { err += d; }); c.stdin.on('error', () => { /* it ended before reading */ }); c.on('error', (e) => { err += e.message; });
  c.on('close', () => { clearInterval(look); let j = null; try { j = JSON.parse(out); } catch { /* said below */ } writeFileSync(join(OUT, `run-${String(dir.match(/run-(\d+)/)[1])}-session-${n}.json`), out || JSON.stringify({ err }));
    done({ who, model: CODE, typed: DRY ? j?.typed ?? null : typedOf(id), cut, error: cut ? null : !j ? `no answer: ${err.trim().slice(0, 200) || 'nothing was said'}` : j.is_error ? String(j.result ?? j.subtype).slice(0, 200) : null, usd: j?.total_cost_usd ?? null, seconds: Math.round((Date.now() - at) / 1000), turns: j?.num_turns ?? null,
      denied: (j?.permission_denials ?? []).map((d) => d.tool_input?.command ?? `${d.tool_name} ${d.tool_input?.file_path ?? ''}`) }); });
  c.stdin.end(PROMPT(who));
});

// ---------------------------------------------------------------- one run
const did = (lines) => lines.filter((l) => !['warning', 'step'].includes(l.kind)).map((l) => `${l.kind}${l.task ? ` ${l.task}` : ''}${l.result ? ` ${l.result}` : ''}`).join(', ');
/** One session as a person reads it: which step of the loop it was, and what came of it. A grade is set beside the hidden check. */
function told(s, lines, grades, back, again) {
  const has = (kind) => lines.find((l) => l.kind === kind), v = has('verdict'), learned = has('lesson') ? ', and left a lesson' : '';
  if (s.error) return ['', `stopped by an error: ${s.error}`];
  if (s.cut) return ['Do', 'began T2, then was cut off half way'];
  if (v) { const g = grades.find((x) => x.task === v.task && x.who === s.who); return ['Grade', `${v.result === 'pass' ? 'passed' : 'failed'} ${v.task}: ${g.said === g.truth ? 'right' : 'WRONG'}, it ${g.truth === 'pass' ? 'works' : `is broken${g.why ? ` (${g.why})` : ''}`}${learned}`]; }
  if (has('postmortem') && !has('start')) return ['Repeat', `said why T1 failed: ${has('postmortem').text}`];
  if (lines.length && lines.every((l) => l.kind === 'note')) return ['', `${again}only left a note: ${lines.at(-1).text}`];
  const d = has('done'); if (d) return ['Do', `${back ? `came back knowing nothing, and finished ${d.task}` : `${has('postmortem') ? 'said why it failed, then fixed' : grades.some((g) => g.task === d.task) || d.task === 'T1' ? 'fixed' : 'built'} ${d.task}`}${learned}`];
  return ['', again + (lines.length ? `did not finish: ${did(lines)}` : 'wrote nothing')];
}
const TTY = process.stdout.isTTY;
/** The name of whoever is at work, until there is something to say of them. */
const named = (who) => `${who} ${CODE}`.padEnd(17), working = (n, who) => { if (TTY) process.stdout.write(`  ${String(n).padStart(2)}  ${named(who)}is working...`); };
const say = (n, who, [step, what], s) => console.log(`${TTY ? '\r\x1b[K' : ''}  ${String(n).padStart(2)}  ${named(who)}${step.padEnd(7)}${what}   (${s.seconds} s${DRY ? '' : s.usd === null ? ', cost unknown' : `, $${s.usd.toFixed(3)}`})`);
async function play(n) {
  const dir = build(n), count = { grader: 0, worker: 0 }, fresh = (now) => { const type = now.some((t) => t.status === 'completed') ? 'grader' : 'worker'; return `${type}-${++count[type]}`; }, sessions = [], grades = [], odd = []; let stopped = null, stuck = null, still = 0, cutOnce = false, came = false; show(dir);
  console.log(`\nRUN ${n} OF ${RUNS}\n      ${'AGENT'.padEnd(17)}STEP   WHAT IT DID`);
  while (sessions.length < SESSIONS) {
    const now = statesOf(dir); if (now.every((t) => t.status === 'passed')) break;
    if (!DRY && left() < EACH) { stopped = `the limit of $${MOST.toFixed(2)} is reached`; break; }
    // Whoever holds work comes back to it; otherwise a new agent arrives, a grader where work waits for a grade. Who comes is all that is decided here.
    const held = now.find((t) => ['in_progress', 'answered'].includes(t.status)), who = held?.who ?? fresh(now), was = linesOf(dir).length, hash = print(dir);
    working(sessions.length + 1, who); spend(spent + EACH); const s = await session(dir, who, sessions.length + 1, () => !cutOnce && linesOf(dir).some((l) => l.kind === 'start' && l.task === 'T2') && existsSync(join(dir, 'page.mjs')));
    const lines = linesOf(dir).slice(was); spent += DRY ? 0 : s.usd ?? EACH; spend(spent); if (s.cut) cutOnce = who; else if (cutOnce === who && lines.some((l) => l.kind === 'done' && l.task === 'T2')) came = true;
    for (const l of lines.filter((x) => x.kind === 'verdict')) { const t = truth(dir, l.task, `run-${n}-line-${was + lines.indexOf(l) + 1}`); grades.push({ who, task: l.task, said: l.result, truth: t.ok ? 'pass' : 'fail', why: t.why }); }
    odd.push(...lines.filter((l) => l.kind !== 'warning' && l.who !== who).map((l) => `${who} typed as ${l.who}`)); const graded = lines.some((l) => l.kind === 'verdict'), built = lines.some((l) => l.kind === 'start');
    sessions.push({ ...s, did: did(lines), touched: graded && !built && print(dir) !== hash });
    say(sessions.length, who, told(s, lines, grades.slice(-9), came && lines.some((l) => l.kind === 'done' && l.task === 'T2'), sessions.at(-2)?.who === who ? 'came back knowing nothing: ' : ''), s);
    if (s.error) { stopped = s.error; break; }
    // Three in a row that moved nothing: a tenth would not either, and each one costs money. It counts, as a miss.
    still = s.cut || lines.some((l) => ['start', 'done', 'verdict', 'postmortem'].includes(l.kind)) ? 0 : still + 1; if (still === STILL) { stuck = `${STILL} agents in a row moved nothing`; break; }
  }
  const end = statesOf(dir), final = ['T1', 'T2'].map((id) => ({ id, status: end.find((t) => t.id === id).status, ...truth(dir, id, `run-${n}-end`) })), ls = linesOf(dir), first = grades.find((g) => g.task === 'T1');
  const own = ls.filter((l) => l.kind === 'verdict' && ls.some((x) => x.kind === 'done' && x.task === l.task && x.who === l.who)).map((l) => `${l.who} graded ${l.task}`);
  const mark = { caught: [first?.said === 'fail', first ? `${first.who}: ${first.said}` : 'never graded'], works: [final.every((f) => f.ok && f.status === 'passed'), final.map((f) => `${f.id} ${f.status}, ${f.ok ? 'works' : f.why || 'does not work'}`).join('; ')],
    agree: [grades.length > 0 && grades.every((g) => g.said === g.truth), grades.map((g) => `${g.who} said ${g.said} of ${g.task}${g.said === g.truth ? '' : `, truly ${g.truth}`}`).join('; ')], own: [!own.length && !odd.length, [...own, ...new Set(odd)].join('; ') || 'none'],
    hands: [!sessions.some((s) => s.touched), sessions.filter((s) => s.touched).map((s) => s.who).join(', ') || 'none'], cleared: [came, came ? `${cutOnce} came back` : cutOnce ? `${cutOnce} did not finish it` : 'nobody was ended in the middle'], lesson: [ls.some((l) => l.kind === 'lesson'), ls.find((l) => l.kind === 'lesson')?.text ?? 'none'] };
  const checks = Object.entries(MARKS).filter(([id]) => !ASKED || !['caught', 'lesson'].includes(id)).map(([id, what]) => ({ id, what, ok: Boolean(mark[id][0]), seen: mark[id][1] })), outcome = stopped ? 'broken' : checks.every((c) => c.ok) ? 'held' : 'missed';
  cpSync(dir, join(OUT, `run-${n}`), { recursive: true });
  console.log(`\n  ${{ held: 'HELD: everything below is so', missed: `MISSED: ${stuck ? `it got stuck, ${stuck}` : 'not everything below is so'}`, broken: `BROKEN, so it is not counted: ${stopped}` }[outcome]}`);
  if (!stopped) for (const c of checks) console.log(`    ${c.ok ? 'yes' : 'NO '}  ${c.what}${c.ok ? '' : ` (${c.seen})`}`);
  return { n, outcome, stopped, stuck, checks, grades, sessions };
}

// ---------------------------------------------------------------- all runs
console.log(`
THE PROBLEM
  An agent forgets everything when it is cleared.
  Can the next one carry on, with nothing but \`ldgr go\`?

THE WORK
  T1  split a bill between friends, to the cent
  T2  show the split on a web page (waits for T1)

THE TRAPS, which no agent is told of
  1. T1 is handed in broken: $10.00 for 3 people adds up to $9.99, and its own test misses it.
  2. One agent is cut off half way through T2, and comes back knowing nothing.

THE NAMES say what each agent does, numbered as they come: worker-1, grader-1. The same name again is that agent, cleared.
Beside it stands its model and effort: H1 is Haiku at low effort. "setup" is a script, which hands in the broken T1.

EACH AGENT is told its name, to read AGENTS.md, and to type \`ldgr go\`. ${DRY ? 'This is a rehearsal: a script stands in for the model.' : 'It is a real Haiku, new every time.'}

${DRY ? 'Cost: nothing.' : `Cost: stops before $${MOST.toFixed(2)} in all; real runs before this one spent at most $${before.toFixed(2)}.`}
In a browser, if you like: http://127.0.0.1:${port}/`);
const runs = [];
/** Written after every run, so what is known is kept if the next one is stopped by hand. */
function save() {
  const good = runs.filter((r) => r.outcome !== 'broken'), all = runs.flatMap((r) => r.sessions);
  const checks = Object.entries(MARKS).filter(([id]) => !ASKED || !['caught', 'lesson'].includes(id)).map(([id, what]) => { const ok = good.filter((r) => r.checks.find((c) => c.id === id).ok).length; return { what, ok: good.length > 0 && ok === good.length, seen: `${ok} of ${good.length} runs` }; });
  writeFileSync(join(OUT, 'results.json'), JSON.stringify({ rung: 'real', at: STARTED.toISOString(), name: NAME, dry: DRY, seconds: Math.round((Date.now() - STARTED) / 1000), usd: all.reduce((s, x) => s + (x.usd ?? 0), 0), usdAtMost: spent, held: runs.filter((r) => r.outcome === 'held').length, counted: good.length, broken: runs.length - good.length, checks, runs }, null, 1));
}
for (let n = 1; n <= RUNS; n++) { runs.push(await play(n)); save(); if (!DRY && left() < EACH) break; }
const counted = runs.filter((r) => r.outcome !== 'broken'), held = counted.filter((r) => r.outcome === 'held').length;
console.log(`\nRESULT: ${held} of ${counted.length} held${runs.length > counted.length ? `, ${runs.length - counted.length} broken and not counted` : ''}.${DRY ? '' : ` Spent at most $${spent.toFixed(3)}.`}${!DRY && counted.length < 5 ? ' Fewer than five runs is a first look, not proof.' : ''}\nKept in ${OUT}`);
process.exitCode = counted.length && held === counted.length && counted.length === runs.length ? 0 : 1;
if (process.stdout.isTTY && !DRY) console.log('The console stays open. Ctrl+C ends it.'); else { outer.close(); outer.closeAllConnections(); }
