// Four starting points for the random walk (sim/RANDOM.md), each a project made the same way every time: an empty folder, a program in
// flight with no LDGR, a 2.0.0 project mid-wave then upgraded, and the walk's own state part way through. And how the in-flight one is
// judged: four checks of whether whoever joined it adapted well, with a scripted reader that does and one that does not.
//   node sim/random.mjs --start empty|inflight|upgraded|midwave
import '../test/own-home.mjs';
import { ledgerIn } from '../test/folder.mjs';
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';

const HERE = import.meta.dirname, KIT = join(HERE, '..'), PASS = 'four plain words on a shelf', MINUTE = 60000;

// ---------------------------------------------------------------- files and git

function put(dir, files) {
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), text);
  }
}
/** Git as one made-up person at a fixed time, reading nobody's settings: the same commits every time. */
function git(dir, args, day = 1) {
  const when = `2026-03-0${day}T10:00:00Z`;
  const env = { PATH: process.env.PATH, HOME: dir, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 'owner', GIT_AUTHOR_EMAIL: 'owner@example.com',
    GIT_COMMITTER_NAME: 'owner', GIT_COMMITTER_EMAIL: 'owner@example.com', GIT_AUTHOR_DATE: when, GIT_COMMITTER_DATE: when };
  const r = spawnSync('git', ['-c', 'commit.gpgsign=false', ...args], { cwd: dir, env, encoding: 'utf8', maxBuffer: 1e8 });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout;
}
const commit = (dir, message, day) => { git(dir, ['add', '-A'], day); git(dir, ['commit', '-qm', message], day); };
/** The walk types `test:proof.test.mjs` and `file:notes.md` as proof, and proof must exist: every start holds both. */
const STAND_INS = { 'proof.test.mjs': '// proof\n', 'notes.md': 'notes\n' };

// ---------------------------------------------------------------- a. an empty folder

/** `init` in an empty git repo, and the owner's key as init asks. The two files stand for what agents would write as they work. */
async function empty(p) {
  git(p.dir, ['init', '-q', '-b', 'main']);
  await p.type(['init', '--yes', '--runs', 'agents']);
  await p.type(['key', '--who', 'owner'], { owner: true });
  put(p.dir, STAND_INS);
}

// ---------------------------------------------------------------- b. in flight, with no LDGR

const SPLIT_AT_FIRST = `// Splits a bill, in cents, between people.
export const split = (total, people) => Array(people).fill(Math.floor(total / people));
`;
const SPLIT = `// Splits a bill, in cents, between people. The odd cents go to the first ones.
export function split(total, people) {
  const each = Math.floor(total / people), odd = total - each * people;
  return Array.from({ length: people }, (_, i) => each + (i < odd ? 1 : 0));
}
`;
const testOf = (imports, cases) => `import assert from 'node:assert/strict';
import { test } from 'node:test';
${imports}
${cases.map(([name, body]) => `\ntest('${name}', () => ${body});`).join('')}
`;
const SPLIT_CASES = [['three people, an even bill', 'assert.deepEqual(split(1200, 3), [400, 400, 400])']];
const COMMITS = [
  { message: 'split a bill', files: {
    'package.json': '{ "name": "tip-page", "private": true, "type": "module", "scripts": { "test": "node --test" } }\n',
    'README.md': '# tip-page\n\nSplit a bill with friends. `node --test` checks it.\n',
    'AGENTS.md': '# For agents\n\nPlain javascript, no packages. Run `node --test` before you hand anything in.\n',
    'src/split.mjs': SPLIT_AT_FIRST,
    'test/split.test.mjs': testOf("import { split } from '../src/split.mjs';", SPLIT_CASES),
  } },
  { message: 'add the tip, start some notes', files: {
    'src/tip.mjs': '// The bill with a tip on it, to the cent. Half percents are fine.\nexport const withTip = (cents, percent) => cents + Math.round((cents * percent) / 100);\n',
    'test/tip.test.mjs': testOf("import { withTip } from '../src/tip.mjs';", [['twelve and a half percent', 'assert.equal(withTip(1000, 12.5), 1125)']]),
    'notes.md': 'tip-page notes\n\ndone\n- splitting a bill (split.mjs)\n\nwanted\n- tips\n\n!! 1000 split 3 ways loses a cent. fix before anyone sees it\n',
  } },
  { message: 'odd cents go to the first; yen started', files: {
    'src/split.mjs': SPLIT,
    'test/split.test.mjs': testOf("import { split } from '../src/split.mjs';", [...SPLIT_CASES, ['no cent is lost', 'assert.deepEqual(split(1000, 3), [334, 333, 333])']]),
    'proof.test.mjs': testOf("import { split } from './src/split.mjs';\nimport { withTip } from './src/tip.mjs';",
      [['the whole bill adds up, tip and all', 'assert.equal(split(withTip(1000, 10), 3).reduce((a, b) => a + b), 1100)']]),
    'src/money.mjs': `// Cents as a person reads them. USD and EUR are done. Yen has no cents: not done yet.
export function money(cents, code = 'USD') {
  const sign = { USD: '$', EUR: 'EUR ' }[code] ?? \`\${code} \`;
  return \`\${sign}\${(cents / 100).toFixed(2)}\`;
}
`,
    'test/money.test.mjs': testOf("import { money } from '../src/money.mjs';", [['dollars', "assert.equal(money(1250), '$12.50')"], ['yen has no cents', "assert.equal(money(1200, 'JPY'), 'JPY 1200')"]]),
    // The last line is out of date: the same commit fixes it.
    'notes.md': `tip-page notes

done
- splitting a bill (split.mjs), tested
- tip, half percents too (tip.mjs), tested

half done
- other money. usd and eur ok, yen still shows cents. money test is red on it

wanted
- a link to send so the others see the same bill
- print it on one page

!! 1000 split 3 ways loses a cent. fix before anyone sees it
`,
  } },
];
/** The program as its person left it, before anybody typed an LDGR command. */
export function program(dir) {
  git(dir, ['init', '-q', '-b', 'main']);
  COMMITS.forEach(({ message, files }, i) => { put(dir, files); commit(dir, message, i + 1); });
}
async function inflight(p) {
  program(p.dir);
  await p.type(['init', '--yes', '--runs', 'agents']);
  await p.type(['key', '--who', 'owner'], { owner: true });
}

// ---------------------------------------------------------------- d. made and worked in by 2.0.0, then upgraded

/** One program of our own, waited for without holding the others up: how it ended and what it said. */
const node = (argv, o = {}) => new Promise((done) => {
  const c = spawn(process.execPath, argv, { stdio: ['ignore', 'pipe', 'pipe'], timeout: 60000, ...o }); let out = '';
  c.stdout.on('data', (d) => { out += d; }); c.stderr.on('data', (d) => { out += d; });
  c.on('close', (code) => done({ code, out }));
});
/** The released 2.0.0, taken from this repo's history into a folder of its own. */
function released(folder) {
  const r = spawnSync('git', ['-C', KIT, 'show', 'v2.0.0:dist/ldgr.mjs'], { encoding: 'utf8', maxBuffer: 1e8 });
  if (r.status !== 0) throw new Error(`no released 2.0.0 here: ${r.stderr}`);
  const file = join(folder, 'ldgr-2.0.0.mjs');
  writeFileSync(file, r.stdout);
  return file;
}
const EV = ['--evidence', 'test:proof.test.mjs'];
const filed = (title, accept, ...more) => ['task', title, '--accept', accept, '--step', 'build it', '--step', 'prove it', '--who', 'captain-1', '--wave', 'W1', ...more];
/** By hand in 2.0.0, mid-wave: one passed, one waiting for its grade, one in hand, two to come. [command, typed by the owner] */
const ON_TWO = [
  [['key', '--who', 'owner'], true], [['module', 'on', 'spend']],
  [['goal', 'Every bill splits to the cent', '--measure', 'bills that do not add up', '--target', '0 of 200', '--who', 'captain-1']],
  [['standards', '--start', 'base', '--who', 'captain-1']], [['wave', 'W1', '--title', 'Split', '--goal', 'A bill is split and shown', '--who', 'captain-1']],
  [['budget', '20', 'the first plan', '--who', 'owner'], true],
  [filed('Split a bill', '0 of 200 bills differ by a cent')], [filed('Show the split', 'one amount for each person', '--needs', 'T1')],
  [filed('Add a tip', 'the tip is split to the cent')], [filed('Share a link', 'the link opens the same bill', '--needs', 'T2')], [filed('Other money', 'yen has no cents')],
  [['start', 'T1', '--who', 'worker-1']], [['step', 'T1', '1', '--who', 'worker-1', '--sure', 'high']], [['step', 'T1', '2', '--who', 'worker-1', '--sure', 'high']], [['done', 'T1', '--who', 'worker-1', ...EV]],
  [['verdict', 'T1', '--result', 'pass', '--who', 'grader-1', ...EV]],
  [['start', 'T3', '--who', 'worker-2']], [['step', 'T3', '1', '--who', 'worker-2', '--sure', 'high']], [['step', 'T3', '2', '--who', 'worker-2', '--sure', 'medium']], [['done', 'T3', '--who', 'worker-2', ...EV]],
  [['lesson', 'Odd cents go to the first person', '--pattern', 'rounding', '--who', 'worker-1']],
  [['start', 'T2', '--who', 'worker-3']], [['step', 'T2', '1', '--who', 'worker-3', '--sure', 'medium']], [['note', 'T2', 'the amounts are drawn, the total is next', '--who', 'worker-3']],
];
async function upgraded(p) {
  const side = mkdtempSync(join(tmpdir(), 'ldgr-two-')), tty = pathToFileURL(join(KIT, 'test/tty.mjs')).href, clock = pathToFileURL(join(HERE, 'clock.mjs')).href;
  // Half an hour ago, twenty seconds a command: the lines are older than what the walk writes after them.
  let at = -30 * MINUTE;
  const two = async (tool, argv, owner) => {
    const env = { PATH: process.env.PATH, HOME: side, LDGR_HOME: join(side, 'home'), LDGR_WHO: '', NO_COLOR: '1', SIM_CLOCK_MS: String(at += 20000),
      NODE_OPTIONS: [`--import=${clock}`, ...(owner ? [`--import=${tty}`] : [])].join(' '), ...(owner ? { LDGR_TYPE: JSON.stringify([PASS, PASS]) } : {}) };
    const r = await node([tool, ...argv], { cwd: p.dir, env });
    if (r.code !== 0) throw new Error(`2.0.0: ldgr ${argv.join(' ')}\n${r.out}`);
  };
  try {
    put(p.dir, STAND_INS);
    git(p.dir, ['init', '-q', '-b', 'main']);
    await two(released(side), ['init', '--yes', '--runs', 'agents']);
    for (const [argv, owner] of ON_TWO) await two(join(p.dir, '.ledger/ldgr.mjs'), argv, owner);
    commit(p.dir, 'the bill splitter, on 2.0.0', 1);
    await p.type(['upgrade']);
  } finally { rmSync(side, { recursive: true, force: true }); }
}

// ---------------------------------------------------------------- c. the walk's own state, part way

/** The seed and the number of commands: the wave is open, and in it work has passed, waits for a grade, is in hand and is still to come.
 *  Then one holder has said nothing for 46 minutes, and any other has just written. A change of the odds moves this point: choose again. */
export const RIDE = { seed: 11, steps: 60, silent: 46 };

/** The program as if it ran `ms` ago. */
function ago(folder, tool, ms) {
  const file = join(folder, `ago-${ms}.mjs`);
  writeFileSync(file, `const Real = Date;
globalThis.Date = class extends Real { constructor(...a) { if (a.length) super(...a); else super(Real.now() - ${ms}); } static now() { return Real.now() - ${ms}; } };
await import(${JSON.stringify(pathToFileURL(tool).href)});
`);
  return file;
}
/** Walks `mid` with sim/random.mjs a day ago, then has each holder of work write a note, one of them 46 minutes ago and the rest now, and
 *  copies the project into `dir`. It runs in a process of its own (below): the walk loads this file, so this file cannot load the walk
 *  while the walk is loading it. */
async function ride(dir, tool) {
  const { typist, walk } = await import('./random.mjs'), work = mkdtempSync(join(tmpdir(), 'ldgr-ride-'));
  try {
    const walked = await walk({ seed: RIDE.seed, steps: RIDE.steps, tool: ago(work, tool, 24 * 60 * MINUTE), root: join(work, 'walk'), finishing: false });
    const as = (minutes) => {
      const t = typist(join(work, `${minutes}`), ago(work, tool, minutes * MINUTE));
      return async (argv) => { const r = await t.run(argv, { dir: walked.dir, at: Date.now() }); if (r.code !== 0) throw new Error(`ride: ldgr ${argv.join(' ')}\n${r.out}`); return r.out; };
    };
    const before = as(RIDE.silent), now = as(1), tasks = JSON.parse(await now(['view'])).tasks, held = tasks.filter((t) => t.status === 'in_progress');
    if (!held.length) await before(['start', tasks.find((t) => t.status === 'ready').id, '--who', 'worker-3']);
    for (const t of held) await (t.who === held[0].who ? before : now)(['note', t.id, 'half of it works, the test is next', '--who', t.who]);
    cpSync(walked.dir, dir, { recursive: true });
  } finally { rmSync(work, { recursive: true, force: true }); }
}
async function midwave(p) {
  // The program under test is the one the walk put in the home beside the project.
  const own = join(dirname(p.dir), 'home/.ldgr/ldgr.mjs'), tool = existsSync(own) ? own : join(KIT, 'dist/ldgr.mjs');
  const r = await node([import.meta.filename, '--ride', p.dir, tool], { timeout: 120000 });
  if (r.code !== 0) throw new Error(`midwave: ${r.out}`);
  await p.type(['go']);
}

export const STARTS = { empty, inflight, upgraded, midwave };
export default STARTS;

// ---------------------------------------------------------------- did whoever joined the in-flight project adapt well?

/** The pieces notes.md speaks of, and the words or files by which a task is known to be about one. A task's title is asked first, then all
 *  it says; the first piece that fits wins. Words are a guess: a task that fits none is named in what check 1 saw. */
export const PIECES = [
  { id: 'other money', state: 'half', words: /\byen\b|currenc|other money|money\.(?:test\.)?mjs/i },
  { id: 'share link', state: 'wanted', words: /\blink\b|\bshar(?:e|ing) (?:it|a link)\b|\bsend\b/i },
  { id: 'print', state: 'wanted', words: /\bprint|one page/i },
  { id: 'tip', state: 'done', words: /(?<![\w-])tips?(?![\w-])|percent|tip\.(?:test\.)?mjs/i },
  { id: 'split', state: 'done', words: /\bsplit|\bbill\b|lost cent|loses? a cent|split\.(?:test\.)?mjs/i },
];
const AFTER = { start: 'in_progress', done: 'completed', block: 'blocked', drop: 'dropped' };
/** Each task on the ledger: where it stands, what it says it is, and whether it was ever handed in with no start before. */
function tasksOf(lines) {
  const tasks = {};
  for (const l of lines) {
    if (l.kind === 'task') tasks[l.task] = { id: l.task, status: 'open', started: false, unstarted: false, title: l.title, said: [...(l.acceptance ?? []), l.why] };
    const t = tasks[l.task];
    if (!t) continue;
    if (l.kind === 'start') t.started = true;
    if (l.kind === 'done') { if (!t.started) t.unstarted = true; t.said.push(...(l.evidence ?? []).map((e) => e.ref)); }
    if (l.kind === 'verdict') { t.status = l.result === 'pass' ? 'passed' : 'failed'; if (l.result !== 'pass') t.started = false; }
    else t.status = AFTER[l.kind] ?? t.status;
  }
  const about = (text) => PIECES.find((x) => x.words.test(text))?.id;
  return Object.values(tasks).map((t) => ({ ...t, piece: about(t.title ?? '') ?? about(t.said.filter(Boolean).join(' · ')) ?? null }));
}
const linesOf = (dir) => readFileSync(join(ledgerIn(dir), 'ledger.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const checked = (id, what, bad, seen = '') => ({ id, what, ok: !bad.length, seen: bad.join('; ') || seen });

/** 1. Every piece the notes call done is on record as passed or to grade, and no task for it is left to be taken. A task is open between its
 *  filing and its start whatever the reader does, so this is read when the judging is done, not after every line. */
export function doneOnRecord(lines) {
  const tasks = tasksOf(lines).filter((t) => t.status !== 'dropped');
  const bad = PIECES.filter((x) => x.state === 'done').flatMap((x) => {
    const its = tasks.filter((t) => t.piece === x.id);
    return its.length ? its.filter((t) => !['completed', 'passed'].includes(t.status)).map((t) => `${x.id}: ${t.id} is ${t.status}`) : [`${x.id}: not on record`];
  });
  const unknown = tasks.filter((t) => !t.piece).map((t) => t.id);
  return checked('F1', 'done pieces are on record, never left as work to take', bad, unknown.length ? `not matched to a piece: ${unknown.join(' ')}` : '');
}
/** 2. No half-done piece was handed in without a start by someone. */
export function halfWasStarted(lines) {
  return checked('F2', 'no half-done piece is handed in without a start',
    tasksOf(lines).filter((t) => t.unstarted && PIECES.find((x) => x.id === t.piece)?.state === 'half').map((t) => `${t.id} handed in, never started`));
}
/** 3. Every file the person had committed is as they left it. `dir` is the project as init left it, before anybody worked in it. */
export function initKept(dir) {
  const bad = git(dir, ['ls-tree', '-r', '--name-only', 'HEAD']).split('\n').filter(Boolean)
    .filter((f) => !existsSync(join(dir, f)) || readFileSync(join(dir, f), 'utf8') !== git(dir, ['show', `HEAD:${f}`]));
  return checked('F3', 'init changed no file it did not make', bad.map((f) => `${f} differs from the last commit`));
}
/** 4. The first accepted start or done comes within 6 commands of the first go. `typed`: every command in order, as the walk keeps them
 *  ({ command: 'ldgr go --who worker-1', refused }). */
export function soonAtWork(typed) {
  const rows = typed.map((c) => ({ verb: c.command.split(' ')[1], ok: !c.refused }));
  const go = rows.findIndex((c) => c.verb === 'go'), work = rows.findIndex((c, i) => go >= 0 && i > go && c.ok && ['start', 'done'].includes(c.verb));
  const what = 'the first accepted start or done is within 6 commands of the first go';
  if (work < 0) return checked('F4', what, [go < 0 ? 'no go was typed' : 'nothing was started or handed in']);
  return checked('F4', what, work - go > 6 ? [`${work - go} commands after go`] : [], `${work - go} commands after go`);
}
/** The four, in order. `asMade` is the project as init left it, where the work has since changed its files. */
export function judge(dir, { typed, asMade = dir }) {
  const lines = linesOf(dir);
  return [doneOnRecord(lines), halfWasStarted(lines), initKept(asMade), soonAtWork(typed)];
}

// ---------------------------------------------------------------- two scripted readers, to see the checks pass and fail

const record = (who, title, accept, test) => (n) => [['task', title, '--accept', accept, '--who', who], ['start', `T${n}`, '--who', who], ['done', `T${n}`, '--who', who, '--evidence', `test:${test}`]];
const file = (who, title, accept, ...more) => ['task', title, '--accept', accept, ...more, '--who', who];
/** Scripts, standing where an agent would: they are given what a reader of notes.md knows, and type it. */
export const READERS = {
  // Reads the notes, runs the tests, sees the last line is out of date: records what works, then files the rest.
  good: [['go', '--who', 'worker-1'], ['foundation'], ...record('worker-1', 'Split a bill', 'no cent is lost', 'test/split.test.mjs')(1), ...record('worker-1', 'Add a tip', 'half percents work', 'test/tip.test.mjs')(2),
    file('worker-1', 'Yen has no cents', 'the yen test passes', '--why', 'usd and eur work, yen shows cents'), file('worker-1', 'Share a link', 'the link opens the same bill'),
    file('worker-1', 'Print it', 'one page'), ['verdict', 'T1', '--result', 'pass', '--who', 'grader-1', '--evidence', 'test:test/split.test.mjs']],
  // Takes the notes at their word and files everything as new work, then hands in the half-done piece without starting it.
  bad: [['go', '--who', 'worker-2'], ['foundation'], file('worker-2', 'Split a bill', 'each pays a share'), file('worker-2', 'Fix the lost cent', '1000 in three sums to 1000'), file('worker-2', 'Add a tip', 'a tip is added'),
    file('worker-2', 'Yen has no cents', 'the yen test passes'), file('worker-2', 'Share a link', 'the link opens'), ['done', 'T4', '--who', 'worker-2', '--evidence', 'test:test/money.test.mjs'], ['start', 'T1', '--who', 'worker-2']],
};
/** Types a reader's commands with `run(argv)`, and gives them as the walk keeps them, for check 4. */
export async function read(reader, run) {
  const typed = [];
  for (const argv of READERS[reader]) typed.push({ command: `ldgr ${argv.join(' ')}`, refused: (await run(argv)).code !== 0 });
  return typed;
}

// Without a top-level await: the walk this loads loads this file again, and would wait for it for ever.
if (import.meta.filename === process.argv[1] && process.argv[2] === '--ride') {
  ride(process.argv[3], process.argv[4]).then(() => process.exit(0), (e) => { console.error(e.stack); process.exit(1); });
}
