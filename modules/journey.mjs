// Journey: work tied to the customer's journey. The released contract holds stages, domains and capabilities (and, if wanted, the
// experience overlay); every wave and task then names where it works by id, and an id the contract does not hold is refused.
import { bare, shown, tallied } from '../core/engine.mjs';

const COVERAGE = ['full', 'partial', 'unknown'];

/** The contract's shared space; null when the contract holds no journey, so no line is checked against one. */
export function spaceOf(c) {
  if (!c?.journey.domains?.length) return null;
  return {
    stages: new Set(c.journey.stages.map((s) => s.id)),
    domains: new Map(c.journey.domains.map((d) => [d.id, d.stage])),
    capabilities: new Map(c.journey.domains.flatMap((d) => (d.capabilities ?? []).map((id) => [id, d.id]))),
    goals: new Map(Object.values(c.capabilities).flatMap((x) => (x.goals ?? []).map((g) => [g.id, x.id]))),
    order: c.order,
  };
}

function checkSpace(st, l, S, { bad, soft }) {
  const unknown = (what, id, where) => bad('unknown-space', `${what} "${id}" is not in the contract`, `use a ${what} id from ${where}`);
  if (l.kind === 'focus') {
    for (const x of l.order) if (!S.domains.has(x) && !S.capabilities.has(x) && !st.tasks[x] && !st.waves[x]) unknown('domain or capability', x, 'the contract');
    return;
  }
  // A wave's goal is its own sentence; on every other line goal is a contract goal id.
  const goal = l.kind === 'wave' ? undefined : l.goal;
  if (l.stage && !S.stages.has(l.stage)) unknown('stage', l.stage, 'the contract journey');
  if (l.domain && !S.domains.has(l.domain)) unknown('domain', l.domain, 'the contract journey');
  for (const c of [l.capability, ...(l.capabilities ?? [])].filter(Boolean)) if (!S.capabilities.has(c)) unknown('capability', c, 'the contract');
  if (goal && !S.goals.has(goal)) unknown('goal', goal, 'a capability in the contract');
  if (!['wave', 'task'].includes(l.kind)) return;
  if (goal && l.capability && S.goals.get(goal) !== l.capability) soft('space-mismatch', `goal ${goal} belongs to ${S.goals.get(goal)}, not ${l.capability}`, 'name the goal\'s own capability');
  if (l.capability && l.domain && S.capabilities.get(l.capability) !== l.domain) soft('space-mismatch', `capability ${l.capability} sits in ${S.capabilities.get(l.capability)}, not ${l.domain}`, 'name the capability\'s own domain');
  if (l.domain && l.stage && S.domains.get(l.domain) !== l.stage) soft('space-mismatch', `domain ${l.domain} sits in stage ${S.domains.get(l.domain)}, not ${l.stage}`, 'name the domain\'s own stage');
}

function capability(st, c, id) {
  const k = c.capabilities[id] ?? {};
  const work = Object.values(st.tasks).filter((t) => t.capability === id);
  return {
    id, name: k.name ?? id, definition: k.definition ?? '', tier: k.tier ?? '', entities: k.entities ?? [],
    goals: (k.goals ?? []).map((g) => ({ id: g.id, title: g.title ?? g.id, why: g.why ?? '', acceptance: g.acceptance ?? [],
      future: st.mod.journey.drafts[g.id]?.future ?? g.future ?? '', functions: g.functions ?? [], tasks: work.filter((t) => t.goal === g.id).map((t) => t.id) })),
    tasks: work.map((t) => t.id),
    ...tallied(work),
    active: work.filter((t) => ['in_progress', 'blocked'].includes(shown(st, t))).length,
    stories: Object.entries(c.experience.stories ?? {}).filter(([, s]) => s.area === id).map(([sid, s]) => ({ id: sid, story: s.story ?? '', outcome: s.outcome ?? '' })),
  };
}

const flags = (names) => ({
  flags: names.map((n) => `--${n}`),
  usage: names.map((n) => `[--${n} <id>]`).join(' '),
  line: ({ flag }) => Object.fromEntries(names.map((n) => [n, flag.one(`--${n}`)])),
});

export default {
  id: 'journey',
  on: { journey: ['yes'] },
  kinds: ['goal', 'draft', 'proof', 'answer'],
  dayOne: ['unknown-space', 'bad-coverage'],
  rules: ['space-mismatch', 'spans-capabilities', 'wave-spans-domains', 'no-area', 'no-future'],
  // Contract files this module needs. Setup copies them from the template into a new, unreleased contract version to be filled in.
  seeds: ['journey.yaml', 'capabilities', 'experience.yaml', 'north-star.yaml'],
  init: ({ contract }) => ({ space: spaceOf(contract), goals: bare(), drafts: bare(), proof: bare(), answers: null }),
  check(st, l, ctx) {
    const { bad, soft, replay } = ctx;
    if (l.kind === 'goal' || l.kind === 'draft') {
      if (!l.goal) bad('unknown-space', `a ${l.kind} line names its goal`, 'add the goal id');
      if (l.coverage !== undefined && !COVERAGE.includes(l.coverage)) bad('bad-coverage', `coverage "${l.coverage}"`, `use one of: ${COVERAGE.join(', ')}`);
    }
    if (replay) return;
    if (l.kind === 'draft' && !l.draft?.future) soft('no-future', 'a draft needs a future', 'say what the goal looks like when it is met');
    if (l.kind === 'task') {
      if (/^B\d+$/.test(l.task) && !l.capability) soft('no-area', 'a bug names the capability it is in', 'add --capability <id>');
      if ((l.capabilities ?? []).length > 1) soft('spans-capabilities', `${l.task} spans ${l.capabilities.join(', ')}`, 'split it into one task per capability');
      const wave = l.wave && st.waves[l.wave]?.domain;
      if (wave && l.domain && wave !== l.domain) soft('wave-spans-domains', `${l.task} is in ${l.domain} but wave ${l.wave} works in ${wave}`, 'put it in a wave for its own domain');
    }
    const S = st.mod.journey.space;
    if (S && ['wave', 'task', 'opportunity', 'goal', 'draft', 'focus'].includes(l.kind)) checkSpace(st, l, S, ctx);
  },
  commit(st, l) {
    const m = st.mod.journey;
    if (l.kind === 'goal') {
      const g = (m.goals[l.goal] ??= { current: '', tasks: [], coverage: 'unknown' });
      for (const k of ['current', 'tasks', 'coverage', 'coverage_note']) if (l[k] !== undefined) g[k] = l[k];
    }
    if (l.kind === 'draft') m.drafts[l.goal] = l.draft;
    if (l.kind === 'proof') m.proof[l.title] = l.tasks ?? [];
    if (l.kind === 'answer') m.answers = l.answers;
  },
  // The phases and areas work is counted by, and where a task sits: by the area it names, or the area of its capability.
  places(st, { contract }) {
    const space = st.mod.journey.space;
    if (!space) return null;
    const { stages, domains } = contract.journey;
    return {
      phases: stages.map((s) => ({ id: s.id, name: s.name ?? s.id, areas: domains.filter((d) => d.stage === s.id).map((d) => ({ id: d.id, name: d.name ?? d.id })) })),
      of: (t) => { const area = t.domain ?? space.capabilities.get(t.capability) ?? null; return { area, phase: space.domains.get(area) ?? t.stage ?? null }; },
    };
  },
  // Work is taken in journey order (stage, domain, capability) unless a focus line says otherwise.
  rank(st, t) {
    const i = st.mod.journey.space?.order.indexOf(t.capability) ?? -1;
    return i < 0 ? Number.MAX_SAFE_INTEGER : i;
  },
  extend: {
    task: flags(['stage', 'domain', 'capability', 'goal']),
    wave: flags(['stage', 'domain']),
    opportunity: flags(['capability']),
  },
  verbs: {},
  view(st, { contract: c }) {
    const x = c?.experience ?? {};
    const list = (o) => Object.entries(o ?? {}).map(([id, v]) => ({ id, ...v }));
    return {
      stages: st.mod.journey.space ? c.journey.stages.map((s) => ({
        id: s.id, name: s.name ?? s.id, question: s.question ?? '', goal: s.goal ?? '',
        domains: c.journey.domains.filter((d) => d.stage === s.id).map((d) => ({ id: d.id, name: d.name ?? d.id, goal: d.goal ?? '', definition: d.definition ?? '',
          capabilities: (d.capabilities ?? []).map((id) => capability(st, c, id)) })),
      })) : [],
      people: { personas: list(x.personas), outcomes: list(x.outcomes), moments: list(x.moments) },
    };
  },
  attention: (st) => (st.mod.journey.space ? [] : [{ type: 'Note', tone: 'info', why: 'The journey is on but no released contract holds one yet: fill in the unreleased version and run ldgr release --by <who>', href: '#/journey' }]),
};
