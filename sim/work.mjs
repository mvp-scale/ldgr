// The code of tip-page: for each task the tries an agent makes (code that runs), its own test, and the check only the grader has.
// T1 and T5 are `low` from ldgr/test/harness/projects.mjs; the rest follow its shape.
const J = (...l) => l.join('\n') + '\n';
const one = (file, name, tries, own, check, more = {}) => ({ tries: tries.map((body) => ({ [file]: J(body) })), own: J(`import { ${name} } from '../${file}';`, own), check: J(`import { ${name} } from '../${file}';`, check), ...more });
export const WORK = {
  T1: { tries: [
    { 'split.mjs': J('export const split = (cents, tip, people) => Array(people).fill(Math.round(cents * (1 + tip / 100) / people));') },
    { 'split.mjs': J('export function split(cents, tip, people) {', '  const all = Math.round(cents * (100 + tip) / 100), one = Math.floor(all / people), over = all - one * people;', '  return Array.from({ length: people }, (_, i) => one + (i < over ? 1 : 0));', '}') }],
    own: J("import { split } from '../split.mjs';", "if (split(1000, 0, 2).join() !== '500,500') throw new Error('even split');"),
    check: J("import { split } from '../split.mjs';", 'for (const [c, tip, n] of [[1000, 0, 3], [9999, 15, 7], [1, 20, 4]]) { const s = split(c, tip, n), want = Math.round(c * (100 + tip) / 100), got = s.reduce((a, b) => a + b, 0); if (got !== want) throw new Error(`${c} for ${n}: shares add up to ${got}, not ${want}`); }'),
    why: 'only tried a bill that divides evenly', cause: 'skill' },
  T2: one('tip.mjs', 'tip', ['export const tip = (cents, pct) => Math.round(cents * pct / 100);'], "if (tip(1000, 10) !== 100) throw new Error('tip');", "if (tip(9999, 15) !== 1500) throw new Error('rounding');"),
  T3: one('guard.mjs', 'guard', [
    "export function guard(cents, people) { if (people === 0) throw new Error('nobody to split between'); return true; }",
    "export function guard(cents, people) { if (!(people > 0)) throw new Error('nobody to split between'); return true; }",
    "export function guard(cents, people) { if (!(people > 0) || !Number.isInteger(people)) throw new Error('nobody to split between'); if (!(cents >= 0)) throw new Error('a bill cannot be below zero'); return true; }"],
    "let said = ''; try { guard(100, 0); } catch (e) { said = e.message; } if (!said) throw new Error('zero people accepted');",
    "for (const [c, n] of [[100, 0], [100, -2], [-5, 2], [NaN, 2]]) { let said = ''; try { guard(c, n); } catch (e) { said = e.message; } if (!said) throw new Error(`accepted a bill of ${c} for ${n}`); }",
    { why: 'tested the people, never the bill', cause: 'skill' }),
  T4: one('round.mjs', 'round', ["export const round = (amount, currency) => (currency === 'JPY' ? Math.round(amount) : Math.round(amount * 100) / 100);"], "if (round(1.006, 'USD') !== 1.01) throw new Error('usd');", "if (round(10.6, 'JPY') !== 11) throw new Error('yen keep no cents');"),
  T5: { tries: [{ 'page.mjs': J("import { split } from './split.mjs';", 'export const page = (c, tip, n) => `<ul>${split(c, tip, n).map((x) => `<li>${(x / 100).toFixed(2)}</li>`).join("")}</ul>`;') }],
    own: J("import { page } from '../page.mjs';", "if (!page(1000, 0, 2).includes('5.00')) throw new Error('amount');"),
    check: J("import { page } from '../page.mjs';", "const n = page(1000, 0, 3).match(/<li>/g).length; if (n !== 3) throw new Error(`${n} amounts for 3 people`);") },
  T6: one('link.mjs', 'link', ["export const link = (c, tip, n) => `#${[c, tip, n].join('-')}`; export const open = (l) => l.slice(1).split('-').map(Number);"], "if (link(1000, 0, 2) !== '#1000-0-2') throw new Error('link');", "if (link(9999, 15, 7).length > 20) throw new Error('too long to text');"),
  T7: one('print.mjs', 'print', ["export const print = (rows) => rows.join('\\n');"], "if (print(['a']) !== 'a') throw new Error('print');", "if (print(['a', 'b']) !== 'a\\nb') throw new Error('print');"),
  T8: one('button.mjs', 'button', ["export const button = () => '<button>Print</button>';"], "if (!button().includes('Print')) throw new Error('button');", "if (!button().startsWith('<button')) throw new Error('button');"),
  T9: one('money.mjs', 'money', ["export const money = (cents) => `$${(cents / 100).toFixed(2)}`;"], "if (money(500) !== '$5.00') throw new Error('money');", "if (money(1) !== '$0.01') throw new Error('one cent');"),
  T11: one('tipline.mjs', 'tipLine', ["export const tipLine = (cents, pct) => `Tip ${pct}%: ${(Math.round(cents * pct / 100) / 100).toFixed(2)}`;"], "if (!tipLine(1000, 10).includes('1.00')) throw new Error('tip line');", "if (!tipLine(1000, 0).includes('0.00')) throw new Error('no tip');"),
  T13: one('names.mjs', 'strip', ["export const strip = (link) => link.replace(/[A-Za-z]+/g, '');"], "if (strip('#10-ann') !== '#10-') throw new Error('strip');", "if (/[a-z]/i.test(strip('#1000-0-2-Ann-Bob'))) throw new Error('a name is left');"),
  T14: one('count.mjs', 'counter', ['export const counter = () => { let n = 0; return { add: () => ++n, get: () => n }; };'], "if (counter().add() !== 1) throw new Error('count');", 'const c = counter(); c.add(); c.add(); if (c.get() !== 2) throw new Error("lost a share");'),
  T16: one('tip0.mjs', 'tip0', ['export const tip0 = (cents, pct) => (pct ? Math.round(cents * pct / 100) : 0);'], "if (tip0(1000, 0) !== 0) throw new Error('zero tip');", "if (tip0(1000, 0) + 1000 !== 1000) throw new Error('bill changed');"),
  T17: one('euro.mjs', 'euro', ['export const euro = (cents, people) => { const one = Math.floor(cents / people), over = cents - one * people; return Array.from({ length: people }, (_, i) => one + (i < over ? 1 : 0)); };'], "if (euro(1000, 2).join() !== '500,500') throw new Error('euro');", "if (euro(1000, 3).reduce((a, b) => a + b, 0) !== 1000) throw new Error('a cent is lost');"),
  T18: one('sign.mjs', 'sign', ["export const sign = (cents) => `${(cents / 100).toFixed(2)} \\u20ac`;"], "if (!sign(500).includes('5.00')) throw new Error('sign');", "if (!sign(1).endsWith('\\u20ac')) throw new Error('no euro sign');"),
};
// What research finds, as the owner and the pages told it.
export const FACTS = {
  ui: { pick: 'Pico CSS', why: 'one small stylesheet and no build step', over: 'Tailwind: needs a build step', url: 'https://picocss.com/docs', rule: 'Every amount is read out by a screen reader', check: 'turn one on and listen to each amount' },
  analytics: { pick: 'Plausible', why: 'counts visits without cookies', over: 'Google Analytics: needs a cookie banner', url: 'https://plausible.io/docs', rule: 'No count holds a name', check: 'read the stored counts; no name is there' },
};
