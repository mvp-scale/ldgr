// The random guided walk (sim/RANDOM.md): many seeds of drawn moves on the map of How it works, typed with the shipped program, and ten
// checks, I0 to I9, after the steps. A move is a station of console/callmap.js. Most moves are a line the screen just printed, the rest are
// wrong turns. Beside the agents: a lead, the owner at a stand-in terminal, a clock and two starts at once. A check that breaks is cut to its
// shortest commands and kept as a run the Replay plays.
//   node sim/random.mjs [--seeds 10] [--steps 300] [--seed 7] [--ldgr <dist/ldgr.mjs>] [--start <name>] [--out <folder>] [--name <name>]
// Exits 1 when a check breaks, or a fault listed as known no longer shows. Every project is made under /tmp with a home of its own.
import '../test/own-home.mjs';
import { ledgerIn } from '../test/folder.mjs';
import { spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { LINES, STOPS } from '../console/callmap.js';
import { callOf, routeOf } from './route.mjs';
import { loadOf, toldBy } from './typed.mjs';

/** The odds, from real use where there is any (sim/RANDOM.md). Another module fills them later. */
export const ODDS = {
  who: { agent: 54, team: 14, lead: 12, owner: 8, clock: 6, two: 4 },      // who moves next
  // Set by hand: the lead names itself when it reads a team's brief; a file is a workflow, or a task takes a skill.
  named: 0.25, workflow: 0.5, skill: 0.5,
  // From real use by `node sim/odds.mjs` (31 Dec 2026, 1,087 calls); `wrong` is set by hand, higher than real, so that each check is tried.
  brief: 0.82,       // reads the brief after go
  follow: 0.81,      // types a line its screen printed; else a wrong turn
  stays: 0.2,        // not cleared: follows the answer's own next: line
  fail: 0.43,        // a grade fails
  cost: 0.78,        // a cost line after a hand-in
  obeys: 0.8,        // the owner does what the screen asks of them
  // The next station among those printed, where not 1.
  next: { verdict: 6, done: 2.3, step: 4.3, start: 1.7, postmortem: 1.4, answer: 2, lesson: 2, block: 0.1, note: 2.5, handoff: 0.5, task: 0.4, wave: 0.1, goal: 0.1, measure: 0.5, lock: 0.1, ceremony: 0.6 },
  // The scenario: which lines of the map are open, and how often each is ridden off the screen. 0 shuts a line.
  open: { loop: 6, plan: 2, research: 2, stop: 2, ask: 2, failed: 2, finish: 2 },
  wrong: { start: 4, bare: 3, other: 3, self: 4, caps: 12, step: 2, note: 3, brief: 1, block: 2, drop: 6, again: 3, second: 8, cost: 4, fail: 2, typo: 2, why: 2, answer: 2, late: 3, station: 12 },
  minutes: [5, 60], tasks: 9,
  // Set by hand, both: the weight of the line that asks the owner for a goal, and how often the owner lets held work go.
  nobody: 4, excepts: 0.15,
};

/** Faults of 3.0.0 known and being mended: counted and named, and no new one hides behind them. `words` are what the screen and the answer
 *  say; `probe` are the shortest commands, typed on the start `mid`. A probe that no longer breaks fails the run: take the entry out. */
const EV = ['--evidence', 'test:proof.test.mjs'];
export const KNOWN = [];

const HERE = import.meta.dirname, KIT = join(HERE, '..');
const CLOCK = pathToFileURL(join(HERE, 'clock.mjs')).href, TTY = pathToFileURL(join(KIT, 'test/tty.mjs')).href;
export const PASS = 'four plain words on a shelf';
const TICK = 17000, MOST = 30000;
/** Everybody is named by what they do and a number; the owner is `owner`. The lead of a wave is its captain. */
const LEAD = 'captain-1', AGENTS = ['worker-1', 'worker-2', 'worker-3', 'grader-1'];
/** Verbs the walk never types: they set up a machine, wait, serve, or run what is recorded. */
const NEVER = new Set(['serve', 'install', 'init', 'upgrade', 'key', 'module', 'draft', 'release', 'claude', 'report', 'verify', 'verify-all', 'versions', 'runs', 'run', 'rerun']);
const READS = new Set(['go', 'brief', 'ready', 'lessons', 'rules', 'view', 'check', 'help']);
export const isRead = (a) => READS.has(a[0]) || (['standards', 'foundation'].includes(a[0]) && a.length === 1);
/** Who may still come: a worker cleared for good never does. */
const agentsOf = (w) => [...w.workers, 'grader-1'].filter((n) => !w.gone.has(n));
const norm = (w) => String(w ?? '').trim().toLowerCase();
const cents = (x) => Math.round(x * 1000) / 1000;
const taskIn = (a) => a.find((w) => /^[TB]\d+$/.test(w)) ?? null;
export const quote = (a) => a.map((x) => (/^[\w@%+=:,./-]+$/.test(x) ? x : `"${x.replace(/(["\\$`])/g, '\\$1')}"`)).join(' ');
const linesOf = (text) => text.split('\n').filter(Boolean).map((l) => JSON.parse(l));

// ---------------------------------------------------------------- the draw: one seed, one run

export function drawer(seed) {
  let s = (Math.imul(seed + 1, 2654435761) >>> 0) || 1;
  const rnd = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  let said = 0;
  const weigh = (rows) => { let x = rnd() * rows.reduce((n, [, w]) => n + w, 0); for (const [v, w] of rows) { x -= w; if (x < 0) return v; } return rows.at(-1)?.[0]; };
  return { rnd, weigh, chance: (p) => rnd() < p, pick: (a) => a[Math.floor(rnd() * a.length)],
    sentence: () => `${['the list is drawn', 'half of it works', 'the test is written', 'odd cents go first'][Math.floor(rnd() * 4)]} ${++said}` };
}

// ---------------------------------------------------------------- the program under test, in a home of its own

/** The program in a made-up home under `root`, and how a command is typed with it. `at` is the time the command reads. */
export function typist(root, tool) {
  const home = join(root, 'home'), own = join(home, '.ldgr'), prog = join(own, 'ldgr.mjs');
  mkdirSync(own, { recursive: true });
  // Put there once: tries side by side share the home. A program built to one file is copied; the source is started where it is.
  const source = basename(dirname(resolve(tool))) === 'bin';
  if (!existsSync(prog)) source ? writeFileSync(prog, `import ${JSON.stringify(pathToFileURL(resolve(tool)).href)};\n`) : cpSync(tool, prog);
  const envOf = (at, owner, typed = [PASS, PASS]) => ({ PATH: process.env.PATH, HOME: home, LDGR_HOME: own, LDGR_WHO: '', NO_COLOR: '1', SIM_CLOCK_MS: String(at - Date.now()),
    NODE_OPTIONS: [`--import=${CLOCK}`, ...(owner ? [`--import=${TTY}`] : [])].join(' '), ...(owner ? { LDGR_TYPE: JSON.stringify(typed) } : {}) });
  const start = (argv, dir, at, owner, typed) => spawn(process.execPath, [prog, ...argv], { cwd: dir, env: envOf(at, owner, typed), timeout: MOST, killSignal: 'SIGKILL' });
  // Nothing is typed into a command's input, so it is closed. One that stays up (`serve`) is stopped once `until` shows, as taken.
  const run = (argv, { dir, at, owner = false, until = null, typed }) => new Promise((done) => {
    const c = start(argv, dir, at, owner, typed); let out = '', up = false;
    const hear = (d) => { out += d; if (until?.test(out)) { up = true; c.kill('SIGKILL'); } };
    c.stdin.end(); c.stdout.on('data', hear); c.stderr.on('data', hear);
    c.on('close', (code) => done({ code: up ? 0 : code, out }));
  });
  /** One kept console server for the project: its /api/state, and how to stop it. */
  const serve = (dir) => new Promise((ok, no) => {
    const c = spawn(process.execPath, [prog, 'serve', '--port', '0'], { cwd: dir, env: envOf(Date.now(), false) }); let out = '';
    const stop = () => { process.off('exit', stop); c.kill('SIGKILL'); };
    process.on('exit', stop);
    const late = setTimeout(() => { stop(); no(new Error(`serve did not start: ${out}`)); }, MOST);
    c.stderr.on('data', (d) => { out += d; });
    c.stdout.on('data', (d) => { out += d; const url = /console: (\S+)/.exec(out)?.[1]; if (url) { clearTimeout(late); ok({ stop, state: async () => (await fetch(`${url}api/state`)).json() }); } });
    c.on('close', () => { clearTimeout(late); no(new Error(`serve ended: ${out}`)); });
  });
  return { run, serve };
}
const ledgerOf = (dir) => { try { return readFileSync(join(ledgerIn(dir), 'ledger.jsonl'), 'utf8'); } catch { return ''; } };

// ---------------------------------------------------------------- the starts: each makes a project, the same every time

const task = (title, accept, ...more) => ['task', title, '--accept', accept, '--step', 'build it', '--step', 'prove it', '--who', LEAD, ...more];
/** `mid`: a project of six tasks, a goal, a wave with a budget, and the owner's yes. [command, typed by the owner] */
const MID = [
  [['init', '--yes', '--runs', 'agents']], [['key', '--who', 'owner'], true], [['module', 'on', 'spend']],
  [['goal', 'Every bill splits to the cent', '--measure', 'bills that do not add up', '--target', '0 of 200', '--who', LEAD]],
  [['standards', '--start', 'base', '--who', LEAD]], [['wave', 'W1', '--title', 'Split', '--goal', 'A bill is split and shown', '--who', LEAD]],
  [['foundation', 'yes', '--who', 'owner'], true], [['budget', 'W1', '2', 'the first plan', '--who', 'owner'], true],
  [task('Split a bill', '0 of 200 bills differ by a cent', '--wave', 'W1')], [task('Show the split', 'one amount for each person', '--wave', 'W1', '--needs', 'T1')],
  [task('Share a link', 'the link opens the same bill', '--wave', 'W1', '--needs', 'T2')], [task('Add a tip', 'the tip is split to the cent', '--wave', 'W1')],
  [task('Other money', 'yen has no cents')], [task('Print it', 'one page', '--needs', 'T5')],
];
export const STARTS = {
  async mid(p) {
    p.file('proof.test.mjs', '// proof\n'); p.file('notes.md', 'notes\n');
    for (const [a, owner] of MID) await p.type(a, { owner });
  },
};
/** A start by name: one of these, or one of sim/starts.mjs. */
async function startNamed(name) {
  const more = join(HERE, 'starts.mjs'), all = { ...STARTS, ...(existsSync(more) ? (await import(pathToFileURL(more).href)).STARTS : {}) };
  if (!Object.hasOwn(all, name)) throw new Error(`no start "${name}": ${Object.keys(all).join(', ')}`);
  return all[name];
}

// ---------------------------------------------------------------- what a screen prints to type

/** One word of a printed command: quoted, or bare, where <a place for a word> stays one word. */
const WORD = /\s*("[^"]*"|(?:<[^<>]*>|[^\s<>"])+)/y;
const ARGUMENT = /^(?:-|<|[A-Z]+\d*$|\d+$|(?:all|yes|none|pitch|domain|journey|still)$|.*\|)/;
function wordsFrom(text) {
  const words = []; let length = 0; WORD.lastIndex = 0;
  for (let m; (m = WORD.exec(text));) {
    const quoted = m[1].startsWith('"'), bare = quoted ? m[1].slice(1, -1) : m[1].replace(/[.;:,)]+$/, '');
    if (words.length && !quoted && !ARGUMENT.test(bare) && !words.at(-1).t.startsWith('--')) break;
    words.push({ t: bare, q: quoted }); length = WORD.lastIndex;
    if (!quoted && bare !== m[1]) break;
  }
  return { words, length };
}
/** Every command a screen shows: its words, what stands before it on its line, and the line. */
export function printed(out) {
  const whole = [];
  for (const l of out.replace(/node \S*ldgr\.mjs/g, 'ldgr').split('\n')) if (/^ {9}\S/.test(l) && whole.length) whole[whole.length - 1] += ` ${l.trim()}`; else whole.push(l);
  const found = [];
  for (const line of whole) {
    let end = 0;
    for (const m of line.matchAll(/(?<![\w./-])ldgr (?=[a-z])/g)) {
      if (m.index < end) continue;
      const { words, length } = wordsFrom(line.slice(m.index + 5)), cond = line.slice(end, m.index).replace(/^\s*(?:next:|fix:)?\s*/, '').trim();
      end = m.index + 5 + length;
      // A line that ends in "..." goes on: it shows the form, and is not one to type as it stands.
      if (words.length) found.push({ cond, words, text: line.trim(), more: /^\s*\.\.\./.test(line.slice(end)) });
    }
  }
  return found;
}
/** A misspelt flag is answered with the command's short form, which names T1 whatever was typed: it shows how the command is written, so
 *  whoever follows it puts their own task in, and no refusal of it is judged. */
export function screenOf({ a, out }) {
  if (!/^refused: \S+ does not take /.test(out)) return printed(out);
  const own = taskIn(a);
  return printed(own ? out.replace(/^( +fix: ldgr \S+) [TB]1\b/m, `$1 ${own}`) : out).map((p) => ({ ...p, form: true }));
}
const FOR_OWNER = /the owner(?:'s yes| (?:types|answers|raises|says|sets))|owner (?:can free|may raise|raise)|their own terminal/i;
/** Who a printed line is for: the owner, another agent, nobody (it waits), or whoever reads it. */
export function readerOf({ cond, words }) {
  const said = words.map((w) => w.t);
  if (said.includes('--wait') || said[0] === 'key') return 'none';
  if (FOR_OWNER.test(cond) || said[0] === 'exception' || (said[0] === 'foundation' && said[1] === 'yes') || said.join(' ').includes('--who owner')) return 'owner';
  return /different agent/i.test(cond) ? 'other' : 'agent';
}
/** Whether this name may not grade the task: it did some of the work, or wrote on it while it was open. */
const hadHand = (t, who) => t.hands.has(norm(who)) || t.wrote.has(norm(who));
/** Whether a refusal of this line is a fault: it was for this reader, and hangs on nothing that may not be so. A line that leaves the name
 *  open may still be for one agent only: the holder's work, a proposal from a task in hand, or a grade by somebody with no hand in it. */
export function judged(line, a, who, model, as) {
  if (line.form || line.more || readerOf(line) !== as || /^(?:(?:When|Once|If) (?:[TB]\d+|it is|they)\b|After\b)/.test(line.cond)) return false;
  const holds = (t) => t?.status === 'in_progress' && norm(t.who) === norm(who), from = model.tasks[a[a.indexOf('--from') + 1]];
  if (a.includes('--from') && from && !holds(from)) return false;
  const t = model.tasks[taskIn(a)], open = line.words.some((w) => w.t === '<you>' || ROLE.test(w.t));
  if (t && open && ['done', 'step', 'note'].includes(a[0]) && t.status === 'in_progress' && !holds(t)) return false;
  // A screen that names no reader offers the answer to whoever did not ask.
  if (open && a[0] === 'answer' && t?.asker === norm(who)) return false;
  return !(t && /not your work|to fail/i.test(line.cond) && hadHand(t, who));
}

const ROLE = /^<(?:worker|holder|member|scout|captain)>$/;
const BLANK = /max \d|\d-\d words|what |why|one sentence|your answer|^\.\.\.$|<|where you saw|the exact|how to|a rule/;
const PLACES = [['<file>', 'proof.test.mjs'], ['<page>', 'example.com'], ['<where you saw it>', 'notes.md'], ['type:ref', 'file:notes.md']];
/** More than one name for a tool, so that a task does not always propose the same. */
const TOOLS = ['node', 'bun', 'deno', 'sqlite'];
const ONE = { '<tool>|none': (x) => x.d.pick(TOOLS), '<area>|all': () => 'all', '<area>': () => 'money', '<tag>': () => 'rounding', '<phase>': () => 'Split: a bill' };
const CAUSES = ['skill', 'tool', 'task-definition', 'other'];
/** Quoted places whose words must have a shape. */
const QUOTED = [['<agent>', (x) => `${x.who}: it knows the code`], ['<tool>', (x) => x.d.pick(TOOLS)], ['<other>', () => 'perl: not needed here']];
function fillWord({ t, q }, x) {
  if (t === '<you>') return x.who;
  if (q) return QUOTED.find(([place]) => t.includes(place))?.[1](x) ?? (BLANK.test(t) ? x.d.sentence() : t);
  if (t === '<usd>' || t === '<usd|none>') return String(x.usd);
  if (t === '<n>') return String(Math.round(1 + x.d.rnd() * 60) / 100);
  if (t === '<cause>') return x.d.pick(CAUSES);
  if (ONE[t]) return ONE[t](x);
  if (t === 'pass|fail') return x.d.chance(x.fail) ? 'fail' : 'pass';
  const choice = /^<?([\w-]+(?:\|[\w-]+)+)>?$/.exec(t)?.[1];
  if (choice) return x.d.pick(choice.split('|'));
  const out = PLACES.reduce((w, [place, put]) => w.replace(place, put), t);
  return out.includes('<') ? null : out;
}
/** A printed line with its blanks filled, as this agent would type it; null where a blank has nothing to go in it. */
export function fill(words, x) {
  const a = words.map((w, i) => {
    const flag = words[i - 1]?.t;
    if (flag === '--now') return '0 of 200';
    // A team's line that is not the reader's names the role that signs it.
    if (flag === '--who' && ROLE.test(w.t)) return x.who;
    // Tokens are a whole number; money and the rest may hold cents.
    return flag === '--tokens' && w.t === '<n>' ? String(1 + Math.floor(x.d.rnd() * 90000)) : fillWord(w, x);
  });
  if (a.includes(null)) return null;
  if (a[0] === 'verdict' && a.includes('fail') && !a.some((w, i) => i > 1 && / /.test(w))) a.push('one cent is lost on 1000 for 3');
  if (!isRead(a) && !a.includes('--who')) a.push('--who', x.who);
  return a;
}

// ---------------------------------------------------------------- the moves: a printed line, a station off the screen, a wrong turn

const lineWeight = (call) => Math.max(0, ...LINES.filter((l) => l.calls.includes(call)).map((l) => ODDS.open[l.id] ?? 0));
const nextWeight = (call) => (lineWeight(call) ? ODDS.next[call] ?? 1 : 0.1);
const usdFor = (x, id) => Math.ceil((id?.[0] === 'W' ? x.model.byWave[id] : x.model.byTask[id]) ?? 0) + 1 + Math.floor(x.d.rnd() * 3);

/** The line a screen prints when nobody can name a goal: it is taken far more often than another question, so that it is tried. */
const ASKS_OWNER = /(?:Nobody can name one|ask the owner on)/;
/** One of the printed lines, drawn by the station it rides to, filled. `as` is who reads: 'agent' or 'owner'. */
export function follow(pool, who, x, { as = 'agent', writes = false } = {}) {
  const usable = pool.filter((p) => { const r = readerOf(p); return r !== 'none' && (as === 'owner' ? r === 'owner' : r === 'agent') && !NEVER.has(p.words[0].t); });
  const changing = writes ? usable.filter((p) => !isRead(p.words.map((w) => w.t))) : [], from = changing.length ? changing : usable;
  if (!from.length) return null;
  const p = x.d.weigh(from.map((l) => [l, ASKS_OWNER.test(l.cond) ? ODDS.nobody : nextWeight(callOf(`ldgr ${l.words.map((w) => w.t).join(' ')} `))]));
  const a = fill(p.words, { who, d: x.d, model: x.model, fail: ODDS.fail, usd: usdFor(x, p.words[1]?.t) });
  return a && { a, who, owner: as === 'owner', why: 'follow', from: { ...p, judged: judged(p, a, who, x.model, as) } };
}

const any = (x, keep = () => true) => x.d.pick(Object.values(x.model.tasks).filter(keep).map((t) => t.id)) ?? x.d.pick(Object.keys(x.model.tasks)) ?? 'T1';
const wave = (x) => x.d.pick(Object.keys(x.model.waves)) ?? 'W1';
/** What the words of the map's own example stand for in this project. */
const IN_PLACE = {
  T1: (x) => any(x, (t) => !['passed', 'dropped'].includes(t.status)), T3: (x) => any(x), W1: wave, G1: () => 'G1', K1: () => 'K1',
  'test:<file>': () => 'test:proof.test.mjs', 'url:<page>': () => 'url:example.com', '<tool>': (x) => x.d.pick(TOOLS),
};
const newWave = (x) => `W${Object.keys(x.model.waves).length + 1}`;
/** A station as the map shows it, typed by somebody no screen sent there. */
export function station(call, who, x) {
  const words = wordsFrom(STOPS[call].type.slice(5)).words.map((w) => w.t);
  // Whoever the map's example is signed by, it is signed here by the one who types it.
  const a = words.map((w, i) => (words[i - 1] === '--who' ? who : w === '1' && call === 'step' ? String(1 + Math.floor(x.d.rnd() * 3)) : call === 'wave' && w === 'W1' ? newWave(x) : IN_PLACE[w] && words[i - 1] !== '--title' ? IN_PLACE[w](x, who) : w));
  if (call === 'recon') a[1] = `Recon: money ${x.d.sentence()}`;
  if (call === 'task') {
    a[1] = `More work ${x.d.sentence()}`;
    const skills = x.patterns?.skills ?? [];
    a.push(...(skills.length && x.d.chance(ODDS.skill) ? ['--skill', x.d.pick(skills)] : ['--step', 'build it', '--step', 'prove it']), ...(x.d.chance(0.4) ? ['--needs', any(x)] : []));
  }
  if (!a.includes('--who') && !isRead(a)) a.push('--who', who);
  return { a, who, owner: who === 'owner', why: 'wrong' };
}
const lineToRide = (x) => x.d.weigh(LINES.filter((l) => ODDS.open[l.id]).map((l) => [l, ODDS.open[l.id]]));

/** A task that waits for its grade, one of this agent's where there is one; and a name that had a hand in it, to try the grade nobody may give. */
const done = (x, who) => {
  const waits = Object.values(x.model.tasks).filter((t) => t.status === 'completed'), mine = waits.filter((t) => t.hands.has(who));
  return x.d.pick((mine.length ? mine : waits).map((t) => t.id)) ?? any(x);
};
const hand = (x, id, who) => { const hands = [...(x.model.tasks[id]?.hands ?? [])]; return hands.includes(who) ? who : x.d.pick(hands) ?? who; };
const ownGrade = (x, who, spelt) => { const id = done(x, who); return ['verdict', id, '--result', 'pass', '--who', spelt(hand(x, id, who)), ...EV]; };
const WRONG = {
  start: (who, x) => ['start', any(x), '--who', who],
  bare: (who, x) => ['done', any(x, (t) => t.who === who), '--who', who],
  other: (who, x) => ['done', any(x), '--who', who, ...EV],
  self: (who, x) => ownGrade(x, who, (name) => name),
  caps: (who, x) => ownGrade(x, who, (name) => x.d.pick([name.toUpperCase(), ` ${name}`, `${name[0].toUpperCase()}${name.slice(1)}`])),
  step: (who, x) => ['step', any(x), '9', '--who', who, '--sure', 'high'],
  // More work for somebody who has some: what a cleared agent holds is then more than one.
  second: (who, x) => ['start', any(x, (t) => t.status === 'open' && t.needs.every((n) => ['passed', 'dropped'].includes(x.model.tasks[n]?.status))), '--who',
    x.d.pick(Object.values(x.model.tasks).filter((t) => t.status === 'in_progress').map((t) => t.who)) ?? who],
  note: (who) => ['note', 'what is done and what is next', '--who', who],
  brief: () => ['brief', 'T99'],
  block: (who, x) => ['block', any(x), 'Which colour?', '--who', who],
  drop: (who, x) => ['drop', any(x), 'not wanted', '--who', who],
  again: (who, x) => x.last ?? ['go'],
  cost: (who, x) => ['cost', '--usd', String(Math.round(x.d.rnd() * 90) / 100), '--tokens', String(Math.floor(x.d.rnd() * 90000)), '--vendor', 'subscription', '--task', any(x), '--who', who],
  fail: (who, x) => ['verdict', any(x), '--result', 'fail', '--who', who, ...EV, 'not what was asked'],
  typo: (who, x) => ['done', any(x), '--who', who, '--evidnce', 'test:proof.test.mjs'],
  why: (who, x) => ['postmortem', any(x), '--cause', 'skill', '--resolution', 'retry', '--who', who, ...EV, 'it slipped'],
  answer: (who, x) => ['answer', any(x, (t) => t.status === 'blocked'), 'the round one', '--who', who],
  late: (who, x) => ['note', any(x), x.d.sentence(), '--who', who],
};
export function wrong(who, x) {
  const kind = x.d.weigh(Object.entries(ODDS.wrong));
  if (kind === 'station') return { ...station(x.d.pick(lineToRide(x).calls), who, x), mistake: true };
  return { a: WRONG[kind](who, x), who, why: 'wrong', mistake: true };
}
const costLine = (id, who, x) => ({ a: ['cost', '--usd', String(Math.round(1 + x.d.rnd() * 60) / 100), '--tokens', String(Math.floor(x.d.rnd() * 90000)), '--vendor', 'subscription', '--task', id, '--who', who], who, why: 'cost' });

/** "A different agent: ..." is said to the one who finished, to pass on: it reaches the next agent with no hand in that work. */
export function passedOn(relay, who, model) {
  const t = relay && model.tasks[relay.task];
  return t?.status === 'completed' && !hadHand(t, who) ? [{ ...relay.line, cond: '' }] : [];
}

/** One agent's session, cleared before it: `screen` is what `go --who <name>` printed. It yields each command and is given the answer, so
 *  that a real agent can be put in its place. Drawn: perhaps the brief, one move, and sometimes a second from the answer's own lines. */
export async function* session(name, screen, x) {
  let pool = [...printed(screen), ...passedOn(x.relay, name, x.model)];
  const briefs = pool.filter((p) => p.words[0].t === 'brief');
  if (briefs.length && x.d.chance(ODDS.brief)) { const read = follow(briefs, name, x); if (read) pool = [...screenOf(yield read), ...pool]; }
  for (let turn = 0; turn < 2 && pool.length; turn++) {
    const move = x.d.chance(ODDS.follow) ? follow(pool, name, x, { writes: true }) : wrong(name, x);
    if (!move) return;
    const r = yield move;
    if (move.a[0] === 'done' && r.code === 0 && x.d.chance(ODDS.cost)) yield costLine(move.a[1], name, x);
    if (!x.d.chance(ODDS.stays)) return;
    pool = screenOf(r);
  }
}

/** The lead: reads go, then does what it says, or files and closes work off the map. */
async function* leads(screen, x) {
  const pool = printed(screen), stations = [['goal', 1], ['wave', 2], ['task', 6], ['recon', 2], ['practice', 2], ['ceremony', 2], ['measure', 2], ['handoff', 1]].filter(([c]) => lineWeight(c));
  const full = Object.keys(x.model.tasks).length >= ODDS.tasks, open = full ? pool.filter((p) => p.words[0].t !== 'task') : pool;
  // Research is filed whatever the count, one at a time: some stations are reached only through it.
  const no = !full ? [] : Object.values(x.model.tasks).some((k) => k.recon && !['passed', 'dropped'].includes(k.status)) ? ['task', 'recon'] : ['task'];
  const move = (x.d.chance(ODDS.follow) && follow(open, LEAD, x)) || station(x.d.weigh(stations.filter(([c]) => !no.includes(c))), LEAD, x);
  const r = yield move;
  if (x.d.chance(ODDS.stays)) { const more = follow(screenOf(r), LEAD, x); if (more && !(full && more.a[0] === 'task')) yield more; }
}
/** The owner: does what the screen asks of them; else says yes, answers, saves a lesson, or now and then locks. */
async function* owns(screen, x) {
  // Now and then the owner lets work go that its wave holds back, as the refusal of its start says they may.
  const held = Object.values(x.model.tasks).filter((t) => t.wave && !t.recon && t.status === 'open');
  if (held.length && x.d.chance(ODDS.excepts)) {
    yield { a: ['exception', x.d.pick(held).id, '--rule', 'wave-not-ready', ...EV, 'go anyway', '--who', 'owner'], who: 'owner', owner: true, why: 'wrong', mistake: true };
    return;
  }
  const asked = x.d.chance(ODDS.obeys) && follow(printed(screen), 'owner', x, { as: 'owner' });
  if (asked) { yield asked; return; }
  const call = x.d.weigh([['approve', 3], ['answer', 4], ['lesson', 3], ['lock', 0.2]]);
  yield { ...station(call, 'owner', x), owner: true };
}

// ---------------------------------------------------------------- the patterns there are

/** The teams, workflows and skills the program under test has, as it names them when asked for one that is not there. Asked on a copy. */
export async function namesIn(t, dir, at) {
  const copy = `${dir}-names`; cpSync(dir, copy, { recursive: true });
  const ask = async (...a) => (await t.run([...a, '--who', LEAD], { dir: copy, at })).out;
  const id = /\bT\d+\b/.exec(await ask('task', 'Which patterns', '--accept', 'named'))?.[0] ?? 'T1';
  const out = [await ask('brief', id, '--team', NO_NAME.teams), await ask('task', 'x', '--accept', 'y', '--workflow', NO_NAME.workflows), await ask('task', 'x', '--accept', 'y', '--skill', NO_NAME.skills)].join('\n');
  rmSync(copy, { recursive: true, force: true });
  return Object.fromEntries(['teams', 'workflows', 'skills'].map((kind) => [kind, new RegExp(`${kind} here: ([a-z0-9, -]+)$`, 'm').exec(out)?.[1].split(', ') ?? []]));
}

// ---------------------------------------------------------------- a team, worked as its brief prints it

/** What a team's brief says: how many of each role, and each step's rows under the role that types it. */
export function teamRows(out) {
  const all = out.split('\n'), from = all.findIndex((l) => /^team /.test(l)), roles = {}, steps = [];
  for (const l of from < 0 ? [] : all.slice(from + 1)) {
    if (!/^ {9}/.test(l)) break;
    let m;
    if ((m = /^ {9}\d+\. +(\S+) +(.*)$/.exec(l))) steps.push({ role: m[1], rows: [m[2]] });
    else if ((m = /^ {12,}(\S.*)$/.exec(l))) steps.at(-1)?.rows.push(m[1]);
    else if ((m = /^ {9}([a-z][\w-]*) {2,}(.*)$/.exec(l))) { const n = /(\d)(?:-(\d))? of them/.exec(m[2]); roles[m[1]] = n ? [Number(n[1]), Number(n[2] ?? n[1])] : [1, 1]; }
  }
  return { roles, steps };
}
/** A role's name as an agent's: the one of a team of one is a worker. */
const KIND = { agent: 'worker' };
const shuffled = (d, list) => list.map((v) => [d.rnd(), v]).sort((a, b) => a[0] - b[0]).map(([, v]) => v);
const takeable = (model) => Object.values(model.tasks).filter((t) => ['open', 'failed'].includes(t.status) && t.needs.every((n) => ['passed', 'dropped'].includes(model.tasks[n]?.status)));
const holder = (w, id) => { const t = reading(ledgerOf(w.dir)).tasks[id]; return t?.status === 'in_progress' ? t.who : null; };
const stood = (w, id) => { const t = reading(ledgerOf(w.dir)).tasks[id]; return `${t?.status} ${t?.who}`; };
const NO_NAME = { teams: 'squad', workflows: 'hotfix', skills: 'magic' };
/** How many workflows one plan files. */
const FLOWS = 2;

/** One who types for a team: a session of their own, and a command typed and checked. */
function hands(w, t, server, team) {
  return async (who, role, move) => {
    if (w.at.who !== who || w.at.team !== team) w.begin(who, `${who}'s turn`, '', { role, team });
    const r = await w.type({ who, why: 'team', ...move });
    await hold(w, t, server, w.typed % 25 === 0);
    told(w.at);
    return r;
  };
}
/** A wrong turn inside a team: a member takes the holder's task, a scout hands in, a team that is not there, or any other. */
function strayed(who, id, team, x) {
  const kind = x.d.weigh([['takes', 3], ['hands', 3], ['name', 1], ['other', 3]]), mistake = { who, why: 'wrong', mistake: true };
  if (kind === 'takes') return { ...mistake, a: ['start', id, '--who', who, '--team', team] };
  if (kind === 'hands') return { ...mistake, a: ['done', id, '--who', who, ...EV], refuse: norm(x.model.tasks[id]?.who) !== norm(who) || x.model.tasks[id]?.status !== 'in_progress' };
  if (kind === 'name') return { ...mistake, a: x.d.chance(0.5) ? ['brief', id, '--team', NO_NAME.teams] : ['start', id, '--who', who, '--team', NO_NAME.teams], refuse: true };
  return wrong(who, x);
}
/** The open steps of a task, closed as the screens say. */
async function closeSteps(type, who, role, r, x, most = 4) {
  for (let n = 0; n < most && x.d.chance(ODDS.follow); n++) {
    const move = follow(screenOf(r).filter((p) => p.words[0].t === 'step'), who, x, { writes: true });
    if (!move) return;
    r = await type(who, role, move);
  }
}
/** One row of a team's brief, typed by one of its role. A start is judged where the task stands as the brief found it. */
async function row(c, who, role, b, text) {
  const { w, d, x, team, type } = c, p = printed(text)[0];
  if (!p || readerOf(p) === 'owner' || readerOf(p) === 'none') return;
  if (d.chance(1 - ODDS.follow)) await type(who, role, strayed(who, b.id, team, x));
  const a = fill(p.words, { who, d, model: x.model, fail: ODDS.fail, usd: 3 }), verb = a?.[0];
  if (!a) return;
  // A line that changes where the task stands holds only while it stands as the brief found it; the hand-in, while its holder holds it.
  const stands = ['brief', 'note', 'go'].includes(verb) || (verb === 'done' ? norm(holder(w, b.id)) === norm(who) : stood(w, b.id) === b.stood);
  const judgedHere = stands && !/^(?:(?:When|Once|If) (?:[TB]\d+|it is|they)\b|After\b)/.test(p.cond);
  const r = await type(who, role, { a, role, from: { ...p, text: `${role}: ${text}`, judged: judgedHere } });
  if (verb === 'start' && r.code === 0) {
    c.started.push(b.id);
    // Cleared, perhaps, the holder reads the team's brief again, with their name or without.
    if (d.chance(0.8)) await type(who, role, { a: ['brief', b.id, '--team', team, ...(d.chance(0.5) ? ['--who', who] : [])] });
    await closeSteps(type, who, role, r, x);
  }
  if (verb === 'done' && r.code === 0) {
    c.handed.push(b.id);
    if (d.chance(ODDS.cost)) await type(who, role, costLine(b.id, who, x));
  }
}
async function teamWork(w, t, server, d, x) {
  // Research is one agent's: what it is to type is on its own brief, which no team is shown.
  const free = takeable(x.model).filter((k) => !k.recon), first = d.pick(free);
  if (!first) return;
  const team = (w.manner[first.id] ??= d.pick([...w.patterns.teams, 'relay']));
  if (team === 'relay') return relayWork(w, t, server, d, x, first.id);
  const c = { w, d, x, team, type: hands(w, t, server, team), started: [], handed: [] }, before = w.breaks;
  await c.type(LEAD, 'captain', { a: ['go'], why: 'read' });
  const read = async (id) => {
    const a = ['brief', id, '--team', team, ...(d.chance(ODDS.named) ? ['--who', LEAD] : [])];
    const r = await c.type(LEAD, 'captain', { a, from: { cond: '', words: a.map((v) => ({ t: v })), text: `the released team ${team}`, judged: true } });
    return { id, stood: stood(w, id), ...teamRows(r.out) };
  };
  const one = await read(first.id), doer = one.steps.find((s) => s.rows.some((r) => /ldgr start /.test(r)))?.role;
  // Where the role that does the task is many, each does a task of the same wave.
  const many = one.roles[doer]?.[1] > 1, briefs = [one];
  if (many) for (const k of free.filter((k) => k.id !== first.id && k.wave === first.wave).slice(0, 2)) { w.manner[k.id] = team; briefs.push(await read(k.id)); }
  const pool = shuffled(d, w.workers.filter((n) => !w.gone.has(n))), cast = {};
  for (const [role, [least, most]] of Object.entries(one.roles)) {
    const kind = KIND[role] ?? role, n = many && role === doer ? briefs.length : least + Math.floor(d.rnd() * (Math.min(most, 3) - least + 1));
    cast[role] = Array.from({ length: n }, (_, i) => (kind === 'worker' ? pool.shift() ?? `worker-${i + 1}` : `${kind}-${i + 1}`));
  }
  for (const [i, step] of one.steps.entries()) {
    // Reading and noting is done by each of a role; what moves the task, by one.
    const own = many && step.role === doer, does = step.rows.some((r) => /ldgr (?!brief |note |go )/.test(r));
    const typists = (cast[step.role] ?? []).slice(0, does && !own ? 1 : undefined);
    for (const [j, who] of typists.entries()) {
      const b = own ? briefs[j] : one;
      for (const text of b.steps[i]?.rows ?? []) await row(c, who, step.role, b, text);
    }
  }
  const use = { kind: 'team', name: team, tasks: c.started };
  if (c.started.length) w.uses.push(use);
  // One of the team who wrote on the work tries to grade it.
  for (const id of c.handed) {
    const noters = [...(x.model.tasks[id]?.noted ?? [])].filter((n) => Object.values(cast).flat().includes(n));
    if (noters.length && d.chance(0.3)) { const who = d.pick(noters); await c.type(who, 'member', { a: ['verdict', id, '--result', 'pass', '--who', who, ...EV], why: 'wrong', mistake: true }); }
  }
  use.broke = w.breaks > before;
}
/** No file names it: the normal loop does it. A worker starts, leaves a note and is cleared for good; another takes the task over. */
async function relayWork(w, t, server, d, x, id) {
  // Whoever is cleared for good holds nothing else: nobody is left to finish it.
  const alive = w.workers.filter((n) => !w.gone.has(n)), holds = new Set(Object.values(x.model.tasks).filter((k) => k.status === 'in_progress').map((k) => k.who));
  const one = d.pick(alive.filter((n) => !holds.has(n))), two = d.pick(alive.filter((n) => n !== one)), type = hands(w, t, server, 'relay'), before = w.breaks;
  if (!one) return;
  const taken = async (who) => {
    let r = await type(who, 'worker', { a: ['go', '--who', who], why: 'read' });
    r = await type(who, 'worker', follow(printed(r.out).filter((p) => p.words[0].t === 'brief' && p.words[1]?.t === id), who, x) ?? { a: ['brief', id], why: 'read' });
    const start = follow(screenOf(r).filter((p) => p.words[0].t === 'start'), who, x, { writes: true });
    return start && type(who, 'worker', start);
  };
  const began = await taken(one);
  if (began?.code !== 0) return;
  await closeSteps(type, one, 'worker', began, x, 1);
  const note = follow(screenOf(began).filter((p) => p.words[0].t === 'note'), one, x, { writes: true });
  if (note) await type(one, 'worker', note);
  if (d.chance(0.5)) await type(one, 'worker', station('handoff', one, x)); else w.clock += 31 * 60000;
  const over = await taken(two);
  if (over?.code !== 0) return;      // nobody took it over, so the first comes back
  if (!Object.values(x.model.tasks).some((k) => k.status === 'in_progress' && k.who === one)) { w.gone.add(one); w.workers.push(`worker-${w.workers.length + 1}`); }
  const use = { kind: 'team', name: 'relay', tasks: [id] };
  w.uses.push(use);
  await closeSteps(type, two, 'worker', over, x);
  const done = follow(screenOf(over).filter((p) => p.words[0].t === 'done'), two, x, { writes: true }) ?? { a: ['done', id, '--who', two, ...EV], why: 'read' };
  const r = await type(two, 'worker', done);
  if (r.code === 0 && d.chance(ODDS.cost)) await type(two, 'worker', costLine(id, two, x));
  use.broke = w.breaks > before;
}
/** The lead files work with a pattern: one task with a skill, or a workflow, and then perhaps somebody starts its second task first, or asks
 *  for a workflow that is not there. */
async function fileWork(w, t, server, d, x) {
  const type = hands(w, t, server, undefined), wave = d.pick(Object.keys(x.model.waves)), before = new Set(Object.keys(x.model.tasks));
  const task = (flag, which) => ['task', `Money ${before.size}`, '--accept', 'every cent adds up', flag, which, ...(wave ? ['--wave', wave] : []), '--who', LEAD];
  const skills = w.patterns.skills.filter((n) => !Object.values(x.model.tasks).some((k) => k.skills.includes(n)));
  if (skills.length && d.chance(0.5)) return type(LEAD, 'captain', { a: task('--skill', d.pick(skills)), why: 'team' });
  const filed = w.uses.filter((u) => u.kind === 'workflow').map((u) => u.name), name = d.pick(w.patterns.workflows.filter((n) => !filed.includes(n)));
  if (!name || filed.length >= FLOWS) return;
  const filing = (which) => task('--workflow', which);
  if (d.chance(0.3)) {
    const [flag, missing] = d.pick([['--workflow', NO_NAME.workflows], ['--skill', NO_NAME.skills]]);
    await type(LEAD, 'captain', { a: task(flag, missing), why: 'wrong', mistake: true, refuse: true });
  }
  const r = await type(LEAD, 'captain', { a: filing(name), why: 'team' });
  const made = Object.keys(x.model.tasks).filter((id) => !before.has(id));
  if (r.code !== 0 || !made.length) return;
  w.at.workflow = name; w.uses.push({ kind: 'workflow', name, tasks: made });
  const who = d.pick(w.workers.filter((n) => !w.gone.has(n)));
  if (made[1] && d.chance(0.6)) await type(who, 'worker', { a: ['start', made[1], '--who', who], why: 'wrong', mistake: true, refuse: true });
}
/** Each team, workflow and skill a walk used, and whether it held: no rule broke while a team worked, or on a task of the workflow or skill. */
const usedIn = (w) => [...w.uses, ...Object.values(reading(ledgerOf(w.dir)).tasks).filter((t) => t.hands.size || ['passed', 'completed'].includes(t.status))
  .flatMap((t) => t.skills.map((name) => ({ kind: 'skill', name, tasks: [t.id] })))].map((u) => ({ kind: u.kind, name: u.name, held: !(u.broke ?? u.tasks.some((id) => w.broken.has(id))) }));

// ---------------------------------------------------------------- the harness's own reading of the ledger

/** A second, small opinion of where each task stands, and of the money. */
export function reading(text) {
  const tasks = {}, waves = {}, costs = [], lines = linesOf(text);
  const moves = {
    wave: (l) => { waves[l.wave] = l; },
    task: (l) => { tasks[l.task] = { id: l.task, status: 'open', who: null, hands: new Set(), wrote: new Set(), noted: new Set(), skills: [l.skills ?? []].flat(), recon: /^Recon:/.test(l.title ?? l.text ?? ''), wave: l.wave ?? null, needs: l.needs ?? [], held: false, self: null }; },
    start: (l, t) => { Object.assign(t, { status: 'in_progress', who: l.who }); t.hands.add(norm(l.who)); },
    step: (l, t) => { t.hands.add(norm(l.who)); },
    note: (l, t) => { if (t.status !== 'completed') { t.wrote.add(norm(l.who)); t.noted.add(norm(l.who)); } },
    done: (l, t) => { t.status = 'completed'; t.hands.add(norm(l.who)); },
    verdict: (l, t) => { if (t.noted.has(norm(l.who))) t.self = `${l.who} graded ${t.id} (${l.id}) after writing a note on it`; t.noted = new Set(); if (t.hands.has(norm(l.who))) t.self = `${l.who} graded ${t.id} (${l.id}) after working on it`; t.status = l.result === 'pass' ? 'passed' : 'failed'; if (l.result !== 'pass') t.hands = new Set(); },
    block: (l, t) => { t.held = t.status === 'in_progress'; if (!t.held) t.who = l.who; t.status = 'blocked'; t.asker = norm(l.who); },
    drop: (l, t) => { t.status = 'dropped'; },
  };
  for (const l of lines) {
    if (['cost', 'done', 'verdict'].includes(l.kind) && typeof (l.usd ?? l.cost) === 'number') costs.push(l);
    if (moves[l.kind] && (l.kind === 'wave' || l.kind === 'task' || tasks[l.task])) moves[l.kind](l, tasks[l.task]);
    if (l.from && tasks[l.from]) tasks[l.from].wrote.add(norm(l.who));
  }
  const byTask = {}, byWave = {}; let usd = 0;
  for (const l of costs) {
    const paid = l.usd ?? l.cost, w = l.task ? tasks[l.task]?.wave : l.wave;
    usd += paid; if (l.task) byTask[l.task] = (byTask[l.task] ?? 0) + paid; if (w) byWave[w] = (byWave[w] ?? 0) + paid;
  }
  return { tasks, waves, usd, byTask, byWave, n: lines.length };
}

// ---------------------------------------------------------------- the checks. Each gives a list of what broke

const broke = (check, key, expected, said, task = null) => ({ check, key: `${check} ${key}`, expected, said, task });
export const CRASH = /\n\s+at .+:\d+:\d+|\b(?:TypeError|ReferenceError|SyntaxError|RangeError)\b|Cannot read prop|\[object |\bNaN\b|\bundefined\b/;
export function i0NoCrash({ a, code, out }) {
  if (code === null) return [broke('I0', `hang ${a[0]}`, `an answer within ${MOST / 1000} s`, `none to: ldgr ${quote(a)}`)];
  const bad = CRASH.exec(out);
  return bad ? [broke('I0', `crash ${a[0]} ${bad[0].trim().slice(0, 40)}`, 'no crash text', out.split('\n').find((l) => CRASH.test(l)) ?? out.slice(0, 200))] : [];
}
export function i1LedgerReplays({ model, view, check }) {
  const out = [];
  if (!view) return [broke('I1', 'view', 'view gives the board', 'no JSON from view or /api/state')];
  if (!view.chain?.ok) out.push(broke('I1', 'chain', 'a whole chain', `view: ${view.chain?.error}`));
  if (view.chain?.lines !== model.n) out.push(broke('I1', 'count', `${model.n} lines, as the file has`, `view counts ${view.chain?.lines}`));
  if (check && check.code !== 0) out.push(broke('I1', 'check', 'ldgr check passes', check.out.split('\n')[0]));
  return out;
}
/** An answer that says why a command that was taken wrote nothing: what it says is on record already. */
const ON_RECORD = /^already recorded as |^\S+ is already (?:on|off)$/m;
export function i2OnlyGrows({ a, code, was, now, out = '', refuse = false }) {
  if (refuse && code === 0) return [broke('I2', `took ${a[0]}`, 'refused: the name or the order is not there', `taken: ldgr ${quote(a)} said: ${out.split('\n')[0]}`, taskIn(a))];
  if (!now.startsWith(was)) return [broke('I2', 'changed', 'the ledger is only added to', `it was changed by: ldgr ${quote(a)}`)];
  const kinds = linesOf(now.slice(was.length)).map((l) => l.kind).filter((k) => k !== 'warning');
  if (isRead(a)) return now === was ? [] : [broke('I2', `read ${a[0]}`, 'a read writes nothing', `ldgr ${a[0]} wrote ${now.length - was.length} bytes`)];
  // Commands that set up a machine or look after its files write no line of their own.
  if (code === 0) return kinds.length || NEVER.has(a[0]) || a[0] === 'pin-head' || ON_RECORD.test(out) || a.includes('--wait') ? [] : [broke('I2', `lost ${a[0]}`, 'a command that is taken writes its line', `taken, and no line: ldgr ${quote(a)} said: ${out.split('\n')[0]}`, taskIn(a))];
  return kinds.length ? [broke('I2', `refused ${a[0]} ${kinds}`, 'a refusal writes nothing but a warning', `refused, yet wrote ${kinds}: ldgr ${quote(a)}`)] : [];
}
/** What the board may say of a task the harness reads this way, and what go all calls what the board says. */
const BOARD = { open: ['ready', 'waiting'], in_progress: ['in_progress'], completed: ['completed'], passed: ['passed'], failed: ['failed', 'retry', 'waiting'], blocked: ['blocked', 'answered'], dropped: ['dropped'] };
const LABEL = { ready: 'ready', waiting: 'waiting', in_progress: 'in progress', completed: 'to grade', blocked: 'blocked', answered: 'answered, ready to carry on', failed: 'failed', retry: 'failed, try again' };
function onBoard(model, t, rows, cut) {
  const mine = model.tasks[t.id], label = rows[t.id];
  if (!mine) return broke('I3', 'ghost', 'only tasks the ledger filed', `the board has ${t.id}`, t.id);
  if (!BOARD[mine.status].includes(t.status)) return broke('I3', `state ${mine.status} ${t.status}`, `${t.id}: ${BOARD[mine.status].join(' or ')} (the ledger's last word is ${mine.status})`, `the board says ${t.status}`, t.id);
  if (!LABEL[t.status]) return label ? broke('I3', `closed ${t.status}`, `${t.id} is ${t.status}, so not among go all's open tasks`, `go all: [${label}]`, t.id) : null;
  if (!label) return cut ? null : broke('I3', `missing ${t.status}`, `${t.id} (${t.status}) among go all's open tasks`, 'go all does not list it', t.id);
  return label === LABEL[t.status] ? null : broke('I3', `label ${t.status} ${label}`, `${t.id} [${LABEL[t.status]}]`, `go all: [${label}]`, t.id);
}
export function i3ScreensAgree({ model, view, api, all }) {
  if (!view) return [];
  const rows = Object.fromEntries([...all.matchAll(/^ {2}([TB]\d+) \[([^\]]+)\]/gm)].map((m) => [m[1], m[2]]));
  const cut = /^ {2}and \d+ more$|Not shown:.*Open tasks/m.test(all), tasks = view.tasks ?? [];
  const out = tasks.map((t) => onBoard(model, t, rows, cut)).filter(Boolean);
  if (tasks.length !== Object.keys(model.tasks).length) out.push(broke('I3', 'count', `${Object.keys(model.tasks).length} tasks, as filed`, `the board shows ${tasks.length}`));
  const states = (v) => (v?.tasks ?? []).map((t) => `${t.id} ${t.status}`).join(', ');
  if (api && states(api) !== states(view)) out.push(broke('I3', 'api', `/api/state as view: ${states(view)}`, states(api)));
  return out;
}
const shapeOf = (p) => `${p.cond.replace(/[\d,.]+/g, '').slice(-24)} ldgr ${p.words.map((w) => w.t).join(' ')}`;
export function i4PrintedIsTaken({ a, code, out, from, who, role }) {
  // A line printed for a role signs whoever types it, not whoever read the brief.
  const signed = a[a.indexOf('--who') + 1];
  if (role && from && a[0] === 'start' && code === 0 && signed !== who) return [{ ...broke('I4', 'signed', 'the line printed for a role signs the one who types it', `the ${role}'s line reads "ldgr ${quote(a)}": ${who} typed it, and ${signed} holds ${a[1]}`, a[1]), line: from.text, shape: shapeOf(from) }];
  // The same words twice are no fault of the line that asked for them.
  if (!from?.judged || code === 0 || code === null || (a[0] === 'note' && /^refused: duplicate-note/.test(out))) return [];
  const said = out.split('\n')[0].slice(0, 200), why = said.replace(/^(?:refused|usage): /, '').replace(/\b[TBWGKDSL]\d+\b/g, '#').replace(/"[^"]*"/g, '""').slice(0, 60);
  return [{ ...broke('I4', `${a[0]} ${why}`, `taken, as printed: "${from.text.slice(0, 220)}"`, said, taskIn(a)), line: from.text, shape: shapeOf(from) }];
}
export function i5NoSelfGrade({ model }) {
  return Object.values(model.tasks).filter((t) => t.self).map((t) => broke('I5', t.id, 'no verdict by a name that started or handed in that try', t.self, t.id));
}
export function i6MoneyAddsUp({ model, view, lead }) {
  if (!view) return [];
  const out = [], tasks = cents((view.tasks ?? []).reduce((n, t) => n + (t.usd ?? 0), 0)), onTasks = cents(Object.values(model.byTask).reduce((n, x) => n + x, 0));
  if (tasks !== onTasks) out.push(broke('I6', 'tasks', `$${onTasks} on the board's tasks, as the cost lines have`, `$${tasks}`));
  for (const w of view.waves ?? []) if (cents(w.usd ?? 0) !== cents(model.byWave[w.id] ?? 0)) out.push(broke('I6', 'wave', `${w.id}: $${cents(model.byWave[w.id] ?? 0)}`, `$${cents(w.usd ?? 0)}`));
  const spend = /^Spend: \$([\d,.]+)/m.exec(lead)?.[1];
  const off = spend === undefined ? !/Not shown:/.test(lead) : Math.abs(Number(spend.replace(/,/g, '')) - model.usd) > 0.0051;
  if (model.usd > 0 && off) out.push(broke('I6', 'spend', `the lead's go: Spend: $${cents(model.usd)}`, spend === undefined ? 'no such line' : `Spend: $${spend}`));
  return out;
}
export function i7PlaceFound({ a, out, model, who }) {
  // The holder who reads the brief of their own task, named or not, is not told that somebody has it.
  const t = a[0] === 'brief' && model.tasks[a[1]];
  if (t && t.status === 'in_progress' && norm(t.who) === norm(who) && new RegExp(`(?:^|[\\s:])${t.who} has ${t.id}\\b`, 'm').test(out))
    return [broke('I7', 'stranger', `${who} holds ${t.id} and is read as its holder`, out.split('\n').find((l) => l.includes(`${t.who} has ${t.id}`)).trim(), t.id)];
  if (a[0] !== 'go' || a[1] !== '--who') return [];
  const held = Object.values(model.tasks).filter((t) => norm(t.who) === norm(a[2]) && (t.status === 'in_progress' || (t.status === 'blocked' && t.held)));
  const named = (t) => (t.status === 'blocked' ? new RegExp(`\\b${t.id}\\b`) : new RegExp(`^${t.id} |also in hand:.*(?:\\b${t.id}\\b|and \\d+ more)`, 'm')).test(out);
  return held.filter((t) => !named(t)).map((t) => broke('I7', t.status, `go --who ${a[2]} shows ${t.id}, which ${a[2]} holds`, out.split('\n').slice(0, 6).join(' / '), t.id));
}
export function i8OneHolder({ id, names, answers, was, now }) {
  if (!now.startsWith(was)) return [broke('I8', 'changed', 'the ledger is only added to', 'two starts at once changed it')];
  const starts = linesOf(now.slice(was.length)).filter((l) => l.kind === 'start'), taken = answers.filter((r) => r.code === 0).length;
  const out = [];
  if (starts.length > 1) out.push(broke('I8', 'two', `one holder of ${id}`, `${starts.map((l) => l.who).join(' and ')} both started it (${names.join(', ')} at once)`, id));
  if (taken > starts.length) out.push(broke('I8', 'lost', 'a line for each command that was taken', `${taken} taken, ${starts.length} lines`, id));
  return out;
}
export function i9NoDeadEnd({ left, screen }) {
  if (!left.length) return [];
  return [broke('I9', [...new Set(left.map((t) => t.status))].sort().join(' '), 'every task finished by those who type only what their screens print',
    `${left.map((t) => `${t.id} ${t.status}`).join(', ')}; the lead's go: ${screen.split('\n').slice(0, 14).join(' / ')}`, left[0].id)];
}
export const CHECKS = {
  I0: 'no crash, an answer in time', I1: 'the ledger replays, check passes', I2: 'only added to; a taken command writes its line, a read and a refusal none', I3: 'ledger, board and go all agree',
  I4: 'a printed line is taken as printed', I5: 'nobody grades their own work', I6: 'the money adds up', I7: 'a cleared agent is shown what it holds', I8: 'two starts at once, one holder', I9: 'no dead end',
};
const known = (v) => KNOWN.find((k) => k.check === v.check && k.words.test(`${v.line ?? ''}\n${v.said}`));

// ---------------------------------------------------------------- one project being walked

/** A made project and everything typed into it: every command is logged, told as a session and checked. */
export async function makeProject(root, t, under = '') {
  const dir = join(root, under, 'tip-page'); mkdirSync(dir, { recursive: true });
  const w = { root, dir, clock: 0, began: Date.now(), log: [], sessions: [], found: new Map(), known: {}, at: null, dirty: false, typed: 0, last: null, relay: null, money: '', lead: '',
    patterns: { teams: [], workflows: [], skills: [] }, uses: [], manner: {}, broken: new Set(), breaks: 0, workers: AGENTS.filter((n) => n.startsWith('worker')), gone: new Set() };
  w.time = () => w.began + w.clock;
  w.note = (list) => { for (const v of list) {
    const k = known(v);
    w.breaks += 1; if (v.task) w.broken.add(v.task);
    if (k) w.known[k.id] = (w.known[k.id] ?? 0) + 1;
    else if (!w.found.has(v.key)) { w.found.set(v.key, { step: w.typed, upTo: w.log.length, ...v }); if (w.at) w.at.broke = CHECKS[v.check]; const c = w.at?.typed.at(-1); if (c) c.broke = [...(c.broke ?? []), v.check]; }
  } };
  w.begin = (who, title, say, as = {}) => { w.at = { who, model: who === 'owner' ? 'person' : 'script', title, say, ...as, typed: [], cut: false }; w.sessions.push(w.at); };
  w.type = (move) => typeOne(w, t, { at: w.time(), ...move });
  return w;
}
const toldOf = (a, r, lines, mistake) => ({ verb: a[0], task: taskIn(a), command: `ldgr ${quote(a)}`, refused: r.code !== 0, said: /^(?:refused|usage): (.*)$/m.exec(r.out)?.[1] ?? '', tokens: Math.ceil(r.out.length / 4), told: toldBy(r.out), load: loadOf(r.out), lines, answer: r.out.slice(0, 2000), ...(mistake ? { mistake: true } : {}) });
/** One command by somebody: typed, logged, and the ledger looked at before and after. */
async function typeOne(w, t, move) {
  const { a, at, owner = false } = move; w.clock += TICK;
  const was = ledgerOf(w.dir), r = await t.run(a, { dir: w.dir, at, owner }), now = ledgerOf(w.dir);
  const step = { ...move, ...r, was, now, model: reading(now) };
  const added = now.startsWith(was) ? linesOf(now.slice(was.length)).filter((l) => l.kind !== 'warning').map((l) => l.id) : [];
  w.log.push({ a, at, owner, who: move.who, why: move.why, ...(move.role ? { role: move.role } : {}), ...(move.refuse ? { refuse: true } : {}), wrote: now !== was }); w.typed += 1;
  w.at?.typed.push(toldOf(a, r, added, move.mistake));
  if (now !== was) w.dirty = true;
  if (!isRead(a) && r.code === 0) w.last = a;
  const onward = a[0] === 'done' && r.code === 0 && printed(r.out).find((p) => readerOf(p) === 'other' && p.words[0].t === 'verdict');
  if (onward) w.relay = { task: taskIn(a), line: onward };
  for (const check of [i0NoCrash, i2OnlyGrows, i4PrintedIsTaken, i7PlaceFound]) w.note(check(step));
  return step;
}

/** The state checks, read with the program's own screens. These looks are the script's: they are no step of the walk. The board is read from
 *  the kept console server, and every 25 steps from `view` too, with `check`. */
async function hold(w, t, server, deep = false) {
  if (!w.dirty && !deep) return;
  w.dirty = false;
  const look = (a) => t.run(a, { dir: w.dir, at: w.time() }), was = ledgerOf(w.dir), model = reading(was);
  const costs = `${model.usd} ${was.split('"kind":"done"').length}`, again = costs !== w.money; w.money = costs;
  const [api, all, lead, v, check] = await Promise.all([server?.state().catch(() => null), look(['go', 'all']), again || deep ? look(['go']) : null,
    deep || !server ? look(['view']) : null, deep ? look(['check']) : null]);
  let view = null; try { view = v ? JSON.parse(v.out) : api; } catch { /* i1 says so */ }
  if (lead) w.lead = lead.out;
  const state = { model, view, api: v ? api : null, all: all.out, lead: w.lead, check };
  for (const r of [v, all, lead, check].filter(Boolean)) w.note(i0NoCrash({ a: ['view'], ...r }));
  w.note(i2OnlyGrows({ a: ['view'], code: 0, was, now: ledgerOf(w.dir) }));
  for (const f of [i1LedgerReplays, i3ScreensAgree, i5NoSelfGrade, i6MoneyAddsUp]) w.note(f(state));
}

/** Two starts at the same moment, on a copy: the walk itself then types the first alone, so that the same seed walks the same way. */
async function race(w, t, [id, x, y], at = w.time()) {
  const copy = `${w.dir}-race`; cpSync(w.dir, copy, { recursive: true });
  const was = ledgerOf(copy), answers = await Promise.all([x, y].map((who) => t.run(['start', id, '--who', who], { dir: copy, at })));
  w.log.push({ race: [id, x, y], at });
  w.note(i8OneHolder({ id, names: [x, y], answers, was, now: ledgerOf(copy) }));
  for (const r of answers) w.note(i0NoCrash({ a: ['start', id], ...r }));
  rmSync(copy, { recursive: true, force: true });
}

// ---------------------------------------------------------------- I9: from wherever the walk stopped, can it be finished?

/** The order a careful one takes what a screen offers. Filing new work, stopping and asking are not finishing, but for the lines below
 *  that name the way past a wave that waits, or work that failed twice. */
const CAREFUL = ['verdict', 'step', 'done', 'decision', 'practice', 'start', 'postmortem', 'foundation', 'answer', 'budget', 'ceremony'];
/** LDGR's designed stops: each has a screen that names the way on, and the line of the program that writes it. */
export const WAYS = {
  'budget raised for a wave': 'modules/spend.mjs, overBudget: "the owner raises it, ldgr budget W1 <usd>"',
  'budget raised for a task': 'modules/spend.mjs, overBudget: "the captain decides: ldgr budget T1 <usd>"',
  'dropped after three fails': 'core/engine.mjs, failedOut: "rewrite its card or drop it"',
  'asked after two fails alike': 'core/flow.mjs, movesFor and nextFor: "failed twice the same way"',
  'research before a wave': 'modules/standards.mjs: "do a short recon: ldgr task ..."',
};
const rank = (p, d) => {
  const [verb] = p.words.map((w) => w.t);
  if (verb === 'goal') return p.words.some((w) => w.t === '--now') ? 12 : /waits for a goal/.test(p.text) ? 11 : -1;
  if (verb === 'standards') return /looked and left none/.test(p.text) ? 11 : -1;
  // The owner is asked for a goal every other time it is offered, before the goal line is taken.
  if (verb === 'block') return /failed twice/.test(p.cond + p.text) ? 6.5 : ASKS_OWNER.test(p.cond) && d.chance(0.5) ? 10.5 : -1;
  if (verb === 'task') return /waits for research|short recon/.test(p.cond + p.text) ? 11 : -1;
  if (/^(?:When|Once) (?:[TB]\d+|it is)/.test(p.cond)) return -1;
  return CAREFUL.indexOf(verb);
};
const stopTaken = (a) => ({ budget: a[1]?.[0] === 'W' ? 'budget raised for a wave' : 'budget raised for a task', block: 'asked after two fails alike', task: 'research before a wave', drop: 'dropped after three fails' })[a[0]];

/** The best line not yet typed this turn, filled so that it passes. */
function best(pool, who, as, c) {
  const x = { who, d: c.d, model: reading(ledgerOf(c.w.dir)), fail: 0 };
  const rows = pool.filter((p) => readerOf(p) === as).map((p) => [rank(p, c.d), p]).filter(([n]) => n >= 0).sort((a, b) => a[0] - b[0]).map(([, p]) => p);
  for (const p of rows) {
    const a = fill(p.words, { ...x, usd: usdFor(x, p.words[1]?.t) });
    // A careful one types only what is for it.
    if (a && judged(p, a, who, x.model, as) && !c.tried.has(quote(a.filter((w) => !/ /.test(w))))) return { a, who, owner: as === 'owner', why: 'careful', from: { ...p, judged: true } };
  }
  return null;
}
/** One turn of a careful one: go, then what it offers, then what each answer offers. Once something is written the older screens are out
 *  of date, so only that answer's lines stand, and then go is read again. A brief is read when nothing else is left. */
async function turn(who, as, c) {
  const reads = who === 'owner' ? [['go'], ['go', 'all']] : who === LEAD ? [['go'], ['go', '--who', who], ['go', 'all']] : [['go', '--who', who]];
  let screen = 0;
  const read = async () => printed((await c.w.type({ a: reads[screen], who, why: 'careful' })).out);
  c.tried = new Set(); c.w.begin(who, `${who} finishes what is left`, 'After the walk: it types only what its screens print.');
  let pool = await read(), fresh = true;
  for (let n = 0; n < 12; n++) {
    const move = best(pool, who, as, c), brief = as === 'agent' && pool.find((p) => p.words[0].t === 'brief' && !c.tried.has(`brief ${p.words[1]?.t}`));
    if (move) fresh = await take(move, c, (r, wrote) => { pool = wrote ? screenOf(r) : [...screenOf(r), ...pool]; return !wrote && fresh; });
    else if (!fresh) { screen = 0; pool = await read(); fresh = true; }
    else if (brief) {
      c.tried.add(`brief ${brief.words[1]?.t}`);
      pool = [...screenOf(await c.w.type({ a: ['brief', brief.words[1].t], who, why: 'careful', from: { ...brief, judged: true } })), ...pool];
    } else if (screen < reads.length - 1) { screen += 1; pool = [...pool, ...await read()]; }
    else return;
  }
}
/** Types a careful move once a turn, and counts a designed stop it got past. */
async function take(move, c, then) {
  c.tried.add(quote(move.a.filter((x) => !/ /.test(x))));
  const r = await c.w.type(move), way = stopTaken(move.a);
  if (r.code === 0 && way) c.stops[way] = (c.stops[way] ?? 0) + 1;
  return then(r, r.now !== r.was);
}
/** "drop it" is named in words, with no command to copy: the lead drops it, or the owner where the lead had a hand in it. */
async function dropSpent(c) {
  const lead = (await c.w.type({ a: ['go', 'all'], who: LEAD, why: 'careful' })).out + c.w.lead;
  for (const [, id] of lead.matchAll(/\b([TB]\d+) failed \d+ times running: rewrite its card or drop it/g)) {
    if (reading(ledgerOf(c.w.dir)).tasks[id].status !== 'failed') continue;
    c.w.begin(LEAD, `${LEAD} drops ${id}`, 'Failed three times: its card is rewritten or it is dropped.');
    for (const who of [LEAD, 'owner']) {
      const r = await c.w.type({ a: ['drop', id, 'its card is to be rewritten', '--who', who], who, owner: who === 'owner', why: 'careful' });
      if (r.code === 0) { c.stops['dropped after three fails'] = (c.stops['dropped after three fails'] ?? 0) + 1; break; }
    }
  }
}
const openTasks = (dir) => Object.values(reading(ledgerOf(dir)).tasks).filter((t) => !['passed', 'dropped'].includes(t.status));
/** With the work done, whatever the screens still offer (a wave to close, a goal to count again, the owner's yes), and then the map's last
 *  station: no screen prints the lock, so the owner types it as the map shows it. */
async function toTheEnd(w, t, c, server) {
  for (const [who, as] of [[LEAD, 'agent'], [agentsOf(w)[0], 'agent'], [LEAD, 'agent'], ['owner', 'owner']]) { await turn(who, as, c); await hold(w, t, server); }
  c.w.begin('owner', 'owner locks version one.', 'All the work is done: the last station of the map.');
  await c.w.type({ ...station('lock', 'owner', { d: c.d, model: reading(ledgerOf(w.dir)) }), owner: true, why: 'careful' });
  await hold(w, t, server);
}
/** A careful finish files a task here and there, such as research before a wave. More than this, and each round only makes the next. */
const MOST_NEW = 6, MOST_ROUNDS = 25;
/** The finishing that does not end, in words, and the commands of its last turn of the wheel. */
function noEnd(w, walked, before) {
  const lines = linesOf(ledgerOf(w.dir)), filed = lines.filter((l) => l.kind === 'task').slice(before);
  if (filed.length <= MOST_NEW) return null;
  const recons = filed.filter((l) => /^Recon:/.test(l.title ?? l.text ?? '')).length;
  const why = w.sessions.flatMap((s) => s.typed).map((c) => /(W\d+ is still paused: [^.]*)\./.exec(c.answer)?.[1]).filter(Boolean).at(-1) ?? 'no reason was given';
  const typed = w.log.slice(walked).filter((c) => c.a), filing = typed.flatMap((c, i) => (c.a[0] === 'task' && c.wrote ? [i] : []));
  return { ...broke('I9', 'no end', 'the finishing comes to an end',
    `no end: ${filed.length} tasks filed while finishing, ${recons === filed.length ? 'every one a recon' : `${recons} of them recon`}; ${why}`),
    loop: typed.slice(filing.at(-2), filing.at(-1) + 1).filter((c) => c.wrote) };
}
export async function finish(w, t, d, server) {
  const c = { w, d, stops: {}, tried: new Set() }, walked = w.log.length, before = Object.keys(reading(ledgerOf(w.dir)).tasks).length;
  for (let round = 0, quiet = 0; round < MOST_ROUNDS && openTasks(w.dir).length && quiet < 4; round++) {
    const was = reading(ledgerOf(w.dir)).n;
    // Beside the four, one who has had a hand in nothing, for work they all have.
    const others = new Set([...w.workers, 'grader-1', 'grader-2', ...openTasks(w.dir).map((k) => k.who).filter(Boolean)].filter((n) => !w.gone.has(n) && n !== LEAD && n !== 'owner'));
    for (const [who, as] of [[LEAD, 'agent'], ['owner', 'owner'], ...[...others].map((n) => [n, 'agent'])]) { await turn(who, as, c); await hold(w, t, server); }
    await dropSpent(c);
    const endless = noEnd(w, walked, before);
    if (endless) { w.note([{ ...endless, upTo: walked }]); return { finished: false, stops: c.stops }; }
    if (reading(ledgerOf(w.dir)).n === was) { quiet += 1; w.clock += 45 * 60000; } else quiet = 0;
  }
  await toTheEnd(w, t, c, server);
  const left = openTasks(w.dir);
  // Cut from the walk's own commands: what was typed after them, the check types again.
  w.note(i9NoDeadEnd({ left, screen: left.length ? (await t.run(['go'], { dir: w.dir, at: w.time() })).out : '' }).map((v) => ({ ...v, upTo: walked })));
  return { finished: !left.length, stops: c.stops };
}

// ---------------------------------------------------------------- the walk

/** A project made by its start, in its own home; `zero` keeps it as it was, for cutting down. */
export async function begin({ root, tool, start = 'mid' }) {
  const t = typist(root, tool), w = await makeProject(root, t);
  w.begin('setup', 'The project as the walk finds it.', 'Typed by the script, the same every time.');
  const p = { dir: w.dir, file: (name, text) => writeFileSync(join(w.dir, name), text),
    async type(a, { owner = false } = {}) {
      const r = await w.type({ a, owner, who: owner ? 'owner' : LEAD, why: 'setup' });
      if (r.code !== 0) throw new Error(`start ${start}: ldgr ${quote(a)}\n${r.out}`);
    } };
  await (await startNamed(start))(p);
  w.patterns = await namesIn(t, w.dir, w.time());
  cpSync(w.dir, join(root, 'zero'), { recursive: true });
  w.log = []; w.typed = 0;
  for (const v of w.found.values()) v.upTo = 0;
  return { w, t };
}

async function twoStarts(w, t, x) {
  const free = Object.values(x.model.tasks).filter((k) => k.status === 'open'), id = x.d.pick(free)?.id;
  if (!id) return;
  const first = x.d.pick(agentsOf(w)), second = x.d.pick(agentsOf(w).filter((n) => n !== first));
  await race(w, t, [id, first, second]);
  w.begin(first, `${first} and ${second} start ${id} at once.`, `Tried on a copy of the project; here ${first}'s start stands alone.`);
  await w.type({ a: ['start', id, '--who', first], who: first, why: 'two' });
}
/** A session of one actor: its first screen, then each command it yields, checked after. */
async function sessionOf(w, t, server, d, actor) {
  const screenOf = actor === 'owner' || actor === LEAD ? ['go'] : ['go', '--who', actor];
  w.begin(actor, `${actor}'s turn`, '');
  const go = await w.type({ a: screenOf, who: actor, why: 'read' });
  const x = { d, patterns: w.patterns, get model() { return reading(ledgerOf(w.dir)); }, get last() { return w.last; }, get relay() { return w.relay; } };
  const moves = actor === 'owner' ? owns(go.out, x) : actor === LEAD ? leads(go.out, x) : session(actor, go.out, x);
  let off = 0;
  for (let next = await moves.next(); !next.done;) {
    if (next.value.why === 'wrong') off += 1;
    const r = await w.type(next.value);
    await hold(w, t, server, w.typed % 25 === 0);
    next = await moves.next(r);
  }
  told(w.at, off);
}
function told(s, off = s.typed.filter((c) => c.mistake).length) {
  const did = s.typed.filter((c) => c.verb !== 'go'), wrote = did.findLast((c) => !c.refused && c.verb !== 'brief') ?? did.at(-1);
  s.title = !wrote ? `${s.who} looks.` : `${s.who} types ${wrote.verb}${wrote.task ? ` on ${wrote.task}` : ''}.`;
  s.say = `${off ? 'A wrong turn, drawn: no screen sent it there.' : 'Drawn: it went where a screen sent it.'}${did.some((c) => c.refused) ? ' LDGR refused a command.' : ''}`;
}

/** One seed from its start: the walk, then I9. Gives what was typed, what broke and where the walk got to. */
export async function walk({ seed, steps = 300, tool = join(KIT, 'dist/ldgr.mjs'), start = 'mid', root = mkdtempSync(join(tmpdir(), 'ldgr-random-')), finishing = true }) {
  const began = Date.now(), d = drawer(seed), { w, t } = await begin({ root, tool, start }), server = await t.serve(w.dir);
  try {
    w.dirty = true; await hold(w, t, server, true);
    while (w.typed < steps) {
      const who = d.weigh(Object.entries(ODDS.who));
      if (who === 'clock') { w.clock += Math.round(d.pick([ODDS.minutes[0], 16, 31, 45, ODDS.minutes[1]])) * 60000; }
      else if (who === 'two') await twoStarts(w, t, { d, model: reading(ledgerOf(w.dir)) });
      else if (who === 'team' || (who === 'lead' && d.chance(ODDS.workflow))) {
        const x = { d, patterns: w.patterns, get model() { return reading(ledgerOf(w.dir)); } };
        await (who === 'team' ? teamWork : fileWork)(w, t, server, d, x);
      }
      else await sessionOf(w, t, server, d, who === 'agent' ? d.pick(agentsOf(w)) : who === 'lead' ? LEAD : who);
      await hold(w, t, server);
    }
    const walked = w.typed, commands = w.log.filter((c) => c.a).map((c) => `ldgr ${quote(c.a)}`);
    const end = finishing ? await finish(w, t, d, server) : { finished: null, stops: {} };
    w.dirty = true; await hold(w, t, server, true);
    const rode = [...new Set(w.sessions.slice(1).flatMap((s) => s.typed.filter((c) => !c.refused).map((c) => callOf(`${c.command} `))).filter((c) => STOPS[c]))];
    return { seed, uses: usedIn(w), steps: walked, after: w.typed - walked, seconds: Math.round((Date.now() - began) / 1000), ...end, commands, stations: rode, found: [...w.found.values()], known: w.known, log: w.log, root, sessions: w.sessions.filter((s) => s.typed.length), dir: w.dir };
  } finally { server.stop(); }
}

// ---------------------------------------------------------------- cutting a failing run to its shortest commands

/** Types these commands on the project as the start left it, and says what broke there. */
async function replayed(cmds, check, { root, tool }, name) {
  const t = typist(root, tool), w = await makeProject(root, t, name);
  cpSync(join(root, 'zero'), w.dir, { recursive: true });
  w.begin(LEAD, 'The shortest commands that break it.', 'Cut down from the walk: nothing here can be left out.');
  let offered = [], relayed = [];
  for (const c of cmds) {
    if (c.race) { await race(w, t, c.race, c.at); offered = []; continue; }
    const line = c.source && [...offered, ...relayed].find((p) => shapeOf(p) === c.source);
    if (w.at.who !== c.who) w.begin(c.who, `${c.who} types.`, 'Cut down from the walk.');
    const r = await w.type({ ...c, from: line ? { ...line, judged: true } : null });
    // A printed line stands until something is written; after that only the newest answer does, but for a cost line and for what was
    // said for another agent.
    offered = r.now === r.was || c.why === 'cost' ? [...offered, ...screenOf(r)] : screenOf(r);
    relayed = [...relayed, ...printed(r.out).filter((p) => readerOf(p) === 'other')];
  }
  const ends = { I9: async () => finish(w, t, drawer(1), null) };
  if (ends[check]) await ends[check]();
  else { w.dirty = true; await hold(w, t, null, true); }
  return w;
}
/** The tries, eight side by side, and the first that still breaks it. */
async function firstThat(tries, still, until) {
  for (let i = 0; i < tries.length && Date.now() < until; i += 8) {
    const some = tries.slice(i, i + 8), yes = await Promise.all(some.map(still));
    if (yes.includes(true)) return some[yes.indexOf(true)];
  }
  return null;
}
/** Whole kinds of command, and all that was typed about one task, left out at a stroke. */
function atAStroke(cmds, keep) {
  const of = (c) => [c.a ? c.a[0] : 'race', taskIn(c.a ?? c.race)];
  return [0, 1].flatMap((part) => [...new Set(cmds.map((c) => of(c)[part]).filter(Boolean))].map((x) => cmds.filter((c) => keep(c) || of(c)[part] !== x))).filter((t) => t.length < cmds.length);
}
/** Fewer and fewer of the commands: what stays is what is needed to break it. */
export async function cut(v, log, where, { until = Date.now() + 120000 } = {}) {
  const all = log.slice(0, v.upTo).map((c) => ({ ...c }));
  if (v.shape) all.at(-1).source = v.shape;
  let n = 0;
  const still = async (cmds) => { const name = `cut-${v.check}-${v.upTo}-${n += 1}`, w = await replayed(cmds, v.check, where, name), yes = w.found.has(v.key); rmSync(join(where.root, name), { recursive: true, force: true }); return yes; };
  if (!(await still(all))) return { commands: all, repeated: false };
  let cmds = all;
  const last = all.at(-1), keep = (c) => c === last, writes = all.filter((c) => keep(c) || c === all.at(-2) || c.race || c.wrote);
  if (writes.length < cmds.length && await still(writes)) cmds = writes;
  for (let next; (next = await firstThat(atAStroke(cmds, keep), still, until));) cmds = next;
  let size = Math.ceil(cmds.length / 2);
  while (size >= 1 && Date.now() < until) {
    const tries = Array.from({ length: Math.ceil(cmds.length / size) }, (_, i) => [...cmds.slice(0, i * size), ...cmds.slice((i + 1) * size)]).filter((c) => c.length);
    const next = await firstThat(tries, still, until);
    if (next) cmds = next; else size = size === 1 ? 0 : Math.ceil(size / 2);
  }
  return { commands: cmds, repeated: true, stopped: size >= 1 };
}
/** Commands as a person would type them by hand. */
export function shortest(cmds) {
  return cmds.flatMap((c, i) => {
    const gap = i && c.at - cmds[i - 1].at > 60000 ? [`(${Math.round((c.at - cmds[i - 1].at) / 60000)} minutes later)`] : [];
    if (c.race) return [...gap, `ldgr start ${c.race[0]} --who ${c.race[1]} & ldgr start ${c.race[0]} --who ${c.race[2]}   (at once)`];
    return [...gap, `ldgr ${quote(c.a)}${c.owner ? '   (the owner, at their terminal)' : ''}`];
  });
}

// ---------------------------------------------------------------- kept so the Replay plays it

/** A run in the chain's shape: results.json and run-1/ with the ledger. It is played through routeOf before it counts as kept. */
export function keep(out, name, { dir, sessions, found = [], seed, steps, start, seconds = null }) {
  const day = new Date().toISOString().slice(0, 10);
  let at = join(out, `random-${day}-${name}`), n = 1;
  while (existsSync(at)) at = join(out, `random-${day}-${name}-${n += 1}`);
  mkdirSync(at, { recursive: true }); cpSync(dir, join(at, 'run-1'), { recursive: true });
  const checks = Object.entries(CHECKS).map(([id, what]) => { const bad = found.filter((v) => v.check === id); return { id, what, ok: !bad.length, seen: bad.map((v) => v.said).join(' | '), ...(bad.length ? { expected: bad[0].expected } : {}) }; });
  const record = { rung: 'random', at: new Date().toISOString(), name, seed, steps, start, seconds, usd: 0, checks, runs: [{ n: 1, grades: [], sessions: sessions.filter((s) => s.typed.length) }] };
  writeFileSync(join(at, 'results.json'), JSON.stringify(record, null, 1));
  const route = routeOf(at, record);
  if (route?.scenes.length !== record.runs[0].sessions.length) throw new Error(`routeOf does not play ${at}`);
  return at;
}

// ---------------------------------------------------------------- a batch: seeds side by side, then the table

const arg = (argv, name, or) => { const i = argv.indexOf(`--${name}`); return i < 0 ? or : argv[i + 1]; };
/** One seed in a process of its own, its result left in its folder. */
function apart(seed, o) {
  const root = join(o.work, `seed-${seed}`);
  return new Promise((ok, no) => {
    const c = spawn(process.execPath, [import.meta.filename, '--child', root, '--seed', String(seed), '--steps', String(o.steps), '--ldgr', o.tool, '--start', o.start], { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = ''; c.stderr.on('data', (d) => { err += d; });
    c.on('close', (code) => (code === 0 ? ok(JSON.parse(readFileSync(join(root, 'result.json'), 'utf8'))) : no(new Error(`seed ${seed}: ${err}`))));
  });
}
async function together(items, most, work) {
  const out = [], queue = items.map((x, i) => [i, x]);
  await Promise.all(Array.from({ length: Math.min(most, items.length) }, async () => { for (let j; (j = queue.shift());) out[j[0]] = await work(j[1]); }));
  return out;
}
/** Whether each known fault still shows, typed on a fresh `mid` project. */
async function probes(o) {
  return together(KNOWN, 6, async (k) => {
    const { w, t } = await begin({ root: join(o.work, 'known', k.id), tool: o.tool, start: k.start });
    let out = '';
    for (const c of k.probe) {
      const line = printed(out).find((p) => p.words[0].t === c.a[0] && c.a.includes(p.words[1]?.t));
      out = (await w.type({ at: Date.now(), who: LEAD, ...c, from: line ? { ...line, judged: true } : null })).out;
    }
    if (k.check === 'I9') await finish(w, t, drawer(1), null);
    return { ...k, shows: (w.known[k.id] ?? 0) > 0 };
  });
}
/** Each new fault once, from the seed that reached it first, cut down and kept. */
function cutAll(results, o) {
  const first = new Map();
  for (const r of results) for (const v of r.found) if (!first.has(v.key) || v.upTo < first.get(v.key).v.upTo) first.set(v.key, { v, r });
  return together([...first.values()].map((f, i) => ({ ...f, i })), 2, async ({ v, r, i }) => {
    // A finish with no end is not cut: one turn of its wheel is shown, and the whole walk is kept.
    if (v.loop) return { ...v, commands: v.loop, repeated: true, seed: r.seed, kept: keep(o.out, `${o.name}-${v.check}-seed${r.seed}`, { ...r, found: [v], start: o.start }) };
    const where = { root: r.root, tool: o.tool }, short = await cut(v, r.log, where);
    const w = await replayed(short.commands, v.check, where, `short-${i}`);
    const kept = keep(o.out, `${o.name}-${v.check}-seed${r.seed}`, { dir: w.dir, sessions: [r.sessions[0], ...w.sessions], found: [v], seed: r.seed, steps: short.commands.length, start: o.start });
    return { ...v, ...short, seed: r.seed, kept };
  });
}
function report(results, faults, known_, o, seconds) {
  const out = [`random walk: ${results.length} seed${results.length > 1 ? 's' : ''} x ${o.steps} steps, start ${o.start}, ${seconds} s`, 'seed  steps  then  finished  stations  broke'];
  for (const r of results) out.push(`${String(r.seed).padStart(4)}  ${String(r.steps).padStart(5)}  ${String(r.after).padStart(4)}  ${(r.finished ? 'yes' : 'NO').padEnd(8)}  ${String(r.stations.length).padStart(8)}  ${[...new Set(r.found.map((v) => v.check))].join(' ') || '-'}`);
  const bad = [...new Set(faults.map((v) => v.check))], counts = (id) => results.reduce((n, r) => n + (r.known[id] ?? 0), 0);
  out.push(`held   ${Object.keys(CHECKS).filter((c) => !bad.includes(c)).join(' ')}`, `broke  ${bad.join(' ') || 'nothing new'}`);
  for (const k of known_) out.push(k.shows ? `known  ${k.check}, ${counts(k.id)}x in the walks: ${k.name}` : `GONE   ${k.check}: "${k.name}" no longer shows: take it out of KNOWN in sim/random.mjs`);
  const rode = new Set(results.flatMap((r) => r.stations)), stops = {};
  for (const r of results) for (const [way, n] of Object.entries(r.stops)) stops[way] = (stops[way] ?? 0) + n;
  out.push(`stations ridden ${rode.size} of ${Object.keys(STOPS).length}${rode.size < Object.keys(STOPS).length ? ` (never: ${Object.keys(STOPS).filter((s) => !rode.has(s)).join(' ')})` : ''}`);
  for (const [way, n] of Object.entries(stops)) out.push(`way on  ${way}, ${n}x. ${WAYS[way]}`);
  const table = {};
  for (const u of results.flatMap((r) => r.uses)) { const row = (table[`${u.kind.padEnd(9)} ${u.name}`] ??= [0, 0]); row[0] += 1; row[1] += u.held ? 1 : 0; }
  out.push('', 'kind      name              used  held', ...Object.keys(table).sort().map((k) => `${k.padEnd(27)} ${String(table[k][0]).padStart(4)}  ${String(table[k][1]).padStart(4)}`));
  out.push('held: no rule of LDGR broke while it was used. Work that failed its grade and was done again counts as held.');
  for (const v of faults) out.push('', `BROKE ${v.check} ${CHECKS[v.check]} (seed ${v.seed}, step ${v.step}; ${v.repeated ? `cut from ${v.upTo} commands to ${v.commands.length}${v.stopped ? ', stopped by the clock' : ''}` : 'did not repeat from its commands alone: all of them are kept'})`,
    ...(v.repeated ? shortest(v.commands) : shortest(v.commands.slice(-6))).map((l) => `  ${l}`), `  expected: ${v.expected}`, `  said:     ${v.said.slice(0, 600)}`, `  kept:     ${v.kept}`);
  return out.join('\n');
}

export async function batch(argv) {
  const one = arg(argv, 'seed'), count = Number(arg(argv, 'seeds', 10)), seeds = one === undefined ? Array.from({ length: count }, (_, i) => i + 1) : [Number(one)];
  const o = { steps: Number(arg(argv, 'steps', 300)), tool: resolve(arg(argv, 'ldgr', join(KIT, 'dist/ldgr.mjs'))), start: arg(argv, 'start', 'mid'), out: resolve(arg(argv, 'out', join(HERE, 'runs'))), name: arg(argv, 'name', 'walk'), work: mkdtempSync(join(tmpdir(), 'ldgr-random-')) };
  await startNamed(o.start);
  const began = Date.now(), shown = probes(o), results = await together(seeds, 6, (s) => apart(s, o));
  const faults = await cutAll(results, o), known_ = await shown;
  const held = results.find((r) => !r.found.length);
  const sample = held && keep(o.out, `${o.name}-held-seed${held.seed}`, { ...held, start: o.start });
  console.log(report(results, faults, known_, o, Math.round((Date.now() - began) / 1000)));
  if (sample) console.log(`\nkept one that held: ${sample}`);
  const failed = faults.length > 0 || known_.some((k) => !k.shows);
  if (failed) console.log(`the projects are left in ${o.work}`); else rmSync(o.work, { recursive: true, force: true });
  return failed ? 1 : 0;
}

if (import.meta.filename === process.argv[1]) {
  const argv = process.argv.slice(2), root = arg(argv, 'child');
  if (root) {
    mkdirSync(root, { recursive: true });
    const result = await walk({ seed: Number(arg(argv, 'seed')), steps: Number(arg(argv, 'steps')), tool: arg(argv, 'ldgr'), start: arg(argv, 'start'), root });
    writeFileSync(join(root, 'result.json'), JSON.stringify(result));
  } else process.exitCode = await batch(argv);
}
