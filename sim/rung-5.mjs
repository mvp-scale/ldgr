// Rung 5 of the ladder, order-sync: 80 tasks, 5 waves, 6 agents typing at the same time, two teams whose goals pull apart.
//   node sim/rung-5.mjs [--name <name>] [--ldgr <folder of LDGR>] [--source]
// Built in /dev/shm/ldgr-rung-5, kept in sim/runs/rung-5-<date>[-<name>]/. Exits 1 when a check fails. Run it on a quiet machine: it times waits.
//
// What should happen, written before the first run:
//   D4  the second goal is met with the first one's words and the question whether both can hold
//   L3  the first task both goals judge shows both in its brief; its worker asks the owner, takes other work, and the answer comes back to them
//   L4  about 2,000 commands by six agents at once: no line lost or double, no task held by two, the slowest write under a second
//   Work that needs work four deep never starts early. A decision reversed twice is marked in the brief of whoever holds the work.
//   Two waves are done by a team, three solo, and a brief sets the two side by side.
import { spawn } from 'node:child_process';

import { BIN, PASS, linesOf, parseGo, tok } from './lib.mjs';
import { rung } from './rung.mjs';

const R = rung(5, 'order-sync'), { DIR, put, init, check, type, look, holds, end } = R;
const owner = (...a) => { const r = look(a, DIR, { type: a[0] === 'key' ? [PASS, PASS] : [PASS] }); if (!r.ok) throw new Error(`the owner was refused: ${a.join(' ')}\n${r.out}`); return r.out; };
const EV = ['--evidence', 'test:t.mjs'], NOTE = ['--evidence', 'file:notes.md'];

init(); put('t.mjs', ''); put('notes.md', 'Two shops, one list of orders\n');
owner('key'); owner('module', 'on', 'patterns'); owner('release', 'v1.1', '--by', 'pam');
type('pam', ['standards', '--start', 'base', '--who', 'pam']);
type('pam', ['goal', 'Both shops show the same orders at every moment', '--measure', 'orders that differ', '--target', '0 of 1000', '--who', 'pam']);
const second = type('rae', ['goal', 'An order page never waits for the other shop', '--measure', 'pages that waited', '--target', '0 of 1000', '--who', 'rae']);
check('D4: the second goal is met with the first one\'s words, and asked about', /the same orders at every moment/.test(second) && /both hold\?/.test(second), second.replaceAll('\n', ' ').slice(0, 300));

// ---------------------------------------------------------------- 80 tasks: 5 waves, each 4 chains of 4
const WAVES = ['Read both shops', 'Merge orders', 'Show orders', 'Cancel and refund', 'Report'], needs = {}, waveOf = {};
WAVES.forEach((title, w) => {
  type('pam', ['wave', `W${w + 1}`, '--title', title, '--goal', `${title}, the same in both shops`, '--moves', w % 2 ? 'G2' : 'G1', '--who', 'pam']);
  for (let i = 0; i < 16; i++) { const n = w * 16 + i + 1, id = `T${n}`, need = i % 4 ? `T${n - 1}` : null; if (need) needs[id] = need; waveOf[id] = w + 1;
    type('pam', ['task', id, `${title} ${i + 1}`, '--accept', `case ${n} gives the same answer twice`, '--step', 'build it', '--step', 'try both shops', '--step', 'prove it', '--wave', `W${w + 1}`, ...(need ? ['--needs', need] : []), ...(n === 33 ? ['--moves', 'G1,G2'] : []), '--who', 'pam']); }
});
const early = look(['start', 'T4', '--who', 'ana']); check('work four deep cannot start early', !early.ok && /needs-unmet/.test(early.out), early.out.split('\n')[0]);

// ---------------------------------------------------------------- the clash, at the first task both goals judge
const b33 = type('ana', ['brief', 'T33']).replace(/\s+/g, ' ');
check('L3: the first task both goals judge shows both in its brief', /the same orders at every moment/.test(b33) && /never waits for the other shop/.test(b33), 'T33');
type('ana', ['start', 'T33', '--who', 'ana']);
type('ana', ['block', 'T33', 'G1 wants both shops asked first, G2 wants no waiting: which one stands?', '--type', 'decision', '--who', 'ana']);
const lead = look(['go']).out; check('L3: the lead sees the clash under what needs the owner', /Needs the owner\n[^]*T33[^]*which one stands/.test(lead), lead.split('\n').find((l) => /T33/.test(l))?.trim());
check('L3: ana is offered other work meanwhile', parseGo(type('ana', ['go', '--who', 'ana'])).some((x) => /brief T(?!33)\d+/.test(x.cmd)));
owner('answer', 'T33', 'G2 stands: show at once, and mark an order the other shop has not confirmed', '--who', 'owner');
owner('goal', 'Both shops show the same orders within a minute', '--measure', 'orders that differ after a minute', '--target', '0 of 1000', '--supersedes', 'G1', ...NOTE);
const after = type('ana', ['go', '--who', 'ana']); check('L3: the answer comes back to ana first', /T33 is answered[^\n]*you go|T33 is answered/.test(after), after.split('\n').find((l) => /T33/.test(l))?.trim());
const again = type('ana', ['brief', 'T33']).replace(/\s+/g, ' '); check('L3: the brief has the answer, the new goal, and says it is new', /G2 stands/.test(again) && /within a minute New since the start, in place of G1/.test(again) && !/at every moment/.test(again));
type('ana', ['start', 'T33', '--who', 'ana']); for (const s of ['1', '2', '3']) type('ana', ['step', 'T33', s, '--who', 'ana']); type('ana', ['done', 'T33', '--who', 'ana', ...EV]); type('ben', ['verdict', 'T33', '--result', 'pass', '--who', 'ben', ...EV]);

// ---------------------------------------------------------------- a decision reversed twice under work in hand
const D = (text, over) => /^(D\d+)/.exec(type('pam', ['decision', text, '--area', 'all', ...(over ? ['--supersedes', over] : []), ...NOTE, '--who', 'pam']))[1];
const d1 = D('The newest clock time wins'); type('cy', ['start', 'T5', '--who', 'cy']); const d2 = D('The highest version wins; clocks disagree', d1), d3 = D('The newest clock time wins again; versions restart', d2);
const b5 = type('cy', ['brief', 'T5']).replace(/\s+/g, ' '); check('a decision reversed twice: the brief of the work in hand shows the last alone, marked new', new RegExp(`${d3} The newest clock time wins again; versions restart New since the start`).test(b5) && !/highest version/.test(b5), d3);

// ---------------------------------------------------------------- six agents at once
const load = []; let refused = {}, read = 0;
const free = (id, a) => new Promise((done) => { const at = performance.now(), c = spawn('node', [BIN(DIR), ...a], { cwd: DIR, env: { ...process.env, LDGR_WHO: '', NODE_OPTIONS: '' } }); let out = ''; c.stdout.on('data', (d) => { out += d; }); c.stderr.on('data', (d) => { out += d; });
  c.on('close', (code) => { const ms = performance.now() - at; load.push({ id, verb: a[0], ms, ok: code === 0 }); read += tok(out); if (code) { const rule = /refused: ([\w-]+)/.exec(out)?.[1] ?? out.slice(0, 80); refused[rule] = (refused[rule] ?? 0) + 1; } done({ ok: code === 0, out }); }); });
const TEAMS = { 2: 'pod', 4: 'pod' }, stuck = [];
async function agent(id, first) {
  let idle = 0;
  for (let turn = 0; turn < 400; turn++) {
    const g = (await free(id, ['go', '--who', id])).out, own = turn === 0 && first ? first : /ldgr done (T\d+)/.exec(g)?.[1], grade = !own && /ldgr verdict (T\d+)/.exec(g)?.[1], take = !own && !grade && /You take (T\d+)(?: over from \w+)?: /.exec(g)?.[1];
    const close = !own && !grade && !take && /ldgr ceremony --closes (W\d+)/.exec(g)?.[1];
    if (grade) { await free(id, ['brief', grade]); await free(id, ['verdict', grade, '--result', 'pass', '--who', id, ...EV]); idle = 0; continue; }
    const t = own ?? take;
    if (t) {
      await free(id, ['brief', t]);
      const team = TEAMS[waveOf[t]]; if (!own && !(await free(id, ['start', t, '--who', id, ...(team ? ['--team', team] : [])])).ok) continue;      // another was quicker: ask again
      for (let s = 1; s <= 3; s++) { for (const n of [1, 2, 3, 4, 5]) await free(id, ['note', t, `${id} tried case ${turn}.${s}.${n} in both shops`, '--who', id]); await free(id, ['step', t, String(s), '--who', id]); }
      await free(id, ['done', t, '--who', id, ...EV]); idle = 0; continue;
    }
    if (close) { await free(id, ['ceremony', '--closes', close, '--who', id, `what ${close} taught`]); idle = 0; continue; }
    if (linesOf(DIR).filter((l) => l.kind === 'verdict' && l.result === 'pass').length >= 80) return;
    if (++idle > 60) { stuck.push(`${id}: ${g.replaceAll('\n', ' / ').slice(0, 200)}`); return; }
    await new Promise((r) => setTimeout(r, 60));
  }
}
const t0 = performance.now(); await Promise.all(['ana', 'ben', 'cy', 'dee', 'eli', 'fay'].map((id) => agent(id, id === 'cy' ? 'T5' : null))); const took = performance.now() - t0;

const ls = linesOf(DIR), wrote = load.filter((c) => c.ok && !['go', 'brief'].includes(c.verb)), slow = [...load].sort((a, b) => b.ms - a.ms)[0], mid = load.map((c) => c.ms).sort((a, b) => a - b)[load.length >> 1];
const count = (k) => ls.filter((l) => l.kind === k).length, noted = ls.filter((l) => l.kind === 'note').map((l) => l.text);
check('L4: at least 2,000 commands at once', load.length >= 2000, `${load.length} in ${Math.round(took / 1000)} s`);
check('L4: every accepted line is there once', new Set(ls.map((l) => l.id)).size === ls.length && noted.length === wrote.filter((c) => c.verb === 'note').length && new Set(noted).size === noted.length, `${noted.length} notes of ${wrote.filter((c) => c.verb === 'note').length} accepted, ${ls.length} lines`);
check('L4: no task was started, finished or passed twice', ['start', 'done', 'verdict'].every((k) => { const of = ls.filter((l) => l.kind === k && l.task !== 'T33').map((l) => l.task); return new Set(of).size === of.length; }), `${count('start')} starts, ${count('done')} finishes, ${count('verdict')} grades`);
check('L4: the slowest command under a second', slow.ms < 1000, `${slow.verb} ${Math.round(slow.ms)} ms; middle ${Math.round(mid)} ms`);
check('only races were refused', Object.keys(refused).every((r) => ['not-owner', 'bad-transition', 'self-verdict', 'wave-not-complete'].includes(r)), JSON.stringify(refused));
check('nobody was left without a move', !stuck.length, stuck.join(' | '));
const started = {}, passed = {}; ls.forEach((l, i) => { if (l.kind === 'start') started[l.task] ??= i; if (l.kind === 'verdict') passed[l.task] = i; });
check('nothing started before what it needs had passed', Object.entries(needs).every(([t, n]) => started[t] > passed[n]), `${Object.keys(needs).length} needs, four deep`);
type('pam', ['task', 'T81', 'One more', '--accept', 'ok', '--who', 'pam']);
const side = /team +pod.*/.exec(look(['brief', 'T81', '--team', 'pod']).out)?.[0]; check('the team and solo stand side by side', /pod.*of \d+ passed first time.*solo \d+ of \d+/.test(side ?? ''), side);
const { v } = holds({ owned: true });
check('all 80 passed', v.tasks.filter((t) => t.status === 'passed').length === 80, `${v.tasks.filter((t) => t.status === 'passed').length} of 80`);
end(`**Six agents at once typed ${load.length} commands in ${Math.round(took / 1000)} s: middle ${Math.round(mid)} ms, slowest ${Math.round(slow.ms)} ms.** ${Math.round(read / 80)} tokens read for each task, notes and steps in.`, [], { load: { commands: load.length, mid: Math.round(mid), slowest: Math.round(slow.ms), refused }, read });
