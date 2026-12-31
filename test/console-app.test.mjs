// The console as the browser runs it: the page the server sends, the script it names, started against that server with just enough of
// a document for it to draw into. A console that never starts, or asks the wrong address, fails here.
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createLedgerServer } from '../core/serve.mjs';
import { openProject } from '../core/store.mjs';
import { KIT, project } from './helpers.mjs';

function element() {
  const kids = new Map();
  return {
    dataset: {}, innerHTML: '', textContent: '', title: '', className: '', inert: false, scrollTop: 0,
    classList: { toggle() {}, add() {}, remove() {}, contains: () => false },
    setAttribute() {}, getAttribute: () => null, hasAttribute: () => false, contains: () => false, focus() {},
    querySelector(s) { if (s === '.kan') return null; if (!kids.has(s)) kids.set(s, element()); return kids.get(s); },
  };
}

test('the served page starts the app, which reads the view, listens for changes and draws the work', { timeout: 30000 }, async (t) => {
  const p = project(t);
  p.task('Draw this on the screen');
  const server = createLedgerServer(openProject(p.dir), { pollMs: 40 });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  t.after(() => new Promise((done) => { server.closeAllConnections(); server.close(done); }));
  const base = `http://127.0.0.1:${server.address().port}`;

  const real = globalThis.fetch;
  const asked = [];
  const streams = [];
  const doc = element();
  const body = element();
  globalThis.document = Object.assign(doc, { documentElement: element(), activeElement: body, contains: () => true, addEventListener() {} });
  globalThis.window = { addEventListener() {}, EventSource: true };
  globalThis.location = { hash: '', search: '' };
  globalThis.localStorage = { getItem: () => null, setItem() {} };
  globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
  globalThis.history = { length: 1, go() {} };
  globalThis.CSS = { escape: (s) => s };
  globalThis.setInterval = () => 0;
  globalThis.fetch = (url, opts) => { asked.push(url); return real(new URL(url, base), opts); };
  globalThis.EventSource = class {
    constructor(url) { this.url = url; this.on = {}; streams.push(this); }
    addEventListener(name, fn) { this.on[name] = fn; }
    close() {}
  };

  const page = await (await real(`${base}/`)).text();
  const script = /<script type="module" src="(\/console\/[^"]+)">/.exec(page)?.[1];
  assert.ok(script, 'the page names a script to start');
  assert.equal((await real(`${base}${script}`)).status, 200);
  await import(pathToFileURL(join(KIT, script)).href);

  const view = () => doc.querySelector('#view').innerHTML;
  const until = async (ok, what) => { for (let i = 0; i < 200 && !ok(); i++) await new Promise((r) => setTimeout(r, 25)); assert.ok(ok(), what); };
  await until(() => view().includes('1 task is ready to start'), `the work is drawn; asked for ${asked}, got ${view().slice(0, 200)}`);
  assert.equal(asked[0], '/api/state');
  assert.equal(doc.querySelector('#ver').textContent, `v${JSON.parse(readFileSync(join(KIT, 'package.json'), 'utf8')).version}`, 'the foot names the version that serves the page');
  await until(() => streams.length === 1, 'it listens for changes');
  assert.equal(streams[0].url, '/api/events');
  const events = await real(`${base}${streams[0].url}`);
  assert.match(events.headers.get('content-type'), /text\/event-stream/);
  await events.body.cancel();

  p.task('And then this one');
  streams[0].on.change();
  await until(() => view().includes('2 tasks are ready to start'), 'a change is drawn');
});

test('an address that opens a part scrolls to it once the data is there', { timeout: 30000 }, async (t) => {
  const p = project(t);
  p.ok('decision', 'Two shops write at once', '--pick', 'Postgres', '--area', 'database', '--evidence', 'url:https://example.org/page');
  const server = createLedgerServer(openProject(p.dir), { pollMs: 40 });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  t.after(() => new Promise((done) => { server.closeAllConnections(); server.close(done); }));
  const base = `http://127.0.0.1:${server.address().port}`, real = globalThis.fetch;
  const doc = element(), view = doc.querySelector('#view'), inside = view.querySelector.bind(view);
  let scrolled = 0;
  view.querySelector = (s) => (s !== '[data-at]' ? inside(s) : view.innerHTML.includes('data-at=') ? { scrollIntoView: () => { scrolled++; } } : null);
  Object.assign(globalThis, { document: Object.assign(doc, { documentElement: element(), activeElement: element(), contains: () => true, addEventListener() {} }),
    location: { hash: '#/built/database', search: '?static' }, fetch: (url, opts) => real(new URL(url, base), opts) });
  t.after(() => { globalThis.fetch = real; });
  await import(`${pathToFileURL(join(KIT, 'console', 'app.js')).href}?again`);
  for (let i = 0; i < 200 && !scrolled; i++) await new Promise((r) => setTimeout(r, 25));
  assert.match(view.innerHTML, /data-at="database"/);
  assert.equal(scrolled, 1);
});

test('the link of a warning still opens Running now after it was folded', { timeout: 30000 }, async (t) => {
  const p = project(t, { runs: 'agents,jobs' });
  p.ok('run', '--what', 'a long job', '--eta', '+1h');
  const server = createLedgerServer(openProject(p.dir), { pollMs: 40 });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  t.after(() => new Promise((done) => { server.closeAllConnections(); server.close(done); }));
  const base = `http://127.0.0.1:${server.address().port}`, real = globalThis.fetch;
  const doc = element(), view = doc.querySelector('#view'), on = {}, kept = new Map();
  Object.assign(globalThis, { document: Object.assign(doc, { documentElement: element(), activeElement: element(), contains: () => true, addEventListener: (name, fn) => { on[name] = fn; } }),
    window: { addEventListener: (name, fn) => { on[name] = fn; } }, location: { hash: '#/overview/runs', search: '?static' },
    history: { length: 1, go() {}, replaceState: (_, __, to) => { globalThis.location.hash = to; } },
    localStorage: { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) }, fetch: (url, opts) => real(new URL(url, base), opts) });
  t.after(() => { globalThis.fetch = real; });
  await import(`${pathToFileURL(join(KIT, 'console', 'app.js')).href}?fold`);
  for (let i = 0; i < 200 && !view.innerHTML.includes('a long job'); i++) await new Promise((r) => setTimeout(r, 25));
  const shown = () => /data-id="ov\.runs" data-open="(true|false)"/.exec(view.innerHTML)?.[1];
  assert.equal(shown(), 'true');
  const fold = { tagName: 'BUTTON', dataset: { act: 'fold', id: 'ov.runs', open: 'true' } };
  on.click({ target: { closest: (s) => (s === '[data-act]' ? fold : null) } });
  assert.equal(shown(), 'false', 'it folds on the first click');
  // A browser says nothing when a link leads to the address it is already at, so the address has to be let go with the card.
  assert.equal(globalThis.location.hash, '#/overview');
  globalThis.location.hash = '#/overview/runs';
  on.hashchange();
  assert.equal(shown(), 'true', 'the warning opens it again');
});
