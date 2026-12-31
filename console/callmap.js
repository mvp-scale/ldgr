// The system on one map, under the loop on How it works. The green line is the loop: L, D, G and R with the calls that carry it, `ldgr go`
// first. Six thinner lines, a colour each, leave it when something comes up and join it again. A stop shows the tasks that wait there now.
import { E, arr, plural, tasksOf } from './lib.js';

const ANA = '--who ana', PROOF = '--evidence test:<file>';
/** A call: where it is drawn, who types it, the words to type, and what it is for. `main` calls carry the loop; `side` is where the name of
 *  another stands. `at` are the states of the tasks that wait there, and `wait` says so. */
export const STOPS = {
  go: { x: 232, y: 262, main: true, who: 'every agent, before anything else', type: `ldgr go ${ANA}`, say: 'Where things stand, and what to type. Every agent starts here, and comes back here after each task or when its memory is cleared.', next: 'brief' },
  brief: { x: 325, y: 262, main: true, who: 'the agent taking the task', type: `ldgr brief T1 ${ANA}`, say: 'Everything about one task: what must be true, and what others found out.', next: 'start' },
  start: { x: 488, y: 262, main: true, who: 'one agent', type: `ldgr start T1 ${ANA}`, say: 'Take the task. From here one agent holds it.', next: 'step', at: ['ready', 'retry'], wait: 'ready to start' },
  step: { x: 557, y: 262, main: true, who: 'the agent holding the task', type: `ldgr step T1 1 ${ANA} --sure high`, say: 'Close each step as it is finished, and say how sure you are.', next: 'done', at: ['in_progress'], wait: 'being worked on' },
  done: { x: 622, y: 262, main: true, who: 'the agent holding the task', type: `ldgr done T1 ${ANA} ${PROOF}`, say: 'Say it works, and show the proof. It is a claim until another agent checks it.', next: 'verdict' },
  verdict: { x: 835, y: 262, main: true, who: 'a different agent', type: `ldgr verdict T1 --result pass --who ben ${PROOF}`, say: 'Pass or fail, from an agent that did not do the work.', next: 'lesson', at: ['completed'], wait: 'waiting for a grade' },
  lesson: { x: 1045, y: 262, main: true, who: 'whoever learned something', type: `ldgr lesson "Give odd cents to the first people" --pattern rounding ${ANA}`, say: 'One sentence the next agent should know. Its brief will show it.', next: 'go' },
  goal: { x: 139, y: 64, side: 'right', who: 'you, or a lead agent', type: 'ldgr goal "Bills split to the cent" --measure "bills that do not add up" --target "0 of 200"', say: 'What you want, with a number that shows when it is reached.', next: 'wave' },
  wave: { x: 139, y: 128, who: 'a lead agent', type: 'ldgr wave W1 --title Split --goal "A bill is split"', say: 'A round of work toward the goal, small enough to finish and learn from.', next: 'task' },
  task: { x: 139, y: 192, side: 'right', who: 'you, or a lead agent', type: 'ldgr task "Split a bill" --accept "0 of 200 bills differ by a cent" --wave W1', say: 'One piece of work for one agent, and what must be true when it is done.', next: 'go', at: ['waiting'], wait: 'waiting for other work' },
  recon: { x: 300, y: 128, who: 'a lead agent', type: 'ldgr task "Recon: money" --recon money --wave W1 --accept "a tool is proposed" --step "ask, look, propose"', say: 'Find out before building: one task that looks at what nobody knows yet.', next: 'pick' },
  pick: { x: 385, y: 128, who: 'the agent that looked', type: 'ldgr decision "why this one" --pick <tool> --area money --evidence url:<page> --from T3 --who rae', say: 'Propose what to build on, and why not the others.', next: 'approve' },
  approve: { x: 488, y: 192, side: 'left', who: 'the owner', type: 'ldgr decision "yes" --approves money --evidence file:<notes>', say: 'The owner says yes. Then the work in that area may start.', next: 'start' },
  note: { x: 557, y: 192, side: 'right', who: 'the agent holding the task', type: `ldgr note T1 "what is done, what is next" ${ANA}`, say: 'Before you stop: what is done and what is next. Now you can be cleared.', next: 'handoff' },
  handoff: { x: 557, y: 128, side: 'right', who: 'an agent ending its session', type: `ldgr handoff --did "split built" --next "prove it" ${ANA}`, say: 'What this session leaves for the next one, which starts at ldgr go.', next: 'go' },
  block: { x: 557, y: 314, side: 'right', who: 'the agent holding the task', type: `ldgr block T1 "Round half up or to even?" ${ANA} --type decision`, say: 'Stuck on something that is not yours to choose? Ask, then take other work.', next: 'answer', at: ['blocked'], wait: 'waiting for an answer' },
  answer: { x: 522, y: 354, side: 'below', who: 'the owner, or whoever knows', type: 'ldgr answer T1 "To even" --who owner', say: 'The answer goes on record, and the same agent goes on.', next: 'start', at: ['answered'], wait: 'answered, ready to go on' },
  postmortem: { x: 835, y: 334, side: 'right', who: 'whoever knows why it failed', type: `ldgr postmortem T1 --cause skill --resolution retry --who ben ${PROOF} "why it failed"`, say: 'After a fail, say why. Then somebody tries again with a better idea.', next: 'start', at: ['failed'], wait: 'failed' },
  practice: { x: 1045, y: 212, side: 'left', who: 'a lead agent', type: 'ldgr practice "the one rule" --check "how to check it" --area money --from K1 --who lead', say: 'When lessons repeat, make one rule of them that every brief carries.', next: 'ceremony' },
  ceremony: { x: 1045, y: 163, side: 'left', who: 'a lead agent', type: 'ldgr ceremony --closes W1 --who lead "what was learned"', say: 'Close the wave: what was learned, and what changes next.', next: 'measure' },
  measure: { x: 1045, y: 113, side: 'left', name: 'goal --now', who: 'any agent', type: `ldgr goal G1 --now "0 of 200" ${PROOF} --who cy`, say: 'Count the goal again. Is it reached?', next: 'lock' },
  lock: { x: 1045, y: 64, side: 'left', who: 'the owner', type: `ldgr decision "all goals met" --lock on ${PROOF}`, say: 'All goals met: the owner locks version one.', next: null },
};
const nameOf = (id) => STOPS[id].name ?? id;

/** The lines: the calls each stops at in order, its track, where its name stands and how wide it is, and when it is needed. The loop is first. */
export const LINES = [
  { id: 'loop', name: 'The loop', wide: 69, when: 'every task, then round again', calls: ['go', 'brief', 'start', 'step', 'done', 'verdict', 'lesson', 'go'], path: 'M139 262H1082Q1096 262 1096 276V436Q1096 450 1082 450H70Q56 450 56 436V276Q56 262 70 262H139', at: [626, 440] },
  { id: 'plan', name: 'Plan', wide: 35, when: 'before work starts', calls: ['goal', 'wave', 'task', 'go'], path: 'M139 262V64', at: [139, 38] },
  { id: 'research', name: 'Research', wide: 73, when: 'what nobody knows yet', calls: ['wave', 'recon', 'pick', 'approve', 'start'], path: 'M139 128H474Q488 128 488 142V262', at: [291, 98] },
  { id: 'stop', name: 'Stop', wide: 37, when: 'so anyone can carry on', calls: ['step', 'note', 'handoff', 'go'], path: 'M557 262V78Q557 64 543 64H246Q232 64 232 78V262', at: [350, 54] },
  { id: 'ask', name: 'Ask', wide: 29, when: 'the choice is not yours', calls: ['step', 'block', 'answer', 'start'], path: 'M557 262V340Q557 354 543 354H502Q488 354 488 340V262', at: [626, 354] },
  { id: 'failed', name: 'Failed', wide: 48, when: 'say why, try again', calls: ['verdict', 'postmortem', 'start'], path: 'M835 262V390Q835 404 821 404H469Q455 404 455 390V262', at: [626, 394] },
  { id: 'finish', name: 'Finish', wide: 48, when: 'close it, or lock it', calls: ['lesson', 'practice', 'ceremony', 'measure', 'lock'], path: 'M1045 262V64', at: [930, 38] },
];
/** The letters stand in the columns of the rail in the card above. */
const LETTERS = [['Learn', 139], ['Do', 418], ['Grade', 696], ['Repeat', 975]];

const waitingAt = (S, id) => tasksOf(S).filter((t) => arr(STOPS[id].at).includes(t.status));
const LABEL = { up: (s) => [s.x + 9, s.y - 11, 'start'], right: (s, r) => [s.x + r + 7, s.y + 4.5, 'start'], left: (s, r) => [s.x - r - 7, s.y + 4.5, 'end'], below: (s, r) => [s.x, s.y + r + 15, 'middle'] };

const WENT = { now: ' Typed here.', ok: ' Used.', later: ' Used later.', no: ' Never used in this run.' };
/** `went`, for the Simulations page, is how far a run has come: { stops: { <call>: 'now' | 'ok' | 'later' | 'no' }, paths: { <line>: [tracks travelled] },
 *  letters }. All the rest is dimmed. How it works draws the map without it. */
function stop(S, id, chosen, went) {
  const s = STOPS[id], n = waitingAt(S, id).length, r = n ? 10 : s.main ? 7 : 5, wide = r + (n > 9 ? 4 : 0), [x, y, anchor] = LABEL[s.side ?? 'up'](s, r);
  const says = `${nameOf(id)}: ${s.say}${n ? ` ${plural(n, 'task')} here now, ${s.wait}.` : ''}${WENT[went?.stops[id]] ?? ''}`;
  return `<g class="cst${went ? ` w-${went.stops[id]}` : ''}${s.main ? ' main' : ''}${id === 'go' ? ' hub' : ''}${n ? ' busy' : ''}${id === chosen ? ' on' : ''}" data-act="call" data-id="${id}" role="button" tabindex="0" aria-pressed="${id === chosen}" aria-label="${E(says)}"><title>${E(says)}</title>
<rect class="hit" x="${s.x - 22}" y="${s.y - 24}" width="44" height="44"/><rect class="stop" x="${s.x - wide}" y="${s.y - r}" width="${wide * 2}" height="${r * 2}" rx="${r}"/>${n ? `<text class="cn" x="${s.x}" y="${s.y + 4.5}">${n}</text>` : ''}<text class="cl" x="${x}" y="${y}" text-anchor="${anchor}">${E(nameOf(id))}</text></g>`;
}

function drawing(S, chosen, went) {
  const lit = (on) => (went ? (on ? ' lit' : ' dim') : ''), named = (l) => lit(went?.paths[l.id]);
  const tracks = [...LINES].reverse().map((l) => `<path class="track c-${l.id}${went ? ' dim' : ''}" d="${l.path}"/>`).join('') + (went ? [...LINES].reverse().flatMap((l) => (went.paths[l.id] ?? []).map((d) => `<path class="track lit c-${l.id}" d="${d}"/>`)).join('') : '');
  const names = LINES.map((l) => `<text class="cname c-${l.id}${named(l)}" x="${l.at[0]}" y="${l.at[1]}">${l.name}</text><text class="cwhen${named(l)}" x="${l.at[0] + l.wide + 8}" y="${l.at[1]}">${l.when}</text>`).join('');
  const letters = LETTERS.map(([name, x]) => `<g class="cletter${lit(went?.letters.includes(name))}"><circle class="clt" cx="${x}" cy="262" r="17"/><text class="cn" x="${x}" y="267">${name[0]}</text><text class="cln" x="${x}" y="299">${name}</text></g>`).join('');
  return `<div class="cmap${went ? ' went' : ''}"><svg viewBox="0 18 1114 446" role="group" aria-label="The loop Learn, Do, Grade, Repeat with its calls, and the lines that join it">${tracks}<path class="track c-loop${lit(went?.letters.includes('Repeat'))}" d="M608 443l-8 7 8 7"/>${names}${letters}${Object.keys(STOPS).map((id) => stop(S, id, chosen, went)).join('')}</svg></div>`;
}

/** The same for a narrow screen: each line with its calls in order. */
function listed(S, chosen, went) {
  const chip = (id) => { const n = waitingAt(S, id).length; return `<button type="button" class="cchip${went ? ` w-${went.stops[id]}` : ''}${id === chosen ? ' on' : ''}" data-act="call" data-id="${id}" aria-pressed="${id === chosen}">${E(nameOf(id))}${n ? ` <b>${n}</b>` : ''}</button>`; };
  return LINES.map((l) => `<div class="crow c-${l.id}${went && !went.paths[l.id] ? ' dim' : ''}"><div><b>${l.name}</b> <span class="small">${l.when}</span></div><div class="cstops">${l.calls.map(chip).join('')}</div></div>`).join('');
}

function about(S, id) {
  const s = STOPS[id], here = waitingAt(S, id), next = s.next ? ` Next: <button type="button" class="link" data-act="call" data-id="${s.next}">${E(nameOf(s.next))}</button>` : '';
  const tasks = here.slice(0, 4).map((t) => `<a href="#/task/${encodeURIComponent(t.id)}">${E(t.id)} ${E(t.title)}</a>`).join(', ');
  return `<div class="cabout"><div><h2 class="hsay">${E(nameOf(id))}</h2><p class="hwhy">${E(s.say)}</p></div>
<div><div class="hcmd on">${E(s.type)}</div><div class="small">Typed by ${E(s.who)}.${next}</div>${here.length ? `<div class="chere">${plural(here.length, 'task')} here now, ${s.wait}: ${tasks}${here.length > 4 ? ` and ${here.length - 4} more` : ''}</div>` : ''}</div></div>`;
}

export function callMap(S, { call, narrow, went, bare } = {}) {
  const chosen = Object.hasOwn(STOPS, call ?? '') ? call : 'go';
  return `${narrow ? listed(S, chosen, went) : drawing(S, chosen, went)}${bare ? '' : about(S, chosen)}`;
}
