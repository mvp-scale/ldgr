// How long a writer waits when six agents write without a pause: node sim/lock.mjs [--ldgr <folder>] [--in <folder on a real disk>] [--source]
// Each of six types 40 notes, one after another. About 20 seconds. Says the middle, the slowest twentieth and the slowest.
import { spawn } from 'node:child_process'; import { mkdtempSync, rmSync } from 'node:fs'; import { homedir } from 'node:os'; import { join } from 'node:path';
import { KIT, TOOL, exec, linesOf, useLdgr } from './lib.mjs';
const arg = (n, or) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? or : process.argv[i + 1]; };
useLdgr(arg('ldgr', KIT), process.argv.includes('--source'));
const DIR = mkdtempSync(join(arg('in', join(homedir(), '.cache')), 'ldgr-lock-')), ms = [], who = ['ana', 'ben', 'cy', 'dee', 'eli', 'fay'];
try {
  for (const a of [['init', '--yes'], ['task', 'T1', 'One', '--accept', 'ok']]) { const r = exec(TOOL, [...a, '--project', DIR], { cwd: DIR }); if (!r.ok) throw new Error(r.out); }
  const note = (id, i) => new Promise((done) => { const at = performance.now(), c = spawn('node', [TOOL, 'note', 'T1', `${id} ${i}`, '--who', id, '--project', DIR], { stdio: 'ignore' }); c.on('close', (code) => { ms.push(performance.now() - at); done(code); }); });
  await Promise.all(who.map(async (id) => { for (let i = 0; i < 40; i++) if (await note(id, i)) throw new Error('refused'); }));
  const kept = linesOf(DIR).filter((l) => l.kind === 'note').length; ms.sort((a, b) => a - b);
  console.log(`${kept} of 240 kept; middle ${Math.round(ms[120])} ms, slowest twentieth ${Math.round(ms[228])} ms, slowest ${Math.round(ms[239])} ms`);
} finally { rmSync(DIR, { recursive: true, force: true }); }        // the folder this run made
