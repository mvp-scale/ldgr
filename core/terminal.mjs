// Asking for something secret: in a terminal only, nothing shown as it is typed. There is no flag, variable or file that answers instead.
import { Refused } from './store.mjs';

/** A function that asks one question and resolves with what was typed; null where there is no terminal to ask in. */
export function secretAsker() {
  if (!process.stdin.isTTY || !process.stderr.isTTY) return null;
  let early = '';                                         // typed or pasted before the next question was put
  return (question) => new Promise((done, stop) => {
    const keys = process.stdin;
    let typed = [], over = false;
    const end = (error) => {
      over = true;
      keys.off('data', take);
      keys.setRawMode(false);
      keys.pause();
      process.stderr.write('\n');
      if (error) stop(error); else done(typed.join(''));
    };
    const take = (chunk) => {
      if (String(chunk).startsWith('\u001b')) return;      // an arrow or another such key
      const chars = [...String(chunk)];
      for (let i = 0; i < chars.length && !over; i++) {
        const c = chars[i];
        if (c === '\r' || c === '\n') { early = chars.slice(i + 1).join('').replace(/^\n/, ''); end(); }
        else if (c === '\u0003' || c === '\u0004') end(new Refused('stopped: nothing was signed'));
        else if (c === '\u007f' || c === '\b') typed.pop();
        else if (c >= ' ') typed.push(c);
      }
    };
    keys.setEncoding('utf8');
    keys.setRawMode(true);                                 // before the question, so nothing typed early is shown
    process.stderr.write(question);
    keys.on('data', take);
    keys.resume();
    if (early) { const kept = early; early = ''; take(kept); }
  });
}
