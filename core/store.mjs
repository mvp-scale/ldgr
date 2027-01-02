// Everything that touches a project's files: finding it, its settings, its released contract, and the ledger itself. This is the only
// writer of ledger.jsonl: one writer at a time (a lock naming its process), each line checked by the engine and chained to the one
// before, fsynced, and the head pin moved after it.
import { accessSync, chmodSync, closeSync, constants, existsSync, fsyncSync, realpathSync, linkSync, lstatSync, openSync, readFileSync, readdirSync, readlinkSync, renameSync, rmSync, statSync, truncateSync, unlinkSync, writeFileSync, writeSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import YAML from 'yaml';
import { Violation, apply, empty, hashOf, isAmount, needsOwner, ownSettings, repeatOf, replay, runsBy, serialise } from './engine.mjs';
import { homeOf, realOf } from './home.mjs';
import { signedBytes } from './owner.mjs';
import { TEMPLATE, TOOL, VERSION } from './assets.mjs';
import { missingProof } from './proof.mjs';
import MODULES from '../modules/index.mjs';


export class Refused extends Error {
  constructor(message, fix) {
    super(message);
    this.fix = fix;
  }
}

/** A line that only the owner may write, and nobody has signed it: what it is, and the key that must sign, or null when none is set. */
export class NeedsOwner extends Refused {
  constructor(said, key) {
    super(`this needs the owner: ${said}`, 'the owner runs it in their own terminal');
    this.said = said;
    this.key = key;
  }
}
/** What the owner typed their passphrase for in this process: `said`, the words they were shown (null: the key line, or a script signing
 *  its own project), and how to sign. Nothing is signed unless this is set. */
let owner = null;
export function signWith(next) { owner = next; }

/** A path or word as it is typed in a shell. */
export const shellQuote = (s) => (/^[\w@%+=:,./-]+$/.test(s) ? String(s) : `'${String(s).replace(/'/g, `'\\''`)}'`);

export function parseYaml(file) {
  try {
    return YAML.parse(readFileSync(file, 'utf8'));
  } catch (e) {
    throw new Refused(`${basename(file)} is not valid YAML: ${e.message.split('\n')[0]}`, `fix ${shellQuote(file)}`);
  }
}

export { MODULES };
export const moduleById = (id) => MODULES.find((m) => m.id === id);

export const isObject = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

// ---------- writing a file safely ----------

/** The file a path really names, following links even to a file that is not there yet. */
export function linkTarget(file) {
  let p = file;
  for (let i = 0; i < 40; i++) {
    let s;
    try { s = lstatSync(p); } catch { return p; }
    if (!s.isSymbolicLink()) return p;
    p = resolve(dirname(p), readlinkSync(p));
  }
  throw new Refused(`${file} is a link that leads to itself`, 'repair the link');
}

function writeAll(fd, data) {
  const buf = Buffer.from(data);
  for (let at = 0; at < buf.length;) at += writeSync(fd, buf, at);
}
function durable(file, flags, data, mode) {
  const fd = openSync(file, flags, mode);
  try { writeAll(fd, data); fsyncSync(fd); } finally { closeSync(fd); }
}
/** Replaces a file in one step, writing through a link and keeping the file's permissions. */
export function writeAtomic(file, data) {
  const target = linkTarget(file);
  let mode = null;
  try { mode = statSync(target).mode & 0o7777; } catch { /* a new file */ }
  const tmp = `${target}.tmp-${process.pid}`;
  try {
    durable(tmp, 'w', data, mode ?? 0o666);
    if (mode !== null) chmodSync(tmp, mode);
    renameSync(tmp, target);
  } catch (e) {
    try { rmSync(tmp, { force: true }); } catch { /* the first error is the one to report */ }
    throw e;
  }
  // The rename itself is made durable too, where the system lets a folder be synced.
  let fd = null;
  try { fd = openSync(dirname(target), 'r'); fsyncSync(fd); } catch { /* not supported here */ } finally { if (fd !== null) closeSync(fd); }
}

// ---------- projects and their settings ----------

/** The paths of a project whose ledger folder is `dir` (normally <root>/.ledger). */
export function projectIn(root, dir) {
  const ledger = join(dir, 'ledger.jsonl');
  return { root, dir, config: join(dir, 'config.yaml'), ledger, head: `${ledger}.head`, next: `${ledger}.next`, lock: `${ledger}.lock` };
}
export function projectAt(root) {
  const r = whole(root);
  return projectIn(r, join(r, '.ledger'));
}
/** A project's ledger folder as it is typed from its root, so that what a message says to open or restore is there. */
export const folderOf = (p) => `${relative(p.root, p.dir) || '.'}/`;
/** Which program a project uses and what its ledger's folder is called, by what the project holds: never by the file that is running.
 *  `copy` is its own program, which older versions gave each project, or null. Every printed command and written text asks here. */
export function programOf(p) {
  const folder = folderOf(p);
  // A copy left in a project's own .ldgr/ is one `upgrade` kept, and may be too old to know the folder: the installed program runs it.
  return { folder, copy: folder !== `${NEW}/` && existsSync(join(p.dir, 'ldgr.mjs')) ? `${folder}ldgr.mjs` : null };
}

const NEW = '.ldgr', OLD = '.ledger';
const there = (path) => { try { lstatSync(path); return true; } catch { return false; } };
const has = (dir, ...files) => files.some((f) => existsSync(join(dir, f)));
/** A folder with a ledger, or with the pin of one that is lost, which must be refused and never taken for nothing. */
const holdsLedger = (dir) => has(dir, 'ledger.jsonl', 'ledger.jsonl.head');
/** Whether this is itself the folder a ledger is kept in. Its pin tells: others have files called ledger.jsonl too. */
export const isLedgerFolder = (dir) => has(dir, 'ledger.jsonl.head');
/** A ledger's folder beyond doubt, with its settings beside the pin: a stray file in somebody's backup/ is not one. */
export const isWholeLedgerFolder = (dir) => isLedgerFolder(dir) && has(dir, 'config.yaml');
/** The folder we are in. The system names only where a link led, and that hides a .ldgr/ gone into through one: then it is the way we came.
 *  Any other link is a shortcut, and we are where it leads. */
export function whereWeAre() {
  let now;
  try { now = process.cwd(); } catch { throw new Refused('the folder you are in no longer exists; nothing was changed', 'cd to your project\'s folder, or name it whole: --project /path/to/your/project'); }
  const typed = process.env.PWD ?? '';
  return isAbsolute(typed) && typed.split(sep).includes(NEW) && realOf(typed) === realOf(now) ? typed : now;
}
/** A path as it was typed, made whole from there. One that is whole already asks nothing of the folder we are in, which may be gone. */
const whole = (path) => (isAbsolute(path) ? resolve(path) : resolve(whereWeAre(), path));
/** The folder that holds the outermost .ldgr/ this path is in or at, or null: as it is typed, or else where its links lead. */
export function aboveLdgr(path) {
  for (const at of [whole(path), realOf(whole(path))]) {
    const parts = at.split(sep), n = parts.indexOf(NEW);
    if (n >= 0) return parts.slice(0, n).join(sep) || sep;
  }
  return null;
}
/** Where a shared install may be: the home, and the user's own .ldgr/ also while LDGR_HOME names another. */
const installs = () => [homeOf(), homeOf({})].map((at) => realOf(resolve(at)));
/** Whether this folder has a .ldgr/ of its own that is not the shared install: a project's, whole or damaged. What holds a ledger, or a project's settings, is no install. */
export const isInstall = (dir) => installs().includes(realOf(dir));
export const ownsLdgr = (root) => there(join(root, NEW)) && (holdsLedger(join(root, NEW)) || has(join(root, NEW), 'config.yaml') || !isInstall(join(root, NEW)));

const noLedger = (dir) => new Refused(`${dir}${sep} holds no ledger`, 'name the folder that holds it, such as --project .ldgr/v0, or put it back from version control');
/** The project in a .ldgr/, or in a folder of its own inside one, such as .ldgr/v0. With a second ledger beside or inside it, nobody can tell
 *  which is meant. */
function projectOf(above, dir) {
  const others = [dir, ...(realOf(dir) === realOf(join(above, NEW)) ? [above] : [])].filter((at) => holdsLedger(join(at, '.ledger')));
  if (others.length) throw new Refused(`${others[0]} holds two ledgers, .ldgr/ and .ledger/`, 'move the one you do not use out of the folder');
  return projectIn(above, dir);
}
/** An older project's .ledger/, hidden by a .ldgr beside it that holds no ledger, itself or one folder down: refused, with how to
 *  get the new one out of the way. */
export function refuseBeside(root) {
  const now = join(root, NEW), old = join(root, '.ledger');
  if (!ownsLdgr(root) || !holdsLedger(old) || holdsLedger(now)) return;
  if (statSync(now, { throwIfNoEntry: false })?.isDirectory() && readdirSync(now).some((name) => holdsLedger(join(now, name)))) return;
  throw new Refused(`${now} holds no ledger, and ${old}/ beside it does; nothing was changed`, `move the new one away: mv ${shellQuote(now)} ${shellQuote(`${now}.aside`)}`);
}
/** The project of this very folder, or null. A .ldgr/ is a project, the shared install, or an error: passed over, its work would land in
 *  another project. Nor is a ledger's own folder ever walked out of. A .ledger/ is a project's as it was named before. */
function projectHere(path) {
  const root = whole(path), above = aboveLdgr(root), now = join(root, NEW), old = projectAt(root);
  if (holdsLedger(root) && above) return projectOf(above, root);
  if (isLedgerFolder(root) && basename(root) !== basename(old.dir)) throw new Refused(`${root} is a ledger's own folder`, 'run it from the project this belongs to, or name that with --project <dir>');
  if (!ownsLdgr(root)) return there(old.dir) ? old : null;
  refuseBeside(root);
  if (!holdsLedger(now) && !has(now, 'config.yaml')) throw noLedger(now);
  return projectOf(root, now);
}
/** An existing ldgr project. A .ledger/ folder without a config.yaml belongs to something else and is never touched. */
export function openProject(root) {
  const p = projectHere(root);
  if (!p && aboveLdgr(root)) throw noLedger(whole(root));
  if (!p) throw new Refused(`no .ldgr/ in ${whole(root)}`, `ldgr init --project ${shellQuote(whole(root))}`);
  // A .ledger/ without a config.yaml belongs to something else, as far as anybody can tell.
  if (basename(p.dir) === OLD && !existsSync(p.config)) throw new Refused(`${p.dir} has no config.yaml, so it is not an ldgr ledger; nothing was touched`, 'point --project at a folder set up with ldgr init');
  if (settingsDamage(p)) throw damaged(p, damage(p));
  const { copy } = programOf(p);
  runsBy(copy && `node ${shellQuote(copy)}`);
  return p;
}

/** The project at or nearest above `from`, or null when no folder up to the top holds one. */
export function nearestProject(from = whereWeAre()) {
  let d = resolve(from);
  for (;;) {
    if (projectHere(d)) return openProject(d);
    const up = dirname(d);
    if (up === d) return null;
    d = up;
  }
}

/** The nearest folder at or above `from` that holds a project. */
export function findProject(from = whereWeAre()) {
  return nearestProject(from) ?? throwNone(from);
}
const throwNone = (from) => { throw new Refused(`no .ldgr/ here or above ${resolve(from)}`, 'run ldgr init, or name the project with --project <dir>'); };

/** A command that waited, or read, while `upgrade` moved the folder under it. */
const folderGone = () => new Refused('the ledger moved while this command waited, so nothing was written', 'run it again');

/** Whether the project's own recorded decision last switched a module off. */
function switchedOff(project, id) {
  let text = '';
  try { text = readFileSync(project.ledger, 'utf8'); } catch { /* no ledger, so nothing was switched */ }
  if (!text.includes(`"module ${id} off`)) return false;
  const turns = text.split('\n').filter((line) => line.includes(`"module ${id} `)).flatMap((line) => {
    try { const l = JSON.parse(line); return l.kind === 'decision' && l.evidence?.[0]?.type === 'config' ? [l.text] : []; } catch { return []; }
  });
  return turns.at(-1)?.startsWith(`module ${id} off`) ?? false;
}

/** The settings, and no way past a project whose files are damaged: what every command reads first. \`given\` is what was typed after it. */
export function readSound(project, cmd, given) {
  const config = readConfig(project);
  refuseDamaged(project, cmd, given);
  if (cmd === 'check' || cmd === 'verify') sayExtras(project);
  return config;
}

export function readConfig(project) {
  if (!existsSync(project.dir)) throw folderGone();
  const c = parseYaml(project.config);
  const wrong = (why) => { throw new Refused(`config.yaml: ${why}`, `fix ${shellQuote(project.config)}`); };
  if (!isObject(c)) wrong('it holds no settings');
  c.modules ??= [];
  if (!Array.isArray(c.modules)) wrong('modules is a list');
  for (const id of c.modules) if (!moduleById(id)) wrong(`unknown module "${id}" (known: ${MODULES.map((m) => m.id).join(', ')})`);
  // A core module is on wherever the project has not switched it off itself. `unlisted` names those the file does not list: nothing is
  // written for them, and the view holds what it held.
  const unlisted = MODULES.filter((m) => m.core && !c.modules.includes(m.id) && !switchedOff(project, m.id)).map((m) => m.id);
  c.modules.push(...unlisted);
  Object.defineProperty(c, 'unlisted', { value: unlisted });
  if (c.budget != null && !isAmount(c.budget)) wrong(`budget must be a number of zero or more, not ${JSON.stringify(c.budget)}`);
  c.name = String(c.name ?? basename(project.root));
  return c;
}

/** Changes named settings and keeps the rest of the file: comments, large numbers, its permissions and any link to it. */
export function updateConfig(project, changes) {
  const Y = YAML;
  const doc = Y.parseDocument(readFileSync(project.config, 'utf8'), { intAsBigInt: true });
  for (const [k, v] of Object.entries(changes)) {
    if (v === undefined) doc.delete(k);
    else doc.set(k, v);
  }
  writeAtomic(project.config, doc.toString({ lineWidth: 0 }));
}

// ---------- the contract: versioned YAML; a released version is never edited ----------

const RELEASE = 'release.yaml';
const fingerprint = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');

// The one list of what a version's folder holds for the contract. Every reader of it asks here, and so does the check, so a file is
// never both: what is read is a fault when added, changed or removed after a release, and litter is never opened.
/** What editors and file managers leave about, and any hidden file but among the capabilities, where every name is read. */
export const isLitter = (file) => /(^|\/)(\.DS_Store|Thumbs\.db|\.[^/]*\.sw[a-p]|\.#[^/]*|#[^/]*#|[^/]*~)$/.test(file) || (/(^|\/)\.(?!\.?(\/|$))/.test(file) && !file.startsWith('capabilities/'));

// ---------- the Claude guard a project has ----------

export const GUARD = '.claude/skills/ldgr/guard.mjs';
export const sha = (text) => createHash('sha256').update(text).digest('hex');
export const readText = (file) => (existsSync(file) ? readFileSync(file, 'utf8') : null);
/** Files an earlier kit wrote without recording them: unchanged, they are the kit's to bring up to date. */
export const SHIPPED = { guard: ['0f5bce447a81670df79d3e10bacd9aae2a26bb4fb60476907c4a325aa9d496be', 'c047487c538f72e04cef5ac3581f14afe1cfe174f7125e21a463f96ba10219ad', 'b8c325d61723f9c068d09ab22792d60b8845a9038cda0b282d59c8f734d5f282',
  '590ea8e199c84618d36de61a0023a19ff3c10a30ea5800688bb44cf9965153eb'] };
/** A fix that has an agent write into .ldgr/plugins/, which each guard before 3.2.0 refuses, asks for the new one first while such a
 *  guard is in place. `claude on` brings it, but keeps an edited one (one of the kit's that says nothing of plugins), so that one a
 *  person moves aside. */
export function guardFirst(root, fix) {
  const text = readText(join(root, GUARD)) ?? '';
  if (SHIPPED.guard.includes(sha(text))) return `ldgr claude on, as your guard is old, then ${fix}`;
  if (!text.includes('ldgr guard:') || text.includes('plugins')) return fix;
  return `a person moves ${GUARD} aside and runs ldgr claude on, as your edited guard is old, then ${fix}`;
}
/** Whether the contract reads a file of this name: a .yaml where it looks. */
export const isRead = (file) => !isLitter(file) && /^((rules|capabilities)\/)?[^/]*\.yaml$/.test(file);

export function filesOf(dir) {
  const out = [];
  const walk = (d) => {
    for (const n of readdirSync(d).sort()) {
      const p = join(d, n);
      if (isLitter(relative(dir, p).split(sep).join('/'))) continue;
      let s;
      try { s = statSync(p); } catch {
        if (`${relative(dir, p)}${sep}`.startsWith(`patterns${sep}`)) continue;   // nothing there is looked at
        throw new Refused(`${relative(dirname(dir), p)} is a link to nothing`, 'remove the link, or restore the file it names');
      }
      if (s.isDirectory()) walk(p);
      else out.push(p);
    }
  };
  walk(dir);
  return out.map((p) => relative(dir, p).split(sep).join('/')).filter((p) => p !== RELEASE);
}

const versionNumbers = (v) => v.slice(1).split('.').map(Number);

/** Every version folder under the ledger's contract/, oldest first, each with its release record when it has one. */
export function versions(project) {
  const dir = join(project.dir, 'contract');
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((n) => /^v\d+\.\d+$/.test(n))
    .sort((a, b) => { const [x, y] = [versionNumbers(a), versionNumbers(b)]; return x[0] - y[0] || x[1] - y[1]; })
    .map((name) => ({ name, dir: join(dir, name), release: existsSync(join(dir, name, RELEASE)) ? parseYaml(join(dir, name, RELEASE)) : null }));
}

export function nextVersion(project) {
  const last = versions(project).at(-1);
  if (!last) return 'v1.0';
  const [major, minor] = versionNumbers(last.name);
  return `v${major}.${minor + 1}`;
}

/** Every file under a version's folder by name, a link to nothing among them. A link to a folder is gone into only where something
 *  released, or something the contract reads, lies behind it. */
function inside(dir, want, at = '') {
  return readdirSync(join(dir, at)).flatMap((n) => {
    const name = `${at}${n}`, path = join(dir, name);
    const into = isDir(path) && (!isLink(path) || /^(rules|capabilities)$/.test(name) || Object.keys(want).some((f) => f.startsWith(`${name}/`)));
    return into ? inside(dir, want, `${name}/`) : [name];
  });
}

/** A version's folder against what was released: the faults; the files added that the contract would read; and what else was added,
 *  which it never does. */
function compare(v, want = {}) {
  const now = inside(v.dir, want).filter((f) => f !== RELEASE);
  const wrong = (file) => {
    if (!now.includes(file)) return 'was removed after release';
    if (!isFile(join(v.dir, file))) return 'is a link to nothing';
    return fingerprint(join(v.dir, file)) === want[file] ? null : 'changed after release';
  };
  const more = now.filter((f) => !Object.hasOwn(want, f)), added = more.filter(isRead);
  const faults = [...Object.keys(want).filter((f) => !isLitter(f)).flatMap((f) => { const why = wrong(f); return why ? [`${v.name}/${f} ${why}`] : []; }),
    ...added.map((f) => `${v.name}/${f} ${isFile(join(v.dir, f)) ? 'was added after release' : 'is a link to nothing'}`)];
  return { faults, added, extra: more.filter((f) => !added.includes(f)).map((f) => `${v.name}/${f}`) };
}
const differences = (v, want) => compare(v, want).faults;

/**
 * Changes to released versions. `releases` is what the ledger recorded at each release: the record that cannot be quietly rewritten.
 * Without it (the ledger does not replay) only each folder's own release.yaml is compared.
 */
export function verify(project, releases = null) {
  const all = versions(project);
  const problems = [];
  for (const v of all) {
    const record = releases?.[v.name];
    if (!record && !v.release) continue;
    if (releases && !record) problems.push(`${v.name} is marked released but the ledger has no record of it (ldgr release ${v.name} --by <who> records it)`);
    if (record && !v.release) problems.push(`${v.name}/release.yaml was removed after release`);
    problems.push(...differences(v, record?.files ?? v.release.files));
  }
  for (const name of Object.keys(releases ?? {})) if (!all.some((v) => v.name === name)) problems.push(`${name} was released and its folder is gone`);
  return problems;
}

/** Refuses to lock a version that cannot be read back, is the wrong shape, or still holds the template's placeholders. */
function checkDraft(v, files, folder) {
  const refuse = (why, fix = `fix ${folder}contract/${v.name}/ and release again`) => { throw new Refused(`not releasing ${v.name}: ${why}`, fix); };
  const read = new Map(files.filter((f) => f.endsWith('.yaml') && !f.startsWith('patterns/')).map((f) => [f, parseYaml(join(v.dir, f))]));
  const journey = read.get('journey.yaml');
  if (read.has('journey.yaml')) {
    if (!isObject(journey)) refuse('journey.yaml holds no journey');
    for (const list of ['stages', 'domains']) {
      if (!Array.isArray(journey[list]) || journey[list].some((x) => !isObject(x) || !x.id)) refuse(`journey.yaml: ${list} is a list, each entry with an id`);
    }
    if (journey.domains.some((d) => d.capabilities !== undefined && (!Array.isArray(d.capabilities) || d.capabilities.some((c) => typeof c !== 'string')))) refuse('journey.yaml: a domain lists capability ids');
  }
  for (const [file, data] of read) if (file.startsWith('capabilities/') && !isObject(data)) refuse(`${file} holds no capability`);
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  for (const [file, data] of read) {
    const template = file.startsWith('capabilities/') ? 'capabilities/first-capability.yaml' : file;
    if (!['journey.yaml', 'north-star.yaml', 'experience.yaml', 'capabilities/first-capability.yaml'].includes(template)) continue;
    if (same(data, YAML.parse(TEMPLATE.read(`contract-v1.0/${template}`)))) refuse(`${file} is still the untouched placeholder`, 'fill it in with your own words, or delete it if the project has none');
  }
}

const recordText = (name, { on, by, open, files }) => `# Contract ${name} release record (written by ldgr; never edited).\n${YAML.stringify({ version: name.slice(1), released_on: on, released_by: by, open, files }, { lineWidth: 0 })}`;

/** Releases a version and records it in the ledger. The caller holds the ledger lock. */
function releaseHeld(project, name, { by, open = [], ts, on = (ts ?? new Date().toISOString()).slice(0, 10) }) {
  const { st, chain } = load(project);
  if (!chain.ok) throw new Refused(`the ledger does not replay: ${chain.error}`, chain.fix);
  const all = versions(project);
  const drafts = all.filter((v) => !v.release && !st.releases[v.name]);
  const v = name ? all.find((x) => x.name === name) : drafts.length === 1 ? drafts[0] : null;
  if (!v) throw new Refused(name ? `no contract/${name}/ to release` : `${drafts.length ? 'more than one' : 'no'} unreleased contract version`, drafts.length ? 'name it: ldgr release v<n> --by <who>' : 'make one with ldgr draft');
  const known = st.releases[v.name];
  if (known) throw new Refused(`${v.name} was released on ${String(known.ts).slice(0, 10)}; a change is a new version, never an edit`, 'run ldgr draft, change that, release it');
  if (!by) throw new Refused('a release names who released it', 'add --by <who>');
  refuseDamaged(project);

  // A version already marked released, with no record here, is recorded as it stands, but only if nothing changed since.
  const adopted = Boolean(v.release);
  let files;
  if (adopted) {
    const changed = differences(v, v.release.files);
    if (changed.length) throw new Refused(`${v.name} was changed after release: ${changed[0]}`, 'restore it from version control');
    files = v.release.files ?? {};
  } else {
    const names = filesOf(v.dir);
    checkDraft(v, names, folderOf(project));
    files = Object.fromEntries(names.map((f) => [f, fingerprint(join(v.dir, f))]));
    writeFileSync(join(v.dir, RELEASE), recordText(v.name, { on, by, open, files }), { flag: 'wx' });
  }
  try {
    const r = appendHeld(project, { kind: 'release', who: by, ts, version: v.name, files, ...(open.length ? { open } : {}), text: `contract ${v.name} released`.slice(0, 200) }, { who: by });
    if (!r.ok) throw new Refused(r.why, r.fix);
  } catch (e) {
    if (!adopted) rmSync(join(v.dir, RELEASE), { force: true });
    throw e;
  }
  return { name: v.name, files: Object.keys(files).length, adopted };
}
export const release = (project, name, options) => withLock(project.lock, () => releaseHeld(project, name, options));

const objects = (x) => (Array.isArray(x) ? x.filter(isObject) : []);
const object = (x) => (isObject(x) ? x : {});

export { VERSION };
/** The files LDGR carries under one folder of its templates, each with its name from there. */
export const carried = (dir) => TEMPLATE.names().filter((n) => n.startsWith(`${dir}/`)).map((n) => [n.slice(dir.length + 1), TEMPLATE.read(n)]);

/** The newest released contract, read whole; null when nothing is released. Every file but the rules is optional. */
export function contract(project) {
  const v = versions(project).filter((x) => x.release).at(-1);
  if (!v) return null;
  const rd = (rel) => (isRead(rel) && existsSync(join(v.dir, rel)) ? parseYaml(join(v.dir, rel)) : null);
  // Entries of the wrong shape are left out, so a contract released by hand never crashes a reader.
  const read = object(rd('journey.yaml'));
  const journey = { ...read, stages: objects(read.stages),
    domains: objects(read.domains).map((d) => ({ ...d, capabilities: Array.isArray(d.capabilities) ? d.capabilities.filter((c) => typeof c === 'string') : [] })) };
  const capDir = join(v.dir, 'capabilities');
  const files = existsSync(capDir) ? readdirSync(capDir).filter((f) => isRead(`capabilities/${f}`)).map((f) => f.slice(0, -5)).sort() : [];
  const placed = journey.domains.flatMap((d) => d.capabilities);
  const order = [...new Set([...placed.filter((id) => files.includes(id)), ...files])];
  const capabilities = Object.create(null);
  for (const id of order) {
    const c = object(rd(`capabilities/${id}.yaml`));
    capabilities[id] = { ...c, goals: objects(c.goals), entities: Array.isArray(c.entities) ? c.entities : [] };
  }
  const experience = object(rd('experience.yaml'));
  const stories = Object.fromEntries(Object.entries(object(experience.stories)).filter(([, s]) => isObject(s)));
  const rules = rd('rules/ledger.yaml');
  return {
    version: v.name, journey, order, capabilities, experience: { ...experience, stories }, northStar: object(rd('north-star.yaml')),
    rules: { ledger: isObject(rules) ? rules : null },
  };
}

/** What the modules that are on read from the project's own plugins/ folder, as it is now and only when asked for; null with no such
 *  folder. It stands beside the contract, not in it, and nothing here writes there. */
function plugged(project, on) {
  const dir = join(project.dir, 'plugins');
  if (!existsSync(dir)) return null;
  const found = {};
  for (const m of MODULES.filter((x) => x.plugins && on.includes(x.id))) {
    let read;
    Object.defineProperty(found, m.id, { get: () => (read === undefined ? (read = m.plugins(dir)) : read) });
  }
  return found;
}

/** The most bytes of rules.yaml that are read: it holds fourteen short lines, and a large file costs every command. */
const RULES_BYTES = 8192;
/** The project's own numbers and lists, from plugins/rules.yaml as it is now; null with no such file. As with any plugin it is a plain
 *  file that no link leads out of the folder. It never throws: what is wrong with it is a fault, which `go` says. */
export function ownRules(project) {
  const read = readRules(project);
  return read && { ...read, faults: read.faults.map((f) => ({ ...f, fix: guardFirst(project.root, f.fix) })) };
}
function readRules(project) {
  const file = join(project.dir, 'plugins', 'rules.yaml');
  const wrong = (why, fix) => ({ set: {}, faults: [{ file: 'plugins/rules.yaml', why, fix }] });
  try { lstatSync(file); } catch { return null; }
  try {
    const inside = join(realpathSync(project.dir), 'plugins') + sep;
    if (!statSync(file).isFile() || !realpathSync(file).startsWith(inside)) return wrong('not a plain file in plugins/', 'put the file itself there');
    // The size is asked before a byte is read.
    if (statSync(file).size > RULES_BYTES) return wrong(`over ${RULES_BYTES} bytes`, 'keep in it only the numbers and lists you set');
    // The library prints a warning of its own for a key that is a collection; it is named here like any other.
    const counter = new YAML.LineCounter(), doc = YAML.parseDocument(readFileSync(file, 'utf8'), { lineCounter: counter, logLevel: 'error' });
    if (doc.errors.length) return wrong(`line ${counter.linePos(doc.errors[0].pos[0]).line} is not readable YAML`, 'correct the YAML on that line, or the one before it');
    return ownSettings(doc.toJS());
  } catch {
    return wrong('cannot be read', 'make it a readable file of plain YAML');
  }
}

// ---------- a damaged project: what is wrong, all of it at once, and the way back ----------

/** The settings file, when it is not there or holds no settings: `ldgr init` writes it again. Null when it reads. */
function settingsDamage(p) {
  const broken = (is) => ({ said: [`${folderOf(p)}config.yaml ${is}`], settings: true });
  let text, read;
  try { text = readFileSync(p.config, 'utf8'); } catch (e) {
    if (e.code !== 'ENOENT') return { said: [`${folderOf(p)}config.yaml cannot be read (${e.code})`], free: p.config, mode: 'u+rw' };
    return { ...broken('is missing; without it this is not an ldgr ledger, and nothing was touched'), missing: true };
  }
  if (!text.trim()) return broken('is empty');
  try { read = YAML.parse(text); } catch (e) { return broken(`is not valid YAML: ${e.message.split('\n')[0].replace(/:$/, '')}`); }
  return isObject(read) ? null : broken('holds no settings');
}

/** A file of the ledger that this user may not write to, or null. */
function locked(path, said, so) {
  try { accessSync(path, constants.W_OK); } catch (e) { if (e.code !== 'ENOENT') return { said: [`${said} cannot be written, so ${so}`], free: path, readable: true }; }
  return null;
}

/** Every line of the ledger that reads, whatever else is wrong with it. `holding` leaves out, unread, those without these words. */
export function ledgerLines(p, holding = '') {
  let text = '';
  try { text = readFileSync(p.ledger, 'utf8'); } catch { /* no ledger, so no lines */ }
  return text.split('\n').filter((line) => line && line.includes(holding)).flatMap((line) => { try { return [JSON.parse(line)]; } catch { return []; } });
}

const isFile = (path) => { try { return statSync(path).isFile(); } catch { return false; } };
const isDir = (path) => { try { return statSync(path).isDirectory(); } catch { return false; } };
const isLink = (path) => { try { return lstatSync(path).isSymbolicLink(); } catch { return false; } };

/** The first step from contract/ down to this path that is a link, or a file where a folder should be: nothing is written through it. */
function blocker(p, path) {
  const parts = path.split('/');
  for (let i = 1; i <= parts.length; i++) {
    const at = parts.slice(0, i).join('/');
    let s;
    try { s = lstatSync(join(p.dir, at)); } catch { return null; }
    if (s.isSymbolicLink() || (i < parts.length && !s.isDirectory())) return at;
  }
  return null;
}

/** The released bytes of one file of a version: the one LDGR ships, or the one git holds. Null when neither is what was released. */
function releasedBytes(p, path, file, hash) {
  const is = (data) => data !== null && createHash('sha256').update(data).digest('hex') === hash;
  const shipped = TEMPLATE.read(`contract-v1.0/${file}`);
  if (is(shipped)) return { data: shipped, from: 'the shipped one' };
  const held = shown(p.dir, path);
  return is(held) ? { data: held, from: 'the one git holds' } : null;
}

/** What puts one released version back: the files to write, what is in the way (from the ledger's folder), and the files no copy here
 *  can give. A link in the way goes aside itself, and what was read through it is written anew. */
function wayOf(p, name, record) {
  const version = `contract/${name}`, dir = join(p.dir, version), want = record.files ?? {};
  const bad = Object.keys(want).filter((f) => !isLitter(f) && !(isFile(join(dir, f)) && fingerprint(join(dir, f)) === want[f]));
  const added = isDir(dir) ? compare({ name, dir }, want).added : [], unrecorded = !existsSync(join(dir, RELEASE));
  const links = [...new Set([...bad, ...added, ...(unrecorded ? [RELEASE] : [])].map((f) => blocker(p, `${version}/${f}`)).filter(Boolean))];
  // The contract folder itself as a link is the person's own arrangement: nothing there is touched.
  if (links.includes('contract')) return { write: [], aside: [], lost: Object.keys(want) };
  const behind = (f) => links.some((l) => `${version}/${f}/`.startsWith(`${l}/`));
  const write = [], lost = [];
  for (const [file, hash] of Object.entries(want).filter(([f]) => bad.includes(f) || behind(f))) {
    // A record somebody wrote by hand may name a file anywhere: nothing outside the version is ever written.
    const back = isAbsolute(file) || file.split('/').includes('..') ? null : releasedBytes(p, `${version}/${file}`, file, hash);
    if (back) write.push({ file, ...back }); else lost.push(file);
  }
  if (unrecorded || behind(RELEASE)) write.push({ file: RELEASE, data: recordText(name, { on: String(record.ts).slice(0, 10), by: record.who, open: record.open ?? [], files: want }), from: 'from its record in the ledger' });
  const aside = [...links, ...[...bad.filter((f) => there(join(dir, f))), ...added].filter((f) => !behind(f)).map((f) => `${version}/${f}`)];
  // A version no copy here can give whole is left as it is, for version control to put back.
  return lost.length ? { write: [], aside: [], lost } : { write, aside, lost };
}

const records = (p) => [...new Map(ledgerLines(p, '"kind":"release"').filter((l) => l.kind === 'release' && /^v\d+\.\d+$/.test(l.version)).map((l) => [l.version, l]))];

/** Each released version that is not as the ledger recorded it. The records are read from their own lines: nothing is replayed, as this
 *  is asked before every command. */
function contractDamage(p) {
  return records(p).flatMap(([name, record]) => {
    const dir = join(p.dir, 'contract', name);
    const said = !isDir(dir) ? [`${name} was released and its folder is gone`]
      : [...(existsSync(join(dir, RELEASE)) ? [] : [`${name}/release.yaml was removed after release`]), ...(record.files ? differences({ name, dir }, record.files) : [])];
    return said.length ? [{ said, version: name, way: () => wayOf(p, name, record) }] : [];
  });
}

/** What stands in a release, was not released and is never read: it stops nothing, and \`check\` names it. */
function sayExtras(p) {
  const extra = records(p).flatMap(([name, { files }]) => { const dir = join(p.dir, 'contract', name); return files && isDir(dir) ? compare({ name, dir }, files).extra : []; });
  if (extra.length) console.log(`warned: in a released version, not released, and the contract does not read it: ${extra.slice(0, 6).join(', ')}${extra.length > 6 ? ` and ${extra.length - 6} more` : ''}`);
}

/** Everything wrong with a project's files, so that one answer names each. Empty when nothing is. */
export function damage(p) {
  const folder = folderOf(p);
  return [locked(p.ledger, `${folder}ledger.jsonl`, 'no work can be recorded'), settingsDamage(p) ?? locked(p.config, `${folder}config.yaml`, 'no module or setting can be changed'), ...contractDamage(p)].filter(Boolean);
}

const inGit = (dir) => { try { return String(execFileSync('git', ['-C', dir, 'rev-parse', '--is-inside-work-tree'], { stdio: ['ignore', 'pipe', 'ignore'] })).trim() === 'true'; } catch { return false; } };

/** The refusal that names all of it, with the ways back in the order to type them: permissions, then \`ldgr init\`, then what only version
 *  control or a backup can give. None of them writes over a file. */
function damaged(p, all) {
  const folder = folderOf(p), at = dirname(p.dir) === p.root ? p.root : p.dir;
  const ways = all.filter((d) => d.way).map((d) => ({ version: d.version, ...d.way() }));
  const lost = ways.filter((w) => w.lost.length).map((w) => `${folder}contract/${w.version}/`);
  const settings = all.find((d) => d.settings);
  const mends = settings || ways.some((w) => w.write.length || w.aside.length);
  const fixes = [...all.filter((d) => d.free).map((d) => `chmod ${d.mode ?? 'u+w'} ${shellQuote(d.free)}`), ...(mends ? [`ldgr init --project ${shellQuote(at)}`] : []),
    ...(lost.length ? [`put ${lost.join(' and ')} back from version control or a backup, in your own terminal: no copy here is the one released${inGit(p.dir) ? ` (git log --all -- ${lost.join(' ')} finds it)` : ''}`] : [])];
  const notes = [...(mends ? ['(init here writes back what is missing and writes over nothing: a file in the way is moved aside and kept)'] : []),
    ...(settings && shown(p.dir, 'config.yaml') ? ['git holds the config.yaml last committed, and that is where it starts from'] : [])];
  const said = all.flatMap((d) => d.said), more = said.length - 6;
  return new Refused([...said.slice(0, 6), ...(more > 0 ? [`and ${more} more`] : [])].join('\n  also: '), [fixes.join('\n  then: '), ...notes].join('\n  '));
}

/** The commands that write nothing: these and a verb that says \`writesNothing\`, always; \`module\` and a verb that says it
 *  \`lists\`, when nothing but \`list\` or the name of who asks follows. Any other command is taken to write. */
const READS = new Set(['go', 'brief', 'ready', 'view', 'serve', 'check', 'verify', 'versions', 'rules', 'lessons', 'has-source', 'try']);
const writesNothing = (cmd) => READS.has(cmd) || MODULES.some((m) => m.verbs?.[cmd]?.writesNothing);
const lists = (cmd) => cmd === 'module' || MODULES.some((m) => m.verbs?.[cmd]?.lists);
const reading = (cmd, given) => writesNothing(cmd) || (lists(cmd) && given.every((word) => ['list', '--who', '--project'].includes(word)));
/** These only show a project, damage and all. */
const SHOWS = new Set(['view', 'serve', 'versions']);

/** Where the damage only stops writing, what reads is told so first and then answers as ever; what writes is refused. \`release\` asks
 *  once it has said what is its own to say. */
export function refuseDamaged(p, cmd, given = []) {
  const all = cmd === 'release' ? [] : damage(p);
  if (!all.length) return;
  if (reading(cmd, given) && all.every((d) => d.readable)) {
    const { message, fix } = damaged(p, all);
    // \`view\` prints data, so its warning goes beside it.
    (cmd === 'view' ? console.error : console.log)(`warned: ${message}\n  fix: ${fix}`);
  } else if (!SHOWS.has(cmd)) throw damaged(p, all);
}

/** Whether \`init\` has anything to write for this one. */
const mendable = (d) => Boolean(d.settings) || Boolean(d.way && (({ write, aside }) => write.length + aside.length > 0)(d.way()));

/** The project at this folder that \`ldgr init\` is to put right: one with a ledger and something wrong with its files. Null leaves \`init\`
 *  to say what it says. */
export function damagedAt(root) {
  let p;
  try { p = projectHere(root); } catch (e) { if (e instanceof Refused) return null; throw e; }
  if (!p || !holdsLedger(p.dir) || (basename(p.dir) === OLD && !existsSync(p.config))) return null;
  const all = damage(p);
  if (!all.length) return null;
  // What may not be written is freed first, and what no copy here gives is for a person.
  if (all.some((d) => d.free) || !all.some(mendable)) throw damaged(p, all);
  return { project: p, all };
}

/** The settings git last committed, or null. */
export function heldSettings(p) {
  const text = shown(p.dir, 'config.yaml');
  try { const c = text && YAML.parse(text.toString('utf8')); return isObject(c) ? c : null; } catch { return null; }
}

// ---------- the ledger file and its head pin ----------

const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const readOr = (file, dflt) => {
  try { return readFileSync(file); } catch (e) { if (e.code === 'ENOENT') return dflt; throw e; }
};
const readPin = (p) => readOr(p.head, null)?.toString('utf8').trim() ?? null;
const readIntent = (p) => readOr(p.next, null)?.toString('utf8').trim() ?? null;
const readLedger = (p) => readOr(p.ledger, Buffer.alloc(0));
export const pinText = (n, last, size) => `L${n} ${last ?? '-'} ${size}`;
/** The pin of a project that has no lines yet. */
export function createEmptyLedger(project) {
  writeFileSync(project.ledger, '');
  writeFileSync(project.head, `${pinText(0, null, 0)}\n`);
}

function split(buf) {
  const lines = buf.toString('utf8').split('\n');
  const tail = lines.pop();
  return { lines, torn: tail !== '' };
}

const restore = (folder) => `restore ${folder} from version control (a person runs that, in their own terminal)`;
/** A fix that ends in `ldgr pin-head`, typed as this tool's own path, for the folder the ledger is run from. */
export const wholePin = (project, fix) => fix?.replace(/ldgr pin-head( --adopt)?$/, (_, adopt = '') => {
  const at = dirname(project.dir) === project.root ? project.root : project.dir;
  return `node ${shellQuote(TOOL)} pin-head${adopt} --project ${shellQuote(at)}`;
});
/** Adopting a pin is typed by a person, from wherever they are, so that one is said whole everywhere. */
const wholeAdopt = (project, fix) => (fix?.endsWith(' --adopt') ? wholePin(project, fix) : fix);

/** What follows the last line the pin covers, when all before it is as the pin says: a write that never finished, so nobody was told it
 *  was recorded. Null when a line that was recorded is itself cut or changed. */
function halfLine(buf, pin) {
  const size = Number(pin?.split(' ')[2]), good = Number.isInteger(size) && size < buf.length ? buf.subarray(0, size) : null;
  return good && !buf.subarray(size).includes(10) && judgePin(good, pin).ok ? buf.subarray(size).toString('utf8') : null;
}

/**
 * Whether the pin agrees with the file: line count, last line's hash and byte size. `intent` is what the writer recorded before writing
 * its last line: a file one line ahead of its pin is a crash only when it is exactly the line the writer meant to write.
 */
export function judgePin(buf, pin, intent = null, folder = '.ldgr/') {
  const { lines, torn } = split(buf), RESTORE = restore(folder);
  if (torn) {
    const half = halfLine(buf, pin);
    return { ok: false, torn: true, half, why: 'the last line is cut off (a write did not finish, or the file was truncated)', fix: half ? 'take the half line off, and keep every whole one: ldgr pin-head' : RESTORE };
  }
  if (pin === null) {
    return { ok: false, why: `the head pin ${folder}ledger.jsonl.head is missing (every ledger has one from the start)`, fix: `${RESTORE}; if the ledger file is right, check its history and run ldgr pin-head --adopt` };
  }
  const n = lines.length;
  const want = pinText(n, n ? hashOf(lines[n - 1]) : null, buf.length);
  if (pin === want) return { ok: true };
  if (n >= 1 && pin === pinText(n - 1, n > 1 ? hashOf(lines[n - 2]) : null, buf.length - Buffer.byteLength(lines[n - 1]) - 1)) {
    if (intent === want) return { ok: false, behind: true, why: 'the head pin is one line behind (a crash between writing the line and the pin)', fix: 'run ldgr pin-head' };
    return { ok: false, why: 'head pin mismatch: the file ends with a line ldgr was not writing, so it was added by hand', fix: RESTORE };
  }
  return { ok: false, why: `head pin mismatch: the pin says "${pin.slice(0, 80)}" but the file is "${want}" (a line was removed, added or edited outside ldgr)`,
    fix: `${RESTORE}; only if the file is right, delete ${folder}ledger.jsonl.head by hand and run ldgr pin-head --adopt` };
}

/** The file and whether its pin holds. A reader that meets a writer mid-append reads what the pin already covers. */
function snapshot(p) {
  for (let i = 0; ; i++) {
    const pin = readPin(p);
    const intent = readIntent(p);
    const buf = readLedger(p);
    const s = judgePin(buf, pin, intent, folderOf(p));
    if (s.ok) return { buf, ...s };
    const holder = lockPid(p.lock);
    const writing = holder !== null && holder !== process.pid && alive(holder);
    if (writing && pin) {
      const size = Number(pin.split(' ')[2]);
      if (Number.isInteger(size) && size <= buf.length && judgePin(buf.subarray(0, size), pin).ok) return { buf: buf.subarray(0, size), ok: true };
    }
    if (i >= (writing ? 100 : 3)) return { buf, ...s };
    sleep(20);
  }
}

/** The project's state replayed from its ledger. A broken chain does not throw: `chain` says what is wrong and `st` is empty. */
export function load(project, { config = readConfig(project) } = {}) {
  const opts = { modules: MODULES, enabled: config.modules, config };
  let terms = null;
  let failure = null;
  try { terms = contract(project); } catch (e) { if (!(e instanceof Refused)) throw e; failure = { error: e.message, fix: e.fix }; }
  opts.contract = terms;
  opts.plugins = plugged(project, config.modules);
  opts.own = ownRules(project);
  const snap = snapshot(project);
  const { lines } = split(snap.buf);
  let st = null;
  if (!failure && snap.torn) failure = { error: snap.why, fix: snap.fix };
  if (!failure) {
    try {
      st = replay(snap.buf.toString('utf8'), opts);
    } catch (e) {
      if (!(e instanceof Violation)) throw e;
      failure = { error: `line ${e.line}: ${e.rule}: ${e.message}`, fix: e.fix, rule: e.rule, line: e.line };
    }
  }
  if (!failure && !snap.ok) failure = { error: snap.why, fix: wholeAdopt(project, snap.fix) };
  const state = failure ? empty(opts) : st;
  state.files = Object.fromEntries(kept().map((n) => [n, readKept(project, n)]));
  state.root = project.root;                                        // where a cited proof is looked for
  state.folder = project.dir;                                       // where a module looks for what is put in it by hand
  const chain = { ok: !failure, lines: lines.length, head: lines.length ? hashOf(lines.at(-1)).slice(0, 12) : '', error: failure?.error ?? null, fix: failure?.fix ?? null };
  return { st: state, chain, config, contract: terms, buf: snap.buf };
}

// ---------- what modules keep beside the ledger ----------

/** Small files a module keeps in the ledger's folder, each replaced whole and never part of the record. */
export const kept = () => MODULES.flatMap((m) => m.files ?? []);
const lockFor = (name) => name.replace(/\.\w+$/, '.lock');
export const readKept = (project, name) => { try { return readFileSync(join(project.dir, name), 'utf8'); } catch { return null; } };

/**
 * Changes a kept file, one writer at a time: `change` gets its text (null when there is none) and returns the new text, or null to
 * leave it. Never fails: a report that cannot be written is skipped, so it stops nobody's work.
 */
export function keep(project, name, change, { waitMs = 500 } = {}) {
  const file = join(project.dir, name);
  try {
    return withLock(join(project.dir, lockFor(name)), () => {
      // A writer that was killed leaves its temporary file behind.
      for (const n of readdirSync(project.dir)) if (n.startsWith(`${name}.tmp-`) && !alive(Number(n.slice(name.length + 5)))) rmSync(join(project.dir, n), { force: true });
      const text = change(readKept(project, name));
      if (text != null) writeAtomic(file, text);
      return true;
    }, { waitMs });
  } catch (e) {
    if (process.env.LDGR_DEBUG) console.error(String(e?.stack));
    return false;
  }
}

/** Git ignores what is kept, in a new project and in one set up before there was anything to keep. */
export const ignoredKept = () => kept().flatMap((n) => [n, `${lockFor(n)}*`]);
export function ignoreKept(project) {
  const file = join(project.dir, '.gitignore'), now = readKept(project, '.gitignore') ?? '';
  const missing = ignoredKept().filter((l) => !now.split(/\r?\n/).includes(l));
  if (missing.length) writeAtomic(file, `${now}${now && !now.endsWith('\n') ? '\n' : ''}${missing.join('\n')}\n`);
}

/** What a module is handed to work with a project's files. */
export const tools = (project) => ({
  root: project.root,
  load: () => load(project),
  /** What `setting` reads the project's numbers from, without a replay. */
  rules: () => { let terms = null; try { terms = contract(project); } catch { /* the project's own and core's */ } return { contract: terms, own: ownRules(project) }; },
  kept: (name) => readKept(project, name),
  keep: (name, change, opts) => keep(project, name, change, opts),
});

// ---------- the lock ----------

export function alive(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}
function lockPid(lock) {
  const text = readOr(lock, null)?.toString('utf8').trim();
  return text && /^\d+$/.test(text) ? Number(text) : null;
}
const ageMs = (file) => { try { return Date.now() - statSync(file).mtimeMs; } catch { return 0; } };

/** Creates the lock with our process id already in it (a hard link is atomic), so it is never seen empty. */
function tryLock(lock) {
  const mine = `${lock}.${process.pid}.${Math.random().toString(36).slice(2, 8)}`;
  writeFileSync(mine, `${process.pid}\n`);
  try {
    linkSync(mine, lock);
    return true;
  } catch (e) {
    if (e.code === 'EEXIST') return false;
    if (!['EPERM', 'ENOTSUP', 'ENOSYS', 'EOPNOTSUPP'].includes(e.code)) throw e;
    try { writeFileSync(lock, `${process.pid}\n`, { flag: 'wx' }); return true; } catch (x) { if (x.code === 'EEXIST') return false; throw x; }
  } finally {
    unlinkSync(mine);
  }
}
/** Tries for the lock. A folder that is not there any more was moved, so nothing more is waited for. */
function take(lock) {
  try { return tryLock(lock); } catch (e) {
    if (e.code === 'ENOENT' && !existsSync(dirname(lock))) throw folderGone();
    throw e;
  }
}
const remove = (file) => { try { unlinkSync(file); } catch (e) { if (e.code !== 'ENOENT') throw e; } };
/** True when a lock's owner is gone: its process no longer runs, or it names none and has sat there for a while. */
const abandoned = (lock) => { const pid = lockPid(lock); return pid === null ? ageMs(lock) > 10000 : !alive(pid); };

/** Removes a dead process's lock. Only one reclaimer at a time, so nobody removes a lock someone else has just taken. */
function reclaim(lock) {
  if (!existsSync(lock) || !abandoned(lock)) return false;
  const gate = `${lock}.reclaim`;
  if (!tryLock(gate)) {
    if (abandoned(gate)) remove(gate);
    return false;
  }
  try {
    if (existsSync(lock) && abandoned(lock)) remove(lock);
    return true;
  } finally {
    remove(gate);
  }
}

export function withLock(lock, fn, { waitMs = Number(process.env.LDGR_LOCK_WAIT_MS) || 60000 } = {}) {
  const start = Date.now();
  // A lock that is there is not tried for, which would cost a file each time.
  while (existsSync(lock) || !take(lock)) {
    if (reclaim(lock)) continue;
    if (Date.now() - start > waitMs) throw new Refused(`the ledger is locked by process ${lockPid(lock) ?? 'unknown'} (${lock})`, 'wait for it to finish; if no writer is running, remove the lock file');
    // Whoever has waited longer looks more often, so nobody is passed over again and again.
    sleep(1 + Math.floor(Math.random() * Math.max(2, 24 - (Date.now() - start) / 10)));
  }
  try { return fn(); } finally { if (lockPid(lock) === process.pid) remove(lock); }
}

// ---------- writing ----------

/** With a key, the contract in use is one the ledger records the release of, unchanged since; else why not and how to put it right. */
function unsignedContract(project, st) {
  const v = versions(project).filter((x) => x.release).at(-1);
  if (!v || !Object.keys(st.releases).length) return null;        // a ledger that never recorded a release is read as before
  const record = st.releases[v.name];
  if (!record) return { why: `the contract in use was not released by the owner: ${v.name} has no release on record`, fix: `remove ${folderOf(project)}contract/${v.name}/, or the owner releases it: ldgr release ${v.name} --by <name>` };
  const [changed] = differences(v, record.files);
  return changed ? { why: `the contract in use was not released by the owner: ${changed}`, fix: `restore ${folderOf(project)}contract/${v.name}/ from version control` } : null;
}

/** A test or a file cited as proof is there when its line is written. Only the writer refuses: a file that goes later changes no history. */
function checkProof(project, l) {
  const lost = l.imported ? undefined : missingProof(project.root, l.evidence);
  if (lost) throw new Violation('proof-missing', `${lost.type}:${lost.ref} is not there: looked for ${lost.looked}`, 'name a file that exists, from the project folder, or cite what you ran: --evidence command:"npm test"');
  checkCard(project.root, l);
}

/** A card is a file in the project that whoever is sent can read: not outside it, not missing, not a folder. The engine reads no files. */
function checkCard(root, l) {
  if (l.kind !== 'task' || l.imported || l.card === undefined) return;
  const outside = (rel) => rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel);
  const path = resolve(root, l.card);
  if (outside(relative(root, path))) throw new Violation('card-outside', 'the card is outside the project', 'keep it in the project, so whoever is sent can read it');
  if (!existsSync(path)) throw new Violation('card-missing', `the card ${l.card} is not there`, 'write it first, or name it by its path from the project\'s folder');
  // The real paths, once links are followed: a link that leads out of the project is outside it, and one that stays in is not.
  if (outside(relative(realpathSync(root), realpathSync(path)))) throw new Violation('card-outside', 'the card is outside the project', 'keep it in the project, so whoever is sent can read it');
  if (statSync(path).isDirectory()) throw new Violation('card-folder', `the card ${l.card} is a folder`, 'name the file');
}

/** Puts one line to the engine's rules, then to what only the disk can tell. In that order a line wrong in a more telling way is refused for
 *  that, and the owner is never asked to sign a line that would be refused for its proof. */
function judged(project, st, raw, said) {
  const l = JSON.parse(raw);
  let r = null, unsigned = null;
  try { r = apply(st, l); } catch (e) {
    if (!(e instanceof Violation && ['needs-owner', 'no-key'].includes(e.rule))) throw e;
    unsigned = new NeedsOwner(said, st.owner?.key ?? null);
  }
  checkProof(project, l);
  if (unsigned) throw unsigned;
  return r;
}

/** A typed line that is on record already is not written again: under which id it stands, and the line to speak of. What the tool
 *  records for itself, such as a setting changed back, is never asked about, and is written each time. */
function alreadyThere(st, l, ts) {
  const had = repeatOf(st, l);
  return had && { id: had.id, line: had.line ?? { ...l, ts } };
}

/** A typed line with its time, and with what a module takes from the released contract for it. Only the writer does this: a line read
 *  back is what it was when written. */
function completed(st, typed) {
  const line = { ...typed, ts: typed.ts ?? new Date().toISOString() };
  for (const m of st.on) m.fill?.(st, line);
  return line;
}

/** The writer itself. The caller holds the ledger lock. */
function appendHeld(project, lines, { who, once }) {
  const { st, chain, buf } = load(project);
  if (!chain.ok) return { ok: false, why: `${chain.error}`, fix: chain.fix, broken: true };
  const raws = [], done = [], warnings = [];
  const add = (line) => {
    const l = JSON.parse(serialise(st, line));
    const said = l.kind === 'key' ? null : needsOwner(st, l);
    if (owner && (l.kind === 'key' || (said && st.owner))) {
      // What is written is what was shown, or nothing is.
      if (said && owner.said !== null && owner.said !== said) throw new Refused('what you signed changed while you typed, so nothing was written', 'run the command again and read it once more');
      l.sig = { key: l.kind === 'key' ? st.owner?.key.key ?? l.key : st.owner.key.key, value: owner.sign(signedBytes(st.owner?.project ?? l.project, l)) };
    }
    const raw = JSON.stringify(l);
    const r = judged(project, st, raw, said);
    raws.push(raw);
    return r;
  };
  const repeated = [];
  try {
    const made = typeof lines === 'function' ? lines(st) : lines;
    for (const typed of [made].flat()) {
      const l = completed(st, typed), { ts } = l;
      const had = once && alreadyThere(st, l, ts);
      if (had) { repeated.push(had); continue; }
      const r = add(l);
      done.push(r.line);
      for (const w of r.warnings) {
        add({ kind: 'warning', who, ts, rule: w.rule, text: w.text, fix: w.fix, about: r.line.id, ...(r.line.task ? { task: r.line.task } : {}) });
        warnings.push(w);
      }
    }
  } catch (e) {
    if (e instanceof Violation) return { ok: false, why: `${e.rule}: ${e.message}`, fix: e.fix, rule: e.rule };
    throw e;
  }
  const unreleased = st.owner && raws.length ? unsignedContract(project, st) : null;
  if (unreleased) return { ok: false, ...unreleased };
  writeLines(project, st, raws, buf.length);
  return { ok: true, ids: done.map((l) => l.id), lines: done, warnings, repeated, st };
}

/** Puts checked lines on disk, after the `size` bytes there are. */
function writeLines(project, st, raws, size) {
  // For each line: what the pin will be, then the line, then the pin. Whenever the writer is cut off the pin is at most one line behind,
  // and pin-head can tell its line from one somebody typed. A write that fails is cut back off the file.
  raws.forEach((raw, i) => {
    const after = size + Buffer.byteLength(raw) + 1;
    const pin = `${pinText(st.n - raws.length + i + 1, hashOf(raw), after)}\n`;
    try {
      writeAtomic(project.next, pin);
      durable(project.ledger, 'a', `${raw}\n`);
      writeAtomic(project.head, pin);
    } catch (e) {
      try { if (statSync(project.ledger).size > size) truncateSync(project.ledger, size); } catch { /* check will name the cut line */ }
      throw new Refused(`the line could not be written (${e.code ?? e.message})${i ? `; ${i} of ${raws.length} lines were` : '; the ledger is as it was'}`, 'free disk space or fix the permissions, then run the command again');
    }
    size = after;
  });
  if (raws.length) remove(project.next);
}

/**
 * Appends lines: each checked, chained and followed by a warning line per rule it bent; nothing is written when any line is refused.
 * `lines` is a line, a list, or a function of the state that returns them (run while the lock is held, so ids and criteria are current).
 * With `once`, for a line somebody typed, one that only says again what is on record is left out.
 */
export function append(project, lines, { who = 'ldgr', once = false } = {}) {
  return withLock(project.lock, () => appendHeld(project, lines, { who, once }));
}

/**
 * A change of settings and its record, under one lock: two of them never overwrite each other, and the settings go back when the
 * record cannot be written. `fn` gets the current settings and state, and `commit(changes, lines)`.
 */
export function reconfigure(project, fn, { who = 'agent' } = {}) {
  return withLock(project.lock, () => {
    const config = readConfig(project);
    const { st, chain } = load(project, { config });
    if (!chain.ok) throw new Refused(`the ledger does not replay: ${chain.error}`, chain.fix);
    const commit = (changes, lines = []) => {
      const before = readFileSync(project.config, 'utf8');
      updateConfig(project, changes);
      if (![lines].flat().length) return { ok: true, lines: [] };
      try {
        const r = appendHeld(project, lines, { who });
        if (!r.ok) throw new Refused(r.why, r.fix);
        return r;
      } catch (e) {
        writeAtomic(project.config, before);
        throw e;
      }
    };
    return fn({ config, st, commit });
  });
}

const shown = (dir, file) => {
  try { return execFileSync('git', ['-C', dir, 'show', `HEAD:./${file}`], { stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 256 * 1024 * 1024 }); } catch { return null; }
};
/** The ledger as git last committed it. A project moved and not yet committed is still held under its old name. */
const committed = (project) => shown(project.dir, 'ledger.jsonl') ?? (project.dir === join(project.root, NEW) ? shown(project.root, '.ledger/ledger.jsonl') : null);

/** Puts right a write that was cut off. Where only its line ending is missing, and it is the line the writer meant, it is finished;
 *  otherwise the half line is taken off. */
function mend(project, half, size, pin) {
  const want = pinText(Number(pin.slice(1).split(' ')[0]) + 1, hashOf(half), size + 1);
  if (readIntent(project) === want) {
    durable(project.ledger, 'a', '\n'); writeAtomic(project.head, `${want}\n`); remove(project.next);
    return 'finished the last line: only its ending was missing';
  }
  truncateSync(project.ledger, size - Buffer.byteLength(half)); remove(project.next);
  return `took off a half line that was never recorded; every whole line is kept. If it was yours, type it again: ${half.slice(0, 80)}`;
}

/** Moves the pin up by the one line a crash left unpinned, or (with adopt) creates a missing pin. Anything else is refused. */
export function pinHead(project, { adopt = false } = {}) {
  return withLock(project.lock, () => {
    const config = readConfig(project);
    const buf = readLedger(project);
    const pin = readPin(project);
    const s = judgePin(buf, pin, readIntent(project), folderOf(project));
    if (s.torn && !s.half) throw new Refused(`not pinning: ${s.why}`, s.fix);
    const unmended = () => new Refused(s.why, wholeAdopt(project, s.fix));
    let st;
    try {
      st = replay(buf.subarray(0, buf.length - Buffer.byteLength(s.half ?? '')).toString('utf8'), { modules: MODULES, enabled: config.modules, config, contract: contract(project) });
    } catch (e) {
      if (!(e instanceof Violation)) throw e;
      throw new Refused(`not pinning a broken ledger: line ${e.line}: ${e.rule}: ${e.message}`, restore(folderOf(project)));
    }
    if (s.half) return mend(project, s.half, buf.length, pin);
    const want = pinText(st.n, st.last, buf.length);
    const write = () => { writeAtomic(project.head, `${want}\n`); remove(project.next); };
    if (pin === want) return `pin already current: ${st.n} lines`;
    if (pin !== null) {
      if (!s.behind) throw unmended();
      write();
      const l = [...st.lines.values()].at(-1);
      return `pin was one line behind; adopted ${l.id} (${l.kind} by ${l.who}: ${String(l.text ?? l.title).slice(0, 80)})`;
    }
    if (!adopt) throw unmended();
    const head = committed(project);
    if (head && !buf.subarray(0, head.length).equals(head)) throw new Refused('not pinning: the committed ledger is not the start of this file, so history was rewritten', restore(folderOf(project)));
    write();
    return `pinned ${st.n} lines; ${head ? 'they continue the copy committed in git' : 'git could not confirm this history (there is no committed copy to compare)'}`;
  });
}
