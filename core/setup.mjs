// Setting a project up, and switching modules later. A few plain questions decide the modules: each module says which answers turn it
// on, so nothing here names one. Nothing a user wrote is ever overwritten, and everything is checked before anything is written.
import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import YAML from 'yaml';
import { AGENTS, POINTER, RUN, SETTINGS, SKILL, agentsText, mustBeWritable, planClaude, readText, sha, skillText, writeClaude } from './agents.mjs';
import { TEMPLATE, TOOL, VERSION, toolText } from './assets.mjs';
import { isAmount, toNumber } from './engine.mjs';
import { MODULES, Refused, aboveLdgr, append, createEmptyLedger, draftProblems, ignoreKept, ignoredKept, isLedgerFolder, isObject, load, moduleById, nextVersion, ownsLdgr, parseYaml, projectAt, projectIn, readConfig, reconfigure, release, shellQuote,
  versions, whereWeAre, withLock, writeAtomic } from './store.mjs';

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
    return [`${name} is open: change the files in .ledger/contract/${name}/`, ...draftProblems(config.modules, join(project.dir, 'contract', name)), `then the owner, in their own terminal: ${RUN} release --by <who>`];
  });
}

// ---------- the tool, in one file ----------

/** Git must not touch line endings here: the head pin counts bytes, and released files are fingerprinted. */
const ATTRIBUTES = '* -text\nldgr.mjs linguist-generated\n';

function theTool() {
  const text = toolText();
  if (text === null) throw new Refused('the one-file tool has not been built yet', 'npm run bundle');
  return text;
}
const versionIn = (text) => /^\/\/ ldgr (\d+)\.(\d+)\.(\d+)$/m.exec(text.slice(0, 300))?.slice(1).map(Number) ?? null;
const older = (a, b) => { for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] < b[i]; return false; };

/** `ldgr upgrade`: puts this tool in the project in place of the one there, once it has shown it can read that project's ledger. */
export function upgrade(project) {
  const file = join(project.dir, 'ldgr.mjs');
  if (resolve(TOOL) === resolve(file)) throw new Refused('this is the project\'s own copy of the tool', `run the newer one: node <newer>/ldgr.mjs upgrade --project ${shellQuote(project.root)}`);
  const text = theTool();
  // The file is the project's own, so it is never rewritten: only the line that sends agents to the right start is offered.
  const told = readText(join(project.root, AGENTS)), agents = told === null || told.includes(POINTER) ? [] : [`Add this line to your ${AGENTS}, so agents start right:\n  ${POINTER}`];
  const parts = offered(readConfig(project));
  return withLock(project.lock, () => {
    const now = readText(file);
    ignoreKept(project);
    if (now === text) return [`already ${VERSION}`, ...agents, ...parts];
    const have = now === null ? null : versionIn(now);
    if (now !== null && !have) throw new Refused('.ledger/ldgr.mjs is not a copy of this tool; nothing was changed', 'move it away first');
    if (have && older(versionIn(text), have)) throw new Refused(`the project has ${have.join('.')}, which is newer than this ${VERSION}; nothing was changed`, 'upgrade with the newer tool');
    const { chain } = load(project);
    if (!chain.ok) throw new Refused(`this version cannot read the ledger, so nothing was changed: ${chain.error}`,
      chain.fix.replace(/ldgr pin-head$/, () => `node ${shellQuote(TOOL)} pin-head --project ${shellQuote(project.root)}`));
    writeAtomic(file, text);
    if (!existsSync(join(project.dir, '.gitattributes'))) writeFileSync(join(project.dir, '.gitattributes'), ATTRIBUTES);
    return [`${have ? `${have.join('.')} -> ` : ''}${VERSION}: .ledger/ldgr.mjs is in place; the ledger was not touched`, ...agents, ...parts];
  });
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
    writeFileSync(join(tmp, 'ldgr.mjs'), theTool());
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
    rmSync(project.dir, { recursive: true, force: true });       // at most a copy of the tool: init has checked
    renameSync(tmp, project.dir);
    return drafts.at(-1) ?? null;
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

/** The files a fresh project gets, for the person to see before they exist. */
const filesToCreate = (seeds) => ['ldgr.mjs (the tool, in one file)', 'config.yaml', 'ledger.jsonl', 'ledger.jsonl.head', '.gitignore', '.gitattributes', 'contract/v1.0/ (rules, released)',
  ...(seeds.length ? ['contract/v1.1/ (placeholders to fill in, not released)'] : [])].map((f) => `.ledger/${f}`);

const present = (path) => { try { lstatSync(path); return true; } catch { return false; } };

/** Where a new project goes: never inside a .ldgr/, and never beside one, whole or damaged, for a second ledger would stop both. */
function toBegin(root) {
  const project = projectAt(root), above = aboveLdgr(project.root);
  if (above || isLedgerFolder(project.root) || project.root.split(sep).includes('.ledger')) throw new Refused(`${project.root} is a ledger's folder, or in one, where no project is made`, `make it in the folder that holds .ldgr/, or in another: ldgr init --project <dir>`);
  if (ownsLdgr(project.root)) throw new Refused(`${project.root} holds a project already, in .ldgr/`, 'change modules with ldgr module on|off <id>');
  return project;
}

export async function init({ dir, flags = {}, answersFile, yes = false, dryRun = false, tty = false, ask = null }) {
  const project = toBegin(dir ?? whereWeAre());
  // A folder holding only the tool is someone about to begin; anything else there is left alone.
  const onlyTool = present(project.dir) && lstatSync(project.dir).isDirectory() && readdirSync(project.dir).join() === 'ldgr.mjs' && versionIn(readText(join(project.dir, 'ldgr.mjs')) ?? '');
  if (present(project.dir) && !onlyTool) throw new Refused(`${project.dir} already exists; nothing was changed`, 'change modules with ldgr module on|off <id>');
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
  const hasAgents = present(agentsFile);
  // Every place that will be written is checked before the first one is.
  mustBeWritable(project.root, '.ledger');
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

  const at = relative(process.cwd(), project.root);
  theTool();
  mkdirSync(project.root, { recursive: true });
  const draftName = createLedger(project, config, seeds, 'ldgr init');
  try {
    if (agents && !hasAgents) writeFileSync(agentsFile, agentsText(), { flag: 'wx' });
    if (agents && hasAgents) console.log(`Add this line to your ${AGENTS}, so agents find the ledger:\n  ${POINTER}`);
    if (claude) for (const line of writeClaude(project.root, claude)) console.log(line);
  } catch (e) {
    throw new Refused(`the ledger is set up, but not every other file was written: ${e.message}`, `repair that, then run ${RUN} claude on`);
  }

  const next = [
    ...(draftName ? [`${RUN} release ${draftName} --by owner    # after filling in .ledger/contract/${draftName}/`] : []),
    ...(ids.map(moduleById).some((m) => m.verbs?.goal) ? [`${RUN} goal "what must be true" --measure "what is counted" --target "0 of 200"`] : []),
    `${RUN} task "First piece of work" --accept "what must be true" --step "build it" --step "prove it"`,
    ...(ids.map(moduleById).some((m) => m.verbs?.go) ? [`${RUN} go`] : [`${RUN} ready`]),
    `${RUN} serve`,
  ].slice(0, 3);
  console.log('\nNext:');
  if (at) console.log(`  cd ${shellQuote(project.root)}`);
  for (const n of next) console.log(`  ${n}`);
  // Last and plain: whoever sets the key first holds it.
  console.log(`\nNow, before any agent starts, set your owner key yourself, in your own terminal: cd ${shellQuote(project.root)} && ${RUN} key`);
  return { answers, modules: ids, written: true };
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
    const ids = MODULES.map((x) => x.id).filter((x) => (x === id ? on : config.modules.includes(x)));
    const changes = { modules: ids, ...(amount === undefined ? {} : { budget: amount }) };
    const opening = on ? m.opening?.({ ...config, ...changes }) ?? {} : {};
    const r = commit(changes, { kind: 'decision', who, text: `module ${id} ${state}${amount === undefined ? '' : `, budget ${amount}`}`, ...opening,
      evidence: [{ type: 'config', ref: `modules=${ids.join(',') || 'none'}` }] });
    const out = [`${id} is ${state} (recorded as ${r.lines[0].decision})`];
    const name = on ? draftFor(project, m.seeds, st.releases) : null;
    if (name) out.push(`fill in .ledger/contract/${name}/, then the owner, in their own terminal: ${RUN} release ${name} --by owner`);

    // The skill lists the verbs that are on; it is rewritten only when it is still exactly what the kit wrote.
    const skill = join(project.root, SKILL);
    const current = readText(skill);
    if (config.claude?.skill && current !== null) {
      if (sha(current) === config.claude.skill) {
        const text = skillText(ids);
        writeAtomic(skill, text);
        commit({ claude: { ...config.claude, skill: sha(text) } });
        out.push(`updated ${SKILL}`);
      } else out.push(`kept your ${SKILL}: it was edited, so update its verb list by hand`);
    }
    if (on && (m.files || m.agentHooks)) ignoreKept(project);
    // A module that reports through the program's own hooks adds them where the kit set Claude Code up.
    if (on && m.agentHooks && config.claude) {
      const record = readConfig(project).claude;
      const plan = planClaude(project.root, ids, record);
      out.push(...writeClaude(project.root, plan));
      commit({ claude: plan.record });
    }
    return out;
  }, { who });
}
