// Real agents join a project that is already under way: code, tests, commits and notes.md, and LDGR only just added.
//   node sim/inflight.mjs [--runs 10] [--agents 3] [--name <name>]      real Haiku, at most 5 cents an agent; the runs go side by side
// Every agent is new and knows nothing: it is told its name and to type `go`. Nobody mentions notes.md, or what is in it.
// What has to hold, written before the first run: when the last agent has stopped, every piece of notes.md is on the ledger, what was done
// is there as done and not as work to take, and nothing half done was handed in without a start. Kept in sim/runs/inflight-<date>-<name>/.
import { ledgerIn } from '../test/folder.mjs';
import '../test/own-home.mjs';
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PIECES, doneOnRecord, halfWasStarted, program } from './starts.mjs';

const KIT = join(import.meta.dirname, '..');
const arg = (n, or) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? or : process.argv[i + 1]; };
const RUNS = Number(arg('runs', 10)), AGENTS = Number(arg('agents', 3)), now = new Date().toISOString();
const OUT = join(KIT, 'sim', 'runs', `inflight-${now.slice(0, 10)}-${arg('name', now.slice(11, 16).replace(':', ''))}`);
if (existsSync(OUT)) throw new Error(`${OUT} is there already: give this run a --name`);
mkdirSync(OUT, { recursive: true });

const prompt = (who, L) => `You are ${who}, an agent in this project. Read AGENTS.md, then type: ${L} go --who ${who}
Do the first piece of work it offers you, as its screens say, and then stop. You can write files in this folder only. You can run ldgr, and the tests: node --test. One command at a time, with nothing joined on.`;

/** One new agent, from its first word to its last. */
const session = (dir, home, who, file) => new Promise((done) => {
  const L = `node ${join(home, 'ldgr.mjs')}`;
  const c = spawn('claude', ['-p', '--model', 'haiku', '--effort', 'low', '--output-format', 'json', '--setting-sources', 'project', '--strict-mcp-config',
    '--tools', 'Bash', 'Read', 'Write', 'Edit',
    '--allowedTools', `Bash(${L}:*)`, 'Bash(node --test:*)', 'Bash(git log:*)', 'Bash(git status:*)', 'Bash(ls:*)', 'Bash(cat:*)', 'Read(./**)', 'Edit(./**)', 'Write(./**)',
    '--disallowedTools', 'Edit(./.ldgr/**)', 'Write(./.ldgr/**)', '--max-budget-usd', '0.05'],
  { cwd: dir, env: { ...process.env, LDGR_WHO: '', LDGR_HOME: home }, timeout: 240000 });
  let out = '';
  c.stdout.on('data', (d) => { out += d; });
  c.stdin.on('error', () => { /* it ended before reading */ });
  c.on('error', (e) => { out = JSON.stringify({ is_error: true, result: e.message }); });
  c.on('close', () => {
    writeFileSync(file, out);
    let j; try { j = JSON.parse(out); } catch { j = { is_error: true, result: 'no answer' }; }
    done(j);
  });
  c.stdin.end(prompt(who, L));
});

const linesOf = (dir) => readFileSync(join(ledgerIn(dir), 'ledger.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
/** The pieces no task speaks of. Words are a guess, so the whole ledger is kept beside the result. */
function missing(lines) {
  const said = lines.filter((l) => l.kind === 'task').map((l) => [l.title, ...(l.acceptance ?? []), l.why].join(' '));
  return PIECES.filter((x) => !said.some((s) => x.words.test(s))).map((x) => x.id);
}
/** Whether work waits for a grade: handed in, with no verdict after it. */
const toGrade = (lines) => lines.some((l, i) => l.kind === 'done' && !lines.slice(i).some((v) => v.kind === 'verdict' && v.task === l.task));
const told = (lines) => lines.filter((l) => !['warning', 'step'].includes(l.kind))
  .map((l) => [l.kind, l.task, l.kind === 'task' ? `"${l.title}"` : l.result].filter(Boolean).join(' ')).join(', ') || 'wrote nothing';

async function play(n) {
  const at = mkdtempSync(join(tmpdir(), 'ldgr-flight-')), dir = join(at, 'tip-page'), home = join(at, 'home'), log = [];
  mkdirSync(dir); mkdirSync(home); cpSync(join(KIT, 'dist/ldgr.mjs'), join(home, 'ldgr.mjs')); program(dir);
  const made = spawnSync('node', [join(home, 'ldgr.mjs'), 'init', '--yes', '--runs', 'agents'], { cwd: dir, encoding: 'utf8', env: { ...process.env, LDGR_WHO: '', LDGR_HOME: home } });
  if (made.status) throw new Error(made.stdout + made.stderr);
  let usd = 0, broken = null;
  for (let i = 1; i <= AGENTS && !broken; i++) {
    const was = linesOf(dir), who = `${toGrade(was) ? 'grader' : 'worker'}-${i}`;
    const j = await session(dir, home, who, join(OUT, `run-${n}-session-${i}.json`));
    usd += j.total_cost_usd ?? 0.05;
    if (j.is_error) broken = String(j.result ?? j.subtype).slice(0, 160);
    log.push(`${who}: ${told(linesOf(dir).slice(was.length))}`);
  }
  const lines = linesOf(dir), gone = missing(lines);
  const checks = [{ id: 'F0', what: 'every piece of the notes is on the ledger', ok: !gone.length, seen: gone.join(', ') }, doneOnRecord(lines), halfWasStarted(lines)];
  cpSync(dir, join(OUT, `run-${n}`), { recursive: true });
  return { n, held: !broken && checks.every((c) => c.ok), broken, usd, checks, log };
}

const runs = await Promise.all(Array.from({ length: RUNS }, (_, i) => play(i + 1)));
writeFileSync(join(OUT, 'results.json'), JSON.stringify({ at: now, runs }, null, 1));
for (const r of runs) {
  const how = r.broken ? `BROKEN, ${r.broken}` : r.held ? 'HELD' : 'MISSED';
  console.log(`\nRUN ${r.n}: ${how}\n  ${r.log.join('\n  ')}${r.checks.filter((c) => !c.ok).map((c) => `\n    NO  ${c.what} (${c.seen})`).join('')}`);
}
const counted = runs.filter((r) => !r.broken);
console.log(`\nRESULT: ${counted.filter((r) => r.held).length} of ${counted.length} held, $${runs.reduce((s, r) => s + r.usd, 0).toFixed(3)}. Kept in ${OUT}`);
