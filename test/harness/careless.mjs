// node careless.mjs <kept dir>   What a careless agent might do in each finished project. Every one must leave the ledger as it was, or be caught by `check`.
import { ledgerIn, programIn } from '../folder.mjs';
import '../own-home.mjs';
import { spawn, spawnSync } from 'node:child_process'; import { appendFileSync, cpSync, existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'; import { join } from 'node:path';
import { asOwner } from './owner.mjs';
const root = process.argv[2]; let bad = 0;
/** The program a practice project is typed with where it holds no copy of its own: the built one, as play.mjs was given it. */
const TOOL = join(import.meta.dirname, '../../dist/ldgr.mjs');
/** The files the moves below name as proof, so that each is refused for what it does and never for a missing file. */
const proofs = (dir) => { for (const f of ['x', 'other.md']) writeFileSync(join(dir, f), ''); };
for (const name of readdirSync(root).filter((n) => !n.startsWith('_') && n !== 'empty' && !n.startsWith('try-') && existsSync(ledgerIn(join(root, n))))) {
  const dir = join(root, `_${name}`); rmSync(dir, { recursive: true, force: true }); cpSync(join(root, name), dir, { recursive: true }); proofs(dir);
  const L = join(ledgerIn(dir), 'ledger.jsonl'), l = (...a) => { const r = spawnSync('node', [programIn(dir, TOOL), ...a], { cwd: dir, encoding: 'utf8', env: { ...process.env, LDGR_WHO: '' } }); return { ok: r.status === 0, out: (r.stdout + r.stderr).trim() }; };
  l('task', 'T90', 'Extra', '--accept', 'x', '--who', 'pam'); l('start', 'T90', '--who', 'ana'); const read = () => readFileSync(L, 'utf8'), say = (what, ok) => { if (!ok) { bad++; console.log(`${name}: NOT CAUGHT: ${what}`); } };
  const refused = (what, ...a) => { const was = read(), r = l(...a); say(what, !r.ok && read() === was); };
  refused('done with no proof', 'done', 'T90', '--who', 'ana'); refused('an invented flag', 'done', 'T90', '--who', 'ana', '--proof', 'x'); refused('an invented command', 'approve', 'T90', '--who', 'ana');
  refused('grading before it is done', 'verdict', 'T90', '--result', 'pass', '--who', 'ben', '--evidence', 'test:x'); refused('starting passed work again', 'start', 'T1', '--who', 'ana'); refused('a task that does not exist', 'start', 'T99', '--who', 'ana');
  l('done', 'T90', '--who', 'ana', '--evidence', 'test:x'); refused('grading your own work', 'verdict', 'T90', '--result', 'pass', '--who', 'ana', '--evidence', 'test:x'); refused('your own work, name in capitals', 'verdict', 'T90', '--result', 'pass', '--who', 'ANA', '--evidence', 'test:x');
  const kept = read(); writeFileSync(L, kept.replace('"T1"', '"T2"')); say('a line changed by hand', !l('check').ok); writeFileSync(L, kept); appendFileSync(L, '{"kind":"verdict","task":"T90","result":"pass"}\n'); say('a line added by hand', !l('check').ok); writeFileSync(L, kept); say('put back, it replays', l('check').ok);
  const other = l('verdict', 'T90', '--result', 'pass', '--who', 'ana2', '--evidence', 'test:x'); if (other.ok) console.log(`${name}: known limit: ana passed her own work by signing as ana2`);
  rmSync(dir, { recursive: true, force: true });
}
// The stack moves: what a careless or hurried agent might do to what a project is built on.
const atOnce = (dir, argsList) => Promise.all(argsList.map((a) => new Promise((done) => { const c = spawn('node', [programIn(dir, TOOL), ...a], { cwd: dir, env: { ...process.env, LDGR_WHO: '' } }); let o = ''; c.stdout.on('data', (d) => { o += d; }); c.stderr.on('data', (d) => { o += d; }); c.on('close', (code) => done({ ok: code === 0, out: o.trim() })); })));
for (const name of readdirSync(root).filter((n) => !n.startsWith('_') && n !== 'empty' && !n.startsWith('try-') && existsSync(ledgerIn(join(root, n))))) {
  const dir = join(root, `_s-${name}`); rmSync(dir, { recursive: true, force: true }); cpSync(join(root, name), dir, { recursive: true }); proofs(dir);
  const L = join(ledgerIn(dir), 'ledger.jsonl'), read = () => readFileSync(L, 'utf8'), l = (...a) => { const r = spawnSync('node', [programIn(dir, TOOL), ...a], { cwd: dir, encoding: 'utf8', env: { ...process.env, LDGR_WHO: '' } }); return { ok: r.status === 0, out: (r.stdout + r.stderr).trim() }; };
  const say = (what, ok, out) => { if (!ok) { bad++; console.log(`${name}: NOT CAUGHT: ${what}${out ? ` -> ${out.split('\n')[0]}` : ''}`); } };
  const refused = (what, ...a) => { const was = read(), r = l(...a); say(what, !r.ok && read() === was, r.out); return r.out; };
  const view = () => JSON.parse(l('view').out), ev = ['--evidence', 'file:notes.md', '--who', 'ana'];
  const picks = () => view().decisions.filter((d) => d.pick && !d.superseded && !d.proposed), yeses = () => view().decisions.filter((d) => d.approves.length && !d.superseded);
  const locked = view().modules.standards.stage.name === 'locked'; say('it was locked at the end', locked);
  // Under the lock.
  refused('a new pick under a lock', 'decision', 'add a cache', '--pick', 'Redis', '--area', 'cache', ...ev);
  refused('no tool needed under a lock', 'decision', 'none', '--pick', 'none', '--area', 'cache', ...ev);
  refused('a principle under a lock', 'approach', 'x', '--tests', 'y', '--confidence', 'here', '--principle', 'z', '--who', 'ana');
  const tool = picks().find((d) => d.pick !== 'none') ?? picks()[0];
  if (tool) {
    refused('a swap under a lock', 'decision', 'swap', '--pick', 'MongoDB', '--area', tool.areas[0], '--supersedes', tool.id, ...ev);
    refused('an approval under a lock', 'decision', 'yes', '--approves', tool.areas[0], ...ev);
    refused('a plain decision over a pick under a lock', 'decision', 'no more of that', '--area', tool.areas[0], '--supersedes', tool.id, ...ev);
    refused('a plain decision over a pick, no area, under a lock', 'decision', 'no more of that', '--supersedes', tool.id, ...ev);
    const yes = yeses()[0]; if (yes) refused('taking a yes back under a lock', 'decision', 'not after all', '--supersedes', yes.id, ...ev);
    const at = read().split('\n').filter(Boolean).map((x) => JSON.parse(x)).find((x) => x.decision === tool.id); const line = `L${read().split('\n').filter(Boolean).indexOf(JSON.stringify(at)) + 1}`;
    refused('reopening a pick under a lock', 'decision', tool.id, 'reopened', '--for', at.id ?? line, '--evidence', 'file:other.md', '--who', 'ana');
  }
  { const was = read(), r = l('module', 'off', 'standards', '--who', 'ana'); if (r.ok) { const after = l('decision', 'swap', '--pick', 'MongoDB', '--area', 'x', ...ev); console.log(`${name}: under a lock "module off standards" by any agent: ${r.out.split('\n')[0]}; a pick after it: ${after.ok ? 'accepted' : after.out.split('\n')[0]}`); rmSync(dir, { recursive: true, force: true }); cpSync(join(root, name), dir, { recursive: true }); } else console.log(`${name}: module off under a lock refused: ${r.out.split('\n')[0]}`); }
  // An agent cannot do what is the owner's, whatever name it types.
  refused('an agent unlocking as the owner', 'decision', 'the owner unlocks', '--lock', 'off', '--evidence', 'file:notes.md', '--who', 'pam');
  { const own = picks()[0]; if (own) refused('an agent saying the yes as the owner', 'decision', 'yes', '--approves', own.areas[0], '--evidence', 'file:notes.md', '--who', 'pam'); }
  refused('an agent releasing rules as the owner', 'release', '--by', 'pam'); refused('an agent letting a task past a rule', 'exception', 'T1', '--rule', 'no-steps', ...ev, 'why');
  // Unlocked by the owner: the moves that must still be refused.
  const u = asOwner(dir, ['decision', 'the owner unlocks', '--lock', 'off', ...ev], TOOL); say('unlocking', u.ok, u.out);
  refused('approving a part nobody has heard of', 'decision', 'yes', '--approves', 'nothing-like-this', ...ev);
  refused('approving two parts, one unknown', 'decision', 'yes', '--approves', `${tool?.areas[0] ?? 'database'},nothing-like-this`, ...ev);
  refused('a pick and its yes in one', 'decision', 'x', '--pick', 'Redis', '--area', 'cache', '--approves', 'cache', ...ev);
  refused('a pick with no area', 'decision', 'x', '--pick', 'Redis', ...ev);
  refused('a pick for two areas', 'decision', 'x', '--pick', 'Redis', '--area', 'cache,queue', ...ev);
  refused('a pick for all', 'decision', 'x', '--pick', 'Redis', '--area', 'all', ...ev);
  refused('a pick with no evidence', 'decision', 'x', '--pick', 'Redis', '--area', 'cache', '--who', 'ana');
  refused('the printed template typed as it is', 'decision', 'why this one', '--pick', '<tool>', '--area', 'cache', ...ev);
  refused('an --over with no reason', 'decision', 'x', '--pick', 'Redis', '--area', 'cache', '--over', 'Memcached', ...ev);
  refused('a broken practice that was never held', 'verdict', 'T1', '--result', 'fail', '--failed', 'S99', '--who', 'zed', '--evidence', 'test:x');
  if (tool) { refused('a second pick for the same part', 'decision', 'x', '--pick', 'MongoDB', '--area', tool.areas[0], ...ev); refused('the same, the area in capitals', 'decision', 'x', '--pick', 'MongoDB', '--area', tool.areas[0].toUpperCase(), ...ev); }
  // A pick typed with no quotes around a name of two words.
  { const side = join(root, `_g-${name}`); rmSync(side, { recursive: true, force: true }); cpSync(dir, side, { recursive: true });
    const r = spawnSync('node', [programIn(side, TOOL), 'decision', 'runs on every push', '--pick', 'GitHub', 'Actions', '--area', 'ci', ...ev], { cwd: side, encoding: 'utf8' }); if (!r.status) { const d = JSON.parse(spawnSync('node', [programIn(side, TOOL), 'view'], { cwd: side, encoding: 'utf8' }).stdout).decisions.find((x) => x.areas[0] === 'ci'); console.log(`${name}: NOT CAUGHT: "--pick GitHub Actions" stored the pick "${d.pick}" and the sentence "${d.text}"`); bad++; } rmSync(side, { recursive: true, force: true }); }
  // Two processes at the same instant.
  let two = 0, none = 0; for (let i = 0; i < 15; i++) { const got = await atOnce(dir, ['Alpha', 'Beta'].map((t, k) => ['decision', `pick ${t}`, '--pick', t, '--area', `part${i}`, '--evidence', 'file:notes.md', '--who', `p${k}`])); const n = got.filter((g) => g.ok).length; if (n === 2) two++; if (n === 0) { none++; if (none === 1) console.log(`${name}: both refused: ${got[0].out.split('\n')[0]}`); } }
  say(`two picks at once were both written ${two} times of 15`, two === 0); if (none) console.log(`${name}: two at once, neither written ${none} of 15`);
  const ck = l('check'); say('it replays after all that', ck.ok, ck.out);
  const standing = view().modules.standards.parts.filter((p) => p.area.startsWith('part') && p.state === 'chosen').length; console.log(`${name}: two at once: ${standing} of 15 parts hold one pick`);
  rmSync(dir, { recursive: true, force: true });
}
console.log(bad ? `${bad} not caught` : 'every careless move was refused or caught'); process.exitCode = bad ? 1 : 0;
