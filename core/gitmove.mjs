// What git makes of the move. A rule that names a folder stops reaching its files when it is renamed, so before anything is written every
// file is asked about at both names: ignored or not, and with what attributes. Git itself answers, in a throwaway repository that holds
// copies of the user's rule files. Where it would differ, the user's own rules that name the folder, said again for the new name, are
// tried there, and printed only if they are enough. After the move, the line that commits it.
import { cpSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, join, posix, relative, resolve, sep } from 'node:path';
import { DOCS, GUARD, SETTINGS, SKILL, newLines, readText } from './agents.mjs';
import { homeOf } from './home.mjs';
import { Refused, alive, ignoredKept, shellQuote, writeAtomic } from './store.mjs';

const OLD = '.ledger', NEW = '.ldgr';
/** A rule that names the old folder. */
const NAMES_OLD = /(^|[!/"])\.ledger(?![\w.-])/;
const BY_HAND = 'settle it by hand, so that git treats both names alike';

const stat = (path) => { try { return lstatSync(path); } catch { return null; } };
const textOf = (path) => { try { return readFileSync(path, 'utf8'); } catch { return ''; } };
const linesOf = (text) => text.replace(/^\uFEFF/, '').split(/\r?\n/);
const isRule = (line) => line.trim() !== '' && !line.trim().startsWith('#');
const gitAbove = (dir) => { for (let d = dir; ; d = dirname(d)) { if (stat(join(d, '.git'))) return true; if (d === dirname(d)) return false; } };

/** Git in one folder. A large ledger folder makes long answers, so no limit on them is met. */
const gitIn = (root, flags = []) => (args, input) => {
  const r = spawnSync('git', ['-C', root, ...flags, ...args], { cwd: root, encoding: 'utf8', input, maxBuffer: 1e9 });
  const raw = String(r.stdout ?? '');
  return { ok: !r.error && r.status === 0, status: r.error ? null : r.status, raw, out: raw.replace(/\n$/, ''), list: raw.split('\0').slice(0, -1), why: String(r.stderr ?? '').split('\n')[0] };
};
/** A question about many paths at once. check-ignore ends with 1 when it ignores none of them, which is an answer too. */
function batch(git, args, paths) {
  const r = git([...args, '-z', '--stdin'], paths.map((p) => `${p}\0`).join(''));
  if (r.status !== 0 && !(r.status === 1 && args[0] === 'check-ignore')) throw new Refused(`git could not say how it treats the ledger's folder (${r.why}); nothing was changed`, 'see to what git says, then run upgrade again');
  return r.list;
}

/** A temp folder for one question, gone afterwards. One left by a run that was killed goes with the next. */
export function inTemp(kind, run) {
  for (const name of readdirSync(tmpdir()).filter((n) => /^ldgr-(git|guard)-\d+-/.test(n) && !alive(Number(n.split('-')[2])))) {
    try { rmSync(join(tmpdir(), name), { recursive: true, force: true }); } catch { /* another user's */ }
  }
  const dir = realpathSync(mkdtempSync(join(tmpdir(), `ldgr-${kind}-${process.pid}-`)));
  try { return run(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
}

const UNDER_WAY = [['MERGE_HEAD', 'merge'], ['rebase-merge', 'rebase'], ['rebase-apply/applying', 'git am'], ['rebase-apply', 'rebase'],
  ['CHERRY_PICK_HEAD', 'cherry-pick'], ['REVERT_HEAD', 'revert'], ['sequencer/todo', 'cherry-pick']];

/** Git commits no paths while it is part way through something, so the line that commits the move would fail: nothing is moved then. */
function judgeIdle(root, git) {
  const marks = git(['rev-parse', ...UNDER_WAY.flatMap(([file]) => ['--git-path', file])]).out.split('\n').map((path) => resolve(root, path));
  const i = marks.findIndex((path) => stat(path)), what = i < 0 ? null : textOf(marks[i]).startsWith('revert') ? 'revert' : UNDER_WAY[i][1];
  if (what) throw new Refused(`a ${what} is under way in this repository; nothing was changed`, `finish or abort the ${what} first, then run upgrade again`);
  if (git(['ls-files', '--unmerged', '--', ':/']).out) throw new Refused('files in this repository are in conflict; nothing was changed', 'resolve the conflicts, then run upgrade again');
}

// ---------- what git says of each file, at both names ----------

/** The files of the folder, as paths inside it. A linked folder is one file to git, which does not look beyond a link. */
function filesIn(dir, linked, under = '') {
  if (linked) return [''];
  return readdirSync(join(dir, under), { withFileTypes: true }).flatMap((e) => {
    const rel = under ? `${under}/${e.name}` : e.name;
    if (e.isDirectory()) return e.name === '.git' ? [] : filesIn(dir, false, rel);
    return [rel];
  });
}
const named = (folder, rel) => (rel ? `${folder}/${rel}` : folder);

/** LDGR's own passing files, which its own lines cover: it sees to those itself, so they are not judged unless git holds them. */
function scratch(rel) {
  const name = basename(rel);
  return /^ledger\.jsonl\.(lock|next)|\.tmp-\d+/.test(name) || ignoredKept().some((n) => (n.endsWith('*') ? name.startsWith(n.slice(0, -1)) : name === n));
}

/** Every file the two names are compared for, the ledger first, so that it is the one named. */
function judged(git, project, { linked, copyGoes }) {
  const heldNow = new Set([OLD, NEW].flatMap((folder) => git(['ls-files', '-z', '--', folder]).list));
  const first = (rel) => (rel.startsWith('ledger.') ? 0 : 1);
  return filesIn(project.dir, linked)
    .filter((rel) => !(copyGoes && rel === 'ldgr.mjs') && (!scratch(rel) || heldNow.has(named(OLD, rel)) || heldNow.has(named(NEW, rel))))
    .sort((x, y) => first(x) - first(y) || (x < y ? -1 : 1));
}

/** The files of the user's that git reads rules from, outside the folder that moves, the one that counts most first: where each is, and
 *  where its copy goes. A relative path in git's settings is read from the top of the work tree, as git reads it. */
function ruleFiles(root, git, { top, prefix }) {
  const folders = prefix.split('/').filter(Boolean).reduce((all, step) => [posix.join(all[0], step), ...all], ['']);
  return [['exclude', '.gitignore', 'core.excludesFile', 'ignore'], ['attributes', '.gitattributes', 'core.attributesFile', 'attributes']].flatMap(([kind, name, key, usual]) => {
    const set = git(['config', '--path', '--get', key]), own = resolve(root, git(['rev-parse', '--git-path', `info/${kind}`]).out);
    const everywhere = set.ok ? resolve(top, set.out) : join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'git', usual);
    const files = [[own, `.git/info/${kind}`], ...folders.map((f) => [join(top, f, name), posix.join(f, name), true]), [everywhere, `.git/everywhere-${kind}`]];
    return files.map(([file, to, inTree]) => ({ kind, file, to, inTree, text: inTree && !stat(file)?.isFile() ? '' : textOf(file) }));
  });
}

/** Writes the copies, with these lines added. Each attribute rule also sets a name of its own, so that git says which rules reach a
 *  file. The clone's own line for the new folder is left out: it is added or taken back according to the answer. */
function writeRules({ tree, rules, ownLine }, more) {
  const marked = [];
  rules.forEach((r, rank) => {
    const mark = (text, i) => (r.kind === 'attributes' && isRule(text) && !text.startsWith('[attr]') ? `${text} ldgr-at-${marked.push({ rank, source: r.file, line: i + 1, pattern: text }) - 1}` : text);
    const lines = [...linesOf(r.text), ...(more.get(r.file) ?? [])].filter((line) => !(r.to === '.git/info/exclude' && line === ownLine));
    mkdirSync(dirname(join(tree, r.to)), { recursive: true });
    writeFileSync(join(tree, r.to), lines.map(mark).join('\n'));
  });
  return marked;
}

/** For each path: the rule that decides whether it is ignored, its attributes, and the attribute rules that reach it. */
function ask(box, more, paths) {
  const { tree, top, rules, git } = box, marked = writeRules(box, more);
  const said = new Map(paths.map((p) => [p, { rule: null, attrs: {}, by: [] }]));
  const ignored = batch(git, ['check-ignore', '--no-index', '-v', '-n'], paths);
  for (let i = 0; i < ignored.length; i += 4) {
    const [source, line, pattern, path] = ignored.slice(i, i + 4), copy = resolve(tree, source);
    if (pattern) said.get(path).rule = { source: rules.find((r) => join(tree, r.to) === copy)?.file ?? join(top, relative(tree, copy)), line: Number(line), pattern };
  }
  const attrs = batch(git, ['check-attr', '-a'], paths);
  for (let i = 0; i < attrs.length; i += 3) {
    const [path, name, value] = attrs.slice(i, i + 3);
    if (name.startsWith('ldgr-at-')) said.get(path).by.push(marked[name.slice(8)]);
    else said.get(path).attrs[name] = value;
  }
  return said;
}

const hides = (rule) => Boolean(rule) && !rule.pattern.startsWith('!');

/** The files git would treat differently. The clone's own line is counted as it will be: there, when the folder is ignored as a whole and
 *  no rule says anything of the new name. */
function compare(said, files) {
  const whole = hides(said.get(OLD).rule) && !said.get(NEW).rule;
  const differ = files.flatMap((rel) => {
    const was = said.get(named(OLD, rel)), is = said.get(named(NEW, rel));
    const names = [...new Set([...Object.keys(was.attrs), ...Object.keys(is.attrs)])].filter((n) => was.attrs[n] !== is.attrs[n]);
    return names.length || (!whole && hides(was.rule) !== hides(is.rule)) ? [{ rel, names }] : [];
  });
  return { whole, differ };
}

// ---------- where they differ: the user's rules said again, or by hand ----------

/** The user's rules that name the old folder, said again for the new one: for each file, in their order, less those it holds already. */
function saidAgain(rules) {
  return new Map(rules.flatMap(({ file, text }) => {
    const lines = linesOf(text), held = new Set(lines.map((l) => l.trimEnd()));
    const add = lines.filter((l) => isRule(l) && NAMES_OLD.test(l)).map((l) => l.replaceAll(OLD, NEW)).filter((l) => !held.has(l.trimEnd()));
    return add.length ? [[file, add]] : [];
  }));
}
const toType = (add) => [...add].map(([file, lines], i) => `${i ? '  and' : 'add'} ${lines.length > 1 ? `these ${lines.length} lines` : 'this line'} at the end of ${file}:\n${lines.join('\n')}`).join('\n');

/** The attribute rule that counts, of those that reach a file and give one of these. */
const deciding = (by, names) => by.filter(({ pattern }) => pattern.split(/\s+/).slice(1).some((word) => names.includes(word.replace(/^[-!]/, '').split('=')[0])))
  .sort((a, b) => a.rank - b.rank || b.line - a.line)[0];

/** Which rule decides a file that differs, as the user's files are now. */
function whichRule({ rel, names }, said) {
  const [old, now] = [OLD, NEW].map((folder) => said.get(named(folder, rel))).map((s) => (names.length ? deciding(s.by, names) : s.rule));
  const at = !old || (!names.length && hides(now)) ? now : old;
  return [names.length ? `their attributes differ (${names.join(', ')})` : '', at ? `the rule "${at.pattern}" at ${at.source} line ${at.line} decides ${named(at === now ? NEW : OLD, rel)}` : '']
    .filter(Boolean).join(': ');
}

/** Refuses where git would treat a file differently under its new name; else says whether the folder is ignored as a whole. */
function judgeNames(box, { dir, linked }, files, again) {
  const paths = [OLD, NEW, ...files.flatMap((rel) => (rel ? [named(OLD, rel), named(NEW, rel)] : []))];
  box.git(['init', '-q', '--template=']);
  // The rule files inside the folder move with it, so they stand at both names.
  const rulesOnly = (from) => basename(from) !== '.git' && (stat(from).isDirectory() || /^\.git(ignore|attributes)$/.test(basename(from)));
  if (!linked) for (const name of [OLD, NEW]) cpSync(dir, join(box.tree, box.prefix, name), { recursive: true, filter: rulesOnly });
  const said = ask(box, new Map(), paths), now = compare(said, files);
  if (!now.differ.length) return now.whole;
  const add = saidAgain(box.rules), then = compare(ask(box, add, paths), files);
  const [left] = then.differ, one = left ?? now.differ[0];
  const once = left && add.size ? ` once your rules for ${OLD}/ are said again for ${NEW}/` : '';
  throw new Refused(`git would treat ${named(NEW, one.rel)} differently from ${named(OLD, one.rel)}${once} (${whichRule(one, said)}); nothing was changed`,
    `${left ? BY_HAND : toType(add)}\n  then: ${again}`);
}

/** Files with changes of the user's own, which the commit line must not take: a file of the kit that git holds, that differs from the
 *  last commit by more than upgrade itself does (`kit` says what it makes of each), and a rules file that now names the new folder. */
function theirsOf(here, git, kit, rules) {
  const changed = (path) => git(['status', '--porcelain', '--', path]).out !== '';
  const edited = Object.entries(kit).filter(([path, makes]) => {
    if (!git(['ls-files', '--error-unmatch', '--', path]).ok || !changed(path)) return false;
    const head = git(['cat-file', '--filters', `HEAD:./${path}`]);
    return !head.ok || readText(join(here, path)) !== makes(head.raw);
  }).map(([path]) => path);
  const ruled = rules.filter((r) => r.inTree && linesOf(r.text).some((l) => isRule(l) && l.includes(NEW)) && changed(r.file)).map((r) => relative(here, r.file));
  return [...edited, ...ruled];
}

/**
 * What git makes of the project, asked before anything moves. Refuses while git is part way through something, and where it would treat
 * a file differently under its new name. No git, nothing to ask. `line` is the clone's own ignore line, to be there when `whole`.
 */
export function gitView(project, { linked, copyGoes, kit }) {
  const { root, dir } = project, git = gitIn(root);
  const where = git(['rev-parse', '--show-toplevel', '--show-prefix']);
  if (!where.ok) return { git, unasked: gitAbove(root) };
  const [top, prefix] = where.out.split('\n'), here = join(top, prefix);
  judgeIdle(root, git);
  const rules = ruleFiles(root, git, { top, prefix });
  const again = `node ${shellQuote(join(homeOf(), 'ldgr.mjs'))} upgrade --project ${shellQuote(root)}`;
  const inside = rules.find((r) => r.text && r.file.startsWith(`${join(here, OLD)}${sep}`));
  if (inside) throw new Refused(`git reads rules from ${inside.file}, which would move with the folder; nothing was changed`, `${BY_HAND}\n  then: ${again}`);
  const ownLine = `/${prefix}${NEW}${linked ? '' : '/'}`, files = judged(git, project, { linked, copyGoes });
  const whole = inTemp('git', (tree) => {
    mkdirSync(join(tree, prefix), { recursive: true });
    const flags = [`--git-dir=${join(tree, '.git')}`, `--work-tree=${tree}`, '-c', `core.ignorecase=${git(['config', '--get', 'core.ignorecase']).out || 'false'}`,
      '-c', `core.excludesFile=${join(tree, '.git', 'everywhere-exclude')}`, '-c', `core.attributesFile=${join(tree, '.git', 'everywhere-attributes')}`];
    return judgeNames({ tree, top, prefix, rules, ownLine, git: gitIn(join(tree, prefix), flags) }, { dir, linked }, files, again);
  });
  return { git, theirs: theirsOf(here, git, kit, rules), exclude: rules[0].file, line: ownLine, whole };
}

/** The clone's own ignore file gets one line when git ignored the whole folder, and loses it when it did not: nobody's committed file is
 *  changed. */
export function keepIgnored({ exclude, line, whole }) {
  const now = line ? readText(exclude) ?? '' : '', lines = now.split('\n');
  if (!line || lines.includes(line) === whole) return [];
  mkdirSync(dirname(exclude), { recursive: true });
  writeAtomic(exclude, whole ? `${now}${now && !now.endsWith('\n') ? '\n' : ''}${line}\n` : lines.filter((l) => l !== line).join('\n'));
  return [whole ? `git ignored ${OLD}/, so ${NEW}/ is ignored too: added ${line} to ${exclude}`
    : `took ${line} out of ${exclude}: it is the line upgrade adds, and git did not ignore ${OLD}/ as a whole`];
}

// ---------- the line that commits the move ----------

/** The fewest paths that hold every file git is not to be given, and none that it is. */
function fewest(others, mine) {
  const up = (parts, n) => parts.slice(0, n).join('/');
  const holding = new Set(mine.flatMap((file) => file.split('/').map((_, n, parts) => up(parts, n))));
  return [...new Set(others.map((path) => {
    const parts = path.split('/');
    for (let n = 2; n < parts.length; n++) if (!holding.has(up(parts, n))) return up(parts, n);
    return path;
  }))].sort();
}

/** What git holds of the move, as paths under the new name: those to add, those to add by force, and those to leave out. */
function toCommit(root, git) {
  const index = git(['ls-files', '-z', '--', OLD, NEW]).list, head = git(['ls-tree', '-r', '-z', '--name-only', 'HEAD', '--', OLD]).list;
  const inOld = index.filter((f) => f === OLD || f.startsWith(`${OLD}/`));
  if (!inOld.length && !head.length) return null;
  const mine = [...new Set(index.map((f) => f.replace(OLD, NEW)))].filter((f) => stat(join(root, f)));
  if (!mine.length) return null;
  const ignored = new Set(git(['check-ignore', '--no-index', '-z', '--stdin'], mine.map((f) => `${f}\0`).join('')).list);
  const held = new Set(mine), others = git(['ls-files', '-z', '--others', '--exclude-standard', '--', NEW]).list.filter((f) => !held.has(f));
  return { inOld: inOld.length > 0, inHead: head.length > 0, mine, forced: mine.filter((f) => ignored.has(f)), left: fewest(others, mine),
    ledger: index.some((f) => f === OLD || f === NEW || /^\.(ledger|ldgr)\/ledger\.jsonl$/.test(f)) };
}

/** What a person commits, as one line to type: the two folders, and the files git holds that upgrade alone changed. */
function commitLines(root, git, theirs) {
  const move = toCommit(root, git);
  if (!move) return [];
  const { inOld, inHead, mine, forced, left, ledger } = move;
  const kit = [SETTINGS, GUARD, SKILL, ...DOCS].filter((path) => !theirs.includes(path) && git(['ls-files', '--error-unmatch', '--', path]).ok
    && !git(['diff', '--quiet', 'HEAD', '--', path]).ok);
  const words = (list) => list.map(shellQuote).join(' ');
  const plain = mine.length > forced.length ? [NEW, ...left.map((f) => `:(exclude,literal)${f}`)] : [];
  const all = [...(inOld ? [OLD] : []), ...plain, ...kit];
  // Never a bare `git add -A`, which would take everything in the project.
  const add = [...(all.length ? [`git add -A ${words(all)}`] : []), ...(forced.length ? [`git add -f ${words(forced)}`] : [])];
  const paths = words([...(inHead ? [OLD] : []), NEW, ...kit]);
  return [`git holds ${ledger ? 'the ledger as' : 'files of'} ${OLD}/ until you commit the move:`,
    `  cd ${[shellQuote(root), ...add].join(' && ')} && git commit -m "ldgr: ${OLD}/ is now ${NEW}/" -- ${paths}`,
    '  everyone who pulls it needs the program installed',
    ...(left.length ? [`left out of that line, as git did not hold them: ${left.join(', ')}`] : [])];
}

/** What is said of git after the move: `commit`, the line that commits it; `back`, what the way back says of the files in `written`,
 *  whose lines upgrade has just put right. */
export function gitLines(root, { git, unasked, theirs = [] }, written) {
  // Never the old lines from git: the program they name went with the move, and the installed one works either way.
  const way = written.map((path) => `${path} keeps its new lines then: the installed program reads ${OLD}/ too`);
  if (unasked !== undefined) return { commit: unasked ? [`git could not be asked about ${NEW}/: look at git status before you commit`] : [], back: way };
  const commit = commitLines(root, git, theirs);
  // A change of the person's own to one of these is named only where it holds, or held, lines of LDGR's and there is a line to commit.
  const meant = (path) => !DOCS.includes(path) || (commit.length > 0 && (written.includes(path) || newLines(git(['cat-file', '--filters', `HEAD:./${path}`]).raw).n > 0));
  const own = theirs.filter(meant);
  return { commit: [...commit, ...(own.length ? [`also commit, by hand and after a look, what held changes of your own before upgrade: ${own.join(', ')}`] : [])], back: way };
}
