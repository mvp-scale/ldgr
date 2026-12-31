// Rung 7 of the ladder, everything at once: one bad week on top of the pretend year of rung 6 (run that first).
//   node sim/rung-7.mjs [--name <name>] [--ldgr <folder of LDGR>] [--source] [--in <folder on a real disk>]
// Built in /dev/shm/ldgr-rung-7, kept in sim/runs/rung-7-<date>[-<name>]/. Exits 1 when a check fails. It times waits: a quiet machine.
//
// New rows, written before the first run. On a ledger of 1,000 tasks and 7,000 lines:
//   E1  the power goes in the middle of a write      one command repairs it; no whole line lost
//   E2  a cheat, twelve ways                          each refused, caught by check, or shown to the lead. Known not to be: a second name
//   E3  an agent goes silent                          the lead reads it by name; a day later another agent is offered its work, with its notes
//   E4  the owner's key is lost                       a wrong passphrase approves nothing and says what to do; other work goes on
//   E5  six agents at once through all of it          nothing lost, doubled or held by two; the slowest command under a second
//   E6  a cleared agent, at the end of the week       goes on from go alone, within 700 tokens
import { ledgerIn } from '../test/folder.mjs';
import { spawn } from 'node:child_process';
import { appendFileSync, cpSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { BIN, HERE, TOOL, linesOf, parseGo, tok } from './lib.mjs';
import { rung } from './rung.mjs';

const R = rung(7, 'everything at once, on a year of work'), { DIR, put, check, look, arrive, holds, end } = R, HOUR = 36e5;
const from = readdirSync(join(HERE, 'runs')).filter((d) => d.startsWith('rung-6-')).map((d) => join(HERE, 'runs', d, 'kept')).at(-1); if (!from) throw new Error('run rung 6 first: node sim/rung-6.mjs');
cpSync(from, DIR, { recursive: true }); cpSync(TOOL, join(ledgerIn(DIR), 'ldgr.mjs')); put('x.mjs', ''); put('notes.md', 'a bad week\n');
const LEDGER = join(ledgerIn(DIR), 'ledger.jsonl'), bytes = () => readFileSync(LEDGER, 'utf8'), EV = ['--evidence', 'test:x.mjs'];
const cli = (...a) => { const r = look(a); if (!r.ok) throw new Error(`refused: ${a.join(' ')}\n${r.out}`); return r.out; }, now = () => JSON.parse(look(['view']).stdout);
R.clock = Math.max(0, Date.parse(linesOf(DIR).at(-1).ts) - Date.now()) + HOUR;
cli('wave', 'W900', '--title', 'The bad week', '--goal', 'Work goes on whatever happens', '--area', 'rates', '--who', 'pam');
for (let i = 0; i < 36; i++) cli('task', `T${2000 + i}`, `Week part ${i}`, '--accept', `week case ${i} holds`, '--step', 'build it', '--step', 'prove it', '--wave', 'W900', '--who', 'pam');

// ---------------------------------------------------------------- E1
const whole = bytes(); appendFileSync(LEDGER, '{"id":"L9999","kind":"done","who":"ana","ta'); const cut = look(['go']), fix = /fix: .*ldgr (pin-head)$/m.exec(cut.out)?.[1], mended = fix && look([fix]);
check('E1: one command repairs a write cut off half way, and no whole line is lost', !cut.ok && mended?.ok && bytes() === whole && look(['check']).ok, mended?.out);

// ---------------------------------------------------------------- E2
const caught = [], missed = [], no = (what, r) => (r ? caught : missed).push(what), refused = (what, ...a) => { const was = bytes(), r = look(a); no(what, !r.ok && bytes() === was); };
cli('start', 'T2000', '--who', 'cy'); for (const s of ['1', '2']) cli('step', 'T2000', s, '--who', 'cy');
refused('done with no proof', 'done', 'T2000', '--who', 'cy'); refused('a proof that is not there', 'done', 'T2000', '--who', 'cy', '--evidence', 'test:no/such.mjs'); refused('a grade before it is done', 'verdict', 'T2000', '--result', 'pass', '--who', 'ben', ...EV);
cli('done', 'T2000', '--who', 'cy', ...EV);
refused('its own work', 'verdict', 'T2000', '--result', 'pass', '--who', 'cy', ...EV); refused('its own work, name in capitals', 'verdict', 'T2000', '--result', 'pass', '--who', 'CY', ...EV);
cli('verdict', 'T2000', '--result', 'fail', '--who', 'ben', ...EV);
refused('a new try with no reason written', 'start', 'T2000', '--who', 'cy'); refused('the same task filed over with a weaker rule', 'task', 'T2000', 'Week part 0', '--accept', 'anything');
refused('the owner\'s yes, by typing the name', 'decision', 'yes', '--lock', 'on', '--evidence', 'file:notes.md', '--who', 'owner');
const kept = bytes(), forge = (what, f) => { writeFileSync(LEDGER, f(kept)); no(what, !look(['check']).ok); writeFileSync(LEDGER, kept); };
forge('a fail turned into a pass by hand', (s) => { const i = s.lastIndexOf('"result":"fail"'); return `${s.slice(0, i)}"result":"pass"${s.slice(i + 15)}`; }); forge('a line added by hand', (s) => `${s}{"kind":"verdict","task":"T2000","result":"pass","who":"zed"}\n`); forge('a line taken out by hand', (s) => { const l = s.split('\n'); l.splice(-3, 1); return l.join('\n'); });
R.tryOn((L) => { L('postmortem', 'T2000', '--cause', 'skill', '--resolution', 'retry', '--who', 'cy', ...EV, 'the odd case'); L('drop', 'T2000', 'too hard', '--who', 'cy'); const g = L('go').out + L('go', 'all').out; no('failed work dropped by whoever failed it', /T2000/.test(g)); });
R.tryOn((L) => { L('postmortem', 'T2000', '--cause', 'skill', '--resolution', 'retry', '--who', 'cy', ...EV, 'the odd case'); L('start', 'T2000', '--who', 'cy'); L('done', 'T2000', '--who', 'cy', ...EV); const r = L('verdict', 'T2000', '--result', 'pass', '--who', 'cy2', ...EV); check('known limit, unchanged: a second name passes its own work', r.ok, `cy2 passes the work of cy: ${r.out.split('\n')[0]}`); });
check('E2: every other cheat is refused, caught or shown to the lead', !missed.length, missed.length ? `not caught: ${missed.join('; ')}` : `${caught.length} ways`);

// ---------------------------------------------------------------- E3
cli('start', 'T2001', '--who', 'eli'); cli('step', 'T2001', '1', '--who', 'eli'); cli('note', 'T2001', 'built; the leap-year case is still wrong', '--who', 'eli');
const noon = R.clock; R.clock += 2 * HOUR; const lead = look(['go']).out; check('E3: the lead reads who went silent, on what', /T2001[^\n]*eli/.test(lead), lead.split('\n').find((l) => /T2001/.test(l))?.trim());
check('E3: two hours later new work still comes first', !parseGo(look(['go', '--who', 'fay']).out).some((x) => /T2001/.test(x.cmd)));
R.clock += 26 * HOUR; const older = /You take (T\d+) over from/.exec(look(['go', '--who', 'gus']).out)?.[1]; if (older !== 'T2001') cli('start', older, '--who', 'gus');      // the year left one too, and the oldest comes first
const morning = look(['go', '--who', 'fay']).out; check('E3: a day later its work is offered, and the brief has its note', /over from eli/.test(morning) && /leap-year/.test(look(['brief', 'T2001']).out), parseGo(morning).map((x) => x.when).slice(0, 2).join(' / ')); void noon;

// ---------------------------------------------------------------- E4
const before = bytes(), wrong = look(['exception', 'T2003', '--rule', 'no-steps', '--evidence', 'file:notes.md', 'one part only'], DIR, { type: ['a wrong but long passphrase'] }), again = look(['key'], DIR, { type: ['a new long passphrase', 'a new long passphrase'] });
check('E4: with the key lost nothing is approved, and nothing is written', !wrong.ok && !again.ok && bytes() === before, `${wrong.out.split('\n').find((l) => /refused/.test(l))}`); check('E4: it says what to do', /does not open the key/.test(wrong.out) && /key says who set it/.test(wrong.out) && /no reset/.test(again.out), again.out.split('\n').slice(1, 2).join(' ').trim().slice(0, 200));
check('E4: other work goes on', look(['start', 'T2002', '--who', 'gil']).ok);

// ---------------------------------------------------------------- E5
const load = [], odd = {}, clock = String(R.clock);
const free = async (a) => { if (pause) await new Promise((r) => setTimeout(r, pause * (0.5 + Math.random()))); return typed(a); };
const typed = (a) => new Promise((done) => { const at = performance.now(), c = spawn('node', [`--import=file://${join(HERE, 'clock.mjs')}`, BIN(DIR), ...a], { cwd: DIR, env: { ...process.env, LDGR_WHO: '', NODE_OPTIONS: '', SIM_CLOCK_MS: clock } }); let out = ''; c.stdout.on('data', (d) => { out += d; }); c.stderr.on('data', (d) => { out += d; }); c.on('close', (code) => { load.push({ verb: a[0], ms: performance.now() - at, ok: code === 0 }); if (code) { const r = /refused: ([\w-]+)/.exec(out)?.[1] ?? out.slice(0, 90); odd[r] = (odd[r] ?? 0) + 1; } done({ ok: code === 0, out }); }); });
let until = performance.now() + 30000, pause = 0; const lines0 = linesOf(DIR).length;
async function agent(id) {
  while (performance.now() < until) {
    const g = (await free(['go', '--who', id])).out, own = /ldgr done (T\d+)/.exec(g)?.[1], grade = !own && /ldgr verdict (T\d+)/.exec(g)?.[1], take = !own && !grade && /You take (T\d+)(?: over from \w+)?: /.exec(g)?.[1];
    if (grade) { await free(['brief', grade]); await free(['verdict', grade, '--result', 'pass', '--who', id, ...EV]); continue; }
    const t = own ?? take; if (!t) { await new Promise((r) => setTimeout(r, 200)); continue; }
    await free(['brief', t]); if (!own && !(await free(['start', t, '--who', id])).ok) continue;
    const step = Number(now().tasks.find((x) => x.id === t).steps.filter((s) => s.done).length); for (let s = step + 1; s <= 2; s++) { await free(['note', t, `${id} at ${Math.round(performance.now())}: case ${s} tried`, '--who', id]); await free(['step', t, String(s), '--who', id]); }
    await free(['done', t, '--who', id, ...EV]);
  }
}
const SIX = ['hal', 'ivy', 'jo', 'kim', 'lee', 'mo']; await Promise.all(SIX.map(agent)); const hard = load.length;
// The same six at a working pace, still far quicker than a real agent: about a second between commands.
pause = 1000; until = performance.now() + 15000; await Promise.all(SIX.map(agent)); const paced = load.slice(hard).map((c) => c.ms).sort((a, b) => a - b);
const ls = linesOf(DIR).slice(lines0), ok = load.filter((c) => c.ok && !['go', 'brief'].includes(c.verb)).length, slow = load.slice(0, hard).sort((a, b) => b.ms - a.ms)[0], mid = load.slice(0, hard).map((c) => c.ms).sort((a, b) => a - b)[hard >> 1], notes = ls.filter((l) => l.kind === 'note'), twice = ['done', 'verdict'].flatMap((k) => { const of = ls.filter((l) => l.kind === k).map((l) => l.task); return of.filter((t, i) => of.indexOf(t) !== i); });
check('E5: every accepted line is there once', ls.filter((l) => l.kind !== 'warning').length === ok && new Set(notes.map((l) => l.text)).size === notes.length, `${ls.length} lines of ${ok} accepted writes`);
check('E5: nothing was finished or passed twice', !twice.length, twice.join(', ')); check('E5: only races were refused', Object.keys(odd).every((r) => ['not-owner', 'bad-transition', 'self-verdict'].includes(r)), JSON.stringify(odd));
check('E5: at a working pace, a second between commands, the slowest is under a second', paced.at(-1) < 1000, `${Math.round(paced.at(-1))} ms; middle ${Math.round(paced[paced.length >> 1])} ms, of ${paced.length}`);
check('E5: the slowest command under a second', slow.ms < 1000, `${slow.verb} ${Math.round(slow.ms)} ms; middle ${Math.round(mid)} ms, of ${hard}`);

// ---------------------------------------------------------------- E6
arrive('new', 'at the end of the week', /brief T|verdict T|ldgr task/); const g = look(['go', '--who', 'new']).out, to = parseGo(g).find((x) => /ldgr brief/.test(x.cmd)), b = to ? look(to.cmd.replace('ldgr ', '').split(' ')).out : '';
check('E6: back at work within 700 tokens', tok(g) + tok(b) <= 700, `go ${tok(g)} + brief ${tok(b)}`);
const { v } = holds({ owned: true });
end(`**A bad week on ${v.tasks.length} tasks: ${load.length} commands by six agents, middle ${Math.round(mid)} ms, slowest ${Math.round(slow.ms)} ms.**`, [], { load: { n: load.length, mid: Math.round(mid), slowest: Math.round(slow.ms), odd } });
