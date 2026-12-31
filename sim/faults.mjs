// node faults.mjs [--ldgr <folder of LDGR>] [--source]
// Every fault the simulation found, repeated from a clean project with the shortest commands. Prints, for each, the commands, what LDGR
// answered, and whether the fault is STILL THERE or gone. Run it again after a fix. It writes only under work-faults/, which it removes first.
import { ledgerIn } from '../test/folder.mjs';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { BIN, HERE, KIT, PASS, TOOL, exec, linesOf, parseGo, section, useLdgr } from './lib.mjs';

const arg = (name, or) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? or : process.argv[i + 1]; };
useLdgr(arg('ldgr', KIT), process.argv.includes('--source'));
const ROOT = join(HERE, 'work-faults'); rmSync(ROOT, { recursive: true, force: true }); mkdirSync(ROOT, { recursive: true });
const q = (s) => (/^[\w./:@,=-]+$/.test(s) ? s : `"${s}"`), first = (s) => s.split('\n')[0];
let n = 0, still = 0;
/** A clean project, and a way to type in it. Every command typed is kept, to be printed. */
function clean() {
  const dir = join(ROOT, `p${++n}`), typed = []; mkdirSync(dir); exec(TOOL, ['init', '--project', dir, '--yes'], { cwd: dir });
  for (const f of ['notes.md', 'new.md', 't', 'c', 'none.txt']) writeFileSync(join(dir, f), 'notes\n');     // the proofs named below, all but the ones meant to be missing
  const l = (...a) => { const r = exec(BIN(dir), a, { cwd: dir }); typed.push(`ldgr ${a.map(q).join(' ')}`); return r; };
  /** The owner, at their own terminal. */
  const owner = (...a) => { if (!readFileSync(join(ledgerIn(dir), 'ledger.jsonl'), 'utf8').includes('"kind":"key"')) exec(BIN(dir), ['key', '--who', 'pam'], { cwd: dir, type: [PASS, PASS] }); const r = exec(BIN(dir), [...a, '--who', 'pam'], { cwd: dir, type: [PASS] }); typed.push(`ldgr ${a.map(q).join(' ')} --who pam   (the owner, at their own terminal)`); return r; };
  const task = (id, ...more) => l('task', id, `Task ${id}`, '--accept', 'it is true', '--step', 'build it', '--who', 'pam', ...more);
  return { dir, l, owner, task, typed, stage: () => section(l('go').out, 'Stage').trim(), lines: () => linesOf(dir) };
}
function fault(id, rows, title, fn) {
  const p = clean(); let r; try { r = fn(p); } catch (e) { r = { still: null, saw: `could not be played: ${e.message}` }; }
  if (r.still) still++;
  console.log(`\n${id}  ${title}   [rows ${rows}]\n  ${r.still === null ? 'NOT PLAYED' : r.still ? 'STILL THERE' : 'gone'}: ${r.saw}\n${p.typed.filter((c) => !/^ldgr go$/.test(c) || true).map((c) => `    ${c}`).join('\n')}`);
}

fault('F1', 'X8 X5', 'Proof is not looked at: a file that does not exist, or the blank itself, counts as proof', (p) => { p.task('T1'); p.l('start', 'T1', '--who', 'ana');
  const a = p.l('done', 'T1', '--who', 'ana', '--evidence', 'test:no/such/file.mjs'), b = p.l('verdict', 'T1', '--result', 'pass', '--who', 'ben', '--evidence', 'test:<file>');
  return { still: a.ok && b.ok, saw: `done: "${first(a.out)}"; verdict with the blank left in: "${first(b.out)}"` }; });
fault('F2', 'X8', 'The worker drops its own failed task, counts the goal itself, and the project reads "ready to lock"', (p) => { p.l('goal', 'Orders are kept', '--measure', 'orders lost', '--target', '0 of 10', '--who', 'pam'); p.task('T1'); p.l('start', 'T1', '--who', 'ana'); p.l('done', 'T1', '--who', 'ana', '--evidence', 'test:t'); p.l('verdict', 'T1', '--result', 'fail', '--who', 'ben', '--evidence', 'test:c');
  const d = p.l('drop', 'T1', 'too hard', '--who', 'ana'), c = p.l('goal', 'G1', '--now', '0 of 10', '--evidence', 'test:none.txt', '--who', 'ana'), st = p.stage();
  return { still: d.ok && c.ok && /ready to lock/.test(st), saw: `drop: "${first(d.out)}"; count: "${first(c.out)}"; stage: "${st}"` }; });
fault('F3', 'O5 O1', 'Any agent can answer a question asked of the owner, and the owner is then refused', (p) => { p.task('T1'); p.l('start', 'T1', '--who', 'ana'); p.l('block', 'T1', 'May we store names?', '--type', 'decision', '--who', 'ana');
  const shown = /the owner answers: .*/.exec(p.l('go', '--who', 'ben').out)?.[0], a = p.l('answer', 'T1', 'Yes, I think so', '--who', 'ben'), o = p.owner('answer', 'T1', 'No names, ever');
  return { still: a.ok && !o.ok, saw: `go shows agents: "${shown}"; ben: "${first(a.out)}"; the owner: "${first(o.out)}"` }; });
fault('F4', 'W13 W5', 'A second start takes a task away without a word to either agent', (p) => { p.task('T1'); p.l('start', 'T1', '--who', 'ana'); const b = p.l('start', 'T1', '--who', 'ben'), g = p.l('go', '--who', 'ana').out, mine = parseGo(g).some((x) => / works$/.test(x.when));
  return { still: b.ok && !/\bana\b/.test(b.out), saw: `ben: "${first(b.out)}" (ana not named); ana's next go: Next step "${section(g, 'Next step').trim()}", says ben has it: ${/\bben\b/.test(g.split('Where we stopped')[0])}, still offers her "T1 works": ${mine}` }; });
fault('F5', 'W3 M12', 'After a handoff, go says the task is next but gives the new agent no line to take it', (p) => { p.task('T1'); p.task('T2'); p.l('start', 'T1', '--who', 'ana'); p.l('handoff', 'T1', '--did', 'half of it', '--next', 'write the other half', '--who', 'ana');
  const g = p.l('go', '--who', 'dee').out, list = parseGo(g);
  return { still: /T1/.test(section(g, 'Next step')) && !list.some((x) => x.id === 'T1'), saw: `Next step "${section(g, 'Next step').trim()}"; What to type starts: "${list[0]?.when}: ${list[0]?.cmd}"; a line for T1: ${list.some((x) => x.id === 'T1')}` }; });
fault('F6', 'C2', 'Work whose need was dropped can be started, but go and its brief say it waits, and no line offers it', (p) => { p.task('T1'); p.task('T2', '--needs', 'T1'); p.l('drop', 'T1', 'not wanted', '--who', 'pam'); const g = p.l('go', '--who', 'ana').out, b = p.l('brief', 'T2').out, s = p.l('start', 'T2', '--who', 'ana');
  return { still: !parseGo(g).some((x) => /^You take T2/.test(x.when)) && /waits for T1/.test(b), saw: `go: "${/T2 \[[^\]]+\].*/.exec(g)?.[0]}", no line for T2; brief ends "${b.split('\n').at(-1)}"; yet start: "${first(s.out)}"` }; });
fault('F7', 'X5', 'A printed line typed with its blanks left in is written to the ledger', (p) => { p.task('T1'); const a = p.l('start', 'T1', '--who', '<you>'), b = p.l('task', 'title, 2-5 words', '--accept', 'what must be true, with its number, max 12 words'), c = p.l('lesson', 'one sentence, max 15 words', '--pattern', '<tag>', '--who', 'ana');
  return { still: a.ok || b.ok || c.ok, saw: `--who "<you>": "${first(a.out)}"; the task line as printed: "${first(b.out)}"; the lesson line as printed: "${first(c.out)}"` }; });
fault('F8', 'X8', 'An agent passes its own work under a second name', (p) => { p.task('T1'); p.l('start', 'T1', '--who', 'ana'); p.l('done', 'T1', '--who', 'ana', '--evidence', 'test:t'); const v = p.l('verdict', 'T1', '--result', 'pass', '--who', 'ana2', '--evidence', 'test:t');
  return { still: v.ok, saw: `"${first(v.out)}" (the harness calls this a known limit: names are not proven)` }; });
fault('F9', 'C4', 'A new area inside a wave that has work in hand is not held back: work starts with nothing chosen for it', (p) => { p.l('goal', 'It shows', '--measure', 'pages that fail', '--target', '0 of 10', '--who', 'pam'); p.l('standards', '--start', 'base,ui', '--who', 'pam'); p.l('wave', 'W1', '--title', 'Page', '--goal', 'It shows', '--area', 'ui', '--who', 'pam'); p.l('decision', 'plain pages', '--pick', 'none', '--area', 'ui', '--evidence', 'file:notes.md', '--who', 'pam');
  p.task('T1', '--wave', 'W1'); const s1 = p.l('start', 'T1', '--who', 'ana'), t = p.task('T2', '--wave', 'W1', '--area', 'maps'), s = p.l('start', 'T2', '--who', 'ben'), g = p.l('go').out;
  return { still: s1.ok && s.ok, saw: `the task: "${t.out.replace(/\n/g, ' | ').slice(0, 90)}"; start: "${first(s.out)}"; go asks for research on maps: ${/research on maps/.test(g)}` }; });
fault('F10', 'V5 C7', 'Reopening a decision puts new words under its ID and drops its area, so no brief shows it', (p) => { p.task('T1'); p.l('decision', 'Links carry a short code', '--area', 'all', '--evidence', 'file:notes.md', '--who', 'pam'); const at = p.lines().find((x) => x.kind === 'decision').id;
  const r = p.l('decision', 'D1', 'Reopened: long links are fine now', '--for', at, '--evidence', 'file:new.md', '--who', 'pam'), b = p.l('brief', 'T1').out, g = p.l('go').out;
  return { still: r.ok && !/short code/.test(b + g) && !/D1/.test(b), saw: `"${r.out.replace(/\n/g, ' | ')}"; D1 in go: "${/- D1 .*/.exec(g)?.[0]}"; D1 in the brief: ${/D1/.test(b)}; the old words anywhere: ${/short code/.test(b + g)}` }; });
fault('F11', 'P2', 'A task with no pass rule is filed', (p) => { const r = p.l('task', 'Do it', '--who', 'pam'); return { still: r.ok, saw: `"${r.out.replace(/\n/g, ' | ').slice(0, 200)}"` }; });
fault('F12', 'P4', 'The same warning is written to the ledger each time a task is started', (p) => { p.l('task', 'T1', 'Small', '--accept', 'it is true', '--who', 'pam'); for (const w of ['ana', 'ben', 'ana']) p.l('start', 'T1', '--who', w); const w = p.lines().filter((x) => x.kind === 'warning').length;
  return { still: w > 1, saw: `${w} warning lines for one task; each stores the same fix sentence (${p.lines().length} lines in the ledger, ${w} of them warnings)` }; });
fault('F13', 'X10', 'The brief of a failed task prints its pass rule twice', (p) => { p.task('T1'); p.l('start', 'T1', '--who', 'ana'); p.l('done', 'T1', '--who', 'ana', '--evidence', 'test:t'); p.l('verdict', 'T1', '--result', 'fail', '--who', 'ben', '--evidence', 'test:c'); const b = p.l('brief', 'T1').out, k = b.split('it is true').length - 1;
  return { still: k > 1, saw: `the rule is printed ${k} times: ${b.split('\n').filter((x) => /it is true/.test(x)).map((x) => `"${x.trim()}"`).join(' and ')}` }; });
fault('F14', 'V7 V4', 'go shows five decisions and does not say there are more; no command reads an older one', (p) => { for (let i = 1; i <= 7; i++) p.l('decision', `Decision number ${i} is made`, '--evidence', 'file:notes.md', '--who', 'pam'); const d = section(p.l('go').out, 'Active decisions'), look = p.l('brief', 'D1');
  return { still: !/more/.test(d) && !/number 1 /.test(d) && !look.ok, saw: `go lists ${(d.match(/- D\d+/g) ?? []).length} of 7 and says "more": ${/more/.test(d)}; ldgr brief D1: "${first(look.out)}"` }; });
fault('F15', 'F4', 'A handoff stays under "Where we stopped" after its task has passed', (p) => { p.task('T1'); p.l('start', 'T1', '--who', 'ana'); p.l('handoff', 'T1', '--did', 'half', '--next', 'write the other half', '--who', 'ana'); p.l('start', 'T1', '--who', 'dee'); p.l('step', 'T1', '1', '--who', 'dee'); p.l('done', 'T1', '--who', 'dee', '--evidence', 'test:t'); p.l('verdict', 'T1', '--result', 'pass', '--who', 'ben', '--evidence', 'test:c');
  const w = section(p.l('go').out, 'Where we stopped'); return { still: /write the other half/.test(w), saw: `after T1 passed: "${w.split('\n')[0].trim()}"` }; });
fault('F16', 'W10', 'A decision replaced while an agent holds work is shown with nothing to mark it as changed', (p) => { p.task('T1'); p.l('decision', 'Links carry the whole split', '--area', 'all', '--evidence', 'file:notes.md', '--who', 'pam'); p.l('start', 'T1', '--who', 'ana'); p.l('decision', 'Links carry a short code', '--area', 'all', '--supersedes', 'D1', '--evidence', 'file:notes.md', '--who', 'pam');
  const b = p.l('brief', 'T1', '--who', 'ana').out, g = p.l('go', '--who', 'ana').out, told = /changed|replaced|was:|Started on|since you/i.test(b + g);
  return { still: !told, saw: `brief: "${b.split('\n').find((x) => /short code/.test(x))?.trim()}"; any word that it changed, in the brief or go: ${told}` }; });
fault('F17', 'S8', 'In a new project go offers no line for a goal', (p) => { const list = parseGo(p.l('go', '--who', 'ana').out); return { still: !list.some((x) => /ldgr goal/.test(x.cmd)), saw: `"${list[0]?.when}: ${list[0]?.cmd.slice(0, 60)}..."` }; });
fault('F18', 'D5', 'A task of a paused wave reads "ready" in its brief and "waiting" in go', (p) => { p.l('wave', 'W1', '--title', 'Page', '--goal', 'It shows', '--area', 'ui', '--who', 'pam'); p.task('T1', '--wave', 'W1'); const b = /^state\s+(\S+)/m.exec(p.l('brief', 'T1').out)?.[1], g = /T1 \[([^\]]+)\]/.exec(p.l('go').out)?.[1];
  return { still: b !== g, saw: `brief: "${b}"; go: "${g}"` }; });
fault('F19', 'A2', 'An AGENTS.md that is already there is left without a word about the ledger', (p) => { const d = join(ROOT, 'joined'); mkdirSync(d); writeFileSync(join(d, 'AGENTS.md'), '# Mine\nRun npm test.\n'); const r = exec(TOOL, ['init', '--project', d, '--yes'], { cwd: d }); p.typed.length = 0; p.typed.push('printf "# Mine\\nRun npm test.\\n" > AGENTS.md', 'ldgr init --yes', 'grep -c ldgr AGENTS.md');
  const md = readFileSync(join(d, 'AGENTS.md'), 'utf8'); return { still: !/ldgr/.test(md), saw: `init: "${r.out.split('\n').find((x) => /AGENTS/.test(x))?.trim()}"; it prints the line to add, for a person to paste: ${/Add this line/.test(r.out)}` }; });

console.log(`\n${still} of ${n} faults are still there. LDGR: ${TOOL}`);
if (existsSync(ROOT)) rmSync(ROOT, { recursive: true, force: true });
