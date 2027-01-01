// A project's own numbers: .ldgr/plugins/rules.yaml. Its number or list wins, then its released contract's, then core's, each within a
// floor and a ceiling; any other key is named and passed over. No test waits: the child's clock is moved on instead (clock.mjs).
import { ledgerIn } from './folder.mjs';
import assert from 'node:assert/strict';
import { appendFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { SETTINGS, ownSettings, setting } from '../core/engine.mjs';
import { load, openProject } from '../core/store.mjs';
import { moved } from './clock.mjs';
import { project } from './helpers.mjs';

const PROOF = ['--evidence', 'command:npm test'];
const FILE = 'plugins/rules.yaml';

/** What the project's own rules file says. */
function put(p, text) {
  mkdirSync(join(ledgerIn(p.dir), 'plugins'), { recursive: true });
  writeFileSync(join(ledgerIn(p.dir), FILE), text);
}
/** A released contract with this at the end of its rules file. */
function released(p, text, change = (x) => x) {
  p.ok('draft');
  const file = join(ledgerIn(p.dir), 'contract', 'v1.1', 'rules', 'ledger.yaml');
  writeFileSync(file, change(readFileSync(file, 'utf8')));
  appendFileSync(file, text);
  p.owner('release', 'v1.1', '--by', 'owner');
}
const freeAt = (to) => (text) => text.replace('free_minutes: 30', `free_minutes: ${to}`);
/** A project with T1 in ana's hands. */
function held(t) {
  const p = project(t);
  p.task();
  p.ok('start', 'T1', '--who', 'ana');
  return p;
}
const later = (p, minutes, ...args) => p.call(args, moved(minutes)).out;
const inForce = (p, key) => setting(load(openProject(p.dir)).st, key);
/** What go says of the file: its warned line and the fix under it. */
const warned = (p) => /^warned: .*\n {2}fix: .*$/m.exec(p.ok('go'))?.[0] ?? '';
/** That T1 frees after this many minutes, and not before. */
function frees(p, minutes) {
  assert.match(later(p, minutes - 1, 'start', 'T1', '--who', 'ben'), /not-owner: ana has T1: it frees in 1 min/);
  assert.match(later(p, minutes + 1, 'start', 'T1', '--who', 'ben'), /^T1 start recorded/);
}

test('free_minutes: 45 frees held work after 45 minutes, and go says the number is yours', (t) => {
  const p = held(t);
  put(p, 'hold: {free_minutes: 45}\n');
  assert.match(p.ok('go'), /^Yours, from plugins\/rules\.yaml: hold\.free_minutes 45$/m);
  assert.match(p.ok('go', '--who', 'ben'), /^Yours, from plugins\/rules\.yaml: hold\.free_minutes 45$/m);
  assert.equal(warned(p), '');
  frees(p, 45);
});

test('free_minutes under the floor is named, and 30 is used', async (t) => {
  for (const n of [0, 1]) {
    await t.test(`free_minutes: ${n}`, (t) => {
      const p = held(t);
      put(p, `hold: {free_minutes: ${n}}\n`);
      assert.equal(warned(p), `warned: plugins/rules.yaml: hold.free_minutes is ${n}\n  fix: under hold: write free_minutes as a whole number from 5 to 1440`);
      assert.doesNotMatch(p.ok('go'), /^Yours, from/m);
      frees(p, 30);
    });
  }
});

test('a key that is core\'s is named and passed over, and what it would change stays', (t) => {
  const p = held(t);
  put(p, 'limits: {text: 5000}\n');
  assert.match(warned(p), /^warned: plugins\/rules\.yaml: limits is core's and cannot be set here\n {2}fix: /);
  assert.match(p.no('note', 'T1', 'x'.repeat(201), '--who', 'ana'), /too-long/);
  put(p, 'enforcement: {day_one: {rules: []}}\n');
  assert.match(warned(p), /^warned: plugins\/rules\.yaml: enforcement is core's and cannot be set here\n {2}fix: /);
  p.ok('done', 'T1', ...PROOF, '--who', 'ana');
  assert.match(p.no('verdict', 'T1', '--result', 'pass', ...PROOF, '--who', 'ana'), /self-verdict/);
});

test('any other key is named, and the rest of the file is still taken', (t) => {
  const p = held(t);
  put(p, 'hold: {free_minutes: 45, rule: mine}\nfree_minutes: 9\nconstructor: 1\nwatch: 3\n');
  const said = warned(p);
  for (const why of ['free_minutes goes under hold:', 'watch holds no settings', 'hold.rule is core\'s and cannot be set here', 'and 1 more']) assert.ok(p.ok('go').includes(why), `${why}: ${said}`);
  assert.match(p.ok('go'), /under hold: a project sets only free_minutes/);
  assert.equal(inForce(p, 'hold.free_minutes'), 45);
});

test('a list of your own adds to core\'s, for a block type and a price, and never takes away', (t) => {
  const p = held(t);
  assert.match(p.no('block', 'T1', 'May we?', '--type', 'legal', '--who', 'ana'), /"legal" is not a type of block/);
  put(p, 'block_types: [legal]\nprices: [night, batch]\n');
  const types = [...SETTINGS.block_types.core, 'legal'];
  assert.match(p.ok('help', 'block'), new RegExp(`--type <${types.join('\\|')}>`));
  assert.match(p.ok('go', '--who', 'ana'), new RegExp(`--type <${types.join('\\|')}>`));
  assert.match(p.ok('go'), /^Yours, from plugins\/rules\.yaml: block_types adds legal · prices adds night$/m);
  assert.deepEqual(inForce(p, 'prices'), ['batch', 'realtime', 'night']);
  p.ok('block', 'T1', 'May we?', '--type', 'legal', '--who', 'ana');
  p.task('Other');
  p.ok('start', 'T2', '--who', 'cy');
  p.ok('block', 'T2', 'May we ship?', '--type', 'decision', '--who', 'cy');
});

test('a released contract\'s own list is read as before, and a plugin adds to it', (t) => {
  const p = held(t);
  released(p, '\nblock_types: [decision, audit]\n');
  assert.deepEqual(inForce(p, 'block_types'), ['decision', 'audit']);
  put(p, 'block_types: [legal]\n');
  assert.deepEqual(inForce(p, 'block_types'), [...SETTINGS.block_types.core, 'audit', 'legal']);
});

test('an old project keeps its contract\'s number with no plugin, and a plugin wins over it', (t) => {
  const p = held(t);
  released(p, '', freeAt(45));
  assert.equal(inForce(p, 'hold.free_minutes'), 45);
  assert.doesNotMatch(p.ok('go'), /^Yours, from|^warned:/m);
  put(p, 'hold: {free_minutes: 20}\n');
  assert.match(p.ok('go'), /^Yours, from plugins\/rules\.yaml: hold\.free_minutes 20$/m);
  frees(p, 20);
});

test('a number out of range leaves the next in the order: the contract\'s', (t) => {
  const p = held(t);
  released(p, '', freeAt(45));
  put(p, 'hold: {free_minutes: 2}\n');
  assert.match(warned(p), /hold\.free_minutes is 2/);
  frees(p, 45);
});

test('a file that is not YAML is named, and core or the contract\'s numbers are used', (t) => {
  const p = held(t);
  put(p, 'hold: {free_minutes: 45\n');
  assert.match(warned(p), /^warned: plugins\/rules\.yaml: line \d+ is not readable YAML\n {2}fix: correct the YAML on that line, or the one before it$/);
  assert.equal(inForce(p, 'hold.free_minutes'), 30);
  released(p, '', freeAt(45));
  assert.equal(inForce(p, 'hold.free_minutes'), 45);
  put(p, '- just\n- a list\n');
  assert.match(warned(p), /rules\.yaml: not a map of settings/);
  put(p, '# nothing yet\n');
  assert.equal(warned(p), '');
  rmSync(join(ledgerIn(p.dir), FILE));
  mkdirSync(join(ledgerIn(p.dir), FILE));
  assert.match(warned(p), /rules\.yaml: not a plain file in plugins\//);
});

/** Every key with a value of its own, unlike core's, as the file writes it. */
const OWN = { 'hold.free_minutes': 41, 'reports.silent_minutes': 21, 'reports.every_calls': 3, 'reports.checkin_minutes': 22, 'reports.wait_seconds': 23, 'reports.eta_minutes': 31,
  'watch.going_dark': 24, 'watch.in_isolation': 25, 'watch.drifting': 26, 'watch.deciding_alone': 27, 'watch.claiming_done': 28, 'watch.repeating': 3,
  'stale.window_hours': 29, block_types: ['decision', 'legal'], prices: ['night'] };
const yamlOf = (all) => {
  const out = {};
  for (const [key, value] of Object.entries(all)) {
    const [group, name] = key.split('.');
    if (name) (out[group] ??= {})[name] = value;
    else out[group] = value;
  }
  return JSON.stringify(out);
};

test('one table holds every key, each is taken from the file, and none past its floor or ceiling', (t) => {
  const p = held(t);
  assert.deepEqual(Object.keys(SETTINGS).sort(), Object.keys(OWN).sort());
  put(p, yamlOf(OWN));
  const added = (key, value) => (SETTINGS[key].floor === undefined ? [...new Set([...SETTINGS[key].core, ...value])] : value);
  for (const [key, value] of Object.entries(OWN)) assert.deepEqual(inForce(p, key), added(key, value), key);
  const numbers = Object.entries(SETTINGS).filter(([, s]) => s.floor !== undefined);
  for (const edge of ['floor', 'ceiling']) {
    put(p, yamlOf(Object.fromEntries(numbers.map(([key, s]) => [key, s[edge]]))));
    for (const [key, s] of numbers) assert.equal(inForce(p, key), s[edge], `${key} at its ${edge}`);
    const past = edge === 'floor' ? -1 : 1;
    put(p, yamlOf(Object.fromEntries(numbers.map(([key, s]) => [key, s[edge] + past]))));
    for (const [key, s] of numbers) assert.equal(inForce(p, key), s.core, `${key} past its ${edge}`);
  }
  for (const wrong of ['"45"', '45.5', 'true', '[45]', '.inf']) {
    put(p, `hold: {free_minutes: ${wrong}}\n`);
    assert.equal(inForce(p, 'hold.free_minutes'), 30, wrong);
  }
  for (const wrong of ['[]', 'legal', '[a|b]', '["two words"]', '[1]']) {
    put(p, `block_types: ${wrong}\n`);
    assert.deepEqual(inForce(p, 'block_types'), SETTINGS.block_types.core, wrong);
    assert.match(warned(p), /block_types is not a list of names/, wrong);
  }
});

// ---------- each read site asks the table ----------

test('silent_minutes of your own frees work sooner after a note', (t) => {
  const p = held(t);
  put(p, 'reports: {silent_minutes: 5}\n');
  p.ok('note', 'T1', 'chose the small size, going on', '--who', 'ana');
  assert.match(p.no('start', 'T1', '--who', 'ben'), /it frees in 5 min/);
});

/** One thing Claude Code's hooks tell of ana's session. */
function hook(p, event, extra) {
  const r = p.call(['report', 'claude-code'], { env: { CLAUDE_PID: String(process.pid) }, input: JSON.stringify({ hook_event_name: event, session_id: 's1', ...extra }) });
  assert.equal(r.code, 0, r.out);
  return r.stdout;
}

test('the reports numbers of your own are those an agent\'s program is held to, over a contract\'s', (t) => {
  const p = project(t);
  p.task();
  released(p, '\nreports:\n  wait_seconds: 100\n  every_calls: 5\n');
  put(p, 'reports: {wait_seconds: 20, every_calls: 3}\n');
  p.ok('start', 'T1', '--who', 'ana');
  assert.equal(JSON.parse(readFileSync(join(ledgerIn(p.dir), 'now.json'), 'utf8')).agents.ana.metadata.ldgr.every, 3);
  const said = hook(p, 'PreToolUse', { tool_name: 'Bash', tool_input: { command: 'ldgr block T1 "which?" --who ana --wait' } });
  assert.equal(JSON.parse(said).hookSpecificOutput.updatedInput.timeout, 80000);
});

test('checkin_minutes and the signs\' numbers of your own are what go says by', (t) => {
  const p = held(t);
  put(p, 'reports: {checkin_minutes: 5}\nwatch: {claiming_done: 5}\n');
  hook(p, 'PostToolUse', { tool_name: 'Bash', tool_input: { command: 'ldgr start T1 --who ana' }, tool_response: { stdout: 'T1 start recorded (L3)' } });
  assert.doesNotMatch(later(p, 4, 'go', '--who', 'ana'), /Check in/);
  assert.match(later(p, 6, 'go', '--who', 'ana'), /Check in/);
  for (const step of ['1', '2']) p.ok('step', 'T1', step, '--who', 'ana');
  p.ok('done', 'T1', ...PROOF, '--who', 'ana');
  assert.doesNotMatch(later(p, 4, 'go'), /Claiming done/);
  assert.match(later(p, 6, 'go'), /Claiming done/);
});

test('window_hours of your own is when held work is said to have had no update', (t) => {
  const p = held(t);
  const late = () => /"No update"/.test(p.call(['view'], moved(120)).stdout);
  assert.equal(late(), false);
  put(p, 'stale: {window_hours: 1}\n');
  assert.equal(late(), true);
});

test('a file over the byte cap is not read: it is named, and the next in the order is used', (t) => {
  const p = held(t);
  const small = 'hold: {free_minutes: 45}\n';
  put(p, `${small}#${'x'.repeat(8192 - small.length - 1)}`);
  assert.equal(inForce(p, 'hold.free_minutes'), 45, 'a file at the cap is read');
  put(p, `${small}${'- [a]\n'.repeat(180000)}`);               // over 1 MB
  assert.equal(warned(p), 'warned: plugins/rules.yaml: over 8192 bytes\n  fix: keep in it only the numbers and lists you set');
  assert.equal(inForce(p, 'hold.free_minutes'), 30);
  released(p, '', freeAt(40));
  assert.equal(inForce(p, 'hold.free_minutes'), 40);
  p.ok('brief', 'T1');
});

test('a key that is a collection, or very long, is named in one line, and nothing else is printed', (t) => {
  const p = held(t);
  put(p, `? [a, b]\n: 1\nhold:\n  ? {c: d}\n  : 2\n  free_minutes: 45\n"two\\nlines ${'k'.repeat(300)}": 3\n`);
  const r = p.call(['go']);
  assert.doesNotMatch(r.out, /Warning|collection values/);
  assert.equal(warned(p).split('\n').length, 2);
  assert.ok(warned(p).split('\n')[0].length < 250, warned(p));
  assert.equal(inForce(p, 'hold.free_minutes'), 45);
});

// ---------- a setting written in the wrong place, and what go names first ----------

const NUMBERS = Object.keys(SETTINGS).filter((key) => key.includes('.'));
const said = (data) => ownSettings(data).faults.map((f) => `${f.why} / ${f.fix}`).join(' ; ');

test('a number written by its dotted name is not called core\'s: one line says where it goes', (t) => {
  const p = held(t);
  put(p, 'hold.free_minutes: 45\n');
  assert.equal(warned(p), 'warned: plugins/rules.yaml: hold.free_minutes goes under hold:\n  fix: under hold: write free_minutes: 45');
  assert.equal(inForce(p, 'hold.free_minutes'), 30);
  for (const key of NUMBERS) {
    const [group, name] = key.split('.'), line = `under ${group}: write ${name}: ${SETTINGS[key].floor}`;
    // At the top, by its bare name, by its dotted name under its own parent or another, and bare under another.
    const other = group === 'hold' ? 'watch' : 'hold';
    for (const data of [{ [key]: SETTINGS[key].floor }, { [name]: SETTINGS[key].floor }, { [group]: { [key]: SETTINGS[key].floor } }, { [other]: { [key]: SETTINGS[key].floor } }, { [other]: { [name]: SETTINGS[key].floor } }]) {
      const all = said(data);
      assert.ok(all.includes(`goes under ${group}:`) && all.endsWith(line), `${JSON.stringify(data)}: ${all}`);
      assert.doesNotMatch(all, /core's|take it out|\n/, JSON.stringify(data));
    }
  }
});

test('the line is true where the group is in the file already: followed, the whole file is still read', (t) => {
  const p = held(t);
  const group = 'watch:\n  drifting: 26\n';
  put(p, `${group}watch.repeating: 3\n`);
  assert.equal(warned(p), 'warned: plugins/rules.yaml: watch.repeating goes under watch:\n  fix: under watch: write repeating: 3');
  put(p, `${group}  repeating: 3\n`);
  assert.equal(warned(p), '');
  assert.deepEqual([inForce(p, 'watch.drifting'), inForce(p, 'watch.repeating')], [26, 3]);
});

test('a misplaced value out of range is not shown as core\'s: the range is said', () => {
  for (const value of [0, Infinity, 'soon', null]) assert.equal(said({ 'hold.free_minutes': value }), 'hold.free_minutes goes under hold: / under hold: write free_minutes: 5 to 1440', String(value));
  assert.equal(said({ hold: { block_types: 'legal' } }), 'hold.block_types goes at the top / at the top, put 1 to 8 names in block_types:');
});

test('each misplaced name has its own line, with hold\'s first', () => {
  const { faults } = ownSettings({ 'watch.repeating': 3, 'reports.every_calls': 2, free_minutes: 9 });
  assert.deepEqual(faults.map((f) => f.fix), ['under hold: write free_minutes: 9', 'under reports: write every_calls: 2', 'under watch: write repeating: 3']);
});

test('a list written under a parent is sent to the top, not called core\'s', () => {
  for (const key of ['block_types', 'prices']) {
    for (const data of [{ hold: { [key]: ['legal'] } }, { watch: { [key]: ['legal'] } }]) {
      const all = said(data);
      assert.ok(all.includes('goes at the top') && all.endsWith(`at the top, put legal in ${key}:`), all);
      assert.doesNotMatch(all, /core's|take it out/);
    }
  }
});

test('hold is named first however the file is written, in what is in force and in what is wrong', (t) => {
  const p = held(t);
  const others = 'stale: {window_hours: 1}\nwatch: {drifting: 26, claiming_done: 28}\nprices: [night]\n';
  put(p, `${others}reports: {silent_minutes: 6}\nhold: {free_minutes: 5}\n`);
  assert.match(p.ok('go', '--who', 'ben'), /^Yours, from plugins\/rules\.yaml: hold\.free_minutes 5 · reports\.silent_minutes 6 · .* · and 2 more$/m);
  put(p, 'a: 1\nb: 2\nc: 3\nhold: {free_minutes: 1}\n');
  assert.match(warned(p), /^warned: plugins\/rules\.yaml: hold\.free_minutes is 1; a is core's/);
});

test('what is no number is said so, not told as null', () => {
  for (const value of [Infinity, -Infinity, NaN]) assert.match(said({ hold: { free_minutes: value } }), /^hold\.free_minutes is not a number \//, String(value));
  assert.match(said({ hold: { free_minutes: null } }), /^hold\.free_minutes has no value \//);
  assert.match(said({ watch: { repeating: '3' } }), /^watch\.repeating is "3" \//);
});
