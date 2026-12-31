// Pitch and Domain: why the project exists, and what world it is in. What nobody has given yet is one small question, never a guess; what
// an agent proposed says who and where from, and how the owner makes it theirs.
import { E, arr, obj, str, card, cmd, fold, mod, on, plural, runOf, HINT } from '../lib.js';

/** One of the five as the project has it: from the foundation, and null with that module off. */
export const partOf = (S, id) => (on(S, 'foundation') ? arr(mod(S, 'foundation').parts).find((p) => p?.id === id) ?? null : null);
const yes = (S) => `${runOf(S)} foundation yes`;

const source = (r) => `<div class="small">${E(`${str(r.id)}, by ${str(r.who)}`)}${arr(r.seen).length ? `, seen in ${E(arr(r.seen).join(', '))}` : ''}</div>`;
/** What waits for the owner's yes, with what it would take the place of already on the page above it. */
export const proposed = (S, p, body) => (p?.proposal ? card(p.row ? 'Proposed instead' : 'Proposed', `${body(p.proposal)}${source(p.proposal)}<div class="small foot-note">The owner says yes in their own terminal: <code>${E(yes(S))}</code></div>`) : '');
/** What the owner once signed and has since replaced. */
export const earlier = (p, ui, body) => (arr(p?.earlier).length ? fold(ui, `was.${p.id}`, 'Earlier', plural(p.earlier.length, 'version'), arr(p.earlier).toReversed().map((r) => `${body(r)}${source(r)}`).join(''), false) : '');
const EMPTY = { later: 'Not needed yet.', open: 'Missing.' };
/** `p` says whether the work needs it by now; without the foundation nobody can tell. */
export const notYet = (question, how = '', p = null) => card('', `<div class="empty">${EMPTY[p?.state] ?? 'Not defined yet.'} ${E(question)}${how}</div>`);

const statement = (r) => `<div class="statement">${E(r.text)}</div>`;
/** `held` is what the released contract already says, if anything; `ask` stands where nobody has said it. */
function one(S, ui, id, held, ask) {
  const p = partOf(S, id);
  if (!p?.row && !p?.proposal) return held || ask;
  return `<div class="stack">${p.row ? card('', statement(p.row)) : held}${proposed(S, p, statement)}${earlier(p, ui, statement)}</div>`;
}

export function pitch(S, ui) {
  const n = obj(S.north_star), how = on(S, 'foundation') ? ` ${cmd(HINT.foundation)}` : ` Open a version with ${cmd(HINT.draft)} say it in its north-star.yaml, then ${cmd(HINT.release)}`;
  return one(S, ui, 'pitch', n.statement || n.positioning ? card('', `${n.statement ? `<div class="statement">${E(n.statement)}</div>` : ''}${n.positioning ? `<div class="small">${E(n.positioning)}</div>` : ''}`) : '', notYet('Why does this project exist?', how, partOf(S, 'pitch')));
}

export const domain = (S, ui) => one(S, ui, 'domain', '', notYet('What world is this project in?', on(S, 'foundation') ? ` ${cmd(HINT.foundation)}` : '', partOf(S, 'domain')));
