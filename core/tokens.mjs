// Tokens: what an agent used, in four kinds that cost very different amounts. Fresh is read for the first time, written is put in the
// cache, cached is read back from it for a small part of the price, and output is what the agent wrote. A figure is { tokens, counts }:
// the total, and the four kinds or null. What nobody counted is null and is said as unknown, never zero. Pure: it reads nothing.
export const KINDS = ['fresh', 'written', 'cached', 'output'];

const byKind = (of) => Object.fromEntries(KINDS.map((k) => [k, of(k)]));
const sum = (counts) => KINDS.reduce((n, k) => n + counts[k], 0);
export const isCount = (n) => Number.isInteger(n) && n >= 0;
export const NOTHING = { tokens: 0, counts: byKind(() => 0) };

/** The four kinds, where they are four whole numbers that add up to the total; else null. */
export const kindsOf = (counts, tokens) => (counts && Object.keys(counts).length === KINDS.length && KINDS.every((k) => isCount(counts[k])) && sum(counts) === tokens ? counts : null);

export const plus = (a, b) => ({ tokens: a.tokens + b.tokens, counts: a.counts && b.counts ? byKind((k) => a.counts[k] + b.counts[k]) : null });
/** What was used since an earlier figure, never less than none. */
export function less(a, b) {
  const counts = a.counts && b.counts ? byKind((k) => Math.max(0, a.counts[k] - b.counts[k])) : null;
  return { tokens: counts ? sum(counts) : Math.max(0, a.tokens - b.tokens), counts };
}
/** The smaller of two figures, kind by kind: what one can hold of the other. */
export const within = (a, b) => less(a, less(a, b));
/** Several figures as one; null when there are none. */
export const together = (figures) => (figures.length ? figures.reduce(plus) : null);

export const many = (n) => n.toLocaleString('en-US');
export const kindsSaid = (counts) => (counts ? KINDS.map((k) => `${many(counts[k])} ${k}`).join(', ') : 'kinds unknown');

// ---------- what the lines of a ledger say was used ----------

const PART = { done: () => 'work', verdict: () => 'grading', cost: (l) => (l.task ? 'work' : 'shared') };
/** What one line says was used: a finish, a grade, or a cost that gives tokens. A finish or a grade that says nothing is kept as unknown. */
export function useOf(l, wave) {
  const said = isCount(l.tokens);
  if (!Object.hasOwn(PART, l.kind) || (l.kind === 'cost' && !said)) return null;
  return { part: PART[l.kind](l), kind: l.kind, task: l.task ?? null, wave: wave ?? null, tokens: said ? l.tokens : null, counts: said ? kindsOf(l.counts, l.tokens) : null };
}

/** One part of these uses added up, and the tasks it is unknown for: a cost that gives a task's tokens makes good a finish that did not. */
export function added(uses, part) {
  const own = uses.filter((u) => u.part === part), said = own.filter((u) => u.tokens !== null);
  const paid = new Set(said.filter((u) => u.kind === 'cost').map((u) => u.task));
  return { used: together(said), unknown: [...new Set(own.filter((u) => u.tokens === null && !paid.has(u.task)).map((u) => u.task))] };
}
