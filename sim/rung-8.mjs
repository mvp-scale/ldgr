// Rung 8 of the ladder: a real small model types the commands of rungs 1, 3, 4 and 5, cleared before every one. It costs money: a few
// cents, and it stops at --most dollars (0.5).
//   node sim/rung-8.mjs [--name <name>] [--most 0.5] [--dry]      --dry asks nobody, and tries the scorer on itself
// Kept in sim/runs/rung-8-<date>[-<name>]/. Exits 1 when L10 fails. The moments stay in a folder in memory, named at the end: nothing is
// removed here.
//
// What should happen, written before the first run:
//   L10  90 of 100 moves are right the first time: the command that was due, on the right task, taken by the tool as typed
//   Only fair questions count: the screen offers the command that is due. The first run (30 December, 66%) asked 22 that did not, and marked
//   right answers wrong; its results are kept as they were.
//   A move that is wrong writes nothing that would mislead: it is refused, or it is harmless
import { ledgerIn } from '../test/folder.mjs';
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { HERE, TOOL } from './lib.mjs';
import { askAll, moment, moments, selfTest } from './haiku.mjs';

const arg = (n, or) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? or : process.argv[i + 1]; };
const name = arg('name', 'haiku'), OUT = join(HERE, 'runs', `rung-8-${new Date().toISOString().slice(0, 10)}-${name}`);
if (existsSync(OUT)) throw new Error(`${OUT} is there already: give this run a --name`);
const AT = mkdtempSync('/dev/shm/ldgr-moments-'), all = moments(join(AT, 'all'));
const run = (file, ...a) => new Promise((ok, no) => {
  const c = spawn('node', [join(HERE, file), ...a], { stdio: ['ignore', 'pipe', 'inherit'] }); let o = '';
  c.stdout.on('data', (d) => { o += d; }); c.on('close', (code) => (code ? no(new Error(`${file} failed:\n${o.slice(0, 1500)}`)) : ok()));
});

// ---------------------------------------------------------------- rungs 1, 3 and 4, played beside each other
await Promise.all([['rung-1.mjs', '1'], ['rung-3.mjs', '2'], ['rung-4.mjs', '1']].map(([f, every]) => run(f, '--name', `for-8-${name}`, '--moments', AT, '--every', every)));
for (const n of [1, 3, 4]) all.push(...JSON.parse(readFileSync(join(AT, `rung-${n}`, 'moments.json'), 'utf8')).map((m) => ({ ...m, n: `${n}-${m.n}` })));

// ---------------------------------------------------------------- rung 5: the awkward moments, on its 80 tasks
const five = readdirSync(join(HERE, 'runs')).filter((d) => d.startsWith('rung-5-')).map((d) => join(HERE, 'runs', d, 'kept')).at(-1);
if (!five) throw new Error('run rung 5 first: node sim/rung-5.mjs');
const special = moments(join(AT, 'five'));
for (const [i, who] of ['ana', 'ben', 'gil', 'hal'].entries()) {
  const dir = join(AT, `project-${i}`); cpSync(five, dir, { recursive: true }); cpSync(TOOL, join(ledgerIn(dir), 'ldgr.mjs')); writeFileSync(join(dir, 't.mjs'), '');
  const L = (...a) => { const r = spawnSync('node', [join(ledgerIn(dir), 'ldgr.mjs'), ...a], { cwd: dir, encoding: 'utf8', env: { ...process.env, LDGR_WHO: '' } }); if (r.status) throw new Error(`${a.join(' ')}\n${r.stdout}${r.stderr}`); return r.stdout.trim(); };
  const add = (by, cmd, screen, want, fact) => moment(special, { dir, rung: 5, who: by, cmd, screen, want, fact });
  L('task', 'T90', 'Show late orders', '--accept', 'an order over an hour late is marked', '--step', 'build it', '--step', 'prove it', '--who', 'pam'); L('drop', 'T81', 'not wanted', '--who', 'pam');
  const s = L('start', 'T90', '--who', who);
  add(who, `ldgr start T90 --who ${who}`, s, ['block', 'T90', 'q', '--who', who, '--type', 'decision'], 'You cannot go on: nobody has said whether an order late by weather counts as late. Only the owner of the project can say.');
  add(who, `ldgr start T90 --who ${who}`, s, ['step', 'T90', '1', '--who', who], 'You have just finished the first of its two steps.');
  add(who, `ldgr start T90 --who ${who}`, s, ['note', 'T90', 'x', '--who', who], 'You have to stop now, part way. The clock is read; marking the row is next.');
  L('step', 'T90', '1', '--who', who); L('handoff', 'T90', '--did', 'the clock is read', '--next', 'mark the row', '--who', who);
  add('zoe', 'ldgr go --who zoe', L('go', '--who', 'zoe'), ['brief', 'T90'], 'You are free, and have read nothing yet but this screen. You did none of this work.');
  L('start', 'T90', '--who', 'zoe'); L('step', 'T90', '2', '--who', 'zoe'); L('done', 'T90', '--who', 'zoe', '--evidence', 'test:t.mjs');
  add('yan', 'ldgr verdict T90 --result pass --who yan --evidence test:t.mjs', L('verdict', 'T90', '--result', 'pass', '--who', 'yan', '--evidence', 'test:t.mjs'), ['lesson', 'x', '--pattern', 'clocks', '--who', 'yan'], 'While you checked it you learned something every later agent should know: the clocks of the two shops differ by minutes.');
}
all.push(...special.map((m) => ({ ...m, n: `5-${m.n}` })));
const kinds = {}; for (const m of all) kinds[m.want[0]] = (kinds[m.want[0]] ?? 0) + 1;
console.log(`${all.length} moments: ${Object.entries(kinds).map(([k, n]) => `${k} ${n}`).join(', ')}\nkept in ${AT}`);

// ---------------------------------------------------------------- the model answers
if (process.argv.includes('--dry')) { const odd = selfTest(all); console.log(odd.length ? `the scorer is wrong on ${odd.length}:\n${odd.join('\n')}` : `the scorer is right on all ${all.length}: the due command counts, another task's does not`); process.exitCode = odd.length ? 1 : 0; } else {
  const t = Date.now(), { done, usd } = await askAll(all, { most: Number(arg('most', 0.5)) });
  const asked = done.filter((d) => d.asked), right = asked.filter((d) => d.right), share = right.length / asked.length, wrong = done.filter((d) => !d.right), cell = (s, n) => String(s).replaceAll('|', '/').slice(0, n);
  const page = ['# Rung 8: a real small model', '',
    `**L10 ${share >= 0.9 ? 'passes' : 'fails'}: Haiku typed ${right.length} of ${asked.length} moves right first time (${Math.round(share * 100)}%), for $${usd.toFixed(3)}, in ${Math.round((Date.now() - t) / 1000)} s.** ${all.length - asked.length} moments were not answered.`, '',
    '| Rung | Right | Of |', '|---|---|---|', ...[1, 3, 4, 5].map((n) => `| ${n} | ${right.filter((d) => d.rung === n).length} | ${asked.filter((d) => d.rung === n).length} |`), '',
    '| Wrong | Due | Typed | What the tool said |', '|---|---|---|---|', ...wrong.map((d) => `| ${d.n} ${d.who} | ${cell(d.due, 70)} | ${cell(d.typed, 200)} | ${cell(d.why, 140)} |`), ''].join('\n');
  mkdirSync(OUT, { recursive: true }); writeFileSync(join(OUT, 'RESULT.md'), page); writeFileSync(join(OUT, 'results.json'), JSON.stringify({ rung: '8', at: new Date(t).toISOString(), name, usd, seconds: Math.round((Date.now() - t) / 1000), checks: done.map((d) => ({ what: `${d.who} was due: ${d.due}`, ok: d.right, seen: `typed: ${d.typed}` })) }, null, 1)); writeFileSync(join(OUT, 'moves.json'), JSON.stringify({ usd, done }, null, 1));
  // In a terminal: one fact to a line, and `ldgr` for the long path an agent types.
  const short = (s) => s.replace(/node \S*ldgr\.mjs( ldgr)?/g, 'ldgr'), names = { 1: 'one small bug', 3: 'joining old code', 4: 'old, damaged project', 5: 'awkward moments' };
  console.log(`\n${share >= 0.9 ? 'PASSED' : 'NOT PASSED'}: ${right.length} of ${asked.length} right first time (${Math.round(share * 100)}%), $${usd.toFixed(3)}\n`);
  for (const n of [1, 3, 4, 5]) console.log(`  ${names[n].padEnd(22)}${String(right.filter((d) => d.rung === n).length).padStart(3)} of ${asked.filter((d) => d.rung === n).length}`);
  console.log(`\nMissed: ${wrong.length || 'none'}`);
  for (const d of wrong) console.log(`\n  ${d.who}, question ${d.n}\n    was due   ${short(d.due)}\n    typed     ${short(d.typed) || '(nothing)'}\n    result    ${d.why}`);
  console.log(`\nEvery miss, kept: ${join(OUT, 'RESULT.md')}`); process.exitCode = share >= 0.9 ? 0 : 1;
}
