// Every simulation's latest result in one shape, for the Simulations page (dev/sims.js). It reads what the runs kept and changes nothing.
//   { id, title, proves, how, at, name, ok, of, unit, state: 'held' | 'missed' | 'broken' | 'none', misses: [{ what, seen }], usd, seconds }
// A real run also has `route`, what it went through (route.mjs), and `corrected`, where a correction.json stands beside it: a result is never
// rewritten, so what the simulation itself got wrong is said there: { say, checks: [ids that do hold], right: ['T2 grader-3'] }.
// A run writes results.json with `checks: [{ what, ok, seen }]`; older ones, and rung 2 with its map of rows, are read as they were kept.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { ROWS } from './map.mjs';
import { routeOf, ruleOf, saidOf } from './route.mjs';

/** What each simulation is, and what it can prove. `how`: real agents at work, a real model typing, or a script. */
export const SIMS = [
  { id: 'real', title: 'Real agents, start to finish', proves: 'Real agents carry on from ldgr go alone', how: 'Real agents' },
  { id: 'chain', title: 'From nothing to a second wave', proves: 'A cleared agent is told what to do next at every stop', how: 'Script' },
  { id: 'random', title: 'Random plan', proves: 'A plan nobody wrote down breaks no rule', how: 'Script' },
  { id: '8', title: 'Haiku types', proves: 'A small model can follow the screens', how: 'Haiku, one command at a time' },
  { id: '1', title: 'One small bug', proves: 'What LDGR costs when there is nothing to remember', how: 'Script' },
  { id: '2', title: 'Tip page, 18 tasks', proves: 'Every stage, each move checked against what should happen', how: 'Script' },
  { id: '3', title: 'Joining old code', proves: 'Work that exists is recorded, not redone', how: 'Script' },
  { id: '4', title: 'Old and damaged', proves: 'Upgrades, repairs and a month away lose nothing', how: 'Script' },
  { id: '5', title: 'Six at once', proves: 'Many writers at the same time lose nothing', how: 'Script' },
  { id: '6', title: 'A year of work', proves: 'It stays quick and short at 1,000 tasks', how: 'Script' },
  { id: '7', title: 'A bad week', proves: 'Damage, cheating and silence are caught', how: 'Script' },
];
/** Runs made only to feed or try another one. */
const ASIDE = /^(for-8|dry|moments|try)/;
const json = (file) => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return null; } };
const TITLE = Object.fromEntries(ROWS.map((r) => [r[0], r[5]]));
const known = (x) => (Number.isFinite(x) ? x : null);

/** Which simulation a folder holds, and the name its run was given. */
function folder(name) {
  let m = /^real-(\d{4}-\d\d-\d\d)-(.+)$/.exec(name); if (m) return { id: 'real', day: m[1], name: m[2] };
  m = /^chain-(\d{4}-\d\d-\d\d)-(.+)$/.exec(name); if (m) return { id: 'chain', day: m[1], name: m[2] };
  m = /^random-(\d{4}-\d\d-\d\d)-(.+)$/.exec(name); if (m) return { id: 'random', day: m[1], name: m[2] };
  m = /^rung-(\d+)-(\d{4}-\d\d-\d\d)(?:-(.+))?$/.exec(name); if (m) return { id: m[1], day: m[2], name: m[3] ?? '' };
  m = /^(\d{4}-\d\d-\d\d)-(\d{6})-(.+)$/.exec(name); return m ? { id: '2', day: m[1], name: m[3], time: m[2] } : null;
}
/** One run's result, or null where the folder holds none that can be read. */
function read(dir, f) {
  const r = json(join(dir, 'results.json')), moves = f.id === '8' && !r ? json(join(dir, 'moves.json')) : null; if (!r && !moves) return null;
  const base = { at: String(r?.at ?? r?.meta?.started ?? statSync(join(dir, moves ? 'moves.json' : 'results.json')).mtime.toISOString()), usd: known(r?.usd ?? moves?.usd ?? 0), seconds: known(r?.seconds ?? r?.meta?.seconds) };
  if (r?.rung === 'real') {
    if (r.dry) return null;
    const fix = json(join(dir, 'correction.json')), holds = new Set(r.runs.flatMap((x) => (x.checks ?? []).filter((c) => fix?.checks?.includes(c.id)).map((c) => c.what)));
    return { ...base, route: routeOf(dir, r, fix?.right), corrected: fix?.say ?? null, usd: known(r.usdAtMost), ok: r.held, of: r.counted, unit: 'runs', broken: r.broken, state: !r.counted ? 'broken' : r.held === r.counted ? 'held' : 'missed', misses: [...r.checks.filter((c) => !c.ok && r.counted && !holds.has(c.what)), ...r.runs.filter((x) => x.stopped).map((x) => ({ what: `run ${x.n} did not count`, seen: x.stopped }))] };
  }
  if (r?.rung === 'random') {
    const checks = r.checks ?? [], failed = checks.filter((c) => !c.ok); if (!checks.length) return null;
    // Each kept run is a row of its own, so it says which one it is and what broke in it.
    return { ...base, title: `Random plan ${r.seed}`, proves: failed.length ? failed.map(ruleOf).join(', ') : 'Every rule held', route: routeOf(dir, r), ok: checks.length - failed.length, of: checks.length, unit: 'checks', broken: 0, state: failed.length ? 'missed' : 'held', misses: failed.map((c) => ({ what: ruleOf(c), seen: saidOf(c) })) };
  }
  const rows = moves ? moves.done.map((d) => ({ what: `${d.who} was due: ${d.due}`, ok: d.right, seen: `typed: ${d.typed}` })) : r.checks ?? Object.entries(r.results ?? {}).filter(([, x]) => ['passed', 'failed'].includes(x.result)).map(([id, x]) => ({ what: `${id}: ${TITLE[id] ?? 'see sim/map.mjs'}`, ok: x.result === 'passed', seen: x.note }));
  // Rung 1 measures a cost beside its checks; one that is over its mark is a miss like any other.
  const over = f.id === '1' && r.read && r.notes && r.test ? [{ what: 'cheaper to read than plain notes and one test run', ok: r.read < r.notes + r.test, seen: `${r.read} tokens against ${r.notes + r.test}` }] : [];
  const all = [...rows, ...over], ok = all.filter((x) => x.ok).length; if (!all.length) return null;
  const pass = f.id === '8' ? ok / all.length >= 0.9 : ok === all.length;
  return { ...base, ...(f.id === 'chain' ? { route: routeOf(dir, r) } : {}), ok, of: all.length, unit: f.id === '8' ? 'commands' : 'checks', broken: 0, state: pass ? 'held' : 'missed', misses: all.filter((x) => !x.ok).map(({ what, seen }) => ({ what, seen })) };
}
/** A record too damaged to read is left out: it must not stop the page, or the server that answers it. */
const readOr = (dir, f) => { try { return read(dir, f); } catch { return null; } };
/** The latest run of each simulation, in the order of SIMS. Rung 5 is told twice where it also ran on a real disk, which is slower. Every kept
 *  random run is told, the ones that broke first: a batch keeps each failure and one that held. */
export function latest(runs) {
  const found = !existsSync(runs) ? [] : readdirSync(runs).flatMap((name) => { const f = folder(name); if (!f || ASIDE.test(f.name)) return []; const r = readOr(join(runs, name), f); return r ? [{ ...f, folder: name, ...r }] : []; });
  const newest = (list) => list.sort((a, b) => b.at.localeCompare(a.at))[0];
  return SIMS.flatMap((s) => {
    const mine = found.filter((r) => r.id === s.id), disk = mine.filter((r) => /^disk/.test(r.name)), rest = mine.filter((r) => !/^disk/.test(r.name));
    const row = (r, extra = {}) => ({ ...s, ...(r ?? { state: 'none', ok: 0, of: 0, unit: 'runs', broken: 0, misses: [], usd: null, seconds: null, at: null, name: '' }), ...extra });
    if (s.id === 'random' && mine.length) return mine.sort((a, b) => (a.state === 'held') - (b.state === 'held') || b.at.localeCompare(a.at)).map((r) => row(r));
    return [row(newest(rest)), ...(disk.length ? [row(newest(disk), { title: `${s.title}, on a real disk` })] : [])];
  });
}
