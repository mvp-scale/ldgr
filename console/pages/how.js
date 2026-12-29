// How it works: one task's story in four steps, how a large problem is broken down, and what this project shows right now.
import { E, arr, obj, num, plural, money, on, mod, title, card, badge, cmd, HINT, tasksOf, str, short, needs, budget, tells, aside, sentences } from '../lib.js';

/** The story, one screen for each letter. The commands in `type` each add a line, in order, in one project; those in `read` only look.
 *  `record` is what the command at `key` stores, without its time and its link to the line before; `checks` is what the tool does
 *  with it. After each screen the task has this label. A test runs all of it. */
export const STEPS = [
  { id: 'Learn', who: 'You set the goal, then any agent', say: 'Know what is wanted, and what others found out.',
    why: 'You say what you want and how it will be judged. The agent reads that, and past lessons, before it starts.',
    type: ['ldgr task "Make search fast" --accept "95 of 100 searches finish within 1 second" --step "find the slow part" --step "fix and measure" --who lead'], read: ['ldgr go', 'ldgr brief T1'],
    key: 0, checks: ['Is there a pass mark? If not, it warns', 'Is the title short? If not, it warns'],
    record: { id: 'L2', kind: 'task', who: 'lead', task: 'T1', title: 'Make search fast', text: 'Make search fast', acceptance: ['95 of 100 searches finish within 1 second'], steps: ['find the slow part', 'fix and measure'] },
    tone: 'ready', label: 'Ready', now: 'Waiting for someone to take it.' },
  { id: 'Do', who: 'One agent, Ana', say: 'One agent does the work and shows the proof.',
    why: 'One name on each task, so no two agents do the same work. No proof, no “done”.',
    type: ['ldgr start T1 --who ana', 'ldgr step T1 1 --who ana', 'ldgr step T1 2 --who ana', 'ldgr done T1 --who ana --evidence test:all-searches'], read: [],
    key: 3, checks: ['Is the task started? If not, it is refused', 'Is there proof? If not, it is refused'],
    record: { id: 'L6', kind: 'done', who: 'ana', task: 'T1', text: 'T1 completed', evidence: [{ type: 'test', ref: 'all-searches' }] },
    tone: 'warn', label: 'Awaiting verdict', now: 'Ana says it is done. That is a claim, not yet a fact.' },
  { id: 'Grade', who: 'A different agent, Ben', say: 'Someone else says pass or fail.',
    why: 'Ben runs the test himself. If it fails, the reason goes on record and the task goes round again.',
    type: ['ldgr verdict T1 --result pass --who ben --evidence test:all-searches "97 of 100"'], read: [],
    key: 0, checks: ['Did Ben do any of this work? Then it is refused', 'Is there proof? If not, it is refused'],
    record: { id: 'L7', kind: 'verdict', who: 'ben', task: 'T1', result: 'pass', text: '97 of 100', evidence: [{ type: 'test', ref: 'all-searches' }], criteria: [{ criterion: '95 of 100 searches finish within 1 second', result: 'pass' }] },
    tone: 'good', label: 'Passed', now: 'Proven by someone who did not do the work.' },
  { id: 'Repeat', who: 'Ana, then everyone who follows', say: 'Save what you learned, then go again.',
    why: 'The next agent sees the lesson before starting, so every round begins knowing more than the last.',
    type: ['ldgr lesson "Test long searches as well as short ones" --pattern real-cases --who ana'], read: ['ldgr go'],
    key: 0, checks: ['Is it 200 characters or less? If not, it is refused', 'Does it name a pattern, so repeats can be counted? If not, it warns'],
    record: { id: 'L8', kind: 'lesson', who: 'ana', lesson: 'K1', text: 'Test long searches as well as short ones', pattern: 'real-cases' },
    tone: 'good', label: 'Passed', now: 'Finished, and the next task starts with the lesson.' },
];

/** The ledger loop: the goal goes in at the bottom, the task climbs the same four steps, proven work comes out at the top. The step in
 *  view is lit; the goal and the count are this project's own. */
function loop(S, at) {
  const x = 190, w = 118, h = 58, band = 27, top = 78, mid = 176, low = 336;
  const goal = arr(mod(S, 'standards').goals).find((g) => !g.superseded && !g.proposed), c = obj(S.counts), total = num(c.total), passed = num(c.passed), says = sentences(c.says, 'passed', 'total');
  const words = str(goal?.text).split(/\s+/), fits = words.findIndex((_, i) => words.slice(0, i + 1).join(' ').length > 28), one = fits < 0 ? words.join(' ') : words.slice(0, Math.max(1, fits)).join(' '), two = fits < 0 ? '' : short(words.slice(Math.max(1, fits)).join(' '), 30);
  const v = (y) => `M${x - w} ${y}L${x} ${y + h}L${x + w} ${y}`;
  const slab = (y, tall, cls) => `<g class="${cls}"><path class="face" d="M${x - w} ${y}L${x} ${y - h}L${x + w} ${y}V${y + tall}L${x} ${y + tall + h}L${x - w} ${y + tall}Z"/><path class="lid" d="M${x - w} ${y}L${x} ${y - h}L${x + w} ${y}L${x} ${y + h}Z"/>${Array.from({ length: Math.round(tall / 5.4) }, (_, i) => `<path class="leaf" d="${v(y + (i + 1) * 5.4)}"/>`).join('')}</g>`;
  const label = (y, big, small, cls = '', tip = '') => `<path class="wire ${cls}" d="M${x + w + 10} ${y - 5}h20"/><text x="${x + w + 38}" y="${y}" class="lb ${cls}">${E(big)}</text>${small ? `<text x="${x + w + 38}" y="${y + 17}" class="ls">${E(small)}${tip ? `<title>${E(tip)}</title>` : ''}</text>` : ''}`;
  const steps = STEPS.map((s, i) => { const y = mid + band * (3 - i); return `<g class="${i === at ? 'lit' : ''}"><path class="band" d="M${x - w} ${y}L${x} ${y + h}L${x + w} ${y}v${band}L${x} ${y + h + band}L${x - w} ${y + band}Z"/>${label(y + 19, s.id, '', i === at ? 'now' : '')}</g>`; }).join('');
  return `<svg class="hloop" viewBox="0 0 560 440" role="img" aria-label="${E(`The goal goes in at the bottom, the task goes round Learn, Do, Grade and Repeat, and proven work comes out at the top. Now showing ${STEPS[at].id}.`)}">
${slab(low, 26, 'plain')}${slab(mid, band * 4, 'core')}${steps}${slab(top, 26, passed ? 'plain done' : 'plain')}
<path class="back" d="M${x - 74} ${mid - 24}H48q-18 0-18 18V${mid + band * 4 + 2}q0 18 18 18H${x - w + 22}"/><path class="back" d="M${x - w + 13} ${mid + band * 4 + 11}l10 9-10 9"/>
${label(top + 18, 'Proven work', total ? `${passed} of ${plural(total, 'task')} passed` : 'nothing yet', '', total ? says : '')}${label(low + 18, 'Goal', goal ? one : 'you set it')}${two ? `<text x="${x + w + 38}" y="${low + 51}" class="ls">${E(two)}</text>` : ''}</svg>${total ? aside(says) : ''}`;
}

function story(S, at) {
  const s = STEPS[at];
  const rail = STEPS.map((x, i) => `<button type="button" class="hstep${i === at ? ' on' : ''}${i < at ? ' past' : ''}" data-act="how" data-id="${i}"${i === at ? ' aria-current="step"' : ''}><span class="hnum">${x.id[0]}</span><span class="hname">${x.id}</span></button>`).join('');
  const go = (i, label, cls) => `<button type="button" class="${cls}" data-act="how" data-id="${i}">${label}</button>`;
  return card('Every task goes round the same loop', `<div class="hrail">${rail}</div>
<div class="hbody"><div><div class="small">Step ${at + 1} of ${STEPS.length} · ${E(s.who)}</div><h2 class="hsay">${E(s.say)}</h2><p class="hwhy">${E(s.why)}</p>
<div class="hnav">${at > 0 ? go(at - 1, 'Back', 'hbtn') : ''}${at < STEPS.length - 1 ? go(at + 1, `Next: ${STEPS[at + 1].id}`, 'hbtn main') : go(0, 'Go again', 'hbtn main')}</div><div class="hex"><h4>An example task, and what everyone sees</h4><div class="tcard htask"><b>T1 Make search fast</b><div class="cline">${badge(s.tone, s.label)}</div><div class="small cline">${E(s.now)}</div></div></div></div>
${loop(S, at)}</div>${flow(s)}`);
}

/** One field to a line, as a person reads it; the file holds the same record on a single line. */
const pretty = (r) => `{\n${Object.entries(r).map(([k, v]) => `  <span class="hkey">"${E(k)}"</span>: ${E(JSON.stringify(v))}`).join(',\n')}\n}`;
function flow(s) {
  const part = (n, name, body) => `<div class="hpart"><h4>${n}. ${name}</h4>${body}</div>`;
  const typed = [...s.type, ...s.read].map((c, i) => `<div class="hcmd${i === s.key ? ' on' : ''}">${E(c).replace(/ (--[a-z]+)/g, ' <span class="nw">$1</span>')}</div>`).join('');
  return `<div class="hflow">${part(1, 'The agent types a command', typed)}${part(2, 'ldgr checks it', `<ul class="hchecks">${s.checks.map((c) => `<li>${E(c)}</li>`).join('')}</ul>`)}${part(3, 'It is stored as JSON', `<pre class="code">${pretty(s.record)}</pre>`)}</div>
<div class="small foot-note">${s.type.length + s.read.length > 1 ? `The record of the highlighted command is shown. ` : ''}${s.read.length ? `<b>${s.read.map((c) => E(c)).join('</b> and <b>')}</b> only ${s.read.length > 1 ? 'read' : 'reads'} the ledger. ` : ''}ldgr adds the time and a link to the line before, then writes the record as one line at the end of <b>ledger.jsonl</b>. Agents never write JSON, and lines are never edited.</div>`;
}

const mark = (t, text) => `<div class="hbit"><i class="sdot t-${t}" aria-hidden="true"></i><span>${E(text)}</span></div>`;
function large() {
  const wave = (n, name, note, bits) => `<div class="hwave"><div class="small">Wave ${n}</div><b>${name}</b><div class="small hnote">${note}</div>${bits}</div>`;
  return card('A large problem is many small ones', `<p class="hwhy">Split the goal into waves, and each wave into tasks that one agent can finish and one check can prove. The example below is made up.</p>
<div class="hgoal"><span class="small">Goal</span> <b>Customers find what they need in one search</b></div>
<div class="hwaves">${wave(1, 'Can it work at all?', 'The biggest unknown goes first, while changing course is cheap.', mark('good', 'Try two search engines: passed') + mark('stop', 'Try a third: failed, and we know why'))}${wave(2, 'Build it', 'Starts from what wave 1 proved.', mark('live', 'Connect the winner: in progress') + mark('ready', 'Handle spelling mistakes: ready'))}${wave(3, 'Roll it out', 'Waits until there is something worth rolling out.', mark('quiet', 'One region first: waiting') + mark('quiet', 'Everyone: waiting'))}</div>
<div class="small foot-note">A wave closes with a ceremony: what was learned, and what changes next. A failed idea that is understood still counts as progress.</div>`);
}

const fact = (big, text, says = '', more = '') => `<div class="big"${tells(says)}>${big}</div><div class="small"${tells(more)}>${text}</div>${aside([says, more].filter(Boolean).join(' '))}`;
function today(S) {
  const tasks = tasksOf(S), c = obj(S.counts), total = num(c.total);
  const { n, says } = needs(S), awaiting = num(c.awaiting);
  const next = tasks.find((t) => t.id === arr(S.next)[0]);
  const spend = budget(S), top = arr(mod(S, 'knowledge').patterns)[0];
  const clarity = total ? fact(`${num(c.passed)} <span class="unit">of ${plural(total, 'task')} passed</span>`, next ? `Next: <a href="#/board">${E(short(next.title, 60))}</a>` : 'See it all on the <a href="#/board">board</a>', sentences(c.says, 'passed', 'total'))
    : fact('0 <span class="unit">tasks yet</span>', `Start with ${cmd(HINT.task)}`);
  const control = fact(`${n} <span class="unit">${n === 1 ? 'needs' : 'need'} you</span>`, `${awaiting} waiting for a second pair of eyes. Nobody can pass their own work.`, says, sentences(c.says, 'awaiting'));
  const unit = spend.spent === 'unknown' ? `spent${spend.guard === null ? '' : `, guard ${money(spend.guard)}`}` : spend.guard === null ? 'recorded' : `of ${money(spend.guard)}`;
  const cost = on(S, 'spend') ? fact(`${spend.spent} <span class="unit">${unit}</span>`, `${spend.guard === null ? 'No limit is set. ' : 'Planned spending over the limit is refused. '}Only recorded costs are counted.${spend.uncosted ? ` ${spend.uncosted}.` : ''}`, sentences(spend.says, 'total', ...(spend.guard === null ? [] : ['guard'])))
    : fact('Not tracked', `Turn it on with ${cmd('ldgr module on spend')}`);
  const learning = on(S, 'knowledge') ? (top ? fact(`${num(top.count)} <span class="unit">${num(top.count) === 1 ? 'lesson' : 'lessons'} on one theme</span>`, `“${E(str(top.pattern))}” comes up most. Fix its cause first.`) : fact('0 <span class="unit">lessons yet</span>', 'They collect here as work is checked.'))
    : fact('Not tracked', `Turn it on with ${cmd('ldgr module on knowledge')}`);
  return `<h3 class="sech">This project, right now</h3><div class="grid tiles">${card('Clarity', clarity)}${card('Control', control)}${card('Cost', cost)}${card('Learning', learning)}</div>`;
}

export default function how(S, ui = {}) {
  const at = Math.min(STEPS.length - 1, Math.max(0, Math.trunc(num(obj(ui).how))));
  return `<div class="hero"><h2>How ${E(str(S.name) || 'this project')} gets built</h2><p>A goal goes in and proven work comes out. In between, LDGR takes every task round the same four steps until someone else passes it.</p></div>` + title('How it works') + `<div class="stack">${story(S, at)}${large()}${today(S)}</div>`;
}
