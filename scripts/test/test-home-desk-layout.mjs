#!/usr/bin/env node
// PLT-AC-88 / PLT-AC-98/99 — named project list beside the hero, hero stretched to that height.
// Fixture links live base.css + home.css; no Jekyll build required.

import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, writeFile, rm, mkdir, copyFile, readFile } from 'node:fs/promises';
import { createServer as createNetServer } from 'node:net';
import { createServer as createHttpServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve, extname } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const ROOT = resolve(__dirname, '../..');
const ASSETS = join(ROOT, 'assets/css');

const VIEWPORTS = [
  { name: '390', width: 390, height: 844 },
  { name: '1024', width: 1024, height: 768 },
  { name: '1280', width: 1280, height: 800 },
  { name: '1440', width: 1440, height: 900 },
  { name: '1920', width: 1920, height: 1080 },
];

function freePort() {
  return new Promise((resolveP, reject) => {
    const server = createNetServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolveP(port));
    });
  });
}

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    '/usr/bin/google-chrome-stable',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean);
  for (const c of candidates) {
    if (c && existsSync(c)) return c;
  }
  return 'google-chrome';
}

class Cdp {
  constructor(ws) {
    this.ws = ws;
    this.next = 1;
    this.pending = new Map();
    ws.addEventListener('message', (event) => {
      const message = JSON.parse(event.data);
      if (message.id && this.pending.has(message.id)) {
        const { resolve: res, reject: rej } = this.pending.get(message.id);
        this.pending.delete(message.id);
        if (message.error) rej(new Error(message.error.message || JSON.stringify(message.error)));
        else res(message.result || {});
      }
    });
  }
  send(method, params = {}, sessionId) {
    const id = this.next++;
    const payload = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;
    this.ws.send(JSON.stringify(payload));
    return new Promise((res, rej) => this.pending.set(id, { resolve: res, reject: rej }));
  }
}

async function openSocket(url) {
  const ws = new WebSocket(url);
  await new Promise((resolveP, reject) => {
    ws.addEventListener('open', resolveP, { once: true });
    ws.addEventListener('error', () => reject(new Error('DevTools socket failed')), { once: true });
  });
  return ws;
}

async function waitForDevtools(port, chrome) {
  let stderr = '';
  if (chrome.stderr) chrome.stderr.on('data', (c) => { stderr += c; });
  for (let i = 0; i < 100; i++) {
    if (chrome.exitCode !== null) throw new Error(`Chrome exited ${chrome.exitCode}: ${stderr.slice(-500)}`);
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (response.ok) return response.json();
    } catch (_e) { /* starting */ }
    await delay(100);
  }
  throw new Error(`Chrome DevTools did not answer on ${port}`);
}

function linkHtml(name, href) {
  return `<a class="home-project-link" href="${href}"><span class="home-project-name">${name}</span></a>`;
}

function buildHtml() {
  const names = [
    ['Field Ledger', '/projects/field-ledger/'],
    ['Signal Garden', '/projects/signal-garden/'],
    ['Paper Routes', '/projects/paper-routes/'],
    ['Full-stack Robotic Effector Trajectories for Embedded Collection', '/projects/effector/'],
    ['Harbor Index', '/projects/harbor-index/'],
  ];
  const links = names.map(([n, href]) => linkHtml(n, href)).join('\n');
  return `<!doctype html>
<html lang="en" data-theme="light">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<link rel="stylesheet" href="/css/base.css"/>
<link rel="stylesheet" href="/css/ledger/home.css"/>
<style>
  :root {
    --font-title: "TitleSerifFixture", Georgia, serif;
    --font-label: "LabelCapsFixture", Arial, sans-serif;
    --font-content-title: "BodySansFixture", Helvetica, sans-serif;
    --font-body: "BodySansFixture", Helvetica, sans-serif;
    --type-label: 0.8125rem;
    --type-body: 1.075rem;
    --type-card: 1.25rem;
    --type-section: 1.5rem;
    --type-section-lg: 1.75rem;
    --weight-title: 600;
    --weight-body: 300;
    --weight-display: 400;
    --color-on-surface: #111;
    --color-primary: #1c5a7a;
    --color-surface-high: rgba(0, 0, 0, 0.08);
    --color-on-surface-variant: #444;
    --border-gentle: rgba(0, 0, 0, 0.08);
    --border-gentle-divider: rgba(0, 0, 0, 0.18);
    --border-ink: rgba(0, 0, 0, 0.72);
    --space-xs: 0.25rem;
    --space-sm: 0.5rem;
    --space-md: 1rem;
    --space-lg: 1.25rem;
  }
  html { font-size: 17.6px; }
  body { margin: 0; background: #fff; color: #111; }
</style>
</head>
<body>
<main class="home-ledger">
  <section class="home-band home-band--hero">
    <div class="home-band-inner">
      <div class="home-hero">
        <div class="home-hero-portrait">
          <div class="home-hero-plate-wrap"><div class="home-hero-plate"><img alt="" width="1600" height="900" class="is-shown" src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=="/></div></div>
        </div>
        <div class="home-hero-copy">
          <h1 class="home-hero-title"><span class="home-hero-given">Ada</span> <span class="home-hero-family">Example</span></h1>
        </div>
      </div>
    </div>
  </section>
  <section class="home-band" data-home-kind="portfolio" id="home-projects">
    <div class="home-band-inner">
      <header class="ledger-section-banner">
        <div class="ledger-section-lead">
          <h2 class="section-title">Projects</h2>
        </div>
      </header>
      <nav class="home-project-index" aria-label="Projects">
        ${links}
      </nav>
    </div>
  </section>
  <section class="home-band home-band--contrast" data-home-kind="articles" id="home-articles">
    <div class="home-band-inner">
      <header class="ledger-section-banner">
        <div class="ledger-section-lead">
          <h2 class="section-title">Articles</h2>
        </div>
      </header>
    </div>
  </section>
</main>
</body>
</html>`;
}

async function measure(cdp, sessionId) {
  const { result } = await cdp.send('Runtime.evaluate', {
    expression: `(() => {
      const q = (s) => document.querySelector(s);
      const qa = (s) => [...document.querySelectorAll(s)];
      const rect = (el) => {
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { x: r.x, y: r.y, w: r.width, h: r.height };
      };
      const fs = (el) => el ? parseFloat(getComputedStyle(el).fontSize) : null;
      const index = q('.home-project-index');
      const inner = q('.home-band[data-home-kind="portfolio"] .home-band-inner');
      const heroBand = q('.home-band--hero');
      const projectsBand = q('.home-band[data-home-kind="portfolio"]');
      const heroImg = q('.home-hero-plate img');
      const hero = q('.home-hero-title');
      const band = q('.home-band[data-home-kind="portfolio"] .section-title');
      const articles = q('.home-band[data-home-kind="articles"]');
      const links = qa('.home-project-link');
      const names = qa('.home-project-name');
      const indexR = rect(index);
      const innerR = rect(inner);
      const gapLeft = indexR && innerR ? indexR.x - innerR.x : null;
      const gapRight = indexR && innerR ? (innerR.x + innerR.w) - (indexR.x + indexR.w) : null;
      const nameBoxes = names.map((el) => {
        const r = el.getBoundingClientRect();
        return { text: (el.textContent || '').trim(), w: r.width, h: r.height, y: r.top };
      });
      const bar = band ? getComputedStyle(band.parentElement.closest('.ledger-section-banner') || band, '::before') : null;
      const articlesBg = articles ? getComputedStyle(articles).backgroundColor : null;
      return {
        gapLeft, gapRight,
        heroBand: rect(heroBand),
        projectsBand: rect(projectsBand),
        heroImg: rect(heroImg),
        heroFs: fs(hero),
        bandFs: fs(band),
        nameFs: fs(names[0]),
        deltaPx: (hero && band) ? fs(hero) - fs(band) : null,
        nameBoxes,
        linkCount: links.length,
        hrefs: links.map((a) => a.getAttribute('href')),
        specimen: !!q('.home-project-specimen, .home-project-inventory-row'),
        barH: bar ? parseFloat(bar.height) : null,
        barW: bar ? parseFloat(bar.width) : null,
        bannerW: band ? band.closest('.ledger-section-banner').getBoundingClientRect().width : null,
        articlesBg,
        vw: window.innerWidth,
      };
    })()`,
    returnByValue: true,
  }, sessionId);
  return result.value;
}

function approx(a, b, tol) {
  return Math.abs(a - b) <= tol;
}

async function main() {
  const work = await mkdtemp(join(tmpdir(), 'pandorga-desk-'));
  const cssDir = join(work, 'css');
  const ledgerDir = join(cssDir, 'ledger');
  await mkdir(ledgerDir, { recursive: true });
  await copyFile(join(ASSETS, 'base.css'), join(cssDir, 'base.css'));
  await copyFile(join(ASSETS, 'ledger/home.css'), join(ledgerDir, 'home.css'));
  await writeFile(join(work, 'index.html'), buildHtml());

  const port = await freePort();
  const mime = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
  };
  const server = createHttpServer(async (req, res) => {
    const url = decodeURIComponent((req.url || '/').split('?')[0]);
    const path = url === '/' ? '/index.html' : url;
    const file = join(work, path.replace(/^\//, ''));
    if (!file.startsWith(work) || !existsSync(file)) {
      res.writeHead(404); res.end('missing'); return;
    }
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': mime[extname(file)] || 'application/octet-stream' });
    res.end(body);
  });
  await new Promise((r) => server.listen(port, '127.0.0.1', r));

  const dbgPort = await freePort();
  const chromePath = findChrome();
  const chrome = spawn(chromePath, [
    `--remote-debugging-port=${dbgPort}`,
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--disable-dev-shm-usage',
    'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe'] });

  const errors = [];
  try {
    const version = await waitForDevtools(dbgPort, chrome);
    const ws = await openSocket(version.webSocketDebuggerUrl);
    const cdp = new Cdp(ws);
    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
    await cdp.send('Page.enable', {}, sessionId);
    await cdp.send('Runtime.enable', {}, sessionId);
    await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] }, sessionId);

    for (const vp of VIEWPORTS) {
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width: vp.width, height: vp.height, deviceScaleFactor: 1, mobile: vp.width < 768,
      }, sessionId);
      await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/` }, sessionId);
      await cdp.send('Page.loadEventFired', {}, sessionId).catch(() => {});
      await delay(350);
      const m = await measure(cdp, sessionId);
      if (!m) { errors.push(`${vp.name}: no metrics`); continue; }

      if (m.deltaPx == null || m.deltaPx < 5.0 || m.deltaPx > 5.7) {
        errors.push(`${vp.name}: hero−band Δpx=${m.deltaPx} not in [5.0, 5.7] (PLT-AC-99)`);
      }
      if (m.specimen) {
        errors.push(`${vp.name}: icon strip or specimen is still in the fixture`);
      }
      if (m.linkCount !== 5) {
        errors.push(`${vp.name}: expected 5 project links, got ${m.linkCount}`);
      }
      if (m.nameFs == null || m.bandFs == null || !(m.bandFs > m.nameFs + 1)) {
        errors.push(`${vp.name}: section title ${m.bandFs} does not outrank project names ${m.nameFs}`);
      }
      const narrow = (m.nameBoxes || []).filter((n) => !n.text || n.w < 80 || n.h < 8);
      if (narrow.length) {
        errors.push(`${vp.name}: project names are not readable ${JSON.stringify(narrow)}`);
      }
      const tops = (m.nameBoxes || []).map((n) => n.y);
      if (tops.length >= 2) {
        const spread = Math.max(...tops) - Math.min(...tops);
        if (spread < 12) {
          errors.push(`${vp.name}: project names are not stacked (Δtop=${spread.toFixed(1)})`);
        }
      }
      if ((m.hrefs || []).some((href) => !href || href === '#')) {
        errors.push(`${vp.name}: a project link has no destination`);
      }
      if (m.barH == null || m.barH < 3.5 || m.barH > 5) {
        errors.push(`${vp.name}: section bar height ${m.barH} is not 4px`);
      }
      if (m.bannerW && m.barW && m.barW < m.bannerW * 0.9) {
        errors.push(`${vp.name}: section bar ${m.barW.toFixed(1)} does not span the banner ${m.bannerW.toFixed(1)}`);
      }

      if (vp.width >= 1024) {
        const rootFs = 17.6;
        const wantGutter = Math.min(2 * rootFs, Math.max(1.25 * rootFs, vp.width * 0.022));
        if (m.gapLeft == null || m.gapRight == null ||
            Math.abs(m.gapLeft - wantGutter) > 3 ||
            Math.abs(m.gapRight - wantGutter) > 3 ||
            Math.abs(m.gapLeft - m.gapRight) > 2) {
          errors.push(`${vp.name}: gaps L/R=${m.gapLeft?.toFixed?.(1)}/${m.gapRight?.toFixed?.(1)} want ~${wantGutter.toFixed(1)} equal (PLT-AC-88)`);
        }
        if (!m.heroBand || !m.projectsBand || Math.abs(m.heroBand.h - m.projectsBand.h) > 2) {
          errors.push(`${vp.name}: hero height ${m.heroBand?.h?.toFixed?.(1)} ≠ projects ${m.projectsBand?.h?.toFixed?.(1)} (PLT-AC-87)`);
        }
        if (!m.heroImg || !m.heroBand ||
            Math.abs(m.heroImg.h - m.heroBand.h) > 2 ||
            Math.abs(m.heroImg.w - m.heroBand.w) > 2) {
          errors.push(`${vp.name}: hero picture ${m.heroImg?.w?.toFixed?.(1)}×${m.heroImg?.h?.toFixed?.(1)} does not cover the hero ${m.heroBand?.w?.toFixed?.(1)}×${m.heroBand?.h?.toFixed?.(1)}`);
        }
        console.log(`  ${vp.name}: list=${m.nameBoxes?.length} hero=${m.heroBand?.h?.toFixed?.(1)} projects=${m.projectsBand?.h?.toFixed?.(1)}`);
      } else if (m.projectsBand && m.heroBand && m.projectsBand.y + 2 < m.heroBand.y + m.heroBand.h) {
        errors.push(`${vp.name}: projects do not stack below the hero`);
      }
    }

    await cdp.send('Target.closeTarget', { targetId });
    ws.close();
  } finally {
    chrome.kill('SIGKILL');
    server.close();
    await rm(work, { recursive: true, force: true });
  }

  if (errors.length) {
    console.error('FAIL test-home-desk-layout:\n' + errors.map((e) => ' - ' + e).join('\n'));
    process.exit(1);
  }
  console.log('PASS test-home-desk-layout (PLT-AC-88/98/99 named project list)');
}

main().catch((err) => {
  console.error('FAIL test-home-desk-layout:', err);
  process.exit(1);
});
