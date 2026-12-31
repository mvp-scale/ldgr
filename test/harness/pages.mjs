// node pages.mjs <browser> <ldgr.mjs> <project> <folder for pictures>   Opens every page, light, dark and on a phone. Each must draw, without an error,
// without a stray "undefined", and without the page itself scrolling sideways.
import '../own-home.mjs';
import { spawn } from 'node:child_process'; import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { PAGES } from '../../console/render.js';
const [, , browser, tool, project, out] = process.argv, wait = (ms) => new Promise((r) => setTimeout(r, ms)); mkdirSync(out, { recursive: true });
const until = (c, s, re) => new Promise((ok, no) => { let b = ''; c[s].on('data', (d) => { b += d; const m = re.exec(b); if (m) ok(m[0]); }); setTimeout(() => no(new Error(`no ${re}: ${b}`)), 15000).unref(); });
const srv = spawn('node', [tool, 'serve', '--project', project, '--port', '0']);
const br = spawn(browser, ['--headless', '--no-sandbox', '--remote-debugging-port=0', `--user-data-dir=${mkdtempSync(join(tmpdir(), 'ldgr-pages-'))}`, 'about:blank']);
const wrong = []; let seen = 0;
try {
  const [url, ws] = await Promise.all([until(srv, 'stdout', /http:\/\/127[\d.]+:\d+/), until(br, 'stderr', /ws:\/\/\S+/)]);
  const s = new WebSocket((await (await fetch(`http://${new URL(ws).host}/json`)).json()).find((t) => t.type === 'page').webSocketDebuggerUrl); await new Promise((r) => { s.onopen = r; });
  let n = 0, at = ''; const open = {};
  s.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) open[m.id](m.result); else if (m.method === 'Runtime.exceptionThrown') wrong.push(`${at}: ${m.params.exceptionDetails.exception?.description?.split('\n')[0]}`); };
  const send = (method, params = {}) => new Promise((r) => { open[++n] = r; s.send(JSON.stringify({ id: n, method, params })); });
  const js = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true })).result?.value;
  await send('Runtime.enable'); await send('Page.enable');
  for (const [look, width, theme] of [['light', 1280, 'light'], ['dark', 1280, 'dark'], ['phone', 390, 'light']]) for (const page of Object.entries(PAGES).flatMap(([id, p]) => (p.views ? Object.keys(p.views).map((v) => `${id}/${v}`) : [id]))) {
    at = `${page}, ${look}`;
    await send('Emulation.setDeviceMetricsOverride', { width, height: 1000, deviceScaleFactor: 1, mobile: false }); await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: theme }] });
    await send('Page.navigate', { url: 'about:blank' }); await send('Page.navigate', { url: `${url}/#/${page}` });
    let text = ''; for (let i = 0; i < 40 && !(text.length > 40 && !/^Loading/.test(text)); i++) { await wait(75); text = (await js('document.querySelector("#view")?.innerText ?? ""')) ?? ''; }
    seen++;
    if (text.length <= 40) wrong.push(`${at}: nothing drawn`);
    const stray = /\bundefined\b|\bNaN\b|\[object /.exec(text); if (stray) wrong.push(`${at}: shows "${stray[0]}"`);
    if (await js('document.documentElement.scrollHeight > innerHeight')) wrong.push(`${at}: the window has a second scrollbar`);
    if (await js('document.documentElement.scrollWidth > innerWidth')) wrong.push(`${at}: the page scrolls sideways`);
    if (look === 'phone' && page === 'overview' && await js('(() => { const t = document.querySelector("[data-card=runs] .tw"); return !t || !t.offsetParent || t.scrollWidth > t.clientWidth; })()')) wrong.push(`${at}: Running now is shut, or hides part of a run off to the side`);
    // Each cell sits on a line; a run that takes more than four lines is a list nobody scans.
    if (look === 'phone' && page === 'overview' && await js('Math.max(0, ...[...document.querySelectorAll("[data-card=runs] tbody tr")].map((tr) => [...tr.children].filter((td) => td.offsetParent).map((td) => td.getBoundingClientRect()).sort((a, b) => a.top - b.top).reduce((n, r, i, all) => n + (i === 0 || r.top > all[i - 1].top + 8 ? Math.max(1, Math.round(r.height / 18)) : 0), 0))) > 4')) wrong.push(`${at}: a run takes more than four lines`);
    // The side bar shut: the letter and the name head the page, level with the button; and no icon moves sideways, open or shut.
    if (look === 'light' && page === 'overview') {
      const look2 = async () => JSON.parse(await js('(() => { const mid = (e) => { const b = e.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2].map((n) => Math.round(n)); }, seen = (q) => [...document.querySelectorAll(q)].filter((e) => e.getBoundingClientRect().width); const m = seen(".mark"); return JSON.stringify({ icons: seen("#railbtn svg, .grph .gi, .tool svg").map((e) => mid(e)[0]), button: mid(document.querySelector("#railbtn")), marks: m.map((e) => ({ id: e.id, at: mid(e), size: [e.offsetWidth, e.offsetHeight].join(" by ") })), name: seen("#hproj").length }); })()'));
      const press = async () => { await js('document.querySelector("#railbtn").click()'); await wait(400); }, was = await look2(); await press(); const shut = await look2(); await press();
      for (const [how, v, id] of [['open', was, 'mark'], ['shut', shut, 'hmark']]) {
        if (new Set([...was.icons, ...v.icons]).size !== 1) wrong.push(`${at}: with the side bar ${how} its icons do not stand in one line: ${v.icons.join(' ')}`);
        if (v.marks.length !== 1 || v.marks[0].id !== id || v.marks[0].size !== '30 by 30' || v.marks[0].at[1] !== v.button[1]) wrong.push(`${at}: with the side bar ${how} the letter is ${JSON.stringify(v.marks)}, the button at ${v.button}`);
      }
      if (`${shut.button}` !== `${was.button}`) wrong.push(`${at}: the button that shuts the side bar moves, from ${was.button} to ${shut.button}`);
      if (!shut.name || was.name) wrong.push(`${at}: the header names the project ${was.name ? 'twice, with the side bar open' : 'nowhere, with the side bar shut'}`);
    }
    if (await js('document.documentElement.dataset.theme') !== theme) wrong.push(`${at}: not ${theme}`);
    writeFileSync(join(out, `${page.replace('/', '-')}-${look}.png`), Buffer.from((await send('Page.captureScreenshot')).data, 'base64'));
  }
} catch (e) { wrong.push(e.message); } finally { srv.kill(); br.kill(); }
wrong.forEach((w) => console.log(w)); console.log(wrong.length ? `${wrong.length} wrong in ${seen} views` : `${seen} views drawn, no errors`); process.exit(wrong.length ? 1 : 0);
