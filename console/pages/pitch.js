// Pitch and Domain: why the project exists, and what world it is in. What nobody has given yet is one small question, never a guess.
import { E, obj, card, cmd, HINT } from '../lib.js';

const notYet = (question, how = '') => card('', `<div class="empty">Not defined yet. ${E(question)}${how}</div>`);

export function pitch(S) {
  const n = obj(S.north_star);
  return (n.statement || n.positioning ? card('', `${n.statement ? `<div class="statement">${E(n.statement)}</div>` : ''}${n.positioning ? `<div class="small">${E(n.positioning)}</div>` : ''}`) : notYet('Why does this project exist?', ` Open a version with ${cmd(HINT.draft)} say it in its north-star.yaml, then ${cmd(HINT.release)}`));
}

export const domain = () => notYet('What world is this project in?');
