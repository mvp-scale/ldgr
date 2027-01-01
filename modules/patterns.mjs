// Patterns: how work is done here, in small files. LDGR carries a core set in template/patterns/; a project adds its own in .ldgr/plugins/,
// in force on the next command, or released under patterns/ in its contract. Its own wins by the same name, a plugin first. A skill says
// how one kind of task is done well, a team who works on it, a worker which model is light or strong here, a tool one named check, and a
// workflow tasks in a fixed order. Nothing is said of them until one is named; with the module off, nothing is read. A file holds words,
// never code. The one command in it, a tool's, is copied onto a task's card and run where the recheck module runs any card's check. Of the
// contract only a released version is read, so a draft is never run. A bad file is told to whoever wrote it, refused at release, and
// passed over by every reader; one of a plugin's, or one put where nothing reads it, `go` and `check` name. LDGR writes nothing under
// plugins/.
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, readFileSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { basename, dirname, join, sep } from 'node:path';
import YAML from 'yaml';
import { Violation, bare, nextId, normWho, repeatOf, wrapped } from '../core/engine.mjs';
import { VERSION, carried, isLitter } from '../core/store.mjs';
import { homeOf, realOf } from '../core/home.mjs';
import { shellWord, takeUp } from '../core/flow.mjs';
import { added, many, together } from '../core/tokens.mjs';

const KINDS = ['teams', 'skills', 'workers', 'tools', 'workflows'];
const NAME = /^(teams|skills|workers|tools|workflows)\/([a-z0-9][a-z0-9-]*)\.yaml$/;
const MOST_LINES = 30;
/** Asked before a file is opened: far above 30 honest lines, and small enough that no YAML of this size takes long to read. */
const MOST_BYTES = 8192;
const MODELS = ['light', 'standard', 'strong', 'top'];
/** The team of a start that names none: the one pattern the code names. */
const SOLO = 'solo';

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
  // The command is the project's own, so a tool may come with none: the core ones do.
  tools: record('a tool', { use_when: sentence, run: words(200) }, ['use_when']),
  workflows: record('a workflow', { use_when: sentence, not_when: sentence,
    tasks: list(record('a task', { title: words(30), accept: words(90), skill: words(30), steps: outcomes }, ['title', 'accept']), 2, 6) }, ['use_when', 'tasks']),
};

// ---------- what one file says of another, and whether a team's flow can be followed ----------

const STEP_WORDS = ['read wave', 'read task', 'tell task', 'do task'];
/** The names there are, and under them when to use each: what a refusal of an unknown one offers. */
const choices = (kind, all) => [`${kind}s here: ${Object.keys(all).sort().join(', ')}`, Object.keys(all).sort().map((n) => `  ${n}: ${all[n]?.use_when ?? ''}`).join('\n')];
const missing = (all, name, kind, at) => (name === undefined || Object.hasOwn(all, name) ? [] : [{ at, why: `no ${kind} "${name}"`, fix: choices(kind, all).join('\n') }]);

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

/** One file, read and judged on its own: its size first, then its lines, and only then is it YAML. */
function parsed(root, file) {
  const named = NAME.exec(file);
  if (!named) return fault(file, 1, 'not a pattern file', `name it ${KINDS.join('|')}/<name>.yaml, in small letters`);
  const [, kind, name] = named, path = join(root, file);
  const bad = (line, why, fix) => ({ ...fault(file, line, why, fix), kind, name });
  const cutIt = 'cut it: a pattern is read in ten seconds', long = () => bad(MOST_LINES + 1, `over ${MOST_LINES} lines`, cutIt);
  if (statSync(path).size > MOST_BYTES) return bad(1, `over ${MOST_BYTES} bytes`, cutIt);
  const bytes = readFileSync(path), text = bytes.toString('utf8');
  if (text.trimEnd().split('\n').length > MOST_LINES) return long();
  const unreadable = (line) => bad(line, 'not readable YAML', 'correct the YAML on that line, or the one before it');
  // Thirty lines can still be built to blow up, as aliases of aliases do: that is a fault of the file like any other.
  try {
    // The library's own warnings, as for a key that is a list, would be printed at every command.
    const counter = new YAML.LineCounter(), doc = YAML.parseDocument(text, { lineCounter: counter, prettyErrors: false, logLevel: 'error' });
    if (doc.errors.length) return unreadable(counter.linePos(doc.errors[0].pos[0]).line);
    // A tool of a core name may say only what is the project's own, its command: the rest comes from the core's.
    const said = doc.toJS(), data = kind === 'tools' && isMap(said) && Object.hasOwn(core().tools, name) ? { ...core().tools[name], ...said } : said;
    const at = (f) => ({ ...f, line: lineAt(doc, counter, f.at) });
    const print = createHash('sha256').update(bytes).digest('hex').slice(0, 12);
    return { file, kind, name, data, print, at, faults: SHAPES[kind](data, []).map(at) };
  } catch { return unreadable(1); }
}

/** The files under patterns/, by their names from there; litter is never among them. */
function found(root) {
  let names;
  try { names = readdirSync(root, { recursive: true }); } catch { return []; }
  return names.map((n) => String(n).replaceAll('\\', '/')).filter((n) => !isLitter(`patterns/${n}`) && statSync(join(root, n), { throwIfNoEntry: false })?.isFile()).sort();
}

const byKind = () => Object.fromEntries(KINDS.map((k) => [k, bare()]));

let shipped;
/** The core set, read once from the files LDGR carries. A test holds them to the same checks as a project's. */
function core() {
  if (!shipped) {
    shipped = byKind();
    for (const [file, text] of carried('patterns')) {
      const [, kind, name] = NAME.exec(file);
      shipped[kind][name] = YAML.parse(text);
    }
  }
  return shipped;
}

// ---------- a project's own plugins ----------

/** Whether a path of the plugins folder stays in it, links followed. */
function inFolder(dir) {
  const inside = join(realpathSync(dirname(dir)), basename(dir)) + sep;
  return (path) => (realpathSync(path) + sep).startsWith(inside);
}

/** The files of plugins/ that may be read: <kind>/<name>.yaml of the five kinds, each a plain file that no link leads out of the folder. */
function pluggedFiles(dir) {
  const here = inFolder(dir);
  return KINDS.flatMap((kind) => {
    let files;
    try { files = here(join(dir, kind)) ? readdirSync(join(dir, kind)).sort().map((n) => `${kind}/${n}`) : []; } catch { return []; }
    return files.filter((file) => {
      try { return NAME.test(file) && statSync(join(dir, file)).isFile() && here(join(dir, file)); } catch { return false; }   // a link to nothing
    });
  });
}

// ---------- what is not taken as written ----------

/** The ledger's folder, or one in it, as it is written from the project: .ldgr/plugins. */
const placeOf = (dir) => {
  const parts = dir.split(sep), at = Math.max(parts.lastIndexOf('.ldgr'), parts.lastIndexOf('.ledger'));
  return parts.slice(at).join('/');
};
/** What an editor or the system leaves behind: it is nobody's plugin, and nothing is said of it. */
const leftBehind = (name) => isLitter(`patterns/${name}`) || name.endsWith('.lock');
/** A line of a screen stays one line, whatever a file or its name holds. */
const oneLine = (words, most) => words.replace(/\s+/g, ' ').slice(0, most);
/** The kind and name a file was meant for, however it was named: skills/Fix.yml is meant for skills/fix. */
const meant = (rel) => rel.replace(/\.ya?ml\b.*$/i, '').toLowerCase();

/** What is used of a kind and name when the project's own file is not taken. */
function instead(contract, kind, name) {
  const has = (all) => Object.hasOwn(all ?? {}, name);
  const whose = (has(contract?.patterns?.[kind]) && 'released') || (has(core()[kind]) && 'core');
  return whose ? `${whose} ${name} is used` : 'it is not used';
}

/** The faults of one file, one to each of its lines that has any. */
function unsound(dir, contract, { file, kind, name }, faults) {
  return [...new Set(faults.map((x) => x.line))].map((line) => {
    const on = faults.filter((x) => x.line === line);
    return { of: `${kind}/${name}`, file: `${placeOf(dir)}/${file} line ${line}`, why: `${oneLine(on.map((x) => x.why).join(', '), 100)}; ${instead(contract, kind, name)}`,
      fix: oneLine([...new Set(on.map((x) => x.fix.split('\n')[0]))].join(', '), 160) };
  });
}

/** The folder a file belongs in: the one its path names, else that of the core pattern of its name. */
function folderFor(rel) {
  const parts = meant(rel).split('/'), name = parts.at(-1);
  if (name === 'rules') return '';
  const holds = KINDS.filter((kind) => Object.hasOwn(core()[kind], name));
  const kind = parts.find((part) => KINDS.includes(part)) ?? (holds.length === 1 ? holds[0] : null);
  return kind && `${kind}/`;
}

/** Where to move a file that is not read; where nothing says which kind it is, the kinds to choose from. */
function moveTo(place, rel) {
  const to = folderFor(rel);
  return to === null ? `move it into one of ${KINDS.join(', ')} in ${place}/` : `move it to ${place}/${to}`;
}

const isYaml = (rel) => /\.ya?ml\b/i.test(rel.split('/').at(-1));
/** A file that is no YAML is no plugin wherever it is put, so no move is named. */
const CODE = 'a plugin is words: code is not read';

/** Why a plain file of plugins/ is no plugin, and what to do with it; null for one that is read. */
function misplaced(place, rel) {
  if (NAME.test(rel)) return null;
  const parts = rel.split('/');
  if (KINDS.includes(rel)) return ['a file where a folder belongs', `make ${rel}/ a folder, and put <name>.yaml in it`];
  if (!isYaml(rel)) return [CODE, 'take it out; a plugin is a .yaml file'];
  if (parts.length === 2 && KINDS.includes(parts[0])) return ['not a plugin file', `name it ${parts[0]}/<name>.yaml, in small letters`];
  if (meant(rel) === 'rules') return ['not a plugin file', 'name it rules.yaml, in small letters'];
  return ['not read here', moveTo(place, rel)];
}

/** Everything under plugins/ that is not read, and why. A link is followed only while it stays in the folder. rules.yaml is the core's
 *  to judge. */
function strays(dir, contract) {
  if (!existsSync(dir)) return [];
  const place = placeOf(dir), out = [], here = inFolder(dir);
  // What is read under one name is not spoken of under another, and a folder a kind's link leads to is looked at as that kind.
  const read = new Set(pluggedFiles(dir).map((file) => realpathSync(join(dir, file))));
  const linked = new Set(KINDS.flatMap((kind) => {
    const path = join(dir, kind);
    try { return lstatSync(path).isSymbolicLink() ? [realpathSync(path)] : []; } catch { return []; }
  }));
  const say = (rel, why, fix) => {
    const named = NAME.exec(rel);
    out.push({ of: meant(rel), file: oneLine(rel ? `${place}/${rel}` : place, 100), why: named ? `${why}; ${instead(contract, named[1], named[2])}` : why, fix });
  };
  const inside = (path, rel) => {
    if (NAME.test(rel)) return say(rel, 'a folder, not a file', 'put the file itself there');
    if (!KINDS.includes(rel) && linked.has(realpathSync(path))) return;
    // Only a kind's folder may be a link: any other could lead round in a circle.
    if (rel.includes('/') && lstatSync(path).isSymbolicLink()) return say(rel, 'a link to a folder is not followed', 'put the folder itself there');
    for (const name of readdirSync(path).sort()) if (!leftBehind(name) && (rel || name !== 'rules.yaml')) look(join(path, name), rel ? `${rel}/${name}` : name);
  };
  const look = (path, rel) => {
    try {
      if (!here(path)) return say(rel, 'a link that leads out of the folder is not followed', 'put the file itself there');
      const is = statSync(path);
      if (is.isDirectory()) return inside(path, rel);
      if (!rel) return say(rel, 'a file where a folder belongs', `make ${place}/ a folder`);
      if (is.isFile() && read.has(realpathSync(path))) return;
      const wrong = is.isFile() ? misplaced(place, rel) : ['not a plain file', 'put the file itself there'];
      if (wrong) say(rel, ...wrong);
    } catch (e) { say(rel, e.code === 'ENOENT' ? 'a link to nothing' : 'cannot be read', 'make it a readable file, or take it out'); }
  };
  look(dir, '');
  return out;
}

/** Every file under a path, by its names from there, litter left out; a link is named and never followed. */
function filesAt(path, names = []) {
  try {
    if (!lstatSync(path).isDirectory()) return [names.join('/')];
    return readdirSync(path).sort().filter((name) => !leftBehind(name)).flatMap((name) => filesAt(join(path, name), [...names, name]));
  } catch { return []; }   // not there, which is the usual case, or not ours to list
}

/** Where a plugin is put by mistake and would never be missed: beside plugins/, and in the home, which is core's. Each is one question to
 *  the disk where there is nothing. */
function elsewhere(folder) {
  const place = placeOf(folder), out = [];
  for (const wrong of ['patterns', 'plugin', ...KINDS]) {
    for (const file of filesAt(join(folder, wrong))) {
      // A link into plugins/ leads to what is read there.
      if (!file && realOf(join(folder, wrong)).startsWith(`${realOf(join(folder, 'plugins'))}${sep}`)) continue;
      const rel = file ? `${wrong}/${file}` : wrong;
      const [why, fix] = isYaml(rel) ? ['not read here', moveTo(`${place}/plugins`, rel)] : [CODE, 'take it out; a plugin is a .yaml file'];
      out.push({ of: meant(rel.replace(/^(patterns|plugin)\//, '')), file: oneLine(`${place}/${rel}`, 100), why, fix });
    }
  }
  let home;
  try { home = join(homeOf(), 'plugins'); } catch { return out; }   // a home that is not a full path is refused where it is used
  if (realOf(home) === realOf(join(folder, 'plugins'))) return out;
  return [...out, ...filesAt(home).map((file) => ({ of: meant(file), file: oneLine(file ? `${home}/${file}` : home, 200), why: 'the home is core and holds no plugins', fix: `put it in this project's ${place}/plugins/` }))];
}

/** The print of the file each plugin in force was read from. */
const prints = new WeakMap();

/** The sound files of plugins/, by kind and name, as they are now, and the faults of the others. Any other is passed over: nothing is
 *  refused for it. */
function plugins(dir, contract) {
  const good = byKind(), there = byKind(), faults = [];
  const passOver = (f, why) => faults.push(...unsound(dir, contract, f, why));
  for (const kind of KINDS) Object.assign(there[kind], core()[kind], contract?.patterns?.[kind]);
  const all = pluggedFiles(dir).flatMap((file) => {
    const [, kind, name] = NAME.exec(file);
    try {
      const f = parsed(dir, file);
      if (!f.faults.length) return [f];
      passOver(f, f.faults);
    } catch { passOver({ file, kind, name }, [{ line: 1, why: 'cannot be read', fix: 'make it a readable file' }]); }   // gone, or not ours to read
    return [];
  });
  // Only what is sound may be named, so each kind comes after the one it names.
  for (const kind of ['tools', 'workers', 'teams', 'skills', 'workflows']) {
    for (const f of all.filter((x) => x.kind === kind)) {
      const wrong = LINKS[kind]?.(f.data, there) ?? [];
      if (wrong.length) { passOver(f, wrong.map(f.at)); continue; }
      good[kind][f.name] = there[kind][f.name] = f.data;
      prints.set(f.data, f.print);
    }
  }
  return { ...good, faults };
}

// ---------- what is here ----------

const plugged = (st, kind) => st.plugins?.patterns?.[kind] ?? {};
const released = (st, kind) => st.contract?.patterns?.[kind] ?? {};
/** The pattern of this name here, and whose it is: the project's plugin, else its released file, else the core one. Every reader asks
 *  this. */
function pattern(st, kind, name) {
  if (Object.hasOwn(plugged(st, kind), name)) { const is = plugged(st, kind)[name]; return { is, from: 'yours', print: prints.get(is) }; }
  if (Object.hasOwn(released(st, kind), name)) return { is: released(st, kind)[name], from: 'yours', version: st.contract.version };
  return Object.hasOwn(core()[kind], name) ? { is: core()[kind][name], from: 'core' } : null;
}
/** The names there are here, the project's own first. */
const names = (st, kind) => [...new Set([plugged(st, kind), released(st, kind), core()[kind]].flatMap((x) => Object.keys(x)))];

/** What a version's patterns hold: the good files by kind and name, and every problem with the rest. */
function read(dir) {
  const root = join(dir, 'patterns'), all = found(root).map((file) => parsed(root, file)), there = byKind(), good = byKind();
  // A project's file may name a core one.
  for (const kind of KINDS) Object.assign(there[kind], core()[kind]);
  for (const f of all) if (f.kind) there[f.kind][f.name] = f.data;
  for (const f of all) if (!f.faults.length) f.faults = (LINKS[f.kind]?.(f.data, there) ?? []).map(f.at);
  for (const f of all) if (!f.faults.length) good[f.kind][f.name] = f.data;
  return { files: all.length, good, problems: all.flatMap((f) => f.faults.map((x) => `patterns/${f.file} line ${x.line}: ${x.why}\n  fix: ${x.fix}`)) };
}

// ---------- what a task's card takes from its skills ----------

const skillsOf = (st, t) => [...new Set([st.waves[t.wave]?.skills, t.skills].flatMap((x) => (Array.isArray(x) ? x : [])))];

/** The skills here that these names are; a word that is none is left out. */
const skillsHere = (st, list) => list.map((name) => ({ name, is: pattern(st, 'skills', name)?.is })).filter((s) => s.is);

/** A card with no steps takes its skill's, and the check its skill names, which only the recheck module runs. */
function fill(st, l) {
  if (l.kind !== 'task' || l.imported) return;
  const used = skillsHere(st, [l.skills ?? []].flat()).map((s) => s.is);
  if (used.length && !l.steps?.length) l.steps = [...used[0].steps];
  const tool = used.find((s) => s.tool)?.tool, run = tool && pattern(st, 'tools', tool)?.is.run;
  if (run && !l.rerun && st.on.some((m) => m.id === 'recheck')) l.rerun = run;
}

// ---------- a workflow ----------

/** The tasks a workflow files, in its order: each needs the one before, so none starts until that one has passed. */
function workflowTasks(st, line) {
  const steps = pattern(st, 'workflows', line.workflow)?.is.tasks;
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

// ---------- what go and check say of the plugins ----------

/** Each plugin not taken as written, those meant for a file one of these tasks uses first; and the names of those in force. */
function ofPlugins(st, tasks = []) {
  const used = new Set(tasks.flatMap((t) => [...skillsOf(st, t).flatMap((s) => [`skills/${s}`, `tools/${pattern(st, 'skills', s)?.is.tool}`]), `teams/${st.mod.patterns.team[t.id] ?? SOLO}`]));
  const theirs = (f) => used.has(f.of) || (tasks.length > 0 && f.of.startsWith('workers/'));
  const found = st.folder ? [...strays(join(st.folder, 'plugins'), st.contract), ...elsewhere(st.folder)] : [];
  const faults = [...(st.plugins?.patterns?.faults ?? []), ...found].map((f) => ({ ...f, theirs: theirs(f) })).sort((a, b) => b.theirs - a.theirs || a.file.localeCompare(b.file, 'en', { numeric: true }));
  return { faults, yours: KINDS.flatMap((kind) => Object.keys(plugged(st, kind)).map((name) => `${kind}/${name}`)).sort() };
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
  if (l.kind === 'start') m.team[l.task] = typeof l.team === 'string' ? l.team : SOLO;
  if (l.kind !== 'verdict' || !t || m.graded[l.task]) return;
  m.graded[l.task] = true;
  for (const skill of skillsOf(st, t)) count(m.skills, skill, l.result);
  count(m.teams, m.team[l.task] ?? SOLO, l.result);
}

/** What one team's passed tasks took each, its lead's shared read with them. That read is a team's own only where the whole wave was its
 *  work, all of it counted; a wave where it is not, or was never said, is named as left out. */
function took(st, team, tasks) {
  const uses = (t) => added(st.uses.filter((u) => u.task === t.id), 'work'), teamOf = (t) => st.mod.patterns.team[t.id] ?? SOLO;
  const counted = tasks.filter((t) => { const { used, unknown } = uses(t); return used && !unknown.length; });
  if (!counted.length) return null;
  const waves = [...new Set(counted.map((t) => t.wave).filter(Boolean))];
  const read = new Map(waves.map((w) => [w, Object.values(st.tasks).every((t) => t.wave !== w || t.status === 'dropped' || (teamOf(t) === team && counted.includes(t))) ? added(st.uses.filter((u) => u.wave === w), 'shared').used : null]));
  const all = together([...counted.map((t) => uses(t).used), ...[...read.values()].filter(Boolean)]), out = waves.filter((w) => !read.get(w));
  const cached = all.counts && all.tokens ? `, ${Math.round((100 * all.counts.cached) / all.tokens)}% cached` : '';
  return `${team} ${many(Math.round(all.tokens / counted.length))}${cached} (${counted.length} of ${tasks.length} counted${out.length ? `, lead's read of ${out.length > 3 ? `${out.length} waves` : out.join(', ')} left out` : ''})`;
}

/** One line for whoever leads: what a passed task took, each team beside the default. Nothing counted, nothing said; nor is anything
 *  where no team was ever named and the project has no pattern of its own. */
function tookRow(st) {
  const passed = Object.values(st.tasks).filter((t) => t.status === 'passed'), teamOf = (t) => st.mod.patterns.team[t.id] ?? SOLO;
  if (passed.every((t) => teamOf(t) === SOLO) && !st.contract?.patterns && !KINDS.some((k) => Object.keys(plugged(st, k)).length)) return [];
  const teams = [...new Set(passed.map(teamOf))].sort((a, b) => (a === SOLO) - (b === SOLO) || a.localeCompare(b));
  const rows = teams.map((team) => took(st, team, passed.filter((t) => teamOf(t) === team))).filter(Boolean);
  return rows.length ? [`Tokens for a passed task: ${rows.join('; ')}`] : [];
}

// ---------- a team, as calls ----------

/** A name that is not here: the ones that are, each with when to use it, and what is wrong with the project's own file of it. */
function nameless(st, kind, name) {
  const [here, each] = choices(kind, Object.fromEntries(names(st, `${kind}s`).map((n) => [n, pattern(st, `${kind}s`, n).is])));
  const own = (st.plugins?.patterns?.faults ?? []).filter((f) => f.of === `${kind}s/${name}`).map((f) => `\n     your file is passed over: ${f.file}: ${f.why}`);
  return [`no ${kind} "${name}"; ${here}`, `name one of them, or leave --${kind} out\n${each.replace(/^/gm, '     ')}${own.join('')}`];
}
const known = (st, kind, name) => pattern(st, `${kind}s`, name) !== null;

/** Which model a role runs on here, as the worker files name it. */
function staffed(st, { model, effort, count: number }) {
  const workers = names(st, 'workers');
  const models = workers.map((worker) => { const m = pattern(st, 'workers', worker).is.models[model]; return workers.length > 1 ? `${m} on ${worker}` : m; });
  const which = model === 'same' ? 'same model' : models.join(', ');
  return [which, effort && `${effort} effort`, number && `${number} of them`].filter(Boolean).join(', ');
}

const SHARED = { fork: (who) => `start ${who} as forks of this session`, prefix: (who) => `give ${who} the same opening, word for word` };
/** How what one role has read reaches another, on the worker this project names first. */
function share(st, who) {
  const w = pattern(st, 'workers', names(st, 'workers')[0])?.is, how = SHARED[w?.share];
  if (!how) return `tell ${who} what you read`;
  return `${how(who)}${w.share_minutes ? `, within ${w.share_minutes} min` : ''}`;
}

const CALLS = {
  'read wave': (t) => [`ldgr go ${t.wave ?? 'all'}`],
  'read task': (t) => [`ldgr brief ${t.id}`],
  'tell task': (t) => [`ldgr note ${t.id} "what you found" --who <you>`],
  // The finish follows only where a start does.
  'do task': (t, team, st, who, own) => {
    const take = takeUp(st, t, who, ` --team ${team}`, own ? undefined : '<you>');
    if (!take) return [`nothing to do: ${t.id} is ${t.status}`];
    return /ldgr start /.test(take) ? [take, `ldgr done ${t.id} --who <you> --evidence test:<file>`] : [take];
  },
};

/** Whether a row is the reader's own to type: their name starts with its role, or it does the task and they are the one holding it. */
function theirs(t, role, what, reader) {
  const name = normWho(reader), word = normWho(role);
  if (name.startsWith(word) && !/^\p{L}/u.test(name.slice(word.length))) return true;
  return what === 'do task' && ['in_progress', 'blocked'].includes(t.status) && name === normWho(t.who);
}

/** A team for this task: its roles, then its flow as calls, each under the role that types it. On a row that is not the reader's own,
 *  the line is left for its role to sign, so that it is plain whose it is. */
function teamRows(st, t, name, reader) {
  const found = pattern(st, 'teams', name);
  if (!found) throw new Violation('unknown-team', ...nameless(st, 'team', name));
  const team = found.is, records = st.mod.patterns.teams, base = records[SOLO];
  const solo = name !== SOLO && records[name] && base ? ` (${SOLO} ${base.first} of ${base.judged})` : '';
  const whose = [found.from, found.version].filter(Boolean).join(', ');
  const wide = Math.max(...Object.keys(team.roles).map((r) => r.length));
  const rows = [`team     ${name} (${whose})${after(records[name])}${solo}`,
    ...Object.entries(team.roles).map(([who, r]) => `         ${who.padEnd(wide)}  ${staffed(st, r)}`)];
  team.flow.forEach((s, i) => {
    const [[role, what]] = Object.entries(s);
    const own = theirs(t, role, what, reader);
    const calls = CALLS[what]?.(t, name, st, reader, own) ?? [share(st, what.slice('share '.length))];
    const signed = own ? calls : calls.map((c) => c.replace(/\b(ldgr (?:start|done|note) .*?--who )<you>/, `$1<${role}>`));
    rows.push(...signed.map((c, n) => `         ${n ? '  ' : `${i + 1}.`} ${(n ? '' : role).padEnd(wide)}  ${c}`));
  });
  return rows;
}

// ---------- the module ----------

/** A start that names a team names one that is here, and does not change the team of work its holder has in hand. */
function teamStart(st, l, bad) {
  if (!known(st, 'team', l.team)) bad('unknown-team', ...nameless(st, 'team', l.team));
  const t = st.tasks[l.task], had = st.mod.patterns.team[l.task] ?? SOLO;
  // The holder's start in the same team is on record and never gets here.
  if (t?.status === 'in_progress' && normWho(l.who) === normWho(t.who) && l.team !== had) bad('already-started', `${l.task} is already started, with the team ${had}`, `go on with it: ldgr brief ${l.task} --who ${shellWord(l.who)}`);
}

/** Judged on new lines only: an old ledger holds free words, and a team or workflow may since have gone. */
function check(st, l, { bad, replay }) {
  if (replay || l.imported) return;
  if (l.kind === 'start' && l.team !== undefined) teamStart(st, l, bad);
  if (l.kind === 'task' && l.workflow !== undefined && !known(st, 'workflow', l.workflow)) bad('unknown-workflow', ...nameless(st, 'workflow', l.workflow));
  if (!['task', 'wave'].includes(l.kind)) return;
  // A name this ledger already files work under is the project's own free word, from before skills had files: it goes on.
  const own = (s) => [...Object.values(st.tasks), ...Object.values(st.waves)].some((x) => x.skills.includes(s)), odd = [l.skills ?? []].flat().find((s) => !known(st, 'skill', s) && !own(s));
  if (odd !== undefined) bad('unknown-skill', ...nameless(st, 'skill', odd));
}

const teamAsked = (flag) => flag.one('--team');

export default {
  id: 'patterns',
  core: true,
  reads: (dir) => { const r = read(dir); return r.files ? r.good : null; },
  problems: (dir) => read(dir).problems,
  plugins,
  plugged: ofPlugins,
  dayOne: ['already-started', 'unknown-team', 'unknown-workflow', 'unknown-skill'],
  /** A start typed again says the same only with the same team, or with none. */
  sameStart: (st, l) => l.team === undefined || l.team === st.mod.patterns.team[l.task],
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
      // Whose the team is goes with the name, with the version it is from, or for a plugin, which has none, the print of its file: so the
      // line itself tells what was used after a file changes.
      line: ({ flag, st }) => {
        const team = teamAsked(flag);
        if (team === undefined) return {};
        const { from, version, print } = pattern(st, 'teams', team) ?? {};
        return { team, from, print, contract: from === 'core' ? st.contract?.version : version, ...(from === 'core' ? { ldgr: VERSION } : {}) };
      },
    },
    brief: { flags: ['--team'], line: ({ flag }) => ({ team: teamAsked(flag) }) },
  },
  brief(st, t, { team } = {}, who) {
    const skills = skillsHere(st, skillsOf(st, t)).map((s) => s.is);
    const proofs = skills.flatMap((s) => wrapped('proof', s.proof));
    // A tool with no command here checks nothing by itself: what to fill in is said.
    const empty = skills.map((s) => s.tool).filter((tool) => tool && !pattern(st, 'tools', tool)?.is.run);
    const fills = [...new Set(empty)].flatMap((tool) => wrapped('check', `${tool} has no command. ldgr draft; in patterns/tools/${tool}.yaml write run: <command that prints one line of JSON, 0 when right>; the owner releases${st.on.some((m) => m.id === 'recheck') ? '' : '; ldgr module on recheck'}; new tasks run it`));
    return [...proofs, ...fills, ...(team === undefined ? [] : teamRows(st, t, team, who))];
  },
  /** In a project with a plugins folder, brief says of each skill whose it is. */
  whose(st, name) {
    const found = st.plugins && pattern(st, 'skills', name);
    return found ? ` (${found.from})` : '';
  },
  listed(st, id) {
    return skillsHere(st, skillsOf(st, st.tasks[id])).map(({ name }) => ` · ${name}${after(st.mod.patterns.skills[name])}`).join('');
  },
  go: (st, { level }) => (level === 'lead' ? tookRow(st) : []),
  view: () => ({}),
};
