// Rung 4 of the ladder, old-shop: begun on a build from before 2.0.0, upgraded twice, damaged three ways, repaired, left for a month.
//   node sim/rung-4.mjs [--name <name>] [--ldgr <folder of LDGR>] [--source]
// Built in /dev/shm/ldgr-rung-4, kept in sim/runs/rung-4-<date>[-<name>]/. Exits 1 when a check fails.
//
// What should happen, written before the first run:
//   Each upgrade leaves every task, decision and count as it was, and work in hand stays in hand.
//   L9  a write cut off half way: every command refuses and names one command that repairs it; after it, and the upgrade, no whole line is lost
//   A6  a word changed in the middle is refused, and only version control puts it back; a lost head pin is put back by the command named
//   A month later an agent with no memory is offered the work that was left in hand, and all 20 tasks finish.
import { ledgerIn } from '../test/folder.mjs';
import { appendFileSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { KIT, TOOL, exec, tok } from './lib.mjs';
import { rung } from './rung.mjs';

const R = rung(4, 'old-shop'), { DIR, put, init, check, who, type, follow, arrive, look, run, holds, read, calls, end } = R;
// Asked each time: the last upgrade moves the folder from .ledger/ to .ldgr/.
const ledger = () => join(ledgerIn(DIR), 'ledger.jsonl'), bytes = () => readFileSync(ledger(), 'utf8');
/** An older project moves only onto an installed program, so the owner of this one has installed it, into a home of the rung's own. */
const OWNER = { LDGR_HOME: `${DIR}-home` };
const git = (...a) => { const r = spawnSync('git', ['-c', 'user.name=shop', '-c', 'user.email=shop@example.com', ...a], { cwd: DIR, encoding: 'utf8' }); if (r.status) throw new Error(r.stderr); return r.stdout; };
/** A build taken from this repo's history, as one file. */
const build = (ref) => { const r = spawnSync('git', ['-C', KIT, 'show', `${ref}:dist/ldgr.mjs`], { encoding: 'utf8', maxBuffer: 1e8 }); if (r.status) throw new Error(`no build at ${ref}`); const at = `/dev/shm/ldgr-build-${ref}.mjs`; writeFileSync(at, r.stdout); return at; };
const shape = () => { const v = JSON.parse(look(['view']).stdout); return JSON.stringify([v.tasks.map((t) => [t.id, t.title, t.attempts, t.acceptance, t.verdict]), v.decisions.map((d) => [d.id, d.text]), v.waves.map((w) => [w.id, w.title])]); };
/** The owner runs upgrade, and does what it says: each part it offers for a project like this is switched on. */
const upgrade = (tool, name) => { const was = shape(), r = exec(tool, ['upgrade', '--project', DIR], { cwd: DIR, env: OWNER }), same = shape() === was; for (const [, id] of r.out.matchAll(/ldgr module on (\w+)/g)) if (!['patterns', 'tryout'].includes(id)) look(['module', 'on', id, '--who', 'pam']); const c = look(['check']); check(`upgrade to ${name}: every task, decision and wave as it was`, r.ok && c.ok && same, `${r.out.split('\n')[0]}; ${c.out.split('\n')[0]}`); };

// ---------------------------------------------------------------- the work: 20 small parts of a shop
const EV = { 'test:<file>': 'test:shop.test.mjs' }, PROOF = ['--evidence', 'test:shop.test.mjs'];
const pass = (id, by, grader) => { type(by, ['start', id, '--who', by]); type(by, ['done', id, '--who', by, ...PROOF]); type(grader, ['verdict', id, '--result', 'pass', '--who', grader, ...PROOF]); };
const T = (n) => `T${n}`;

init(build('5f73e86'));
put('shop.mjs', 'export const keep = (all, o) => { all.push(o); return all.length; };\n');
put('shop.test.mjs', "import assert from 'node:assert/strict'; import { keep } from './shop.mjs';\nassert.equal(keep([], 1), 1);\n"); put('notes.md', 'Orders are kept in Postgres\n');
for (let i = 1; i <= 12; i++) type('pam', ['task', T(i), `Part ${i} of the shop`, '--accept', `order ${i} is read back`, '--who', 'pam', ...(i === 12 ? ['--needs', 'T11'] : [])]);
type('pam', ['decision', 'Orders are kept in Postgres', '--who', 'pam', '--evidence', 'file:notes.md']);
for (let i = 1; i <= 4; i++) pass(T(i), 'ana', 'ben');
type('cy', ['start', 'T5', '--who', 'cy']);
git('init', '-q'); git('add', '-A'); git('commit', '-qm', 'the shop so far');

upgrade(build('v2.0.0'), '2.0.0');
for (let i = 6; i <= 8; i++) pass(T(i), 'ben', 'ana');
git('add', '-A'); git('commit', '-qm', 'on 2.0.0');

// ---------------------------------------------------------------- 1. the power goes in the middle of a write, on 2.0.0
if (!exec(TOOL, ['install'], { cwd: DIR, env: OWNER }).ok) throw new Error('the install failed');
const whole = bytes(); appendFileSync(ledger(), '{"id":"L99","kind":"note","who":"cy","task":"T5","text":"the tab');
const stuck = look(['go', '--who', 'cy']); check('a cut-off write is refused by the older build', !stuck.ok, stuck.out.split('\n')[0]);
const up = exec(TOOL, ['upgrade', '--project', DIR], { cwd: DIR, env: OWNER }), fix = /fix: .*: node (\S+) (pin-head) --project (\S+)$/m.exec(up.out);
check('L9: upgrade refuses, and names the one command that repairs it', !up.ok && fix, up.out.replaceAll('\n', ' '));
if (fix) { const m = exec(fix[1], [fix[2], '--project', fix[3]], { cwd: DIR }); check('L9: that command repairs it, and no whole line is lost', m.ok && bytes() === whole && look(['check']).ok, m.out); } else writeFileSync(ledger(), whole);
upgrade(TOOL, 'this LDGR');

// ---------------------------------------------------------------- 2. a word changed in the middle; 3. the head pin lost
const good = bytes(); writeFileSync(ledger(), good.replace('order 3 is read back', 'order 3 is not read back'));
const forged = look(['go']); check('A6: a word changed in the middle is refused, and version control is named', !forged.ok && /version control/.test(forged.out) && !look(['pin-head']).ok, forged.out.replaceAll('\n', ' '));
writeFileSync(ledger(), good); check('A6: with the file put back all is well', look(['check']).ok);
const PIN = `${ledger()}.head`, pin = readFileSync(PIN, 'utf8'); rmSync(join(ledgerIn(DIR), 'ledger.jsonl.head'));
const lost = look(['go']), back = look(['pin-head', '--adopt']); check('A6: a lost head pin is put back by the command the refusal names', !lost.ok && /pin-head --adopt/.test(lost.out) && back.ok && readFileSync(PIN, 'utf8') === pin && look(['check']).ok, back.out);

// ---------------------------------------------------------------- the work goes on, then stops for a month with T5 still in hand
for (let i = 13; i <= 20; i++) type('pam', ['task', `Part ${i} of the shop`, '--accept', `order ${i} is read back`, '--who', 'pam']);
pass('T9', 'ana', 'ben'); type('cy', ['note', 'T5', 'the table is made, reading back is next', '--who', 'cy']);
R.clock = 31 * 864e5;
arrive('dee', 'a month later', /brief T5/);
const g = type('dee', ['go', '--who', 'dee']); check('a month later: the lead sees who left T5', /T5/.test(look(['go']).out), look(['go']).out.split('\n').find((l) => /T5/.test(l))?.trim());
void g;
for (let turn = 0; turn < 60; turn++) {
  const id = turn % 2 ? 'eli' : 'dee'; who(id, true);
  const s = type(id, ['go', '--who', id]);
  if (/ldgr verdict T\d+/.test(s)) { const t = /ldgr verdict (T\d+)/.exec(s)[1], b = type(id, ['brief', t]); if (!run(['shop.test.mjs']).ok) throw new Error('the shop test fails'); follow(id, b, 'verdict', { 'pass|fail': 'pass', ...EV }); continue; }
  const m = /You take (T\d+)(?: over from \w+)?: ldgr brief/.exec(s); if (!m) break;
  if (turn === 0) check('a month later: what was left in hand is taken up first', m[1] === 'T5', m[0]);
  const b = type(id, ['brief', m[1], '--who', id]); if (m[1] === 'T5') check('its brief has the note that was left', /reading back is next/.test(b.replace(/\s+/g, ' ')));
  follow(id, follow(id, b, 'start'), 'done', EV);
}
const { v } = holds();
check('all 20 passed', v.tasks.length === 20 && v.tasks.every((t) => t.status === 'passed'), `${v.tasks.filter((t) => t.status === 'passed').length} of ${v.tasks.length}`);
const late = calls.filter((c) => c.verb === 'go' && ['dee', 'eli'].includes(c.who)).map((c) => tok(c.out)).sort((a, b) => a - b);
end(`**Three builds, three kinds of damage and a month's pause: ${v.tasks.length} tasks, ${Math.round(read() / 20)} tokens read for each.** After the pause go takes ${late[late.length >> 1]} tokens, at most ${late.at(-1)}.`, [], { read: read() });
