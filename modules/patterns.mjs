// Patterns: how work is done here, in small files. LDGR carries a core set in template/patterns/; a project adds its own in .ldgr/plugins/,
// in force on the next command. Its own wins by the same name. A skill says
// how one kind of task is done well, a team who works on it, a worker which model is light or strong here, a tool one named check, and a
// workflow tasks in a fixed order. Nothing is said of them until one is named; with the module off, nothing is read. A file holds words,
// never code. The one command in it, a tool's, is copied onto a task's card and run where the recheck module runs any card's check. A bad
// file is passed over by every reader; it, and one put where nothing reads it (the contract among those places), `go` and `check` name.
// A name such a file was meant for is not taken without it: filing or finishing work under it is refused until the file is in force. Where
// core has that name, core stands in with a warning, unless the file was released into a contract, which 3.0.0 held work to.
// LDGR writes nothing under plugins/.
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, readFileSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { basename, dirname, join, sep } from 'node:path';
import YAML from 'yaml';
import { Violation, bare, nextId, normWho, repeatOf, warnedRows, wrapped } from '../core/engine.mjs';
import { GUARD, VERSION, carried, isLitter, oldGuard, versions } from '../core/store.mjs';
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
/** The prints of what 3.0.0 itself wrote into a contract under a core name: LDGR's words, not the project's. */
const SEEDED = new Set(['43ffd397f6ff', 'c6d81f497595', 'fe0c09a35d1d', 'f767aa69824f', 'b50180c4ffe1', 'f451007ca177']);
const printOf = (bytes) => createHash('sha256').update(bytes).digest('hex').slice(0, 12);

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

// ---------- reading one file ----------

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

/** One file, read and judged on its own: its size first, then its lines, and only then is it YAML. */
function parsed(root, file) {
  const [, kind, name] = NAME.exec(file), path = join(root, file);
  const bad = (line, why, fix) => ({ file, kind, name, faults: [{ line, why, fix }] });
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
    return { file, kind, name, data, print: printOf(bytes), at, faults: SHAPES[kind](data, []).map(at) };
  } catch { return unreadable(1); }
}

const byKind = () => Object.fromEntries(KINDS.map((k) => [k, bare()]));

let shipped;
/** The core set, read once from the files LDGR carries. */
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

/** Where a ledger's folder, or one in it, begins in a path. */
const ledgerAt = (parts) => Math.max(parts.lastIndexOf('.ldgr'), parts.lastIndexOf('.ledger'));
/** The ledger's folder, or one in it, as it is written from the project: .ldgr/plugins. */
const placeOf = (dir) => {
  const parts = dir.split(sep);
  return parts.slice(ledgerAt(parts)).join('/');
};
/** The project a path of its ledger is in. */
const rootOf = (path) => {
  const parts = path.split(sep);
  return parts.slice(0, ledgerAt(parts)).join(sep);
};
/** A released file is copied by hand into plugins/, which an old guard refuses, so the new one is asked for first. `claude on` keeps an
 *  edited guard, so that one a person moves aside. */
const guardFirst = (fix, path) => {
  const old = oldGuard(rootOf(path));
  if (!old) return fix;
  const first = old === 'kit' ? 'ldgr claude on, as your guard is old' : `a person moves ${GUARD} aside and runs ldgr claude on, as your edited guard is old`;
  return `${first}, then ${fix}`;
};
/** What an editor or the system leaves behind: it is nobody's plugin, and nothing is said of it. */
const leftBehind = (name) => isLitter(`patterns/${name}`) || name.endsWith('.lock');
/** A line of a screen stays one line, whatever a file or its name holds. */
const oneLine = (words, most) => words.replace(/\s+/g, ' ').slice(0, most);
/** The kind and name a file was meant for, however it was named: skills/Fix.yml is meant for skills/fix. */
const meant = (rel) => rel.replace(/\.ya?ml\b.*$/i, '').toLowerCase();

/** What is used of a kind and name when the project's own file is not taken. */
const instead = (kind, name) => (Object.hasOwn(core()[kind], name) ? `core ${name} is used` : 'it is not used');

/** The faults of one file, one to each of its lines that has any. */
function unsound(dir, { file, kind, name }, faults) {
  return [...new Set(faults.map((x) => x.line))].map((line) => {
    const on = faults.filter((x) => x.line === line), fixes = [...new Set(on.map((x) => x.fix))];
    // A fix may list the names there are, each with when to use it: `go` says its first line, `check` the rest too.
    return { more: fixes.flatMap((f) => f.split('\n').slice(1)), of: `${kind}/${name}`, file: `${placeOf(dir)}/${file} line ${line}`, why: `${oneLine(on.map((x) => x.why).join(', '), 100)}; ${instead(kind, name)}`,
      fix: oneLine([...new Set(fixes.map((f) => f.split('\n')[0]))].join(', '), 160) };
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

/** Said after a folder to fill, which need not be there yet. */
const MKDIR = ' (mkdir -p)';

/** Where to move a file that is not read; where nothing says which kind it is, the kinds to choose from. */
function moveTo(place, rel, how = 'move') {
  const to = folderFor(rel);
  return to === null ? `${how} it into one of ${KINDS.join(', ')} in ${place}/` : `${how} it to ${place}/${to}${MKDIR}`;
}

const isYaml = (rel) => /\.ya?ml\b/i.test(rel.split('/').at(-1));
/** A file that is no YAML is no plugin wherever it is put, so no move is named. */
const CODE = 'a plugin is words: code is not read';

/** Why a plain file of plugins/ is no plugin, and what to do with it; null for one that is read. */
function misplaced(place, rel) {
  if (NAME.test(rel)) return null;
  const parts = rel.split('/');
  if (KINDS.includes(rel)) return ['a file where a folder belongs', `make ${rel}/ a folder, and put <name>.yaml in it`];
  if (!isYaml(rel)) return [CODE, 'a person takes it out; a plugin is a .yaml file'];
  if (parts.length === 2 && KINDS.includes(parts[0])) return ['not a plugin file', `name it ${parts[0]}/<name>.yaml, in small letters`];
  if (meant(rel) === 'rules') return ['not a plugin file', 'name it rules.yaml, in small letters'];
  return ['not read here', moveTo(place, rel)];
}

/** Everything under plugins/ that is not read, and why. A link is followed only while it stays in the folder. rules.yaml is the core's
 *  to judge. */
function strays(dir) {
  if (!existsSync(dir)) {
    // A link whose target is gone is not nothing: every plugin is off, so it is named with its fix.
    const link = lstatSync(dir, { throwIfNoEntry: false })?.isSymbolicLink();
    return link ? [{ of: '', file: placeOf(dir), why: 'a link that leads nowhere', fix: 'put the folder back, or a person takes the link out' }] : [];
  }
  const place = placeOf(dir), out = [], here = inFolder(dir);
  // What is read under one name is not spoken of under another, and a folder a kind's link leads to is looked at as that kind.
  const read = new Set(pluggedFiles(dir).map((file) => realpathSync(join(dir, file))));
  const linked = new Set(KINDS.flatMap((kind) => {
    const path = join(dir, kind);
    try { return lstatSync(path).isSymbolicLink() ? [realpathSync(path)] : []; } catch { return []; }
  }));
  const say = (rel, why, fix) => {
    const named = NAME.exec(rel);
    out.push({ of: meant(rel), file: oneLine(rel ? `${place}/${rel}` : place, 100), why: named ? `${why}; ${instead(named[1], named[2])}` : why, fix });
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
    } catch (e) { say(rel, e.code === 'ENOENT' ? 'a link to nothing' : 'cannot be read', 'make it a readable file, or a person takes it out'); }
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

/** The .yaml files of one folder, followed where it is a link: one level, and only what is a plain file at the end of its links. */
function yamlIn(dir) {
  const plain = (name) => { try { return statSync(join(dir, name)).isFile(); } catch { return false; } };   // a link to nothing, or round
  try { return readdirSync(dir).filter((name) => name.endsWith('.yaml') && plain(name)).sort(); } catch { return []; }
}

/** A linked folder a release holds: what to copy from it, while the project has not its own of each file behind it. Null for anything else. */
function linkedFolder(folder, rel, from) {
  try { if (!statSync(join(folder, rel)).isDirectory()) return null; } catch { return null; }
  const place = placeOf(folder), one = KINDS.includes(from), to = one ? `plugins/${from}` : 'plugins';
  const behind = (one ? [from] : KINDS).flatMap((kind) => yamlIn(join(folder, one ? rel : `${rel}/${kind}`)).map((name) => `${kind}/${name}`));
  const wanted = behind.length ? behind.some((file) => !existsSync(join(folder, 'plugins', file))) : !existsSync(join(folder, to));
  return wanted ? [{ file: oneLine(`${place}/${rel}`, 100), why: 'not read here', fix: `copy what is in it to ${place}/${to}/${MKDIR}` }] : [];
}

/** Nothing more to say of a file a contract holds: it was said, or the project has its own. In a released version nothing is to be taken
 *  out, so what is no .yaml there is passed over in silence. */
const settled = (folder, rel, how, of, seen) => (how === 'copy' && !isYaml(rel)) || seen.has(of) || existsSync(join(folder, 'plugins', `${of}.yaml`));

/** Where a plugin is put by mistake and would never be missed: beside plugins/, in the contract, which held them once, and in the home,
 *  which is core's. Each is one question to the disk where there is nothing. In the contract the newest released version is looked at, and
 *  any draft after it: a released file is copied, as taking it out would damage the release, and once the project has its own of that name
 *  no more is said. */
function elsewhere(folder) {
  const place = placeOf(folder), out = [], seen = new Set(), all = versions({ dir: folder });
  const contract = all.slice(Math.max(all.findLastIndex((v) => v.release), 0)).map((v) => [`contract/${v.name}/patterns`, v.release ? 'copy' : 'move']);
  for (const [wrong, how] of [...contract, ...['patterns', 'plugin', ...KINDS].map((dir) => [dir, 'move'])]) {
    for (const file of filesAt(join(folder, wrong))) {
      // A link into plugins/ leads to what is read there.
      if (!file && realOf(join(folder, wrong)).startsWith(`${realOf(join(folder, 'plugins'))}${sep}`)) continue;
      const rel = file ? `${wrong}/${file}` : wrong, from = rel.replace(/^(contract\/[^/]+\/patterns|patterns|plugin)\//, ''), of = meant(from);
      const linked = how === 'copy' && linkedFolder(folder, rel, from);
      if (linked) { out.push(...linked.map((f) => ({ of, ...f }))); continue; }
      if (wrong.startsWith('contract/') && settled(folder, rel, how, of, seen)) continue;
      seen.add(of);
      const [why, fix] = isYaml(rel) ? ['not read here', moveTo(`${place}/plugins`, from, how)] : [CODE, 'a person takes it out; a plugin is a .yaml file'];
      out.push({ of, file: oneLine(`${place}/${rel}`, 100), why, fix, released: how === 'copy' });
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
function plugins(dir) {
  const good = byKind(), there = byKind(), faults = [];
  const passOver = (f, why) => faults.push(...unsound(dir, f, why));
  for (const kind of KINDS) Object.assign(there[kind], core()[kind]);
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
/** The pattern of this name here, and whose it is: the project's plugin, else the core one. Every reader asks this. */
function pattern(st, kind, name) {
  if (Object.hasOwn(plugged(st, kind), name)) { const is = plugged(st, kind)[name]; return { is, from: 'yours', print: prints.get(is) }; }
  return Object.hasOwn(core()[kind], name) ? { is: core()[kind][name], from: 'core' } : null;
}
/** The names there are here, the project's own first. */
const names = (st, kind) => [...new Set([plugged(st, kind), core()[kind]].flatMap((x) => Object.keys(x)))];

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
  const found = st.folder ? [...strays(join(st.folder, 'plugins')), ...elsewhere(st.folder)] : [];
  const held = new Set(st.folder ? released(st.folder).map((f) => f.of) : []);
  // Where a release holds the name, core's does not stand in for a file that is not sound.
  const kept = (f) => (held.has(f.of) ? { ...f, why: f.why.replace(/; core \S+ is used$/, '; it is not used') } : f);
  const faults = [...(st.plugins?.patterns?.faults ?? []), ...found].map((f) => ({ ...kept(f), ...(f.released ? { fix: guardFirst(f.fix, st.folder) } : {}), theirs: theirs(f) })).sort((a, b) => b.theirs - a.theirs || a.file.localeCompare(b.file, 'en', { numeric: true }));
  return { faults, yours: KINDS.flatMap((kind) => Object.keys(plugged(st, kind)).map((name) => `${kind}/${name}`)).sort() };
}

// ---------- a file that is there and not in force ----------

/** The project's own files of the newest released contract, which 3.0.0 held work to, by kind and name, behind a linked folder too.
 *  They are listed for this rule alone: nothing is taken from them into force. */
function released(folder) {
  const version = versions({ dir: folder }).findLast((v) => v.release);
  if (!version) return [];
  const place = placeOf(folder);
  return KINDS.flatMap((kind) => yamlIn(join(version.dir, 'patterns', kind)).flatMap((file) => {
    const named = NAME.exec(`${kind}/${file}`), path = join(version.dir, 'patterns', kind, file);
    if (!named) return [];
    const name = named[2], said = saidBy({ path });
    if (Object.hasOwn(core()[kind], name) && SEEDED.has(said.print)) return [];
    return [{ kind, name, of: `${kind}/${name}`, file: `${place}/contract/${version.name}/patterns/${kind}/${file}`, path, said, released: true,
      why: 'not read here', fix: `copy it to ${place}/plugins/${kind}/${MKDIR}` }];
  }));
}

/** What the project has that no reader takes: damaged or strayed in plugins/ or put elsewhere, and apart from those what a released
 *  contract holds. The home is not the project's. */
function unread(st) {
  if (!st.folder) return { faults: [], held: [] };
  const place = `${placeOf(st.folder)}/`;
  const faults = [...(st.plugins?.patterns?.faults ?? []), ...strays(join(st.folder, 'plugins')), ...elsewhere(st.folder)]
    .filter((f) => f.file.startsWith(place) && !f.released)
    .map((f) => ({ ...f, path: join(st.folder, f.file.slice(place.length).replace(/ line \d+$/, '')) }));
  return { faults, held: released(st.folder) };
}

/** Whether a file was meant for this kind and name: one in no kind's folder was meant for any kind of that name. */
function meantFor(f, kind, name) {
  const parts = f.of.split('/');
  return parts.at(-1) === name && isYaml(f.path) && (parts.includes(kind) || !parts.some((part) => KINDS.includes(part)));
}

/** What an unread file says, only to learn which other names it leads to; and whether 3.0.0 wrote it itself. */
function saidBy(f) {
  try {
    if (statSync(f.path).size > MOST_BYTES) return {};
    const bytes = readFileSync(f.path);
    return { print: printOf(bytes), data: YAML.parse(bytes.toString('utf8'), { logLevel: 'error' }) };
  } catch { return {}; }
}

/** Whether core's stands in for a file not in force, and nothing is refused: core has the name, and no released contract holds the file. */
const standsIn = (f) => Object.hasOwn(core()[f.kind], f.name) && !f.released;

/** The project's files that this name, or one it leads to, stands for and that are not in force. Every kind goes through this one. A name
 *  a released contract holds stays held until a sound file of it is in plugins/: a copy that is not sound is no copy. */
function idle(st, kind, name, all = unread(st)) {
  const inForce = Object.hasOwn(plugged(st, kind), name);
  const held = inForce ? undefined : all.held.find((f) => f.kind === kind && f.name === name);
  let mine = inForce ? [] : all.faults.filter((f) => meantFor(f, kind, name))
    .map((f) => ({ ...f, kind, name, said: saidBy(f) })).filter((f) => !(Object.hasOwn(core()[kind], name) && SEEDED.has(f.said.print)));
  if (held) {
    const copy = join(st.folder, 'plugins', kind, `${name}.yaml`);
    mine = [...(mine.some((f) => f.path === copy) ? [] : [held]), ...mine.map((f) => ({ ...f, released: true }))];
  }
  // It leads where what is used leads: what the release held, or core's where core stands in.
  const is = held ? held.said.data : mine.some((f) => !standsIn(f)) ? mine[0].said.data : pattern(st, kind, name)?.is;
  const leads = kind === 'skills' ? [['tools', is?.tool]]
    : kind === 'workflows' && Array.isArray(is?.tasks) ? is.tasks.map((t) => ['skills', t?.skill]) : [];
  return [...mine, ...leads.flatMap(([k, n]) => (n ? idle(st, k, n, all) : []))];
}

/** Each file and what is wrong with it, without what would be used instead. */
const saidOf = (files) => [...new Set(files.map((f) => `${f.file}: ${f.why.replace(/; (core \S+|it) is (not )?used$/, '')}`))].join('; ');
/** One fix for them all, each as `check` says it: after the first, a file is named where that says "it". A file that fails only for a
 *  name listed with it has no fix of its own: it is sound once that one is in force. */
function fixOf(files) {
  const follows = (f) => { const [, kind, name] = /^no (skill|tool) "([^"]*)"; /.exec(f.why) ?? []; return kind && files.some((x) => meantFor(x, `${kind}s`, name)); };
  const said = [...new Set(files.filter((f) => !follows(f)).map((f, i) => (i || f !== files[0] ? f.fix.replace(/\bit\b/, f.file.replace(/ line \d+$/, '')) : f.fix)))].join(', and ');
  const copied = files.find((f) => f.released);
  return copied ? guardFirst(said, copied.path) : said;
}

/** The one line where core's is used and the project's is not. */
const warnCore = (soft, files) => soft('core-used', `core ${[...new Set(files.map((f) => f.name))].join(', ')} is used, not yours: ${saidOf(files)}`, fixOf(files));

/** Refused while a file of the name is there and not in force, warned where core stands in: a word is free only where there is none. */
function asTheirs(st, { bad, soft }, kind, name) {
  const files = idle(st, `${kind}s`, name);
  if (!files.length) return;
  if (files.every(standsIn)) return warnCore(soft, files);
  if (!known(st, kind, name)) bad(`unknown-${kind}`, `no ${kind} "${name}"; ${nameless(st, kind, name)[0].split('; ')[1]}; yours is not read: ${saidOf(files)}`, fixOf(files));
  const stands = Object.hasOwn(core()[`${kind}s`], name) && !Object.hasOwn(plugged(st, `${kind}s`), name) ? `; core ${name} would stand in` : '';
  bad('not-in-force', `your ${kind} "${name}" is not in force: ${saidOf(files)}${stands}`, fixOf(files));
}

/** A team checks nothing, so a finish under one that is not in force is not refused; it is said. */
function teamTaken(st, t, soft) {
  const team = st.mod.patterns.team[t.id] ?? SOLO, files = team === SOLO ? [] : idle(st, 'teams', team);
  if (!files.length) return;
  if (files.every(standsIn)) return warnCore(soft, files);
  soft('team-left-out', `${t.id} was started with team "${team}", which is not in force: ${saidOf(files)}`, fixOf(files));
}

/** The skills a task takes, judged when it is started, finished and passed. A file of the project's own that is not in force refuses a
 *  finish, and a start or a pass is warned; where core stands in, a start and a finish are warned. */
function skillsTaken(st, l, { bad, soft }) {
  const t = st.tasks[l.task];
  if (!t || !(l.kind === 'start' || l.kind === 'done' || (l.kind === 'verdict' && l.result === 'pass'))) return;
  if (l.kind === 'done') teamTaken(st, t, soft);
  const skills = skillsOf(st, t), all = skills.length ? unread(st) : null;
  for (const skill of skills) {
    const files = idle(st, 'skills', skill, all);
    if (!files.length) continue;
    if (files.every(standsIn)) { if (l.kind !== 'verdict') warnCore(soft, files); continue; }
    const takes = `${l.task} takes skill "${skill}"`;
    if (l.kind === 'done') bad('not-in-force', `${takes}, and yours is not in force: ${saidOf(files)}`, fixOf(files));
    soft('skill-left-out', `${takes}, whose steps and check are not in force: ${saidOf(files)}`, fixOf(files));
  }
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
  if (passed.every((t) => teamOf(t) === SOLO) && !KINDS.some((k) => Object.keys(plugged(st, k)).length)) return [];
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
  if (!found) {
    asTheirs(st, { bad: (...why) => { throw new Violation(...why); } }, 'team', name);
    throw new Violation('unknown-team', ...nameless(st, 'team', name));
  }
  const team = found.is, records = st.mod.patterns.teams, base = records[SOLO];
  const solo = name !== SOLO && records[name] && base ? ` (${SOLO} ${base.first} of ${base.judged})` : '';
  const wide = Math.max(...Object.keys(team.roles).map((r) => r.length));
  const rows = [`team     ${name} (${found.from})${after(records[name])}${solo}`,
    ...Object.entries(team.roles).map(([who, r]) => `         ${who.padEnd(wide)}  ${staffed(st, r)}`)];
  team.flow.forEach((s, i) => {
    const [[role, what]] = Object.entries(s);
    const own = theirs(t, role, what, reader);
    const calls = CALLS[what]?.(t, name, st, reader, own) ?? [share(st, what.slice('share '.length))];
    const signed = own ? calls : calls.map((c) => c.replace(/\b(ldgr (?:start|done|note) .*?--who )<you>/, `$1<${role}>`));
    rows.push(...signed.map((c, n) => `         ${n ? '  ' : `${i + 1}.`} ${(n ? '' : role).padEnd(wide)}  ${c}`));
  });
  // Nothing is refused here: where a team or worker a contract holds is not in force, the rows say that they are without it.
  const all = unread(st), workers = [...all.held, ...all.faults].filter((f) => f.of.split('/').includes('workers')).map((f) => f.of.split('/').at(-1));
  const left = [['teams', name], ...[...new Set(workers)].map((worker) => ['workers', worker])].flatMap(([kind, n]) => idle(st, kind, n, all));
  rows.push(...warnedRows(left.filter((f) => f.released)).map((row) => `         ${row}`));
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

/** A workflow files several lines, each judged: what was already warned with an earlier one of them, which each needs the one before. */
function warnedBefore(st, l) {
  if (l.kind !== 'task' || l.workflow === undefined) return [];
  const steps = pattern(st, 'workflows', l.workflow)?.is.tasks ?? [], before = [];
  const at = steps.findIndex((step) => l.title === step.title || String(l.title).startsWith(`${step.title}: `));
  for (let id = l.needs?.[0]; before.length < at && st.tasks[id]; id = st.tasks[id].needs?.[0]) before.push(id);
  return st.warnings.filter((w) => before.includes(w.task)).map((w) => w.text);
}

/** Every name a line files, each through the one check. */
function namesTyped(st, l, say) {
  if (l.kind === 'start' && l.team !== undefined) asTheirs(st, say, 'team', l.team);
  const told = new Set(warnedBefore(st, l));
  const once = { ...say, soft: (rule, what, fix) => { if (!told.has(what)) { told.add(what); say.soft(rule, what, fix); } } };
  if (l.kind === 'task' && l.workflow !== undefined) asTheirs(st, once, 'workflow', l.workflow);
  if (['task', 'wave'].includes(l.kind)) for (const skill of [l.skills ?? []].flat()) asTheirs(st, once, 'skill', skill);
}

/** Judged on new lines only: an old ledger holds free words, and a team or workflow may since have gone. */
function check(st, l, { bad, soft, replay }) {
  if (replay || l.imported) return;
  namesTyped(st, l, { bad, soft });
  skillsTaken(st, l, { bad, soft });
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
  plugins,
  plugged: ofPlugins,
  dayOne: ['already-started', 'unknown-team', 'unknown-workflow', 'unknown-skill', 'not-in-force'],
  rules: ['skill-left-out', 'team-left-out', 'core-used'],
  // They only warn: a start is never blocked, and no decision makes it.
  advice: ['skill-left-out', 'team-left-out', 'core-used'],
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
      // Whose the team is goes with the name, with LDGR's version for a core one, or for a plugin, which has none, the print of its file:
      // so the line itself tells what was used after a file changes.
      line: ({ flag, st }) => {
        const team = teamAsked(flag);
        if (team === undefined) return {};
        const { from, print } = pattern(st, 'teams', team) ?? {};
        return { team, from, print, ...(from === 'core' ? { contract: st.contract?.version, ldgr: VERSION } : {}) };
      },
    },
    brief: { flags: ['--team'], line: ({ flag }) => ({ team: teamAsked(flag) }) },
  },
  brief(st, t, { team } = {}, who) {
    const skills = skillsHere(st, skillsOf(st, t)).map((s) => s.is);
    const proofs = skills.flatMap((s) => wrapped('proof', s.proof));
    // A tool with no command here checks nothing by itself: what to fill in is said.
    const empty = skills.map((s) => s.tool).filter((tool) => tool && !pattern(st, 'tools', tool)?.is.run);
    const fills = [...new Set(empty)].flatMap((tool) => wrapped('check', `${tool} has no command. write run: in ${placeOf(st.folder)}/plugins/tools/${tool}.yaml, a command that prints one line of JSON, 0 when right${st.on.some((m) => m.id === 'recheck') ? '' : '; ldgr module on recheck'}; new tasks run it`));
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
