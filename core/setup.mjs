// Setting a project up, and switching modules later. A few plain questions decide the modules: each module says which answers turn it
// on, so nothing here names one. Nothing a user wrote is ever overwritten, and everything is checked before anything is written.
import { chmodSync, cpSync, existsSync, lstatSync, mkdirSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import YAML from 'yaml';
import { AGENTS, POINTER, RUN, SETTINGS, SKILL, agentsText, mustBeWritable, planClaude, pointer, readText, sha, skillText, writeClaude } from './agents.mjs';
import { TEMPLATE, TOOL, VERSION, toolText } from './assets.mjs';
import { isAmount, toNumber } from './engine.mjs';
import { homeOf, homeToWrite, realOf } from './home.mjs';
import { move, older, renameLines, versionIn } from './move.mjs';
import { MODULES, Refused, aboveLdgr, append, createEmptyLedger, damagedAt, draftProblems, folderOf, heldSettings, ignoreKept, ignoredKept, isInstall, isLedgerFolder, isObject, isWholeLedgerFolder, ledgerLines, load, moduleById, nextVersion, nearestProject, openProject, ownsLdgr, parseYaml, programOf, projectAt, projectIn, readConfig, reconfigure, refuseBeside, refuseDamaged, release,
  shellQuote, versions, whereWeAre, wholePin, withLock, writeAtomic } from './store.mjs';

const RUNS = ['people', 'agents', 'jobs', 'paid-models'];

/** A mistake in the answers, or no way to get them: exit code 2. */
export class Unanswered extends Refused {}

const yesNo = (v) => {
  const s = String(v).trim().toLowerCase();
  if (['yes', 'y', 'true'].includes(s)) return 'yes';
  if (['no', 'n', 'false'].includes(s)) return 'no';
  throw new Unanswered(`"${v}" is not yes or no`, 'answer yes or no');
};

export const QUESTIONS = [
  { id: 'name', ask: 'What is this project called?', fallback: (ctx) => basename(ctx.root), read: (v) => {
    const s = String(v).trim();
    if (!s || s.length > 80) throw new Unanswered('a project name has 1 to 80 characters');
    return s;
  } },
  { id: 'runs', ask: `What runs here? (${RUNS.join(', ')}; pick any)`, fallback: () => 'agents', read: (v) => {
    const list = (Array.isArray(v) ? v.map(String) : String(v).replace(/paid[ _]models/gi, 'paid-models').split(/[,\s]+/)).map((x) => x.trim().toLowerCase()).filter((x) => x && x !== 'none');
    for (const x of list) if (!RUNS.includes(x)) throw new Unanswered(`"${x}" is not one of: ${RUNS.join(', ')}`);
    return [...new Set(list)];
  } },
  { id: 'budget', ask: 'Spending limit in USD?', onlyIf: (a) => a.runs.includes('paid-models'), fallback: () => 'none', read: (v) => {
    const s = String(v).trim().replace(/^\$/, '');
    if (s === 'none' || s === '') return null;
    const n = typeof v === 'number' ? v : toNumber(s);
    if (!isAmount(n)) throw new Unanswered(`"${v}" is not an amount of zero or more`, 'give a figure such as 50, or none');
    return n;
  } },
  { id: 'recheck', ask: 'Can finished work be checked again by a command?', fallback: () => 'yes', read: yesNo },
  { id: 'research', ask: 'Does the work collect outside pages or documents?', fallback: () => 'no', read: yesNo },
  { id: 'journey', ask: 'Do you want work tied to a customer journey?', fallback: () => 'no', read: yesNo },
  { id: 'claude', ask: 'Add the Claude Code skill and guard?', onlyIf: (a, ctx) => ctx.hasClaude, fallback: () => 'no', read: yesNo },
];

/** The modules the answers turn on, each with the answer that caused it. `calls` says which of a module's answers count. */
export function modulesFor(answers, calls = (m) => m.on) {
  return MODULES.flatMap((m) => {
    for (const [q, values] of Object.entries(calls(m) ?? {})) {
      const hit = [answers[q]].flat().find((v) => values.includes(v));
      if (hit) return [{ id: m.id, because: `${q} = ${hit}` }];
    }
    return [];
  });
}

/** Parts of this version that the project's own answers call for and that are not on: an older project is told, never switched. */
export const offered = (config) => modulesFor(config.answers ?? {}, (m) => m.on ?? m.offer).filter((m) => !config.modules.includes(m.id)).map((m) => `This version also has ${m.id}, which is off here (${m.because}). To turn it on: ldgr module on ${m.id}`);

/** Takes each question in turn: what was given, else what `ask` returns (a terminal), else the default. */
export async function collect(given, ctx, ask) {
  const unknown = Object.keys(given).filter((k) => !QUESTIONS.some((q) => q.id === k));
  if (unknown.length) throw new Unanswered(`unknown answer "${unknown[0]}"`, `the answers are: ${QUESTIONS.map((q) => q.id).join(', ')}`);
  const answers = {};
  for (const q of QUESTIONS) {
    if (q.onlyIf && !q.onlyIf(answers, ctx)) continue;
    if (given[q.id] !== undefined && given[q.id] !== null) { answers[q.id] = q.read(given[q.id]); continue; }
    const dflt = q.fallback(ctx);
    for (let tries = 1; ; tries++) {
      const typed = ask ? (await ask(`${q.ask} [${dflt}] `)).trim() : '';
      try { answers[q.id] = q.read(typed || dflt); break; } catch (e) {
        if (!ask || tries >= 3) throw e;
        console.log(`  ${e.message}`);
      }
    }
  }
  return answers;
}

// ---------- contract drafts ----------

/** Copies a template file, or every file under a template folder, that the project does not have yet. */
function copyTemplate(from, to) {
  for (const name of TEMPLATE.names().filter((n) => n === from || n.startsWith(`${from}/`))) {
    const file = join(to, name.slice(from.length));
    if (existsSync(file)) continue;
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, TEMPLATE.read(name));
  }
}

/** An unreleased version to fill in: the open one, or else a copy of the newest released. The caller holds the ledger lock. */
function openDraft(project, releases) {
  const all = versions(project);
  const open = all.find((v) => !v.release && !releases[v.name]);
  if (open) return open.name;
  const name = nextVersion(project);
  const base = all.filter((v) => v.release).at(-1);
  const dir = join(project.dir, 'contract', name);
  if (base) cpSync(base.dir, dir, { recursive: true, filter: (src) => basename(src) !== 'release.yaml' });
  else mkdirSync(dir, { recursive: true });
  return name;
}

/** Puts a module's contract files, as placeholders, into an unreleased version for the owner to fill in. Null when already there. */
function draftFor(project, seeds, releases) {
  if (!seeds?.length || versions(project).some((v) => existsSync(join(v.dir, seeds[0])))) return null;
  const name = openDraft(project, releases);
  const dir = join(project.dir, 'contract', name);
  for (const s of seeds) copyTemplate(`contract-v1.0/${s}`, join(dir, s));
  return name;
}

/** `ldgr draft`: the version to change the contract in, holding the files the modules that are on need. */
export function draft(project) {
  return withLock(project.lock, () => {
    const config = readConfig(project);
    const { st, chain } = load(project, { config });
    if (!chain.ok) throw new Refused(`the ledger does not replay: ${chain.error}`, chain.fix);
    for (const id of config.modules) draftFor(project, moduleById(id).seeds, st.releases);
    const name = openDraft(project, st.releases);
    return [`${name} is open: change the files in ${folderOf(project)}contract/${name}/`, ...draftProblems(config.modules, join(project.dir, 'contract', name)), `then the owner, in their own terminal: ${RUN} release --by <who>`];
  });
}

// ---------- the tool, in one file ----------

/** Git must not touch line endings here: the head pin counts bytes, and released files are fingerprinted. */
const ATTRIBUTES = '* -text\n';

function theTool() {
  const text = toolText();
  if (text === null) throw new Refused('the one-file tool has not been built yet', 'npm run bundle');
  return text;
}
const MINE = VERSION.split('.').map(Number);

/** How the line that sends agents to the ledger starts, whichever program it names. */
const POINTS = 'This project keeps its work in a ledger';

/** The line of an AGENTS.md of the project's own that is offered, when it lacks it: to add, or to put where the older one stands. */
function agentsLine(project, program) {
  const line = pointer(program), told = readText(join(project.root, AGENTS));
  if (told === null || told.includes(line)) return [];
  const has = told.split('\n').some((l) => l.startsWith(POINTS));
  return [has ? `In ${AGENTS}, replace the line that starts "${POINTS}" with:\n  ${line}` : `Add this line to your ${AGENTS}, so agents start right:\n  ${line}`];
}

/** What `upgrade` has to say beside the program. AGENTS.md is the project's own: past LDGR's own old lines, what it lacks is only offered. */
const toldToo = (project, program) => [...agentsLine(project, program), ...offered(readConfig(project))];

/** A project that holds no program gets none: the one installed program runs it, and `install` is what brings that up to date. One moved
 *  to .ldgr/ before LDGR's own lines were put right, or stopped just short of it, has them put right here. */
function upgradeBare(project) {
  const installed = join(homeOf(), 'ldgr.mjs');
  const newer = exists(installed) && realOf(TOOL) === realOf(installed) ? [] : [`To put this ${VERSION} in its place, in your own terminal: node ${shellQuote(TOOL)} install`];
  return withLock(project.lock, () => {
    ignoreKept(project);
    const lines = project.dir === join(project.root, '.ldgr') ? renameLines(project.root).map((l) => l.said) : [];
    return [`${folderOf(project)} holds no program, so none was put in it: the installed one runs this project`, ...lines, ...newer, ...toldToo(project, programOf(project))];
  });
}

/** A project in a folder of its own inside .ldgr/ keeps its own copy: this tool goes in its place, once it has shown it can read that
 *  project's ledger. */
function replaceCopy(project, file) {
  if (realOf(TOOL) === realOf(file)) throw new Refused('this is the project\'s own copy of the tool', `run the newer one: node <newer>/ldgr.mjs upgrade --project ${shellQuote(project.root)}`);
  const text = theTool(), copy = relative(project.root, file), more = toldToo(project, { folder: folderOf(project), copy });
  return withLock(project.lock, () => {
    const now = readText(file);
    ignoreKept(project);
    if (now === text) return [`already ${VERSION}`, ...more];
    const have = now === null ? null : versionIn(now);
    if (now !== null && !have) throw new Refused(`${copy} is not a copy of this tool; nothing was changed`, 'move it away first');
    if (have && older(versionIn(text), have)) throw new Refused(`the project has ${have.join('.')}, which is newer than this ${VERSION}; nothing was changed`, 'upgrade with the newer tool');
    const { chain } = load(project);
    if (!chain.ok) throw new Refused(`this version cannot read the ledger, so nothing was changed: ${chain.error}`, wholePin(project, chain.fix));
    writeAtomic(file, text);
    if (!existsSync(join(project.dir, '.gitattributes'))) writeFileSync(join(project.dir, '.gitattributes'), `${ATTRIBUTES}ldgr.mjs linguist-generated\n`);
    return [`${have ? `${have.join('.')} -> ` : ''}${VERSION}: ${copy} is in place; the ledger was not touched`, ...more];
  });
}

/** `ldgr upgrade`: an older project in .ledger/ is moved to .ldgr/, and a move that was stopped is finished. */
export function upgrade(project) {
  const file = join(project.dir, 'ldgr.mjs'), [old, now] = ['.ledger', '.ldgr'].map((name) => project.dir === join(project.root, name));
  if (old || (now && exists(file))) return move(project, (moved) => toldToo(moved, { copy: null, folder: '.ldgr/' }));
  return exists(file) ? replaceCopy(project, file) : upgradeBare(project);
}

// ---------- install: the one shared copy, in the user's home ----------

const isLink = (p) => { try { return lstatSync(p).isSymbolicLink(); } catch { return false; } };
const exists = (p) => { try { lstatSync(p); return true; } catch { return false; } };
/** true for a folder (a link to one too), false for a file, null for a link that leads nowhere. */
const isFolder = (p) => { try { return statSync(p).isDirectory(); } catch { return null; } };
const holdsProject = (dir) => ['ledger.jsonl', 'ledger.jsonl.head', 'config.yaml'].some((f) => existsSync(join(dir, f)));
/** Whether a path lies inside a ledger's folder (its name is .ldgr or .ledger); the path's own name does not count. */
const inLedgerFolder = (path) => resolve(path).split(sep).slice(0, -1).some((part) => part === '.ldgr' || part === '.ledger');

/** The home, judged before anything in it is read: a folder, or a link to one, that holds no project and is not inside a ledger's folder. */
function judgeHome(home) {
  const folder = exists(home) ? isFolder(home) : true;
  if (folder === null) throw new Refused(`${home} is a link that leads nowhere, so it cannot be the shared install; nothing was changed`, 'remove the link, or name another place with LDGR_HOME');
  if (!folder) throw new Refused(`${home} is not a folder, so it cannot be the shared install; nothing was changed`, 'name another place with LDGR_HOME');
  if (holdsProject(home)) throw new Refused(`${home} holds a project, so it cannot be the shared install; nothing was changed`, 'name another place with LDGR_HOME');
  if (inLedgerFolder(home) || inLedgerFolder(realOf(home))) throw new Refused(`${home} is inside a ledger's folder, so it cannot be the shared install; nothing was changed`, 'name another place with LDGR_HOME');
}

/** The program and the copy of the old one: each must be a file, or not there. */
function judgeFiles(home) {
  for (const name of ['ldgr.mjs', 'ldgr.before.mjs']) {
    const path = join(home, name);
    if (!exists(path)) continue;
    if (isLink(path)) throw new Refused(`${home}/${name} is a link, not a file; nothing was changed`, 'move it away first');
    if (!statSync(path).isFile()) throw new Refused(`${home}/${name} is a folder, not a file; nothing was changed`, 'move it away first');
  }
}

/** The project here, or the one named, or null when there is none. One that cannot be opened is refused. */
function projectOrNull(dir) {
  try { return dir ? openProject(dir) : nearestProject(); } catch (e) {
    if (!(e instanceof Refused)) throw e;
    throw new Refused(`the project here cannot be read, so nothing was installed: ${e.message}`, `${e.fix ?? 'repair it'}\n  or: install from a folder outside that project`);
  }
}

/** The project here, or named, read as far as this version reads it: a ledger it cannot read is not left with the tool put beside it. */
function readableProject(dir) {
  const project = projectOrNull(dir);
  if (!project) return;
  const { chain } = load(project);
  if (!chain.ok) throw new Refused(`this version cannot read the ledger in ${project.dir}, so nothing was installed: ${chain.error}`, `${wholePin(project, chain.fix)}\n  or: install from a folder outside that project`);
}

/** The copy already in the home: null when none, else its number. Not a copy of this tool, or newer than it, is refused. */
function copyIn(now, file, before) {
  const have = now === null ? null : versionIn(now);
  if (now !== null && !have) throw new Refused(`${file} is not a copy of this tool; nothing was changed`, 'move it away first');
  if (have && older(MINE, have)) {
    throw new Refused(`${have.join('.')} is installed, which is newer than this ${VERSION}; nothing was changed`,
      exists(before) ? `install with the newer tool, or to go back to the one before it: mv ${shellQuote(before)} ${shellQuote(file)}` : 'install with the newer tool');
  }
  return have;
}

/** What install says when it has put the tool in: a first install, a replacement, or the number that was there and the number now. */
function installedLines(have, file, before) {
  const back = `the one before is kept; to go back: mv ${shellQuote(before)} ${shellQuote(file)}`;
  if (!have) return [`${VERSION} is installed: ${file}`, `next: in your project's folder, node ${shellQuote(file)} init`];
  return have.join('.') === MINE.join('.') ? [`replaced ${VERSION}: ${file}`, back] : [`${have.join('.')} -> ${VERSION}: ${file}`, back];
}

/** Puts this tool in the user's home (LDGR_HOME when named), once, for every project. Every check is made before the first write. */
export function install({ dir = null, tty = false, env = process.env, user = homedir() } = {}) {
  const home = homeToWrite({ env, user, tty });
  const file = join(home, 'ldgr.mjs'), before = join(home, 'ldgr.before.mjs');
  judgeHome(home);
  judgeFiles(home);
  const text = theTool();
  const now = exists(file) ? readText(file) : null;
  if (now === text) return [`already ${VERSION}: ${file}`];
  const have = copyIn(now, file, before);
  readableProject(dir);
  mkdirSync(home, { recursive: true });
  if (now !== null) writeAtomic(before, now);
  writeAtomic(file, text);
  chmodSync(file, 0o755);
  return installedLines(have, file, before);
}

// ---------- init ----------

function createLedger(project, config, seeds, by) {
  const tmp = `${project.dir}.tmp-${process.pid}`;
  rmSync(tmp, { recursive: true, force: true });
  try {
    mkdirSync(join(tmp, 'contract', 'v1.0', 'rules'), { recursive: true });
    const at = projectIn(project.root, tmp);
    writeFileSync(at.config, `# Ledger project settings. Edit by hand, or switch modules with: ldgr module on|off <id>\n${YAML.stringify(config)}`);
    createEmptyLedger(at);
    writeFileSync(join(tmp, '.gitignore'), ['ledger.jsonl.lock*', 'ledger.jsonl.next', '*.tmp-*', ...ignoredKept()].map((l) => `${l}\n`).join(''));
    writeFileSync(join(tmp, '.gitattributes'), ATTRIBUTES);
    copyTemplate('contract-v1.0/rules/ledger.yaml', join(tmp, 'contract', 'v1.0', 'rules', 'ledger.yaml'));
    release(at, 'v1.0', { by });
    // What the settings decided is on the record from the first day, so a later change to it shows.
    for (const id of config.modules) {
      const opening = moduleById(id).opening?.(config) ?? {};
      const set = Object.entries(opening).filter(([, v]) => v !== null);
      if (!set.length) continue;
      const said = set.map(([k, v]) => `${k} ${v}`).join(', ');
      const r = append(at, { kind: 'decision', who: by, text: `set at init: ${said}`, ...opening, evidence: [{ type: 'config', ref: said }] }, { who: by });
      if (!r.ok) throw new Refused(r.why, r.fix);
    }
    const drafts = seeds.map((s) => draftFor(at, s, {})).filter(Boolean);
    renameSync(tmp, project.dir);
    return drafts.at(-1) ?? null;
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

/** The files a fresh project gets, for the person to see before they exist. */
const filesToCreate = (seeds) => ['config.yaml', 'ledger.jsonl', 'ledger.jsonl.head', '.gitignore', '.gitattributes', 'contract/v1.0/ (rules, released)',
  ...(seeds.length ? ['contract/v1.1/ (placeholders to fill in, not released)'] : [])].map((f) => `.ldgr/${f}`);

/** A folder in this one that is a ledger's: a .ldgr kept elsewhere and linked to leads to such a folder, and nothing in it says so. */
const ledgerBelow = (dir) => (isFolder(dir) === true ? readdirSync(dir).find((name) => !name.startsWith('.') && isWholeLedgerFolder(join(dir, name))) : undefined);

/** What an older project is told in place of `init`: how to move it, and first of all the install, where there is none. */
function toMove(root) {
  const home = join(homeOf(), 'ldgr.mjs'), first = exists(home) ? '' : `node ${shellQuote(TOOL)} install\n  then: `;
  return `it is read as it is; to move it to .ldgr/: ${first}node ${shellQuote(home)} upgrade --project ${shellQuote(root)}`;
}

/** Where a new project goes: .ldgr/, never inside one, never beside a ledger, whole or damaged, for a second would stop both, and
 *  never where the program is installed. */
function toBegin(root) {
  const old = projectAt(root), top = old.root, another = 'make it in another folder: ldgr init --project <dir>';
  if (aboveLdgr(top) || isLedgerFolder(top) || top.split(sep).includes('.ledger')) throw new Refused(`${top} is a ledger's folder, or in one, where no project is made`, `make it in the folder that holds .ldgr/, or in another: ldgr init --project <dir>`);
  const below = ledgerBelow(top);
  if (below) throw new Refused(`${join(top, below)} holds a ledger, so no project is made beside it`, another);
  refuseBeside(top);
  if (ownsLdgr(top)) throw new Refused(`${top} holds a project already, in .ldgr/`, 'change modules with ldgr module on|off <id>');
  const project = projectIn(top, join(top, '.ldgr'));
  if (isInstall(project.dir)) throw new Refused(`${project.dir} is where the program is installed, so no project is made in ${top}`, another);
  if (exists(old.dir)) throw new Refused(`${old.dir} already exists; nothing was changed`, exists(old.config) ? toMove(top) : 'move it away first, then run ldgr init again');
  return project;
}

/** What a person does next in a new project, and first of all the install, where there is none. */
function sayNext(root, ids, draftName) {
  const verbs = ids.map(moduleById).map((m) => m.verbs ?? {});
  // From a folder that has been deleted there is no short way to say where, so the whole path is given.
  let at = root;
  try { at = relative(process.cwd(), root); } catch { /* the folder we were in is gone */ }
  const next = [
    ...(draftName ? [`${RUN} release ${draftName} --by owner    # after filling in .ldgr/contract/${draftName}/`] : []),
    ...(verbs.some((v) => v.goal) ? [`${RUN} goal "what must be true" --measure "what is counted" --target "0 of 200"`] : []),
    `${RUN} task "First piece of work" --accept "what must be true" --step "build it" --step "prove it"`,
    verbs.some((v) => v.go) ? `${RUN} go` : `${RUN} ready`,
    `${RUN} serve`,
  ].slice(0, 3);
  if (!exists(join(homeOf(), 'ldgr.mjs'))) console.log(`\nLDGR is not installed yet. Before the commands below, once, in your own terminal: node ${shellQuote(TOOL)} install`);
  console.log('\nNext:');
  if (at) console.log(`  cd ${shellQuote(root)}`);
  for (const n of next) console.log(`  ${n}`);
  // Last and plain: whoever sets the key first holds it.
  console.log(`\nNow, before any agent starts, set your owner key yourself, in your own terminal: cd ${shellQuote(root)} && ${RUN} key`);
}

export async function init({ dir, flags = {}, answersFile, yes = false, dryRun = false, tty = false, ask = null }) {
  const project = toBegin(dir ?? whereWeAre());
  if (existsSync(project.root) && !statSync(project.root).isDirectory()) throw new Refused(`${project.root} is not a folder`);
  if (!yes && !answersFile && !tty) throw new Unanswered('init needs answers and this is not a terminal', 'pass --yes (with flags such as --runs agents) or --answers <file.yaml>');
  let given = {};
  if (answersFile) {
    if (!existsSync(answersFile)) throw new Unanswered(`no answers file ${answersFile}`);
    given = parseYaml(answersFile) ?? {};
    if (!isObject(given)) throw new Unanswered('the answers file is a list of "question: answer" lines');
  }
  given = { ...given, ...flags };
  const ctx = { root: project.root, hasClaude: existsSync(join(project.root, '.claude')) };
  const answers = await collect(given, ctx, !yes && !answersFile ? ask : null);
  const on = modulesFor(answers);
  const ids = on.map((m) => m.id);
  const seeds = ids.map((id) => moduleById(id).seeds).filter(Boolean);
  const agents = answers.runs.includes('agents');
  const agentsFile = join(project.root, AGENTS);
  const hasAgents = exists(agentsFile);
  // Every place that will be written is checked before the first one is.
  mustBeWritable(project.root, '.ldgr');
  if (agents && !hasAgents) mustBeWritable(project.root, AGENTS);
  const claude = answers.claude === 'yes' ? planClaude(project.root, ids) : null;
  const config = {
    name: answers.name, modules: ids,
    answers: { runs: answers.runs, recheck: answers.recheck, research: answers.research, journey: answers.journey, claude: answers.claude ?? 'no' },
    ...(answers.budget != null ? { budget: answers.budget } : {}),
    ...(claude ? { claude: claude.record } : {}),
  };

  console.log(`${dryRun ? 'Would create' : 'Creating'} in ${project.root}:`);
  for (const f of filesToCreate(seeds)) console.log(`  ${f}`);
  if (agents) console.log(`  ${AGENTS}${hasAgents ? ' (exists: kept as it is)' : ''}`);
  if (claude) {
    for (const f of claude.files) console.log(`  ${f.path}${f.current === null ? '' : ' (exists: kept as it is)'}`);
    if (claude.merged) console.log(`  ${SETTINGS} (${claude.existed ? `${claude.added} added; every existing entry kept` : claude.added})`);
  }
  console.log(on.length ? 'Modules on:' : 'Modules on: none (the core only)');
  for (const m of on) console.log(`  ${m.id.padEnd(10)} because ${m.because}`);
  if (answers.runs.includes('paid-models')) console.log(`Spending limit: ${answers.budget == null ? 'none' : `$${answers.budget}`}`);
  if (given.claude !== undefined && !ctx.hasClaude) console.log('No .claude/ folder here, so the skill and guard were skipped.');
  if (given.budget !== undefined && !answers.runs.includes('paid-models')) console.log('The spending limit was not used: it applies when what runs includes paid-models.');
  if (dryRun) return { answers, modules: ids, written: false };

  mkdirSync(project.root, { recursive: true });
  const draftName = createLedger(project, config, seeds, 'ldgr init');
  try {
    if (agents && !hasAgents) writeFileSync(agentsFile, agentsText(), { flag: 'wx' });
    if (agents && hasAgents) console.log(`Add this line to your ${AGENTS}, so agents find the ledger:\n  ${POINTER}`);
    if (claude) for (const line of writeClaude(project.root, claude)) console.log(line);
  } catch (e) {
    throw new Refused(`the ledger is set up, but not every other file was written: ${e.message}`, `repair that, then run ${RUN} claude on`);
  }

  sayNext(project.root, ids, draftName);
  return { answers, modules: ids, written: true };
}

// ---------- a damaged project, put back ----------

const switchOf = (l) => (l.kind === 'decision' && l.evidence?.[0]?.type === 'config' && /^module \S+ o(n|ff)\b/.test(l.text ?? '') ? /^modules=(.*)$/.exec(l.evidence[0].ref)?.[1] : undefined);

/** Whether a release on record holds the files a module reads. */
const released = (l, seeds) => l.kind === 'release' && Boolean(seeds?.some((seed) => Object.keys(l.files ?? {}).some((f) => f === seed || f.startsWith(`${seed}/`))));

/** The modules the ledger shows were on, from `start`, and the settings its lines record. */
function shownBy(lines, start) {
  let on = new Set(start);
  const said = {};
  for (const l of lines) {
    const list = switchOf(l);
    if (list !== undefined) on = new Set(list.split(','));
    for (const m of MODULES) {
      const set = m.recorded?.(l);
      if (set) Object.assign(said, set);
      if (set || m.kinds?.includes(l.kind) || released(l, m.seeds)) on.add(m.id);
    }
  }
  return { modules: MODULES.map((m) => m.id).filter((id) => on.has(id)), said };
}

/** The module \`go\` belongs to: the way in, which works at once after a mend. */
const goes = () => MODULES.find((m) => m.verbs?.go).id;

/** The settings to write again: git's committed copy where there is one, and what the ledger shows. No module is taken to be on that
 *  neither shows, but for the one with \`go\` where nothing says whether it was. */
function settingsBack(project) {
  const held = heldSettings(project), lines = ledgerLines(project);
  const switched = lines.some((l) => switchOf(l) !== undefined), way = MODULES.find((m) => m.id === goes());
  const assumed = !held && !switched && !lines.some((l) => way.kinds?.includes(l.kind)) ? [way.id] : [];
  const { modules, said } = shownBy(lines, Array.isArray(held?.modules) ? held.modules : assumed);
  const config = { ...held, name: held?.name ?? basename(project.root), modules, ...said };
  for (const [k, v] of Object.entries(config)) if (v === null) delete config[k];
  // With a switch on record the ledger holds the whole list; without one, a module that filed nothing cannot be told from one that was off.
  const unknown = held || switched ? [] : MODULES.filter((m) => !m.core && !modules.includes(m.id)).map((m) => m.id);
  return { config, held, unknown, assumed };
}

/** What was read, what is assumed and what is lost where only the ledger was there to read, each with how to set it again. */
function toldOf(project, { config, unknown, assumed }) {
  const file = `${folderOf(project)}config.yaml`, core = MODULES.filter((m) => m.core).map((m) => m.id);
  const read = config.modules.filter((id) => !assumed.includes(id));
  return [`  ${file}, from the ledger`,
    '    read from the ledger:',
    `      modules on: ${read.join(', ') || 'none filed a line'} (${core.join(', ')}: on unless switched off)`,
    `      spending guard: ${config.budget ?? 'none on record'}`,
    '    assumed:',
    `      name: ${config.name}, the folder's name; yours goes in ${file} as name: <yours>`,
    ...assumed.flatMap((id) => [`      ${id}: switched on, so that go works; to switch it off:`, `        ldgr module off ${id}`]),
    '    lost, set each again if yours had it:',
    `      port: a line in ${file}, port: <number>`,
    `      runs: a line in ${file}, answers: { runs: [agents] }`,
    `      rerun_timeout_s: a line in ${file}, rerun_timeout_s: <seconds>`,
    '      the record of the Claude Code hooks:',
    '        ldgr claude on',
    ...(unknown.length ? ['      modules no line shows, so left off:', ...unknown.map((id) => `        ldgr module on ${id}`)] : [])];
}

/** A place in the ledger's folder to move something to: nothing there is written over, and no link is gone through. */
function spare(project, path) {
  const parts = path.split('/');
  return parts.reduce((at, part, i) => {
    let to = join(at, part);
    for (let n = 2; exists(to) && (i === parts.length - 1 || isLink(to) || !isFolder(to)); n++) to = join(at, `${part}.${n}`);
    return to;
  }, project.dir);
}
/** Moves what is in the way, and says where it went. A link is moved as it is: what it leads to is left alone. */
function putAside(project, path, to, dry) {
  const at = spare(project, to), link = isLink(path);
  if (!dry) { mkdirSync(dirname(at), { recursive: true }); renameSync(path, at); }
  return `  moved aside and kept${link ? ', the link itself and nothing it leads to' : ''}: ${relative(project.root, path)} -> ${relative(project.root, at)}`;
}

function restoreSettings(project, dry) {
  const back = settingsBack(project), { config, held } = back;
  const moved = exists(project.config) ? [putAside(project, project.config, 'config.yaml.aside', dry)] : [];
  if (!dry) writeFileSync(project.config, `# Ledger project settings. Edit by hand, or switch modules with: ldgr module on|off <id>\n${YAML.stringify(config)}`, { flag: 'wx' });
  return [...moved, ...(held ? [`  ${folderOf(project)}config.yaml, from the copy git holds and the ledger`, `    modules on: ${config.modules.join(', ') || 'none'} (ldgr module lists them all)`] : toldOf(project, back))];
}

function restoreVersion(project, { version, way }, dry) {
  const dir = join(project.dir, 'contract', version), { write, aside } = way();
  const moved = aside.map((f) => putAside(project, join(project.dir, f), f.replace(/^contract\//, 'aside/'), dry));
  return [...moved, ...write.map(({ file, data, from }) => {
    if (!dry) { mkdirSync(dirname(join(dir, file)), { recursive: true }); writeFileSync(join(dir, file), data, { flag: 'wx' }); }
    return `  ${folderOf(project)}contract/${version}/${file}, ${from}`;
  })];
}

/** `ldgr init` on a damaged project: what is missing is written back and nothing is written over. False when there is nothing wrong, so
 *  `init` goes on; what is left for a person is refused by name. */
export function putBack(dir, dry) {
  const found = damagedAt(dir ?? whereWeAre());
  if (!found) return false;
  const { project, all } = found;
  const done = withLock(project.lock, () => all.flatMap((d) => [...(d.settings ? restoreSettings(project, dry) : []), ...(d.way ? restoreVersion(project, d, dry) : [])]));
  console.log([`${dry ? 'Would put' : 'Put'} back in ${project.root}; no line of the ledger was touched:`, ...done].join('\n'));
  if (!dry) {
    refuseDamaged(project);
    // Switched off on record, it stays off, and so does `go`.
    console.log(readConfig(project).modules.includes(goes()) ? 'next: ldgr go' : 'next: ldgr ready');
  }
  return true;
}

// ---------- module on | off ----------

export function setModule(project, state, id, { budget, who = 'agent' } = {}) {
  const m = moduleById(id);
  if (!m) throw new Refused(`no module "${id}"`, `the modules are: ${MODULES.map((x) => x.id).join(', ')}`);
  const on = state === 'on';
  const amount = budget === undefined ? undefined : toNumber(budget);
  if (amount !== undefined && !isAmount(amount)) throw new Refused(`"${budget}" is not an amount of zero or more`, 'give --budget a figure such as 50');
  if (amount !== undefined && !(on && m.opening)) throw new Refused('--budget goes with switching the spend module on', 'ldgr budget <usd> changes the guard');

  // Settings are read, changed and recorded under one lock, so switches made at the same time all take effect.
  return reconfigure(project, ({ config, st, commit }) => {
    if (config.modules.includes(id) === on && amount === undefined) return [`${id} is already ${state}`];
    const busy = on ? null : m.busy?.(st);
    if (busy) throw new Refused(`${id} stays on: ${busy[0]}`, busy[1]);
    const ids = MODULES.map((x) => x.id).filter((x) => (x === id ? on : config.modules.includes(x) && !config.unlisted.includes(x)));
    const changes = { modules: ids, ...(amount === undefined ? {} : { budget: amount }) };
    const opening = on ? m.opening?.({ ...config, ...changes }) ?? {} : {};
    const r = commit(changes, { kind: 'decision', who, text: `module ${id} ${state}${amount === undefined ? '' : `, budget ${amount}`}`, ...opening,
      evidence: [{ type: 'config', ref: `modules=${ids.join(',') || 'none'}` }] });
    const out = [`${id} is ${state} (recorded as ${r.lines[0].decision})`];
    const name = on ? draftFor(project, m.seeds, st.releases) : null;
    if (name) out.push(`fill in ${folderOf(project)}contract/${name}/, then the owner, in their own terminal: ${RUN} release ${name} --by owner`);

    // The skill lists the verbs that are on; it is rewritten only when it is still exactly what the kit wrote.
    const skill = join(project.root, SKILL);
    const current = readText(skill);
    if (config.claude?.skill && current !== null) {
      if (sha(current) === config.claude.skill) {
        const text = skillText(ids, programOf(project));
        writeAtomic(skill, text);
        commit({ claude: { ...config.claude, skill: sha(text) } });
        out.push(`updated ${SKILL}`);
      } else out.push(`kept your ${SKILL}: it was edited, so update its verb list by hand`);
    }
    if (on && (m.files || m.agentHooks)) ignoreKept(project);
    // A module that reports through the program's own hooks adds them where the kit set Claude Code up.
    if (on && m.agentHooks && config.claude) {
      const record = readConfig(project).claude;
      const plan = planClaude(project.root, ids, record, programOf(project));
      out.push(...writeClaude(project.root, plan));
      commit({ claude: plan.record });
    }
    return out;
  }, { who });
}
