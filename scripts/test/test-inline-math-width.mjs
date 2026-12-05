#!/usr/bin/env node
// PLT-AC-128. After MathJax typesets, an inline formula on a phone keeps a
// non-zero width. Display math still scrolls inside the column, and the
// document is not wider than the viewport.

import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { createServer as createNetServer } from 'node:net';
import { readFile } from 'node:fs/promises';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const chromePath = process.env.CHROME || 'google-chrome';

const page = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<link rel="stylesheet" href="/assets/css/article.css">
<style>
  html, body { margin: 0; }
  .article-content { width: 100%; box-sizing: border-box; }
</style>
<script>
window.MathJax = {
  startup: { typeset: false },
  tex: { inlineMath: [['\\\\(', '\\\\)']], displayMath: [['$$', '$$']] }
};
</script>
<script src="https://cdn.jsdelivr.net/npm/mathjax@3.2.2/es5/tex-mml-chtml.js" id="MathJax-script" async></script>
</head>
<body>
<div class="article-content">
  <p>The map sends \\(\\phi(v)\\) to \\(\\alpha+\\beta\\) and keeps \\(x_i\\) in the sentence.</p>
  <div class="math-display">$$\\mathit{abcdefghijklmnopqrstuvwxyzabcdefghijklmnopqrstuvwxyzabcdefghijklmnopqrstuvwxyzabcdefghijklmnopqrstuvwxyz}$$</div>
</div>
</body>
</html>`;

function fail(message) {
  console.error(`FAIL test-inline-math-width: ${message}`);
  process.exit(1);
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = createNetServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

class Cdp {
  constructor(ws) {
    this.ws = ws;
    this.next = 1;
    this.pending = new Map();
    ws.addEventListener('message', (event) => {
      const message = JSON.parse(event.data);
      if (message.id && this.pending.has(message.id)) {
        const { resolve, reject } = this.pending.get(message.id);
        this.pending.delete(message.id);
        if (message.error) reject(new Error(message.error.message));
        else resolve(message.result || {});
      }
    });
  }

  send(method, params = {}, sessionId) {
    const id = this.next++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      const payload = { id, method, params };
      if (sessionId) payload.sessionId = sessionId;
      this.ws.send(JSON.stringify(payload));
    });
  }
}

const http = createServer(async (request, response) => {
  if (request.url === '/' || request.url.startsWith('/?')) {
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    response.end(page);
    return;
  }
  if (request.url === '/assets/css/article.css') {
    const css = await readFile(join(root, 'assets/css/article.css'));
    response.writeHead(200, { 'content-type': 'text/css' });
    response.end(css);
    return;
  }
  response.writeHead(404);
  response.end();
});
await new Promise((resolve) => http.listen(0, '127.0.0.1', resolve));
const { port: httpPort } = http.address();

const debugPort = await freePort();
const profile = await mkdtemp(join(tmpdir(), 'inline-math-'));
const chrome = spawn(chromePath, [
  '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
  '--remote-allow-origins=*', '--remote-debugging-address=127.0.0.1',
  `--remote-debugging-port=${debugPort}`, `--user-data-dir=${profile}`, 'about:blank'
], { stdio: 'ignore' });

let version;
for (let i = 0; i < 80; i += 1) {
  try {
    const response = await fetch(`http://127.0.0.1:${debugPort}/json/version`);
    if (response.ok) { version = await response.json(); break; }
  } catch (_error) {}
  await delay(100);
}
if (!version) fail('Chrome DevTools did not open');

const ws = new WebSocket(version.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  ws.addEventListener('open', resolve, { once: true });
  ws.addEventListener('error', () => reject(new Error('DevTools socket failed')), { once: true });
});
const browser = new Cdp(ws);
const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank' });
const { sessionId } = await browser.send('Target.attachToTarget', { targetId, flatten: true });
await browser.send('Page.enable', {}, sessionId);
await browser.send('Runtime.enable', {}, sessionId);

const expression = `(() => {
  const inline = Array.from(document.querySelectorAll('mjx-container:not([display="true"])'));
  const display = document.querySelector('mjx-container[display="true"]');
  const doc = document.documentElement;
  return {
    inline: inline.map((el) => Math.round(el.getBoundingClientRect().width)),
    displaySW: display ? display.scrollWidth : 0,
    displayCW: display ? display.clientWidth : 0,
    scroll: doc.scrollWidth,
    client: doc.clientWidth
  };
})()`;

for (const width of [390, 360]) {
  await browser.send('Emulation.setDeviceMetricsOverride', {
    width, height: 800, deviceScaleFactor: 1, mobile: false
  }, sessionId);
  await browser.send('Page.navigate', { url: `http://127.0.0.1:${httpPort}/` }, sessionId);
  await delay(4000);
  const ready = await browser.send('Runtime.evaluate', {
    expression: `window.MathJax && MathJax.typesetPromise ? MathJax.typesetPromise().then(() => "ok") : Promise.reject("no mathjax")`,
    awaitPromise: true,
    returnByValue: true
  }, sessionId);
  if (!ready.result || ready.result.value !== 'ok') fail(`MathJax did not typeset at ${width}`);
  const measured = await browser.send('Runtime.evaluate', { expression, returnByValue: true }, sessionId);
  const value = measured.result && measured.result.value;
  if (!value || !value.inline.length) fail(`no inline formula at ${width}`);
  if (value.inline.some((item) => item <= 0)) {
    fail(`inline formula width is 0 at ${width}: ${JSON.stringify(value.inline)}`);
  }
  if (!(value.displaySW > value.displayCW)) {
    fail(`display equation does not scroll at ${width}: ${value.displaySW} in ${value.displayCW}`);
  }
  if (value.scroll > value.client) {
    fail(`document is wider than the viewport at ${width}: ${value.scroll} > ${value.client}`);
  }
  console.log(`PLT-AC-128 ${width}: inline ${value.inline.join(",")} display ${value.displaySW}/${value.displayCW} page ${value.scroll}`);
}

chrome.kill('SIGKILL');
http.close();
console.log('PASS test-inline-math-width');
