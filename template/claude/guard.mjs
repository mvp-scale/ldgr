#!/usr/bin/env node
// Claude Code PreToolUse guard: the ledger is written only by the ldgr tool, and a released contract version is never edited.
// Exit 2 blocks the call and shows the reason. It stops accidents, not a determined writer: code run by an interpreter is not read.
// The hash chain, head pin and release records are what detect tampering.
//
// Protected: a .ledger/ folder and everything in it, and the same of a .ldgr/ that holds a ledger, itself or one folder down (.ldgr/v0/). The
// home, a .ldgr/ with only the program, is not. Writable by hand: config.yaml and contract versions not yet released (but neither release.yaml), and the
// project's own plugins/ folder while it is plain (no link in it) and the command could make none. What takes a file of config.yaml or plugins/ away is not:
// rm, and mv out of plugins/. Reading is always allowed, and so is copying the ledger somewhere else.
// A path is read in one place (spell), whatever command names it, and no folder outside a ledger is walked: where the ledgers are is looked up.
import { existsSync, lstatSync, readFileSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';

// ---------- which paths ----------

const LEDGER_FILES = ['ledger.jsonl', 'ledger.jsonl.head', 'config.yaml'];
/** A folder that holds a ledger: its own files, the ones a ledger keeps. */
const holds = (dir) => LEDGER_FILES.some((f) => existsSync(join(dir, f)));
/** A .ldgr/ folder that holds a ledger, itself or in a folder inside it (.ldgr/v0/). The home (~/.ldgr/) holds only programs. */
const dotLdgrHolds = (dir) => {
  if (holds(dir)) return true;
  try { return readdirSync(dir, { withFileTypes: true }).some((e) => e.isDirectory() && holds(join(dir, e.name))); } catch { return false; }
};
const subfolders = (dir) => { try { return readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => join(dir, e.name)); } catch { return []; } };
/** Looked up once a call: a folder such as /tmp may hold many thousand others. */
const once = (fn, seen = new Map()) => (key) => (seen.has(key) ? seen : seen.set(key, fn(key))).get(key);
/** The ledger folders a folder has of its own: its .ledger/, or its .ldgr/ or one folder in that. */
const kept = once((dir) => {
  const old = join(dir, '.ledger'), now = join(dir, '.ldgr');
  return [...(existsSync(old) ? [old] : []), ...(!existsSync(now) ? [] : holds(now) ? [now] : subfolders(now).filter(holds))];
});
const oneBelow = once((dir) => subfolders(dir).flatMap(kept));
const real = (path) => { try { return realpathSync(path); } catch { return path; } };
/** The ledgers near a folder: above it, in it, and one folder below it. */
const near = once((dir) => {
  const found = [...oneBelow(dir)];
  for (let d = dir; ; d = dirname(d)) { found.push(...kept(d)); if (d === dirname(d)) break; }
  return [...new Set(found.flatMap((l) => [l, real(l)]))];
});
/** Where the session is: the folder the command is typed in, and the project's. */
const BASES = [process.env.CLAUDE_PROJECT_DIR].filter(Boolean);
/** The ledger folders that are a folder or are below it. Removing or moving it takes them with it. */
function below(path) {
  const under = path.endsWith('/') ? path : `${path}/`;
  const found = [...kept(dirname(path)), ...kept(path), ...oneBelow(path), ...BASES.flatMap(near)];
  return [...new Set(found)].filter((l) => l === path || l.startsWith(under));
}

const isDir = (path) => { try { return statSync(path).isDirectory(); } catch { return false; } };
const inside = (path) => { try { return readdirSync(path); } catch { return []; } };
/** Whether a copy that comes to stand at `at` replaces a ledger. A .ldgr/ that keeps its ledger one folder down is looked into. */
function landsOn(from, at) {
  if (isProtected(at, false)) return true;
  return basename(at) === '.ldgr' && dotLdgrHolds(at) && (!isDir(from) || inside(from).some((name) => landsOn(join(from, name), join(at, name))));
}
/** Whether copying `from` to `to` replaces a ledger; `whole` copies what is in the folder, and not the folder itself. */
const replaces = (from, to, whole) => (whole ? ['.ledger', '.ldgr', ...inside(from)].some((name) => (inside(from).includes(name) || !isDir(from)) && existsSync(join(to, name)) && landsOn(join(from, name), join(to, name))) : landsOn(from, isDir(to) ? join(to, basename(from)) : to));

/** Where a path is in a ledger's folder: that folder and the way on from it, or null. The folder is the last .ledger, or the last .ldgr
 *  that holds a ledger (itself, or the folder under it that does). */
function holderOf(path) {
  const parts = path.replaceAll('\\', '/').split('/');
  let holder = -1;
  for (let i = parts.length - 1; i >= 0 && holder < 0; i--) {
    if (parts[i] === '.ledger') holder = i;
    else if (parts[i] === '.ldgr') {
      if (holds(parts.slice(0, i + 1).join('/'))) holder = i;
      else if (i + 1 < parts.length && holds(parts.slice(0, i + 2).join('/'))) holder = i + 1;
    }
  }
  return holder < 0 ? null : { folder: parts.slice(0, holder + 1).join('/'), rest: parts.slice(holder + 1).filter(Boolean) };
}

// plugins/ is open only while it is plain: a link in it leads a write anywhere, so no kind of link is followed. When in doubt it is shut.

/** Whether a tree holds only folders, and files with one name, as far as it is looked at. What is not there is plain. */
function plainTree(path, left = { entries: 500 }) {
  let s;
  try { s = lstatSync(path); } catch (e) { return e.code === 'ENOENT'; }
  if (--left.entries < 0) return false;
  if (!s.isDirectory()) return s.isFile() && s.nlink === 1;
  try { return readdirSync(path).every((name) => plainTree(join(path, name), left)); } catch { return false; }
}
const plainPlugins = once((dir) => plainTree(dir));

/** What this one call has come to: whether it writes in plugins/, what puts that in doubt, and why plugins/ refused it. */
const call = { opened: false, doubt: null, why: null };
const LINKED = 'plugins/ holds a link (or more files than are looked at), so it is shut: a person takes the link out';
const TAKEN = 'a person takes a plugin out, not an agent';
const MIXED = 'this command could also make a link in plugins/, so write there with a command of its own';
const DOTS = 'a .. after plugins/ leaves the file in doubt, so name it without one';
const dotted = (path) => { if (/(^|\/)plugins\/(.*\/)?\.\.(\/|$)/.test(path)) call.doubt ??= DOTS; };

/** `destructive`: what takes a folder away, or a file's access, also guards a folder that holds a ledger, config.yaml and plugins/. */
function judge(path, destructive) {
  // A path that cannot be known is told only by what it names.
  if (path.includes(UNKNOWN)) return NAMED.test(path);
  const held = holderOf(path);
  if (!held) return destructive && below(path).length > 0;
  const { folder, rest } = held;
  if (rest[0] === 'contract' && /^v\d+\.\d+$/.test(rest[1] ?? '')) return rest.includes('release.yaml') || existsSync(join(folder, 'contract', rest[1], 'release.yaml'));
  if (rest.length === 1 && rest[0] === 'config.yaml') return destructive;
  if (rest[0] !== 'plugins') return true;
  const linked = !plainPlugins(join(folder, 'plugins'));
  if (!linked && !destructive) { call.opened = true; return false; }
  call.why = linked ? LINKED : TAKEN;
  return true;
}

/** A path as the links lead, for one not there yet too. */
function led(path) {
  let head = path;
  const tail = [];
  while (!existsSync(head) && head !== dirname(head)) { tail.unshift(basename(head)); head = dirname(head); }
  try { return join(realpathSync(head), ...tail); } catch { return path; }
}

/** Judged as written and as the links lead. */
const isProtected = (path, destructive) => judge(path, destructive) || judge(led(path), destructive);

/** The folders beside plugins/ that `check` and `go` say to move a file out of, into it. */
const STRAYS = ['patterns', 'plugin', 'teams', 'skills', 'workers', 'tools', 'workflows'];
/** Whether mv of `from` to `to` keeps the file among the plugins of one ledger, as written and as the links lead. */
function stays(from, to) {
  if (from.includes(UNKNOWN) || to.includes(UNKNOWN)) return false;
  return [(p) => p, led].every((as) => {
    const a = holderOf(as(from)), b = holderOf(as(to));
    return b?.rest[0] === 'plugins' && a?.folder === b.folder && (STRAYS.includes(a.rest[0]) || (a.rest[0] === 'plugins' && a.rest.length > 1));
  });
}

const braces = (word) => {
  const m = /^(.*?)\{([^{}]*,[^{}]*)\}(.*)$/.exec(word);
  return m ? m[2].split(',').slice(0, 32).flatMap((x) => braces(m[1] + x + m[3])) : [word];
};

// ---------- one reading of a path ----------

// The parser marks what a shell would fill in; spell() fills it in, for every branch alike.
const UNKNOWN = '\x02', PWD = '\x03', HOME = '\x04';
/** What names a ledger in a path the guard cannot know. */
const NAMED = /(^|[/\x02])(\.ledger|\.ldgr)($|\/)|(^|[/\x02])ledger\.jsonl/;
/** A folder an outer shell has already filled in, carried into the script it hands to another. */
const pinned = (script, dir) => script.replaceAll(PWD, () => `\x01${Buffer.from(dir).toString('hex')}\x01`);

/** A word as the shell hands it over: ~, $HOME, $PWD and $(pwd) filled in. Any other variable stays marked unknown. */
const spell = (word, dir) => word.replace(/\x01([0-9a-f]*)\x01/g, (_, hex) => Buffer.from(hex, 'hex').toString())
  .replaceAll(PWD, () => dir).replaceAll(HOME, () => homedir()).replace(/^~(?=\/|$)/, () => homedir());

/** The paths a word stands for, from the folder the command runs in: spelled, braces and globs opened. */
function paths(word, dir) {
  return braces(word).flatMap((w) => {
    const said = spell(w, dir);
    dotted(isAbsolute(said) ? said : `${dir}/${said}`);
    // What cannot be known is left as written: resolving a .. over it would name another folder.
    if (said.includes(UNKNOWN) || (!isAbsolute(said) && dir.includes(UNKNOWN))) return [isAbsolute(said) ? said : `${dir}/${said}`];
    const full = resolve(dir, said);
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

const VARIABLE = /\$(?:\{([^{}]*)\}|([A-Za-z_]\w*|[0-9@*#?$!-]))/y;
const simple = () => ({ words: [], writes: [], bodies: [], subs: [] });

/** Reads a script into simple commands: their words and redirections, heredoc bodies and command substitutions. A ( or ) that opens or
 *  closes a subshell stands among them, and a command whose output is piped on says so. */
function parse(src) {
  const commands = [];
  let command = simple();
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
    command = simple();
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
  const run = (text) => {
    if (/^\s*pwd(\s+-[LP])?\s*$/.test(text)) return add(PWD);
    command.subs.push(text);
    add(UNKNOWN);
  };
  const substitution = () => {
    if (src[i] === '$' && src[i + 1] === '(') { const [text, next] = group(i + 1); run(text); i = next; return true; }
    if (src[i] === '`') { const k = src.indexOf('`', i + 1); const stop = k < 0 ? src.length : k; run(src.slice(i + 1, stop)); i = stop + 1; return true; }
    VARIABLE.lastIndex = i;
    const m = VARIABLE.exec(src);
    if (!m) return false;
    const [, braced, name = braced] = m, known = /^(HOME|PWD)(:?[-?=].*)?$/.exec(name)?.[1];
    // ${X:-word} keeps the word, so that a ledger named there is still seen.
    add(known === 'HOME' ? HOME : known === 'PWD' ? PWD : UNKNOWN + (/[-=+?](.*)/s.exec(braced ?? '')?.[1] ?? ''));
    i += m[0].length;
    return true;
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
    } else if (c === '$' && (src[i + 1] === "'" || src[i + 1] === '"')) i++;
    else if (substitution()) continue;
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
    } else if (';|&()'.includes(c)) {
      push();
      if (c === '|' && src[i - 1] !== '|' && src[i + 1] !== '|') command.pipe = true;
      end();
      if (c === '(' || c === ')') commands.push({ ...simple(), paren: c });
      i++;
    } else { add(c); i++; }
  }
  end();
  return commands;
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
      if ((name === 'sudo' && /^-[ugpC]$/.test(flag)) || (name === 'nice' && flag === '-n') || (name === 'xargs' && /^(-[InPLEdsa]|--(max-args|max-procs|max-chars|arg-file|delimiter))$/.test(flag))) w.shift();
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

const ledgerAbove = (dir) => near(dir).length > 0;

/** chmod's mode and files. A mode may begin with - (chmod -w f); with --reference there is none to read. */
function chmodWords(args) {
  const rest = args.filter((a) => !/^(-[Rvcf]+|--(recursive|verbose|changes|silent|quiet|(no-)?preserve-root)|--)$/.test(a));
  if (rest.some((a) => a.startsWith('--reference'))) return [undefined, rest.filter((a) => !a.startsWith('--'))];
  return [rest[0], rest.slice(1)];
}
/** Whether a mode takes reading or writing from the owner; of a folder, entering it is reading. A mode that cannot be told does. */
function locks(mode = '', folder = false) {
  const need = folder ? 7 : 6;
  if (/^=?[0-7]{1,5}$/.test(mode)) return ((parseInt(mode.replace('=', ''), 8) >> 6) & need) !== need;
  if (!/^([ugoa]*([-+=]([rwxXst]*|[ugo]))+(,|$))+$/.test(mode)) return true;
  let bits = 7;
  for (const clause of mode.split(',')) {
    const who = /^[ugoa]*/.exec(clause)[0];
    if (who && !/[ua]/.test(who)) continue;
    for (const [, op, perms] of clause.matchAll(/([-+=])([rwxXstugo]*)/g)) {
      const set = (perms.includes('r') ? 4 : 0) | (perms.includes('w') ? 2 : 0) | (perms.includes('x') || (folder && perms.includes('X')) ? 1 : 0) | (perms === 'u' ? bits : 0);
      bits = op === '+' ? bits | set : op === '-' ? bits & ~set : set;
    }
  }
  return (bits & need) !== need;
}
/** Whether chown's owner is a user this machine knows who is not the one typing: handing them a file takes it from the owner. */
function another(spec = '') {
  const user = spec.split(/[:.]/)[0];
  if (/^\d+$/.test(user)) return Number(user) !== process.getuid?.();
  try {
    const row = readFileSync('/etc/passwd', 'utf8').split('\n').find((l) => l.startsWith(`${user}:`));
    return row !== undefined && Number(row.split(':')[2]) !== process.getuid?.();
  } catch { return false; }
}

// ---------- find ----------

// What a find would destroy is worked out on the ledgers' own files and the way down to them: the folder it starts in is never walked.

/** What a command handed a path would destroy of it: all of a folder ('all'), a file ('file'), or nothing. */
function destroys(words) {
  const [name, args] = program(words);
  if (name === 'rm') return () => (has(args, '[rR]', '--recursive') ? 'all' : 'file');
  if (name === 'mv' || (SHELLS.has(name) && args.some((a) => /\b(rm|mv|shred|truncate|unlink)\b/.test(a)))) return () => 'all';
  if (['unlink', 'shred', 'truncate', 'tee'].includes(name) || ((name === 'sed' || name === 'perl') && has(args, 'i', '--in-place'))) return () => 'file';
  if (name === 'chmod') { const [mode] = chmodWords(args); return (entry) => (locks(mode, entry.type === 'd') ? 'file' : null); }
  if (name === 'chown' && another(plain(args)[0])) return () => 'file';
  return null;
}

/** A find's pattern: * crosses a /, as in -path (a name has none). A part that cannot be known matches anything. */
const glob = (pattern, flags) => new RegExp(`^${pattern.replace(/\[!?(?:[^\[\]]|\[:\w+:\])*\[:\w+:\](?:[^\[\]]|\[:\w+:\])*\]/g, '\x02').replace(/\\(.)|\[(!?)(\]?[^\]]*)\]|([*\x02])|(\?)|([.+^${}()|[\]\\])/g, (_, literal, not, set, star, one, special) => {
  if (set !== undefined) return `[${not ? '^' : ''}${set.replaceAll('\\', '\\\\')}]`;
  if (star) return '.*';
  if (one) return '.';
  return (literal ?? special).replace(/[.*?+^${}()|[\]\\]/g, '\\$&');
})}$`, flags);

// Three answers: true, false, and null for what cannot be told. Only a sure false keeps what follows from being reached.
const both = (a, b) => (e) => { const x = a(e); if (x === false) return false; const y = b(e); return x === true || y === false ? y : null; };
const either = (a, b) => (e) => { const x = a(e); if (x === true) return true; const y = b(e); return y === true || x === false ? y : null; };
const not = (a) => (e) => { const x = a(e); return x === null ? null : !x; };
const hit = (entry, how) => { const kind = how?.(entry); if (kind && entry.hit !== 'all') entry.hit = kind; };
/** Tests with an argument whose answer is not worked out. */
const UNTOLD = /^-([acm](time|min)|newer\w*|anewer|cnewer|size|perm|user|group|uid|gid|links|inum|samefile|i?regex|i?lname|used|context|fstype)$/;

/** find's expression as a test of one entry, which also notes what it would destroy. `fed` is what a pipe does with the printed names. */
function compile(words, fed) {
  let i = 0, acts = false;
  const opts = { max: Infinity, min: 0, depthFirst: false };
  const list = () => {
    let left = or();
    while (words[i] === ',') { i++; const a = left, b = or(); left = (e) => { a(e); return b(e); }; }
    return left;
  };
  const or = () => {
    let left = and();
    while (words[i] === '-o' || words[i] === '-or') { i++; left = either(left, and()); }
    return left;
  };
  const and = () => {
    let left = one();
    while (i < words.length && !['-o', '-or', ',', ')'].includes(words[i])) { if (words[i] === '-a' || words[i] === '-and') i++; left = both(left, one()); }
    return left;
  };
  const print = () => { acts = true; return (e) => { hit(e, fed); return true; }; };
  const one = () => {
    const word = words[i++] ?? '', arg = () => words[i++] ?? '';
    if (word === '(') { const inside = list(); i++; return inside; }
    if (word === '!' || word === '-not') return not(one());
    if (/^-i?(name|path|wholename)$/.test(word)) {
      const re = glob(arg(), word.startsWith('-i') ? 'is' : 's'), key = /^-i?name$/.test(word) ? 'name' : 'shown';
      return (e) => re.test(e[key]);
    }
    if (word === '-type' || word === '-xtype') { const kinds = arg().split(','); return (e) => kinds.includes(e.type); }
    if (word === '-empty') return (e) => e.empty;
    if (word === '-maxdepth' || word === '-mindepth') { opts[word.slice(1, 4)] = Number(arg()); return () => true; }
    if (word === '-depth' || word === '-d') { opts.depthFirst = true; return () => true; }
    // Under -depth, and so under -delete, -prune holds nothing back.
    if (word === '-prune') return (e) => { e.pruned = !opts.depthFirst; return true; };
    if (word === '-delete') { acts = true; opts.depthFirst = true; return (e) => { hit(e, () => 'file'); return true; }; }
    if (/^-(exec|execdir|ok|okdir)$/.test(word)) {
      let end = i;
      while (end < words.length && words[end] !== ';' && !(words[end] === '+' && words[end - 1] === '{}')) end++;
      const how = destroys(words.slice(i, end)), all = words[end] === '+';
      i = end + 1;
      acts = true;
      return (e) => { hit(e, how); return all || null; };
    }
    if (word === '-print' || word === '-print0' || word === '-ls') return print();
    if (word === '-printf') { arg(); return print(); }
    if (word === '-fprint' || word === '-fprint0' || word === '-fls') { arg(); acts = true; return () => true; }
    if (word === '-fprintf') { i += 2; acts = true; return () => true; }
    if (UNTOLD.test(word)) { arg(); return () => null; }
    if (word === '-regextype') { arg(); return () => true; }
    if (/^-(true|xdev|mount|daystart|follow|noleaf|quit|warn|nowarn|(no)?ignore_readdir_race)$/.test(word)) return () => true;
    return word === '-false' ? () => false : () => null;
  };
  const whole = words.length ? list() : () => true;
  const test = (e) => { const x = whole(e); if (!acts && x !== false) hit(e, fed); };
  return { test, opts };
}

/** An entry as find sees it, or null if there is none. */
function entry(path, shown) {
  try {
    const s = lstatSync(path), type = s.isDirectory() ? 'd' : s.isSymbolicLink() ? 'l' : 'f';
    return { name: basename(shown), shown, type, empty: type === 'd' ? readdirSync(path).length === 0 : s.size === 0 };
  } catch { return null; }
}

/** Whether a find would destroy a ledger, or a part of one. */
function finds(args, dir, fed) {
  let from = 0;
  while (/^-([HLP]|O\d*|D)$/.test(args[from] ?? '')) from += args[from] === '-D' ? 2 : 1;
  const stop = args.findIndex((a, i) => i >= from && /^([-(),]|!$)/.test(a));
  const starts = args.slice(from, stop < 0 ? args.length : stop), words = stop < 0 ? [] : args.slice(stop);
  if (!fed && !words.some((a) => /^-(delete|exec|execdir|ok|okdir)$/.test(a))) return false;
  const { test, opts } = compile(words, fed);
  const reaches = (path, shown, depth, ledgers) => {
    const held = holderOf(path);
    // A start in a ledger's folder that is not there yet may be by the time find runs: it is judged by its name, as for rm.
    const e = depth > opts.max ? null : entry(path, shown) ?? (depth === 0 && held ? { name: basename(shown), shown, type: 'f', empty: false } : null);
    if (!e) return false;
    if (depth >= opts.min) {
      test(e);
      // Short of a ledger's folder only what takes all of a folder counts; an empty folder is no loss.
      if (e.hit && !(e.type === 'd' && e.empty) && (held || e.hit === 'all') && judge(path, true)) return true;
    }
    if (e.pruned || e.type !== 'd') return false;
    // In a ledger's folder everything is looked at, its own files first; outside one, only the way to a ledger.
    const under = path.endsWith('/') ? path : `${path}/`;
    const next = held ? [...LEDGER_FILES, ...readdirSync(path)] : ledgers.filter((l) => l.startsWith(under)).map((l) => l.slice(under.length).split('/')[0]);
    return [...new Set(next)].some((n) => reaches(join(path, n), `${shown.replace(/\/$/, '')}/${n}`, depth + 1, ledgers));
  };
  return (starts.length ? starts : ['.']).some((word) => paths(word, dir).some((path) => {
    if (path.includes(UNKNOWN)) return args.some((a) => NAMED.test(a));
    const shown = /[*?[{]/.test(word) ? path : spell(word, dir);
    return [...new Set([path, real(path)])].some((p) => reaches(p, shown, 0, below(p)));
  }));
}

/** What the rest of a pipeline does to the names piped into it, through xargs. */
function fedTo(commands, k) {
  for (let j = k + 1; commands[j - 1]?.pipe && commands[j]; j++) {
    const how = commands[j].words.some((w) => basename(w) === 'xargs') && destroys(commands[j].words);
    if (how) return how;
  }
  return null;
}

/** 'restore' for a git command that would roll the ledger back, true for one that would write it, else false. */
function git(args, cwd) {
  let dir = cwd;
  let i = 0;
  for (; i < args.length && args[i].startsWith('-'); i++) {
    if (args[i] === '-C') dir = paths(args[++i] ?? '.', dir)[0];
    else if (args[i] === '-c') i++;
  }
  const [verb, ...rest] = args.slice(i);
  const hits = (list) => list.some((a) => paths(a.replace(/^:\/:?/, ''), dir).some((p) => isProtected(p, true)));
  const stop = rest.indexOf('--');
  const named = stop >= 0 ? rest.slice(stop + 1) : plain(rest).filter((a) => a === '.' || a.startsWith(':/') || /[*?[]/.test(a) || paths(a, dir).some((p) => existsSync(p)));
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

/** rsync's options whose value is the word after them: it is neither a source nor the target. */
const VALUED = /^(-[A-Za-z]*[efTMB]|--(exclude|include|filter|rsh|exclude-from|include-from|files-from|backup-dir|log-file|temp-dir|compare-dest|copy-dest|link-dest|partial-dir|chmod|chown|suffix|max-size|min-size|timeout|bwlimit|out-format|password-file|port|rsync-path|max-delete|block-size))$/;

/** Programs that make no link, and so may share a command with a write to plugins/. */
const NO_LINKS = new Set(['', 'cd', 'pushd', 'popd', 'pwd', 'mkdir', 'cat', 'echo', 'printf', 'tee', 'sed', 'ls', 'test', '[', 'true', 'false', ':', 'head', 'tail', 'grep', 'wc',
  'diff', 'cmp', 'chmod', 'touch', 'rm', 'sort', 'sleep', 'exit', 'export', 'set', 'fi', 'done', 'ldgr', 'ldgr.mjs', 'eval', ...SHELLS]);
/** cp's options that make no link of their own. With r, R, a, d or P it carries over the links its sources hold. */
const CP_SAFE = /^(-[finuvprRadPTLHt]+|--(recursive|force|verbose|no-clobber|update|interactive|no-target-directory|target-directory=.*)?)$/;
/** Whether a command could bring a link to where it writes. Any program not known to make none is in doubt. */
function mayLink(name, args, dir) {
  if (NO_LINKS.has(name)) return false;
  if (name === 'node') return basename(args[0] ?? '') !== 'ldgr.mjs';
  if (name === 'git') return !['add', 'commit', 'status', 'diff', 'log', 'show'].includes(args.find((a, i) => !a.startsWith('-') && !['-C', '-c'].includes(args[i - 1])));
  if (name !== 'cp' && name !== 'mv') return true;
  const words = args.flatMap(braces), options = words.filter((a) => a.startsWith('-'));
  if (name === 'cp' && !options.every((a) => CP_SAFE.test(a))) return true;
  if (name === 'cp' && !options.some((a) => /^-[^-]*[rRadP]|^--recursive$/.test(a))) return false;
  // The last word is the target, and not looked into, unless an option names the target.
  const to = options.some((a) => /^-[^-]*t|^--t/.test(a)) ? null : target(words);
  return plain(words).filter((a) => a !== to).flatMap((a) => paths(a, dir)).some((p) => p.includes(UNKNOWN) || !plainTree(p));
}

const SHUT = 'this command would change the ledger or a released contract';

/** Why a script would change the ledger or a released contract, or null. Follows cd, shells given a script, and substitutions. */
function writes(script, cwd, depth = 0, fed = null) {
  if (depth > 6) return 'it is nested too deeply to read';
  const commands = parse(script), outside = [];
  let dir = cwd;
  for (const [k, command] of commands.entries()) {
    if (command.paren === '(') outside.push(dir);
    if (command.paren === ')') dir = outside.pop() ?? dir;
    // What a substitution finds is handed to the command around it, as a pipe hands it to xargs.
    const handed = command.subs.length ? destroys(command.words) : null;
    for (const s of command.subs) { const why = writes(pinned(s, dir), dir, depth + 1, handed); if (why) return why; }
    const change = (list, destructive = false) => list.filter((a) => a !== undefined).flatMap((a) => paths(a, dir)).some((p) => isProtected(p, destructive));
    if (change(command.writes)) return SHUT;
    const [name, args] = program(command.words);
    if (mayLink(name, args, dir)) call.doubt ??= MIXED;
    if (name === 'cd' || name === 'pushd') {
      dir = args.includes('-') ? `${dir}/${UNKNOWN}` : paths(args.find((a) => !a.startsWith('-')) ?? '~', dir)[0];
      continue;
    }
    if (SHELLS.has(name) || name === 'eval') {
      const c = args.findIndex((a) => /^-[a-z]*c[a-z]*$/.test(a));
      const scripts = name === 'eval' ? [args.join(' ')] : c >= 0 ? [args[c + 1] ?? ''] : command.bodies;
      if (!scripts.length) call.doubt ??= MIXED;      // a script in a file is not read
      for (const s of scripts) { const why = writes(pinned(s, dir), dir, depth + 1); if (why) return why; }
      continue;
    }
    let bad = false;
    if (['rm', 'rmdir', 'unlink', 'shred'].includes(name)) bad = change(plain(args), true);
    else if (name === 'mv') {
      const words = args.flatMap(braces), to = target(words);
      // A move within plugins/ takes nothing away. Only with options that leave the last word the target, and no .. to walk back over a link.
      const plainly = words.every((a) => (!a.startsWith('-') || /^(-[finvT]+|--)$/.test(a)) && !a.split('/').includes('..'));
      const onto = plainly && to !== undefined ? paths(to, dir) : [];
      const taken = plain(words).filter((a) => a !== to).flatMap((a) => paths(a, dir)).filter((p) => !(onto.length && onto.every((t) => stays(p, t))));
      bad = taken.some((p) => isProtected(p, true)) || change([to]);
    }
    else if (['cp', 'install', 'rsync', 'scp', 'ln'].includes(name)) {
      // rsync's -t is no target folder, and some of its options take a word of their own.
      const rsync = name === 'rsync';
      const words = (rsync ? args.filter((a, i) => !VALUED.test(args[i - 1] ?? '')) : args).flatMap(braces);
      if (rsync && words.some((a) => a === '--dry-run' || /^-[A-Za-z]*n[A-Za-z]*$/.test(a))) continue;
      const to = rsync || name === 'scp' ? plain(words).at(-1) : target(words);
      // What is copied is judged by where it lands: on a ledger's folder it replaces the ledger.
      const from = plain(words).filter((a) => a !== to), whole = rsync ? /\/\.?$/ : /\/\.$/;
      // -T and its long form copy the folder itself onto the other, as a trailing /. does; rsync has several ways to delete what it does not find.
      const onto = name === 'cp' && (args.includes('--no-target-directory') || args.some((a) => /^-[A-Za-z]*T/.test(a)));
      bad = change([to], args.some((a) => /^--del(ete(-[a-z]+)?)?$/.test(a)))
        || (rsync && args.some((a) => /^--remove-(source|sent)-files$/.test(a)) && change(from, true))
        || (to !== undefined && paths(to, dir).some((t) => from.some((a) => paths(a, dir).some((p) => (!p.includes(UNKNOWN) || NAMED.test(p)) && (onto ? landsOn(p, t) : replaces(p, t, whole.test(a)))))));
    } else if (name === 'tee' || name === 'truncate') bad = change(plain(args));
    else if (name === 'chmod') {
      const [mode, files] = chmodWords(args), deep = has(args, 'R', '--recursive');
      bad = files.flatMap((a) => paths(a, dir)).some((p) => locks(mode, deep || isDir(p)) && isProtected(p, true));
    } else if (name === 'chown' || name === 'chgrp') {
      // Through a whole folder it reaches a ledger one folder down; the project's own folder is let through unless it goes to another user.
      const [spec, ...files] = args.some((a) => a.startsWith('--reference')) ? ['', ...plain(args)] : plain(args);
      const whole = has(args, 'R', '--recursive') ? files.flatMap((a) => paths(a, dir)) : [];
      bad = change(files, name === 'chown' && another(spec)) || whole.some((p) => basename(p) === '.ldgr' && dotLdgrHolds(p));
    }
    else if (name === 'dd') bad = change(args.filter((a) => a.startsWith('of=')).map((a) => a.slice(3)));
    else if (name === 'sed' || name === 'perl') {
      if (has(args, 'i', '--in-place')) {
        const scripted = args.some((a) => /^-[A-Za-z]*[ef]$/.test(a) || a.startsWith('--expression') || a.startsWith('--file'));
        bad = change(plain(args).slice(scripted ? 0 : 1));
      }
    } else if ((name === 'awk' || name === 'gawk') && args.includes('inplace')) bad = change(plain(args).slice(1));
    else if (name === 'find') bad = finds(args, dir, fedTo(commands, k) ?? fed);
    else if (name === 'git') {
      const kind = git(args, dir);
      if (kind === 'restore') return 'restoring from git would roll the ledger back. If that is what is wanted, a person runs it in their own terminal';
      bad = Boolean(kind);
    }
    if (bad) return SHUT;
  }
  return null;
}

// ---------- what a person confirms ----------

/** Whether a script holds a command that changes the rules rather than does the work: a lock, the owner's yes to what it is built on, a pick
 *  filed outright. A pick a task proposes is graded by another agent instead. The nine an agent works with are never asked about.
 *  Read word by word, so what a sentence, a comment or a heredoc says is never taken for the command. */
function changesRules(script, depth = 0) {
  if (depth > 6) return true;
  return parse(script).some(({ words, bodies, subs }) => {
    if (subs.some((x) => changesRules(x, depth + 1))) return true;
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
  console.error(`ldgr guard: ${why}.${[LINKED, TAKEN, MIXED, DOTS].includes(why) ? '' : ' Write through ldgr (ldgr help); a released contract changes only as a new version (ldgr draft). '
    + 'Restoring the ledger from version control is for a person to run, not an agent.'}`);
  process.exit(2);
};

try {
  const input = JSON.parse(readFileSync(0, 'utf8'));
  const given = input.tool_input ?? {};
  const cwd = input.cwd ?? process.cwd();
  BASES.push(cwd);
  if (['Edit', 'Write', 'MultiEdit', 'NotebookEdit'].includes(input.tool_name)) {
    const path = given.file_path ?? given.notebook_path;
    if (path) dotted(isAbsolute(path) ? path : `${cwd}/${path}`);
    if (path && isProtected(resolve(cwd, path), false)) deny(call.why ?? `${path} is not edited by hand`);
  } else if (input.tool_name === 'Bash') {
    const why = writes(String(given.command ?? ''), cwd);
    if (why) deny(why === SHUT ? call.why ?? why : why);
  }
  if (call.opened && call.doubt) deny(call.doubt);
  if (input.tool_name === 'Bash' && changesRules(String(given.command ?? ''))) ask('this changes the rules of the project, not its work, so the owner decides');
  process.exit(0);
} catch (e) {
  deny(`the tool call could not be read (${e.message})`);
}
