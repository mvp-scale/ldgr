// A project holds no program: `init` writes .ldgr/ with the project's own files only, and hooks, AGENTS.md and the skill use the one
// installed program. One row for each state a project or a computer can be in, by each way in: init, upgrade, hook, guard, and a command
// that is printed or written, typed as it stands.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { bundle } from '../scripts/bundle.mjs';
import { KIT, tmp } from './helpers.mjs';

/** The program under test as the one file a person installs. */
const PROGRAM = await bundle();
/** The last build that gave every project its own copy: what an older project still runs. From git, so nothing old is kept here. */
const OLDER = spawnSync('git', ['show', '4211da5:dist/ldgr.mjs'], { cwd: KIT, encoding: 'utf8', maxBuffer: 1e8 });
const TTY = `--import=${pathToFileURL(join(KIT, 'test', 'tty.mjs')).href}`;
/** The one line that installs, wherever it is said. */
const INSTALL_LINE = 'git clone https://github.com/mvp-scale/ldgr && node ldgr/dist/ldgr.mjs install';
const COPY_HOOK = 'node "$CLAUDE_PROJECT_DIR/.ledger/ldgr.mjs" report claude-code --project "$CLAUDE_PROJECT_DIR" || true';

const text = (file) => (existsSync(file) ? readFileSync(file, 'utf8') : '');
/** Every file under a folder with a fingerprint of its bytes, so "nothing changed" is one comparison. */
const tree = (dir) => (existsSync(dir) ? readdirSync(dir, { recursive: true }).map(String).sort().filter((f) => statSync(join(dir, f)).isFile())
  .map((f) => `${f} ${createHash('sha256').update(readFileSync(join(dir, f))).digest('hex')}`) : []);
const names = (dir) => tree(dir).map((row) => row.split(' ')[0]);

/** A computer of its own: a user's folder, a project, and the program not installed, installed in ~/.ldgr, or where LDGR_HOME says. */
function world(t, install = 'default') {
  const base = tmp(t), user = join(base, 'user'), dir = join(base, 'app');
  const home = install === 'named' ? join(base, 'my home') : join(user, '.ldgr');
  mkdirSync(user);
  mkdirSync(join(dir, '.claude'), { recursive: true });
  const env = { ...process.env, HOME: user, LDGR_HOME: install === 'named' ? home : '', LDGR_WHO: '', NODE_OPTIONS: '' };
  const program = join(home, 'ldgr.mjs'), fetched = join(base, 'clone', 'ldgr.mjs');
  if (install !== 'none') { mkdirSync(home, { recursive: true }); writeFileSync(program, PROGRAM); chmodSync(program, 0o755); }
  else { mkdirSync(join(base, 'clone')); writeFileSync(fetched, PROGRAM); }
  const done = (r) => ({ code: r.status, out: `${r.stdout}${r.stderr}`, stdout: r.stdout, stderr: r.stderr });
  return {
    base, user, dir, home, program, env, installed: install !== 'none',
    /** A command typed into a shell, as it stands. */
    sh: (command, { cwd = dir, more = {}, input } = {}) => done(spawnSync('sh', ['-c', command], { cwd, input, encoding: 'utf8', timeout: 30000, env: { ...env, ...more } })),
    /** The program: the installed one, or with none the file just fetched, as whoever has not installed it yet would run it. */
    ldgr: (args, { cwd = dir, file = install === 'none' ? fetched : program } = {}) => done(spawnSync(process.execPath, [file, ...args], { cwd, encoding: 'utf8', timeout: 30000, env })),
  };
}
const INIT = ['init', '--yes', '--runs', 'agents', '--claude', 'yes'];
function made(t, install) {
  const w = world(t, install), r = w.ldgr(INIT);
  assert.equal(r.code, 0, r.out);
  return { ...w, said: r.out };
}
const settings = (dir) => JSON.parse(readFileSync(join(dir, '.claude', 'settings.json'), 'utf8'));
const commands = (dir, event) => (settings(dir).hooks[event] ?? []).flatMap((g) => g.hooks.map((h) => h.command));
/** The command this computer's agents are told, as AGENTS.md and the skill write it: the same words on every computer. */
const toldTo = (w) => (w.env.LDGR_HOME ? 'node "$LDGR_HOME/ldgr.mjs"' : 'node ~/.ldgr/ldgr.mjs');
/** A project an older version set up: its own copy of that program, and hooks that run the copy. */
function older(t, install = 'default') {
  const w = world(t, install), first = join(w.base, 'older.mjs');
  writeFileSync(first, OLDER.stdout);
  const r = w.ldgr(INIT, { file: first });
  assert.equal(r.code, 0, r.out);
  return { ...w, copy: join(w.dir, '.ledger', 'ldgr.mjs') };
}
/** A project whose .ldgr is a link to a folder elsewhere that holds a ledger one folder down. */
function linked(t) {
  const w = world(t, 'default'), from = join(w.base, 'seed'), store = join(w.base, 'store');
  const r = w.ldgr(['init', '--project', from, '--yes', '--runs', 'agents']);
  assert.equal(r.code, 0, r.out);
  mkdirSync(store);
  cpSync(join(from, existsSync(join(from, '.ldgr')) ? '.ldgr' : '.ledger'), join(store, 'v0'), { recursive: true });
  rmSync(join(w.dir, '.claude'), { recursive: true });
  symlinkSync(store, join(w.dir, '.ldgr'));
  return { ...w, store };
}
const refused = (r, why) => { assert.equal(r.code, 1, r.out); assert.match(r.out, why); };
const guard = (w, command) => w.sh(commands(w.dir, 'PreToolUse').at(-1), { more: { CLAUDE_PROJECT_DIR: w.dir }, input: JSON.stringify({ tool_name: 'Bash', tool_input: { command }, cwd: w.dir }) });
const hook = (w, event, more = {}) => commands(w.dir, event).filter((c) => / report /.test(c)).map((c) => w.sh(c, { more: { CLAUDE_PROJECT_DIR: w.dir, PROBE: join(w.base, 'probe') },
  input: JSON.stringify({ session_id: 's1', transcript_path: join(w.base, 'none.jsonl'), cwd: w.dir, hook_event_name: event, ...more }) }));

/** The ledger and its pin in a folder, as fingerprints. */
const ledgerOf = (dir) => tree(dir).filter((row) => row.startsWith('ledger.jsonl'));
/** `.ledger/` is now `.ldgr/`, with the same ledger and pin, no copy of the program, and hooks that name no folder of the project. */
function movedWithoutCopy(w, ledger) {
  assert.equal(ledger.length, 2);
  assert.ok(!existsSync(join(w.dir, '.ledger')), 'no .ledger/');
  assert.deepEqual(ledgerOf(join(w.dir, '.ldgr')), ledger, 'the ledger and pin are the same bytes');
  assert.ok(!existsSync(join(w.dir, '.ldgr', 'ldgr.mjs')), 'no copy is left or written');
  assert.ok(!text(join(w.dir, '.claude', 'settings.json')).includes('.ledger'), 'no hook names the old folder');
}
const REPLACE_LINE = /In AGENTS\.md, replace the line that starts "This project keeps its work in a ledger" with:\n {2}This project keeps [^\n]*`node ~\/\.ldgr\/ldgr\.mjs`/;

const NEW_STATES = { 'no install': 'none', installed: 'default', 'LDGR_HOME set': 'named' };
const NEW_WAYS = {
  init(t, install) {
    const w = made(t, install);
    assert.deepEqual(names(join(w.dir, '.ldgr')), ['.gitattributes', '.gitignore', 'config.yaml', 'contract/v1.0/release.yaml', 'contract/v1.0/rules/ledger.yaml', 'ledger.jsonl', 'ledger.jsonl.head']);
    assert.ok(!existsSync(join(w.dir, '.ledger')), 'no .ledger/');
    assert.doesNotMatch(text(join(w.dir, '.ldgr', '.gitattributes')), /ldgr\.mjs/);
    assert.equal(/ldgr\.mjs'? install\b/.test(w.said), !w.installed, `the install line is said only with no install:\n${w.said}`);
    for (const file of ['AGENTS.md', '.claude/skills/ldgr/SKILL.md']) {
      const body = text(join(w.dir, file));
      assert.ok(body.includes('`node ~/.ldgr/ldgr.mjs`') && body.includes('`node "$LDGR_HOME/ldgr.mjs"`'), `${file} names the installed program`);
      assert.ok(body.includes(`\`${INSTALL_LINE}\``), `${file} carries the line that installs`);
      assert.ok(body.includes('.ldgr/ledger.jsonl') && !body.includes('.ledger'), `${file} names .ldgr/`);
    }
    for (const file of ['AGENTS.md', '.claude/skills/ldgr/SKILL.md', '.claude/settings.json']) assert.ok(!text(join(w.dir, file)).includes(w.base), `${file} holds no home or temp path`);
  },
  upgrade(t, install) {
    const w = made(t, install), before = tree(w.dir), r = w.ldgr(['upgrade']);
    assert.equal(r.code, 0, r.out);
    assert.deepEqual(tree(w.dir), before, 'no copy is written, and nothing else changes');
    assert.match(r.out, /holds no program/);
    assert.equal(/ldgr\.mjs'? install\b/.test(r.out), !w.installed, r.out);
  },
  hook(t, install) {
    const w = made(t, install), ledger = text(join(w.dir, '.ldgr', 'ledger.jsonl'));
    if (w.installed) writeFileSync(w.program, "import { writeFileSync } from 'node:fs';\nwriteFileSync(process.env.PROBE, process.argv.slice(2).join(' '));\n");
    const ran = hook(w, 'Stop');
    assert.equal(ran.length, 1);
    if (w.installed) {
      assert.equal(ran[0].code, 0, ran[0].out);
      assert.equal(text(join(w.base, 'probe')), `report claude-code --project ${w.dir}`, 'it is the installed program that runs');
    } else {
      assert.equal(ran[0].code, 1, ran[0].out);
      assert.ok(ran[0].stderr.includes(INSTALL_LINE), ran[0].stderr);
      assert.equal(ran[0].stdout, '');
    }
    assert.equal(text(join(w.dir, '.ldgr', 'ledger.jsonl')), ledger);
  },
  guard(t, install) {
    const w = made(t, install), says = toldTo(w);
    for (const command of ['rm -rf .ldgr', 'echo x >> .ldgr/ledger.jsonl']) assert.equal(guard(w, command).code, 2, command);
    assert.equal(guard(w, `${says} note T1 "x" --who ana`).code, 0);
    assert.match(guard(w, `${says} decision "x" --lock on`).stdout, /"ask"/);
  },
  printed(t, install) {
    const w = made(t, install), says = toldTo(w);
    // What init printed, typed as it stands: first the install it asks for, where there is none, then the first piece of work.
    const lines = w.said.split('\n').map((l) => l.trim());
    const installs = lines.map((l) => /(node \S.* install)$/.exec(l)?.[1]).find(Boolean), task = lines.find((l) => /ldgr\.mjs'? task /.test(l));
    assert.ok(task, w.said);
    if (!w.installed) { const r = w.sh(installs, { more: { NODE_OPTIONS: TTY } }); assert.equal(r.code, 0, `${installs}\n${r.out}`); }
    const filed = w.sh(task);
    assert.equal(filed.code, 0, `${task}\n${filed.out}`);
    // And the command AGENTS.md tells an agent.
    assert.ok(text(join(w.dir, 'AGENTS.md')).includes(`\`${says}\``));
    const go = w.sh(`${says} go`);
    assert.equal(go.code, 0, go.out);
    assert.match(go.out, /First piece of work/);
    // A refusal prints a command too: the owner's key, which only a terminal may set.
    const no = w.sh(`${says} key`), printed = /: (node .* key)$/m.exec(no.out)?.[1];
    assert.ok(printed, no.out);
    assert.ok(!printed.includes('.ledger') && !printed.includes(w.dir), printed);
    assert.equal(w.sh(printed).out, no.out, 'typed, it is the same command');
    // The hook counts a start typed as the agent was told to type it.
    const start = `${says} start T1 --who ana`, ran = w.sh(start);
    assert.equal(ran.code, 0, ran.out);
    hook(w, 'PostToolUse', { tool_name: 'Bash', tool_input: { command: start }, tool_response: { stdout: ran.stdout, stderr: '' } });
    assert.equal(JSON.parse(text(join(w.dir, '.ldgr', 'now.json'))).agents.ana.metadata.ldgr.session, 's1');
  },
};
const OLD_WAYS = {
  'init is refused and changes nothing'(t) {
    const w = older(t), before = tree(w.dir);
    for (const file of [w.program, w.copy]) refused(w.ldgr(INIT, { file }), /\.ledger already exists; nothing was changed/);
    assert.deepEqual(tree(w.dir), before);
  },
  'its copy and hooks work as they did, with nothing installed'(t) {
    const w = older(t);
    rmSync(w.home, { recursive: true });
    for (const command of ['task "One" --accept "ok" --step "a"', 'start T1 --who ana', 'go --who ana']) {
      const r = w.sh(`node .ledger/ldgr.mjs ${command}`);
      assert.equal(r.code, 0, r.out);
    }
    for (const r of hook(w, 'Stop')) assert.equal(r.code, 0, r.out);
  },
  'upgrade from a newer program moves the project, and offers the AGENTS.md line without editing'(t) {
    const w = older(t), agents = text(join(w.dir, 'AGENTS.md')), ledger = ledgerOf(join(w.dir, '.ledger')), r = w.ldgr(['upgrade']);
    assert.equal(r.code, 0, r.out);
    movedWithoutCopy(w, ledger);
    assert.match(r.out, REPLACE_LINE);
    assert.doesNotMatch(r.out, /Add this line/, r.out);
    assert.equal(text(join(w.dir, 'AGENTS.md')), agents);
  },
  'the copy, brought up to date, prints and writes its own path'(t) {
    const w = older(t);
    writeFileSync(w.copy, PROGRAM);                                     // `upgrade` moves such a project now, so the copy is replaced by hand
    rmSync(w.home, { recursive: true });
    const before = text(join(w.dir, '.claude', 'settings.json'));
    for (const command of ['claude on', 'claude on', 'module on journey --who owner']) {
      const r = w.sh(`node .ledger/ldgr.mjs ${command}`);
      assert.equal(r.code, 0, r.out);
    }
    assert.equal(text(join(w.dir, '.claude', 'settings.json')), before, 'no second set of hooks');
    assert.deepEqual(commands(w.dir, 'Stop'), [COPY_HOOK]);
    const skill = text(join(w.dir, '.claude', 'skills', 'ldgr', 'SKILL.md'));
    assert.ok(skill.includes('run `node .ledger/ldgr.mjs` from') && !skill.includes('LDGR_HOME'), skill);
    assert.match(w.sh('node .ledger/ldgr.mjs key').out, /: node \.ledger\/ldgr\.mjs key$/m);
    const out = w.sh('node .ledger/ldgr.mjs draft').out;
    assert.match(out, /files in \.ledger\/contract\//);
    assert.match(out, /node \.ledger\/ldgr\.mjs release/);
  },
  'run by the installed program, claude on adds no second set of hooks'(t) {
    const w = older(t), before = text(join(w.dir, '.claude', 'settings.json')), r = w.ldgr(['claude', 'on']);
    assert.equal(r.code, 0, r.out);
    assert.equal(text(join(w.dir, '.claude', 'settings.json')), before);
  },
  'the guard guards it'(t) {
    const w = older(t);
    assert.equal(guard(w, 'rm -rf .ledger').code, 2);
  },
};
const LINKED_WAYS = {
  'init in the folder the link leads to is refused and makes nothing'(t) {
    const w = linked(t), before = tree(w.store);
    for (const [args, cwd] of [[INIT, w.store], [[...INIT, '--project', w.store], w.base]]) refused(w.ldgr(args, { cwd }), /store\/v0 holds a ledger, so no project is made beside it/);
    assert.deepEqual(tree(w.store), before);
    assert.deepEqual(readdirSync(w.store), ['v0']);
  },
  'init at the project is refused'(t) {
    const w = linked(t), before = tree(w.store);
    refused(w.ldgr(INIT), /holds a project already, in \.ldgr\//);
    assert.deepEqual(tree(w.store), before);
  },
  'upgrade writes no copy'(t) {
    const w = linked(t), before = tree(w.store), r = w.ldgr(['upgrade', '--project', join(w.dir, '.ldgr', 'v0')]);
    assert.equal(r.code, 0, r.out);
    assert.deepEqual(tree(w.store), before);
  },
  'a command names the folder it is in'(t) {
    const w = linked(t), r = w.ldgr(['draft', '--project', join(w.dir, '.ldgr', 'v0')]);
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /files in \.ldgr\/v0\/contract\//);
  },
};
const ONCE_MORE = {
  'init again is refused and changes nothing'(t) {
    const w = made(t, 'default'), before = tree(w.dir);
    refused(w.ldgr(INIT), /holds a project already, in \.ldgr\//);
    assert.deepEqual(tree(w.dir), before);
  },
  'claude on again adds no hook'(t) {
    const w = made(t, 'default'), before = text(join(w.dir, '.claude', 'settings.json'));
    assert.equal(w.ldgr(['claude', 'on']).code, 0);
    assert.equal(text(join(w.dir, '.claude', 'settings.json')), before);
    assert.equal(commands(w.dir, 'Stop').length, 1);
  },
};
const WHERE_THE_PROGRAM_IS = {
  'init in the user\'s folder is refused, installed or not'(t) {
    for (const install of ['default', 'none']) {
      const w = world(t, install), before = tree(w.user);
      refused(w.ldgr(INIT, { cwd: w.user }), /where the program is installed/);
      assert.deepEqual(tree(w.user), before, install);
      assert.deepEqual(readdirSync(w.user), install === 'none' ? [] : ['.ldgr']);
    }
  },
};
const IN_HAND = {
  'a change in .ldgr/ is not one outside the card'(t) {
    const w = made(t, 'default');
    for (const args of [['task', 'One', '--accept', 'ok', '--step', 'a', '--touches', 'app.mjs'], ['start', 'T1', '--who', 'ana']]) assert.equal(w.ldgr(args).code, 0);
    hook(w, 'PostToolUse', { tool_name: 'Bash', tool_input: { command: `${toldTo(w)} start T1 --who ana` }, tool_response: { stdout: 'T1 start recorded (L3)' } });
    for (const file of ['.ldgr/config.yaml', 'other.mjs']) hook(w, 'PostToolUse', { tool_name: 'Write', tool_input: { file_path: join(w.dir, file) }, tool_response: {} });
    assert.deepEqual(JSON.parse(text(join(w.dir, '.ldgr', 'now.json'))).agents.ana.metadata.ldgr.outside, ['other.mjs']);
  },
};
/** An older project's copy, brought up to date, typed to set up a second project: that one holds no program, so it is told the installed one. */
function secondProject(t, install) {
  const w = older(t, install), next = join(w.base, 'next');
  writeFileSync(w.copy, PROGRAM);                                       // `upgrade` moves such a project now, so the copy is replaced by hand
  mkdirSync(next);
  const r = w.sh('node ../app/.ledger/ldgr.mjs init --yes --runs agents', { cwd: next });
  assert.equal(r.code, 0, r.out);
  const lines = r.out.split('\n').map((l) => l.trim()), typed = lines.filter((l) => /ldgr\.mjs'? (task|go|serve|key)\b|&& node .* key$/.test(l));
  assert.ok(typed.length >= 3, r.out);
  for (const line of typed) assert.ok(!line.includes('.ledger/') && line.includes(w.env.LDGR_HOME || 'node ~/.ldgr/ldgr.mjs'), `the installed program:\n${r.out}`);
  const installs = lines.map((l) => /(node \S.* install)$/.exec(l)?.[1]).filter(Boolean);
  assert.equal(installs.length, w.installed ? 0 : 1, r.out);
  for (const line of installs) assert.equal(w.sh(line, { cwd: next, more: { NODE_OPTIONS: TTY } }).code, 0, line);
  const task = typed.find((l) => / task /.test(l)), filed = w.sh(task, { cwd: next });
  assert.equal(filed.code, 0, `${task}\n${filed.out}`);
}
/** An old project whose .ledger is a link to a folder elsewhere. */
function storedElsewhere(t) {
  const w = older(t), store = join(w.base, 'store');
  cpSync(join(w.dir, '.ledger'), store, { recursive: true });
  rmSync(join(w.dir, '.ledger'), { recursive: true });
  symlinkSync(store, join(w.dir, '.ledger'));
  return w;
}
/** An old project whose copy was removed. */
function copyless(t) {
  const w = older(t);
  rmSync(w.copy);
  return w;
}
const skillOf = (dir) => text(join(dir, '.claude', 'skills', 'ldgr', 'SKILL.md'));
const namesLedger = (body) => assert.ok(body.includes('(.ledger/)') && body.includes('`.ledger/ledger.jsonl`') && !body.includes('.ldgr/ledger'), body);
const WHICH_PROGRAM = {
  'an older copy starts a second project: installed': (t) => secondProject(t, 'default'),
  'an older copy starts a second project: LDGR_HOME set': (t) => secondProject(t, 'named'),
  'an older copy starts a second project: no install': (t) => secondProject(t, 'none'),
  'a linked .ledger with its own copy is told its copy, with nothing installed'(t) {
    const w = storedElsewhere(t);
    writeFileSync(w.copy, PROGRAM);                                     // `upgrade` moves such a project now, so the copy is replaced by hand
    rmSync(w.home, { recursive: true });
    assert.match(w.sh('node .ledger/ldgr.mjs key').out, /: node \.ledger\/ldgr\.mjs key$/m);
    rmSync(join(w.dir, '.claude', 'skills'), { recursive: true });
    assert.equal(w.sh('node .ledger/ldgr.mjs claude on').code, 0);
    assert.deepEqual(commands(w.dir, 'Stop'), [COPY_HOOK]);
    assert.ok(skillOf(w.dir).includes('run `node .ledger/ldgr.mjs` from'), skillOf(w.dir));
  },
  'a linked .ledger with its own copy is told its copy by the installed program too'(t) {
    const w = storedElsewhere(t);
    assert.match(w.ldgr(['key']).out, /: node \.ledger\/ldgr\.mjs key$/m);
  },
  'a linked .ledger without a copy is told the installed program'(t) {
    const w = storedElsewhere(t);
    rmSync(w.copy);
    assert.match(w.ldgr(['key']).out, /: node ~\/\.ldgr\/ldgr\.mjs key$/m);
  },
  'a copy removed: module on writes a skill that names .ledger/'(t) {
    const w = copyless(t), agents = text(join(w.dir, 'AGENTS.md')), r = w.ldgr(['module', 'on', 'journey', '--who', 'owner']);
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /updated \.claude\/skills\/ldgr\/SKILL\.md/);
    namesLedger(skillOf(w.dir));
    assert.equal(text(join(w.dir, 'AGENTS.md')), agents);
  },
  'a copy removed: claude on writes a skill that names .ledger/, and hooks that run the installed program'(t) {
    const w = copyless(t);
    rmSync(join(w.dir, '.claude', 'skills'), { recursive: true });
    const r = w.ldgr(['claude', 'on']);
    assert.equal(r.code, 0, r.out);
    namesLedger(skillOf(w.dir));
    assert.ok(skillOf(w.dir).includes('`node ~/.ldgr/ldgr.mjs`'));
    const added = commands(w.dir, 'Stop').filter((c) => c !== COPY_HOOK);
    assert.equal(added.length, 1);
    assert.ok(added[0].includes('LDGR_HOME') && !added[0].includes('.ledger'), added[0]);
    assert.equal(w.sh(added[0], { more: { CLAUDE_PROJECT_DIR: w.dir }, input: '{}' }).code, 0);
    assert.match(w.ldgr(['draft']).out, /files in \.ledger\/contract\//);
  },
  'a copy removed: upgrade moves the project and writes no copy'(t) {
    const w = copyless(t), agents = text(join(w.dir, 'AGENTS.md')), ledger = ledgerOf(join(w.dir, '.ledger')), r = w.ldgr(['upgrade']);
    assert.equal(r.code, 0, r.out);
    movedWithoutCopy(w, ledger);
    assert.match(r.out, REPLACE_LINE);
    assert.doesNotMatch(r.out, /Add this line/, r.out);
    assert.equal(text(join(w.dir, 'AGENTS.md')), agents);
  },
};
const BESIDE_A_CHILD = {
  'a stray pin in a folder does not stop init'(t) {
    for (const files of [['ledger.jsonl.head'], ['ledger.jsonl.head', 'ledger.jsonl'], ['config.yaml']]) {
      const w = world(t, 'default');
      mkdirSync(join(w.dir, 'backup'));
      for (const f of files) writeFileSync(join(w.dir, 'backup', f), '');
      const r = w.ldgr(INIT);
      assert.equal(r.code, 0, `${files}\n${r.out}`);
      assert.equal(w.ldgr(['ready']).code, 0);
    }
  },
  'a linked ledger whose file is lost still stops init'(t) {
    const w = linked(t);
    rmSync(join(w.store, 'v0', 'ledger.jsonl'));
    refused(w.ldgr(INIT, { cwd: w.store }), /store\/v0 holds a ledger, so no project is made beside it/);
    assert.deepEqual(readdirSync(w.store), ['v0']);
  },
};
const HOLDS_ONLY_A_PROGRAM = {
  'init is refused: no program is put in a project any more'(t) {
    const w = world(t, 'default');
    mkdirSync(join(w.dir, '.ledger'));
    writeFileSync(join(w.dir, '.ledger', 'ldgr.mjs'), PROGRAM);
    refused(w.ldgr(INIT), /\.ledger already exists; nothing was changed\n {2}fix: move it away/);
    assert.deepEqual(names(join(w.dir, '.ledger')), ['ldgr.mjs']);
    assert.ok(!existsSync(join(w.dir, '.ldgr')));
  },
};

for (const [state, install] of Object.entries(NEW_STATES)) for (const [way, run] of Object.entries(NEW_WAYS)) test(`${state} × ${way}`, (t) => run(t, install));
const TABLE = { 'old project': OLD_WAYS, 'linked .ldgr': LINKED_WAYS, 'done once already': ONCE_MORE, 'the folder that holds the install': WHERE_THE_PROGRAM_IS, 'a .ledger/ with only a program': HOLDS_ONLY_A_PROGRAM, 'a task in hand': IN_HAND, 'which program': WHICH_PROGRAM, 'a folder with a child': BESIDE_A_CHILD };
for (const [state, ways] of Object.entries(TABLE)) for (const [way, run] of Object.entries(ways)) {
  test(`${state} × ${way}`, { skip: ['old project', 'which program'].includes(state) && OLDER.status !== 0 ? `needs the build at 4211da5, which this copy of the repo does not hold` : false }, run);
}
