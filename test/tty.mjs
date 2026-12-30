// Preloaded into a child (node --import) to stand in for the owner's terminal: both ends say they are one, and each time the tool turns
// raw mode on to ask something, the next line of LDGR_TYPE is typed. It is no way round: the passphrase still has to be typed, and the
// tool itself reads no variable.
import { PassThrough } from 'node:stream';

const answers = JSON.parse(process.env.LDGR_TYPE ?? '[]');
const keys = new PassThrough();
keys.isTTY = true;
keys.setRawMode = (on) => { if (on && answers.length) setImmediate(() => keys.write(`${answers.shift()}\r`)); return keys; };
Object.defineProperty(process, 'stdin', { value: keys, configurable: true });
process.stderr.isTTY = true;
