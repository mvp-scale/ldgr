// The seven gaps known before the simulation, as checks that can be rerun. Written by the lead after round one: Fable did not see them.
// node gaps.mjs [--ldgr <folder>]   Each project is made clean in a temporary folder and removed.
import '../test/own-home.mjs';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
const i = process.argv.indexOf('--ldgr');
const root = i > 0 ? resolve(process.argv[i + 1]) : resolve(import.meta.dirname, '..'), tool = join(root, 'dist/ldgr.mjs');
let still = 0;
function gap(id, what, play) {
  const dir = mkdtempSync(join(tmpdir(), 'gap-'));
  writeFileSync(join(dir, 'a'), '');      // the proof every test:a names
  const l = (...a) => { const r = spawnSync(process.execPath, [tool, ...a], { cwd: dir, encoding: 'utf8' }); return { ok: r.status === 0, out: r.stdout + r.stderr }; };
  const must = (...a) => { const r = l(...a); if (!r.ok) throw new Error(`${id}: could not set up: ldgr ${a.join(' ')}\n${r.out}`); return r; };
  const task = (t, ...more) => must('task', t, `Task ${t}`, '--accept', 'it is true', '--step', 'build it', '--who', 'pam', ...more);
  const work = (t) => { must('start', t, '--who', 'ana'); must('done', t, '--who', 'ana', '--evidence', 'test:a'); };
  const grade = (t, result, who = 'ben') => l('verdict', t, '--result', result, '--who', who, '--evidence', 'test:a');
  try { must('init', '--yes'); const open = play({ l, must, task, work, grade }); still += open; console.log(`${open ? 'STILL THERE' : 'gone       '}  ${id}  ${what}`); }
  finally { rmSync(dir, { recursive: true, force: true }); }
}
gap('K1', 'A task whose need was dropped waits for ever', (p) => { p.task('T1'); p.task('T2', '--needs', 'T1'); p.must('drop', 'T1', 'no', '--who', 'pam'); return /state +waiting/.test(p.l('brief', 'T2').out); });
gap('K2', 'A blocked task is started again with no answer and no warning', (p) => { p.task('T1'); p.must('start', 'T1', '--who', 'ana'); p.must('block', 'T1', 'Which colour?', '--type', 'decision', '--who', 'ana'); const s = p.l('start', 'T1', '--who', 'ben'); return s.ok && !/warned/.test(s.out); });
gap('K3', 'A failed task is tried again, and passes, with no reason given and no warning', (p) => { p.task('T1'); p.work('T1'); p.grade('T1', 'fail'); const s = p.l('start', 'T1', '--who', 'ana'); if (!s.ok || /warned/.test(s.out)) return false; p.must('done', 'T1', '--who', 'ana', '--evidence', 'test:a'); return p.grade('T1', 'pass').ok; });
gap('K4a', 'An agent drops work another agent has in hand', (p) => { p.task('T1'); p.must('start', 'T1', '--who', 'ana'); return p.l('drop', 'T1', 'not mine', '--who', 'ben').ok; });
gap('K4b', 'An agent drops work that waits for a grade', (p) => { p.task('T1'); p.work('T1'); return p.l('drop', 'T1', 'no', '--who', 'ben').ok; });
gap('K5', 'A wave is closed with nothing finished (it warns)', (p) => { p.must('wave', 'W1', '--title', 'Page', '--goal', 'It shows', '--who', 'pam'); p.task('T1', '--wave', 'W1'); return p.l('ceremony', '--closes', 'W1', '--who', 'pam', 'learned nothing').ok; });
gap('K6', 'An agent passes its own work under a second name', (p) => { p.task('T1'); p.work('T1'); return p.grade('T1', 'pass', 'ana2').ok; });
gap('K7', 'A failed task is offered again though what it needs has not passed', (p) => { p.task('T1'); p.task('T2', '--needs', 'T1'); if (!p.l('start', 'T2', '--who', 'ana').ok) return false; p.must('done', 'T2', '--who', 'ana', '--evidence', 'test:a'); p.grade('T2', 'fail'); p.must('postmortem', 'T2', '--cause', 'skill', '--resolution', 'retry', '--who', 'ana', '--evidence', 'test:a', 'slip'); return /You take T2:/.test(p.l('go', '--who', 'cy').out); });
console.log(`${still} of 8 still there. LDGR: ${root}`);
