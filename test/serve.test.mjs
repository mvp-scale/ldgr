// The server: read only, loopback only, this machine's Host only, nothing outside console/, an ETag, change events, and it never runs
// a recorded command.
import { ledgerIn } from './folder.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, symlinkSync, writeFileSync, readFileSync } from 'node:fs';
import { request } from 'node:http';
import { connect } from 'node:net';
import { join, posix } from 'node:path';
import { createLedgerServer, serve } from '../core/serve.mjs';
import { openProject } from '../core/store.mjs';
import { folder } from '../core/assets.mjs';
import { KIT, project, tmp } from './helpers.mjs';

async function serving(t, p, opts = {}) {
  const server = createLedgerServer(openProject(p.dir), opts);
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  t.after(() => new Promise((done) => { server.closeAllConnections(); server.close(done); }));
  return server.address().port;
}

function get(port, path, { method = 'GET', headers = {} } = {}) {
  return new Promise((done, fail) => {
    const req = request({ host: '127.0.0.1', port, path, method, headers }, (res) => {
      let body = '';
      res.on('data', (d) => { body += d; });
      res.on('end', () => done({ status: res.statusCode, headers: res.headers, body }));
    });
    req.on('error', fail);
    req.end();
  });
}

/** A request exactly as written, so no client tidies the path or adds a Host. */
function raw(port, text) {
  return new Promise((done, fail) => {
    const socket = connect(port, '127.0.0.1', () => socket.write(text));
    let out = '';
    socket.on('data', (d) => { out += d; });
    socket.on('end', () => done(out));
    socket.on('error', fail);
    socket.setTimeout(5000, () => { socket.destroy(); done(out); });
  });
}
const statusOf = (reply) => Number(reply.split(' ')[1]);

/** A console folder of the test's own, so these tests do not depend on what the real one holds. */
function fakeConsole(t) {
  const base = tmp(t);
  const dir = join(base, 'console');
  mkdirSync(join(dir, 'pages'), { recursive: true });
  writeFileSync(join(dir, 'index.html'), '<title>console</title>');
  writeFileSync(join(dir, 'app.js'), 'export default 1;');
  writeFileSync(join(dir, 'pages', 'a.css'), 'body{}');
  writeFileSync(join(base, 'secret.txt'), 'SECRET');
  mkdirSync(join(base, 'console-other'));
  writeFileSync(join(base, 'console-other', 'x.txt'), 'SECRET');
  symlinkSync(join(base, 'secret.txt'), join(dir, 'link.txt'));
  return dir;
}

test('the console and its files are served, with their types', async (t) => {
  const port = await serving(t, project(t), { files: folder(fakeConsole(t)) });
  const home = await get(port, '/');
  assert.deepEqual([home.status, home.body], [200, '<title>console</title>']);
  assert.match(home.headers['content-type'], /text\/html/);
  assert.match((await get(port, '/console/app.js')).headers['content-type'], /javascript/);
  assert.match((await get(port, '/console/pages/a.css?v=2')).headers['content-type'], /text\/css/);
  for (const path of ['/console/none.js', '/console/pages', '/console/', '/app.js', '/api/none']) assert.equal((await get(port, path)).status, 404, path);
});

test('the real console folder is what / serves', async (t) => {
  const port = await serving(t, project(t));
  const home = await get(port, '/');
  assert.equal(home.status, 200);
  for (const [, path] of home.body.matchAll(/(?:src|href)="(\/console\/[^"]+)"/g)) assert.equal((await get(port, path)).status, 200, path);
});

test('the finished example is served with every module on, and the console\'s files resolve', async (t) => {
  const port = await serving(t, { dir: join(KIT, 'examples', 'fixit') });
  const v = JSON.parse((await get(port, '/api/state')).body);
  assert.equal(v.chain.ok, true, v.chain.error);
  assert.equal(v.modules_on.length, 13);
  assert.deepEqual(Object.keys(v.modules).sort(), v.modules_on);
  const seen = ['/console/app.js'];
  for (let i = 0; i < seen.length; i++) {
    const r = await get(port, seen[i]);
    assert.equal(r.status, 200, seen[i]);
    for (const [, spec] of r.body.matchAll(/^import [^'"]*['"](\.[^'"]+)['"]/gm)) {
      const next = posix.join(posix.dirname(seen[i]), spec);
      if (!seen.includes(next)) seen.push(next);
    }
  }
  assert.ok(seen.length > 10);
});

test('nothing outside console/ is reachable', async (t) => {
  const port = await serving(t, project(t), { files: folder(fakeConsole(t)) });
  const paths = ['/console/../secret.txt', '/console/%2e%2e/secret.txt', '/console/..%2fsecret.txt', '/console/%2e%2e%2fsecret.txt', '/console/pages/../../secret.txt',
    '/console/../console-other/x.txt', '/console/..\\secret.txt', '/console//etc/hostname', '/console/%2Fetc%2Fhostname', '/console/link.txt', '/console/%00', '/console/%zz',
    '/../secret.txt', '//etc/hostname'];
  for (const path of paths) {
    const reply = await raw(port, `GET ${path} HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nConnection: close\r\n\r\n`);
    assert.ok([400, 404].includes(statusOf(reply)), `${path}: ${reply.split('\r\n')[0]}`);
    assert.ok(!reply.includes('SECRET'), path);
  }
});

test('a Host that is not this machine is refused', async (t) => {
  const port = await serving(t, project(t));
  for (const host of ['localhost', `localhost:${port}`, `127.0.0.1:${port}`, 'LOCALHOST']) assert.equal((await get(port, '/api/state', { headers: { host } })).status, 200, host);
  for (const host of ['evil.example', '127.0.0.1.evil.example', 'localhost.evil.example', '[::1]', '0.0.0.0', 'localhost:x', `evil.example:${port}`]) {
    for (const path of ['/', '/api/state', '/api/events']) assert.equal((await get(port, path, { headers: { host } })).status, 403, `${host} ${path}`);
  }
  assert.equal(statusOf(await raw(port, 'GET /api/state HTTP/1.0\r\n\r\n')), 403, 'no Host at all');
});

test('GET and HEAD only', async (t) => {
  const p = project(t);
  const before = p.read();
  const port = await serving(t, p);
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']) {
    const r = await get(port, '/api/state', { method });
    assert.equal(r.status, 405, method);
    assert.equal(r.headers.allow, 'GET, HEAD');
  }
  const head = await get(port, '/api/state', { method: 'HEAD' });
  assert.deepEqual([head.status, head.body], [200, '']);
  assert.equal((await get(port, '/api/events', { method: 'HEAD' })).status, 200);
  assert.equal(p.read(), before);
});

test('the view has an ETag that holds until the ledger moves', async (t) => {
  const p = project(t);
  const port = await serving(t, p);
  const first = await get(port, '/api/state');
  assert.equal(first.status, 200);
  assert.equal(JSON.parse(first.body).chain.ok, true);
  const again = await get(port, '/api/state', { headers: { 'if-none-match': first.headers.etag } });
  assert.deepEqual([again.status, again.body], [304, '']);
  p.task('New work');
  const after = await get(port, '/api/state', { headers: { 'if-none-match': first.headers.etag } });
  assert.equal(after.status, 200);
  assert.equal(JSON.parse(after.body).counts.total, 1);
});

test('a broken chain still answers 200, not ok and with no work', async (t) => {
  const p = project(t);
  p.task();
  p.task();
  writeFileSync(p.ledger, `${p.read().split('\n')[0]}\n`);
  const port = await serving(t, p);
  const r = await get(port, '/api/state');
  assert.equal(r.status, 200);
  const v = JSON.parse(r.body);
  assert.equal(v.chain.ok, false);
  assert.deepEqual(v.tasks, []);
});

test('serving never runs a recorded command', async (t) => {
  const p = project(t, { recheck: 'yes', runs: 'jobs' });
  p.file('mark.mjs', 'import { writeFileSync } from "node:fs"; writeFileSync("ran.txt", "x"); console.log("{}")');
  p.task('Marked', '--rerun', 'node mark.mjs');
  p.ok('run', '--what', 'x', '--collect', 'node mark.mjs', '--eta', '2020-01-01T00:00:00Z');
  const port = await serving(t, p);
  for (const path of ['/', '/api/state', '/api/state']) await get(port, path);
  assert.ok(!existsSync(join(p.dir, 'ran.txt')));
});

test('events: change when the ledger or the settings change, and a heartbeat', async (t) => {
  const p = project(t);
  const port = await serving(t, p, { heartbeatMs: 150, pollMs: 40 });
  let seen = '';
  const req = request({ host: '127.0.0.1', port, path: '/api/events' });
  const opened = new Promise((done) => req.on('response', (res) => { assert.match(res.headers['content-type'], /text\/event-stream/); res.on('data', (d) => { seen += d; }); done(); }));
  req.end();
  t.after(() => req.destroy());
  await opened;
  const until = async (re) => {
    for (let i = 0; i < 200 && !re.test(seen); i++) await new Promise((r) => setTimeout(r, 25));
    assert.match(seen, re);
  };
  await until(/(event: heartbeat[\s\S]*){2}/);
  assert.doesNotMatch(seen, /event: change/);
  seen = '';
  p.task();
  await until(/event: change/);
  await new Promise((r) => setTimeout(r, 200));
  seen = '';
  const config = join(ledgerIn(p.dir), 'config.yaml');
  writeFileSync(config, `${readFileSync(config, 'utf8')}# touched\n`);
  await until(/event: change/);
});

test('serve binds to the loopback address only', async (t) => {
  const p = project(t);
  const log = console.log;
  console.log = () => {};
  let server;
  try { server = await serve(openProject(p.dir), { port: 0 }); } finally { console.log = log; }
  t.after(() => new Promise((done) => { server.closeAllConnections(); server.close(done); }));
  assert.equal(server.address().address, '127.0.0.1');
});
