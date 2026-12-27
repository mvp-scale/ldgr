// Preloaded into a child (node --import) to break one file operation the way a real machine would. LDGR_FAULT says which:
//   crash:<n>     the process dies just before the n-th move of the head pin (between writing a line and pinning it)
//   full          the disk fills halfway through the next line appended to the ledger
//   full-config   the disk fills while the settings are being saved
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';

const [fault, at] = (process.env.LDGR_FAULT ?? '').split(':');
const { openSync, writeSync, renameSync } = fs;
const appending = new Set();
const saving = new Set();
let moves = 0;
const enospc = () => { throw Object.assign(new Error('ENOSPC: no space left on device, write'), { code: 'ENOSPC', syscall: 'write' }); };

fs.openSync = (path, flags, ...rest) => {
  const fd = openSync(path, flags, ...rest);
  appending.delete(fd);
  saving.delete(fd);
  if (flags === 'a' && String(path).endsWith('.jsonl')) appending.add(fd);
  if (String(path).includes('config.yaml.tmp-')) saving.add(fd);
  return fd;
};
fs.writeSync = (fd, buf, offset = 0, ...rest) => {
  if (fault === 'full' && appending.has(fd)) {
    if (offset === 0) return writeSync(fd, buf, 0, Math.floor(buf.length / 2));
    return enospc();
  }
  if (fault === 'full-config' && saving.has(fd)) return enospc();
  return writeSync(fd, buf, offset, ...rest);
};
fs.renameSync = (from, to) => {
  if (fault === 'crash' && String(to).endsWith('.head') && ++moves === Number(at ?? 1)) process.exit(9);
  return renameSync(from, to);
};
syncBuiltinESMExports();
