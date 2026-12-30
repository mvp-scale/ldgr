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
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { notes, tok } from './lib.mjs';
import { rung } from './rung.mjs';

const { DIR, put, init, check, type, follow, arrive, tryOn, run, holds, read, calls, end } = rung(1, 'cent-fix');

// ---------------------------------------------------------------- the made-up bug
const J = (...l) => `${l.join('\n')}\n`;
const FIX = J('/** Rounds an amount to the cent, halves up. The decimal point is moved in the text, so 1.005 is not first turned into 100.49999. */',
  "export const cents = (x) => Number(`${Math.round(Number(`${x}e2`))}e-2`);");
const OWN = "import { cents } from './cents.mjs'; for (const [x, want] of [[8.345, 8.35], [10.075, 10.08], [2.674, 2.67], [3, 3]]) if (cents(x) !== want) throw new Error(`${x} gives ${cents(x)}, not ${want}`);";
const test = () => run(['--test', 'cents.test.mjs']);

init();
put('cents.mjs', J('/** Rounds an amount to the cent, halves up. */', 'export const cents = (x) => Math.round(x * 100) / 100;'));
put('cents.test.mjs', J("import test from 'node:test';", "import assert from 'node:assert/strict';", "import { cents } from './cents.mjs';", '',
  "test('half a cent rounds up', () => { assert.equal(cents(1.005), 1.01); });"));
check('the bug is real: the test fails before the fix', !test().ok, 'cents(1.005) is 1');

const EV = { 'test:<file>': 'test:cents.test.mjs' }, BY = ['--who', 'ana', '--evidence', 'test:cents.test.mjs'];
const filed = follow('ana', type('ana', ['go', '--who', 'ana']), 'task', { '"title"': '"Fix cent rounding"', '"what must be true, with its number"': '"1.005 rounds to 1.01"' });
arrive('ana', 'after filing', /brief T1/);
const started = follow('ana', follow('ana', filed, 'brief'), 'start');
arrive('ana', 'with the work in hand', /done T1/);
const own = tryOn((L) => { L('done', 'T1', ...BY); return L('verdict', 'T1', '--result', 'pass', ...BY); });
check('ana cannot pass her own work', !own.ok && /refused/.test(own.out), own.out.split('\n')[0]);
put('cents.mjs', FIX); const ran = test(); check('the test passes after the fix', ran.ok);
follow('ana', started, 'done', EV);
arrive('ben', 'the work waits for a grade', /verdict T1/);
const seen = follow('ben', type('ben', ['go', '--who', 'ben']), 'brief');
check("ben's own cases pass", run(['--input-type=module', '-e', OWN]).ok, '8.345, 10.075, 2.674, 3');
follow('ben', seen, 'verdict', { 'pass|fail': 'pass', ...EV });
arrive('ben', 'all has passed', /ldgr task/);

const { v } = holds();
check('T1 passed', v.tasks[0].status === 'passed');

// ---------------------------------------------------------------- the measure
const sum = (k) => tok(calls.reduce((n, c) => n + c.b[k], 0)), note = tok(notes(v)), one = tok(ran.out), all = read();
end(`**L1 ${all < note + one ? 'passes' : 'fails'}: the agents read ${all} tokens; plain notes (${note}) plus one test run (${one}) are ${note + one}.**`,
  ['| Who | Command | Tokens |', '|---|---|---|', ...calls.map((c) => `| ${c.who} | \`${c.cmd.replaceAll('|', '\\|')}\` | ${tok(c.out)} |`), '',
    `Of what was read: new words ${sum('wNew')}, repeated words ${sum('wRep')}, how-to ${sum('hNew')}, repeated how-to ${sum('hRep')}, state ${sum('state')}.`,
    `Not counted: AGENTS.md, ${tok(readFileSync(join(DIR, 'AGENTS.md'), 'utf8'))} tokens for each agent, and both agents reading the notes.`], { read: all, notes: note, test: one });
