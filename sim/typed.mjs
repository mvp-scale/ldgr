// The ldgr commands an agent typed in one session, read from the transcript Claude Code keeps: go and brief leave no line in the ledger, so
// nothing else knows of them. A command is `ldgr …`, or node on the program's file, anywhere in a shell line. Each is { verb, task, command,
// refused, said, tokens, told }: `said` is LDGR's reason, where it refused; `tokens` how long its answer was, and `told` what that told;
// `load` is how much of each layer of the memory it loaded.
//   node sim/typed.mjs <run folder>    for a run of before this was kept: writes typed.json beside its result, a list for each session in order
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { isAbsolute, join, resolve } from 'node:path';

/** What an answer told, by the names its rows go by, so a person sees at a glance what the agent now knows. */
const ROWS = { goal: 'the goal', aim: 'the goal', accept: 'the rule to pass', steps: 'the steps', failed: 'what failed', because: 'why it failed', note: 'the last notes', 'hold to': 'a practice', lesson: 'a lesson', for: 'why it exists', world: 'its world', decided: 'a decision', 'built on': 'what it is built on', approach: 'the approach', touches: 'its files', asked: 'the question', grade: 'who did it', check: 'how to check' };
const HEADS = { Next: 'what to type', 'Open tasks': 'the open tasks', Foundation: 'the foundation', Goals: 'the goals', Goal: 'the goal', Wave: 'the wave', Waves: 'the waves', 'Needs the owner': 'what the owner owes', 'Active decisions': 'the decisions', Practices: 'the practices' };
export function toldBy(out) {
  const found = [];
  for (const l of out.split('\n')) { const row = /^([a-z]+(?: [a-z]+)?) {2,}\S/.exec(l)?.[1], head = /^([A-Z][a-z]+(?: [a-z]+)*)(?:$|:| {2,})/.exec(l)?.[1], x = ROWS[row] ?? ROWS[/^(built on|hold to) /.exec(l)?.[1]] ?? HEADS[head] ?? (/^ {2}in hand/.test(l) ? 'the work in hand' : null); if (x && !found.includes(x)) found.push(x); }
  return found;
}
/** How much of each layer of the memory an answer loads, by the marks it leaves: full; focus, the part this round needs; or link, only the
 *  command to get it. The most that fits comes first. What the agent has loaded since it was cleared is the Session, and is counted in tokens. */
export const LAYERS = ['Foundation', 'Wave', 'Task', 'Lessons'], LEVELS = ['none', 'link', 'focus', 'full'];
const MARKS = {
  Foundation: [['full', /^Foundation(?:$|:)/m], ['focus', /^(?:for|world|built on|aim|phase) |^Goals?(?:$| {3})|· moves G\d/m], ['link', /ldgr foundation/]],
  Wave: [['full', /^Waves$/m], ['focus', /^goal {5}\S|^Wave {3}W\d/m], ['link', /\bwave W\d|ldgr (?:go|brief) W\d/]],
  Task: [['full', /^accept {3}/m], ['focus', /^ {2}in hand/m], ['link', /ldgr (?:brief|verdict|answer|start|done|step) T\d|^ {2}(?:\S+ {2})?T\d+ |ldgr task /m]],
  Lessons: [['focus', /^lesson {3}/m], ['link', /^Lesson patterns|ldgr lessons/m]],
};
export const loadOf = (out) => Object.fromEntries(LAYERS.map((x) => [x, MARKS[x].find(([, mark]) => mark.test(out))?.[0] ?? 'none']));
/** The most of each layer that these answers have loaded together. */
export const mostOf = (loads) => Object.fromEntries(LAYERS.map((x) => [x, LEVELS[Math.max(0, ...loads.map((l) => LEVELS.indexOf(l?.[x] ?? 'none')))]]));
/** What each role must have loaded before it acts. More is no fault. */
export const DUE = {
  planner: { Foundation: 'full', Wave: 'full', Task: 'link' }, researcher: { Foundation: 'focus', Wave: 'focus', Task: 'full' }, worker: { Foundation: 'focus', Wave: 'focus', Task: 'full' },
  grader: { Task: 'full' }, captain: { Foundation: 'link', Wave: 'focus', Task: 'link' },
};
/** An estimate, four letters to a token, as everywhere in the simulations. */
const tok = (s) => Math.ceil(s.length / 4);

const HOME = join(homedir(), '.claude/projects');
/** Only this repo's own folder of transcripts and those of the made-up projects in the temp folder are ever opened: never another project's. */
const ours = (d) => d === resolve(import.meta.dirname, '..').replace(/[^A-Za-z0-9]/g, '-') || /^-(private-)?(tmp|var-folders)-.*ldgr/.test(d);
const linesOf = (file) => readFileSync(file, 'utf8').split('\n').flatMap((l) => { try { return l ? [JSON.parse(l)] : []; } catch { return []; } });
const partsOf = (l) => (Array.isArray(l.message?.content) ? l.message.content : []);

/** A shell line cut into its statements, as far as telling which commands it types needs: each is its words (the text, and where it stands
 *  in the line), and '(' and ')' stand for a subshell. Quotes hold; a comment and the text of a here-document are not read, so what a
 *  script or a file is given is nobody's command; the file of a redirect is no argument. */
export function statements(src) {
  const out = [], ends = [];
  let words = [], word = null, takes = null, i = 0;
  const add = (c, from) => { (word ??= { t: '', from }).t += c; };
  const close = () => { if (!word) return; if (takes === 'here') ends.push(word.t); else if (!takes) words.push({ ...word, to: i }); word = null; takes = null; };
  const cut = (mark) => { close(); if (words.length) out.push(words); words = []; takes = null; if (mark) out.push(mark); };
  /** `$( … )` inside double quotes: what it types is typed all the same. */
  const inner = () => {
    let depth = 0, j = i + 1;
    for (; j < src.length; j += 1) { if (src[j] === '(') depth += 1; else if (src[j] === ')' && !(depth -= 1)) break; }
    out.push('(', ...statements(src.slice(i + 2, j)).map((s) => (typeof s === 'string' ? s : s.map((w) => ({ ...w, from: w.from + i + 2, to: w.to + i + 2 })))), ')');
    return j;
  };
  const quoted = () => {
    const mark = src[i], from = i; add('', from);
    for (i += 1; i < src.length && src[i] !== mark; i += 1) {
      if (mark === '"' && src[i] === '\\' && '"\\$`\n'.includes(src[i + 1])) { i += 1; if (src[i] !== '\n') add(src[i], from); } else if (mark === '"' && src[i] === '$' && src[i + 1] === '(') { add('$()', from); i = inner(); } else add(src[i], from);
    }
  };
  const redirect = () => {
    if (word && /^\d+$/.test(word.t)) word = null; else close();
    const [mark] = /^(?:<<<|<<-?|&>>|&>|>>|>&|>\||<&|<>|<|>)/.exec(src.slice(i));
    i += mark.length - 1; takes = mark === '<<' || mark === '<<-' ? 'here' : 'file';
  };
  /** Past the text of the here-documents that this line opened. */
  const skipText = () => {
    while (ends.length && i < src.length) {
      const next = src.indexOf('\n', i + 1), to = next < 0 ? src.length : next;
      if (src.slice(i + 1, to).trim() === ends[0]) ends.shift();
      i = to;
    }
  };
  for (; i < src.length; i += 1) {
    const c = src[i];
    if (c === '\\') { i += 1; if (src[i] !== '\n') add(src[i] ?? '', i - 1); }
    else if (c === '\'' || c === '"') quoted();
    else if (c === '#' && !word) { const next = src.indexOf('\n', i); i = (next < 0 ? src.length : next) - 1; }
    else if (c === ' ' || c === '\t') close();
    else if (c === '\n') { cut(); skipText(); }
    else if (c === '<' || c === '>' || (c === '&' && src[i + 1] === '>')) redirect();
    else if (c === '(') { if (word?.t === '$') word = null; else if (word?.t.endsWith('$')) word.t += '()'; cut('('); }
    else if (c === ')') cut(')');
    else if (c === ';' || c === '|' || c === '&' || c === '`') cut();
    else add(c, i);
  }
  cut();
  return out;
}

const SET = /^([A-Za-z_]\w*)=([\s\S]*)$/;
const LEADS = new Set(['do', 'then', 'else', 'elif', 'if', 'while', 'until', '!', '{', '}', 'time', 'exec', 'command', 'nohup', 'env', 'sudo']);
const VERB = /^(?:[a-z][a-z-]*|--help|--version|-h)$/;
/** A word with the variables this line set put in it; one set elsewhere stays as written. */
const filled = (t, vars) => t.replace(/\$\{?([A-Za-z_]\w*)\}?/g, (all, name) => vars[name] ?? all);
/** Where `cd` ends: null where that cannot be told from the line. */
function moved(dir, to, vars) {
  const t = filled(to ?? '~', vars).replace(/^~(?=\/|$)/, homedir());
  if (t === '-' || /[$`*?]/.test(t) || (!isAbsolute(t) && !dir)) return null;
  return resolve(dir ?? '/', t);
}
/** The words that are the command itself: what only leads up to it is taken off, and what it sets is noted in `set`. */
function bare(words, set) {
  let at = 0;
  for (; at < words.length; at += 1) {
    const w = words[at].t, pair = SET.exec(w);
    if (pair) set[pair[1]] = pair[2];
    else if (w === 'timeout') { while (words[at + 1]?.t.startsWith('-')) at += 1; at += 1; } else if (!LEADS.has(w)) break;
  }
  return words.slice(at);
}
/** The words after the program, where these words start LDGR: `ldgr …`, node on a file that is it, or a short name the line gave one of
 *  those (`l(){ node … "$@"; }`, then `l go`). */
function argsOf(words, vars, names) {
  if (!words.length) return null;
  if (Object.hasOwn(names, words[0].t)) return { ...names[words[0].t], args: words.slice(1) };
  const first = words[0].t.startsWith('$') ? filled(words[0].t, vars).split(' ') : [words[0].t];
  const all = [...first.map((t) => ({ ...words[0], t })), ...words.slice(1)];
  if (/(?:^|\/)ldgr$/.test(all[0].t)) return { program: all[0].t, args: all.slice(1) };
  if (!/(?:^|\/)node$/.test(all[0].t)) return null;
  let at = 1; while (all[at]?.t.startsWith('-') && !['-e', '-p'].includes(all[at].t)) at += 1;
  const file = filled(all[at]?.t ?? '', vars);
  return /(?:^|\/)ldgr(?:\.mjs)?$/.test(file) ? { program: file, args: all.slice(at + 1) } : null;
}
/** The folder a command names with --project, a variable holding the flag opened too; undefined where it names none. */
function named(words, dir, vars) {
  const all = words.flatMap((w) => (/^\$\{?\w+\}?$/.test(w) ? filled(w, vars).split(' ') : [w])), at = all.indexOf('--project');
  return at < 0 ? undefined : moved(dir, all[at + 1], vars)?.replace(/\/\.(?:ldgr|ledger)$/, '') ?? null;
}
/** Every ldgr command a shell line types, once each however often a loop runs it: { args, command, program, dir, away, mixed, last }.
 *  `dir` is where it was typed (from `cwd` and the line's own `cd`s; null where a variable hides it), `away` that the line gave it another
 *  HOME, `mixed` that the line also ran something that may print anything, `last` that nothing ran after it. */
export function commandsIn(line, cwd = null) {
  const found = [], stack = [], vars = {}, names = {};
  let dir = cwd, away = false, other = false, tail = null, last = [];
  for (const st of statements(line)) {
    if (st === '(') { stack.push([dir, away]); continue; }
    if (st === ')') { if (stack.length) [dir, away] = stack.pop(); continue; }
    const set = {}, words = bare(st, set), head = words[0]?.t, before = last;
    last = st;
    const takes = words.findIndex((w) => w.t === '$@' || w.t === '$*');
    if (takes >= 0 && st[0].t === '{' && before.length) { const made = argsOf(words.slice(0, takes), vars, names); if (made) { names[before.at(-1).t] = { program: made.program, after: [...made.args, ...words.slice(takes + 1)].map((w) => w.t) }; continue; } }
    if (!head || head === 'export') { for (const w of words.slice(1)) { const pair = SET.exec(w.t); if (pair) set[pair[1]] = pair[2]; } Object.assign(vars, set); away ||= 'HOME' in set || 'LDGR_HOME' in set; continue; }
    if (head === 'cd' || head === 'pushd') { dir = moved(dir, words[1]?.t, vars); continue; }
    const call = argsOf(words, vars, names); tail = null;
    if (!call || !VERB.test(call.args[0]?.t ?? '')) { other ||= !['echo', 'printf', 'sleep', 'true', 'for', 'done', 'fi', 'head', 'tail'].includes(head); continue; }
    const args = call.args.map((w) => w.t), to = named([...args, ...(call.after ?? [])], dir, vars);
    tail = { args, command: `ldgr ${line.slice(call.args[0].from, call.args.at(-1).to).trim()}`, program: call.program, dir: to === undefined ? dir : to, away: away || 'HOME' in set || 'LDGR_HOME' in set };
    found.push(tail);
  }
  return found.map((c) => ({ ...c, mixed: other, last: c === tail }));
}

/** Which of these commands each refusal in the answer is about: the one whose task or name it says, else the last not yet refused. */
function refusals(cmds, text, failed) {
  // Help prints its own "usage:" line, and in a line that ran other programs too such a line may be theirs.
  const mark = cmds[0].mixed || cmds.some((c) => /^(?:-h|--help|help)$/.test(c.verb) || c.args.includes('--help')) ? /^refused: (.*)$/gm : /^(?:refused|usage): (.*)$/gm;
  const whys = [...text.matchAll(mark)].map((m) => m[1]);
  if (cmds.length === 1) return failed || whys.length ? [[cmds[0], whys[0] ?? '']] : [];
  const left = [...cmds], out = [];
  for (const why of whys) {
    if (!left.length) break;
    const says = (x) => x && new RegExp(`(?<![\\w-])${x}(?![\\w-])`).test(why);
    const at = [left.findIndex((c) => says(c.task)), left.findIndex((c) => why.includes(`ldgr ${c.verb}`))].find((n) => n >= 0) ?? left.length - 1;
    out.push([left.splice(at, 1)[0], why]);
  }
  if (failed && !whys.length && cmds.at(-1).last) out.push([cmds.at(-1), '']);
  return out;
}
/** Every ldgr command in a transcript, with its answer: what typedIn keeps, and where and when it was typed (commandsIn, `at`, `out`, and
 *  `use`, the same for the commands of one shell line).
 *  A shell line has one answer: what it told is counted on its last command. */
export function callsIn(lines) {
  const uses = new Map();
  for (const l of lines) for (const p of partsOf(l)) {
    if (p.type === 'tool_use' && !uses.has(p.id) && typeof p.input?.command === 'string') {
      const cmds = commandsIn(p.input.command, l.cwd ?? null).map((c) => ({ ...c, use: p.id, verb: c.args[0], task: /^\S+\s+([A-Z]+\d+)\b/.exec(c.args.slice(0, 2).join(' '))?.[1] ?? null, refused: false, at: l.timestamp ?? null }));
      if (cmds.length) uses.set(p.id, cmds);
    }
    if (p.type !== 'tool_result' || !uses.has(p.tool_use_id)) continue;
    const cmds = uses.get(p.tool_use_id), text = typeof p.content === 'string' ? p.content : (p.content ?? []).map((x) => x.text ?? '').join('\n');
    cmds.forEach((c, i) => { const all = i === cmds.length - 1; Object.assign(c, { out: text, tokens: all ? tok(text) : 0, told: all ? toldBy(text) : [], load: loadOf(all ? text : '') }); });
    for (const [c, why] of refusals(cmds, text, p.is_error && (cmds.at(-1).last || !cmds.at(-1).mixed))) Object.assign(c, { refused: true, said: why });
  }
  return [...uses.values()].flat();
}
export const typedIn = (lines) => callsIn(lines).map(({ args, program, dir, away, mixed, last, use, at, out, ...c }) => c);
/** By the session's own id; null where no transcript is found. */
export function typedOf(id, home = HOME) {
  const file = existsSync(home) && readdirSync(home).filter((d) => home !== HOME || ours(d)).map((d) => join(home, d, `${id}.jsonl`)).find(existsSync);
  return file ? typedIn(linesOf(file)) : null;
}

if (import.meta.filename === process.argv[1]) {
  const dir = process.argv[2], ids = readdirSync(dir).filter((f) => /^run-1-session-\d+\.json$/.test(f)).flatMap((f) => { try { return [JSON.parse(readFileSync(join(dir, f), 'utf8')).session_id]; } catch { return []; } });
  const home = readdirSync(HOME).filter(ours).find((d) => existsSync(join(HOME, d, `${ids[0]}.jsonl`))); if (!home) throw new Error('no transcript of this run is left');
  // One that was cut off never said its id, so the sessions are taken in the order they began.
  const all = readdirSync(join(HOME, home)).filter((f) => f.endsWith('.jsonl')).map((f) => linesOf(join(HOME, home, f))).sort((a, b) => a.find((l) => l.timestamp).timestamp.localeCompare(b.find((l) => l.timestamp).timestamp));
  writeFileSync(join(dir, 'typed.json'), `${JSON.stringify(all.map(typedIn), null, 1)}\n`); console.log(all.map((l) => typedIn(l).map((c) => c.verb + (c.refused ? '!' : '')).join(' ')).join('\n'));
}
