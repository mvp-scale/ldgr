#!/usr/bin/env node
// Claude Code PreToolUse guard: the ledger is written only by the ldgr tool, and a released contract version is never edited.
// Exit 2 blocks the call and shows the reason. It stops accidents, not a determined writer: code run by an interpreter is not read.
// The hash chain, head pin and release records are what detect tampering.
//
// Protected: a .ledger/ folder and everything in it, and the same of a .ldgr/ that holds a ledger, itself or one folder down (.ldgr/v0/). The
// home, a .ldgr/ with only the program, is not. Writable by hand: config.yaml and contract versions not yet released (but neither release.yaml). Reading is always allowed, and so is copying the ledger somewhere else.
import { existsSync, readFileSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';

// ---------- which paths ----------

const LEDGER_FILES = ['ledger.jsonl', 'ledger.jsonl.head', 'config.yaml'];
/** A folder that holds a ledger: its own files, the ones a ledger keeps. */
const holds = (dir) => LEDGER_FILES.some((f) => existsSync(join(dir, f)));
/** A .ldgr/ folder that holds a ledger, itself or in a folder inside it (.ldgr/v0/). The home (~/.ldgr/) holds only programs. */
const dotLdgrHolds = (dir) => {
  if (holds(dir)) return true;
  try { return readdirSync(dir, { withFileTypes: true }).some((e) => e.isDirectory() && holds(join(dir, e.name))); } catch { return false; }
};
/** Removing or moving a folder that holds a ledger takes the ledger with it. */
const holdsInside = (path) => existsSync(join(path, '.ledger')) || dotLdgrHolds(join(path, '.ldgr')) || (basename(path) === '.ldgr' && dotLdgrHolds(path));

const isDir = (path) => { try { return statSync(path).isDirectory(); } catch { return false; } };
const inside = (path) => { try { return readdirSync(path); } catch { return []; } };
/** Whether a copy that comes to stand at `at` replaces a ledger. A .ldgr/ that keeps its ledger one folder down is looked into. */
function landsOn(from, at) {
  if (isProtected(at, false)) return true;
  return basename(at) === '.ldgr' && dotLdgrHolds(at) && (!isDir(from) || inside(from).some((name) => landsOn(join(from, name), join(at, name))));
}
/** Whether copying `from` to `to` replaces a ledger; `whole` copies what is in the folder, and not the folder itself. */
const replaces = (from, to, whole) => (whole ? ['.ledger', '.ldgr', ...inside(from)].some((name) => (inside(from).includes(name) || !isDir(from)) && landsOn(join(from, name), join(to, name))) : landsOn(from, isDir(to) ? join(to, basename(from)) : to));

function judge(path, destructive) {
  const parts = path.replaceAll('\\', '/').split('/');
  // The ledger's folder is the last .ledger, or the last .ldgr that holds a ledger (itself, or the folder under it that does).
  let holder = -1;
  for (let i = parts.length - 1; i >= 0 && holder < 0; i--) {
    if (parts[i] === '.ledger') holder = i;
    else if (parts[i] === '.ldgr') {
      if (holds(parts.slice(0, i + 1).join('/'))) holder = i;
      else if (i + 1 < parts.length && holds(parts.slice(0, i + 2).join('/'))) holder = i + 1;
    }
  }
  if (holder < 0) return destructive && holdsInside(path);
  const folder = parts.slice(0, holder + 1).join('/');
  const rest = parts.slice(holder + 1).filter(Boolean);
  if (rest[0] === 'contract' && /^v\d+\.\d+$/.test(rest[1] ?? '')) return rest.includes('release.yaml') || existsSync(join(folder, 'contract', rest[1], 'release.yaml'));
  if (rest.length === 1 && rest[0] === 'config.yaml') return destructive;
  return true;
}

/** Judged as written and as the links lead. */
function isProtected(path, destructive) {
  if (judge(path, destructive)) return true;
  let head = path;
  const tail = [];
  while (!existsSync(head) && head !== dirname(head)) { tail.unshift(basename(head)); head = dirname(head); }
  try { return judge(join(realpathSync(head), ...tail), destructive); } catch { return false; }
}

const braces = (word) => {
  const m = /^(.*?)\{([^{}]*,[^{}]*)\}(.*)$/.exec(word);
  return m ? m[2].split(',').slice(0, 32).flatMap((x) => braces(m[1] + x + m[3])) : [word];
};

/** What a shell would make of a path argument: braces, ~ and globs, from the folder the command runs in. */
function paths(word, dir) {
  return braces(word).flatMap((w) => {
    const full = resolve(dir, w.replace(/^~(?=\/|$)/, homedir()));
    if (!/[*?[]/.test(full)) return [full];
    let found = [''];
    for (const segment of full.split('/').slice(1)) {
      if (!/[*?[]/.test(segment)) { found = found.map((f) => `${f}/${segment}`); continue; }
      const re = new RegExp(`^${segment.replace(/[.+^${}()|\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')}$`);
      found = found.flatMap((f) => {
        try { return readdirSync(f || '/').filter((n) => re.test(n) && (segment.startsWith('.') || !n.startsWith('.'))).map((n) => `${f}/${n}`); } catch { return []; }
      }).slice(0, 500);
    }
    return found.length ? found : [full];
  });
}

// ---------- the shell, as far as it matters here ----------

/** Reads a script into simple commands: their words and redirections, heredoc bodies, and any command substitutions. */
function parse(src) {
  const commands = [];
  const inner = [];
  let command = { words: [], writes: [], bodies: [] };
  let word = null, redirect = null, i = 0;
  const waiting = [];
  const add = (s) => { word = (word ?? '') + s; };
  const push = () => {
    if (word === null) return;
    if (redirect === '<<<') command.bodies.push(word);
    else if (redirect && redirect !== '<' && !(redirect.endsWith('&') && /^(\d+|-)$/.test(word))) command.writes.push(word);
    else if (!redirect) command.words.push(word);
    redirect = null;
    word = null;
  };
  const end = () => {
    push();
    if (command.words.length || command.writes.length) commands.push(command);
    command = { words: [], writes: [], bodies: [] };
  };
  /** The text inside $( ... ) or ( ... ) starting at `from`, stepping over quotes and heredocs; returns it and where it ends. */
  const group = (from) => {
    let depth = 0, j = from;
    const docs = [];
    for (; j < src.length; j++) {
      const c = src[j];
      if (c === '\\') j++;
      else if (c === "'") { const k = src.indexOf("'", j + 1); j = k < 0 ? src.length : k; }
      else if (c === '"') { for (j++; j < src.length && src[j] !== '"'; j++) if (src[j] === '\\') j++; }
      else if (c === '<' && src[j + 1] === '<' && src[j + 2] !== '<') {
        const m = /^<<-?[ \t]*(['"]?)([^\s'";&|<>()]+)\1/.exec(src.slice(j));
        if (m) { docs.push(m[2]); j += m[0].length - 1; }
      } else if (c === '\n' && docs.length) {
        while (docs.length) {
          const delim = docs.shift();
          let k = j + 1;
          for (;;) {
            const stop = src.indexOf('\n', k);
            const line = src.slice(k, stop < 0 ? src.length : stop);
            k = stop < 0 ? src.length : stop + 1;
            if (line.trim() === delim || stop < 0) break;
          }
          j = k - 1;
        }
      } else if (c === '(') depth++;
      else if (c === ')' && --depth === 0) break;
    }
    return [src.slice(from + 1, j), j + 1];
  };
  const substitution = () => {
    if (src[i] === '$' && src[i + 1] === '(') { const [text, next] = group(i + 1); inner.push(text); add('$()'); i = next; return true; }
    if (src[i] === '`') { const k = src.indexOf('`', i + 1); const stop = k < 0 ? src.length : k; inner.push(src.slice(i + 1, stop)); add('$()'); i = stop + 1; return true; }
    return false;
  };
  while (i < src.length) {
    const c = src[i];
    if (c === '\\') { if (src[i + 1] !== '\n') add(src[i + 1] ?? ''); i += 2; }
    else if (c === "'") { const k = src.indexOf("'", i + 1); const stop = k < 0 ? src.length : k; add(src.slice(i + 1, stop)); i = stop + 1; }
    else if (c === '"') {
      add('');
      for (i++; i < src.length && src[i] !== '"';) {
        if (src[i] === '\\' && '"\\$`\n'.includes(src[i + 1])) { add(src[i + 1] === '\n' ? '' : src[i + 1]); i += 2; }
        else if (!substitution()) add(src[i++]);
      }
      i++;
    } else if (substitution()) continue;
    else if (c === '#' && word === null) { while (i < src.length && src[i] !== '\n') i++; }
    else if (c === '\n') {
      end();
      i++;
      while (waiting.length) {
        const { delim, owner } = waiting.shift();
        const body = [];
        while (i < src.length) {
          const stop = src.indexOf('\n', i);
          const line = src.slice(i, stop < 0 ? src.length : stop);
          i = stop < 0 ? src.length : stop + 1;
          if (line.trim() === delim) break;
          body.push(line);
        }
        owner.bodies.push(body.join('\n'));
      }
    } else if (c === ' ' || c === '\t' || c === '\r') { push(); i++; }
    else if (c === '<' && src[i + 1] === '<' && src[i + 2] !== '<') {
      push();
      const m = /^<<-?[ \t]*(['"]?)([^\s'";&|<>()]+)\1/.exec(src.slice(i));
      if (m) waiting.push({ delim: m[2], owner: command });
      i += m ? m[0].length : 2;
    } else if (c === '<' || c === '>' || (c === '&' && src[i + 1] === '>')) {
      if (/^\d+$/.test(word ?? '')) word = null;
      push();
      const op = /^(<<<|&>>|&>|>>|>\||>&|<>|<&|<|>)/.exec(src.slice(i))[0];
      redirect = op === '<&' ? '<' : op;
      i += op.length;
    } else if (';|&()'.includes(c)) { end(); i++; }
    else { add(c); i++; }
  }
  end();
  return { commands, inner };
}

// ---------- which commands write ----------

const SHELLS = new Set(['sh', 'bash', 'zsh', 'dash', 'ksh']);
const WRAPPERS = new Set(['sudo', 'doas', 'env', 'command', 'builtin', 'exec', 'nohup', 'nice', 'ionice', 'time', 'timeout', 'stdbuf', 'setsid', 'xargs']);
const KEYWORDS = new Set(['{', '}', '!', 'if', 'then', 'else', 'elif', 'while', 'until', 'do']);

/** The program and its arguments, past shell keywords, settings and programs that only run another. */
function program(words) {
  let w = [...words];
  for (;;) {
    while (w.length && (KEYWORDS.has(w[0]) || /^[A-Za-z_]\w*\+?=/.test(w[0]))) w.shift();
    const name = basename(w[0] ?? '');
    if (!WRAPPERS.has(name)) return [name, w.slice(1)];
    w.shift();
    while (w.length && (w[0].startsWith('-') || /^[A-Za-z_]\w*=/.test(w[0]) || (name === 'timeout' && /^\d+(\.\d+)?[smhd]?$/.test(w[0])))) {
      const flag = w.shift();
      if ((name === 'sudo' && /^-[ugpC]$/.test(flag)) || (name === 'nice' && flag === '-n')) w.shift();
    }
  }
}

const plain = (args) => {
  const stop = args.indexOf('--');
  return [...args.slice(0, stop < 0 ? args.length : stop).filter((a) => !a.startsWith('-')), ...(stop < 0 ? [] : args.slice(stop + 1))];
};
const has = (args, letter, long) => args.some((a) => (a.startsWith('--') ? long && a.split('=')[0] === long : new RegExp(`^-[A-Za-z]*${letter}`).test(a)));
const target = (args) => {
  const t = args.findIndex((a) => a === '-t' || a === '--target-directory');
  const eq = args.find((a) => a.startsWith('--target-directory='));
  return t >= 0 ? args[t + 1] : eq ? eq.slice(eq.indexOf('=') + 1) : plain(args).at(-1);
};

const ledgerAbove = (dir) => { for (let d = dir; ; d = dirname(d)) { if (holdsInside(d)) return true; if (d === dirname(d)) return false; } };

/** 'restore' for a git command that would roll the ledger back, true for one that would write it, else false. */
function git(args, cwd) {
  let dir = cwd;
  let i = 0;
  for (; i < args.length && args[i].startsWith('-'); i++) {
    if (args[i] === '-C') dir = resolve(dir, args[++i] ?? '.');
    else if (args[i] === '-c') i++;
  }
  const [verb, ...rest] = args.slice(i);
  const hits = (list) => list.some((a) => paths(a.replace(/^:\/:?/, ''), dir).some((p) => isProtected(p, true)));
  const stop = rest.indexOf('--');
  const named = stop >= 0 ? rest.slice(stop + 1) : plain(rest).filter((a) => a === '.' || a.startsWith(':/') || /[*?[]/.test(a) || existsSync(resolve(dir, a)));
  if (verb === 'rm' || verb === 'mv') return !rest.includes('--cached') && hits(plain(rest));
  if (verb === 'checkout' || verb === 'switch') {
    if ((has(rest, 'f', '--force') || rest.includes('--discard-changes')) && ledgerAbove(dir)) return 'restore';
    return verb === 'checkout' && !has(rest, 'b') && !has(rest, 'B') && hits(named) ? 'restore' : false;
  }
  if (verb === 'restore') return !((has(rest, 'S', '--staged')) && !has(rest, 'W', '--worktree')) && hits(plain(rest)) ? 'restore' : false;
  if (verb === 'reset') return ['--hard', '--merge', '--keep'].some((f) => rest.includes(f)) && ledgerAbove(dir) ? 'restore' : false;
  if (verb === 'clean') {
    if (!has(rest, 'f', '--force') || has(rest, 'n', '--dry-run')) return false;
    if (plain(rest).length) return hits(plain(rest));
    return (has(rest, 'd') || has(rest, 'x') || has(rest, 'X')) && ledgerAbove(dir);
  }
  if (verb === 'stash') {
    const sub = rest.find((a) => !a.startsWith('-'));
    if (sub && !['push', 'save'].includes(sub)) return false;
    return (stop >= 0 ? hits(rest.slice(stop + 1)) : ledgerAbove(dir)) ? 'restore' : false;
  }
  return false;
}

/** Why a script would change the ledger or a released contract, or null. Follows cd, shells given a script, and substitutions. */
function writes(script, cwd, depth = 0) {
  if (depth > 6) return 'it is nested too deeply to read';
  const { commands, inner } = parse(script);
  for (const s of inner) { const why = writes(s, cwd, depth + 1); if (why) return why; }
  let dir = cwd;
  for (const command of commands) {
    const change = (list, destructive = false) => list.filter((a) => a !== undefined).flatMap((a) => paths(a, dir)).some((p) => isProtected(p, destructive));
    const no = 'this command would change the ledger or a released contract';
    if (change(command.writes)) return no;
    const [name, args] = program(command.words);
    if (name === 'cd' || name === 'pushd') {
      dir = paths(args.find((a) => !a.startsWith('-')) ?? '~', dir)[0];
      continue;
    }
    if (SHELLS.has(name) || name === 'eval') {
      const c = args.findIndex((a) => /^-[a-z]*c[a-z]*$/.test(a));
      const scripts = name === 'eval' ? [args.join(' ')] : c >= 0 ? [args[c + 1] ?? ''] : command.bodies;
      for (const s of scripts) { const why = writes(s, dir, depth + 1); if (why) return why; }
      continue;
    }
    let bad = false;
    if (['rm', 'rmdir', 'unlink', 'shred'].includes(name)) bad = change(plain(args), true);
    else if (name === 'mv') bad = change(plain(args).slice(0, -1), true) || change([target(args)]);
    else if (['cp', 'install', 'rsync', 'scp', 'ln'].includes(name)) {
      const to = target(args);
      // What is copied is judged by where it lands: on a ledger's folder it replaces the ledger.
      const from = plain(args).filter((a) => a !== to), whole = name === 'rsync' ? /\/\.?$/ : /\/\.$/;
      // -T and its long form copy the folder itself onto the other, as a trailing /. does; rsync has several ways to delete what it does not find.
      const onto = name === 'cp' && (args.includes('--no-target-directory') || args.some((a) => /^-[A-Za-z]*T/.test(a)));
      bad = change([to], args.some((a) => /^--del(ete(-[a-z]+)?)?$/.test(a))) || (to !== undefined && paths(to, dir).some((t) => from.some((a) => paths(a, dir).some((p) => (onto ? landsOn(p, t) : replaces(p, t, whole.test(a)))))));
    } else if (name === 'tee' || name === 'truncate') bad = change(plain(args));
    else if (name === 'chmod' || name === 'chown' || name === 'chgrp') {
      // Through a whole folder it reaches a ledger one folder down; the project's own folder is let through, as it always was.
      const whole = has(args, 'R', '--recursive') ? plain(args).slice(1).flatMap((a) => paths(a, dir)) : [];
      bad = change(plain(args).slice(1)) || whole.some((p) => basename(p) === '.ldgr' && dotLdgrHolds(p));
    }
    else if (name === 'dd') bad = change(args.filter((a) => a.startsWith('of=')).map((a) => a.slice(3)));
    else if (name === 'sed' || name === 'perl') {
      if (has(args, 'i', '--in-place')) {
        const scripted = args.some((a) => /^-[A-Za-z]*[ef]$/.test(a) || a.startsWith('--expression') || a.startsWith('--file'));
        bad = change(plain(args).slice(scripted ? 0 : 1));
      }
    } else if ((name === 'awk' || name === 'gawk') && args.includes('inplace')) bad = change(plain(args).slice(1));
    else if (name === 'find' && (args.includes('-delete') || args.some((a, i) => /^-(exec|ok)/.test(a) && /^(rm|mv|truncate|shred)$/.test(basename(args[i + 1] ?? ''))))) {
      const first = args.findIndex((a) => a.startsWith('-') || a === '!' || a === '(');
      const from = args.slice(0, first < 0 ? args.length : first);
      // Start folders as a shell would give them: ~, braces and globs.
      const starts = from.flatMap((a) => paths(a, dir));
      const inside = starts.filter((p) => isProtected(p, true) && p.split('/').some((x) => x === '.ledger' || x === '.ldgr'));
      const named = args.slice(from.length).some((a) => /ledger|\.ldgr|\*ldgr\b/.test(a)) && !args.includes('-prune');
      bad = change(inside, true) || (named && starts.some((p) => ledgerAbove(p)));
    } else if (name === 'git') {
      const kind = git(args, dir);
      if (kind === 'restore') return 'restoring from git would roll the ledger back. If that is what is wanted, a person runs it in their own terminal';
      bad = Boolean(kind);
    }
    if (bad) return no;
  }
  return null;
}

// ---------- what a person confirms ----------

/** Whether a script holds a command that changes the rules rather than does the work: a lock, the owner's yes to what it is built on, a pick
 *  filed outright. A pick a task proposes is graded by another agent instead. The nine an agent works with are never asked about.
 *  Read word by word, so what a sentence, a comment or a heredoc says is never taken for the command. */
function changesRules(script, depth = 0) {
  if (depth > 6) return true;
  const { commands, inner } = parse(script);
  return inner.some((x) => changesRules(x, depth + 1)) || commands.some(({ words, bodies }) => {
    const [name, args] = program(words), c = args.findIndex((a) => /^-[a-z]*c[a-z]*$/.test(a));
    if (name === 'eval') return changesRules(args.join(' '), depth + 1);
    if (SHELLS.has(name)) return (c >= 0 ? [args[c + 1] ?? ''] : bodies).some((x) => changesRules(x, depth + 1));
    const tool = (w) => /^ldgr(\.mjs)?$/.test(basename(w)), at = words.findIndex(tool);
    if (at < 0) return false;
    const [verb, ...rest] = words.slice(tool(words[at + 1] ?? '') ? at + 2 : at + 1), flag = (f) => rest.some((a) => a === f || a.startsWith(`${f}=`));
    if (verb === 'module') return ['on', 'off'].includes(rest[0]);
    if (verb === 'key') return true;
    if (verb === 'budget' || verb === 'exception') return rest.length > 0;
    return verb === 'release' || (verb === 'decision' && (flag('--lock') || flag('--approves') || (flag('--pick') && !flag('--from'))));
  });
}
const ask = (why) => { console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'ask', permissionDecisionReason: `ldgr guard: ${why}` } })); process.exit(0); };

// ---------- the hook ----------

const deny = (why) => {
  console.error(`ldgr guard: ${why}. Write through ldgr (ldgr help); a released contract changes only as a new version (ldgr draft). `
    + 'Restoring the ledger from version control is for a person to run, not an agent.');
  process.exit(2);
};

try {
  const input = JSON.parse(readFileSync(0, 'utf8'));
  const given = input.tool_input ?? {};
  const cwd = input.cwd ?? process.cwd();
  if (['Edit', 'Write', 'MultiEdit', 'NotebookEdit'].includes(input.tool_name)) {
    const path = given.file_path ?? given.notebook_path;
    if (path && isProtected(resolve(cwd, path), false)) deny(`${path} is not edited by hand`);
  } else if (input.tool_name === 'Bash') {
    const why = writes(String(given.command ?? ''), cwd);
    if (why) deny(why);
    if (changesRules(String(given.command ?? ''))) ask('this changes the rules of the project, not its work, so the owner decides');
  }
  process.exit(0);
} catch (e) {
  deny(`the tool call could not be read (${e.message})`);
}
