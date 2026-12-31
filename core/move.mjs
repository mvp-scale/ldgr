// `upgrade` moves an older project: .ledger/ becomes .ldgr/ by one rename, so the ledger is never rewritten or copied. Everything that could
// stop it is judged before anything is written. The kit is changed before the rename, to run the installed program, which reads either
// folder: stopped at any point the project works, and `upgrade` again finishes. A project already in .ldgr/ that still holds a copy of the
// program is finished the same way, without the rename. Last, the lines LDGR itself wrote in AGENTS.md and CLAUDE.md name the new place.
import { accessSync, closeSync, constants, existsSync, fsyncSync, lstatSync, mkdirSync, openSync, readFileSync, readdirSync, readlinkSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { DOCS, GUARD, SETTINGS, SKILL, isKits, kitFiles, movedHooks, mustBeWritable, newLines, readText, sha } from './agents.mjs';
import { TOOL, VERSION } from './assets.mjs';
import { gitLines, gitView, inTemp, keepIgnored } from './gitmove.mjs';
import { homeOf, realOf } from './home.mjs';
import { Refused, ignoreKept, isInstall, load, openProject, projectIn, readConfig, shellQuote, updateConfig, wholePin, withLock, writeAtomic } from './store.mjs';

const OLD = '.ledger', NEW = '.ldgr';
const AFTER = { copy: null, folder: `${NEW}/` };

export const versionIn = (text) => /^\/\/ ldgr (\d+)\.(\d+)\.(\d+)$/m.exec(text.slice(0, 300))?.slice(1).map(Number) ?? null;
export const older = (a, b) => { for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] < b[i]; return false; };
const MINE = VERSION.split('.').map(Number);

const there = (path) => { try { lstatSync(path); return true; } catch { return false; } };
const isLink = (path) => { try { return lstatSync(path).isSymbolicLink(); } catch { return false; } };
const inLedger = (path) => path.split(sep).some((part) => part === OLD || part === NEW);
const no = (why, fix) => { throw new Refused(why, fix); };
const cannotMove = (old, why) => no(`${old.dir} could not be moved (${why}); it is where it was`, 'it is read as it is through 3.x');

// ---------- what could stop it ----------

/** A project that must stay where it is. */
function judgePlace({ root }) {
  if (inLedger(root) || inLedger(realOf(root))) no(`${root} is inside a ledger's folder, so its ${OLD}/ stays as it is; nothing was changed`, 'it is read as it is through 3.x');
  const to = join(root, NEW);
  if (isInstall(to)) no(`${to} is where the program is installed, so ${OLD}/ cannot move there; nothing was changed`, 'it is read as it is through 3.x; to move it, put the project in a folder of its own');
}

/** The project's own copy of the program: null when there is none, else whether it is ours. Never the running one, nor a newer one. */
function judgeCopy(project) {
  const file = join(project.dir, 'ldgr.mjs'), home = join(homeOf(), 'ldgr.mjs');
  if (!there(file)) return null;
  if (realOf(TOOL) === realOf(file) && realOf(file) !== realOf(home)) {
    const run = `node ${shellQuote(home)} upgrade --project ${shellQuote(project.root)}`;
    no('this is the project\'s own copy of the tool; nothing was changed', existsSync(home) ? `run the installed one: ${run}` : `node ${shellQuote(file)} install\n  then: ${run}`);
  }
  const have = versionIn(readText(file) ?? '');
  if (have && older(MINE, have)) no(`the project has ${have.join('.')}, which is newer than this ${VERSION}; nothing was changed`, 'upgrade with the newer tool');
  return { ours: Boolean(have) };
}

/** The installed program, which is what runs the project from now on. */
function judgeProgram() {
  const home = join(homeOf(), 'ldgr.mjs'), install = `in your own terminal: node ${shellQuote(TOOL)} install`;
  const text = existsSync(home) ? readText(home) : null;
  if (text === null) no(`${home} is not there, so the project would be left with no program; nothing was changed`, install);
  const have = versionIn(text);
  if (!have) no(`${home} is not a copy of this tool; nothing was changed`, `move it away, then ${install}`);
  if (older(have, MINE)) no(`${home} is ${have.join('.')}, older than this ${VERSION}; nothing was changed`, install);
}

/** A link inside the folder that leads there by the folder's own name would lead nowhere after the rename. */
function judgeInside(old, dir = old.dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) judgeInside(old, path);
    if (!entry.isSymbolicLink()) continue;
    const text = readlinkSync(path), leads = resolve(dirname(path), text);
    if (leads.startsWith(`${old.dir}${sep}`) && (isAbsolute(text) || text.split(sep).includes(OLD))) cannotMove(old, `${relative(old.dir, path)} is a link that leads through ${OLD}/`);
  }
}

/** A linked .ledger may be moved, as a link, only when it leads to a folder that is nobody's ledger by its name. */
function judgeMove(old) {
  if (isLink(old.dir) && inLedger(realpathSync(old.dir))) {
    no(`${old.dir} leads into another ledger folder, ${realpathSync(old.dir)}; nothing was changed`, 'it is read as it is through 3.x; leave it, or give this project a folder of its own');
  }
  judgeInside(old);
}

function mustWrite(path) {
  try { accessSync(path, constants.W_OK | constants.X_OK); } catch (e) { no(`${path} cannot be written (${e.code}); nothing was changed`, `make ${shellQuote(path)} writable, then run the command again`); }
}

// ---------- the kit's files: planned before anything is written ----------

const commandsIn = (settings) => Object.values(settings?.hooks ?? {}).flat().flatMap((group) => group?.hooks ?? []).map((hook) => String(hook?.command ?? ''));

/** The settings' hooks that run a copy, made to run the installed program: that one place is changed and no hook is ever added. `left` are
 *  those that still run a copy, because they are not as the kit wrote them. */
function planHooks(root) {
  const old = readText(join(root, SETTINGS));
  if (old === null || !old.trim()) return { text: old, n: 0, left: [] };
  try { JSON.parse(old); } catch (e) { no(`${SETTINGS} is not valid JSON (${e.message.split('\n')[0]}); nothing was written`, 'repair the file, then run upgrade again'); }
  const { text, n } = movedIn(old);
  return { text, n, left: commandsIn(JSON.parse(text)).filter((c) => /\.(ledger|ldgr)\/ldgr\.mjs/.test(c)) };
}

/** Settings with the kit's hooks made to run the installed program, and how many were. */
const movedIn = (settings) => movedHooks().reduce(({ text, n }, [was, now]) => {
  const parts = text.split(JSON.stringify(was));
  return { text: parts.join(JSON.stringify(now)), n: n + parts.length - 1 };
}, { text: settings, n: 0 });

const keptNote = {
  guard: (path) => `kept your ${path}: it was edited; check that it guards ${NEW}/`,
  skill: (path, text) => (text.includes(`${OLD}/`) ? `kept your ${path}: it was edited; it still names ${OLD}/` : null),
};

/** Whether a guard stops an edit of a ledger in .ldgr/: asked of the guard itself, about a stand-in ledger of its own. */
function guards(file) {
  return inTemp('guard', (probe) => {
    const ledger = join(probe, NEW, 'ledger.jsonl');
    mkdirSync(dirname(ledger));
    writeFileSync(ledger, '');
    const input = JSON.stringify({ tool_name: 'Edit', tool_input: { file_path: ledger }, cwd: probe });
    return spawnSync(process.execPath, [file], { cwd: probe, input, env: { ...process.env, CLAUDE_PROJECT_DIR: probe }, timeout: 10000 }).status === 2;
  });
}

/** Where an edited guard is kept, beside the one that takes its place: never over another file of theirs. */
function asideOf(root, current) {
  for (let n = 1; ; n++) {
    const path = GUARD.replace(/\.mjs$/, `.yours${n > 1 ? `-${n}` : ''}.mjs`), there = readText(join(root, path));
    if (there === null || there === current) return path;
  }
}

/** The guard and the skill: replaced where they are still as the kit wrote them, never made where there is none. An edited guard that
 *  does not guard .ldgr/ is put aside, for the ledger is never left unguarded. */
function planFiles(root, config) {
  const record = config.claude ?? {};
  return kitFiles(config.modules, AFTER).flatMap(([key, path, text]) => {
    const current = readText(join(root, path));
    if (current === null) return [];
    const write = current !== text && isKits(key, current, record);
    if (key === 'guard' && !write && current !== text && !guards(join(root, path))) return [{ key, path, text, current, write: true, same: true, aside: asideOf(root, current) }];
    return [{ key, path, text: write ? text : current, write, same: write || current === text, note: write || current === text ? null : keptNote[key](path, current) }];
  });
}

function planKit(project) {
  const { root } = project, config = readConfig(project);
  const hooks = planHooks(root), files = planFiles(root, config);
  for (const path of [...(hooks.n ? [SETTINGS] : []), ...files.filter((f) => f.write).flatMap((f) => [f.path, ...(f.aside ? [f.aside] : [])])]) mustBeWritable(root, path);
  const record = config.claude && { ...config.claude, ...Object.fromEntries(files.filter((f) => f.same).map((f) => [f.key, sha(f.text)])) };
  const changed = record && JSON.stringify(record) !== JSON.stringify(config.claude);
  return { hooks, files, record: changed ? record : null };
}

function writeKit(project, { hooks, files, record }) {
  const out = [];
  const put = (path, text, said) => { writeAtomic(join(project.root, path), text); out.push(said); };
  if (hooks.n) put(SETTINGS, hooks.text, `updated ${SETTINGS}: ${hooks.n} ${hooks.n === 1 ? 'hook runs' : 'hooks run'} the installed program`);
  for (const f of files.filter((f) => f.write)) {
    if (f.aside) writeAtomic(join(project.root, f.aside), f.current);           // theirs first, so that it is never lost
    put(f.path, f.text, f.aside ? `your edited ${f.path} did not guard ${NEW}/: the new guard is in its place, yours is kept beside it as ${f.aside}` : `updated ${f.path}`);
  }
  if (record) updateConfig(project, { claude: record });
  return out;
}

/** Lines of the project's own files that still name the old folder, leaving out what is said of them already. */
function stillNaming(root, { hooks, files }) {
  const said = hooks.left.map((c) => JSON.stringify(c));
  const planned = { [SETTINGS]: hooks.text, ...Object.fromEntries(files.map((f) => [f.path, f.note ? '' : f.text])) };
  const found = [...DOCS, SETTINGS, '.claude/settings.local.json', SKILL].flatMap((path) => {
    const lines = String(planned[path] ?? readText(join(root, path)) ?? '').split('\n')
      .flatMap((line, i) => (line.includes(`${OLD}/`) && !said.some((c) => line.includes(c)) ? [i + 1] : []));
    return lines.length ? [`${path} ${lines.length > 1 ? 'lines' : 'line'} ${lines.join(', ')}`] : [];
  });
  return found.length ? [`still naming ${OLD}/: ${found.join('; ')}`] : [];
}

// ---------- AGENTS.md and CLAUDE.md: LDGR's own lines only ----------

/** Puts LDGR's own lines right in each of the two that is a plain file and can be written: a link or a read-only one is its person's to
 *  change. Read and written a byte a character, so no other byte changes. One that cannot be done stays, and is named as still naming. */
export function renameLines(root) {
  return DOCS.flatMap((name) => {
    const path = join(root, name);
    try {
      const is = lstatSync(path);
      if (!is.isFile() || is.nlink > 1) return [];
      accessSync(path, constants.W_OK);
      const { text, n } = newLines(readFileSync(path, 'latin1'));
      if (!n) return [];
      writeAtomic(path, Buffer.from(text, 'latin1'));
      return [{ name, said: `${name}: ${n} ${n === 1 ? 'line now names' : 'lines now name'} ${NEW}/` }];
    } catch { return []; }
  });
}

// ---------- the move ----------

/** Why this version cannot read the ledger, or null. */
function unreadable(project) {
  const { chain } = load(project);
  return chain.ok ? null : chain;
}
function mustRead(project) {
  const chain = unreadable(project);
  if (chain) no(`this version cannot read the ledger, so nothing was changed: ${chain.error}`, wholePin(project, chain.fix));
}

/** What upgrade itself makes of each of the kit's files, given what the file held before: by this a change of the user's own is told. */
const madeBy = (project) => ({ [SETTINGS]: (was) => movedIn(was).text,
  ...Object.fromEntries(kitFiles(readConfig(project).modules, AFTER).map(([, path, text]) => [path, () => text])),
  ...Object.fromEntries(DOCS.map((path) => [path, (was) => newLines(was).text])) });

/** Everything that can be known before the first write. */
function judge(project) {
  const moving = basename(project.dir) === OLD;
  if (moving) judgePlace(project);
  const copy = judgeCopy(project);
  judgeProgram();
  if (moving) judgeMove(project);
  if (moving) mustWrite(project.root);
  mustWrite(project.dir);
  planKit(project);                                                           // refused here if it cannot be written, and planned again under the lock
  mustRead(project);
  const link = isLink(project.dir) ? realpathSync(project.dir) : null;
  return { project, moving, copy, link, view: gitView(project, { linked: Boolean(link), copyGoes: Boolean(copy?.ours && !link), kit: madeBy(project) }) };
}

/** The one step: before it the old project is whole, after it the new one. Read again from its new place, and put back if it cannot be. */
function rename(old) {
  const moved = projectIn(old.root, join(old.root, NEW));
  try { renameSync(old.dir, moved.dir); } catch (e) { cannotMove(old, e.code ?? e.message); }
  let fd = null;
  try { fd = openSync(old.root, 'r'); fsyncSync(fd); } catch { /* not supported here */ } finally { if (fd !== null) closeSync(fd); }
  let why;
  try { why = unreadable(moved)?.error; } catch (e) { why = e.message; }
  if (why) {
    renameSync(moved.dir, old.dir);
    cannotMove(old, why);
  }
  rmSync(moved.lock, { force: true });                                         // ours, which went with the folder
  return moved;
}

/** The copy goes last, when nothing names it. One that is not ours stays, and so does one behind a link, which others may use. */
function dropCopy(project, { copy, link }) {
  const file = join(project.dir, 'ldgr.mjs'), name = `${NEW}/ldgr.mjs`;
  if (!copy || !there(file)) return { removed: [], kept: [] };                 // gone already, to another upgrade: that is no failure
  if (!copy.ours) return { removed: [], kept: [`kept ${name}: it is not a copy of this tool`] };
  if (link) return { removed: [], kept: [`kept ${name}: ${OLD} was a link, so ${NEW} is now the same link to ${link}, which others may use`] };
  try { rmSync(file); } catch (e) {
    if (e.code === 'ENOENT') return { removed: [], kept: [] };
    no(`the move is made, but ${name} could not be removed (${e.code ?? e.message})`, `make ${shellQuote(project.dir)} writable, then run upgrade again to finish`);
  }
  return { removed: [`removed ${name}: ${join(homeOf(), 'ldgr.mjs')} runs this project`], kept: [] };
}

/** What is said of hooks that still run a copy which, after the move, is not where they look. */
function leftHooks(root, { left }) {
  if (!left.length) return [];
  const [named] = /\.(ledger|ldgr)\/ldgr\.mjs/.exec(left[0]);
  return [`kept ${left.length} hook(s) in ${SETTINGS} that still run ${named}: not as the kit wrote them. That file is gone: remove them, then: node ${shellQuote(join(homeOf(), 'ldgr.mjs'))} claude on --project ${shellQuote(root)}`];
}

/** The steps that write, under the lock every writer takes. `told` is what the project should be told besides, read once it has moved. */
function act(plan, told) {
  const { moving, view } = plan;
  let { project } = plan;
  const { root } = project;
  // What another could have changed while the lock was waited for.
  if (moving && there(join(root, NEW))) openProject(root);
  mustRead(project);
  const kit = planKit(project);
  const ignored = keepIgnored(view);
  const out = writeKit(project, kit);
  if (moving) project = rename(project);
  ignoreKept(project);
  const lines = renameLines(root);                                            // after the rename, so a refused move leaves them alone
  const { removed, kept } = dropCopy(project, plan);
  const notes = [...kept, ...leftHooks(root, kit.hooks), ...kit.files.flatMap((f) => (f.note ? [f.note] : [])), ...stillNaming(root, kit)];
  const git = gitLines(root, view, lines.map((l) => l.name));
  return [
    moving ? `moved: ${join(root, OLD)}/ is now ${project.dir}/; the ledger was not touched` : `finished the move to ${NEW}/; the ledger was not touched`,
    ...out, ...lines.map((l) => l.said), ...removed, ...notes, ...ignored, ...git.commit,
    `to go back, a person types: mv ${shellQuote(project.dir)} ${shellQuote(join(root, OLD))}`,
    ...git.back,
    ...(removed.length ? [`the program that folder held does not come back with it; the installed one reads ${OLD}/ too: node ${shellQuote(join(homeOf(), 'ldgr.mjs'))} go --project ${shellQuote(root)}`] : []),
    ...told(project),
    'restart any `serve` of this project',
  ];
}

/** What could stop it, judged before the lock. Another upgrade may move the folder meanwhile: what was read of it then is not true. */
function judged(project) {
  try { return judge(project); } catch (e) {
    if (!there(project.dir)) no('the ledger moved while this command waited, so nothing was written', 'run it again');
    throw e;
  }
}

/** Moves a project in .ledger/ to .ldgr/, or finishes a move that was stopped. */
export function move(project, told) {
  const plan = judged(project);
  return withLock(project.lock, () => act(plan, told));
}
