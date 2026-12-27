// What agents are told: AGENTS.md for any of them, and for Claude Code a short skill and a guard, merged into its settings without
// disturbing anything already there.
import { accessSync, constants, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { TEMPLATE } from './assets.mjs';
import { LIMITS } from './engine.mjs';
import { few, shortOf } from './flow.mjs';
import { MODULES, Refused, isObject, linkTarget, reconfigure, shellQuote, writeAtomic } from './store.mjs';

export const SKILL = '.claude/skills/ldgr/SKILL.md';
const GUARD = '.claude/skills/ldgr/guard.mjs';
export const SETTINGS = '.claude/settings.json';
export const GUARD_COMMAND = `node "$CLAUDE_PROJECT_DIR/${GUARD}"`;
export const GUARD_MATCHER = 'Bash|Edit|Write|MultiEdit|NotebookEdit';
export const sha = (text) => createHash('sha256').update(text).digest('hex');
/** Files an earlier kit wrote without recording them: unchanged, they are the kit's to bring up to date. */
const SHIPPED = { guard: ['0f5bce447a81670df79d3e10bacd9aae2a26bb4fb60476907c4a325aa9d496be'] };
export const readText = (file) => (existsSync(file) ? readFileSync(file, 'utf8') : null);

/** How to write a line worth reading. The same words go to every agent, whichever file it reads. */
const WRITING = `- One fact per line, at most ${LIMITS.text} characters; longer is refused. Put detail in a file and name it.
- Write what changes what the next agent does. Skip progress reports, pasted output and anything git already shows.
- About one task: \`note\`, at most ${LIMITS.notes} each. True beyond it: \`lesson\`.
- Several agents may write at once; the tool queues them. Each uses its own name in \`--who\` (or LDGR_WHO), and works its own task.`;

/** The way of working, in the same words for every agent. */
const WORKING = `- No clear way to tell if it passed? Do not guess: start the task, then \`block\` it with the question.
- Look at what failed before trying again, and change the idea, not the pass rule.
- "It cannot be done" needs evidence too: say what you tried and where each try fell short.
- Checking? Run it yourself on cases the author did not use. Fail it if the proof does not answer the question.
- Paid work: record what it cost. If you do not know, say so; never write 0.`;

export const AGENTS = 'AGENTS.md';
/** How the tool is run inside a project. Everything else says `ldgr` for short. */
export const RUN = 'node .ledger/ldgr.mjs';
export const POINTER = `This project keeps its work in a ledger. Where you read \`ldgr\`, run \`${RUN}\` from the project folder. Start with \`ldgr go\` (or \`ldgr ready\`); \`ldgr help\` shows the few commands you need.`;
/** What an agent that reads AGENTS.md is told. It names no module, so switching one never makes it wrong. */
export const agentsText = () => `# Working in this project

${POINTER}

LDGR is the way of working: Learn, Do, Grade, Repeat. Each command prints what comes next.

- **Plan** new work, or a goal to reach: \`ldgr task "title" --accept "what must be true, with its number"\`. It must wait for other work? Add \`--needs T1\`.
- **Learn** where things stand: \`ldgr go\`. Before you touch a task, also one you take over: \`ldgr brief T1\`. To show the owner: \`ldgr serve\`.
- **Do**: before the work, \`ldgr start T1 --who <you>\`. After it, when it works, \`ldgr done T1 --who <you> --evidence test:<file>\`.
- Only the owner can answer? \`ldgr block T1 "the exact question" --who <you>\`; with the answer, \`start\` it again. Stopping part way? \`ldgr note T1 "what is done, what is next" --who <you>\`.
- **Grade** work that is not yours: \`ldgr verdict T1 --result pass|fail --who <you> --evidence test:<file>\`. Nobody else to grade yours? Tell the owner; there is nothing to type.
- **Repeat** after a fail: first \`ldgr postmortem T1 --cause skill|tool|task-definition|other --resolution retry --who <you> --evidence test:<file> "why it failed"\`.
- The next agent should know: \`ldgr lesson "one sentence" --pattern <tag> --who <you>\`.

## How to work
${WORKING}

## What to write
${WRITING}

Never edit \`.ledger/ledger.jsonl\` or a released contract. \`refused:\` means nothing was written: read the fix. \`warned:\` means it was.
`;

/** The skill an agent reads: only the verbs of the modules that are on. */
export function skillText(ids) {
  const on = MODULES.filter((m) => ids.includes(m.id));
  const added = on.flatMap((m) => Object.keys(m.verbs ?? {}));
  const flow = few((v) => added.includes(v) || !MODULES.some((m) => m.verbs && Object.hasOwn(m.verbs, v))).filter((f) => f.id !== 'Setup');
  const shownVerbs = new Set(flow.flatMap((f) => f.verbs));
  const rest = added.filter((v) => !shownVerbs.has(v));
  return `---
name: ldgr
description: Record and read this project's work in its ledger (.ledger/). Use at the start of a session, and whenever work is planned, started, finished or judged.
---
# Ledger

Where you read \`ldgr\`, run \`${RUN}\` from the project folder. Write the ledger only with it. Never edit \`.ledger/ledger.jsonl\` or a released contract version.

## Learn, Do, Grade, Repeat
\`\`\`
${flow.map((f) => [`# ${f.head}: ${f.say}`, ...f.verbs.map((v) => `ldgr ${shortOf(v)[0]}`)].join('\n')).join('\n')}
\`\`\`
After each command the tool prints what comes next.
${rest.length ? `
Also on in this project, for when the work calls for it: ${rest.map((v) => `\`${v}\``).join(', ')}. \`ldgr help all\` shows how to type them.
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
export function mustBeWritable(root, rel) {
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
  const files = [['guard', GUARD, TEMPLATE.read('claude/guard.mjs')], ['skill', SKILL, skillText(ids)]].map(([key, path, text]) => {
    const current = readText(join(root, path));
    const write = current === null || (current !== text && (sha(current) === recorded[key] || Boolean(SHIPPED[key]?.includes(sha(current)))));
    return { key, path, text, current, write };
  });
  const record = { ...recorded };
  for (const f of files) if (f.write || f.current === f.text) record[f.key] = sha(f.text);
  return { files, merged, existed: old !== null, record };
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
