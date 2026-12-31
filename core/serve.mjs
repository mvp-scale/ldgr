// The console's server: read only, loopback only. GET and HEAD; a Host that is not this machine is refused (so no web page elsewhere
// can reach it through a name that resolves here); the console's files are found by exact name, never by path; and nothing recorded is ever run.
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { CONSOLE, DEV, VERSION } from './assets.mjs';
import { Refused, kept } from './store.mjs';
import { view } from './view.mjs';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.txt': 'text/plain; charset=utf-8' };
const LOCAL = /^(localhost|127\.0\.0\.1)(:\d{1,5})?$/i;

/** A short mark of the files behind the view; it moves when the ledger, the settings, the contract or what a module keeps changes. */
function signature(project) {
  const seen = [];
  const add = (file) => {
    try {
      const s = statSync(file);
      if (s.isDirectory()) for (const n of readdirSync(file).sort()) add(join(file, n));
      else seen.push(`${file}:${s.size}:${s.mtimeMs}`);
    } catch { seen.push(`${file}:none`); }
  };
  [project.config, project.ledger, project.head, join(project.dir, 'contract'), ...kept().map((n) => join(project.dir, n))].forEach(add);
  return createHash('sha256').update(seen.join('\n')).digest('hex').slice(0, 16);
}

export function createLedgerServer(project, { heartbeatMs = 20000, pollMs = 1000, files = CONSOLE, dev = null } = {}) {
  function send(req, res, code, body = '', headers = {}) {
    res.writeHead(code, { 'content-type': TYPES['.txt'], 'cache-control': 'no-store', 'x-content-type-options': 'nosniff',
      ...(body ? { 'content-length': Buffer.byteLength(body) } : {}), ...headers });
    res.end(req.method === 'HEAD' ? undefined : body);
  }

  function file(req, res, name) {
    const text = files.read(name);
    return text === null ? send(req, res, 404, 'not found') : send(req, res, 200, text, { 'content-type': TYPES[extname(name)] ?? TYPES['.txt'] });
  }

  function state(req, res) {
    let v;
    try { v = view(project); } catch (e) { return send(req, res, 500, `${e.message}${e.fix ? ` (fix: ${e.fix})` : ''}`); }
    const etag = `"${createHash('sha256').update(JSON.stringify({ ...v, built: null, tool: VERSION })).digest('hex').slice(0, 24)}"`;
    if (req.headers['if-none-match'] === etag) return send(req, res, 304, '', { etag });
    return send(req, res, 200, JSON.stringify({ ...v, tool: VERSION }), { 'content-type': TYPES['.json'], etag });
  }

  function events(req, res) {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', connection: 'keep-alive' });
    if (req.method === 'HEAD') return res.end();
    let seen = signature(project);
    const emit = (event) => res.write(`id: ${seen}\nevent: ${event}\ndata: ${JSON.stringify({ at: new Date().toISOString() })}\n\n`);
    res.write('retry: 3000\n\n');
    // A reader coming back after a gap is told at once when the files moved while it was away.
    const last = req.headers['last-event-id'];
    emit(last && last !== seen ? 'change' : 'heartbeat');
    const poll = setInterval(() => { const now = signature(project); if (now !== seen) { seen = now; emit('change'); } }, pollMs);
    const beat = setInterval(() => emit('heartbeat'), heartbeatMs);
    req.on('close', () => { clearInterval(poll); clearInterval(beat); });
    return undefined;
  }

  return createServer((req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(req, res, 405, 'read only', { allow: 'GET, HEAD' });
    if (!LOCAL.test(req.headers.host ?? '')) return send(req, res, 403, 'this server answers only to localhost');
    let path;
    try { path = decodeURIComponent((req.url ?? '/').split('?')[0]); } catch { return send(req, res, 400, 'bad path'); }
    if (path.includes('\0')) return send(req, res, 400, 'bad path');
    // Only with --dev: what dev/answers.mjs adds. Without it none of these addresses exist.
    const added = dev?.(path, files);
    if (added) return send(req, res, 200, added.body, { 'content-type': TYPES[added.ext] });
    if (path === '/') return file(req, res, 'index.html');
    if (path === '/api/state') return state(req, res);
    if (path === '/api/events') return events(req, res);
    if (path.startsWith('/console/')) return file(req, res, path.slice('/console/'.length));
    return send(req, res, 404, 'not found');
  });
}

/** Loaded by a path worked out here, so the build leaves it out of the one-file tool. */
async function devAnswers() {
  if (!DEV || !existsSync(DEV)) throw new Refused('--dev shows how LDGR itself is built, so it works only from its source', 'in the LDGR source folder: node bin/ldgr.mjs serve --dev --project <a project>');
  return (await import(pathToFileURL(join(DEV, 'answers.mjs')).href)).default;
}

export async function serve(project, { port = 18766, dev = false } = {}) {
  const server = createLedgerServer(project, { dev: dev ? await devAnswers() : null });
  return new Promise((done, fail) => {
    server.once('error', (e) => fail(e.code === 'EADDRINUSE' ? new Refused(`port ${port} is in use`, 'choose another with --port') : new Refused(`cannot listen on port ${port}: ${e.code}`, 'choose another with --port')));
    server.listen(port, '127.0.0.1', () => {
      const at = `http://127.0.0.1:${server.address().port}/`;
      console.log(`console: ${at}   project ${project.root}   (Ctrl-C to stop)${dev ? `\narchitecture: ${at}#/dev` : ''}`);
      done(server);
    });
  });
}
