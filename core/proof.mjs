// Whether what a line cites as proof is there. Only a test or a file names one on disk: a command, a commit, an address or anything else is
// taken as said. The writer asks before a line is written, and the signs ask again about work that still waits for its grade.
import { existsSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';

const FILE_PROOF = new Set(['test', 'file', 'path']);

/** What a cited path may name: as written first, so a file whose name holds # or : is found, then without the `#part` and the `:line` that
 *  people put after it. The last is the plain path. */
function citedPaths(ref) {
  const cuts = ref.split('#').map((_, i, parts) => parts.slice(0, parts.length - i).join('#'));
  return cuts.flatMap((path) => [path, path.replace(/(:\d+(-\d+)?)+$/, '')]).filter(Boolean);
}

/** Where `upgrade` moved what was cited under .ledger/. */
const movedTo = (root, path) => path.replace(join(root, '.ledger') + sep, () => join(root, '.ldgr') + sep);

/** The first cited file that is not there, looked up from the project folder, with where it was looked for; else nothing. */
export function missingProof(root, evidence) {
  for (const { type, ref } of evidence ?? []) {
    if (!FILE_PROOF.has(type)) continue;
    const paths = citedPaths(String(ref)).map((path) => resolve(root, path));
    if (![...paths, ...paths.map((path) => movedTo(root, path))].some((path) => existsSync(path))) return { type, ref, looked: paths.at(-1) };
  }
  return undefined;
}
