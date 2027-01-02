// The state engine. It replays an append-only line file, enforces the ontology, transitions and invariants, and answers the reader
// questions. A refused line names its rule and carries the fix. Pure: it reads no file and runs no command.
// Rule modes: a rule in warn mode lets the line through and returns a warning (rule, what, fix) to be appended; a rule is promoted to
// enforce by a decision citing its warnings. Day-one rules are always enforced: letting them through costs more to undo than stopping.
// Modules (modules/<id>.mjs) add line kinds, rules, fields and views. The core loops over them and never names one.
import { createHash } from 'node:crypto';
import { methodOf, signedBy } from './owner.mjs';
import { isCount, kindsOf, useOf } from './tokens.mjs';

export const CAUSES = ['skill', 'tool', 'task-definition', 'grouping', 'language', 'source', 'budget', 'evidence-gap', 'other'];
export const CORE_KINDS = ['wave', 'task', 'step', 'start', 'block', 'done', 'verdict', 'postmortem', 'opportunity', 'decision', 'ceremony',
  'drop', 'note', 'focus', 'exception', 'warning', 'release', 'key'];
export const RESOLUTIONS = ['fixed', 'retry', 'pooled', 'dropped'];
export const SEVERITIES = ['high', 'medium', 'low'];
export const BLASTS = ['code', 'component', 'container', 'system'];
// ---------- the numbers and lists a project may set ----------

const number = (core, floor, ceiling) => ({ core, floor, ceiling });
/** Every number and list a project may set, by its place in the rules: core's value, and for a number the least and the most its own
 *  may be. For a number, a project's plugins/rules.yaml wins, then its released contract's rules/ledger.yaml, then the value here. */
export const SETTINGS = {
  'hold.free_minutes': number(30, 5, 1440),              // minutes with no line from the holder before held work frees
  'reports.silent_minutes': number(15, 5, 1440),         // minutes without a word before an agent counts as silent
  'reports.every_calls': number(10, 1, 100),             // tool calls between two counts of what an agent used
  'reports.checkin_minutes': number(30, 5, 1440),        // minutes without a step before an agent is asked to check in
  'reports.wait_seconds': number(540, 10, 3600),         // seconds `block --wait` waits
  'reports.eta_minutes': number(30, 5, 1440),            // minutes a task is expected to take when its start says none
  'watch.going_dark': number(30, 5, 1440),               // minutes with no line, and no tool call, from the holder
  'watch.in_isolation': number(30, 5, 1440),             // minutes in hand with nothing written since it was taken
  'watch.drifting': number(30, 5, 1440),                 // minutes with no step closed
  'watch.deciding_alone': number(80, 10, 1000),          // tool calls since the holder's last note or question
  'watch.claiming_done': number(60, 5, 1440),            // minutes done and not graded
  'watch.repeating': number(2, 2, 10),                   // tasks of one wave failed from one cause
  'stale.window_hours': number(48, 1, 720),              // hours in hand with no new line before it is said
  block_types: { core: ['decision', 'access', 'dependency', 'defect', 'unknown'] },
  prices: { core: ['batch', 'realtime'] },
};
export const BLOCK_TYPES = SETTINGS.block_types.core;

const FAR = 100 * 365 * 864e5;
/** The one reader of a typed --eta: "+30m", "+2h", "+1d" from now, or a date-time that says year, month and day. Any other shape is
 *  refused, since a bare number would be read as a year; `ahead` refuses a time already past too. A line on record is not read here. */
export function eta(x, { ahead = false } = {}) {
  if (x === undefined) return undefined;
  const rel = /^\+(\d+)([mhd])$/.exec(x), now = Date.now();
  const at = rel ? now + Number(rel[1]) * { m: 6e4, h: 36e5, d: 864e5 }[rel[2]] : /^\d{4}-\d\d-\d\d([T ]\d\d:\d\d|$)/.test(x) ? Date.parse(x) : NaN;
  // More than a century ahead is a typing mistake.
  const wrong = !(at - now <= FAR) ? 'is not a time' : ahead && !(at > now) ? 'is not a time ahead' : null;
  if (wrong) bad('bad-transition', `"${x}" ${wrong}`, `use --eta +45m, +2h, +1d or a date-time${ahead ? ' ahead' : ''}`);
  return new Date(at).toISOString();
}
export const PRICES = SETTINGS.prices.core;

/** The value in force. `from` holds the released `contract` and the project's `own`, as a state does. A contract's is read as it
 *  always was. A list of the project's own only adds: core's words stay, and a contract's, so nobody is left with no way to ask. */
export function setting(from, key) {
  const { core } = SETTINGS[key], released = key.split('.').reduce((at, part) => at?.[part], from.contract?.rules?.ledger), mine = from.own?.set[key];
  if (Array.isArray(core)) {
    const before = Array.isArray(released) && released.length ? released.map(String) : core;
    return mine ? [...new Set([...core, ...before, ...mine])] : before;
  }
  if (mine !== undefined) return mine;
  if (key === 'stale.window_hours') return released ?? core;
  return Number(released) > 0 ? Number(released) : core;
}
export const blockTypes = (from) => setting(from, 'block_types');
export const prices = (from) => setting(from, 'prices');

const OWN_FILE = 'plugins/rules.yaml';
const isGroup = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const GROUPS = [...new Set(Object.keys(SETTINGS).map((key) => key.split('.')[0]))];
/** A list is of single words, as it is typed between bars in a command. */
const isNames = (v) => Array.isArray(v) && v.length > 0 && v.length <= 8 && v.every((x) => typeof x === 'string' && /^[a-z][a-z0-9_-]{0,19}$/.test(x));

/** A value that is not taken, as it is said back. */
function told(value) {
  if (value === null) return 'has no value';
  if (typeof value === 'number' && !Number.isFinite(value)) return 'is not a number';
  return `is ${JSON.stringify(value).slice(0, 20)}`;
}

/** What is wrong with one value of the file, and how to put it right; null when it is taken. */
function unfit(key, value) {
  const { floor, ceiling } = SETTINGS[key], [group, name] = key.split('.');
  if (floor === undefined) return isNames(value) ? null : [`${key} is not a list of names`, `write ${key} as 1 to 8 names in small letters, as [one, two]`];
  if (Number.isInteger(value) && value >= floor && value <= ceiling) return null;
  return [`${key} ${told(value)}`, `under ${group}: write ${name} as a whole number from ${floor} to ${ceiling}`];
}

/** The names a project sets under one group. */
const namesIn = (group) => Object.keys(SETTINGS).filter((key) => key.startsWith(`${group}.`)).map((key) => key.split('.')[1]).join(', ');
/** The setting a name stands for wherever it is written: by its whole name, or by its last part. */
const meant = (written) => Object.keys(SETTINGS).find((key) => key === written || key.split('.')[1] === written);
/** Where a key stands in the table, so that what decides who holds work is said first; anything else comes after. */
const placeOf = (name) => { const at = Object.keys(SETTINGS).findIndex((key) => key === name || key.startsWith(`${name}.`)); return at < 0 ? Infinity : at; };

/** Why a key that is none of the table's is passed over. */
function notYours(key) {
  const named = key.replace(/\s+/g, ' ').slice(0, 40), group = GROUPS.find((g) => key.startsWith(`${g}.`));
  return [`${named} is core's and cannot be set here`, group ? `under ${group}: a project sets only ${namesIn(group)}` : `take it out; a project sets only ${GROUPS.join(', ')}`];
}

/** A setting written where it is not read: where it goes, in one line that is true whether its group is in the file or not. */
function misplaced(written, key, value) {
  const [group, name] = key.split('.'), { floor, ceiling } = SETTINGS[key], wrong = unfit(key, value);
  if (!name) return [`${written} goes at the top`, `at the top, put ${wrong ? '1 to 8 names' : value.join(', ')} in ${key}:`];
  return [`${written} goes under ${group}:`, `under ${group}: write ${name}: ${wrong ? `${floor} to ${ceiling}` : value}`];
}

/** What the project's own rules file says, judged key by key against the table: what is `set`, and the `faults`. */
export function ownSettings(said) {
  const set = {}, found = [];
  const pass = ([why, fix], at = Infinity) => found.push({ at, fault: { file: OWN_FILE, why, fix } });
  const judge = (parent, name, value) => {
    const key = parent ? `${parent}.${name}` : name;
    // A dotted name is how the tool says a setting, not how the file writes it.
    if (Object.hasOwn(SETTINGS, key) && (parent || !name.includes('.'))) {
      const wrong = unfit(key, value);
      if (wrong) pass(wrong, placeOf(key));
      else set[key] = value;
    } else if (meant(name)) pass(misplaced(name.includes('.') ? name : key, meant(name), value), placeOf(meant(name)));
    else pass(notYours(key));
  };
  if (said !== null && said !== undefined && !isGroup(said)) pass(['not a map of settings', 'write it as hold: then free_minutes: 45 under it']);
  else for (const [name, value] of Object.entries(said ?? {})) {
    const group = GROUPS.includes(name) && !Object.hasOwn(SETTINGS, name);
    if (!group) judge(null, name, value);
    else if (isGroup(value)) for (const [key, x] of Object.entries(value)) judge(name, key, x);
    else pass([`${name} holds no settings`, `under ${name}: write ${namesIn(name)}`], placeOf(name));
  }
  return { set, faults: found.sort((a, b) => (a.at === b.at ? 0 : a.at - b.at)).map((x) => x.fault) };
}

/** What go says of files of a project's plugins that are not taken as written: three faults at most, one warned line to each file or
 *  place with its fixes under it, and how many more there are. Each fault is `{ file, why, fix }`; no faults, no line. */
export function warnedRows(faults) {
  const most = faults.slice(0, 3), more = faults.length - most.length, files = [...new Set(most.map((f) => f.file))];
  return files.flatMap((file, i) => {
    const of = most.filter((f) => f.file === file), rest = more && i === files.length - 1 ? `; and ${more} more: ldgr check` : '';
    return [`warned: ${file}: ${of.map((f) => f.why).join('; ')}${rest}`, `  fix: ${[...new Set(of.map((f) => f.fix))].join('; ')}`];
  });
}
/** All the faults in one line, for a screen with no room: how many, and where they are read with their fixes. A file the reader's own
 *  work uses is named, by its kind and name. */
export function foldedRow(faults) {
  const own = faults.find((f) => f.theirs);
  return `warned: ${faults.length} plugin fault${faults.length === 1 ? '' : 's'}, ${own ? `one in ${own.of}` : 'passed over'}: ldgr check`;
}
/** A fault as `check` says it: as `go` does, and under it the names its fix lists, each with when to use it. */
export const checkRows = (fault) => [...warnedRows([fault]), ...(fault.more ?? []).map((line) => `     ${line}`)];
/** What `go` says of the project's own plugins and rules file: what is wrong with them, `theirs` first, and what is in force from the
 *  rules, named as the project's. With `yours`, the names in force, and no fault, it is all one line. */
export function ownRows({ own }, theirs = [], yours = []) {
  // In the table's order, so that the numbers that decide who holds work are never behind the cut.
  const set = Object.entries(SETTINGS).filter(([key]) => Object.hasOwn(own?.set ?? {}, key)).flatMap(([key, { core }]) => {
    if (!Array.isArray(core)) return [`${key} ${own.set[key]}`];
    const added = own.set[key].filter((word) => !core.includes(word));
    return added.length ? [`${key} adds ${added.join(', ')}`] : [];
  }), more = set.length - 4;
  const numbers = set.length ? `${set.slice(0, 4).join(' · ')}${more > 0 ? ` · and ${more} more` : ''}` : '';
  const faults = [...theirs, ...(own?.faults ?? [])], others = yours.length - 6;
  if (yours.length && !faults.length) return [`plugins  yours: ${yours.slice(0, 6).join(', ')}${others > 0 ? ` and ${others} more` : ''}${numbers ? ` · rules.yaml: ${numbers}` : ''}`];
  return [...(numbers ? [`Yours, from ${OWN_FILE}: ${numbers}`] : []), ...warnedRows(faults)];
}

export const LIMITS = { title: 50, goal: 90, criterion: 90, criteria: 6, steps: 4, step: 60, width: 80, model: 60, text: 200, field: 500, evidence: 10, notes: 5 };
/** Fields an agent writes in its own words: at most LIMITS.text characters. Any other field (an address, a command) gets LIMITS.field. */
const PROSE = new Set(['text', 'why', 'did', 'next', 'blocked', 'what', 'where', 'scope', 'pattern', 'over', 'principles']);
/** What an agent writes in its own words, field by field: the characters that fit, and how that is said where the field is typed. A model counts
 *  words well and characters badly, so it is told words and held to characters. */
const FORM = { title: [LIMITS.title, '2-5 words'], goal: [LIMITS.goal, 'max 12 words'], acceptance: [LIMITS.criterion, 'max 12 words'], steps: [LIMITS.step, 'max 8 words'], measure: [80, 'max 8 words'], target: [30, 'a number, like 0 of 200'],
  check: [90, 'max 12 words'], tests: [100, 'max 12 words'], over: [100, 'max 12 words'], principles: [60, 'max 8 words'], why: [110, 'max 15 words'], send: [110, 'max 15 words'], model: [LIMITS.model, 'one name'], area: [30, '1 or 2 words'], areas: [30, '1 or 2 words'], pattern: [30, '1 or 2 words'], scope: [30, '1 or 2 words'], who: [40, 'one name'] };
/** The kinds whose sentence is read again and again; a note or a handoff has LIMITS.text. */
const SENTENCE = [110, 'max 15 words'], BRIEF = new Set(['aim', 'approach', 'practice', 'decision', 'lesson', 'assumption', 'block', 'postmortem', 'exception', 'opportunity']);
const roomFor = (l, field) => (field === 'text' && BRIEF.has(l.kind) ? SENTENCE : FORM[field] ?? [PROSE.has(field) || field === 'text' ? LIMITS.text : LIMITS.field, 'one or two sentences']);
/** Fields the tool fills in: a command's kept output has its own limit, and a verdict repeats the task's criteria. */
const TOOL_WRITTEN = new Set(['claim', 'criteria']);
/** What is counted in a total, and as passed: dropped work is in neither. Every total and passed is taken from here. */
export const TALLY = { total: (t) => t.status !== 'dropped', passed: (t) => t.status === 'passed' };
export const tallied = (tasks) => ({ passed: tasks.filter((t) => TALLY.passed(t)).length, total: tasks.filter((t) => TALLY.total(t)).length });
/** What each thing that wants attention is, said where it is made: stuck on a question, needs the owner's yes, waits for a verdict, is wrong
 *  and to be put right, has had no update or run past its end, or is nothing urgent. Its tone says only how loud it is. */
export const ATTENTION_TYPES = ['Blocked', 'Approve', 'Grade', 'Fix', 'Late', 'Note'];
/** Which attention items need someone, an agent or the owner: everything but a note. */
export const needsSomeone = (a) => a.type !== 'Note';
/** What a block can be stuck on that agents clear themselves. Anything else waits for a person, and so does what nobody named. */
export const AGENTS_CLEAR = ['dependency', 'defect'];
/** Which of them need the owner, and so are counted as "Needs you": a yes, and a question. An item may say so itself, as `owner`. */
export const NEEDS_YOU = { id: 'needs_you', says: 'What only the owner can settle: a yes, an answer, or money and records at risk.', of: (a) => a.owner ?? ['Approve', 'Blocked'].includes(a.type) };

/** The Board's lanes, in order: each holds the tasks in these states. One more lane is one entry. A dropped task is in none. */
export const LANES = [{ id: 'needs', title: 'Stuck', holds: ['blocked', 'failed'], says: 'Tasks that are blocked, or failed and not yet explained.' },
  { id: 'open', title: 'Open', holds: ['ready', 'waiting', 'retry'], says: 'Tasks nobody is working on: ready, waiting, or to be tried again.' },
  { id: 'in_progress', title: 'In progress', holds: ['in_progress'], says: 'Tasks an agent is working on.' },
  { id: 'awaiting', title: 'To grade', holds: ['completed'], says: 'Tasks done and waiting for a different agent to grade them.' },
  { id: 'passed', title: 'Passed', holds: ['passed'], says: 'Tasks a different agent passed.' }];
export const ID = { wave: /^W\d+$/, task: /^[TB]\d+$/, opportunity: /^I\d+$/, decision: /^D\d+$/, ceremony: /^C\d+$/ };
const SHAPE = { wave: 'W<number>', task: 'T<number> (work) or B<number> (bug)', opportunity: 'I<number>', decision: 'D<number>', ceremony: 'C<number>' };
const ID_FIELD = { wave: 'wave', task: 'task', opportunity: 'opp', decision: 'decision', ceremony: 'ceremony' };

/** The core rules that are always enforced. A module adds its own in `dayOne`. */
export const DAY_ONE = new Set(['bad-kind', 'module-off', 'no-who', 'no-text', 'no-ts', 'bad-id', 'duplicate-wave', 'duplicate-task',
  'duplicate-opportunity', 'duplicate-ceremony', 'unknown-task', 'unknown-wave', 'unknown-need', 'unknown-decision', 'bad-transition',
  'chain-broken', 'no-evidence', 'self-verdict', 'bad-result', 'no-criteria', 'verdict-inconsistent', 'no-validation', 'settled',
  'no-new-evidence', 'bad-mode', 'bad-block-type', 'no-order', 'no-rule', 'too-long', 'duplicate-note', 'bad-release', 'duplicate-release', 'unknown-rule', 'unproven-rule', 'bad-used']);

/** The core rules that only ever warn, each with why no decision can make it refuse. */
const CORE_ADVICE = { 'shared-files': "a card's list of files may be out of date", 'over-agents': 'the most agents of a wave is guidance' };

/** The core rules that start in warn mode. A module lists its own in `rules`. A decision can set only a rule named in one of them. */
export const WARN_RULES = new Set(['bad-skills', 'no-title', 'title-too-long', 'no-goal', 'goal-too-long', 'no-acceptance', 'acceptance-too-long', 'bad-steps',
  'shared-files', 'no-severity', 'no-blast', 'bug-no-evidence', 'bug-not-pooled', 'bad-source', 'step-order', 'no-steps', 'steps-unfinished',
  'verdict-missing-criteria', 'too-many-notes', 'nothing-to-explain', 'bad-cause', 'bad-resolution', 'resolution-mismatch', 'no-source',
  'pattern-mismatch', 'pattern-count', 'bad-retire', 'no-block-type']);
export const READY_AFTER = 3;

export class Violation extends Error {
  constructor(rule, message, fix) {
    super(message);
    this.rule = rule;
    this.fix = fix;
  }
}
export const bad = (rule, message, fix) => {
  throw new Violation(rule, message, fix);
};

export const hashOf = (raw) => createHash('sha256').update(raw).digest('hex');
/** A name as compared: the same person however it was typed (case, spaces, invisible characters). */
export const normWho = (w) => String(w ?? '').normalize('NFKC').toLowerCase().replace(/[\s\p{C}\p{Z}]+/gu, '');
/** A real, finite, non-negative number. A string, NaN, Infinity or a negative figure would corrupt what is added up. */
export const isAmount = (x) => typeof x === 'number' && Number.isFinite(x) && x >= 0;
/** A figure typed on the command line. Anything that is not plain digits is passed on unchanged, for the check to refuse. */
export const toNumber = (s) => (typeof s === 'string' && /^(\d+(\.\d*)?|\.\d+)$/.test(s.trim()) ? Number(s) : s);
export const modeOf = (st, rule) => (st.dayOne.has(rule) || (st.modes[rule] === 'enforce' && !st.advice.has(rule)) ? 'enforce' : 'warn');
/** Evidence is a list of type and ref. When written now neither may be blank; history is read as it was written. */
export const hasEvidence = (e, strict = true) => Array.isArray(e) && e.length > 0
  && e.every((x) => x && [x.type, x.ref].every((v) => typeof v === 'string' && (strict ? v.trim() : v) !== ''));
/** A map keyed by ids people type: no inherited name such as "constructor" is ever found in it. */
export const bare = () => Object.create(null);
const refs = (e) => new Set((e ?? []).map((x) => `${x.type}:${x.ref}`));

/** A bug's priority, computed, never typed: P0 when severity is high and the whole system is hit, P1 when it is high and a container is. */
export function priorityOf(severity, blast) {
  const wide = ['container', 'system'].includes(blast);
  if (severity === 'high' && wide) return blast === 'system' ? 'P0' : 'P1';
  if (severity === 'high' || (severity === 'medium' && wide)) return 'P2';
  return 'P3';
}

/** The next free id with this prefix, one past the highest number in use. */
export function nextId(prefix, ids) {
  let max = 0;
  for (const id of ids) {
    if (typeof id === 'string' && id.startsWith(prefix) && /^\d+$/.test(id.slice(prefix.length))) max = Math.max(max, Number(id.slice(prefix.length)));
  }
  return `${prefix}${max + 1}`;
}

/** An empty ledger. `modules` are every module the kit holds (their lines stay readable when off); `enabled` the ids switched on. */
export function empty({ modules = [], enabled = [], modes = {}, config = {}, contract = null, plugins = null, own = null } = {}) {
  const st = {
    n: 0, last: null, lines: new Map(), tasks: bare(), waves: bare(), opps: bare(), decisions: bare(), releases: bare(), decisionLog: [], ceremonies: [],
    postmortemIds: [], warnings: [], exceptions: [], failures: [], uses: [], focus: [], focusText: '', pending: [], modes: { ...modes }, baseModes: { ...modes },
    all: modules, on: modules.filter((m) => enabled.includes(m.id)), dayOne: new Set(DAY_ONE), advice: new Set([...Object.keys(CORE_ADVICE), ...modules.flatMap((m) => m.advice ?? [])]), mod: {}, config, contract, plugins, own,
    // The owner's key once there is one, and every approval on record, signed or not.
    owner: null, approvals: [],
    // The last line each writer wrote: what says whether work it holds has been passed on, or left quiet.
    said: new Map(),
  };
  for (const m of modules) {
    for (const r of m.dayOne ?? []) st.dayOne.add(r);
    st.mod[m.id] = m.init ? m.init({ config, contract }) : {};
  }
  return st;
}

const owner = (st, kind) => st.all.find((m) => (m.kinds ?? []).includes(kind));

/** True when a rule belongs only to modules that are off, so nothing about it is shown. */
export function ruleIsOff(st, rule) {
  const owns = (m) => (m.dayOne ?? []).includes(rule) || (m.rules ?? []).includes(rule);
  return st.all.some(owns) && !st.on.some(owns);
}

/** A wave is completed when every member is settled: passed, dropped, or failed with its post-mortem written and no retry pending. */
export function waveStatus(st, w) {
  if (st.waves[w]?.closed) return 'closed';
  const members = membersOf(st, w);
  return members.length > 0 && members.every(settled) ? 'completed' : 'open';
}
/** Whether all that has passed in a wave is the looking before the work: a module knows which tasks those are. */
export const onlyLooked = (st, w) => st.on.some((m) => m.onlyLooked?.(st, w));
const membersOf = (st, w) => Object.values(st.tasks).filter((t) => t.wave === w);
const settled = (t) => (t.status === 'passed' || t.status === 'dropped' || (t.status === 'failed' && !t.pendingRetry)) && t.unexplained === 0;

/** Why a wave that is not completed cannot be closed, and what puts it right. */
function notDone(st, w) {
  if (st.waves[w].closed) return [`wave ${w} is closed already`, 'see where things stand: ldgr ready'];
  const t = membersOf(st, w).find((x) => !settled(x));
  if (!t) return [`wave ${w} has no work yet`, `file some: ldgr task "..." --accept "what must be true" --wave ${w}`];
  // Passed work whose earlier failure was never explained takes only that explanation.
  const fix = t.status === 'passed' ? `write why it failed first: ldgr postmortem ${t.id} --cause <cause> --resolution fixed --who <you> --evidence test:<file> "why, max 15 words"` : `finish or drop it first: ldgr brief ${t.id}`;
  return [`wave ${w} still has ${t.id} open`, fix];
}

/** Refuses a line that carries more than a record should. Only new lines are judged, so an older ledger always reads back. */
function checkSize(l) {
  if (l.kind === 'warning') return;
  for (const [field, value] of Object.entries(l)) {
    if (TOOL_WRITTEN.has(field)) continue;
    const [max, words] = roomFor(l, field);
    for (const v of [value].flat()) {
      for (const s of v && typeof v === 'object' ? Object.values(v) : [v]) {
        if (typeof s === 'string' && s.length > max) bad('too-long', `${field} is ${s.length} characters, limit ${max}`, `say it in ${words}; put the detail in a file and name that file`);
      }
    }
  }
  if (Array.isArray(l.evidence) && l.evidence.length > LIMITS.evidence) bad('too-long', `${l.evidence.length} evidence pointers, limit ${LIMITS.evidence}`, 'cite the few that prove it, or one file that lists the rest');
}
const sameText = (a, b) => normWho(a) === normWho(b);

/** Whether a failed task that is to be tried again has now failed twice running for the same cause, on the same criteria: another try alike would tell nobody anything. */
export function stuck(st, id) {
  const [a, b] = st.failures.filter((f) => f.task === id).slice(-2), kind = (f) => `${f.because?.cause}|${f.unmet.join('|')}`;
  return st.tasks[id].status === 'failed' && st.tasks[id].pendingRetry && Boolean(b?.because) && kind(a) === kind(b);
}
/** Three fails in a row say stop, whatever each failed for; two alike say so sooner, in their own words. Passed work is never graded again,
 *  so every fail a task has is in that row. */
export const failedOut = (st, t) => (t.status === 'failed' && t.fails >= 3 && !stuck(st, t.id) ? `${t.id} failed ${t.fails} times running: rewrite its card or drop it` : null);

// ---------- who holds the work ----------

/** Whoever has a task in hand, or asked from work in hand. A question about failed work is asked by nobody who holds it. */
const holderOf = (t) => (t.status === 'in_progress' || (t.status === 'blocked' && !t.asked) ? t.who : null);
/** Whether the holder's last line of all passes the task on: a handoff that names it, or no task at all. */
const handedOff = (last, t) => last.kind === 'handoff' && [t.id, null].includes(last.task);
/** How long the holder must be quiet after that line: less after a note on this task, since a note in the middle of work does not pass
 *  it on, but a note and then silence does. */
const quietLimit = (st, last, t) => {
  const free = setting(st, 'hold.free_minutes');
  return last.kind === 'note' && last.task === t.id ? Math.min(setting(st, 'reports.silent_minutes'), free) : free;
};

/** From when the hold on a task counts its holder's quiet: its last line, or the later answer to this task's question, for waiting is not
 *  being away. An answer on another task moves nothing here. */
const quietSince = (st, t, last) => Math.max(Date.parse(last.ts), Date.parse(answered(st, t)?.ts ?? last.ts));

/** How the hold on a task stands at a moment, or null when nobody holds it: `free` for another to take, held by an agent that is
 *  `running`, or freed by silence in `minutes`, sooner with a `handoff` where the project has them. A module's `alive` says whether the holder's program runs, where it can tell. */
export function holdOf(st, t, now) {
  const who = holderOf(t);
  if (!who) return null;
  const alive = st.on.map((m) => m.alive?.(st, t)).find((x) => x !== undefined);
  // The owner's exception frees it whatever else is so; short of that an agent known to be running keeps it.
  if (alive && !t.freed) return { who, running: true };
  const last = st.said.get(normWho(who));
  if (t.freed || alive === false || handedOff(last, t)) return { who, free: true };
  const minutes = Math.ceil((quietSince(st, t, last) - Date.parse(now)) / 60000) + quietLimit(st, last, t);
  return minutes > 0 ? { who, minutes, handoff: st.on.some((m) => m.kinds?.includes('handoff')) } : { who, free: true };
}
const DAY = 864e5;
/** Whether the agent holding this work has left it, by a handoff or a day of silence, and another may take it now. One whose program still
 *  runs keeps it; a shorter silence may be long work, so it only frees it. */
export function leftBehind(st, t, now) {
  if (!holdOf(st, t, now)?.free) return false;
  const last = st.said.get(normWho(t.who));
  return handedOff(last, t) || Date.parse(now) - quietSince(st, t, last) >= DAY;
}
/** When held work frees, in the one form every refusal and screen says it. */
export const whenFree = (hold) => `it frees in ${hold.minutes} min${hold.handoff ? `, or at once with ${hold.who}'s handoff` : ''}`;

/** Fields the writer gives a line, which say nothing about what was typed. */
const WRITERS = new Set(['id', 'ts', 'prev', 'sig']);
/** Whether a line on record says all that a typed one says, and no more. An id nobody typed is the writer's, and a name is the same
 *  however it is typed. */
export function alike(line, on) {
  const given = ID_FIELD[line.kind] ?? line.kind;
  const said = (l, k) => JSON.stringify(k === 'who' ? normWho(l[k]) : l[k]);
  return [...new Set([...Object.keys(line), ...Object.keys(on)])]
    .filter((k) => !WRITERS.has(k) && !(k === given && line[k] === undefined))
    .every((k) => said(line, k) === said(on, k));
}

/** The newest line on record that is alike and still stands, or undefined. */
export const onRecordAs = (st, line, stands = () => true) => [...st.lines.values()].findLast((x) => x.kind === line.kind && alike(line, x) && stands(x));

/** A decision stands until another takes its place. The log holds one row for each decision line, in the same order. */
function standing(st, on) {
  const nth = [...st.lines.values()].filter((l) => l.kind === 'decision').indexOf(on);
  return !st.decisionLog[nth].superseded;
}

/** What the core files under an id of its own, and when what was filed still stands. Work that passed or was dropped, and a closed
 *  wave, may be filed again. */
const FILED = {
  task: (st, on) => !['passed', 'dropped'].includes(st.tasks[on.task].status),
  wave: (st, on) => !st.waves[on.wave].closed,
  decision: standing,
};

/** Whether the holder's step is closed already, in the same words, in the try that is running: a verdict ends a try. */
function closedAlready(st, l) {
  const t = st.tasks[l.task];
  if (t?.status !== 'in_progress' || normWho(l.who) !== normWho(t.who)) return false;
  const past = [...st.lines.values()].filter((x) => x.task === l.task);
  return past.slice(past.findLastIndex((x) => x.kind === 'verdict') + 1).some((x) => x.kind === 'step' && alike(l, x));
}

/** Where what a typed line would only say again is already recorded: its `id`, and the `line` there when it was filed as one. Null for
 *  a line that says something new, which is the writer's to write. What only the owner may write is never a repeat: it is signed each
 *  time it is meant. A module says what is a repeat among its own lines, in `repeats`. */
export function repeatOf(st, l) {
  if (l.imported) return null;
  const t = st.tasks[l.task];
  if (l.kind === 'start') {
    // A start that names another team says something new: the module judges it, and refuses it.
    const same = t?.status === 'in_progress' && normWho(l.who) === normWho(t.who) && st.on.every((m) => m.sameStart?.(st, l) ?? true);
    return same ? { id: t.id } : null;
  }
  if (needsOwner(st, l)) return null;
  if (l.kind === 'step') return closedAlready(st, l) ? { id: t.id } : null;
  if (!Object.hasOwn(FILED, l.kind)) return st.on.map((m) => m.repeats?.(st, l)).find(Boolean) ?? null;
  const on = onRecordAs(st, l, (x) => FILED[l.kind](st, x));
  return on ? { id: on[ID_FIELD[l.kind]], line: on } : null;
}

/** Whether this line only argues with an approved pick: a task proposes another, and the pick stands until the owner signs the change. */
const onlyArgues = (l, d) => l.pick !== undefined && /^[TB]\d+$/.test(l.from ?? '') && Boolean(d.approved);
/** The decisions this line takes the place of. */
const displaced = (st, l) => st.decisionLog.filter((d) => !d.superseded && !onlyArgues(l, d) && (d.id === l.decision || (l.supersedes ?? []).includes(d.id)));

/** What of the core only the owner may do, in words that say what would be signed. */
function coreNeeds(st, l) {
  if (l.kind === 'exception') return [`let ${l.task} past the rule ${l.rule}`];
  if (l.kind === 'release') return [`release contract ${l.version} (${hashOf(JSON.stringify(l.files ?? {})).slice(0, 12)})`];
  if (l.kind !== 'decision') return [];
  const out = l.rule === undefined ? [] : [l.mode === 'enforce' ? `enforce the rule ${l.rule}` : `set the rule ${l.rule} to warn only`];
  // What the owner signed, said yes to or approved, and what sets a rule, is replaced by the owner only.
  const theirs = (d) => d.signed || d.rule || d.approves.length || d.approved;
  for (const d of displaced(st, l).filter(theirs)) out.push(`replace ${d.id}, ${d.approved ? `the approved pick of ${d.pick}` : d.approves.length ? "the owner's yes" : d.rule ? `which set ${d.rule}` : 'which the owner signed'}`);
  return out;
}

/** What makes a line the owner's to write, or null: the core's reasons and every module's, on or off, with the line's own sentence. */
export function needsOwner(st, l) {
  const said = [...coreNeeds(st, l), ...st.all.map((m) => m.needsOwner?.(st, l))].filter(Boolean);
  if (!said.length) return null;
  if (l.supersedes?.length) said.push(`replacing ${l.supersedes.join(', ')}`);
  return `${said.join('; ')}: "${l.text}"`;
}

/** A key line is signed by its own key, or, once there is one, by the key before it. */
function checkKey(st, l) {
  const had = st.owner;
  if (!methodOf(l.method) || typeof l.key !== 'string' || typeof l.project !== 'string' || !l.project || (had && l.project !== had.project)) bad('bad-key', 'a key line names this project, the key and a known way of signing', 'the owner runs ldgr key in their own terminal');
  if (!signedBy(had?.key ?? l, l.project, l)) bad('bad-key', had ? 'a new key counts only when signed by the key before it' : 'a key line is signed by its own key', 'the owner keeps the key that is there');
}

/** A list of names or ids. */
export const listOfWords = (x) => Array.isArray(x) && x.every((s) => typeof s === 'string' && s !== '');
/** The fields an approval is made of, each with the one form it takes. A module holds the form of its own in `approvalForms`. */
const CORE_FORMS = {
  rule: (v, l) => ['decision', 'exception', 'warning'].includes(l.kind) && typeof v === 'string' && v !== '',
  mode: (v, l) => l.kind === 'decision' && ['warn', 'enforce'].includes(v),
  supersedes: listOfWords,
};

/** A signature that is there must be good; one that is needed must be there. Once there is a key, an approval field in any other form is
 *  refused. Before there is one, what is on record reads as it did, and nothing new is approved. */
function checkSignature(st, l, replay) {
  if (l.sig !== undefined && !(st.owner && signedBy(st.owner.key, st.owner.project, l))) bad('bad-signature', `the signature on ${l.id} does not match it: it was copied, or the line or the history before it changed`, 'restore the ledger from version control');
  if (st.owner) for (const [field, ok] of [CORE_FORMS, ...st.all.map((m) => m.approvalForms ?? {})].flatMap(Object.entries)) {
    if (l[field] !== undefined && !ok(l[field], l)) bad('bad-approval', `line ${l.id}: "${field}" is not in the form an approval takes`, 'restore the ledger from version control');
  }
  const asked = l.sig === undefined ? needsOwner(st, l) : null;
  if (!asked) return;
  if (st.owner) bad('needs-owner', `this needs the owner: ${asked}`, 'the owner runs it in their own terminal');
  // The release the tool itself makes as a ledger's first line is nobody's approval.
  if (!replay && !(l.kind === 'release' && st.n === 0)) bad('no-key', `this needs the owner, and no owner key is set: ${asked}`, `the owner sets one, once, in their own terminal: ${RUN} key`);
}

/** What the checks of one line share: the line, the task it names, and the ways a rule speaks about it. */
function judging(st, l, replay) {
  // A rule in warn mode records a warning for this line and lets it through; an imported line (history being backfilled) never warns.
  const soft = (rule, message, fix) => {
    if (modeOf(st, rule) === 'enforce' && !l.imported) bad(rule, message, fix);
    if (!l.imported) st.pending.push({ rule, text: message, fix });
  };
  const evidenceRule = (rule, message, fix) => (l.imported ? undefined : bad(rule, message, fix));
  const proven = (e) => hasEvidence(e, !replay);
  const idOk = (kind, id) => {
    if (!ID[kind].test(id ?? '') || (!replay && id.length > 8)) bad('bad-id', `${kind} id "${id}"`, `${kind} ids look like ${SHAPE[kind]}`);
  };
  const short = (field, max) => {
    const s = l[field];
    if (typeof s !== 'string' || !s.trim()) soft(`no-${field}`, `a ${l.kind} line needs a ${field}`, `add a ${field} (at most ${max} characters)`);
    else if (s.length > max) soft(`${field}-too-long`, `${field} is ${s.length} characters, limit ${max}`, 'shorten it; detail belongs in the acceptance criteria');
  };
  const t = l.task ? st.tasks[l.task] : undefined;
  const mustTask = () => {
    if (!t) bad('unknown-task', `no task "${l.task}"`, `file the task first (ldgr task ${l.task ?? '<id>'} ...)`);
    return t;
  };
  const moveFrom = (...ok) => {
    mustTask();
    if (l.kind === 'start' && t.status === 'in_progress') return;      // who may take held work is judged last
    if (!ok.includes(t.status) && t.status === 'completed') bad('bad-transition', `${l.kind}: ${l.task} is done and waits for a different agent to grade it`, 'nothing more to record: tell the owner if nobody else can');
    if (!ok.includes(t.status) && t.status === 'passed') bad('bad-transition', `${l.kind}: ${l.task} has passed, and passed work stays passed`, 'file the new work: ldgr task "..." --accept "what must be true"');
    if (!ok.includes(t.status)) bad('bad-transition', `${l.kind} on ${l.task} while ${t.status}`, `${l.kind} is allowed only from: ${ok.join(', ')}`);
  };
  return { st, l, t, replay, soft, evidenceRule, proven, idOk, short, mustTask, moveFrom };
}

/** What every line has, whatever its kind: a known kind, a writer, a sentence, a time and its place in the chain. */
function checkEnvelope(st, l, mod, replay) {
  if (!CORE_KINDS.includes(l.kind) && !mod) bad('bad-kind', `unknown kind "${l.kind}"`, `use one of: ${CORE_KINDS.join(', ')}`);
  if (mod && !replay && !st.on.includes(mod)) bad('module-off', `a ${l.kind} line belongs to the ${mod.id} module, which is off`, `ldgr module on ${mod.id}`);
  if (typeof l.who !== 'string' || !normWho(l.who)) bad('no-who', 'every line names who wrote it', 'name the writer with --who');
  if (!l.text && !l.title) bad('no-text', 'every line carries one plain sentence', 'add the sentence');
  if (!l.ts || Number.isNaN(Date.parse(l.ts))) bad('no-ts', 'every line carries a UTC timestamp', 'add "ts"');
  if (l.prev !== undefined && l.prev !== st.last) bad('chain-broken', `line ${l.id} does not follow the line before it`, 'a line is never edited, removed or moved; restore the file from version control, then append a correcting line');
}

function checkWave({ st, l, idOk, short, soft }) {
  idOk('wave', l.wave);
  if (st.waves[l.wave]) bad('duplicate-wave', `wave "${l.wave}" already exists`, 'use a new wave id');
  short('title', LIMITS.title);
  short('goal', LIMITS.goal);
  if (l.skills != null && (!Array.isArray(l.skills) || l.skills.some((s) => typeof s !== 'string'))) soft('bad-skills', 'skills is a list of skill names', 'give each skill its own --skill');
}

function checkAcceptance({ l, soft }) {
  if (!Array.isArray(l.acceptance) || !l.acceptance.length || l.acceptance.length > LIMITS.criteria || l.acceptance.some((a) => typeof a !== 'string' || !a)) {
    soft('no-acceptance', `a task lists 1 to ${LIMITS.criteria} acceptance criteria`, 'add --accept "what must be true", once per criterion');
  } else if (l.acceptance.some((a) => a.length > LIMITS.criterion)) soft('acceptance-too-long', `a criterion is over ${LIMITS.criterion} characters`, 'split it into two criteria');
}

/** Where work meant for a closed wave goes instead: the open wave, or a new one. */
function elsewhere(st) {
  const open = Object.keys(st.waves).findLast((w) => !st.waves[w].closed);
  return open ? `file it in the open wave: ldgr task "title, 2-5 words" --accept "what must be true, max 12 words" --wave ${open}`
    : 'open a new wave first: ldgr wave --title "2-4 words" --goal "what is true when it ends, max 15 words" --who <you>';
}

/** The line that opens the wave a task names, by that name where a wave can have it. */
const openIt = (id) => `open it first: ldgr wave ${ID.wave.test(id) && id.length <= 8 ? `${id} ` : ''}--title "2-4 words" --goal "what is true when it ends, max 15 words" --who <you>`;

/** A closed wave takes no new task: nothing there could be held, raised or closed again. A ledger that holds one reads as before. */
function checkTaskWave({ st, l, replay }) {
  if (!st.waves[l.wave]) bad('unknown-wave', `no wave "${l.wave}"`, openIt(l.wave));
  if (st.waves[l.wave].closed && !replay && !l.imported) bad('wave-closed', `wave ${l.wave} is closed by a ceremony`, elsewhere(st));
}

function checkSteps({ l, soft }) {
  if (l.steps != null && (!Array.isArray(l.steps) || l.steps.length < 1 || l.steps.length > LIMITS.steps || l.steps.some((s) => typeof s !== 'string' || !s || s.length > LIMITS.step))) {
    soft('bad-steps', `steps are 1 to ${LIMITS.steps} outcomes of at most ${LIMITS.step} characters`, 'shorten or split the steps');
  }
}

function checkBug({ l, soft, proven }) {
  if (!SEVERITIES.includes(l.severity)) soft('no-severity', 'a bug states its severity first', `add --severity ${SEVERITIES.join(' | ')}`);
  if (!BLASTS.includes(l.blast)) soft('no-blast', 'a bug states its blast radius', `add --blast ${BLASTS.join(' | ')}`);
  if (!proven(l.evidence)) soft('bug-no-evidence','a bug cites the evidence that it fails', 'add --evidence (the failing test, command output or file:line)');
  if (['low', 'medium'].includes(l.severity)) soft('bug-not-pooled', `a ${l.severity} bug goes to the pool, not the work`, 'file it as an opportunity; only a high bug becomes a task');
}

/** Who is sent a task, and why: a name of 1 to 20 characters, then a reason. Only the typed line is judged, so an old one replays. */
function checkSend({ l, replay }) {
  if (replay || l.send === undefined) return;
  if (!l.send.who || l.send.who.length > 20 || !l.send.why) bad('bad-send', '--send says who and why', 'ldgr task "title, 2-5 words" --accept "..." --send "H1: small, every case is in the card"');
}

function checkTask(line) {
  const { st, l, idOk, short, soft } = line;
  checkSend(line);
  idOk('task', l.task);
  if (st.tasks[l.task]) bad('duplicate-task', `task "${l.task}" already exists`, 'use a new task id; to retry a task, start it again');
  short('title', LIMITS.title);
  checkAcceptance(line);
  for (const n of l.needs ?? []) if (!st.tasks[n]) bad('unknown-need', `needs ${n}, which does not exist`, `file the task ${n} first (this also makes a dependency cycle impossible)`);
  if (l.wave) checkTaskWave(line);
  checkSteps(line);
  if (/^B\d+$/.test(l.task)) checkBug(line);
  if (l.from && st.opps[l.from]?.status !== 'pooled') soft('bad-source', `opportunity "${l.from}" is not pooled`, 'promote only a pooled opportunity');
}

function checkStep({ l, t, soft, moveFrom }) {
  moveFrom('in_progress');
  if (!Number.isInteger(l.step) || l.step < 1 || l.step > t.steps.length) soft('step-order', `${l.task} has no step ${l.step}`, `steps run from 1 to ${t.steps.length}`);
  // A new try after a fail goes through the steps again.
  else if (l.step !== t.step + 1 && !(t.attempts > 1 && l.step <= t.step)) soft('step-order', `${l.task} closes step ${l.step} after step ${t.step}`, `close step ${t.step + 1} next`);
}

// ---------- the files a card names ----------

const plainPath = (path) => path.replace(/^(\.\/)+/, '');
/** A card's files as they are compared and shown. A line on record holding anything else there names none. */
const filesOf = (named) => (Array.isArray(named) ? named.filter((x) => typeof x === 'string').map(plainPath).filter(Boolean) : []);
/** Whether a name on a card takes in a file: the file itself, or anything under a folder so named. */
export function covers(named, file) {
  const name = plainPath(named).replace(/\/+$/, ''), path = plainPath(file);
  return path === name || path.startsWith(`${name}/`);
}
const fewOf = (files) => `${files.slice(0, 3).join(', ')}${files.length > 3 ? ` and ${files.length - 3} more` : ''}`;

/** The files of one card that another also names: a folder named takes in what is under it. */
export const sharedFiles = (t, other) => t.touches.filter((mine) => other.touches.some((theirs) => covers(mine, theirs) || covers(theirs, mine)));

/** The work in hand that names a file this task names: who has it, and which files. Work that `but` has in hand is left out. */
export function sharedWith(st, t, but) {
  return Object.values(st.tasks).flatMap((other) => {
    const who = other.id === t.id ? null : holderOf(other);
    if (!who || (but !== undefined && normWho(who) === normWho(but))) return [];
    const files = sharedFiles(t, other);
    return files.length ? [{ id: other.id, who, files }] : [];
  });
}

/** Says so, and no more, when work is taken whose files another has in hand: a list may be out of date, so this never refuses. One
 *  warning, however many tasks share them. */
function warnShared({ st, l, t, soft }) {
  const overlaps = sharedWith(st, t, l.who);
  if (!overlaps.length) return;
  const [{ id, who, files }, ...more] = overlaps;
  soft('shared-files', `${t.id} shares ${fewOf(files)} with ${id}, which ${who} has in hand${more.length ? `, and with ${more.length} more` : ''}`,
    `see where it stands before you change them: ldgr brief ${id}`);
}

/** A new try needs why the last one failed, and what the task needs. */
function checkNewTry(st, t) {
  if (t.status === 'failed' && t.unexplained) bad('unexplained', `${t.id} failed, and why is not written`, `write it first: ldgr postmortem ${t.id} --cause <cause> --resolution retry --who <you> --evidence test:<file> "why, max 15 words"`);
  const [need] = unmet(st, t);
  if (need) bad('needs-unmet', `${t.id} needs ${need}, which has not passed`, `it starts once ${need} has passed: ldgr brief ${need}`);
}

function checkStart(line) {
  const { st, l, t, replay, soft, moveFrom } = line;
  moveFrom('open', 'failed', 'blocked');
  // Work somebody holds is under way already: going on with it, or taking it over, is no new try.
  if (!replay && !l.imported && !holderOf(t)) checkNewTry(st, t);
  if (!t.steps.length && !l.imported) soft('no-steps', `${l.task} starts with no steps`, 'when you file work, name its parts: --step "an outcome"');
  if (!replay) warnShared(line);
}

function checkBlock({ st, l, t, replay, soft, moveFrom }) {
  // Failed, with the reason on record: the owner may be asked before anyone tries again. So may they on work a module says waits for them.
  if (!(t?.status === 'failed' && t.unexplained === 0) && !(t?.status === 'open' && st.on.some((m) => m.asks?.(st, t, l)))) moveFrom('in_progress');
  if (replay) return;
  const types = blockTypes(st);
  if (l.type === undefined) soft('no-block-type', 'a block says what it is stuck on', `add --type ${types.join(' | ')}`);
  else if (!types.includes(l.type)) bad('bad-block-type', `"${l.type}" is not a type of block`, `use one of: ${types.join(', ')}`);
}

/** A task that names a validator is done only with its receipt, or with an exception on record. */
function checkValidation({ st, l, t, evidenceRule }) {
  if (t.validator && !(l.evidence ?? []).some((e) => e?.type === 'validate') && !st.exceptions.some((x) => x.task === l.task && x.rule === 'no-validation')) {
    evidenceRule('no-validation', `${l.task} names the validator ${t.validator} and its done cites no validate receipt`, 'run the validator and cite --evidence validate:<receipt>, or record an exception with the reason and evidence');
  }
}

function checkDone(line) {
  const { l, t, soft, evidenceRule, proven, moveFrom } = line;
  moveFrom('in_progress');
  if (!proven(l.evidence)) evidenceRule('no-evidence', 'completed needs evidence','add --evidence type:ref (commit, test, file, command or validate)');
  checkValidation(line);
  if (t.steps.length && t.step < t.steps.length && !l.imported) soft('steps-unfinished', `${l.task} is done with step ${t.step + 1} of ${t.steps.length} still open`, leftOpen(line.st, l, t));
}

/** What can still be typed about a step left open. Where the rule is enforced the done is refused, so the step can be closed; where it only
 *  warns the work is handed in by then, and no step of it is taken. */
const leftOpen = (st, l, t) => (modeOf(st, 'steps-unfinished') === 'enforce' ? `close it before done: ldgr step ${l.task} ${t.step + 1} --who <you>`
  : `say why it was left: ldgr note ${l.task} "why the step was left, max 15 words" --who <you>`);

/** A verdict may also name what was broken: something a module says this task was held to. */
function checkBroken({ st, l, replay }) {
  for (const id of replay ? [] : l.broke ?? []) {
    if (!st.on.some((m) => m.heldTo?.(st, l.task).includes(id))) bad('bad-result', `${id} is not a criterion number, or a practice ${l.task} was held to`, `use 1 to ${l.criteria?.length ?? 1}, or an id from ldgr brief ${l.task}`);
    if (l.result === 'pass') bad('verdict-inconsistent', 'a pass names nothing broken', `use --result fail, or leave --failed ${l.broke.join(',')} out`);
  }
}

function checkVerdict(line) {
  const { l, t, replay, soft, evidenceRule, proven, moveFrom } = line;
  moveFrom('completed');
  if (t.workers.has(normWho(l.who)) || normWho(l.who) === normWho(t.who)) bad('self-verdict', 'the Evaluator cannot be an agent that did the work', 'have a different agent give the verdict');
  // A note typed while the work was open is a hand in it too; one typed while it waits for a grade is the grader's own. Asked of new
  // lines only: older versions let a note's writer grade.
  if (!replay && !l.imported && t.writers.has(normWho(l.who))) bad('self-verdict', `${l.who} wrote a note on ${l.task}, so cannot grade it`, `another agent grades it: ldgr brief ${l.task}`);
  if (!['pass', 'fail'].includes(l.result)) bad('bad-result', 'result is pass or fail', 'add --result pass | fail');
  checkBroken(line);
  if (!Array.isArray(l.criteria) || !l.criteria.length || l.criteria.some((c) => !c?.criterion || !['pass', 'fail'].includes(c.result))) {
    bad('no-criteria', 'a verdict lists each acceptance criterion with its result', 'judge a task that has acceptance criteria');
  }
  const missing = t.acceptance.filter((a) => !l.criteria.some((c) => c.criterion === a));
  if (missing.length) soft('verdict-missing-criteria', `no result for: ${missing.join('; ')}`, 'judge every acceptance criterion the task listed, using its exact words');
  if ((l.result === 'pass') !== l.criteria.every((c) => c.result === 'pass')) bad('verdict-inconsistent', 'pass requires every criterion to pass', 'fix the result or the criteria');
  if (!proven(l.evidence)) evidenceRule('no-evidence', 'a verdict needs evidence','add --evidence type:ref');
}

function checkPostmortem({ l, t, soft, evidenceRule, proven, mustTask }) {
  mustTask();
  if (!(t.fails > 0 && t.unexplained > 0)) soft('nothing-to-explain', `${l.task} has no unexplained failed verdict`, 'a post-mortem follows a failed verdict, once');
  if (!CAUSES.includes(l.cause)) soft('bad-cause', `cause "${l.cause}"`, `use one of: ${CAUSES.join(', ')}`);
  if (!RESOLUTIONS.includes(l.resolution)) soft('bad-resolution', `resolution "${l.resolution}"`, `use one of: ${RESOLUTIONS.join(', ')}`);
  if (!proven(l.evidence)) evidenceRule('no-evidence', 'a post-mortem records why, with evidence','add --evidence type:ref');
  if (l.resolution === 'fixed' && t.status !== 'passed') soft('resolution-mismatch', '"fixed" means the task now passed', `status is ${t.status}; use "retry" or "pooled"`);
  if (l.resolution === 'retry' && t.status !== 'failed') soft('resolution-mismatch', '"retry" applies to a failed task', `status is ${t.status}`);
}

function checkNote({ l, t, replay, soft, mustTask }) {
  if (replay) return;
  mustTask();
  if (l.imported) return;
  if (t.notes.some((n) => sameText(n, l.text))) bad('duplicate-note', `${l.task} already has this note`, 'nothing to do: it is recorded');
  if ((t.noted.get(normWho(l.who)) ?? 0) >= LIMITS.notes) soft('too-many-notes', `${l.who} has written ${LIMITS.notes} notes on ${l.task} since it was started`, 'note only what changes what the next agent does; put a running log in a file and cite it');
}

function checkDrop({ l, t, replay, mustTask }) {
  mustTask();
  if (t.status === 'passed' || t.status === 'dropped') bad('bad-transition', `cannot drop a ${t.status} task`, 'passed work stays passed');
  if (replay || l.imported) return;
  if (t.status === 'completed') bad('bad-transition', `${l.task} is done and waits for a grade, so it is not dropped`, `a different agent grades it: ldgr brief ${l.task}`);
  if ((t.status === 'failed' || t.asked) && t.tried.has(normWho(l.who))) bad('bad-transition', `${l.task} failed on work of ${l.who}, who therefore does not drop it`, 'another agent or the owner drops it; take other work: ldgr ready');
}

function checkOpportunity({ st, l, idOk, soft }) {
  idOk('opportunity', l.opp);
  if (st.opps[l.opp]) bad('duplicate-opportunity', `opportunity "${l.opp}" exists`, 'use a new id');
  if (!CAUSES.includes(l.cause)) soft('bad-cause', `cause "${l.cause}"`, `use one of: ${CAUSES.join(', ')}`);
  if (!Array.isArray(l.from) || !l.from.length || l.from.some((id) => !st.postmortemIds.includes(id) && !st.lines.has(id))) soft('no-source', 'an opportunity cites at least one post-mortem or bug line', 'add --from <line id>');
}

function checkDecision({ st, l, replay, evidenceRule, proven, idOk }) {
  idOk('decision', l.decision);
  if (!proven(l.evidence)) evidenceRule('no-evidence', 'a decision without evidence is a guess','add --evidence type:ref');
  const prior = st.decisions[l.decision];
  if (prior) {
    if (l.for !== prior.id) bad('settled', `${l.decision} is settled`, `to reopen it, name the line it reopens (--for ${prior.id}) and cite new evidence`);
    const seen = refs(prior.evidence);
    if (![...refs(l.evidence)].some((r) => !seen.has(r))) bad('no-new-evidence', 'reopening needs evidence not already cited', 'add a new evidence pointer');
  }
  for (const d of l.supersedes ?? []) if (!st.decisions[d]) bad('unknown-decision', `no decision "${d}" to supersede`, 'name an existing decision id');
  if (l.rule !== undefined && !['warn', 'enforce'].includes(l.mode)) bad('bad-mode', `mode "${l.mode}"`, 'a decision on a rule sets --mode warn | enforce');
  if (l.rule !== undefined && !replay) checkRule(st, l);
}

function checkRelease({ st, l }) {
  if (!/^v\d+\.\d+$/.test(l.version) || !l.files || typeof l.files !== 'object' || Array.isArray(l.files)) bad('bad-release', 'a release line names the version and the fingerprint of every file', 'run ldgr release --by <who>');
  if (st.releases[l.version]) bad('duplicate-release', `${l.version} was released on ${String(st.releases[l.version].ts).slice(0, 10)}; a change is a new version, never an edit`, 'run ldgr draft, change that, release it');
}

function checkClosedWaves({ st, l, replay }) {
  for (const w of l.closes ?? []) {
    if (!st.waves[w]) bad('unknown-wave', `no wave "${w}"`, 'close only existing waves');
    if (!replay && !l.imported && waveStatus(st, w) !== 'completed') bad('wave-not-complete', ...notDone(st, w));
  }
}

function checkPatterns({ st, l, soft }) {
  for (const p of l.patterns ?? []) {
    const ids = p.opportunities ?? [];
    if (!CAUSES.includes(p.cause) || ids.some((id) => st.opps[id]?.cause !== p.cause)) soft('pattern-mismatch', `pattern "${p.cause}" cites an opportunity of another cause or an unknown one`, 'list only opportunities with that cause');
    if (p.count !== ids.length) soft('pattern-count', `count ${p.count} but ${ids.length} opportunities listed`, 'count must equal the list');
  }
}

function checkCeremony(line) {
  const { st, l, idOk, soft } = line;
  idOk('ceremony', l.ceremony);
  if (st.ceremonies.some((c) => c.ceremony === l.ceremony)) bad('duplicate-ceremony', 'ceremony id used', 'use a new id');
  checkClosedWaves(line);
  checkPatterns(line);
  for (const id of l.retires ?? []) if (st.opps[id]?.status !== 'pooled') soft('bad-retire', `${id} is not pooled`, 'retire only pooled opportunities');
}

function checkFocus({ st, l, replay, evidenceRule, proven }) {
  if (!Array.isArray(l.order) || !l.order.length) bad('no-order', 'a focus line lists what comes first', 'add --order <id>, first first');
  // Only a new line is judged: an old one is read as it was written. A name that is no id (a capability, a domain) is free;
  // an id in small letters is no id of anything, here as in start and brief.
  const gone = replay || l.imported ? null : l.order.find((x) => /^[TBW]\d+$/i.test(x) && !st.tasks[x] && !st.waves[x]);
  if (gone) {
    const what = /^w/i.test(gone) ? 'wave' : 'task';
    bad(`unknown-${what}`, `${gone} is not a ${what}`, 'the order in force stays; see what is filed: ldgr go all');
  }
  if (!proven(l.evidence)) evidenceRule('no-evidence', 'a change of focus says why, with evidence','add --evidence type:ref');
}

function checkException({ l, evidenceRule, proven, mustTask }) {
  mustTask();
  if (!l.rule) bad('no-rule', 'an exception names the rule it excepts', 'add --rule <name>');
  if (!proven(l.evidence)) evidenceRule('no-evidence', 'an exception gives its reason with evidence','add --evidence type:ref');
}

function checkWarning({ l }) {
  if (!l.rule) bad('no-rule', 'a warning names its rule', 'add "rule"');
}

/** The check for each kind of line the core holds. A module's kinds are not here: the module judges its own. */
const KIND_CHECKS = Object.assign(bare(), {
  wave: checkWave, task: checkTask, step: checkStep, start: checkStart, block: checkBlock, done: checkDone, verdict: checkVerdict,
  postmortem: checkPostmortem, note: checkNote, drop: checkDrop, opportunity: checkOpportunity, decision: checkDecision, release: checkRelease,
  ceremony: checkCeremony, focus: checkFocus, exception: checkException, warning: checkWarning, key: ({ st, l }) => checkKey(st, l),
});

/** What a line says was used is taken as said or not at all: a figure that is not one would be added up wrong. */
function checkUsed(st, l, replay) {
  if (replay) return;
  if (['done', 'verdict'].includes(l.kind) && l.tokens !== undefined && !isCount(l.tokens)) bad('bad-used', `tokens must be a whole number, not ${JSON.stringify(l.tokens)}`, 'give --tokens as a count, or leave it out');
  if (l.counts !== undefined && !kindsOf(l.counts, l.tokens)) bad('bad-used', 'the four counts do not add up to the tokens', 'leave the counts out: the program fills them in');
  if (l.price !== undefined && !prices(st).includes(l.price)) bad('bad-used', `"${l.price}" is not a price`, `use one of: ${prices(st).join(', ')}; or leave it out`);
}

/** Module rules. On write only the modules that are on judge a line. On replay a module re-checks only its own kinds, for shape. */
function checkByModules(st, l, { mod, replay, soft }) {
  const ctx = { bad, config: st.config, contract: st.contract, replay, soft: replay ? () => {} : soft };
  for (const m of replay ? (mod ? [mod] : []) : st.on) m.check?.(st, l, ctx);
}

const TAKES = ['start', 'drop'], HOLDERS = [...TAKES, 'step', 'done', 'block'];

/** Work another holds takes no step, finish or question from anyone else, and no start or drop until the hold has ended. Judged after the
 *  modules, so work that waits for an answer is refused for that. */
function checkHeld({ st, l, t, replay }) {
  if (replay || l.imported || !t || !HOLDERS.includes(l.kind)) return;
  const hold = holdOf(st, t, l.ts);
  if (!hold || normWho(l.who) === normWho(hold.who) || (hold.free && TAKES.includes(l.kind))) return;
  if (hold.free) bad('not-owner', `${hold.who} has ${l.task}, and it is free to take`, spentOut(st, t) ? `nothing to take: ${spentOut(st, t)}` : `take it first: ldgr start ${l.task} --who <you>`);
  bad('not-owner', hold.running ? `${hold.who} has ${l.task} and is running: it is not taken over` : `${hold.who} has ${l.task}: ${whenFree(hold)}`,
    `the owner can free it now: ldgr exception ${l.task} --rule not-owner --evidence command:why "why it is taken" --who owner`);
}

/** Whether a line may follow the state. `replay` is true when reading history back: what depends on today's settings is not re-judged. */
export function check(st, l, { replay = false } = {}) {
  const mod = owner(st, l.kind);
  checkEnvelope(st, l, mod, replay);
  const line = judging(st, l, replay);
  KIND_CHECKS[l.kind]?.(line);
  checkUsed(st, l, replay);
  checkByModules(st, l, { mod, replay, soft: line.soft });
  checkHeld(line);
  // Size is judged after that, so a line that is wrong in a more telling way is refused for that.
  if (!replay && !l.imported) checkSize(l);
  // The owner is asked last of all: nobody is asked to sign a line that would be refused anyway.
  if (l.kind !== 'key') checkSignature(st, l, replay);
}

/** A rule a decision can set: one that warns until it is switched on. An old warning may name a rule that is not one any more. */
const settable = (st, rule) => WARN_RULES.has(rule) || st.all.some((m) => (m.rules ?? []).includes(rule));

/** A decision that sets a rule names a real one, and enforcing it cites its warnings from enough different tasks. */
function checkRule(st, l) {
  if (st.dayOne.has(l.rule)) bad('unknown-rule', `"${l.rule}" is always enforced; no decision changes it`, 'leave the rule out of the decision');
  if (st.advice.has(l.rule) && l.mode === 'enforce') bad('unknown-rule', `"${l.rule}" only warns: ${CORE_ADVICE[l.rule] ?? 'money already spent is recorded, whatever it costs'}`, 'leave the rule out of the decision');
  if (!settable(st, l.rule)) bad('unknown-rule', `there is no rule "${l.rule}"`, 'copy the name from a "warned:" message or from ldgr ready');
  if (l.mode !== 'enforce') return;
  const from = new Set();
  for (const e of l.evidence ?? []) {
    if (e.type !== 'line') continue;
    const w = st.warnings.find((x) => x.id === e.ref && x.rule === l.rule);
    if (!w) bad('unproven-rule', `line ${e.ref} is not a warning of "${l.rule}"`, 'cite the warning lines the Rules page of ldgr serve gives');
    from.add(w.task ?? w.about ?? w.id);
  }
  if (from.size < READY_AFTER) bad('unproven-rule', `enforcing "${l.rule}" cites its warnings from ${READY_AFTER} different tasks; this cites ${from.size}`, 'the Rules page of ldgr serve gives the command once the rule is ready');
}

/** What a pick was chosen over, as typed: "SQLite: one writer". The name ends at the first colon. */
const turnedDown = (s) => { const at = String(s).indexOf(':'); return at < 0 ? { name: String(s).trim(), why: '' } : { name: String(s).slice(0, at).trim(), why: String(s).slice(at + 1).trim() }; };

/** What every line says about who holds what, kept before the line's own change: each writer's last line, the task's last word, who
 *  noted or worked a try that is now graded, what the line says was used, and whether an owner's exception has freed the hold there is (not the next one). */
function heard(st, l, t) {
  // A warning is the tool's own line, not something its writer said.
  if (l.kind !== 'warning') st.said.set(normWho(l.who), { kind: l.kind, task: l.task ?? null, ts: l.ts });
  const use = useOf(l, t ? t.wave : l.wave);
  if (use) st.uses.push(use);
  if (!t) return;
  t.lastTs = l.ts;
  if (l.kind === 'verdict') [t.tried, t.writers] = [t.workers, new Set()];
  if (['note', 'handoff'].includes(l.kind) && t.status !== 'completed') t.writers.add(normWho(l.who));
  if (l.kind === 'start') t.freed = false;
  if (l.kind === 'exception' && l.rule === 'not-owner') t.freed = true;
}

function commit(st, l) {
  const t = l.task ? st.tasks[l.task] : undefined;
  heard(st, l, t);
  // What the work used, as its finish and its costs say it, added up; what no line says stays unknown.
  if (t && (l.kind === 'done' || l.kind === 'cost')) {
    if (Number.isInteger(l.tokens) && l.tokens >= 0) t.used.tokens = (t.used.tokens ?? 0) + l.tokens;
    if (typeof l.model === 'string' && l.model) t.used.model = l.model;
    if (typeof l.price === 'string' && l.price) t.used.price = l.price;   // as recorded: the list may have changed since
  }
  switch (l.kind) {
    case 'wave':
      st.waves[l.wave] = { id: l.wave, title: l.title ?? '', goal: l.goal ?? '', skills: l.skills ?? [], budget: l.budget ?? null, closed: false,
        closedBy: null, stage: l.stage ?? null, domain: l.domain ?? null };
      break;
    case 'task':
      st.tasks[l.task] = { id: l.task, seq: st.n, title: l.title ?? '', why: l.why ?? '', acceptance: l.acceptance ?? [], skills: l.skills ?? [],
        severity: l.severity ?? null, blast: l.blast ?? null, priority: /^B\d+$/.test(l.task) ? priorityOf(l.severity, l.blast) : null,
        status: 'open', needs: l.needs ?? [], wave: l.wave ?? null, budget: l.budget ?? null, attempts: 0, fails: 0, unexplained: 0,
        pendingRetry: false, who: null, workers: new Set(), writers: new Set(), evidence: l.evidence ?? [], verdict: null, steps: l.steps ?? [], step: 0, failed: null,
        validator: l.validator ?? null, notes: [], noted: new Map(), lastTs: l.ts, tried: new Set(), freed: false, used: { tokens: null, model: null, price: null },
        stage: l.stage ?? null, domain: l.domain ?? null, capability: l.capability ?? null, goal: l.goal ?? null, touches: filesOf(l.touches), card: l.card ?? null, send: l.send ?? null };
      if (l.from && st.opps[l.from]) st.opps[l.from].status = 'promoted';
      break;
    case 'step':
      if (Number.isInteger(l.step)) t.step = Math.max(t.step, l.step);
      t.workers.add(normWho(l.who));
      break;
    case 'start':
      // A question asked after a failure ends that try, so the answer begins another.
      if (!['blocked', 'in_progress'].includes(t.status) || (t.status === 'blocked' && t.asked)) t.attempts += 1;
      t.asked = false;
      t.status = 'in_progress';
      t.noted = new Map();
      t.who = l.who;
      t.pendingRetry = false;
      t.workers.add(normWho(l.who));
      break;
    case 'block':
      t.asked = t.status === 'failed';
      t.status = 'blocked';
      t.blockedBy = l.text;
      t.blockType = l.type ?? 'unknown';
      break;
    case 'done':
      t.status = 'completed';
      t.evidence = l.evidence ?? [];
      t.workers.add(normWho(l.who));
      break;
    case 'verdict':
      t.status = l.result === 'pass' ? 'passed' : 'failed';
      t.verdict = { result: l.result, who: l.who, ts: l.ts };
      [t.workers, t.pendingRetry] = [new Set(), false];      // a reason typed before this verdict is none for it: no new try until one follows
      if (l.result === 'fail') {
        t.fails += 1;
        t.unexplained += 1;
      }
      // Kept until the task passes, so whoever tries again is told what went wrong. A new failure has a reason of its own.
      t.failed = l.result === 'pass' ? null : { text: l.text === `${l.task} fail` ? `see ${(l.evidence ?? []).map((e) => `${e.type}:${e.ref}`).join(', ')}` : l.text,
        unmet: (l.criteria ?? []).flatMap((c, i) => (c.result === 'fail' ? [`${i + 1}. ${c.criterion}`] : [])), broke: l.broke ?? [], because: null };
      // Every failure is kept as well, with the reason once it is given: what went wrong outlives the retry that put it right.
      if (t.failed) st.failures.push({ id: l.id, task: l.task, ts: l.ts, who: l.who, text: t.failed.text, unmet: t.failed.unmet, broke: t.failed.broke, evidence: l.evidence ?? [], because: null });
      break;
    case 'postmortem':
      t.unexplained = 0;
      if (t.failed) t.failed.because = `${l.text} (${l.cause})`;
      for (const f of st.failures) if (f.task === l.task) f.because ??= { id: l.id, ts: l.ts, who: l.who, text: l.text, cause: l.cause, resolution: l.resolution };
      t.pendingRetry = l.resolution === 'retry';
      st.postmortemIds.push(l.id);
      break;
    case 'drop':
      t.status = 'dropped';
      t.pendingRetry = false;
      break;
    case 'opportunity':
      st.opps[l.opp] = { id: l.opp, status: 'pooled', cause: l.cause, area: l.capability ?? l.area ?? null, from: l.from, text: l.text };
      break;
    case 'decision':
      // A decision reopened is replaced by its own new line, so it names its own id.
      for (const d of displaced(st, l)) Object.assign(d, { superseded: true, replaced_by: l.decision });
      st.decisions[l.decision] = { id: l.id, evidence: l.evidence, rule: l.rule ?? null, mode: l.mode ?? null };
      // `proposed` and `approved` are a module's to set: the task a pick waits on, and the yes bound to it.
      st.decisionLog.push({ id: l.decision, ts: l.ts, who: l.who, text: l.text ?? '', evidence: l.evidence ?? [], rule: l.rule ?? null, mode: l.mode ?? null, areas: l.areas ?? [], superseded: false,
        pick: l.pick ?? null, over: (l.over ?? []).map(turnedDown), from: l.from ?? null, proposed: null, approves: l.approves ?? [], approved: null, replaces: l.supersedes ?? [], replaced_by: null });
      // Rule modes are what the decisions still standing say, so superseding one takes its rule back.
      st.modes = { ...st.baseModes };
      for (const d of st.decisionLog) if (d.rule && !d.superseded) st.modes[d.rule] = d.mode;
      break;
    case 'release':
      st.releases[l.version] = { files: l.files, ts: l.ts, who: l.who };
      break;
    case 'ceremony':
      for (const w of l.closes ?? []) {
        st.waves[w].closed = true;
        st.waves[w].closedBy = l.ceremony;
      }
      for (const id of l.retires ?? []) if (st.opps[id]) st.opps[id].status = 'retired';
      st.ceremonies.push(l);
      break;
    case 'focus':
      st.focus = l.order;
      st.focusText = l.text ?? '';
      break;
    case 'exception':
      st.exceptions.push({ task: l.task, rule: l.rule, id: l.id, text: l.text, who: l.who, ts: l.ts, evidence: l.evidence ?? [] });
      break;
    case 'warning':
      st.warnings.push({ id: l.id, rule: l.rule, about: l.about ?? null, task: l.task ?? null, text: l.text ?? '', fix: l.fix ?? '', ts: l.ts });
      break;
    case 'key':
      st.owner = { project: l.project, key: l, who: st.owner?.who ?? l.who, since: l.ts };
      // What was approved before there was a key stays, and is marked.
      for (const a of st.approvals) if (a.row) a.row.signed ??= false;
      break;
    case 'note':
      if (t) {
        t.notes.push(l.text);
        t.noted.set(normWho(l.who), (t.noted.get(normWho(l.who)) ?? 0) + 1);
      }
      break;
  }
  // Every module keeps its state up to date, on or off, so switching one on again loses nothing.
  for (const m of st.all) m.commit?.(st, l, { config: st.config });
}

/** Fills in the ids a line left out: the line id, and the next free wave, task, bug, decision, ceremony, opportunity or module id. */
export function withIds(st, line) {
  const l = { ...line, id: line.id ?? `L${st.n + 1}` };
  const field = ID_FIELD[l.kind];
  if (field && !l[field]) {
    const used = { wave: () => Object.keys(st.waves), task: () => Object.keys(st.tasks), opportunity: () => Object.keys(st.opps),
      decision: () => Object.keys(st.decisions), ceremony: () => st.ceremonies.map((c) => c.ceremony) }[l.kind]();
    const prefix = { wave: 'W', task: l.severity ? 'B' : 'T', opportunity: 'I', decision: 'D', ceremony: 'C' }[l.kind];
    l[field] = nextId(prefix, used);
  }
  owner(st, l.kind)?.assignId?.(st, l);
  return l;
}

/** Keeps what a line approved, with whether it was signed. Before there is a key nothing is marked. */
function approved(st, l, said) {
  const row = l.kind === 'decision' ? st.decisionLog.at(-1) : l.kind === 'exception' ? st.exceptions.at(-1) : l.kind === 'release' ? st.releases[l.version] : null;
  st.approvals.push({ id: l.id, who: l.who, said, row });
  if (st.owner && row) row.signed = l.sig !== undefined;
}

function take(st, l, raw) {
  const said = l.kind === 'key' ? null : needsOwner(st, l);     // judged on the state the line was written on
  st.n += 1;
  st.lines.set(l.id, l);
  st.last = hashOf(raw);
  commit(st, l);
  // The release the tool itself makes as a ledger's first line is nobody's approval.
  if (said && !(l.kind === 'release' && st.n === 1)) approved(st, l, said);
}

/** What would refuse a line typed now, or null when it would be taken: the checks themselves, on a line that is never written. A screen
 *  asks before it prints a line for a task. */
export function refusal(st, line, ts = new Date().toISOString()) {
  const { pending } = st;
  st.pending = [];
  try {
    check(st, withIds(st, { ts, ...line }));
    return null;
  } catch (e) {
    if (e instanceof Violation) return e;
    throw e;
  } finally { st.pending = pending; }
}

/** Appends one line to the state. Returns the line (with its ids) and the warnings it raised, to be appended after it. */
export function apply(st, line) {
  const l = withIds(st, line);
  st.pending = [];
  check(st, l);
  take(st, l, JSON.stringify(l));
  const warnings = st.pending;
  st.pending = [];
  return { line: l, warnings };
}

/** Replays a whole file; returns the state or throws the first Violation with its line number. Each line's prev must be the hash of the
 *  line before it exactly as written, so an edited, removed or reordered line breaks the chain. */
export function replay(text, opts = {}) {
  const st = empty(opts);
  const rows = text.split('\n');
  if (rows.at(-1) === '') rows.pop();
  rows.forEach((raw, i) => {
    try {
      if (!raw.trim()) bad('chain-broken', `line ${i + 1} is empty; the writer never leaves one`, 'restore the ledger from version control');
      let l = null;
      try { l = JSON.parse(raw); } catch { /* named below */ }
      if (!l || typeof l !== 'object' || Array.isArray(l)) bad('chain-broken', `line ${i + 1} is not one complete JSON record`, 'restore the ledger from version control');
      if (l.prev === undefined) bad('chain-broken', `line ${i + 1} has no prev`, 'every line names the hash of the line before it');
      st.pending = [];
      check(st, l, { replay: true });
      take(st, l, raw);
    } catch (e) {
      if (e instanceof Violation) e.line = i + 1;
      throw e;
    }
  });
  st.pending = [];
  return st;
}

/** The line to append, with its ids and chain pointer, as the writer serialises it. */
export function serialise(st, line) {
  return JSON.stringify({ ...withIds(st, line), prev: st.last });
}

/** What a task still needs: a need that passed is met, and one that was dropped holds nothing. */
export const unmet = (st, t) => t.needs.filter((n) => !['passed', 'dropped'].includes(st.tasks[n].status));
/** What a person reads: open work is "ready" or "waiting"; a failed task with a retry pending is "retry". */
export const shown = (st, t) => (t.status === 'open' ? (unmet(st, t).length ? 'waiting' : 'ready') : t.status === 'failed' && t.pendingRetry ? 'retry' : t.status);

/** A failure whose reason is written and that nobody is retrying: it no longer needs anyone, and waits with the open work to be taken. */
const setAside = (t) => t.status === 'failed' && !t.pendingRetry && t.unexplained === 0;
export const laneOf = (st, t) => {
  if (setAside(t) || answered(st, t)) return 'open';          // answered, nothing holds it: it waits to be taken up again
  const state = shown(st, t);
  return LANES.find((l) => l.holds.includes(state))?.id ?? state;
};
/** Why work is offered to nobody new, whatever state it is in, in a module's words: the money for it is spent. Whoever has it in hand goes on. */
export const spentOut = (st, t) => st.on.map((m) => m.holds?.(st, t)).find(Boolean) ?? null;
/** What holds back work that needs nothing more of its own, in a module's words: its wave may not start yet, or its budget is spent,
 *  which holds back another try as well. */
export function heldBy(st, t) {
  const state = shown(st, t), free = ['ready', 'retry'].includes(state) || setAside(t);
  return (state === 'ready' ? st.on.map((m) => m.waits?.(st, t)).find(Boolean) : null) ?? (free ? spentOut(st, t) ?? failedOut(st, t) : null);
}

/** The state of a task as every screen says it: work its wave holds back is waiting, whatever its own needs say. */
export const stateNow = (st, t) => (heldBy(st, t) ? 'waiting' : shown(st, t));

/** Work with no priority of its own stands beside P2. */
const PRIORITIES = ['P0', 'P1', 'P2', 'P3'], urgency = (t) => PRIORITIES.indexOf(t.priority ?? 'P2');
/** The order work is taken in: the latest focus first, then its priority, then what a module ranks (a journey), then the order filed. */
export function orderKey(st, t) {
  const f = [t.id, t.wave, t.capability, t.domain].map((x) => (x ? st.focus.indexOf(x) : -1)).filter((i) => i >= 0);
  const ranks = st.on.map((m) => m.rank?.(st, t)).filter((r) => Number.isFinite(r));
  return [f.length ? Math.min(...f) : st.focus.length, urgency(t), ranks.length ? ranks[0] : Number.MAX_SAFE_INTEGER, t.seq];
}
const byOrder = (st) => (a, b) => { const x = orderKey(st, a), y = orderKey(st, b); return x[0] - y[0] || x[1] - y[1] || x[2] - y[2] || x[3] - y[3]; };

export const ready = (st) =>
  Object.values(st.tasks)
    .filter((t) => ['ready', 'retry'].includes(shown(st, t)) && !unmet(st, t).length && !heldBy(st, t))
    .sort(byOrder(st))
    .map((t) => ({ task: t.id, title: t.title, wave: t.wave, capability: t.capability, attempts: t.attempts }));

/** In progress with no new line for longer than `hours`: flagged for a ceremony, never acted on. */
export const stale = (st, now, hours = 48) => Object.values(st.tasks).filter((t) => t.status === 'in_progress' && (Date.parse(now) - Date.parse(t.lastTs)) / 36e5 > hours).map((t) => t.id);
export const staleHours = (st) => setting(st, 'stale.window_hours');

/** Rules in warn mode that have warned about READY_AFTER distinct tasks or waves: ready for a decision that enforces them. */
export function readyToEnforce(st) {
  const by = bare();
  for (const w of st.warnings) if (modeOf(st, w.rule) === 'warn' && settable(st, w.rule) && !st.advice.has(w.rule) && !ruleIsOff(st, w.rule)) (by[w.rule] ??= new Set()).add(w.task ?? w.about ?? w.id);
  return Object.entries(by).filter(([, s]) => s.size >= READY_AFTER).map(([rule, s]) => ({ rule, runs: s.size, warnings: st.warnings.filter((w) => w.rule === rule).map((w) => w.id) }));
}

/** A state as commands print it: the console's word, where the stored one is not it. */
const PRINTED = { in_progress: 'in progress', completed: 'to grade', retry: 'failed, try again' };
export const stateSaid = (state) => PRINTED[state] ?? state;

const retrySaid = (st, t) => { const held = heldBy(st, t); return held ? { tone: 'quiet', label: 'Failed, on hold', detail: held } : { tone: 'stop', label: 'Failed, try again', detail: '' }; };
/** A task's state in words a person reads at a glance. */
export function say(st, t, staleIds = []) {
  const s = shown(st, t);
  if (staleIds.includes(t.id)) return { tone: 'warn', label: 'No update', detail: `since ${String(t.lastTs).slice(0, 10)}` };
  if (s === 'in_progress') return { tone: 'live', label: 'In progress', detail: t.steps.length ? `${t.step} of ${t.steps.length} steps done` : 'no steps set' };
  if (s === 'blocked') return answered(st, t) ? { tone: 'ready', label: 'Answered, ready to carry on', detail: '' } : { tone: 'stop', label: 'Blocked', detail: t.blockedBy ?? '' };
  if (s === 'completed') return { tone: 'warn', label: 'To grade', detail: 'done, not graded yet' };
  if (s === 'passed') return { tone: 'good', label: 'Passed', detail: '' };
  if (s === 'retry') return retrySaid(st, t);
  if (s === 'failed') return setAside(t) ? { tone: 'quiet', label: 'Failed, set aside', detail: t.failed?.because ?? '' } : { tone: 'stop', label: 'Failed', detail: '' };
  if (s === 'waiting') return { tone: 'quiet', label: 'Waiting', detail: `on ${unmet(st, t).join(', ')}` };
  if (s === 'dropped') return { tone: 'quiet', label: 'Dropped', detail: '' };
  const held = heldBy(st, t);
  return held ? { tone: 'quiet', label: 'Waiting', detail: held } : { tone: 'ready', label: 'Ready', detail: '' };
}

/** The answer a blocked task has been given, from a module that takes answers; null while it still waits. */
export const answered = (st, t) => st.on.map((m) => m.answered?.(st, t)).find(Boolean) ?? null;
/** How the one installed program is typed: in ~/.ldgr/, or in the folder LDGR_HOME names. */
const INSTALLED = ((home) => {
  if (!home?.startsWith('/')) return 'node ~/.ldgr/ldgr.mjs';
  const file = `${home.replace(/\/+$/, '')}/ldgr.mjs`;
  return `node ${/^[\w@%+=:,./-]+$/.test(file) ? file : `'${file.replace(/'/g, `'\\''`)}'`}`;
})(process.env.LDGR_HOME);
/** How a printed command types the tool; everything else says `ldgr` for short. */
export let RUN = INSTALLED;
/** Said once a command's project is found: its own copy's command, or null for the installed program. */
export const runsBy = (own) => { RUN = own ?? INSTALLED; };
/** An answer is what its writer typed, never an approval: beside one to a question of type decision, a project with an owner key says
 *  that nobody signed it. */
export const answerMark = (st, type) => (st.owner && type === 'decision' ? ' (not signed)' : '');
/** What an answered task is called wherever a state is said. */
export const ANSWERED = 'answered, ready to carry on';

/** What wants attention now: the core's items, then each enabled module's; the most urgent first. */
export function attention(st, { now = new Date().toISOString() } = {}) {
  const tasks = Object.values(st.tasks);
  const item = (type, tone, why, href, id) => ({ type, tone, why, href, id });
  const task = (t, type, tone, why, stands) => ({ ...item(type, tone, why, `#/task/${t.id}`, t.id), ...(stands ? { stands } : {}) });
  const late = stale(st, now, staleHours(st));
  const out = [
    ...tasks.filter((t) => t.status === 'blocked' && !answered(st, t)).map((t) => task(t, 'Blocked', 'stop', `${t.id} is blocked (${t.blockType}): ${t.blockedBy}`)).map((a) => (AGENTS_CLEAR.includes(st.tasks[a.id].blockType) ? { ...a, owner: false } : a)),
    ...tasks.filter((t) => t.status === 'failed' && t.unexplained > 0).map((t) => task(t, 'Fix', 'warn', `${t.id} failed and has no post-mortem`)),
    ...tasks.filter((t) => t.status === 'completed').map((t) => task(t, 'Grade', 'warn', `${t.id} is done, waiting for another agent's verdict`, 'grade')),
    ...tasks.filter((t) => late.includes(t.id)).map((t) => task(t, 'Late', 'warn', `${t.id} has had no update since ${String(t.lastTs).slice(0, 10)}`, 'stalled')),
    ...readyToEnforce(st).map((r) => item('Approve', 'warn', `${r.rule} has warned on ${r.runs} tasks: ready to enforce if the owner approves`, '#/rules', r.rule)),
    ...Object.keys(st.waves).filter((w) => waveStatus(st, w) === 'completed' && !onlyLooked(st, w)).map((w) => item('Note', 'info', `Wave ${w} is complete: hold its ceremony`, `#/timeline/${w}`, w)),
    ...st.on.flatMap((m) => m.attention?.(st, { config: st.config, now }) ?? []).map((a) => ({ id: '', type: 'Untyped', ...a })),
  ];
  const rank = { stop: 0, warn: 1, info: 2 };
  return unsaidTwice(out).sort((a, b) => rank[a.tone] - rank[b.tone]);
}

/** One trouble is told once: an item that names what it stands `over` takes the place of the plainer item that `stands` for the same. */
function unsaidTwice(items) {
  const taken = new Set(items.flatMap((a) => (a.over ?? []).map((what) => `${what} ${a.id}`)));
  return items.filter((a) => !taken.has(`${a.stands} ${a.id}`));
}

const fit = (s, w) => (s.length <= w ? s : `${s.slice(0, w - 1)}…`);

/** A label and its whole text, wrapped to the brief's width. What was learned is never cut short, except in lines older than the limit. */
export function wrapped(label, text, most = LIMITS.text) {
  const room = LIMITS.width - 9;
  const out = [];
  let cur = '';
  for (let word of fit(String(text), most).split(/\s+/).filter(Boolean)) {
    if (cur && cur.length + 1 + word.length > room) { out.push(cur); cur = ''; }
    while (word.length > room) { out.push(word.slice(0, room)); word = word.slice(room); }
    cur = cur ? `${cur} ${word}` : word;
  }
  if (cur) out.push(cur);
  return out.map((s, i) => `${(i ? '' : label).padEnd(9)}${s}`);
}

const touchRows = (t) => (t.touches.length ? wrapped('touches', t.touches.join(', '), LIMITS.field) : []);
/** The card the work is in, and who to send it, as the task named them. */
/** The card and who to send, read the way every wrapped row reads: the whole text, in lines of the brief's width. */
const cardRows = (t) => [...(t.card ? wrapped('card', t.card, LIMITS.field) : []), ...(t.send ? wrapped('send', `${t.send.who}: ${t.send.why}`, LIMITS.field) : [])];

/** Whether what an id names has since been replaced: a decision struck or superseded, or a goal or a practice a module says is. */
function replaced(st, id) {
  const held = st.decisionLog.filter((d) => d.id === id);
  return held.length ? held.every((d) => d.superseded) : st.on.some((m) => m.named?.(st, id)?.superseded);
}
/** The last three notes that still hold. One on something since replaced would mislead, so it is left out, and that is said. */
function noteRows(st, t) {
  const gone = t.notes.map((note) => (String(note).match(/\b[DGS]\d+\b/g) ?? []).filter((id) => replaced(st, id)));
  const kept = t.notes.filter((_, i) => !gone[i].length).slice(-3), left = gone.filter((ids) => ids.length).length;
  const said = left ? wrapped('note', `${left} left out: ${left > 1 ? 'they name' : 'it names'} ${[...new Set(gone.flat())].join(' and ')}, since replaced.`) : [];
  return [...kept.flatMap((note) => wrapped('note', note)), ...said];
}
/** Whether this agent held the task, worked on it, or left a note while it was open. No name given: nobody is left out. */
const hadAHand = (t, who) => Boolean(who) && (normWho(who) === normWho(t.who) || t.workers.has(normWho(who)) || t.writers.has(normWho(who)));

/** The latest notes; whose part comes next, since a note may say otherwise; and, to whoever grades, how a fail says why and where their
 *  own check goes: one outside the project cannot be named as proof. Who cannot check has something to type too, so the next one knows. */
const lastRows = (st, t, who) => [...noteRows(st, t),
  ...(t.status === 'completed' && !hadAHand(t, who) ? wrapped('to fail', `Say why: ldgr verdict ${t.id} "why, max 15 words" --result fail --who <you> --evidence test:<file>`) : []),
  ...(t.status === 'in_progress' ? wrapped('yours', 'Whoever has it closes every step and types done, with their own test. Only then does another agent grade it.') : []),
  ...(t.status === 'completed' ? wrapped('grade', `${t.who} did the work. Anyone who had no hand in it may grade it, whoever a note names.`) : []),
  ...(t.status === 'completed' ? wrapped('check', `Your own cases go in a new file in this project. If you cannot check it: ldgr note ${t.id} "what stops you"`) : [])];
/** Everything an agent needs to start one task, nothing else. */
export function brief(st, id, asked, who) {
  const t = st.tasks[id];
  if (!t) bad('unknown-task', `no task "${id}"`, 'run ldgr ready to see task ids');
  const wv = t.wave ? st.waves[t.wave] : null;
  const skills = [...new Set([...(wv?.skills ?? []), ...t.skills])];
  const out = [`${t.id}  ${t.title}${wv ? `   (wave ${wv.id}: ${wv.title})` : ''}`];
  // What the work is judged on comes first, and is never cut short.
  t.acceptance.forEach((a, i) => out.push(...wrapped(i === 0 ? 'accept' : '', `${i + 1}. ${a}`, LIMITS.field)));
  const where = [t.stage, t.domain, t.capability, t.goal].filter(Boolean).join(' › ');
  if (where) out.push(`space    ${where}`);
  if (wv) out.push(`goal     ${wv.goal}`);
  if (skills.length) out.push(`skills   ${skills.map((s) => s + st.on.map((m) => m.whose?.(st, s) ?? '').join('')).join(', ')}`);
  if (t.validator) out.push(`validate ${t.validator}`);
  out.push(...touchRows(t), ...cardRows(t));
  const told = answered(st, t);
  out.push(`state    ${told ? ANSWERED : stateSaid(stateNow(st, t))} · attempt ${t.attempts}${t.priority ? ` · ${t.priority} (${t.severity}, ${t.blast})` : ''}`);
  if (t.status === 'blocked') out.push(...(told ? [] : [`blocker  ${t.blockType}`]), ...wrapped(told ? 'asked' : 'waits on', t.blockedBy));
  if (t.failed) {
    out.push(...wrapped('failed', t.failed.text));
    if (t.failed.unmet.length) out.push(...wrapped('', `not met: ${t.failed.unmet.join('; ')}`, LIMITS.criterion * LIMITS.criteria * 2));
    for (const m of st.on) out.push(...(m.failed?.(st, t) ?? []));
    if (t.failed.because) out.push(...wrapped('because', t.failed.because, LIMITS.field));
  }
  for (const m of st.on) out.push(...(m.brief?.(st, t, asked, who) ?? []));
  if (t.why) out.push(`why      ${fit(t.why, LIMITS.width - 9)}`);
  t.steps.forEach((s, i) => out.push(`${i === 0 ? 'steps  ' : '       '}  ${i + 1}. ${s}${i < t.step ? '  done' : ''}`));
  if (!t.needs.length) out.push('needs    none');
  t.needs.forEach((n, i) => {
    const d = st.tasks[n];
    const proof = d.status === 'open' ? null : d.evidence[0];
    out.push(`${i === 0 ? 'needs  ' : '       '}  ${n} ${stateSaid(stateNow(st, d))}${proof ? `  ${proof.type}:${String(proof.ref).slice(0, 12)}` : ''}  ${fit(d.title, 30)}`);
  });
  out.push(...lastRows(st, t, who));
  return out.join('\n');
}
