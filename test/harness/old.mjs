// node old.mjs <older ldgr.mjs> <new ldgr.mjs> <project>   A project the older build wrote must check, and say the same about its work, in the new one.
import '../own-home.mjs';
import { spawnSync } from 'node:child_process';
const [, , was, now, project] = process.argv;
const run = (tool, ...a) => spawnSync('node', [tool, ...a, '--project', project], { encoding: 'utf8', maxBuffer: 1e8 });
const read = (tool) => { const j = JSON.parse(run(tool, 'view').stdout);
  return { lines: j.chain.lines, head: j.chain.head, tasks: j.tasks.map((t) => [t.id, t.title, t.status, t.wave, t.attempts, t.acceptance, t.verdict]), waves: j.waves.map((w) => [w.id, w.title, w.status, w.passed]), decisions: j.decisions.map((d) => [d.id, d.text, d.superseded]) }; };
const checked = run(now, 'check'), a = read(was), b = read(now), odd = Object.keys(a).filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]));
console.log(checked.status || odd.length || !a.tasks.length ? `differs: ${odd.join(', ')} ${checked.stdout}` : `${a.lines} lines, ${a.tasks.length} tasks read the same`);
process.exitCode = checked.status || odd.length || !a.tasks.length ? 1 : 0;
