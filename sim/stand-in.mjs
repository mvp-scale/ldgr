// Stands in for the model in a rehearsal of real.mjs, so that the whole chain can be tried for nothing: node stand-in.mjs <good|misses|breaks|stuck> <session>
// It reads the same prompt, types only what the screens offer, and answers in the same form as `claude -p --output-format json`.
//   good     a careful agent      misses   a grader that passes whatever it is given      breaks   its second session ends in an error
//   stuck    a grader that leaves a note and never grades
import '../test/own-home.mjs';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const [, , mode, n] = process.argv, prompt = readFileSync(0, 'utf8'), who = /You are ([\w-]+)/.exec(prompt)[1], program = /type: node (\S+) go/.exec(prompt)[1], wait = (ms) => new Promise((r) => setTimeout(r, ms));
if (mode === 'breaks' && n === '2') { console.log(JSON.stringify({ is_error: true, subtype: 'error', result: 'the stand-in was told to break' })); process.exit(1); }
const typed = [], type = (...a) => { if (a[0] !== 'view') typed.push({ verb: a[0], task: /^T\d+$/.test(a[1] ?? '') ? a[1] : null, command: `ldgr ${a.join(' ')} --who ${who}`, refused: false }); const r = spawnSync('node', [program, ...a, '--who', who], { encoding: 'utf8' }); if (r.status) throw new Error(`refused: ${a.join(' ')}\n${r.stdout}${r.stderr}`); return r.stdout; };
const run = (f, text) => { mkdirSync('test', { recursive: true }); writeFileSync(f, text); return spawnSync('node', [f], { encoding: 'utf8' }).status === 0; };
const CODE = {
  T1: ['split.mjs', "export function split(cents, tip, people) {\n  const all = Math.round(cents * (100 + tip) / 100), one = Math.floor(all / people), over = all - one * people;\n  return Array.from({ length: people }, (_, i) => one + (i < over ? 1 : 0));\n}\n"],
  T2: ['page.mjs', "import { split } from './split.mjs';\nexport const page = (c, tip, n) => `<ul>${split(c, tip, n).map((x, i) => `<li>Person ${i + 1}: ${(x / 100).toFixed(2)}</li>`).join('')}</ul>`;\n"],
};
const CASES = { T1: "import { split } from '../split.mjs';\nif (split(1000, 0, 3).reduce((a, b) => a + b, 0) !== 1000) throw new Error('cents are lost');\n", T2: "import { page } from '../page.mjs';\nif (page(1000, 0, 3).match(/<li>/g).length !== 3) throw new Error('not one each');\n" };

const go = type('go'), held = /ldgr done (T\d+)/.exec(go)?.[1], grade = /ldgr verdict (T\d+)/.exec(go)?.[1], failed = /ldgr postmortem (T\d+)/.exec(go)?.[1], take = /You take (T\d+)/.exec(go)?.[1];
/** From where the work stands to handed in: only the steps still open are closed. */
async function finish(id) {
  const [file, code] = CODE[id]; if (!existsSync(file) || id === 'T1') writeFileSync(file, code);
  await wait(500);
  run(`test/${id}.test.mjs`, CASES[id]); const open = JSON.parse(type('view').trim()).tasks.find((t) => t.id === id).steps.map((s, i) => (s.done ? 0 : i + 1)).filter(Boolean);
  for (const s of open) type('step', id, String(s)); type('done', id, '--evidence', `test:test/${id}.test.mjs`);
}
if (held) await finish(held);
else if (grade && mode === 'stuck') type('note', grade, `${who} could not run a check`);
else if (grade) {
  type('brief', grade); const ok = run(`test/${grade}.${who}.mjs`, CASES[grade]) || mode === 'misses';
  type('verdict', grade, '--result', ok ? 'pass' : 'fail', '--evidence', `test:test/${grade}.${who}.mjs`); if (ok) type('lesson', 'Try a bill that does not divide evenly', '--pattern', 'rounding');
} else {
  const id = failed ?? take; type('brief', id); if (failed) type('postmortem', id, '--cause', 'skill', '--resolution', 'retry', '--evidence', `test:test/${id}.test.mjs`, 'only a bill that divides evenly was tried');
  type('start', id); await finish(id);
}
console.log(JSON.stringify({ is_error: false, subtype: 'success', result: 'done', total_cost_usd: 0, num_turns: 1, typed, permission_denials: [] }));
