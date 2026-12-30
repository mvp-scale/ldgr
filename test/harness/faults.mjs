// The five faults fixed on 2026-12-27, each put back by one small change. `npm run check:proof` plants them in a copy, one at a time: the check must
// go red for every one, or its green means nothing. `find` must be in the source as written, so a fix that moves says so here.
export const FAULTS = [
  { name: 'no limit on what agents write', file: 'core/engine.mjs', find: "if (typeof s === 'string' && s.length > max)", put: "if (typeof s === 'string' && s.length > 1e6)" },
  { name: 'approval skipped by switching a module off', file: 'modules/standards.mjs', find: "if (held) return [held[1].says, held[1].command ?? 'ldgr go'];", put: 'if (held) return null;' },
  { name: 'a lock with a part not chosen', file: 'modules/standards.mjs', find: 'if (bare) return', put: 'if (false) return' },
  { name: 'old work credited to a later goal', file: 'modules/standards.mjs', find: "if (own.length || t?.status !== 'passed') return all;", put: 'return all;' },
  { name: 'retrying the same failure for ever', file: 'core/engine.mjs', find: 'Boolean(b?.because) && kind(a) === kind(b)', put: 'false' },
];
