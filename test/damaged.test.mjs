// A damaged project says what is wrong, and the way it prints back works (card `hurt`): config.yaml, the released contract, and a ledger
// that cannot be written.
import { ledgerIn } from './folder.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, chmodSync, cpSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fillDraft, project } from './helpers.mjs';
import { contract, draftProblems, openProject } from '../core/store.mjs';

const at = (p, ...f) => join(ledgerIn(p.dir), ...f);
const conf = (p) => at(p, 'config.yaml');
const rules = (p) => at(p, 'contract', 'v1.0', 'rules', 'ledger.yaml');
const git = (p, ...a) => { const r = spawnSync('git', ['-C', p.dir, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); };
const commit = (p) => { git(p, 'init', '-q'); git(p, 'add', '.'); git(p, 'commit', '-qm', 'all'); };

/** A project with work in hand. */
function busy(t, opts) {
  const p = project(t, opts);
  p.task();
  p.ok('start', 'T1', '--who', 'ana');
  return p;
}
const EVERY = [['go'], ['go', '--who', 'ana'], ['ready'], ['brief', 'T1'], ['check'], ['note', 'T1', 'x', '--who', 'ana'], ['done', 'T1', '--who', 'ana', '--evidence', 'file:notes.md'],
  ['verdict', 'T1', '--result', 'pass', '--who', 'cy', '--evidence', 'file:notes.md'], ['module'], ['module', 'on', 'journey'], ['draft']];
/** Each command is refused with these words, and neither the ledger nor a file of the ledger's folder changes. */
function allRefuse(p, words, commands = EVERY) {
  const files = () => readdirSync(ledgerIn(p.dir), { recursive: true }).map(String).sort().join();
  const before = p.read(), had = files();
  for (const args of commands) {
    const out = p.no(...args);
    for (const w of words) assert.match(out, w, args.join(' '));
  }
  assert.equal(p.read(), before);
  assert.equal(files(), had);
}
/** The first `ldgr init` line a refusal prints, typed as printed. */
function typedBack(p) {
  const line = /(?:fix|then): ldgr (init --project \S+)$/m.exec(p.no('go'))?.[1];
  assert.ok(line, p.no('go'));
  const r = p.call(line.split(' ').slice(0, 1));
  assert.equal(r.code, 0, `ldgr ${line}\n${r.out}`);
  return r.out;
}
/** The work goes on to a pass. */
function finishes(p) {
  p.file('notes.md', 'notes\n');
  p.ok('check');
  p.ok('done', 'T1', '--who', 'ana', '--evidence', 'file:notes.md');
  p.ok('verdict', 'T1', '--result', 'pass', '--who', 'cy', '--evidence', 'file:notes.md');
  p.ok('check');
}

test('1: config.yaml missing is said by every command, and init puts it back with the modules the ledger shows', (t) => {
  const p = busy(t);
  p.ok('module', 'on', 'journey');
  p.ok('module', 'on', 'runs');
  p.ok('module', 'off', 'watch');
  const were = p.ok('module');
  rmSync(conf(p));
  allRefuse(p, [/config\.yaml is missing/, /fix: ldgr init --project /]);
  const before = p.read();
  assert.match(typedBack(p), /config\.yaml/);
  assert.equal(p.read(), before, 'no line is lost or added');
  assert.equal(p.ok('module'), were);
  finishes(p);
});

test('1: a guard on record comes back with the file, and git\'s copy is said and used', (t) => {
  const p = busy(t, { runs: 'agents,paid-models', flags: ['--budget', '40', '--name', 'Splitter'] });
  commit(p);
  rmSync(conf(p));
  assert.match(p.no('go'), /git holds/);
  typedBack(p);
  assert.match(readFileSync(conf(p), 'utf8'), /name: Splitter/);
  assert.match(readFileSync(conf(p), 'utf8'), /budget: 40/);
  finishes(p);
  const q = busy(t, { runs: 'agents,paid-models', flags: ['--budget', '40'] });
  rmSync(conf(q));
  assert.doesNotMatch(q.no('go'), /git holds/);
  typedBack(q);
  assert.match(readFileSync(conf(q), 'utf8'), /budget: 40/);
  finishes(q);
});

test('1: a journey that was released shows its module was on, though no line of it was ever filed', (t) => {
  const p = busy(t, { journey: 'yes' });
  fillDraft(p.dir);
  p.owner('release', 'v1.1', '--by', 'owner');
  rmSync(conf(p));
  typedBack(p);
  assert.match(p.ok('module'), /^on +journey$/m);
  finishes(p);
});

test('2: config.yaml empty or not YAML is said in true words, and the broken file is kept', (t) => {
  for (const [text, words] of [['', /config\.yaml is empty/], ['modules: [\n', /config\.yaml is not valid YAML/], ['just words\n', /config\.yaml holds no settings/]]) {
    const p = busy(t);
    writeFileSync(conf(p), text);
    allRefuse(p, [words]);
    typedBack(p);
    assert.equal(readFileSync(`${conf(p)}.aside`, 'utf8'), text);
    finishes(p);
  }
});

test('3 and 4: the contract folder, or one file of it, missing: said by every write, and init puts the shipped one back', (t) => {
  for (const gone of [['contract'], ['contract', 'v1.0', 'rules', 'ledger.yaml'], ['contract', 'v1.0', 'release.yaml']]) {
    const p = busy(t);
    const was = readFileSync(at(p, 'contract', 'v1.0', 'release.yaml'), 'utf8'), held = readFileSync(rules(p), 'utf8');
    rmSync(at(p, ...gone), { recursive: true });
    allRefuse(p, [/v1\.0(?:\/[\w./-]+)? was (?:removed after release|released and its folder is gone)/, /fix: ldgr init --project /]);
    typedBack(p);
    assert.equal(readFileSync(rules(p), 'utf8'), held);
    assert.equal(readFileSync(at(p, 'contract', 'v1.0', 'release.yaml'), 'utf8'), was);
    assert.deepEqual(readdirSync(at(p, 'contract')), ['v1.0']);
    finishes(p);
  }
});

test('3: a changed or added file of a release is moved aside, never written over', (t) => {
  const p = busy(t), held = readFileSync(rules(p), 'utf8');
  writeFileSync(rules(p), `${held}mine: 1\n`);
  writeFileSync(at(p, 'contract', 'v1.0', 'more.yaml'), 'a: 1\n');
  allRefuse(p, [/rules\/ledger\.yaml changed after release/, /more\.yaml was added after release/]);
  typedBack(p);
  assert.equal(readFileSync(rules(p), 'utf8'), held);
  assert.equal(readFileSync(at(p, 'aside', 'v1.0', 'rules', 'ledger.yaml'), 'utf8'), `${held}mine: 1\n`);
  assert.equal(readFileSync(at(p, 'aside', 'v1.0', 'more.yaml'), 'utf8'), 'a: 1\n');
  finishes(p);
});

test('3: a release that was never shipped comes back from git, and without git is sent to version control', (t) => {
  for (const held of [true, false]) {
    const p = busy(t);
    p.ok('draft');
    const own = at(p, 'contract', 'v1.1', 'rules', 'ledger.yaml');
    writeFileSync(own, `${readFileSync(own, 'utf8')}\nmine: 1\n`);
    p.owner('release', 'v1.1', '--by', 'owner');
    const text = readFileSync(own, 'utf8');
    if (held) commit(p);
    rmSync(at(p, 'contract', 'v1.1'), { recursive: true });
    if (held) {
      typedBack(p);
      assert.equal(readFileSync(own, 'utf8'), text);
      finishes(p);
    } else {
      const out = p.no('go');
      assert.match(out, /version control or a backup/);
      assert.doesNotMatch(out, /fix: ldgr init/);
      assert.equal(p.call(['init']).code, 1);
      assert.ok(!existsSync(own));
    }
  }
});

test('3: a record written by hand never gets a file written outside its version', (t) => {
  const p = busy(t);
  writeFileSync(at(p, 'x.txt'), 'x\n');
  commit(p);
  rmSync(at(p, 'x.txt'));
  const hash = createHash('sha256').update('x\n').digest('hex');
  appendFileSync(p.ledger, `${JSON.stringify({ id: 'L99', kind: 'release', version: 'v1.0', who: 'x', ts: '2027-01-01T00:00:00Z', files: { '../../x.txt': hash } })}\n`);
  assert.match(p.no('go'), /version control or a backup/);
  p.no('init');
  assert.ok(!existsSync(at(p, 'x.txt')));
});

const READ = [['go'], ['go', 'all'], ['go', '--who', 'ana'], ['ready'], ['brief', 'T1'], ['check'], ['verify'], ['versions'], ['rules'], ['lessons'], ['standards'], ['foundation'], ['module'], ['module', 'list'], ['runs']];
const WRITE = [['note', 'T1', 'x', '--who', 'ana'], ['done', 'T1', '--who', 'ana', '--evidence', 'file:notes.md'], ['start', 'T1', '--who', 'ben'], ['module', 'on', 'journey'], ['draft'],
  ['standards', '--start', 'base', '--who', 'lead'], ['foundation', 'pitch', 'We split a bill', '--evidence', 'file:notes.md', '--who', 'lead'], ['pin-head'], ['claude', 'on'], ['init', '--yes']];

for (const [file, row] of [['ledger.jsonl', 5], ['config.yaml', 2]]) {
  test(`${row}: a read-only ${file} is read as ever, with the warning and its fix first; only a write is refused`, (t) => {
    const p = busy(t, { runs: 'agents,jobs' });
    p.file('notes.md', 'notes\n');
    const was = READ.map((args) => p.ok(...args));
    const seen = p.call(['view']).stdout;
    chmodSync(at(p, file), 0o444);
    const warning = new RegExp(`^warned: \\.ldgr/${file.replace('.', '\\.')} cannot be written, [^\\n]+\\n {2}fix: chmod u\\+w [^\\n]+\\n`);
    for (const [i, args] of READ.entries()) {
      const out = p.ok(...args);
      assert.match(out, warning, args.join(' '));
      assert.equal(out.replace(warning, ''), was[i], args.join(' '));
    }
    const shown = p.call(['view']);
    assert.match(shown.out.slice(shown.stdout.length), warning, 'view says it beside its data');
    assert.equal(Object.keys(JSON.parse(shown.stdout)).join(), Object.keys(JSON.parse(seen)).join());
    allRefuse(p, [/^refused: \.ldgr\/[\w.]+ cannot be written/, /fix: chmod u\+w /], WRITE);
    const r = spawnSync('sh', ['-c', /fix: (chmod .*)$/m.exec(p.ok('go'))[1]], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    assert.doesNotMatch(p.ok('go'), /cannot be written/);
    finishes(p);
  });
}

test('6: two at once, and three, are each named in one answer, and the way back mends them in the order printed', (t) => {
  const p = busy(t);
  rmSync(conf(p));
  rmSync(at(p, 'contract'), { recursive: true });
  chmodSync(p.ledger, 0o444);
  const out = p.no('go');
  for (const w of [/config\.yaml is missing/, /folder is gone/, /ledger\.jsonl cannot be written/, /fix: chmod u\+w \S+ledger\.jsonl\n  then: ldgr init --project /]) assert.match(out, w);
  chmodSync(p.ledger, 0o644);
  typedBack(p);
  finishes(p);
});

test('7: nothing damaged: no new line, and init still says the project is there', (t) => {
  const p = busy(t);
  assert.doesNotMatch(p.ok('go'), /missing|cannot be written|removed after/);
  assert.match(p.no('init', '--yes'), /holds a project already/);
  assert.deepEqual(readdirSync(ledgerIn(p.dir)).filter((n) => /aside/.test(n)), []);
});

// ---------- after the grade ----------

const put = (path, text = 'x\n') => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text); };
/** Every file under a folder with what it holds: to show that nothing there was touched. */
const held = (dir) => readdirSync(dir, { recursive: true }).map(String).sort().map((f) => [f, statSync(join(dir, f)).isFile() ? readFileSync(join(dir, f), 'utf8') : 'folder']);

const LITTER = ['.DS_Store', 'Thumbs.db', 'notes.md', 'rules/.ledger.yaml.swp', 'rules/ledger.yaml~', 'rules/#ledger.yaml#', 'rules/ledger.yaml.orig', 'capabilities/.x.swp'];

test('after the grade, F4: a file the contract never reads stops nothing, and check names it', (t) => {
  const p = busy(t);
  p.file('notes.md', 'notes\n');
  for (const f of LITTER) put(at(p, 'contract', 'v1.0', f));
  symlinkSync('ana@host.123', at(p, 'contract', 'v1.0', 'rules', '.#ledger.yaml'));        // an editor's lock: a link to nothing
  assert.doesNotMatch(p.ok('go'), /warned:|refused:/);
  p.ok('note', 'T1', 'x', '--who', 'ana');
  for (const cmd of ['check', 'verify']) {
    const out = p.ok(cmd);
    assert.match(out, /^warned: .*contract does not read/);
    assert.match(out, /v1\.0\/\.DS_Store/);
    assert.match(out, /contract intact/);
  }
  assert.doesNotMatch(p.ok('view'), /Contract altered/);
  assert.match(p.no('init', '--yes'), /holds a project already/);
  for (const f of LITTER) assert.ok(existsSync(at(p, 'contract', 'v1.0', f)), f);
  finishes(p);
});

test('after the grade, F4: litter that was there at a release may change, and an owner\'s project goes on', (t) => {
  const p = busy(t);
  p.file('notes.md', 'notes\n');
  p.ok('draft');
  put(at(p, 'contract', 'v1.1', '.DS_Store'), 'one\n');
  p.owner('release', 'v1.1', '--by', 'owner');
  put(at(p, 'contract', 'v1.1', '.DS_Store'), 'two\n');
  put(at(p, 'contract', 'v1.1', 'Thumbs.db'));
  p.ok('note', 'T1', 'x', '--who', 'ana');
  finishes(p);
});

test('after the grade, F4: a .yaml added where the contract reads is still a fault, and changed or missing files stop work', (t) => {
  for (const f of ['more.yaml', 'rules/extra.yaml', 'capabilities/new.yaml', 'patterns/tools/mine.yaml']) {
    const p = busy(t);
    put(at(p, 'contract', 'v1.0', f), 'a: 1\n');
    put(at(p, 'contract', 'v1.0', '.DS_Store'));
    assert.match(p.no('go'), new RegExp(`v1\\.0/${f.replace('.', '\\.')} was added after release`));
    typedBack(p);
    assert.ok(!existsSync(at(p, 'contract', 'v1.0', f)) && existsSync(at(p, 'aside', 'v1.0', f)), f);
    assert.ok(existsSync(at(p, 'contract', 'v1.0', '.DS_Store')), 'what stops nothing is left where it is');
    finishes(p);
  }
});

test('after the grade, F1: init moves a link and never anything through it', (t) => {
  for (const [link, to] of [[['rules'], 'folder'], [['rules', 'ledger.yaml'], 'file'], [[], 'folder']]) {
    const p = busy(t), outside = join(dirname(p.dir), 'outside'), was = readFileSync(rules(p), 'utf8');
    const path = at(p, 'contract', 'v1.0', ...link);
    // What the link leads to: the released files, one of them changed, and something of the person's own.
    for (let n = 1; n <= 2; n++) {
      cpSync(path, join(outside, String(n)), { recursive: true });
      const changed = to === 'file' ? join(outside, String(n)) : join(outside, String(n), ...(link.length ? ['ledger.yaml'] : ['rules', 'ledger.yaml']));
      writeFileSync(changed, 'mine: 1\n');
      if (to === 'folder') put(join(outside, String(n), 'own.txt'), 'own\n');
    }
    const before = held(outside);
    // Twice, so that the second move does not go through the first link where it was put.
    for (let n = 1; n <= 2; n++) {
      rmSync(path, { recursive: true });
      symlinkSync(join(outside, String(n)), path);
      assert.match(typedBack(p), /the link itself/);
      assert.deepEqual(held(outside), before);
      assert.equal(readFileSync(rules(p), 'utf8'), was);
      assert.ok(!lstatSync(path).isSymbolicLink());
      p.ok('check');
    }
    finishes(p);
  }
});

test('after the grade, F1: a link added to a folder of the person\'s own stops nothing, and one the contract would read is moved alone', (t) => {
  const p = busy(t), docs = join(p.dir, 'docs');
  put(join(docs, 'notes.md'), 'notes\n');
  symlinkSync(docs, at(p, 'contract', 'v1.0', 'rules', 'docs'));
  p.ok('note', 'T1', 'x', '--who', 'ana');
  put(join(docs, 'one.yaml'), 'a: 1\n');
  symlinkSync(docs, at(p, 'contract', 'v1.0', 'capabilities'));
  const before = held(docs);
  assert.match(typedBack(p), /the link itself/);
  assert.deepEqual(held(docs), before);
  finishes(p);
});

test('after the grade, F2: where there is no git, no git command is printed', (t) => {
  for (const git_ of [false, true]) {
    const p = busy(t);
    p.ok('draft');
    const own = at(p, 'contract', 'v1.1', 'rules', 'ledger.yaml');
    writeFileSync(own, `${readFileSync(own, 'utf8')}\nmine: 1\n`);
    p.owner('release', 'v1.1', '--by', 'owner');
    if (git_) git(p, 'init', '-q');
    rmSync(at(p, 'contract', 'v1.1'), { recursive: true });
    const out = p.no('go');
    assert.match(out, /version control or a backup/);
    assert.equal(/git log/.test(out), git_, out);
    if (!git_) assert.doesNotMatch(out, /\bgit\b/);
  }
});

test('after the grade, F3: a config written again without git says what was read, assumed and lost, and switches on nothing the ledger does not show', (t) => {
  const p = busy(t, { runs: 'agents,paid-models', flags: ['--budget', '40', '--name', 'Splitter'] });
  p.file('notes.md', 'notes\n');
  rmSync(conf(p));
  const out = typedBack(p);
  assert.match(readFileSync(conf(p), 'utf8'), /^modules:\n {2}- sessions\n {2}- spend\n/m, 'what a line shows, the guard; and sessions, for go');
  for (const w of [/read from the ledger:[^]*modules on: spend[^]*spending guard: 40/, /assumed:[^]*name: proj[^]*sessions: switched on[^]*\n +ldgr module off sessions\n/, /lost[^]*port: [^]*runs: [^]*rerun_timeout_s: [^]*ldgr claude on/]) assert.match(out, w);
  // \`go\` works at once. Each other module is switched on again by a line typed as printed.
  assert.match(out, /next: ldgr go\n/);
  p.ok('go', '--who', 'ana');
  const lines = [...out.matchAll(/^ +ldgr (module on \S+)$/gm)].map((m) => m[1].split(' '));
  for (const id of ['foundation', 'knowledge', 'recheck', 'reports', 'standards', 'watch']) assert.ok(lines.some((l) => l[2] === id), id);
  assert.ok(!lines.some((l) => l[2] === 'sessions'));
  for (const l of lines.filter((x) => x[2] === 'knowledge')) p.ok(...l);
  finishes(p);
});

test('after the grade: sessions switched off on record stays off, and nothing says it was assumed', (t) => {
  const p = busy(t);
  p.ok('module', 'off', 'sessions');
  rmSync(conf(p));
  const out = typedBack(p);
  assert.doesNotMatch(readFileSync(conf(p), 'utf8'), /sessions/);
  assert.doesNotMatch(out, /sessions|next: ldgr go/);
  assert.match(out, /next: ldgr ready\n/);
  p.ok('ready');
});

// One list decides both: what the contract reads is a fault when added to a release, and what it does not is never opened.
const FORMS = [
  ['an editor\'s lock', '.#x.yaml', 'file'], ['a swap file', '.x.yaml.swp', 'file'], ['a backup', 'x.yaml~', 'file'], ['an autosave', '#x.yaml#', 'file'], ['a folder note', '.DS_Store', 'file'],
  ['a dangling lock', '.#x.yaml', 'nothing'], ['a link to a yaml under a lock\'s name', '.#x.yaml', 'link'], ['a link to a yaml', 'x.yaml', 'link'], ['a real yaml', 'x.yaml', 'file'], ['a yaml link to nothing', 'x.yaml', 'nothing'],
];
const FOLDERS = ['', 'rules', 'capabilities', 'patterns/tools'];

test('read or litter, never both: every contract folder by every form', (t) => {
  const p = busy(t), version = at(p, 'contract', 'v1.0'), outside = join(p.dir, 'own.yaml');
  const text = 'name: Marker\ngoals: [{ id: g1, title: Goal }]\nentities: [Thing]\n';
  writeFileSync(outside, text);
  for (const folder of FOLDERS) {
    for (const [what, name, kind] of FORMS) {
      const path = join(version, folder, name), row = `${folder || 'the root'}: ${what}`, litter = name !== 'x.yaml';
      mkdirSync(dirname(path), { recursive: true });
      if (kind === 'file') writeFileSync(path, text);
      else symlinkSync(kind === 'link' ? outside : 'ana@host.123', path);
      const terms = contract(openProject(p.dir), ['patterns']);
      const opened = Object.keys(terms.capabilities).length > 0 || draftProblems(['patterns'], version).length > 0;
      const out = p.call(['check']);
      assert.equal(out.code, litter ? 0 : 1, `${row}: ${out.out}`);
      // What is a fault in a folder that is read through by name is opened too; litter is opened nowhere.
      if (litter) assert.equal(opened, false, `${row} was opened`);
      else if (kind !== 'nothing' && ['capabilities', 'patterns/tools'].includes(folder)) assert.equal(opened, true, `${row} was not opened`);
      rmSync(path);
    }
  }
  p.ok('check');
});

test('read or litter: a release neither records nor trips over litter in its draft', (t) => {
  const p = busy(t);
  p.ok('draft');
  const draft = at(p, 'contract', 'v1.1');
  put(join(draft, 'capabilities', '.#y.yaml'), 'modules: [\n');
  put(join(draft, 'patterns', 'tools', 'mine.yaml~'), 'modules: [\n');
  put(join(draft, '.DS_Store'));
  symlinkSync('ana@host.123', join(draft, 'rules', '.#ledger.yaml'));
  p.owner('release', 'v1.1', '--by', 'owner');
  assert.deepEqual(Object.keys(p.lines().at(-1).files), ['rules/ledger.yaml']);
  assert.doesNotMatch(p.ok('check'), /refused/);
});
