// The clear test. In the five practice projects an agent is cleared after every command: the next one knows its name, types `go`, and then
// only what is printed. The work ends the same as when nobody is cleared, and what is read after a clear stays small: one `go` screen under
// the worker's limit, and at most one brief. test/harness/play.mjs types the commands; no model is asked.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { bundle } from '../scripts/bundle.mjs';
import PROJECTS from './harness/projects.mjs';
import { CLI, KIT } from './helpers.mjs';

/** The most a worker's screen may print, in tokens of four characters. */
const WORKER = 250;
const ROOT = mkdtempSync(join(tmpdir(), 'ldgr-clear-'));
after(() => rmSync(ROOT, { recursive: true, force: true }));

/** A project is given the tool as one file: the built one when that is under test, or one folded from the source for this run. */
const TOOL = process.env.LDGR_TEST_BUILT ? CLI : join(ROOT, 'ldgr.mjs');
if (TOOL !== CLI) writeFileSync(TOOL, await bundle());
/** The build one project is begun on, read from git as `npm run check` does. A copy without that commit cannot play it. */
const OLD = join(ROOT, 'old.mjs');
const was = spawnSync('git', ['show', '5f73e86:dist/ldgr.mjs'], { cwd: KIT, encoding: 'utf8', maxBuffer: 1e8 });
if (was.status === 0) writeFileSync(OLD, was.stdout);

/** One project played through in a process of its own: what it printed, and what the player kept of it. */
function play(id, cleared) {
  const dir = join(ROOT, `${id}-${cleared ? 'cleared' : 'kept'}`);
  return new Promise((done) => {
    const child = spawn(process.execPath, [join(KIT, 'test', 'harness', 'play.mjs'), TOOL, id, '--keep', dir], { env: { ...process.env, LDGR_WHO: '', BRAIN: '', CLEAR: cleared ? '1' : '', OLD } });
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { out += d; });
    child.on('close', () => done({ out, seen: existsSync(join(dir, '_seen.json')) ? JSON.parse(readFileSync(join(dir, '_seen.json'), 'utf8'))[0] : null }));
  });
}

const missing = (p) => p.old && was.status !== 0;
/** Every project, cleared and not, all side by side: the first test to run starts them, and each test waits for its own. */
let playing = null;
const played = () => (playing ??= new Map(PROJECTS.filter((p) => !missing(p)).map((p) => [p.id, Promise.all([play(p.id, true), play(p.id, false)])])));

for (const p of PROJECTS) {
  test(`${p.id}: ${p.name}, cleared after every command, ends the same and reads one screen and one brief`, { skip: missing(p) && 'this copy of the repo does not hold the old build' }, async (t) => {
    const [cleared, kept] = await played().get(p.id);
    for (const r of [cleared, kept]) assert.ok(r.seen, r.out);
    const { gaps, finish, read } = cleared.seen;
    // The first two, whole: each carries the screen it was found on.
    assert.equal(gaps.length, 0, `${gaps.length} places where a screen did not give a cleared agent what it needed:\n${gaps.slice(0, 2).join('\n\n')}`);
    assert.deepEqual(finish, kept.seen.finish, 'the work does not end as it does when nobody is cleared');
    assert.ok(Object.values(finish.marks).every(Boolean), cleared.out);
    const { turns, go, brief, briefs, longest } = read;
    t.diagnostic(`${turns} clears; largest screen ${go} tokens, largest brief ${brief} tokens`);
    assert.ok(turns > 10, `only ${turns} turns were played`);
    assert.ok(go <= WORKER, `a worker's screen of ${go} tokens, over ${WORKER}:\n${longest}`);
    assert.ok(briefs <= 1, `${briefs} briefs were read after one clear`);
  });
}
