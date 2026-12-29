// The owner's signature. A line that needs the owner carries `sig`. The public half of the key is itself a line, so anyone can check a
// signature and nobody can make one without the passphrase, which is typed in a terminal and kept nowhere. A way of signing is one entry
// in METHODS, named by the key's line: create, open, verify. Pure: it reads no file and asks nothing.
import { createHash, createPrivateKey, createPublicKey, randomBytes, scryptSync, sign, verify } from 'node:crypto';

/** What turns 32 bytes into an Ed25519 private key that Node reads. */
const PKCS8 = Buffer.from('302e020100300506032b657004220420', 'hex');
const COST = { N: 2 ** 17, r: 8, p: 1 };

const privateOf = (passphrase, k) => createPrivateKey({ format: 'der', type: 'pkcs8',
  key: Buffer.concat([PKCS8, scryptSync(passphrase.normalize('NFKC'), Buffer.from(k.salt, 'hex'), 32, { N: k.N, r: k.r, p: k.p, maxmem: 256 * 1024 * 1024 })]) });
const publicOf = (key) => createPublicKey(key).export({ format: 'der', type: 'spki' }).toString('base64');
const signer = (key) => (bytes) => sign(null, bytes, key).toString('base64');

export const METHODS = [{
  id: 'passphrase',
  /** The least length of a passphrase. No other rule. */
  min: 15,
  /** A new key: what its line holds, and how to sign with it. */
  create(passphrase) {
    const k = { salt: randomBytes(16).toString('hex'), ...COST }, key = privateOf(passphrase, k);
    return { fields: { ...k, public: publicOf(key) }, sign: signer(key) };
  },
  /** How to sign with the key on a line, or null when the passphrase does not open it. */
  open(line, passphrase) {
    const key = privateOf(passphrase, line);
    return publicOf(key) === line.public ? signer(key) : null;
  },
  verify: (line, bytes, value) => verify(null, bytes, createPublicKey({ format: 'der', type: 'spki', key: Buffer.from(line.public, 'base64') }), Buffer.from(value, 'base64')),
}];
export const methodOf = (id) => METHODS.find((m) => m.id === id) ?? null;

const sorted = (x) => (Array.isArray(x) ? x.map(sorted) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, sorted(x[k])])) : x);
/** What is signed: the project, and the whole line but the signature. Its `prev` is in it, so the history before it is held too. */
export function signedBytes(project, line) {
  const { sig, ...rest } = line;
  return Buffer.from(`ldgr-owner-v1\n${project}\n${JSON.stringify(sorted(rest))}`);
}
/** Whether a line's signature is this key's, for this project, over exactly this line. */
export function signedBy(key, project, line) {
  try { return typeof line.sig?.value === 'string' && Boolean(methodOf(key.method)?.verify(key, signedBytes(project, line), line.sig.value)); } catch { return false; }
}
/** A short name for a key, for the owner to compare. */
export const fingerprintOf = (key) => createHash('sha256').update(String(key.public ?? JSON.stringify(sorted(key)))).digest('hex').slice(0, 16);
