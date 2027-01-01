// What agents are told: AGENTS.md for any of them, and for Claude Code a short skill, a guard and the hooks a module reports through,
// merged into its settings without disturbing anything already there.
import { accessSync, constants, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { TEMPLATE } from './assets.mjs';
import { LIMITS, RUN } from './engine.mjs';
import { few, shortOf } from './flow.mjs';
import { MODULES, Refused, ignoreKept, isObject, linkTarget, reconfigure, shellQuote, writeAtomic, programOf } from './store.mjs';

export const SKILL = '.claude/skills/ldgr/SKILL.md';
export const GUARD = '.claude/skills/ldgr/guard.mjs';
export const SETTINGS = '.claude/settings.json';
export const GUARD_COMMAND = `node "$CLAUDE_PROJECT_DIR/${GUARD}"`;
export const GUARD_MATCHER = 'Bash|Edit|Write|MultiEdit|NotebookEdit';
export const sha = (text) => createHash('sha256').update(text).digest('hex');
/** Files an earlier kit wrote without recording them: unchanged, they are the kit's to bring up to date. */
const SHIPPED = { guard: ['0f5bce447a81670df79d3e10bacd9aae2a26bb4fb60476907c4a325aa9d496be', 'c047487c538f72e04cef5ac3581f14afe1cfe174f7125e21a463f96ba10219ad', 'b8c325d61723f9c068d09ab22792d60b8845a9038cda0b282d59c8f734d5f282'] };
export const readText = (file) => (existsSync(file) ? readFileSync(file, 'utf8') : null);

/** How to write a line worth reading. The same words go to every agent, whichever file it reads. */
const WRITING = `- One fact per line, at most ${LIMITS.text} characters. Put detail in a named file.
- Write only what changes what the next agent does, never what git shows.
- Use your own name; work your own task.`;

/** Which `go` is whose. Said only where there is a `go`. */
const LEVELS = '`go` shows where things stand: `ldgr go --who <you>` for your own work, `ldgr go` to lead, `ldgr go all` or `ldgr go W1` to plan. Its first line says whether it is safe to clear.';

/** The way of working, in the same words for every agent. */
const WORKING = `- A choice that touches a goal, the stack or another package's files, or unclear pass rule? Start, then \`block\` with the question. Any other choice: one \`note\`.
- Before you stop: \`note\` what is done and next. What was never written cannot be listed.
- A fail? Change the idea, not the pass rule.
- Checking? In a new file here, run cases the author did not use. Fail a proof that misses the question.
- Paid? Record its cost, or say unknown.`;

/** Said only where `start` takes `--eta` from a module that is on. */
const working = (ids) => (MODULES.some((m) => ids.includes(m.id) && m.extend?.start?.flags?.includes('--eta')) ? `${WORKING}\n- Say how long it should take at the start (\`--eta +45m\`); move it.` : WORKING);

export const AGENTS = 'AGENTS.md';
/** The project's own files that agents read. */
export const DOCS = [AGENTS, 'CLAUDE.md'];
export { RUN };
/** The one line that installs the program, said wherever it may be missing. */
export const INSTALL = 'git clone https://github.com/mvp-scale/ldgr && node ldgr/dist/ldgr.mjs install';

/** What a project's files say of the program: the command, the ledger's folder, and what to do where the program is not there. The
 *  same words on every computer, since these files are committed: no home is written into them. The default is a new project's. */
const written = ({ copy, folder } = { copy: null, folder: '.ldgr/' }) => ({ folder, ...(copy ? { run: `\`node ${copy}\``, missing: '' }
  : { run: '`node ~/.ldgr/ldgr.mjs` (with `LDGR_HOME` set: `node "$LDGR_HOME/ldgr.mjs"`)', missing: ` Not installed? A person runs, in a terminal: \`${INSTALL}\`` }) });

export const pointer = (program) => {
  const { run, missing } = written(program);
  return `This project keeps its work in a ledger. Where you read \`ldgr\`, run ${run} from the project folder. Always start with \`ldgr go --who <your name>\` (or \`ldgr ready\`, if that is not there).${missing}`;
};
/** The line offered for an AGENTS.md of the project's own, in a project that holds no program. */
export const POINTER = pointer();
const neverEdit = (folder) => `Never edit \`${folder}/ledger.jsonl\` or a released contract. \`refused:\` means nothing was written: read the fix. \`warned:\` means it was.`;
/** What an agent that reads AGENTS.md is told. It names no module, so switching one never makes it wrong. */
export const agentsText = (ids) => `# Working in this project

${POINTER}

${LEVELS} Pick a line it prints, then do what \`next:\` says.

One agent finishes every step, then another grades it.

## How to work
${working(ids)}

## What to write
${WRITING}

${neverEdit('.ldgr')}
`;

/** Each whole line that names .ledger/ and that some build wrote into AGENTS.md, or offered for it, beside the line written now: the
 *  pointer, however it ended, and what never to edit. Any other line is a person's. */
const RELEASED = new Map([
  ...['Always start with `ldgr go --who <your name>` (or `ldgr ready`, if that is not there).', 'Always start with `ldgr go` (or `ldgr ready`, if that is not there).',
    'Start with `ldgr go` (or `ldgr ready`); `ldgr help` shows the few commands you need.', 'Start with `ldgr go` (or `ldgr ready`); `ldgr help` lists every verb.']
    .map((end) => [`This project keeps its work in a ledger. Where you read \`ldgr\`, run \`node .ledger/ldgr.mjs\` from the project folder. ${end}`, POINTER]),
  [neverEdit('.ledger'), neverEdit('.ldgr')],
]);
/** A text with those lines made new and every other byte as it was, line ends and a byte order mark too; and how many there were. */
export function newLines(text) {
  let n = 0;
  const lines = text.split('\n').map((line, i) => {
    const [, mark = '', words, end] = (i ? /^()(.*?)(\r?)$/s : /^(\uFEFF|\xEF\xBB\xBF)?(.*?)(\r?)$/s).exec(line);
    if (!RELEASED.has(words)) return line;
    n++;
    return `${mark}${RELEASED.get(words)}${end}`;
  });
  return { text: lines.join('\n'), n };
}

/** The skill an agent reads: only the verbs of the modules that are on. */
export function skillText(ids, program) {
  const { run, folder, missing } = written(program);
  const on = MODULES.filter((m) => ids.includes(m.id));
  // An unsaid verb is the lead's or the owner's to type, so agents are not told of it.
  const added = on.flatMap((m) => Object.entries(m.verbs ?? {}).filter(([, v]) => !v.unsaid).map(([name]) => name));
  const flow = few((v) => added.includes(v) || !MODULES.some((m) => m.verbs && Object.hasOwn(m.verbs, v))).filter((f) => f.id !== 'Setup');
  const shownVerbs = new Set(flow.flatMap((f) => f.verbs));
  const rest = added.filter((v) => !shownVerbs.has(v));
  return `---
name: ldgr
description: Record and read this project's work in its ledger (${folder}). Use at the start of a session, and whenever work is planned, started, finished or judged.
---
# Ledger

Where you read \`ldgr\`, run ${run} from the project folder. Write the ledger only with it. Never edit \`${folder}ledger.jsonl\` or a released contract version.${missing}

## Learn, Do, Grade, Repeat
\`\`\`
${flow.map((f) => [`# ${f.head}: ${f.say}`, ...f.verbs.map((v) => `ldgr ${shortOf(v)[0]}`)].join('\n')).join('\n')}
\`\`\`
After each command the tool prints what comes next.
${added.includes('go') ? `\n${LEVELS}\n` : ''}${rest.length ? `
Also on in this project, for when the work calls for it: ${rest.map((v) => `\`${v}\``).join(', ')}. \`ldgr help all\` shows how to type them.
` : ''}
## How to work
${working(ids)}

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

function withHook(text, event, entry) {
  const root = scanJson(text);
  const hooks = root.entries.get('hooks');
  if (!hooks) return insert(text, root, '"hooks": ', { [event]: [entry] });
  const list = hooks.entries.get(event);
  return list ? insert(text, list, '', entry) : insert(text, hooks, `${JSON.stringify(event)}: `, [entry]);
}

/** A module's hook as this project's settings hold it. It ends well whatever the tool says, so it never stops the agent's own work.
 *  With no program installed it ends with 1 and the line that installs: the person sees it, and the work goes on. */
const reportHook = (h, copy) => {
  const report = (file) => `node ${file} ${h.run} --project "$CLAUDE_PROJECT_DIR" || true`;
  if (copy) return report(`"$CLAUDE_PROJECT_DIR/${copy}"`);
  return `L="\${LDGR_HOME:-$HOME/.ldgr}/ldgr.mjs"; [ -f "$L" ] || { echo "LDGR is not installed. Once, in your own terminal: ${INSTALL}" >&2; exit 1; }; ${report('"$L"')}`;
};
/** The hooks these modules need in Claude Code's settings. */
const hooksOf = (modules) => modules.flatMap((m) => m.agentHooks?.('claude-code') ?? []);
/** The copies of the program the kit has written hooks for, by the name of the folder that held them. */
const COPIES = ['.ledger/ldgr.mjs', '.ldgr/ldgr.mjs'];
/** Every hook the settings should hold: each module's that is on, then the guard. A report hook counts as there in any of the kit's
 *  forms that runs something, so a project half way through a move never gets a second set. */
const wanted = (root, ids, program) => [...hooksOf(MODULES.filter((m) => ids.includes(m.id))).map((h) => {
  const command = reportHook(h, program?.copy);
  const held = COPIES.filter((copy) => existsSync(join(root, copy)));
  return { event: h.event, matcher: h.matcher, command, forms: [command, reportHook(h, null), ...held.map((copy) => reportHook(h, copy))] };
}), { event: 'PreToolUse', matcher: GUARD_MATCHER, command: GUARD_COMMAND, forms: [GUARD_COMMAND] }];

/** Each report hook as it runs a project's own copy, beside the one that runs the installed program. */
export const movedHooks = () => hooksOf(MODULES).flatMap((h) => COPIES.map((copy) => [reportHook(h, copy), reportHook(h, null)]));
/** The kit's own files: what each is recorded as, where it is, and what it holds now. */
export const kitFiles = (ids, program) => [['guard', GUARD, TEMPLATE.read('claude/guard.mjs')], ['skill', SKILL, skillText(ids, program)]];
/** Whether a file is still as some kit wrote it, so it is the kit's to replace. */
export const isKits = (key, current, recorded) => sha(current) === recorded[key] || Boolean(SHIPPED[key]?.includes(sha(current)));

/** Refuses a place that cannot be written, before anything anywhere has been. */
export function mustBeWritable(root, rel) {
  const refuse = (why) => { throw new Refused(`${rel} ${why}; nothing was written`, `make ${shellQuote(join(root, rel))} writable, then run the command again`); };
  const file = linkTarget(join(root, rel));
  let found = null;
  try { found = statSync(file); } catch (e) { if (!['ENOENT', 'ENOTDIR'].includes(e.code)) refuse(`cannot be reached (${e.code})`); }
  let dir = dirname(file);
  while (!existsSync(dir) && dir !== dirname(dir)) dir = dirname(dir);
  try {
    if (found?.isDirectory() && rel !== '.ldgr') refuse('is a folder, not a file');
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
 * `program` is what programOf says of the project; a new one is not yet there to ask.
 */
export function planClaude(root, ids, recorded = {}, program) {
  for (const rel of [GUARD, SKILL, SETTINGS]) mustBeWritable(root, rel);
  const old = readText(join(root, SETTINGS));
  const refuse = (why) => { throw new Refused(`${SETTINGS} ${why}; nothing was written`, 'repair the file, or answer no to the Claude Code question'); };
  let settings = {};
  if (old !== null && old.trim()) {
    try { settings = JSON.parse(old); } catch (e) { refuse(`is not valid JSON (${e.message.split('\n')[0]})`); }
  }
  if (!isObject(settings) || (settings.hooks !== undefined && !isObject(settings.hooks))) refuse('does not hold settings as an object');
  // Each hook that is missing is put in one at a time, so every other byte stays.
  const missing = [];
  for (const h of wanted(root, ids, program)) {
    const list = settings.hooks?.[h.event];
    if (list !== undefined && !Array.isArray(list)) refuse(`has a ${h.event} that is not a list`);
    if (!(list ?? []).some((g) => Array.isArray(g?.hooks) && g.hooks.some((x) => h.forms.includes(x?.command)))) missing.push(h);
  }
  let merged = null;
  if (missing.length) {
    const entry = (h) => ({ ...(h.matcher ? { matcher: h.matcher } : {}), hooks: [{ type: 'command', command: h.command }] });
    const expected = structuredClone(settings);
    for (const h of missing) ((expected.hooks ??= {})[h.event] ??= []).push(entry(h));
    merged = old?.trim() ? missing.reduce((text, h) => withHook(text, h.event, entry(h)), old) : `${JSON.stringify(expected, null, 2)}\n`;
    // Proof before writing: the new text holds what the old one held, plus our entries, and nothing else differs.
    if (JSON.stringify(JSON.parse(merged)) !== JSON.stringify(expected)) refuse('cannot be changed in one place without altering something else; add the hooks by hand');
  }
  const added = missing.length === 1 && missing[0].command === GUARD_COMMAND ? 'one guard hook' : `${missing.length} hooks`;
  const files = kitFiles(ids, program).map(([key, path, text]) => {
    const current = readText(join(root, path));
    const write = current === null || (current !== text && isKits(key, current, recorded));
    return { key, path, text, current, write };
  });
  const record = { ...recorded };
  for (const f of files) if (f.write || f.current === f.text) record[f.key] = sha(f.text);
  return { files, merged, added, existed: old !== null, record };
}

/** Writes through links and keeps each file's permissions. */
export function writeClaude(root, plan) {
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
    out.push(`${plan.existed ? `added ${plan.added} to` : 'wrote'} ${SETTINGS}`);
  }
  return out;
}

/** Adds the skill and guard to a project that already has a ledger, or brings the kit's own copies up to date. */
export function claudeOn(project) {
  return reconfigure(project, ({ config, commit }) => {
    const plan = planClaude(project.root, config.modules, config.claude ?? {}, programOf(project));
    const out = writeClaude(project.root, plan);
    ignoreKept(project);
    commit({ claude: plan.record });
    return out.length ? out : ['the skill and guard are already in place'];
  });
}
