// Patterns: how a project likes its work done, in small files under patterns/ in its contract. A skill says how one kind of task is done
// well, a team who works on it, a worker which model is light or strong here, a tool one named check, and a workflow tasks in a fixed
// order. Optional: with the module off, or with no files, nothing is read and nothing said. A file holds words, never code. The one
// command in it, a tool's, is copied onto a task's card and run where the recheck module runs any card's check. Only a released version
// is read, so a draft is never run. A bad file is told to whoever wrote it, refused at release, and passed over by every reader.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import YAML from 'yaml';
import { Violation, bare, nextId, repeatOf, wrapped } from '../core/engine.mjs';
import { takeUp } from '../core/flow.mjs';
import { added, many, together } from '../core/tokens.mjs';

const KINDS = ['teams', 'skills', 'workers', 'tools', 'workflows'];
const NAME = /^(teams|skills|workers|tools|workflows)\/([a-z0-9][a-z0-9-]*)\.yaml$/;
const MOST_LINES = 30;
const MODELS = ['light', 'standard', 'strong', 'top'];

// ---------- the shape of each kind: a rule says what is wrong with a value, where, and how to put it right ----------

const isMap = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
/** A field by its name, and one of a list by its place in it: `step 2`, `task 1`. */
const called = (at) => (typeof at.at(-1) === 'number' ? `${at.at(-2).replace(/s$/, '')} ${at.at(-1) + 1}` : at.at(-1));
const must = (at, what) => [{ at, why: `wrong ${called(at)}`, fix: `${called(at)} is ${what}` }];
const is = (test, what) => (v, at) => (test(v) ? [] : must(at, what));
const words = (most) => is((v) => typeof v === 'string' && v.trim() !== '' && v.length <= most && !v.includes('\n'), `one line of words, at most ${most} characters`);
const one = (list) => is((v) => list.includes(v), `one of: ${list.join(', ')}`);
const list = (rule, min, max) => (v, at) => (Array.isArray(v) && v.length >= min && v.length <= max ? v.flatMap((x, i) => rule(x, [...at, i])) : must(at, `a list of ${min} to ${max}`));

/** A map of known fields, some of which must be there. */
const record = (what, fields, needed) => (v, at) => {
  const has = `${what} has: ${Object.keys(fields).join(', ')}`;
  if (!isMap(v)) return [{ at, why: `not ${what}`, fix: has }];
  return [...needed.filter((k) => v[k] === undefined).map((k) => ({ at, why: `${what} has no ${k}`, fix: `add ${k}:` })),
    ...Object.entries(v).flatMap(([k, x]) => (Object.hasOwn(fields, k) ? fields[k](x, [...at, k]) : [{ at: [...at, k], why: `unknown field "${k}"`, fix: has }]))];
};

const sentence = words(90), outcomes = list(words(60), 1, 4);
const role = record('a role', { model: one([...MODELS, 'same']), effort: one(['low', 'medium', 'high', 'same']),
  count: is((v) => /^[1-9](-[1-9])?$/.test(String(v)), 'a number, or a range such as 2-5') }, ['model']);
const roles = (v, at) => (isMap(v) && Object.keys(v).length >= 1 && Object.keys(v).length <= 3
  ? Object.entries(v).flatMap(([name, x]) => role(x, [...at, name])) : must(at, '1 to 3 roles, each with its model'));
const move = is((v) => isMap(v) && Object.keys(v).length === 1 && typeof Object.values(v)[0] === 'string', 'one "role: what it does"');

const SHAPES = {
  teams: record('a team', { use_when: sentence, not_when: sentence, roles, flow: list(move, 1, 8) }, ['use_when', 'roles', 'flow']),
  skills: record('a skill', { use_when: sentence, not_when: sentence, steps: outcomes, proof: sentence, tool: words(30) }, ['use_when', 'steps', 'proof']),
  workers: record('a worker', { share: one(['fork', 'prefix', 'none']), share_minutes: is((v) => Number.isInteger(v) && v >= 1 && v <= 1440, 'a whole number of minutes, up to 1440'),
    models: record('models', Object.fromEntries(MODELS.map((m) => [m, words(40)])), MODELS) }, ['models']),
  tools: record('a tool', { use_when: sentence, run: words(200) }, ['use_when', 'run']),
  workflows: record('a workflow', { use_when: sentence, not_when: sentence,
    tasks: list(record('a task', { title: words(30), accept: words(90), skill: words(30), steps: outcomes }, ['title', 'accept']), 2, 6) }, ['use_when', 'tasks']),
};

// ---------- what one file says of another, and whether a team's flow can be followed ----------

const STEP_WORDS = ['read wave', 'read task', 'tell task', 'do task'];
const listed = (all) => Object.keys(all).sort().join(', ') || 'none';
const missing = (all, name, kind, at) => (name === undefined || Object.hasOwn(all, name) ? [] : [{ at, why: `no ${kind} "${name}"`, fix: `${kind}s here: ${listed(all)}` }]);

/** A role reads, or is shared with, before it shares, tells or does; each role has a step; and the last step does the task. */
function followable({ roles: here, flow }) {
  const steps = flow.map((s) => Object.entries(s)[0]), read = new Set();
  for (const [i, [who, what]] of steps.entries()) {
    if (what.startsWith('read ')) { read.add(who); continue; }
    if (!read.has(who)) return [{ at: ['flow', i], why: `${who} is to ${what.split(' ')[0]} before reading, or being shared with`, fix: `put - ${who}: read task first` }];
    if (what.startsWith('share ')) read.add(what.slice('share '.length));
  }
  const idle = Object.keys(here).find((name) => !steps.some(([who]) => who === name));
  if (idle) return [{ at: ['roles', idle], why: `role "${idle}" has no step`, fix: `give ${idle} a step, or take the role out` }];
  return steps.at(-1)[1] === 'do task' ? [] : [{ at: ['flow', steps.length - 1], why: 'the last step is not "do task"', fix: 'end the flow with - <role>: do task' }];
}

function teamLinks(team) {
  const here = Object.keys(team.roles);
  const wrong = team.flow.flatMap((s, i) => {
    const [[who, what]] = Object.entries(s), at = ['flow', i];
    if (!here.includes(who)) return [{ at, why: `no role "${who}"`, fix: `roles here: ${here.join(', ')}` }];
    const shares = here.some((other) => other !== who && what === `share ${other}`);
    return STEP_WORDS.includes(what) || shares ? [] : [{ at, why: `"${what}" is not a step`, fix: 'a step is: read wave, read task, share <role>, tell task, do task' }];
  });
  return wrong.length ? wrong : followable(team);
}

const LINKS = {
  teams: teamLinks,
  skills: (skill, all) => missing(all.tools, skill.tool, 'tool', ['tool']),
  workflows: (flow, all) => flow.tasks.flatMap((t, i) => missing(all.skills, t.skill, 'skill', ['tasks', i, 'skill'])),
};

// ---------- reading a version's files ----------

/** The line a value of a file is on: its key's, or its own place in a list. */
function lineAt(doc, counter, at) {
  let node = doc.contents, start = node?.range?.[0] ?? 0;
  for (const key of at) {
    const pair = node?.items?.find((p) => p?.key && String(p.key.value) === String(key));
    node = pair ? pair.value : node?.items?.[key];
    start = (pair ? pair.key : node)?.range?.[0] ?? start;
  }
  return counter.linePos(start).line;
}

const fault = (file, line, why, fix) => ({ file, faults: [{ line, why, fix }] });

/** One file, read and judged on its own. */
function parsed(root, file) {
  const named = NAME.exec(file);
  if (!named) return fault(file, 1, 'not a pattern file', `name it ${KINDS.join('|')}/<name>.yaml, in small letters`);
  const [, kind, name] = named, text = readFileSync(join(root, file), 'utf8'), counter = new YAML.LineCounter();
  const doc = YAML.parseDocument(text, { lineCounter: counter });
  if (doc.errors.length) return { ...fault(file, counter.linePos(doc.errors[0].pos[0]).line, 'not readable YAML', 'correct the YAML on that line, or the one before it'), kind, name };
  if (text.trimEnd().split('\n').length > MOST_LINES) return { ...fault(file, MOST_LINES + 1, `over ${MOST_LINES} lines`, 'cut it: a pattern is read in ten seconds'), kind, name };
  const data = doc.toJS(), at = (f) => ({ ...f, line: lineAt(doc, counter, f.at) });
  return { file, kind, name, data, at, faults: SHAPES[kind](data, []).map(at) };
}

/** The files under patterns/, by their names from there; a hidden one is an editor's own. */
function found(root) {
  let names;
  try { names = readdirSync(root, { recursive: true }); } catch { return []; }
  return names.map((n) => String(n).replaceAll('\\', '/')).filter((n) => !/(^|\/)\./.test(n) && statSync(join(root, n), { throwIfNoEntry: false })?.isFile()).sort();
}

const byKind = () => Object.fromEntries(KINDS.map((k) => [k, bare()]));

/** What a version's patterns hold: the good files by kind and name, and every problem with the rest. */
function read(dir) {
  const root = join(dir, 'patterns'), all = found(root).map((file) => parsed(root, file)), there = byKind(), good = byKind();
  for (const f of all) if (f.kind) there[f.kind][f.name] = f.data;
  for (const f of all) if (!f.faults.length) f.faults = (LINKS[f.kind]?.(f.data, there) ?? []).map(f.at);
  for (const f of all) if (!f.faults.length) good[f.kind][f.name] = f.data;
  return { files: all.length, good, problems: all.flatMap((f) => f.faults.map((x) => `patterns/${f.file} line ${x.line}: ${x.why}\n  fix: ${x.fix}`)) };
}

// ---------- what a task's card takes from its skills ----------

const here = (st) => st.contract?.patterns;
const skillsOf = (st, t) => [...new Set([st.waves[t.wave]?.skills, t.skills].flatMap((x) => (Array.isArray(x) ? x : [])))];

/** A card with no steps takes its skill's, and the check its skill names, which only the recheck module runs. */
function fill(st, l) {
  const p = here(st);
  if (!p || l.kind !== 'task' || l.imported) return;
  const used = [l.skills ?? []].flat().map((s) => p.skills[s]).filter(Boolean);
  if (used.length && !l.steps?.length) l.steps = [...used[0].steps];
  const run = p.tools[used.find((s) => s.tool)?.tool]?.run;
  if (run && !l.rerun && st.on.some((m) => m.id === 'recheck')) l.rerun = run;
}

// ---------- a workflow ----------

/** The tasks a workflow files, in its order: each needs the one before, so none starts until that one has passed. */
function workflowTasks(st, line) {
  const steps = here(st)?.workflows[line.workflow]?.tasks;
  if (!steps) return null;
  const made = [];
  for (const [i, step] of steps.entries()) {
    const id = i === 0 && line.task ? line.task : nextId('T', [...Object.keys(st.tasks), ...made.map((x) => x.task)]);
    const title = [step.title, line.title].filter(Boolean).join(': ');
    made.push({ ...line, task: id, title, text: title, acceptance: [step.accept, ...(i === steps.length - 1 ? line.acceptance : [])],
      steps: step.steps ?? line.steps, skills: step.skill ? [step.skill] : line.skills, needs: i ? [made[i - 1].task] : line.needs });
  }
  // Typed again while the first still stands, it is answered as filed already and nothing is written.
  const first = { ...made[0], task: line.task };
  fill(st, first);
  return repeatOf(st, first) ? [first] : made;
}

// ---------- records: counted at a task's first grade ----------

function count(records, name, result) {
  const r = (records[name] ??= { judged: 0, first: 0 });
  r.judged += 1;
  if (result === 'pass') r.first += 1;
}

const score = (r) => (r ? `${r.first} of ${r.judged} passed first time` : '');
const after = (r) => (r ? `: ${score(r)}` : '');

function commit(st, l) {
  const m = st.mod.patterns, t = st.tasks[l.task];
  if (l.kind === 'start') m.team[l.task] = typeof l.team === 'string' ? l.team : 'solo';
  if (l.kind !== 'verdict' || !t || m.graded[l.task]) return;
  m.graded[l.task] = true;
  for (const skill of skillsOf(st, t)) count(m.skills, skill, l.result);
  count(m.teams, m.team[l.task] ?? 'solo', l.result);
}

/** What one team's passed tasks took each, its lead's shared read with them. That read is a team's own only where the whole wave was its
 *  work, all of it counted; a wave where it is not, or was never said, is named as left out. */
function took(st, team, tasks) {
  const uses = (t) => added(st.uses.filter((u) => u.task === t.id), 'work'), teamOf = (t) => st.mod.patterns.team[t.id] ?? 'solo';
  const counted = tasks.filter((t) => { const { used, unknown } = uses(t); return used && !unknown.length; });
  if (!counted.length) return null;
  const waves = [...new Set(counted.map((t) => t.wave).filter(Boolean))];
  const read = new Map(waves.map((w) => [w, Object.values(st.tasks).every((t) => t.wave !== w || t.status === 'dropped' || (teamOf(t) === team && counted.includes(t))) ? added(st.uses.filter((u) => u.wave === w), 'shared').used : null]));
  const all = together([...counted.map((t) => uses(t).used), ...[...read.values()].filter(Boolean)]), out = waves.filter((w) => !read.get(w));
  const cached = all.counts && all.tokens ? `, ${Math.round((100 * all.counts.cached) / all.tokens)}% cached` : '';
  return `${team} ${many(Math.round(all.tokens / counted.length))}${cached} (${counted.length} of ${tasks.length} counted${out.length ? `, lead's read of ${out.length > 3 ? `${out.length} waves` : out.join(', ')} left out` : ''})`;
}

/** One line for whoever leads: what a passed task took, each team beside solo. Nothing counted, nothing said. */
function tookRow(st) {
  const passed = Object.values(st.tasks).filter((t) => t.status === 'passed'), teamOf = (t) => st.mod.patterns.team[t.id] ?? 'solo';
  const teams = [...new Set(passed.map(teamOf))].sort((a, b) => (a === 'solo') - (b === 'solo') || a.localeCompare(b));
  const rows = teams.map((team) => took(st, team, passed.filter((t) => teamOf(t) === team))).filter(Boolean);
  return rows.length ? [`Tokens for a passed task: ${rows.join('; ')}`] : [];
}

// ---------- a team, as calls ----------

const nameless = (st, kind, name) => {
  const all = here(st)?.[`${kind}s`] ?? {};
  return Object.keys(all).length
    ? [`no ${kind} "${name}" in contract ${st.contract.version}; ${kind}s here: ${listed(all)}`, `name one of them, or leave --${kind} out`]
    : [`no ${kind} "${name}": no ${kind} is released here`, `leave --${kind} out, or add it: ldgr draft, then the owner types ldgr release`];
};
const known = (st, kind, name) => Object.hasOwn(here(st)?.[`${kind}s`] ?? {}, name);

/** Which model a role runs on here, as the worker files name it. */
function staffed(p, { model, effort, count: number }) {
  const workers = Object.entries(p.workers);
  const names = workers.map(([worker, w]) => (workers.length > 1 ? `${w.models[model]} on ${worker}` : w.models[model]));
  const which = model === 'same' ? 'same model' : names.join(', ') || `${model} model`;
  return [which, effort && `${effort} effort`, number && `${number} of them`].filter(Boolean).join(', ');
}

const SHARED = { fork: (who) => `start ${who} as forks of this session`, prefix: (who) => `give ${who} the same opening, word for word` };
/** How what one role has read reaches another, on the worker this project names first. */
function share(p, who) {
  const [w] = Object.values(p.workers), how = SHARED[w?.share];
  if (!how) return `tell ${who} what you read`;
  return `${how(who)}${w.share_minutes ? `, within ${w.share_minutes} min` : ''}`;
}

const CALLS = {
  'read wave': (t) => [`ldgr go ${t.wave ?? 'all'}`],
  'read task': (t) => [`ldgr brief ${t.id}`],
  'tell task': (t) => [`ldgr note ${t.id} "what you found" --who <you>`],
  // The finish follows only where a start does.
  'do task': (t, team, st, who) => {
    const take = takeUp(st, t, who, ` --team ${team}`);
    if (!take) return [`nothing to do: ${t.id} is ${t.status}`];
    return /ldgr start /.test(take) ? [take, `ldgr done ${t.id} --who <you> --evidence test:<file>`] : [take];
  },
};

/** A team for this task: its roles, then its flow as calls, each under the role that types it. */
function teamRows(st, t, name, reader) {
  if (!known(st, 'team', name)) throw new Violation('unknown-team', ...nameless(st, 'team', name));
  const p = here(st), team = p.teams[name], records = st.mod.patterns.teams;
  const solo = name !== 'solo' && records[name] && records.solo ? ` (solo ${records.solo.first} of ${records.solo.judged})` : '';
  const wide = Math.max(...Object.keys(team.roles).map((r) => r.length));
  const rows = [`team     ${name} (${st.contract.version})${after(records[name])}${solo}`,
    ...Object.entries(team.roles).map(([who, r]) => `         ${who.padEnd(wide)}  ${staffed(p, r)}`)];
  team.flow.forEach((s, i) => {
    const [[role, what]] = Object.entries(s);
    const calls = CALLS[what]?.(t, name, st, reader) ?? [share(p, what.slice('share '.length))];
    rows.push(...calls.map((c, n) => `         ${n ? '  ' : `${i + 1}.`} ${(n ? '' : role).padEnd(wide)}  ${c}`));
  });
  return rows;
}

// ---------- the module ----------

/** Judged on new lines only: an old ledger holds free words, and a team or workflow may since have gone. */
function check(st, l, { bad, soft, replay }) {
  if (replay || l.imported) return;
  if (l.kind === 'start' && l.team !== undefined && !known(st, 'team', l.team)) bad('unknown-team', ...nameless(st, 'team', l.team));
  if (l.kind === 'task' && l.workflow !== undefined && !known(st, 'workflow', l.workflow)) bad('unknown-workflow', ...nameless(st, 'workflow', l.workflow));
  const skills = here(st)?.skills ?? {};
  if (!['task', 'wave'].includes(l.kind) || !Object.keys(skills).length) return;
  const odd = [l.skills ?? []].flat().filter((s) => !Object.hasOwn(skills, s));
  if (odd.length) soft('unknown-skill', `no skill ${odd.join(', ')}; skills here: ${listed(skills)}`, 'use one of those; the word stays on the card');
}

const teamAsked = (flag) => flag.one('--team');

export default {
  id: 'patterns',
  offer: { runs: ['agents'] },       // never switched on by init: its files are the owner's to ask for, and to release
  seeds: ['patterns'],
  reads: (dir) => { const r = read(dir); return r.files ? r.good : null; },
  problems: (dir) => read(dir).problems,
  dayOne: ['unknown-team', 'unknown-workflow'],
  rules: ['unknown-skill'],
  init: () => ({ team: bare(), graded: bare(), skills: bare(), teams: bare() }),
  check,
  commit,
  fill,
  extend: {
    task: {
      flags: ['--workflow'],
      usage: '[--workflow name]',
      line: ({ flag }) => { const workflow = flag.one('--workflow'); return workflow === undefined ? {} : { workflow }; },
      lines: ({ st }, line) => workflowTasks(st, line),
    },
    start: {
      flags: ['--team'],
      usage: '[--team name]',
      // The version in force is kept with the name: a later release changes nothing for work already taken.
      line: ({ flag, st }) => (teamAsked(flag) === undefined ? {} : { team: teamAsked(flag), contract: st.contract?.version }),
    },
    brief: { flags: ['--team'], line: ({ flag }) => ({ team: teamAsked(flag) }) },
  },
  brief(st, t, { team } = {}, who) {
    const skills = here(st)?.skills ?? {};
    const proofs = skillsOf(st, t).filter((s) => Object.hasOwn(skills, s)).flatMap((s) => wrapped('proof', skills[s].proof));
    return [...proofs, ...(team === undefined ? [] : teamRows(st, t, team, who))];
  },
  listed(st, id) {
    const skills = here(st)?.skills ?? {};
    return skillsOf(st, st.tasks[id]).filter((s) => Object.hasOwn(skills, s)).map((s) => ` · ${s}${after(st.mod.patterns.skills[s])}`).join('');
  },
  go: (st, { level }) => (level === 'lead' && here(st) ? tookRow(st) : []),
  view: () => ({}),
};
