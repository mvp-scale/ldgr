// How it works: one task's story in five steps, how a large problem is broken down, and what this project shows right now.
import { E, arr, obj, num, plural, money, isNum, on, mod, title, card, badge, cmd, HINT, tasksOf, str, short } from '../lib.js';

/** The story. Each step's commands run in order in one project and leave its task with this label. `record` is what the command at `key`
 *  stores, without its time and its link to the line before; `checks` is what the tool looks at first. A test runs all of it. */
export const STEPS = [
  { id: 'Ask', who: 'You, or a planning agent', say: 'Say what you want, and how you will know you got it.',
    why: 'The pass mark is set before anyone starts, so nobody can move it later to suit the result.',
    type: ['ldgr task "Make search fast" --accept "95 of 100 searches finish within 1 second" --step "find the slow part" --step "fix and measure" --who lead'],
    key: 0, checks: ['Is there a pass mark? If not, it warns', 'Is the title short? If not, it warns'],
    record: { id: 'L2', kind: 'task', who: 'lead', task: 'T1', title: 'Make search fast', text: 'Make search fast', acceptance: ['95 of 100 searches finish within 1 second'], steps: ['find the slow part', 'fix and measure'] },
    tone: 'ready', label: 'Ready', now: 'Waiting for someone to take it.' },
  { id: 'Try', who: 'One agent, Ana', say: 'One agent takes the task, does it, and shows the proof.',
    why: 'One name on each task means no two agents do the same work. No proof, no "done".',
    type: ['ldgr start T1 --who ana', 'ldgr step T1 1 --who ana', 'ldgr step T1 2 --who ana', 'ldgr done T1 --who ana --evidence test:search-speed'],
    key: 3, checks: ['Is the task started?', 'Is there proof? If not, it is refused'],
    record: { id: 'L6', kind: 'done', who: 'ana', task: 'T1', text: 'T1 completed', evidence: [{ type: 'test', ref: 'search-speed' }] },
    tone: 'warn', label: 'Awaiting review', now: 'Ana says it is done. That is a claim, not yet a fact.' },
  { id: 'Check', who: 'A different agent, Ben', say: 'Someone who did not do the work tests it.',
    why: 'Ben tries long searches too, and only 88 of 100 are fast enough. The mistake is caught here, not by a customer.',
    type: ['ldgr verdict T1 --result fail --who ben --evidence test:search-speed "88 of 100, long searches are slow"'],
    key: 0, checks: ['Did Ben do any of this work? Then it is refused', 'Is there proof? If not, it is refused'],
    record: { id: 'L7', kind: 'verdict', who: 'ben', task: 'T1', result: 'fail', text: '88 of 100, long searches are slow', evidence: [{ type: 'test', ref: 'search-speed' }], criteria: [{ criterion: '95 of 100 searches finish within 1 second', result: 'fail' }] },
    tone: 'stop', label: 'Failed', now: 'Not good enough yet, and everyone can see why.' },
  { id: 'Choose', who: 'Ana, and whoever owns the goal', say: 'Find the cause, decide what to do, and write down why.',
    why: 'Try again, change the approach or stop: each is a fair answer once the reason is on record.',
    type: ['ldgr postmortem T1 --who ana --cause task-definition --resolution retry --evidence test:search-speed "Only short searches were tested"', 'ldgr decision "Speed up long searches too" --who lead --evidence test:search-speed'],
    key: 1, checks: ['Is there evidence behind it? If not, it is refused', 'Was this already settled? Then it needs new evidence'],
    record: { id: 'L9', kind: 'decision', who: 'lead', decision: 'D1', text: 'Speed up long searches too', evidence: [{ type: 'test', ref: 'search-speed' }] },
    tone: 'stop', label: 'Failed, retrying', now: 'Going round again, with a better idea.' },
  { id: 'Keep', who: 'Ana and Ben, then everyone who follows', say: 'The second try passes, and the lesson is saved.',
    why: 'The next agent sees the lesson before starting, so the same mistake is not paid for twice.',
    type: ['ldgr start T1 --who ana', 'ldgr done T1 --who ana --evidence test:all-searches', 'ldgr verdict T1 --result pass --who ben --evidence test:all-searches "97 of 100"', 'ldgr lesson "Test long searches as well as short ones" --pattern real-cases --who ana'],
    key: 3, checks: ['Is it 200 characters or less? If not, it is refused', 'Does it name a pattern, so repeats can be counted? If not, it warns'],
    record: { id: 'L13', kind: 'lesson', who: 'ana', lesson: 'K1', text: 'Test long searches as well as short ones', pattern: 'real-cases' },
    tone: 'good', label: 'Passed', now: 'Proven by someone else, and the team knows more than before.' },
];

function story(at) {
  const s = STEPS[at];
  const rail = STEPS.map((x, i) => `<button type="button" class="hstep${i === at ? ' on' : ''}${i < at ? ' past' : ''}" data-act="how" data-id="${i}"${i === at ? ' aria-current="step"' : ''}><span class="hnum">${i < at ? '✓' : i + 1}</span><span class="hname">${x.id}</span></button>`).join('');
  const go = (i, label, cls) => `<button type="button" class="${cls}" data-act="how" data-id="${i}">${label}</button>`;
  return card('Follow one task (an example)', `<div class="hrail">${rail}</div>
<div class="hbody"><div><div class="small">Step ${at + 1} of ${STEPS.length} · ${E(s.who)}</div><h2 class="hsay">${E(s.say)}</h2><p class="hwhy">${E(s.why)}</p>
<div class="hnav">${at > 0 ? go(at - 1, 'Back', 'hbtn') : ''}${at < STEPS.length - 1 ? go(at + 1, `Next: ${STEPS[at + 1].id}`, 'hbtn main') : go(0, 'Start again', 'hbtn main')}</div></div>
<div><h4>What everyone sees</h4><div class="tcard htask"><b>T1 Make search fast</b><div class="cline">${badge(s.tone, s.label)}</div><div class="small cline">${E(s.now)}</div></div>
</div></div>${flow(s)}`);
}

/** One field to a line, as a person reads it; the file holds the same record on a single line. */
const pretty = (r) => `{\n${Object.entries(r).map(([k, v]) => `  <span class="hkey">"${E(k)}"</span>: ${E(JSON.stringify(v))}`).join(',\n')}\n}`;
function flow(s) {
  const part = (n, name, body) => `<div class="hpart"><h4>${n}. ${name}</h4>${body}</div>`;
  const typed = s.type.map((c, i) => `<div class="hcmd${i === s.key ? ' on' : ''}">${E(c).replace(/ (--[a-z]+)/g, ' <span class="nw">$1</span>')}</div>`).join('');
  return `<div class="hflow">${part(1, 'The agent types a command', typed)}${part(2, 'ldgr checks it', `<ul class="hchecks">${s.checks.map((c) => `<li>${E(c)}</li>`).join('')}</ul>`)}${part(3, 'It is stored as JSON', `<pre class="code">${pretty(s.record)}</pre>`)}</div>
<div class="small foot-note">${s.type.length > 1 ? `Each command adds one line; the highlighted one is shown. ` : ''}ldgr adds the time and a link to the line before, then writes the record as one line at the end of <b>ledger.jsonl</b>. Agents never write JSON, and lines are never edited.</div>`;
}

const mark = (t, text) => `<div class="hbit"><i class="sdot t-${t}" aria-hidden="true"></i><span>${E(text)}</span></div>`;
function large() {
  const wave = (n, name, note, bits) => `<div class="hwave"><div class="small">Wave ${n}</div><b>${name}</b><div class="small hnote">${note}</div>${bits}</div>`;
  return card('A large problem is many small ones', `<p class="hwhy">Split the goal into waves, and each wave into tasks that one agent can finish and one check can prove. The example below is made up.</p>
<div class="hgoal"><span class="small">Goal</span> <b>Customers find what they need in one search</b></div>
<div class="hwaves">${wave(1, 'Can it work at all?', 'The biggest unknown goes first, while changing course is cheap.', mark('good', 'Try two search engines: passed') + mark('stop', 'Try a third: failed, and we know why'))}${wave(2, 'Build it', 'Starts from what wave 1 proved.', mark('live', 'Connect the winner: in progress') + mark('ready', 'Handle spelling mistakes: ready'))}${wave(3, 'Roll it out', 'Waits until there is something worth rolling out.', mark('quiet', 'One region first: waiting') + mark('quiet', 'Everyone: waiting'))}</div>
<div class="small foot-note">A wave closes with a short review: what was learned, and what changes next. A failed idea that is understood still counts as progress.</div>`);
}

const fact = (big, text) => `<div class="big">${big}</div><div class="small">${text}</div>`;
function today(S) {
  const tasks = tasksOf(S), count = (...lanes) => tasks.filter((t) => lanes.includes(t.lane)).length;
  const kept = tasks.filter((t) => t.lane !== 'dropped');
  const needs = count('needs'), awaiting = count('awaiting');
  const next = tasks.find((t) => t.id === arr(S.next)[0]);
  const spend = obj(mod(S, 'spend')), top = arr(mod(S, 'knowledge').patterns)[0];
  const clarity = tasks.length ? fact(`${count('passed')} <span class="unit">of ${plural(kept.length, 'task')} passed</span>`, next ? `Next: <a href="#/board">${E(short(next.title, 60))}</a>` : 'See it all on the <a href="#/board">board</a>')
    : fact('0 <span class="unit">tasks yet</span>', `Start with ${cmd(HINT.task)}`);
  const control = fact(`${needs} <span class="unit">${needs === 1 ? 'needs' : 'need'} a decision</span>`, `${awaiting} waiting for a second pair of eyes. Nobody can pass their own work.`);
  const cost = on(S, 'spend') ? fact(`${money(num(spend.total))}${isNum(spend.guard) ? ` <span class="unit">of ${money(spend.guard)}</span>` : ' <span class="unit">recorded</span>'}`, `${isNum(spend.guard) ? 'Planned spending over the limit is refused. ' : 'No limit is set. '}Only recorded costs are counted.`)
    : fact('Not tracked', `Turn it on with ${cmd('ldgr module on spend')}`);
  const learning = on(S, 'knowledge') ? (top ? fact(`${num(top.count)} <span class="unit">${num(top.count) === 1 ? 'lesson' : 'lessons'} on one theme</span>`, `“${E(str(top.pattern))}” comes up most. Fix its cause first.`) : fact('0 <span class="unit">lessons yet</span>', 'They collect here as work is checked.'))
    : fact('Not tracked', `Turn it on with ${cmd('ldgr module on knowledge')}`);
  return `<h3 class="sech">This project, right now</h3><div class="grid tiles">${card('Clarity', clarity)}${card('Control', control)}${card('Cost', cost)}${card('Learning', learning)}</div>`;
}

export default function how(S, ui = {}) {
  const at = Math.min(STEPS.length - 1, Math.max(0, Math.trunc(num(obj(ui).how))));
  return title('How it works', 'Nobody says “it works” without showing it, and someone else checks.') + `<div class="stack">${story(at)}${large()}${today(S)}</div>`;
}
