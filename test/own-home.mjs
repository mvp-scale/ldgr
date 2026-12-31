// Imported by everything that starts LDGR in a test or a simulation: the home is then a made-up place in the temp folder, and what is
// started inherits it. Nothing is there until something installs. Any other home, set or not, may be the person's own and is never used.
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';

if (!/^ldgr-no-home-\d+$/.test(basename(process.env.LDGR_HOME ?? ''))) process.env.LDGR_HOME = join(tmpdir(), `ldgr-no-home-${process.pid}`);
