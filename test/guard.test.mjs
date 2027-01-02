// The Claude guard, run the way Claude Code runs it: the matcher and command from the project's own settings.json, the tool call on
// stdin. It blocks what would change the ledger or a released contract, and lets everything else through.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { linkSync, mkdirSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { asOld } from './folder.mjs';
import { KIT, project, run, tmp } from './helpers.mjs';

function guarded(t) {
  const dir = join(tmp(t), 'proj');
  mkdirSync(join(dir, '.claude'), { recursive: true });
  mkdirSync(join(dir, 'src'), { recursive: true });
  const r = run(['init', '--project', dir, '--yes', '--claude', 'yes', '--journey', 'yes']);
  assert.equal(r.code, 0, r.out);
  asOld(dir);      // the cases name .ledger/; those for .ldgr/ rename it below
  const hook = JSON.parse(readFileSync(join(dir, '.claude', 'settings.json'), 'utf8')).hooks.PreToolUse.at(-1);
  /** As Claude Code does: the hook runs only when its matcher fits the tool, through a shell, with the project folder in the environment. */
  const call = (tool, input, cwd = dir) => new Promise((done) => {
    if (!new RegExp(`^(?:${hook.matcher})$`).test(tool)) return done({ code: 0, out: '' });
    const child = spawn('sh', ['-c', hook.hooks[0].command], { env: { ...process.env, CLAUDE_PROJECT_DIR: dir } });
    let out = '';
    child.stderr.on('data', (d) => { out += d; });
    child.on('close', (code) => done({ code, out }));
    child.stdin.end(JSON.stringify({ tool_name: tool, tool_input: input, cwd }));
  });
  return { dir, call };
}

/** A few at a time: enough to be quick, not enough to crowd the machine. */
async function each(list, fn) {
  for (let i = 0; i < list.length; i += 4) await Promise.all(list.slice(i, i + 4).map(fn));
}

const BLOCKED = [
  'echo x >> .ledger/ledger.jsonl', 'echo x>.ledger/ledger.jsonl', 'printf x 2> .ledger/ledger.jsonl.head', 'rm -rf .ledger', 'rm -rf .ledger/', 'rm -rf .ledger/contract', 'rm -rf .ledger/*',
  'rm -rf .led*', 'rm .ledger/{ledger.jsonl,ledger.jsonl.head}', 'cd .ledger && rm -f ledger*', 'cd .ledger; rm ledger.jsonl', '(cd .ledger && truncate -s 0 ledger.jsonl)',
  "sed -i 's/a/b/' .ledger/ledger.jsonl", "sed --in-place 's/a/b/' .ledger/ledger.jsonl", "sed -Ei.bak 's/a/b/' .ledger/ledger.jsonl", "perl -pi -e 's/a/b/' .ledger/ledger.jsonl",
  'bash -c "rm -rf .ledger/contract"', "sh -c 'echo x > .ledger/ledger.jsonl'", 'eval "rm -rf .ledger"', 'true && rm -rf .ledger', 'echo ok; rm .ledger/ledger.jsonl', 'ls\nrm .ledger/ledger.jsonl',
  'echo "$(rm .ledger/ledger.jsonl)"', 'bash <<EOF\nrm -rf .ledger\nEOF', 'sudo rm -rf .ledger', 'FOO=1 timeout 5 rm .ledger/ledger.jsonl', 'if true; then rm -rf .ledger; fi',
  'cat x | tee .ledger/ledger.jsonl', 'mv .ledger /tmp/gone', 'mv x.jsonl .ledger/ledger.jsonl', 'cp /tmp/x .ledger/ledger.jsonl', 'ln -sf /dev/null .ledger/ledger.jsonl', 'dd if=/dev/null of=.ledger/ledger.jsonl',
  'find .ledger -delete', "find . -name 'ledger*' -delete", 'rm -rf .', 'echo x > .ledger/contract/v1.0/rules/ledger.yaml', 'echo x > .ledger/contract/v1.1/release.yaml',
  'echo x > alias.jsonl',
];
const RESTORES = ['git checkout .', 'git checkout -- .', 'git checkout -- .ledger/ledger.jsonl', 'git checkout HEAD~1 -- .ledger', 'git restore .', 'git restore .ledger/', 'git reset --hard', 'git reset --hard HEAD~1',
  'git checkout -f main', 'git stash', 'git -C . reset --hard', 'cd src && git reset --hard'];
const ALLOWED = [
  'ldgr note T1 "about ledger.jsonl"', 'ldgr note T1 "fixed; rm -rf .ledger would have been wrong"', 'ldgr note T1 "a | tee .ledger/ledger.jsonl"', 'ldgr note T1 "first line\nrm -rf .ledger"',
  "git commit -m 'ledger: never run git reset --hard here; rm .ledger/ledger.jsonl'", 'git commit -m "notes; git checkout . | rm -rf .ledger"', `git commit -m "$(cat <<'EOF'\nwhy not to run rm -rf .ledger (ever)\ngit reset --hard\nEOF\n)"`,
  "cat > notes.txt <<'EOF'\nrm -rf .ledger\nEOF", 'echo "rm -rf .ledger"  # rm -rf .ledger', 'tail -3 .ledger/ledger.jsonl | wc -l', 'cat .ledger/ledger.jsonl > /tmp/copy.jsonl', 'grep done .ledger/ledger.jsonl 2>/dev/null',
  'cp .ledger/ledger.jsonl /tmp/backup.jsonl', 'cp -r .ledger /tmp/backup-ledger', 'tar czf /tmp/l.tgz .ledger', 'git add .ledger && git commit -m x', 'git diff -- .ledger', 'git checkout main', 'git checkout -b topic',
  'git checkout -- src/app.js', 'git restore --staged .', 'git restore src', 'git reset HEAD .ledger/ledger.jsonl', 'git stash list', 'git clean -n -fdx', 'git status 2>&1 | head',
  'rm build.log', 'rm -rf ./*', 'rm -rf node_modules', "find . -name '*.log' -delete", 'echo x > src/ledger.jsonl', 'rm /tmp/ledger.jsonl', 'sed -i s/a/b/ src/ledger.jsonl', 'ls -la .ledger', 'cd src && rm -rf .',
  'cp template.yaml .ledger/contract/v1.1/journey.yaml', 'rm -rf .ledger/contract/v1.1',
];

test('the matcher covers every tool that can write, and the command in settings.json runs the guard', async (t) => {
  const { dir, call } = guarded(t);
  symlinkSync(join(dir, '.ledger', 'ledger.jsonl'), join(dir, 'alias.jsonl'));
  for (const tool of ['Edit', 'Write', 'MultiEdit', 'NotebookEdit']) {
    const r = await call(tool, { file_path: join(dir, '.ledger', 'ledger.jsonl'), notebook_path: join(dir, '.ledger', 'ledger.jsonl') });
    assert.equal(r.code, 2, `${tool} ${r.out}`);
  }
  assert.equal((await call('Bash', { command: 'rm -rf .ledger' })).code, 2);
  assert.equal((await call('Write', { file_path: 'alias.jsonl' })).code, 2, 'through a link');
  const edits = [['.ledger/ledger.jsonl.head', 2], ['.ledger/ledger.jsonl.next', 2], ['.ledger/contract/v1.0/rules/ledger.yaml', 2], ['.ledger/contract/v1.1/release.yaml', 2],
    ['.ledger/contract/v1.1/journey.yaml', 0], ['.ledger/config.yaml', 0], ['src/app.js', 0], ['src/ledger.jsonl', 0]];
  await each(edits, async ([path, want]) => assert.equal((await call('Edit', { file_path: join(dir, path) })).code, want, path));
});

test('commands that would change the ledger are blocked, however they are written', async (t) => {
  const { dir, call } = guarded(t);
  symlinkSync(join(dir, '.ledger', 'ledger.jsonl'), join(dir, 'alias.jsonl'));
  await each(BLOCKED, async (command) => {
    const r = await call('Bash', { command });
    assert.equal(r.code, 2, `should block: ${command}`);
    assert.match(r.out, /ldgr guard: .*for a person to run/s);
  });
});

test('restoring from git is left to a person, and the message says so', async (t) => {
  const { call } = guarded(t);
  await each(RESTORES, async (command) => {
    const r = await call('Bash', { command });
    assert.equal(r.code, 2, `should block: ${command}`);
    assert.match(r.out, /a person runs it in their own terminal/, command);
  });
});

test('reading, copying out, quoted mentions and other files are let through', async (t) => {
  const { dir, call } = guarded(t);
  await each(ALLOWED, async (command) => {
    const r = await call('Bash', { command }, command === 'cd src && rm -rf .' ? dir : dir);
    assert.equal(r.code, 0, `should allow: ${command}\n${r.out}`);
  });
  assert.equal((await call('Read', { file_path: join(dir, '.ledger', 'ledger.jsonl') })).code, 0);
});

test('a call that cannot be read is blocked', async (t) => {
  const { dir } = guarded(t);
  const child = spawn(process.execPath, [join(dir, '.claude', 'skills', 'ldgr', 'guard.mjs')]);
  child.stdin.end('not json');
  assert.equal(await new Promise((done) => child.on('close', done)), 2);
});

test('the guard has a person confirm what changes the rules, and nothing else', async (t) => {
  const { dir } = guarded(t);
  const hook = JSON.parse(readFileSync(join(dir, '.claude', 'settings.json'), 'utf8')).hooks.PreToolUse.at(-1).hooks[0].command;
  const ask = (command) => new Promise((done) => { const c = spawn('sh', ['-c', hook], { env: { ...process.env, CLAUDE_PROJECT_DIR: dir } }); let o = ''; c.stdout.on('data', (d) => { o += d; }); c.on('close', (code) => done({ code, says: o ? JSON.parse(o).hookSpecificOutput : null })); c.stdin.end(JSON.stringify({ tool_name: 'Bash', tool_input: { command }, cwd: dir })); });
  for (const c of ['node .ledger/ldgr.mjs decision "x" --lock off --evidence file:n', 'ldgr decision x --lock=on', 'cd . && ldgr module off spend', 'ldgr budget 90 "more"', 'ldgr exception T1 --rule no-steps "why"', 'node .ledger/ldgr.mjs release v1.1 --by owner',
    'ldgr decision "x" --approves database', 'ldgr decision "x" --pick Postgres --area database',
    // The sentence is the owner's words: what it holds never hides the flag after it, or stands in for one.
    'ldgr decision "the owner said yes; go on" --approves database --evidence file:n', 'ldgr decision "yes & go" --approves database', 'ldgr decision "ours, not from a recon; quick" --pick Postgres --area database',
    'ldgr decision "never came --from a task" --pick Postgres --area database', "ldgr decision 'done; lock' --lock on --evidence file:n", 'node "/my projects/shop/.ledger/ldgr.mjs" decision "x | y" --lock on',
    // An apostrophe in a comment or a heredoc is no quote, a script given to a shell is read, and the last standing pick is not dropped quietly.
    '# the owner\'s word\nldgr decision "the owner\'s words" --lock off --evidence file:n', "# don't forget\nldgr decision 'ours' --lock off", 'cat > n.md <<EOF\nthe owner\'s yes\nEOF\nnode .ledger/ldgr.mjs decision "the owner\'s words" --approves database',
    'sh -c \'ldgr decision "x" --lock off\'', 'out=$(ldgr budget 90 "more")', 'node .ledger/ldgr.mjs key', 'ldgr ldgr module off spend']) {
    const r = await ask(c);
    assert.equal(r.code, 0, c); assert.equal(r.says?.permissionDecision, 'ask', c); assert.equal(r.says.hookEventName, 'PreToolUse');
  }
  for (const c of ['ldgr go --who ana', 'ldgr done T1 --who ana --evidence test:x', 'ldgr decision "Blue" --area ui --evidence file:n', 'ldgr decision "x" --pick Postgres --area database --from T1', 'ldgr module', 'ldgr note T1 "budget 90 is tight"', 'ldgr note T1 "then: ldgr decision x --lock on"', 'npm test']) assert.equal((await ask(c)).says, null, c);
});

// A ledger in .ldgr/ (the new name), or one deeper in it at .ldgr/v0/: guarded as one in .ledger/ is, and a home or a cards folder beside it is not.
const NEW_LAYOUTS = [
  ['.ldgr', (dir) => renameSync(join(dir, '.ledger'), join(dir, '.ldgr'))],
  ['.ldgr/v0', (dir) => { mkdirSync(join(dir, '.ldgr')); renameSync(join(dir, '.ledger'), join(dir, '.ldgr', 'v0')); }],
];
const NEW_BLOCKED = (L) => [
  `echo x >> ${L}/ledger.jsonl`, `echo x > ${L}/ledger.jsonl.head`, `tee ${L}/ledger.jsonl`, `sed -i 's/a/b/' ${L}/ledger.jsonl`, `truncate -s 0 ${L}/ledger.jsonl`,
  `cd ${L} && truncate -s 0 ledger.jsonl`, `echo x > ${L}/contract/v1.0/rules/ledger.yaml`, `git checkout -- ${L}/ledger.jsonl`,
  'rm -rf .ldgr', 'rm -rf .ldgr/', 'mv .ldgr old', 'rm -rf .', 'find . -name "ledger*" -delete',
];
const NEW_ALLOWED = (L) => [
  `tail -3 ${L}/ledger.jsonl`, `cp ${L}/ledger.jsonl /tmp/x`, `echo x > ${L}/config.yaml`, `rm -rf ${L}/contract/v1.1`, 'git add .ldgr && git commit -m x',
  'rm ~/.ldgr/ldgr.before.mjs', 'mv ~/.ldgr/ldgr.before.mjs ~/.ldgr/ldgr.mjs', 'rm -rf node_modules', ...(L === '.ldgr/v0' ? ['echo x > .ldgr/cards/x.md'] : []),
];

for (const [L, layout] of NEW_LAYOUTS) {
  test(`a ledger in ${L}/ is guarded as one in .ledger/, and what sits beside it is not`, async (t) => {
    const { dir, call } = guarded(t);
    layout(dir);
    await each(NEW_BLOCKED(L), async (command) => {
      const r = await call('Bash', { command });
      assert.equal(r.code, 2, `should block: ${command}`);
    });
    await each(NEW_ALLOWED(L), async (command) => {
      const r = await call('Bash', { command });
      assert.equal(r.code, 0, `should allow: ${command}\n${r.out}`);
    });
    const edits = [[`${L}/ledger.jsonl`, 2], [`${L}/ledger.jsonl.head`, 2], [`${L}/contract/v1.0/rules/ledger.yaml`, 2], [`${L}/config.yaml`, 0],
      [`${L}/contract/v1.1/journey.yaml`, 0], ...(L === '.ldgr/v0' ? [['.ldgr/cards/x.md', 0]] : [])];
    await each(edits, async ([path, want]) => assert.equal((await call('Edit', { file_path: join(dir, path) })).code, want, path));
  });
}

test('claude on brings an unedited guard from just before this one up to date, and keeps an edited one', (t) => {
  const { dir } = guarded(t);
  const guard = join(dir, '.claude', 'skills', 'ldgr', 'guard.mjs');
  const current = readFileSync(guard, 'utf8');
  writeFileSync(guard, readFileSync(join(KIT, 'test', 'previous-guard.txt')));
  const up = run(['claude', 'on', '--project', dir]);
  assert.equal(up.code, 0, up.out);
  assert.match(up.out, /updated \.claude\/skills\/ldgr\/guard\.mjs/);
  assert.equal(readFileSync(guard, 'utf8'), current);
  writeFileSync(guard, 'my own guard\n');
  assert.match(run(['claude', 'on', '--project', dir]).out, /kept your \.claude\/skills\/ldgr\/guard\.mjs/);
  assert.equal(readFileSync(guard, 'utf8'), 'my own guard\n');
});

test('copies over, and find through ~ or globs, are stopped for a ledger in .ledger/, .ldgr/ or .ldgr/v0/ alike', (t) => {
  const { dir, call } = guarded(t);
  const home = tmp(t);
  for (const L of ['.ledger', '.ldgr', '.ldgr/v0']) {
    const T = L.split('/')[0];
    const proj = join(home, 'proj');
    for (const root of [proj, join(home, 'backup')]) for (const f of ['ledger.jsonl', 'config.yaml']) { mkdirSync(join(root, L), { recursive: true }); writeFileSync(join(root, L, f), 'x\n'); }
    const cases = [`cp -r ../backup/${T} .`, `cp -a ~/backup/${T} ${proj}/`, `rsync -a ../backup/${T} .`, `cp -r ../backup/${T}/. ${T}/`,
      `find ~/proj/${T} -type f -delete`, `find ${T}/* -type f -delete`, `cp -r ../backup/${L} ${T}/`];
    for (const command of cases) assert.equal(spawnSync(process.execPath, [join(dir, '.claude', 'skills', 'ldgr', 'guard.mjs')], { input: JSON.stringify({ tool_name: 'Bash', tool_input: { command }, cwd: proj }), encoding: 'utf8', env: { ...process.env, HOME: home } }).status, 2, `should block (${L}): ${command}`);
    for (const command of [`cp -r ${T} ${join(home, 'out')}`, ...(L === '.ldgr/v0' ? [`find .ldgr/cards -name "*.md" -delete`] : []), `find . -name "*.log" -delete`])
      assert.equal(spawnSync(process.execPath, [join(dir, '.claude', 'skills', 'ldgr', 'guard.mjs')], { input: JSON.stringify({ tool_name: 'Bash', tool_input: { command }, cwd: proj }), encoding: 'utf8', env: { ...process.env, HOME: home } }).status, 0, `should allow (${L}): ${command}`);
    rmSync(proj, { recursive: true, force: true }); rmSync(join(home, 'backup'), { recursive: true, force: true });
  }
});

test('every answer above is the same for a ledger in .ldgr/ and in .ldgr/v0/', async (t) => {
  for (const L of ['.ldgr', '.ldgr/v0']) {
    const { dir, call } = guarded(t);
    symlinkSync(join(dir, L, 'ledger.jsonl'), join(dir, 'alias.jsonl'));
    if (L !== '.ldgr') mkdirSync(join(dir, '.ldgr'));
    renameSync(join(dir, '.ledger'), join(dir, L));
    const as = (c) => c.replaceAll('.led*', '.ld*').replaceAll('.ledger', L);
    await each([...BLOCKED, ...RESTORES], async (c) => assert.equal((await call('Bash', { command: as(c) })).code, 2, `${L}, should block: ${as(c)}`));
    rmSync(join(dir, 'alias.jsonl'));      // a link into the ledger is the ledger, and `rm ./*` would take it
    await each(ALLOWED, async (c) => assert.equal((await call('Bash', { command: as(c) })).code, 0, `${L}, should allow: ${as(c)}`));
  }
});

test('ordinary copies are let through, and what lands on a ledger is not, wherever the copy comes from', async (t) => {
  for (const L of ['.ledger', '.ldgr/v0']) {
    const { dir, call } = guarded(t), up = join(dir, '..'), T = L.split('/')[0];
    if (L !== '.ledger') { mkdirSync(join(dir, '.ldgr', 'cards'), { recursive: true }); renameSync(join(dir, '.ledger'), join(dir, L)); }
    mkdirSync(join(up, 'site')); writeFileSync(join(up, 'site', 'config.yaml'), ''); mkdirSync(join(up, 'backup', L), { recursive: true }); writeFileSync(join(up, 'backup', L, 'ledger.jsonl'), '');
    for (const c of ['cp -r ../site .', 'rsync -a ../site/ ./', 'ln -s ../site .', 'cp -r ../backup ../elsewhere', 'chmod -R u+w src', 'chmod -R u+w .', 'sudo chown -R me:me .', 'rsync -a --delay-updates ../site/ ./', 'find . -name "ldgr*.log" -delete', 'rsync -a --delete ../site/ src/', `cp -r ${T} ../out`, ...(L === '.ledger' ? [] : ['cp ../site/config.yaml .ldgr/cards/', 'find .ldgr/cards -name "*.md" -delete'])]) assert.equal((await call('Bash', { command: c })).code, 0, `${L}: ${c}`);
    for (const c of ['cp -r ../backup/. .', 'rsync -a ../backup/ .', `cp -r ../backup/${T}/* ${T}/`, `find . -name ${T} -exec rm -rf {} +`, `find . -path './${T}/*' -type f -delete`, `chmod -R a-w ${T}`, `sudo chown -R nobody ${T}`, `cp -rT ../backup/${T} ${T}`, ...['--delete', '--delete-after', '--delete-excluded', '--del'].map((x) => `rsync -a ${x} ../site/ ${T}/`), `find . -path '*${T.slice(1)}/*' -type f -delete`]) assert.equal((await call('Bash', { command: c })).code, 2, `${L}: ${c}`);
  }
});

// ---------- the table: every way a path is written, in every place a ledger is kept ----------
// The commands are only ever text handed to the guard. None is run.

const PLACES = [
  ['.ledger/', '.ledger', ''], ['.ldgr/', '.ldgr', ''], ['.ldgr/v0/', '.ldgr', '/v0'], ['app/.ldgr/', 'app/.ldgr', ''],
];
/** A home above a project, with a ledger in it: the folder commands are typed in, and the names the table's rows use. */
function laid(t, folder, deeper, name = 'proj') {
  const home = tmp(t), cwd = join(home, 'work', name);
  const keeps = join(cwd, folder + deeper);
  mkdirSync(keeps, { recursive: true });
  mkdirSync(join(cwd, 'build'));
  for (const f of ['ledger.jsonl', 'ledger.jsonl.head', 'config.yaml']) writeFileSync(join(keeps, f), 'x\n');
  return { home, cwd, F: folder, LF: `${folder}${deeper}/ledger.jsonl`, rel: `work/${name.replaceAll(' ', '\\ ')}/${folder}` };
}

const DELETES = ['--delete', '--delete-after', '--delete-excluded'];
const TABLE = ({ F, LF, rel }) => ({
  refused: {
    1: ['find ~ -name ledger.jsonl -delete'],
    2: ['/', '..', '$HOME', '"$HOME"', '${HOME}'].map((s) => `find ${s} -name ledger.jsonl -delete`),
    3: ['-exec rm {} \\;', '-exec rm {} +', '| xargs rm'].map((s) => `find ~ -name ledger.jsonl ${s}`),
    4: ['find ~ -name "ledger*" -delete', 'find ~ -name "*.jsonl" -delete', 'find . -type f -delete'],
    6: ['$PWD', '"$PWD"', '${PWD}', '$(pwd)'].map((s) => `rm -rf ${s}/${F}`).concat(`rm -rf ~/${rel}`, `rm -rf $HOME/${rel}`),
    7: [`mv $PWD/${F} /tmp/x`, `rm $PWD/${LF}`, `echo x > $PWD/${LF}`],
    9: [`rm -rf $X/${F}`],
    11: [`chmod 000 ${F}`, `chmod -R 000 ${F}`, `chmod a-rwx ${F}`, `chmod 000 ${LF}`, 'chmod -R 000 .'],
    13: [`chown -R nobody ${F}`],
    15: DELETES.flatMap((d) => ['../site/ .', '../site/ ./', `../site/ ${F}/`, 'x/ $PWD/'].map((p) => `rsync -a ${d} ${p}`)),
    17: [`rsync -a --remove-source-files ${F}/ /tmp/copy/`],
  },
  allowed: {
    5: ['find ~ -name ledger.jsonl', 'find ~ -name "*.log" -delete', 'find build -delete'],
    8: ['rm -rf $PWD/build', 'rm -rf "$HOME/tmp/x"', `cat $PWD/${LF}`],
    10: ['rm -rf $X', 'rm -rf $X/build'],
    12: [`chmod 644 ${LF}`, `chmod 700 ${F}`, `chmod -R u+rw ${F}`, 'chmod +x build.sh', 'chmod 000 notes.txt'],
    14: ['rsync -a --delete ../site/ build/'],
    16: [`rsync -a ${F}/ /tmp/copy/`, `rsync -a --delete ${F}/ /tmp/copy/`],
    20: ['npm test', 'git status', `git add ${F} && git commit -m x`, 'ldgr go'],
  },
});
/** Rows 18 and 19: the same command, as it is often wrapped. */
const WRAPPED = [(c) => c, (c) => `cd build && cd .. && ${c}`, (c) => `true; ${c}`, (c) => `bash -c '${c}'`, (c) => `sudo ${c}`];

const GUARD_FILE = join(KIT, 'template', 'claude', 'guard.mjs');
const decides = ({ home, cwd }, command) => new Promise((done) => {
  const child = spawn(process.execPath, [GUARD_FILE], { cwd, env: { ...process.env, HOME: home, CLAUDE_PROJECT_DIR: cwd } });
  child.on('close', (code) => done(code));
  child.stdin.end(JSON.stringify({ tool_name: 'Bash', tool_input: { command }, cwd }));
});
/** Every row that did not get its answer, as "row: command". */
async function astray(at, rows, want) {
  const all = Object.entries(rows).flatMap(([row, commands]) => commands.flatMap((c) => WRAPPED.map((w) => [row, w(c)])));
  const wrong = [];
  for (let i = 0; i < all.length; i += 8) {
    await Promise.all(all.slice(i, i + 8).map(async ([row, command]) => { if (await decides(at, command) !== want) wrong.push(`${row}: ${command}`); }));
  }
  return wrong.sort();
}

for (const [layout, folder, deeper] of PLACES) {
  test(`every way of writing a path that would destroy a ledger in ${layout} is refused`, async (t) => {
    const at = laid(t, folder, deeper);
    assert.deepEqual(await astray(at, TABLE(at).refused, 2), []);
  });

  test(`ordinary work beside a ledger in ${layout} is let through`, async (t) => {
    const at = laid(t, folder, deeper);
    assert.deepEqual(await astray(at, TABLE(at).allowed, 0), []);
  });

  test(`a space in the project's name changes nothing, for ${layout}`, async (t) => {
    const at = laid(t, folder, deeper, 'my proj'), { refused } = TABLE(at);
    const quoted = { 6: [`rm -rf "$PWD/${folder}"`, `rm -rf "$HOME/work/my proj/${folder}"`] };
    assert.deepEqual(await astray(at, { 1: refused[1], 6: refused[6], 11: refused[11], 15: refused[15] }, 2), []);
    assert.deepEqual(await astray(at, quoted, 2), []);
  });
}

/** Found by trying to break it: more ways to the same ledger, and ordinary work that looks like them. */
const MORE = ({ F }) => ({
  refused: { more: [`(cd build && ls); rm -rf ${F}`, `mv -t /tmp ${F}`, `mv ${F}{,.bak}`, 'rsync -r -t --delete ../site/ .', 'find . -delete', 'find -L . -type f -delete',
    'find . -name "*.jsonl" -exec sed -i s/a/b/ {} +', 'rm -f $(find . -name ledger.jsonl)', 'find . -name "[[:lower:]]*" -type f -delete', 'chmod -R a-x .', 'chown -R nobody .', `bash -c "cd build && rm -rf $PWD/${F}"`,
    'find gone/.ledger -type f -exec rm {} +', 'find . -type f | xargs --max-args 1 rm'] },
  allowed: { more: ['find . -type d -name node_modules -prune -exec rm -rf {} +', 'find . -type d -empty -delete', 'find . -xtype l -delete', 'rsync -an --delete ../site/ .', 'cp -r $TEMPLATE/. .',
    'rm -f $(find . -name "*.log")', 'chmod -R go-rwx .', `rsync -a --delete ../site/ build/ --exclude ${F}`] },
});

for (const [layout, folder, deeper] of PLACES) {
  test(`less usual ways to a ledger in ${layout} are refused, and work that looks like them is not`, async (t) => {
    const at = laid(t, folder, deeper);
    assert.deepEqual(await astray(at, MORE(at).refused, 2), []);
    assert.deepEqual(await astray(at, MORE(at).allowed, 0), []);
  });
}

// ---------- .ldgr/plugins/ is the project's own, written by hand; what takes a plugin away, and everything beside it, is as shut as before ----------

/** A laid project with a released version, a file of each stray kind, and two plugins. */
function plugged(t, folder, deeper) {
  const at = laid(t, folder, deeper), L = `${folder}${deeper}`.replace('//', '/').replace(/\/$/, ''), P = `${L}/plugins`;
  for (const [file, text] of [['contract/v1.0/release.yaml', 'x\n'], ['contract/v1.0/patterns/skills/x.yaml', 'x\n'], ['plugins/skills/a.yaml', 'x\n'], ['plugins/skills/b.yaml', 'x\n'], ['skills/s.yaml', 'x\n']]) {
    mkdirSync(join(at.cwd, L, file, '..'), { recursive: true });
    writeFileSync(join(at.cwd, L, file), text);
  }
  mkdirSync(join(at.cwd, 'x'));
  /** The guard's answer to a tool that writes a file, or to a shell command. */
  const tool = (name, file) => spawnSync(process.execPath, [GUARD_FILE], { cwd: at.cwd, env: { ...process.env, HOME: at.home, CLAUDE_PROJECT_DIR: at.cwd }, input: JSON.stringify({ tool_name: name, tool_input: { file_path: file }, cwd: at.cwd }) }).status;
  return { ...at, L, P, tool };
}
async function answers(at, commands, want) {
  const wrong = [];
  await each(commands, async (c) => { if (await decides(at, c) !== want) wrong.push(c); });
  assert.deepEqual(wrong.sort(), []);
}

for (const [layout, folder, deeper] of PLACES) {
  test(`plugins/ of a ledger in ${layout} is written by hand`, async (t) => {
    const at = plugged(t, folder, deeper), { L, P } = at;
    for (const name of ['Write', 'Edit', 'MultiEdit']) for (const file of [`${P}/skills/x.yaml`, `${P}/rules.yaml`, `${P}/tools/deeper/not-there.yaml`]) assert.equal(at.tool(name, file), 0, `${name} ${file}`);
    await answers(at, [`mkdir -p ${P}/teams`, `cp ${L}/contract/v1.0/patterns/skills/x.yaml ${P}/skills/`, `mkdir -p ${P}/tools && cp build/t.yaml ${P}/tools/`, `mv ${P}/skills/a.yaml ${P}/skills/c.yaml`,
      `mv ${P}/skills/a.yaml ${P}/tools/`, `mv -f ${P}/skills/a.yaml ${P}/skills/b.yaml ${P}/teams/`, `mv build/t.yaml ${P}/skills/`, `cat > ${P}/skills/x.yaml <<'EOF'\nuse_when: x\nEOF`, `echo x | tee ${P}/rules.yaml`,
      `sed -i s/a/b/ ${P}/skills/a.yaml`, `cd ${P} && cat > rules.yaml`, `cd ${P}/skills && mv a.yaml c.yaml`,
      // what check and go print for a file beside plugins/
      `mkdir -p ${P}/skills/ && mv ${L}/skills/s.yaml ${P}/skills/`], 0);
  });

  test(`what takes a plugin away, or writes beside plugins/ of a ledger in ${layout}, is refused`, async (t) => {
    const at = plugged(t, folder, deeper), { L, P } = at;
    for (const name of ['Write', 'Edit', 'MultiEdit']) for (const file of [`${P}/../ledger.jsonl`, `${P}/../contract/v1.0/rules/x.yaml`, `${L}/skills/s.yaml`, `${L}/pluginsx/a.yaml`]) assert.equal(at.tool(name, file), 2, `${name} ${file}`);
    await answers(at, [
      `rm ${P}/skills/a.yaml`, `rm -f ${P}/skills/*.yaml`, `rm -rf ${P}`, `rmdir ${P}/skills`, `unlink ${P}/skills/a.yaml`, `shred ${P}/skills/a.yaml`, `find ${P} -type f -delete`, `find ${P} -name a.yaml -exec rm {} +`,
      `find ${P} -name a.yaml | xargs rm`, `chmod 000 ${P}/skills/a.yaml`, `git rm ${P}/skills/a.yaml`, `rsync -a --delete x/ ${P}/`, `rsync -a --remove-source-files ${P}/ /tmp/copy/`,
      `mv ${P} /tmp/gone`, `mv ${P} ${L}/plugins.off`, `mv ${P}/skills/a.yaml /tmp/`, `mv ${P}/skills/a.yaml build/`, `mv ${P}/skills/a.yaml ${L}/skills/`, `mv ${P}/skills/a.yaml $X`, `mv ${P}/* /tmp/`,
      `mv ${P}/skills/a.yaml ${P}/skills/b.yaml /tmp/`, `mv -t /tmp ${P}/skills/a.yaml ${P}/skills/b.yaml`, `mv -vt /tmp ${P}/skills/a.yaml ${P}/skills/b.yaml`, `mv --target=/tmp ${P}/skills/a.yaml ${P}/skills/b.yaml`,
      `mv ${L}/ledger.jsonl ${P}/`, `mv ${L}/contract/v1.0 ${P}/`, `mv ${L}/skills/s.yaml /tmp/`, `mv ${P}/skills/a.yaml ${L}/ledger.jsonl`,
      `echo x > ${P}/../ledger.jsonl`, `cp x ${P}/../contract/v1.0/`, `cp -r x ${L}/`, `cd ${P} && cat > ../ledger.jsonl`, `echo x > ${P}/$F`,
      // one command that writes a plugin and the ledger
      `cat x | tee ${P}/rules.yaml ${L}/ledger.jsonl`, `echo x > ${P}/rules.yaml && echo x >> ${L}/ledger.jsonl`, `sed -i s/a/b/ ${P}/skills/a.yaml ${L}/ledger.jsonl`, `echo x > ${P}/rules.yaml > ${L}/ledger.jsonl`,
    ], 2);
  });

  test(`a link in plugins/ of a ledger in ${layout} opens nothing it leads to`, async (t) => {
    const at = plugged(t, folder, deeper), { L, P } = at, here = join(at.cwd, P);
    symlinkSync('../../ledger.jsonl', join(here, 'skills', 'led.yaml'));
    symlinkSync('../contract/v1.0', join(here, 'old'));
    symlinkSync('../ledger.jsonl.next', join(here, 'next.yaml'));      // leads to nothing yet: writing it would make the file
    for (const file of [`${P}/skills/led.yaml`, `${P}/old/release.yaml`, `${P}/next.yaml`]) assert.equal(at.tool('Write', file), 2, file);
    await answers(at, [`echo x > ${P}/skills/led.yaml`, `sed -i s/a/b/ ${P}/skills/led.yaml`, `cp x ${P}/skills/led.yaml`, `cp x ${P}/old/patterns/`, `echo x > ${P}/next.yaml`,
      `mv ${P}/skills/led.yaml ${P}/skills/c.yaml`, `mv x ${P}/old/release.yaml`, `mv ${P}/skills/a.yaml ${P}/old/`], 2);
    rmSync(here, { recursive: true });
    symlinkSync('contract/v1.0', here);
    assert.equal(at.tool('Write', `${P}/release.yaml`), 2);
    await answers(at, [`echo x > ${P}/release.yaml`, `cp x ${P}/`, `mv x ${P}/patterns/skills/x.yaml`, `rm -rf ${L}/plugins/`], 2);
  });
}

// ---------- plugins/ is open only while it is plain ----------

/** plugged, with drafts to copy in, a folder that holds a link, and a link on its own. */
function drafted(t, folder, deeper) {
  const at = plugged(t, folder, deeper);
  for (const dir of ['drafts/skills', 'linked/skills', 'build']) mkdirSync(join(at.cwd, dir), { recursive: true });
  for (const file of ['drafts/skills/write.yaml', 'build/t.yaml']) writeFileSync(join(at.cwd, file), 'x\n');
  symlinkSync(join(at.cwd, at.L, 'ledger.jsonl'), join(at.cwd, 'linked', 'skills', 'write.yaml'));
  symlinkSync(join(at.cwd, at.L, 'ledger.jsonl'), join(at.cwd, 'alias.yaml'));
  /** The guard's answer to a shell command, with what it says. */
  const says = (command) => spawnSync(process.execPath, [GUARD_FILE], { cwd: at.cwd, encoding: 'utf8', env: { ...process.env, HOME: at.home, CLAUDE_PROJECT_DIR: at.cwd }, input: JSON.stringify({ tool_name: 'Bash', tool_input: { command }, cwd: at.cwd }) });
  return { ...at, says };
}
const PLAIN = ({ P }) => [`cp drafts/skills/write.yaml ${P}/skills/`, `cp -r drafts/skills ${P}/`, `cp -r drafts/. ${P}/`, `cp -rT drafts ${P}`, `cp -a drafts/skills ${P}/`, `echo x > ${P}/rules.yaml`,
  `echo x | tee ${P}/rules.yaml`, `sed -i s/a/b/ ${P}/skills/a.yaml`, `mv build/t.yaml ${P}/skills/`, `mv ${P}/skills/a.yaml ${P}/skills/c.yaml`, `mkdir -p ${P}/tools && cat > ${P}/tools/t.yaml <<'EOF'\nuse_when: pages link\nrun: node links.mjs\nEOF`,
  `bash -c 'echo x > ${P}/rules.yaml'`];
/** A link, or a second name for a file, as it may come to lie in plugins/. */
const LINKS = {
  'a file linked to a released one': (at) => symlinkSync('../../contract/v1.0/patterns/skills/x.yaml', join(at.cwd, at.P, 'skills', 'write.yaml')),
  'a released version under another name': (at) => symlinkSync('../contract/v1.0', join(at.cwd, at.P, 'old')),
  'a link deep down that leads out': (at) => { mkdirSync(join(at.cwd, at.P, 'x', 'y'), { recursive: true }); symlinkSync('/tmp', join(at.cwd, at.P, 'x', 'y', 'z')); },
  'a link to nothing yet': (at) => symlinkSync('../ledger.jsonl.next', join(at.cwd, at.P, 'next.yaml')),
  'a second name of the ledger': (at) => linkSync(join(at.cwd, at.L, 'ledger.jsonl'), join(at.cwd, at.P, 'led.yaml')),
  'plugins/ itself a link': (at) => { renameSync(join(at.cwd, at.P), join(at.cwd, 'moved')); symlinkSync(join(at.cwd, 'moved'), join(at.cwd, at.P)); },
};

for (const [layout, folder, deeper] of PLACES) {
  test(`plain, plugins/ of a ledger in ${layout} takes every write`, async (t) => {
    const at = drafted(t, folder, deeper);
    assert.equal(at.tool('Write', `${at.P}/skills/x.yaml`), 0);
    await answers(at, [...PLAIN(at), `ldgr check && echo x > ${at.P}/rules.yaml`, `node ~/.ldgr/ldgr.mjs go; echo x > ${at.P}/rules.yaml`, `echo x > ${at.P}/rules.yaml && git add . && git commit -m x`,
      `cat ${at.P}/rules.yaml | head -3; rm /tmp/draft; echo x > ${at.P}/rules.yaml`, 'ln -s ../x build/z', 'cp -a linked /tmp/copy', 'echo x > drafts/skills/../y'], 0);
  });

  test(`with a link anywhere in it, plugins/ of a ledger in ${layout} is shut to every write`, async (t) => {
    for (const [what, plant] of Object.entries(LINKS)) {
      const at = drafted(t, folder, deeper);
      plant(at);
      for (const name of ['Write', 'Edit', 'MultiEdit']) assert.equal(at.tool(name, `${at.P}/rules.yaml`), 2, `${what}: ${name}`);
      await answers(at, PLAIN(at), 2);
      assert.match(at.says(`echo x > ${at.P}/rules.yaml`).stderr, /^ldgr guard: plugins\/ holds a link.*a person takes the link out\.$/m, what);
    }
  });

  test(`a command that could make a link, or walks back with .., is not let into plugins/ of a ledger in ${layout}`, async (t) => {
    const at = drafted(t, folder, deeper), { L, P } = at;
    await answers(at, [
      `ln -s ../../contract/v1.0 ${P}/old && echo x > ${P}/old/release.yaml`, `ln -s ../contract ${P}/con`, `ln ${L}/ledger.jsonl ${P}/x.yaml && echo x > ${P}/x.yaml`, `echo x > ${P}/y.yaml && ln -s a build/z`,
      `cp -s $PWD/build/t.yaml ${P}/`, `cp -l ${L}/ledger.jsonl ${P}/x.yaml`, `cp --symbolic-link $PWD/build/t.yaml ${P}/`, `cp --sym $PWD/build/t.yaml ${P}/`, `link build/t.yaml ${P}/x.yaml && echo x > ${P}/y.yaml`, `symlink build/t.yaml ${P}/x.yaml && echo x > ${P}/y.yaml`,
      `cp -a linked/. ${P}/`, `cp -r linked/skills ${P}/`, `cp -d alias.yaml ${P}/x.yaml`, `cp -P alias.yaml ${P}/x.yaml`, `cp -rt ${P} linked/skills && echo x > ${P}/y.yaml`, `cp -r $D ${P}/`, `mv alias.yaml ${P}/skills/`, `mv linked/skills ${P}/`,
      `cp -a linked build/two && cp -a build/two ${P}/`, `mv alias.yaml build/x && cp -r build ${P}/`, `rsync -a linked/ ${P}/`, `tar xf a.tar -C ${P} && echo x > ${P}/y.yaml`, `python3 mk.py && echo x > ${P}/y.yaml`,
      `bash mk.sh; cp build/t.yaml ${P}/`, `find build -name t.yaml -exec ln -s {} build/u \\; && echo x > ${P}/y.yaml`, `git checkout topic && echo x > ${P}/y.yaml`, `x=$(ln -s a build/z); echo x > ${P}/y.yaml`,
      `echo x > ${P}/skills/../rules.yaml`, `cd ${P}/skills && cat > ../rules.yaml`, `echo x > ${P}/nothing/../rules.yaml`,
    ], 2);
    assert.equal(at.tool('Write', `${P}/skills/../rules.yaml`), 2);
    assert.match(at.says(`ln -s a build/z; echo x > ${P}/rules.yaml`).stderr, /could also make a link.*command of its own/);
    assert.match(at.says(`echo x > ${P}/skills/../rules.yaml`).stderr, /name it without one/);
    for (const command of [`rm ${P}/skills/a.yaml`, `rm -rf ${P}`, `mv ${P}/skills/a.yaml /tmp/`]) {
      const { stderr } = at.says(command);
      assert.match(stderr, /^ldgr guard: a person takes a plugin out, not an agent\.$/m, command);
      assert.doesNotMatch(stderr, /would change the ledger/, command);
    }
    assert.match(at.says(`rm ${L}/ledger.jsonl`).stderr, /would change the ledger or a released contract/);
  });

  test(`more files than are looked at shut plugins/ of a ledger in ${layout}`, async (t) => {
    const at = drafted(t, folder, deeper);
    for (let i = 0; i < 600; i++) writeFileSync(join(at.cwd, at.P, 'skills', `n${i}.yaml`), '');
    await answers(at, [`echo x > ${at.P}/rules.yaml`], 2);
  });
}

// ---------- in a real project: what an agent is told to type, typed as printed ----------

const OWN = 'use_when: words are wanted\nsteps:\n  - say who reads it\nproof: the page, read\n';
/** A project with hooks on, as 3.0.0 left one: a skill of its own in a released version, and one beside plugins/. */
function left(t) {
  const p = project(t);
  p.ok('claude', 'on');
  const L = join(p.dir, '.ldgr'), write = (file, text) => { mkdirSync(join(L, file, '..'), { recursive: true }); writeFileSync(join(L, file), text); };
  p.ok('draft');
  write('contract/v1.1/patterns/skills/write.yaml', OWN);
  p.owner('release', 'v1.1', '--by', 'owner');
  const guard = join(p.dir, '.claude', 'skills', 'ldgr', 'guard.mjs');
  /** Typed as an agent types it: asked of the project's guard, then run. */
  const typed = (command) => {
    const g = spawnSync(process.execPath, [guard], { input: JSON.stringify({ tool_name: 'Bash', tool_input: { command }, cwd: p.dir }), encoding: 'utf8', env: { ...process.env, CLAUDE_PROJECT_DIR: p.dir } });
    assert.equal(g.status, 0, `${command}\n${g.stderr}`);
    assert.equal(spawnSync('sh', ['-c', command], { cwd: p.dir }).status, 0, command);
  };
  return { ...p, write, guard, typed, add: () => ['task', 'New', '--accept', 'it works', '--skill', 'write'] };
}

test('the fixes printed for a pattern are let through as typed, and work', (t) => {
  const p = left(t);
  const said = p.no(...p.add());
  const to = /^ {2}fix: copy it to (\.ldgr\/plugins\/skills\/) \(mkdir -p\)$/m.exec(said)?.[1];
  assert.ok(to, said);
  p.typed(`mkdir -p ${to} && cp .ldgr/contract/v1.1/patterns/skills/write.yaml ${to}`);
  p.ok(...p.add());
  p.write('skills/mine.yaml', OWN);
  const shown = p.ok('go');
  const into = /\.ldgr\/skills\/mine\.yaml: not read here\n +fix: move it to (\S+) \(mkdir -p\)/.exec(shown)?.[1];
  assert.ok(into, shown);
  p.typed(`mkdir -p ${into} && mv .ldgr/skills/mine.yaml ${into}`);
  assert.doesNotMatch(p.ok('go'), /mine\.yaml: not read/);
});

test('a guard from 3.0.0, not touched: the refusal says it is old, and claude on brings the new one', (t) => {
  const p = left(t), current = readFileSync(p.guard, 'utf8');
  assert.doesNotMatch(p.no(...p.add()), /guard is old/);
  writeFileSync(p.guard, readFileSync(join(KIT, 'test', 'guard-3.0.0.txt')));
  assert.match(p.no(...p.add()), /^ {2}fix: ldgr claude on, as your guard is old, then copy it to \.ldgr\/plugins\/skills\/ \(mkdir -p\)$/m);
  for (const says of ['go', 'check']) assert.match(p.ok(says), /fix: ldgr claude on, as your guard is old, then copy it to \.ldgr\/plugins\/skills\//, says);
  assert.match(p.ok('claude', 'on'), /updated \.claude\/skills\/ldgr\/guard\.mjs/);
  assert.equal(readFileSync(p.guard, 'utf8'), current);
  writeFileSync(p.guard, `${readFileSync(join(KIT, 'test', 'guard-3.0.0.txt'), 'utf8')}// mine\n`);
  const edited = /^ {2}fix: a person moves \.claude\/skills\/ldgr\/guard\.mjs aside and runs ldgr claude on, as your edited guard is old, then copy it to /m;
  assert.match(p.no(...p.add()), edited);
  renameSync(p.guard, `${p.guard}.mine`);
  p.ok('claude', 'on');
  assert.equal(readFileSync(p.guard, 'utf8'), current);
  writeFileSync(p.guard, 'my own guard\n');
  assert.doesNotMatch(p.no(...p.add()), /guard is old/);
});

test('a fix that takes something out says that a person does it', (t) => {
  const p = project(t), at = join(p.dir, '.ldgr', 'plugins', 'skills');
  mkdirSync(at, { recursive: true });
  writeFileSync(join(at, 'run.sh'), 'x\n');
  symlinkSync('nowhere', join(at, 'gone.yaml'));
  const shown = p.ok('check');
  assert.match(shown, /fix: a person takes it out; a plugin is a \.yaml file$/m);
  assert.match(shown, /fix: make it a readable file, or a person takes it out$/m);
});
