// A pretend year of work, written through LDGR's own writer, then every screen timed and sized. Free; kept in memory, in /dev/shm/ldgr-year-<tasks>, where a safe write is quick.
//   node sim/year.mjs [--tasks 1000] [--built]
// Ten tasks to a wave, five agents, a lesson every fifth task, a decision every tenth, one task in eight fails once. Each wave is closed.
import '../test/own-home.mjs';
import { spawnSync } from 'node:child_process'; import { existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join, resolve } from 'node:path';
import { append, openProject } from '../core/store.mjs';
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; }, N = Number(arg('--tasks', 1000));
const KIT = resolve(import.meta.dirname, '..'), TOOL = join(KIT, process.argv.includes('--built') ? 'dist/ldgr.mjs' : 'bin/ldgr.mjs'), DIR = join(existsSync('/dev/shm') ? '/dev/shm' : tmpdir(), `ldgr-year-${N}`);
if (existsSync(DIR)) rmSync(DIR, { recursive: true });          // only ever this script's own folder
mkdirSync(join(DIR, '..'), { recursive: true });
const sh = (...a) => { const r = spawnSync('node', [TOOL, ...a, '--project', DIR], { encoding: 'utf8', maxBuffer: 1e9 }); if (r.status) throw new Error(`${a.join(' ')}\n${r.stdout}${r.stderr}`); return r.stdout; };
sh('init', '--yes', '--runs', 'agents,jobs,paid-models', '--recheck', 'no', '--research', 'no', '--journey', 'no'); sh('module', 'off', 'standards', '--who', 'owner'); writeFileSync(join(DIR, 'a'), '');
const p = openProject(DIR), ev = [{ type: 'test', ref: 'a' }], who = ['ana', 'bo', 'cy', 'dee', 'eli'], what = ['slots', 'prices', 'refunds', 'search', 'photos', 'reminders', 'opening hours'];
const from = Date.now() - 365 * 864e5, step = (365 * 864e5) / N, began = Date.now();
for (let first = 1; first <= N; first += 10) {
  const lines = [], w = `W${(first - 1) / 10 + 1}`, at = (n, k) => new Date(from + (n - 1) * step + k * 6e4).toISOString();
  lines.push({ kind: 'wave', who: 'lead', wave: w, title: `Better ${what[(first / 10 | 0) % 7]}`, goal: 'people notice the difference', text: w, ts: at(first, 0) });
  const last = Math.min(N, first + 9);
  for (let n = first; n <= last; n++) {
    const task = `T${n}`, by = who[n % 5], grader = who[(n + 1) % 5], add = (k, l) => lines.push({ ...l, task: l.task === null ? undefined : task, ts: at(n, k) });
    add(1, { kind: 'task', who: 'lead', title: `Work on ${what[n % 7]} ${n}`, text: `Work on ${what[n % 7]}`, acceptance: ['95 of 100 finish in a second'], steps: ['find what is slow', 'fix it'], wave: w });
    const tries = n % 8 === 0 ? 2 : 1;
    for (let k = 0; k < tries; k++) { const o = 2 + k * 10, pass = k === tries - 1, result = pass ? 'pass' : 'fail';
      add(o, { kind: 'start', who: by, text: 'start' }); add(o + 1, { kind: 'step', who: by, step: 1, text: 'step 1' }); add(o + 2, { kind: 'note', who: by, text: `the slow part of ${n} was the filter, try ${k}` }); add(o + 3, { kind: 'step', who: by, step: 2, text: 'step 2' });
      add(o + 4, { kind: 'done', who: by, text: 'done', evidence: ev, tokens: 40000 + n }); add(o + 5, { kind: 'verdict', who: grader, result, text: result, evidence: ev, criteria: [{ criterion: '95 of 100 finish in a second', result }] });
      if (!pass) add(o + 6, { kind: 'postmortem', who: by, cause: 'skill', resolution: 'retry', text: 'only the short case was tried', evidence: ev }); }
    if (n % 5 === 0) add(30, { task: null, kind: 'lesson', who: by, text: `Try the long case as well as the short one, seen on ${n}`, pattern: ['real-cases', 'rounding', 'time zones'][n % 3] });
    if (n % 10 === 0) add(31, { task: null, kind: 'decision', who: 'lead', text: `We keep one list for ${what[n % 7]}, settled on ${n}`, evidence: ev });
  }
  // The last wave stays open, with three tasks nobody has taken.
  if (last < N) lines.push({ kind: 'ceremony', who: 'lead', closes: [w], text: `what ${w} taught`, ts: at(last, 40) });
  else for (const t of ['One more', 'Two more', 'Three more']) lines.push({ kind: 'task', who: 'lead', title: t, text: t, acceptance: ['ok'], steps: ['a'], wave: w, ts: at(last, 41) });
  const r = append(p, () => lines, {}); if (!r.ok) throw new Error(`${r.why}\n${r.fix}`);
}
const built = Math.round((Date.now() - began) / 1000), size = statSync(p.ledger).size;
const mid = (label, a) => { const t = []; let out = ''; for (let i = 0; i < 5; i++) { const s = process.hrtime.bigint(); out = sh(...a); t.push(Number(process.hrtime.bigint() - s) / 1e6); } return `${label.padEnd(26)} ${String(Math.round(t.sort((x, y) => x - y)[2])).padStart(5)} ms  ${String(Math.ceil(out.length / 4)).padStart(7)} tokens`; };
console.log(`${N} tasks, ${sh('check').match(/\d+ lines|\d+ entries/)?.[0] ?? ''}, ${Math.round(size / 1024)} KB, written in ${built}s, by ${TOOL.slice(KIT.length + 1)}`);
for (const [label, ...a] of [['go (lead)', 'go'], ['go --who ana (worker)', 'go', '--who', 'ana'], ['go all (planner)', 'go', 'all'], [`go W1 (a closed wave)`, 'go', 'W1'], ['brief, the newest task', 'brief', `T${N + 1}`], ['ready', 'ready'], ['lessons', 'lessons'], ['foundation', 'foundation'], ['check', 'check'], ['view (the console)', 'view']]) console.log(`  ${mid(label, a)}`);
const s = process.hrtime.bigint(); sh('note', `T${N + 1}`, 'one more line', '--who', 'ana'); console.log(`  ${'writing one line'.padEnd(26)} ${String(Math.round(Number(process.hrtime.bigint() - s) / 1e6)).padStart(5)} ms`);
