// npm run check                 every free check, one line each; the full output of each is kept in a folder it names
// npm run check -- --haiku      the same, then a small model types the commands in the five projects (costs about 10 cents; needs the claude command)
// npm run check:proof           puts five old faults back in a copy, one at a time, and shows that the tests go red for each
import '../own-home.mjs';
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { FAULTS } from './faults.mjs';

const KIT = resolve(import.meta.dirname, '../..'), HERE = import.meta.dirname, TOOL = join(KIT, 'dist/ldgr.mjs'), OUT = mkdtempSync(join(tmpdir(), 'ldgr-check-'));
const args = process.argv.slice(2), TESTS = readdirSync(join(KIT, 'test')).filter((f) => f.endsWith('.test.mjs')).map((f) => `test/${f}`);
/** The last release anyone could have: what a project may still be running. Read from git, so nothing old is kept here. */
const OLD_AT = '5f73e86', fromGit = (path) => spawnSync('git', ['show', `${OLD_AT}:${path}`], { cwd: KIT, encoding: 'utf8', maxBuffer: 1e8 });

const run = (name, cmd, a, { env = {}, cwd = KIT } = {}) => new Promise((done) => {
  const c = spawn(cmd, a, { cwd, env: { ...process.env, LDGR_WHO: '', ...env } }); let out = '';
  c.stdout.on('data', (d) => { out += d; }); c.stderr.on('data', (d) => { out += d; });
  c.on('error', (e) => done({ ok: false, out: e.message }));
  c.on('close', (code) => { writeFileSync(join(OUT, `${name}.txt`), out); done({ ok: code === 0, out }); });
});
const last = (out) => out.trim().split('\n').at(-1), count = (out, what) => Number(new RegExp(`^# ${what} (\\d+)`, 'm').exec(out)?.[1] ?? 0);
const suite = async (name, env) => { const r = await run(name, 'node', ['--test', '--test-concurrency=8', ...TESTS], { env }); const failed = [...r.out.matchAll(/^not ok \d+ - (.*)$/gm)].map((m) => m[1]);
  return { ok: r.ok && count(r.out, 'pass') > 0, say: `${count(r.out, 'pass')} of ${count(r.out, 'tests')} pass`, wrong: failed }; };

function chrome() {
  const at = join(homedir(), '.cache/ms-playwright'), kept = existsSync(at) ? readdirSync(at).filter((d) => /^chromium-\d+$/.test(d)).sort().reverse().map((d) => join(at, d, 'chrome-linux64/chrome')) : [];
  const named = ['google-chrome', 'chromium', 'chromium-browser'].map((n) => spawnSync('sh', ['-c', `command -v ${n}`], { encoding: 'utf8' }).stdout.trim());
  return [process.env.CHROME, ...kept, ...named].find((p) => p && existsSync(p)) ?? null;
}

let red = 0, skipped = 0;
async function check(name, work) {
  const at = Date.now(), r = await work().catch((e) => ({ ok: false, say: e.message })), took = `${Math.round((Date.now() - at) / 1000)}s`;
  if (r.skip) skipped++; else if (!r.ok) red++;
  console.log(`${r.skip ? 'NOT RUN' : r.ok ? 'passed ' : 'FAILED '}  ${name.padEnd(32)} ${r.say} (${took})`); for (const w of (r.wrong ?? []).slice(0, 12)) console.log(`           ${w}`);
}

async function proof() {
  const copy = join(OUT, 'copy'); mkdirSync(copy);
  for (const d of ['adapters', 'bin', 'core', 'modules', 'console', 'template', 'scripts', 'test', 'dist', 'examples', 'package.json']) cpSync(join(KIT, d), join(copy, d), { recursive: true });
  cpSync(join(KIT, 'node_modules/yaml'), join(copy, 'node_modules/yaml'), { recursive: true });
  const tests = () => run('proof', 'node', ['--test', 'test/review-4.test.mjs'], { cwd: copy });
  await check('no fault planted', async () => { const r = await tests(); return { ok: r.ok, say: r.ok ? 'green, as it should be' : 'red before anything was planted' }; });
  for (const f of FAULTS) await check(f.name, async () => {
    const at = join(copy, f.file), was = readFileSync(at, 'utf8'); if (was.split(f.find).length !== 2) return { ok: false, say: `could not be planted: ${f.file} no longer holds its line; bring test/harness/faults.mjs up to date` };
    writeFileSync(at, was.replace(f.find, () => f.put)); const r = await tests(); writeFileSync(at, was);
    return { ok: !r.ok && count(r.out, 'fail') > 0, say: r.ok ? 'NOT NOTICED' : 'noticed' };
  });
}

/** The released 2.0.0 makes a project and commits it, `upgrade` moves it, and then an agent types what AGENTS.md tells it, the person
 *  types the commit and takes the move back. The home is a folder of its own. */
async function moveFrom2() {
  const release = spawnSync('git', ['show', 'v2.0.0:dist/ldgr.mjs'], { cwd: KIT, encoding: 'utf8', maxBuffer: 1e8 });
  if (release.status !== 0) return { skip: true, say: 'needs the tag v2.0.0, which this copy of the repo does not hold' };
  const at = join(OUT, 'two'), dir = join(at, 'project'), home = join(at, 'home'), two = join(at, 'two.mjs'), program = join(home, '.ldgr', 'ldgr.mjs'), said = [];
  mkdirSync(join(dir, '.claude'), { recursive: true }); mkdirSync(join(home, '.ldgr'), { recursive: true });
  writeFileSync(two, release.stdout); cpSync(TOOL, program);
  const env = { ...process.env, HOME: home, LDGR_HOME: '', LDGR_WHO: '', GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: join(home, '.gitconfig') };
  const sh = (command) => { const r = spawnSync('sh', ['-c', command], { cwd: dir, env, encoding: 'utf8' }); said.push(`$ ${command}\n${r.stdout}${r.stderr}`); return { ok: r.status === 0, out: r.stdout }; };
  const must = (command) => { const r = sh(command); if (!r.ok) throw new Error(`failed: ${command}`); return r.out; };
  const agents = () => readFileSync(join(dir, 'AGENTS.md'), 'utf8'), commit = 'git add -A && git -c user.name=a -c user.email=a@example.test commit -qm made';
  try {
    must(`git init -q && git config user.name a && git config user.email a@example.test && node '${two}' init --yes --claude yes && ${commit}`);
    const out = must(`node '${program}' upgrade`), told = /run `(node ~[^`]*)`/.exec(agents())?.[1];
    if (agents().includes('.ledger/') || !told) return { ok: false, say: 'AGENTS.md still sends an agent to .ledger/' };
    must(`${told} go`);
    must(/^to go back, a person types: (.*)$/m.exec(out)[1]); must(`${told} go`);   // back in .ledger/, AGENTS.md still names a program that runs
    must(`node '${program}' upgrade`); must(/^ {2}(cd .*)$/m.exec(out)[1]);
    return { ok: must('git status --porcelain') === '', say: 'moved, AGENTS.md names a program that runs, taken back and committed as printed' };
  } finally { writeFileSync(join(OUT, 'two.txt'), said.join('\n')); }
}

async function everything() {
  const old = join(OUT, 'old.mjs'), kept = join(OUT, 'projects'), oldTool = fromGit('dist/ldgr.mjs'); if (oldTool.status === 0) writeFileSync(old, oldTool.stdout);
  const needsOld = oldTool.status === 0 ? null : { skip: true, say: `needs the build at ${OLD_AT}, which this copy of the repo does not hold` };
  const projects = async (name, dir, env) => { const r = await run(name, 'node', [join(HERE, 'play.mjs'), TOOL, needsOld ? 'low,medium,hard,ultra' : 'all', '--keep', dir], { env: { OLD: old, ...env } });
    const lines = r.out.split('\n').filter((l) => / marks;/.test(l)), unmet = r.out.split('\n').filter((l) => /not met:|gap:/.test(l)).map((l) => l.trim());
    return { ok: r.ok && lines.length > 0 && lines.every((l) => /: finished;/.test(l)), out: r.out, say: `${lines.filter((l) => /: finished;/.test(l)).length} of ${lines.length} finish`, wrong: unmet }; };
  await Promise.all([
    check('tests, on the source', () => suite('source', {})),
    check('a 2.0.0 project moves', moveFrom2),
    check('lint', async () => { const r = await run('lint', 'npm', ['run', '-s', 'lint']); return { ok: r.ok, say: r.ok ? 'no faults, no oversized function new or grown' : last(r.out) }; }),
    check('the one file is up to date', async () => { const r = await run('bundle', 'node', ['scripts/bundle.mjs', '--check']); return { ok: r.ok, say: last(r.out) }; }),
    (async () => {
      await check('practice projects', () => projects('projects', kept, {}));
      await check('careless and cheating moves', async () => { const r = await run('careless', 'node', [join(HERE, 'careless.mjs'), kept]); return { ok: r.ok, say: last(r.out), wrong: r.out.split('\n').filter((l) => /NOT CAUGHT/.test(l)) }; });
    })(),
    check('an older project reads the same', async () => {
      if (needsOld) return needsOld;
      const dir = join(OUT, 'older'), list = spawnSync('git', ['ls-tree', '-r', '--name-only', OLD_AT, 'examples/fixit/.ledger'], { cwd: KIT, encoding: 'utf8' }).stdout.split('\n').filter(Boolean);
      for (const f of list) { const to = join(dir, f.replace('examples/fixit/', '')); mkdirSync(join(to, '..'), { recursive: true }); writeFileSync(to, fromGit(f).stdout); }
      const r = await run('older', 'node', [join(HERE, 'old.mjs'), old, TOOL, dir]); return { ok: r.ok, say: last(r.out) };
    }),
  ]);
  // On their own: the built file starts many servers, and the browser needs a quiet machine to draw in time.
  await check('tests, on the built file', () => suite('built', { LDGR_TEST_BUILT: '1' }));
  await check('every page, light, dark, phone', async () => {
    const browser = chrome(); if (!browser) return { skip: true, say: 'needs Chrome: set CHROME to its path' };
    const site = join(OUT, 'site'); cpSync(join(KIT, 'examples/fixit'), site, { recursive: true });
    const r = await run('pages', 'node', [join(HERE, 'pages.mjs'), browser, TOOL, site, join(OUT, 'pictures')]); return { ok: r.ok, say: last(r.out), wrong: r.ok ? [] : r.out.trim().split('\n').slice(0, -1) };
  });
  // Checks one person keeps to themselves: a file git ignores, called with the tool and the folder, printing one line last.
  const own = join(HERE, 'local.mjs'); if (existsSync(own)) await check('your own checks', async () => { const r = await run('local', 'node', [own, TOOL, OUT]); return { ok: r.ok, say: last(r.out) }; });
  if (args.includes('--haiku')) await check('a small model types it', async () => { const r = await projects('haiku', join(OUT, 'haiku'), { BRAIN: 'haiku' }), n = [...r.out.matchAll(/(\d+) moves; right first time (\d+).*?\$([\d.]+)/g)].map((m) => m.slice(1).map(Number)), sum = (i) => n.reduce((a, x) => a + x[i], 0);
    return { ok: r.ok && sum(1) >= 0.9 * sum(0) && sum(0) > 0, say: `${sum(1)} of ${sum(0)} moves right first time, ${r.say}, $${sum(2).toFixed(2)}`, wrong: r.wrong }; });
}

await (args.includes('--proof') ? proof() : everything());
console.log(`\n${red ? `${red} FAILED` : skipped ? 'nothing failed' : 'all passed'}${skipped ? `, ${skipped} not run` : ''}. Full output: ${OUT}`);
process.exitCode = red ? 1 : 0;
