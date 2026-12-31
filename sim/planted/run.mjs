// Plants each slip of patches.mjs in its own copy of the built program and walks it (../random.mjs) until the check meant for it breaks.
// Then the run is cut down, and the clean program must hold where the slipped one broke: else the break says nothing of the slip.
//   node sim/planted/run.mjs [--only I5]
// Exits 1 when a slip is not caught, or could not be planted.
import '../../test/own-home.mjs';
import { spawn } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CHECKS, cut, walk } from '../random.mjs';
import PATCHES from './patches.mjs';

/** 2,000 steps at most for a slip, as seeds of 500; 6 walks at once. */
const STEPS = 500, SEEDS = 4, AT_ONCE = 6, CUTTING = 10000;
const TOOL = join(import.meta.dirname, '../../dist/ldgr.mjs');
const arg = (name) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? null : process.argv[i + 1]; };

/** The program with the slip in it, or null where a text to find is not there exactly once. */
function planted(source, { swap }) {
  let out = source;
  for (const [find, put] of swap) { if (out.split(find).length !== 2) return null; out = out.replace(find, () => put); }
  return out;
}

/** One seed on one slip, in a process of its own. */
async function walked(root, check, seed, tool) {
  // The walk reads a check's words when it first records its break: that is where this one is told to stop. Were that to change, every
  // walk would go its full length and end the same.
  const what = CHECKS[check]; let hit = false;
  Object.defineProperty(CHECKS, check, { get: () => { hit = true; return what; } });
  const run = await walk({ seed, steps: { valueOf: () => (hit ? 0 : STEPS) }, tool, root, finishing: check === 'I9' });
  const v = run.found.filter((f) => f.check === check).sort((a, b) => a.upTo - b.upTo)[0];
  const others = [...new Set(run.found.map((f) => f.check))].filter((c) => c !== check);
  if (!v) return { others };
  const short = await cut(v, run.log, { root, tool }, { until: Date.now() + CUTTING });
  // The control: the cut commands typed on the clean program, or where they do not break it again by themselves, the same seed walked on it.
  const again = `${root}-clean`; mkdirSync(again);
  let clean;
  if (short.repeated) {
    cpSync(join(root, 'zero'), join(again, 'zero'), { recursive: true });
    clean = (await cut({ ...v, upTo: short.commands.length }, short.commands, { root: again, tool: TOOL }, { until: 0 })).repeated;
  } else {
    const same = await walk({ seed, steps: check === 'I9' ? STEPS : v.step, tool: TOOL, root: again, finishing: check === 'I9' });
    clean = same.found.some((f) => f.check === check);
  }
  return { others, step: v.step, commands: short.commands.length, stopped: short.stopped, repeated: short.repeated, clean };
}

async function all() {
  const work = mkdtempSync(join(tmpdir(), 'ldgr-planted-')), source = readFileSync(TOOL, 'utf8'), began = Date.now(), children = new Set();
  process.on('exit', () => { for (const c of children) c.kill(); });
  const rows = PATCHES.map((p, i) => ({ ...p, i, seeds: [], next: 1, text: planted(source, p), tool: join(work, `slip-${i}.mjs`) })).filter((r) => !arg('only') || r.check === arg('only'));
  if (!rows.length) throw new Error(`no slip for "${arg('only')}": ${[...new Set(PATCHES.map((p) => p.check))].join(' ')}`);
  for (const r of rows) if (r.text) writeFileSync(r.tool, r.text);
  const seed = (r, n) => new Promise((done) => {
    const root = join(work, `slip-${r.i}-seed-${n}`); mkdirSync(root);
    const c = spawn(process.execPath, [import.meta.filename, '--child', root, '--check', r.check, '--seed', String(n), '--tool', r.tool], { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = ''; children.add(Object.assign(c, { row: r, n })); c.stderr.on('data', (d) => { err += d; });
    c.on('close', (code) => {
      children.delete(c);
      const s = code === 0 ? JSON.parse(readFileSync(join(root, 'result.json'), 'utf8')) : { others: [], failed: c.killed ? undefined : err.trim() };
      r.seeds[n - 1] = s;
      // A later seed of a slip just caught has nothing left to say.
      if (tells(s)) for (const other of children) if (other.row === r && other.n > n) other.kill();
      done();
    });
  });
  const tells = (s) => s?.step !== undefined && !s.clean;
  // The first seed of every slip before the second of any, and I9 first, which walks on to the end; none more once a slip is caught.
  const due = () => rows.filter((r) => r.text && r.next <= SEEDS && !r.seeds.some((s) => tells(s) || s?.failed))
    .sort((a, b) => a.next - b.next || (b.check === 'I9') - (a.check === 'I9'))[0];
  await Promise.all(Array.from({ length: AT_ONCE }, async () => { for (let r; (r = due());) await seed(r, r.next++); }));

  console.log('check  the slip                                                         caught  by      steps  cut to');
  let missed = 0; const notes = [];
  for (const r of rows) {
    const at = r.seeds.findIndex(tells), found = r.seeds[at], others = [...new Set(r.seeds.flatMap((s) => s.others))];
    const failed = r.text ? r.seeds.find((s) => s.failed)?.failed : 'could not be planted: dist/ldgr.mjs no longer holds its text; bring sim/planted/patches.mjs up to date';
    const dirty = r.seeds.flatMap((s, n) => (s.clean ? [n + 1] : []));
    if (!found) missed += 1;
    if (failed) notes.push(`${r.check} ${r.slip}: ${failed}`);
    if (dirty.length) notes.push(`${r.check} ${r.slip}: on seed ${dirty.join(', ')} the clean program breaks ${r.check} too, so that seed does not count`);
    if (found && !found.repeated) notes.push(`${r.check} ${r.slip}: not cut, it did not break again from its commands alone`);
    console.log([r.check.padEnd(5), r.slip.padEnd(63), (found ? 'yes' : 'NO').padEnd(6), (found ? r.check : others.join(' ') || '-').padEnd(6),
      String(found ? at * STEPS + found.step : r.seeds.length * STEPS).padStart(5), String(found?.repeated ? `${found.commands}${found.stopped ? '*' : ''}` : '-').padStart(6)].join('  '));
  }
  for (const n of notes) console.log(n);
  if (rows.some((r) => r.seeds.some((s) => s.stopped))) console.log(`* the cutting stopped after ${CUTTING / 1000} s: fewer commands may do`);
  console.log(`${rows.length - missed} of ${rows.length} caught, ${Math.round((Date.now() - began) / 1000)} s`);
  rmSync(work, { recursive: true, force: true });
  return missed ? 1 : 0;
}

const root = arg('child');
if (root) {
  process.on('SIGTERM', () => process.exit(1));
  writeFileSync(join(root, 'result.json'), JSON.stringify(await walked(root, arg('check'), Number(arg('seed')), arg('tool'))));
} else process.exitCode = await all();
