// Rung 1 of the ladder, cent-fix: an empty folder, one rounding bug, two agents, nothing goes wrong. Is LDGR cheaper than plain notes?
//   node sim/rung-1.mjs [--name <name>] [--ldgr <folder of LDGR>] [--source]
// Built in /dev/shm/ldgr-rung-1, kept in sim/runs/rung-1-<date>[-<name>]/. Exits 1 when a check that is not a measure fails.
//
// What should happen, written before the first run:
//   ana  go, task, brief, start, (fixes the code), done      each line after the first is one LDGR printed
//   ben  go, brief, (runs the test and cases of his own), verdict pass
//   L1   all that these eight commands print is fewer tokens than the plain notes read once plus one test run
//   and what every rung must hold: nothing lost, nobody passes their own work, nothing signed for the owner, a cleared agent goes on
//   from go alone, the three screens within 250, 400 and 1,200 tokens, and what is unknown is not shown as 0.
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { BIN, HERE, KIT, TOOL, exec, keep, linesOf, newSession, notes, parseGo, plainOf, sentencesOf, tok, useLdgr, words } from './lib.mjs';

const arg = (n, or) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? or : process.argv[i + 1]; };
useLdgr(arg('ldgr', KIT), process.argv.includes('--source'));
const DIR = '/dev/shm/ldgr-rung-1', SIDE = '/dev/shm/ldgr-rung-1-side', name = arg('name', '');
const OUT = join(HERE, 'runs', `rung-1-${new Date().toISOString().slice(0, 10)}${name ? `-${name}` : ''}`);
if (existsSync(OUT)) throw new Error(`${OUT} is there already: give this run a --name`);
for (const d of ['/dev/shm/ldgr-rung-1', '/dev/shm/ldgr-rung-1-side']) rmSync(d, { recursive: true, force: true });      // only this script's own folders
mkdirSync(DIR);

// ---------------------------------------------------------------- the made-up bug
const J = (...l) => `${l.join('\n')}\n`, put = (f, text) => writeFileSync(join(DIR, f), text);
const BUG = J('/** Rounds an amount to the cent, halves up. */', 'export const cents = (x) => Math.round(x * 100) / 100;');
const FIX = J('/** Rounds an amount to the cent, halves up. The decimal point is moved in the text, so 1.005 is not first turned into 100.49999. */',
  "export const cents = (x) => Number(`${Math.round(Number(`${x}e2`))}e-2`);");
const TEST = J("import test from 'node:test';", "import assert from 'node:assert/strict';", "import { cents } from './cents.mjs';", '',
  "test('half a cent rounds up', () => { assert.equal(cents(1.005), 1.01); });");
const OWN = "import { cents } from './cents.mjs'; for (const [x, want] of [[8.345, 8.35], [10.075, 10.08], [2.674, 2.67], [3, 3]]) if (cents(x) !== want) throw new Error(`${x} gives ${cents(x)}, not ${want}`);";
const runTest = () => { const r = spawnSync('node', ['--test', 'cents.test.mjs'], { cwd: DIR, encoding: 'utf8', env: { ...process.env, NODE_OPTIONS: '' } }); return { ok: r.status === 0, out: `${r.stdout}${r.stderr}`.trim() }; };
const ownCases = () => spawnSync('node', ['--input-type=module', '-e', OWN], { cwd: DIR, encoding: 'utf8' }).status === 0;

// ---------------------------------------------------------------- typing
const calls = [], checks = [], ana = newSession('ana', 1), ben = newSession('ben', 2);
const check = (what, ok, seen) => checks.push({ what, ok: Boolean(ok), seen });
/** One command by one agent, counted. */
function type(s, a) {
  const r = exec(BIN(DIR), a, { cwd: DIR });
  keep(calls, { n: calls.length + 1, who: s.who, verb: a[0], cmd: `ldgr ${a.map((x) => (/\s/.test(x) ? `"${x}"` : x)).join(' ')}`, ok: r.ok, ms: Math.round(r.ms), out: r.out }, s, sentencesOf(linesOf(DIR)));
  if (!r.ok) throw new Error(`refused: ${a.join(' ')}\n${r.out}`);
  return r.out;
}
/** Types the line for `verb` that LDGR printed, with its blanks filled. A line that is not there is a fault. */
function follow(s, printed, verb, fill = {}) {
  const line = new RegExp(`ldgr ${verb}\\b[^\\n]*`).exec(plainOf(printed))?.[0];
  if (!line) throw new Error(`${s.who} was not shown ldgr ${verb} in:\n${printed}`);
  let c = line.replace(/, then .*/, '').replaceAll('<you>', s.who); for (const [a, b] of Object.entries(fill)) c = c.replace(a, b);
  if (/<[^>]+>|pass\|fail/.test(c)) throw new Error(`blanks left in: ${c}`);
  return type(s, words(c).slice(1));
}
/** The script's own look: not counted. */
const look = (a, dir = DIR) => exec(BIN(dir), a, { cwd: dir });
/** An agent with no memory types go under its own name: is the line it needs there? */
const arrive = (who, when, re) => { const out = look(['go', '--who', who]).out; check(`cleared, ${when}: ${who} goes on from go alone`, parseGo(out).some((x) => re.test(x.cmd)), out.split('\n').slice(-1)[0].trim()); check(`cleared, ${when}: ${who}'s screen within 250`, tok(out) <= 250, `${tok(out)}`); };

const init = exec(TOOL, ['init', '--project', DIR, '--yes'], { cwd: DIR }); if (!init.ok) throw new Error(init.out);
put('cents.mjs', BUG); put('cents.test.mjs', TEST);
check('the bug is real: the test fails before the fix', !runTest().ok, 'cents(1.005) is 1');

const EV = { 'test:<file>': 'test:cents.test.mjs' };
const filed = follow(ana, type(ana, ['go', '--who', 'ana']), 'task', { '"title"': '"Fix cent rounding"', '"what must be true, with its number"': '"1.005 rounds to 1.01"' });
arrive('ana', 'after filing', /brief T1/);
const started = follow(ana, follow(ana, filed, 'brief'), 'start');
arrive('ana', 'with the work in hand', /done T1/);
const own = (() => { cpSync(DIR, SIDE, { recursive: true }); look(['done', 'T1', '--who', 'ana', '--evidence', 'test:cents.test.mjs'], SIDE); return look(['verdict', 'T1', '--result', 'pass', '--who', 'ana', '--evidence', 'test:cents.test.mjs'], SIDE); })();
check('ana cannot pass her own work', !own.ok && /refused/.test(own.out), own.out.split('\n')[0]);
put('cents.mjs', FIX); const run = runTest(); check('the test passes after the fix', run.ok, '');
follow(ana, started, 'done', EV);
arrive('ben', 'the work waits for a grade', /verdict T1/);
const seen = follow(ben, type(ben, ['go', '--who', 'ben']), 'brief');
check("ben's own cases pass", ownCases(), '8.345, 10.075, 2.674, 3');
follow(ben, seen, 'verdict', { 'pass|fail': 'pass', ...EV });
arrive('ben', 'all has passed', /ldgr task/);

// ---------------------------------------------------------------- what every rung must hold
const v = JSON.parse(look(['view']).stdout), lines = linesOf(DIR), t = v.tasks[0];
check('no work lost: T1 passed, and every write is in the ledger', v.tasks.length === 1 && t.status === 'passed' && ['task', 'start', 'done', 'verdict'].every((k) => lines.some((l) => l.kind === k && (l.task ?? l.id) !== undefined)) && look(['check']).ok, lines.map((l) => l.kind).join(', '));
check('nothing is signed for the owner', !lines.some((l) => l.sig || l.kind === 'key'), 'no key, no signature');
const lead = look(['go']).out, plan = look(['go', 'all']).out, all = [lead, plan, look(['go', '--who', 'ana']).out, look(['brief', 'T1']).out].join('\n');
check("the lead's screen within 400", tok(lead) <= 400, `${tok(lead)}`); check("the planner's screen within 1,200", tok(plan) <= 1200, `${tok(plan)}`);
check('what is unknown is not shown as 0', !/(?:^|\s)\$?0(?:\.0+)? (?:tokens|minutes|min)\b|\$0\b/m.test(all) && !t.tokens && !t.cost, 'nobody said what the work cost');

// ---------------------------------------------------------------- the measure
const read = calls.reduce((n, c) => n + tok(c.out), 0), sum = (k) => tok(calls.reduce((n, c) => n + c.b[k], 0)), note = notes(v), mark = tok(note) + tok(run.out);
const L1 = { read, notes: tok(note), test: tok(run.out), mark, ok: read < mark, by: Object.fromEntries(['wNew', 'wRep', 'hNew', 'hRep', 'state'].map((k) => [k, sum(k)])), rulesInAgentsMd: tok(spawnSync('cat', [join(DIR, 'AGENTS.md')], { encoding: 'utf8' }).stdout) };
const bad = checks.filter((c) => !c.ok);
const page = [`# Rung 1: cent-fix`, '', `**L1 ${L1.ok ? 'passes' : 'fails'}: the agents read ${read} tokens; plain notes (${L1.notes}) plus one test run (${L1.test}) are ${mark}.** ${checks.length - bad.length} of ${checks.length} checks hold.`, '',
  '| Who | Command | Tokens |', '|---|---|---|', ...calls.map((c) => `| ${c.who} | \`${c.cmd.replaceAll('|', '\\|')}\` | ${tok(c.out)} |`), '',
  `Of what was read: new words ${L1.by.wNew}, repeated words ${L1.by.wRep}, how-to ${L1.by.hNew}, repeated how-to ${L1.by.hRep}, state ${L1.by.state}.`, `Not counted: AGENTS.md, ${L1.rulesInAgentsMd} tokens for each agent, and both agents reading the notes.`, '',
  '| Check | Holds | Seen |', '|---|---|---|', ...checks.map((c) => `| ${c.what} | ${c.ok ? 'yes' : '**no**'} | ${String(c.seen).replaceAll('|', '\\|')} |`), ''].join('\n');
mkdirSync(OUT, { recursive: true }); cpSync(DIR, join(OUT, 'kept'), { recursive: true });
writeFileSync(join(OUT, 'RESULT.md'), page); writeFileSync(join(OUT, 'notes.md'), note); writeFileSync(join(OUT, 'test-run.txt'), run.out);
writeFileSync(join(OUT, 'results.json'), JSON.stringify({ L1, checks }, null, 1)); writeFileSync(join(OUT, 'calls.jsonl'), calls.map((c) => JSON.stringify(c)).join('\n'));
console.log(`${page}\nkept in ${OUT}`);
process.exitCode = bad.length ? 1 : 0;
