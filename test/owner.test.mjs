// The owner's signature: an agent cannot approve as the owner through the command, by typing a name, reusing a signature or swapping the
// key. With no key nothing is approved, and ordinary work goes on. Every entry that can be corrected shows the one command that replaces
// it. Out of scope: somebody who edits the ledger file by hand, beyond the one rule about the form of an approval's fields.
import { ledgerIn } from './folder.mjs';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { renderDrawer, renderPage } from '../console/render.js';
import { apply, empty, hashOf, replay, serialise } from '../core/engine.mjs';
import { METHODS, signedBy, signedBytes } from '../core/owner.mjs';
import { MODULES, append, openProject, pinText, signWith } from '../core/store.mjs';
import { view } from '../core/view.mjs';
import { CLI, KIT, PASS, RUN, TYPED, atTerminal, project, run, tmp } from './helpers.mjs';

const EV = ['--evidence', 'file:notes.txt'];
/** A command as the owner types it in a terminal, answering what is asked with `words`. */
const typed = (p, words, ...args) => p.call(args, { env: atTerminal(words) });
const signs = (p, ...args) => { const r = typed(p, [PASS], ...args); assert.equal(r.code, 0, `ldgr ${args.join(' ')}\n${r.out}`); return r.out; };
const setKey = (p, pass = PASS) => { const r = typed(p, [pass, pass], 'key'); assert.equal(r.code, 0, r.out); return r.out; };
const see = (p) => view(openProject(p.dir));
const plain = (html) => html.replace(/<[^>]*>/g, ' ').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
const page = (p, name, more = {}) => plain(renderPage(see(p), name, { now: Date.now(), folds: {}, ...more }));
const pick = (p, area = 'database', tool = 'Postgres', ...more) => p.ok('decision', 'it fits the work', '--pick', tool, '--area', area, ...EV, ...more);

/** Nothing is written, the reason is that it needs the owner, and the fix is the very command for the owner to run. */
function needsOwner(p, ...args) {
  const before = p.read(), config = readFileSync(join(ledgerIn(p.dir), 'config.yaml'), 'utf8');
  const r = p.call(args);
  assert.equal(r.code, 1, `ldgr ${args.join(' ')} went through without the owner\n${r.out}`);
  assert.match(r.out, /refused: this needs the owner: /, r.out);
  assert.match(r.out, new RegExp(`fix: the owner runs in their own terminal: ${RUN} `), r.out);
  assert.equal(p.read(), before, 'nothing was written');
  assert.equal(readFileSync(join(ledgerIn(p.dir), 'config.yaml'), 'utf8'), config, 'the settings are as they were');
  return r.out;
}
/** The ledger rewritten by hand the way a determined agent would: the chain and the pin redone, so only a signature can tell. */
function rewrite(p, change) {
  const lines = change(p.lines());
  let prev = null;
  const raws = lines.map((l) => { const raw = JSON.stringify({ ...l, prev }); prev = hashOf(raw); return raw; });
  const text = `${raws.join('\n')}\n`;
  writeFileSync(p.ledger, text);
  writeFileSync(p.head, `${pinText(raws.length, prev, Buffer.byteLength(text))}\n`);
}
const everyFile = (dir) => readdirSync(dir).flatMap((n) => { const f = join(dir, n); return statSync(f).isDirectory() ? everyFile(f) : [f]; });

// ---------- with no key ----------

test('with no key nothing is approved, one line says how the owner sets one, and ordinary work goes on', (t) => {
  const p = project(t, { runs: 'agents,paid-models', flags: ['--budget', '50'] });
  // Ordinary work never asks for a key: a pick, a plain decision, a practice, a lower limit, a task from start to pass.
  pick(p, 'database');
  p.ok('decision', 'Money is kept in cents', ...EV);
  p.ok('practice', 'Round once', '--check', 'add them up', '--area', 'all');
  p.ok('budget', '40');
  p.task(); p.ok('start', 'T1', '--who', 'ana'); p.ok('step', 'T1', '1', '--who', 'ana'); p.ok('step', 'T1', '2', '--who', 'ana');
  p.ok('done', 'T1', '--who', 'ana', '--evidence', 'test:x');
  p.ok('verdict', 'T1', '--result', 'pass', '--who', 'ben', '--evidence', 'test:x');
  p.ok('draft');
  const before = p.read(), config = readFileSync(join(ledgerIn(p.dir), 'config.yaml'), 'utf8');
  for (const args of [['decision', 'The owner said yes', '--approves', 'database', ...EV, '--who', 'owner'], ['decision', 'steps matter', '--rule', 'no-steps', '--mode', 'warn', ...EV],
    ['budget', '60'], ['module', 'on', 'spend', '--budget', '90'], ['exception', 'T1', '--rule', 'no-steps', ...EV, 'a trial'], ['release', '--by', 'owner']]) {
    const said = p.no(...args);
    assert.match(said, new RegExp(`^refused: this needs the owner, and no owner key is set: .*\\n  fix: the owner sets one, once, in their own terminal: ${RUN} key\\n$`), args.join(' '));
    assert.equal(p.read(), before, args.join(' '));
  }
  assert.equal(readFileSync(join(ledgerIn(p.dir), 'config.yaml'), 'utf8'), config);
  // Refused at a terminal too: there is no key to sign with.
  assert.match(typed(p, [PASS], 'budget', '60').out, /no owner key is set/);
  assert.equal(p.read(), before);
  assert.match(p.ok('go'), /^Approvals are not protected: no owner key is set$/m);
  assert.match(page(p, 'overview'), /Approvals are not protected/);
  assert.match(page(p, 'rules'), /Approvals are not protected/);
  assert.equal(see(p).owner, undefined);
  setKey(p);
  signs(p, 'budget', '60');
});

/** The lines an older copy of the tool wrote with no key: a yes by a typed name. */
function olderProject(t) {
  const p = project(t);
  pick(p);
  handTyped(p, { kind: 'decision', decision: 'D2', who: 'eli', approves: ['database'], areas: [], evidence: [{ type: 'file', ref: 'notes.txt' }], text: 'The owner said yes' });
  return p;
}

test('an older project without a key reads as before, says it is not protected, and is asked for a key at its next approval', (t) => {
  const p = olderProject(t);
  assert.match(p.ok('check'), /contract intact/);
  assert.ok(see(p).decisions.every((d) => !('signed' in d)), 'nothing is marked until there is a key to mark it against');
  assert.equal(see(p).decisions[0].approves[0], 'database');
  assert.match(p.ok('go'), /^Approvals are not protected: no owner key is set$/m);
  assert.match(page(p, 'overview'), /Approvals are not protected/);
  p.task(); p.ok('start', 'T1', '--who', 'ana');
  assert.match(p.no('decision', 'not after all', '--supersedes', 'D2', ...EV), new RegExp(`no owner key is set[\\s\\S]*${RUN} key`));
  // The key is set: what was approved before stays and is marked.
  const said = setKey(p);
  assert.match(said, /Made before this key, kept and marked not signed:\n  L\d+ by eli: say yes to Postgres for database/);
  const S = see(p);
  assert.equal(S.decisions.find((d) => d.approves.length).signed, false);
  assert.equal(S.owner.unsigned >= 1, true);
  assert.match(page(p, 'decisions'), /not signed/);
  assert.match(page(p, 'built'), /not signed/);
  assert.match(p.ok('standards'), /approved in D2, not signed/);
  assert.match(p.ok('check'), /\d+ approvals? from before it (is|are) not signed/);
});

test('init tells the person, not the agent, to set the key; help, go and the skill do not', (t) => {
  const dir = join(tmp(t), 'proj');
  mkdirSync(join(dir, '.claude'), { recursive: true });
  const made = run(['init', '--project', dir, '--yes', '--runs', 'agents', '--claude', 'yes']);
  assert.match(made.out.trimEnd().split('\n').at(-1), new RegExp(`^Now, before any agent starts, set your owner key yourself, in your own terminal: cd \\S+ && ${RUN} key$`), made.out);
  for (const args of [['help'], ['help', 'all'], ['go']]) assert.doesNotMatch(run([...args, '--project', dir]).out, /ldgr(\.mjs)? key\b|^ {2}key\b/m, args.join(' '));
  assert.doesNotMatch(readFileSync(join(dir, '.claude', 'skills', 'ldgr', 'SKILL.md'), 'utf8'), /ldgr(\.mjs)? key\b/);
});

// ---------- the key ----------

test('the key is set in a terminal only, and the passphrase is in no file and no output', (t) => {
  const p = project(t);
  const r = p.call(['key']);
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, new RegExp(`this needs the owner.*\\n  fix: the owner runs in their own terminal: ${RUN} key`));
  const said = setKey(p);
  const k = p.lines().at(-1);
  assert.deepEqual([k.kind, k.key, k.method, k.sig.key], ['key', 'K1', 'passphrase', 'K1']);
  assert.ok(k.project && k.salt && k.public && k.sig.value);
  for (const text of [said, ...everyFile(p.dir).map((f) => readFileSync(f, 'utf8'))]) assert.ok(!text.includes(PASS), 'the passphrase was kept or printed');
  assert.equal(see(p).owner.fingerprint.length > 8, true);
  assert.match(p.ok('check'), new RegExp(`owner key ${see(p).owner.fingerprint}, set \\d{4}-\\d\\d-\\d\\d`));
  assert.match(page(p, 'rules'), new RegExp(see(p).owner.fingerprint));
  assert.doesNotMatch(p.ok('go'), /not protected|fingerprint/);
  assert.doesNotMatch(page(p, 'overview'), /not protected/);
});

test('the owner changes the key with the old passphrase: what it signed still holds, and only the new one signs from then on', (t) => {
  const p = project(t), NEW = 'six666';
  setKey(p);
  p.ok('decision', 'Why', '--pick', 'Postgres', '--area', 'database', ...EV); signs(p, 'decision', 'yes', '--approves', 'database', ...EV);
  const before = p.read(), first = see(p).owner.fingerprint;
  assert.match(p.no('key', '--change'), new RegExp(`needs the owner[^]*in their own terminal: ${RUN} key --change`), 'not without a terminal');
  assert.match(typed(p, ['not the old one', NEW, NEW], 'key', '--change').out, /does not open the key/);
  assert.match(typed(p, [PASS, 'five5', 'five5'], 'key', '--change').out, /at least 6 characters/);
  assert.equal(p.read(), before, 'nothing is written');
  const r = typed(p, [PASS, NEW, NEW], 'key', '--change');
  assert.equal(r.code, 0, r.out); assert.doesNotMatch(r.out + p.read(), /six666/);
  const k = p.lines().at(-1);
  assert.deepEqual([k.kind, k.key, k.sig.key], ['key', 'K2', 'K1'], 'the old key signs the new one');
  assert.notEqual(see(p).owner.fingerprint, first);
  p.ok('check');
  assert.ok(see(p).modules.standards.parts[0].approved, 'the yes given with the old key holds');
  p.ok('decision', 'Why', '--pick', 'Hono', '--area', 'api', ...EV);
  assert.match(typed(p, [PASS], 'decision', 'yes', '--approves', 'api', ...EV).out, /does not open the key/);
  assert.equal(typed(p, [NEW], 'decision', 'yes', '--approves', 'api', ...EV).code, 0);
  assert.match(p.no('key'), new RegExp(`change your passphrase: ${RUN} key --change`), 'typed again, key says how');
  assert.match(project(t).no('key', '--change'), /no owner key/);
});

test('a short passphrase, two that differ and a second key are refused', (t) => {
  const p = project(t);
  const before = p.read();
  assert.match(typed(p, ['five5', 'five5'], 'key').out, /at least 6 characters/);
  const short = project(t);
  assert.equal(typed(short, ['six666', 'six666'], 'key').code, 0, 'six are enough');
  assert.match(typed(p, [PASS, `${PASS}!`], 'key').out, /differ/);
  assert.equal(p.read(), before);
  setKey(p);
  const held = p.read();
  assert.match(typed(p, ['another four plain words', 'another four plain words'], 'key').out, /has its owner key/);
  assert.equal(p.read(), held);
});

// ---------- an agent cannot fake it ----------

test('typing the owner\'s name is refused, a wrong passphrase too, and the owner\'s passphrase signs', (t) => {
  const p = project(t);
  pick(p);
  setKey(p);
  const yes = ['decision', 'The owner said yes', '--approves', 'database', ...EV, '--who', 'owner'];
  const said = needsOwner(p, ...yes);
  assert.match(said, /say yes to Postgres for database/);
  assert.match(said, /--approves database --evidence file:notes\.txt --who owner/);
  const before = p.read();
  const wrong = typed(p, ['some other passphrase here'], ...yes);
  assert.equal(wrong.code, 1);
  assert.match(wrong.out, /does not open the key.*\n.*mistyped, or the key is not yours/);
  assert.equal(p.read(), before);
  const out = signs(p, ...yes);
  assert.match(out, /You are signing[^\n]*\n  say yes to Postgres for database: "The owner said yes"/, 'what is bound is shown before the question');
  assert.equal(p.lines().at(-1).sig.key, 'K1');
  assert.equal(see(p).decisions[0].signed, true);
  assert.match(p.ok('check'), /contract intact/);
});

test('every approval asks for the owner, and ordinary work does not', (t) => {
  const p = project(t, { runs: 'agents,paid-models', flags: ['--budget', '50'] });
  setKey(p);
  // Ordinary work: a pick nobody has approved, a plain decision, a swap of an unapproved pick, a practice, a lower limit.
  pick(p, 'database');
  pick(p, 'database', 'SQLite', '--supersedes', 'D2');
  p.ok('decision', 'Money is kept in cents', ...EV);
  p.ok('practice', 'Round once', '--check', 'add them up', '--area', 'all');
  p.ok('budget', '40');
  // What only the owner may do.
  needsOwner(p, 'decision', 'yes', '--approves', 'database', ...EV);
  needsOwner(p, 'decision', 'steps matter', '--rule', 'no-steps', '--mode', 'warn', ...EV);
  needsOwner(p, 'budget', '60');
  needsOwner(p, 'budget', 'none');
  needsOwner(p, 'module', 'on', 'spend', '--budget', '90');
  p.task();
  needsOwner(p, 'exception', 'T1', '--rule', 'wave-not-ready', ...EV, 'a trial');
  p.ok('draft');
  needsOwner(p, 'release', '--by', 'owner');
  // Once signed, taking any of it back needs the owner as well.
  signs(p, 'decision', 'yes', '--approves', 'database', ...EV);
  const yes = p.lines().at(-1).decision, picked = see(p).modules.standards.parts.find((x) => x.area === 'database').id;
  needsOwner(p, 'decision', 'not after all', '--supersedes', yes, ...EV);
  assert.match(needsOwner(p, 'decision', 'the other one', '--pick', 'MySQL', '--area', 'database', '--supersedes', picked, ...EV), /use MySQL for database/);
  signs(p, 'decision', 'steps matter', '--rule', 'no-steps', '--mode', 'warn', ...EV);
  const rule = p.lines().at(-1);
  needsOwner(p, 'decision', 'never mind', '--supersedes', rule.decision, ...EV);
  needsOwner(p, 'decision', rule.decision, 'reopened', '--for', rule.id, '--evidence', 'file:other.txt');
  signs(p, 'exception', 'T1', '--rule', 'wave-not-ready', ...EV, 'a trial');
  signs(p, 'release', '--by', 'owner');
  signs(p, 'budget', '60');
  signs(p, 'module', 'on', 'spend', '--budget', '90');
  assert.match(readFileSync(join(ledgerIn(p.dir), 'config.yaml'), 'utf8'), /^budget: 90$/m);
  assert.match(p.ok('check'), /contract intact/);
});

test('locking and unlocking need the owner', (t) => {
  const p = project(t);
  p.ok('goal', 'It works', '--measure', 'failed runs', '--target', '0 of 10');
  p.ok('goal', 'G1', '--now', '0 of 10', '--evidence', 'test:x');
  setKey(p);
  signs(p, 'foundation', 'yes');
  needsOwner(p, 'decision', 'ship it', '--lock', 'on', ...EV);
  signs(p, 'decision', 'ship it', '--lock', 'on', ...EV);
  needsOwner(p, 'decision', 'open again', '--lock', 'off', ...EV);
  signs(p, 'decision', 'open again', '--lock', 'off', ...EV);
});

test('a signature copied to another line, a changed line, and a line typed in unsigned all stop the ledger replaying', (t) => {
  const p = project(t);
  pick(p);
  pick(p, 'api', 'Hono');
  setKey(p);
  signs(p, 'decision', 'yes to the database', '--approves', 'database', ...EV);
  const kept = p.lines(), good = p.read(), pin = readFileSync(p.head, 'utf8');
  const back = () => { writeFileSync(p.ledger, good); writeFileSync(p.head, pin); };
  const broken = (change, rule) => { rewrite(p, change); assert.match(p.no('check'), rule); back(); };
  const signed = kept.at(-1), sig = signed.sig;
  broken((l) => [...l.slice(0, -1), { ...signed, approves: ['api'] }], /bad-signature/);
  broken((l) => [...l.slice(0, -1), { ...signed, text: 'yes to everything' }], /bad-signature/);
  broken((l) => [...l, { ...signed, id: 'L999', decision: 'D9', approves: ['api'], sig }], /bad-signature/);
  const { sig: _, ...bare } = signed;
  broken((l) => [...l, { ...bare, id: 'L999', decision: 'D9', approves: ['api'] }], /needs-owner/);
  broken((l) => [...l, { ...bare, id: 'L999', decision: 'D9', approves: ['api'], imported: true }], /needs-owner/);
  // An older line removed and the chain redone: the next signature no longer fits.
  broken((l) => l.filter((x) => x.pick !== 'Hono'), /bad-signature|bad-key/);
  assert.match(p.ok('check'), /contract intact/);
});

test('a signature is bound to its project', (t) => {
  const p = project(t);
  setKey(p);
  const k = p.lines().at(-1);
  assert.equal(signedBy(k, k.project, k), true);
  assert.equal(signedBy(k, 'another-project', k), false);
  assert.notDeepEqual(signedBytes('a', k), signedBytes('b', k));
});

test('a second key counts only when the key before it signed it', (t) => {
  const p = project(t);
  setKey(p);
  const method = METHODS[0], held = p.lines().at(-1);
  const mine = method.create('the agent picked these words'), line = { kind: 'key', who: 'agent', key: 'K2', project: held.project, method: method.id, ...mine.fields, text: 'owner key set' };
  signWith({ said: null, sign: mine.sign });
  t.after(() => signWith(null));
  const r = append(openProject(p.dir), line);
  assert.equal(r.ok, false);
  assert.match(r.why, /bad-key: a new key counts only when signed by the key before it/);
  // Signed by the key in force, it counts, and what follows is signed by the new one.
  signWith({ said: null, sign: method.open(held, PASS) });
  assert.equal(append(openProject(p.dir), line).ok, true);
  assert.notEqual(method.open(p.lines().at(-1), 'the agent picked these words'), null);
});

test('a way of signing is added without touching core', (t) => {
  const toy = { id: 'toy', min: 1, create: (s) => ({ fields: { word: s }, sign: () => s }), open: (k, s) => (k.word === s ? () => s : null), verify: (k, bytes, value) => value === k.word };
  METHODS.push(toy);
  t.after(() => METHODS.pop());
  const st = empty({ modules: MODULES });
  const line = (l) => { const x = JSON.parse(serialise(st, l)); x.sig = { key: 'K1', value: 'sesame' }; return apply(st, x); };
  line({ kind: 'key', who: 'o', ts: new Date().toISOString(), key: 'K1', project: 'p', method: 'toy', word: 'sesame', text: 'owner key set' });
  assert.equal(st.owner.key.method, 'toy');
  line({ kind: 'decision', who: 'o', ts: new Date().toISOString(), rule: 'no-steps', mode: 'warn', evidence: [{ type: 'file', ref: 'n' }], text: 'steps are optional' });
});

test('a module says which of its own lines need the owner, on or off, and core is not changed', () => {
  const charter = { id: 'charter', kinds: ['charter'], needsOwner: (st, l) => (l.kind === 'charter' && l.approved ? 'approve the charter' : null) };
  const ts = new Date().toISOString(), method = METHODS[0], made = method.create(PASS);
  const all = [...MODULES, charter];
  const st = empty({ modules: all, enabled: ['charter'] });
  const write = (l, sign) => { const x = JSON.parse(serialise(st, l)); if (sign) x.sig = { key: 'K1', value: sign(signedBytes('p', x)) }; apply(st, x); return JSON.stringify(x); };
  const k = write({ kind: 'key', who: 'o', ts, key: 'K1', project: 'p', method: method.id, ...made.fields, text: 'owner key set' }, made.sign);
  assert.throws(() => write({ kind: 'charter', who: 'agent', ts, approved: true, text: 'agreed' }), /this needs the owner: approve the charter/);
  write({ kind: 'charter', who: 'agent', ts, text: 'a draft' });
  const signed = write({ kind: 'charter', who: 'o', ts, approved: true, text: 'agreed' }, made.sign);
  assert.equal(replay(`${k}\n`, { modules: all }).owner.key.key, 'K1');
  const unsigned = JSON.stringify({ kind: 'charter', who: 'agent', ts, approved: true, text: 'agreed', id: 'L2', prev: hashOf(k) });
  assert.throws(() => replay(`${k}\n${unsigned}\n`, { modules: all, enabled: [] }), /needs the owner/, 'a module that is off is asked as well');
  assert.ok(signed);
});

test('what is written is what was signed, or nothing is', (t) => {
  const p = project(t);
  pick(p);
  setKey(p);
  const before = p.read(), sign = METHODS[0].open(p.lines().at(-1), PASS);
  signWith({ said: 'say yes to SQLite for database: "yes"', sign });
  t.after(() => signWith(null));
  assert.throws(() => append(openProject(p.dir), { kind: 'decision', who: 'o', approves: ['database'], areas: [], evidence: [{ type: 'file', ref: 'n' }], text: 'yes' }), /changed while you typed|is not what you signed/);
  assert.equal(p.read(), before);
});

// ---------- the one rule about a line typed by hand ----------

/** One more line at the end, chain and pin redone. */
const handTyped = (p, line) => rewrite(p, (l) => [...l, { id: `L${l.length + 1}`, ts: new Date().toISOString(), who: 'ana', text: 'typed by hand', ...line }]);
const commandRuns = (p, command, env = {}) => spawnSync('sh', ['-c', `ldgr() { node "${CLI}" "$@" --project "${p.dir}"; }\n${command.replace(new RegExp(`^${RUN} `), 'ldgr ')}`], { encoding: 'utf8', env: { ...process.env, ...env } });

test('in a keyed project a line whose approval fields are not in exactly the right form is refused', (t) => {
  const p = project(t, { runs: 'agents,paid-models', flags: ['--budget', '100'] });
  pick(p);
  setKey(p);
  const good = p.read(), pin = readFileSync(p.head, 'utf8');
  const decision = (o) => ({ kind: 'decision', decision: 'D99', evidence: [{ type: 'file', ref: 'n' }], ...o });
  const lesson = (o) => ({ kind: 'lesson', lesson: 'K1', pattern: 'tag', ...o });
  for (const line of [decision({ approves: 'database' }), decision({ approves: [7] }), decision({ lock: 'maybe' }), decision({ guard: '99999' }),
    decision({ pick: 'MySQL', areas: 'database' }), lesson({ lock: 'off' }), lesson({ approves: ['database'] }), lesson({ guard: null }), lesson({ mode: 'warn' })]) {
    handTyped(p, line);
    const said = p.no('check');
    assert.match(said, /^refused: line \d+: bad-approval: line L\d+: "\w+" is not in the form an approval takes\n/, `${JSON.stringify(line)}\n${said}`);
    writeFileSync(p.ledger, good); writeFileSync(p.head, pin);
  }
  // A module's form is its own: one more field takes no change in core.
  const ts = new Date().toISOString(), method = METHODS[0], made = method.create(PASS);
  const charter = { id: 'charter', kinds: ['charter'], approvalForms: { charter: (v) => v === 'agreed' } };
  const st = empty({ modules: [...MODULES, charter], enabled: ['charter'] });
  const write = (l) => { const x = JSON.parse(serialise(st, l)); x.sig = { key: 'K1', value: made.sign(signedBytes('p', x)) }; apply(st, x); };
  write({ kind: 'key', who: 'o', ts, key: 'K1', project: 'p', method: method.id, ...made.fields, text: 'owner key set' });
  assert.throws(() => write({ kind: 'charter', who: 'o', ts, charter: 'maybe', text: 'a' }), /"charter" is not in the form/);
  write({ kind: 'charter', who: 'o', ts, charter: 'agreed', text: 'a' });
});

// ---------- what a keyed project prints, and where the owner finds the command ----------

test('with a key, the refusal of a locked project prints no command that unlocks it', (t) => {
  const p = project(t);
  p.ok('goal', 'It works', '--measure', 'failed runs', '--target', '0 of 10');
  p.ok('goal', 'G1', '--now', '0 of 10', '--evidence', 'test:x');
  setKey(p);
  signs(p, 'foundation', 'yes'); signs(p, 'decision', 'ship it', '--lock', 'on', ...EV);
  for (const args of [['practice', 'Round once', '--check', 'add them up', '--area', 'all'], ['module', 'off', 'standards']]) {
    const said = p.no(...args);
    assert.match(said, /fix: ask the owner: only they unlock it, in their own terminal/, said);
    assert.doesNotMatch(said, /--lock/, said);
  }
});

test('the Rules page gives the owner the command that locks, and it runs', (t) => {
  const p = project(t);
  p.ok('goal', 'It works', '--measure', 'failed runs', '--target', '0 of 10');
  assert.doesNotMatch(page(p, 'rules'), /--lock on/, 'not offered before the project is ready');
  p.ok('goal', 'G1', '--now', '0 of 10', '--evidence', 'test:x');
  assert.doesNotMatch(page(p, 'rules'), /--lock on/, 'nor while a goal is not signed');
  p.owner('foundation', 'yes');
  const command = new RegExp(`${RUN} decision "why it is locked" --lock on --evidence file:notes\\.txt`).exec(page(p, 'rules'))?.[0];
  assert.ok(command, page(p, 'rules'));
  assert.match(page(p, 'rules'), /The owner locks it, in their own terminal/);
  assert.match(commandRuns(p, command).stdout + commandRuns(p, command).stderr, /this needs the owner: lock the rules/);
  const owner = commandRuns(p, command, atTerminal());
  assert.equal(owner.status, 0, `${owner.stdout}${owner.stderr}`);
  assert.doesNotMatch(page(p, 'rules'), /--lock on/);
});

test('with one pick approved, go still offers the swap of the ones nobody approved', (t) => {
  const p = project(t);
  pick(p, 'database');
  pick(p, 'api', 'Hono');
  setKey(p);
  signs(p, 'decision', 'yes', '--approves', 'database', ...EV);
  const go = p.ok('go'), line = go.split('\n').find((l) => l.includes('wants another tool'));
  assert.match(line, /another tool for api: ldgr decision "why" --pick "<tool>" --area api --supersedes D2 /, go);
  assert.doesNotMatch(line, /database/, go);
  signs(p, 'decision', 'yes', '--approves', 'api', ...EV);
  assert.match(p.ok('go'), /another tool for one of database \(D1\), api \(D2\): nothing to type: the owner does this/);
});

test('the Decisions page offers a new spending limit on the limit in force only', (t) => {
  const p = project(t, { runs: 'agents,paid-models', flags: ['--budget', '40'] });
  p.ok('budget', '30');
  const S = see(p), folds = { now: Date.now(), folds: {} };
  const offered = (open) => plain(renderPage(S, 'decisions', { ...folds, open })).match(/ldgr budget 50 "why"/g)?.length ?? 0;
  assert.deepEqual([offered('D2'), offered('D1')], [1, 0], 'it is on the newest, not on the one made at init');
});

// ---------- what was approved before the key, and what a keyed project trusts ----------

test('with a key, nothing is written under a contract the owner did not release', (t) => {
  const p = project(t);
  p.task();
  setKey(p);
  cpSync(join(ledgerIn(p.dir), 'contract', 'v1.0'), join(ledgerIn(p.dir), 'contract', 'v9.9'), { recursive: true });
  const before = p.read(), said = p.no('note', 'T1', 'under a contract nobody released');
  assert.match(said, /v9\.9 has no release on record/);
  assert.equal(p.read(), before);
});

test('with no key a contract folder is read as before', (t) => {
  const p = project(t);
  p.task();
  cpSync(join(ledgerIn(p.dir), 'contract', 'v1.0'), join(ledgerIn(p.dir), 'contract', 'v9.9'), { recursive: true });
  p.ok('note', 'T1', 'with no key this is as before');
});

// ---------- agents are not offered what they cannot do ----------

test('ready no longer offers the enforce command; the Rules page gives it to the owner, and it runs', (t) => {
  const p = project(t);
  for (const id of ['T1', 'T2', 'T3']) { p.ok('task', `work ${id}`, '--accept', 'ok'); p.ok('start', id, '--who', 'ana'); }
  const said = p.ok('ready');
  assert.match(said, /rules ready to enforce, if the owner approves: no-steps \(3 runs\)/);
  assert.doesNotMatch(said, /--mode enforce/);
  assert.doesNotMatch(p.ok('go'), /--mode enforce/);
  const command = new RegExp(`${RUN} decision "why it must hold" --rule no-steps --mode enforce( --evidence line:L\\d+){3}`).exec(page(p, 'rules'))?.[0];
  assert.ok(command, page(p, 'rules'));
  p.key();
  const r = commandRuns(p, command, atTerminal());
  assert.equal(r.status, 0, `${r.stdout}${r.stderr}`);
});

test('with a key, go and next send the yes to the owner and print no command for an agent', (t) => {
  const p = project(t);
  setKey(p);
  const next = pick(p);
  assert.doesNotMatch(next, /--approves/);
  assert.match(next, /the owner's yes, given in their own terminal/);
  p.ok('goal', 'It works', '--measure', 'failed runs', '--target', '0 of 10');
  p.ok('practice', 'Round once', '--check', 'add them up', '--area', 'database');
  p.ok('wave', 'W1', '--title', 'First', '--goal', 'something', '--area', 'database');
  p.task('Do it', '--wave', 'W1');
  const go = p.ok('go');
  assert.doesNotMatch(go, /--approves|--lock|--mode/, go);
  assert.match(go, /The owner says yes to Postgres for database: nothing to type: the owner does this in their own terminal/);
  assert.match(p.no('start', 'T1', '--who', 'ana'), /in their own terminal/);
});

// ---------- correcting an entry ----------

test('each entry that can be corrected shows the one command that replaces it, and the command runs', (t) => {
  const p = project(t);
  p.ok('goal', 'It works', '--measure', 'failed runs', '--target', '0 of 10');
  pick(p);
  p.owner('decision', 'yes', '--approves', 'database', ...EV);
  p.ok('decision', 'Deposits are a flat fee', '--area', 'money', ...EV);
  p.ok('practice', 'Round once', '--check', 'add them up', '--area', 'money');
  p.ok('lesson', 'Count in cents', '--pattern', 'money');
  p.ok('assumption', 'Most riders pay by card');
  const shown = {
    decisions: ['decision "why this one" --pick "its name" --area database --supersedes D1', 'decision "why it is taken back" --supersedes D2', 'decision "what holds instead" --area money --supersedes D3', 'assumption "what is true instead" --supersedes A1'],
    goals: ['goal "what must be true" --measure "what is counted" --target "0 of 200" --supersedes G1'],
    built: ['practice "a better rule" --check "how to test it" --area money --supersedes S1'],
    lessons: ['lesson "what is true instead" --pattern money --supersedes K1'],
  };
  for (const [name, commands] of Object.entries(shown)) {
    for (const c of commands) {
      const html = page(p, name, { open: / --supersedes (\S+)/.exec(c)[1] });
      const full = new RegExp(`(ldgr|${RUN}) ${c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}( --evidence [a-z]+:\\S+)?`).exec(html)?.[0];
      assert.ok(full, `${name}: ${c}\n${html}`);
      const dir = join(tmp(t), 'p');
      cpSync(p.dir, dir, { recursive: true });
      const r = commandRuns({ dir }, full, atTerminal());
      assert.equal(r.status, 0, `${full}\n${r.stdout}${r.stderr}`);
    }
  }
});

test('a rule, a lock and the spending limit each show a replacement that runs', (t) => {
  const p = project(t, { runs: 'agents,paid-models', flags: ['--budget', '40'] });
  p.ok('goal', 'It works', '--measure', 'failed runs', '--target', '0 of 10');
  p.ok('goal', 'G1', '--now', '0 of 10', '--evidence', 'test:x');
  p.owner('decision', 'steps are wanted', '--rule', 'no-steps', '--mode', 'warn', ...EV);
  p.owner('foundation', 'yes'); p.owner('decision', 'ship it', '--lock', 'on', ...EV);
  const runs = (c, open) => {
    const full = new RegExp(`(ldgr|${RUN}) ${c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).exec(page(p, 'decisions', { open }))?.[0];
    assert.ok(full, `${c}\n${page(p, 'decisions')}`);
    const r = commandRuns(p, full, atTerminal());
    assert.equal(r.status, 0, `${full}\n${r.stdout}${r.stderr}`);
  };
  assert.doesNotMatch(page(p, 'decisions', { open: 'D2' }), /--mode warn --supersedes/, 'a locked rule is not offered for change');
  runs('decision "why it opens again" --lock off --evidence file:notes.txt', 'D3');
  runs('decision "why it no longer holds" --rule no-steps --mode warn --supersedes D2 --evidence file:notes.txt', 'D2');
  runs('budget 50 "why"', 'D1');
});

// ---------- a real terminal ----------

test('in a real terminal the passphrase is asked for and not shown', async (t) => {
  if (spawnSync('script', ['--version']).status !== 0) return t.skip('needs the util-linux "script" command');
  const p = project(t);
  const child = spawn('script', ['-qec', `'${process.execPath}' '${CLI}' key --project '${p.dir}'`, '/dev/null']);
  let out = '', sent = 0;
  child.stdout.on('data', (d) => {
    out += d;
    const asked = (out.match(/New passphrase[^\n]*: |Type it again: /g) ?? []).length;
    while (sent < asked) { sent++; setTimeout(() => child.stdin.write(`${PASS}\r`), 100); }
  });
  const timer = setTimeout(() => child.kill(), 20000);
  const code = await new Promise((done) => child.on('close', done));
  clearTimeout(timer);
  assert.equal(code, 0, out);
  assert.ok(!out.includes(PASS), 'the passphrase was echoed');
  assert.equal(p.lines().at(-1).kind, 'key');
});

// ---------- what the judge of r7 asked for ----------

test('a key that is already there says when it was set, by whom, and what to do if it was not you', (t) => {
  const p = project(t);
  const set = typed(p, [PASS, PASS], 'key', '--who', 'eli');
  assert.equal(set.code, 0, set.out);
  const line = p.lines().at(-1);
  for (const r of [p.call(['key']), typed(p, [PASS, PASS], 'key')]) {
    assert.equal(r.code, 1, r.out);
    assert.ok(r.out.startsWith(`refused: this project has its owner key already, set ${line.ts.slice(0, 10)} ${line.ts.slice(11, 16)} UTC by eli (line ${line.id}, key ${see(p).owner.fingerprint})\n  fix: `), r.out);
    assert.match(r.out, /If that was not you, put \.ldgr\/ back from before that line, then set yours/);
    assert.ok(r.out.includes(`grep -n '"kind":"key"' .ldgr/ledger.jsonl`), r.out);
    assert.match(r.out, /git log -p \.ldgr\/ledger\.jsonl/);
  }
  assert.match(typed(p, ['some other passphrase here'], 'budget', '5').out + typed(p, ['some other passphrase here'], 'decision', 'x', '--rule', 'no-steps', '--mode', 'warn', ...EV).out, /ldgr\.mjs key says who set it and what to do/);
});

test('a module that holds something the owner signed, or the spending limit, stays on until the owner takes it back', (t) => {
  const p = project(t, { runs: 'agents,paid-models', flags: ['--budget', '50'] });
  const config = () => readFileSync(join(ledgerIn(p.dir), 'config.yaml'), 'utf8');
  let before = p.read(), was = config();
  assert.equal(p.no('module', 'off', 'spend'), `refused: spend stays on: a spending limit of $50.00 is recorded\n  fix: the owner removes it first, in their own terminal: ${TYPED} budget none\n`);
  assert.deepEqual([p.read(), config()], [before, was]);
  setKey(p);
  assert.match(needsOwner(p, 'budget', 'none'), /this needs the owner: remove the spending limit of \$50\.00: /);
  signs(p, 'budget', 'none');
  p.ok('module', 'off', 'spend');
  // The same for the owner's yes, which the standards module holds.
  pick(p);
  p.ok('module', 'on', 'spend');
  signs(p, 'decision', 'yes', '--approves', 'database', ...EV);
  const yes = p.lines().at(-1).decision;
  before = p.read(); was = config();
  assert.equal(p.no('module', 'off', 'standards'), `refused: standards stays on: the owner's signed yes to Postgres for database is on record (${yes})\n  fix: the owner takes it back first, in their own terminal: ${TYPED} decision "why" --supersedes ${yes} --evidence file:<notes> --who owner\n`);
  assert.deepEqual([p.read(), config()], [before, was]);
  signs(p, 'decision', 'not after all', '--supersedes', yes, ...EV);
  p.ok('module', 'off', 'standards');
});

/** ana asks, and somebody types an answer. */
function answeredBy(t, type, { key = true } = {}) {
  const p = project(t);
  p.task(); p.ok('start', 'T1', '--who', 'ana');
  p.ok('block', 'T1', 'Which shop first?', '--type', type, '--who', 'ana');
  if (key) setKey(p);
  const said = p.ok('answer', 'T1', 'the near one', '--who', 'ana-helper');
  return { p, said };
}
const panel = (p) => plain(renderDrawer(see(p), { task: 'T1' }, { now: Date.now(), folds: {} }));

test('an answer is not an approval: it says who typed it, and in a keyed project that a decision is not signed', (t) => {
  const { p } = answeredBy(t, 'decision');
  assert.match(p.ok('brief', 'T1'), /^answer {3}by ana-helper \(not signed\): the near one$/m);
  assert.match(p.ok('go', '--who', 'ana'), /T1 is answered, ready to carry on: go on with it \(answered by ana-helper \(not signed\)\)/);
  assert.match(p.ok('block', 'T1', '--wait', '--who', 'ana'), /^answered by ana-helper \(not signed\): the near one$/m);
  assert.match(panel(p), /answered by ana-helper \(not signed\): the near one/);
  assert.match(panel(p), /answer the near one \(not signed\)/, 'the history says so too');
  assert.match(page(p, 'overview'), /ana-helper answered \(not signed\): the near one/);
  // Activity is one row a task: the answer is inside the row, and in the list of every line. Both say it is not signed.
  const activity = (ui) => plain(renderPage(see(p), 'activity', { now: Date.now(), folds: {}, waveOpen: [], tlOpen: [], actOpen: [], ...ui }));
  assert.match(activity({ actOpen: ['T1'] }), /the near one \(not signed\)/);
  assert.match(activity({ filters: { activity: 'lines' } }), /the near one \(not signed\)/);
  // Once the work goes on, the history still says it.
  p.ok('start', 'T1', '--who', 'ana');
  assert.match(panel(p), /answer the near one \(not signed\)/);
});

test('an answer to another type of question, or with no key, carries no such mark', (t) => {
  for (const { p } of [answeredBy(t, 'access'), answeredBy(t, 'decision', { key: false })]) {
    for (const text of [p.ok('brief', 'T1'), p.ok('go', '--who', 'ana'), panel(p), page(p, 'overview'), page(p, 'activity')]) assert.doesNotMatch(text, /not signed/);
    assert.match(p.ok('brief', 'T1'), /^answer {3}by ana-helper: the near one$/m);
  }
});

test('go puts the command that answers beside the question, for the owner', (t) => {
  const p = project(t);
  p.task(); p.ok('start', 'T1', '--who', 'ana');
  p.ok('block', 'T1', 'Which shop first?', '--type', 'decision', '--who', 'ana');
  assert.match(p.ok('go', '--who', 'ben'), new RegExp(`^ {2}T1 ana asks \\(decision\\): Which shop first\\?\\n {4}the owner answers: ${RUN} answer T1 "your answer" --who owner$`, 'm'));
  p.ok('answer', 'T1', 'the near one', '--who', 'owner');
  assert.doesNotMatch(p.ok('go', '--who', 'ben'), /the owner answers/);
});
