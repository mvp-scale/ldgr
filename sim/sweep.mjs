// Every command, in every state, and the way back (card T71). Each command of core/flow.mjs FLOW, and any other that `help all` lists, is
// typed in the ten states of sim/MOVES.md and in the damaged ones below, in its right form and in three wrong ones. Every finding is
// printed, grouped by cause, and it never stops at the first; exit 1 when there is one. Nothing outside a new folder in /tmp is touched.
// Beside the cells: every line a screen, a refusal or a taken command's `next:` and warning prints is typed and must be taken, each damage has words `go` must say, and what could
// not be judged is counted and printed, exit 1.
//   node sim/sweep.mjs [--ldgr <ldgr.mjs>] [--only <command|state>,...] [--states <state>,...] [--no-back] [--keep]
import '../test/own-home.mjs';
import { ledgerIn } from '../test/folder.mjs';
import { spawn } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, relative, resolve } from 'node:path';
import { FLOW } from '../core/flow.mjs';
import { atTerminal, fillDraft } from '../test/helpers.mjs';
import { STATES, subject } from './moves.mjs';
import { CRASH, PASS, drawer, fill, finish, i4PrintedIsTaken, judged, makeProject, printed, quote, reading, readerOf, typist } from './random.mjs';

const KIT = join(import.meta.dirname, '..'), AT_ONCE = 6;
const arg = (name, or) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? or : process.argv[i + 1]; };
const has = (name) => process.argv.includes(`--${name}`);

// ---------------------------------------------------------------- the forms: how each command is typed, right and wrong

const EV = ['--evidence', 'test:proof.test.mjs'], SEEN = ['--evidence', 'file:notes.md'];
const LONG = 'word '.repeat(1000).trim();
const by = (who, ...a) => [...a, '--who', who];
const owners = (...a) => ({ a, owner: true });
const NEW_PASS = 'five other plain words on a shelf';
/** The right forms of each command, on the task `T` of the state. A command with none here is a finding. */
export const FORMS = {
  task: (T) => [by('lead', 'task', 'More work', '--accept', 'it is true', '--step', 'build it')],
  add: (T) => [by('lead', 'add', 'More work', '--accept', 'it is true', '--step', 'build it')],
  foundation: () => [['foundation'], by('lead', 'foundation', 'pitch', 'We split a bill', ...SEEN), owners('foundation', 'yes', '--who', 'owner')],
  wave: () => [by('lead', 'wave', 'W2', '--title', 'Next', '--goal', 'it ships')],
  focus: (T) => [by('lead', 'focus', '--order', T, 'it comes first', ...SEEN)],
  goal: () => [by('lead', 'goal', 'Every page loads', '--measure', 'slow pages', '--target', '0 of 20'), by('lead', 'goal', 'G1', '--now', '3 of 200', ...EV)],
  approach: () => [by('lead', 'approach', 'small steps', '--tests', 'the tests run', '--confidence', 'here')],
  practice: () => [by('lead', 'practice', 'run the tests first', '--check', 'run node test', '--area', 'all')],
  budget: (T) => [owners('budget', '50', 'a start', '--who', 'owner'), by('lead', 'budget', T, '2', 'more room')],
  go: () => [by('ana', 'go'), ['go'], ['go', 'all']],
  brief: (T) => [['brief', T]],
  ready: () => [['ready']],
  lessons: () => [['lessons']],
  standards: () => [['standards'], by('lead', 'standards', '--start', 'base')],
  rules: () => [['rules']],
  runs: () => [['runs']],
  'has-source': () => [['has-source', 'https://example.com']],
  start: (T) => [by('ana', 'start', T), by('ben', 'start', T)],
  done: (T) => [by('ana', 'done', T, ...EV)],
  block: (T) => [by('ana', 'block', T, 'Which size?', '--type', 'decision')],
  step: (T) => [by('ana', 'step', T, '1', '--sure', 'high')],
  note: (T) => [by('ana', 'note', T, 'half of it is written')],
  answer: (T) => [by('cy', 'answer', T, 'the round one')],
  handoff: (T) => [by('ana', 'handoff', T, '--did', 'half', '--next', 'the rest')],
  drop: (T) => [by('ana', 'drop', T, 'no longer wanted')],
  run: (T) => [by('ana', 'run', '--what', 'a long test', '--task', T)],
  source: (T) => [by('ana', 'source', '--url', 'https://example.com', '--hash', 'abc123', '--task', T)],
  plan: (T) => [by('ana', 'plan', '--est', '1', '--task', T)],
  cost: (T) => [by('ana', 'cost', '--usd', '0.1', '--task', T)],
  exception: (T) => [owners('exception', T, '--rule', 'self-verdict', ...SEEN, 'the owner allows it', '--who', 'owner')],
  verdict: (T) => [by('cy', 'verdict', T, '--result', 'pass', ...EV), by('cy', 'verdict', T, '--result', 'fail', '--failed', '1', ...EV)],
  'verify-all': () => [['verify-all']],
  lesson: () => [by('ana', 'lesson', 'run the tests first', '--pattern', 'tests')],
  postmortem: (T) => [by('cy', 'postmortem', T, 'it slipped', '--cause', 'skill', '--resolution', 'retry', ...EV)],
  decision: () => [by('lead', 'decision', 'we use node', ...SEEN)],
  assumption: () => [by('lead', 'assumption', 'users read english')],
  opportunity: () => [by('lead', 'opportunity', 'better names', '--cause', 'skill', '--from', 'L1')],
  ceremony: () => [by('lead', 'ceremony', 'we learned', '--closes', 'W1')],
  serve: () => [['serve', '--port', '0']],
  install: () => [owners('install')],
  init: () => [['init', '--yes']],
  module: () => [['module'], ['module', 'on', 'journey'], ['module', 'off', 'spend']],
  claude: () => [['claude', 'on']],
  upgrade: () => [['upgrade']],
  check: () => [['check']],
  'pin-head': () => [['pin-head'], ['pin-head', '--adopt']],
  view: () => [['view']],
  draft: () => [['draft']],
  versions: () => [['versions']],
  verify: () => [['verify']],
  release: () => [owners('release', 'v1.1', '--by', 'owner')],
  // The change asks three times: the passphrase now, the new one, and again.
  key: () => [owners('key'), { ...owners('key', '--change'), typed: [PASS, NEW_PASS, NEW_PASS] }],
  try: () => [['try', 'W1']],
};
const ID = /^([TWGRKASD]\d+|v\d+\.\d+)$/;
const NO_ID = { T: 'T99', W: 'W99', G: 'G99', R: 'R99', v: 'v9.9' };
/** An id that is not there, for a command whose right form names none. */
const ABSENT = {
  task: ['--needs', 'T99'], add: ['--needs', 'T99'], wave: ['--skill', 'nothing-99'], approach: ['--supersedes', 'A99'], practice: ['--from', 'K99'], lesson: ['--supersedes', 'K99'],
  assumption: ['--supersedes', 'A99'], decision: ['--supersedes', 'D99'], source: ['--task', 'T99'], opportunity: ['--from', 'L99999'],
};
function absent(verb, right) {
  // A new wave may take any id, so the id not there is one it names.
  if (verb !== 'wave' && right.some((w, i) => i && ID.test(w))) return right.map((w, i) => (i && ID.test(w) ? NO_ID[w[0]] : w));
  if (ABSENT[verb]) { const [flag, id] = ABSENT[verb], i = right.indexOf(flag); return i < 0 ? [...right, flag, id] : right.with(i + 1, id); }
  return [verb, ...(verb === 'module' ? ['on'] : []), 'T99'];
}
/** The same line with its words empty, or far too long: the first free word, else the first value of a flag, else one more word. */
function spoiled(right, value) {
  const free = right.findIndex((w, i) => i && !w.startsWith('--') && !ID.test(w) && !/^\d+$/.test(w) && !right[i - 1].startsWith('--'));
  const flagged = right.findIndex((w, i) => i && right[i - 1].startsWith('--') && right[i - 1] !== '--who');
  const at = free >= 0 ? free : flagged;
  return at < 0 ? [...right, value] : right.with(at, value);
}
/** Commands whose free words may be left out, so an empty one is no wrong form. */
const OPTIONAL = new Set(['start', 'budget', 'draft', 'pin-head', 'verify-all', 'key']);
/** Every line tried in a state, each once: `turn` says whether the third wrong one is empty or over-long. */
export function linesOf(verb, T, turn, forms = FORMS) {
  const rights = (forms[verb]?.(T) ?? []).map((r) => (Array.isArray(r) ? { a: r, owner: false } : r));
  const out = rights.map((r) => ({ ...r, form: 'right' })), main = rights[0] ?? { a: [verb], owner: false };
  const words = rights.find((r) => r.a.length > 1) ?? main;
  out.push({ a: [verb], owner: false, form: 'nothing after it' }, { a: absent(verb, words.a), owner: words.owner, form: 'no such id' },
    { a: spoiled(words.a, turn % 2 ? LONG : ''), owner: words.owner, form: turn % 2 ? 'over-long' : 'empty', optional: OPTIONAL.has(verb) });
  return out.filter((l, i) => out.findIndex((m) => m.a.join('\u0001') === l.a.join('\u0001')) === i);
}
/** The commands there are: FLOW's, whatever else `help all` lists, and `key`, which no help lists. */
export const verbsOf = (help = '') => [...new Set([...FLOW.flatMap((f) => [...f.verbs, ...f.more]),
  ...[...(/^Others\n((?: {2}.*\n?)*)/m.exec(help)?.[1] ?? '').matchAll(/^ {2}([a-z][\w-]*)/gm)].map((m) => m[1]), 'key'])];

// ---------------------------------------------------------------- what is on disk, and what a cell may do to it

/** Every file of a project by name, the locks left out. */
function filesOf(dir) {
  const out = {};
  const walk = (at) => { for (const e of readdirSync(at, { withFileTypes: true })) {
    const p = join(at, e.name);
    if (e.isDirectory()) walk(p);
    else if (!/\.lock/.test(e.name)) { try { out[relative(dir, p)] = readFileSync(p, 'utf8'); } catch { out[relative(dir, p)] = '(unreadable)'; } }
  } };
  walk(dir);
  return out;
}
const ledgerText = (dir) => { try { return readFileSync(join(ledgerIn(dir), 'ledger.jsonl'), 'utf8'); } catch { return null; } };
const kindsOf = (text) => text.split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l).kind; } catch { return 'half'; } });
const READS = new Set(['go', 'brief', 'ready', 'lessons', 'rules', 'view', 'check', 'help', 'versions', 'verify', 'runs', 'has-source', 'try', 'serve']);
const reads = (a) => READS.has(a[0]) || (['standards', 'foundation', 'module'].includes(a[0]) && a.length === 1);
/** Commands that answer from a home of their own, as they may write there. */
const OWN_HOME = new Set(['serve', 'install', 'upgrade', 'release', 'init']);
/** An answer that says why a command that was taken wrote nothing. */
const ON_RECORD = /already|none was put|nothing to|no change|up to date|^holds|is not changed|in place|holds already|is current|is (?:on|off)\b/im;
const first = (out) => (out.split('\n').find((l) => /^(refused|usage|warned):/.test(l)) ?? out.split('\n').find((l) => l.trim()) ?? '(no output)').trim();

/** The faults of one typed cell, but for `check`, which the caller runs. */
function judge({ line, code, out, was, now, before, after }) {
  const { a, form } = line, found = [], bad = (cause, said = first(out)) => found.push({ cause, said });
  const grew = was === null || (now !== null && now.startsWith(was));
  // `pin-head` takes a half line off, and says so: what was whole stays.
  const mended = a[0] === 'pin-head' && was !== null && now !== null && now.startsWith(was.slice(0, was.lastIndexOf('\n') + 1));
  const added = grew && now !== null ? kindsOf(now.slice((was ?? '').length)) : [];
  // `.next` is what the writer meant to write, left beside a ledger it could not write to: ignored by git, and gone with the next line.
  const ledgerName = /(^|\/)ledger\.jsonl(\.head|\.next)?$/;
  const changed = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((f) => before[f] !== after[f]);
  if (code === null) bad('no answer in 30 s', 'stopped');
  else if (![0, 1, 2].includes(code)) bad(`exit ${code}`);
  if (CRASH.test(out) || /unexpected error:/.test(out)) bad('crash text', out.split('\n').find((l) => CRASH.test(l) || /unexpected error/.test(l)));
  if (!grew && !mended) bad('the ledger was changed, not added to', `${a[0]}: ${first(out)}`);
  if (now && !now.endsWith('\n') && (!was || was.endsWith('\n'))) bad('a half line left in the ledger', `${a[0]}: ${first(out)}`);
  if (code === 1 || code === 2) {
    // has-source answers no with exit 1, which is an answer and no refusal.
    if (!/fix:|next:|ldgr |is a number from/.test(out) && !(a[0] === 'has-source' && !/^refused:/m.test(out))) bad('a refusal that says nothing to do');
    if (added.some((k) => k !== 'warning')) bad('refused, yet wrote a line');
    else if (changed.some((f) => !ledgerName.test(f))) bad('refused, yet changed files', `${first(out)} [${changed.filter((f) => !ledgerName.test(f)).join(', ')}]`);
  }
  if (code === 0 && !changed.length && !reads(a) && !ON_RECORD.test(out) && form === 'right') bad('taken, and nothing written');
  if (code === 0 && changed.length && reads(a)) bad('a read that writes', `${a[0]}: ${changed.join(', ')}`);
  if (code === 0 && changed.length && form !== 'right' && !line.optional && !reads(a)) bad(`a wrong form is taken and written (${form})`);
  return { found, changed };
}

// ---------------------------------------------------------------- the states

const MORE = ['runs', 'spend', 'tryout', 'sources'];
async function must(t, dir, a, owner = false) {
  const r = await t.run(a, { dir, at: Date.now(), owner });
  if (r.code !== 0) throw new Error(`could not set up: ldgr ${quote(a)}\n${r.out}`);
}
/** A clean project: the modules that add commands on, the owner's key, the files proofs name. */
async function clean(t, root) {
  const dir = join(root, 'clean'); mkdirSync(dir, { recursive: true });
  await must(t, dir, ['init', '--yes']);
  for (const m of MORE) await must(t, dir, ['module', 'on', m]);
  await must(t, dir, ['key'], true);
  writeFileSync(join(dir, 'proof.test.mjs'), '// what the proofs name\n');
  writeFileSync(join(dir, 'notes.md'), 'notes\n');
  return dir;
}
/** Beside the ten: a passed task in a wave, as `ceremony` and `try` need one. */
const IN_A_WAVE = 'passed, in a wave';
const ALL_STATES = { ...STATES, [IN_A_WAVE]: [['goal', 'Every bill adds up', '--measure', 'bills that are wrong', '--target', '0 of 200', '--who', 'lead'], ['standards', '--start', 'base', '--who', 'lead'], ['wave', 'W1', '--title', 'Split', '--goal', 'a bill is split', '--who', 'lead'], STATES.passed[0].concat('--wave', 'W1'), ...STATES.passed.slice(1)] };
const SETUP = (state) => ALL_STATES[state];
/** The ledger as the harness reads it; one that cannot be read has no tasks to speak of. */
const readSafe = (dir) => { try { return reading(ledgerText(dir) ?? ''); } catch { return { tasks: {}, waves: {}, byTask: {}, byWave: {} }; } };
/** A command on the way to a state: one that fails is a finding, and the setting up goes on, as its line may well be there. */
async function onTheWay(c, dir, a, state, done, owner = false) {
  const r = await c.t.run(a, { dir, at: Date.now(), owner });
  const crash = CRASH.test(r.out) || /unexpected error:/.test(r.out);
  if (r.code !== 0 || crash) c.note({ cause: crash ? 'crash text, setting up a state' : 'a state could not be set up', said: crash ? r.out.split('\n').find((l) => CRASH.test(l)) : first(r.out),
    verb: a[0], state, form: 'set-up', cmd: `ldgr ${quote(a)}`, setup: [...done] });
  done.push(`ldgr ${quote(a)}`);
  const text = ledgerText(dir);
  if (text && !text.endsWith('\n')) c.note({ cause: 'a half line left in the ledger', said: first(r.out), verb: a[0], state, form: 'set-up', cmd: `ldgr ${quote(a)}`, setup: done.slice(0, -1) });
}
async function reach(c, base, state) {
  const dir = join(c.root, 'states', state.replaceAll(' ', '-')), setup = [];
  cpSync(base, dir, { recursive: true });
  for (const a of SETUP(state)) await onTheWay(c, dir, a, state, setup);
  return { name: state, dir, T: subject(state), setup, at: 0, sound: true };
}

const file = (dir, name) => join(ledgerIn(dir), name);
const edit = (path, change) => writeFileSync(path, change(readFileSync(path, 'utf8')));
/** Each damage, done to a project with work in hand. `back` is the hand's part, where no command can do it: as from version control. */
export const DAMAGED = {
  'last line cut in half': { says: /cut off/, do: (d) => edit(file(d, 'ledger.jsonl'), (s) => s.slice(0, -Math.ceil(s.trimEnd().split('\n').at(-1).length / 2))) },
  'a line changed by hand': { says: /chain-broken|does not follow|head pin mismatch/, do: (d) => edit(file(d, 'ledger.jsonl'), (s) => s.replace('build it', 'build IT')) },
  'ledger read-only': { says: /read-only|cannot (be )?writ|permission/i, do: (d) => chmodSync(file(d, 'ledger.jsonl'), 0o444), hand: (d) => chmodSync(file(d, 'ledger.jsonl'), 0o644) },
  'config missing': { says: /config\.yaml/, do: (d) => rmSync(file(d, 'config.yaml')) },
  'contract folder missing': { says: /contract/i, do: (d) => rmSync(file(d, 'contract'), { recursive: true }) },
  'head file missing': { says: /head pin .*missing/, do: (d) => rmSync(file(d, 'ledger.jsonl.head')) },
  // The two a crash leaves: the writer's intent is there, and the pin is the one before.
  'head one behind': { says: /one line behind/, crash: 0 },
  'a write cut off mid-line': { says: /cut off/, crash: 40 },
  // `says: null`: nothing needs saying, as the next write takes the lock over.
  'a lock left by a dead writer': { says: null, do: (d) => writeFileSync(file(d, 'ledger.jsonl.lock'), '999999999\n'), sweep: false },
  // No program, so no `go` to say anything: AGENTS.md names the way.
  'home program missing': { says: null, home: true, sweep: false },
  'the holder gone without a word': { says: /You take T1 over/, to: ['ben'], do: () => {}, at: 3 * 86400000 },
};
async function damage(c, from, name) {
  const { t, root } = c, how = DAMAGED[name], dir = join(root, 'states', name.replaceAll(' ', '-'));
  cpSync(from.dir, dir, { recursive: true });
  let setup = [...from.setup];
  if (how.crash !== undefined) {
    const head = readFileSync(file(dir, 'ledger.jsonl.head'), 'utf8');
    await onTheWay(c, dir, by('ana', 'note', 'T1', 'one more line'), name, [...from.setup]);
    cpSync(file(dir, 'ledger.jsonl.head'), file(dir, 'ledger.jsonl.next'));
    writeFileSync(file(dir, 'ledger.jsonl.head'), head);
    if (how.crash) edit(file(dir, 'ledger.jsonl'), (l) => l.slice(0, -how.crash));
    setup = [...setup, 'ldgr note T1 "one more line" --who ana'];
  } else how.do?.(dir);
  const sound = (await t.run(['check'], { dir: copied(dir, `${dir}-probe`), at: Date.now() + (how.at ?? 0) })).code === 0;
  rmSync(`${dir}-probe`, { recursive: true, force: true });
  return { name, dir, good: from.dir, T: 'T1', setup: [...setup, `(then: ${name})`], at: how.at ?? 0, sound, how };
}
const copied = (from, to) => { cpSync(from, to, { recursive: true }); return to; };

// ---------------------------------------------------------------- one cell

async function attempt(c, state, verb, line, n) {
  const dir = copied(state.dir, join(c.root, 'cells', String(n), 'tip-page'));
  const own = OWN_HOME.has(verb) ? typist(join(c.root, 'cells', String(n), 'own'), c.tool) : c.t;
  const was = ledgerText(dir), before = filesOf(dir);
  const r = await own.run(line.a, { dir, at: Date.now() + state.at, owner: line.owner, typed: line.typed, until: verb === 'serve' ? /console: \S+/ : null });
  if (r.code === null) c.timeouts += 1;
  const now = ledgerText(dir), after = filesOf(dir);
  const { found, changed } = judge({ line, ...r, was, now, before, after });
  if (changed.length && (state.sound || r.code === 0)) {
    const check = await c.t.run(['check'], { dir, at: Date.now() + state.at });
    if (check.code !== 0) found.push({ cause: state.sound ? 'check does not pass after' : 'taken, on a project `check` refuses', said: first(check.out) });
  }
  for (const f of found) c.note({ ...f, verb, state: state.name, form: line.form, cmd: shown(line), setup: state.setup });
  if (line.form === 'right' && r.code === 0) took(c, verb, state.name);
  // A refusal's fix is a printed line too: kept once for each reader and state, and typed with the screens' lines.
  const fix = (r.code === 1 || r.code === 2) && r.out.indexOf('fix:');
  if (fix !== false && fix >= 0) {
    const words = r.out.slice(fix), who = line.a[line.a.indexOf('--who') + 1], reader = line.a.includes('--who') ? who : 'lead';
    const found = printed(words);
    for (const p of found) unknown(c, p, { state: state.name, cmd: shown(line), setup: state.setup, said: words.split('\n')[0] });
    // A usage answer (exit 2) shows how a command is written, with a task that stands for any: only the command is looked at.
    if (r.code === 1 && found.length) c.fixes.set(JSON.stringify([state.name, reader, words]), { dir: state.dir, at: state.at, state: state.name, setup: state.setup, cmd: shown(line), reader, found });
  }
  // A state not seen before, as the screens tell it: its way back is tried once, later.
  let keep = false;
  if (takenLines(c, { r, dir, state, line })) keep = true;
  if (changed.length && r.code !== null && !c.noBack) {
    const screens = await Promise.all([['go'], ['go', 'all']].map((a) => c.t.run(a, { dir, at: Date.now() + state.at })));
    // The same state, for finishing: each task stands where it did, the same moves are on offer and the same modules are on.
    const offered = screens.flatMap((s) => [s.code, ...printed(s.out).map((p) => p.words[0].t)]);
    const key = JSON.stringify([Object.values(readSafe(dir).tasks).map((t) => [t.id, t.status, t.who]), [...new Set(offered)].sort(), filesOf(dir)[relative(dir, join(ledgerIn(dir), 'config.yaml'))]]);
    if (!c.reached.has(key)) { c.reached.set(key, { dir, at: state.at, hand: state.how?.hand, verb, state: state.name, cmd: shown(line), setup: state.setup }); keep = true; }
  }
  if (!keep) rmSync(join(c.root, 'cells', String(n)), { recursive: true, force: true });
}
const shown = (line) => `ldgr ${quote(line.a.map((w) => (w.length > 200 ? '<5000 characters>' : w)))}${line.owner ? '   (the owner)' : ''}`;

// ---------------------------------------------------------------- the lines that are printed

const took = (c, verb, state) => (c.taken.get(verb) ?? c.taken.set(verb, new Set()).get(verb)).add(state);
/** A printed command that LDGR has not. */
function unknown(c, p, { state, cmd, setup, said }) {
  const verb = p.words[0].t;
  if (c.verbs.has(verb) || /\b(an|the|not|of)$/.test(p.cond)) return;
  c.note({ cause: 'a printed line names a command LDGR has not', said: `ldgr ${p.words.map((w) => w.t).join(' ')} (${said ?? p.text})`, verb, state, form: 'printed', cmd, setup });
}
/** One printed line typed by the one it is for, as sim/random.mjs reads it (I4): it is taken, or it says when it applies and that is not now. */
async function typeLine(c, from, p, reader, shownBy) {
  const as = readerOf(p);
  if (as === 'none') return;
  const who = as === 'owner' ? 'owner' : as === 'other' ? 'grader-1' : reader, model = readSafe(from.dir);
  const a = fill(p.words, { who, d: drawer(1), model, fail: 0, usd: 3 });
  // One with a part in [ ] is the shape of the command, which the reader cuts short there: it is not typed.
  if (!a || p.text.includes(`ldgr ${p.words[0].t} [`) || !judged(p, a, who, model, as)) { c.unread += 1; return; }
  const key = `${from.dir} ${quote(a)}`;
  if (c.typed.has(key)) return;
  c.typed.add(key);
  // A line that names its project by path is turned to the copy, or it would be typed on the state itself.
  const named = a.findIndex((w, i) => a[i - 1] === '--project' && w.startsWith(c.root));
  const copy = reads(a) && named < 0 ? from.dir : copied(from.dir, join(c.root, 'lines', String(c.typed.size), 'tip-page'));
  if (named >= 0) a[named] = copy;
  const own = OWN_HOME.has(a[0]) ? typist(join(c.root, 'lines', String(c.typed.size), 'own'), c.tool) : c.t;
  const r = await own.run(a, { dir: copy, at: Date.now() + from.at, owner: as === 'owner', until: a[0] === 'serve' ? /console: \S+/ : null });
  const at = { verb: a[0], state: from.state, form: 'printed', cmd: `ldgr ${quote(a)}`, setup: [...from.setup, ...(from.cmd ? [from.cmd] : []), `(${shownBy} prints: ${p.text.slice(0, 200)})`] };
  if (r.code === null) { c.timeouts += 1; c.note({ ...at, cause: 'no answer in 30 s', said: 'stopped' }); }
  if (CRASH.test(r.out)) c.note({ ...at, cause: 'crash text', said: r.out.split('\n').find((l) => CRASH.test(l)) });
  for (const v of i4PrintedIsTaken({ a, code: r.code, out: r.out, from: { ...p, judged: true }, who })) c.note({ ...at, cause: 'a printed line is refused', said: v.said });
  if (copy !== from.dir) rmSync(join(copy, '..'), { recursive: true, force: true });
}
/** What a taken command says to type next (`next:`, a warning's `fix:`): kept once for each line, reader and state, with the project as
 *  the command left it. True when this cell's project is the one it will be typed on. */
function takenLines(c, { r, dir, state, line }) {
  const from = r.code === 0 ? r.out.search(/^(next|warned):/m) : -1;
  if (from < 0) return false;
  const reader = line.a.includes('--who') ? line.a[line.a.indexOf('--who') + 1] : 'lead';
  const standing = JSON.stringify(Object.values(readSafe(dir).tasks).map((t) => [t.id, t.status, t.who]));
  let mine = false;
  for (const p of printed(r.out.slice(from))) {
    unknown(c, p, { state: state.name, cmd: shown(line), setup: state.setup });
    const key = JSON.stringify([state.name, standing, reader, p.words.map((w) => w.t)]);
    if (!c.verbs.has(p.words[0].t) || c.nexts.has(key)) continue;
    c.nexts.set(key, { dir, at: state.at, state: state.name, setup: state.setup, cmd: shown(line), reader, found: [p], by: 'the answer' });
    mine = true;
  }
  return mine;
}
/** Every screen of a state, read by the lead, by ana and by another, and each line they print. */
async function screens(c, from) {
  const tasks = Object.keys(readSafe(from.dir).tasks);
  const reads_ = [['lead', ['go']], ['lead', ['go', 'all']], ['ana', ['go', '--who', 'ana']], ['ben', ['go', '--who', 'ben']], ...tasks.flatMap((id) => ['ana', 'ben'].map((who) => [who, ['brief', id, '--who', who]]))];
  for (const [who, a] of reads_) {
    const r = await c.t.run(a, { dir: from.dir, at: Date.now() + from.at });
    const at = { state: from.state, setup: [...from.setup, ...(from.cmd ? [from.cmd] : [])], cmd: `ldgr ${quote(a)}` };
    if (r.code === null) { c.timeouts += 1; c.note({ ...at, cause: 'no answer in 30 s', said: 'stopped', verb: a[0], form: 'printed' }); }
    if (CRASH.test(r.out)) c.note({ ...at, cause: 'crash text', said: r.out.split('\n').find((l) => CRASH.test(l)), verb: a[0], form: 'printed' });
    // A damaged project answers with a refusal, whose fix is for whoever reads it.
    for (const p of printed(r.out)) { unknown(c, p, at); if (c.verbs.has(p.words[0].t)) await typeLine(c, from, p, who, at.cmd); }
  }
}

// ---------------------------------------------------------------- one state made for a command the others never take

/** The tool typed by itself, into a home that holds nothing yet: what `install` is for. */
const install = (c, dir, home) => new Promise((done) => {
  const child = spawn(process.execPath, [c.tool, 'install'], { cwd: dir, env: { PATH: process.env.PATH, HOME: home, LDGR_HOME: join(home, '.ldgr'), ...atTerminal() }, timeout: 30000 });
  let out = ''; child.stdin.end(); child.stdout.on('data', (d) => { out += d; }); child.stderr.on('data', (d) => { out += d; });
  child.on('close', (code) => done({ code, out }));
});
export const MADE = {
  init: { state: 'an empty folder', make: () => {}, empty: true },
  install: { state: 'an empty home', make: () => {} },
  release: { state: 'a draft filled in', make: async (c, dir) => { const done = []; for (const a of [['module', 'on', 'journey'], ['draft']]) await onTheWay(c, dir, a, 'a draft filled in', done); fillDraft(dir, 'v1.1'); } },
  'has-source': { state: 'a source on record', make: async (c, dir) => { await onTheWay(c, dir, by('ana', 'source', '--url', 'https://example.com', '--hash', 'abc123'), 'a source on record', []); } },
};
async function made(c, base, verb) {
  const { state, make, empty } = MADE[verb], dir = join(c.root, 'made', verb);
  if (empty) mkdirSync(dir, { recursive: true }); else cpSync(base, dir, { recursive: true });
  await make(c, dir);
  const line = linesOf(verb, 'T1', 0, c.forms)[0];
  if (line?.form !== 'right') return;
  const r = verb === 'install' ? await install(c, dir, join(c.root, 'made', 'home')) : await c.t.run(line.a, { dir, at: Date.now(), owner: line.owner });
  const crash = CRASH.test(r.out);
  if (r.code === 0 && !crash) took(c, verb, state);
  else c.note({ cause: crash ? 'crash text' : 'refused in the state made for it', said: first(r.out), verb, state, form: 'right', cmd: shown(line), setup: [] });
}

// ---------------------------------------------------------------- the way back

/** From this project, by the lines the screens print alone (sim/random.mjs, I9), and `check` after. */
async function wayBack(c, from, n) {
  const w = await makeProject(c.root, c.t, join('back', String(n)));
  cpSync(from.dir, w.dir, { recursive: true });
  from.hand?.(w.dir);
  w.clock = from.at;
  const at = { verb: from.verb, state: from.state, form: 'way back', setup: [...from.setup, ...(from.cmd ? [from.cmd] : [])] };
  try {
    // The finishing grades nothing filed by its own last turns (a recon where no task was left), so what is left is finished once more.
    if (!(await finish(w, c.t, drawer(1), null)).finished) {
      for (const [key, v] of w.found) if (v.check === 'I9') w.found.delete(key);
      await finish(w, c.t, drawer(1), null);
    }
  } catch (e) { c.note({ ...at, cause: 'way back: the finishing stopped', said: String(e.message).split('\n')[0], cmd: 'ldgr go' }); return; }
  for (const v of w.found.values()) c.note({ ...at, cause: `way back ${v.check}: ${v.key}`, said: v.said.slice(0, 500), cmd: v.line ?? 'ldgr go' });
  for (const id of Object.keys(w.known)) c.known.set(id, (c.known.get(id) ?? 0) + 1);
  const check = await c.t.run(['check'], { dir: w.dir, at: w.time() });
  if (check.code !== 0) c.note({ ...at, cause: 'way back: check does not pass at the end', said: first(check.out), cmd: 'ldgr check' });
  rmSync(join(c.root, 'back', String(n)), { recursive: true, force: true });
}

/** A damaged project: what `go` says, the printed way typed, what had to be done by hand, then the way back. */
async function repair(c, state, n) {
  const dir = copied(state.dir, join(c.root, 'repair', String(n), 'tip-page')), told = [`damaged: ${state.name}`], at = () => Date.now() + state.at;
  const note = (cause, said) => c.note({ cause, said, verb: 'go', state: state.name, form: 'damaged', cmd: 'ldgr go', setup: state.setup });
  let t = c.t;
  if (state.how.home) {
    t = typist(join(c.root, 'repair', String(n), 'nohome'), c.tool);
    const home = join(c.root, 'repair', String(n), 'nohome', 'home');
    rmSync(join(home, '.ldgr', 'ldgr.mjs'));
    const gone = await t.run(['go'], { dir, at: at() });
    told.push(`  go says: ${gone.out.split('\n').find((l) => /Error|Cannot/.test(l))?.trim() ?? first(gone.out)}`);
    const agents = readFileSync(join(dir, 'AGENTS.md'), 'utf8');
    if (!/Not installed\?.*install`/.test(agents)) note('damaged: nothing says how to put the program back', 'AGENTS.md names no install line');
    const env = { PATH: process.env.PATH, HOME: home, LDGR_HOME: join(home, '.ldgr'), ...atTerminal() };
    await new Promise((ok) => spawn(process.execPath, [c.tool, 'install'], { cwd: dir, env }).on('close', ok));
    told.push('  typed (from AGENTS.md): node ldgr/dist/ldgr.mjs install');
  }
  const look = async () => {
    const [go, mine, check] = await Promise.all([['go'], ['go', '--who', 'ana'], ['check']].map((a) => t.run(a, { dir, at: at() })));
    return { go, mine, check, ok: go.code === 0 && check.code === 0 };
  };
  let s = await look();
  if (state.how.says) {
    for (const who of state.how.to ?? ['lead', 'ana']) {
      const said = who === 'ana' ? s.mine : who === 'lead' ? s.go : await t.run(['go', '--who', who], { dir, at: at() });
      if (!state.how.says.test(said.out)) { note('damaged: go is silent about it', `${state.name}: go${who === 'lead' ? '' : ` --who ${who}`} says: ${first(said.out)}`); break; }
    }
  }
  for (const line of s.go.out.split('\n').slice(0, 4)) if (!state.how.home) told.push(`  go says: ${line}`);
  const typed = new Set();
  for (let i = 0; i < 4 && !s.ok; i++) {
    const next = printed(`${s.go.out}\n${s.mine.out}\n${s.check.out}`).find((p) => ['pin-head', 'init', 'upgrade', 'install', 'draft', 'release'].includes(p.words[0].t) && !typed.has(quote(p.words.map((w) => w.t))));
    if (!next) break;
    const a = next.words.map((w) => w.t);
    typed.add(quote(a));
    const r = await t.run(a, { dir, at: at(), owner: readerOf(next) === 'owner' });
    told.push(`  typed: ldgr ${quote(a)} -> ${first(r.out)}`);
    if (r.code !== 0) note('damaged: the way named is refused', `go says: ${first(s.go.out)} | typed ldgr ${quote(a)} -> ${first(r.out)}`);
    s = await look();
  }
  // A ledger that cannot be written reads well: it is freed as the first refused write says.
  if (s.ok) state.how.hand?.(dir);
  if (!s.ok) {
    const words = /fix:\s*(.*)/.exec(s.go.out)?.[1] ?? '';
    if (!words) note('damaged: go names no way back', first(s.go.out));
    told.push(`  by hand, as the fix says (${words || 'nothing said'})`);
    // Version control, as the fix names it: the files as they were before the damage.
    if (state.how.hand) state.how.hand(dir); else { cpSync(state.good, dir, { recursive: true, force: true }); }
    s = await look();
    if (/pin-head/.test(words) && !s.ok) { const r = await t.run(['pin-head', '--adopt'], { dir, at: at() }); told.push(`  typed: ldgr pin-head --adopt -> ${first(r.out)}`); s = await look(); }
  }
  if (!s.ok) note('damaged: still not sound after the way named', first(s.check.out));
  told.push(`  then: ${s.ok ? 'go and check pass' : first(s.check.out)}`);
  c.damage.push(told.join('\n'));
  if (s.ok && !c.noBack) await wayBack(c, { dir, at: state.at, verb: 'go', state: state.name, setup: state.setup }, `damaged-${n}`);
}

// ---------------------------------------------------------------- the run

/** Jobs a few at a time. One that throws is a finding with its commands, counted as not judged, and the rest go on. */
async function pooled(c, jobs) {
  let next = 0;
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    for (let n = next++; n < jobs.length; n = next++) {
      const { at, run } = jobs[n];
      try { await run(n); } catch (e) {
        c.unjudged.push(`${at.state} ${at.cmd}`);
        c.note({ ...at, cause: 'not judged: the sweep could not go on', said: String(e.message).split('\n')[0] });
      }
    }
  }));
}
const job = (state, cmd, setup, run, verb = '-') => ({ at: { state, cmd, setup, verb, form: '-' }, run });
/** What one cause says, with the ids and numbers taken out. */
const alike = (f) => `${f.cause} | ${/^(way back|damaged)/.test(f.cause) ? '' : String(f.said).replace(/"[^"]*"/g, '""').replace(/\/tmp\/\S+/g, '<path>').replace(/\b[A-Z]{1,2}\d+\b/g, '#').replace(/\d+/g, 'n').slice(0, 110)}`;

async function run(c, { only, states }) {
  const { root } = c, base = await clean(c.t, root);
  const help = (await c.t.run(['help', 'all'], { dir: base, at: Date.now() })).out;
  c.verbs = new Set([...verbsOf(help), 'help']);
  // `--only` takes commands and states alike: each narrows its own side. A name that is both (`ready`, `done`) is the command; `--states` says the state.
  const names = [...Object.keys(ALL_STATES), ...Object.keys(DAMAGED), ...Object.values(MADE).map((m) => m.state)];
  const onlyVerbs = only?.filter((x) => c.verbs.has(x)), onlyStates = only?.filter((x) => !c.verbs.has(x));
  for (const x of onlyStates ?? []) if (!names.includes(x)) throw new Error(`--only ${x}: no command and no state by that name`);
  const verbs = verbsOf(help).filter((v) => !onlyVerbs?.length || onlyVerbs.includes(v));
  const kept = states ?? (onlyStates?.length ? onlyStates : null), wanted = (name) => !kept || kept.includes(name);
  for (const v of verbs) if (!c.forms[v]) c.note({ cause: 'no right form in sim/sweep.mjs', said: v, verb: v, state: '-', form: 'right', cmd: `ldgr ${v}`, setup: [] });

  const normal = [];
  await pooled(c, Object.keys(ALL_STATES).filter((s) => wanted(s) || s === 'in hand').map((s) => job(s, 'set-up', [], async () => { normal.push(await reach(c, base, s)); })));
  normal.sort((a, b) => Object.keys(ALL_STATES).indexOf(a.name) - Object.keys(ALL_STATES).indexOf(b.name));
  const hand = normal.find((s) => s.name === 'in hand'), damaged = [];
  for (const name of Object.keys(DAMAGED).filter(wanted)) await pooled(c, [job(name, 'damage', hand.setup, async () => { damaged.push(await damage(c, hand, name)); })]);
  const swept = [...normal.filter((s) => wanted(s.name)), ...damaged.filter((d) => d.how.sweep !== false && !d.how.home)];
  const cells = swept.flatMap((state, i) => verbs.flatMap((verb) => linesOf(verb, state.T, i, c.forms).map((line) => ({ state, verb, line }))));
  await pooled(c, cells.map(({ state, verb, line }) => ({ at: { state: state.name, verb, form: line.form, cmd: shown(line), setup: state.setup }, run: (n) => attempt(c, state, verb, line, n) })));
  await pooled(c, Object.keys(MADE).filter((v) => verbs.includes(v) && (onlyVerbs?.includes(v) || wanted(MADE[v].state))).map((v) => job(MADE[v].state, `ldgr ${v}`, [], () => made(c, base, v), v)));
  const typedIn = c.since();
  // Said as it goes, so that a run stopped part way has told what it found so far.
  console.error(`${cells.length} cells typed in ${typedIn} s, ${c.findings.length} findings, ${c.reached.size} states reached`);

  const states_ = [...normal.filter((s) => wanted(s.name)).map((s) => ({ dir: s.dir, at: 0, verb: '-', state: s.name, setup: s.setup })), ...c.reached.values()];
  await pooled(c, [...states_, ...damaged.filter((d) => !d.how.home).map((d) => ({ dir: d.dir, at: d.at, state: d.name, setup: d.setup }))].map((from) => job(from.state, from.cmd ?? 'ldgr go', from.setup, () => screens(c, from))));
  await pooled(c, [...c.fixes.values(), ...c.nexts.values()].map((from) => job(from.state, from.cmd, from.setup, async () => {
    for (const p of from.found) if (c.verbs.has(p.words[0].t)) await typeLine(c, from, p, from.reader, from.by ?? 'the refusal');
  })));
  console.error(`${c.typed.size} printed lines typed by ${c.since()} s, ${c.findings.length} findings`);

  await pooled(c, damaged.map((state, n) => job(state.name, 'ldgr go', state.setup, () => repair(c, state, n))));
  const backs = c.noBack ? [] : states_;
  await pooled(c, backs.map((from, n) => job(from.state, from.cmd ?? 'ldgr go', from.setup, () => wayBack(c, from, n))));

  const every = !onlyVerbs?.length && !kept;
  if (every) for (const v of verbs) if (c.forms[v] && !c.taken.has(v)) c.note({ cause: 'a command taken in no state', said: v, verb: v, state: '-', form: 'right', cmd: `ldgr ${v}`, setup: [] });
  const by_ = {};
  for (const v of verbs) (by_[c.taken.get(v)?.size ?? 0] ??= []).push(v);
  return [`sweep: ${verbs.length} commands, ${swept.length} states, ${cells.length} cells typed in ${typedIn} s; ${c.typed.size} printed lines typed (${c.unread} not for their reader or not now); way back from ${backs.length} states reached, ${damaged.length} damaged`,
    '', 'coverage: in how many states the right form of each command was taken', ...Object.entries(by_).map(([n, list]) => `  ${String(n).padStart(2)}: ${list.join(', ')}`)];
}

export async function sweep({ tool = join(KIT, 'bin/ldgr.mjs'), only = null, states = null, noBack = false, keep = false, forms = FORMS } = {}) {
  const began = Date.now(), root = mkdtempSync(join(tmpdir(), 'ldgr-sweep-'));
  const c = { root, tool, noBack, forms, t: typist(join(root, 'main'), tool), findings: [], unjudged: [], timeouts: 0, unread: 0, taken: new Map(), reached: new Map(),
    fixes: new Map(), nexts: new Map(), typed: new Set(), known: new Map(), damage: [], verbs: new Set(), note: (f) => c.findings.push(f), since: () => Math.round((Date.now() - began) / 1000) };
  let head;
  try { head = await run(c, { only, states }); } catch (e) {
    c.unjudged.push('the run');
    c.note({ cause: 'not judged: the sweep could not go on', said: String(e.message).split('\n').slice(0, 3).join(' '), verb: '-', state: '-', form: '-', cmd: 'ldgr init --yes', setup: [] });
    head = ['sweep: stopped part way'];
  }

  const groups = new Map();
  for (const f of c.findings) (groups.get(alike(f)) ?? groups.set(alike(f), []).get(alike(f))).push(f);
  const out = [...head, '', `not judged: ${c.unjudged.length} jobs (${c.timeouts} commands timed out)${c.unjudged.length ? `: ${c.unjudged.slice(0, 5).join('; ')}` : ''}. ${c.since()} s in all. LDGR: ${tool}`];
  const short = (list) => { const u = [...new Set(list)]; return u.length > 12 ? `${u.slice(0, 12).join(', ')} and ${u.length - 12} more` : u.join(', '); };
  for (const list of [...groups.values()].sort((a, b) => b.length - a.length)) {
    const eg = [...list].sort((a, b) => a.setup.length - b.setup.length)[0];
    out.push('', `FOUND ${list[0].cause}  (${list.length}x)`, `  commands: ${short(list.map((f) => f.verb))}`, `  states:   ${short(list.map((f) => f.state))}`, `  forms:    ${short(list.map((f) => f.form))}`,
      ...eg.setup.map((l) => `    ${l}`), `    ${eg.cmd}`, `  said: ${String(eg.said).slice(0, 400)}`);
  }
  if (c.damage.length) out.push('', ...c.damage);
  for (const [id, n] of c.known) out.push('', `known (sim/random.mjs KNOWN): ${id}, ${n}x on the way back`);
  out.push('', groups.size ? `${c.findings.length} findings of ${groups.size} causes` : 'no findings');
  if (keep) out.push(`kept in ${root}`); else rmSync(root, { recursive: true, force: true });
  return { findings: c.findings, unjudged: c.unjudged, groups, text: out.join('\n') };
}

if (import.meta.filename === process.argv[1]) {
  const list = (name) => arg(name)?.split(',') ?? null;
  const r = await sweep({ tool: arg('ldgr') ? resolve(arg('ldgr')) : undefined, only: list('only'), states: list('states'), noBack: has('no-back'), keep: has('keep') });
  console.log(r.text);
  process.exitCode = r.findings.length || r.unjudged.length ? 1 : 0;
}
