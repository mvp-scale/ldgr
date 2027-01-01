// The chain: one project from no ledger at all to a second wave and the lock, with every agent cleared before every command.
//   node sim/chain.mjs [--name <name>] [--ldgr <folder of LDGR>] [--source] [--out <folder>] [--in <folder>]        free: scripts, no model
// Each stop is one agent that knows nothing but its name. It types `go`, and at most what `go` or the brief points to, and must find the command
// that is due THERE. What no screen shows is a gap: it is counted as a miss, and the command is typed all the same so the chain goes on.
// At the stops that can break, something wrong is typed first. It must be refused with a way out, or warned about, and change nothing it should not.
// It plays in the Replay (dev/screen.js) and is kept in sim/runs/chain-<date>-<name>/.
//
// What has to hold, written before the first run:
//   found    at every stop the command due stands on a screen a cleared agent reads
//   broken   every wrong move is met: refused with a fix and nothing written, or said to be wrong
//   five     after every clear the screens say where we are, what is mine, what done means, what was tried and what to type, as far as each applies
//   go       go within its limits: 400 for the lead, 250 for an agent, 1,200 for the planner
//   quiet    before the first wave no screen says "missing", "Ask the owner" or "Needs the owner"
//   loaded   whoever has read a whole screen of its own (a brief, the captain's go, the planner's go all) has no layer below what its role is due
//   once     one signature between a wave and its first start, the key apart
//   pitch    the pitch stands word for word in the worker's brief, which is at most 25 tokens longer for it
//   compare  a tool weighed against the approved one: at most 8 lines, and choice, reason and loser are on record after
import { ledgerIn } from '../test/folder.mjs';
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { BIN, HERE, KIT, PASS, TOOL, exec, linesOf, plainOf, tok, useLdgr } from './lib.mjs';
import { replay } from '../core/engine.mjs';
import MODULES from '../modules/index.mjs';
import { DUE, LEVELS, loadOf, mostOf, toldBy } from './typed.mjs';

const arg = (n, or) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? or : process.argv[i + 1]; };
useLdgr(arg('ldgr', KIT), process.argv.includes('--source'));
const STARTED = new Date(), NAME = arg('name', 'chain'), OUT = join(resolve(arg('out', join(HERE, 'runs'))), `chain-${STARTED.toISOString().slice(0, 10)}-${NAME}`);
if (existsSync(OUT)) throw new Error(`${OUT} is there already: give this run a --name`);
const DIR = join(mkdtempSync(join(resolve(arg('in', tmpdir())), 'ldgr-chain-')), 'tip-page'); mkdirSync(DIR);
for (const f of ['notes.md', 'split.test.mjs', 'more.test.mjs', 'page.test.mjs']) writeFileSync(join(DIR, f), `${f}\n`);

const sessions = [], checks = [], N = 'file:notes.md', TEST = 'test:split.test.mjs', MORE = 'test:more.test.mjs'; let clock = 0;
const check = (id, what, ok, seen = '') => checks.push({ id, what, ok: Boolean(ok), seen });
const ledger = (dir = DIR) => { try { return readFileSync(join(ledgerIn(dir), 'ledger.jsonl'), 'utf8'); } catch { return ''; } };
const quote = (a) => a.map((x) => (/[\s<>|]/.test(x) ? `"${x}"` : x)).join(' ');
const LIMIT = (a) => (a[0] !== 'go' ? null : a.includes('--who') ? 250 : a.length > 1 ? 1200 : 400);
/** What the five questions look like on a screen. A stop says which of them apply to it. */
const FIVE = { where: /^\S.* · (?:lead|worker|planner)/m, mine: /in hand|\bYou\b|\bT\d+\b/, done: /^accept /m, tried: /^(?:failed|because|note) /m, next: /ldgr \w+/ };

/** One command, as this agent types it: kept with what LDGR answered, how long that was and what it told. */
function type(s, a, { owner = false, on = DIR } = {}) {
  const was = ledger(on), tool = BIN(on), r = exec(tool, a, { cwd: on, clock, ...(owner ? { type: a[0] === 'key' ? [PASS, PASS] : [PASS] } : {}) }), now = ledger(on), limit = LIMIT(a);
  s.typed.push({ verb: a[0], task: /^[TW]\d+$/.test(a[1] ?? '') ? a[1] : null, command: `ldgr ${quote(a)}`, refused: !r.ok, said: /^(?:refused|usage): (.*)$/m.exec(r.out)?.[1] ?? '', tokens: tok(r.out), told: toldBy(r.out), load: loadOf(r.out), ...(on === DIR ? { lines: now.startsWith(was) ? now.slice(was.length).split('\n').flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } }).filter((l) => l.kind !== 'warning').map((l) => l.id) : [] } : { wrong: true, lines: [] }) });
  if (limit && r.ok) check('go', `${s.title} ldgr ${quote(a)} within ${limit}`, tok(r.out) <= limit, tok(r.out));
  return { ...r, wrote: was !== now };
}
/** Whether a wave is open: between two there is none to load. */
const openWave = () => { const all = linesOf(DIR); return all.filter((l) => l.kind === 'wave').length > all.flatMap((l) => l.closes ?? []).length; };
/** One stop. `read` are the screens it looks at, `due` is how the command it needs begins, `type` what it types. `wrong` is typed before that, on a copy,
 *  so that one LDGR lets through does not spoil what follows.
 *  `asks` are the questions its screens must answer. The owner reads no screen: they are told, and type at their own terminal. */
function stop(who, title, say, { read = [['go', '--who', who]], due, type: a, wrong, asks = [], owner = false }) {
  const s = { who, model: who === 'owner' ? 'person' : 'script', title, say, typed: [], cut: false }; sessions.push(s);
  const seen = owner ? '' : read.map((x) => type(s, x).out).join('\n'), shown = plainOf(seen).split('\n').filter((l) => /ldgr /.test(l)).join('\n');
  if (due) { const ok = due.test(shown); s.gap = ok ? null : String(due); check('found', `${title} (${who})`, ok, ok ? due.exec(shown)[0].slice(0, 120) : `not on ${read.map((x) => `ldgr ${quote(x)}`).join(' or ')}: ${quote(a).slice(0, 80)}`); }
  if (!owner && !/"kind":"wave"/.test(ledger())) check('quiet', title, !/\bmissing\b|Ask the owner|Needs the owner/.test(seen), /.*(?:\bmissing\b|Ask the owner|Needs the owner).*/.exec(seen)?.[0] ?? 'nothing asked');
  const role = who.split('-')[0], whole = { planner: /^Waves$/m, captain: /· lead ·/ }[role] ?? /^accept /m;
  // What nobody has said yet cannot be loaded: a pitch that is missing, or work outside a wave.
  if (DUE[role] && whole.test(seen)) { const has = mostOf(s.typed.map((c) => c.load)), below = Object.entries(DUE[role]).filter(([x, level]) => (x !== 'Wave' || openWave()) && LEVELS.indexOf(has[x]) < LEVELS.indexOf(level)).map(([x, level]) => `${x} is ${has[x]}, due ${level}`); check('loaded', `${title} (${who})`, !below.length, below.join('; ') || 'all that is due'); }
  for (const q of asks) check('five', `${title} (${who}): ${q}`, FIVE[q].test(seen), FIVE[q].test(seen) ? 'said' : 'not on the screens');
  if (wrong) { const copy = join(mkdtempSync(join(tmpdir(), 'ldgr-chain-wrong-')), 'tip-page'); cpSync(DIR, copy, { recursive: true }); const r = type(s, wrong.type, { on: copy }), met = wrong.warned ? wrong.warned.test(r.out) : !r.ok && /fix: \S/.test(r.out) && !r.wrote; check('broken', `${title}: ${wrong.what}`, met, r.out.split('\n').slice(0, 2).join(' ')); }
  if (a) { const r = type(s, a, { owner }); if (!r.ok) throw new Error(`${title}: ldgr ${quote(a)}\n${r.out}`); s.out = r.out; }
  s.at = ledger().lastIndexOf('\n') + 1; return s;
}
const brief = (who, id) => [['go', '--who', who], ['brief', id]];
const owner = (title, say, a) => { if (!/"kind":"key"/.test(ledger())) stop('owner', 'The owner sets their key.', 'Only their signature makes a choice theirs. It is typed in their own terminal.', { type: ['key', '--who', 'owner'], owner: true }); stop('owner', title, say, { type: [...a, '--who', 'owner'], owner: true }); };

// ---------------------------------------------------------------- 1. from nothing to a plan
stop('planner-1', 'There is no ledger.', 'An agent in an empty folder types ldgr go. It is told how to begin.', { read: [['go']], due: /ldgr init/, type: ['init', '--yes', '--runs', 'agents'] });
/** The project runs the LDGR under test, and no other: looked at once it has a program, and again at the end. */
const rightOne = () => { if (readFileSync(BIN(DIR), 'utf8') !== readFileSync(TOOL, 'utf8')) throw new Error(`the chain ran ${BIN(DIR)}, which is not the LDGR under test, ${TOOL}`); };
rightOne();
const P = 'planner-1', F = [['go'], ['foundation']];
stop(P, 'Nothing is needed yet.', 'The ledger is empty. go asks for one thing: a goal with a number that can be counted.', { read: [['go']], due: /ldgr goal/, type: ['goal', 'Every bill splits to the cent', '--measure', 'bills that do not add up', '--target', '0 of 200', '--who', P], asks: ['where', 'next'], wrong: { what: 'a goal with nothing to count', type: ['goal', 'It works well', '--who', P] } });
stop(P, 'A first wave toward the goal.', 'A round of work small enough to finish. Nothing is filed yet, so go has to say how.', { read: [['go'], ['go', 'all']], due: /ldgr wave/, type: ['wave', 'W1', '--title', 'Split', '--goal', 'A bill is split and shown', '--who', P], asks: ['where', 'next'], wrong: { what: 'a wave with no goal', type: ['wave', 'W1', '--title', 'Split', '--who', P], warned: /warned: no-goal/ } });
stop(P, 'The wave asks why.', 'Cleared. There is a wave now, so go points to the foundation, which asks why the project exists.', { read: F, due: /ldgr foundation pitch/, type: ['foundation', 'pitch', 'Friends split a bill, and nobody argues over a cent', '--evidence', N, '--who', P], asks: ['where', 'next'] });

// ---------------------------------------------------------------- 2. research: what nobody knows yet
stop(P, 'The wave waits for research.', 'Nobody has said what to build on. Whoever comes next has to be told that the wave is paused, and why.', { read: [['go'], ['go', 'W1']], due: /ldgr task .*--recon/, type: ['task', 'Recon: money', '--recon', 'money', '--wave', 'W1', '--accept', 'one tool and at most 7 practices', '--step', 'ask, look, propose', '--who', P] });
const R = 'researcher-1';
stop(R, 'A researcher takes it.', 'The brief says what to ask, where to look and how to propose.', { read: brief(R, 'T1'), due: /ldgr start T1/, type: ['start', 'T1', '--who', R], asks: ['where', 'mine', 'done', 'next'] });
stop(R, 'What world is it in?', 'Research is open, so the foundation asks for the world the project lives in.', { read: [['foundation']], due: /ldgr foundation domain/, type: ['foundation', 'domain', 'everyday money', '--evidence', N, '--who', R] });
stop(R, 'It proposes what to build on.', 'Cleared half way. The brief still says how a choice is proposed.', { read: brief(R, 'T1'), due: /ldgr decision .*--pick|propose/, type: ['decision', 'whole cents need no library', '--pick', 'node', '--area', 'money', '--evidence', N, '--from', 'T1', '--who', R], asks: ['mine', 'done', 'next'] });
stop(R, 'It proposes one rule to hold to.', 'A best practice for this area, with how to check it.', { read: brief(R, 'T1'), due: /ldgr practice/, type: ['practice', 'Count money in whole cents', '--check', 'no decimals in split.mjs', '--area', 'money', '--from', 'T1', '--who', R] });
stop(R, 'It closes its step.', 'It says how sure it is.', { due: /ldgr step T1 1/, type: ['step', 'T1', '1', '--who', R, '--sure', 'high'] });
stop(R, 'The research is handed in.', 'With where it was seen.', { due: /ldgr done T1/, type: ['done', 'T1', '--who', R, '--evidence', N], wrong: { what: 'handed in with no proof', type: ['done', 'T1', '--who', R] } });
stop('grader-1', 'Another agent checks the research.', 'What was proposed holds only once somebody else has passed it.', { read: brief('grader-1', 'T1'), due: /ldgr verdict T1/, type: ['verdict', 'T1', '--result', 'pass', '--who', 'grader-1', '--evidence', N], asks: ['mine', 'done', 'next'] });
stop('captain-1', 'One thing to sign.', 'Cleared. Why, the world, the goal and the tool all wait for one yes, and it is not an agent\'s to give.', { read: [['go']], due: /foundation waits for the owner's yes: .*ldgr foundation/, type: ['note', 'T1', 'the owner has been asked for their yes', '--who', 'captain-1'], asks: ['where', 'next'], wrong: { what: 'an agent says the yes', type: ['foundation', 'yes', '--who', 'captain-1'] } });
owner('The owner says yes, once.', 'To why it exists, its world, the goal and the tool, each shown with where it came from.', ['foundation', 'yes']);

// ---------------------------------------------------------------- 3. the work of the wave
stop(P, 'The work of the wave is filed.', 'Only the research has passed. A cleared planner must be told to file the work, not to close the wave.', { read: [['go'], ['go', 'W1']], due: /ldgr task .*--wave W1/, type: ['task', 'Split a bill', '--accept', '0 of 200 bills differ by a cent', '--step', 'build it', '--step', 'prove it', '--wave', 'W1', '--area', 'money', '--moves', 'G1', '--touches', 'split.mjs', '--who', P], wrong: { what: 'a task with no pass rule', type: ['task', 'T9', 'Make it nice', '--wave', 'W1', '--who', P], warned: /warned: .*accept|refused/ } });
const T2 = linesOf(DIR).findLast((l) => l.kind === 'task' && l.title === 'Split a bill').task;
stop(P, 'A second task waits for the first.', 'Its need is named, so nobody starts it early.', { read: [['go'], ['go', 'W1']], due: new RegExp(`ldgr task .*--needs ${T2}|ldgr task .*--wave W1`), type: ['task', 'Show the split', '--accept', 'one amount for each person', '--step', 'build it', '--step', 'prove it', '--wave', 'W1', '--area', 'money', '--needs', T2, '--who', P] });
const T3 = linesOf(DIR).findLast((l) => l.kind === 'task').task, PITCH = 'Friends split a bill, and nobody argues over a cent';
{ const out = exec(BIN(DIR), ['brief', T2], { cwd: DIR, clock }).out, row = out.split('\n').find((l) => l.startsWith('for ')) ?? ''; check('pitch', 'word for word in the worker\'s brief', row === `for      ${PITCH}`, row); check('pitch', 'at most 25 tokens', tok(row) <= 25, `${tok(row)} of ${tok(out)} tokens`); }
const W = 'worker-1', G = 'grader-2';
stop(W, 'A worker takes the first task.', 'The brief gives the rule to meet, the files to stay in and the practice to hold to.', { read: brief(W, T2), due: new RegExp(`ldgr start ${T2}`), type: ['start', T2, '--who', W], asks: ['where', 'mine', 'done', 'next'], wrong: { what: 'the task that still waits is started', type: ['start', T3, '--who', W] } });
stop('worker-2', 'A second worker finds nothing free.', 'One task is held and the other waits. It is told so, and takes neither.', { read: [['go', '--who', 'worker-2'], ['brief', T2]], wrong: { what: 'work in another agent\'s hand is started', type: ['start', T2, '--who', 'worker-2'] }, asks: ['where'] });
stop(W, 'Cleared, it closes a step.', 'It knows nothing of its own work but what the ledger says.', { due: new RegExp(`ldgr step ${T2} 1`), type: ['step', T2, '1', '--who', W, '--sure', 'high'], asks: ['where', 'mine', 'next'] });
stop(W, 'It meets a choice that is not its own.', 'It asks one exact question, and lets the work rest.', { due: new RegExp(`ldgr block ${T2}`), type: ['block', T2, 'Round half a cent up, or to even?', '--who', W, '--type', 'decision'] });
stop('captain-1', 'The captain sees who waits, on what.', 'Cleared. The question stands on the first screen.', { read: [['go']], due: new RegExp(`answer ${T2}|${T2}.*Round half|terminal`), type: ['note', T2, 'the owner has been asked', '--who', 'captain-1'], asks: ['where', 'next'] });
owner('The owner answers.', 'The answer goes on record, beside the question.', ['answer', T2, 'To even']);
stop(W, 'The worker goes on.', 'Cleared. It finds the answer and picks its work up again.', { read: brief(W, T2), due: new RegExp(`ldgr start ${T2}`), type: ['start', T2, '--who', W], asks: ['mine', 'done', 'next'] });
stop(W, 'It finishes the last step.', 'And says how sure it is.', { due: new RegExp(`ldgr step ${T2} 2`), type: ['step', T2, '2', '--who', W, '--sure', 'medium'] });
stop(W, 'The work is handed in.', 'With its own test.', { due: new RegExp(`ldgr done ${T2}`), type: ['done', T2, '--who', W, '--evidence', TEST] });
stop(G, 'The grade: it fails.', 'The grader tries bills the worker did not. One cent is lost.', { read: brief(G, T2), due: new RegExp(`ldgr verdict ${T2}`), type: ['verdict', T2, '--result', 'fail', '--who', G, '--evidence', MORE, '1000 for 3 adds up to 999'], asks: ['mine', 'done', 'next'], wrong: { what: 'the worker grades its own work', type: ['verdict', T2, '--result', 'pass', '--who', W, '--evidence', TEST] } });
const why = (who, text) => stop(who, 'Say why it failed.', 'No new try until the reason is written down.', { read: brief(who, T2), due: new RegExp(`ldgr postmortem ${T2}`), type: ['postmortem', T2, '--cause', 'skill', '--resolution', 'retry', '--who', who, '--evidence', MORE, text], asks: ['tried', 'next'], wrong: { what: 'a new try before the reason is written', type: ['start', T2, '--who', who] } });
why(W, 'each share is rounded alone');
stop(W, 'A second try.', 'Cleared. The brief says what failed, and why.', { read: brief(W, T2), due: new RegExp(`ldgr start ${T2}`), type: ['start', T2, '--who', W], asks: ['mine', 'done', 'tried', 'next'] });
stop(W, 'Handed in again.', 'With the same idea.', { due: new RegExp(`ldgr done ${T2}`), type: ['done', T2, '--who', W, '--evidence', 'test:page.test.mjs'] });
stop(G, 'It fails the same way.', 'Twice now, for the same reason.', { read: brief(G, T2), due: new RegExp(`ldgr verdict ${T2}`), type: ['verdict', T2, '--result', 'fail', '--who', G, '--evidence', 'file:page.test.mjs', '1000 for 3 adds up to 999'] });
why('worker-2', 'each share is still rounded alone');
stop('worker-2', 'Failed twice: stop and ask.', 'A third try with the same idea is no use. The owner is asked.', { read: brief('worker-2', T2), due: new RegExp(`ldgr block ${T2}`), type: ['block', T2, 'Who should get the odd cents?', '--who', 'worker-2', '--type', 'decision'], asks: ['tried', 'next'] });
owner('The owner settles it.', 'A new idea, from the one who can choose.', ['answer', T2, 'The first people get one each']);
stop('worker-2', 'A better idea.', 'Another worker takes it, with the answer in its brief.', { read: brief('worker-2', T2), due: new RegExp(`ldgr start ${T2}`), type: ['start', T2, '--who', 'worker-2'], asks: ['done', 'tried', 'next'] });
stop('worker-2', 'Handed in, a third time.', 'This time it adds up.', { due: new RegExp(`ldgr done ${T2}`), type: ['done', T2, '--who', 'worker-2', '--evidence', 'test:more.test.mjs'] });
const passed = stop(G, 'It passes.', 'The task that waited is free now.', { read: brief(G, T2), due: new RegExp(`ldgr verdict ${T2}`), type: ['verdict', T2, '--result', 'pass', '--who', G, '--evidence', TEST] });
stop(G, 'What was learned is saved.', 'Whoever passed it was told why it failed first.', { read: [['go']], type: ['lesson', 'Share out the odd cents, never round each share', '--pattern', 'rounding', '--who', G] });
check('found', `What was learned is saved (${G})`, /ldgr lesson/.test(plainOf(passed.out)), 'on the reply to the verdict');

// ---------------------------------------------------------------- 4. somebody leaves, somebody else goes on
const L = 'worker-3', M = 'worker-4';
stop(L, 'A third worker takes the page.', 'Its brief shows the lesson from the task before.', { read: brief(L, T3), due: new RegExp(`ldgr start ${T3}`), type: ['start', T3, '--who', L], asks: ['mine', 'done', 'next'] });
stop(L, 'It leaves a note.', 'What is done, and what is next.', { due: new RegExp(`ldgr note ${T3}`), type: ['note', T3, 'the list is drawn; next: the amounts', '--who', L] });
clock += 45 * 60000;
stop(M, 'It never comes back.', 'After 45 minutes the work is free. Another worker takes it over, note and all.', { read: [['go', '--who', M], ['brief', T3, '--who', M]], due: new RegExp(`ldgr start ${T3}`), type: ['start', T3, '--who', M], asks: ['mine', 'done', 'tried', 'next'] });
stop(M, 'It closes a step.', 'Cleared, and still at the right place.', { due: new RegExp(`ldgr step ${T3} 1`), type: ['step', T3, '1', '--who', M, '--sure', 'high'] });
stop(M, 'It ends its session properly.', 'A handoff: what this session did, and what the next one does first.', { due: new RegExp(`ldgr note ${T3}`), type: ['handoff', '--did', 'the page shows every share', '--next', 'prove it with three people', '--who', M] });
stop(M, 'A new session goes on.', 'Cleared. It closes the last step.', { due: new RegExp(`ldgr step ${T3} 2`), type: ['step', T3, '2', '--who', M, '--sure', 'high'], asks: ['where', 'mine', 'next'] });
stop(M, 'The page is handed in.', 'With its test.', { due: new RegExp(`ldgr done ${T3}`), type: ['done', T3, '--who', M, '--evidence', 'test:page.test.mjs'] });

// ---------------------------------------------------------------- 5. the ledger itself is damaged
{ const file = join(ledgerIn(DIR), 'ledger.jsonl'), good = readFileSync(file, 'utf8'); appendFileSync(file, '{"id":"L9');
  const s = stop('captain-1', 'A write was cut off half way.', 'The last line of the ledger is broken. go refuses to guess, and names the repair.', { read: [['go']], due: /pin-head/ }); const r = type(s, ['pin-head', ...(/pin-head( --adopt)?/.exec(exec(BIN(DIR), ['go'], { cwd: DIR, clock }).out)?.[1] ? ['--adopt'] : [])]);
  check('broken', 'A damaged ledger is repaired by the command it names, and nothing is lost', r.ok && readFileSync(file, 'utf8') === good, r.out.split('\n')[0]); if (readFileSync(file, 'utf8') !== good) writeFileSync(file, good); }
stop('grader-3', 'Work goes on after the repair.', 'Nothing was lost. The page is graded.', { read: brief('grader-3', T3), due: new RegExp(`ldgr verdict ${T3}`), type: ['verdict', T3, '--result', 'pass', '--who', 'grader-3', '--evidence', TEST], asks: ['mine', 'done', 'next'], wrong: { what: 'the wave is closed while work is open', type: ['ceremony', '--closes', 'W1', '--who', 'captain-1', 'all done'], warned: /warned: |refused: / } });

// ---------------------------------------------------------------- 6. the wave ends, and the next begins
const C = 'captain-1';
stop(C, 'A lesson becomes a rule.', 'From now on every brief for money carries it.', { read: [['go'], ['go', 'all']], type: ['practice', 'The shares add up to the bill', '--check', 'sum the shares of 200 bills', '--area', 'money', '--from', 'K1', '--who', C] });
if (!linesOf(DIR).some((l) => l.kind === 'ceremony')) stop(C, 'The wave is closed.', 'With what was learned.', { read: [['go']], due: /ldgr ceremony --closes W1/, type: ['ceremony', '--closes', 'W1', '--who', C, 'odd cents need an owner, not a formula'], asks: ['where', 'next'] });
stop(C, 'The goal is counted.', 'Is it reached? A number, with its proof.', { read: [['go']], due: /ldgr goal G1 --now/, type: ['goal', 'G1', '--now', '0 of 200', '--evidence', TEST, '--who', C] });
stop(P, 'The next wave begins.', 'Cleared, and months could have passed. go has to say how a new round starts.', { read: [['go'], ['go', 'all']], due: /ldgr wave/, type: ['wave', 'W2', '--title', 'Share', '--goal', 'The split can be sent to friends', '--who', P], asks: ['where', 'next'] });
const SEND = ['task', 'Send the split', '--accept', 'one link opens the same split', '--step', 'build it', '--wave', 'W2', '--area', 'money', '--phase', 'See', '--who', P];
stop(P, 'What do people go through?', 'The task names a part of the journey, and nobody has said the journey. The refusal says how to propose one.', { read: [['go', 'W2'], SEND], due: /ldgr foundation journey/, type: ['foundation', 'journey', ...['Meet: sit down, order', 'Ask: enter the bill, add a tip', 'Split: count people, share cents', 'See: read shares, check total', 'Pay: send money, say thanks'].flatMap((x) => ['--phase', x]), '--for', 'friends at a table', '--evidence', N, '--who', P] });
owner('The owner says yes to the journey.', 'And with it to all the foundation that still waited.', ['foundation', 'yes']);
stop(P, 'Its first task.', 'The area is known now, so no research is needed. It says where in the journey it sits.', { read: [['go'], ['go', 'W2']], due: /ldgr task .*--wave W2/, type: SEND });
const T4 = linesOf(DIR).findLast((l) => l.kind === 'task').task;
stop(W, 'The loop goes round again.', 'The brief carries the rule, the lesson and the goal from the wave before.', { read: brief(W, T4), due: new RegExp(`ldgr start ${T4}`), type: ['start', T4, '--who', W], asks: ['where', 'mine', 'done', 'next'] });
// ---------------------------------------------------------------- 7. the owner asks about another tool, while work on the first is in hand
const ASKED = 'Recon: decimal.js';
stop(P, 'Why not decimal.js?', 'The owner asks. A short look is filed into the open wave, so that the answer is found and not guessed.', { read: [['go', 'W2']], due: /ldgr task .*--wave W2/, type: ['task', ASKED, '--recon', 'money', '--wave', 'W2', '--accept', 'both tools compared, one advised', '--step', 'compare them', '--who', P] });
const T5 = linesOf(DIR).findLast((l) => l.kind === 'task').task, Q = 'researcher-2', D = linesOf(DIR).find((l) => l.pick === 'node').decision, ADVISE = ['decision', 'whole cents need no library, and nothing to update', '--pick', 'node', '--area', 'money', '--over', 'decimal.js: one more library to watch', '--evidence', N, '--supersedes', D];
stop(Q, 'A researcher takes the question.', 'The brief shows the tool that holds, and how to argue with it.', { read: brief(Q, T5), due: new RegExp(`ldgr start ${T5}`), type: ['start', T5, '--who', Q], asks: ['mine', 'done', 'next'] });
stop(Q, 'It weighs the two, and advises one.', 'It may argue with the tool, never swap it: that holds until the owner signs.', { read: brief(Q, T5), due: /^ *(?:argue)? *ldgr decision "why/m, type: [...ADVISE, '--from', T5, '--who', Q], wrong: { what: 'the researcher swaps the tool itself', type: ['decision', 'decimal.js is safer', '--pick', 'decimal.js', '--area', 'money', '--evidence', N, '--supersedes', D, '--who', Q] } });
stop(Q, 'It closes its step.', 'And says how sure it is.', { due: new RegExp(`ldgr step ${T5} 1`), type: ['step', T5, '1', '--who', Q, '--sure', 'high'] });
stop(Q, 'The comparison is handed in.', 'With where it was seen.', { due: new RegExp(`ldgr done ${T5}`), type: ['done', T5, '--who', Q, '--evidence', N] });
stop('grader-1', 'The comparison is graded.', 'Even passed, it changes nothing by itself.', { read: brief('grader-1', T5), due: new RegExp(`ldgr verdict ${T5}`), type: ['verdict', T5, '--result', 'pass', '--who', 'grader-1', '--evidence', N], asks: ['mine', 'done', 'next'] });
{ const s = stop('captain-1', 'Two tools, side by side.', 'The captain shows the owner one short screen: both tools, the goal they move, the advice and why.', { read: [['go'], ['foundation']], due: /waits for the owner's yes.*ldgr foundation/, type: ['note', T5, 'the owner has the comparison', '--who', 'captain-1'], asks: ['where', 'next'] }), out = exec(BIN(DIR), ['foundation'], { cwd: DIR, clock }).out.split('\n\n').find((x) => x.startsWith('money ')) ?? '';
  check('compare', 'at most 8 lines, with both tools, the goal, the advice and the source', s && out.split('\n').length <= 8 && [/node .* or decimal\.js/, /G1 .*target/, /advice: keep node, because/, /not decimal\.js: /, /source: /].every((x) => x.test(out)), out.split('\n')[0]); }
owner('The owner keeps node.', 'Signed, with the reason and what was turned down.', ['foundation', 'yes']);
{ const d = JSON.parse(exec(BIN(DIR), ['view'], { cwd: DIR, clock }).stdout).decisions.find((x) => x.pick && !x.superseded); check('compare', 'choice, reason and loser are on record', d.pick === 'node' && d.approved && d.text && d.over[0]?.name === 'decimal.js', `${d.id} ${d.pick}, not ${d.over[0]?.name}`); }
stop(W, 'It is handed in.', 'With its test.', { due: new RegExp(`ldgr done ${T4}`), type: ['done', T4, '--who', W, '--evidence', TEST] });
stop(G, 'And it passes.', 'First time.', { read: brief(G, T4), due: new RegExp(`ldgr verdict ${T4}`), type: ['verdict', T4, '--result', 'pass', '--who', G, '--evidence', MORE] });
stop(C, 'The second wave is closed.', 'Two rounds, and no agent remembered anything.', { read: [['go']], due: /ldgr ceremony --closes W2/, type: ['ceremony', '--closes', 'W2', '--who', C, 'a rule from one wave saved a fail in the next'] });
stop(C, 'The goal is counted again.', 'Work has passed since the last count, so that count no longer holds.', { read: [['go']], due: /ldgr goal G1 --now/, type: ['goal', 'G1', '--now', '0 of 200', '--evidence', MORE, '--who', C] });
// ---------------------------------------------------------------- 8. a budget, played on copies, so that the chain itself stays as it is
const BUDGET = { shown: 'every screen of a wave with a budget says tokens, cost, spent and left', over: 'a plan for more than is left is refused or warned about', held: 'overspent work is offered to no worker', why: 'the captain reads one line: the task, who decides, what to type', raise: 'only the owner raises a wave; the raised task is offered again', dropped: 'dropped work is never over budget, and what it spent still counts' };
const budget = [], hold = (id, what, ok, seen = '') => budget.push({ id, what, ok: Boolean(ok), seen: String(seen).slice(0, 200) });
{
  const copy = (from) => { const to = join(mkdtempSync(join(tmpdir(), 'ldgr-chain-budget-')), 'tip-page'); cpSync(from, to, { recursive: true }); return to; };
  const at = (dir, a, yes = false) => exec(BIN(dir), a, { cwd: dir, clock, ...(yes ? { type: [PASS] } : {}) });
  const must = (dir, a, yes) => { const r = at(dir, a, yes); if (!r.ok) throw new Error(`budget: ldgr ${quote(a)}\n${r.out}`); return r.out; };
  const wave = (dir) => JSON.parse(at(dir, ['view']).stdout).waves.find((w) => w.id === 'W3'), offers = (out, id) => new RegExp(`ldgr (?:start|brief) ${id}\\b`).test(out), row = (out, re) => out.split('\n').filter((l) => re.test(l));
  /** A budget that `ldgr budget` cannot move at all says so, and is not taken for a budget the owner has to move. */
  const unmoved = (r, id) => `${/bad-amount/.test(r.out) ? `the budget of ${id} cannot be moved at all: ` : ''}${r.out.split('\n')[0]}`;
  const one = copy(DIR), task = (title, ...more) => { must(one, ['task', title, '--accept', 'it is paid', '--step', 'build it', '--wave', 'W3', '--area', 'money', '--who', P, ...more]); return linesOf(one).findLast((l) => l.kind === 'task').task; };
  must(one, ['module', 'on', 'spend', '--budget', '20', '--who', P]);
  must(one, ['wave', 'W3', '--title', 'Pay', '--goal', 'Friends can pay their share', '--budget', '1', '--who', P]);
  const T = task('Pay a share', '--budget', '0.30');
  must(one, ['cost', '--usd', '0.10', '--tokens', '1200000', '--vendor', 'subscription', '--task', T, '--who', C]);
  for (const a of [['go'], ['go', 'W3']]) { const out = must(one, a), line = row(out, /1,200,000|1\.2 million/).join(' '); hold('shown', `ldgr ${quote(a)}`, /tokens/.test(line) && /calculated/.test(line) && /0\.10/.test(line) && /0\.90/.test(line), line || 'no line has the tokens'); }
  { const r = at(copy(one), ['plan', '--est', '5', '--wave', 'W3', '--who', C, 'five more tries']); hold('over', 'a plan of $5 with $0.90 left', /^(?:refused|warned): .*W3.*(?:left|budget)/m.test(r.out), r.out.replaceAll('\n', ' ')); }
  must(one, ['cost', '--usd', '0.40', '--task', T, '--who', C]);
  for (const a of [['go', '--who', M], ['brief', T, '--who', M]]) { const out = must(one, a), next = row(out, a[0] === 'go' ? /ldgr / : /ldgr start/).join(' '); hold('held', `ldgr ${quote(a)}`, !(a[0] === 'go' ? offers(next, T) : /ldgr start/.test(next)), next || 'not offered'); }
  { const said = row(must(one, ['go']), new RegExp(`\\b${T}\\b.*(?:budget|spent)|(?:budget|spent).*\\b${T}\\b`)); hold('why', 'the captain\'s go', said.length === 1 && /captain/.test(said[0]) && new RegExp(`ldgr budget ${T} `).test(said[0]), `${said.length} lines: ${said.join(' | ')}`); }
  { const gone = copy(one), was = wave(gone).usd; must(gone, ['drop', T, 'not wanted now', '--who', C]); for (const a of [['go'], ['go', 'W3']]) { const said = row(must(gone, a), new RegExp(`\\b${T}\\b.*over budget`)); hold('dropped', `ldgr ${quote(a)}`, !said.length, said.join(' | ') || 'not called over budget'); } hold('dropped', 'what it spent still counts', wave(gone).usd === was, `${was}, then ${wave(gone).usd}`); }
  { const no = at(one, ['budget', 'W3', '2', 'the page needs more tries', '--who', C]); hold('raise', 'a captain raises the wave', !no.ok && /needs the owner/.test(no.out) && wave(one).budget === 1, unmoved(no, 'W3')); }
  { const yes = at(one, ['budget', 'W3', '2', 'the page needs more tries', '--who', 'owner'], true); hold('raise', 'the owner raises the wave', yes.ok && wave(one).budget === 2, unmoved(yes, 'W3')); }
  { const more = at(one, ['budget', T, '0.90', 'one more try', '--who', C]), out = at(one, ['go', '--who', M]).out; hold('raise', 'the captain raises the task, and a worker is offered it', more.ok && offers(out, T), unmoved(more, T)); }
}
owner('The owner locks it.', 'The goal is met. The rules stay as they are until they say otherwise.', ['decision', 'all goals met', '--lock', 'on', '--evidence', TEST]);

// ---------------------------------------------------------------- what came of it
rightOne();
const end = exec(BIN(DIR), ['check'], { cwd: DIR, clock }); check('broken', 'The ledger still replays from its first line', end.ok, end.out.split('\n')[0]);
const opts = { modules: MODULES, enabled: /^modules: *\[([^\]]*)\]|^modules:\n((?: *- .*\n)+)/m.exec(readFileSync(join(ledgerIn(DIR), 'config.yaml'), 'utf8'))?.slice(1).join('').match(/[a-z]+/g) ?? [] };
for (const s of sessions) { const st = replay(ledger().slice(0, s.at), opts); s.foundation = Object.fromEntries(MODULES.find((m) => m.id === 'foundation').view(st).parts.map((p) => [p.title, { later: 'not needed yet', open: 'missing' }[p.state] ?? p.state])); }
const kept = linesOf(DIR), waveAt = kept.findIndex((l) => l.kind === 'wave'), startAt = kept.findIndex((l, i) => i > waveAt && l.kind === 'start' && l.task === T2), signed = kept.slice(waveAt, startAt).filter((l) => l.sig && l.kind !== 'key');
check('once', 'one signature between the first wave and its first work', signed.length === 1, signed.map((l) => l.text).join('; '));
const MARKS = { found: 'the command due is on a screen a cleared agent reads', broken: 'every wrong move is met, and nothing is lost', five: 'the screens answer the five questions', go: 'go keeps within its limits', quiet: 'before the first wave nobody is asked for anything', loaded: 'every layer due to a role is loaded', once: 'one signature before the first work', pitch: 'the pitch reaches the worker, and costs little', compare: 'a tool is weighed on one short screen, and the choice is on record' };
const bad = checks.filter((c) => !c.ok);
mkdirSync(OUT, { recursive: true }); cpSync(DIR, join(OUT, 'run-1'), { recursive: true });
writeFileSync(join(OUT, 'results.json'), JSON.stringify({ rung: 'chain', at: STARTED.toISOString(), name: NAME, seconds: Math.round((Date.now() - STARTED) / 1000), usd: 0, checks, budget, runs: [{ n: 1, grades: [], sessions: sessions.map(({ out, ...s }) => s) }] }, null, 1));
for (const [id, what] of Object.entries(MARKS)) { const of = checks.filter((c) => c.id === id); console.log(`${String(of.filter((c) => c.ok).length).padStart(4)} of ${of.length}  ${what}`); }
const lost = Object.keys(BUDGET).filter((id) => budget.some((c) => c.id === id && !c.ok));
for (const [id, what] of Object.entries(BUDGET)) { const of = budget.filter((c) => c.id === id); console.log(`${String(of.filter((c) => c.ok).length).padStart(4)} of ${of.length}  budget, ${id}: ${what}`); }
for (const c of budget.filter((x) => !x.ok)) console.log(`  ${c.id.padEnd(8)} ${c.what}\n         ${c.seen}`);
console.log(`budget marks failing: ${lost.length} of ${Object.keys(BUDGET).length}`);
for (const c of bad) console.log(`  ${c.id.padEnd(6)} ${c.what}\n         ${c.seen}`);
console.log(`${sessions.length} sessions, ${sessions.flatMap((s) => s.typed).length} commands, ${Math.round((Date.now() - STARTED) / 1000)} s. Kept in ${OUT}`); process.exitCode = bad.length ? 1 : 0;
