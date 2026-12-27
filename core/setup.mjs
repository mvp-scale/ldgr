// Setting a project up, and switching modules later. A few plain questions decide the modules: each module says which answers turn it
// on, so nothing here names one. Nothing a user wrote is ever overwritten, and everything is checked before anything is written.
import { accessSync, constants, cpSync, existsSync, lstatSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { basename, dirname, join, relative } from 'node:path';
import { LIMITS, isAmount, toNumber } from './engine.mjs';
import { KIT, MODULES, Refused, append, createEmptyLedger, linkTarget, load, moduleById, nextVersion, parseYaml, projectAt, projectIn, readConfig, reconfigure, release, shellQuote,
  versions, withLock, writeAtomic, yaml } from './store.mjs';

const TEMPLATE = join(KIT, 'template');
const CONTRACT = join(TEMPLATE, 'contract-v1.0');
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

/** The modules the answers turn on, each with the answer that caused it. */
export function modulesFor(answers) {
  return MODULES.flatMap((m) => {
    for (const [q, values] of Object.entries(m.on ?? {})) {
      const hit = [answers[q]].flat().find((v) => values.includes(v));
      if (hit) return [{ id: m.id, because: `${q} = ${hit}` }];
    }
    return [];
  });
}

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

// ---------- Claude Code: a short skill and one guard ----------

const SKILL = '.claude/skills/ldgr/SKILL.md';
const GUARD = '.claude/skills/ldgr/guard.mjs';
const SETTINGS = '.claude/settings.json';
export const GUARD_COMMAND = `node "$CLAUDE_PROJECT_DIR/${GUARD}"`;
export const GUARD_MATCHER = 'Bash|Edit|Write|MultiEdit|NotebookEdit';
const sha = (text) => createHash('sha256').update(text).digest('hex');
/** Files an earlier kit wrote without recording them: unchanged, they are the kit's to bring up to date. */
const SHIPPED = { guard: ['0f5bce447a81670df79d3e10bacd9aae2a26bb4fb60476907c4a325aa9d496be'] };
const readText = (file) => (existsSync(file) ? readFileSync(file, 'utf8') : null);
const isObject = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

/** How to write a line worth reading. The same words go to every agent, whichever file it reads. */
const WRITING = `- One fact per line, at most ${LIMITS.text} characters; longer is refused. Put detail in a file and name it.
- Write what changes what the next agent does. Skip progress reports, pasted output and anything git already shows.
- About one task: \`note\` (${LIMITS.notes} per agent, then it warns). True beyond it: \`lesson\`, when \`ldgr help\` lists it.
- Several agents may write at once; the tool queues them. Each uses its own name in \`--who\` (or LDGR_WHO), and works its own task.`;

/** The way of working, in the same words for every agent. */
const WORKING = `- No clear way to tell if it passed? Do not guess: start the task, then \`block\` it with the question.
- Look at what failed before trying again, and change the idea, not the pass rule.
- "It cannot be done" needs evidence too: say what you tried and where each try fell short.
- Checking? Run it yourself on cases the author did not use. Fail it if the proof does not answer the question.
- Paid work: record what it cost. If you do not know, say so; never write 0.`;

const AGENTS = 'AGENTS.md';
const POINTER = 'This project records its work with `ldgr`. Run `ldgr go` (or `ldgr ready`) first, and `ldgr help` for every verb.';
/** What an agent that reads AGENTS.md is told. It names no module, so switching one never makes it wrong. */
export const agentsText = () => `# Working in this project

${POINTER}

1. Take one task: \`ldgr brief <id>\`, then \`ldgr start <id> --who <you>\`.
2. Close each step in order: \`ldgr step <id> <n> --who <you>\`.
3. Finish with proof: \`ldgr done <id> --who <you> --evidence type:ref\`. Another agent gives the verdict.
4. Stuck: \`ldgr block <id> "the exact question" --who <you>\`, then take the next task.

## How to work
${WORKING}

## What to write
${WRITING}

Never edit \`.ledger/ledger.jsonl\` or a released contract. \`refused:\` means nothing was written: read the fix. \`warned:\` means it was.
`;

/** The skill an agent reads: only the verbs of the modules that are on. */
export function skillText(ids) {
  const on = MODULES.filter((m) => ids.includes(m.id));
  const has = (verb) => on.some((m) => m.verbs && Object.hasOwn(m.verbs, verb));
  const extra = (verb) => on.map((m) => m.extend?.[verb]?.usage).filter(Boolean).map((u) => ` ${u}`).join('');
  return `---
name: ldgr
description: Record and read this project's work in its ledger (.ledger/). Use at the start of a session, and whenever work is planned, started, finished or judged.
---
# Ledger

Write the ledger only with \`ldgr\`. Never edit \`.ledger/ledger.jsonl\` or a released contract version.

## Start of a session
\`\`\`
${has('go') ? 'ldgr go                      # next step, blocked, where we stopped' : 'ldgr ready                   # the next tasks, in order'}
ldgr brief <id>              # everything needed to start one task
\`\`\`

## Work
\`\`\`
ldgr task "title" --accept "what must be true" --step "outcome"${extra('task')}
ldgr wave --title "..." --goal "..."${extra('wave')}
ldgr start <id> --who <you>
ldgr step <id> <n> --who <you>
ldgr note <id> "what the next agent must know" --who <you>
ldgr done <id> --who <you> --evidence type:ref
ldgr block <id> "the exact question" --who <you>
ldgr verdict <id> --result pass|fail --who <other> --evidence type:ref
ldgr decision "what was decided" --evidence type:ref
ldgr postmortem <id> --cause <cause> --resolution retry|pooled --evidence type:ref "why"
\`\`\`
${on.some((m) => Object.keys(m.verbs ?? {}).length) ? `
## Also on in this project
\`\`\`
${on.flatMap((m) => Object.values(m.verbs ?? {}).map((v) => `ldgr ${v.usage}`)).join('\n')}
\`\`\`
` : ''}
## How to work
${WORKING}

## What to write
${WRITING}

## Rules
- Done needs evidence. Another agent gives the verdict, never one that worked on the task.
- \`warned:\` means the line was written; apply the fix next time. \`refused:\` means nothing was written; read the fix.
`;
}

// ---------- settings.json: change the one place, leave every other byte ----------

/** Where each value of a JSON text starts and ends. The text has already been read by JSON.parse. */
function scanJson(text) {
  let i = 0;
  const space = () => { while (/\s/.test(text[i] ?? '')) i++; };
  const string = () => {
    const from = i++;
    while (text[i] !== '"') i += text[i] === '\\' ? 2 : 1;
    return JSON.parse(text.slice(from, ++i));
  };
  const value = () => {
    space();
    const node = { start: i, end: i, size: 0, entries: new Map() };
    const close = { '{': '}', '[': ']' }[text[i]];
    if (close) {
      i++;
      for (space(); text[i] !== close; space()) {
        if (close === '}') { const key = string(); space(); i++; node.entries.set(key, value()); } else value();
        node.size++;
        space();
        if (text[i] === ',') i++;
      }
      i++;
    } else if (text[i] === '"') string();
    else while (i < text.length && !/[\s,\]}]/.test(text[i])) i++;
    node.end = i;
    return node;
  };
  return value();
}

/** Puts one more member or item at the end of an object or list, written the way the file around it is written. */
function insert(text, node, label, value) {
  const close = node.end - 1;
  const before = text.slice(0, close).replace(/\s+$/, '');
  const comma = node.size ? ',' : '';
  if (!text.trim().includes('\n')) return `${before}${comma}${label}${JSON.stringify(value)}${text.slice(close)}`;
  const unit = /^([ \t]+)\S/m.exec(text)?.[1] ?? '  ';
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const outer = /^[ \t]*/.exec(text.slice(text.lastIndexOf('\n', node.start) + 1))[0];
  const body = JSON.stringify(value, null, unit).replace(/\n/g, `${eol}${outer}${unit}`);
  return `${before}${comma}${eol}${outer}${unit}${label}${body}${eol}${outer}${text.slice(close)}`;
}

function withHook(text, entry) {
  const root = scanJson(text);
  const hooks = root.entries.get('hooks');
  if (!hooks) return insert(text, root, '"hooks": ', { PreToolUse: [entry] });
  const list = hooks.entries.get('PreToolUse');
  return list ? insert(text, list, '', entry) : insert(text, hooks, '"PreToolUse": ', [entry]);
}

/** Refuses a place that cannot be written, before anything anywhere has been. */
function mustBeWritable(root, rel) {
  const refuse = (why) => { throw new Refused(`${rel} ${why}; nothing was written`, `make ${shellQuote(join(root, rel))} writable, then run the command again`); };
  const file = linkTarget(join(root, rel));
  let found = null;
  try { found = statSync(file); } catch (e) { if (!['ENOENT', 'ENOTDIR'].includes(e.code)) refuse(`cannot be reached (${e.code})`); }
  let dir = dirname(file);
  while (!existsSync(dir) && dir !== dirname(dir)) dir = dirname(dir);
  try {
    if (found?.isDirectory() && rel !== '.ledger') refuse('is a folder, not a file');
    if (found && !found.isDirectory()) accessSync(file, constants.R_OK | constants.W_OK);
    if (!statSync(dir).isDirectory()) refuse('cannot be made: a file is in the way of its folder');
    accessSync(dir, constants.W_OK | constants.X_OK);
  } catch (e) {
    if (e instanceof Refused) throw e;
    refuse(`cannot be written (${e.code})`);
  }
}

/**
 * What adding the skill and guard would write. Refuses, before anything is written, a settings file it cannot merge into or a place
 * it cannot write. `recorded` holds the fingerprints of files the kit wrote earlier: those, unchanged since, are brought up to date.
 */
export function planClaude(root, ids, recorded = {}) {
  for (const rel of [GUARD, SKILL, SETTINGS]) mustBeWritable(root, rel);
  const old = readText(join(root, SETTINGS));
  const refuse = (why) => { throw new Refused(`${SETTINGS} ${why}; nothing was written`, 'repair the file, or answer no to the Claude Code question'); };
  let settings = {};
  if (old !== null && old.trim()) {
    try { settings = JSON.parse(old); } catch (e) { refuse(`is not valid JSON (${e.message.split('\n')[0]})`); }
  }
  if (!isObject(settings) || (settings.hooks !== undefined && !isObject(settings.hooks))) refuse('does not hold settings as an object');
  const before = settings.hooks?.PreToolUse;
  if (before !== undefined && !Array.isArray(before)) refuse('has a PreToolUse that is not a list');
  const present = (before ?? []).some((g) => Array.isArray(g?.hooks) && g.hooks.some((h) => h?.command === GUARD_COMMAND));
  let merged = null;
  if (!present) {
    const entry = { matcher: GUARD_MATCHER, hooks: [{ type: 'command', command: GUARD_COMMAND }] };
    merged = old?.trim() ? withHook(old, entry) : `${JSON.stringify({ hooks: { PreToolUse: [entry] } }, null, 2)}\n`;
    // Proof before writing: the new text holds what the old one held, plus our entry, and nothing else differs.
    const expected = structuredClone(settings);
    (expected.hooks ??= {}).PreToolUse = [...(before ?? []), entry];
    if (JSON.stringify(JSON.parse(merged)) !== JSON.stringify(expected)) refuse('cannot be changed in one place without altering something else; add the hook by hand');
  }
  const files = [['guard', GUARD, readFileSync(join(TEMPLATE, 'claude', 'guard.mjs'), 'utf8')], ['skill', SKILL, skillText(ids)]].map(([key, path, text]) => {
    const current = readText(join(root, path));
    const write = current === null || (current !== text && (sha(current) === recorded[key] || Boolean(SHIPPED[key]?.includes(sha(current)))));
    return { key, path, text, current, write };
  });
  const record = { ...recorded };
  for (const f of files) if (f.write || f.current === f.text) record[f.key] = sha(f.text);
  return { files, merged, existed: old !== null, record };
}

/** Writes through links and keeps each file's permissions. */
function writeClaude(root, plan) {
  const out = [];
  for (const f of plan.files) {
    if (f.write) {
      mkdirSync(dirname(linkTarget(join(root, f.path))), { recursive: true });
      writeAtomic(join(root, f.path), f.text);
      out.push(`${f.current === null ? 'wrote' : 'updated'} ${f.path}`);
    } else if (f.current !== f.text) out.push(`kept your ${f.path}: it differs from the kit's, so it was not overwritten`);
  }
  if (plan.merged) {
    mkdirSync(dirname(linkTarget(join(root, SETTINGS))), { recursive: true });
    writeAtomic(join(root, SETTINGS), plan.merged);
    out.push(`${plan.existed ? 'added one guard hook to' : 'wrote'} ${SETTINGS}`);
  }
  return out;
}

/** Adds the skill and guard to a project that already has a ledger, or brings the kit's own copies up to date. */
export function claudeOn(project) {
  return reconfigure(project, ({ config, commit }) => {
    const plan = planClaude(project.root, config.modules, config.claude ?? {});
    const out = writeClaude(project.root, plan);
    commit({ claude: plan.record });
    return out.length ? out : ['the skill and guard are already in place'];
  });
}

// ---------- contract drafts ----------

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
  for (const s of seeds) {
    if (existsSync(join(CONTRACT, s)) && !existsSync(join(dir, s))) cpSync(join(CONTRACT, s), join(dir, s), { recursive: true });
  }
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
    return [`${name} is open: change the files in .ledger/contract/${name}/`, 'then: ldgr release --by <who>'];
  });
}

// ---------- init ----------

function createLedger(project, config, seeds, by) {
  const tmp = `${project.dir}.tmp-${process.pid}`;
  rmSync(tmp, { recursive: true, force: true });
  try {
    mkdirSync(join(tmp, 'contract', 'v1.0', 'rules'), { recursive: true });
    const at = projectIn(project.root, tmp);
    writeFileSync(at.config, `# Ledger project settings. Edit by hand, or switch modules with: ldgr module on|off <id>\n${yaml().stringify(config)}`);
    createEmptyLedger(at);
    writeFileSync(join(tmp, '.gitignore'), 'ledger.jsonl.lock*\nledger.jsonl.next\n*.tmp-*\n');
    cpSync(join(CONTRACT, 'rules', 'ledger.yaml'), join(tmp, 'contract', 'v1.0', 'rules', 'ledger.yaml'));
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
const filesToCreate = (seeds) => ['config.yaml', 'ledger.jsonl', 'ledger.jsonl.head', '.gitignore', 'contract/v1.0/ (rules, released)',
  ...(seeds.length ? ['contract/v1.1/ (placeholders to fill in, not released)'] : [])].map((f) => `.ledger/${f}`);

const present = (path) => { try { lstatSync(path); return true; } catch { return false; } };

export async function init({ dir, flags = {}, answersFile, yes = false, dryRun = false, tty = false, ask = null }) {
  const project = projectAt(dir ?? process.cwd());
  if (present(project.dir)) throw new Refused(`${project.dir} already exists; nothing was changed`, 'change modules with ldgr module on|off <id>');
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
    if (claude.merged) console.log(`  ${SETTINGS} (${claude.existed ? 'one guard hook added; every existing entry kept' : 'one guard hook'})`);
  }
  console.log(on.length ? 'Modules on:' : 'Modules on: none (the core only)');
  for (const m of on) console.log(`  ${m.id.padEnd(10)} because ${m.because}`);
  if (answers.runs.includes('paid-models')) console.log(`Spending limit: ${answers.budget == null ? 'none' : `$${answers.budget}`}`);
  if (given.claude !== undefined && !ctx.hasClaude) console.log('No .claude/ folder here, so the skill and guard were skipped.');
  if (given.budget !== undefined && !answers.runs.includes('paid-models')) console.log('The spending limit was not used: it applies when what runs includes paid-models.');
  if (dryRun) return { answers, modules: ids, written: false };

  const at = relative(process.cwd(), project.root);
  const flag = at ? ` --project ${shellQuote(project.root)}` : '';
  mkdirSync(project.root, { recursive: true });
  const draftName = createLedger(project, config, seeds, 'ldgr init');
  try {
    if (agents && !hasAgents) writeFileSync(agentsFile, agentsText(), { flag: 'wx' });
    if (agents && hasAgents) console.log(`Add this line to your ${AGENTS}, so agents find the ledger:\n  ${POINTER}`);
    if (claude) for (const line of writeClaude(project.root, claude)) console.log(line);
  } catch (e) {
    throw new Refused(`the ledger is set up, but not every other file was written: ${e.message}`, `repair that, then run ldgr claude on${flag}`);
  }

  const next = [
    ...(draftName ? [`ldgr release ${draftName} --by owner${flag}    # after filling in .ledger/contract/${draftName}/`] : []),
    ...(ids.map(moduleById).some((m) => m.verbs?.goal) ? [`ldgr goal "what must be true" --measure "what is counted" --target "0 of 200"${flag}`] : []),
    `ldgr task "First piece of work" --accept "what must be true" --step "build it" --step "prove it"${flag}`,
    ...(ids.map(moduleById).some((m) => m.verbs?.go) ? [`ldgr go${flag}`] : [`ldgr ready${flag}`]),
    `ldgr serve${flag}`,
  ].slice(0, 3);
  console.log('\nNext:');
  for (const n of next) console.log(`  ${n}`);
  console.log(`(If "ldgr" is not found: mkdir -p ~/.local/bin && ln -s ${shellQuote(join(KIT, 'bin', 'ldgr.mjs'))} ~/.local/bin/ldgr)`);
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
    const ids = MODULES.map((x) => x.id).filter((x) => (x === id ? on : config.modules.includes(x)));
    const changes = { modules: ids, ...(amount === undefined ? {} : { budget: amount }) };
    const opening = on ? m.opening?.({ ...config, ...changes }) ?? {} : {};
    const r = commit(changes, { kind: 'decision', who, text: `module ${id} ${state}${amount === undefined ? '' : `, budget ${amount}`}`, ...opening,
      evidence: [{ type: 'config', ref: `modules=${ids.join(',') || 'none'}` }] });
    const out = [`${id} is ${state} (recorded as ${r.lines[0].decision})`];
    const name = on ? draftFor(project, m.seeds, st.releases) : null;
    if (name) out.push(`fill in .ledger/contract/${name}/, then: ldgr release ${name} --by owner`);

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
    return out;
  }, { who });
}
