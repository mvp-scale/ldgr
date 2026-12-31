// The odds of the walk (sim/random.mjs) rebuilt from real use, and how far the walk and the chain are from it (sim/RANDOM.md).
//   node sim/odds.mjs [--json] [--project <repo>] [--transcripts <folder>] [--walk none|<folder of kept walks>] [--seeds 4] [--steps 200]
// Real use is read from: this project's own transcripts and no other folder, its ledger, and the kept real runs (sim/runs/real-*). A command
// is real where it was typed in the project's own folder, with the person's home; all else was testing LDGR and is left out. No text of a
// transcript is printed: only counts and ldgr's own verbs. --json prints the odds in the shape of ODDS; where real use has fewer than 30
// calls behind a number, today's stays.
import '../test/own-home.mjs';
import { ledgerIn } from '../test/folder.mjs';
import { existsSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { STOPS } from '../console/callmap.js';
import { ODDS, printed, readerOf, walk } from './random.mjs';
import { callOf } from './route.mjs';
import { callsIn, commandsIn } from './typed.mjs';

export const FEW = 30;
const KIT = join(import.meta.dirname, '..');

// ---------------------------------------------------------------- which calls are real use

/** Folders of the repo that are projects of their own, made to try LDGR in. */
const TRIED_IN = /^(?:\.\.|examples|tmp|_remove_at_restart|node_modules|sim\/(?:runs|work[\w-]*))(?:\/|$)/;
/** Real: typed where the repo's own ledger is found, with the person's home, by a program that is not a copy built to be tried. */
export function isReal(c, repo) {
  if (c.away || !c.dir || /^(?:\/tmp\/|\/dev\/shm\/|\$(?!\{?HOME\b))/.test(c.program)) return false;
  if (/(?:\/tmp\/|\/dev\/shm\/)/.test(c.said ?? '')) return false;
  return !TRIED_IN.test(relative(repo, c.dir));
}
const jsonl = (file, keep) => readFileSync(file, 'utf8').split('\n').flatMap((l) => { try { return keep(l) ? [JSON.parse(l)] : []; } catch { return []; } });
const filesIn = (dir) => (existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? filesIn(join(dir, e.name)) : e.name.endsWith('.jsonl') && e.name !== 'journal.jsonl' ? [join(dir, e.name)] : [])) : []);
const textOf = (l) => (typeof l?.message?.content === 'string' ? l.message.content : (l?.message?.content ?? []).map((p) => p.text ?? '').join('\n'));
/** One session for each transcript in the folder: a subagent's is an agent's, any other the captain's. `brief` is what it was first told. */
export function sessionsIn(folder) {
  return filesIn(folder).map((file) => {
    const lines = jsonl(file, (l) => l.includes('"tool_use"') || l.includes('"tool_result"') || l.includes('"type":"user"'));
    const role = relative(folder, file).split('/').includes('subagents') ? 'agent' : 'captain';
    return { role, brief: role === 'agent' ? textOf(lines.find((l) => l.type === 'user')) : '', calls: callsIn(lines) };
  }).filter((s) => s.calls.length);
}
/** The kept runs of real agents told only their name and to type ldgr go. A rehearsal has no real agent; a run of before answers were kept
 *  has no full list, and is named as not read. */
export function keptRuns(runs) {
  const alone = [], unread = [];
  for (const name of existsSync(runs) ? readdirSync(runs).filter((d) => d.startsWith('real-')) : []) {
    const read = (f) => { try { return JSON.parse(readFileSync(join(runs, name, f), 'utf8')); } catch { return null; } };
    const result = read('results.json'), typed = read('typed.json');
    if (!result || result.dry) continue;
    if (!typed) { unread.push(name); continue; }
    for (const [i, list] of typed.entries()) alone.push({ role: 'alone', brief: '', calls: list.map((c, j) => ({ ...c, args: commandsIn(c.command)[0]?.args ?? [c.verb], use: `${name} ${i} ${j}`, out: null })) });
  }
  return { alone, unread };
}
/** In a line that ran other programs too, the answer may be theirs: a refusal there is not counted for a command that only reads, nor one
 *  about a folder with no ledger, which is what a script's own tries print. A misspelling is the command's own. */
const theirs = (c) => c.mixed && !/unknown verb|takes no|needs a value|does not take/.test(c.said ?? '') && (READS.has(c.verb) || /holds no ledger|no \.\w+\/ here|ledger's folder/.test(c.said ?? ''));
/** The commands of the sessions, cut into the real ones and the others. */
export function sorted(sessions, repo) {
  const own = (c) => (c.refused && theirs(c) ? { ...c, refused: false, said: '' } : c);
  const real = sessions.map((s) => ({ ...s, calls: s.calls.filter((c) => s.role === 'alone' || isReal(c, repo)).map(own) })).filter((s) => s.calls.length);
  const count = (list) => list.reduce((n, s) => n + s.calls.length, 0);
  return { real, testing: count(sessions) - count(real) };
}
const WRITES = ['task', 'start', 'step', 'done', 'verdict', 'note', 'cost', 'postmortem', 'lesson', 'drop', 'ceremony'];
/** How far the sorting is to be trusted: of the commands that were taken and leave a line, typed since the ledger's first, how many of each
 *  kind have their line in it (same kind, name and task, within four minutes). */
export function checkSort(sessions, repo, ledger) {
  const lines = ledger.split('\n').filter(Boolean).map((l) => JSON.parse(l)), used = new Set(), out = { real: [0, 0], testing: [0, 0] };
  const calls = sessions.flatMap((s) => s.calls).filter((c) => c.at && c.at >= lines[0]?.ts && !c.refused && WRITES.includes(c.verb) && !c.args.includes('--help')).sort((a, b) => a.at.localeCompare(b.at));
  for (const c of calls) {
    const who = c.args[c.args.indexOf('--who') + 1], late = (l) => Date.parse(l.ts) - Date.parse(c.at);
    const line = lines.find((l) => !used.has(l) && l.kind === c.verb && (!c.args.includes('--who') || l.who === who) && (!c.task || l.task === c.task) && late(l) > -5000 && late(l) < 240000);
    if (line) used.add(line);
    const side = out[isReal(c, repo) ? 'real' : 'testing']; side[0] += line ? 1 : 0; side[1] += 1;
  }
  return out;
}

// ---------------------------------------------------------------- what the real calls say

const READS = new Set(['go', 'brief', 'ready', 'lessons', 'rules', 'view', 'check', 'help', '--help', '--version']);
export const stationOf = (c) => { const id = callOf(`${c.command} `); return Object.hasOwn(STOPS, id) && !c.args.includes('--help') ? id : null; };
const isHelp = (c) => /^(?:-h|--help|--version|help)$/.test(c.verb) || c.args.includes('--help');
const taskOf = (p) => p.words.find((w) => /^[TBW]\d+$/.test(w.t))?.t;
/** Whether one of these printed lines is this command: the same verb, and the same task where both name one. */
const offers = (lines, c) => lines.some((p) => p.words[0].t === c.verb && (!taskOf(p) || !c.task || taskOf(p) === c.task));
/** Whether the walk would call this a wrong turn, and of which kind. */
const SAID = [
  ['typo', /does not take|needs a value|unknown verb|takes no/], ['long', /too-long|characters, limit/], ['self', /self-verdict|own work|cannot grade/], ['bare', /no-evidence|proof-missing|needs evidence/],
  ['other', /not-owner|not yours|\bhas [TB]\d+|held by/], ['missing', /unknown-(?:task|need|wave|goal)|duplicate-|no (?:task|wave|goal|step) /], ['owner', /needs the owner/],
];
const VERBS = { start: 'start', step: 'step', note: 'note', brief: 'brief', block: 'block', drop: 'drop', answer: 'answer', postmortem: 'why', cost: 'cost' };
export function kindOf(c, { off = false, again = false } = {}) {
  if (c.refused) {
    const said = SAID.find(([, mark]) => mark.test(c.said ?? ''))?.[0];
    if (said) return said;
  }
  if (again) return 'again';
  if (c.refused) return c.verb === 'verdict' && c.args.includes('fail') ? 'fail' : VERBS[c.verb] ?? 'refused, else';
  return off ? 'station' : null;
}
const groupsOf = (calls) => calls.reduce((all, c) => { if (all.at(-1)?.[0].use === c.use) all.at(-1).push(c); else all.push([c]); return all; }, []);
const tallied = () => ({ n: 0, k: 0, un: 0, uk: 0, handed: 0 });
/** One draw seen once: did it go that way, and was the command in the agent's brief. */
function seen(into, role, yes, handed) {
  for (const key of [role, 'all']) { const t = (into[key] ??= tallied()); t.n += 1; t.k += yes ? 1 : 0; t.handed += handed ? 1 : 0; if (!handed && role !== 'captain' && key === 'all') { t.un += 1; t.uk += yes ? 1 : 0; } }
}
const handedIn = (brief, c) => new RegExp(`\\bldgr(?:\\.mjs["']?)? ${c.verb.replace(/[^\w-]/g, '')}\\b`).test(brief);
/** A command's part in the draws that need the screens: what was on them before its line was typed. */
function drawn(out, s, c, shown, previous) {
  const handed = handedIn(s.brief, c), station = stationOf(c), eligible = s.role !== 'alone' && shown.length && station && !['go', 'cost'].includes(c.verb);
  const off = eligible ? !offers(shown, c) : false;
  if (eligible) seen(out.follow, s.role, !off, handed);
  // Offered as the walk counts it: only the lines meant for whoever reads them.
  if (s.role !== 'alone' && shown.length) for (const id of new Set(shown.filter((p) => readerOf(p) === 'agent').map((p) => callOf(`ldgr ${p.words.map((w) => w.t).join(' ')} `)))) if (Object.hasOwn(STOPS, id)) { const t = (out.offered[id] ??= { n: 0, k: 0 }); t.n += 1; t.k += station === id ? 1 : 0; }
  const kind = isHelp(c) ? null : kindOf(c, { off, again: previous?.command === c.command && !READS.has(c.verb) });
  if (kind) { seen((out.wrong[kind] ??= {}), s.role, true, handed); seen(out.turns, s.role, true, handed); }
  if (isHelp(c)) return;
  seen(out.refused, s.role, c.refused, handed);
  if (c.refused) out.why.push([kindOf(c), c.verb]);
  if (station) { seen((out.typed[station] ??= {}), s.role, true, handed); seen(out.stations, s.role, true, handed); } else out.off[c.verb] = (out.off[c.verb] ?? 0) + 1;
}
/** The draws that look at what came next: the brief after go, and going on from an answer's own lines. */
function next(out, s, group, lines, after) {
  const last = group.at(-1);
  if (s.role === 'alone' || last.refused || !lines.length) return;
  if (last.verb === 'go' && lines.some((p) => p.words[0].t === 'brief')) seen(out.brief, s.role, after?.verb === 'brief', after ? handedIn(s.brief, after) : false);
  if (!READS.has(last.verb) && last.verb !== 'cost') seen(out.stays, s.role, Boolean(after) && after.verb !== 'go' && offers(lines, after), after ? handedIn(s.brief, after) : false);
}
/** All the draws of all the real sessions. */
export function measure(sessions) {
  const out = { follow: {}, brief: {}, stays: {}, turns: {}, refused: {}, stations: {}, typed: {}, wrong: {}, offered: {}, off: {}, why: [] };
  for (const s of sessions) {
    let screens = [], previous = null;
    const groups = groupsOf(s.calls);
    groups.forEach((group, i) => {
      for (const c of group) { drawn(out, s, c, screens, previous); previous = c; }
      const lines = group[0].out ? printed(group[0].out) : [];
      screens = group.some((c) => c.verb === 'go') ? lines : [...lines, ...screens];
      next(out, s, group, lines, groups.slice(i + 1).flat().find((c) => c.verb !== 'cost'));
    });
  }
  return out;
}

/** What the ledger alone says: grades that fail, and what is written for each hand-in. */
export function ledgerOdds(text) {
  const lines = text.split('\n').filter(Boolean).map((l) => JSON.parse(l)), of = (kind) => lines.filter((l) => l.kind === kind);
  const paid = lines.flatMap((l, i) => {
    if (l.kind !== 'done') return [];
    const from = lines.findLastIndex((x, j) => j < i && x.kind === 'start' && x.task === l.task), to = lines.findIndex((x, j) => j > i && x.kind === 'start' && x.task === l.task);
    return [lines.slice(Math.max(0, from), to < 0 ? lines.length : to).some((x) => x.task === l.task && (x.kind === 'cost' || typeof x.usd === 'number'))];
  });
  const warned = {};
  for (const l of of('warning')) warned[l.rule] = (warned[l.rule] ?? 0) + 1;
  return { fail: { k: of('verdict').filter((l) => l.result === 'fail').length, n: of('verdict').length }, cost: { k: paid.filter(Boolean).length, n: paid.length },
    per: Object.fromEntries(['step', 'note', 'postmortem'].map((k) => [k, { k: of(k).length, n: of('done').length }])), warned: Object.entries(warned).sort((a, b) => b[1] - a[1]) };
}

// ---------------------------------------------------------------- the simulations, told the same way

/** What a simulation's agents and lead typed: the owner types at a terminal no transcript holds, and the setup is the script's. */
export const typedBy = (sessions) => sessions.filter((s) => s.who !== 'owner' && s.who !== 'setup').flatMap((s) => s.typed).map((c) => ({ ...c, args: commandsIn(c.command)[0]?.args ?? [c.verb] }));
export function summed(calls) {
  const stations = {}, taken = {};
  for (const c of calls) { const id = stationOf(c); if (id) stations[id] = (stations[id] ?? 0) + 1; if (!c.refused) taken[c.verb] = (taken[c.verb] ?? 0) + 1; }
  return { n: calls.length, refused: calls.filter((c) => c.refused).length, stations, taken };
}
/** By share of stations typed: 0 the same, 100 with nothing in common; null where one of the two typed none. */
export function drift(a, b) {
  const total = (x) => Object.values(x).reduce((n, v) => n + v, 0), [ta, tb] = [total(a), total(b)];
  if (!ta || !tb) return null;
  return Math.round(50 * Object.keys({ ...a, ...b }).reduce((n, id) => n + Math.abs((a[id] ?? 0) / ta - (b[id] ?? 0) / tb), 0));
}
const newest = (runs, kind) => (existsSync(runs) ? readdirSync(runs).filter((d) => d.startsWith(`${kind}-`)) : []).flatMap((d) => { try { return [JSON.parse(readFileSync(join(runs, d, 'results.json'), 'utf8'))]; } catch { return []; } }).sort((a, b) => String(a.at).localeCompare(String(b.at)));
/** What the walk types today: a few short walks made here, or the kept ones named. */
async function walked(from, seeds, steps) {
  if (from === 'none') return null;
  if (from) return summed(typedBy(newest(from, 'random').flatMap((r) => r.runs.flatMap((x) => x.sessions))));
  const runs = await Promise.all(Array.from({ length: seeds }, (_, i) => walk({ seed: i + 1, steps, finishing: false })));
  for (const r of runs) rmSync(r.root, { recursive: true, force: true });
  return summed(typedBy(runs.flatMap((r) => r.sessions)));
}

// ---------------------------------------------------------------- the odds, and the table

const round = (x, to = 100) => Math.round(x * to) / to;
const rate = (t, or) => (t && t.n >= FEW ? round(t.k / t.n) : or);
/** The weight of a station among those printed: the one taken most often when offered gets the largest weight there is today; none is shut. */
function weights(offered) {
  const next = { ...ODDS.next }, rates = Object.keys(next).filter((id) => offered[id]?.n >= FEW).map((id) => [id, offered[id].k / offered[id].n]);
  const most = Math.max(0, ...rates.map(([, r]) => r)), top = Math.max(...Object.values(ODDS.next));
  for (const [id, r] of most ? rates : []) next[id] = Math.max(0.1, round((top * r) / most, 10));
  return next;
}
/** The wrong turns: a kind with too few real calls keeps today's weight. A station off the screen gets the weight that gives it its real
 *  share beside all the others together. */
function wrongs(kinds) {
  const off = kinds.station?.all.n ?? 0, rest = Object.entries(kinds).reduce((n, [k, t]) => n + (k !== 'station' && Object.hasOwn(ODDS.wrong, k) ? t.all.n : 0), 0);
  const today = Object.entries(ODDS.wrong).reduce((n, [k, w]) => n + (k === 'station' ? 0 : w), 0);
  return off >= FEW && rest >= FEW ? { ...ODDS.wrong, station: round((today * off) / rest, 1) } : { ...ODDS.wrong };
}
/** Real use in the shape of ODDS. The walk's brief, follow and stays are an agent's, so the captain's calls do not count in them. Who moves,
 *  what the owner does, the open lines, the clock and the size stay: nothing read says them. */
export function oddsFrom(m, ledger) {
  return { ...ODDS, brief: rate(m.brief.agent, ODDS.brief), follow: rate(m.follow.agent, ODDS.follow), stays: rate(m.stays.agent, ODDS.stays), fail: rate(ledger.fail, ODDS.fail), cost: rate(ledger.cost, ODDS.cost), next: weights(m.offered), wrong: wrongs(m.wrong) };
}

const pc = (k, n) => (n ? `${(100 * k / n).toFixed(k && k / n < 0.095 ? 1 : 0)}%` : '-');
const share = (t) => (t ? (t.n >= FEW ? pc(t.k, t.n) : `few (${t.n})`) : '-');
const row = (cells) => cells.map((c, i) => (i ? String(c).padStart([0, 7, 15, 7, 13, 13, 15][i]) : String(c).padEnd(34))).join('');
/** A row of a draw read from the screens. */
function drawRow(name, today, t = {}) {
  const all = t.all ?? tallied(), mark = all.n && all.handed / all.n > 0.5 ? ' *' : '';
  return row([`${name}${mark}`, today, all.n >= FEW ? pc(all.k, all.n) : 'too few to say', all.n, share(t.agent), share(t.captain), all.un >= FEW ? `${pc(all.uk, all.un)} (${all.un})` : `few (${all.un})`]);
}
/** A row of a share: `of` is the whole, for each of all, the agents, the captain and the unbriefed. */
function shareRow(name, today, t = {}, of = {}) {
  const all = t.all ?? tallied(), whole = of.all ?? tallied(), unbriefed = all.n - all.handed - (t.captain?.n ?? 0);
  return row([`${name}${all.n && all.handed / all.n > 0.5 ? ' *' : ''}`, today, all.n >= FEW ? pc(all.n, whole.n) : 'too few to say', all.n, pc(t.agent?.n ?? 0, of.agent?.n), pc(t.captain?.n ?? 0, of.captain?.n), whole.un >= FEW ? pc(unbriefed, whole.un) : '-']);
}
const ledgerRow = (name, today, t, per) => row([name, today, t.n >= FEW ? (per ? (t.k / t.n).toFixed(2) : pc(t.k, t.n)) : 'too few to say', t.n, 'ledger', '', '']);
export function table(m, ledger, sim) {
  const each = (k) => (sim?.taken.done ? ((sim.taken[k] ?? 0) / sim.taken.done).toFixed(2) : '-');
  const sum = Object.values(ODDS.wrong).reduce((n, w) => n + w, 0), inSim = sim ? Object.values(sim.stations).reduce((n, v) => n + v, 0) : 0;
  const kinds = [...new Set([...Object.keys(ODDS.wrong), ...Object.keys(m.wrong)])].sort((a, b) => (m.wrong[b]?.all.n ?? 0) - (m.wrong[a]?.all.n ?? 0));
  return [row(['draw', 'walk', 'real', 'calls', 'agents', 'captain', 'unbriefed']),
    drawRow('follows a printed line', pc(ODDS.follow, 1), m.follow), drawRow('reads the brief after go', pc(ODDS.brief, 1), m.brief), drawRow('goes on from the answer', pc(ODDS.stays, 1), m.stays),
    ledgerRow('a grade fails', pc(ODDS.fail, 1), ledger.fail), ledgerRow('hand-in with a cost line', pc(ODDS.cost, 1), ledger.cost),
    ...Object.entries(ledger.per).map(([k, t]) => ledgerRow(`${k === 'postmortem' ? 'post-mortem' : k}s for each hand-in`, each(k), t, true)),
    'Kind of wrong turn (share of all)',
    ...kinds.map((k) => shareRow(`  ${k}`, ODDS.wrong[k] ? pc(ODDS.wrong[k], sum) : 'never', m.wrong[k], m.turns)),
    'Station typed (share of all)',
    ...Object.keys(STOPS).map((id) => shareRow(`  ${id}`, pc(sim?.stations[id] ?? 0, inSim), m.typed[id], m.stations)),
    `* over half of these calls were named in the brief the agent was handed. unbriefed: agents only, without those calls. few (n): too few to say, under ${FEW}.`,
  ].join('\n');
}
const MEANS = { long: 'text over its limit', bare: 'no proof, or a proof file that is not there', typo: 'a flag or verb that is not there', missing: 'a task or wave not there, or filed twice', owner: 'only the owner may', self: 'grading own work' };
const counted = (list) => Object.entries(list.reduce((all, x) => ({ ...all, [x]: (all[x] ?? 0) + 1 }), {})).sort((a, b) => b[1] - a[1]);
/** The refusals by kind, with the commands each met. */
const refusalsBy = (why) => counted(why.map(([kind]) => kind)).map(([kind, n]) => `${n}x ${MEANS[kind] ?? kind} (${counted(why.filter(([k]) => k === kind).map(([, verb]) => verb)).map(([v, m]) => `${v} ${m}`).join(', ')})`);
/** The two drifts, the refused shares, and what the table has no row for. */
export function footer(m, ledger, sim, chain) {
  const real = Object.fromEntries(Object.entries(m.typed).map(([id, t]) => [id, t.all.n])), r = m.refused.all ?? tallied();
  const line = (name, x) => (x && drift(x.stations, real) !== null ? `Drift, ${name} against real: ${drift(x.stations, real)} of 100 (${x.n} simulated commands, ${m.stations.all.n} real station calls)` : `Drift, ${name} against real: not measured, none to compare`);
  return [line('walk', sim), line('chain', chain),
    `Refused: walk ${pc(sim?.refused ?? 0, sim?.n)}, chain ${pc(chain?.refused ?? 0, chain?.n)}, real ${pc(r.k, r.n)} (${r.k} of ${r.n}; agents ${share(m.refused.agent)}, captain ${share(m.refused.captain)}, left alone ${share(m.refused.alone)})`,
    'Refusals, commonest first:', ...refusalsBy(m.why).slice(0, 6).map((l) => `  ${l}`),
    `Taken but warned (ledger): ${ledger.warned.slice(0, 5).map(([w, n]) => `${n}x ${w}`).join('; ') || 'none'}`,
    `Typed, no station on the map: ${Object.entries(m.off).sort((a, b) => b[1] - a[1]).map(([w, n]) => `${w} ${n}`).join(', ') || 'none'}`,
  ].join('\n');
}

const arg = (argv, name, or) => { const i = argv.indexOf(`--${name}`); return i < 0 ? or : argv[i + 1]; };
export async function main(argv) {
  const repo = resolve(arg(argv, 'project', KIT)), runs = join(repo, 'sim/runs'), json = argv.includes('--json');
  const folder = resolve(arg(argv, 'transcripts', join(homedir(), '.claude/projects', repo.replace(/[^a-zA-Z0-9]/g, '-'))));
  const file = join(ledgerIn(repo), 'ledger.jsonl'), text = existsSync(file) ? readFileSync(file, 'utf8') : '';
  const sessions = sessionsIn(folder), kept = keptRuns(runs), { real, testing } = sorted([...sessions, ...kept.alone], repo), m = measure(real), ledger = ledgerOdds(text);
  if (json) return console.log(JSON.stringify(oddsFrom(m, ledger), null, 1));
  const chained = newest(runs, 'chain').at(-1);
  const chain = chained ? summed(typedBy(chained.runs.flatMap((x) => x.sessions).filter((s) => s.model !== 'person'))) : null;
  const sim = await walked(arg(argv, 'walk'), Number(arg(argv, 'seeds', 4)), Number(arg(argv, 'steps', 200)));
  const calls = (role) => real.filter((s) => s.role === role).reduce((n, s) => n + s.calls.length, 0), sure = checkSort(sessions, repo, text);
  console.log([`Real calls: agents ${calls('agent')}, captain ${calls('captain')}, left alone (kept real runs) ${calls('alone')}. Left out as testing LDGR: ${testing}.`,
    `Sorted by the folder typed in (this project's own, with the person's home). Against the ledger, commands that write: ${sure.real[0]} of ${sure.real[1]} called real have their line, ${sure.testing[0]} of ${sure.testing[1]} called testing.`,
    ...(kept.unread.length ? [`Not read, no full list of what was typed: ${kept.unread.join(', ')}`] : []), '',
    table(m, ledger, sim), '', footer(m, ledger, sim, chain), 'The new odds, in the shape of ODDS: node sim/odds.mjs --json'].join('\n'));
}

if (import.meta.filename === process.argv[1]) await main(process.argv.slice(2));
